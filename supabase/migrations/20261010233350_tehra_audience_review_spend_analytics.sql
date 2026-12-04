BEGIN;

-- ============================================================
-- ACADENCE TEHRA
-- PHASE 2: AUDIENCES, REVIEWS, SPEND AND ANALYTICS
-- ============================================================


-- ------------------------------------------------------------
-- 1. AUDIENCES
-- ------------------------------------------------------------

CREATE TABLE public.tehra_audiences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    advertiser_id UUID NOT NULL
        REFERENCES public.tehra_advertisers(id)
        ON DELETE RESTRICT,

    name TEXT NOT NULL,
    description TEXT,

    targeting_rules JSONB NOT NULL DEFAULT '{}'::JSONB
        CHECK (jsonb_typeof(targeting_rules) = 'object'),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (
            status IN ('draft', 'active', 'archived')
        ),

    created_by UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE RESTRICT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT tehra_audience_name_length
        CHECK (char_length(trim(name)) BETWEEN 2 AND 160)
);

CREATE INDEX idx_tehra_audiences_advertiser
    ON public.tehra_audiences(advertiser_id);

CREATE INDEX idx_tehra_audiences_status
    ON public.tehra_audiences(status);

CREATE INDEX idx_tehra_audiences_creator
    ON public.tehra_audiences(created_by);


-- ------------------------------------------------------------
-- 2. CAMPAIGN-TO-AUDIENCE ASSIGNMENTS
-- ------------------------------------------------------------

CREATE TABLE public.tehra_campaign_audiences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    campaign_id UUID NOT NULL
        REFERENCES public.tehra_campaigns(id)
        ON DELETE RESTRICT,

    audience_id UUID NOT NULL
        REFERENCES public.tehra_audiences(id)
        ON DELETE RESTRICT,

    created_by UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE RESTRICT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT tehra_campaign_audience_unique
        UNIQUE (campaign_id, audience_id)
);

CREATE INDEX idx_tehra_campaign_audiences_campaign
    ON public.tehra_campaign_audiences(campaign_id);

CREATE INDEX idx_tehra_campaign_audiences_audience
    ON public.tehra_campaign_audiences(audience_id);


-- ------------------------------------------------------------
-- 3. CAMPAIGN REVIEW REQUESTS
--
-- Authenticated users can submit review requests.
-- Approval decisions must be performed by trusted server-side
-- logic using the service role, until a reviewer permission
-- system is implemented.
-- ------------------------------------------------------------

CREATE TABLE public.tehra_campaign_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    campaign_id UUID NOT NULL
        REFERENCES public.tehra_campaigns(id)
        ON DELETE RESTRICT,

    submitted_by UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE RESTRICT,

    decision TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            decision IN (
                'pending',
                'approved',
                'rejected'
            )
        ),

    submission_notes TEXT,
    reviewer_id UUID
        REFERENCES auth.users(id)
        ON DELETE RESTRICT,

    review_notes TEXT,
    reviewed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT tehra_review_decision_consistency
        CHECK (
            (
                decision = 'pending'
                AND reviewer_id IS NULL
                AND reviewed_at IS NULL
            )
            OR
            (
                decision IN ('approved', 'rejected')
                AND reviewer_id IS NOT NULL
                AND reviewed_at IS NOT NULL
            )
        )
);

CREATE INDEX idx_tehra_campaign_reviews_campaign
    ON public.tehra_campaign_reviews(campaign_id);

CREATE INDEX idx_tehra_campaign_reviews_decision
    ON public.tehra_campaign_reviews(decision);

CREATE INDEX idx_tehra_campaign_reviews_submitted_by
    ON public.tehra_campaign_reviews(submitted_by);


-- ------------------------------------------------------------
-- 4. CAMPAIGN SPENDING LEDGER
--
-- Append-only, server-managed spending records.
-- Do not grant authenticated clients permission to insert,
-- update or delete financial records directly.
-- ------------------------------------------------------------

