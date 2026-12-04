-- ============================================================================
-- ACADENCE NEST
-- Migration: Security and Integration Hardening
-- ============================================================================
--
-- PURPOSE
--   1. Secure existing enrollment_records, learning_sessions and notifications.
--   2. Add institution-scoped RLS policies to ACADENCE Learn.
--   3. Add institution-scoped RLS policies to ACADENCE Verify.
--   4. Protect NEST applicant profiles and education history.
--   5. Preserve the existing identity, RBAC, admissions and academic systems.
--
-- ARCHITECTURAL RULES
--   - Reuse the existing institutions and academic infrastructure.
--   - Reuse user_has_institution_access(institution_id).
--   - Do not recreate existing tables or shared functions.
--   - Do not disable existing RLS.
--   - Do not grant anonymous users access to private institutional records.
--   - Make policy creation safe to rerun.
--
-- IMPORTANT
--   Review this migration against the linked project's current schema before
--   applying it to Supabase Cloud.
--
-- ============================================================================


-- ============================================================================
-- 1. SECURE EXISTING ENROLLMENT RECORDS
-- ============================================================================

ALTER TABLE public.enrollment_records
    ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS enrollment_records_nest_tenant_select
    ON public.enrollment_records;

CREATE POLICY enrollment_records_nest_tenant_select
    ON public.enrollment_records
    FOR SELECT
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS enrollment_records_nest_tenant_insert
    ON public.enrollment_records;

CREATE POLICY enrollment_records_nest_tenant_insert
    ON public.enrollment_records
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS enrollment_records_nest_tenant_update
    ON public.enrollment_records;

CREATE POLICY enrollment_records_nest_tenant_update
    ON public.enrollment_records
    FOR UPDATE
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    )
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );


-- ============================================================================
-- 2. SECURE EXISTING LEARNING SESSIONS
-- ============================================================================

ALTER TABLE public.learning_sessions
    ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS learning_sessions_nest_tenant_select
    ON public.learning_sessions;

CREATE POLICY learning_sessions_nest_tenant_select
    ON public.learning_sessions
    FOR SELECT
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS learning_sessions_nest_tenant_insert
    ON public.learning_sessions;

CREATE POLICY learning_sessions_nest_tenant_insert
    ON public.learning_sessions
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS learning_sessions_nest_tenant_update
    ON public.learning_sessions;

CREATE POLICY learning_sessions_nest_tenant_update
    ON public.learning_sessions
    FOR UPDATE
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    )
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );


-- ============================================================================
-- 3. SECURE EXISTING NOTIFICATIONS
-- ============================================================================

ALTER TABLE public.notifications
    ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notifications_nest_tenant_select
    ON public.notifications;

CREATE POLICY notifications_nest_tenant_select
    ON public.notifications
    FOR SELECT
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS notifications_nest_tenant_insert
    ON public.notifications;

CREATE POLICY notifications_nest_tenant_insert
    ON public.notifications
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS notifications_nest_tenant_update
    ON public.notifications;

CREATE POLICY notifications_nest_tenant_update
    ON public.notifications
    FOR UPDATE
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    )
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );


-- ============================================================================
-- 4. SECURE ACADENCE LEARN COURSES
-- ============================================================================

ALTER TABLE public.learn_courses
    ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS learn_courses_nest_tenant_select
    ON public.learn_courses;

CREATE POLICY learn_courses_nest_tenant_select
    ON public.learn_courses
    FOR SELECT
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS learn_courses_nest_tenant_insert
    ON public.learn_courses;

CREATE POLICY learn_courses_nest_tenant_insert
    ON public.learn_courses
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS learn_courses_nest_tenant_update
    ON public.learn_courses;

CREATE POLICY learn_courses_nest_tenant_update
    ON public.learn_courses
    FOR UPDATE
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    )
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );


-- ============================================================================
-- 5. SECURE ACADENCE LEARN ENROLLMENTS
-- ============================================================================

ALTER TABLE public.learn_enrollments
    ENABLE ROW LEVEL SECURITY;

-- Institutional users can see enrollments belonging to their institution.
-- Learners can also see their own enrollment records.

DROP POLICY IF EXISTS learn_enrollments_nest_tenant_select
    ON public.learn_enrollments;

CREATE POLICY learn_enrollments_nest_tenant_select
    ON public.learn_enrollments
    FOR SELECT
    TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR public.user_has_institution_access(institution_id)
    );

-- Enrollment creation is restricted to users with institutional access.

