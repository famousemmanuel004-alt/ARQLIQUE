BEGIN;

-- ============================================================
-- TRIVIA BACKEND COMPLETION: SECURITY AND PAYMENT FOUNDATION
-- ============================================================

-- 1. Protect seller identity and approval fields.
-- Ordinary authenticated users cannot self-approve sellers,
-- change ownership, or change the institution association.
CREATE OR REPLACE FUNCTION public.trivia_protect_seller_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
    IF auth.uid() IS NOT NULL THEN
        IF TG_OP = 'INSERT' THEN
            NEW.owner_user_id := auth.uid();
            NEW.status := 'pending';
        ELSE
            IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
                RAISE EXCEPTION 'Changing seller ownership is not permitted';
            END IF;

            IF NEW.institution_id IS DISTINCT FROM OLD.institution_id THEN
                RAISE EXCEPTION 'Changing seller institution requires an authorized administrative workflow';
            END IF;

            IF NEW.status IS DISTINCT FROM OLD.status THEN
                RAISE EXCEPTION 'Seller status changes require an authorized administrative workflow';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trivia_protect_seller_fields_trigger
    ON public.trivia_sellers;

CREATE TRIGGER trivia_protect_seller_fields_trigger
BEFORE INSERT OR UPDATE ON public.trivia_sellers
FOR EACH ROW
EXECUTE FUNCTION public.trivia_protect_seller_fields();


-- 2. Restrict seller registration to pending applications.
DROP POLICY IF EXISTS trivia_sellers_owner_create
    ON public.trivia_sellers;

CREATE POLICY trivia_sellers_owner_create
    ON public.trivia_sellers
    FOR INSERT TO authenticated
    WITH CHECK (
        owner_user_id = (SELECT auth.uid())
        AND status = 'pending'
    );


-- 3. Prevent seller updates from silently changing the owner,
-- institution, or approval status through ordinary table access.
-- The trigger above enforces this even when an update policy
-- otherwise permits editing the row.


-- 4. Add a dedicated provider-event ledger for webhook
-- idempotency and payment reconciliation.
CREATE TABLE IF NOT EXISTS public.trivia_payment_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    provider text NOT NULL
        CHECK (length(trim(provider)) BETWEEN 2 AND 40),
    provider_event_id text NOT NULL,
    event_type text NOT NULL,
    payment_reference text,
    processing_status text NOT NULL DEFAULT 'pending'
        CHECK (
            processing_status IN (
                'pending',
                'processed',
                'ignored',
                'failed'
            )
        ),
    payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    received_at timestamptz NOT NULL DEFAULT now(),
    processed_at timestamptz,
    error_message text,
    UNIQUE (provider, provider_event_id)
);

CREATE INDEX IF NOT EXISTS trivia_payment_events_status_idx
    ON public.trivia_payment_events(processing_status, received_at);


-- 5. Only trusted server-side code may access payment-event
-- records. Do not expose provider payloads to ordinary users.
ALTER TABLE public.trivia_payment_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.trivia_payment_events
    FROM PUBLIC, anon, authenticated;

GRANT ALL ON public.trivia_payment_events
    TO service_role;


-- 6. Additional operational indexes.
CREATE INDEX IF NOT EXISTS trivia_materials_published_lookup_idx
    ON public.trivia_materials(published_at DESC)
    WHERE status = 'published';

CREATE INDEX IF NOT EXISTS trivia_library_items_active_user_idx
    ON public.trivia_library_items(user_id, material_id)
    WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS trivia_purchases_pending_idx
    ON public.trivia_purchases(created_at)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS trivia_subscriptions_active_period_idx
    ON public.trivia_subscriptions(current_period_ends_at)
    WHERE status = 'active';


-- 7. Refuse invalid seller-net calculations.
-- Processor fees remain separate from the platform's 20% share.
ALTER TABLE public.trivia_purchases
    DROP CONSTRAINT IF EXISTS trivia_purchases_seller_net_nonnegative;

ALTER TABLE public.trivia_purchases
    ADD CONSTRAINT trivia_purchases_seller_net_nonnegative
    CHECK (
        gross_amount
        - round(gross_amount * platform_commission_rate, 2)
        - processor_fee_amount >= 0
    );

COMMIT;