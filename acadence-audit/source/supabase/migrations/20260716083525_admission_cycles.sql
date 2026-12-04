BEGIN;

-- =============================================================================
-- ADMISSION CYCLE STATUS
-- =============================================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typname = 'admission_cycle_status'
    ) THEN
        CREATE TYPE public.admission_cycle_status AS ENUM (
            'draft',
            'open',
            'closed',
            'processing',
            'completed',
            'cancelled'
        );
    END IF;
END $$;

-- =============================================================================
-- ADMISSION CYCLES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.admission_cycles (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    academic_session_id UUID NOT NULL
        REFERENCES public.academic_sessions(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    description TEXT,

    opens_at TIMESTAMPTZ NOT NULL,

    closes_at TIMESTAMPTZ NOT NULL,

    status public.admission_cycle_status
        NOT NULL DEFAULT 'draft',

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_cycle_dates
        CHECK (opens_at < closes_at)
);

COMMENT ON TABLE public.admission_cycles IS
'Defines admission windows for an institution and academic session.';

CREATE INDEX IF NOT EXISTS idx_admission_cycles_institution
ON public.admission_cycles(institution_id);

CREATE INDEX IF NOT EXISTS idx_admission_cycles_session
ON public.admission_cycles(academic_session_id);

CREATE INDEX IF NOT EXISTS idx_admission_cycles_status
ON public.admission_cycles(status);

DROP TRIGGER IF EXISTS admission_cycles_set_updated_at
ON public.admission_cycles;

CREATE TRIGGER admission_cycles_set_updated_at
BEFORE UPDATE
ON public.admission_cycles
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;