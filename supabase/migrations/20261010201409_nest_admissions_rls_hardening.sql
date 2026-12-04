-- ACADENCE NEST: Admissions security hardening
-- Restrict applicant and institutional data to authorized access.
-- Public applicant submissions must use a trusted backend/Edge Function.

BEGIN;

-- 1. Enable RLS on admissions and applicant tables.
ALTER TABLE public.institutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applicants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admission_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admission_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admission_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_onboarding ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_enrollments ENABLE ROW LEVEL SECURITY;

-- Role assignments must not be directly accessible to client roles.
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- 2. Remove excessive table privileges.
-- This removes DELETE, TRUNCATE, REFERENCES, and TRIGGER privileges too.
REVOKE ALL PRIVILEGES ON TABLE
    public.applicants,
    public.user_roles,
    public.institutions,
    public.applications,
    public.application_documents,
    public.admission_cycles,
    public.admission_decisions,
    public.admission_offers,
    public.student_onboarding,
    public.student_enrollments
FROM PUBLIC, anon, authenticated;

-- 3. Restore only the required authenticated privileges.
-- Institutions cannot be created directly through this client-facing baseline.
GRANT SELECT, UPDATE
ON TABLE public.institutions
TO authenticated;

GRANT SELECT, INSERT, UPDATE
ON TABLE
    public.applicants,
    public.applications,
    public.application_documents,
    public.admission_cycles,
    public.admission_decisions,
    public.admission_offers,
    public.student_onboarding,
    public.student_enrollments
TO authenticated;

-- user_roles intentionally receives no direct client grants.
-- The SECURITY DEFINER tenant-access helper can still inspect it.

-- 4. Remove previously created policies that this migration replaces.
DROP POLICY IF EXISTS student_enrollments_tenant_access
    ON public.student_enrollments;
DROP POLICY IF EXISTS student_enrollments_tenant_insert
    ON public.student_enrollments;
DROP POLICY IF EXISTS student_enrollments_tenant_update
    ON public.student_enrollments;

-- 5. Create institution-tenant policies.
DO $migration$
DECLARE
    tbl TEXT;
    tenant_col TEXT;
    policy_suffix TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'institutions',
        'applicants',
        'applications',
        'application_documents',
        'admission_cycles',
        'admission_decisions',
        'admission_offers',
        'student_onboarding',
        'student_enrollments'
    ]
    LOOP
        tenant_col := CASE
            WHEN tbl = 'institutions' THEN 'id'
            ELSE 'institution_id'
        END;

        -- Remove policies created by an earlier version of this migration.
        FOREACH policy_suffix IN ARRAY ARRAY[
            'select', 'insert', 'update'
        ]
        LOOP
            EXECUTE format(
                'DROP POLICY IF EXISTS %I ON public.%I',
                tbl || '_nest_tenant_' || policy_suffix,
                tbl
            );
        END LOOP;

        -- Read only records belonging to an institution the user can access.
        EXECUTE format(
            'CREATE POLICY %I ON public.%I
             FOR SELECT TO authenticated
             USING (public.user_has_institution_access(%I))',
            tbl || '_nest_tenant_select',
            tbl,
            tenant_col
        );

        -- Institution creation must go through trusted onboarding logic.
        IF tbl <> 'institutions' THEN
            EXECUTE format(
                'CREATE POLICY %I ON public.%I
                 FOR INSERT TO authenticated
                 WITH CHECK (public.user_has_institution_access(%I))',
                tbl || '_nest_tenant_insert',
                tbl,
                tenant_col
            );
        END IF;

        -- Updates must remain within the user's authorized institution.
        EXECUTE format(
            'CREATE POLICY %I ON public.%I
             FOR UPDATE TO authenticated
             USING (public.user_has_institution_access(%I))
             WITH CHECK (public.user_has_institution_access(%I))',
            tbl || '_nest_tenant_update',
            tbl,
            tenant_col,
            tenant_col
        );
    END LOOP;
END;
$migration$;

COMMIT;