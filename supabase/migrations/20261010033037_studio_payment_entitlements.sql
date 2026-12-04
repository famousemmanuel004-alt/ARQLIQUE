BEGIN;

-- ============================================================
-- ACADENCE STUDIO
-- PAYMENT ENTITLEMENTS AND ACCESS PROVISIONING
--
-- Features:
-- 1. Payment entitlement ledger.
-- 2. Idempotent payment-to-enrolment processing.
-- 3. Paid-package validation.
-- 4. Enrolment capacity enforcement.
-- 5. Protection against duplicate payment references.
-- 6. Controlled access revocation.
-- 7. Service-role-only provisioning functions.
--
-- SECURITY REQUIREMENT:
-- The shared ACADENCE payment service must verify payment
-- status, amount, currency, and ownership BEFORE granting
-- an entitlement through this migration.
-- ============================================================


-- ============================================================
-- 1. PAYMENT ENTITLEMENT LEDGER
-- ============================================================

CREATE TABLE IF NOT EXISTS public.studio_payment_entitlements (
    id UUID PRIMARY KEY DEFAULT extensions.gen_random_uuid(),

    studio_id UUID NOT NULL
        REFERENCES public.studio_workspaces(id)
        ON DELETE RESTRICT,

    offering_id UUID NOT NULL
        REFERENCES public.studio_offerings(id)
        ON DELETE RESTRICT,

    package_id UUID NOT NULL
        REFERENCES public.studio_offering_packages(id)
        ON DELETE RESTRICT,

    user_id UUID NOT NULL,

    enrolment_id UUID NOT NULL
        REFERENCES public.studio_enrolments(id)
        ON DELETE RESTRICT,

    -- Reference supplied by the shared payment infrastructure.
    -- It is intentionally not coupled to an unverified payments
    -- table schema.
    payment_reference TEXT NOT NULL,

    amount_paid NUMERIC(14, 2) NOT NULL
        CHECK (amount_paid >= 0),

    currency TEXT NOT NULL
        CHECK (currency ~ '^[A-Z]{3}$'),

    entitlement_status TEXT NOT NULL DEFAULT 'active'
        CHECK (
            entitlement_status IN (
                'active',
                'revoked',
                'expired',
                'refunded'
            )
        ),

    granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,

    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT studio_payment_entitlements_payment_reference_key
        UNIQUE (payment_reference),

    CONSTRAINT studio_payment_entitlements_enrolment_key
        UNIQUE (enrolment_id)
);


CREATE INDEX IF NOT EXISTS
    studio_payment_entitlements_user_idx
ON public.studio_payment_entitlements(user_id);


CREATE INDEX IF NOT EXISTS
    studio_payment_entitlements_studio_idx
ON public.studio_payment_entitlements(studio_id);


CREATE INDEX IF NOT EXISTS
    studio_payment_entitlements_status_idx
ON public.studio_payment_entitlements(entitlement_status);


CREATE INDEX IF NOT EXISTS
    studio_payment_entitlements_expiry_idx
ON public.studio_payment_entitlements(expires_at)
WHERE entitlement_status = 'active';


ALTER TABLE public.studio_payment_entitlements
ENABLE ROW LEVEL SECURITY;


-- No direct client-side writes.
-- Payment provisioning is performed through privileged functions.

