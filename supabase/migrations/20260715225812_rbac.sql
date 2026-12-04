-- =============================================================================
-- RBAC MODULE
-- =============================================================================
-- This migration creates the Role-Based Access Control (RBAC) system.
-- It defines permissions that can later be assigned to roles.
-- =============================================================================

BEGIN;

-- =============================================================================
-- PERMISSIONS TABLE
-- =============================================================================
-- Stores every permission available in the Acadence platform.
-- Example:
--   institution.create
--   student.view
--   course.update
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name TEXT NOT NULL UNIQUE,

    description TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.permissions IS
'Stores every permission available in the Acadence platform.';

COMMENT ON COLUMN public.permissions.name IS
'Unique permission identifier, e.g. institution.create';

COMMENT ON COLUMN public.permissions.description IS
'Human-readable explanation of the permission.';

-- =============================================================================
-- ROLE PERMISSIONS
-- =============================================================================
-- Junction table connecting roles to permissions.
-- A role can have many permissions.
-- A permission can belong to many roles.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.role_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    role_id UUID NOT NULL
        REFERENCES public.roles(id)
        ON DELETE CASCADE,

    permission_id UUID NOT NULL
        REFERENCES public.permissions(id)
        ON DELETE CASCADE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE(role_id, permission_id)
);

COMMENT ON TABLE public.role_permissions IS
'Maps roles to permissions.';

COMMENT ON COLUMN public.role_permissions.role_id IS
'References a role.';

COMMENT ON COLUMN public.role_permissions.permission_id IS
'References a permission.';


-- =============================================================================
-- USER ROLES
-- =============================================================================
-- Assigns roles to users.
-- Supports multiple roles per user.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.user_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    role_id UUID NOT NULL
        REFERENCES public.roles(id)
        ON DELETE CASCADE,

    institution_id UUID,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE(user_id, role_id, institution_id)
);

COMMENT ON TABLE public.user_roles IS
'Assigns one or more roles to a user.';


-- =============================================================================
-- INDEXES
-- =============================================================================
-- Improves query performance.
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_permissions_name
ON public.permissions(name);

CREATE INDEX IF NOT EXISTS idx_role_permissions_role_id
ON public.role_permissions(role_id);

CREATE INDEX IF NOT EXISTS idx_role_permissions_permission_id
ON public.role_permissions(permission_id);

CREATE INDEX IF NOT EXISTS idx_user_roles_user_id
ON public.user_roles(user_id);

CREATE INDEX IF NOT EXISTS idx_user_roles_role_id
ON public.user_roles(role_id);

CREATE INDEX IF NOT EXISTS idx_user_roles_institution_id
ON public.user_roles(institution_id);
COMMIT;