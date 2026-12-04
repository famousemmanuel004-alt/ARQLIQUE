BEGIN;

-- ============================================================
-- ACADENCE STUDIO
-- Migration: Initial database foundation
-- ============================================================


-- ============================================================
-- 1. REGISTER ACADENCE STUDIO IN THE EXISTING PRODUCT CATALOGUE
-- ============================================================

INSERT INTO public.products (
    code,
    name,
    description,
    product_type,
    is_core,
    is_active
)
SELECT
    'studio',
    'ACADENCE Studio',
    'Creator-led educational institutions and branded learning environments.',
    'platform',
    false,
    true
WHERE NOT EXISTS (
    SELECT 1
    FROM public.products
    WHERE code = 'studio'
);


-- Register Studio capabilities in the shared feature catalogue.

INSERT INTO public.product_features (
    product_id,
    code,
    name,
    description,
    feature_type,
    is_active
)
SELECT
    p.id,
    f.code,
    f.name,
    f.description,
    'boolean',
    true
FROM public.products AS p
CROSS JOIN (
    VALUES
        (
            'studio.workspaces',
            'Studio Workspaces',
            'Create and manage Studio workspaces.'
        ),
        (
            'studio.branding',
            'Studio Branding',
            'Configure branded educational environments.'
        ),
        (
            'studio.offerings',
            'Studio Offerings',
            'Create and publish educational offerings.'
        ),
        (
            'studio.memberships',
            'Studio Memberships',
            'Manage Studio members and collaborators.'
        ),
        (
            'studio.commerce',
            'Studio Commerce',
            'Configure offerings and pricing.'
        ),
        (
            'studio.analytics',
            'Studio Analytics',
            'Access Studio analytics.'
        )
) AS f(code, name, description)
WHERE p.code = 'studio'
  AND NOT EXISTS (
      SELECT 1
      FROM public.product_features AS existing
      WHERE existing.product_id = p.id
        AND existing.code = f.code
  );


-- ============================================================
-- 2. STUDIO WORKSPACES
-- ============================================================

CREATE TABLE public.studio_workspaces (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    owner_user_id UUID NOT NULL
        REFERENCES auth.users(id) ON DELETE RESTRICT,

    institution_id UUID
        REFERENCES public.institutions(id) ON DELETE SET NULL,

    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT,

    logo_url TEXT,
    banner_url TEXT,
    brand_primary_color TEXT,
    website_url TEXT,

    country TEXT,
    currency TEXT NOT NULL DEFAULT 'NGN',
    timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',

    visibility TEXT NOT NULL DEFAULT 'private'
        CHECK (
            visibility IN ('public', 'unlisted', 'private')
        ),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (
            status IN (
                'draft',
                'pending_review',
                'active',
                'suspended',
                'archived'
            )
        ),

    allow_applications BOOLEAN NOT NULL DEFAULT TRUE,
    allow_invitations BOOLEAN NOT NULL DEFAULT TRUE,
    allow_public_enrolment BOOLEAN NOT NULL DEFAULT FALSE,

    platform_subscription_required BOOLEAN NOT NULL DEFAULT TRUE,

    -- NULL means use the centrally configured commission policy.
    commission_rate_percent NUMERIC(5,2)
        CHECK (
            commission_rate_percent IS NULL
            OR commission_rate_percent BETWEEN 0 AND 100
        ),

    settings JSONB NOT NULL DEFAULT '{}'::JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT studio_workspace_name_not_empty
        CHECK (LENGTH(TRIM(name)) > 0),

    CONSTRAINT studio_workspace_slug_format
        CHECK (
            slug = LOWER(slug)
            AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
        ),

    CONSTRAINT studio_workspace_settings_object
        CHECK (JSONB_TYPEOF(settings) = 'object')
);

CREATE INDEX idx_studio_workspaces_owner
    ON public.studio_workspaces(owner_user_id);

CREATE INDEX idx_studio_workspaces_institution
    ON public.studio_workspaces(institution_id);

CREATE INDEX idx_studio_workspaces_discovery
    ON public.studio_workspaces(status, visibility);


-- ============================================================
-- 3. STUDIO MEMBERS AND ROLES
-- ============================================================

CREATE TABLE public.studio_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    studio_id UUID NOT NULL
        REFERENCES public.studio_workspaces(id) ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id) ON DELETE CASCADE,

    role TEXT NOT NULL DEFAULT 'learner'
        CHECK (
            role IN (
                'owner',
                'admin',
                'manager',
                'instructor',
                'learner'
            )
        ),

    status TEXT NOT NULL DEFAULT 'active'
        CHECK (
            status IN (
                'invited',
                'active',
                'suspended',
                'removed'
            )
        ),

    invited_by UUID
        REFERENCES auth.users(id) ON DELETE SET NULL,

    joined_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (studio_id, user_id)
);

