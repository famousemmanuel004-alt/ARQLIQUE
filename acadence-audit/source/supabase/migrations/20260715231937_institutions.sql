-- =============================================================================
-- ACADENCE - INSTITUTIONS MODULE
-- =============================================================================
-- Creates the institutions table.
-- Every tenant (school, university, polytechnic, etc.) begins here.
-- =============================================================================

BEGIN;

-- =============================================================================
-- INSTITUTION TYPE ENUM
-- =============================================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typname = 'institution_type'
    ) THEN
        CREATE TYPE public.institution_type AS ENUM (
            'university',
            'polytechnic',
            'college',
            'secondary_school',
            'primary_school',
            'training_center'
        );
    END IF;
END $$;

-- =============================================================================
-- INSTITUTIONS TABLE
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.institutions (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name TEXT NOT NULL,

    slug TEXT NOT NULL UNIQUE,

    code TEXT UNIQUE,

    institution_type public.institution_type NOT NULL,

    email TEXT,

    phone TEXT,

    website TEXT,

    logo_url TEXT,

    country TEXT NOT NULL,

    state TEXT,

    city TEXT,

    address TEXT,

    timezone TEXT DEFAULT 'Africa/Lagos',

    currency TEXT DEFAULT 'NGN',

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- COMMENTS
-- =============================================================================

COMMENT ON TABLE public.institutions IS
'Stores every institution registered on the Acadence platform.';

COMMENT ON COLUMN public.institutions.slug IS
'Unique URL-friendly identifier.';

COMMENT ON COLUMN public.institutions.code IS
'Institution short code.';

COMMENT ON COLUMN public.institutions.institution_type IS
'Defines the type of institution.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_institutions_name
ON public.institutions(name);

CREATE INDEX IF NOT EXISTS idx_institutions_slug
ON public.institutions(slug);

CREATE INDEX IF NOT EXISTS idx_institutions_type
ON public.institutions(institution_type);

CREATE INDEX IF NOT EXISTS idx_institutions_country
ON public.institutions(country);

-- =============================================================================
-- UPDATED_AT TRIGGER
-- =============================================================================

DROP TRIGGER IF EXISTS institutions_set_updated_at
ON public.institutions;

CREATE TRIGGER institutions_set_updated_at
BEFORE UPDATE
ON public.institutions
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;