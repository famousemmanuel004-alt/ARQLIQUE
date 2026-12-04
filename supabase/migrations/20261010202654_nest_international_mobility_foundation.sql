-- ACADENCE NEST: International Mobility Foundation
-- Builds on existing institutions, applicants and admissions infrastructure.

BEGIN;

-- 1. International recruitment configuration for institutions.
CREATE TABLE IF NOT EXISTS public.nest_institution_profiles (
    institution_id UUID PRIMARY KEY
        REFERENCES public.institutions(id) ON DELETE CASCADE,

    international_recruitment_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    accepts_international_applicants BOOLEAN NOT NULL DEFAULT FALSE,
    provides_visa_guidance BOOLEAN NOT NULL DEFAULT FALSE,

    international_contact_email TEXT,
    international_admissions_url TEXT,
    supported_countries TEXT[] NOT NULL DEFAULT '{}',
    supported_languages TEXT[] NOT NULL DEFAULT '{}',

    configuration JSONB NOT NULL DEFAULT '{}'::JSONB,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT nest_institution_profiles_config_object
        CHECK (jsonb_typeof(configuration) = 'object')
);

-- 2. International applicant profile.
-- Passport numbers and other sensitive identity numbers are intentionally
-- not stored in this initial foundation.
CREATE TABLE IF NOT EXISTS public.nest_applicant_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    applicant_id UUID NOT NULL UNIQUE
        REFERENCES public.applicants(id) ON DELETE CASCADE,

    country_of_residence TEXT,
    intended_study_countries TEXT[] NOT NULL DEFAULT '{}',
    preferred_study_languages TEXT[] NOT NULL DEFAULT '{}',

    funding_category TEXT,
    requires_visa_guidance BOOLEAN NOT NULL DEFAULT FALSE,

    language_proficiency JSONB NOT NULL DEFAULT '{}'::JSONB,
    additional_information JSONB NOT NULL DEFAULT '{}'::JSONB,

    consent_recorded_at TIMESTAMPTZ,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT nest_applicant_language_proficiency_object
        CHECK (jsonb_typeof(language_proficiency) = 'object'),

    CONSTRAINT nest_applicant_additional_information_object
        CHECK (jsonb_typeof(additional_information) = 'object')
);

-- 3. Previous education and qualifications.
CREATE TABLE IF NOT EXISTS public.nest_education_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    applicant_id UUID NOT NULL
        REFERENCES public.applicants(id) ON DELETE CASCADE,

    institution_name TEXT NOT NULL,
    institution_country TEXT NOT NULL,
    qualification_name TEXT NOT NULL,
    field_of_study TEXT,

    start_date DATE,
    completion_date DATE,

    grade TEXT,
    grading_scale TEXT,

    verification_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            verification_status IN (
                'pending',
                'in_review',
                'verified',
                'rejected'
            )
        ),

    verification_notes TEXT,
    verified_by UUID,
    verified_at TIMESTAMPTZ,

    additional_information JSONB NOT NULL DEFAULT '{}'::JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT nest_education_dates_valid
        CHECK (
            start_date IS NULL
            OR completion_date IS NULL
            OR completion_date >= start_date
        ),

    CONSTRAINT nest_education_information_object
        CHECK (jsonb_typeof(additional_information) = 'object')
);

-- 4. International requirements attached to existing academic offerings.
CREATE TABLE IF NOT EXISTS public.nest_program_requirements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id) ON DELETE CASCADE,

    academic_offering_id UUID NOT NULL
        REFERENCES public.academic_offerings(id) ON DELETE CASCADE,

    requirement_code TEXT NOT NULL,
    requirement_name TEXT NOT NULL,
    description TEXT,

    requirement_category TEXT NOT NULL DEFAULT 'general'
        CHECK (
            requirement_category IN (
                'academic',
                'language',
                'identity',
                'financial',
                'immigration',
                'health',
                'general'
            )
        ),

    is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
    configuration JSONB NOT NULL DEFAULT '{}'::JSONB,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT nest_program_requirement_code_unique
        UNIQUE (academic_offering_id, requirement_code),

    CONSTRAINT nest_program_requirement_config_object
        CHECK (jsonb_typeof(configuration) = 'object')
);

