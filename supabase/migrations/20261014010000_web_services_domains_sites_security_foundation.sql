BEGIN;

-- ACADENCE Web Services foundation.
-- Kept separate from ACADENCE Web Integration.
-- Supports institutions, individual customers, Studio and other ACADENCE products.

CREATE TABLE IF NOT EXISTS public.web_service_domains (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES public.institutions(id) ON DELETE CASCADE,
    product_code text NOT NULL DEFAULT 'web_services',
    owner_type text NOT NULL DEFAULT 'user'
        CHECK (owner_type IN (
            'user','institution','studio_workspace',
            'assess_body','nest_institution','other'
        )),
    owner_resource_id uuid,
    domain_name text NOT NULL UNIQUE,
    domain_type text NOT NULL DEFAULT 'subdomain'
        CHECK (domain_type IN ('subdomain','custom')),
    verification_status text NOT NULL DEFAULT 'pending'
        CHECK (verification_status IN ('pending','verified','failed','expired')),
    verification_method text NOT NULL DEFAULT 'dns_txt'
        CHECK (verification_method IN ('dns_txt','http_file','cname')),
    verification_token_hash text,
    verified_at timestamptz,
    dns_status text NOT NULL DEFAULT 'pending'
        CHECK (dns_status IN ('pending','configured','misconfigured','error')),
    tls_status text NOT NULL DEFAULT 'pending'
        CHECK (tls_status IN ('pending','provisioning','active','failed','expired')),
    lifecycle_status text NOT NULL DEFAULT 'pending'
        CHECK (lifecycle_status IN ('pending','active','suspended','detached','failed')),
    is_primary boolean NOT NULL DEFAULT false,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (domain_name = lower(trim(domain_name))),
    CHECK (length(trim(domain_name)) > 0)
);

CREATE INDEX IF NOT EXISTS web_service_domains_owner_idx
    ON public.web_service_domains(owner_user_id, product_code);

CREATE INDEX IF NOT EXISTS web_service_domains_institution_idx
    ON public.web_service_domains(institution_id)
    WHERE institution_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS web_service_domains_status_idx
    ON public.web_service_domains(lifecycle_status, verification_status);


CREATE TABLE IF NOT EXISTS public.web_service_sites (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES public.institutions(id) ON DELETE CASCADE,
    product_code text NOT NULL DEFAULT 'web_services',
    owner_type text NOT NULL DEFAULT 'institution'
        CHECK (owner_type IN (
            'user','institution','studio_workspace',
            'assess_body','nest_institution','other'
        )),
    owner_resource_id uuid,
    domain_id uuid REFERENCES public.web_service_domains(id) ON DELETE SET NULL,
    name text NOT NULL,
    site_slug text NOT NULL,
    description text,
    status text NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft','published','suspended','archived')),
    default_locale text NOT NULL DEFAULT 'en',
    theme jsonb NOT NULL DEFAULT '{}'::jsonb,
    settings jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (length(trim(name)) > 0),
    CHECK (site_slug ~ '^[a-z0-9][a-z0-9-]{0,62}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS web_service_sites_owner_slug_uq
    ON public.web_service_sites (
        product_code,
        owner_type,
        COALESCE(owner_resource_id, institution_id, owner_user_id),
        site_slug
    );

CREATE INDEX IF NOT EXISTS web_service_sites_owner_idx
    ON public.web_service_sites(owner_user_id, product_code);

CREATE INDEX IF NOT EXISTS web_service_sites_institution_idx
    ON public.web_service_sites(institution_id)
    WHERE institution_id IS NOT NULL;


CREATE TABLE IF NOT EXISTS public.web_service_pages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    site_id uuid NOT NULL REFERENCES public.web_service_sites(id) ON DELETE CASCADE,
    owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES public.institutions(id) ON DELETE CASCADE,
    parent_page_id uuid REFERENCES public.web_service_pages(id) ON DELETE SET NULL,
    title text NOT NULL,
    slug text NOT NULL,
    page_type text NOT NULL DEFAULT 'standard'
        CHECK (page_type IN (
            'home','standard','landing','admissions',
            'contact','blog','legal','other'
        )),
    status text NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft','review','published','archived')),
    seo_title text,
    seo_description text,
    canonical_url text,
    sort_order integer NOT NULL DEFAULT 0,
    current_revision_id uuid,
    published_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (length(trim(title)) > 0),
    CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,126}$'),
    UNIQUE (site_id, slug)
);

