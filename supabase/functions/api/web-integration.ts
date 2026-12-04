import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// ============================================================
// ARQLIQUE WEB INTEGRATION
// Universal Website Management Backend
//
// Website provisioning:
// - Transactional website + subdomain creation
// - Database-generated three-digit identifiers
// - Existing *.arqlique.com wildcard
// - Immediate subdomain allocation
//
// Security:
// - Authenticated Supabase JWT
// - Existing RLS policies remain authoritative
// - No service-role access
//
// Publication:
// - Immutable publication snapshots
// - Explicit user confirmation
// - DNS/TLS readiness validation
// - No false claim of successful deployment
// ============================================================

type WebIntegrationContext = {
  req: Request;
  user: {
    id: string;
    email?: string;
  };
};

type JsonObject = Record<string, unknown>;

type DatabaseClient = ReturnType<typeof createUserClient>;

const BASE_PATH = "/api/v1/web-integration";
const DOMAIN_SUFFIX = ".arqlique.com";

const PRODUCT_CODES = new Set([
  "web_integration",
  "academics",
  "learn",
  "assess",
  "verify",
  "trivia",
  "studio",
  "nest",
  "tehra",
  "arcade",
  "web_services",
]);

const OWNER_TYPES = new Set([
  "user",
  "institution",
  "studio_workspace",
  "assess_body",
  "nest_institution",
  "other",
]);

const PAGE_TYPES = new Set([
  "home",
  "standard",
  "landing",
  "admissions",
  "contact",
  "blog",
  "legal",
  "other",
]);

const DOMAIN_LIFECYCLE_STATUSES = new Set([
  "active",
  "suspended",
  "detached",
]);

const MAX_CONTENT_SIZE = 1024 * 1024;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ============================================================
// RESPONSE HELPERS
// ============================================================

function response(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function success(data: unknown, status = 200): Response {
  return response({ success: true, data }, status);
}

function failure(
  message: string,
  status = 400,
  details?: unknown,
): Response {
  return response({
    success: false,
    error: message,
    ...(details !== undefined ? { details } : {}),
  }, status);
}

// ============================================================
// VALIDATION
// ============================================================

function isObject(value: unknown): value is JsonObject {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    UUID_PATTERN.test(value);
}

function cleanString(
  value: unknown,
  maxLength = 200,
): string | null {
  if (typeof value !== "string") return null;

  const cleaned = value.trim();

  if (!cleaned || cleaned.length > maxLength) {
    return null;
  }

  return cleaned;
}

function optionalString(
  value: unknown,
  maxLength = 2000,
): string | null {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value !== "string") return null;

  const cleaned = value.trim();

  return cleaned.length <= maxLength
    ? cleaned
    : null;
}

function isAllowedValue(
  value: unknown,
  allowed: Set<string>,
): value is string {
  return typeof value === "string" &&
    allowed.has(value);
}

function normalizePath(pathname: string): string {
  let path = pathname.replace(
    /^\/functions\/v1\/api/,
    "",
  );

  if (!path.startsWith("/")) {
    path = `/${path}`;
  }

  return path.replace(/\/+$/, "") || "/";
}

function normalizeSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function getErrorMessage(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error
  ) {
    return String(
      (error as { message: unknown }).message,
    );
  }

  return "An unexpected database error occurred.";
}

function getDatabaseStatus(error: unknown): number {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error
  ) {
    const code = String(
      (error as { code: unknown }).code,
    );

    if (code === "23505") return 409;

    if (
      code === "23503" ||
      code === "23514" ||
      code === "22P02" ||
      code === "22023"
    ) {
      return 400;
    }

    if (code === "42501") return 403;
  }

  return 500;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    String((error as { code: unknown }).code) ===
      "23505"
  );
}

async function readJson(
  req: Request,
): Promise<JsonObject | null> {
  try {
    const contentType =
      req.headers.get("content-type") || "";

    if (!contentType.includes("application/json")) {
      return null;
    }

    const text = await req.text();

    if (!text || text.length > MAX_CONTENT_SIZE) {
      return null;
    }

    const parsed: unknown = JSON.parse(text);

    return isObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function validateCanonicalUrl(value: string): boolean {
  try {
    const parsed = new URL(value);

    return (
      parsed.protocol === "https:" ||
      parsed.protocol === "http:"
    );
  } catch {
    return false;
  }
}

function isArqliqueHostname(value: unknown): value is string {
  if (typeof value !== "string") return false;

  const hostname = value.toLowerCase();

  return (
    hostname.endsWith(DOMAIN_SUFFIX) &&
    hostname.length > DOMAIN_SUFFIX.length &&
    /^[a-z0-9]+\.arqlique\.com$/.test(hostname)
  );
}

// ============================================================
// AUTHENTICATED SUPABASE CLIENT
// ============================================================

function createUserClient(req: Request) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");

  const authorization =
    req.headers.get("Authorization");

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      "Supabase environment configuration is missing.",
    );
  }

  if (!authorization?.startsWith("Bearer ")) {
    throw new Error(
      "A valid Bearer authorization token is required.",
    );
  }

  return createClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      global: {
        headers: { Authorization: authorization },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );
}

// ============================================================
// OWNERSHIP HELPERS
// RLS remains the authorization authority.
// ============================================================

async function getOwnedSite(
  db: DatabaseClient,
  siteId: string,
) {
  if (!isUuid(siteId)) {
    return {
      data: null,
      error: failure("Invalid website ID."),
    };
  }

  const { data, error } = await db
    .from("web_service_sites")
    .select(`
      *,
      domain:web_service_domains(
        id,
        domain_name,
        domain_type,
        verification_status,
        dns_status,
        tls_status,
        lifecycle_status
      )
    `)
    .eq("id", siteId)
    .maybeSingle();

  if (error) {
    return {
      data: null,
      error: failure(
        "Unable to retrieve website.",
        getDatabaseStatus(error),
      ),
    };
  }

  if (!data) {
    return {
      data: null,
      error: failure(
        "Website not found or access denied.",
        404,
      ),
    };
  }

  return { data, error: null };
}

