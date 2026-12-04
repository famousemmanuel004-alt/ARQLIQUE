BEGIN;

-- ============================================================
-- ACADENCE TEHRA
-- Advertiser isolation, RLS hardening, trusted financial writes
-- ============================================================

-- ------------------------------------------------------------
-- 1. SECURITY-DEFINER OWNERSHIP HELPER
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.tehra_can_access_advertiser(
    p_advertiser_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.tehra_advertisers AS a
        WHERE a.id = p_advertiser_id
          AND (
              a.created_by = auth.uid()
              OR (
                  a.institution_id IS NOT NULL
                  AND public.user_has_institution_access(a.institution_id)
              )
          )
    );
$function$;

REVOKE ALL ON FUNCTION public.tehra_can_access_advertiser(uuid)
    FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.tehra_can_access_advertiser(uuid)
    TO authenticated, service_role;


-- ------------------------------------------------------------
-- 2. ENABLE RLS ON ALL TEHRA BUSINESS TABLES
-- ------------------------------------------------------------

ALTER TABLE public.tehra_advertisers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tehra_audiences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tehra_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tehra_campaign_audiences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tehra_campaign_creatives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tehra_campaign_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tehra_campaign_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tehra_campaign_spend ENABLE ROW LEVEL SECURITY;


-- ------------------------------------------------------------
-- 3. REMOVE EXISTING POLICIES ON THESE TABLES
-- Policies are rebuilt below with consistent ownership checks.
-- This does not delete any table data.
-- ------------------------------------------------------------

DO $block$
DECLARE
    r record;
BEGIN
    FOR r IN
        SELECT schemaname, tablename, policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename IN (
              'tehra_advertisers',
              'tehra_audiences',
              'tehra_campaigns',
              'tehra_campaign_audiences',
              'tehra_campaign_creatives',
              'tehra_campaign_reviews',
              'tehra_campaign_events',
              'tehra_campaign_spend'
          )
    LOOP
        EXECUTE format(
            'DROP POLICY %I ON %I.%I',
            r.policyname,
            r.schemaname,
            r.tablename
        );
    END LOOP;
END;
$block$;


-- ------------------------------------------------------------
-- 4. ADVERTISERS
-- ------------------------------------------------------------

CREATE POLICY tehra_advertisers_select_owned
ON public.tehra_advertisers
FOR SELECT
TO authenticated
USING (
    created_by = (SELECT auth.uid())
    OR (
        institution_id IS NOT NULL
        AND public.user_has_institution_access(institution_id)
    )
);

CREATE POLICY tehra_advertisers_insert_owned
ON public.tehra_advertisers
FOR INSERT
TO authenticated
WITH CHECK (
    created_by = (SELECT auth.uid())
    AND (
        institution_id IS NULL
        OR public.user_has_institution_access(institution_id)
    )
);

CREATE POLICY tehra_advertisers_update_owned
ON public.tehra_advertisers
FOR UPDATE
TO authenticated
USING (
    created_by = (SELECT auth.uid())
    OR (
        institution_id IS NOT NULL
        AND public.user_has_institution_access(institution_id)
    )
)
WITH CHECK (
    created_by = (SELECT auth.uid())
    OR (
        institution_id IS NOT NULL
        AND public.user_has_institution_access(institution_id)
    )
);


-- ------------------------------------------------------------
-- 5. AUDIENCES
-- ------------------------------------------------------------

CREATE POLICY tehra_audiences_select_owned
ON public.tehra_audiences
FOR SELECT
TO authenticated
USING (
    public.tehra_can_access_advertiser(advertiser_id)
);

CREATE POLICY tehra_audiences_insert_owned
ON public.tehra_audiences
FOR INSERT
TO authenticated
WITH CHECK (
    created_by = (SELECT auth.uid())
    AND public.tehra_can_access_advertiser(advertiser_id)
);

CREATE POLICY tehra_audiences_update_owned
ON public.tehra_audiences
FOR UPDATE
TO authenticated
USING (
    created_by = (SELECT auth.uid())
    AND public.tehra_can_access_advertiser(advertiser_id)
)
WITH CHECK (
    created_by = (SELECT auth.uid())
    AND public.tehra_can_access_advertiser(advertiser_id)
);