CREATE INDEX IF NOT EXISTS web_service_pages_site_status_idx
    ON public.web_service_pages(site_id, status, sort_order);


CREATE TABLE IF NOT EXISTS public.web_service_page_revisions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    page_id uuid NOT NULL REFERENCES public.web_service_pages(id) ON DELETE CASCADE,
    owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES public.institutions(id) ON DELETE CASCADE,
    revision_number integer NOT NULL CHECK (revision_number > 0),
    content jsonb NOT NULL DEFAULT '{}'::jsonb,
    change_summary text,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (page_id, revision_number)
);

ALTER TABLE public.web_service_pages
    DROP CONSTRAINT IF EXISTS web_service_pages_current_revision_fk;

ALTER TABLE public.web_service_pages
    ADD CONSTRAINT web_service_pages_current_revision_fk
    FOREIGN KEY (current_revision_id)
    REFERENCES public.web_service_page_revisions(id)
    ON DELETE SET NULL;


CREATE TABLE IF NOT EXISTS public.web_service_assets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES public.institutions(id) ON DELETE CASCADE,
    site_id uuid REFERENCES public.web_service_sites(id) ON DELETE CASCADE,
    storage_bucket text NOT NULL DEFAULT 'web-service-assets',
    storage_path text NOT NULL,
    file_name text NOT NULL,
    content_type text NOT NULL,
    size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
    checksum_sha256 text,
    visibility text NOT NULL DEFAULT 'private'
        CHECK (visibility IN ('private','public')),
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (storage_bucket, storage_path),
    CHECK (length(trim(file_name)) > 0)
);


CREATE TABLE IF NOT EXISTS public.web_service_publications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    site_id uuid NOT NULL REFERENCES public.web_service_sites(id) ON DELETE CASCADE,
    owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES public.institutions(id) ON DELETE CASCADE,
    publication_number bigint GENERATED ALWAYS AS IDENTITY,
    status text NOT NULL DEFAULT 'queued'
        CHECK (status IN (
            'queued','running','published','failed','rolled_back'
        )),
    requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    published_revision_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
    error_code text,
    error_message text,
    started_at timestamptz,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (site_id, publication_number)
);


-- Billing systems can synchronize entitlement decisions into this table
-- without coupling Web Services to an unverified billing schema.
CREATE TABLE IF NOT EXISTS public.web_service_product_entitlements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    institution_id uuid REFERENCES public.institutions(id) ON DELETE CASCADE,
    product_code text NOT NULL,
    entitlement_code text NOT NULL,
    status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('active','suspended','expired','revoked')),
    source_product text NOT NULL,
    source_record_id uuid,
    valid_from timestamptz NOT NULL DEFAULT now(),
    valid_until timestamptz,
    limits jsonb NOT NULL DEFAULT '{}'::jsonb,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (valid_until IS NULL OR valid_until > valid_from),
    UNIQUE (owner_user_id, product_code, entitlement_code, source_product)
);

CREATE INDEX IF NOT EXISTS web_service_entitlements_lookup_idx
    ON public.web_service_product_entitlements(
        owner_user_id, product_code, status, valid_until
    );


