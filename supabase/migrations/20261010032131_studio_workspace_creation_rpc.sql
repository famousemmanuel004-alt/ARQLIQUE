-- ============================================================
-- ACADENCE STUDIO
-- Feature: Create workspace and register its owner
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_create_workspace(
    p_name TEXT,
    p_slug TEXT,
    p_description TEXT DEFAULT NULL,
    p_country TEXT DEFAULT 'NG',
    p_currency TEXT DEFAULT 'NGN'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID;
    v_studio_id UUID;
    v_name TEXT;
    v_slug TEXT;
BEGIN
    -- Require an authenticated user.
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    -- Validate and normalize inputs.
    v_name := btrim(p_name);
    v_slug := lower(btrim(p_slug));

    IF v_name IS NULL OR v_name = '' THEN
        RAISE EXCEPTION 'Workspace name is required';
    END IF;

    IF length(v_name) > 150 THEN
        RAISE EXCEPTION 'Workspace name cannot exceed 150 characters';
    END IF;

    IF v_slug IS NULL
       OR v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
       OR length(v_slug) > 100 THEN
        RAISE EXCEPTION 'Invalid workspace slug';
    END IF;

    IF p_country IS NOT NULL
       AND length(btrim(p_country)) <> 2 THEN
        RAISE EXCEPTION 'Country must be a two-character country code';
    END IF;

    IF p_currency IS NULL
       OR btrim(p_currency) !~ '^[A-Za-z]{3}$' THEN
        RAISE EXCEPTION 'Currency must be a three-letter currency code';
    END IF;

    -- Create the workspace.
    INSERT INTO public.studio_workspaces (
        owner_user_id,
        name,
        slug,
        description,
        country,
        currency,
        timezone,
        visibility,
        status,
        allow_applications,
        allow_invitations,
        allow_public_enrolment,
        platform_subscription_required,
        settings
    )
    VALUES (
        v_user_id,
        v_name,
        v_slug,
        NULLIF(btrim(p_description), ''),
        upper(NULLIF(btrim(p_country), '')),
        upper(btrim(p_currency)),
        'Africa/Lagos',
        'private',
        'draft',
        TRUE,
        TRUE,
        FALSE,
        TRUE,
        '{}'::jsonb
    )
    RETURNING id INTO v_studio_id;

    -- Register the creator as the workspace owner.
    INSERT INTO public.studio_members (
        studio_id,
        user_id,
        role,
        status,
        joined_at
    )
    VALUES (
        v_studio_id,
        v_user_id,
        'owner',
        'active',
        now()
    );

    RETURN v_studio_id;
END;
$function$;

-- Restrict function execution to authenticated users.
REVOKE ALL ON FUNCTION public.studio_create_workspace(
    TEXT, TEXT, TEXT, TEXT, TEXT
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.studio_create_workspace(
    TEXT, TEXT, TEXT, TEXT, TEXT
) TO authenticated;