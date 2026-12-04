BEGIN;

-- ============================================================
-- ACADENCE TEHRA
-- Campaign moderation and lifecycle security
-- ============================================================

-- 1. Explicit platform moderation assignments.
-- Assignments must be managed through trusted database access.
CREATE TABLE IF NOT EXISTS public.tehra_moderators (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
    can_review_campaigns boolean NOT NULL DEFAULT false,
    can_review_creatives boolean NOT NULL DEFAULT false,
    granted_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT tehra_moderators_user_unique UNIQUE (user_id),
    CONSTRAINT tehra_moderators_must_have_permission
        CHECK (can_review_campaigns OR can_review_creatives)
);

ALTER TABLE public.tehra_moderators ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES
ON TABLE public.tehra_moderators
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.tehra_moderators
TO service_role;


-- 2. Prevent authenticated users from directly changing
-- campaign lifecycle status.
REVOKE UPDATE ON TABLE public.tehra_campaigns
FROM PUBLIC, anon, authenticated;

GRANT UPDATE (
    name,
    description,
    objective,
    budget_amount,
    daily_budget_amount,
    currency,
    starts_at,
    ends_at,
    landing_url,
    settings
)
ON TABLE public.tehra_campaigns
TO authenticated;


-- 3. Prevent authenticated users from directly changing
-- creative approval status.
REVOKE UPDATE ON TABLE public.tehra_campaign_creatives
FROM PUBLIC, anon, authenticated;

GRANT UPDATE (
    name,
    format,
    headline,
    body,
    call_to_action,
    asset_url,
    destination_url
)
ON TABLE public.tehra_campaign_creatives
TO authenticated;


