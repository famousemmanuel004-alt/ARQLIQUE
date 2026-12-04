BEGIN;

CREATE TABLE IF NOT EXISTS public.fee_structure_items (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    fee_structure_id UUID NOT NULL
        REFERENCES public.fee_structures(id)
        ON DELETE CASCADE,

    fee_category_id UUID NOT NULL
        REFERENCES public.fee_categories(id)
        ON DELETE RESTRICT,

    amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),

    currency_code CHAR(3) NOT NULL DEFAULT 'NGN',

    is_optional BOOLEAN NOT NULL DEFAULT FALSE,

    display_order INTEGER NOT NULL DEFAULT 1,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_fee_structure_category
        UNIQUE (
            fee_structure_id,
            fee_category_id
        )
);

COMMENT ON TABLE public.fee_structure_items IS
'Individual fee components belonging to a fee structure.';

CREATE INDEX IF NOT EXISTS idx_fee_structure_items_structure
ON public.fee_structure_items(fee_structure_id);

CREATE INDEX IF NOT EXISTS idx_fee_structure_items_category
ON public.fee_structure_items(fee_category_id);

CREATE INDEX IF NOT EXISTS idx_fee_structure_items_institution
ON public.fee_structure_items(institution_id);

DROP TRIGGER IF EXISTS fee_structure_items_set_updated_at
ON public.fee_structure_items;

CREATE TRIGGER fee_structure_items_set_updated_at
BEFORE UPDATE
ON public.fee_structure_items
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;