async function getOwnedDomain(
  db: DatabaseClient,
  domainId: string,
) {
  if (!isUuid(domainId)) {
    return {
      data: null,
      error: failure("Invalid subdomain ID."),
    };
  }

  const { data, error } = await db
    .from("web_service_domains")
    .select("*")
    .eq("id", domainId)
    .maybeSingle();

  if (error) {
    return {
      data: null,
      error: failure(
        "Unable to retrieve subdomain.",
        getDatabaseStatus(error),
      ),
    };
  }

  if (!data) {
    return {
      data: null,
      error: failure(
        "Subdomain not found or access denied.",
        404,
      ),
    };
  }

  return { data, error: null };
}

async function getOwnedPage(
  db: DatabaseClient,
  pageId: string,
) {
  if (!isUuid(pageId)) {
    return {
      data: null,
      error: failure("Invalid page ID."),
    };
  }

  const { data, error } = await db
    .from("web_service_pages")
    .select("*")
    .eq("id", pageId)
    .maybeSingle();

  if (error) {
    return {
      data: null,
      error: failure(
        "Unable to retrieve page.",
        getDatabaseStatus(error),
      ),
    };
  }

  if (!data) {
    return {
      data: null,
      error: failure(
        "Page not found or access denied.",
        404,
      ),
    };
  }

  return { data, error: null };
}

// ============================================================
// SUBDOMAIN MANAGEMENT
// ============================================================

async function listDomains(db: DatabaseClient) {
  const { data, error } = await db
    .from("web_service_domains")
    .select("*")
    .eq("domain_type", "subdomain")
    .order("created_at", { ascending: false });

  if (error) {
    return failure(
      "Unable to load ARQLIQUE subdomains.",
      getDatabaseStatus(error),
    );
  }

  return success(data || []);
}

async function createDomain(
  db: DatabaseClient,
  userId: string,
  body: JsonObject,
) {
  if (
    body.domain_type !== undefined &&
    body.domain_type !== "subdomain"
  ) {
    return failure(
      "Web Integration only supports generated ARQLIQUE subdomains.",
      403,
    );
  }

  const productCode =
    body.product_code ?? "web_integration";

  const ownerType = body.owner_type ?? "user";

  if (!isAllowedValue(productCode, PRODUCT_CODES)) {
    return failure("Unsupported product code.");
  }

  if (!isAllowedValue(ownerType, OWNER_TYPES)) {
    return failure("Unsupported website owner type.");
  }

  const base = cleanString(body.subdomain_base, 45);

  if (!base) {
    return failure(
      "A valid website subdomain name is required.",
    );
  }

  const institutionId =
    body.institution_id ?? null;

  const ownerResourceId =
    body.owner_resource_id ?? null;

  if (
    institutionId !== null &&
    !isUuid(institutionId)
  ) {
    return failure("Invalid institution ID.");
  }

  if (
    ownerResourceId !== null &&
    !isUuid(ownerResourceId)
  ) {
    return failure("Invalid owner resource ID.");
  }

  const metadata = isObject(body.metadata)
    ? body.metadata
    : {};

  const { data, error } = await db
    .from("web_service_domains")
    .insert({
      owner_user_id: userId,
      institution_id: institutionId,
      product_code: productCode,
      owner_type: ownerType,
      owner_resource_id: ownerResourceId,
      domain_type: "subdomain",
      subdomain_base: base,
      lifecycle_status: "active",
      metadata,
    })
    .select("*")
    .single();

  if (error) {
    return failure(
      "Unable to allocate the ARQLIQUE subdomain.",
      getDatabaseStatus(error),
    );
  }

  if (!isArqliqueHostname(data.domain_name)) {
    return failure(
      "The generated hostname does not match the configured ARQLIQUE wildcard.",
      500,
    );
  }

  return success(
    {
      ...data,
      hostname: data.domain_name,
      website_url: `https://${data.domain_name}`,
      provisioning_status: "allocated",
      dns_provisioning_status: data.dns_status,
      tls_provisioning_status: data.tls_status,
    },
    201,
  );
}

async function updateDomain(
  db: DatabaseClient,
  domainId: string,
  body: JsonObject,
) {
  const owned = await getOwnedDomain(db, domainId);

  if (owned.error) return owned.error;

  const domain = owned.data!;

  if (domain.domain_type !== "subdomain") {
    return failure(
      "Only generated ARQLIQUE subdomains are supported.",
      403,
    );
  }

  const updates: JsonObject = {};

  if (typeof body.is_primary === "boolean") {
    updates.is_primary = body.is_primary;
  }

  if (isObject(body.metadata)) {
    updates.metadata = body.metadata;
  }

  if (body.lifecycle_status !== undefined) {
    if (
      !isAllowedValue(
        body.lifecycle_status,
        DOMAIN_LIFECYCLE_STATUSES,
      )
    ) {
      return failure("Invalid subdomain lifecycle status.");
    }

    updates.lifecycle_status = body.lifecycle_status;
  }

  const protectedFields = [
    "domain_name",
    "domain_type",
    "subdomain_base",
    "subdomain_suffix",
    "verification_status",
    "verification_method",
    "verification_token_hash",
    "verified_at",
    "dns_status",
    "tls_status",
  ];

  if (
    protectedFields.some(
      (field) => body[field] !== undefined,
    )
  ) {
    return failure(
      "Subdomain identity, verification, DNS and TLS settings cannot be changed directly.",
      403,
    );
  }

  if (!Object.keys(updates).length) {
    return failure("No valid subdomain changes supplied.");
  }

  const { data, error } = await db
    .from("web_service_domains")
    .update(updates)
    .eq("id", domainId)
    .select("*")
    .single();

  if (error) {
    return failure(
      "Unable to update subdomain.",
      getDatabaseStatus(error),
    );
  }

  return success(data);
}

