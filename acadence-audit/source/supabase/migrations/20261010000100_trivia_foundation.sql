-- ============================================================
-- ACADENCE TRIVIA — FOUNDATION MIGRATION
-- Seller management, educational materials, purchases,
-- subscriptions, personal libraries and access control.
-- ============================================================

BEGIN;

-- 1. SELLERS
CREATE TABLE IF NOT EXISTS public.trivia_sellers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
    institution_id uuid,
    display_name text NOT NULL
        CHECK (length(trim(display_name)) BETWEEN 2 AND 160),
    slug text NOT NULL UNIQUE
        CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    bio text,
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'active', 'suspended')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS trivia_sellers_owner_idx
    ON public.trivia_sellers(owner_user_id);

CREATE INDEX IF NOT EXISTS trivia_sellers_institution_idx
    ON public.trivia_sellers(institution_id);


-- 2. PUBLIC SELLER PROFILES
CREATE TABLE IF NOT EXISTS public.trivia_seller_profiles (
    seller_id uuid PRIMARY KEY
        REFERENCES public.trivia_sellers(id) ON DELETE CASCADE,
    display_name text NOT NULL
        CHECK (length(trim(display_name)) BETWEEN 2 AND 160),
    slug text NOT NULL UNIQUE
        CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    bio text,
    avatar_url text,
    banner_url text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);


-- 3. EDUCATIONAL MATERIALS
CREATE TABLE IF NOT EXISTS public.trivia_materials (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    seller_id uuid NOT NULL
        REFERENCES public.trivia_sellers(id) ON DELETE RESTRICT,
    title text NOT NULL
        CHECK (length(trim(title)) BETWEEN 2 AND 240),
    slug text NOT NULL
        CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    description text,
    material_type text NOT NULL CHECK (
        material_type IN (
            'book',
            'ebook',
            'audiobook',
            'video',
            'course_notes',
            'worksheet',
            'past_question',
            'study_guide',
            'other'
        )
    ),
    access_model text NOT NULL DEFAULT 'one_time'
        CHECK (access_model IN ('free', 'one_time', 'subscription')),
    price_amount numeric(14,2) NOT NULL DEFAULT 0
        CHECK (price_amount >= 0),
    currency char(3) NOT NULL DEFAULT 'NGN',
    storage_path text,
    cover_image_url text,
    preview_url text,
    tags text[] NOT NULL DEFAULT '{}',
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    status text NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'published', 'archived')),
    published_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (seller_id, slug),
    CHECK (access_model <> 'free' OR price_amount = 0)
);

CREATE INDEX IF NOT EXISTS trivia_materials_catalogue_idx
    ON public.trivia_materials(status, material_type, published_at DESC);

CREATE INDEX IF NOT EXISTS trivia_materials_seller_idx
    ON public.trivia_materials(seller_id);

CREATE INDEX IF NOT EXISTS trivia_materials_tags_idx
    ON public.trivia_materials USING gin(tags);


-- 4. PURCHASES AND PLATFORM COMMISSION
-- ACADENCE receives 20% of the material's gross price.
-- Payment processor fees are recorded separately.

CREATE TABLE IF NOT EXISTS public.trivia_purchases (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    buyer_user_id uuid NOT NULL
        REFERENCES auth.users(id) ON DELETE RESTRICT,
    material_id uuid NOT NULL
        REFERENCES public.trivia_materials(id) ON DELETE RESTRICT,
    seller_id uuid NOT NULL
        REFERENCES public.trivia_sellers(id) ON DELETE RESTRICT,
    currency char(3) NOT NULL,
    gross_amount numeric(14,2) NOT NULL
        CHECK (gross_amount >= 0),
    platform_commission_rate numeric(5,4) NOT NULL DEFAULT 0.2000
        CHECK (platform_commission_rate = 0.2000),
    processor_fee_amount numeric(14,2) NOT NULL DEFAULT 0
        CHECK (processor_fee_amount >= 0),
    platform_commission_amount numeric(14,2)
        GENERATED ALWAYS AS (
            round(gross_amount * platform_commission_rate, 2)
        ) STORED,
    seller_net_amount numeric(14,2)
        GENERATED ALWAYS AS (
            gross_amount
            - round(gross_amount * platform_commission_rate, 2)
            - processor_fee_amount
        ) STORED,
    payment_provider text,
    payment_reference text UNIQUE,
    status text NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'paid',
                'failed',
                'refunded',
                'partially_refunded'
            )
        ),
    paid_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (processor_fee_amount <= gross_amount)
);

