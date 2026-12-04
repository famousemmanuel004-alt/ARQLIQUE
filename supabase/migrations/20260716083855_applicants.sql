BEGIN;

-- =============================================================================
-- APPLICANTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.applicants (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    admission_cycle_id UUID NOT NULL
        REFERENCES public.admission_cycles(id)
        ON DELETE CASCADE,

    first_name TEXT NOT NULL,

    middle_name TEXT,

    last_name TEXT NOT NULL,

    email CITEXT,

    phone TEXT,

    date_of_birth DATE,

    gender TEXT,

    nationality TEXT,

    state_or_region TEXT,

    city TEXT,

    address TEXT,

    application_number TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'draft',

    submitted_at TIMESTAMPTZ,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_application_number
        UNIQUE (
            institution_id,
            application_number
        )
);

COMMENT ON TABLE public.applicants IS
'Stores people applying for admission before they become enrolled students.';

CREATE INDEX IF NOT EXISTS idx_applicants_institution
ON public.applicants(institution_id);

CREATE INDEX IF NOT EXISTS idx_applicants_cycle
ON public.applicants(admission_cycle_id);

CREATE INDEX IF NOT EXISTS idx_applicants_email
ON public.applicants(email);

CREATE INDEX IF NOT EXISTS idx_applicants_status
ON public.applicants(status);

DROP TRIGGER IF EXISTS applicants_set_updated_at
ON public.applicants;

CREATE TRIGGER applicants_set_updated_at
BEFORE UPDATE
ON public.applicants
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;