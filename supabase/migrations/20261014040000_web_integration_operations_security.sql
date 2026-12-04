BEGIN;

-- ============================================================
-- ACADENCE WEB INTEGRATION
-- BUNDLED OPERATIONS SECURITY
-- Webhooks, deliveries, synchronization, event processing
-- ============================================================

-- Webhook endpoint management remains institution-scoped.
ALTER TABLE public.integration_webhook_endpoints
    ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS integration_webhook_endpoints_tenant_select
    ON public.integration_webhook_endpoints;

CREATE POLICY integration_webhook_endpoints_tenant_select
ON public.integration_webhook_endpoints
FOR SELECT
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
);

DROP POLICY IF EXISTS integration_webhook_endpoints_tenant_insert
    ON public.integration_webhook_endpoints;

CREATE POLICY integration_webhook_endpoints_tenant_insert
ON public.integration_webhook_endpoints
FOR INSERT
TO authenticated
WITH CHECK (
    public.user_has_institution_access(institution_id)
    AND (
        created_by IS NULL
        OR created_by = auth.uid()
    )
);

DROP POLICY IF EXISTS integration_webhook_endpoints_tenant_update
    ON public.integration_webhook_endpoints;

CREATE POLICY integration_webhook_endpoints_tenant_update
ON public.integration_webhook_endpoints
FOR UPDATE
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
)
WITH CHECK (
    public.user_has_institution_access(institution_id)
);

REVOKE ALL ON public.integration_webhook_endpoints
    FROM anon;

GRANT SELECT, INSERT, UPDATE
ON public.integration_webhook_endpoints
TO authenticated;

-- Delivery records are internal operational data.
-- Do not expose delivery payloads or response bodies directly
-- to authenticated clients through PostgREST.
ALTER TABLE public.integration_webhook_deliveries
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.integration_webhook_deliveries
    FROM anon, authenticated;

GRANT ALL ON public.integration_webhook_deliveries
    TO service_role;

-- Synchronization jobs are processed by trusted backend workers.
ALTER TABLE public.integration_sync_jobs
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.integration_sync_jobs
    FROM anon, authenticated;

GRANT ALL ON public.integration_sync_jobs
    TO service_role;

-- Synchronization record details remain internal.
ALTER TABLE public.integration_sync_records
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.integration_sync_records
    FROM anon, authenticated;

GRANT ALL ON public.integration_sync_records
    TO service_role;

-- Integration events are internal processing records.
ALTER TABLE public.integration_events
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.integration_events
    FROM anon, authenticated;

GRANT ALL ON public.integration_events
    TO service_role;

COMMIT;