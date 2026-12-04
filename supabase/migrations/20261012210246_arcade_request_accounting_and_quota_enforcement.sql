BEGIN;

-- ============================================================
-- ACADENCE ARCADE
-- Request accounting, atomic quota enforcement and audit logs
-- ============================================================

-- Store estimated tokens reserved before the provider is called.
ALTER TABLE public.arcade_ai_requests
    ADD COLUMN IF NOT EXISTS reserved_tokens bigint NOT NULL DEFAULT 0;

-- Add constraints without duplicating existing constraints.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'public.arcade_ai_requests'::regclass
          AND conname = 'arcade_ai_requests_reserved_tokens_nonnegative'
    ) THEN
        ALTER TABLE public.arcade_ai_requests
            ADD CONSTRAINT arcade_ai_requests_reserved_tokens_nonnegative
            CHECK (reserved_tokens >= 0);
    END IF;
END;
$$;

-- Usage aggregation key. NULL values are treated as equal so that
-- requests with nullable dimensions cannot create duplicate daily rows.
CREATE UNIQUE INDEX IF NOT EXISTS uq_arcade_ai_usage_daily_dimensions
ON public.arcade_ai_usage
    (institution_id, user_id, provider_id, model_id, capability_id, usage_date)
NULLS NOT DISTINCT;

CREATE INDEX IF NOT EXISTS idx_arcade_ai_quotas_active_window
ON public.arcade_ai_quotas (institution_id, starts_at, ends_at)
WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_arcade_gateway_audit_logs_request
ON public.arcade_gateway_audit_logs (request_id, created_at DESC);

-- ============================================================
-- 1. BEGIN REQUEST
-- Locks matching quota rows before checking or reserving capacity.
-- A NULL capability quota applies to every capability in the institution.
-- ============================================================

