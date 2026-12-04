BEGIN;

-- ============================================================================
-- ACADENCE SECURITY — RLS PHASE 1
-- Tenant isolation for core institution-scoped data
-- ============================================================================

-- ============================================================================
-- 1. HELPER FUNCTION
-- ============================================================================
-- Determines whether the currently authenticated user can access an
-- institution's data.
--
-- Access is granted when:
--   A. The user has a role assigned to that institution, OR
--   B. The user is a platform super administrator.
--
-- SECURITY DEFINER allows this function to safely inspect user_roles even
-- after RLS is enabled on that table.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.user_has_institution_access(
    target_institution_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN

    -- No authenticated user
    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;

    -- No institution supplied
    IF target_institution_id IS NULL THEN
        RETURN FALSE;
    END IF;

    -- Platform super administrator
    IF EXISTS (
        SELECT 1
        FROM public.user_roles ur
        JOIN public.roles r
            ON r.id = ur.role_id
        WHERE ur.user_id = auth.uid()
          AND ur.institution_id IS NULL
          AND r.name = 'super_admin'
          AND r.is_system = TRUE
    ) THEN
        RETURN TRUE;
    END IF;

    -- Institution-specific role
    IF EXISTS (
        SELECT 1
        FROM public.user_roles ur
        WHERE ur.user_id = auth.uid()
          AND ur.institution_id = target_institution_id
    ) THEN
        RETURN TRUE;
    END IF;

    RETURN FALSE;

END;
$$;

COMMENT ON FUNCTION public.user_has_institution_access(UUID)
IS
'Returns TRUE when the authenticated user belongs to the specified institution or is a platform super administrator.';


-- ============================================================================
-- 2. ENABLE RLS
-- ============================================================================
-- These are the core institution-scoped tables currently known to contain
-- tenant-sensitive academic data.
-- ============================================================================

ALTER TABLE public.academic_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_levels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_offerings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_progression_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_terms ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.assessments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.grading_systems ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.guardians ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;


-- ============================================================================
-- 3. REMOVE INSECURE "authenticated = everything" POLICIES
-- ============================================================================
-- Existing policies using:
--
--     USING (true)
--
-- effectively expose every institution's records to every authenticated
-- user. They must be removed before creating the tenant policies below.
-- ============================================================================

DROP POLICY IF EXISTS "Authenticated users can view academic classes"
ON public.academic_classes;

DROP POLICY IF EXISTS "Authenticated users can view academic levels"
ON public.academic_levels;

DROP POLICY IF EXISTS "Authenticated users can view academic offerings"
ON public.academic_offerings;

DROP POLICY IF EXISTS "Authenticated users can view academic progression rules"
ON public.academic_progression_rules;

DROP POLICY IF EXISTS "Authenticated users can view academic subjects"
ON public.academic_subjects;

DROP POLICY IF EXISTS "Authenticated users can view assessments"
ON public.assessments;

DROP POLICY IF EXISTS "Authenticated users can view attendance records"
ON public.attendance_records;

DROP POLICY IF EXISTS "Authenticated users can view attendance sessions"
ON public.attendance_sessions;

DROP POLICY IF EXISTS "Authenticated users can view departments"
ON public.departments;

DROP POLICY IF EXISTS "Authenticated users can view grade scales"
ON public.grade_scales;

DROP POLICY IF EXISTS "Authenticated users can view grading systems"
ON public.grading_systems;

DROP POLICY IF EXISTS "Authenticated users can view guardians"
ON public.guardians;

DROP POLICY IF EXISTS "Authenticated users can view staff"
ON public.staff;

DROP POLICY IF EXISTS "Authenticated users can view staff subject assignments"
ON public.staff_subject_assignments;

DROP POLICY IF EXISTS "Authenticated users can view student academic performance"
ON public.student_academic_performance;

DROP POLICY IF EXISTS "Authenticated users can view student assessment scores"
ON public.student_assessment_scores;

DROP POLICY IF EXISTS "Authenticated users can view students"
ON public.students;


-- ============================================================================
-- 4. TENANT-ISOLATED SELECT POLICIES
-- ============================================================================

CREATE POLICY "tenant_select_academic_classes"
ON public.academic_classes
FOR SELECT
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
);


CREATE POLICY "tenant_select_academic_levels"
ON public.academic_levels
FOR SELECT
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
);


CREATE POLICY "tenant_select_academic_offerings"
ON public.academic_offerings
FOR SELECT
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
);


CREATE POLICY "tenant_select_academic_progression_rules"
ON public.academic_progression_rules
FOR SELECT
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
);


CREATE POLICY "tenant_select_academic_sessions"
ON public.academic_sessions
FOR SELECT
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
);


CREATE POLICY "tenant_select_academic_settings"
ON public.academic_settings
FOR SELECT
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
);


CREATE POLICY "tenant_select_academic_subjects"
ON public.academic_subjects
FOR SELECT
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
);


CREATE POLICY "tenant_select_academic_terms"
ON public.academic_terms
FOR SELECT
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
);


CREATE POLICY "tenant_select_assessments"
ON public.assessments
FOR SELECT
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
);


CREATE POLICY "tenant_select_departments"
ON public.departments
FOR SELECT
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
);


CREATE POLICY "tenant_select_grading_systems"
ON public.grading_systems
FOR SELECT
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
);


CREATE POLICY "tenant_select_guardians"
ON public.guardians
FOR SELECT
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
);


CREATE POLICY "tenant_select_staff"
ON public.staff
FOR SELECT
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
);


CREATE POLICY "tenant_select_students"
ON public.students
FOR SELECT
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
);


-- ============================================================================
-- 5. IMPORTANT SECURITY DEFAULT
-- ============================================================================
-- No INSERT / UPDATE / DELETE policies are created yet.
--
-- Therefore authenticated users cannot modify these tables directly.
-- Those permissions will be added later through RBAC policies and the
-- backend/API layer.
-- ============================================================================

COMMIT;