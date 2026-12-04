BEGIN;

-- ============================================================
-- ACADENCE SECURITY HARDENING - ACADEMICS PHASE 2A
-- Tenant isolation for directly mapped academic tables.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Ensure RLS is enabled
-- ------------------------------------------------------------

ALTER TABLE IF EXISTS public.academic_progression_rules
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.assessments
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.departments
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.grading_systems
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.guardians
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.staff
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.grade_scales
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.staff_subject_assignments
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.attendance_sessions
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.attendance_records
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.student_enrollments
  ENABLE ROW LEVEL SECURITY;


-- ------------------------------------------------------------
-- 2. Remove known broad authenticated SELECT policies
-- ------------------------------------------------------------

DROP POLICY IF EXISTS
  "Authenticated users can view progression rules"
  ON public.academic_progression_rules;

DROP POLICY IF EXISTS
  "Authenticated users can view assessments"
  ON public.assessments;

DROP POLICY IF EXISTS
  "Authenticated users can view departments"
  ON public.departments;

DROP POLICY IF EXISTS
  "Authenticated users can view grading systems"
  ON public.grading_systems;

DROP POLICY IF EXISTS
  "Authenticated users can view guardians"
  ON public.guardians;

DROP POLICY IF EXISTS
  "Authenticated users can view staff"
  ON public.staff;

DROP POLICY IF EXISTS
  "Authenticated users can view grade scales"
  ON public.grade_scales;

DROP POLICY IF EXISTS
  "Authenticated users can view staff subject assignments"
  ON public.staff_subject_assignments;

DROP POLICY IF EXISTS
  "Authenticated users can view attendance sessions"
  ON public.attendance_sessions;

DROP POLICY IF EXISTS
  "Authenticated users can view attendance records"
  ON public.attendance_records;

DROP POLICY IF EXISTS
  "Authenticated users can view student enrollments"
  ON public.student_enrollments;


-- ------------------------------------------------------------
-- 3. Direct institution_id tables
-- ------------------------------------------------------------

CREATE POLICY "academic_progression_rules_tenant_access"
ON public.academic_progression_rules
FOR SELECT
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "academic_progression_rules_tenant_insert"
ON public.academic_progression_rules
FOR INSERT
TO authenticated
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "academic_progression_rules_tenant_update"
ON public.academic_progression_rules
FOR UPDATE
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
)
WITH CHECK (
  public.user_has_institution_access(institution_id)
);


CREATE POLICY "assessments_tenant_access"
ON public.assessments
FOR SELECT
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "assessments_tenant_insert"
ON public.assessments
FOR INSERT
TO authenticated
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "assessments_tenant_update"
ON public.assessments
FOR UPDATE
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
)
WITH CHECK (
  public.user_has_institution_access(institution_id)
);


CREATE POLICY "departments_tenant_access"
ON public.departments
FOR SELECT
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "departments_tenant_insert"
ON public.departments
FOR INSERT
TO authenticated
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "departments_tenant_update"
ON public.departments
FOR UPDATE
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
)
WITH CHECK (
  public.user_has_institution_access(institution_id)
);


CREATE POLICY "grading_systems_tenant_access"
ON public.grading_systems
FOR SELECT
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "grading_systems_tenant_insert"
ON public.grading_systems
FOR INSERT
TO authenticated
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "grading_systems_tenant_update"
ON public.grading_systems
FOR UPDATE
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
)
WITH CHECK (
  public.user_has_institution_access(institution_id)
);


CREATE POLICY "guardians_tenant_access"
ON public.guardians
FOR SELECT
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "guardians_tenant_insert"
ON public.guardians
FOR INSERT
TO authenticated
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "guardians_tenant_update"
ON public.guardians
FOR UPDATE
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
)
WITH CHECK (
  public.user_has_institution_access(institution_id)
);


CREATE POLICY "staff_tenant_access"
ON public.staff
FOR SELECT
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "staff_tenant_insert"
ON public.staff
FOR INSERT
TO authenticated
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "staff_tenant_update"
ON public.staff
FOR UPDATE
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
)
WITH CHECK (
  public.user_has_institution_access(institution_id)
);


-- ------------------------------------------------------------
-- 4. Grade scales inherit tenant through grading_systems
-- ------------------------------------------------------------

