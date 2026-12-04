-- ============================================================================
-- ACADENCE PLATFORM — PRODUCTS & ENTITLEMENTS
-- Migration: 20260906130113_platform_products_entitlements.sql
-- ============================================================================
--
-- Purpose:
--   Establish the commercial/product foundation for the ACADENCE ecosystem.
--
-- Products can be:
--   - enabled together as one ecosystem
--   - sold independently
--   - attached to institution subscriptions
--   - controlled through feature entitlements
--
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. PLATFORM PRODUCTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    name TEXT NOT NULL,

    description TEXT,

    product_type TEXT NOT NULL DEFAULT 'platform',

    is_core BOOLEAN NOT NULL DEFAULT FALSE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_products_product_type
        CHECK (
            product_type IN (
                'platform',
                'module',
                'service',
                'addon'
            )
        )
);

COMMENT ON TABLE public.products IS
'Products and independently sellable services within the ACADENCE ecosystem.';

COMMENT ON COLUMN public.products.code IS
'Stable machine-readable product identifier.';

COMMENT ON COLUMN public.products.is_core IS
'Indicates whether the product is part of the core ACADENCE ecosystem.';


-- ============================================================================
-- 2. PRODUCT FEATURES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.product_features (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_id UUID NOT NULL
        REFERENCES public.products(id)
        ON DELETE CASCADE,

    code TEXT NOT NULL,

    name TEXT NOT NULL,

    description TEXT,

    feature_type TEXT NOT NULL DEFAULT 'boolean',

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_product_features_type
        CHECK (
            feature_type IN (
                'boolean',
                'limit',
                'metered'
            )
        ),

    CONSTRAINT uq_product_feature_code
        UNIQUE(product_id, code)
);

COMMENT ON TABLE public.product_features IS
'Individual capabilities that can be granted through product plans or entitlements.';


-- ============================================================================
-- 3. PRODUCT PLANS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.product_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_id UUID NOT NULL
        REFERENCES public.products(id)
        ON DELETE CASCADE,

    code TEXT NOT NULL,

    name TEXT NOT NULL,

    description TEXT,

    billing_interval TEXT NOT NULL DEFAULT 'monthly',

    price_amount NUMERIC(14,2) NOT NULL DEFAULT 0,

    currency TEXT NOT NULL DEFAULT 'NGN',

    is_free BOOLEAN NOT NULL DEFAULT FALSE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_product_plans_interval
        CHECK (
            billing_interval IN (
                'one_time',
                'monthly',
                'quarterly',
                'yearly'
            )
        ),

    CONSTRAINT chk_product_plans_price
        CHECK (price_amount >= 0),

    CONSTRAINT uq_product_plan_code
        UNIQUE(product_id, code)
);

COMMENT ON TABLE public.product_plans IS
'Commercial plans available for ACADENCE products.';


-- ============================================================================
-- 4. PLAN FEATURES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.product_plan_features (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    plan_id UUID NOT NULL
        REFERENCES public.product_plans(id)
        ON DELETE CASCADE,

    feature_id UUID NOT NULL
        REFERENCES public.product_features(id)
        ON DELETE CASCADE,

    enabled BOOLEAN NOT NULL DEFAULT TRUE,

    limit_value NUMERIC(14,2),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_plan_feature
        UNIQUE(plan_id, feature_id)
);

COMMENT ON TABLE public.product_plan_features IS
'Defines which features and limits are included in each product plan.';


-- ============================================================================
-- 5. INSTITUTION PRODUCT SUBSCRIPTIONS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.institution_product_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    product_id UUID NOT NULL
        REFERENCES public.products(id)
        ON DELETE RESTRICT,

    plan_id UUID
        REFERENCES public.product_plans(id)
        ON DELETE SET NULL,

    status TEXT NOT NULL DEFAULT 'active',

    starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    ends_at TIMESTAMPTZ,

    auto_renew BOOLEAN NOT NULL DEFAULT TRUE,

    external_subscription_id TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_institution_product_subscription_status
        CHECK (
            status IN (
                'trialing',
                'active',
                'past_due',
                'paused',
                'cancelled',
                'expired'
            )
        )
);

COMMENT ON TABLE public.institution_product_subscriptions IS
'Connects institutions to ACADENCE products and their commercial plans.';


-- ============================================================================
-- 6. INSTITUTION FEATURE ENTITLEMENTS
-- ============================================================================
-- This allows individual features to be granted, restricted, or overridden
-- independently of the commercial plan.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.institution_entitlements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    feature_id UUID NOT NULL
        REFERENCES public.product_features(id)
        ON DELETE CASCADE,

    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,

    limit_value NUMERIC(14,2),

    starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    ends_at TIMESTAMPTZ,

    source TEXT NOT NULL DEFAULT 'subscription',

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_institution_entitlement_source
        CHECK (
            source IN (
                'subscription',
                'manual',
                'trial',
                'promotion',
                'system'
            )
        )
);

COMMENT ON TABLE public.institution_entitlements IS
'Effective institution-level feature access and usage limits.';


-- ============================================================================
-- 7. INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_products_active
ON public.products(is_active);

CREATE INDEX IF NOT EXISTS idx_product_features_product
ON public.product_features(product_id);

CREATE INDEX IF NOT EXISTS idx_product_features_active
ON public.product_features(is_active);

CREATE INDEX IF NOT EXISTS idx_product_plans_product
ON public.product_plans(product_id);

