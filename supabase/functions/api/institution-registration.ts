import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getAdminClient } from "../_shared/authorization.ts";

interface ApiContext {
  req: Request;
  user: {
    id: string;
    email?: string;
  };
}

const INSTITUTION_TYPES = [
  "university",
  "polytechnic",
  "college",
  "secondary_school",
  "primary_school",
  "training_center",
] as const;

const LOGO_BUCKET = "institution-logos";

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function clean(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const result = value.trim();

  return result || null;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function getAuthenticatedClient(req: Request) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const authorization = req.headers.get("Authorization");

  if (!supabaseUrl || !anonKey) {
    throw new Error("Supabase configuration is missing.");
  }

  if (!authorization?.startsWith("Bearer ")) {
    throw new Error("Authentication is required.");
  }

  return createClient(supabaseUrl, anonKey, {
    global: {
      headers: {
        Authorization: authorization,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

async function registerInstitution(
  context: ApiContext,
): Promise<Response> {
  const { req, user } = context;

  let body: Record<string, unknown>;

  try {
    const parsed = await req.json();

    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      return json({
        success: false,
        error: {
          code: "INVALID_BODY",
          message: "A valid JSON object is required.",
        },
      }, 400);
    }

    body = parsed as Record<string, unknown>;
  } catch {
    return json({
      success: false,
      error: {
        code: "INVALID_JSON",
        message: "The request must contain valid JSON.",
      },
    }, 400);
  }

  const name = clean(body.name);
  const country = clean(body.country);
  const institutionType = clean(body.institution_type);

  if (!name || !country || !institutionType) {
    return json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message:
          "Institution name, country and institution type are required.",
      },
    }, 400);
  }

  if (name.length > 200 || country.length > 100) {
    return json({
      success: false,
      error: {
        code: "INVALID_LENGTH",
        message: "Institution name or country is too long.",
      },
    }, 400);
  }

  if (
    !INSTITUTION_TYPES.includes(
      institutionType as typeof INSTITUTION_TYPES[number],
    )
  ) {
    return json({
      success: false,
      error: {
        code: "INVALID_INSTITUTION_TYPE",
        message: "The selected institution type is not supported.",
      },
    }, 400);
  }

  let supabase;

  try {
    supabase = getAuthenticatedClient(req);
  } catch {
    return json({
      success: false,
      error: {
        code: "AUTH_CONFIGURATION_ERROR",
        message: "Unable to initialise the authenticated connection.",
      },
    }, 500);
  }

  const slug = `${slugify(name) || "institution"}-${
    crypto.randomUUID().slice(0, 8)
  }`;

  const { data, error } = await supabase.rpc(
    "register_institution_with_admin",
    {
      p_name: name,
      p_slug: slug,
      p_institution_type: institutionType,
      p_country: country,
      p_state: clean(body.state),
      p_city: clean(body.city),
      p_address: clean(body.address),
      p_email: clean(body.email),
      p_phone: clean(body.phone),
      p_website: clean(body.website),
      p_timezone: clean(body.timezone) ?? "Africa/Lagos",
    },
  );

  if (error || !data) {
    console.error(
      "[Institution Registration] Failed:",
      error?.message,
    );

    if (error?.code === "23505") {
      return json({
        success: false,
        error: {
          code: "DUPLICATE_INSTITUTION",
          message: "A conflicting institution record already exists.",
        },
      }, 409);
    }

    if (error?.code === "22023") {
      return json({
        success: false,
        error: {
          code: "INVALID_INSTITUTION_DATA",
          message: "One or more institution details are invalid.",
        },
      }, 400);
    }

    return json({
      success: false,
      error: {
        code: "INSTITUTION_CREATION_FAILED",
        message: "Institution registration could not be completed.",
      },
    }, 500);
  }

  return json({
    success: true,
    message: "Institution registered successfully.",
    data,
  }, 201);
}

async function updateInstitutionLogo(
  context: ApiContext,
  institutionId: string,
): Promise<Response> {
  const { req, user } = context;

  let body: Record<string, unknown>;

  try {
    const parsed = await req.json();

    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      throw new Error("Invalid request.");
    }

    body = parsed as Record<string, unknown>;
  } catch {
    return json({
      success: false,
      error: {
        code: "INVALID_BODY",
        message: "A valid JSON object is required.",
      },
    }, 400);
  }

  const logoPath = clean(body.logo_path);

  if (
    !logoPath ||
    !logoPath.startsWith(`${institutionId}/`) ||
    logoPath.split("/").length !== 2 ||
    logoPath.includes("..") ||
    logoPath.includes("\\")
  ) {
    return json({
      success: false,
      error: {
        code: "INVALID_LOGO_PATH",
        message: "The institution logo path is invalid.",
      },
    }, 400);
  }

  const admin = getAdminClient();

  // Confirm that this user has the institution administrator role.
  const { data: membership, error: membershipError } = await admin
    .from("user_roles")
    .select("id, roles!inner(name)")
    .eq("user_id", user.id)
    .eq("institution_id", institutionId)
    .eq("roles.name", "institution_admin")
    .maybeSingle();

  if (membershipError || !membership) {
    return json({
      success: false,
      error: {
        code: "FORBIDDEN",
        message: "Institution administrator access is required.",
      },
    }, 403);
  }

  const filename = logoPath.split("/")[1];

  const { data: files, error: storageError } = await admin
    .storage
    .from(LOGO_BUCKET)
    .list(institutionId, {
      search: filename,
    });

  if (storageError || !files?.some((file) => file.name === filename)) {
    return json({
      success: false,
      error: {
        code: "LOGO_NOT_FOUND",
        message: "The uploaded logo could not be verified.",
      },
    }, 404);
  }

  const { data: publicData } = admin
    .storage
    .from(LOGO_BUCKET)
    .getPublicUrl(logoPath);

  const { data: institution, error: updateError } = await admin
    .from("institutions")
    .update({
      logo_url: publicData.publicUrl,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", institutionId)
    .select("id, name, logo_url")
    .maybeSingle();

  if (updateError || !institution) {
    console.error(
      "[Institution Registration] Logo update failed:",
      updateError?.message,
    );

    return json({
      success: false,
      error: {
        code: "LOGO_UPDATE_FAILED",
        message: "The institution logo could not be saved.",
      },
    }, 500);
  }

  return json({
    success: true,
    message: "Institution logo updated successfully.",
    data: institution,
  });
}
  


// ==========================================================
// INSTITUTION REGISTRATION ROUTE
// ==========================================================

function normalizeInstitutionPath(pathname: string): string {
  let path = pathname;

  // Remove Supabase Edge Function prefix.
  path = path.replace(
    /^\/functions\/v1\/api(?=\/|$)/,
    "",
  );

  // Remove an additional /api prefix if present.
  path = path.replace(
    /^\/api(?=\/|$)/,
    "",
  );

  // Remove trailing slashes.
  path = path.replace(/\/+$/, "");

  return path || "/";
}

export async function handleInstitutionRegistrationRoute(
  context: ApiContext,
  centralPath?: string,
): Promise<Response | null> {
  const { req } = context;

  const method = req.method.toUpperCase();

  // Use the exact path already calculated by the central router.
  const path = centralPath
    ? centralPath.replace(/^\/api(?=\/|$)/, "")
    : normalizeInstitutionPath(
        new URL(req.url).pathname,
      );

  console.log("[INSTITUTION ROUTER]", {
    method,
    path,
    originalUrl: req.url,
  });

  if (
    method === "POST" &&
    path === "/v1/institutions/register"
  ) {
    console.log("[INSTITUTION ROUTER] REGISTER MATCHED");

    return await registerInstitution(context);
  }

  const logoMatch = path.match(
    /^\/v1\/institutions\/([0-9a-f-]{36})\/logo$/i,
  );

  if (method === "PATCH" && logoMatch) {
    return await updateInstitutionLogo(
      context,
      logoMatch[1],
    );
  }

  return null;
}