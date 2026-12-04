BEGIN;

-- ============================================================
-- ACADENCE INTEGRATION PLATFORM
-- External Integrations, Connections, Webhooks & Sync
--
-- Existing infrastructure NOT recreated:
--   api_keys
--   background_jobs
--   failed_jobs
--   notification_queue
--   audit_logs
-- ============================================================


-- ============================================================
-- 1. INTEGRATION PROVIDERS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.integration_providers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    name TEXT NOT NULL,

    description TEXT,

    provider_type TEXT NOT NULL DEFAULT 'external'
        CHECK (
            provider_type IN (
                'external',
                'government',
                'education',
                'finance',
                'identity',
                'communication',
                'analytics',
                'storage',
                'custom',
                'other'
            )
        ),

    website_url TEXT,

    documentation_url TEXT,

    logo_url TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 2. INTEGRATION DEFINITIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.integration_definitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    provider_id UUID NOT NULL
        REFERENCES public.integration_providers(id)
        ON DELETE CASCADE,

    code TEXT NOT NULL,

    name TEXT NOT NULL,

    description TEXT,

    integration_type TEXT NOT NULL DEFAULT 'api'
        CHECK (
            integration_type IN (
                'api',
                'oauth',
                'webhook',
                'file_import',
                'file_export',
                'database',
                'sftp',
                'custom'
            )
        ),

    configuration_schema JSONB NOT NULL DEFAULT '{}'::jsonb,

    supported_operations JSONB NOT NULL DEFAULT '[]'::jsonb,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (provider_id, code)
);


-- ============================================================
-- 3. INSTITUTION INTEGRATIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.institution_integrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    integration_definition_id UUID NOT NULL
        REFERENCES public.integration_definitions(id)
        ON DELETE RESTRICT,

    name TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'inactive'
        CHECK (
            status IN (
                'inactive',
                'pending',
                'active',
                'paused',
                'error',
                'revoked'
            )
        ),

    configuration JSONB NOT NULL DEFAULT '{}'::jsonb,

    external_account_id TEXT,

    connected_at TIMESTAMPTZ,

    last_success_at TIMESTAMPTZ,

    last_error_at TIMESTAMPTZ,

    last_error_message TEXT,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 4. INTEGRATION CONNECTIONS
--
-- Represents individual authenticated connections.
--
-- IMPORTANT:
-- Secrets/tokens should NOT be stored directly in ordinary
-- JSON configuration.
-- Use a secure secret manager/environment-backed system.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.integration_connections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_integration_id UUID NOT NULL
        REFERENCES public.institution_integrations(id)
        ON DELETE CASCADE,

    connection_type TEXT NOT NULL
        CHECK (
            connection_type IN (
                'api_key',
                'oauth2',
                'basic_auth',
                'bearer',
                'service_account',
                'custom'
            )
        ),

    external_connection_id TEXT,

    secret_reference TEXT,

    access_scopes JSONB NOT NULL DEFAULT '[]'::jsonb,

    status TEXT NOT NULL DEFAULT 'active'
        CHECK (
            status IN (
                'pending',
                'active',
                'expired',
                'revoked',
                'error'
            )
        ),

    expires_at TIMESTAMPTZ,

    last_used_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 5. INTEGRATION ENDPOINTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.integration_endpoints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_integration_id UUID NOT NULL
        REFERENCES public.institution_integrations(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    endpoint_type TEXT NOT NULL DEFAULT 'api'
        CHECK (
            endpoint_type IN (
                'api',
                'webhook',
                'callback',
                'health_check'
            )
        ),

    url TEXT NOT NULL,

    http_method TEXT NOT NULL DEFAULT 'POST'
        CHECK (
            http_method IN (
                'GET',
                'POST',
                'PUT',
                'PATCH',
                'DELETE'
            )
        ),

    headers JSONB NOT NULL DEFAULT '{}'::jsonb,

    timeout_ms INTEGER NOT NULL DEFAULT 10000
        CHECK (timeout_ms > 0),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 6. WEBHOOK ENDPOINTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.integration_webhook_endpoints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    endpoint_url TEXT NOT NULL UNIQUE,

    secret_reference TEXT,

    subscribed_events JSONB NOT NULL DEFAULT '[]'::jsonb,

    status TEXT NOT NULL DEFAULT 'active'
        CHECK (
            status IN (
                'active',
                'paused',
                'disabled'
            )
        ),

    retry_enabled BOOLEAN NOT NULL DEFAULT TRUE,

    max_retries INTEGER NOT NULL DEFAULT 5
        CHECK (
            max_retries >= 0
        ),

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 7. WEBHOOK DELIVERIES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.integration_webhook_deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    webhook_endpoint_id UUID NOT NULL
        REFERENCES public.integration_webhook_endpoints(id)
        ON DELETE CASCADE,

    event_type TEXT NOT NULL,

    event_id TEXT,

    payload JSONB NOT NULL DEFAULT '{}'::jsonb,

    attempt_number INTEGER NOT NULL DEFAULT 1
        CHECK (attempt_number > 0),

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'processing',
                'delivered',
                'failed',
                'cancelled'
            )
        ),

    response_status_code INTEGER,

    response_body TEXT,

    error_message TEXT,

    scheduled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    delivered_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 8. INTEGRATION SYNC JOBS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.integration_sync_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    institution_integration_id UUID NOT NULL
        REFERENCES public.institution_integrations(id)
        ON DELETE CASCADE,

    direction TEXT NOT NULL
        CHECK (
            direction IN (
                'import',
                'export',
                'bidirectional'
            )
        ),

    resource_type TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'queued'
        CHECK (
            status IN (
                'queued',
                'running',
                'completed',
                'failed',
                'cancelled'
            )
        ),

    records_processed INTEGER NOT NULL DEFAULT 0
        CHECK (records_processed >= 0),

    records_created INTEGER NOT NULL DEFAULT 0
        CHECK (records_created >= 0),

    records_updated INTEGER NOT NULL DEFAULT 0
        CHECK (records_updated >= 0),

    records_failed INTEGER NOT NULL DEFAULT 0
        CHECK (records_failed >= 0),

    error_message TEXT,

    started_at TIMESTAMPTZ,

    completed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 9. DATA SYNC RECORDS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.integration_sync_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    sync_job_id UUID NOT NULL
        REFERENCES public.integration_sync_jobs(id)
        ON DELETE CASCADE,

    resource_type TEXT NOT NULL,

    local_record_id UUID,

    external_record_id TEXT,

    operation TEXT NOT NULL
        CHECK (
            operation IN (
                'create',
                'update',
                'delete',
                'skip',
                'error'
            )
        ),

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'success',
                'failed',
                'skipped'
            )
        ),

    error_message TEXT,

    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 10. INTEGRATION API REQUEST LOGS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.integration_api_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    institution_integration_id UUID
        REFERENCES public.institution_integrations(id)
        ON DELETE SET NULL,

    endpoint_id UUID
        REFERENCES public.integration_endpoints(id)
        ON DELETE SET NULL,

    direction TEXT NOT NULL
        CHECK (
            direction IN (
                'outbound',
                'inbound'
            )
        ),

    http_method TEXT,

    status TEXT NOT NULL
        CHECK (
            status IN (
                'success',
                'failure',
                'timeout',
                'blocked'
            )
        ),

    status_code INTEGER,

    latency_ms INTEGER
        CHECK (
            latency_ms IS NULL
            OR latency_ms >= 0
        ),

    request_id TEXT,

    error_code TEXT,

    error_message TEXT,

    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 11. INTEGRATION MAPPINGS