CREATE TABLE public.tehra_campaign_spend (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    campaign_id UUID NOT NULL
        REFERENCES public.tehra_campaigns(id)
        ON DELETE RESTRICT,

    amount NUMERIC(14,2) NOT NULL
        CHECK (amount > 0),

    currency CHAR(3) NOT NULL
        CHECK (currency ~ '^[A-Z]{3}$'),

    source TEXT NOT NULL
        CHECK (
            source IN (
                'ad_delivery',
                'adjustment',
                'refund',
                'other'
            )
        ),

    external_reference TEXT,

    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    metadata JSONB NOT NULL DEFAULT '{}'::JSONB
        CHECK (jsonb_typeof(metadata) = 'object'),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_tehra_campaign_spend_campaign
    ON public.tehra_campaign_spend(campaign_id);

CREATE INDEX idx_tehra_campaign_spend_recorded
    ON public.tehra_campaign_spend(campaign_id, recorded_at DESC);

CREATE UNIQUE INDEX idx_tehra_campaign_spend_external_reference
    ON public.tehra_campaign_spend(campaign_id, external_reference)
    WHERE external_reference IS NOT NULL;


-- ------------------------------------------------------------
-- 5. CAMPAIGN ANALYTICS EVENTS
--
-- Event ingestion is server-managed. This avoids allowing
-- ordinary clients to fabricate campaign performance metrics.
-- ------------------------------------------------------------

CREATE TABLE public.tehra_campaign_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    campaign_id UUID NOT NULL
        REFERENCES public.tehra_campaigns(id)
        ON DELETE RESTRICT,

    event_type TEXT NOT NULL
        CHECK (
            event_type IN (
                'impression',
                'click',
                'view',
                'engagement',
                'lead',
                'conversion'
            )
        ),

    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    event_reference TEXT,

    metadata JSONB NOT NULL DEFAULT '{}'::JSONB
        CHECK (jsonb_typeof(metadata) = 'object'),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_tehra_campaign_events_campaign_time
    ON public.tehra_campaign_events(campaign_id, occurred_at DESC);

CREATE INDEX idx_tehra_campaign_events_type_time
    ON public.tehra_campaign_events(event_type, occurred_at DESC);

CREATE UNIQUE INDEX idx_tehra_campaign_events_reference
    ON public.tehra_campaign_events(campaign_id, event_reference)
    WHERE event_reference IS NOT NULL;


-- ------------------------------------------------------------
-- 6. AUTOMATIC UPDATED_AT
-- ------------------------------------------------------------

CREATE TRIGGER trg_tehra_audiences_updated_at
BEFORE UPDATE ON public.tehra_audiences
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ------------------------------------------------------------
-- 7. ENABLE ROW-LEVEL SECURITY
-- ------------------------------------------------------------

ALTER TABLE public.tehra_audiences
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tehra_campaign_audiences
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tehra_campaign_reviews
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tehra_campaign_spend
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tehra_campaign_events
    ENABLE ROW LEVEL SECURITY;


-- ------------------------------------------------------------
-- 8. AUDIENCE POLICIES
-- ------------------------------------------------------------

CREATE POLICY tehra_audiences_select
ON public.tehra_audiences
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.tehra_advertisers AS a
        WHERE a.id = advertiser_id
    )
);

CREATE POLICY tehra_audiences_insert
ON public.tehra_audiences
FOR INSERT TO authenticated
WITH CHECK (
    created_by = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.tehra_advertisers AS a
        WHERE a.id = advertiser_id
    )
);

CREATE POLICY tehra_audiences_update
ON public.tehra_audiences
FOR UPDATE TO authenticated
USING (
    created_by = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.tehra_advertisers AS a
        WHERE a.id = advertiser_id
    )
)
WITH CHECK (
    created_by = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.tehra_advertisers AS a
        WHERE a.id = advertiser_id
    )
);


-- ------------------------------------------------------------
-- 9. CAMPAIGN-AUDIENCE ASSIGNMENT POLICIES
--
-- A campaign can only be assigned an audience belonging to
-- the same advertiser.
-- ------------------------------------------------------------

CREATE POLICY tehra_campaign_audiences_select
ON public.tehra_campaign_audiences
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        JOIN public.tehra_audiences AS a
          ON a.id = audience_id
         AND a.advertiser_id = (
             SELECT c2.advertiser_id
             FROM public.tehra_campaigns AS c2
             WHERE c2.id = campaign_id
         )
        WHERE c.id = campaign_id
    )
);

CREATE POLICY tehra_campaign_audiences_insert
ON public.tehra_campaign_audiences
FOR INSERT TO authenticated
WITH CHECK (
    created_by = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        JOIN public.tehra_audiences AS a
          ON a.id = audience_id
         AND a.advertiser_id = c.advertiser_id
        WHERE c.id = campaign_id
          AND c.created_by = (SELECT auth.uid())
    )
);


-- ------------------------------------------------------------
-- 10. CAMPAIGN REVIEW POLICIES
-- ------------------------------------------------------------

CREATE POLICY tehra_campaign_reviews_select
ON public.tehra_campaign_reviews
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = campaign_id
    )
);

CREATE POLICY tehra_campaign_reviews_insert
ON public.tehra_campaign_reviews
FOR INSERT TO authenticated
WITH CHECK (
    submitted_by = (SELECT auth.uid())
    AND decision = 'pending'
    AND reviewer_id IS NULL
    AND reviewed_at IS NULL
    AND EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = campaign_id
          AND c.created_by = (SELECT auth.uid())
    )
);


-- ------------------------------------------------------------
-- 11. SPENDING READ POLICY
-- ------------------------------------------------------------

CREATE POLICY tehra_campaign_spend_select
ON public.tehra_campaign_spend
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = campaign_id
    )
);


-- ------------------------------------------------------------
-- 12. ANALYTICS READ POLICY
-- ------------------------------------------------------------

CREATE POLICY tehra_campaign_events_select
ON public.tehra_campaign_events
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = campaign_id
    )
);


-- ------------------------------------------------------------
-- 13. EXPLICIT PRIVILEGES
-- ------------------------------------------------------------

REVOKE ALL ON public.tehra_audiences
    FROM PUBLIC, anon;

REVOKE ALL ON public.tehra_campaign_audiences
    FROM PUBLIC, anon;

REVOKE ALL ON public.tehra_campaign_reviews
    FROM PUBLIC, anon;

REVOKE ALL ON public.tehra_campaign_spend
    FROM PUBLIC, anon;

REVOKE ALL ON public.tehra_campaign_events
    FROM PUBLIC, anon;


GRANT SELECT, INSERT, UPDATE
    ON public.tehra_audiences
    TO authenticated;

GRANT SELECT, INSERT
    ON public.tehra_campaign_audiences
    TO authenticated;

GRANT SELECT, INSERT
    ON public.tehra_campaign_reviews
    TO authenticated;

GRANT SELECT
    ON public.tehra_campaign_spend
    TO authenticated;

GRANT SELECT
    ON public.tehra_campaign_events
    TO authenticated;


COMMIT;