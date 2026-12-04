BEGIN;

-- ============================================================
-- ACADENCE WEB SERVICES SECURITY FOUNDATION
-- RBAC + API Scope Authorization + Tenant Security
-- ============================================================


-- ============================================================
-- 1. API APPLICATION SECURITY SETTINGS
-- ============================================================

ALTER TABLE public.web_api_applications
ADD COLUMN IF NOT EXISTS require_mfa BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.web_api_applications
ADD COLUMN IF NOT EXISTS ip_allowlist JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.web_api_applications
ADD COLUMN IF NOT EXISTS require_https BOOLEAN NOT NULL DEFAULT TRUE;


-- ============================================================
-- 2. API ACCESS GRANTS SECURITY
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_web_api_access_grants_institution
    ON public.web_api_access_grants(institution_id);

CREATE INDEX IF NOT EXISTS idx_web_api_access_grants_status
    ON public.web_api_access_grants(status);


-- ============================================================
-- 3. SERVICE ACCOUNT SECURITY
-- ============================================================

ALTER TABLE public.web_api_service_accounts
ADD COLUMN IF NOT EXISTS last_authenticated_at TIMESTAMPTZ;

ALTER TABLE public.web_api_service_accounts
ADD COLUMN IF NOT EXISTS failed_authentication_count INTEGER
    NOT NULL DEFAULT 0;

ALTER TABLE public.web_api_service_accounts
ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;


-- ============================================================
-- 4. SECURITY EVENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.web_api_security_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE SET NULL,

    application_id UUID
        REFERENCES public.web_api_applications(id)
        ON DELETE SET NULL,

    service_account_id UUID
        REFERENCES public.web_api_service_accounts(id)
        ON DELETE SET NULL,

    user_id UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    event_type TEXT NOT NULL,

    severity TEXT NOT NULL DEFAULT 'info'
        CHECK (
            severity IN (
                'info',
                'warning',
                'critical'
            )
        ),

    ip_address INET,

    user_agent TEXT,

    request_id TEXT,

    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE INDEX IF NOT EXISTS idx_web_api_security_events_institution
    ON public.web_api_security_events(institution_id);

CREATE INDEX IF NOT EXISTS idx_web_api_security_events_application
    ON public.web_api_security_events(application_id);

CREATE INDEX IF NOT EXISTS idx_web_api_security_events_service_account
    ON public.web_api_security_events(service_account_id);

CREATE INDEX IF NOT EXISTS idx_web_api_security_events_user
    ON public.web_api_security_events(user_id);

CREATE INDEX IF NOT EXISTS idx_web_api_security_events_type
    ON public.web_api_security_events(event_type);

CREATE INDEX IF NOT EXISTS idx_web_api_security_events_created_at
    ON public.web_api_security_events(created_at);


-- ============================================================
-- 5. API SECURITY POLICIES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.web_api_security_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    description TEXT,

    require_authentication BOOLEAN NOT NULL DEFAULT TRUE,

    require_https BOOLEAN NOT NULL DEFAULT TRUE,

    require_rbac BOOLEAN NOT NULL DEFAULT TRUE,

    require_scope BOOLEAN NOT NULL DEFAULT TRUE,

    allow_service_accounts BOOLEAN NOT NULL DEFAULT TRUE,

    allow_user_access BOOLEAN NOT NULL DEFAULT TRUE,

    max_failed_attempts INTEGER NOT NULL DEFAULT 5,

    lockout_minutes INTEGER NOT NULL DEFAULT 15,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (max_failed_attempts > 0),
    CHECK (lockout_minutes > 0)
);


CREATE INDEX IF NOT EXISTS idx_web_api_security_policies_institution
    ON public.web_api_security_policies(institution_id);


-- ============================================================
-- 6. RBAC → API SCOPE MAPPING
-- ============================================================

CREATE TABLE IF NOT EXISTS public.web_api_role_scopes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    role_id UUID NOT NULL
        REFERENCES public.roles(id)
        ON DELETE CASCADE,

    scope_id UUID NOT NULL
        REFERENCES public.web_api_scopes(id)
        ON DELETE CASCADE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE(role_id, scope_id)
);


CREATE INDEX IF NOT EXISTS idx_web_api_role_scopes_role
    ON public.web_api_role_scopes(role_id);

CREATE INDEX IF NOT EXISTS idx_web_api_role_scopes_scope
    ON public.web_api_role_scopes(scope_id);


-- ============================================================
-- 7. RBAC → APPLICATION ACCESS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.web_api_role_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    role_id UUID NOT NULL
        REFERENCES public.roles(id)
        ON DELETE CASCADE,

    application_id UUID NOT NULL
        REFERENCES public.web_api_applications(id)
        ON DELETE CASCADE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE(role_id, application_id)
);


CREATE INDEX IF NOT EXISTS idx_web_api_role_applications_role
    ON public.web_api_role_applications(role_id);

CREATE INDEX IF NOT EXISTS idx_web_api_role_applications_application
    ON public.web_api_role_applications(application_id);


-- ============================================================
-- 8. RLS HELPER FUNCTION
--
-- SECURITY DEFINER is used so authorization checks can safely
-- inspect RBAC tables without exposing those tables directly.
-- ============================================================

