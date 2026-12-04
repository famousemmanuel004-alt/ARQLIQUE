-- ============================================================================
-- ACADENCE ARCADE — AI FOUNDATION
-- ============================================================================
-- Purpose:
--   Establish the database foundation for ARCADE's AI Gateway.
--
-- Architecture:
--
--   ACADENCE Application
--          |
--          v
--   ARCADE AI Gateway
--          |
--          v
--   Capability Router
--          |
--          v
--   AI Provider / Model
--
-- Providers can include:
--   OpenAI
--   Google Gemini
--   OpenRouter
--   Future providers
--
-- IMPORTANT:
--   Provider API secrets are NOT stored in these tables.
--   Secrets belong in server-side environment/secret management.
-- ============================================================================

BEGIN;


-- ============================================================================
-- 1. AI PROVIDERS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.arcade_ai_providers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    name TEXT NOT NULL,

    description TEXT,

    provider_type TEXT NOT NULL DEFAULT 'external',

    base_url TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_arcade_ai_provider_type
        CHECK (
            provider_type IN (
                'external',
                'local',
                'custom'
            )
        )
);

COMMENT ON TABLE public.arcade_ai_providers IS
'AI providers available to the ACADENCE ARCADE gateway.';


-- ============================================================================
-- 2. AI MODELS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.arcade_ai_models (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    provider_id UUID NOT NULL
        REFERENCES public.arcade_ai_providers(id)
        ON DELETE CASCADE,

    code TEXT NOT NULL,

    name TEXT NOT NULL,

    model_identifier TEXT NOT NULL,

    description TEXT,

    model_type TEXT NOT NULL DEFAULT 'chat',

    context_window INTEGER,

    supports_text BOOLEAN NOT NULL DEFAULT TRUE,

    supports_vision BOOLEAN NOT NULL DEFAULT FALSE,

    supports_audio BOOLEAN NOT NULL DEFAULT FALSE,

    supports_tools BOOLEAN NOT NULL DEFAULT FALSE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_arcade_ai_model_type
        CHECK (
            model_type IN (
                'chat',
                'completion',
                'embedding',
                'image',
                'audio',
                'multimodal',
                'other'
            )
        ),

    CONSTRAINT uq_arcade_ai_model_code
        UNIQUE(provider_id, code)
);

COMMENT ON TABLE public.arcade_ai_models IS
'AI models exposed through the ARCADE AI Gateway.';


-- ============================================================================
-- 3. ARCADE CAPABILITIES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.arcade_capabilities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    name TEXT NOT NULL,

    description TEXT,

    capability_type TEXT NOT NULL DEFAULT 'general',

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_arcade_capability_type
        CHECK (
            capability_type IN (
                'general',
                'chat',
                'reasoning',
                'coding',
                'vision',
                'analysis',
                'summarization',
                'generation',
                'education',
                'automation',
                'other'
            )
        )
);

COMMENT ON TABLE public.arcade_capabilities IS
'Logical AI capabilities that ARCADE can route to suitable models.';


-- ============================================================================
-- 4. MODEL CAPABILITIES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.arcade_model_capabilities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    model_id UUID NOT NULL
        REFERENCES public.arcade_ai_models(id)
        ON DELETE CASCADE,

    capability_id UUID NOT NULL
        REFERENCES public.arcade_capabilities(id)
        ON DELETE CASCADE,

    priority INTEGER NOT NULL DEFAULT 100,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_arcade_model_capability
        UNIQUE(model_id, capability_id),

    CONSTRAINT chk_arcade_model_capability_priority
        CHECK (priority >= 0)
);

COMMENT ON TABLE public.arcade_model_capabilities IS
'Maps AI models to the capabilities they can perform.';


