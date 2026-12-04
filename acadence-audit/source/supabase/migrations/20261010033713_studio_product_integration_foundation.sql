BEGIN;

-- ============================================================
-- ACADENCE STUDIO
-- PRODUCT INTEGRATION FOUNDATION
-- Migration: 20261010033713
-- SECTION 1 OF 3: TABLES AND CORE STRUCTURE
-- ============================================================

-- ------------------------------------------------------------
-- 1. STUDIO PRODUCT CONNECTIONS
-- Records which ACADENCE products are connected to a Studio.
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.studio_product_connections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    studio_id UUID NOT NULL
        REFERENCES public.studio_workspaces(id)
        ON DELETE CASCADE,

    product_code TEXT NOT NULL,

    connection_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            connection_status IN (
                'pending',
                'connected',
                'disconnected',
                'error'
            )
        ),

    connected_at TIMESTAMPTZ,
    disconnected_at TIMESTAMPTZ,

    configuration JSONB NOT NULL DEFAULT '{}'::JSONB
        CHECK (jsonb_typeof(configuration) = 'object'),

    last_error TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT studio_product_connections_studio_product_unique
        UNIQUE (studio_id, product_code),

    CONSTRAINT studio_product_connections_product_code_check
        CHECK (
            product_code IN (
                'academics',
                'arcade',
                'trivia',
                'web_services',
                'web_integration'
            )
        )
);

CREATE INDEX IF NOT EXISTS
    idx_studio_product_connections_studio_status
ON public.studio_product_connections (
    studio_id,
    connection_status
);


-- ------------------------------------------------------------
-- 2. STUDIO OFFERING INTEGRATIONS
-- Connects Studio offerings to resources in ACADENCE products.
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.studio_offering_integrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    studio_id UUID NOT NULL
        REFERENCES public.studio_workspaces(id)
        ON DELETE CASCADE,

    offering_id UUID NOT NULL
        REFERENCES public.studio_offerings(id)
        ON DELETE CASCADE,

    product_code TEXT NOT NULL,

    resource_type TEXT NOT NULL,

    external_resource_id TEXT NOT NULL,

    external_resource_uuid UUID,

    integration_status TEXT NOT NULL DEFAULT 'active'
        CHECK (
            integration_status IN (
                'active',
                'disconnected',
                'error'
            )
        ),

    configuration JSONB NOT NULL DEFAULT '{}'::JSONB
        CHECK (jsonb_typeof(configuration) = 'object'),

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT studio_offering_integrations_product_code_check
        CHECK (
            product_code IN (
                'academics',
                'arcade',
                'trivia',
                'web_services',
                'web_integration'
            )
        ),

    CONSTRAINT studio_offering_integrations_resource_type_check
        CHECK (length(trim(resource_type)) > 0),

    CONSTRAINT studio_offering_integrations_external_id_check
        CHECK (length(trim(external_resource_id)) > 0),

    CONSTRAINT studio_offering_integrations_unique_resource
        UNIQUE (
            offering_id,
            product_code,
            resource_type,
            external_resource_id
        )
);

CREATE INDEX IF NOT EXISTS
    idx_studio_offering_integrations_studio
ON public.studio_offering_integrations (studio_id);

CREATE INDEX IF NOT EXISTS
    idx_studio_offering_integrations_offering
ON public.studio_offering_integrations (offering_id);

CREATE INDEX IF NOT EXISTS
    idx_studio_offering_integrations_product_status
ON public.studio_offering_integrations (
    product_code,
    integration_status
);


-- ------------------------------------------------------------
-- 3. STUDIO INTEGRATION EVENTS
-- Audit trail for integration operations.
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.studio_integration_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    studio_id UUID NOT NULL
        REFERENCES public.studio_workspaces(id)
        ON DELETE CASCADE,

    integration_id UUID,

    actor_user_id UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    product_code TEXT NOT NULL,

    event_type TEXT NOT NULL,

    details JSONB NOT NULL DEFAULT '{}'::JSONB
        CHECK (jsonb_typeof(details) = 'object'),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT studio_integration_events_product_code_check
        CHECK (
            product_code IN (
                'academics',
                'arcade',
                'trivia',
                'web_services',
                'web_integration'
            )
        ),

    CONSTRAINT studio_integration_events_type_check
        CHECK (
            event_type IN (
                'resource_linked',
                'resource_disconnected',
                'resource_reconnected',
                'connection_created',
                'connection_updated',
                'connection_error'
            )
        )
);

CREATE INDEX IF NOT EXISTS
    idx_studio_integration_events_studio_created
ON public.studio_integration_events (
    studio_id,
    created_at DESC
);

CREATE INDEX IF NOT EXISTS
    idx_studio_integration_events_integration
ON public.studio_integration_events (integration_id);

-- END OF SECTION 1
-- Continue immediately with SECTION 2.