-- ------------------------------------------------------------
-- 6. CAMPAIGNS
-- ------------------------------------------------------------

CREATE POLICY tehra_campaigns_select_owned
ON public.tehra_campaigns
FOR SELECT
TO authenticated
USING (
    public.tehra_can_access_advertiser(advertiser_id)
);

CREATE POLICY tehra_campaigns_insert_owned
ON public.tehra_campaigns
FOR INSERT
TO authenticated
WITH CHECK (
    created_by = (SELECT auth.uid())
    AND public.tehra_can_access_advertiser(advertiser_id)
);

CREATE POLICY tehra_campaigns_update_owned
ON public.tehra_campaigns
FOR UPDATE
TO authenticated
USING (
    created_by = (SELECT auth.uid())
    AND public.tehra_can_access_advertiser(advertiser_id)
)
WITH CHECK (
    created_by = (SELECT auth.uid())
    AND public.tehra_can_access_advertiser(advertiser_id)
);


-- ------------------------------------------------------------
-- 7. CAMPAIGN-AUDIENCE ASSOCIATIONS
-- Both records must belong to the same advertiser.
-- ------------------------------------------------------------

CREATE POLICY tehra_campaign_audiences_select_owned
ON public.tehra_campaign_audiences
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        JOIN public.tehra_audiences AS a
          ON a.id = tehra_campaign_audiences.audience_id
        WHERE c.id = tehra_campaign_audiences.campaign_id
          AND c.advertiser_id = a.advertiser_id
          AND public.tehra_can_access_advertiser(c.advertiser_id)
    )
);

CREATE POLICY tehra_campaign_audiences_insert_owned
ON public.tehra_campaign_audiences
FOR INSERT
TO authenticated
WITH CHECK (
    created_by = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        JOIN public.tehra_audiences AS a
          ON a.id = tehra_campaign_audiences.audience_id
        WHERE c.id = tehra_campaign_audiences.campaign_id
          AND c.advertiser_id = a.advertiser_id
          AND c.created_by = (SELECT auth.uid())
          AND public.tehra_can_access_advertiser(c.advertiser_id)
    )
);


-- ------------------------------------------------------------
-- 8. CAMPAIGN CREATIVES
-- ------------------------------------------------------------

CREATE POLICY tehra_campaign_creatives_select_owned
ON public.tehra_campaign_creatives
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = tehra_campaign_creatives.campaign_id
          AND public.tehra_can_access_advertiser(c.advertiser_id)
    )
);

CREATE POLICY tehra_campaign_creatives_insert_owned
ON public.tehra_campaign_creatives
FOR INSERT
TO authenticated
WITH CHECK (
    created_by = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = tehra_campaign_creatives.campaign_id
          AND c.created_by = (SELECT auth.uid())
          AND public.tehra_can_access_advertiser(c.advertiser_id)
    )
);

CREATE POLICY tehra_campaign_creatives_update_owned
ON public.tehra_campaign_creatives
FOR UPDATE
TO authenticated
USING (
    created_by = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = tehra_campaign_creatives.campaign_id
          AND public.tehra_can_access_advertiser(c.advertiser_id)
    )
)
WITH CHECK (
    created_by = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = tehra_campaign_creatives.campaign_id
          AND public.tehra_can_access_advertiser(c.advertiser_id)
    )
);


-- ------------------------------------------------------------
-- 9. CAMPAIGN REVIEWS
-- Creators can submit reviews but cannot directly approve them.
-- Review decisions are reserved for trusted backend operations.
-- ------------------------------------------------------------

CREATE POLICY tehra_campaign_reviews_select_owned
ON public.tehra_campaign_reviews
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = tehra_campaign_reviews.campaign_id
          AND public.tehra_can_access_advertiser(c.advertiser_id)
    )
);

CREATE POLICY tehra_campaign_reviews_insert_owned
ON public.tehra_campaign_reviews
FOR INSERT
TO authenticated
WITH CHECK (
    submitted_by = (SELECT auth.uid())
    AND decision = 'pending'
    AND reviewer_id IS NULL
    AND reviewed_at IS NULL
    AND EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = tehra_campaign_reviews.campaign_id
          AND c.created_by = (SELECT auth.uid())
          AND c.status IN ('draft', 'pending_review')
          AND public.tehra_can_access_advertiser(c.advertiser_id)
    )
);


