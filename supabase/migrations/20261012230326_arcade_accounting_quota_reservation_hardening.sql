BEGIN;

-- ============================================================
-- ACADENCE ARCADE
-- ACCOUNTING AND QUOTA RESERVATION HARDENING
-- ============================================================


-- ============================================================
-- 1. REQUEST QUOTA RESERVATION LEDGER
-- ============================================================

CREATE TABLE IF NOT EXISTS
    public.arcade_ai_request_quota_reservations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

        request_id uuid NOT NULL
            REFERENCES public.arcade_ai_requests(id)
            ON DELETE CASCADE,

        quota_id uuid NOT NULL
            REFERENCES public.arcade_ai_quotas(id)
            ON DELETE RESTRICT,

        reserved_tokens bigint NOT NULL DEFAULT 0,
        reserved_requests bigint NOT NULL DEFAULT 1,
        finalized_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),

        CONSTRAINT arcade_request_quota_reservation_tokens_nonnegative
            CHECK (reserved_tokens >= 0),

        CONSTRAINT arcade_request_quota_reservation_requests_nonnegative
            CHECK (reserved_requests >= 0),

        CONSTRAINT arcade_request_quota_reservation_unique
            UNIQUE (request_id, quota_id)
    );

CREATE INDEX IF NOT EXISTS
    idx_arcade_request_quota_reservations_request
ON public.arcade_ai_request_quota_reservations (request_id);

CREATE INDEX IF NOT EXISTS
    idx_arcade_request_quota_reservations_quota
ON public.arcade_ai_request_quota_reservations (quota_id);

COMMENT ON TABLE
    public.arcade_ai_request_quota_reservations
IS
    'Records the exact quota rows reserved by each ARCADE request. '
    'Finalized reservations are retained for accounting history.';

ALTER TABLE public.arcade_ai_request_quota_reservations
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES
ON TABLE public.arcade_ai_request_quota_reservations
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.arcade_ai_request_quota_reservations
TO service_role;


-- ============================================================
-- 2. BEGIN ARCADE REQUEST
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
SET search_path TO 'pg_catalog', 'public'
AS $function$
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

    -- Lock all applicable quotas in a stable order.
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

    -- Validate all applicable quotas before changing any counters.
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
            RAISE EXCEPTION
                'ARCADE_QUOTA_EXCEEDED: request limit reached'
                USING ERRCODE = 'P0001';
        END IF;

        IF v_quota.token_limit IS NOT NULL
           AND v_quota.current_tokens::numeric
               + p_estimated_tokens::numeric
               > v_quota.token_limit::numeric THEN
            RAISE EXCEPTION
                'ARCADE_QUOTA_EXCEEDED: token limit reached'
                USING ERRCODE = 'P0001';
        END IF;

        IF v_quota.current_tokens::numeric
               + p_estimated_tokens::numeric
               > 9223372036854775807::numeric THEN
            RAISE EXCEPTION 'ARCADE quota token counter overflow'
                USING ERRCODE = '22003';
        END IF;

        IF v_quota.current_requests >= 2147483647 THEN
            RAISE EXCEPTION 'ARCADE quota request counter overflow'
                USING ERRCODE = '22003';
        END IF;
    END LOOP;

    -- Create the request.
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

    -- Reserve capacity on the validated quotas.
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

    -- Record the exact quota rows reserved by this request.
    INSERT INTO public.arcade_ai_request_quota_reservations (
        request_id,
        quota_id,
        reserved_tokens,
        reserved_requests
    )
    SELECT
        v_request_id,
        q.id,
        p_estimated_tokens,
        1
    FROM public.arcade_ai_quotas AS q
    WHERE q.institution_id = p_institution_id
      AND q.is_active = true
      AND q.starts_at <= now()
      AND (q.ends_at IS NULL OR q.ends_at > now())
      AND (
          q.capability_id IS NULL
          OR q.capability_id = p_capability_id
      )
    ORDER BY q.id;

    -- Preserve the request-start audit event.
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
$function$;


-- ============================================================
-- 3. FINISH ARCADE REQUEST
-- ============================================================

