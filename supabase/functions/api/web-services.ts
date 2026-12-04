import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

interface WebServicesContext {
  req: Request;
  user: {
    id: string;
    email?: string;
  };
}

type JsonObject = Record<string, unknown>;

function response(
  data: JsonObject,
  status = 200,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function success(data: JsonObject, status = 200): Response {
  return response({ success: true, data }, status);
}

function failure(message: string, status: number): Response {
  return response({ success: false, error: message }, status);
}

async function readBody(req: Request): Promise<JsonObject | null> {
  try {
    const value: unknown = await req.json();

    if (
      typeof value !== "object" ||
      value === null ||
      Array.isArray(value)
    ) {
      return null;
    }

    return value as JsonObject;
  } catch {
    return null;
  }
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      .test(value);
}

function text(
  value: unknown,
  maximumLength = 255,
): string | null {
  if (typeof value !== "string") return null;

  const result = value.trim();

  if (!result || result.length > maximumLength) return null;

  return result;
}

function databaseError(
  message: string,
  code?: string,
): Response {
  console.error("Web Services database operation failed:", code, message);

  if (code === "23505") {
    return failure("A resource with these unique details already exists.", 409);
  }

  if (code === "23503" || code === "23514" || code === "22P02") {
    return failure("The supplied resource details are invalid.", 400);
  }

  if (code === "42501") {
    return failure("You do not have permission to perform this operation.", 403);
  }

  return failure("The operation could not be completed.", 400);
}

export async function handleWebServicesRoute(
  context: WebServicesContext,
): Promise<Response | null> {
  const url = new URL(context.req.url);
  const prefix = "/functions/v1/api";

  let path = url.pathname;

  if (path.startsWith(prefix)) {
    path = path.slice(prefix.length);
  }

  path = path.replace(/\/+$/, "") || "/";

  const base = "/api/v1/web-services";

  if (path !== base && !path.startsWith(base + "/")) {
    return null;
  }

  if (!context.user?.id) {
    return failure("Authentication required.", 401);
  }

  const authorization = context.req.headers.get("Authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return failure("A valid authorization token is required.", 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");

  if (!supabaseUrl || !supabaseAnonKey) {
    return failure("Web Services configuration is unavailable.", 500);
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: { Authorization: authorization },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const method = context.req.method;

  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Allow": "GET, POST, OPTIONS",
        "Cache-Control": "no-store",
      },
    });
  }

  if (path === base + "/health") {
    if (method !== "GET") {
      return failure("Method not allowed.", 405);
    }

    return success({
      service: "ACADENCE Web Services",
      status: "available",
      authenticated: true,
    });
  }

  if (path === base || path === base + "/") {
    if (method !== "GET") {
      return failure("Method not allowed.", 405);
    }

    return success({
      service: "ACADENCE Web Services",
      version: "v1",
      endpoints: [
        "GET /api/v1/web-services/health",
        "GET /api/v1/web-services/applications",
        "GET /api/v1/web-services/applications/{id}",
        "GET, POST /api/v1/web-services/domains",
        "GET, POST /api/v1/web-services/sites",
        "GET, POST /api/v1/web-services/sites/{id}/pages",
        "POST /api/v1/web-services/sites/{id}/publish",
      ],
    });
  }

  // Existing application endpoints.
  if (path === base + "/applications") {
    if (method !== "GET") {
      return failure("Method not allowed.", 405);
    }

    const { data, error } = await supabase
      .from("web_api_applications")
      .select(
        "id, institution_id, name, client_id, application_type, status, created_at, updated_at",
      )
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) return databaseError(error.message, error.code);

    return success({
      applications: data ?? [],
      count: data?.length ?? 0,
    });
  }

  const applicationPrefix = base + "/applications/";

  if (path.startsWith(applicationPrefix)) {
    if (method !== "GET") {
      return failure("Method not allowed.", 405);
    }

    const id = path.slice(applicationPrefix.length);

    if (!isUuid(id)) {
      return failure("Invalid application ID.", 400);
    }

    const { data, error } = await supabase
      .from("web_api_applications")
      .select(
        "id, institution_id, name, client_id, application_type, status, created_at, updated_at",
      )
      .eq("id", id)
      .maybeSingle();

    if (error) return databaseError(error.message, error.code);
    if (!data) return failure("Application not found.", 404);

    return success({ application: data });
  }

  // Domain management.
  if (path === base + "/domains") {
    if (method === "GET") {
      const { data, error } = await supabase
        .from("web_service_domains")
        .select(
          "id, institution_id, product_code, owner_type, owner_resource_id, domain_name, domain_type, verification_status, dns_status, tls_status, lifecycle_status, is_primary, created_at, updated_at",
        )
        .order("created_at", { ascending: false })
        .limit(100);

      if (error) return databaseError(error.message, error.code);

      return success({
        domains: data ?? [],
        count: data?.length ?? 0,
      });
    }

    if (method === "POST") {
      const body = await readBody(context.req);

      if (!body) {
        return failure("A valid JSON request body is required.", 400);
      }

      const domainName = text(body.domain_name, 253)?.toLowerCase();

      if (
        !domainName ||
        domainName.length > 253 ||
        !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))+$/
          .test(domainName)
      ) {
        return failure("A valid fully qualified domain name is required.", 400);
      }

      const institutionId = body.institution_id ?? null;

      if (institutionId !== null && !isUuid(institutionId)) {
        return failure("Invalid institution ID.", 400);
      }

      const ownerType = text(body.owner_type, 40) ??
        (institutionId ? "institution" : "user");

      if (
        !["user", "institution", "studio_workspace", "assess_body",
          "nest_institution", "other"].includes(ownerType)
      ) {
        return failure("Invalid owner type.", 400);
      }

      const ownerResourceId = body.owner_resource_id ?? null;

      if (ownerResourceId !== null && !isUuid(ownerResourceId)) {
        return failure("Invalid owner resource ID.", 400);
      }

      const domainType = body.domain_type ?? "custom";

      if (!["subdomain", "custom"].includes(String(domainType))) {
        return failure("Invalid domain type.", 400);
      }

      const { data, error } = await supabase
        .from("web_service_domains")
        .insert({
          owner_user_id: context.user.id,
          institution_id: institutionId,
          product_code: text(body.product_code, 80) ?? "web_services",
          owner_type: ownerType,
          owner_resource_id: ownerResourceId,
          domain_name: domainName,
          domain_type: domainType,
        })
        .select(
          "id, institution_id, product_code, owner_type, owner_resource_id, domain_name, domain_type, verification_status, dns_status, tls_status, lifecycle_status, created_at",
        )
        .single();

      if (error) return databaseError(error.message, error.code);

      return success({ domain: data }, 201);
    }

    return failure("Method not allowed.", 405);
  }

  // Site listing and creation.
  if (path === base + "/sites") {
    if (method === "GET") {
      const { data, error } = await supabase
        .from("web_service_sites")
        .select(
          "id, institution_id, product_code, owner_type, owner_resource_id, domain_id, name, site_slug, description, status, default_locale, created_at, updated_at",
        )
        .order("created_at", { ascending: false })
        .limit(100);

      if (error) return databaseError(error.message, error.code);

      return success({
        sites: data ?? [],
        count: data?.length ?? 0,
      });
    }

    if (method === "POST") {
      const body = await readBody(context.req);

      if (!body) {
        return failure("A valid JSON request body is required.", 400);
      }

      const name = text(body.name, 200);
      const slug = text(body.site_slug, 63)?.toLowerCase();

      if (!name || !slug || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) {
        return failure("A valid site name and site_slug are required.", 400);
      }

      const institutionId = body.institution_id ?? null;
      const domainId = body.domain_id ?? null;
      const ownerResourceId = body.owner_resource_id ?? null;

      if (institutionId !== null && !isUuid(institutionId)) {
        return failure("Invalid institution ID.", 400);
      }

      if (domainId !== null && !isUuid(domainId)) {
        return failure("Invalid domain ID.", 400);
      }

      if (ownerResourceId !== null && !isUuid(ownerResourceId)) {
        return failure("Invalid owner resource ID.", 400);
      }

      const ownerType = text(body.owner_type, 40) ??
        (institutionId ? "institution" : "user");

      if (
        !["user", "institution", "studio_workspace", "assess_body",
          "nest_institution", "other"].includes(ownerType)
      ) {
        return failure("Invalid owner type.", 400);
      }

      const theme = body.theme ?? {};
      const settings = body.settings ?? {};

      if (
        typeof theme !== "object" || theme === null || Array.isArray(theme) ||
        typeof settings !== "object" || settings === null ||
        Array.isArray(settings)
      ) {
        return failure("Theme and settings must be JSON objects.", 400);
      }

      const { data, error } = await supabase
        .from("web_service_sites")
        .insert({
          owner_user_id: context.user.id,
          institution_id: institutionId,
          product_code: text(body.product_code, 80) ?? "web_services",
          owner_type: ownerType,
          owner_resource_id: ownerResourceId,
          domain_id: domainId,
          name,
          site_slug: slug,
          description: text(body.description, 2000),
          default_locale: text(body.default_locale, 20) ?? "en",
          theme,
          settings,
          status: "draft",
        })
        .select(
          "id, institution_id, product_code, owner_type, owner_resource_id, domain_id, name, site_slug, description, status, default_locale, theme, settings, created_at",
        )
        .single();

      if (error) return databaseError(error.message, error.code);

      return success({ site: data }, 201);
    }

    return failure("Method not allowed.", 405);
  }

  // Pages belonging to a specific site.
  const sitePagesMatch = path.match(
    /^\/api\/v1\/web-services\/sites\/([^/]+)\/pages$/,
  );

  if (sitePagesMatch) {
    if (!isUuid(sitePagesMatch[1])) {
      return failure("Invalid site ID.", 400);
    }

    const siteId = sitePagesMatch[1];

    if (method === "GET") {
      const { data, error } = await supabase
        .from("web_service_pages")
        .select(
          "id, site_id, parent_page_id, title, slug, page_type, status, seo_title, seo_description, canonical_url, sort_order, published_at, created_at, updated_at",
        )
        .eq("site_id", siteId)
        .order("sort_order", { ascending: true })
        .limit(200);

      if (error) return databaseError(error.message, error.code);

      return success({
        pages: data ?? [],
        count: data?.length ?? 0,
      });
    }

    if (method === "POST") {
      const body = await readBody(context.req);

      if (!body) {
        return failure("A valid JSON request body is required.", 400);
      }

      const title = text(body.title, 200);
      const slug = text(body.slug, 127)?.toLowerCase();

      if (!title || !slug || !/^[a-z0-9][a-z0-9-]{0,126}$/.test(slug)) {
        return failure("A valid page title and slug are required.", 400);
      }

      const pageType = body.page_type ?? "standard";

      if (
        !["home", "standard", "landing", "admissions", "contact",
          "blog", "legal", "other"].includes(String(pageType))
      ) {
        return failure("Invalid page type.", 400);
      }

      let parentPageId: string | null = null;

      if (body.parent_page_id !== undefined && body.parent_page_id !== null) {
        if (!isUuid(body.parent_page_id)) {
          return failure("Invalid parent page ID.", 400);
        }

        parentPageId = body.parent_page_id;
      }

      const { data: site, error: siteError } = await supabase
        .from("web_service_sites")
        .select("id, owner_user_id, institution_id")
        .eq("id", siteId)
        .maybeSingle();

      if (siteError) return databaseError(siteError.message, siteError.code);
      if (!site) return failure("Site not found or access denied.", 404);

      const { data, error } = await supabase
        .from("web_service_pages")
        .insert({
          site_id: siteId,
          owner_user_id: site.owner_user_id,
          institution_id: site.institution_id,
          parent_page_id: parentPageId,
          title,
          slug,
          page_type: pageType,
          status: "draft",
          seo_title: text(body.seo_title, 200),
          seo_description: text(body.seo_description, 500),
          sort_order: Number.isInteger(body.sort_order)
            ? body.sort_order
            : 0,
        })
        .select(
          "id, site_id, parent_page_id, title, slug, page_type, status, seo_title, seo_description, sort_order, created_at",
        )
        .single();

      if (error) return databaseError(error.message, error.code);

      return success({ page: data }, 201);
    }

    return failure("Method not allowed.", 405);

    
  }


    // Page revision management.
  const pageRevisionsMatch = path.match(
    /^\/api\/v1\/web-services\/pages\/([^/]+)\/revisions$/,
  );

  if (pageRevisionsMatch) {
    if (!isUuid(pageRevisionsMatch[1])) {
      return failure("Invalid page ID.", 400);
    }

    const pageId = pageRevisionsMatch[1];

    // Retrieve revision history for an accessible page.
    if (method === "GET") {
      const { data, error } = await supabase
        .from("web_service_page_revisions")
        .select(
          "id, page_id, revision_number, change_summary, created_by, created_at",
        )
        .eq("page_id", pageId)
        .order("revision_number", { ascending: false })
        .limit(100);

      if (error) {
        return databaseError(error.message, error.code);
      }

      return success({
        revisions: data ?? [],
        count: data?.length ?? 0,
      });
    }

    // Create a new revision for an accessible page.
    if (method === "POST") {
      const body = await readBody(context.req);

      if (!body) {
        return failure("A valid JSON request body is required.", 400);
      }

      const content = body.content;

      if (
        typeof content !== "object" ||
        content === null ||
        Array.isArray(content)
      ) {
        return failure(
          "Revision content must be a JSON object.",
          400,
        );
      }

      const contentJson = JSON.stringify(content);

      if (
        !contentJson ||
        new TextEncoder().encode(contentJson).length > 1_000_000
      ) {
        return failure(
          "Revision content must not exceed 1 MB.",
          413,
        );
      }

      const { data: page, error: pageError } = await supabase
        .from("web_service_pages")
        .select("id, owner_user_id, institution_id")
        .eq("id", pageId)
        .maybeSingle();

      if (pageError) {
        return databaseError(pageError.message, pageError.code);
      }

      if (!page) {
        return failure("Page not found or access denied.", 404);
      }

      const { data: latest, error: latestError } = await supabase
        .from("web_service_page_revisions")
        .select("revision_number")
        .eq("page_id", pageId)
        .order("revision_number", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (latestError) {
        return databaseError(latestError.message, latestError.code);
      }

      const revisionNumber = (latest?.revision_number ?? 0) + 1;

      const { data: revision, error: revisionError } = await supabase
        .from("web_service_page_revisions")
        .insert({
          page_id: pageId,
          owner_user_id: page.owner_user_id,
          institution_id: page.institution_id,
          revision_number: revisionNumber,
          content,
          change_summary: text(body.change_summary, 1000),
          created_by: context.user.id,
        })
        .select(
          "id, page_id, revision_number, change_summary, created_by, created_at",
        )
        .single();

      if (revisionError) {
        return databaseError(
          revisionError.message,
          revisionError.code,
        );
      }

      const { error: updateError } = await supabase
        .from("web_service_pages")
        .update({
          current_revision_id: revision.id,
        })
        .eq("id", pageId);

      if (updateError) {
        console.error(
          "Page revision created, but current revision pointer update failed:",
          updateError.code,
        );

        return failure(
          "Revision was created, but the page pointer could not be updated. Refresh the page before retrying.",
          500,
        );
      }

      return success({ revision }, 201);
    }

    return failure("Method not allowed.", 405);
  }
  // Queue a publication request. This does not itself configure DNS,
  // provision TLS, or publish files to an external hosting provider.
  const publishMatch = path.match(
    /^\/api\/v1\/web-services\/sites\/([^/]+)\/publish$/,
  );

  if (publishMatch) {
    if (method !== "POST") {
      return failure("Method not allowed.", 405);
    }

    if (!isUuid(publishMatch[1])) {
      return failure("Invalid site ID.", 400);
    }

    const siteId = publishMatch[1];

    const { data: site, error: siteError } = await supabase
      .from("web_service_sites")
      .select("id, owner_user_id, institution_id, status, name, site_slug")
      .eq("id", siteId)
      .maybeSingle();

    if (siteError) return databaseError(siteError.message, siteError.code);
    if (!site) return failure("Site not found or access denied.", 404);
const { data: pages, error: pagesError } = await supabase
  .from("web_service_pages")
  .select(
    "id, title, slug, page_type, status, seo_title, seo_description, current_revision_id",
  )
  .eq("site_id", siteId)
  .eq("status", "published")
  .limit(500);

if (pagesError) {
  return databaseError(pagesError.message, pagesError.code);
}

const revisionIds = (pages ?? [])
  .map((page) => page.current_revision_id)
  .filter(
    (id): id is string =>
      typeof id === "string" && isUuid(id),
  );

let revisions: Array<{
  id: string;
  page_id: string;
  revision_number: number;
  content: JsonObject;
}> = [];

if (revisionIds.length > 0) {
  const { data, error: revisionsError } = await supabase
    .from("web_service_page_revisions")
    .select("id, page_id, revision_number, content")
    .in("id", revisionIds);

  if (revisionsError) {
    return databaseError(
      revisionsError.message,
      revisionsError.code,
    );
  }

  revisions = (data ?? []) as typeof revisions;
}

const revisionById = new Map(
  revisions.map((revision) => [revision.id, revision]),
);

const publicationPages = (pages ?? []).map((page) => {
  const revision = page.current_revision_id
    ? revisionById.get(page.current_revision_id)
    : undefined;

  return {
    ...page,
    revision: revision
      ? {
          id: revision.id,
          revision_number: revision.revision_number,
          content: revision.content,
        }
      : null,
  };
});


    const { data: publication, error: publicationError } = await supabase
      .from("web_service_publications")
      .insert({
        site_id: siteId,
        owner_user_id: site.owner_user_id,
        institution_id: site.institution_id,
        requested_by: context.user.id,
        status: "queued",
        published_revision_snapshot: {
          site: {
            id: site.id,
            name: site.name,
            site_slug: site.site_slug,
          },
          pages: publicationPages,
        },
      })
      .select(
        "id, site_id, publication_number, status, requested_by, created_at",
      )
      .single();

    if (publicationError) {
      return databaseError(publicationError.message, publicationError.code);
    }

    return success({
      publication,
      message: "Publication request queued. A publishing worker is still required to deploy the site.",
    }, 202);
  }

  return failure("Web Services endpoint not found.", 404);
}