CREATE INDEX idx_studio_members_user
    ON public.studio_members(user_id, status);

CREATE INDEX idx_studio_members_studio_role
    ON public.studio_members(studio_id, role, status);


-- ============================================================
-- 4. STUDIO OFFERINGS
-- Reuse existing Learn courses and materials where appropriate.
-- ============================================================

CREATE TABLE public.studio_offerings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    studio_id UUID NOT NULL
        REFERENCES public.studio_workspaces(id) ON DELETE CASCADE,

    created_by UUID
        REFERENCES auth.users(id) ON DELETE SET NULL,

    title TEXT NOT NULL,
    slug TEXT NOT NULL,
    description TEXT,

    offering_type TEXT NOT NULL
        CHECK (
            offering_type IN (
                'course',
                'material',
                'membership',
                'program',
                'live_class',
                'cohort',
                'mentorship',
                'workshop',
                'event'
            )
        ),

    learn_course_id UUID
        REFERENCES public.learn_courses(id) ON DELETE SET NULL,

    learn_material_id UUID
        REFERENCES public.learn_materials(id) ON DELETE SET NULL,

    visibility TEXT NOT NULL DEFAULT 'public'
        CHECK (
            visibility IN ('public', 'unlisted', 'private')
        ),

    access_mode TEXT NOT NULL DEFAULT 'open'
        CHECK (
            access_mode IN (
                'open',
                'application',
                'invitation',
                'purchase',
                'subscription',
                'institution_managed'
            )
        ),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (
            status IN (
                'draft',
                'pending_review',
                'published',
                'suspended',
                'archived'
            )
        ),

    thumbnail_url TEXT,

    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,

    capacity INTEGER
        CHECK (capacity IS NULL OR capacity > 0),

    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,

    published_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (studio_id, slug),

    CONSTRAINT studio_offering_title_not_empty
        CHECK (LENGTH(TRIM(title)) > 0),

    CONSTRAINT studio_offering_dates_valid
        CHECK (
            starts_at IS NULL
            OR ends_at IS NULL
            OR ends_at > starts_at
        ),

    CONSTRAINT studio_offering_metadata_object
        CHECK (JSONB_TYPEOF(metadata) = 'object')
);

CREATE INDEX idx_studio_offerings_studio
    ON public.studio_offerings(studio_id, status);

CREATE INDEX idx_studio_offerings_discovery
    ON public.studio_offerings(status, visibility, offering_type);

CREATE INDEX idx_studio_offerings_learn_course
    ON public.studio_offerings(learn_course_id);

CREATE INDEX idx_studio_offerings_learn_material
    ON public.studio_offerings(learn_material_id);


-- ============================================================
-- 5. OFFERING PACKAGES AND PRICING
-- Payment processing is implemented separately.
-- ============================================================

CREATE TABLE public.studio_offering_packages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    offering_id UUID NOT NULL
        REFERENCES public.studio_offerings(id) ON DELETE CASCADE,

    name TEXT NOT NULL,
    description TEXT,

    pricing_model TEXT NOT NULL DEFAULT 'free'
        CHECK (
            pricing_model IN (
                'free',
                'one_time',
                'subscription'
            )
        ),

    price_amount NUMERIC(12,2) NOT NULL DEFAULT 0
        CHECK (price_amount >= 0),

    currency TEXT NOT NULL DEFAULT 'NGN',

    billing_interval TEXT
        CHECK (
            billing_interval IS NULL
            OR billing_interval IN (
                'weekly',
                'monthly',
                'quarterly',
                'yearly'
            )
        ),

    access_duration_days INTEGER
        CHECK (
            access_duration_days IS NULL
            OR access_duration_days > 0
        ),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,

    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT studio_package_name_not_empty
        CHECK (LENGTH(TRIM(name)) > 0),

    CONSTRAINT studio_package_pricing_valid
        CHECK (
            (
                pricing_model = 'free'
                AND price_amount = 0
                AND billing_interval IS NULL
            )
            OR
            (
                pricing_model = 'one_time'
                AND price_amount > 0
                AND billing_interval IS NULL
            )
            OR
            (
                pricing_model = 'subscription'
                AND price_amount > 0
                AND billing_interval IS NOT NULL
            )
        ),

    CONSTRAINT studio_package_metadata_object
        CHECK (JSONB_TYPEOF(metadata) = 'object')
);

CREATE INDEX idx_studio_packages_offering
    ON public.studio_offering_packages(offering_id, is_active);


-- ============================================================
-- 6. LEARNER ENROLMENTS
-- These records track access; they do not verify payments.
-- ============================================================

