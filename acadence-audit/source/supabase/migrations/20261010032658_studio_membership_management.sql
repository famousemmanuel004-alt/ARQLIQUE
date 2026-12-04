-- ============================================================
-- ACADENCE STUDIO
-- Migration: Workspace Membership Management
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_update_member(
    p_studio_id UUID,
    p_member_user_id UUID,
    p_new_role TEXT DEFAULT NULL,
    p_new_status TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_actor UUID;
    v_actor_is_owner BOOLEAN;
    v_target_role TEXT;
    v_target_status TEXT;
    v_role TEXT;
    v_status TEXT;
BEGIN
    v_actor := auth.uid();

    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_studio_id IS NULL OR p_member_user_id IS NULL THEN
        RAISE EXCEPTION 'Workspace and member IDs are required';
    END IF;

    IF p_new_role IS NULL AND p_new_status IS NULL THEN
        RAISE EXCEPTION 'Provide a role or status to update';
    END IF;

    IF p_new_role IS NOT NULL
       AND p_new_role NOT IN ('admin', 'manager', 'instructor', 'learner') THEN
        RAISE EXCEPTION 'Invalid member role';
    END IF;

    IF p_new_status IS NOT NULL
       AND p_new_status NOT IN ('active', 'suspended', 'removed') THEN
        RAISE EXCEPTION 'Invalid member status';
    END IF;

    IF NOT public.studio_has_role(
        p_studio_id,
        ARRAY['owner', 'admin']::TEXT[]
    ) THEN
        RAISE EXCEPTION 'Only workspace owners and admins can manage membership';
    END IF;

    SELECT
        m.role,
        m.status
    INTO
        v_target_role,
        v_target_status
    FROM public.studio_members m
    WHERE m.studio_id = p_studio_id
      AND m.user_id = p_member_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Workspace member not found';
    END IF;

    SELECT w.owner_user_id = v_actor
    INTO v_actor_is_owner
    FROM public.studio_workspaces w
    WHERE w.id = p_studio_id;

    -- Only the actual workspace owner may change administrator roles.
    IF v_target_role = 'owner' THEN
        RAISE EXCEPTION 'The owner role cannot be changed through this function';
    END IF;

    IF p_new_role = 'admin' AND NOT COALESCE(v_actor_is_owner, FALSE) THEN
        RAISE EXCEPTION 'Only the workspace owner can appoint an admin';
    END IF;

    IF p_member_user_id = v_actor AND p_new_status = 'removed' THEN
        RAISE EXCEPTION 'You cannot remove yourself through this function';
    END IF;

    v_role := COALESCE(p_new_role, v_target_role);
    v_status := COALESCE(p_new_status, v_target_status);

    UPDATE public.studio_members
    SET
        role = v_role,
        status = v_status,
        updated_at = now()
    WHERE studio_id = p_studio_id
      AND user_id = p_member_user_id;

    RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.studio_update_member(
    UUID, UUID, TEXT, TEXT
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.studio_update_member(
    UUID, UUID, TEXT, TEXT
) TO authenticated;