CREATE OR REPLACE FUNCTION public.arcade_begin_request(
    p_institution_id uuid,
    p_user_id uuid,
    p_capability_id uuid,
    p_provider_id uuid,
    p_model_id uuid,
    p_request_source text,
    p_estimated_tokens bigint DEFAULT 0
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_request_id uuid;
    v_quota record;
BEGIN
    IF p_estimated_tokens IS NULL OR p_estimated_tokens < 0 THEN
        RAISE EXCEPTION 'Estimated tokens must be nonnegative'
            USING ERRCODE = '22023';
    END IF;

    IF p_institution_id IS NULL THEN
        RAISE EXCEPTION 'Institution ID is required'
            USING ERRCODE = '22023';
    END IF;

    -- Lock applicable quota rows in a stable order to prevent concurrent
    -- requests from overspending the same quota.
    PERFORM q.id
    FROM public.arcade_ai_quotas AS q
    WHERE q.institution_id = p_institution_id
      AND q.is_active = true
      AND q.starts_at <= now()
      AND (q.ends_at IS NULL OR q.ends_at > now())
      AND (
          q.capability_id IS NULL
          OR q.capability_id = p_capability_id
      )
    ORDER BY q.id
    FOR UPDATE;

    -- Check every applicable institution-wide and capability quota.
    FOR v_quota IN
        SELECT
            q.id,
            q.token_limit,
            q.request_limit,
            q.current_tokens,
            q.current_requests
        FROM public.arcade_ai_quotas AS q
        WHERE q.institution_id = p_institution_id
          AND q.is_active = true
          AND q.starts_at <= now()
          AND (q.ends_at IS NULL OR q.ends_at > now())
          AND (
              q.capability_id IS NULL
              OR q.capability_id = p_capability_id
          )
        ORDER BY q.id
    LOOP
        IF v_quota.request_limit IS NOT NULL
           AND v_quota.current_requests >= v_quota.request_limit THEN
            RAISE EXCEPTION 'ARCADE_QUOTA_EXCEEDED: request limit reached'
                USING ERRCODE = 'P0001';
        END IF;

        IF v_quota.token_limit IS NOT NULL
           AND v_quota.current_tokens::numeric + p_estimated_tokens::numeric
               > v_quota.token_limit::numeric THEN
            RAISE EXCEPTION 'ARCADE_QUOTA_EXCEEDED: token limit reached'
                USING ERRCODE = 'P0001';
        END IF;
    END LOOP;

    -- Reserve one request and the estimated token budget.
    UPDATE public.arcade_ai_quotas AS q
    SET
        current_requests = q.current_requests + 1,
        current_tokens = q.current_tokens + p_estimated_tokens,
        updated_at = now()
    WHERE q.institution_id = p_institution_id
      AND q.is_active = true
      AND q.starts_at <= now()
      AND (q.ends_at IS NULL OR q.ends_at > now())
      AND (
          q.capability_id IS NULL
          OR q.capability_id = p_capability_id
      );

    INSERT INTO public.arcade_ai_requests (
        institution_id,
        user_id,
        capability_id,
        provider_id,
        model_id,
        request_status,
        request_source,
        started_at,
        reserved_tokens
    )
    VALUES (
        p_institution_id,
        p_user_id,
        p_capability_id,
        p_provider_id,
        p_model_id,
        'processing',
        p_request_source,
        now(),
        p_estimated_tokens
    )
    RETURNING id INTO v_request_id;

    INSERT INTO public.arcade_gateway_audit_logs (
        institution_id,
        user_id,
        request_id,
        action,
        status,
        metadata
    )
    VALUES (
        p_institution_id,
        p_user_id,
        v_request_id,
        'arcade.request.started',
        'success',
        jsonb_build_object(
            'provider_id', p_provider_id,
            'model_id', p_model_id,
            'capability_id', p_capability_id,
            'reserved_tokens', p_estimated_tokens,
            'request_source', p_request_source
        )
    );

    RETURN v_request_id;
END;
$$;

-- ============================================================
-- 2. FINISH REQUEST
-- Finalizes request, corrects reserved tokens, aggregates daily usage,
-- and writes an audit event. Can only finalize a request once.
-- ============================================================

CREATE OR REPLACE FUNCTION public.arcade_finish_request(
    p_request_id uuid,
    p_request_status text,
    p_provider_id uuid,
    p_model_id uuid,
    p_input_tokens bigint,
    p_output_tokens bigint,
    p_estimated_cost numeric,
    p_error_code text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_request public.arcade_ai_requests%ROWTYPE;
    v_input_tokens bigint;
    v_output_tokens bigint;
    v_total_tokens bigint;
    v_cost numeric;
    v_actual_reserved_delta bigint;
BEGIN
    IF p_request_status NOT IN ('completed', 'failed', 'cancelled') THEN
        RAISE EXCEPTION 'Invalid final request status'
            USING ERRCODE = '22023';
    END IF;

    IF p_input_tokens IS NOT NULL AND p_input_tokens < 0 THEN
        RAISE EXCEPTION 'Input tokens must be nonnegative'
            USING ERRCODE = '22023';
    END IF;

    IF p_output_tokens IS NOT NULL AND p_output_tokens < 0 THEN
        RAISE EXCEPTION 'Output tokens must be nonnegative'
            USING ERRCODE = '22023';
    END IF;

    IF p_estimated_cost IS NOT NULL AND p_estimated_cost < 0 THEN
        RAISE EXCEPTION 'Cost must be nonnegative'
            USING ERRCODE = '22023';
    END IF;

    SELECT r.*
    INTO v_request
    FROM public.arcade_ai_requests AS r
    WHERE r.id = p_request_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ARCADE request not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- Idempotency: never count or finalize the same request twice.
    IF v_request.request_status IN ('completed', 'failed', 'cancelled') THEN
        RETURN false;
    END IF;

    v_input_tokens := COALESCE(p_input_tokens, 0);
    v_output_tokens := COALESCE(p_output_tokens, 0);

    IF v_input_tokens::numeric + v_output_tokens::numeric > 2147483647 THEN
        RAISE EXCEPTION 'Token total exceeds request table integer capacity'
            USING ERRCODE = '22003';
    END IF;

    v_total_tokens := v_input_tokens + v_output_tokens;
    v_cost := COALESCE(p_estimated_cost, 0);

    -- Only successful completions count as billable usage.
    IF p_request_status = 'completed' THEN
        INSERT INTO public.arcade_ai_usage (
            institution_id,
            user_id,
            provider_id,
            model_id,
            capability_id,
            request_count,
            input_tokens,
            output_tokens,
            total_tokens,
            estimated_cost,
            usage_date
        )
        VALUES (
            v_request.institution_id,
            v_request.user_id,
            COALESCE(p_provider_id, v_request.provider_id),
            COALESCE(p_model_id, v_request.model_id),
            v_request.capability_id,
            1,
            v_input_tokens,
            v_output_tokens,
            v_total_tokens,
            v_cost,
            CURRENT_DATE
        )
        ON CONFLICT (
            institution_id,
            user_id,
            provider_id,
            model_id,
            capability_id,
            usage_date
        )
        DO UPDATE SET
            request_count = public.arcade_ai_usage.request_count + 1,
            input_tokens = public.arcade_ai_usage.input_tokens
                + EXCLUDED.input_tokens,
            output_tokens = public.arcade_ai_usage.output_tokens
                + EXCLUDED.output_tokens,
            total_tokens = public.arcade_ai_usage.total_tokens
                + EXCLUDED.total_tokens,
            estimated_cost = public.arcade_ai_usage.estimated_cost
                + EXCLUDED.estimated_cost,
            updated_at = now();
    END IF;

    -- Replace the estimate with actual usage in currently applicable quotas.
    -- Failed/cancelled calls release the estimated token reservation.
    v_actual_reserved_delta :=
        CASE
            WHEN p_request_status = 'completed'
                THEN v_total_tokens - v_request.reserved_tokens
            ELSE -v_request.reserved_tokens
        END;

    UPDATE public.arcade_ai_quotas AS q
    SET
        current_tokens = GREATEST(
            0::bigint,
            q.current_tokens + v_actual_reserved_delta
        ),
        updated_at = now()
    WHERE q.institution_id = v_request.institution_id
      AND q.is_active = true
      AND q.starts_at <= now()
      AND (q.ends_at IS NULL OR q.ends_at > now())
      AND (
          q.capability_id IS NULL
          OR q.capability_id = v_request.capability_id
      );

    UPDATE public.arcade_ai_requests
    SET
        provider_id = COALESCE(p_provider_id, provider_id),
        model_id = COALESCE(p_model_id, model_id),
        request_status = p_request_status,
        completed_at = now(),
        latency_ms = CASE
            WHEN started_at IS NOT NULL THEN
                GREATEST(
                    0,
                    LEAST(
                        2147483647,
                        FLOOR(
                            EXTRACT(EPOCH FROM (now() - started_at)) * 1000
                        )::bigint
                    )
                )::integer
            ELSE NULL
        END,
        input_tokens = CASE
            WHEN p_request_status = 'completed' THEN v_input_tokens::integer
            ELSE 0
        END,
        output_tokens = CASE
            WHEN p_request_status = 'completed' THEN v_output_tokens::integer
            ELSE 0
        END,
        total_tokens = CASE
            WHEN p_request_status = 'completed' THEN v_total_tokens::integer
            ELSE 0
        END,
        estimated_cost = CASE
            WHEN p_request_status = 'completed' THEN v_cost
            ELSE 0
        END,
        error_code = p_error_code,
        updated_at = now()
    WHERE id = p_request_id;

    INSERT INTO public.arcade_gateway_audit_logs (
        institution_id,
        user_id,
        request_id,
        action,
        status,
        metadata
    )
    VALUES (
        v_request.institution_id,
        v_request.user_id,
        p_request_id,
        'arcade.request.finished',
        CASE
            WHEN p_request_status = 'completed' THEN 'success'
            ELSE 'failure'
        END,
        jsonb_build_object(
            'request_status', p_request_status,
            'provider_id', COALESCE(p_provider_id, v_request.provider_id),
            'model_id', COALESCE(p_model_id, v_request.model_id),
            'input_tokens', v_input_tokens,
            'output_tokens', v_output_tokens,
            'total_tokens', v_total_tokens,
            'estimated_cost', v_cost,
            'error_code', p_error_code
        )
    );

    RETURN true;
END;
$$;

-- ============================================================
-- 3. SECURITY
-- These functions are for trusted server-side use only.
-- Do not expose quota reservation/accounting RPCs to browser clients.
-- ============================================================

REVOKE ALL ON FUNCTION public.arcade_begin_request(
    uuid, uuid, uuid, uuid, uuid, text, bigint
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.arcade_finish_request(
    uuid, text, uuid, uuid, bigint, bigint, numeric, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.arcade_begin_request(
    uuid, uuid, uuid, uuid, uuid, text, bigint
) TO service_role;

GRANT EXECUTE ON FUNCTION public.arcade_finish_request(
    uuid, text, uuid, uuid, bigint, bigint, numeric, text
) TO service_role;

COMMIT;