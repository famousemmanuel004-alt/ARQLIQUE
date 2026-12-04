BEGIN;

-- =========================================================
-- 1. EVENT IDEMPOTENCY
-- Prevent the same external event from being recorded more
-- than once for the same campaign and event type.
-- =========================================================

CREATE UNIQUE INDEX IF NOT EXISTS
    tehra_campaign_events_idempotency_uidx
ON public.tehra_campaign_events (
    campaign_id,
    event_type,
    event_reference
)
WHERE event_reference IS NOT NULL;


-- =========================================================
-- 2. SPEND IDEMPOTENCY
-- Prevent duplicate financial records when an external
-- transaction reference is supplied.
-- =========================================================

CREATE UNIQUE INDEX IF NOT EXISTS
    tehra_campaign_spend_idempotency_uidx
ON public.tehra_campaign_spend (
    campaign_id,
    source,
    external_reference
)
WHERE external_reference IS NOT NULL;


-- =========================================================
-- 3. EVENT QUERY PERFORMANCE
-- Support campaign reporting and chronological analytics.
-- =========================================================

CREATE INDEX IF NOT EXISTS
    tehra_campaign_events_campaign_time_idx
ON public.tehra_campaign_events (
    campaign_id,
    occurred_at DESC
);

CREATE INDEX IF NOT EXISTS
    tehra_campaign_events_type_time_idx
ON public.tehra_campaign_events (
    event_type,
    occurred_at DESC
);


-- =========================================================
-- 4. SPEND QUERY PERFORMANCE
-- Support financial reporting by campaign and date.
-- =========================================================

CREATE INDEX IF NOT EXISTS
    tehra_campaign_spend_campaign_time_idx
ON public.tehra_campaign_spend (
    campaign_id,
    recorded_at DESC
);


-- =========================================================
-- 5. REVIEW WORKFLOW PERFORMANCE
-- Support moderation queues and campaign review history.
-- =========================================================

CREATE INDEX IF NOT EXISTS
    tehra_campaign_reviews_pending_idx
ON public.tehra_campaign_reviews (
    created_at ASC
)
WHERE decision = 'pending';

CREATE INDEX IF NOT EXISTS
    tehra_campaign_reviews_campaign_idx
ON public.tehra_campaign_reviews (
    campaign_id,
    created_at DESC
);


-- =========================================================
-- 6. CAMPAIGN ANALYTICS PERFORMANCE
-- Support advertiser campaign listings and status filters.
-- =========================================================

CREATE INDEX IF NOT EXISTS
    tehra_campaigns_advertiser_status_idx
ON public.tehra_campaigns (
    advertiser_id,
    status,
    created_at DESC
);


-- =========================================================
-- 7. AUDIENCE LOOKUP PERFORMANCE
-- =========================================================

CREATE INDEX IF NOT EXISTS
    tehra_audiences_advertiser_status_idx
ON public.tehra_audiences (
    advertiser_id,
    status,
    created_at DESC
);

COMMIT;