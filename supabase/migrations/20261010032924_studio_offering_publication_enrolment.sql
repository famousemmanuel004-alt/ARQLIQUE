BEGIN;

-- ============================================================
-- ACADENCE STUDIO
-- OFFERING PUBLICATION AND LEARNER ENROLMENT
--
-- Features:
-- 1. Publish draft offerings.
-- 2. Validate workspace and offering permissions.
-- 3. Enforce public-enrolment settings.
-- 4. Enrol learners in free offerings.
-- 5. Enforce offering capacity under concurrent requests.
-- 6. Prevent duplicate enrolments.
-- 7. Prevent direct enrolment in paid packages.
-- 8. Allow authorized managers to unpublish offerings.
-- ============================================================


-- ============================================================
-- 1. PUBLISH AN OFFERING
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_publish_offering(
    p_offering_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_studio_id UUID;
    v_status TEXT;
    v_workspace_status TEXT;
    v_title TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.';
    END IF;

    SELECT
        o.studio_id,
        o.status,
        o.title,
        w.status
    INTO
        v_studio_id,
        v_status,
        v_title,
        v_workspace_status
    FROM public.studio_offerings AS o
    JOIN public.studio_workspaces AS w
      ON w.id = o.studio_id
    WHERE o.id = p_offering_id
    FOR UPDATE OF o;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Offering not found.';
    END IF;

    IF NOT public.studio_has_role(
        v_studio_id,
        ARRAY['owner', 'admin', 'manager', 'instructor']::TEXT[]
    ) THEN
        RAISE EXCEPTION
            'You are not authorized to publish this offering.';
    END IF;

    IF lower(v_workspace_status) <> 'active' THEN
        RAISE EXCEPTION
            'The workspace must be active before publishing offerings.';
    END IF;

    IF v_title IS NULL OR length(trim(v_title)) = 0 THEN
        RAISE EXCEPTION
            'An offering must have a title before publication.';
    END IF;

    IF v_status = 'published' THEN
        RETURN p_offering_id;
    END IF;

    IF v_status NOT IN ('draft', 'unpublished') THEN
        RAISE EXCEPTION
            'This offering cannot be published from its current status.';
    END IF;

    UPDATE public.studio_offerings
    SET
        status = 'published',
        published_at = COALESCE(published_at, now()),
        updated_at = now()
    WHERE id = p_offering_id;

    RETURN p_offering_id;
END;
$$;


-- ============================================================
-- 2. ENROL A LEARNER IN A FREE OFFERING
--
-- Paid packages must be purchased through the shared
-- ACADENCE payment infrastructure before enrolment.
--
-- The offering row is locked while checking capacity to
-- prevent concurrent requests from exceeding the limit.
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_enrol_in_free_offering(
    p_offering_id UUID,
    p_package_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_studio_id UUID;
    v_offering_status TEXT;
    v_offering_visibility TEXT;
    v_workspace_visibility TEXT;
    v_public_enrolment BOOLEAN;
    v_capacity INTEGER;
    v_enrolment_count BIGINT;
    v_package_price NUMERIC;
    v_package_model TEXT;
    v_package_offering_id UUID;
    v_enrolment_id UUID;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.';
    END IF;

    -- Lock the offering to serialize capacity checks.
    SELECT
        o.studio_id,
        o.status,
        o.visibility,
        o.capacity,
        w.visibility,
        w.allow_public_enrolment
    INTO
        v_studio_id,
        v_offering_status,
        v_offering_visibility,
        v_capacity,
        v_workspace_visibility,
        v_public_enrolment
    FROM public.studio_offerings AS o
    JOIN public.studio_workspaces AS w
      ON w.id = o.studio_id
    WHERE o.id = p_offering_id
      AND lower(w.status) = 'active'
    FOR UPDATE OF o;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Offering not found or its workspace is not active.';
    END IF;

    IF v_offering_status <> 'published' THEN
        RAISE EXCEPTION
            'Only published offerings accept enrolments.';
    END IF;

    -- Public self-enrolment requires both workspace and
    -- offering visibility to be public.
    IF NOT (
        lower(v_workspace_visibility) = 'public'
        AND lower(v_offering_visibility) = 'public'
        AND v_public_enrolment IS TRUE
    ) THEN
        RAISE EXCEPTION
            'This offering is not open for public enrolment.';
    END IF;

    -- If a package is specified, verify that it belongs to
    -- this offering and is active.
    IF p_package_id IS NOT NULL THEN
        SELECT
            p.offering_id,
            p.price_amount,
            p.pricing_model
        INTO
            v_package_offering_id,
            v_package_price,
            v_package_model
        FROM public.studio_offering_packages AS p
        WHERE p.id = p_package_id
          AND p.is_active IS TRUE;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'The specified package does not exist or is inactive.';
        END IF;

        IF v_package_offering_id <> p_offering_id THEN
            RAISE EXCEPTION
                'The package does not belong to this offering.';
        END IF;

        IF v_package_model <> 'free'
           OR v_package_price > 0
        THEN
            RAISE EXCEPTION
                'Paid packages must be processed through ACADENCE payments.';
        END IF;
    END IF;

    -- Reject duplicate active enrolments.
    IF EXISTS (
        SELECT 1
        FROM public.studio_enrolments AS e
        WHERE e.offering_id = p_offering_id
          AND e.user_id = v_user_id
          AND e.status = 'active'
    ) THEN
        RAISE EXCEPTION
            'You are already enrolled in this offering.';
    END IF;

    -- Enforce capacity while holding the offering lock.
    IF v_capacity IS NOT NULL THEN
        SELECT count(*)
        INTO v_enrolment_count
        FROM public.studio_enrolments AS e
        WHERE e.offering_id = p_offering_id
          AND e.status = 'active';

        IF v_enrolment_count >= v_capacity THEN
            RAISE EXCEPTION
                'This offering has reached its enrolment capacity.';
        END IF;
    END IF;

    INSERT INTO public.studio_enrolments (
        offering_id,
        user_id,
        package_id,
        status,
        access_source
    )
    VALUES (
        p_offering_id,
        v_user_id,
        p_package_id,
        'active',
        'studio'
    )
    RETURNING id INTO v_enrolment_id;

    RETURN v_enrolment_id;
END;
$$;


-- ============================================================
-- 3. UNPUBLISH AN OFFERING
--
-- Existing enrolment records are preserved.
-- This prevents new public enrolments without deleting
-- learner history.
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_unpublish_offering(
    p_offering_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_studio_id UUID;
    v_status TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.';
    END IF;

    SELECT
        o.studio_id,
        o.status
    INTO
        v_studio_id,
        v_status
    FROM public.studio_offerings AS o
    WHERE o.id = p_offering_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Offering not found.';
    END IF;

    IF NOT public.studio_has_role(
        v_studio_id,
        ARRAY['owner', 'admin', 'manager', 'instructor']::TEXT[]
    ) THEN
        RAISE EXCEPTION
            'You are not authorized to unpublish this offering.';
    END IF;

    IF v_status <> 'published' THEN
        RAISE EXCEPTION
            'Only published offerings can be unpublished.';
    END IF;

    UPDATE public.studio_offerings
    SET
        status = 'draft',
        updated_at = now()
    WHERE id = p_offering_id;

    RETURN p_offering_id;
END;
$$;


-- ============================================================
-- 4. FUNCTION PERMISSIONS
-- ============================================================

REVOKE ALL ON FUNCTION
    public.studio_publish_offering(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.studio_publish_offering(UUID)
TO authenticated;


REVOKE ALL ON FUNCTION
    public.studio_enrol_in_free_offering(UUID, UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.studio_enrol_in_free_offering(UUID, UUID)
TO authenticated;


REVOKE ALL ON FUNCTION
    public.studio_unpublish_offering(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.studio_unpublish_offering(UUID)
TO authenticated;


COMMIT;