--
-- Maps ACADENCE fields to external system fields.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.integration_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_integration_id UUID NOT NULL
        REFERENCES public.institution_integrations(id)
        ON DELETE CASCADE,

    resource_type TEXT NOT NULL,

    local_field TEXT NOT NULL,

    external_field TEXT NOT NULL,

    transformation_type TEXT NOT NULL DEFAULT 'direct'
        CHECK (
            transformation_type IN (
                'direct',
                'constant',
                'lookup',
                'expression',
                'custom'
            )
        ),

    transformation_config JSONB NOT NULL DEFAULT '{}'::jsonb,

    is_required BOOLEAN NOT NULL DEFAULT FALSE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (
        institution_integration_id,
        resource_type,
        local_field,
        external_field
    )
);


-- ============================================================
-- 12. INTEGRATION EVENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.integration_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    institution_integration_id UUID
        REFERENCES public.institution_integrations(id)
        ON DELETE SET NULL,

    event_type TEXT NOT NULL,

    event_source TEXT,

    event_key TEXT,

    payload JSONB NOT NULL DEFAULT '{}'::jsonb,

    processed BOOLEAN NOT NULL DEFAULT FALSE,

    processed_at TIMESTAMPTZ,

    error_message TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_integration_definitions_provider
    ON public.integration_definitions(provider_id);

CREATE INDEX IF NOT EXISTS idx_institution_integrations_institution
    ON public.institution_integrations(institution_id);

CREATE INDEX IF NOT EXISTS idx_institution_integrations_definition
    ON public.institution_integrations(integration_definition_id);

CREATE INDEX IF NOT EXISTS idx_institution_integrations_status
    ON public.institution_integrations(status);


CREATE INDEX IF NOT EXISTS idx_integration_connections_integration
    ON public.integration_connections(institution_integration_id);

CREATE INDEX IF NOT EXISTS idx_integration_connections_status
    ON public.integration_connections(status);


CREATE INDEX IF NOT EXISTS idx_integration_endpoints_integration
    ON public.integration_endpoints(institution_integration_id);


CREATE INDEX IF NOT EXISTS idx_webhook_endpoints_institution
    ON public.integration_webhook_endpoints(institution_id);

CREATE INDEX IF NOT EXISTS idx_webhook_endpoints_status
    ON public.integration_webhook_endpoints(status);


CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_endpoint
    ON public.integration_webhook_deliveries(webhook_endpoint_id);

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_status
    ON public.integration_webhook_deliveries(status);

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_scheduled
    ON public.integration_webhook_deliveries(scheduled_at);


