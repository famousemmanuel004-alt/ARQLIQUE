BEGIN;

CREATE TABLE IF NOT EXISTS public.fee_structures (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    academic_session_id UUID NOT NULL
        REFERENCES public.academic_sessions(id)
        ON DELETE CASCADE,

    academic_offering_id UUID
        REFERENCES public.academic_offerings(id)
        ON DELETE SET NULL,

    academic_level_id UUID
        REFERENCES public.academic_levels(id)
        ON DELETE SET NULL,

    campus_id UUID
        REFERENCES public.campuses(id)
        ON DELETE SET NULL,

    name TEXT NOT NULL,

    description TEXT,

    effective_from DATE NOT NULL,

    effective_to DATE,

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

COMMENT ON TABLE public.fee_structures IS
'Defines fee structures for different academic sessions, levels, offerings and campuses.';

CREATE INDEX IF NOT EXISTS idx_fee_structures_institution
ON public.fee_structures(institution_id);

CREATE INDEX IF NOT EXISTS idx_fee_structures_session
ON public.fee_structures(academic_session_id);

CREATE INDEX IF NOT EXISTS idx_fee_structures_level
ON public.fee_structures(academic_level_id);

DROP TRIGGER IF EXISTS fee_structures_set_updated_at
ON public.fee_structures;

CREATE TRIGGER fee_structures_set_updated_at
BEFORE UPDATE
ON public.fee_structures
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;