CREATE POLICY "grade_scales_tenant_access"
ON public.grade_scales
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.grading_systems gs
    WHERE gs.id = grade_scales.grading_system_id
      AND public.user_has_institution_access(gs.institution_id)
  )
);

CREATE POLICY "grade_scales_tenant_insert"
ON public.grade_scales
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.grading_systems gs
    WHERE gs.id = grade_scales.grading_system_id
      AND public.user_has_institution_access(gs.institution_id)
  )
);

CREATE POLICY "grade_scales_tenant_update"
ON public.grade_scales
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.grading_systems gs
    WHERE gs.id = grade_scales.grading_system_id
      AND public.user_has_institution_access(gs.institution_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.grading_systems gs
    WHERE gs.id = grade_scales.grading_system_id
      AND public.user_has_institution_access(gs.institution_id)
  )
);


-- ------------------------------------------------------------
-- 5. Staff subject assignments inherit tenant through staff
-- ------------------------------------------------------------

CREATE POLICY "staff_subject_assignments_tenant_access"
ON public.staff_subject_assignments
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.staff s
    WHERE s.id = staff_subject_assignments.staff_id
      AND public.user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY "staff_subject_assignments_tenant_insert"
ON public.staff_subject_assignments
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.staff s
    WHERE s.id = staff_subject_assignments.staff_id
      AND public.user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY "staff_subject_assignments_tenant_update"
ON public.staff_subject_assignments
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.staff s
    WHERE s.id = staff_subject_assignments.staff_id
      AND public.user_has_institution_access(s.institution_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.staff s
    WHERE s.id = staff_subject_assignments.staff_id
      AND public.user_has_institution_access(s.institution_id)
  )
);


-- ------------------------------------------------------------
-- 6. Attendance sessions inherit tenant through staff
-- ------------------------------------------------------------

CREATE POLICY "attendance_sessions_tenant_access"
ON public.attendance_sessions
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.staff s
    WHERE s.id = attendance_sessions.staff_id
      AND public.user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY "attendance_sessions_tenant_insert"
ON public.attendance_sessions
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.staff s
    WHERE s.id = attendance_sessions.staff_id
      AND public.user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY "attendance_sessions_tenant_update"
ON public.attendance_sessions
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.staff s
    WHERE s.id = attendance_sessions.staff_id
      AND public.user_has_institution_access(s.institution_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.staff s
    WHERE s.id = attendance_sessions.staff_id
      AND public.user_has_institution_access(s.institution_id)
  )
);


-- ------------------------------------------------------------
-- 7. Attendance records inherit tenant through attendance session
-- ------------------------------------------------------------

CREATE POLICY "attendance_records_tenant_access"
ON public.attendance_records
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.attendance_sessions ats
    JOIN public.staff s
      ON s.id = ats.staff_id
    WHERE ats.id = attendance_records.attendance_session_id
      AND public.user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY "attendance_records_tenant_insert"
ON public.attendance_records
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.attendance_sessions ats
    JOIN public.staff s
      ON s.id = ats.staff_id
    WHERE ats.id = attendance_records.attendance_session_id
      AND public.user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY "attendance_records_tenant_update"
ON public.attendance_records
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.attendance_sessions ats
    JOIN public.staff s
      ON s.id = ats.staff_id
    WHERE ats.id = attendance_records.attendance_session_id
      AND public.user_has_institution_access(s.institution_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.attendance_sessions ats
    JOIN public.staff s
      ON s.id = ats.staff_id
    WHERE ats.id = attendance_records.attendance_session_id
      AND public.user_has_institution_access(s.institution_id)
  )
);


-- ------------------------------------------------------------
-- 8. Student enrollments have direct institution_id
-- ------------------------------------------------------------

CREATE POLICY "student_enrollments_tenant_access"
ON public.student_enrollments
FOR SELECT
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "student_enrollments_tenant_insert"
ON public.student_enrollments
FOR INSERT
TO authenticated
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

CREATE POLICY "student_enrollments_tenant_update"
ON public.student_enrollments
FOR UPDATE
TO authenticated
USING (
  public.user_has_institution_access(institution_id)
)
WITH CHECK (
  public.user_has_institution_access(institution_id)
);

COMMIT;