-- 5. International-specific details for existing applications.
CREATE TABLE IF NOT EXISTS public.nest_application_details (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    application_id UUID NOT NULL UNIQUE
        REFERENCES public.applications(id) ON DELETE CASCADE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id) ON DELETE CASCADE,

    intended_entry_date DATE,
    country_of_residence TEXT,
    funding_category TEXT,

    visa_guidance_required BOOLEAN NOT NULL DEFAULT FALSE,

    additional_information JSONB NOT NULL DEFAULT '{}'::JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT nest_application_details_information_object
        CHECK (jsonb_typeof(additional_information) = 'object')
);

-- 6. Auditable NEST lifecycle events.
CREATE TABLE IF NOT EXISTS public.nest_lifecycle_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id) ON DELETE CASCADE,

    application_id UUID
        REFERENCES public.applications(id) ON DELETE SET NULL,

    student_id UUID
        REFERENCES public.students(id) ON DELETE SET NULL,

    event_type TEXT NOT NULL
        CHECK (
            event_type IN (
                'profile_created',
                'application_prepared',
                'application_submitted',
                'documents_requested',
                'documents_verified',
                'application_reviewed',
                'decision_recorded',
                'offer_issued',
                'offer_accepted',
                'offer_declined',
                'matriculation_started',
                'matriculated',
                'learning_started',
                'progression_recorded',
                'graduation_recorded',
                'verification_completed'
            )
        ),

    event_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actor_user_id UUID,
    description TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT nest_lifecycle_metadata_object
        CHECK (jsonb_typeof(metadata) = 'object')
);

-- 7. Indexes for common lookup patterns.
CREATE INDEX IF NOT EXISTS idx_nest_education_history_applicant
    ON public.nest_education_history(applicant_id);

CREATE INDEX IF NOT EXISTS idx_nest_program_requirements_offering
    ON public.nest_program_requirements(
        institution_id,
        academic_offering_id
    );

CREATE INDEX IF NOT EXISTS idx_nest_application_details_institution
    ON public.nest_application_details(institution_id);

CREATE INDEX IF NOT EXISTS idx_nest_lifecycle_institution_time
    ON public.nest_lifecycle_events(institution_id, event_at DESC);

CREATE INDEX IF NOT EXISTS idx_nest_lifecycle_application
    ON public.nest_lifecycle_events(application_id);

-- 8. Enable row-level security on all new tables.
ALTER TABLE public.nest_institution_profiles
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.nest_applicant_profiles
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.nest_education_history
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.nest_program_requirements
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.nest_application_details
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.nest_lifecycle_events
    ENABLE ROW LEVEL SECURITY;

-- 9. Remove default client access and grant tenant-scoped privileges.
REVOKE ALL PRIVILEGES ON TABLE
    public.nest_institution_profiles,
    public.nest_applicant_profiles,
    public.nest_education_history,
    public.nest_program_requirements,
    public.nest_application_details,
    public.nest_lifecycle_events
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE
ON TABLE
    public.nest_institution_profiles,
    public.nest_applicant_profiles,
    public.nest_education_history,
    public.nest_program_requirements,
    public.nest_application_details
TO authenticated;

GRANT SELECT, INSERT
ON TABLE public.nest_lifecycle_events
TO authenticated;

-- Institution-owned configuration and requirement policies.
CREATE POLICY nest_institution_profiles_tenant_access
ON public.nest_institution_profiles
FOR ALL TO authenticated
USING (
    public.user_has_institution_access(institution_id)
)
WITH CHECK (
    public.user_has_institution_access(institution_id)
);

CREATE POLICY nest_program_requirements_tenant_access
ON public.nest_program_requirements
FOR ALL TO authenticated
USING (
    public.user_has_institution_access(institution_id)
)
WITH CHECK (
    public.user_has_institution_access(institution_id)
);

CREATE POLICY nest_application_details_tenant_access
ON public.nest_application_details
FOR ALL TO authenticated
USING (
    public.user_has_institution_access(institution_id)
)
WITH CHECK (
    public.user_has_institution_access(institution_id)
);

CREATE POLICY nest_lifecycle_events_tenant_access
ON public.nest_lifecycle_events
FOR ALL TO authenticated
USING (
    public.user_has_institution_access(institution_id)
)
WITH CHECK (
    public.user_has_institution_access(institution_id)
);

-- Applicant-owned data is accessible through the trusted backend initially.
-- No direct authenticated policies are created for these two tables.
-- This avoids exposing private education histories without an established
-- applicant-to-authenticated-user ownership relationship.

COMMIT;