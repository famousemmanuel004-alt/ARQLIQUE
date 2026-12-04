BEGIN;

-- ============================================================
-- ACADENCE WEB SERVICES FOUNDATION
-- API platform, developer applications, scopes, versions,
-- routes, service accounts, access grants, usage and rate limits
-- ============================================================


-- ============================================================
-- 1. API APPLICATIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.web_api_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,
    client_id TEXT NOT NULL UNIQUE,

    description TEXT,

    application_type TEXT NOT NULL DEFAULT 'partner'
        CHECK (
            application_type IN (
                'internal',
                'partner',
                'public',
                'service'
            )
        ),

    status TEXT NOT NULL DEFAULT 'active'
        CHECK (
            status IN (
                'active',
                'suspended',
                'revoked',
                'disabled'
            )
        ),

    redirect_uris JSONB NOT NULL DEFAULT '[]'::jsonb,
    allowed_origins JSONB NOT NULL DEFAULT '[]'::jsonb,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 2. API SCOPES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.web_api_scopes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,

    resource TEXT NOT NULL,
    action TEXT NOT NULL,

    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 3. APPLICATION SCOPES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.web_api_application_scopes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    application_id UUID NOT NULL
        REFERENCES public.web_api_applications(id)
        ON DELETE CASCADE,

    scope_id UUID NOT NULL
        REFERENCES public.web_api_scopes(id)
        ON DELETE CASCADE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE(application_id, scope_id)
);


-- ============================================================
-- 4. SERVICE ACCOUNTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.web_api_service_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    application_id UUID NOT NULL
        REFERENCES public.web_api_applications(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    auth_type TEXT NOT NULL DEFAULT 'api_key'
        CHECK (
            auth_type IN (
                'api_key',
                'oauth2',
                'service_token'
            )
        ),

    status TEXT NOT NULL DEFAULT 'active'
        CHECK (
            status IN (
                'active',
                'suspended',
                'revoked',
                'expired'
            )
        ),

    last_used_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 5. API VERSIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.web_api_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name TEXT NOT NULL,
    code TEXT NOT NULL UNIQUE,

    base_path TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (
            status IN (
                'draft',
                'active',
                'deprecated',
                'retired'
            )
        ),

    release_date DATE,
    sunset_date DATE,

    description TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 6. API ROUTES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.web_api_routes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    api_version_id UUID NOT NULL
        REFERENCES public.web_api_versions(id)
        ON DELETE CASCADE,

    route TEXT NOT NULL,

    method TEXT NOT NULL
        CHECK (
            method IN (
                'GET',
                'POST',
                'PUT',
                'PATCH',
                'DELETE',
                'OPTIONS'
            )
        ),

    resource TEXT NOT NULL,

    required_scopes JSONB NOT NULL DEFAULT '[]'::jsonb,

    rate_limit_per_minute INTEGER,
    rate_limit_per_hour INTEGER,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE(api_version_id, method, route)
);


-- ============================================================
-- 7. API ACCESS GRANTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.web_api_access_grants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    application_id UUID NOT NULL
        REFERENCES public.web_api_applications(id)
        ON DELETE CASCADE,

    service_account_id UUID
        REFERENCES public.web_api_service_accounts(id)
        ON DELETE CASCADE,

    scope_id UUID NOT NULL
        REFERENCES public.web_api_scopes(id)
        ON DELETE CASCADE,

    status TEXT NOT NULL DEFAULT 'active'
        CHECK (
            status IN (
                'active',
                'revoked',
                'expired'
            )
        ),

    starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ,

    granted_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 8. API REQUEST LOGS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.web_api_request_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE SET NULL,

    application_id UUID
        REFERENCES public.web_api_applications(id)
        ON DELETE SET NULL,

    service_account_id UUID
        REFERENCES public.web_api_service_accounts(id)
        ON DELETE SET NULL,

    route_id UUID
        REFERENCES public.web_api_routes(id)
        ON DELETE SET NULL,

    request_id TEXT,

    method TEXT NOT NULL,
    path TEXT NOT NULL,

    status_code INTEGER,

    latency_ms INTEGER,

    request_bytes BIGINT,
    response_bytes BIGINT,

    error_code TEXT,
    error_message TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 9. API USAGE
