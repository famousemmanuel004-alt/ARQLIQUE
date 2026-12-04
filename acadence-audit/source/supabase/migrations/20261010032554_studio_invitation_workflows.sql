-- ============================================================
-- ACADENCE STUDIO
-- Migration: Invitation Workflows
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_create_invitation(
    p_studio_id UUID,
    p_email TEXT,
    p_role TEXT DEFAULT 'learner',
    p_offering_id UUID DEFAULT NULL,
    p_expires_in_days INTEGER DEFAULT 7
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID;
    v_invitation_id UUID;
    v_email TEXT;
    v_token TEXT;
    v_role TEXT;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_studio_id IS NULL THEN
        RAISE EXCEPTION 'Workspace ID is required';
    END IF;

    v_email := lower(btrim(p_email));
    v_role := lower(btrim(p_role));

    IF v_email IS NULL
       OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
       OR length(v_email) > 254 THEN
        RAISE EXCEPTION 'A valid email address is required';
    END IF;

    IF v_role NOT IN ('admin', 'manager', 'instructor', 'learner') THEN
        RAISE EXCEPTION 'Invalid invitation role';
    END IF;

    IF p_expires_in_days IS NULL
       OR p_expires_in_days < 1
       OR p_expires_in_days > 30 THEN
        RAISE EXCEPTION 'Invitation expiry must be between 1 and 30 days';
    END IF;

    IF NOT public.studio_has_role(
        p_studio_id,
        ARRAY['owner', 'admin', 'manager']::TEXT[]
    ) THEN
        RAISE EXCEPTION 'You are not authorized to invite members';
    END IF;

    IF v_role = 'admin'
       AND NOT public.studio_has_role(
           p_studio_id,
           ARRAY['owner', 'admin']::TEXT[]
       ) THEN
        RAISE EXCEPTION 'Only owners and admins can invite administrators';
    END IF;

    IF p_offering_id IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM public.studio_offerings o
           WHERE o.id = p_offering_id
             AND o.studio_id = p_studio_id
       ) THEN
        RAISE EXCEPTION 'The offering does not belong to this workspace';
    END IF;

    -- Generate a cryptographically random invitation token.
    v_token := pg_catalog.encode(
        extensions.gen_random_bytes(32),
        'hex'
    );

    INSERT INTO public.studio_invitations (
        studio_id,
        offering_id,
        invited_email,
        invited_role,
        token_hash,
        invited_by,
        status,
        expires_at
    )
    VALUES (
        p_studio_id,
        p_offering_id,
        v_email,
        v_role,
        pg_catalog.encode(
            extensions.digest(v_token, 'sha256'),
            'hex'
        ),
        v_user_id,
        'pending',
        now() + pg_catalog.make_interval(days => p_expires_in_days)
    )
    RETURNING id INTO v_invitation_id;

    -- The raw token is returned once so the application can deliver it
    -- through a trusted invitation email flow.
    RETURN v_invitation_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.studio_create_invitation(
    UUID, TEXT, TEXT, UUID, INTEGER
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.studio_create_invitation(
    UUID, TEXT, TEXT, UUID, INTEGER
) TO authenticated;