CREATE OR REPLACE FUNCTION public.arcade_finish_request(
    p_request_id uuid,
    p_request_status text,
    p_provider_id uuid,
    p_model_id uuid,
    p_input_tokens bigint,
    p_output_tokens bigint,
    p_estimated_cost numeric,
    p_error_code text DEFAULT NULL::text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_request public.arcade_ai_requests%ROWTYPE;

    v_input_tokens bigint;
    v_output_tokens bigint;
    v_total_tokens bigint;
    v_cost numeric;

    v_reservation record;
    v_delta numeric;
    v_new_tokens numeric;

    v_total_reserved numeric := 0;
    v_overage numeric := 0;
BEGIN
    -- Validate the requested terminal state.
    IF p_request_status IS NULL
       OR p_request_status NOT IN (
           'completed',
           'failed',
           'cancelled'
       ) THEN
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

    -- Serialize concurrent attempts to finalize the same request.
    SELECT r.*
    INTO v_request
    FROM public.arcade_ai_requests AS r
    WHERE r.id = p_request_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ARCADE request not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- A terminal request must never be counted twice.
    IF v_request.request_status IN (
        'completed',
        'failed',
        'cancelled'
    ) THEN
        RETURN false;
    END IF;

    v_input_tokens := COALESCE(p_input_tokens, 0);
    v_output_tokens := COALESCE(p_output_tokens, 0);

    -- The existing request table stores these token totals as integers.
    IF v_input_tokens::numeric + v_output_tokens::numeric
       > 2147483647::numeric THEN
        RAISE EXCEPTION
            'Token total exceeds request table integer capacity'
            USING ERRCODE = '22003';
    END IF;

    v_total_tokens := v_input_tokens + v_output_tokens;
    v_cost := COALESCE(p_estimated_cost, 0);

    -- Lock the original quota rows in a stable order.
    PERFORM q.id
    FROM public.arcade_ai_quotas AS q
    JOIN public.arcade_ai_request_quota_reservations AS rr
      ON rr.quota_id = q.id
    WHERE rr.request_id = p_request_id
    ORDER BY q.id
    FOR UPDATE OF q;

    -- Calculate the total reservation recorded in the ledger.
    SELECT COALESCE(SUM(rr.reserved_tokens::numeric), 0)
    INTO v_total_reserved
    FROM public.arcade_ai_request_quota_reservations AS rr
    WHERE rr.request_id = p_request_id;

    -- Record successful usage once, within the same transaction.
    IF p_request_status = 'completed' THEN
        v_overage := GREATEST(
            0::numeric,
            v_total_tokens::numeric
                - v_request.reserved_tokens::numeric
        );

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
            request_count =
                public.arcade_ai_usage.request_count
                + EXCLUDED.request_count,

            input_tokens =
                public.arcade_ai_usage.input_tokens
                + EXCLUDED.input_tokens,

            output_tokens =
                public.arcade_ai_usage.output_tokens
                + EXCLUDED.output_tokens,

            total_tokens =
                public.arcade_ai_usage.total_tokens
                + EXCLUDED.total_tokens,

            estimated_cost =
                public.arcade_ai_usage.estimated_cost
                + EXCLUDED.estimated_cost,

            updated_at = now();
    END IF;

    -- Reconcile each original quota reservation.
    FOR v_reservation IN
        SELECT
            rr.id AS reservation_id,
            rr.quota_id,
            rr.reserved_tokens,
            rr.finalized_at
        FROM public.arcade_ai_request_quota_reservations AS rr
        WHERE rr.request_id = p_request_id
        ORDER BY rr.quota_id
    LOOP
        -- A finalized reservation on a processing request is inconsistent.
        IF v_reservation.finalized_at IS NOT NULL THEN
            RAISE EXCEPTION
                'ARCADE reservation already finalized for request %, quota %',
                p_request_id,
                v_reservation.quota_id
                USING ERRCODE = '23514';
        END IF;

        IF p_request_status = 'completed' THEN
            v_delta :=
                v_total_tokens::numeric
                - v_reservation.reserved_tokens::numeric;
        ELSE
            -- Failed/cancelled requests release their token reservations.
            v_delta := -v_reservation.reserved_tokens::numeric;
        END IF;

        -- Read the original quota counter without narrowing its type.
        SELECT q.current_tokens::numeric
        INTO v_new_tokens
        FROM public.arcade_ai_quotas AS q
        WHERE q.id = v_reservation.quota_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Reserved ARCADE quota no longer exists: %',
                v_reservation.quota_id
                USING ERRCODE = '23503';
        END IF;

        v_new_tokens := v_new_tokens + v_delta;

        -- Do not hide an inconsistent counter by silently clamping to zero.
        IF v_new_tokens < 0 THEN
            RAISE EXCEPTION
                'ARCADE quota accounting inconsistency for quota %: calculated balance %',
                v_reservation.quota_id,
                v_new_tokens
                USING ERRCODE = '23514';
        END IF;

        -- Check overflow BEFORE casting to bigint.
        IF v_new_tokens > 9223372036854775807::numeric THEN
            RAISE EXCEPTION
                'ARCADE quota token counter overflow for quota %',
                v_reservation.quota_id
                USING ERRCODE = '22003';
        END IF;

        UPDATE public.arcade_ai_quotas AS q
        SET
            current_tokens = v_new_tokens::bigint,
            updated_at = now()
        WHERE q.id = v_reservation.quota_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Failed to update reserved ARCADE quota: %',
                v_reservation.quota_id
                USING ERRCODE = '23503';
        END IF;

        UPDATE public.arcade_ai_request_quota_reservations
        SET finalized_at = now()
        WHERE id = v_reservation.reservation_id
          AND finalized_at IS NULL;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'ARCADE reservation finalization conflict: %',
                v_reservation.reservation_id
                USING ERRCODE = '23514';
        END IF;
    END LOOP;

    -- Persist the final request state.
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
                            EXTRACT(EPOCH FROM (now() - started_at))
                            * 1000
                        )::bigint
                    )
                )::integer
            ELSE NULL
        END,

        input_tokens = CASE
            WHEN p_request_status = 'completed'
                THEN v_input_tokens::integer
            ELSE 0
        END,

        output_tokens = CASE
            WHEN p_request_status = 'completed'
                THEN v_output_tokens::integer
            ELSE 0
        END,

        total_tokens = CASE
            WHEN p_request_status = 'completed'
                THEN v_total_tokens::integer
            ELSE 0
        END,

        estimated_cost = CASE
            WHEN p_request_status = 'completed'
                THEN v_cost
            ELSE 0
        END,

        error_code = p_error_code,
        updated_at = now()
    WHERE id = p_request_id;

    -- Preserve the existing request-finished audit event.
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
            WHEN p_request_status = 'completed'
                THEN 'success'
            ELSE 'failure'
        END,
        jsonb_build_object(
            'request_status', p_request_status,
            'provider_id',
                COALESCE(p_provider_id, v_request.provider_id),
            'model_id',
                COALESCE(p_model_id, v_request.model_id),
            'input_tokens', v_input_tokens,
            'output_tokens', v_output_tokens,
            'total_tokens', v_total_tokens,
            'estimated_cost', v_cost,
            'reserved_tokens', v_request.reserved_tokens,
            'reservation_ledger_tokens', v_total_reserved,
            'reservation_overage_tokens', v_overage,
            'error_code', p_error_code
        )
    );

    RETURN true;
END;
$function$;


-- ============================================================
-- 4. ACCOUNTING RPC PRIVILEGES
-- ============================================================

REVOKE ALL PRIVILEGES ON FUNCTION
    public.arcade_begin_request(
        uuid, uuid, uuid, uuid, uuid, text, bigint
    )
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.arcade_begin_request(
        uuid, uuid, uuid, uuid, uuid, text, bigint
    )
TO service_role;


REVOKE ALL PRIVILEGES ON FUNCTION
    public.arcade_finish_request(
        uuid, text, uuid, uuid, bigint, bigint, numeric, text
    )
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.arcade_finish_request(
        uuid, text, uuid, uuid, bigint, bigint, numeric, text
    )
TO service_role;

COMMIT;