-- Reuse ACADENCE's established institution access helper.
CREATE OR REPLACE FUNCTION public.web_services_can_access_tenant(
    target_owner_user_id uuid,
    target_institution_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $function$
    SELECT
        (
            auth.uid() IS NOT NULL
            AND target_owner_user_id = auth.uid()
        )
        OR
        (
            auth.uid() IS NOT NULL
            AND target_institution_id IS NOT NULL
            AND public.user_has_institution_access(target_institution_id)
        );
$function$;

-- Prevent records from linking to another tenant's resources.
CREATE OR REPLACE FUNCTION public.web_service_validate_tenant_links()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $function$
DECLARE
    parent_owner uuid;
    parent_institution uuid;
    parent_site uuid;
BEGIN
    IF TG_TABLE_NAME = 'web_service_sites' AND NEW.domain_id IS NOT NULL THEN
        SELECT owner_user_id, institution_id
        INTO parent_owner, parent_institution
        FROM public.web_service_domains
        WHERE id = NEW.domain_id;

        IF NOT FOUND
           OR parent_owner IS DISTINCT FROM NEW.owner_user_id
           OR parent_institution IS DISTINCT FROM NEW.institution_id THEN
            RAISE EXCEPTION 'Site domain must belong to the same tenant';
        END IF;

    ELSIF TG_TABLE_NAME = 'web_service_pages' THEN
        SELECT owner_user_id, institution_id
        INTO parent_owner, parent_institution
        FROM public.web_service_sites
        WHERE id = NEW.site_id;

        IF NOT FOUND
           OR parent_owner IS DISTINCT FROM NEW.owner_user_id
           OR parent_institution IS DISTINCT FROM NEW.institution_id THEN
            RAISE EXCEPTION 'Page site must belong to the same tenant';
        END IF;

        IF NEW.parent_page_id IS NOT NULL AND NOT EXISTS (
            SELECT 1
            FROM public.web_service_pages p
            WHERE p.id = NEW.parent_page_id
              AND p.site_id = NEW.site_id
        ) THEN
            RAISE EXCEPTION 'Parent page must belong to the same site';
        END IF;

    ELSIF TG_TABLE_NAME = 'web_service_page_revisions' THEN
        SELECT owner_user_id, institution_id
        INTO parent_owner, parent_institution
        FROM public.web_service_pages
        WHERE id = NEW.page_id;

        IF NOT FOUND
           OR parent_owner IS DISTINCT FROM NEW.owner_user_id
           OR parent_institution IS DISTINCT FROM NEW.institution_id THEN
            RAISE EXCEPTION 'Revision page must belong to the same tenant';
        END IF;

    ELSIF TG_TABLE_NAME = 'web_service_assets' AND NEW.site_id IS NOT NULL THEN
        SELECT owner_user_id, institution_id
        INTO parent_owner, parent_institution
        FROM public.web_service_sites
        WHERE id = NEW.site_id;

        IF NOT FOUND
           OR parent_owner IS DISTINCT FROM NEW.owner_user_id
           OR parent_institution IS DISTINCT FROM NEW.institution_id THEN
            RAISE EXCEPTION 'Asset site must belong to the same tenant';
        END IF;

    ELSIF TG_TABLE_NAME = 'web_service_publications' THEN
        SELECT owner_user_id, institution_id
        INTO parent_owner, parent_institution
        FROM public.web_service_sites
        WHERE id = NEW.site_id;

        IF NOT FOUND
           OR parent_owner IS DISTINCT FROM NEW.owner_user_id
           OR parent_institution IS DISTINCT FROM NEW.institution_id THEN
            RAISE EXCEPTION 'Publication site must belong to the same tenant';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

CREATE TRIGGER web_service_sites_validate_tenant
BEFORE INSERT OR UPDATE ON public.web_service_sites
FOR EACH ROW
EXECUTE FUNCTION public.web_service_validate_tenant_links();

CREATE TRIGGER web_service_pages_validate_tenant
BEFORE INSERT OR UPDATE ON public.web_service_pages
FOR EACH ROW
EXECUTE FUNCTION public.web_service_validate_tenant_links();

CREATE TRIGGER web_service_revisions_validate_tenant
BEFORE INSERT OR UPDATE ON public.web_service_page_revisions
FOR EACH ROW
EXECUTE FUNCTION public.web_service_validate_tenant_links();

CREATE TRIGGER web_service_assets_validate_tenant
BEFORE INSERT OR UPDATE ON public.web_service_assets
FOR EACH ROW
EXECUTE FUNCTION public.web_service_validate_tenant_links();

CREATE TRIGGER web_service_publications_validate_tenant
BEFORE INSERT OR UPDATE ON public.web_service_publications
FOR EACH ROW
EXECUTE FUNCTION public.web_service_validate_tenant_links();


-- Enable tenant isolation.
ALTER TABLE public.web_service_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_service_sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_service_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_service_page_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_service_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_service_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_service_product_entitlements ENABLE ROW LEVEL SECURITY;

CREATE POLICY web_service_domains_tenant_access
    ON public.web_service_domains FOR ALL TO authenticated
    USING (public.web_services_can_access_tenant(owner_user_id, institution_id))
    WITH CHECK (public.web_services_can_access_tenant(owner_user_id, institution_id));

CREATE POLICY web_service_sites_tenant_access
    ON public.web_service_sites FOR ALL TO authenticated
    USING (public.web_services_can_access_tenant(owner_user_id, institution_id))
    WITH CHECK (public.web_services_can_access_tenant(owner_user_id, institution_id));

CREATE POLICY web_service_pages_tenant_access
    ON public.web_service_pages FOR ALL TO authenticated
    USING (public.web_services_can_access_tenant(owner_user_id, institution_id))
    WITH CHECK (public.web_services_can_access_tenant(owner_user_id, institution_id));

CREATE POLICY web_service_revisions_tenant_access
    ON public.web_service_page_revisions FOR ALL TO authenticated
    USING (public.web_services_can_access_tenant(owner_user_id, institution_id))
    WITH CHECK (public.web_services_can_access_tenant(owner_user_id, institution_id));

CREATE POLICY web_service_assets_tenant_access
    ON public.web_service_assets FOR ALL TO authenticated
    USING (public.web_services_can_access_tenant(owner_user_id, institution_id))
    WITH CHECK (public.web_services_can_access_tenant(owner_user_id, institution_id));

CREATE POLICY web_service_publications_tenant_access
    ON public.web_service_publications FOR ALL TO authenticated
    USING (public.web_services_can_access_tenant(owner_user_id, institution_id))
    WITH CHECK (public.web_services_can_access_tenant(owner_user_id, institution_id));

CREATE POLICY web_service_entitlements_tenant_read
    ON public.web_service_product_entitlements FOR SELECT TO authenticated
    USING (public.web_services_can_access_tenant(owner_user_id, institution_id));


-- Least-privilege grants.
REVOKE ALL ON public.web_service_domains,
    public.web_service_sites,
    public.web_service_pages,
    public.web_service_page_revisions,
    public.web_service_assets,
    public.web_service_publications,
    public.web_service_product_entitlements
FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.web_service_domains,
    public.web_service_sites,
    public.web_service_pages,
    public.web_service_page_revisions,
    public.web_service_assets,
    public.web_service_publications
TO authenticated;

GRANT SELECT ON public.web_service_product_entitlements TO authenticated;

REVOKE ALL ON FUNCTION public.web_services_can_access_tenant(uuid, uuid)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.web_services_can_access_tenant(uuid, uuid)
TO authenticated;


-- Maintain updated_at on mutable tables.
DO $triggers$
DECLARE
    target_table text;
BEGIN
    FOREACH target_table IN ARRAY ARRAY[
        'web_service_domains',
        'web_service_sites',
        'web_service_pages',
        'web_service_assets',
        'web_service_product_entitlements'
    ]
    LOOP
        EXECUTE format(
            'DROP TRIGGER IF EXISTS %I_set_updated_at ON public.%I',
            target_table, target_table
        );

        EXECUTE format(
            'CREATE TRIGGER %I_set_updated_at
             BEFORE UPDATE ON public.%I
             FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
            target_table, target_table
        );
    END LOOP;
END;
$triggers$;

COMMIT;