CREATE INDEX IF NOT EXISTS trivia_purchases_buyer_idx
    ON public.trivia_purchases(buyer_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS trivia_purchases_seller_idx
    ON public.trivia_purchases(seller_id, created_at DESC);


-- 5. SELLER LIBRARY SUBSCRIPTIONS
CREATE TABLE IF NOT EXISTS public.trivia_subscriptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    subscriber_user_id uuid NOT NULL
        REFERENCES auth.users(id) ON DELETE RESTRICT,
    seller_id uuid NOT NULL
        REFERENCES public.trivia_sellers(id) ON DELETE RESTRICT,
    plan_code text NOT NULL,
    currency char(3) NOT NULL,
    amount numeric(14,2) NOT NULL CHECK (amount >= 0),
    billing_interval text NOT NULL
        CHECK (billing_interval IN ('monthly', 'quarterly', 'yearly')),
    status text NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'active',
                'past_due',
                'cancelled',
                'expired'
            )
        ),
    starts_at timestamptz,
    current_period_ends_at timestamptz,
    cancelled_at timestamptz,
    payment_provider text,
    payment_reference text UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS trivia_subscriptions_user_idx
    ON public.trivia_subscriptions(subscriber_user_id, status);

CREATE INDEX IF NOT EXISTS trivia_subscriptions_seller_idx
    ON public.trivia_subscriptions(seller_id, status);


-- 6. PERSONAL LIBRARY AND ACCESS ENTITLEMENTS
CREATE TABLE IF NOT EXISTS public.trivia_library_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL
        REFERENCES auth.users(id) ON DELETE RESTRICT,
    material_id uuid NOT NULL
        REFERENCES public.trivia_materials(id) ON DELETE RESTRICT,
    purchase_id uuid
        REFERENCES public.trivia_purchases(id) ON DELETE RESTRICT,
    access_reason text NOT NULL
        CHECK (
            access_reason IN (
                'free',
                'purchase',
                'subscription',
                'institution_grant',
                'admin_grant'
            )
        ),
    granted_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz,
    revoked_at timestamptz,
    UNIQUE (user_id, material_id),
    CHECK (expires_at IS NULL OR expires_at > granted_at)
);

CREATE INDEX IF NOT EXISTS trivia_library_items_user_idx
    ON public.trivia_library_items(user_id, granted_at DESC);


-- 7. SAFE SELLER STATUS CHECK
CREATE OR REPLACE FUNCTION public.trivia_is_active_seller(
    target_seller_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.trivia_sellers AS s
        WHERE s.id = target_seller_id
          AND s.status = 'active'
    );
$function$;

REVOKE ALL ON FUNCTION public.trivia_is_active_seller(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.trivia_is_active_seller(uuid)
    TO anon, authenticated, service_role;


-- 8. ENABLE ROW LEVEL SECURITY
ALTER TABLE public.trivia_sellers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trivia_seller_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trivia_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trivia_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trivia_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trivia_library_items ENABLE ROW LEVEL SECURITY;


-- 9. SELLER POLICIES
DROP POLICY IF EXISTS trivia_sellers_owner_read
    ON public.trivia_sellers;

CREATE POLICY trivia_sellers_owner_read
    ON public.trivia_sellers
    FOR SELECT TO authenticated
    USING (
        owner_user_id = auth.uid()
        OR (
            institution_id IS NOT NULL
            AND public.user_has_institution_access(institution_id)
        )
    );

DROP POLICY IF EXISTS trivia_sellers_owner_create
    ON public.trivia_sellers;

CREATE POLICY trivia_sellers_owner_create
    ON public.trivia_sellers
    FOR INSERT TO authenticated
    WITH CHECK (owner_user_id = auth.uid());

DROP POLICY IF EXISTS trivia_sellers_owner_update
    ON public.trivia_sellers;

CREATE POLICY trivia_sellers_owner_update
    ON public.trivia_sellers
    FOR UPDATE TO authenticated
    USING (
        owner_user_id = auth.uid()
        OR (
            institution_id IS NOT NULL
            AND public.user_has_institution_access(institution_id)
        )
    )
    WITH CHECK (
        owner_user_id = auth.uid()
        OR (
            institution_id IS NOT NULL
            AND public.user_has_institution_access(institution_id)
        )
    );


-- 10. PUBLIC SELLER PROFILES
DROP POLICY IF EXISTS trivia_seller_profiles_public_read
    ON public.trivia_seller_profiles;

CREATE POLICY trivia_seller_profiles_public_read
    ON public.trivia_seller_profiles
    FOR SELECT TO anon, authenticated
    USING (public.trivia_is_active_seller(seller_id));

DROP POLICY IF EXISTS trivia_seller_profiles_owner_manage
    ON public.trivia_seller_profiles;

CREATE POLICY trivia_seller_profiles_owner_manage
    ON public.trivia_seller_profiles
    FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.trivia_sellers AS s
            WHERE s.id = seller_id
              AND (
                  s.owner_user_id = auth.uid()
                  OR (
                      s.institution_id IS NOT NULL
                      AND public.user_has_institution_access(s.institution_id)
                  )
              )
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM public.trivia_sellers AS s
            WHERE s.id = seller_id
              AND (
                  s.owner_user_id = auth.uid()
                  OR (
                      s.institution_id IS NOT NULL
                      AND public.user_has_institution_access(s.institution_id)
                  )
              )
        )
    );


