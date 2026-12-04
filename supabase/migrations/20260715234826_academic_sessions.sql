BEGIN;

-- =============================================================================
-- ACADEMIC SESSION STATUS ENUM
-- =============================================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typname = 'academic_session_status'
    ) THEN
        CREATE TYPE public.academic_session_status AS ENUM (
            'upcoming',
            'active',
            'completed',
            'archived'
        );
    END IF;
END $$;

-- =============================================================================
-- ACADEMIC SESSIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.academic_sessions (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    start_date DATE NOT NULL,

    end_date DATE NOT NULL,

    status public.academic_session_status
        NOT NULL DEFAULT 'upcoming',

    is_current BOOLEAN NOT NULL DEFAULT FALSE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_session_dates
        CHECK (start_date < end_date),

    CONSTRAINT uq_session_name_per_institution
        UNIQUE (institution_id, name)
);

-- =============================================================================
-- COMMENTS
-- =============================================================================

COMMENT ON TABLE public.academic_sessions IS
'Stores academic sessions for each institution.';

COMMENT ON COLUMN public.academic_sessions.name IS
'Example: 2025/2026 Academic Session';

COMMENT ON COLUMN public.academic_sessions.is_current IS
'Indicates the active academic session.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_academic_sessions_institution
ON public.academic_sessions(institution_id);

CREATE INDEX IF NOT EXISTS idx_academic_sessions_status
ON public.academic_sessions(status);

CREATE INDEX IF NOT EXISTS idx_academic_sessions_current
ON public.academic_sessions(is_current);

-- =============================================================================
-- UPDATED_AT TRIGGER
-- =============================================================================

DROP TRIGGER IF EXISTS academic_sessions_set_updated_at
ON public.academic_sessions;

CREATE TRIGGER academic_sessions_set_updated_at
BEFORE UPDATE
ON public.academic_sessions
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;