-- ============================================================

CREATE TABLE IF NOT EXISTS public.web_api_usage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    application_id UUID
        REFERENCES public.web_api_applications(id)
        ON DELETE CASCADE,

    service_account_id UUID
        REFERENCES public.web_api_service_accounts(id)
        ON DELETE CASCADE,

    api_version_id UUID
        REFERENCES public.web_api_versions(id)
        ON DELETE SET NULL,

    period_start TIMESTAMPTZ NOT NULL,
    period_end TIMESTAMPTZ NOT NULL,

    request_count BIGINT NOT NULL DEFAULT 0,
    success_count BIGINT NOT NULL DEFAULT 0,
    error_count BIGINT NOT NULL DEFAULT 0,

    total_latency_ms BIGINT NOT NULL DEFAULT 0,

    data_in_bytes BIGINT NOT NULL DEFAULT 0,
    data_out_bytes BIGINT NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (period_end > period_start)
);


-- ============================================================
-- 10. API RATE LIMITS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.web_api_rate_limits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    application_id UUID
        REFERENCES public.web_api_applications(id)
        ON DELETE CASCADE,

    scope_id UUID
        REFERENCES public.web_api_scopes(id)
        ON DELETE CASCADE,

    requests_per_minute INTEGER,
    requests_per_hour INTEGER,
    requests_per_day INTEGER,

    burst_limit INTEGER,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (
        requests_per_minute IS NULL
        OR requests_per_minute > 0
    ),

    CHECK (
        requests_per_hour IS NULL
        OR requests_per_hour > 0
    ),

    CHECK (
        requests_per_day IS NULL
        OR requests_per_day > 0
    ),

    CHECK (
        burst_limit IS NULL
        OR burst_limit > 0
    )
);


-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_web_api_applications_institution
    ON public.web_api_applications(institution_id);

CREATE INDEX IF NOT EXISTS idx_web_api_applications_status
    ON public.web_api_applications(status);

CREATE INDEX IF NOT EXISTS idx_web_api_application_scopes_application
    ON public.web_api_application_scopes(application_id);

CREATE INDEX IF NOT EXISTS idx_web_api_application_scopes_scope
    ON public.web_api_application_scopes(scope_id);

CREATE INDEX IF NOT EXISTS idx_web_api_service_accounts_institution
    ON public.web_api_service_accounts(institution_id);

CREATE INDEX IF NOT EXISTS idx_web_api_service_accounts_application
    ON public.web_api_service_accounts(application_id);

CREATE INDEX IF NOT EXISTS idx_web_api_service_accounts_status
    ON public.web_api_service_accounts(status);

CREATE INDEX IF NOT EXISTS idx_web_api_routes_version
    ON public.web_api_routes(api_version_id);

CREATE INDEX IF NOT EXISTS idx_web_api_routes_resource
    ON public.web_api_routes(resource);

CREATE INDEX IF NOT EXISTS idx_web_api_access_grants_application
    ON public.web_api_access_grants(application_id);

CREATE INDEX IF NOT EXISTS idx_web_api_access_grants_service_account
    ON public.web_api_access_grants(service_account_id);

CREATE INDEX IF NOT EXISTS idx_web_api_access_grants_scope
    ON public.web_api_access_grants(scope_id);

CREATE INDEX IF NOT EXISTS idx_web_api_request_logs_institution
    ON public.web_api_request_logs(institution_id);

CREATE INDEX IF NOT EXISTS idx_web_api_request_logs_application
    ON public.web_api_request_logs(application_id);

CREATE INDEX IF NOT EXISTS idx_web_api_request_logs_created_at
    ON public.web_api_request_logs(created_at);

CREATE INDEX IF NOT EXISTS idx_web_api_request_logs_request_id
    ON public.web_api_request_logs(request_id);

CREATE INDEX IF NOT EXISTS idx_web_api_usage_institution
    ON public.web_api_usage(institution_id);

CREATE INDEX IF NOT EXISTS idx_web_api_usage_application
    ON public.web_api_usage(application_id);

CREATE INDEX IF NOT EXISTS idx_web_api_usage_period
    ON public.web_api_usage(period_start, period_end);

