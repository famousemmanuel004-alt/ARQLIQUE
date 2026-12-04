BEGIN;

-- =============================================================================
-- ADMISSION DECISION STATUS
-- =============================================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typname = 'admission_decision_status'
    ) THEN
        CREATE TYPE public.admission_decision_status AS ENUM (
            'pending',
            'accepted',
            'conditionally_accepted',
            'waitlisted',
            'rejected',
            'deferred',
            'cancelled'
        );
    END IF;
END $$;

-- =============================================================================
-- ADMISSION DECISIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.admission_decisions (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    application_id UUID NOT NULL
        REFERENCES public.applications(id)
        ON DELETE CASCADE,

    decision_status public.admission_decision_status
        NOT NULL DEFAULT 'pending',

    decision_date TIMESTAMPTZ,

    decided_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    score NUMERIC(5,2),

    rank INTEGER,

    internal_comments TEXT,

    applicant_comments TEXT,

    valid_until TIMESTAMPTZ,

    is_final BOOLEAN NOT NULL DEFAULT FALSE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_application_decision
        UNIQUE (application_id)
);

-- =============================================================================
-- COMMENTS
-- =============================================================================

COMMENT ON TABLE public.admission_decisions IS
'Stores the official admission decision for an application.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_admission_decisions_application
ON public.admission_decisions(application_id);

CREATE INDEX IF NOT EXISTS idx_admission_decisions_status
ON public.admission_decisions(decision_status);

CREATE INDEX IF NOT EXISTS idx_admission_decisions_institution
ON public.admission_decisions(institution_id);

CREATE INDEX IF NOT EXISTS idx_admission_decisions_decision_date
ON public.admission_decisions(decision_date);

-- =============================================================================
-- UPDATED_AT TRIGGER
-- =============================================================================

DROP TRIGGER IF EXISTS admission_decisions_set_updated_at
ON public.admission_decisions;

CREATE TRIGGER admission_decisions_set_updated_at
BEFORE UPDATE
ON public.admission_decisions
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;