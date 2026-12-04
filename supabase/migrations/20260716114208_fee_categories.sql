BEGIN;

CREATE TABLE IF NOT EXISTS public.fee_categories (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    code TEXT NOT NULL,

    description TEXT,

    is_mandatory BOOLEAN NOT NULL DEFAULT FALSE,

    is_refundable BOOLEAN NOT NULL DEFAULT FALSE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_fee_category
    UNIQUE (
        institution_id,
        code
    )
);

COMMENT ON TABLE public.fee_categories IS
'Defines fee categories such as Tuition, Transport, Library, Hostel, Examination, etc.';

CREATE INDEX IF NOT EXISTS idx_fee_categories_institution
ON public.fee_categories(institution_id);

CREATE INDEX IF NOT EXISTS idx_fee_categories_code
ON public.fee_categories(code);

DROP TRIGGER IF EXISTS fee_categories_set_updated_at
ON public.fee_categories;

CREATE TRIGGER fee_categories_set_updated_at
BEFORE UPDATE
ON public.fee_categories
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;