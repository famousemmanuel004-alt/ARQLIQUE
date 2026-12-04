BEGIN;

-- ============================================================
-- ACADENCE ARCADE
-- AI GATEWAY FOUNDATION
-- ============================================================

-- ------------------------------------------------------------
-- 1. AI Gateway Configurations
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.arcade_gateway_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name TEXT NOT NULL,
    description TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    default_provider_id UUID
        REFERENCES public.arcade_ai_providers(id)
        ON DELETE SET NULL,

    default_model_id UUID
        REFERENCES public.arcade_ai_models(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT arcade_gateway_configs_name_unique
        UNIQUE (name)
);


-- ------------------------------------------------------------
-- 2. Gateway Provider Configurations
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.arcade_gateway_provider_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    provider_id UUID NOT NULL
        REFERENCES public.arcade_ai_providers(id)
        ON DELETE CASCADE,

    gateway_config_id UUID NOT NULL
        REFERENCES public.arcade_gateway_configs(id)
        ON DELETE CASCADE,

    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,

    priority INTEGER NOT NULL DEFAULT 100,

    timeout_ms INTEGER NOT NULL DEFAULT 60000,

    max_retries INTEGER NOT NULL DEFAULT 2,

    supports_streaming BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT arcade_gateway_provider_configs_unique
        UNIQUE (gateway_config_id, provider_id),

    CONSTRAINT arcade_gateway_provider_configs_priority_check
        CHECK (priority >= 0),

    CONSTRAINT arcade_gateway_provider_configs_timeout_check
        CHECK (timeout_ms > 0),

    CONSTRAINT arcade_gateway_provider_configs_retries_check
        CHECK (max_retries >= 0)
);


-- ------------------------------------------------------------
-- 3. Gateway Capability Configuration
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.arcade_gateway_capability_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    gateway_config_id UUID NOT NULL
        REFERENCES public.arcade_gateway_configs(id)
        ON DELETE CASCADE,

    capability_id UUID NOT NULL
        REFERENCES public.arcade_capabilities(id)
        ON DELETE CASCADE,

    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,

    default_model_id UUID
        REFERENCES public.arcade_ai_models(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT arcade_gateway_capability_configs_unique
        UNIQUE (gateway_config_id, capability_id)
);


-- ------------------------------------------------------------
-- 4. Gateway Request Attempts
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.arcade_gateway_request_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    request_id UUID NOT NULL
        REFERENCES public.arcade_ai_requests(id)
        ON DELETE CASCADE,

    provider_id UUID
        REFERENCES public.arcade_ai_providers(id)
        ON DELETE SET NULL,

    model_id UUID
        REFERENCES public.arcade_ai_models(id)
        ON DELETE SET NULL,

    attempt_number INTEGER NOT NULL,

    status TEXT NOT NULL DEFAULT 'started',

    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    completed_at TIMESTAMPTZ,

    latency_ms INTEGER,

    input_tokens BIGINT DEFAULT 0,

    output_tokens BIGINT DEFAULT 0,

    total_tokens BIGINT DEFAULT 0,

    estimated_cost NUMERIC(18,8) DEFAULT 0,

    error_code TEXT,

    error_message TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT arcade_gateway_request_attempts_status_check
        CHECK (
            status IN (
                'started',
                'success',
                'failed',
                'timeout',
                'cancelled'
            )
        ),

    CONSTRAINT arcade_gateway_request_attempts_number_check
        CHECK (attempt_number > 0)
);


-- ------------------------------------------------------------
-- 5. Gateway Rate Limits
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.arcade_gateway_rate_limits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    capability_id UUID
        REFERENCES public.arcade_capabilities(id)
        ON DELETE CASCADE,

    requests_per_minute INTEGER NOT NULL DEFAULT 30,

    requests_per_hour INTEGER NOT NULL DEFAULT 500,

    tokens_per_minute BIGINT NOT NULL DEFAULT 100000,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT arcade_gateway_rate_limits_unique
        UNIQUE (institution_id, capability_id),

    CONSTRAINT arcade_gateway_rate_limits_rpm_check
        CHECK (requests_per_minute > 0),

    CONSTRAINT arcade_gateway_rate_limits_rph_check
        CHECK (requests_per_hour > 0),

    CONSTRAINT arcade_gateway_rate_limits_tpm_check
        CHECK (tokens_per_minute > 0)
);


-- ------------------------------------------------------------
-- 6. Gateway Block Rules
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.arcade_gateway_block_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name TEXT NOT NULL,

    description TEXT,

    rule_type TEXT NOT NULL,

    pattern TEXT,

    action TEXT NOT NULL DEFAULT 'block',

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    priority INTEGER NOT NULL DEFAULT 100,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT arcade_gateway_block_rules_type_check
        CHECK (
            rule_type IN (
                'capability',
                'provider',
                'model',
                'request_source',
                'content',
                'institution'
            )
        ),

    CONSTRAINT arcade_gateway_block_rules_action_check
        CHECK (
            action IN (
                'block',
                'warn',
                'log'
            )
        )
);


