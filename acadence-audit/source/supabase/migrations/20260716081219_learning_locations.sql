BEGIN;

-- =============================================================================
-- LOCATION TYPE ENUM
-- =============================================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typname = 'learning_location_type'
    ) THEN
        CREATE TYPE public.learning_location_type AS ENUM (
            'classroom',
            'lecture_hall',
            'laboratory',
            'workshop',
            'library',
            'office',
            'virtual',
            'other'
        );
    END IF;
END $$;

-- =============================================================================
-- LEARNING LOCATIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.learning_locations (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    campus_id UUID
        REFERENCES public.campuses(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    code TEXT,

    location_type public.learning_location_type
        NOT NULL DEFAULT 'classroom',

    capacity INTEGER,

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

    CONSTRAINT chk_location_capacity
        CHECK (
            capacity IS NULL
            OR capacity > 0
        ),

    CONSTRAINT uq_location_name
        UNIQUE (
            institution_id,
            name
        )
);

COMMENT ON TABLE public.learning_locations IS
'Physical or virtual locations where learning activities take place.';

CREATE INDEX IF NOT EXISTS idx_learning_locations_institution
ON public.learning_locations(institution_id);

CREATE INDEX IF NOT EXISTS idx_learning_locations_campus
ON public.learning_locations(campus_id);

CREATE INDEX IF NOT EXISTS idx_learning_locations_type
ON public.learning_locations(location_type);

DROP TRIGGER IF EXISTS learning_locations_set_updated_at
ON public.learning_locations;

CREATE TRIGGER learning_locations_set_updated_at
BEFORE UPDATE
ON public.learning_locations
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;