-- ------------------------------------------------------------
-- 10. CAMPAIGN EVENTS
-- Events must be written by trusted server-side code.
-- Authenticated users can only read their advertiser's events.
-- ------------------------------------------------------------

CREATE POLICY tehra_campaign_events_select_owned
ON public.tehra_campaign_events
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = tehra_campaign_events.campaign_id
          AND public.tehra_can_access_advertiser(c.advertiser_id)
    )
);


-- ------------------------------------------------------------
-- 11. CAMPAIGN SPEND
-- Financial ledger writes must be server-controlled.
-- Authenticated users can only read their advertiser's spend.
-- ------------------------------------------------------------

CREATE POLICY tehra_campaign_spend_select_owned
ON public.tehra_campaign_spend
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = tehra_campaign_spend.campaign_id
          AND public.tehra_can_access_advertiser(c.advertiser_id)
    )
);


-- ------------------------------------------------------------
-- 12. RESTRICT DIRECT CLIENT WRITES
-- Trusted Edge Functions should use service_role server-side.
-- Never expose service_role credentials in a browser or mobile app.
-- ------------------------------------------------------------

REVOKE INSERT, UPDATE, DELETE
ON public.tehra_campaign_events
FROM PUBLIC, anon, authenticated;

REVOKE INSERT, UPDATE, DELETE
ON public.tehra_campaign_spend
FROM PUBLIC, anon, authenticated;

REVOKE UPDATE, DELETE
ON public.tehra_campaign_reviews
FROM PUBLIC, anon, authenticated;

REVOKE DELETE
ON public.tehra_advertisers,
   public.tehra_audiences,
   public.tehra_campaigns,
   public.tehra_campaign_audiences,
   public.tehra_campaign_creatives
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE
ON public.tehra_advertisers,
   public.tehra_audiences,
   public.tehra_campaigns,
   public.tehra_campaign_creatives
TO authenticated;

GRANT SELECT, INSERT
ON public.tehra_campaign_audiences,
   public.tehra_campaign_reviews
TO authenticated;

GRANT SELECT
ON public.tehra_campaign_events,
   public.tehra_campaign_spend
TO authenticated;

GRANT ALL PRIVILEGES
ON public.tehra_advertisers,
   public.tehra_audiences,
   public.tehra_campaigns,
   public.tehra_campaign_audiences,
   public.tehra_campaign_creatives,
   public.tehra_campaign_reviews,
   public.tehra_campaign_events,
   public.tehra_campaign_spend
TO service_role;


-- ------------------------------------------------------------
-- 13. SUPPORTING INDEXES
-- ------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_tehra_advertisers_created_by
    ON public.tehra_advertisers (created_by);

CREATE INDEX IF NOT EXISTS idx_tehra_advertisers_institution_id
    ON public.tehra_advertisers (institution_id)
    WHERE institution_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tehra_audiences_advertiser_id
    ON public.tehra_audiences (advertiser_id);

CREATE INDEX IF NOT EXISTS idx_tehra_audiences_created_by
    ON public.tehra_audiences (created_by);

CREATE INDEX IF NOT EXISTS idx_tehra_campaigns_advertiser_created
    ON public.tehra_campaigns (advertiser_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tehra_campaigns_created_by
    ON public.tehra_campaigns (created_by);

CREATE INDEX IF NOT EXISTS idx_tehra_campaigns_status
    ON public.tehra_campaigns (status);

CREATE INDEX IF NOT EXISTS idx_tehra_campaign_audiences_audience_id
    ON public.tehra_campaign_audiences (audience_id);

CREATE INDEX IF NOT EXISTS idx_tehra_campaign_creatives_campaign_id
    ON public.tehra_campaign_creatives (campaign_id);

CREATE INDEX IF NOT EXISTS idx_tehra_campaign_reviews_campaign_created
    ON public.tehra_campaign_reviews (campaign_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tehra_campaign_events_campaign_occurred
    ON public.tehra_campaign_events (campaign_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_tehra_campaign_spend_campaign_recorded
    ON public.tehra_campaign_spend (campaign_id, recorded_at DESC);


COMMIT;