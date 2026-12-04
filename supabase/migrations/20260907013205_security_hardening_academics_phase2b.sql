-- ============================================================
-- ACADENCE SECURITY HARDENING
-- Phase 2B: Student & Academic Records
-- ============================================================

-- ------------------------------------------------------------
-- 1. Enable RLS
-- ------------------------------------------------------------

ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_academic_performance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_assessment_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_class_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_guardians ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_progressions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_result_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_transcript_records ENABLE ROW LEVEL SECURITY;


-- ------------------------------------------------------------
-- 2. Remove old broad authenticated SELECT policies
-- ------------------------------------------------------------

DROP POLICY IF EXISTS "Authenticated users can view students"
ON public.students;

DROP POLICY IF EXISTS "Authenticated users can view academic performance"
ON public.student_academic_performance;

DROP POLICY IF EXISTS "Authenticated users can view student assessment scores"
ON public.student_assessment_scores;

DROP POLICY IF EXISTS "Authenticated users can view student class enrollments"
ON public.student_class_enrollments;

DROP POLICY IF EXISTS "Authenticated users can view student guardians"
ON public.student_guardians;

DROP POLICY IF EXISTS "Authenticated users can view student progressions"
ON public.student_progressions;

DROP POLICY IF EXISTS "Authenticated users can view result summaries"
ON public.student_result_summaries;

DROP POLICY IF EXISTS "Authenticated users can view student results"
ON public.student_results;

DROP POLICY IF EXISTS "Authenticated users can view transcript records"
ON public.student_transcript_records;


-- ------------------------------------------------------------
-- 3. STUDENTS
-- ------------------------------------------------------------

CREATE POLICY students_tenant_access
ON public.students
FOR SELECT
TO authenticated
USING (
  user_has_institution_access(institution_id)
);

CREATE POLICY students_tenant_insert
ON public.students
FOR INSERT
TO authenticated
WITH CHECK (
  user_has_institution_access(institution_id)
);

CREATE POLICY students_tenant_update
ON public.students
FOR UPDATE
TO authenticated
USING (
  user_has_institution_access(institution_id)
)
WITH CHECK (
  user_has_institution_access(institution_id)
);


-- ------------------------------------------------------------
-- 4. STUDENT ACADEMIC PERFORMANCE
-- Tenant resolved through students
-- ------------------------------------------------------------

CREATE POLICY student_academic_performance_tenant_access
ON public.student_academic_performance
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_academic_performance.student_id
      AND user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY student_academic_performance_tenant_insert
ON public.student_academic_performance
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_academic_performance.student_id
      AND user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY student_academic_performance_tenant_update
ON public.student_academic_performance
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_academic_performance.student_id
      AND user_has_institution_access(s.institution_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_academic_performance.student_id
      AND user_has_institution_access(s.institution_id)
  )
);


-- ------------------------------------------------------------
-- 5. STUDENT ASSESSMENT SCORES
-- Tenant resolved through students
-- ------------------------------------------------------------

CREATE POLICY student_assessment_scores_tenant_access
ON public.student_assessment_scores
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_assessment_scores.student_id
      AND user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY student_assessment_scores_tenant_insert
ON public.student_assessment_scores
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_assessment_scores.student_id
      AND user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY student_assessment_scores_tenant_update
ON public.student_assessment_scores
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_assessment_scores.student_id
      AND user_has_institution_access(s.institution_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_assessment_scores.student_id
      AND user_has_institution_access(s.institution_id)
  )
);


-- ------------------------------------------------------------
-- 6. STUDENT CLASS ENROLLMENTS
-- Tenant resolved through students
-- ------------------------------------------------------------

CREATE POLICY student_class_enrollments_tenant_access
ON public.student_class_enrollments
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_class_enrollments.student_id
      AND user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY student_class_enrollments_tenant_insert
ON public.student_class_enrollments
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_class_enrollments.student_id
      AND user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY student_class_enrollments_tenant_update
ON public.student_class_enrollments
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_class_enrollments.student_id
      AND user_has_institution_access(s.institution_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_class_enrollments.student_id
      AND user_has_institution_access(s.institution_id)
  )
);


-- ------------------------------------------------------------
-- 7. STUDENT GUARDIANS
-- Tenant resolved through students
-- ------------------------------------------------------------

CREATE POLICY student_guardians_tenant_access
ON public.student_guardians
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_guardians.student_id
      AND user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY student_guardians_tenant_insert
ON public.student_guardians
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_guardians.student_id
      AND user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY student_guardians_tenant_update
ON public.student_guardians
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_guardians.student_id
      AND user_has_institution_access(s.institution_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_guardians.student_id
      AND user_has_institution_access(s.institution_id)
  )
);


-- ------------------------------------------------------------
-- 8. STUDENT PROGRESSIONS
-- Tenant resolved through students
-- ------------------------------------------------------------

CREATE POLICY student_progressions_tenant_access
ON public.student_progressions
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_progressions.student_id
      AND user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY student_progressions_tenant_insert
ON public.student_progressions
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_progressions.student_id
      AND user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY student_progressions_tenant_update
ON public.student_progressions
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_progressions.student_id
      AND user_has_institution_access(s.institution_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_progressions.student_id
      AND user_has_institution_access(s.institution_id)
  )
);


-- ------------------------------------------------------------
-- 9. STUDENT RESULT SUMMARIES
-- Tenant resolved through students
-- ------------------------------------------------------------

CREATE POLICY student_result_summaries_tenant_access
ON public.student_result_summaries
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_result_summaries.student_id
      AND user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY student_result_summaries_tenant_insert
ON public.student_result_summaries
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_result_summaries.student_id
      AND user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY student_result_summaries_tenant_update
ON public.student_result_summaries
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_result_summaries.student_id
      AND user_has_institution_access(s.institution_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_result_summaries.student_id
      AND user_has_institution_access(s.institution_id)
  )
);


-- ------------------------------------------------------------
-- 10. STUDENT RESULTS
-- Tenant resolved through students
-- ------------------------------------------------------------

CREATE POLICY student_results_tenant_access
ON public.student_results
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_results.student_id
      AND user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY student_results_tenant_insert
ON public.student_results
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_results.student_id
      AND user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY student_results_tenant_update
ON public.student_results
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_results.student_id
      AND user_has_institution_access(s.institution_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_results.student_id
      AND user_has_institution_access(s.institution_id)
  )
);


-- ------------------------------------------------------------
-- 11. STUDENT TRANSCRIPT RECORDS
-- Tenant resolved through students
-- ------------------------------------------------------------

CREATE POLICY student_transcript_records_tenant_access
ON public.student_transcript_records
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_transcript_records.student_id
      AND user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY student_transcript_records_tenant_insert
ON public.student_transcript_records
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_transcript_records.student_id
      AND user_has_institution_access(s.institution_id)
  )
);

CREATE POLICY student_transcript_records_tenant_update
ON public.student_transcript_records
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_transcript_records.student_id
      AND user_has_institution_access(s.institution_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = student_transcript_records.student_id
      AND user_has_institution_access(s.institution_id)
  )
);