CREATE INDEX IF NOT EXISTS idx_sync_jobs_institution
    ON public.integration_sync_jobs(institution_id);

CREATE INDEX IF NOT EXISTS idx_sync_jobs_integration
    ON public.integration_sync_jobs(institution_integration_id);

CREATE INDEX IF NOT EXISTS idx_sync_jobs_status
    ON public.integration_sync_jobs(status);


CREATE INDEX IF NOT EXISTS idx_sync_records_job
    ON public.integration_sync_records(sync_job_id);

CREATE INDEX IF NOT EXISTS idx_sync_records_external
    ON public.integration_sync_records(external_record_id);


CREATE INDEX IF NOT EXISTS idx_api_logs_institution
    ON public.integration_api_logs(institution_id);

CREATE INDEX IF NOT EXISTS idx_api_logs_integration
    ON public.integration_api_logs(institution_integration_id);

CREATE INDEX IF NOT EXISTS idx_api_logs_created
    ON public.integration_api_logs(created_at);

CREATE INDEX IF NOT EXISTS idx_api_logs_status
    ON public.integration_api_logs(status);


CREATE INDEX IF NOT EXISTS idx_integration_mappings_integration
    ON public.integration_mappings(institution_integration_id);

CREATE INDEX IF NOT EXISTS idx_integration_mappings_resource
    ON public.integration_mappings(resource_type);


CREATE INDEX IF NOT EXISTS idx_integration_events_institution
    ON public.integration_events(institution_id);

CREATE INDEX IF NOT EXISTS idx_integration_events_integration
    ON public.integration_events(institution_integration_id);

CREATE INDEX IF NOT EXISTS idx_integration_events_processed
    ON public.integration_events(processed);

CREATE INDEX IF NOT EXISTS idx_integration_events_created
    ON public.integration_events(created_at);


-- ============================================================
-- UPDATED_AT TRIGGERS
-- ============================================================

DROP TRIGGER IF EXISTS trg_integration_providers_updated_at
ON public.integration_providers;

CREATE TRIGGER trg_integration_providers_updated_at
BEFORE UPDATE ON public.integration_providers
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_integration_definitions_updated_at
ON public.integration_definitions;

CREATE TRIGGER trg_integration_definitions_updated_at
BEFORE UPDATE ON public.integration_definitions
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_institution_integrations_updated_at
ON public.institution_integrations;

CREATE TRIGGER trg_institution_integrations_updated_at
BEFORE UPDATE ON public.institution_integrations
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_integration_connections_updated_at
ON public.integration_connections;

CREATE TRIGGER trg_integration_connections_updated_at
BEFORE UPDATE ON public.integration_connections
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_integration_endpoints_updated_at
ON public.integration_endpoints;

CREATE TRIGGER trg_integration_endpoints_updated_at
BEFORE UPDATE ON public.integration_endpoints
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_webhook_endpoints_updated_at
ON public.integration_webhook_endpoints;

CREATE TRIGGER trg_webhook_endpoints_updated_at
BEFORE UPDATE ON public.integration_webhook_endpoints
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_webhook_deliveries_updated_at
ON public.integration_webhook_deliveries;

CREATE TRIGGER trg_webhook_deliveries_updated_at
BEFORE UPDATE ON public.integration_webhook_deliveries
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_sync_jobs_updated_at
ON public.integration_sync_jobs;

CREATE TRIGGER trg_sync_jobs_updated_at
BEFORE UPDATE ON public.integration_sync_jobs
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_sync_records_updated_at
ON public.integration_sync_records;

CREATE TRIGGER trg_sync_records_updated_at
BEFORE UPDATE ON public.integration_sync_records
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_integration_mappings_updated_at
ON public.integration_mappings;

CREATE TRIGGER trg_integration_mappings_updated_at
BEFORE UPDATE ON public.integration_mappings
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ============================================================
-- SEED CORE INTEGRATION PROVIDER CATEGORIES
-- ============================================================

INSERT INTO public.integration_providers (
    code,
    name,
    description,
    provider_type
)
VALUES
(
    'custom_api',
    'Custom API',
    'Generic external API integration.',
    'custom'
),
(
    'education_platform',
    'Education Platform',
    'External education and academic platforms.',
    'education'
),
(
    'government_education',
    'Government Education',
    'Government education and regulatory systems.',
    'government'
),
(
    'payment_platform',
    'Payment Platform',
    'External payment and financial services.',
    'finance'
),
(
    'identity_provider',
    'Identity Provider',
    'External authentication and identity services.',
    'identity'
),
(
    'communication_platform',
    'Communication Platform',
    'External email, SMS and communication services.',
    'communication'
)
ON CONFLICT (code) DO NOTHING;


-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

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


-- ============================================================
-- SECURITY NOTE
-- ============================================================
-- No broad authenticated policies are created here.
--
-- Integration credentials, webhook secrets and external
-- connection data must be controlled by backend services.
--
-- Tenant/user/role access will be added in the centralized
-- ACADENCE security layer.
--
-- Never store raw API secrets in ordinary JSON configuration.
-- ============================================================


COMMIT;