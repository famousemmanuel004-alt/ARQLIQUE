BEGIN;

-- Record the outcome of a real connectivity check performed by
-- the trusted ACADENCE backend.
-- This function records the result; it does not perform the network check.

CREATE OR REPLACE FUNCTION public.studio_record_product_connection_check(
    p_studio_id UUID,
    p_product_code TEXT,
    p_check_succeeded BOOLEAN,
    p_error_message TEXT DEFAULT NULL,
    p_check_details JSONB DEFAULT '{}'::JSONB
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_connection_id UUID;
    v_previous_status TEXT;
    v_new_status TEXT;
    v_event_type TEXT;
    v_error_message TEXT;
    v_check_details JSONB;
    v_checked_at TIMESTAMPTZ := NOW();
BEGIN
    -- Only the trusted Supabase service role may record verification results.
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Only the trusted backend may record connection checks.'
            USING ERRCODE = '42501';
    END IF;

    IF p_studio_id IS NULL
       OR p_product_code IS NULL
       OR BTRIM(p_product_code) = ''
       OR p_check_succeeded IS NULL THEN
        RAISE EXCEPTION 'Studio ID, product code, and check result are required.'
            USING ERRCODE = '22023';
    END IF;

    v_check_details := COALESCE(p_check_details, '{}'::JSONB);

    IF jsonb_typeof(v_check_details) <> 'object' THEN
        RAISE EXCEPTION 'Check details must be a JSON object.'
            USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.products AS p
        WHERE p.code = p_product_code
          AND p.is_active = TRUE
          AND p.code <> 'studio'
    ) THEN
        RAISE EXCEPTION 'The product is not active in the ACADENCE catalogue.'
            USING ERRCODE = '22023';
    END IF;

    -- Lock the existing connection before changing its state.
    SELECT
        c.id,
        c.connection_status
    INTO
        v_connection_id,
        v_previous_status
    FROM public.studio_product_connections AS c
    WHERE c.studio_id = p_studio_id
      AND c.product_code = p_product_code
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No product connection exists for this Studio.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_previous_status = 'disconnected' THEN
        RAISE EXCEPTION 'Reconnect the product before checking its connectivity.'
            USING ERRCODE = '22023';
    END IF;

    v_error_message :=
        CASE
            WHEN p_check_succeeded THEN NULL
            ELSE LEFT(
                COALESCE(
                    NULLIF(BTRIM(p_error_message), ''),
                    'Connectivity verification failed.'
                ),
                2000
            )
        END;

    v_new_status :=
        CASE
            WHEN p_check_succeeded THEN 'connected'
            ELSE 'error'
        END;

    v_event_type :=
        CASE
            WHEN p_check_succeeded THEN 'connection_updated'
            ELSE 'connection_error'
        END;

    UPDATE public.studio_product_connections
    SET
        connection_status = v_new_status,
        connected_at = CASE
            WHEN p_check_succeeded THEN v_checked_at
            ELSE NULL
        END,
        disconnected_at = NULL,
        last_error = v_error_message,
        updated_at = v_checked_at
    WHERE id = v_connection_id;

    -- Record the verification outcome for auditing.
    INSERT INTO public.studio_integration_events (
        studio_id,
        integration_id,
        actor_user_id,
        product_code,
        event_type,
        details
    )
    VALUES (
        p_studio_id,
        NULL,
        NULL,
        p_product_code,
        v_event_type,
        v_check_details || jsonb_build_object(
            'connection_id', v_connection_id,
            'previous_status', v_previous_status,
            'new_status', v_new_status,
            'check_succeeded', p_check_succeeded,
            'checked_at', v_checked_at,
            'error_message', v_error_message
        )
    );

    RETURN TRUE;
END;
$function$;

-- Prevent clients and ordinary authenticated users from recording results.
REVOKE ALL ON FUNCTION public.studio_record_product_connection_check(
    UUID, TEXT, BOOLEAN, TEXT, JSONB
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.studio_record_product_connection_check(
    UUID, TEXT, BOOLEAN, TEXT, JSONB
) TO service_role;

COMMIT;