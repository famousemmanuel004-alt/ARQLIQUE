BEGIN;

-- =============================================================================
-- LEARNING SESSION TYPE ENUM
-- =============================================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typname = 'learning_session_type'
    ) THEN
        CREATE TYPE public.learning_session_type AS ENUM (
            'lesson',
            'practical',
            'laboratory',
            'seminar',
            'workshop',
            'tutorial',
            'revision',
            'assessment',
            'meeting',
            'other'
        );
    END IF;
END $$;

-- =============================================================================
-- LEARNING SESSIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.learning_sessions (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    academic_session_id UUID NOT NULL
        REFERENCES public.academic_sessions(id)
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

    session_type public.learning_session_type
        NOT NULL DEFAULT 'lesson',

    title TEXT NOT NULL,

    description TEXT,

    starts_at TIMESTAMPTZ NOT NULL,

    ends_at TIMESTAMPTZ NOT NULL,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_learning_session_time
        CHECK (starts_at < ends_at)
);

COMMENT ON TABLE public.learning_sessions IS
'Represents a scheduled learning event such as a lesson, laboratory, workshop, seminar or assessment.';

CREATE INDEX IF NOT EXISTS idx_learning_sessions_class
ON public.learning_sessions(academic_class_id);

CREATE INDEX IF NOT EXISTS idx_learning_sessions_subject
ON public.learning_sessions(academic_subject_id);

CREATE INDEX IF NOT EXISTS idx_learning_sessions_staff
ON public.learning_sessions(staff_id);

CREATE INDEX IF NOT EXISTS idx_learning_sessions_location
ON public.learning_sessions(learning_location_id);

CREATE INDEX IF NOT EXISTS idx_learning_sessions_term
ON public.learning_sessions(academic_term_id);

DROP TRIGGER IF EXISTS learning_sessions_set_updated_at
ON public.learning_sessions;

CREATE TRIGGER learning_sessions_set_updated_at
BEFORE UPDATE
ON public.learning_sessions
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;