async function deleteDomain(
  db: DatabaseClient,
  domainId: string,
) {
  const owned = await getOwnedDomain(db, domainId);

  if (owned.error) return owned.error;

  const { data: linkedSites, error: siteError } =
    await db
      .from("web_service_sites")
      .select("id")
      .eq("domain_id", domainId)
      .limit(1);

  if (siteError) {
    return failure(
      "Unable to check subdomain dependencies.",
      getDatabaseStatus(siteError),
    );
  }

  if (linkedSites?.length) {
    return failure(
      "This subdomain is connected to a website. Disconnect it before deleting it.",
      409,
    );
  }

  const { error } = await db
    .from("web_service_domains")
    .delete()
    .eq("id", domainId);

  if (error) {
    return failure(
      "Unable to delete subdomain.",
      getDatabaseStatus(error),
    );
  }

  return success({
    id: domainId,
    deleted: true,
  });
}

// ============================================================
// WEBSITE MANAGEMENT
// ============================================================

async function listSites(
  db: DatabaseClient,
  url: URL,
) {
  let query = db
    .from("web_service_sites")
    .select(`
      *,
      domain:web_service_domains(
        id,
        domain_name,
        domain_type,
        verification_status,
        dns_status,
        tls_status,
        lifecycle_status
      )
    `);

  const productCode =
    url.searchParams.get("product_code");

  if (productCode) {
    if (!PRODUCT_CODES.has(productCode)) {
      return failure("Invalid product code.");
    }

    query = query.eq("product_code", productCode);
  }

  const ownerType = url.searchParams.get("owner_type");

  if (ownerType) {
    if (!OWNER_TYPES.has(ownerType)) {
      return failure("Invalid owner type.");
    }

    query = query.eq("owner_type", ownerType);
  }

  const institutionId =
    url.searchParams.get("institution_id");

  if (institutionId) {
    if (!isUuid(institutionId)) {
      return failure("Invalid institution ID.");
    }

    query = query.eq("institution_id", institutionId);
  }

  const { data, error } = await query
    .order("created_at", { ascending: false });

  if (error) {
    return failure(
      "Unable to load websites.",
      getDatabaseStatus(error),
    );
  }

  return success(data || []);
}

// ============================================================
// TRANSACTIONAL WEBSITE PROVISIONING
//
// Required database function:
// public.provision_web_integration_site(...)
//
// The RPC must:
// 1. Use the authenticated user's auth.uid().
// 2. Validate ownership and tenant authorization.
// 3. Insert the domain.
// 4. Allow the domain trigger to generate its hostname.
// 5. Insert the website associated with that domain.
// 6. Return both records.
// 7. Execute within one database transaction.
//
// Do not replace this with two independent API inserts.
// ============================================================

async function createSite(
  db: DatabaseClient,
  body: JsonObject,
) {
  const name = cleanString(body.name, 150);
  const rawSlug = cleanString(body.site_slug, 100);

  if (!name || !rawSlug) {
    return failure(
      "Website name and website slug are required.",
    );
  }

  const siteSlug = normalizeSlug(rawSlug);

  if (!siteSlug) {
    return failure("Invalid website slug.");
  }

  const productCode =
    body.product_code ?? "web_integration";

  const ownerType = body.owner_type ?? "user";

  if (!isAllowedValue(productCode, PRODUCT_CODES)) {
    return failure("Unsupported product code.");
  }

  if (!isAllowedValue(ownerType, OWNER_TYPES)) {
    return failure("Unsupported website owner type.");
  }

  const institutionId =
    body.institution_id ?? null;

  const ownerResourceId =
    body.owner_resource_id ?? null;

  if (
    institutionId !== null &&
    !isUuid(institutionId)
  ) {
    return failure("Invalid institution ID.");
  }

  if (
    ownerResourceId !== null &&
    !isUuid(ownerResourceId)
  ) {
    return failure("Invalid owner resource ID.");
  }

  // A new website receives a generated subdomain.
  // A supplied existing domain is not accepted here:
  // association and cross-ownership validation belong
  // in the transactional provisioning function.

  if (body.domain_id !== undefined) {
    return failure(
      "New websites receive their own subdomain automatically. Existing subdomain reassignment must use the dedicated association workflow.",
      400,
    );
  }

  const description = optionalString(
    body.description,
    2000,
  );

  if (
    body.description !== undefined &&
    description === null
  ) {
    return failure("Invalid website description.");
  }

  const theme = isObject(body.theme)
    ? body.theme
    : {};

  const settings = isObject(body.settings)
    ? body.settings
    : {};

  const defaultLocale = cleanString(
    body.default_locale ?? "en",
    20,
  );

  if (!defaultLocale) {
    return failure("Invalid default locale.");
  }

  const requestedBase = cleanString(
    body.subdomain_base ?? siteSlug,
    45,
  );

  if (!requestedBase) {
    return failure("Invalid subdomain base.");
  }

  const { data, error } = await db.rpc(
    "provision_web_integration_site",
    {
      p_name: name,
      p_site_slug: siteSlug,
      p_product_code: productCode,
      p_owner_type: ownerType,
      p_institution_id: institutionId,
      p_owner_resource_id: ownerResourceId,
      p_description: description,
      p_theme: theme,
      p_settings: settings,
      p_default_locale: defaultLocale,
      p_subdomain_base: requestedBase,
    },
  );

  if (error) {
    return failure(
      "Unable to create and provision the website.",
      getDatabaseStatus(error),
    );
  }

  if (!isObject(data)) {
    return failure(
      "The provisioning service returned an invalid response.",
      500,
    );
  }

  const site = isObject(data.site)
    ? data.site
    : null;

  const domain = isObject(data.domain)
    ? data.domain
    : null;

  if (!site || !domain) {
    return failure(
      "The provisioning service did not return both the website and its subdomain.",
      500,
    );
  }

  if (!isArqliqueHostname(domain.domain_name)) {
    return failure(
      "The provisioned hostname does not match the ARQLIQUE wildcard.",
      500,
    );
  }

  return success(
    {
      site,
      domain,
      hostname: domain.domain_name,
      website_url: `https://${domain.domain_name}`,
      provisioning_status: "allocated",
      lifecycle_status: domain.lifecycle_status,
      dns_status: domain.dns_status,
      tls_status: domain.tls_status,
      publication_status: "draft",
      message:
        "Your website and ARQLIQUE subdomain have been allocated.",
    },
    201,
  );
}

