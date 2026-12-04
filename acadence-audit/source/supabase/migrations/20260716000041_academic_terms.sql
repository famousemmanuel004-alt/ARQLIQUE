BEGIN;

-- =============================================================================
-- ACADEMIC TERM TYPE ENUM
-- =============================================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typname = 'academic_term_type'
    ) THEN
        CREATE TYPE public.academic_term_type AS ENUM (
            'semester',
            'trimester',
            'quarter',
            'term'
        );
    END IF;
END $$;

-- =============================================================================
-- ACADEMIC TERMS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.academic_terms (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    academic_session_id UUID NOT NULL
        REFERENCES public.academic_sessions(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    term_number SMALLINT NOT NULL,

    term_type public.academic_term_type NOT NULL,

    start_date DATE NOT NULL,

    end_date DATE NOT NULL,

    is_current BOOLEAN NOT NULL DEFAULT FALSE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_term_dates
        CHECK (start_date < end_date),

    CONSTRAINT chk_term_number
        CHECK (term_number > 0),

    CONSTRAINT uq_term_per_session
        UNIQUE (
            academic_session_id,
            term_number
        )
);

-- =============================================================================
-- COMMENTS
-- =============================================================================

COMMENT ON TABLE public.academic_terms IS
'Stores academic terms such as Semester 1, Semester 2, Term 1, etc.';

COMMENT ON COLUMN public.academic_terms.term_number IS
'Sequential number of the term within an academic session.';

COMMENT ON COLUMN public.academic_terms.term_type IS
'Defines the academic structure used by the institution.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_terms_institution
ON public.academic_terms(institution_id);

CREATE INDEX IF NOT EXISTS idx_terms_session
ON public.academic_terms(academic_session_id);

CREATE INDEX IF NOT EXISTS idx_terms_current
ON public.academic_terms(is_current);

CREATE INDEX IF NOT EXISTS idx_terms_type
ON public.academic_terms(term_type);

-- =============================================================================
-- UPDATED_AT TRIGGER
-- =============================================================================

DROP TRIGGER IF EXISTS academic_terms_set_updated_at
ON public.academic_terms;

CREATE TRIGGER academic_terms_set_updated_at
BEFORE UPDATE
ON public.academic_terms
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;