-- ------------------------------------------------------------
-- 7. Gateway API Clients
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.arcade_gateway_clients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    client_type TEXT NOT NULL DEFAULT 'internal',

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    allowed_capabilities JSONB NOT NULL DEFAULT '[]'::JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT arcade_gateway_clients_type_check
        CHECK (
            client_type IN (
                'internal',
                'web',
                'mobile',
                'api',
                'integration'
            )
        )
);


-- ------------------------------------------------------------
-- 8. Gateway Health Checks
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.arcade_gateway_health_checks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    provider_id UUID
        REFERENCES public.arcade_ai_providers(id)
        ON DELETE CASCADE,

    model_id UUID
        REFERENCES public.arcade_ai_models(id)
        ON DELETE SET NULL,

    status TEXT NOT NULL,

    response_time_ms INTEGER,

    checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    error_code TEXT,

    error_message TEXT,

    CONSTRAINT arcade_gateway_health_checks_status_check
        CHECK (
            status IN (
                'healthy',
                'degraded',
                'unhealthy'
            )
        )
);


-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_arcade_gateway_provider_configs_provider
ON public.arcade_gateway_provider_configs(provider_id);

CREATE INDEX IF NOT EXISTS idx_arcade_gateway_provider_configs_gateway
ON public.arcade_gateway_provider_configs(gateway_config_id);

CREATE INDEX IF NOT EXISTS idx_arcade_gateway_capability_configs_gateway
ON public.arcade_gateway_capability_configs(gateway_config_id);

CREATE INDEX IF NOT EXISTS idx_arcade_gateway_capability_configs_capability
ON public.arcade_gateway_capability_configs(capability_id);

CREATE INDEX IF NOT EXISTS idx_arcade_gateway_request_attempts_request
ON public.arcade_gateway_request_attempts(request_id);

CREATE INDEX IF NOT EXISTS idx_arcade_gateway_request_attempts_provider
ON public.arcade_gateway_request_attempts(provider_id);

CREATE INDEX IF NOT EXISTS idx_arcade_gateway_rate_limits_institution
ON public.arcade_gateway_rate_limits(institution_id);

CREATE INDEX IF NOT EXISTS idx_arcade_gateway_block_rules_active
ON public.arcade_gateway_block_rules(is_active, priority);

CREATE INDEX IF NOT EXISTS idx_arcade_gateway_clients_institution
ON public.arcade_gateway_clients(institution_id);

CREATE INDEX IF NOT EXISTS idx_arcade_gateway_health_provider
ON public.arcade_gateway_health_checks(provider_id);

CREATE INDEX IF NOT EXISTS idx_arcade_gateway_health_checked
ON public.arcade_gateway_health_checks(checked_at DESC);


-- ============================================================
-- UPDATED_AT TRIGGERS
-- ============================================================

DROP TRIGGER IF EXISTS trg_arcade_gateway_configs_updated_at
ON public.arcade_gateway_configs;

CREATE TRIGGER trg_arcade_gateway_configs_updated_at
BEFORE UPDATE ON public.arcade_gateway_configs
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_arcade_gateway_provider_configs_updated_at
ON public.arcade_gateway_provider_configs;

CREATE TRIGGER trg_arcade_gateway_provider_configs_updated_at
BEFORE UPDATE ON public.arcade_gateway_provider_configs
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_arcade_gateway_capability_configs_updated_at
ON public.arcade_gateway_capability_configs;

CREATE TRIGGER trg_arcade_gateway_capability_configs_updated_at
BEFORE UPDATE ON public.arcade_gateway_capability_configs
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_arcade_gateway_rate_limits_updated_at
ON public.arcade_gateway_rate_limits;

CREATE TRIGGER trg_arcade_gateway_rate_limits_updated_at
BEFORE UPDATE ON public.arcade_gateway_rate_limits
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_arcade_gateway_block_rules_updated_at
ON public.arcade_gateway_block_rules;

CREATE TRIGGER trg_arcade_gateway_block_rules_updated_at
BEFORE UPDATE ON public.arcade_gateway_block_rules
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_arcade_gateway_clients_updated_at
ON public.arcade_gateway_clients;

CREATE TRIGGER trg_arcade_gateway_clients_updated_at
BEFORE UPDATE ON public.arcade_gateway_clients
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.arcade_gateway_configs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.arcade_gateway_provider_configs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.arcade_gateway_capability_configs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.arcade_gateway_request_attempts ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.arcade_gateway_rate_limits ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.arcade_gateway_block_rules ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.arcade_gateway_clients ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.arcade_gateway_health_checks ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- SECURITY NOTE
-- ============================================================
-- No authenticated-user policies are created here.
--
-- ARCADE Gateway configuration and provider routing are
-- backend/service-role controlled.
--
-- API keys and provider secrets MUST NOT be stored in these
-- tables or exposed to the React frontend.
--
-- Secrets will be supplied through backend environment
-- variables / secure secret storage.
-- ============================================================


-- ============================================================
-- DEFAULT GATEWAY CONFIGURATION
-- ============================================================

INSERT INTO public.arcade_gateway_configs (
    name,
    description,
    is_active
)
VALUES (
    'default',
    'Default ACADENCE ARCADE AI Gateway configuration',
    TRUE
)
ON CONFLICT (name) DO NOTHING;


COMMIT;