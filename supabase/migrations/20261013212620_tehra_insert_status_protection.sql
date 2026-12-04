BEGIN;

-- =========================================================
-- 1. ADVERTISERS
-- Users may create advertisers, but cannot choose their
-- initial status. The database default controls the status.
-- =========================================================

REVOKE INSERT ON TABLE public.tehra_advertisers
FROM PUBLIC, anon, authenticated;

GRANT INSERT (
    created_by,
    institution_id,
    name,
    description
)
ON TABLE public.tehra_advertisers
TO authenticated;


-- =========================================================
-- 2. AUDIENCES
-- New audiences must use the database's default status.
-- =========================================================

REVOKE INSERT ON TABLE public.tehra_audiences
FROM PUBLIC, anon, authenticated;

GRANT INSERT (
    advertiser_id,
    name,
    description,
    targeting_rules,
    created_by
)
ON TABLE public.tehra_audiences
TO authenticated;


-- =========================================================
-- 3. CAMPAIGN CREATIVES
-- Prevent direct creation of already-approved creatives.
-- New creatives must use the database's default status.
-- =========================================================

REVOKE INSERT ON TABLE public.tehra_campaign_creatives
FROM PUBLIC, anon, authenticated;

GRANT INSERT (
    campaign_id,
    name,
    format,
    headline,
    body,
    call_to_action,
    asset_url,
    destination_url,
    created_by
)
ON TABLE public.tehra_campaign_creatives
TO authenticated;


-- =========================================================
-- 4. CAMPAIGN REVIEWS
-- Reviews must be created through the secured submission
-- RPC, which creates the review and updates campaign status
-- atomically. Authenticated users must not insert reviews
-- directly.
-- =========================================================

REVOKE INSERT ON TABLE public.tehra_campaign_reviews
FROM PUBLIC, anon, authenticated;

-- Preserve read access for authenticated users.
GRANT SELECT ON TABLE public.tehra_campaign_reviews
TO authenticated;

-- Ensure the trusted backend retains its required access.
GRANT ALL PRIVILEGES ON TABLE public.tehra_campaign_reviews
TO service_role;

COMMIT;