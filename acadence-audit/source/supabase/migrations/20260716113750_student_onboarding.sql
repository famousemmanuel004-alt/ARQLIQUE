BEGIN;

-- =============================================================================
-- ONBOARDING STATUS
-- =============================================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typname = 'student_onboarding_status'
    ) THEN
        CREATE TYPE public.student_onboarding_status AS ENUM (
            'pending',
            'processing',
            'completed',
            'cancelled'
        );
    END IF;
END $$;

-- =============================================================================
-- STUDENT ONBOARDING
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.student_onboarding (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    admission_offer_id UUID NOT NULL
        REFERENCES public.admission_offers(id)
        ON DELETE CASCADE,

    applicant_id UUID NOT NULL
        REFERENCES public.applicants(id)
        ON DELETE CASCADE,

    application_id UUID NOT NULL
        REFERENCES public.applications(id)
        ON DELETE CASCADE,

    student_id UUID
        REFERENCES public.students(id)
        ON DELETE SET NULL,

    onboarding_status public.student_onboarding_status
        NOT NULL DEFAULT 'pending',

    onboarding_started_at TIMESTAMPTZ,

    onboarding_completed_at TIMESTAMPTZ,

    processed_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    remarks TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_student_onboarding_offer
        UNIQUE (admission_offer_id)
);

-- =============================================================================
-- COMMENTS
-- =============================================================================

COMMENT ON TABLE public.student_onboarding IS
'Tracks the onboarding process that converts an accepted applicant into an enrolled student.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_student_onboarding_offer
ON public.student_onboarding(admission_offer_id);

CREATE INDEX IF NOT EXISTS idx_student_onboarding_student
ON public.student_onboarding(student_id);

CREATE INDEX IF NOT EXISTS idx_student_onboarding_status
ON public.student_onboarding(onboarding_status);

CREATE INDEX IF NOT EXISTS idx_student_onboarding_institution
ON public.student_onboarding(institution_id);

-- =============================================================================
-- UPDATED_AT TRIGGER
-- =============================================================================

DROP TRIGGER IF EXISTS student_onboarding_set_updated_at
ON public.student_onboarding;

CREATE TRIGGER student_onboarding_set_updated_at
BEFORE UPDATE
ON public.student_onboarding
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;