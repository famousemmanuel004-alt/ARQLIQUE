BEGIN;

CREATE OR REPLACE FUNCTION public.studio_connect_product(
    p_studio_id UUID,
    p_product_code TEXT,
    p_configuration JSONB DEFAULT '{}'::JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID;
    v_connection_id UUID;
    v_previous_status TEXT;
    v_event_type TEXT;
    v_configuration JSONB;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.'
            USING ERRCODE = '28000';
    END IF;

    IF p_studio_id IS NULL THEN
        RAISE EXCEPTION 'A Studio ID is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_product_code IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.products AS p
        WHERE p.code = p_product_code
          AND p.is_active = TRUE
          AND p.code <> 'studio'
    ) THEN
        RAISE EXCEPTION
            'The product must exist and be active in the ACADENCE product catalogue.'
            USING ERRCODE = '22023';
    END IF;

    v_configuration := COALESCE(p_configuration, '{}'::JSONB);

    IF jsonb_typeof(v_configuration) <> 'object' THEN
        RAISE EXCEPTION 'Product configuration must be a JSON object.'
            USING ERRCODE = '22023';
    END IF;

    IF NOT public.studio_has_role(
        p_studio_id,
        ARRAY['owner', 'admin', 'manager']::TEXT[]
    ) THEN
        RAISE EXCEPTION 'You are not authorized to manage this Studio.'
            USING ERRCODE = '42501';
    END IF;

    PERFORM 1
    FROM public.studio_workspaces AS w
    WHERE w.id = p_studio_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Studio workspace not found.'
            USING ERRCODE = 'P0002';
    END IF;

    SELECT c.connection_status
    INTO v_previous_status
    FROM public.studio_product_connections AS c
    WHERE c.studio_id = p_studio_id
      AND c.product_code = p_product_code
    FOR UPDATE;

    IF NOT FOUND THEN
        v_event_type := 'connection_created';
    ELSE
        v_event_type := 'connection_updated';
    END IF;

    INSERT INTO public.studio_product_connections (
        studio_id,
        product_code,
        connection_status,
        connected_at,
        disconnected_at,
        configuration,
        last_error,
        updated_at
    )
    VALUES (
        p_studio_id,
        p_product_code,
        'pending',
        NULL,
        NULL,
        v_configuration,
        NULL,
        NOW()
    )
    ON CONFLICT (studio_id, product_code)
    DO UPDATE SET
        connection_status = 'pending',
        connected_at = NULL,
        disconnected_at = NULL,
        configuration = EXCLUDED.configuration,
        last_error = NULL,
        updated_at = NOW()
    RETURNING id INTO v_connection_id;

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
        v_user_id,
        p_product_code,
        v_event_type,
        jsonb_build_object(
            'previous_status', v_previous_status,
            'new_status', 'pending',
            'connection_id', v_connection_id,
            'operation',
                CASE
                    WHEN v_previous_status IS NULL THEN 'connect'
                    WHEN v_previous_status = 'disconnected' THEN 'reconnect'
                    ELSE 'update'
                END,
            'reason', 'Awaiting actual connectivity verification'
        )
    );

    RETURN v_connection_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.studio_connect_product(UUID, TEXT, JSONB)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.studio_connect_product(UUID, TEXT, JSONB)
TO authenticated;

COMMIT;