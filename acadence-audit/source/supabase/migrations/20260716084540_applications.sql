BEGIN;

-- =============================================================================
-- APPLICATION STATUS
-- =============================================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typname = 'application_status'
    ) THEN
        CREATE TYPE public.application_status AS ENUM (
            'draft',
            'submitted',
            'under_review',
            'shortlisted',
            'offered',
            'accepted',
            'rejected',
            'withdrawn',
            'cancelled'
        );
    END IF;
END $$;

-- =============================================================================
-- APPLICATIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.applications (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    applicant_id UUID NOT NULL
        REFERENCES public.applicants(id)
        ON DELETE CASCADE,

    admission_cycle_id UUID NOT NULL
        REFERENCES public.admission_cycles(id)
        ON DELETE CASCADE,

    academic_offering_id UUID NOT NULL
        REFERENCES public.academic_offerings(id)
        ON DELETE RESTRICT,

    campus_id UUID
        REFERENCES public.campuses(id)
        ON DELETE SET NULL,

    academic_level_id UUID
        REFERENCES public.academic_levels(id)
        ON DELETE SET NULL,

    application_status public.application_status
        NOT NULL DEFAULT 'draft',

    submitted_at TIMESTAMPTZ,

    reviewed_at TIMESTAMPTZ,

    review_notes TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_applicant_application
        UNIQUE (
            applicant_id,
            admission_cycle_id,
            academic_offering_id
        )
);

COMMENT ON TABLE public.applications IS
'Represents a single admission application submitted by an applicant for an academic offering.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_applications_institution
ON public.applications(institution_id);

CREATE INDEX IF NOT EXISTS idx_applications_applicant
ON public.applications(applicant_id);

CREATE INDEX IF NOT EXISTS idx_applications_cycle
ON public.applications(admission_cycle_id);

CREATE INDEX IF NOT EXISTS idx_applications_offering
ON public.applications(academic_offering_id);

CREATE INDEX IF NOT EXISTS idx_applications_status
ON public.applications(application_status);

-- =============================================================================
-- UPDATED_AT TRIGGER
-- =============================================================================

DROP TRIGGER IF EXISTS applications_set_updated_at
ON public.applications;

CREATE TRIGGER applications_set_updated_at
BEFORE UPDATE
ON public.applications
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;