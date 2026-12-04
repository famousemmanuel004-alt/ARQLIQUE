BEGIN;

-- =============================================================================
-- INVOICE STATUS
-- =============================================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typname = 'invoice_status'
    ) THEN
        CREATE TYPE public.invoice_status AS ENUM (
            'draft',
            'issued',
            'partially_paid',
            'paid',
            'overdue',
            'cancelled',
            'refunded'
        );
    END IF;
END $$;

-- =============================================================================
-- INVOICES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.invoices (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    student_id UUID NOT NULL
        REFERENCES public.students(id)
        ON DELETE CASCADE,

    student_fee_assignment_id UUID
        REFERENCES public.student_fee_assignments(id)
        ON DELETE SET NULL,

    invoice_number TEXT NOT NULL,

    invoice_status public.invoice_status
        NOT NULL DEFAULT 'draft',

    issue_date DATE NOT NULL DEFAULT CURRENT_DATE,

    due_date DATE,

    subtotal NUMERIC(14,2) NOT NULL DEFAULT 0,

    discount_amount NUMERIC(14,2) NOT NULL DEFAULT 0,

    tax_amount NUMERIC(14,2) NOT NULL DEFAULT 0,

    total_amount NUMERIC(14,2) NOT NULL DEFAULT 0,

    amount_paid NUMERIC(14,2) NOT NULL DEFAULT 0,

    balance_due NUMERIC(14,2) NOT NULL DEFAULT 0,

    currency_code CHAR(3) NOT NULL DEFAULT 'NGN',

    notes TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_invoice_number
        UNIQUE (
            institution_id,
            invoice_number
        )
);

COMMENT ON TABLE public.invoices IS
'Invoices generated for students based on assigned fee structures.';

CREATE INDEX IF NOT EXISTS idx_invoices_student
ON public.invoices(student_id);

CREATE INDEX IF NOT EXISTS idx_invoices_assignment
ON public.invoices(student_fee_assignment_id);

CREATE INDEX IF NOT EXISTS idx_invoices_status
ON public.invoices(invoice_status);

CREATE INDEX IF NOT EXISTS idx_invoices_due_date
ON public.invoices(due_date);

CREATE INDEX IF NOT EXISTS idx_invoices_institution
ON public.invoices(institution_id);

DROP TRIGGER IF EXISTS invoices_set_updated_at
ON public.invoices;

CREATE TRIGGER invoices_set_updated_at
BEFORE UPDATE
ON public.invoices
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;