-- ============================================================================
-- 5. ROUTING RULES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.arcade_routing_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    capability_id UUID NOT NULL
        REFERENCES public.arcade_capabilities(id)
        ON DELETE CASCADE,

    model_id UUID NOT NULL
        REFERENCES public.arcade_ai_models(id)
        ON DELETE CASCADE,

    priority INTEGER NOT NULL DEFAULT 100,

    max_context_tokens INTEGER,

    cost_weight NUMERIC(12,4) NOT NULL DEFAULT 1,

    quality_weight NUMERIC(12,4) NOT NULL DEFAULT 1,

    is_fallback BOOLEAN NOT NULL DEFAULT FALSE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_arcade_routing_priority
        CHECK (priority >= 0),

    CONSTRAINT chk_arcade_routing_cost_weight
        CHECK (cost_weight >= 0),

    CONSTRAINT chk_arcade_routing_quality_weight
        CHECK (quality_weight >= 0)
);

COMMENT ON TABLE public.arcade_routing_rules IS
'Controls how ARCADE selects models for requested AI capabilities.';


-- ============================================================================
-- 6. AI REQUESTS
-- ============================================================================
-- Stores request metadata.
--
-- IMPORTANT:
--   Do not store raw user prompts or sensitive generated content here.
--   Content storage will be handled separately with appropriate retention
--   and privacy controls.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.arcade_ai_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE SET NULL,

    user_id UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    capability_id UUID
        REFERENCES public.arcade_capabilities(id)
        ON DELETE SET NULL,

    provider_id UUID
        REFERENCES public.arcade_ai_providers(id)
        ON DELETE SET NULL,

    model_id UUID
        REFERENCES public.arcade_ai_models(id)
        ON DELETE SET NULL,

    request_status TEXT NOT NULL DEFAULT 'queued',

    request_source TEXT,

    started_at TIMESTAMPTZ,

    completed_at TIMESTAMPTZ,

    latency_ms INTEGER,

    input_tokens INTEGER,

    output_tokens INTEGER,

    total_tokens INTEGER,

    estimated_cost NUMERIC(14,8),

    error_code TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_arcade_request_status
        CHECK (
            request_status IN (
                'queued',
                'processing',
                'completed',
                'failed',
                'cancelled'
            )
        )
);

COMMENT ON TABLE public.arcade_ai_requests IS
'Metadata and usage information for AI requests processed through ARCADE.';


-- ============================================================================
-- 7. AI USAGE
-- ============================================================================
-- Aggregated usage records allow billing, quotas and analytics without
-- repeatedly calculating usage from individual requests.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.arcade_ai_usage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE SET NULL,

    user_id UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    provider_id UUID
        REFERENCES public.arcade_ai_providers(id)
        ON DELETE SET NULL,

    model_id UUID
        REFERENCES public.arcade_ai_models(id)
        ON DELETE SET NULL,

    capability_id UUID
        REFERENCES public.arcade_capabilities(id)
        ON DELETE SET NULL,

    request_count INTEGER NOT NULL DEFAULT 0,

    input_tokens BIGINT NOT NULL DEFAULT 0,

    output_tokens BIGINT NOT NULL DEFAULT 0,

    total_tokens BIGINT NOT NULL DEFAULT 0,

    estimated_cost NUMERIC(16,8) NOT NULL DEFAULT 0,

    usage_date DATE NOT NULL DEFAULT CURRENT_DATE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_arcade_usage_request_count
        CHECK (request_count >= 0),

    CONSTRAINT chk_arcade_usage_input_tokens
        CHECK (input_tokens >= 0),

    CONSTRAINT chk_arcade_usage_output_tokens
        CHECK (output_tokens >= 0),

    CONSTRAINT chk_arcade_usage_total_tokens
        CHECK (total_tokens >= 0),

    CONSTRAINT chk_arcade_usage_cost
        CHECK (estimated_cost >= 0)
);

COMMENT ON TABLE public.arcade_ai_usage IS
'Aggregated ARCADE AI usage for quotas, billing and analytics.';