async function updateSite(
  db: DatabaseClient,
  siteId: string,
  body: JsonObject,
) {
  const owned = await getOwnedSite(db, siteId);

  if (owned.error) return owned.error;

  const updates: JsonObject = {};

  if (body.name !== undefined) {
    const name = cleanString(body.name, 150);

    if (!name) return failure("Invalid website name.");

    updates.name = name;
  }

  if (body.description !== undefined) {
    const description = optionalString(
      body.description,
      2000,
    );

    if (description === null) {
      return failure("Invalid website description.");
    }

    updates.description = description;
  }

  if (body.site_slug !== undefined) {
    const rawSlug = cleanString(body.site_slug, 100);

    if (!rawSlug) return failure("Invalid website slug.");

    const slug = normalizeSlug(rawSlug);

    if (!slug) return failure("Invalid website slug.");

    updates.site_slug = slug;
  }

  if (body.domain_id !== undefined) {
    if (body.domain_id === null) {
      updates.domain_id = null;
    } else {
      if (!isUuid(body.domain_id)) {
        return failure("Invalid subdomain ID.");
      }

      const domain = await getOwnedDomain(
        db,
        body.domain_id,
      );

      if (domain.error) return domain.error;

      if (
        domain.data!.owner_user_id !==
        owned.data!.owner_user_id
      ) {
        return failure(
          "The subdomain and website must have the same owner.",
          403,
        );
      }

      if (
        domain.data!.institution_id &&
        owned.data!.institution_id &&
        domain.data!.institution_id !==
          owned.data!.institution_id
      ) {
        return failure(
          "The subdomain belongs to a different institution.",
          403,
        );
      }

      updates.domain_id = body.domain_id;
    }
  }

  if (body.theme !== undefined) {
    if (!isObject(body.theme)) {
      return failure("Website theme must be an object.");
    }

    updates.theme = body.theme;
  }

  if (body.settings !== undefined) {
    if (!isObject(body.settings)) {
      return failure("Website settings must be an object.");
    }

    updates.settings = body.settings;
  }

  if (body.default_locale !== undefined) {
    const locale = cleanString(body.default_locale, 20);

    if (!locale) return failure("Invalid default locale.");

    updates.default_locale = locale;
  }

  const protectedFields = [
    "status",
    "owner_user_id",
    "institution_id",
    "owner_type",
    "product_code",
    "owner_resource_id",
  ];

  if (
    protectedFields.some(
      (field) => body[field] !== undefined,
    )
  ) {
    return failure(
      "Website ownership, tenant identity and publication status cannot be changed through this endpoint.",
      403,
    );
  }

  if (!Object.keys(updates).length) {
    return failure("No valid website changes supplied.");
  }

  const { data, error } = await db
    .from("web_service_sites")
    .update(updates)
    .eq("id", siteId)
    .select("*")
    .single();

  if (error) {
    return failure(
      "Unable to update website.",
      getDatabaseStatus(error),
    );
  }

  return success(data);
}

async function deleteSite(
  db: DatabaseClient,
  siteId: string,
) {
  const owned = await getOwnedSite(db, siteId);

  if (owned.error) return owned.error;

  const { error } = await db
    .from("web_service_sites")
    .delete()
    .eq("id", siteId);

  if (error) {
    return failure(
      "Unable to delete website.",
      getDatabaseStatus(error),
    );
  }

  return success({ id: siteId, deleted: true });
}

// ============================================================
// PAGE MANAGEMENT
// ============================================================

async function listPages(
  db: DatabaseClient,
  siteId: string,
) {
  if (!isUuid(siteId)) {
    return failure("A valid site_id is required.");
  }

  const owned = await getOwnedSite(db, siteId);

  if (owned.error) return owned.error;

  const { data, error } = await db
    .from("web_service_pages")
    .select("*")
    .eq("site_id", siteId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    return failure(
      "Unable to load website pages.",
      getDatabaseStatus(error),
    );
  }

  return success(data || []);
}

async function createPage(
  db: DatabaseClient,
  userId: string,
  body: JsonObject,
) {
  const siteId = body.site_id;

  if (!isUuid(siteId)) {
    return failure("A valid site_id is required.");
  }

  const owned = await getOwnedSite(db, siteId);

  if (owned.error) return owned.error;

  const title = cleanString(body.title, 150);
  const rawSlug = cleanString(body.slug, 120);

  if (!title || !rawSlug) {
    return failure(
      "Page title and page slug are required.",
    );
  }

  const slug = normalizeSlug(rawSlug);

  if (!slug) return failure("Invalid page slug.");

  const pageType = body.page_type ?? "standard";

  if (!isAllowedValue(pageType, PAGE_TYPES)) {
    return failure("Unsupported page type.");
  }

  const parentPageId =
    body.parent_page_id ?? null;

  if (parentPageId !== null) {
    if (!isUuid(parentPageId)) {
      return failure("Invalid parent page ID.");
    }

    const parent = await getOwnedPage(db, parentPageId);

    if (parent.error) return parent.error;

    if (parent.data!.site_id !== siteId) {
      return failure(
        "The parent page must belong to the same website.",
      );
    }
  }

  const sortOrder =
    typeof body.sort_order === "number" &&
    Number.isInteger(body.sort_order)
      ? body.sort_order
      : 0;

  const seoTitle = optionalString(body.seo_title, 200);
  const seoDescription = optionalString(
    body.seo_description,
    500,
  );

  if (
    body.seo_title !== undefined &&
    seoTitle === null
  ) {
    return failure("Invalid SEO title.");
  }

  if (
    body.seo_description !== undefined &&
    seoDescription === null
  ) {
    return failure("Invalid SEO description.");
  }

  const canonicalUrl = optionalString(
    body.canonical_url,
    1000,
  );

  if (
    body.canonical_url !== undefined &&
    canonicalUrl === null
  ) {
    return failure("Invalid canonical URL.");
  }

  if (
    canonicalUrl &&
    !validateCanonicalUrl(canonicalUrl)
  ) {
    return failure("Invalid canonical URL.");
  }

  const { data, error } = await db
    .from("web_service_pages")
    .insert({
      site_id: siteId,
      owner_user_id: userId,
      institution_id: owned.data!.institution_id,
      parent_page_id: parentPageId,
      title,
      slug,
      page_type: pageType,
      status: "draft",
      seo_title: seoTitle,
      seo_description: seoDescription,
      canonical_url: canonicalUrl,
      sort_order: sortOrder,
    })
    .select("*")
    .single();

  if (error) {
    return failure(
      "Unable to create page.",
      getDatabaseStatus(error),
    );
  }

  return success(data, 201);
}

