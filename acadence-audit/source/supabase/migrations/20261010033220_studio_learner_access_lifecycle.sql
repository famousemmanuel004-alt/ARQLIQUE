BEGIN;

-- ============================================================
-- ACADENCE STUDIO
-- LEARNER ACCESS CONTROL AND ENROLMENT LIFECYCLE
-- ============================================================


-- ============================================================
-- 1. PERFORMANCE INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS
    studio_enrolments_user_status_idx
ON public.studio_enrolments (
    user_id,
    status
);

CREATE INDEX IF NOT EXISTS
    studio_enrolments_offering_status_idx
ON public.studio_enrolments (
    offering_id,
    status
);

CREATE INDEX IF NOT EXISTS
    studio_payment_entitlements_user_status_idx
ON public.studio_payment_entitlements (
    user_id,
    entitlement_status
);


-- ============================================================
-- 2. CENTRAL ACCESS CHECK
--
-- Determines whether the authenticated learner has valid
-- access to a Studio offering.
--
-- Free Studio enrolments are checked against enrolment status.
-- Paid enrolments additionally require a valid entitlement.
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_user_has_offering_access(
    p_offering_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_has_access BOOLEAN;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL OR p_offering_id IS NULL THEN
        RETURN FALSE;
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.studio_enrolments AS e
        WHERE e.offering_id = p_offering_id
          AND e.user_id = v_user_id
          AND e.status = 'active'
          AND (
              -- Free enrolments do not require a paid entitlement.
              (
                  e.access_source = 'studio'
                  AND (
                      e.package_id IS NULL
                      OR EXISTS (
                          SELECT 1
                          FROM public.studio_offering_packages AS p
                          WHERE p.id = e.package_id
                            AND p.pricing_model = 'free'
                            AND p.price_amount = 0
                      )
                  )
              )

              OR

              -- Paid enrolments require a valid entitlement.
              (
                  e.access_source = 'payment'
                  AND EXISTS (
                      SELECT 1
                      FROM public.studio_payment_entitlements AS pe
                      WHERE pe.enrolment_id = e.id
                        AND pe.user_id = v_user_id
                        AND pe.offering_id = p_offering_id
                        AND pe.entitlement_status = 'active'
                        AND (
                            pe.expires_at IS NULL
                            OR pe.expires_at > now()
                        )
                  )
              )
          )
    )
    INTO v_has_access;

    RETURN COALESCE(v_has_access, FALSE);
END;
$$;


-- ============================================================
-- 3. RETRIEVE THE AUTHENTICATED LEARNER'S ENROLMENTS
--
-- Returns only the current user's enrolments.
-- Paid enrolments with expired or revoked entitlements
-- are excluded.
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_get_my_enrolments()
RETURNS TABLE (
    enrolment_id UUID,
    offering_id UUID,
    offering_title TEXT,
    studio_id UUID,
    studio_name TEXT,
    package_id UUID,
    enrolment_status TEXT,
    access_source TEXT,
    enrolled_at TIMESTAMPTZ,
    access_expires_at TIMESTAMPTZ,
    has_access BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT
        e.id,
        o.id,
        o.title::TEXT,
        w.id,
        w.name::TEXT,
        e.package_id,
        e.status::TEXT,
        e.access_source::TEXT,
        e.created_at,
        pe.expires_at,
        public.studio_user_has_offering_access(o.id)
    FROM public.studio_enrolments AS e
    JOIN public.studio_offerings AS o
      ON o.id = e.offering_id
    JOIN public.studio_workspaces AS w
      ON w.id = o.studio_id
    LEFT JOIN public.studio_payment_entitlements AS pe
      ON pe.enrolment_id = e.id
     AND pe.entitlement_status = 'active'
    WHERE e.user_id = auth.uid()
    ORDER BY e.created_at DESC;
$$;


-- ============================================================
-- 4. PROCESS EXPIRED PAID ENTITLEMENTS
--
-- Intended for scheduled backend execution.
--
-- Marks expired entitlements as expired. It deliberately does
-- not rewrite enrolment statuses, avoiding assumptions about
-- the existing enrolment status constraint.
-- Access is denied by the central access-check function once
-- the entitlement has expired.
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_process_expired_entitlements()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    IF COALESCE(auth.role(), '') <> 'service_role' THEN
        RAISE EXCEPTION
            'Only the trusted backend can process expired entitlements.';
    END IF;

    WITH expired AS (
        UPDATE public.studio_payment_entitlements
        SET
            entitlement_status = 'expired',
            updated_at = now(),
            metadata = metadata || jsonb_build_object(
                'expired_processed_at',
                now()
            )
        WHERE entitlement_status = 'active'
          AND expires_at IS NOT NULL
          AND expires_at <= now()
        RETURNING id
    )
    SELECT count(*)::INTEGER
    INTO v_updated_count
    FROM expired;

    RETURN v_updated_count;
END;
$$;


-- ============================================================
-- 5. CHECK AN ENROLMENT BY ID
--
-- Learners can check only their own enrolments.
-- Workspace managers can check enrolments in their workspace.
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_check_enrolment_access(
    p_enrolment_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_enrolment RECORD;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL OR p_enrolment_id IS NULL THEN
        RETURN FALSE;
    END IF;

    SELECT
        e.user_id,
        e.offering_id,
        o.studio_id
    INTO v_enrolment
    FROM public.studio_enrolments AS e
    JOIN public.studio_offerings AS o
      ON o.id = e.offering_id
    WHERE e.id = p_enrolment_id;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF v_enrolment.user_id <> v_user_id
       AND NOT public.studio_has_role(
           v_enrolment.studio_id,
           ARRAY['owner', 'admin', 'manager', 'instructor']::TEXT[]
       )
    THEN
        RETURN FALSE;
    END IF;

    IF v_enrolment.user_id = v_user_id THEN
        RETURN public.studio_user_has_offering_access(
            v_enrolment.offering_id
        );
    END IF;

    RETURN TRUE;
END;
$$;


-- ============================================================
-- 6. PERMISSIONS
-- ============================================================

REVOKE ALL ON FUNCTION
    public.studio_user_has_offering_access(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.studio_user_has_offering_access(UUID)
TO authenticated;


REVOKE ALL ON FUNCTION
    public.studio_get_my_enrolments()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.studio_get_my_enrolments()
TO authenticated;


REVOKE ALL ON FUNCTION
    public.studio_process_expired_entitlements()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.studio_process_expired_entitlements()
TO service_role;


REVOKE ALL ON FUNCTION
    public.studio_check_enrolment_access(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.studio_check_enrolment_access(UUID)
TO authenticated;


COMMIT;