-- 11. MATERIAL CATALOGUE
DROP POLICY IF EXISTS trivia_materials_public_read
    ON public.trivia_materials;

CREATE POLICY trivia_materials_public_read
    ON public.trivia_materials
    FOR SELECT TO anon, authenticated
    USING (
        status = 'published'
        AND public.trivia_is_active_seller(seller_id)
    );

DROP POLICY IF EXISTS trivia_materials_seller_manage
    ON public.trivia_materials;

CREATE POLICY trivia_materials_seller_manage
    ON public.trivia_materials
    FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.trivia_sellers AS s
            WHERE s.id = seller_id
              AND (
                  s.owner_user_id = auth.uid()
                  OR (
                      s.institution_id IS NOT NULL
                      AND public.user_has_institution_access(s.institution_id)
                  )
              )
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM public.trivia_sellers AS s
            WHERE s.id = seller_id
              AND (
                  s.owner_user_id = auth.uid()
                  OR (
                      s.institution_id IS NOT NULL
                      AND public.user_has_institution_access(s.institution_id)
                  )
              )
        )
    );


-- 12. PURCHASE ACCESS
DROP POLICY IF EXISTS trivia_purchases_buyer_read
    ON public.trivia_purchases;

CREATE POLICY trivia_purchases_buyer_read
    ON public.trivia_purchases
    FOR SELECT TO authenticated
    USING (buyer_user_id = auth.uid());

DROP POLICY IF EXISTS trivia_purchases_seller_read
    ON public.trivia_purchases;

CREATE POLICY trivia_purchases_seller_read
    ON public.trivia_purchases
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.trivia_sellers AS s
            WHERE s.id = seller_id
              AND (
                  s.owner_user_id = auth.uid()
                  OR (
                      s.institution_id IS NOT NULL
                      AND public.user_has_institution_access(s.institution_id)
                  )
              )
        )
    );


-- 13. SUBSCRIPTION ACCESS
DROP POLICY IF EXISTS trivia_subscriptions_subscriber_read
    ON public.trivia_subscriptions;

CREATE POLICY trivia_subscriptions_subscriber_read
    ON public.trivia_subscriptions
    FOR SELECT TO authenticated
    USING (subscriber_user_id = auth.uid());

DROP POLICY IF EXISTS trivia_subscriptions_seller_read
    ON public.trivia_subscriptions;

CREATE POLICY trivia_subscriptions_seller_read
    ON public.trivia_subscriptions
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.trivia_sellers AS s
            WHERE s.id = seller_id
              AND (
                  s.owner_user_id = auth.uid()
                  OR (
                      s.institution_id IS NOT NULL
                      AND public.user_has_institution_access(s.institution_id)
                  )
              )
        )
    );


-- 14. PERSONAL LIBRARY ACCESS
DROP POLICY IF EXISTS trivia_library_items_owner_read
    ON public.trivia_library_items;

CREATE POLICY trivia_library_items_owner_read
    ON public.trivia_library_items
    FOR SELECT TO authenticated
    USING (user_id = auth.uid());


-- 15. TABLE PRIVILEGES
-- Payment state and library access must be controlled by trusted backend code.
REVOKE ALL ON
    public.trivia_sellers,
    public.trivia_seller_profiles,
    public.trivia_materials,
    public.trivia_purchases,
    public.trivia_subscriptions,
    public.trivia_library_items
FROM anon, authenticated;

GRANT SELECT ON
    public.trivia_seller_profiles,
    public.trivia_materials
TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE
    ON public.trivia_sellers
    TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
    ON public.trivia_seller_profiles, public.trivia_materials
    TO authenticated;

GRANT SELECT ON
    public.trivia_purchases,
    public.trivia_subscriptions,
    public.trivia_library_items
TO authenticated;

COMMIT;