async function updatePage(
  db: DatabaseClient,
  pageId: string,
  body: JsonObject,
) {
  const owned = await getOwnedPage(db, pageId);

  if (owned.error) return owned.error;

  const page = owned.data!;
  const updates: JsonObject = {};

  if (body.title !== undefined) {
    const title = cleanString(body.title, 150);

    if (!title) return failure("Invalid page title.");

    updates.title = title;
  }

  if (body.slug !== undefined) {
    const rawSlug = cleanString(body.slug, 120);

    if (!rawSlug) return failure("Invalid page slug.");

    const slug = normalizeSlug(rawSlug);

    if (!slug) return failure("Invalid page slug.");

    updates.slug = slug;
  }

  if (body.page_type !== undefined) {
    if (!isAllowedValue(body.page_type, PAGE_TYPES)) {
      return failure("Invalid page type.");
    }

    updates.page_type = body.page_type;
  }

  if (body.parent_page_id !== undefined) {
    if (body.parent_page_id === null) {
      updates.parent_page_id = null;
    } else {
      if (!isUuid(body.parent_page_id)) {
        return failure("Invalid parent page ID.");
      }

      if (body.parent_page_id === pageId) {
        return failure(
          "A page cannot be its own parent.",
        );
      }

      const parent = await getOwnedPage(
        db,
        body.parent_page_id,
      );

      if (parent.error) return parent.error;

      if (parent.data!.site_id !== page.site_id) {
        return failure(
          "The parent page must belong to the same website.",
        );
      }

      updates.parent_page_id = body.parent_page_id;
    }
  }

  if (body.sort_order !== undefined) {
    if (
      typeof body.sort_order !== "number" ||
      !Number.isInteger(body.sort_order)
    ) {
      return failure("Invalid page sort order.");
    }

    updates.sort_order = body.sort_order;
  }

  if (body.seo_title !== undefined) {
    const value = optionalString(body.seo_title, 200);

    if (value === null) return failure("Invalid SEO title.");

    updates.seo_title = value || null;
  }

  if (body.seo_description !== undefined) {
    const value = optionalString(
      body.seo_description,
      500,
    );

    if (value === null) {
      return failure("Invalid SEO description.");
    }

    updates.seo_description = value || null;
  }

  if (body.canonical_url !== undefined) {
    const value = optionalString(
      body.canonical_url,
      1000,
    );

    if (value === null) {
      return failure("Invalid canonical URL.");
    }

    if (value && !validateCanonicalUrl(value)) {
      return failure("Invalid canonical URL.");
    }

    updates.canonical_url = value || null;
  }

  const protectedFields = [
    "status",
    "owner_user_id",
    "institution_id",
    "site_id",
    "current_revision_id",
    "published_at",
  ];

  if (
    protectedFields.some(
      (field) => body[field] !== undefined,
    )
  ) {
    return failure(
      "Page ownership, revision pointers and publication status cannot be changed directly.",
      403,
    );
  }

  if (!Object.keys(updates).length) {
    return failure("No valid page changes supplied.");
  }

  const { data, error } = await db
    .from("web_service_pages")
    .update(updates)
    .eq("id", pageId)
    .select("*")
    .single();

  if (error) {
    return failure(
      "Unable to update page.",
      getDatabaseStatus(error),
    );
  }

  return success(data);
}

async function deletePage(
  db: DatabaseClient,
  pageId: string,
) {
  const owned = await getOwnedPage(db, pageId);

  if (owned.error) return owned.error;

  const { error } = await db
    .from("web_service_pages")
    .delete()
    .eq("id", pageId);

  if (error) {
    return failure(
      "Unable to delete page.",
      getDatabaseStatus(error),
    );
  }

  return success({ id: pageId, deleted: true });
}

// ============================================================
// PAGE REVISIONS
// ============================================================

async function createRevision(
  db: DatabaseClient,
  userId: string,
  pageId: string,
  body: JsonObject,
) {
  const owned = await getOwnedPage(db, pageId);

  if (owned.error) return owned.error;

  const page = owned.data!;

  if (!isObject(body.content)) {
    return failure(
      "Page content must be a JSON object.",
    );
  }

  const contentSize = new TextEncoder().encode(
    JSON.stringify(body.content),
  ).length;

  if (contentSize > MAX_CONTENT_SIZE) {
    return failure(
      "Page content exceeds the maximum supported size.",
      413,
    );
  }

  const changeSummary = optionalString(
    body.change_summary,
    500,
  );

  if (
    body.change_summary !== undefined &&
    changeSummary === null
  ) {
    return failure("Invalid revision summary.");
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: latest, error: latestError } =
      await db
        .from("web_service_page_revisions")
        .select("revision_number")
        .eq("page_id", pageId)
        .order("revision_number", { ascending: false })
        .limit(1)
        .maybeSingle();

    if (latestError) {
      return failure(
        "Unable to retrieve page revision history.",
        getDatabaseStatus(latestError),
      );
    }

    const revisionNumber =
      (latest?.revision_number || 0) + 1;

    const { data: revision, error } = await db
      .from("web_service_page_revisions")
      .insert({
        page_id: pageId,
        owner_user_id: page.owner_user_id,
        institution_id: page.institution_id,
        revision_number: revisionNumber,
        content: body.content,
        change_summary: changeSummary,
        created_by: userId,
      })
      .select("*")
      .single();

    if (error) {
      if (isUniqueViolation(error) && attempt < 2) {
        continue;
      }

      return failure(
        "Unable to save page revision.",
        getDatabaseStatus(error),
      );
    }

    const { data: updatedPage, error: pageError } =
      await db
        .from("web_service_pages")
        .update({
          current_revision_id: revision.id,
        })
        .eq("id", pageId)
        .select("id,current_revision_id")
        .single();

    if (pageError) {
      return failure(
        "Revision was created, but the current page revision could not be updated.",
        getDatabaseStatus(pageError),
      );
    }

    return success(
      {
        revision,
        page: updatedPage,
      },
      201,
    );
  }

  return failure(
    "Unable to allocate a unique revision number. Please retry.",
    409,
  );
}