CREATE TABLE public.studio_enrolments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    offering_id UUID NOT NULL
        REFERENCES public.studio_offerings(id) ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id) ON DELETE CASCADE,

    package_id UUID
        REFERENCES public.studio_offering_packages(id)
        ON DELETE SET NULL,

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'active',
                'completed',
                'expired',
                'cancelled',
                'suspended'
            )
        ),

    access_source TEXT NOT NULL DEFAULT 'manual'
        CHECK (
            access_source IN (
                'manual',
                'invitation',
                'application',
                'purchase',
                'subscription',
                'institution'
            )
        ),

    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,

    enrolled_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (offering_id, user_id),

    CONSTRAINT studio_enrolment_dates_valid
        CHECK (
            starts_at IS NULL
            OR ends_at IS NULL
            OR ends_at > starts_at
        )
);

CREATE INDEX idx_studio_enrolments_user
    ON public.studio_enrolments(user_id, status);

CREATE INDEX idx_studio_enrolments_offering
    ON public.studio_enrolments(offering_id, status);


-- ============================================================
-- 7. STUDIO INVITATIONS
-- Store a hash of each invitation token, never the raw token.
-- ============================================================

CREATE TABLE public.studio_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    studio_id UUID NOT NULL
        REFERENCES public.studio_workspaces(id) ON DELETE CASCADE,

    offering_id UUID
        REFERENCES public.studio_offerings(id) ON DELETE CASCADE,

    invited_email TEXT NOT NULL,

    invited_role TEXT NOT NULL DEFAULT 'learner'
        CHECK (
            invited_role IN (
                'admin',
                'manager',
                'instructor',
                'learner'
            )
        ),

    token_hash TEXT NOT NULL UNIQUE,

    invited_by UUID NOT NULL
        REFERENCES auth.users(id) ON DELETE RESTRICT,

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'accepted',
                'revoked',
                'expired'
            )
        ),

    expires_at TIMESTAMPTZ NOT NULL,
    accepted_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT studio_invitation_email_not_empty
        CHECK (LENGTH(TRIM(invited_email)) > 0)
);

CREATE INDEX idx_studio_invitations_studio
    ON public.studio_invitations(studio_id, status);

CREATE INDEX idx_studio_invitations_email
    ON public.studio_invitations(LOWER(invited_email), status);


-- ============================================================
-- 8. SECURITY HELPER
-- ============================================================

CREATE FUNCTION public.studio_has_role(
    p_studio_id UUID,
    p_allowed_roles TEXT[] DEFAULT ARRAY[
        'owner',
        'admin',
        'manager',
        'instructor',
        'learner'
    ]::TEXT[]
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.studio_workspaces AS w
        WHERE w.id = p_studio_id
          AND w.owner_user_id = (SELECT auth.uid())
    )
    OR EXISTS (
        SELECT 1
        FROM public.studio_members AS m
        WHERE m.studio_id = p_studio_id
          AND m.user_id = (SELECT auth.uid())
          AND m.status = 'active'
          AND m.role = ANY(p_allowed_roles)
    );
$$;

REVOKE ALL
ON FUNCTION public.studio_has_role(UUID, TEXT[])
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.studio_has_role(UUID, TEXT[])
TO authenticated;


-- ============================================================
-- 9. ENABLE ROW-LEVEL SECURITY
-- ============================================================

ALTER TABLE public.studio_workspaces
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.studio_members
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.studio_offerings
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.studio_offering_packages
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.studio_enrolments
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.studio_invitations
    ENABLE ROW LEVEL SECURITY;


-- ------------------------------------------------------------
-- Workspace policies
-- ------------------------------------------------------------

CREATE POLICY studio_workspaces_read
ON public.studio_workspaces
FOR SELECT
TO anon, authenticated
USING (
    (
        status = 'active'
        AND visibility = 'public'
    )
    OR owner_user_id = (SELECT auth.uid())
    OR public.studio_has_role(id)
);

CREATE POLICY studio_workspaces_create
ON public.studio_workspaces
FOR INSERT
TO authenticated
WITH CHECK (
    owner_user_id = (SELECT auth.uid())
);

CREATE POLICY studio_workspaces_update
ON public.studio_workspaces
FOR UPDATE
TO authenticated
USING (
    owner_user_id = (SELECT auth.uid())
    OR public.studio_has_role(
        id,
        ARRAY['owner', 'admin']::TEXT[]
    )
)
WITH CHECK (
    owner_user_id = (SELECT auth.uid())
    OR public.studio_has_role(
        id,
        ARRAY['owner', 'admin']::TEXT[]
    )
);


-- ------------------------------------------------------------
-- Member policies
-- ------------------------------------------------------------

