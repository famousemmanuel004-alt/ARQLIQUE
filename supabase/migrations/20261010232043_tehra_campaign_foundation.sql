
BEGIN;

-- ============================================================
-- TEHRA: ADVERTISING AND MARKETING ENGINE
-- Foundation 1: Advertisers, Campaigns, and Creatives
-- ============================================================

-- ------------------------------------------------------------
-- 1. Advertisers
-- ------------------------------------------------------------

CREATE TABLE public.tehra_advertisers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    created_by UUID NOT NULL
        REFERENCES auth.users(id) ON DELETE RESTRICT,

    institution_id UUID
        REFERENCES public.institutions(id) ON DELETE CASCADE,

    name TEXT NOT NULL,
    description TEXT,

    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'suspended', 'closed')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT tehra_advertiser_name_length
        CHECK (char_length(trim(name)) BETWEEN 2 AND 160)
);

CREATE INDEX idx_tehra_advertisers_creator
    ON public.tehra_advertisers(created_by);

CREATE INDEX idx_tehra_advertisers_institution
    ON public.tehra_advertisers(institution_id);


-- ------------------------------------------------------------
-- 2. Campaigns
-- ------------------------------------------------------------

CREATE TABLE public.tehra_campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    advertiser_id UUID NOT NULL
        REFERENCES public.tehra_advertisers(id) ON DELETE RESTRICT,

    name TEXT NOT NULL,
    description TEXT,

    objective TEXT NOT NULL DEFAULT 'awareness'
        CHECK (
            objective IN (
                'awareness',
                'traffic',
                'engagement',
                'leads',
                'conversions'
            )
        ),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (
            status IN (
                'draft',
                'pending_review',
                'approved',
                'scheduled',
                'active',
                'paused',
                'completed',
                'rejected',
                'cancelled'
            )
        ),

    budget_amount NUMERIC(14,2) NOT NULL DEFAULT 0
        CHECK (budget_amount >= 0),

    daily_budget_amount NUMERIC(14,2)
        CHECK (
            daily_budget_amount IS NULL
            OR daily_budget_amount >= 0
        ),

    currency CHAR(3) NOT NULL DEFAULT 'NGN'
        CHECK (currency ~ '^[A-Z]{3}$'),

    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,

    landing_url TEXT,

    settings JSONB NOT NULL DEFAULT '{}'::JSONB
        CHECK (jsonb_typeof(settings) = 'object'),

    created_by UUID NOT NULL
        REFERENCES auth.users(id) ON DELETE RESTRICT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT tehra_campaign_name_length
        CHECK (char_length(trim(name)) BETWEEN 2 AND 200),

    CONSTRAINT tehra_campaign_date_order
        CHECK (
            starts_at IS NULL
            OR ends_at IS NULL
            OR ends_at > starts_at
        ),

    CONSTRAINT tehra_campaign_landing_url_length
        CHECK (
            landing_url IS NULL
            OR char_length(landing_url) <= 2048
        )
);

CREATE INDEX idx_tehra_campaigns_advertiser
    ON public.tehra_campaigns(advertiser_id);

CREATE INDEX idx_tehra_campaigns_status
    ON public.tehra_campaigns(status);

CREATE INDEX idx_tehra_campaigns_schedule
    ON public.tehra_campaigns(starts_at, ends_at);


-- ------------------------------------------------------------
-- 3. Campaign Creatives
-- ------------------------------------------------------------

CREATE TABLE public.tehra_campaign_creatives (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    campaign_id UUID NOT NULL
        REFERENCES public.tehra_campaigns(id) ON DELETE RESTRICT,

    name TEXT NOT NULL,

    format TEXT NOT NULL DEFAULT 'text'
        CHECK (
            format IN (
                'text',
                'image',
                'video',
                'carousel'
            )
        ),

    headline TEXT,
    body TEXT,
    call_to_action TEXT,
    asset_url TEXT,
    destination_url TEXT,

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (
            status IN (
                'draft',
                'pending_review',
                'approved',
                'rejected',
                'archived'
            )
        ),

    created_by UUID NOT NULL
        REFERENCES auth.users(id) ON DELETE RESTRICT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT tehra_creative_name_length
        CHECK (char_length(trim(name)) BETWEEN 2 AND 200)
);

