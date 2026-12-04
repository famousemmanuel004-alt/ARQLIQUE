-- ============================================================
-- ACADENCE STUDIO
-- Migration 3: Offering Package Creation
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_create_offering_package(
    p_offering_id UUID,
    p_name TEXT,
    p_pricing_model TEXT DEFAULT 'free',
    p_price_amount NUMERIC DEFAULT 0,
    p_currency TEXT DEFAULT 'NGN',
    p_billing_interval TEXT DEFAULT NULL,
    p_access_duration_days INTEGER DEFAULT NULL,
    p_description TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID;
    v_studio_id UUID;
    v_package_id UUID;
    v_name TEXT;
    v_model TEXT;
    v_currency TEXT;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_offering_id IS NULL THEN
        RAISE EXCEPTION 'Offering ID is required';
    END IF;

    v_name := btrim(p_name);
    v_model := lower(btrim(p_pricing_model));
    v_currency := upper(btrim(p_currency));

    IF v_name IS NULL OR v_name = '' OR length(v_name) > 150 THEN
        RAISE EXCEPTION 'Package name is required and must not exceed 150 characters';
    END IF;

    IF v_model NOT IN ('free', 'one_time', 'subscription') THEN
        RAISE EXCEPTION 'Invalid pricing model';
    END IF;

    IF p_price_amount IS NULL OR p_price_amount < 0 THEN
        RAISE EXCEPTION 'Price cannot be negative';
    END IF;

    IF v_currency !~ '^[A-Z]{3}$' THEN
        RAISE EXCEPTION 'Currency must be a three-letter currency code';
    END IF;

    IF p_access_duration_days IS NOT NULL
       AND p_access_duration_days <= 0 THEN
        RAISE EXCEPTION 'Access duration must be greater than zero';
    END IF;

    IF v_model = 'free' THEN
        IF p_price_amount <> 0 OR p_billing_interval IS NOT NULL THEN
            RAISE EXCEPTION 'Free packages must have zero price and no billing interval';
        END IF;
    ELSIF v_model = 'one_time' THEN
        IF p_price_amount <= 0 OR p_billing_interval IS NOT NULL THEN
            RAISE EXCEPTION 'One-time packages require a positive price and no billing interval';
        END IF;
    ELSIF v_model = 'subscription' THEN
        IF p_price_amount <= 0
           OR p_billing_interval NOT IN ('weekly', 'monthly', 'quarterly', 'yearly') THEN
            RAISE EXCEPTION 'Subscriptions require a positive price and valid billing interval';
        END IF;
    END IF;

    SELECT o.studio_id
    INTO v_studio_id
    FROM public.studio_offerings AS o
    WHERE o.id = p_offering_id;

    IF v_studio_id IS NULL THEN
        RAISE EXCEPTION 'Offering not found';
    END IF;

    IF NOT public.studio_has_role(
        v_studio_id,
        ARRAY['owner', 'admin', 'manager', 'instructor']::TEXT[]
    ) THEN
        RAISE EXCEPTION 'You are not authorized to manage this offering';
    END IF;

    INSERT INTO public.studio_offering_packages (
        offering_id,
        name,
        description,
        pricing_model,
        price_amount,
        currency,
        billing_interval,
        access_duration_days,
        is_active,
        metadata
    )
    VALUES (
        p_offering_id,
        v_name,
        NULLIF(btrim(p_description), ''),
        v_model,
        p_price_amount,
        v_currency,
        p_billing_interval,
        p_access_duration_days,
        TRUE,
        '{}'::JSONB
    )
    RETURNING id INTO v_package_id;

    RETURN v_package_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.studio_create_offering_package(
    UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT, INTEGER, TEXT
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.studio_create_offering_package(
    UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT, INTEGER, TEXT
) TO authenticated;