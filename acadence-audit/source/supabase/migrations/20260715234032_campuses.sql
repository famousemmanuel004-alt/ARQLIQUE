BEGIN;

-- =============================================================================
-- CAMPUSES
-- =============================================================================
-- A campus belongs to exactly one institution.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.campuses (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    code TEXT,

    email TEXT,

    phone TEXT,

    address TEXT,

    city TEXT,

    state TEXT,

    country TEXT,

    is_main BOOLEAN NOT NULL DEFAULT FALSE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_campus_name_per_institution
        UNIQUE (institution_id, name)
);

COMMENT ON TABLE public.campuses IS
'Stores campuses belonging to an institution.';

COMMENT ON COLUMN public.campuses.is_main IS
'Indicates the primary campus of the institution.';

CREATE INDEX IF NOT EXISTS idx_campuses_institution
ON public.campuses(institution_id);

CREATE INDEX IF NOT EXISTS idx_campuses_name
ON public.campuses(name);

CREATE INDEX IF NOT EXISTS idx_campuses_main
ON public.campuses(is_main);

DROP TRIGGER IF EXISTS campuses_set_updated_at
ON public.campuses;

CREATE TRIGGER campuses_set_updated_at
BEFORE UPDATE
ON public.campuses
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;