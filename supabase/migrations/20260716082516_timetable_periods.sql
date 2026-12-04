BEGIN;

-- =============================================================================
-- TIMETABLE PERIODS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.timetable_periods (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    period_number SMALLINT NOT NULL,

    start_time TIME NOT NULL,

    end_time TIME NOT NULL,

    is_break BOOLEAN NOT NULL DEFAULT FALSE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_period_time
        CHECK (start_time < end_time),

    CONSTRAINT chk_period_number
        CHECK (period_number > 0),

    CONSTRAINT uq_period_per_institution
        UNIQUE (institution_id, period_number)
);

COMMENT ON TABLE public.timetable_periods IS
'Defines reusable timetable periods for an institution.';

CREATE INDEX IF NOT EXISTS idx_timetable_periods_institution
ON public.timetable_periods(institution_id);

DROP TRIGGER IF EXISTS timetable_periods_set_updated_at
ON public.timetable_periods;

CREATE TRIGGER timetable_periods_set_updated_at
BEFORE UPDATE
ON public.timetable_periods
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;