-- ============================================================================
-- 8. INSTITUTION AI QUOTAS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.arcade_ai_quotas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    capability_id UUID
        REFERENCES public.arcade_capabilities(id)
        ON DELETE CASCADE,

    period_type TEXT NOT NULL DEFAULT 'monthly',

    token_limit BIGINT,

    request_limit BIGINT,

    current_tokens BIGINT NOT NULL DEFAULT 0,

    current_requests BIGINT NOT NULL DEFAULT 0,

    starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    ends_at TIMESTAMPTZ,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_arcade_quota_period
        CHECK (
            period_type IN (
                'daily',
                'weekly',
                'monthly',
                'yearly'
            )
        ),

    CONSTRAINT chk_arcade_quota_token_limit
        CHECK (
            token_limit IS NULL OR token_limit >= 0
        ),

    CONSTRAINT chk_arcade_quota_request_limit
        CHECK (
            request_limit IS NULL OR request_limit >= 0
        ),

    CONSTRAINT chk_arcade_quota_current_tokens
        CHECK (current_tokens >= 0),

    CONSTRAINT chk_arcade_quota_current_requests
        CHECK (current_requests >= 0)
);

COMMENT ON TABLE public.arcade_ai_quotas IS
'Institution-level AI usage limits for ARCADE.';


-- ============================================================================
-- 9. ARCADE API / GATEWAY AUDIT
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.arcade_gateway_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE SET NULL,

    user_id UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    request_id UUID
        REFERENCES public.arcade_ai_requests(id)
        ON DELETE SET NULL,

    action TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'success',

    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_arcade_gateway_audit_status
        CHECK (
            status IN (
                'success',
                'failure',
                'blocked'
            )
        )
);

COMMENT ON TABLE public.arcade_gateway_audit_logs IS
'Audit trail for security and operational events within the ARCADE AI Gateway.';


-- ============================================================================
-- 10. INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_arcade_ai_models_provider
ON public.arcade_ai_models(provider_id);

CREATE INDEX IF NOT EXISTS idx_arcade_ai_models_active
ON public.arcade_ai_models(is_active);

CREATE INDEX IF NOT EXISTS idx_arcade_model_capabilities_model
ON public.arcade_model_capabilities(model_id);

CREATE INDEX IF NOT EXISTS idx_arcade_model_capabilities_capability
ON public.arcade_model_capabilities(capability_id);

CREATE INDEX IF NOT EXISTS idx_arcade_routing_rules_capability
ON public.arcade_routing_rules(capability_id);

CREATE INDEX IF NOT EXISTS idx_arcade_routing_rules_model
ON public.arcade_routing_rules(model_id);

CREATE INDEX IF NOT EXISTS idx_arcade_routing_rules_priority
ON public.arcade_routing_rules(priority);

CREATE INDEX IF NOT EXISTS idx_arcade_ai_requests_institution
ON public.arcade_ai_requests(institution_id);

CREATE INDEX IF NOT EXISTS idx_arcade_ai_requests_user
ON public.arcade_ai_requests(user_id);

CREATE INDEX IF NOT EXISTS idx_arcade_ai_requests_status
ON public.arcade_ai_requests(request_status);

CREATE INDEX IF NOT EXISTS idx_arcade_ai_requests_created
ON public.arcade_ai_requests(created_at);

CREATE INDEX IF NOT EXISTS idx_arcade_ai_usage_institution_date
ON public.arcade_ai_usage(institution_id, usage_date);

CREATE INDEX IF NOT EXISTS idx_arcade_ai_usage_model_date
ON public.arcade_ai_usage(model_id, usage_date);

CREATE INDEX IF NOT EXISTS idx_arcade_ai_quotas_institution
ON public.arcade_ai_quotas(institution_id);

CREATE INDEX IF NOT EXISTS idx_arcade_gateway_audit_institution
ON public.arcade_gateway_audit_logs(institution_id);

CREATE INDEX IF NOT EXISTS idx_arcade_gateway_audit_request
ON public.arcade_gateway_audit_logs(request_id);

CREATE INDEX IF NOT EXISTS idx_arcade_gateway_audit_created
ON public.arcade_gateway_audit_logs(created_at);


-- ============================================================================
-- 11. UPDATED_AT TRIGGERS
-- ============================================================================

DROP TRIGGER IF EXISTS set_arcade_ai_providers_updated_at
ON public.arcade_ai_providers;