async function listRevisions(
  db: DatabaseClient,
  pageId: string,
) {
  const owned = await getOwnedPage(db, pageId);

  if (owned.error) return owned.error;

  const { data, error } = await db
    .from("web_service_page_revisions")
    .select("*")
    .eq("page_id", pageId)
    .order("revision_number", { ascending: false });

  if (error) {
    return failure(
      "Unable to load revision history.",
      getDatabaseStatus(error),
    );
  }

  return success(data || []);
}

async function restoreRevision(
  db: DatabaseClient,
  userId: string,
  pageId: string,
  revisionId: string,
) {
  const owned = await getOwnedPage(db, pageId);

  if (owned.error) return owned.error;

  if (!isUuid(revisionId)) {
    return failure("Invalid revision ID.");
  }

  const { data: revision, error } = await db
    .from("web_service_page_revisions")
    .select("*")
    .eq("id", revisionId)
    .eq("page_id", pageId)
    .maybeSingle();

  if (error) {
    return failure(
      "Unable to retrieve revision.",
      getDatabaseStatus(error),
    );
  }

  if (!revision) {
    return failure("Revision not found.", 404);
  }

  return await createRevision(
    db,
    userId,
    pageId,
    {
      content: revision.content,
      change_summary:
        `Restored from revision ${revision.revision_number}`,
    },
  );
}

// ============================================================
// PUBLICATION SNAPSHOT
// ============================================================

async function buildPublicationSnapshot(
  db: DatabaseClient,
  site: Record<string, unknown>,
  pages: Record<string, unknown>[],
) {
  const snapshotPages: JsonObject[] = [];

  for (const page of pages) {
    let revision: Record<string, unknown> | null = null;

    if (typeof page.current_revision_id === "string") {
      const { data, error } = await db
        .from("web_service_page_revisions")
        .select("*")
        .eq("id", page.current_revision_id)
        .eq("page_id", page.id)
        .maybeSingle();

      if (error) {
        return {
          data: null,
          error: failure(
            "Unable to retrieve a page's current revision.",
            getDatabaseStatus(error),
          ),
        };
      }

      if (!data) {
        return {
          data: null,
          error: failure(
            "A page references a revision that could not be found.",
            409,
          ),
        };
      }

      revision = data;
    }

    snapshotPages.push({
      id: page.id,
      title: page.title,
      slug: page.slug,
      page_type: page.page_type,
      status: page.status,
      parent_page_id: page.parent_page_id,
      sort_order: page.sort_order,
      seo_title: page.seo_title,
      seo_description: page.seo_description,
      canonical_url: page.canonical_url,
      revision_id: revision?.id ?? null,
      revision_number: revision?.revision_number ?? null,
      content: revision?.content ?? {},
    });
  }

  return {
    data: {
      schema_version: 1,
      generated_at: new Date().toISOString(),
      site: {
        id: site.id,
        name: site.name,
        site_slug: site.site_slug,
        description: site.description,
        product_code: site.product_code,
        owner_type: site.owner_type,
        owner_resource_id: site.owner_resource_id,
        institution_id: site.institution_id,
        default_locale: site.default_locale,
        theme: site.theme,
        settings: site.settings,
      },
      pages: snapshotPages,
    },
    error: null,
  };
}

// ============================================================
// PUBLICATION
// ============================================================

async function publishSite(
  db: DatabaseClient,
  userId: string,
  siteId: string,
  body: JsonObject,
) {
  const owned = await getOwnedSite(db, siteId);

  if (owned.error) return owned.error;

  if (body.confirmed !== true) {
    return failure(
      "Explicit publication confirmation is required.",
      403,
    );
  }

  const site = owned.data!;

  if (!["draft", "published"].includes(site.status)) {
    return failure(
      "This website cannot currently be published.",
      409,
    );
  }

  if (!site.domain_id) {
    return failure(
      "Connect an ARQLIQUE subdomain before publishing.",
      409,
    );
  }

  const domainResult = await getOwnedDomain(
    db,
    site.domain_id,
  );

  if (domainResult.error) return domainResult.error;

  const domain = domainResult.data!;

  if (
    domain.domain_type !== "subdomain" ||
    !isArqliqueHostname(domain.domain_name)
  ) {
    return failure(
      "The website must use a valid ARQLIQUE-generated subdomain.",
      409,
    );
  }

  // Active means allocated, not publicly ready.
  if (domain.lifecycle_status !== "active") {
    return failure(
      "The connected ARQLIQUE subdomain is not active.",
      409,
    );
  }

  // Require actual infrastructure readiness.
  if (domain.verification_status !== "verified") {
    return failure(
      "The subdomain has not completed verification.",
      409,
    );
  }

  if (domain.dns_status !== "configured") {
    return failure(
      "DNS provisioning has not completed.",
      409,
    );
  }

  if (domain.tls_status !== "active") {
    return failure(
      "TLS provisioning has not completed.",
      409,
    );
  }

  const { data: pages, error: pagesError } =
    await db
      .from("web_service_pages")
      .select("*")
      .eq("site_id", siteId)
      .order("sort_order", { ascending: true });

  if (pagesError) {
    return failure(
      "Unable to validate website pages.",
      getDatabaseStatus(pagesError),
    );
  }

  if (!pages?.length) {
    return failure(
      "Create at least one page before publishing.",
      409,
    );
  }

  const homepage = pages.find(
    (page) => page.page_type === "home",
  );

  if (!homepage) {
    return failure(
      "Create a page with the Home page type before publishing.",
      409,
    );
  }

  if (!homepage.current_revision_id) {
    return failure(
      "Save the homepage content before publishing.",
      409,
    );
  }

  const publishablePages = pages.filter(
    (page) => page.status !== "archived",
  );

  for (const page of publishablePages) {
    if (!page.current_revision_id) {
      return failure(
        `Save content for "${page.title}" before publishing.`,
        409,
      );
    }
  }

  const snapshotResult =
    await buildPublicationSnapshot(
      db,
      site,
      publishablePages,
    );

  if (snapshotResult.error) {
    return snapshotResult.error;
  }

  const requestedVia =
    body.requested_via === "arcade"
      ? "arcade"
      : "web_integration";

  let publication: Record<string, unknown> | null = null;
  let publicationError: unknown = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: latest, error: latestError } =
      await db
        .from("web_service_publications")
        .select("publication_number")
        .eq("site_id", siteId)
        .order("publication_number", { ascending: false })
        .limit(1)
        .maybeSingle();

    if (latestError) {
      return failure(
        "Unable to retrieve publication history.",
        getDatabaseStatus(latestError),
      );
    }

    const publicationNumber =
      Number(latest?.publication_number || 0) + 1;

    const insertResult = await db
      .from("web_service_publications")
      .insert({
        site_id: siteId,
        owner_user_id: site.owner_user_id,
        institution_id: site.institution_id,
        publication_number: publicationNumber,
        status: "queued",
        requested_by: userId,
        published_revision_snapshot: snapshotResult.data,
      })
      .select("*")
      .single();

    if (!insertResult.error) {
      publication = insertResult.data;
      publicationError = null;
      break;
    }

    publicationError = insertResult.error;

    if (
      !isUniqueViolation(insertResult.error) ||
      attempt === 2
    ) {
      break;
    }
  }

  if (publicationError || !publication) {
    return failure(
      "Unable to create publication request.",
      getDatabaseStatus(publicationError),
    );
  }

  return success(
    {
      publication,
      website: {
        id: site.id,
        name: site.name,
        status: site.status,
      },
      hostname: domain.domain_name,
      website_url: `https://${domain.domain_name}`,
      publication_status: "queued",
      delivery_status: "not_started",
      requested_via: requestedVia,
      message:
        "Your publication request has been queued. The website becomes publicly available only after successful deployment.",
    },
    202,
  );
}

