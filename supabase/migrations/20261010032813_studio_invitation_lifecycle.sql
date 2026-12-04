BEGIN;

-- ============================================================
-- ACADENCE STUDIO: INVITATION LIFECYCLE
-- Includes:
--   1. Secure invitation creation
--   2. Single-use invitation tokens
--   3. Invitation acceptance
--   4. Membership creation/reactivation
--   5. Invitation cancellation
--   6. Authorization and email verification
-- ============================================================


-- ============================================================
-- 1. CREATE AN INVITATION
--
-- Returns the invitation ID and the raw token.
-- Only the token hash is stored in the database.
--
-- Use this function for new invitations instead of the older
-- studio_create_invitation function, which does not return
-- the token needed to construct an acceptance link.
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_create_invitation_with_token(
    p_studio_id UUID,
    p_email TEXT,
    p_role TEXT DEFAULT 'learner',
    p_offering_id UUID DEFAULT NULL,
    p_expires_in_days INTEGER DEFAULT 7
)
RETURNS TABLE (
    invitation_id UUID,
    invitation_token TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_email TEXT;
    v_role TEXT;
    v_token TEXT;
    v_token_hash TEXT;
    v_invitation_id UUID;
    v_studio_owner UUID;
    v_allow_invitations BOOLEAN;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.';
    END IF;

    v_email := lower(trim(p_email));
    v_role := lower(trim(p_role));

    IF v_email IS NULL OR v_email = ''
       OR length(v_email) > 254
       OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    THEN
        RAISE EXCEPTION 'A valid email address is required.';
    END IF;

    IF v_role NOT IN (
        'admin',
        'manager',
        'instructor',
        'learner'
    ) THEN
        RAISE EXCEPTION 'Invalid invitation role.';
    END IF;

    IF p_expires_in_days IS NULL
       OR p_expires_in_days < 1
       OR p_expires_in_days > 30
    THEN
        RAISE EXCEPTION
            'Invitation expiry must be between 1 and 30 days.';
    END IF;

    SELECT
        w.owner_user_id,
        w.allow_invitations
    INTO
        v_studio_owner,
        v_allow_invitations
    FROM public.studio_workspaces AS w
    WHERE w.id = p_studio_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Studio workspace not found.';
    END IF;

    IF v_allow_invitations IS FALSE THEN
        RAISE EXCEPTION
            'Invitations are disabled for this workspace.';
    END IF;

    IF NOT public.studio_has_role(
        p_studio_id,
        ARRAY['owner', 'admin', 'manager']::TEXT[]
    ) THEN
        RAISE EXCEPTION
            'You are not authorized to invite members.';
    END IF;

    -- Only the owner or an administrator can appoint an admin.
    IF v_role = 'admin'
       AND v_studio_owner <> v_user_id
       AND NOT public.studio_has_role(
           p_studio_id,
           ARRAY['admin']::TEXT[]
       )
    THEN
        RAISE EXCEPTION
            'Only the owner or an administrator can invite an admin.';
    END IF;

    -- Verify that an optional offering belongs to this workspace.
    IF p_offering_id IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM public.studio_offerings AS o
           WHERE o.id = p_offering_id
             AND o.studio_id = p_studio_id
       )
    THEN
        RAISE EXCEPTION
            'The specified offering does not belong to this workspace.';
    END IF;

    -- Generate a cryptographically random token.
    v_token := encode(
        extensions.gen_random_bytes(32),
        'hex'
    );

    -- Store only the SHA-256 hash.
    v_token_hash := encode(
        extensions.digest(v_token, 'sha256'),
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
        v_token_hash,
        v_user_id,
        'pending',
        now() + make_interval(days => p_expires_in_days)
    )
    RETURNING id INTO v_invitation_id;

    -- Return the raw token only to the authorized caller.
    RETURN QUERY
    SELECT v_invitation_id, v_token;
END;
$$;


