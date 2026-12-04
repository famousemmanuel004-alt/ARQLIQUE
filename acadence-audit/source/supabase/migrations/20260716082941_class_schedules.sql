BEGIN;

-- =============================================================================
-- DAY OF WEEK ENUM
-- =============================================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typname = 'day_of_week'
    ) THEN
        CREATE TYPE public.day_of_week AS ENUM (
            'monday',
            'tuesday',
            'wednesday',
            'thursday',
            'friday',
            'saturday',
            'sunday'
        );
    END IF;
END $$;

-- =============================================================================
-- CLASS SCHEDULES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.class_schedules (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    academic_term_id UUID NOT NULL
        REFERENCES public.academic_terms(id)
        ON DELETE CASCADE,

    academic_class_id UUID NOT NULL
        REFERENCES public.academic_classes(id)
        ON DELETE CASCADE,

    academic_subject_id UUID NOT NULL
        REFERENCES public.academic_subjects(id)
        ON DELETE CASCADE,

    staff_id UUID
        REFERENCES public.staff(id)
        ON DELETE SET NULL,

    learning_location_id UUID
        REFERENCES public.learning_locations(id)
        ON DELETE SET NULL,

    timetable_period_id UUID NOT NULL
        REFERENCES public.timetable_periods(id)
        ON DELETE CASCADE,

    day_of_week public.day_of_week NOT NULL,

    is_recurring BOOLEAN NOT NULL DEFAULT TRUE,

    starts_on DATE,

    ends_on DATE,

    notes TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_schedule_dates
        CHECK (
            starts_on IS NULL
            OR ends_on IS NULL
            OR starts_on <= ends_on
        )
);

-- =============================================================================
-- COMMENTS
-- =============================================================================

COMMENT ON TABLE public.class_schedules IS
'Defines recurring or one-time schedules for classes across all supported institution types.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_class_schedules_class
ON public.class_schedules(academic_class_id);

CREATE INDEX IF NOT EXISTS idx_class_schedules_subject
ON public.class_schedules(academic_subject_id);

CREATE INDEX IF NOT EXISTS idx_class_schedules_staff
ON public.class_schedules(staff_id);

CREATE INDEX IF NOT EXISTS idx_class_schedules_term
ON public.class_schedules(academic_term_id);

CREATE INDEX IF NOT EXISTS idx_class_schedules_location
ON public.class_schedules(learning_location_id);

CREATE INDEX IF NOT EXISTS idx_class_schedules_day
ON public.class_schedules(day_of_week);

CREATE INDEX IF NOT EXISTS idx_class_schedules_period
ON public.class_schedules(timetable_period_id);

-- =============================================================================
-- UPDATED_AT TRIGGER
-- =============================================================================

DROP TRIGGER IF EXISTS class_schedules_set_updated_at
ON public.class_schedules;

CREATE TRIGGER class_schedules_set_updated_at
BEFORE UPDATE
ON public.class_schedules
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;