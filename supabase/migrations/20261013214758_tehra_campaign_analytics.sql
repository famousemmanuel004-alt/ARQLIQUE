BEGIN;

-- =========================================================
-- 1. CAMPAIGN PERFORMANCE SUMMARY
-- One row per campaign visible to the requesting user.
-- Uses invoker permissions so underlying RLS policies apply.
-- =========================================================

CREATE OR REPLACE VIEW public.tehra_campaign_performance
WITH (security_invoker = true)
AS
SELECT
    c.id AS campaign_id,
    c.advertiser_id,
    c.name AS campaign_name,
    c.objective,
    c.status AS campaign_status,
    c.currency,
    c.budget_amount,
    c.daily_budget_amount,
    c.starts_at,
    c.ends_at,

    COALESCE(e.impressions, 0)::bigint AS impressions,
    COALESCE(e.clicks, 0)::bigint AS clicks,
    COALESCE(e.views, 0)::bigint AS views,
    COALESCE(e.engagements, 0)::bigint AS engagements,
    COALESCE(e.leads, 0)::bigint AS leads,
    COALESCE(e.conversions, 0)::bigint AS conversions,
    COALESCE(e.total_events, 0)::bigint AS total_events,

    COALESCE(s.recorded_spend, 0::numeric) AS recorded_spend,
    COALESCE(s.spend_entries, 0)::bigint AS spend_entries,

    c.created_at,
    c.updated_at

FROM public.tehra_campaigns AS c

LEFT JOIN (
    SELECT
        campaign_id,
        COUNT(*) FILTER (
            WHERE event_type = 'impression'
        ) AS impressions,
        COUNT(*) FILTER (
            WHERE event_type = 'click'
        ) AS clicks,
        COUNT(*) FILTER (
            WHERE event_type = 'view'
        ) AS views,
        COUNT(*) FILTER (
            WHERE event_type = 'engagement'
        ) AS engagements,
        COUNT(*) FILTER (
            WHERE event_type = 'lead'
        ) AS leads,
        COUNT(*) FILTER (
            WHERE event_type = 'conversion'
        ) AS conversions,
        COUNT(*) AS total_events
    FROM public.tehra_campaign_events
    GROUP BY campaign_id
) AS e
    ON e.campaign_id = c.id

LEFT JOIN (
    SELECT
        campaign_id,
        SUM(
            CASE
                WHEN source = 'refund' THEN -amount
                ELSE amount
            END
        ) AS recorded_spend,
        COUNT(*) AS spend_entries
    FROM public.tehra_campaign_spend
    GROUP BY campaign_id
) AS s
    ON s.campaign_id = c.id;


-- =========================================================
-- 2. DAILY CAMPAIGN PERFORMANCE
-- One row per campaign per UTC calendar day with activity.
-- =========================================================

CREATE OR REPLACE VIEW public.tehra_campaign_daily_performance
WITH (security_invoker = true)
AS
SELECT
    c.id AS campaign_id,
    c.advertiser_id,
    c.name AS campaign_name,
    c.currency,
    (e.occurred_at AT TIME ZONE 'UTC')::date AS activity_date,

    COUNT(*) FILTER (
        WHERE e.event_type = 'impression'
    )::bigint AS impressions,

    COUNT(*) FILTER (
        WHERE e.event_type = 'click'
    )::bigint AS clicks,

    COUNT(*) FILTER (
        WHERE e.event_type = 'view'
    )::bigint AS views,

    COUNT(*) FILTER (
        WHERE e.event_type = 'engagement'
    )::bigint AS engagements,

    COUNT(*) FILTER (
        WHERE e.event_type = 'lead'
    )::bigint AS leads,

    COUNT(*) FILTER (
        WHERE e.event_type = 'conversion'
    )::bigint AS conversions,

    COUNT(*)::bigint AS total_events

FROM public.tehra_campaign_events AS e
JOIN public.tehra_campaigns AS c
    ON c.id = e.campaign_id
GROUP BY
    c.id,
    c.advertiser_id,
    c.name,
    c.currency,
    (e.occurred_at AT TIME ZONE 'UTC')::date;


-- =========================================================
-- 3. GRANTS
-- Views are read-only for authenticated users.
-- Underlying table permissions and RLS still apply.
-- =========================================================

REVOKE ALL ON TABLE public.tehra_campaign_performance
FROM PUBLIC, anon;

REVOKE ALL ON TABLE public.tehra_campaign_daily_performance
FROM PUBLIC, anon;

GRANT SELECT ON TABLE public.tehra_campaign_performance
TO authenticated, service_role;

GRANT SELECT ON TABLE public.tehra_campaign_daily_performance
TO authenticated, service_role;

COMMIT;