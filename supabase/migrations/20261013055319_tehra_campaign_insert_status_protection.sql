BEGIN;

-- Remove table-wide INSERT permission so users cannot explicitly
-- provide privileged campaign fields such as status.
REVOKE INSERT ON TABLE public.tehra_campaigns
FROM PUBLIC, anon, authenticated;

-- Allow campaign creation without granting permission to specify
-- the status column. PostgreSQL will apply its default: 'draft'.
GRANT INSERT (
    advertiser_id,
    name,
    description,
    objective,
    budget_amount,
    daily_budget_amount,
    currency,
    starts_at,
    ends_at,
    landing_url,
    settings,
    created_by
)
ON TABLE public.tehra_campaigns
TO authenticated;

COMMIT;