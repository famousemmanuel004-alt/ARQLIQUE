-- ============================================================
-- ACADENCE SECURITY HARDENING
-- Academics Tenant Isolation Foundation
-- Migration: 20260907011034
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. SECURITY HELPERS
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.current_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT auth.uid();
$$;

-- ------------------------------------------------------------
-- 2. INSTITUTION ACCESS
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.user_has_institution_access(
  target_institution_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.institution_id = target_institution_id
  );
$$;

-- ------------------------------------------------------------
-- 3. ENABLE RLS ON CORE ACADEMIC TABLES
-- ------------------------------------------------------------

ALTER TABLE IF EXISTS public.academic_sessions
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.academic_terms
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.academic_levels
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.academic_classes
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.academic_subjects
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.academic_offerings
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.academic_offering_subjects
  ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------
-- 4. REMOVE BROAD AUTHENTICATED POLICIES
-- ------------------------------------------------------------

DO $$
DECLARE
  policy_record RECORD;
BEGIN
  FOR policy_record IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'academic_sessions',
        'academic_terms',
        'academic_levels',
        'academic_classes',
        'academic_subjects',
        'academic_offerings',
        'academic_offering_subjects'
      )
      AND (
        qual = 'true'
        OR with_check = 'true'
      )
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON %I.%I',
      policy_record.policyname,
      policy_record.schemaname,
      policy_record.tablename
    );
  END LOOP;
END
$$;

-- ------------------------------------------------------------
-- 5. ACADEMIC SESSIONS
-- ------------------------------------------------------------

DROP POLICY IF EXISTS "academic_sessions_tenant_access"
ON public.academic_sessions;

CREATE POLICY "academic_sessions_tenant_access"
ON public.academic_sessions
FOR SELECT
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "academic_sessions_tenant_insert"
ON public.academic_sessions
FOR INSERT
TO authenticated
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "academic_sessions_tenant_update"
ON public.academic_sessions
FOR UPDATE
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
)
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

-- ------------------------------------------------------------
-- 6. ACADEMIC TERMS
-- ------------------------------------------------------------

DROP POLICY IF EXISTS "academic_terms_tenant_access"
ON public.academic_terms;

CREATE POLICY "academic_terms_tenant_access"
ON public.academic_terms
FOR SELECT
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "academic_terms_tenant_insert"
ON public.academic_terms
FOR INSERT
TO authenticated
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "academic_terms_tenant_update"
ON public.academic_terms
FOR UPDATE
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
)
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

-- ------------------------------------------------------------
-- 7. ACADEMIC LEVELS
-- ------------------------------------------------------------

DROP POLICY IF EXISTS "academic_levels_tenant_access"
ON public.academic_levels;

CREATE POLICY "academic_levels_tenant_access"
ON public.academic_levels
FOR SELECT
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "academic_levels_tenant_insert"
ON public.academic_levels
FOR INSERT
TO authenticated
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "academic_levels_tenant_update"
ON public.academic_levels
FOR UPDATE
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
)
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

-- ------------------------------------------------------------
-- 8. ACADEMIC CLASSES
-- ------------------------------------------------------------

DROP POLICY IF EXISTS "academic_classes_tenant_access"
ON public.academic_classes;

CREATE POLICY "academic_classes_tenant_access"
ON public.academic_classes
FOR SELECT
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "academic_classes_tenant_insert"
ON public.academic_classes
FOR INSERT
TO authenticated
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "academic_classes_tenant_update"
ON public.academic_classes
FOR UPDATE
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
)
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

-- ------------------------------------------------------------
-- 9. ACADEMIC SUBJECTS
-- ------------------------------------------------------------

DROP POLICY IF EXISTS "academic_subjects_tenant_access"
ON public.academic_subjects;

CREATE POLICY "academic_subjects_tenant_access"
ON public.academic_subjects
FOR SELECT
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "academic_subjects_tenant_insert"
ON public.academic_subjects
FOR INSERT
TO authenticated
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "academic_subjects_tenant_update"
ON public.academic_subjects
FOR UPDATE
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
)
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

-- ------------------------------------------------------------
-- 10. ACADEMIC OFFERINGS
-- ------------------------------------------------------------

DROP POLICY IF EXISTS "academic_offerings_tenant_access"
ON public.academic_offerings;

CREATE POLICY "academic_offerings_tenant_access"
ON public.academic_offerings
FOR SELECT
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "academic_offerings_tenant_insert"
ON public.academic_offerings
FOR INSERT
TO authenticated
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "academic_offerings_tenant_update"
ON public.academic_offerings
FOR UPDATE
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
)
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

-- ------------------------------------------------------------
-- 11. ACADEMIC OFFERING SUBJECTS
-- ------------------------------------------------------------

DROP POLICY IF EXISTS "academic_offering_subjects_tenant_access"
ON public.academic_offering_subjects;

CREATE POLICY "academic_offering_subjects_tenant_access"
ON public.academic_offering_subjects
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.academic_offerings ao
    WHERE ao.id = academic_offering_subjects.academic_offering_id
      AND public.user_has_institution_access(ao.institution_id)
  )
);

CREATE POLICY "academic_offering_subjects_tenant_insert"
ON public.academic_offering_subjects
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.academic_offerings ao
    WHERE ao.id = academic_offering_subjects.academic_offering_id
      AND public.user_has_institution_access(ao.institution_id)
  )
);

CREATE POLICY "academic_offering_subjects_tenant_update"
ON public.academic_offering_subjects
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.academic_offerings ao
    WHERE ao.id = academic_offering_subjects.academic_offering_id
      AND public.user_has_institution_access(ao.institution_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.academic_offerings ao
    WHERE ao.id = academic_offering_subjects.academic_offering_id
      AND public.user_has_institution_access(ao.institution_id)
  )
);

COMMIT;