CREATE INDEX IF NOT EXISTS idx_product_plans_active
ON public.product_plans(is_active);

CREATE INDEX IF NOT EXISTS idx_plan_features_plan
ON public.product_plan_features(plan_id);

CREATE INDEX IF NOT EXISTS idx_plan_features_feature
ON public.product_plan_features(feature_id);

CREATE INDEX IF NOT EXISTS idx_institution_product_subscriptions_institution
ON public.institution_product_subscriptions(institution_id);

CREATE INDEX IF NOT EXISTS idx_institution_product_subscriptions_product
ON public.institution_product_subscriptions(product_id);

CREATE INDEX IF NOT EXISTS idx_institution_product_subscriptions_status
ON public.institution_product_subscriptions(status);

CREATE INDEX IF NOT EXISTS idx_institution_entitlements_institution
ON public.institution_entitlements(institution_id);

CREATE INDEX IF NOT EXISTS idx_institution_entitlements_feature
ON public.institution_entitlements(feature_id);


-- ============================================================================
-- 8. UPDATED_AT TRIGGERS
-- ============================================================================

DROP TRIGGER IF EXISTS set_products_updated_at
ON public.products;

CREATE TRIGGER set_products_updated_at
BEFORE UPDATE ON public.products
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS set_product_features_updated_at
ON public.product_features;

CREATE TRIGGER set_product_features_updated_at
BEFORE UPDATE ON public.product_features
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS set_product_plans_updated_at
ON public.product_plans;

CREATE TRIGGER set_product_plans_updated_at
BEFORE UPDATE ON public.product_plans
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS set_product_plan_features_updated_at
ON public.product_plan_features;

CREATE TRIGGER set_product_plan_features_updated_at
BEFORE UPDATE ON public.product_plan_features
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS set_institution_product_subscriptions_updated_at
ON public.institution_product_subscriptions;

CREATE TRIGGER set_institution_product_subscriptions_updated_at
BEFORE UPDATE ON public.institution_product_subscriptions
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS set_institution_entitlements_updated_at
ON public.institution_entitlements;

CREATE TRIGGER set_institution_entitlements_updated_at
BEFORE UPDATE ON public.institution_entitlements
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ============================================================================
-- 9. SEED CORE ACADENCE PRODUCTS
-- ============================================================================

INSERT INTO public.products
    (code, name, description, product_type, is_core)
VALUES
(
    'academics',
    'ACADENCE Academics',
    'Core academic and school management platform.',
    'platform',
    TRUE
),
(
    'learn',
    'ACADENCE Learn',
    'Learning management and digital learning platform.',
    'platform',
    TRUE
),
(
    'assess',
    'ACADENCE Assess',
    'Assessment, examinations, grading and evaluation platform.',
    'platform',
    TRUE
),
(
    'verify',
    'ACADENCE Verify',
    'Academic credential and institutional verification services.',
    'service',
    TRUE
),
(
    'arcade',
    'ACADENCE ARCADE',
    'AI-powered intelligent workspace and automation platform.',
    'platform',
    TRUE
),
(
    'integration',
    'ACADENCE Integration Platform',
    'APIs, webhooks and third-party integrations.',
    'service',
    TRUE
),
(
    'web_services',
    'ACADENCE Web Services',
    'Public-facing web and digital services for institutions.',
    'service',
    TRUE
)
ON CONFLICT (code) DO NOTHING;


-- ============================================================================
-- 10. SEED INITIAL CORE FEATURES
-- ============================================================================

INSERT INTO public.product_features
    (product_id, code, name, description, feature_type)
SELECT
    p.id,
    'core_access',
    'Core Product Access',
    'Access to the product.',
    'boolean'
FROM public.products p
WHERE p.code IN (
    'academics',
    'learn',
    'assess',
    'verify',
    'arcade',
    'integration',
    'web_services'
)
ON CONFLICT (product_id, code) DO NOTHING;


-- ============================================================================
-- 11. SEED INITIAL PLANS
-- ============================================================================

INSERT INTO public.product_plans
    (
        product_id,
        code,
        name,
        description,
        billing_interval,
        price_amount,
        currency,
        is_free
    )
SELECT
    p.id,
    'free',
    'Free',
    'Entry-level access to the product.',
    'monthly',
    0,
    'NGN',
    TRUE
FROM public.products p
WHERE p.is_core = TRUE
ON CONFLICT (product_id, code) DO NOTHING;


-- ============================================================================
-- 12. CONNECT FREE PLANS TO CORE ACCESS
-- ============================================================================

INSERT INTO public.product_plan_features
    (
        plan_id,
        feature_id,
        enabled
    )
SELECT
    pp.id,
    pf.id,
    TRUE
FROM public.product_plans pp
JOIN public.product_features pf
    ON pf.product_id = pp.product_id
   AND pf.code = 'core_access'
WHERE pp.code = 'free'
ON CONFLICT (plan_id, feature_id) DO NOTHING;


-- ============================================================================
-- 13. TABLE COMMENTS
-- ============================================================================

COMMENT ON TABLE public.institution_product_subscriptions IS
'Institution subscriptions. Products may be activated independently or bundled.';

COMMENT ON TABLE public.institution_entitlements IS
'Final institution-level feature permissions and limits used by application services.';


-- ============================================================================
-- COMPLETE
-- ============================================================================

COMMIT;