CREATE INDEX idx_tehra_creatives_campaign
    ON public.tehra_campaign_creatives(campaign_id);


-- ------------------------------------------------------------
-- 4. Updated-at triggers
-- ------------------------------------------------------------

CREATE TRIGGER trg_tehra_advertisers_updated_at
BEFORE UPDATE ON public.tehra_advertisers
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_tehra_campaigns_updated_at
BEFORE UPDATE ON public.tehra_campaigns
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_tehra_creatives_updated_at
BEFORE UPDATE ON public.tehra_campaign_creatives
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ------------------------------------------------------------
-- 5. Row-Level Security
-- ------------------------------------------------------------

ALTER TABLE public.tehra_advertisers
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tehra_campaigns
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tehra_campaign_creatives
    ENABLE ROW LEVEL SECURITY;


-- ------------------------------------------------------------
-- Advertisers: creator or authorized institution member
-- Existing helper signature: user_has_institution_access(uuid)
-- ------------------------------------------------------------

CREATE POLICY tehra_advertisers_select
ON public.tehra_advertisers
FOR SELECT TO authenticated
USING (
    created_by = (SELECT auth.uid())
    OR (
        institution_id IS NOT NULL
        AND public.user_has_institution_access(institution_id)
    )
);

CREATE POLICY tehra_advertisers_insert
ON public.tehra_advertisers
FOR INSERT TO authenticated
WITH CHECK (
    created_by = (SELECT auth.uid())
    AND (
        institution_id IS NULL
        OR public.user_has_institution_access(institution_id)
    )
);

CREATE POLICY tehra_advertisers_update
ON public.tehra_advertisers
FOR UPDATE TO authenticated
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
-- Campaigns: access follows advertiser visibility.
-- Ownership and parent advertiser cannot be reassigned by
-- ordinary authenticated users through UPDATE.
-- ------------------------------------------------------------

CREATE POLICY tehra_campaigns_select
ON public.tehra_campaigns
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.tehra_advertisers AS a
        WHERE a.id = advertiser_id
    )
);

CREATE POLICY tehra_campaigns_insert
ON public.tehra_campaigns
FOR INSERT TO authenticated
WITH CHECK (
    created_by = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.tehra_advertisers AS a
        WHERE a.id = advertiser_id
    )
);

CREATE POLICY tehra_campaigns_update
ON public.tehra_campaigns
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
-- Creatives: access follows the parent campaign.
-- Only the creative creator can update the creative.
-- ------------------------------------------------------------

CREATE POLICY tehra_creatives_select
ON public.tehra_campaign_creatives
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = campaign_id
    )
);

CREATE POLICY tehra_creatives_insert
ON public.tehra_campaign_creatives
FOR INSERT TO authenticated
WITH CHECK (
    created_by = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = campaign_id
        AND c.created_by = (SELECT auth.uid())
    )
);

CREATE POLICY tehra_creatives_update
ON public.tehra_campaign_creatives
FOR UPDATE TO authenticated
USING (
    created_by = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = campaign_id
    )
)
WITH CHECK (
    created_by = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.tehra_campaigns AS c
        WHERE c.id = campaign_id
    )
);


-- ------------------------------------------------------------
-- 6. Explicit table privileges
-- ------------------------------------------------------------

REVOKE ALL ON public.tehra_advertisers
    FROM PUBLIC, anon;

REVOKE ALL ON public.tehra_campaigns
    FROM PUBLIC, anon;

REVOKE ALL ON public.tehra_campaign_creatives
    FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE
    ON public.tehra_advertisers TO authenticated;

GRANT SELECT, INSERT, UPDATE
    ON public.tehra_campaigns TO authenticated;

GRANT SELECT, INSERT, UPDATE
    ON public.tehra_campaign_creatives TO authenticated;

COMMIT;