CREATE TRIGGER set_arcade_ai_providers_updated_at
BEFORE UPDATE ON public.arcade_ai_providers
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS set_arcade_ai_models_updated_at
ON public.arcade_ai_models;

CREATE TRIGGER set_arcade_ai_models_updated_at
BEFORE UPDATE ON public.arcade_ai_models
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS set_arcade_capabilities_updated_at
ON public.arcade_capabilities;

CREATE TRIGGER set_arcade_capabilities_updated_at
BEFORE UPDATE ON public.arcade_capabilities
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS set_arcade_routing_rules_updated_at
ON public.arcade_routing_rules;

CREATE TRIGGER set_arcade_routing_rules_updated_at
BEFORE UPDATE ON public.arcade_routing_rules
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS set_arcade_ai_requests_updated_at
ON public.arcade_ai_requests;

CREATE TRIGGER set_arcade_ai_requests_updated_at
BEFORE UPDATE ON public.arcade_ai_requests
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS set_arcade_ai_usage_updated_at
ON public.arcade_ai_usage;

CREATE TRIGGER set_arcade_ai_usage_updated_at
BEFORE UPDATE ON public.arcade_ai_usage
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS set_arcade_ai_quotas_updated_at
ON public.arcade_ai_quotas;

CREATE TRIGGER set_arcade_ai_quotas_updated_at
BEFORE UPDATE ON public.arcade_ai_quotas
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ============================================================================
-- 12. SEED INITIAL AI PROVIDERS
-- ============================================================================
-- These are provider definitions only.
-- NO API KEYS ARE STORED HERE.
-- ============================================================================

INSERT INTO public.arcade_ai_providers
    (
        code,
        name,
        description,
        provider_type
    )
VALUES
(
    'openai',
    'OpenAI',
    'OpenAI AI models.',
    'external'
),
(
    'google',
    'Google Gemini',
    'Google Gemini AI models.',
    'external'
),
(
    'openrouter',
    'OpenRouter',
    'Multi-provider AI model routing service.',
    'external'
)
ON CONFLICT (code) DO NOTHING;


-- ============================================================================
-- 13. SEED INITIAL CAPABILITIES
-- ============================================================================

INSERT INTO public.arcade_capabilities
    (
        code,
        name,
        description,
        capability_type
    )
VALUES
(
    'chat',
    'AI Chat',
    'General conversational AI.',
    'chat'
),
(
    'reasoning',
    'Reasoning',
    'Complex reasoning and problem solving.',
    'reasoning'
),
(
    'coding',
    'Coding',
    'Software development and programming assistance.',
    'coding'
),
(
    'analysis',
    'Analysis',
    'Analysis of structured and unstructured information.',
    'analysis'
),
(
    'education',
    'Education',
    'Educational assistance and academic support.',
    'education'
),
(
    'summarization',
    'Summarization',
    'Summarization of documents and information.',
    'summarization'
),
(
    'generation',
    'Content Generation',
    'Generation of useful text and other supported content.',
    'generation'
),
(
    'vision',
    'Vision',
    'Analysis of supported visual inputs.',
    'vision'
),
(
    'automation',
    'Automation',
    'AI-powered workflow and task automation.',
    'automation'
)
ON CONFLICT (code) DO NOTHING;


-- ============================================================================
-- 14. ENABLE RLS
-- ============================================================================
-- Phase 1 deliberately creates NO authenticated policies here.
-- Gateway/backend operations will use controlled server-side access.
--
-- This prevents ordinary client-side users from directly manipulating
-- provider, routing, quota or usage infrastructure.
-- ============================================================================

ALTER TABLE public.arcade_ai_providers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.arcade_ai_models ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.arcade_capabilities ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.arcade_model_capabilities ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.arcade_routing_rules ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.arcade_ai_requests ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.arcade_ai_usage ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.arcade_ai_quotas ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.arcade_gateway_audit_logs ENABLE ROW LEVEL SECURITY;


-- ============================================================================
-- COMPLETE
-- ============================================================================

COMMIT;