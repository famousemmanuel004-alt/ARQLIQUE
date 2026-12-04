-- ============================================================
-- ACADENCE PHASE 2C
-- SECURITY HELPER HARDENING
-- ============================================================

-- ------------------------------------------------------------
-- 1. Harden institution-access helper
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.user_has_institution_access(
    target_institution_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_roles AS ur
        WHERE ur.user_id = auth.uid()
          AND ur.institution_id = target_institution_id
    );
$function$;


-- ------------------------------------------------------------
-- 2. Restrict function execution
-- ------------------------------------------------------------

REVOKE EXECUTE
ON FUNCTION public.user_has_institution_access(uuid)
FROM PUBLIC;

REVOKE EXECUTE
ON FUNCTION public.user_has_institution_access(uuid)
FROM anon;

REVOKE EXECUTE
ON FUNCTION public.user_has_institution_access(uuid)
FROM authenticated;

GRANT EXECUTE
ON FUNCTION public.user_has_institution_access(uuid)
TO authenticated;


-- ------------------------------------------------------------
-- 3. Harden current_user_id()
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.current_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $function$
    SELECT auth.uid();
$function$;


-- ------------------------------------------------------------
-- 4. Restrict current_user_id() execution
-- ------------------------------------------------------------

REVOKE EXECUTE
ON FUNCTION public.current_user_id()
FROM PUBLIC;

REVOKE EXECUTE
ON FUNCTION public.current_user_id()
FROM anon;

REVOKE EXECUTE
ON FUNCTION public.current_user_id()
FROM authenticated;

GRANT EXECUTE
ON FUNCTION public.current_user_id()
TO authenticated;


-- ------------------------------------------------------------
-- 5. Documentation
-- ------------------------------------------------------------

COMMENT ON FUNCTION public.user_has_institution_access(uuid)
IS 'Security-definer helper that verifies whether the current authenticated user belongs to the target institution.';

COMMENT ON FUNCTION public.current_user_id()
IS 'Returns the UUID of the currently authenticated Supabase user.';