DROP POLICY IF EXISTS learn_enrollments_nest_tenant_insert
    ON public.learn_enrollments;

CREATE POLICY learn_enrollments_nest_tenant_insert
    ON public.learn_enrollments
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );

-- Only institution-authorized users can change enrollment records.
-- Learners cannot modify their own enrollment status through this policy.

DROP POLICY IF EXISTS learn_enrollments_nest_tenant_update
    ON public.learn_enrollments;

CREATE POLICY learn_enrollments_nest_tenant_update
    ON public.learn_enrollments
    FOR UPDATE
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    )
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );


-- ============================================================================
-- 6. SECURE ACADENCE LEARN ASSIGNMENTS
-- ============================================================================

ALTER TABLE public.learn_assignments
    ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS learn_assignments_nest_tenant_select
    ON public.learn_assignments;

CREATE POLICY learn_assignments_nest_tenant_select
    ON public.learn_assignments
    FOR SELECT
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS learn_assignments_nest_tenant_insert
    ON public.learn_assignments;

CREATE POLICY learn_assignments_nest_tenant_insert
    ON public.learn_assignments
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS learn_assignments_nest_tenant_update
    ON public.learn_assignments;

CREATE POLICY learn_assignments_nest_tenant_update
    ON public.learn_assignments
    FOR UPDATE
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    )
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );


-- ============================================================================
-- 7. SECURE ACADENCE VERIFY CREDENTIALS
-- ============================================================================

ALTER TABLE public.verify_credentials
    ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS verify_credentials_nest_tenant_select
    ON public.verify_credentials;

CREATE POLICY verify_credentials_nest_tenant_select
    ON public.verify_credentials
    FOR SELECT
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS verify_credentials_nest_tenant_insert
    ON public.verify_credentials;

CREATE POLICY verify_credentials_nest_tenant_insert
    ON public.verify_credentials
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS verify_credentials_nest_tenant_update
    ON public.verify_credentials;

CREATE POLICY verify_credentials_nest_tenant_update
    ON public.verify_credentials
    FOR UPDATE
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    )
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );


-- ============================================================================
-- 8. SECURE ACADENCE VERIFY CREDENTIAL TYPES
-- ============================================================================

ALTER TABLE public.verify_credential_types
    ENABLE ROW LEVEL SECURITY;

-- Credential types without an institution_id are treated as shared definitions.
-- Institution-specific types remain restricted to authorized institution users.

DROP POLICY IF EXISTS verify_credential_types_nest_tenant_select
    ON public.verify_credential_types;

CREATE POLICY verify_credential_types_nest_tenant_select
    ON public.verify_credential_types
    FOR SELECT
    TO authenticated
    USING (
        institution_id IS NULL
        OR public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS verify_credential_types_nest_tenant_insert
    ON public.verify_credential_types;

CREATE POLICY verify_credential_types_nest_tenant_insert
    ON public.verify_credential_types
    FOR INSERT
    TO authenticated
    WITH CHECK (
        institution_id IS NOT NULL
        AND public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS verify_credential_types_nest_tenant_update
    ON public.verify_credential_types;

CREATE POLICY verify_credential_types_nest_tenant_update
    ON public.verify_credential_types
    FOR UPDATE
    TO authenticated
    USING (
        institution_id IS NOT NULL
        AND public.user_has_institution_access(institution_id)
    )
    WITH CHECK (
        institution_id IS NOT NULL
        AND public.user_has_institution_access(institution_id)
    );


-- ============================================================================
-- 9. SECURE ACADENCE VERIFY CREDENTIAL TEMPLATES
-- ============================================================================

ALTER TABLE public.verify_credential_templates
    ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS verify_credential_templates_nest_tenant_select
    ON public.verify_credential_templates;

CREATE POLICY verify_credential_templates_nest_tenant_select
    ON public.verify_credential_templates
    FOR SELECT
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS verify_credential_templates_nest_tenant_insert
    ON public.verify_credential_templates;

CREATE POLICY verify_credential_templates_nest_tenant_insert
    ON public.verify_credential_templates
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS verify_credential_templates_nest_tenant_update
    ON public.verify_credential_templates;

CREATE POLICY verify_credential_templates_nest_tenant_update
    ON public.verify_credential_templates
    FOR UPDATE
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    )
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );


-- ============================================================================
-- 10. SECURE ACADENCE VERIFY RECIPIENTS
-- ============================================================================

ALTER TABLE public.verify_recipients
    ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS verify_recipients_nest_tenant_select
    ON public.verify_recipients;