CREATE INDEX IF NOT EXISTS idx_web_api_rate_limits_institution
    ON public.web_api_rate_limits(institution_id);

CREATE INDEX IF NOT EXISTS idx_web_api_rate_limits_application
    ON public.web_api_rate_limits(application_id);


-- ============================================================
-- UPDATED_AT TRIGGERS
-- ============================================================

DROP TRIGGER IF EXISTS trg_web_api_applications_updated_at
ON public.web_api_applications;

CREATE TRIGGER trg_web_api_applications_updated_at
BEFORE UPDATE ON public.web_api_applications
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_web_api_scopes_updated_at
ON public.web_api_scopes;

CREATE TRIGGER trg_web_api_scopes_updated_at
BEFORE UPDATE ON public.web_api_scopes
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_web_api_service_accounts_updated_at
ON public.web_api_service_accounts;

CREATE TRIGGER trg_web_api_service_accounts_updated_at
BEFORE UPDATE ON public.web_api_service_accounts
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_web_api_versions_updated_at
ON public.web_api_versions;

CREATE TRIGGER trg_web_api_versions_updated_at
BEFORE UPDATE ON public.web_api_versions
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_web_api_routes_updated_at
ON public.web_api_routes;

CREATE TRIGGER trg_web_api_routes_updated_at
BEFORE UPDATE ON public.web_api_routes
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_web_api_access_grants_updated_at
ON public.web_api_access_grants;

CREATE TRIGGER trg_web_api_access_grants_updated_at
BEFORE UPDATE ON public.web_api_access_grants
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_web_api_usage_updated_at
ON public.web_api_usage;

CREATE TRIGGER trg_web_api_usage_updated_at
BEFORE UPDATE ON public.web_api_usage
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_web_api_rate_limits_updated_at
ON public.web_api_rate_limits;

CREATE TRIGGER trg_web_api_rate_limits_updated_at
BEFORE UPDATE ON public.web_api_rate_limits
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ============================================================
-- ROW LEVEL SECURITY
-- Backend/service-role controlled.
-- No broad authenticated policies are created here.
-- ============================================================

ALTER TABLE public.web_api_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_api_scopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_api_application_scopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_api_service_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_api_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_api_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_api_access_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_api_request_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_api_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_api_rate_limits ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- SEED CORE API SCOPES
-- ============================================================

INSERT INTO public.web_api_scopes
    (code, name, description, resource, action, is_system)
VALUES
    (
        'academics.read',
        'Read Academics',
        'Read academic data and records.',
        'academics',
        'read',
        TRUE
    ),
    (
        'academics.write',
        'Write Academics',
        'Create and modify academic data.',
        'academics',
        'write',
        TRUE
    ),
    (
        'learn.read',
        'Read Learn',
        'Read learning content and progress.',
        'learn',
        'read',
        TRUE
    ),
    (
        'learn.write',
        'Write Learn',
        'Create and modify learning data.',
        'learn',
        'write',
        TRUE
    ),
    (
        'assess.read',
        'Read Assess',
        'Read assessment data.',
        'assess',
        'read',
        TRUE
    ),
    (
        'assess.write',
        'Write Assess',
        'Create and modify assessment data.',
        'assess',
        'write',
        TRUE
    ),
    (
        'verify.read',
        'Read Verify',
        'Read credential and verification information.',
        'verify',
        'read',
        TRUE
    ),
    (
        'integration.read',
        'Read Integrations',
        'Read integration configuration and status.',
        'integration',
        'read',
        TRUE
    ),
    (
        'integration.write',
        'Write Integrations',
        'Create and modify integrations.',
        'integration',
        'write',
        TRUE
    ),
    (
        'arcade.use',
        'Use ARCADE',
        'Access permitted ARCADE AI capabilities.',
        'arcade',
        'use',
        TRUE
    )
ON CONFLICT (code) DO NOTHING;


-- ============================================================
-- SEED API V1
-- ============================================================

INSERT INTO public.web_api_versions
    (
        name,
        code,
        base_path,
        status,
        release_date,
        description
    )
VALUES
    (
        'API Version 1',
        'v1',
        '/api/v1',
        'active',
        CURRENT_DATE,
        'Initial ACADENCE public API version.'
    )
ON CONFLICT (code) DO NOTHING;


COMMIT;