-- ============================================================
-- ACADENCE STUDIO
-- PRODUCT INTEGRATION FOUNDATION
-- SECTION 2 OF 3: OWNERSHIP VALIDATION AND RESOURCE LINKING
-- ============================================================


-- ------------------------------------------------------------
-- 4. VALIDATE INTEGRATION OWNERSHIP
-- Ensures the offering belongs to the specified Studio.
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION
public.studio_validate_integration_ownership()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_offering_studio_id UUID;
BEGIN
    IF NEW.studio_id IS NULL OR NEW.offering_id IS NULL THEN
        RAISE EXCEPTION
            'Studio ID and offering ID are required.'
            USING ERRCODE = '22023';
    END IF;

    SELECT o.studio_id
    INTO v_offering_studio_id
    FROM public.studio_offerings AS o
    WHERE o.id = NEW.offering_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'The specified Studio offering does not exist.'
            USING ERRCODE = '23503';
    END IF;

    IF v_offering_studio_id IS DISTINCT FROM NEW.studio_id THEN
        RAISE EXCEPTION
            'The offering does not belong to the specified Studio.'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$function$;


-- ------------------------------------------------------------
-- 5. OWNERSHIP VALIDATION TRIGGER
-- Applies ownership validation before insert or update.
-- ------------------------------------------------------------

DROP TRIGGER IF EXISTS
    trg_studio_validate_integration_ownership
ON public.studio_offering_integrations;

CREATE TRIGGER
    trg_studio_validate_integration_ownership
BEFORE INSERT OR UPDATE OF studio_id, offering_id
ON public.studio_offering_integrations
FOR EACH ROW
EXECUTE FUNCTION
    public.studio_validate_integration_ownership();


-- ------------------------------------------------------------
-- 6. LINK A PRODUCT RESOURCE TO A STUDIO OFFERING
--
-- Authorized roles:
-- owner, admin, manager
--
-- Requirements:
-- - Authenticated user
-- - Valid Studio and offering ownership
-- - Connected product
-- - Valid resource information
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION
public.studio_link_product_resource(
    p_studio_id UUID,
    p_offering_id UUID,
    p_product_code TEXT,
    p_resource_type TEXT,
    p_external_resource_uuid UUID,
    p_external_resource_id TEXT,
    p_configuration JSONB DEFAULT '{}'::JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID;
    v_connection_status TEXT;
    v_integration_id UUID;
    v_configuration JSONB;
BEGIN
    -- Require an authenticated user.
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION
            'Authentication is required to link a product resource.'
            USING ERRCODE = '28000';
    END IF;

    -- Validate required arguments.
    IF p_studio_id IS NULL THEN
        RAISE EXCEPTION
            'A Studio ID is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_offering_id IS NULL THEN
        RAISE EXCEPTION
            'A Studio offering ID is required.'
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
            'The specified ACADENCE product code is invalid.'
            USING ERRCODE = '22023';
    END IF;

    IF p_resource_type IS NULL
       OR length(trim(p_resource_type)) = 0
    THEN
        RAISE EXCEPTION
            'A resource type is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_external_resource_id IS NULL
       OR length(trim(p_external_resource_id)) = 0
    THEN
        RAISE EXCEPTION
            'An external resource ID is required.'
            USING ERRCODE = '22023';
    END IF;

    v_configuration := COALESCE(
        p_configuration,
        '{}'::JSONB
    );

    IF jsonb_typeof(v_configuration) <> 'object' THEN
        RAISE EXCEPTION
            'Integration configuration must be a JSON object.'
            USING ERRCODE = '22023';
    END IF;

    -- Verify the caller's Studio permissions.
    IF NOT public.studio_has_role(
        p_studio_id,
        ARRAY['owner', 'admin', 'manager']::TEXT[]
    ) THEN
        RAISE EXCEPTION
            'You are not authorized to manage this Studio integration.'
            USING ERRCODE = '42501';
    END IF;

    -- Lock the Studio workspace row to reduce concurrent changes.
    PERFORM 1
    FROM public.studio_workspaces AS w
    WHERE w.id = p_studio_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'The specified Studio workspace does not exist.'
            USING ERRCODE = '23503';
    END IF;

    -- Confirm that the offering belongs to this Studio.
    PERFORM 1
    FROM public.studio_offerings AS o
    WHERE o.id = p_offering_id
      AND o.studio_id = p_studio_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'The offering does not belong to this Studio.'
            USING ERRCODE = '42501';
    END IF;

    -- The product must already be connected to this Studio.
    SELECT c.connection_status
    INTO v_connection_status
    FROM public.studio_product_connections AS c
    WHERE c.studio_id = p_studio_id
      AND c.product_code = p_product_code
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'This product has not been registered as connected to the Studio.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_connection_status <> 'connected' THEN
        RAISE EXCEPTION
            'The product must be connected before its resources can be linked.'
            USING ERRCODE = '55000';
    END IF;

    -- Create the integration, or reactivate the existing mapping.
    INSERT INTO public.studio_offering_integrations (
        studio_id,
        offering_id,
        product_code,
        resource_type,
        external_resource_id,
        external_resource_uuid,
        integration_status,
        configuration,
        created_by
    )
    VALUES (
        p_studio_id,
        p_offering_id,
        p_product_code,
        trim(p_resource_type),
        trim(p_external_resource_id),
        p_external_resource_uuid,
        'active',
        v_configuration,
        v_user_id
    )
    ON CONFLICT (
        offering_id,
        product_code,
        resource_type,
        external_resource_id
    )
    DO UPDATE SET
        external_resource_uuid =
            EXCLUDED.external_resource_uuid,
        integration_status = 'active',
        configuration = EXCLUDED.configuration,
        updated_at = NOW()
    WHERE
        studio_offering_integrations.studio_id =
            EXCLUDED.studio_id
    RETURNING id INTO v_integration_id;

    IF v_integration_id IS NULL THEN
        RAISE EXCEPTION
            'The existing integration could not be updated safely.'
            USING ERRCODE = '23505';
    END IF;

    -- Record the operation in the audit trail.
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
        v_integration_id,
        v_user_id,
        p_product_code,
        'resource_linked',
        jsonb_build_object(
            'offering_id', p_offering_id,
            'resource_type', trim(p_resource_type),
            'external_resource_id', trim(p_external_resource_id),
            'integration_status', 'active'
        )
    );

    RETURN v_integration_id;