CREATE OR REPLACE FUNCTION public.user_has_api_scope(
    requested_scope TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN

    RETURN EXISTS (
        SELECT 1
        FROM public.user_roles ur
        INNER JOIN public.web_api_role_scopes wrs
            ON wrs.role_id = ur.role_id
        INNER JOIN public.web_api_scopes was
            ON was.id = wrs.scope_id
        WHERE ur.user_id = auth.uid()
          AND was.code = requested_scope
          AND was.is_active = TRUE
    );

END;
$$;


-- ============================================================
-- 9. INSTITUTION-SCOPED API ACCESS HELPER
-- ============================================================

CREATE OR REPLACE FUNCTION public.user_has_api_institution_access(
    target_institution_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN

    IF target_institution_id IS NULL THEN
        RETURN FALSE;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.user_roles ur
        WHERE ur.user_id = auth.uid()
          AND ur.institution_id = target_institution_id
    );

END;
$$;


-- ============================================================
-- 10. API APPLICATION ACCESS HELPER
-- ============================================================

CREATE OR REPLACE FUNCTION public.user_can_access_api_application(
    target_application_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN

    RETURN EXISTS (
        SELECT 1
        FROM public.web_api_role_applications wra
        INNER JOIN public.user_roles ur
            ON ur.role_id = wra.role_id
        INNER JOIN public.web_api_applications waa
            ON waa.id = wra.application_id
        WHERE ur.user_id = auth.uid()
          AND wra.application_id = target_application_id
          AND waa.status = 'active'
          AND (
              waa.institution_id IS NULL
              OR ur.institution_id = waa.institution_id
          )
    );

END;
$$;


-- ============================================================
-- 11. RLS
-- ============================================================

ALTER TABLE public.web_api_security_events
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.web_api_security_policies
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.web_api_role_scopes
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.web_api_role_applications
ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- 12. SECURE USER ACCESS TO APPLICATIONS
-- ============================================================

DROP POLICY IF EXISTS web_api_applications_select
ON public.web_api_applications;

CREATE POLICY web_api_applications_select
ON public.web_api_applications
FOR SELECT
TO authenticated
USING (
    public.user_can_access_api_application(id)
);


-- ============================================================
-- 13. SECURE APPLICATION SCOPES
-- ============================================================

DROP POLICY IF EXISTS web_api_application_scopes_select
ON public.web_api_application_scopes;

CREATE POLICY web_api_application_scopes_select
ON public.web_api_application_scopes
FOR SELECT
TO authenticated
USING (
    public.user_can_access_api_application(application_id)
);


-- ============================================================
-- 14. SECURE SERVICE ACCOUNTS
-- ============================================================

DROP POLICY IF EXISTS web_api_service_accounts_select
ON public.web_api_service_accounts;

CREATE POLICY web_api_service_accounts_select
ON public.web_api_service_accounts
FOR SELECT
TO authenticated
USING (
    public.user_can_access_api_application(application_id)
);


-- ============================================================
-- 15. SECURE ACCESS GRANTS
-- ============================================================

DROP POLICY IF EXISTS web_api_access_grants_select
ON public.web_api_access_grants;

CREATE POLICY web_api_access_grants_select
ON public.web_api_access_grants
FOR SELECT
TO authenticated
USING (
    public.user_can_access_api_application(application_id)
);


-- ============================================================
-- 16. SECURE SECURITY EVENTS
-- ============================================================

DROP POLICY IF EXISTS web_api_security_events_select
ON public.web_api_security_events;

CREATE POLICY web_api_security_events_select
ON public.web_api_security_events
FOR SELECT
TO authenticated
USING (
    institution_id IS NOT NULL
    AND public.user_has_api_institution_access(institution_id)
);


-- ============================================================
-- 17. SECURITY POLICIES
-- ============================================================

DROP POLICY IF EXISTS web_api_security_policies_select
ON public.web_api_security_policies;

CREATE POLICY web_api_security_policies_select
ON public.web_api_security_policies
FOR SELECT
TO authenticated
USING (
    institution_id IS NOT NULL
    AND public.user_has_api_institution_access(institution_id)
);


-- ============================================================
-- 18. RBAC SCOPE POLICIES
-- ============================================================

DROP POLICY IF EXISTS web_api_role_scopes_select
ON public.web_api_role_scopes;

CREATE POLICY web_api_role_scopes_select
ON public.web_api_role_scopes
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.user_roles ur
        WHERE ur.user_id = auth.uid()
          AND ur.role_id = web_api_role_scopes.role_id
    )
);


-- ============================================================
-- 19. RBAC APPLICATION POLICIES
-- ============================================================

DROP POLICY IF EXISTS web_api_role_applications_select
ON public.web_api_role_applications;

CREATE POLICY web_api_role_applications_select
ON public.web_api_role_applications
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.user_roles ur
        WHERE ur.user_id = auth.uid()
          AND ur.role_id = web_api_role_applications.role_id
    )
);


-- ============================================================
-- 20. UPDATED_AT TRIGGER
-- ============================================================

DROP TRIGGER IF EXISTS trg_web_api_security_policies_updated_at
ON public.web_api_security_policies;

CREATE TRIGGER trg_web_api_security_policies_updated_at
BEFORE UPDATE ON public.web_api_security_policies
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ============================================================
-- 21. SECURITY COMMENTS
-- ============================================================

COMMENT ON FUNCTION public.user_has_api_scope IS
'Checks whether the authenticated user has an RBAC role granting the requested API scope.';

COMMENT ON FUNCTION public.user_has_api_institution_access IS
'Checks whether the authenticated user has a role scoped to the requested institution.';

COMMENT ON FUNCTION public.user_can_access_api_application IS
'Checks whether the authenticated user has an RBAC role authorized to access an API application.';

COMMENT ON TABLE public.web_api_security_events IS
'Security audit events for API authentication, authorization, rate limiting and other security actions.';

COMMENT ON TABLE public.web_api_role_scopes IS
'Maps ACADENCE RBAC roles to Web Services API scopes.';

COMMENT ON TABLE public.web_api_role_applications IS
'Maps ACADENCE RBAC roles to permitted Web Services applications.';


COMMIT;de