BEGIN;

-- ============================================================
-- ACADENCE TEHRA
-- Secure campaign submission workflow
-- ============================================================

-- 1. Keep campaign status changes under controlled database
--    workflow rather than allowing ordinary direct updates.
REVOKE UPDATE ON TABLE public.tehra_campaigns
FROM PUBLIC, anon, authenticated;

-- Allow authenticated users to update campaign fields other
-- than status. Campaign ownership and advertiser access remain
-- governed by the existing RLS policies.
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


-- 2. Create a transaction-safe campaign submission function.
CREATE OR REPLACE FUNCTION public.tehra_submit_campaign_for_review(
    p_campaign_id uuid,
    p_submission_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_user_id uuid;
    v_campaign public.tehra_campaigns%ROWTYPE;
    v_review_id uuid;
    v_notes text;
BEGIN
    -- Require an authenticated caller.
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
    END IF;

    IF p_campaign_id IS NULL THEN
        RAISE EXCEPTION 'Campaign ID is required'
            USING ERRCODE = '22023';
    END IF;

    v_notes := NULLIF(
        pg_catalog.btrim(p_submission_notes),
        ''
    );

    IF v_notes IS NOT NULL AND pg_catalog.length(v_notes) > 5000 THEN
        RAISE EXCEPTION 'Submission notes must not exceed 5000 characters'
            USING ERRCODE = '22023';
    END IF;

    -- Lock the campaign to prevent simultaneous submissions
    -- from creating conflicting workflow states.
    SELECT c.*
    INTO v_campaign
    FROM public.tehra_campaigns AS c
    WHERE c.id = p_campaign_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Campaign not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- Only the campaign creator can submit it.
    IF v_campaign.created_by IS DISTINCT FROM v_user_id THEN
        RAISE EXCEPTION 'You cannot submit this campaign'
            USING ERRCODE = '42501';
    END IF;

    -- Only draft or rejected campaigns may be resubmitted.
    IF v_campaign.status NOT IN ('draft', 'rejected') THEN
        RAISE EXCEPTION 'Campaign is not eligible for submission'
            USING ERRCODE = '22023';
    END IF;

    -- Require an active advertiser.
    IF NOT EXISTS (
        SELECT 1
        FROM public.tehra_advertisers AS a
        WHERE a.id = v_campaign.advertiser_id
          AND a.status = 'active'
    ) THEN
        RAISE EXCEPTION 'The campaign advertiser is not active'
            USING ERRCODE = '22023';
    END IF;

    -- Insert the pending review record.
    INSERT INTO public.tehra_campaign_reviews (
        campaign_id,
        submitted_by,
        decision,
        submission_notes
    )
    VALUES (
        v_campaign.id,
        v_user_id,
        'pending',
        v_notes
    )
    RETURNING id INTO v_review_id;

    -- Change campaign status inside the same transaction.
    UPDATE public.tehra_campaigns
    SET status = 'pending_review',
        updated_at = pg_catalog.now()
    WHERE id = v_campaign.id;

    RETURN v_review_id;
END;
$function$;


-- 3. Restrict execution of the submission function.
REVOKE ALL ON FUNCTION
    public.tehra_submit_campaign_for_review(uuid, text)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.tehra_submit_campaign_for_review(uuid, text)
TO authenticated;

COMMIT;