async function listPublications(
  db: DatabaseClient,
  siteId: string,
) {
  const owned = await getOwnedSite(db, siteId);

  if (owned.error) return owned.error;

  const { data, error } = await db
    .from("web_service_publications")
    .select("*")
    .eq("site_id", siteId)
    .order("publication_number", { ascending: false });

  if (error) {
    return failure(
      "Unable to retrieve publication history.",
      getDatabaseStatus(error),
    );
  }

  return success(data || []);
}

// ============================================================
// WORKSPACE OVERVIEW
// ============================================================

async function getWorkspaceOverview(db: DatabaseClient) {
  const [sitesResult, domainsResult] = await Promise.all([
    db
      .from("web_service_sites")
      .select(`
        id,
        name,
        site_slug,
        status,
        product_code,
        owner_type,
        owner_resource_id,
        institution_id,
        domain_id,
        created_at
      `)
      .order("created_at", { ascending: false }),

    db
      .from("web_service_domains")
      .select(`
        id,
        owner_user_id,
        institution_id,
        product_code,
        owner_type,
        owner_resource_id,
        domain_name,
        subdomain_base,
        subdomain_suffix,
        domain_type,
        verification_status,
        dns_status,
        tls_status,
        lifecycle_status,
        is_primary,
        created_at
      `)
      .eq("domain_type", "subdomain")
      .order("created_at", { ascending: false }),
  ]);

  if (sitesResult.error || domainsResult.error) {
    return failure(
      "Unable to load Web Integration workspace overview.",
      500,
    );
  }

  const sites = sitesResult.data || [];
  const domains = domainsResult.data || [];

  return success({
    product: "ARQLIQUE Web Integration",

    summary: {
      total_websites: sites.length,

      published_websites: sites.filter(
        (site) => site.status === "published",
      ).length,

      draft_websites: sites.filter(
        (site) => site.status === "draft",
      ).length,

      total_subdomains: domains.length,

      active_subdomains: domains.filter(
        (domain) => domain.lifecycle_status === "active",
      ).length,

      pending_subdomains: domains.filter(
        (domain) => domain.lifecycle_status === "pending",
      ).length,

      suspended_subdomains: domains.filter(
        (domain) => domain.lifecycle_status === "suspended",
      ).length,

      dns_pending: domains.filter(
        (domain) => domain.dns_status === "pending",
      ).length,

      tls_pending: domains.filter(
        (domain) => domain.tls_status === "pending",
      ).length,
    },

    websites: sites,
    subdomains: domains,

    domain_configuration: {
      base_domain: "arqlique.com",
      wildcard: "*.arqlique.com",
      generated_identifier_digits: 3,
      allocation_method: "database_trigger",
      allocation_is_immediate: true,
    },
  });
}

// ============================================================
// CAPABILITIES
// ============================================================

function getCapabilities() {
  return success({
    product: "ARQLIQUE Web Integration",

    description:
      "Universal website creation and management across eligible ARQLIQUE workspaces.",

    domain_configuration: {
      base_domain: "arqlique.com",
      wildcard: "*.arqlique.com",
      generated_subdomains: true,
      generated_three_digit_identifier: true,
      custom_domains: false,
      immediate_allocation: true,
      allocation_method: "database_trigger",
    },

    capabilities: {
      universal_website_ownership: true,
      institution_optional: true,
      multiple_websites: true,

      generated_subdomains: true,
      generated_three_digit_suffix: true,
      automatic_website_subdomain_association: true,
      transactional_website_provisioning: true,

      custom_domains: false,

      website_management: true,
      page_management: true,
      page_hierarchy: true,
      page_revisions: true,
      seo_page_metadata: true,

      publication_requests: true,
      publication_history: true,
      immutable_publication_snapshots: true,

      user_confirmation_required: true,

      // No project discovery registry has been implemented
      // by the routes in this backend.
      cross_product_project_discovery: false,

      // No ARCADE action is registered by this API.
      arcade_assisted_publishing: false,
    },

    integrations: {
      arcade: {
        optional: true,
        connected: false,
        status: "not_connected",
        publication_requires_user_confirmation: true,
      },
    },

    delivery: {
      dns_provisioning: "not_connected",
      tls_provisioning: "not_connected",
      hosting: "not_connected",
      cdn: "not_connected",
      publication_worker: "not_connected",
    },

    indexing: {
      public_seo_delivery: "not_connected",
      dynamic_sitemap: "not_connected",
      robots_txt: "not_connected",
      structured_data_delivery: "not_connected",
    },
  });
}

