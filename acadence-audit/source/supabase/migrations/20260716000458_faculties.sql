BEGIN;

-- =============================================================================
-- FACULTIES
-- =============================================================================
-- Faculties belong to a campus.
-- Example:
-- Faculty of Science
-- Faculty of Engineering
-- Faculty of Law
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.faculties (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    campus_id UUID NOT NULL
        REFERENCES public.campuses(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    code TEXT,

    dean_user_id UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    email TEXT,

    phone TEXT,

    description TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_faculty_name_per_campus
        UNIQUE (campus_id, name)
);

-- =============================================================================
-- COMMENTS
-- =============================================================================

COMMENT ON TABLE public.faculties IS
'Stores faculties belonging to a campus.';

COMMENT ON COLUMN public.faculties.dean_user_id IS
'User currently serving as Dean of the faculty.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_faculties_institution
ON public.faculties(institution_id);

CREATE INDEX IF NOT EXISTS idx_faculties_campus
ON public.faculties(campus_id);

CREATE INDEX IF NOT EXISTS idx_faculties_name
ON public.faculties(name);

CREATE INDEX IF NOT EXISTS idx_faculties_dean
ON public.faculties(dean_user_id);

-- =============================================================================
-- UPDATED_AT TRIGGER
-- =============================================================================

DROP TRIGGER IF EXISTS faculties_set_updated_at
ON public.faculties;

CREATE TRIGGER faculties_set_updated_at
BEFORE UPDATE
ON public.faculties
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;