REVOKE ALL ON TABLE public.studio_payment_entitlements
FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 2. GRANT ACCESS AFTER VERIFIED PAYMENT
--
-- Call this only from trusted server-side payment processing
-- after the shared payment system confirms successful payment.
--
-- The function does not independently verify a transaction
-- against the payments table because that schema has not yet
-- been established here.
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_grant_paid_access(
    p_payment_reference TEXT,
    p_user_id UUID,
    p_offering_id UUID,
    p_package_id UUID,
    p_amount_paid NUMERIC,
    p_currency TEXT,
    p_metadata JSONB DEFAULT '{}'::JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_studio_id UUID;
    v_offering_status TEXT;
    v_workspace_status TEXT;
    v_capacity INTEGER;
    v_enrolment_count BIGINT;

    v_package_offering_id UUID;
    v_package_price NUMERIC;
    v_package_currency TEXT;
    v_package_model TEXT;
    v_package_active BOOLEAN;
    v_access_duration_days INTEGER;

    v_existing_entitlement UUID;
    v_enrolment_id UUID;
    v_entitlement_id UUID;
    v_expiry TIMESTAMPTZ;
BEGIN
    -- Reject ordinary authenticated users.
    -- This function is intended for trusted backend callers.
    IF COALESCE(auth.role(), '') <> 'service_role' THEN
        RAISE EXCEPTION
            'Only the trusted payment service can grant paid access.';
    END IF;

    IF p_payment_reference IS NULL
       OR length(trim(p_payment_reference)) = 0
       OR length(p_payment_reference) > 255
    THEN
        RAISE EXCEPTION 'A valid payment reference is required.';
    END IF;

    IF p_user_id IS NULL
       OR p_offering_id IS NULL
       OR p_package_id IS NULL
    THEN
        RAISE EXCEPTION
            'User, offering and package are required.';
    END IF;

    IF p_amount_paid IS NULL OR p_amount_paid <= 0 THEN
        RAISE EXCEPTION
            'Paid access requires a positive payment amount.';
    END IF;

    IF p_currency IS NULL
       OR upper(trim(p_currency)) !~ '^[A-Z]{3}$'
    THEN
        RAISE EXCEPTION 'A valid currency code is required.';
    END IF;

    -- Serialize processing of the same payment reference.
    PERFORM pg_advisory_xact_lock(
        hashtextextended(trim(p_payment_reference), 0)
    );

    -- Idempotency: a payment already processed cannot grant
    -- a second entitlement.
    SELECT e.id
    INTO v_existing_entitlement
    FROM public.studio_payment_entitlements AS e
    WHERE e.payment_reference = trim(p_payment_reference);

    IF FOUND THEN
        RETURN v_existing_entitlement;
    END IF;

    -- Lock the offering to protect capacity checks.
    SELECT
        o.studio_id,
        o.status,
        o.capacity,
        w.status
    INTO
        v_studio_id,
        v_offering_status,
        v_capacity,
        v_workspace_status
    FROM public.studio_offerings AS o
    JOIN public.studio_workspaces AS w
      ON w.id = o.studio_id
    WHERE o.id = p_offering_id
    FOR UPDATE OF o;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Offering or workspace not found.';
    END IF;

    IF v_offering_status <> 'published' THEN
        RAISE EXCEPTION
            'The offering must be published before paid access is granted.';
    END IF;

    IF lower(v_workspace_status) <> 'active' THEN
        RAISE EXCEPTION
            'The workspace must be active before access is granted.';
    END IF;

    -- Validate the package and ensure it belongs to this offering.
    SELECT
        p.offering_id,
        p.price_amount,
        p.currency,
        p.pricing_model,
        p.is_active,
        p.access_duration_days
    INTO
        v_package_offering_id,
        v_package_price,
        v_package_currency,
        v_package_model,
        v_package_active,
        v_access_duration_days
    FROM public.studio_offering_packages AS p
    WHERE p.id = p_package_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Package not found.';
    END IF;

    IF v_package_offering_id <> p_offering_id THEN
        RAISE EXCEPTION
            'The package does not belong to this offering.';
    END IF;

    IF v_package_active IS NOT TRUE THEN
        RAISE EXCEPTION 'The package is inactive.';
    END IF;

    IF v_package_model NOT IN ('one_time', 'subscription') THEN
        RAISE EXCEPTION
            'Only paid packages can use this function.';
    END IF;

    IF v_package_price IS NULL OR v_package_price <= 0 THEN
        RAISE EXCEPTION
            'The package does not have a valid paid price.';
    END IF;

    IF upper(trim(v_package_currency))
       <> upper(trim(p_currency))
    THEN
        RAISE EXCEPTION
            'The payment currency does not match the package currency.';
    END IF;

    -- Exact comparison is intentional. The payment service must
    -- pass the verified package amount, not a client-supplied value.
    IF p_amount_paid <> v_package_price THEN
        RAISE EXCEPTION
            'The verified payment amount does not match the package price.';
    END IF;

    -- Reject duplicate active enrolments.
    IF EXISTS (
        SELECT 1
        FROM public.studio_enrolments AS e
        WHERE e.offering_id = p_offering_id
          AND e.user_id = p_user_id
          AND e.status = 'active'
    ) THEN
        RAISE EXCEPTION
            'The learner already has an active enrolment.';
    END IF;

    -- Capacity enforcement.
    IF v_capacity IS NOT NULL THEN
        SELECT count(*)
        INTO v_enrolment_count
        FROM public.studio_enrolments AS e
        WHERE e.offering_id = p_offering_id
          AND e.status = 'active';

        IF v_enrolment_count >= v_capacity THEN
            RAISE EXCEPTION
                'The offering has reached its enrolment capacity.';
        END IF;
    END IF;

    IF v_access_duration_days IS NOT NULL THEN
        v_expiry := now()
            + make_interval(days => v_access_duration_days);
    ELSE
        v_expiry := NULL;
    END IF;

    -- Create the learner's enrolment.
    INSERT INTO public.studio_enrolments (
        offering_id,
        user_id,
        package_id,
        status,
        access_source
    )
    VALUES (
        p_offering_id,
        p_user_id,
        p_package_id,
        'active',
        'payment'
    )
    RETURNING id INTO v_enrolment_id;

    -- Record the payment entitlement.
    INSERT INTO public.studio_payment_entitlements (
        studio_id,
        offering_id,
        package_id,
        user_id,
        enrolment_id,
        payment_reference,
        amount_paid,
        currency,
        entitlement_status,
        expires_at,
        metadata
    )
    VALUES (
        v_studio_id,
        p_offering_id,
        p_package_id,
        p_user_id,
        v_enrolment_id,
        trim(p_payment_reference),
        p_amount_paid,
        upper(trim(p_currency)),
        'active',
        v_expiry,
        COALESCE(p_metadata, '{}'::JSONB)
    )
    RETURNING id INTO v_entitlement_id;

    RETURN v_entitlement_id;
END;
$$;


-- ============================================================
-- 3. REVOKE AN ENTITLEMENT
--
-- Intended for trusted backend workflows such as confirmed
-- refunds, chargebacks or administrative access revocation.
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_revoke_paid_access(
    p_payment_reference TEXT,
    p_reason TEXT DEFAULT 'access_revoked'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_entitlement RECORD;
BEGIN
    IF COALESCE(auth.role(), '') <> 'service_role' THEN
        RAISE EXCEPTION
            'Only the trusted backend can revoke paid access.';
    END IF;

    IF p_payment_reference IS NULL
       OR length(trim(p_payment_reference)) = 0
    THEN
        RAISE EXCEPTION 'Payment reference is required.';
    END IF;

    SELECT
        e.id,
        e.enrolment_id,
        e.entitlement_status
    INTO v_entitlement
    FROM public.studio_payment_entitlements AS e
    WHERE e.payment_reference = trim(p_payment_reference)
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF v_entitlement.entitlement_status = 'revoked' THEN
        RETURN TRUE;
    END IF;

    UPDATE public.studio_payment_entitlements
    SET
        entitlement_status = 'revoked',
        revoked_at = now(),
        updated_at = now(),
        metadata = metadata || jsonb_build_object(
            'revocation_reason',
            left(COALESCE(p_reason, 'access_revoked'), 500),
            'revoked_at',
            now()
        )
    WHERE id = v_entitlement.id;

    UPDATE public.studio_enrolments
    SET
        status = 'cancelled'
    WHERE id = v_entitlement.enrolment_id;

    RETURN TRUE;
END;
$$;


-- ============================================================
-- 4. PERMISSIONS
-- ============================================================

REVOKE ALL ON FUNCTION public.studio_grant_paid_access(
    TEXT, UUID, UUID, UUID, NUMERIC, TEXT, JSONB
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.studio_grant_paid_access(
    TEXT, UUID, UUID, UUID, NUMERIC, TEXT, JSONB
)
TO service_role;


REVOKE ALL ON FUNCTION public.studio_revoke_paid_access(
    TEXT, TEXT
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.studio_revoke_paid_access(
    TEXT, TEXT
)
TO service_role;


COMMIT;