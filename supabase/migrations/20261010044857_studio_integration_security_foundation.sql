BEGIN;

-- ============================================================
-- ACADENCE STUDIO
-- INTEGRATION SECURITY FOUNDATION
-- ============================================================

-- 1. ENABLE ROW-LEVEL SECURITY

ALTER TABLE public.studio_product_connections
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.studio_offering_integrations
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.studio_integration_events
    ENABLE ROW LEVEL SECURITY;


-- 2. PRODUCT CONNECTIONS: AUTHORIZED MANAGERS CAN READ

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


-- 3. OFFERING INTEGRATIONS: AUTHORIZED MANAGERS CAN READ

DROP POLICY IF EXISTS
    studio_offering_integrations_manager_select
ON public.studio_offering_integrations;

CREATE POLICY studio_offering_integrations_manager_select
ON public.studio_offering_integrations
FOR SELECT
TO authenticated
USING (
    public.studio_has_role(
        studio_id,
        ARRAY['owner', 'admin', 'manager']::TEXT[]
    )
);


-- 4. INTEGRATION EVENTS: AUTHORIZED MANAGERS CAN READ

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


-- 5. COMPLETE

COMMIT;