// ============================================================
// ROUTE HANDLER
// ============================================================

export async function handleWebIntegrationRoute(
  context: WebIntegrationContext,
): Promise<Response | null> {
  const { req, user } = context;

  if (!user?.id || !isUuid(user.id)) {
    return failure(
      "Authenticated user context is required.",
      401,
    );
  }

  const url = new URL(req.url);
  const method = req.method.toUpperCase();
  const path = normalizePath(url.pathname);

  if (
    path !== BASE_PATH &&
    !path.startsWith(`${BASE_PATH}/`)
  ) {
    return null;
  }

  let db: DatabaseClient;

  try {
    db = createUserClient(req);
  } catch (error) {
    return failure(getErrorMessage(error), 401);
  }

  // ----------------------------------------------------------
  // WORKSPACE
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    path === `${BASE_PATH}/workspace`
  ) {
    return await getWorkspaceOverview(db);
  }

  // ----------------------------------------------------------
  // CAPABILITIES
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    path === `${BASE_PATH}/capabilities`
  ) {
    return getCapabilities();
  }

  // ----------------------------------------------------------
  // DOMAINS
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    path === `${BASE_PATH}/domains`
  ) {
    return await listDomains(db);
  }

  if (
    method === "POST" &&
    path === `${BASE_PATH}/domains`
  ) {
    const body = await readJson(req);

    if (!body) {
      return failure("A valid JSON body is required.");
    }

    return await createDomain(db, user.id, body);
  }

  const domainMatch = path.match(
    /^\/api\/v1\/web-integration\/domains\/([0-9a-f-]{36})$/,
  );

  if (domainMatch) {
    const domainId = domainMatch[1];

    if (method === "PATCH") {
      const body = await readJson(req);

      if (!body) {
        return failure("A valid JSON body is required.");
      }

      return await updateDomain(db, domainId, body);
    }

    if (method === "DELETE") {
      return await deleteDomain(db, domainId);
    }
  }

  // ----------------------------------------------------------
  // SITES
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    path === `${BASE_PATH}/sites`
  ) {
    return await listSites(db, url);
  }

  if (
    method === "POST" &&
    path === `${BASE_PATH}/sites`
  ) {
    const body = await readJson(req);

    if (!body) {
      return failure("A valid JSON body is required.");
    }

    return await createSite(db, body);
  }

  const siteMatch = path.match(
    /^\/api\/v1\/web-integration\/sites\/([0-9a-f-]{36})$/,
  );

  if (siteMatch) {
    const siteId = siteMatch[1];

    if (method === "GET") {
      const owned = await getOwnedSite(db, siteId);

      if (owned.error) return owned.error;

      return success(owned.data);
    }

    if (method === "PATCH") {
      const body = await readJson(req);

      if (!body) {
        return failure("A valid JSON body is required.");
      }

      return await updateSite(db, siteId, body);
    }

    if (method === "DELETE") {
      return await deleteSite(db, siteId);
    }
  }

  // ----------------------------------------------------------
  // PAGES
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    path === `${BASE_PATH}/pages`
  ) {
    const siteId = url.searchParams.get("site_id");

    if (!siteId) {
      return failure(
        "A valid site_id query parameter is required.",
      );
    }

    return await listPages(db, siteId);
  }

  if (
    method === "POST" &&
    path === `${BASE_PATH}/pages`
  ) {
    const body = await readJson(req);

    if (!body) {
      return failure("A valid JSON body is required.");
    }

    return await createPage(db, user.id, body);
  }

  const pageMatch = path.match(
    /^\/api\/v1\/web-integration\/pages\/([0-9a-f-]{36})$/,
  );

  if (pageMatch) {
    const pageId = pageMatch[1];

    if (method === "PATCH") {
      const body = await readJson(req);

      if (!body) {
        return failure("A valid JSON body is required.");
      }

      return await updatePage(db, pageId, body);
    }

    if (method === "DELETE") {
      return await deletePage(db, pageId);
    }
  }

  // ----------------------------------------------------------
  // REVISIONS
  // ----------------------------------------------------------

  const revisionMatch = path.match(
    /^\/api\/v1\/web-integration\/pages\/([0-9a-f-]{36})\/revisions$/,
  );

  if (revisionMatch) {
    const pageId = revisionMatch[1];

    if (method === "GET") {
      return await listRevisions(db, pageId);
    }

    if (method === "POST") {
      const body = await readJson(req);

      if (!body) {
        return failure("A valid JSON body is required.");
      }

      return await createRevision(
        db,
        user.id,
        pageId,
        body,
      );
    }
  }

  const restoreMatch = path.match(
    /^\/api\/v1\/web-integration\/pages\/([0-9a-f-]{36})\/revisions\/([0-9a-f-]{36})\/restore$/,
  );

  if (method === "POST" && restoreMatch) {
    return await restoreRevision(
      db,
      user.id,
      restoreMatch[1],
      restoreMatch[2],
    );
  }

  // ----------------------------------------------------------
  // PUBLICATION
  // ----------------------------------------------------------

  const publishMatch = path.match(
    /^\/api\/v1\/web-integration\/sites\/([0-9a-f-]{36})\/publish$/,
  );

  if (method === "POST" && publishMatch) {
    const body = await readJson(req);

    if (!body) {
      return failure("A valid JSON body is required.");
    }

    return await publishSite(
      db,
      user.id,
      publishMatch[1],
      body,
    );
  }

  const publicationsMatch = path.match(
    /^\/api\/v1\/web-integration\/sites\/([0-9a-f-]{36})\/publications$/,
  );

  if (
    method === "GET" &&
    publicationsMatch
  ) {
    return await listPublications(
      db,
      publicationsMatch[1],
    );
  }

  return failure(
    "Web Integration route not found.",
    404,
  );
}