END;
$function$;


-- END OF SECTION 2
-- Continue immediately w
-- ============================================================
-- ACADENCE STUDIO
-- PRODUCT INTEGRATION FOUNDATION
-- SECTION 3 OF 3: DISCONNECT, PERMISSIONS AND COMPLETION
-- ============================================================


-- ------------------------------------------------------------
-- 7. DISCONNECT A RESOURCE FROM A STUDIO OFFERING
--
-- Preserves the integration record and audit history.
-- Only authorized Studio managers may disconnect resources.
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION
public.studio_disconnect_product_resource(
    p_integration_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_studio_id UUID;
    v_product_code TEXT;
    v_old_status TEXT;
    v_user_id UUID;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION
            'Authentication is required.'
            USING ERRCODE = '28000';
    END IF;

    IF p_integration_id IS NULL THEN
        RAISE EXCEPTION
            'An integration ID is required.'
            USING ERRCODE = '22023';
    END IF;

    -- Lock the integration record before changing it.
    SELECT
        i.studio_id,
        i.product_code,
        i.integration_status
    INTO
        v_studio_id,
        v_product_code,
        v_old_status
    FROM public.studio_offering_integrations AS i
    WHERE i.id = p_integration_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'The Studio integration was not found.'
            USING ERRCODE = 'P0002';
    END IF;

    -- Confirm that the caller has sufficient Studio permissions.
    IF NOT public.studio_has_role(
        v_studio_id,
        ARRAY['owner', 'admin', 'manager']::TEXT[]
    ) THEN
        RAISE EXCEPTION
            'You are not authorized to manage this Studio integration.'
            USING ERRCODE = '42501';
    END IF;

    -- Do not generate duplicate events for an already disconnected item.
    IF v_old_status = 'disconnected' THEN
        RETURN FALSE;
    END IF;

    UPDATE public.studio_offering_integrations
    SET
        integration_status = 'disconnected',
        updated_at = NOW()
    WHERE id = p_integration_id;

    -- Record the disconnection.
    INSERT INTO public.studio_integration_events (
        studio_id,
        integration_id,
        actor_user_id,
        product_code,
        event_type,
        details
    )
    VALUES (
        v_studio_id,
        p_integration_id,
        v_user_id,
        v_product_code,
        'resource_disconnected',
        jsonb_build_object(
            'previous_status', v_old_status,
            'new_status', 'disconnected'
        )
    );

    RETURN TRUE;
END;
$function$;


-- ------------------------------------------------------------
-- 8. FUNCTION EXECUTION PERMISSIONS
-- Prevent public and anonymous execution.
-- Authenticated users must still pass the authorization checks
-- implemented inside each function.
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION
public.studio_link_product_resource(
    UUID,
    UUID,
    TEXT,
    TEXT,
    UUID,
    TEXT,
    JSONB
)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION
public.studio_disconnect_product_resource(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
public.studio_link_product_resource(
    UUID,
    UUID,
    TEXT,
    TEXT,
    UUID,
    TEXT,
    JSONB
)
TO authenticated;

GRANT EXECUTE ON FUNCTION
public.studio_disconnect_product_resource(UUID)
TO authenticated;


-- ------------------------------------------------------------
-- 9. MIGRATION COMPLETION
-- ------------------------------------------------------------

COMMIT;

-- ============================================================
-- END OF ACADENCE STUDIO PRODUCT INTEGRATION FOUNDATION
-- ============================================================ith SECTION 3.