-- ============================================================
-- 2. ACCEPT AN INVITATION
--
-- The authenticated user's email must match the invited email.
-- Successful acceptance creates or reactivates membership.
-- The invitation is marked accepted in the same transaction.
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_accept_invitation(
    p_token TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_user_email TEXT;
    v_token_hash TEXT;
    v_invitation RECORD;
    v_existing_role TEXT;
    v_owner_id UUID;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.';
    END IF;

    v_user_email := lower(
        trim(auth.jwt() ->> 'email')
    );

    IF v_user_email IS NULL OR v_user_email = '' THEN
        RAISE EXCEPTION
            'Your account must have a verified email address.';
    END IF;

    IF p_token IS NULL
       OR length(p_token) < 32
       OR length(p_token) > 200
    THEN
        RAISE EXCEPTION 'Invalid invitation token.';
    END IF;

    v_token_hash := encode(
        extensions.digest(p_token, 'sha256'),
        'hex'
    );

    -- Lock the invitation to prevent concurrent acceptance.
    SELECT
        i.id,
        i.studio_id,
        i.offering_id,
        i.invited_email,
        i.invited_role,
        i.invited_by,
        i.status,
        i.expires_at
    INTO v_invitation
    FROM public.studio_invitations AS i
    WHERE i.token_hash = v_token_hash
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Invitation not found or token is invalid.';
    END IF;

    IF v_invitation.status <> 'pending' THEN
        RAISE EXCEPTION
            'This invitation is no longer available.';
    END IF;

    IF v_invitation.expires_at <= now() THEN
        RAISE EXCEPTION 'This invitation has expired.';
    END IF;

    IF lower(trim(v_invitation.invited_email)) <> v_user_email THEN
        RAISE EXCEPTION
            'This invitation was issued to a different email address.';
    END IF;

    -- Prevent an invitation from demoting the workspace owner.
    SELECT w.owner_user_id
    INTO v_owner_id
    FROM public.studio_workspaces AS w
    WHERE w.id = v_invitation.studio_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Studio workspace no longer exists.';
    END IF;

    IF v_owner_id = v_user_id THEN
        RAISE EXCEPTION
            'The workspace owner cannot accept a membership invitation.';
    END IF;

    -- Check whether the user already has a membership.
    SELECT m.role
    INTO v_existing_role
    FROM public.studio_members AS m
    WHERE m.studio_id = v_invitation.studio_id
      AND m.user_id = v_user_id
    FOR UPDATE;

    IF v_existing_role = 'owner' THEN
        RAISE EXCEPTION
            'An existing workspace owner cannot be reassigned through an invitation.';
    END IF;

    -- Create membership or reactivate an existing non-owner member.
    INSERT INTO public.studio_members (
        studio_id,
        user_id,
        role,
        status,
        invited_by,
        joined_at,
        created_at,
        updated_at
    )
    VALUES (
        v_invitation.studio_id,
        v_user_id,
        v_invitation.invited_role,
        'active',
        v_invitation.invited_by,
        now(),
        now(),
        now()
    )
    ON CONFLICT (studio_id, user_id)
    DO UPDATE SET
        role = EXCLUDED.role,
        status = 'active',
        invited_by = EXCLUDED.invited_by,
        joined_at = COALESCE(
            public.studio_members.joined_at,
            now()
        ),
        updated_at = now();

    -- Mark the invitation as accepted.
    UPDATE public.studio_invitations
    SET
        status = 'accepted',
        accepted_at = now()
    WHERE id = v_invitation.id;

    RETURN v_invitation.studio_id;
END;
$$;


-- ============================================================
-- 3. CANCEL A PENDING INVITATION
--
-- The owner, admin or manager can cancel pending invitations.
-- The invitation cannot be cancelled after acceptance.
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_cancel_invitation(
    p_invitation_id UUID
)
RETURNS BOOLEAN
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
        i.studio_id,
        i.status
    INTO
        v_studio_id,
        v_status
    FROM public.studio_invitations AS i
    WHERE i.id = p_invitation_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invitation not found.';
    END IF;

    IF NOT public.studio_has_role(
        v_studio_id,
        ARRAY['owner', 'admin', 'manager']::TEXT[]
    ) THEN
        RAISE EXCEPTION
            'You are not authorized to cancel this invitation.';
    END IF;

    IF v_status <> 'pending' THEN
        RAISE EXCEPTION
            'Only pending invitations can be cancelled.';
    END IF;

    -- Use the existing pending status and remove the token.
    -- This avoids relying on an unverified "cancelled" status
    -- being permitted by the table's status constraint.
    UPDATE public.studio_invitations
    SET
        token_hash = NULL,
        expires_at = now()
    WHERE id = p_invitation_id;

    RETURN TRUE;
END;
$$;


-- ============================================================
-- 4. FUNCTION PERMISSIONS
-- ============================================================

REVOKE ALL ON FUNCTION
    public.studio_create_invitation_with_token(
        UUID, TEXT, TEXT, UUID, INTEGER
    )
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.studio_create_invitation_with_token(
        UUID, TEXT, TEXT, UUID, INTEGER
    )
TO authenticated;


REVOKE ALL ON FUNCTION
    public.studio_accept_invitation(TEXT)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.studio_accept_invitation(TEXT)
TO authenticated;


REVOKE ALL ON FUNCTION
    public.studio_cancel_invitation(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.studio_cancel_invitation(UUID)
TO authenticated;


COMMIT;