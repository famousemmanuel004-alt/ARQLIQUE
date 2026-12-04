BEGIN;

-- =============================================================================
-- ADMISSION OFFER STATUS
-- =============================================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typname = 'admission_offer_status'
    ) THEN
        CREATE TYPE public.admission_offer_status AS ENUM (
            'pending',
            'sent',
            'accepted',
            'declined',
            'expired',
            'withdrawn'
        );
    END IF;
END $$;

-- =============================================================================
-- ADMISSION OFFERS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.admission_offers (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    application_id UUID NOT NULL
        REFERENCES public.applications(id)
        ON DELETE CASCADE,

    admission_decision_id UUID NOT NULL
        REFERENCES public.admission_decisions(id)
        ON DELETE CASCADE,

    offer_number TEXT NOT NULL,

    offer_status public.admission_offer_status
        NOT NULL DEFAULT 'pending',

    offered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    expires_at TIMESTAMPTZ,

    accepted_at TIMESTAMPTZ,

    declined_at TIMESTAMPTZ,

    response_notes TEXT,

    offer_letter_path TEXT,

    conditions TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_offer_number
        UNIQUE (institution_id, offer_number),

    CONSTRAINT uq_application_offer
        UNIQUE (application_id)
);

-- =============================================================================
-- COMMENTS
-- =============================================================================

COMMENT ON TABLE public.admission_offers IS
'Official admission offers issued after a successful admission decision.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_admission_offers_application
ON public.admission_offers(application_id);

CREATE INDEX IF NOT EXISTS idx_admission_offers_decision
ON public.admission_offers(admission_decision_id);

CREATE INDEX IF NOT EXISTS idx_admission_offers_status
ON public.admission_offers(offer_status);

CREATE INDEX IF NOT EXISTS idx_admission_offers_institution
ON public.admission_offers(institution_id);

-- =============================================================================
-- UPDATED_AT TRIGGER
-- =============================================================================

DROP TRIGGER IF EXISTS admission_offers_set_updated_at
ON public.admission_offers;

CREATE TRIGGER admission_offers_set_updated_at
BEFORE UPDATE
ON public.admission_offers
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;