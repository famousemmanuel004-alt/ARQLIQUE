BEGIN;

-- ============================================================
-- ACADENCE WEB INTEGRATION SECURITY HARDENING
-- ============================================================
-- Providers and definitions:
-- Authenticated users may read active records only.
--
-- Institution integrations:
-- Authenticated users may read records only for institutions
-- they are authorized to access.
--
-- Internal integration tables:
-- Direct access is reserved for trusted backend operations.
--
-- Never expose integration secrets to ordinary API clients.
-- ============================================================


-- 1. ENABLE ROW LEVEL SECURITY ON ALL INTEGRATION TABLES

ALTER TABLE public.integration_providers
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.integration_definitions
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.institution_integrations
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.integration_connections
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.integration_endpoints
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.integration_webhook_endpoints
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.integration_webhook_deliveries
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.integration_sync_jobs
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.integration_sync_records
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.integration_api_logs
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.integration_mappings
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.integration_events
    ENABLE ROW LEVEL SECURITY;


-- 2. REMOVE EXCESSIVE DIRECT TABLE PRIVILEGES
-- This also removes direct TRUNCATE, TRIGGER and REFERENCES
-- privileges from these client-facing roles.
--
-- Existing explicit service_role privileges are preserved.

REVOKE ALL PRIVILEGES ON TABLE
    public.integration_providers,
    public.integration_definitions,
    public.institution_integrations,
    public.integration_connections,
    public.integration_endpoints,
    public.integration_webhook_endpoints,
    public.integration_webhook_deliveries,
    public.integration_sync_jobs,
    public.integration_sync_records,
    public.integration_api_logs,
    public.integration_mappings,
    public.integration_events
FROM PUBLIC, anon, authenticated;


-- 3. PROVIDERS: READ ACTIVE PROVIDERS ONLY

DROP POLICY IF EXISTS web_integration_providers_read_active
    ON public.integration_providers;

CREATE POLICY web_integration_providers_read_active
    ON public.integration_providers
    FOR SELECT
    TO authenticated
    USING (is_active = TRUE);

GRANT SELECT
    ON TABLE public.integration_providers
    TO authenticated;


-- 4. DEFINITIONS: READ ACTIVE DEFINITIONS ONLY

DROP POLICY IF EXISTS web_integration_definitions_read_active
    ON public.integration_definitions;

CREATE POLICY web_integration_definitions_read_active
    ON public.integration_definitions
    FOR SELECT
    TO authenticated
    USING (is_active = TRUE);

GRANT SELECT
    ON TABLE public.integration_definitions
    TO authenticated;


-- 5. INSTITUTION INTEGRATIONS: READ AUTHORIZED INSTITUTIONS ONLY

DROP POLICY IF EXISTS web_integration_connections_select
    ON public.institution_integrations;

CREATE POLICY web_integration_connections_select
    ON public.institution_integrations
    FOR SELECT
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    );

GRANT SELECT
    ON TABLE public.institution_integrations
    TO authenticated;


-- 6. INTERNAL TABLES
-- No direct privileges are granted to anon or authenticated.
-- Trusted backend operations must use an appropriately secured
-- service_role client or another explicitly authorized mechanism.


COMMIT;