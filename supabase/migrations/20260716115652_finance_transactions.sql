BEGIN;

-- =============================================================================
-- PAYMENT METHODS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.payment_methods (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    code TEXT NOT NULL,

    description TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_payment_method_code
        UNIQUE(institution_id, code)

);

-- =============================================================================
-- INVOICE ITEMS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.invoice_items (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    invoice_id UUID NOT NULL
        REFERENCES public.invoices(id)
        ON DELETE CASCADE,

    fee_category_id UUID NOT NULL
        REFERENCES public.fee_categories(id)
        ON DELETE RESTRICT,

    description TEXT,

    quantity NUMERIC(10,2) NOT NULL DEFAULT 1,

    unit_amount NUMERIC(14,2) NOT NULL,

    total_amount NUMERIC(14,2) NOT NULL

);

-- =============================================================================
-- PAYMENTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.payments (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    invoice_id UUID NOT NULL
        REFERENCES public.invoices(id)
        ON DELETE CASCADE,

    payment_method_id UUID
        REFERENCES public.payment_methods(id)
        ON DELETE SET NULL,

    payment_reference TEXT,

    payment_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    amount NUMERIC(14,2) NOT NULL,

    currency_code CHAR(3) NOT NULL DEFAULT 'NGN',

    notes TEXT,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

-- =============================================================================
-- RECEIPTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.receipts (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    payment_id UUID NOT NULL
        REFERENCES public.payments(id)
        ON DELETE CASCADE,

    receipt_number TEXT NOT NULL,

    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    remarks TEXT,

    CONSTRAINT uq_receipt_number
        UNIQUE(institution_id, receipt_number)

);

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice
ON public.invoice_items(invoice_id);

CREATE INDEX IF NOT EXISTS idx_payments_invoice
ON public.payments(invoice_id);

CREATE INDEX IF NOT EXISTS idx_payments_date
ON public.payments(payment_date);

CREATE INDEX IF NOT EXISTS idx_receipts_payment
ON public.receipts(payment_id);

-- =============================================================================
-- UPDATED_AT TRIGGERS
-- =============================================================================

DROP TRIGGER IF EXISTS payment_methods_set_updated_at
ON public.payment_methods;

CREATE TRIGGER payment_methods_set_updated_at
BEFORE UPDATE
ON public.payment_methods
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;