CREATE POLICY verify_recipients_nest_tenant_select
    ON public.verify_recipients
    FOR SELECT
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS verify_recipients_nest_tenant_insert
    ON public.verify_recipients;

CREATE POLICY verify_recipients_nest_tenant_insert
    ON public.verify_recipients
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );

DROP POLICY IF EXISTS verify_recipients_nest_tenant_update
    ON public.verify_recipients;

CREATE POLICY verify_recipients_nest_tenant_update
    ON public.verify_recipients
    FOR UPDATE
    TO authenticated
    USING (
        public.user_has_institution_access(institution_id)
    )
    WITH CHECK (
        public.user_has_institution_access(institution_id)
    );


-- ============================================================================
-- 11. SECURE NEST APPLICANT PROFILES
-- ============================================================================

ALTER TABLE public.nest_applicant_profiles
    ENABLE ROW LEVEL SECURITY;

-- Applicant profiles do not contain institution_id directly.
-- Access is derived through the existing applicants table.
--
-- This section assumes applicants.id and applicants.institution_id exist.
-- Confirm that relationship against the current schema before deployment.

DROP POLICY IF EXISTS nest_applicant_profiles_nest_tenant_select
    ON public.nest_applicant_profiles;

CREATE POLICY nest_applicant_profiles_nest_tenant_select
    ON public.nest_applicant_profiles
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.applicants AS a
            WHERE a.id = nest_applicant_profiles.applicant_id
              AND public.user_has_institution_access(a.institution_id)
        )
    );

DROP POLICY IF EXISTS nest_applicant_profiles_nest_tenant_insert
    ON public.nest_applicant_profiles;

CREATE POLICY nest_applicant_profiles_nest_tenant_insert
    ON public.nest_applicant_profiles
    FOR INSERT
    TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM public.applicants AS a
            WHERE a.id = nest_applicant_profiles.applicant_id
              AND public.user_has_institution_access(a.institution_id)
        )
    );

DROP POLICY IF EXISTS nest_applicant_profiles_nest_tenant_update
    ON public.nest_applicant_profiles;

CREATE POLICY nest_applicant_profiles_nest_tenant_update
    ON public.nest_applicant_profiles
    FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.applicants AS a
            WHERE a.id = nest_applicant_profiles.applicant_id
              AND public.user_has_institution_access(a.institution_id)
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM public.applicants AS a
            WHERE a.id = nest_applicant_profiles.applicant_id
              AND public.user_has_institution_access(a.institution_id)
        )
    );


-- ============================================================================
-- 12. SECURE NEST EDUCATION HISTORY
-- ============================================================================

ALTER TABLE public.nest_education_history
    ENABLE ROW LEVEL SECURITY;

-- Education history is protected through the owning applicant's institution.

DROP POLICY IF EXISTS nest_education_history_nest_tenant_select
    ON public.nest_education_history;

CREATE POLICY nest_education_history_nest_tenant_select
    ON public.nest_education_history
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.applicants AS a
            WHERE a.id = nest_education_history.applicant_id
              AND public.user_has_institution_access(a.institution_id)
        )
    );

DROP POLICY IF EXISTS nest_education_history_nest_tenant_insert
    ON public.nest_education_history;

CREATE POLICY nest_education_history_nest_tenant_insert
    ON public.nest_education_history
    FOR INSERT
    TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM public.applicants AS a
            WHERE a.id = nest_education_history.applicant_id
              AND public.user_has_institution_access(a.institution_id)
        )
    );

DROP POLICY IF EXISTS nest_education_history_nest_tenant_update
    ON public.nest_education_history;

CREATE POLICY nest_education_history_nest_tenant_update
    ON public.nest_education_history
    FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.applicants AS a
            WHERE a.id = nest_education_history.applicant_id
              AND public.user_has_institution_access(a.institution_id)
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM public.applicants AS a
            WHERE a.id = nest_education_history.applicant_id
              AND public.user_has_institution_access(a.institution_id)
        )
    );


-- ============================================================================
-- 13. MIGRATION COMPLETION NOTES
-- ============================================================================

-- No existing tables have been recreated.
-- No existing identity or RBAC functions have been replaced.
-- No public or anonymous policies have been added.
-- No DELETE policies have been added.
--
-- Applicant-facing self-service access and public credential verification
-- require separate policies designed around their respective access models.
--
-- Validate all policies and test institution isolation before deployment.

-- ============================================================================
-- END OF MIGRATION
-- ============================================================================