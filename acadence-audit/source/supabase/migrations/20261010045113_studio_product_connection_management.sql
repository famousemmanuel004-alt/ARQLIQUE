BEGIN;

-- ============================================================
-- ACADENCE STUDIO
-- PRODUCT CONNECTION MANAGEMENT
--
-- Purpose:
-- Manage the connection records between ACADENCE Studio
-- workspaces and supported ACADENCE products.
--
-- Requirements:
-- Existing tables:
--   public.studio_workspaces
--   public.studio_product_connections
--   public.studio_integration_events
--
-- Existing authorization function:
--   public.studio_has_role(UUID, TEXT[])
--
-- ============================================================


-- ============================================================
-- 1. ENSURE ROW-LEVEL SECURITY IS ENABLED
-- ============================================================

ALTER TABLE public.studio_product_connections
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.studio_integration_events
    ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- 2. SECURE TABLE ACCESS
--
-- Users can read connection records only when authorized
-- through the existing Studio role system.
--
-- Mutations will be performed through controlled functions.
-- ============================================================

DROP POLICY IF EXISTS
    studio_product_connections_manager_select
ON public.studio_product_connections;

CREATE POLICY studio_product_connections_manager_select
ON public.studio_product_connections
FOR SELECT
TO authenticated
USING (
    public.studio_has_role(
        studio_id,
        ARRAY['owner', 'admin', 'manager']::TEXT[]
    )
);

DROP POLICY IF EXISTS
    studio_integration_events_manager_select
ON public.studio_integration_events;

CREATE POLICY studio_integration_events_manager_select
ON public.studio_integration_events
FOR SELECT
TO authenticated
USING (
    public.studio_has_role(
        studio_id,
        ARRAY['owner', 'admin', 'manager']::TEXT[]
    )
);


-- Prevent direct writes by ordinary application roles.
REVOKE INSERT, UPDATE, DELETE
ON TABLE public.studio_product_connections
FROM PUBLIC, anon, authenticated;

REVOKE INSERT, UPDATE, DELETE
ON TABLE public.studio_integration_events
FROM PUBLIC, anon, authenticated;

GRANT SELECT
ON TABLE public.studio_product_connections
TO authenticated;

GRANT SELECT
ON TABLE public.studio_integration_events
TO authenticated;


-- ============================================================
-- 3. CONNECT OR RECONNECT AN ACADENCE PRODUCT
--
-- Creates a connection record or reconnects an existing one.
--
-- IMPORTANT:
-- This function records the connection state in Studio.
-- It does not independently verify that an external API,
-- service, or product endpoint is operational.
-- ============================================================

CREATE OR REPLACE FUNCTION
public.studio_connect_product(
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
        RAISE EXCEPTION
            'Authentication is required.'
            USING ERRCODE = '28000';
    END IF;

    IF p_studio_id IS NULL THEN
        RAISE EXCEPTION
            'A Studio ID is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_product_code IS NULL
       OR p_product_code NOT IN (
           'academics',
           'arcade',
           'trivia',
           'web_services',
           'web_integration'
       )
    THEN
        RAISE EXCEPTION
            'The specified ACADENCE product is not supported.'
            USING ERRCODE = '22023';
    END IF;

    v_configuration := COALESCE(
        p_configuration,
        '{}'::JSONB
    );

    IF jsonb_typeof(v_configuration) <> 'object' THEN
        RAISE EXCEPTION
            'Product configuration must be a JSON object.'
            USING ERRCODE = '22023';
    END IF;

    IF NOT public.studio_has_role(
        p_studio_id,
        ARRAY['owner', 'admin', 'manager']::TEXT[]
    ) THEN
        RAISE EXCEPTION
            'You are not authorized to manage this Studio.'
            USING ERRCODE = '42501';
    END IF;

    -- Serialize connection changes for this workspace.
    PERFORM 1
    FROM public.studio_workspaces AS w
    WHERE w.id = p_studio_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Studio workspace not found.'
            USING ERRCODE = 'P0002';
    END IF;

    -- Find the previous connection state.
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

    -- Create the connection or reactivate its existing record.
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
        'connected',
        NOW(),
        NULL,
        v_configuration,
        NULL,
        NOW()
    )
    ON CONFLICT (studio_id, product_code)
    DO UPDATE SET
        connection_status = 'connected',
        connected_at = NOW(),
        disconnected_at = NULL,
        configuration = EXCLUDED.configuration,
        last_error = NULL,
        updated_at = NOW()
    RETURNING id INTO v_connection_id;

    -- Record the connection or reconnection.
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
            'new_status', 'connected',
            'connection_id', v_connection_id,
            'operation',
                CASE
                    WHEN v_previous_status IS NULL
                        THEN 'connect'
                    WHEN v_previous_status = 'disconnected'
                        THEN 'reconnect'
                    ELSE 'update'
                END
        )
    );

    RETURN v_connection_id;
END;
$function$;


-- ============================================================
-- 4. DISCONNECT AN ACADENCE PRODUCT
--
-- Preserves the connection record and audit history.
-- ============================================================

CREATE OR REPLACE FUNCTION
public.studio_disconnect_product(
    p_studio_id UUID,
    p_product_code TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID;
    v_connection_id UUID;
    v_previous_status TEXT;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION
            'Authentication is required.'
            USING ERRCODE = '28000';
    END IF;

    IF p_studio_id IS NULL
       OR p_product_code IS NULL
    THEN
        RAISE EXCEPTION
            'Studio ID and product code are required.'
            USING ERRCODE = '22023';
    END IF;

    IF NOT public.studio_has_role(
        p_studio_id,
        ARRAY['owner', 'admin', 'manager']::TEXT[]
    ) THEN
        RAISE EXCEPTION
            'You are not authorized to manage this Studio.'
            USING ERRCODE = '42501';
    END IF;

    -- Serialize operations for this workspace.
    PERFORM 1
    FROM public.studio_workspaces AS w
    WHERE w.id = p_studio_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Studio workspace not found.'
            USING ERRCODE = 'P0002';
    END IF;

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
        RAISE EXCEPTION
            'The product connection was not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_previous_status = 'disconnected' THEN
        RETURN FALSE;
    END IF;

    UPDATE public.studio_product_connections
    SET
        connection_status = 'disconnected',
        disconnected_at = NOW(),
        updated_at = NOW()
    WHERE id = v_connection_id;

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
        'connection_updated',
        jsonb_build_object(
            'connection_id', v_connection_id,
            'previous_status', v_previous_status,
            'new_status', 'disconnected',
            'operation', 'disconnect'
        )
    );

    RETURN TRUE;
END;
$function$;


-- ============================================================
-- 5. FUNCTION EXECUTION PERMISSIONS
-- ============================================================

REVOKE ALL ON FUNCTION
public.studio_connect_product(UUID, TEXT, JSONB)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION
public.studio_disconnect_product(UUID, TEXT)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
public.studio_connect_product(UUID, TEXT, JSONB)
TO authenticated;

GRANT EXECUTE ON FUNCTION
public.studio_disconnect_product(UUID, TEXT)
TO authenticated;


-- ============================================================
-- 6. MIGRATION COMPLETE
-- ============================================================

COMMIT;