CREATE POLICY studio_members_read
ON public.studio_members
FOR SELECT
TO authenticated
USING (
    user_id = (SELECT auth.uid())
    OR public.studio_has_role(studio_id)
);

CREATE POLICY studio_members_manage
ON public.studio_members
FOR ALL
TO authenticated
USING (
    public.studio_has_role(
        studio_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
)
WITH CHECK (
    public.studio_has_role(
        studio_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
);


-- ------------------------------------------------------------
-- Offering policies
-- ------------------------------------------------------------

CREATE POLICY studio_offerings_read
ON public.studio_offerings
FOR SELECT
TO anon, authenticated
USING (
    (
        status = 'published'
        AND visibility = 'public'
        AND EXISTS (
            SELECT 1
            FROM public.studio_workspaces AS w
            WHERE w.id = studio_id
              AND w.status = 'active'
              AND w.visibility = 'public'
        )
    )
    OR public.studio_has_role(studio_id)
);

CREATE POLICY studio_offerings_manage
ON public.studio_offerings
FOR ALL
TO authenticated
USING (
    public.studio_has_role(
        studio_id,
        ARRAY[
            'owner',
            'admin',
            'manager',
            'instructor'
        ]::TEXT[]
    )
)
WITH CHECK (
    public.studio_has_role(
        studio_id,
        ARRAY[
            'owner',
            'admin',
            'manager',
            'instructor'
        ]::TEXT[]
    )
);


-- ------------------------------------------------------------
-- Package policies
-- ------------------------------------------------------------

CREATE POLICY studio_packages_read
ON public.studio_offering_packages
FOR SELECT
TO anon, authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.studio_offerings AS o
        JOIN public.studio_workspaces AS w
          ON w.id = o.studio_id
        WHERE o.id = offering_id
          AND o.status = 'published'
          AND o.visibility = 'public'
          AND w.status = 'active'
          AND w.visibility = 'public'
    )
    OR EXISTS (
        SELECT 1
        FROM public.studio_offerings AS o
        WHERE o.id = offering_id
          AND public.studio_has_role(o.studio_id)
    )
);

CREATE POLICY studio_packages_manage
ON public.studio_offering_packages
FOR ALL
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.studio_offerings AS o
        WHERE o.id = offering_id
          AND public.studio_has_role(
              o.studio_id,
              ARRAY[
                  'owner',
                  'admin',
                  'manager',
                  'instructor'
              ]::TEXT[]
          )
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.studio_offerings AS o
        WHERE o.id = offering_id
          AND public.studio_has_role(
              o.studio_id,
              ARRAY[
                  'owner',
                  'admin',
                  'manager',
                  'instructor'
              ]::TEXT[]
          )
    )
);


-- ------------------------------------------------------------
-- Enrolment policies
-- ------------------------------------------------------------

CREATE POLICY studio_enrolments_read
ON public.studio_enrolments
FOR SELECT
TO authenticated
USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (
        SELECT 1
        FROM public.studio_offerings AS o
        WHERE o.id = offering_id
          AND public.studio_has_role(
              o.studio_id,
              ARRAY[
                  'owner',
                  'admin',
                  'manager',
                  'instructor'
              ]::TEXT[]
          )
    )
);

CREATE POLICY studio_enrolments_manage
ON public.studio_enrolments
FOR ALL
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.studio_offerings AS o
        WHERE o.id = offering_id
          AND public.studio_has_role(
              o.studio_id,
              ARRAY['owner', 'admin', 'manager']::TEXT[]
          )
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.studio_offerings AS o
        WHERE o.id = offering_id
          AND public.studio_has_role(
              o.studio_id,
              ARRAY['owner', 'admin', 'manager']::TEXT[]
          )
    )
);


-- ------------------------------------------------------------
-- Invitation policies
-- ------------------------------------------------------------

CREATE POLICY studio_invitations_manage
ON public.studio_invitations
FOR ALL
TO authenticated
USING (
    public.studio_has_role(
        studio_id,
        ARRAY['owner', 'admin', 'manager']::TEXT[]
    )
)
WITH CHECK (
    public.studio_has_role(
        studio_id,
        ARRAY['owner', 'admin', 'manager']::TEXT[]
    )
);


-- ============================================================
-- 10. TABLE PRIVILEGES
-- ============================================================

GRANT SELECT, INSERT, UPDATE
ON public.studio_workspaces
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.studio_members
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.studio_offerings
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.studio_offering_packages
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.studio_enrolments
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.studio_invitations
TO authenticated;

GRANT SELECT
ON public.studio_workspaces,
   public.studio_offerings,
   public.studio_offering_packages
TO anon;


COMMIT;