-- ============================================================
-- ACADENCE STUDIO
-- Migration: Offering Creation RPC
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_create_offering(
    p_studio_id UUID,
    p_title TEXT,
    p_slug TEXT,
    p_offering_type TEXT,
    p_description TEXT DEFAULT NULL,
    p_access_mode TEXT DEFAULT 'open',
    p_visibility TEXT DEFAULT 'private',
    p_capacity INTEGER DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID;
    v_offering_id UUID;
    v_title TEXT;
    v_slug TEXT;
BEGIN
    -- Require authentication.
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    -- Validate workspace ID.
    IF p_studio_id IS NULL THEN
        RAISE EXCEPTION 'Workspace ID is required';
    END IF;

    -- Validate title.
    v_title := btrim(p_title);

    IF v_title IS NULL OR v_title = '' THEN
        RAISE EXCEPTION 'Offering title is required';
    END IF;

    IF length(v_title) > 200 THEN
        RAISE EXCEPTION 'Offering title cannot exceed 200 characters';
    END IF;

    -- Validate slug.
    v_slug := lower(btrim(p_slug));

    IF v_slug IS NULL
       OR v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
       OR length(v_slug) > 150 THEN
        RAISE EXCEPTION 'Invalid offering slug';
    END IF;

    -- Validate offering type against the existing database constraint.
    IF p_offering_type IS NULL
       OR p_offering_type NOT IN (
           'course',
           'material',
           'membership',
           'program',
           'live_class',
           'cohort',
           'mentorship',
           'workshop',
           'event'
       ) THEN
        RAISE EXCEPTION 'Invalid offering type';
    END IF;

    -- Validate access mode.
    IF p_access_mode IS NULL
       OR p_access_mode NOT IN (
           'open',
           'application',
           'invitation',
           'purchase',
           'subscription',
           'institution_managed'
       ) THEN
        RAISE EXCEPTION 'Invalid offering access mode';
    END IF;

    -- Validate visibility.
    IF p_visibility IS NULL
       OR p_visibility NOT IN (
           'public',
           'unlisted',
           'private'
       ) THEN
        RAISE EXCEPTION 'Invalid offering visibility';
    END IF;

    IF p_capacity IS NOT NULL AND p_capacity <= 0 THEN
        RAISE EXCEPTION 'Capacity must be greater than zero';
    END IF;

    -- Confirm the caller has an authorized workspace role.
    IF NOT public.studio_has_role(
        p_studio_id,
        ARRAY['owner', 'admin', 'manager', 'instructor']::TEXT[]
    ) THEN
        RAISE EXCEPTION 'You are not authorized to create offerings';
    END IF;

    -- Create the offering as a draft.
    -- Publication must be a separate, deliberate action.
    INSERT INTO public.studio_offerings (
        studio_id,
        created_by,
        title,
        slug,
        description,
        offering_type,
        visibility,
        access_mode,
        status,
        capacity,
        metadata
    )
    VALUES (
        p_studio_id,
        v_user_id,
        v_title,
        v_slug,
        NULLIF(btrim(p_description), ''),
        p_offering_type,
        p_visibility,
        p_access_mode,
        'draft',
        p_capacity,
        '{}'::JSONB
    )
    RETURNING id INTO v_offering_id;

    RETURN v_offering_id;
END;
$function$;

-- Restrict execution to authenticated users.
REVOKE ALL ON FUNCTION public.studio_create_offering(
    UUID,
    TEXT,
    TEXT,
    TEXT,
    TEXT,
    TEXT,
    TEXT,
    INTEGER
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.studio_create_offering(
    UUID,
    TEXT,
    TEXT,
    TEXT,
    TEXT,
    TEXT,
    TEXT,
    INTEGER
) TO authenticated;