-- 4. Submit a creative for moderation.
CREATE OR REPLACE FUNCTION public.tehra_submit_creative_for_review(
    p_creative_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_user_id uuid;
    v_creative public.tehra_campaign_creatives%ROWTYPE;
    v_campaign public.tehra_campaigns%ROWTYPE;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
    END IF;

    IF p_creative_id IS NULL THEN
        RAISE EXCEPTION 'Creative ID is required'
            USING ERRCODE = '22023';
    END IF;

    SELECT cr.*
    INTO v_creative
    FROM public.tehra_campaign_creatives cr
    WHERE cr.id = p_creative_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Creative not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_creative.created_by IS DISTINCT FROM v_user_id THEN
        RAISE EXCEPTION 'You cannot submit this creative'
            USING ERRCODE = '42501';
    END IF;

    IF v_creative.status NOT IN ('draft', 'rejected') THEN
        RAISE EXCEPTION 'Creative is not eligible for submission'
            USING ERRCODE = '22023';
    END IF;

    SELECT c.*
    INTO v_campaign
    FROM public.tehra_campaigns c
    WHERE c.id = v_creative.campaign_id;

    IF NOT FOUND OR v_campaign.created_by IS DISTINCT FROM v_user_id THEN
        RAISE EXCEPTION 'Campaign access denied'
            USING ERRCODE = '42501';
    END IF;

    IF v_campaign.status NOT IN (
        'pending_review',
        'approved',
        'scheduled',
        'active',
        'paused'
    ) THEN
        RAISE EXCEPTION 'Campaign is not eligible for creative submission'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.tehra_campaign_creatives
    SET status = 'pending_review',
        updated_at = now()
    WHERE id = p_creative_id;

    RETURN p_creative_id;
END;
$function$;


-- 5. Review a campaign.
-- Only explicitly assigned campaign moderators may decide.
CREATE OR REPLACE FUNCTION public.tehra_review_campaign(
    p_review_id uuid,
    p_decision text,
    p_review_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_user_id uuid;
    v_review public.tehra_campaign_reviews%ROWTYPE;
    v_campaign public.tehra_campaigns%ROWTYPE;
    v_decision text;
    v_notes text;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
    END IF;

    v_decision := pg_catalog.lower(pg_catalog.btrim(p_decision));
    v_notes := NULLIF(pg_catalog.btrim(p_review_notes), '');

    IF v_decision NOT IN ('approved', 'rejected') THEN
        RAISE EXCEPTION 'Decision must be approved or rejected'
            USING ERRCODE = '22023';
    END IF;

    IF v_notes IS NOT NULL AND pg_catalog.length(v_notes) > 5000 THEN
        RAISE EXCEPTION 'Review notes must not exceed 5000 characters'
            USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.tehra_moderators m
        WHERE m.user_id = v_user_id
          AND m.can_review_campaigns
    ) THEN
        RAISE EXCEPTION 'Campaign moderation permission required'
            USING ERRCODE = '42501';
    END IF;

    SELECT r.*
    INTO v_review
    FROM public.tehra_campaign_reviews r
    WHERE r.id = p_review_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Review not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_review.decision <> 'pending' THEN
        RAISE EXCEPTION 'Review has already been decided'
            USING ERRCODE = '22023';
    END IF;

    SELECT c.*
    INTO v_campaign
    FROM public.tehra_campaigns c
    WHERE c.id = v_review.campaign_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Campaign not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_campaign.created_by = v_user_id
       OR v_review.submitted_by = v_user_id THEN
        RAISE EXCEPTION 'A campaign submitter cannot review their own submission'
            USING ERRCODE = '42501';
    END IF;

    IF v_campaign.status <> 'pending_review' THEN
        RAISE EXCEPTION 'Campaign is not awaiting review'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.tehra_campaign_reviews
    SET decision = v_decision,
        reviewer_id = v_user_id,
        review_notes = v_notes,
        reviewed_at = now()
    WHERE id = p_review_id;

    UPDATE public.tehra_campaigns
    SET status = v_decision,
        updated_at = now()
    WHERE id = v_campaign.id;

    RETURN p_review_id;
END;
$function$;


-- 6. Review a creative.
CREATE OR REPLACE FUNCTION public.tehra_review_creative(
    p_creative_id uuid,
    p_decision text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_user_id uuid;
    v_creative public.tehra_campaign_creatives%ROWTYPE;
    v_decision text;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
    END IF;

    v_decision := pg_catalog.lower(pg_catalog.btrim(p_decision));

    IF v_decision NOT IN ('approved', 'rejected') THEN
        RAISE EXCEPTION 'Decision must be approved or rejected'
            USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.tehra_moderators m
        WHERE m.user_id = v_user_id
          AND m.can_review_creatives
    ) THEN
        RAISE EXCEPTION 'Creative moderation permission required'
            USING ERRCODE = '42501';
    END IF;

    SELECT cr.*
    INTO v_creative
    FROM public.tehra_campaign_creatives cr
    WHERE cr.id = p_creative_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Creative not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_creative.created_by = v_user_id THEN
        RAISE EXCEPTION 'A creative creator cannot approve their own creative'
            USING ERRCODE = '42501';
    END IF;

    IF v_creative.status <> 'pending_review' THEN
        RAISE EXCEPTION 'Creative is not awaiting review'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.tehra_campaign_creatives
    SET status = v_decision,
        updated_at = now()
    WHERE id = p_creative_id;

    RETURN p_creative_id;
END;
$function$;


-- 7. Controlled campaign lifecycle transitions.
CREATE OR REPLACE FUNCTION public.tehra_transition_campaign(
    p_campaign_id uuid,
    p_target_status text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_user_id uuid;
    v_campaign public.tehra_campaigns%ROWTYPE;
    v_target text;
    v_now timestamptz := now();
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
    END IF;

    v_target := pg_catalog.lower(pg_catalog.btrim(p_target_status));

    IF v_target NOT IN (
        'scheduled',
        'active',
        'paused',
        'completed',
        'cancelled'
    ) THEN
        RAISE EXCEPTION 'Unsupported target campaign status'
            USING ERRCODE = '22023';
    END IF;

    SELECT c.*
    INTO v_campaign
    FROM public.tehra_campaigns c
    WHERE c.id = p_campaign_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Campaign not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_campaign.created_by IS DISTINCT FROM v_user_id THEN
        RAISE EXCEPTION 'Only the campaign creator may request this transition'
            USING ERRCODE = '42501';
    END IF;

    IF v_target = 'scheduled' THEN
        IF v_campaign.status <> 'approved' THEN
            RAISE EXCEPTION 'Only approved campaigns may be scheduled'
                USING ERRCODE = '22023';
        END IF;

        IF v_campaign.starts_at IS NULL OR v_campaign.starts_at <= v_now THEN
            RAISE EXCEPTION 'A future start time is required for scheduling'
                USING ERRCODE = '22023';
        END IF;

    ELSIF v_target = 'active' THEN
        IF v_campaign.status NOT IN ('approved', 'scheduled', 'paused') THEN
            RAISE EXCEPTION 'Campaign cannot be activated from its current status'
                USING ERRCODE = '22023';
        END IF;

        IF v_campaign.starts_at IS NOT NULL
           AND v_campaign.starts_at > v_now THEN
            RAISE EXCEPTION 'Campaign start time has not been reached'
                USING ERRCODE = '22023';
        END IF;

        IF v_campaign.ends_at IS NOT NULL
           AND v_campaign.ends_at <= v_now THEN
            RAISE EXCEPTION 'Campaign has passed its end time'
                USING ERRCODE = '22023';
        END IF;

    ELSIF v_target = 'paused' THEN
        IF v_campaign.status NOT IN ('active', 'scheduled') THEN
            RAISE EXCEPTION 'Only active or scheduled campaigns may be paused'
                USING ERRCODE = '22023';
        END IF;

    ELSIF v_target = 'completed' THEN
        IF v_campaign.status NOT IN ('active', 'paused') THEN
            RAISE EXCEPTION 'Only active or paused campaigns may be completed'
                USING ERRCODE = '22023';
        END IF;

    ELSIF v_target = 'cancelled' THEN
        IF v_campaign.status NOT IN (
            'draft',
            'pending_review',
            'approved',
            'scheduled',
            'active',
            'paused',
            'rejected'
        ) THEN
            RAISE EXCEPTION 'Campaign cannot be cancelled from its current status'
                USING ERRCODE = '22023';
        END IF;
    END IF;

    UPDATE public.tehra_campaigns
    SET status = v_target,
        updated_at = v_now
    WHERE id = p_campaign_id;

    RETURN p_campaign_id;
END;
$function$;


-- 8. Restrict RPC execution.
REVOKE ALL ON FUNCTION
    public.tehra_submit_creative_for_review(uuid)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION
    public.tehra_review_campaign(uuid, text, text)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION
    public.tehra_review_creative(uuid, text)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION
    public.tehra_transition_campaign(uuid, text)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.tehra_submit_creative_for_review(uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION
    public.tehra_review_campaign(uuid, text, text)
TO authenticated;

GRANT EXECUTE ON FUNCTION
    public.tehra_review_creative(uuid, text)
TO authenticated;

GRANT EXECUTE ON FUNCTION
    public.tehra_transition_campaign(uuid, text)
TO authenticated;

COMMIT;