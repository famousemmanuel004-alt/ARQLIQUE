BEGIN;

-- ============================================================
-- ACADENCE WEB INTEGRATION
-- WEBHOOK COLUMN-LEVEL SECURITY HARDENING
-- ============================================================

-- Remove table-wide client privileges.
-- Existing tenant-scoped RLS policies remain in place.
REVOKE ALL PRIVILEGES
ON TABLE public.integration_webhook_endpoints
FROM anon, authenticated;

-- Authenticated users may read operational metadata only.
-- secret_reference is intentionally excluded.
GRANT SELECT (
    id,
    institution_id,
    name,
    endpoint_url,
    subscribed_events,
    status,
    retry_enabled,
    max_retries,
    created_by,
    created_at,
    updated_at
)
ON TABLE public.integration_webhook_endpoints
TO authenticated;

-- Clients may create endpoints without supplying secret references.
GRANT INSERT (
    institution_id,
    name,
    endpoint_url,
    subscribed_events,
    status,
    retry_enabled,
    max_retries,
    created_by
)
ON TABLE public.integration_webhook_endpoints
TO authenticated;

-- Clients cannot modify institution ownership, creator identity,
-- or the secret reference through direct PostgREST requests.
GRANT UPDATE (
    name,
    endpoint_url,
    subscribed_events,
    status,
    retry_enabled,
    max_retries
)
ON TABLE public.integration_webhook_endpoints
TO authenticated;

-- Trusted backend operations retain full table access.
GRANT ALL PRIVILEGES
ON TABLE public.integration_webhook_endpoints
TO service_role;

COMMIT;