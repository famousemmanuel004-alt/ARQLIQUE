BEGIN;

-- Remove every inherited table-level privilege from browser roles.
-- Regrant only the operations required by the application.

REVOKE ALL PRIVILEGES ON TABLE
    public.tehra_advertisers,
    public.tehra_audiences,
    public.tehra_campaigns,
    public.tehra_campaign_audiences,
    public.tehra_campaign_creatives,
    public.tehra_campaign_reviews,
    public.tehra_campaign_events,
    public.tehra_campaign_spend
FROM PUBLIC, anon, authenticated;

-- Advertisers: authenticated users can create, read, and update
-- records permitted by their RLS policies.
GRANT SELECT, INSERT, UPDATE
ON public.tehra_advertisers
TO authenticated;

-- Audiences: ownership is enforced by RLS.
GRANT SELECT, INSERT, UPDATE
ON public.tehra_audiences
TO authenticated;

-- Campaigns: ownership is enforced by RLS.
GRANT SELECT, INSERT, UPDATE
ON public.tehra_campaigns
TO authenticated;

-- Campaign-audience links: no direct update or delete.
GRANT SELECT, INSERT
ON public.tehra_campaign_audiences
TO authenticated;

-- Creatives: ownership is enforced by RLS.
GRANT SELECT, INSERT, UPDATE
ON public.tehra_campaign_creatives
TO authenticated;

-- Reviews: clients may submit pending reviews and read permitted
-- reviews, but cannot directly change decisions.
GRANT SELECT, INSERT
ON public.tehra_campaign_reviews
TO authenticated;

-- Events and financial records: authenticated users can only read
-- records allowed by RLS. Trusted backend operations write them.
GRANT SELECT
ON public.tehra_campaign_events,
   public.tehra_campaign_spend
TO authenticated;

-- Ensure the trusted server role retains required access.
GRANT ALL PRIVILEGES ON TABLE
    public.tehra_advertisers,
    public.tehra_audiences,
    public.tehra_campaigns,
    public.tehra_campaign_audiences,
    public.tehra_campaign_creatives,
    public.tehra_campaign_reviews,
    public.tehra_campaign_events,
    public.tehra_campaign_spend
TO service_role;

COMMIT;