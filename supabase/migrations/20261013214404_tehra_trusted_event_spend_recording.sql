BEGIN;

-- =========================================================
-- 1. RECORD CAMPAIGN EVENTS
-- Trusted backend only.
-- Duplicate event references return NULL.
-- =========================================================

CREATE OR REPLACE FUNCTION public.tehra_record_campaign_event(
    p_campaign_id uuid,
    p_event_type text,
    p_event_reference text,
    p_occurred_at timestamptz DEFAULT now(),
    p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_event_id uuid;
BEGIN
    IF p_campaign_id IS NULL THEN
        RAISE EXCEPTION 'campaign_id is required'
            USING ERRCODE = '22023';
    END IF;

    IF p_event_type IS NULL OR p_event_type NOT IN (
        'impression',
        'click',
        'view',
        'engagement',
        'lead',
        'conversion'
    ) THEN
        RAISE EXCEPTION 'Invalid campaign event type'
            USING ERRCODE = '22023';
    END IF;

    IF p_event_reference IS NULL
       OR length(btrim(p_event_reference)) = 0
       OR length(p_event_reference) > 255 THEN
        RAISE EXCEPTION 'A valid event reference is required'
            USING ERRCODE = '22023';
    END IF;

    IF p_metadata IS NULL
       OR jsonb_typeof(p_metadata) <> 'object' THEN
        RAISE EXCEPTION 'metadata must be a JSON object'
            USING ERRCODE = '22023';
    END IF;

    IF p_occurred_at IS NULL THEN
        RAISE EXCEPTION 'occurred_at is required'
            USING ERRCODE = '22023';
    END IF;

    -- Only record events for campaigns that exist and have
    -- entered an eligible delivery state.
    IF NOT EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = p_campaign_id
          AND c.status IN ('active', 'paused', 'completed')
    ) THEN
        RAISE EXCEPTION 'Campaign does not exist or is not eligible for event recording'
            USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.tehra_campaign_events (
        campaign_id,
        event_type,
        occurred_at,
        event_reference,
        metadata
    )
    VALUES (
        p_campaign_id,
        p_event_type,
        p_occurred_at,
        btrim(p_event_reference),
        p_metadata
    )
    ON CONFLICT (
        campaign_id,
        event_type,
        event_reference
    )
    WHERE event_reference IS NOT NULL
    DO NOTHING
    RETURNING id INTO v_event_id;

    RETURN v_event_id;
END;
$function$;


-- =========================================================
-- 2. RECORD CAMPAIGN SPEND
-- Trusted backend only.
-- Duplicate external references return NULL.
-- =========================================================

CREATE OR REPLACE FUNCTION public.tehra_record_campaign_spend(
    p_campaign_id uuid,
    p_amount numeric,
    p_currency text,
    p_source text,
    p_external_reference text,
    p_recorded_at timestamptz DEFAULT now(),
    p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_spend_id uuid;
    v_campaign_currency text;
BEGIN
    IF p_campaign_id IS NULL THEN
        RAISE EXCEPTION 'campaign_id is required'
            USING ERRCODE = '22023';
    END IF;

    IF p_amount IS NULL OR p_amount <= 0 THEN
        RAISE EXCEPTION 'amount must be greater than zero'
            USING ERRCODE = '22023';
    END IF;

    IF p_amount <> round(p_amount, 2) THEN
        RAISE EXCEPTION 'amount cannot have more than two decimal places'
            USING ERRCODE = '22023';
    END IF;

    IF p_currency IS NULL
       OR p_currency !~ '^[A-Z]{3}$' THEN
        RAISE EXCEPTION 'currency must be a three-letter uppercase code'
            USING ERRCODE = '22023';
    END IF;

    IF p_source IS NULL OR p_source NOT IN (
        'ad_delivery',
        'adjustment',
        'refund',
        'other'
    ) THEN
        RAISE EXCEPTION 'Invalid spend source'
            USING ERRCODE = '22023';
    END IF;

    IF p_external_reference IS NULL
       OR length(btrim(p_external_reference)) = 0
       OR length(p_external_reference) > 255 THEN
        RAISE EXCEPTION 'A valid external reference is required'
            USING ERRCODE = '22023';
    END IF;

    IF p_recorded_at IS NULL THEN
        RAISE EXCEPTION 'recorded_at is required'
            USING ERRCODE = '22023';
    END IF;

    IF p_metadata IS NULL
       OR jsonb_typeof(p_metadata) <> 'object' THEN
        RAISE EXCEPTION 'metadata must be a JSON object'
            USING ERRCODE = '22023';
    END IF;

    SELECT c.currency
    INTO v_campaign_currency
    FROM public.tehra_campaigns AS c
    WHERE c.id = p_campaign_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Campaign not found'
            USING ERRCODE = '22023';
    END IF;

    IF p_currency <> v_campaign_currency THEN
        RAISE EXCEPTION 'Spend currency must match campaign currency'
            USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.tehra_campaign_spend (
        campaign_id,
        amount,
        currency,
        source,
        external_reference,
        recorded_at,
        metadata
    )
    VALUES (
        p_campaign_id,
        p_amount,
        p_currency,
        p_source,
        btrim(p_external_reference),
        p_recorded_at,
        p_metadata
    )
    ON CONFLICT (
        campaign_id,
        source,
        external_reference
    )
    WHERE external_reference IS NOT NULL
    DO NOTHING
    RETURNING id INTO v_spend_id;

    RETURN v_spend_id;
END;
$function$;


-- =========================================================
-- 3. RESTRICT FUNCTION EXECUTION
-- Only the trusted Supabase backend role may execute these.
-- =========================================================

REVOKE ALL ON FUNCTION public.tehra_record_campaign_event(
    uuid, text, text, timestamptz, jsonb
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.tehra_record_campaign_spend(
    uuid, numeric, text, text, text, timestamptz, jsonb
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.tehra_record_campaign_event(
    uuid, text, text, timestamptz, jsonb
) TO service_role;

GRANT EXECUTE ON FUNCTION public.tehra_record_campaign_spend(
    uuid, numeric, text, text, text, timestamptz, jsonb
) TO service_role;

COMMIT;