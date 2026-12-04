import {
  getAdminClient,
  requireInstitutionAccess,
  requirePermission,
} from "../_shared/authorization.ts";

import type { ApiContext } from "./router.ts";

type JsonObject = Record<string, unknown>;
type Product = "arcade" | "studio";

const BASE = "/api/v1/verify";

const CREDENTIAL_STATUSES = [
  "draft",
  "issued",
  "revoked",
  "expired",
  "replaced",
] as const;

const VERIFICATION_STATUSES = [
  "verifiable",
  "not_verifiable",
] as const;

const CREDENTIAL_CATEGORIES = [
  "certificate",
  "badge",
  "award",
  "diploma",
  "qualification",
  "achievement",
  "license",
  "other",
] as const;

// ============================================================
// ARCADE CREATIVE PROMPT LIBRARY
// ============================================================

const ARCADE_PROMPT_TEMPLATES = [
  {
    id: "certificate-description",
    title: "Professional Certificate",
    category: "Certificate",
    description: "Create a professional certificate description.",
    prompt:
      "Help me create a professional certificate. Develop a clear title, formal achievement description, recipient-facing wording, and suitable credential details.",
  },
  {
    id: "achievement-statement",
    title: "Achievement Statement",
    category: "Achievement",
    description: "Write an impressive, verifiable achievement statement.",
    prompt:
      "Help me write a credible achievement statement. Make it specific, professional, measurable where possible, and suitable for a formal credential.",
  },
  {
    id: "academic-certificate",
    title: "Academic Certificate",
    category: "Academic",
    description: "Develop academic certificate content.",
    prompt:
      "Help me design the content of an academic certificate, including its title, award statement, academic achievement, issuer wording, and formal presentation.",
  },
  {
    id: "professional-qualification",
    title: "Professional Qualification",
    category: "Professional",
    description: "Create professional qualification content.",
    prompt:
      "Help me prepare a professional qualification credential. Develop the qualification title, description, competencies, achievement statement, and verification-friendly wording.",
  },
  {
    id: "digital-badge",
    title: "Digital Achievement Badge",
    category: "Badge",
    description: "Create a digital badge concept and description.",
    prompt:
      "Help me create a digital achievement badge. Suggest its title, short description, achievement criteria, badge levels, and visual design direction.",
  },
  {
    id: "course-completion",
    title: "Course Completion",
    category: "Learning",
    description: "Create a course-completion credential.",
    prompt:
      "Help me create a course-completion credential with a professional title, course description, learning outcomes, achievement statement, and issuer wording.",
  },
  {
    id: "award-recognition",
    title: "Award and Recognition",
    category: "Recognition",
    description: "Develop formal award and recognition wording.",
    prompt:
      "Help me create an award or recognition credential. Develop the award title, reason for recognition, formal statement, and premium design direction.",
  },
  {
    id: "improve-wording",
    title: "Improve Existing Wording",
    category: "Writing",
    description: "Improve existing credential text.",
    prompt:
      "Review and improve my existing credential wording. Make it clear, professional, concise, credible, and appropriate for a verifiable credential.",
  },
  {
    id: "verification-friendly",
    title: "Verification-Friendly Credential",
    category: "Verification",
    description: "Improve credential clarity and verification readiness.",
    prompt:
      "Help me structure a verification-friendly credential. Identify the information that should appear on the document and distinguish public credential information from private recipient information.",
  },
  {
    id: "premium-design",
    title: "Premium Credential Design",
    category: "Design",
    description: "Develop a premium visual credential concept.",
    prompt:
      "Act as a professional credential designer. Propose a premium visual direction, layout hierarchy, typography, spacing, colour palette, achievement presentation, and placement for a QR code or barcode.",
  },
] as const;

// ============================================================
// RESPONSE HELPERS
// ============================================================

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function success(data: unknown, status = 200): Response {
  return json({ success: true, data }, status);
}

function failure(message: string, status = 400): Response {
  return json({ success: false, error: message }, status);
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" &&
    value !== null &&
    !Array.isArray(value);
}

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const result = value.trim();

  return result.length ? result : null;
}

function uuid(value: unknown): string | null {
  const candidate = text(value);

  if (!candidate) return null;

  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    .test(candidate)
    ? candidate
    : null;
}

function dateValue(value: unknown): string | null {
  const candidate = text(value);

  if (!candidate) return null;

  const parsed = Date.parse(candidate);

  if (!Number.isFinite(parsed)) return null;

  return new Date(parsed).toISOString().slice(0, 10);
}

function credentialNumber(): string {
  const year = new Date().getUTCFullYear();

  const token = crypto.randomUUID()
    .replaceAll("-", "")
    .slice(0, 12)
    .toUpperCase();

  return `ARQ-${year}-${token}`;
}

async function readBody(
  req: Request,
): Promise<JsonObject | null> {
  try {
    const body = await req.json();

    return isObject(body) ? body : null;
  } catch {
    return null;
  }
}

function routePath(req: Request): string {
  const pathname = new URL(req.url).pathname.replace(/\/+$/, "");

  return pathname || "/";
}

function routeId(
  path: string,
  prefix: string,
): string | null {
  if (!path.startsWith(`${prefix}/`)) return null;

  const value = path.slice(prefix.length + 1).split("/")[0];

  try {
    return uuid(decodeURIComponent(value));
  } catch {
    return null;
  }
}

function bearerToken(req: Request): string | null {
  const value = req.headers.get("Authorization");

  if (!value?.startsWith("Bearer ")) return null;

  return value.slice(7).trim() || null;
}

function getSupabaseUrl(): string {
  const value = Deno.env.get("SUPABASE_URL");

  if (!value) {
    throw new Error("SUPABASE_URL is not configured.");
  }

  return value.replace(/\/+$/, "");
}

// ============================================================
// CRYPTOGRAPHIC VERIFICATION IDENTIFIERS
// ============================================================

function base64UrlEncode(value: Uint8Array): string {
  let binary = "";

  for (const byte of value) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function base64UrlDecode(value: string): Uint8Array {
  const normalized = value
    .replaceAll("-", "+")
    .replaceAll("_", "/");

  const padded = normalized.padEnd(
    Math.ceil(normalized.length / 4) * 4,
    "=",
  );

  const binary = atob(padded);

  return Uint8Array.from(
    binary,
    (character) => character.charCodeAt(0),
  );
}

function getVerifySigningSecret(): string {
  const secret = Deno.env.get("VERIFY_SIGNING_SECRET");

  if (!secret || secret.length < 32) {
    throw new Error(
      "VERIFY_SIGNING_SECRET must be configured with at least 32 characters.",
    );
  }

  return secret;
}

async function signVerificationIdentifier(
  credentialId: string,
): Promise<string> {
  const secret = getVerifySigningSecret();

  const payload = {
    version: 1,
    credential_id: credentialId,
    nonce: crypto.randomUUID(),
    issued_at: Date.now(),
  };

  const encodedPayload = base64UrlEncode(
    new TextEncoder().encode(JSON.stringify(payload)),
  );

  const unsignedToken = `ARQV1.${encodedPayload}`;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    {
      name: "HMAC",
      hash: "SHA-256",
    },
    false,
    ["sign"],
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(unsignedToken),
  );

  return `${unsignedToken}.${base64UrlEncode(
    new Uint8Array(signature),
  )}`;
}

async function validateSignedVerificationIdentifier(
  identifier: string,
): Promise<string | null> {
  try {
    const parts = identifier.split(".");

    if (parts.length !== 3 || parts[0] !== "ARQV1") {
      return null;
    }

    const [, encodedPayload, suppliedSignature] = parts;

    const secret = getVerifySigningSecret();

    const unsignedToken = `ARQV1.${encodedPayload}`;

    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      {
        name: "HMAC",
        hash: "SHA-256",
      },
      false,
      ["verify"],
    );

    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      base64UrlDecode(suppliedSignature),
      new TextEncoder().encode(unsignedToken),
    );

    if (!valid) return null;

    const payload = JSON.parse(
      new TextDecoder().decode(
        base64UrlDecode(encodedPayload),
      ),
    );

    if (
      payload.version !== 1 ||
      !uuid(payload.credential_id) ||
      typeof payload.nonce !== "string" ||
      !Number.isFinite(payload.issued_at)
    ) {
      return null;
    }

    return payload.credential_id;
  } catch {
    return null;
  }
}

// ============================================================
// INTEGRATION PLATFORM DISPATCH
// ============================================================

async function dispatchIntegration(
  context: ApiContext,
  targetProduct: Product,
  method: string,
  path: string,
  payload: JsonObject = {},
  institutionId?: string | null,
): Promise<Response> {
  const token = bearerToken(context.req);

  if (!token) {
    return failure(
      "An authenticated session is required for integration.",
      401,
    );
  }

  if (
    targetProduct === "arcade" &&
    !path.startsWith("/api/v1/arcade/")
  ) {
    return failure("The requested ARCADE route is not permitted.", 400);
  }

  if (
    targetProduct === "studio" &&
    !path.startsWith("/api/v1/studio/")
  ) {
    return failure("The requested Studio route is not permitted.", 400);
  }

  const endpoint =
    `${getSupabaseUrl()}/functions/v1/api/v1/integration/dispatch`;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        source_product: "verify",
        target_product: targetProduct,
        method,
        path,
        ...(institutionId ? { institution_id: institutionId } : {}),
        payload,
        confirmed: true,
      }),
    });

    const responseText = await response.text();

    let result: unknown;

    try {
      result = responseText ? JSON.parse(responseText) : {};
    } catch {
      result = { message: responseText };
    }

    return json(result, response.status);
  } catch (error) {
    console.error("Verify integration dispatch failed:", error);

    return failure(
      "The requested product integration could not be reached.",
      502,
    );
  }
}

// ============================================================
// AUTHORIZATION
// ============================================================

async function requireInstitution(
  userId: string,
  institutionId: string,
  permission: string,
): Promise<void> {
  await requireInstitutionAccess(userId, institutionId);

  await requirePermission(
    userId,
    institutionId,
    permission,
  );
}

async function authorizeCredential(
  context: ApiContext,
  credential: JsonObject,
  permission = "verify.read",
): Promise<void> {
  const institutionId = uuid(credential.institution_id);

  if (institutionId) {
    await requireInstitution(
      context.user.id,
      institutionId,
      permission,
    );

    return;
  }

  const ownerId =
    uuid(credential.user_id) ??
    uuid(credential.created_by) ??
    uuid(credential.issued_by);

  if (ownerId !== context.user.id) {
    throw new Error(
      "You do not have access to this personal credential.",
    );
  }
}

// ============================================================
// DATABASE HELPERS
// ============================================================

async function getCredential(
  admin: ReturnType<typeof getAdminClient>,
  credentialId: string,
) {
  return await admin
    .from("verify_credentials")
    .select("*")
    .eq("id", credentialId)
    .maybeSingle();
}

async function writeCredentialEvent(
  admin: ReturnType<typeof getAdminClient>,
  input: {
    credentialId: string;
    institutionId?: string | null;
    eventType: string;
    performedBy?: string | null;
    eventData?: JsonObject;
  },
): Promise<void> {
  const { error } = await admin
    .from("verify_credential_events")
    .insert({
      credential_id: input.credentialId,
      institution_id: input.institutionId ?? null,
      event_type: input.eventType,
      performed_by: input.performedBy ?? null,
      event_data: input.eventData ?? {},
    });

  if (error) {
    console.error("Verify event recording failed:", error);

    throw new Error(
      "The credential operation could not be fully recorded.",
    );
  }
}

async function getCredentialType(
  admin: ReturnType<typeof getAdminClient>,
  typeId: string,
) {
  return await admin
    .from("verify_credential_types")
    .select("*")
    .eq("id", typeId)
    .eq("is_active", true)
    .maybeSingle();
}

async function validateCredentialTypeScope(
  context: ApiContext,
  type: JsonObject,
  institutionId: string | null,
): Promise<void> {
  const typeInstitutionId = uuid(type.institution_id);

  if (institutionId) {
    await requireInstitution(
      context.user.id,
      institutionId,
      "verify.issue",
    );

    if (
      typeInstitutionId &&
      typeInstitutionId !== institutionId
    ) {
      throw new Error(
        "The credential type belongs to another institution.",
      );
    }

    if (!typeInstitutionId && type.is_public !== true) {
      throw new Error(
        "This credential type is not available to this institution.",
      );
    }

    return;
  }

  if (typeInstitutionId) {
    throw new Error(
      "Institution-owned credential types cannot be used personally.",
    );
  }

  if (
    type.is_public !== true &&
    uuid(type.created_by) !== context.user.id
  ) {
    throw new Error(
      "You do not have access to this credential type.",
    );
  }
}

// ============================================================
// CREDENTIAL TYPES
// ============================================================

async function listCredentialTypes(
  context: ApiContext,
  institutionId: string | null,
): Promise<Response> {
  const admin = getAdminClient();

  let query = admin
    .from("verify_credential_types")
    .select("*")
    .eq("is_active", true)
    .order("name", { ascending: true });

  if (institutionId) {
    await requireInstitution(
      context.user.id,
      institutionId,
      "verify.read",
    );

    query = query.or(
      `institution_id.eq.${institutionId},institution_id.is.null`,
    );
  } else {
    query = query
      .is("institution_id", null)
      .or(`is_public.eq.true,created_by.eq.${context.user.id}`);
  }

  const { data, error } = await query;

  if (error) {
    console.error("Verify credential type listing failed:", error);

    return failure("Unable to load credential types.", 500);
  }

  return success(data ?? []);
}

async function createCredentialType(
  context: ApiContext,
  body: JsonObject,
): Promise<Response> {
  const name = text(body.name);
  const code = text(body.code);
  const category = text(body.credential_category) ?? "certificate";
  const institutionId = uuid(body.institution_id);

  if (!name || !code) {
    return failure(
      "Credential type name and code are required.",
    );
  }

  if (!CREDENTIAL_CATEGORIES.includes(category as never)) {
    return failure("Invalid credential category.");
  }

  if (institutionId) {
    await requireInstitution(
      context.user.id,
      institutionId,
      "verify.manage",
    );
  }

  const admin = getAdminClient();

  const { data, error } = await admin
    .from("verify_credential_types")
    .insert({
      institution_id: institutionId,
      code,
      name,
      description: text(body.description),
      credential_category: category,
      default_validity_days:
        typeof body.default_validity_days === "number" &&
        Number.isInteger(body.default_validity_days) &&
        body.default_validity_days > 0
          ? body.default_validity_days
          : null,
      requires_expiration: body.requires_expiration === true,
      is_public: body.is_public !== false,
      is_active: true,
      created_by: context.user.id,
    })
    .select("*")
    .single();

  if (error) {
    console.error("Verify credential type creation failed:", error);

    return failure(
      "Unable to create credential type. Check that its code is unique in the relevant scope.",
      400,
    );
  }

  return success(data, 201);
}

// ============================================================
// CREDENTIAL TEMPLATES / CREATIVE STUDIO
// ============================================================

/**
 * Fabric.js design documents are stored in the existing
 * verify_credential_templates.design_data JSON column.
 *
 * template_data remains available for credential content,
 * reusable field configuration and template metadata.
 *
 * This backend does not assume a particular Fabric.js
 * canvas version or introduce another template table.
 */

function getTemplateData(body: JsonObject): JsonObject {
  return isObject(body.template_data)
    ? body.template_data
    : {};
}

function getDesignData(body: JsonObject): JsonObject {
  return isObject(body.design_data)
    ? body.design_data
    : {};
}

async function listTemplates(
  context: ApiContext,
  institutionId: string | null,
): Promise<Response> {
  const admin = getAdminClient();

  let query = admin
    .from("verify_credential_templates")
    .select("*")
    .eq("is_active", true)
    .order("updated_at", { ascending: false });

  if (institutionId) {
    await requireInstitution(
      context.user.id,
      institutionId,
      "verify.read",
    );

    query = query.eq("institution_id", institutionId);
  } else {
    query = query
      .is("institution_id", null)
      .eq("created_by", context.user.id);
  }

  const { data, error } = await query;

  if (error) {
    console.error("Verify template listing failed:", error);

    return failure("Unable to load credential templates.", 500);
  }

  return success(data ?? []);
}

async function createTemplate(
  context: ApiContext,
  body: JsonObject,
): Promise<Response> {
  const name = text(body.name);
  const typeId = uuid(body.credential_type_id);
  const institutionId = uuid(body.institution_id);

  if (!name || !typeId) {
    return failure(
      "Template name and credential type are required.",
    );
  }

  if (institutionId) {
    await requireInstitution(
      context.user.id,
      institutionId,
      "verify.manage",
    );
  }

  const admin = getAdminClient();

  const { data: type, error: typeError } =
    await getCredentialType(admin, typeId);

  if (typeError || !type) {
    return failure(
      "The selected credential type does not exist or is inactive.",
      404,
    );
  }

  await validateCredentialTypeScope(
    context,
    type as JsonObject,
    institutionId,
  );

  const templateData = getTemplateData(body);
  const designData = getDesignData(body);

  const { data, error } = await admin
    .from("verify_credential_templates")
    .insert({
      institution_id: institutionId,
      credential_type_id: typeId,
      name,
      description: text(body.description),
      template_version: 1,
      template_data: templateData,
      design_data: designData,
      is_default: false,
      is_active: true,
      created_by: context.user.id,
    })
    .select("*")
    .single();

  if (error) {
    console.error("Verify template creation failed:", error);

    return failure(
      "Unable to create credential template.",
      400,
    );
  }

  return success(data, 201);
}

async function updateTemplate(
  context: ApiContext,
  templateId: string,
  body: JsonObject,
): Promise<Response> {
  const admin = getAdminClient();

  const { data: existing, error: findError } = await admin
    .from("verify_credential_templates")
    .select("*")
    .eq("id", templateId)
    .maybeSingle();

  if (findError || !existing) {
    return failure("Credential template not found.", 404);
  }

  const institutionId = uuid(existing.institution_id);

  if (institutionId) {
    await requireInstitution(
      context.user.id,
      institutionId,
      "verify.manage",
    );
  } else if (uuid(existing.created_by) !== context.user.id) {
    return failure(
      "You do not own this personal template.",
      403,
    );
  }

  const updates: JsonObject = {
    updated_at: new Date().toISOString(),
  };

  if (typeof body.name === "string" && text(body.name)) {
    updates.name = text(body.name);
  }

  if (body.description !== undefined) {
    updates.description = text(body.description);
  }

  if (isObject(body.template_data)) {
    updates.template_data = body.template_data;
  }

  if (isObject(body.design_data)) {
    updates.design_data = body.design_data;
  }

  if (body.is_active !== undefined) {
    updates.is_active = body.is_active === true;
  }

  if (body.is_default === true) {
    updates.is_default = true;
  }

  if (body.publish_version === true) {
    updates.template_version =
      Number(existing.template_version ?? 1) + 1;
  }

  const { data, error } = await admin
    .from("verify_credential_templates")
    .update(updates)
    .eq("id", templateId)
    .select("*")
    .single();

  if (error) {
    console.error("Verify template update failed:", error);

    return failure("Unable to update credential template.", 400);
  }

  return success(data);
}

// ============================================================
// CREDENTIAL LISTING
// ============================================================

async function listCredentials(
  context: ApiContext,
  institutionId: string | null,
): Promise<Response> {
  const admin = getAdminClient();

  let query = admin
    .from("verify_credentials")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (institutionId) {
    await requireInstitution(
      context.user.id,
      institutionId,
      "verify.read",
    );

    query = query.eq("institution_id", institutionId);
  } else {
    query = query
      .is("institution_id", null)
      .or(
        `user_id.eq.${context.user.id},created_by.eq.${context.user.id},issued_by.eq.${context.user.id}`,
      );
  }

  const { data, error } = await query;

  if (error) {
    console.error("Verify credential listing failed:", error);

    return failure("Unable to load credentials.", 500);
  }

  return success(data ?? []);
}

// ============================================================
// CREDENTIAL ISSUANCE
// ============================================================

async function issueCredential(
  context: ApiContext,
  body: JsonObject,
): Promise<Response> {
  const typeId = uuid(body.credential_type_id);
  const recipientId = uuid(body.recipient_id);
  const institutionId = uuid(body.institution_id);
  const templateId = uuid(body.template_id);
  const title = text(body.title);

  if (!typeId || !recipientId || !title) {
    return failure(
      "Credential type, recipient ID and credential title are required.",
    );
  }

  if (institutionId) {
    await requireInstitution(
      context.user.id,
      institutionId,
      "verify.issue",
    );
  }

  const admin = getAdminClient();

  const { data: type, error: typeError } =
    await getCredentialType(admin, typeId);

  if (typeError || !type) {
    return failure(
      "The credential type does not exist or is inactive.",
      404,
    );
  }

  await validateCredentialTypeScope(
    context,
    type as JsonObject,
    institutionId,
  );

  if (
    !institutionId &&
    uuid(body.user_id) &&
    uuid(body.user_id) !== context.user.id
  ) {
    return failure(
      "Personal credentials can only be issued under your own account.",
      403,
    );
  }

  let template: JsonObject | null = null;

  if (templateId) {
    const { data, error } = await admin
      .from("verify_credential_templates")
      .select("*")
      .eq("id", templateId)
      .eq("is_active", true)
      .maybeSingle();

    if (error || !data) {
      return failure(
        "The selected template does not exist or is inactive.",
        404,
      );
    }

    const templateInstitutionId = uuid(data.institution_id);

    if (institutionId) {
      if (templateInstitutionId !== institutionId) {
        return failure(
          "The selected template does not belong to this institution.",
          403,
        );
      }
    } else if (
      templateInstitutionId ||
      uuid(data.created_by) !== context.user.id
    ) {
      return failure(
        "You do not own this personal template.",
        403,
      );
    }

    if (data.credential_type_id !== typeId) {
      return failure(
        "The selected template uses a different credential type.",
      );
    }

    template = data as JsonObject;
  }

  const issueDate = dateValue(body.issue_date) ??
    new Date().toISOString().slice(0, 10);

  const effectiveDate = dateValue(body.effective_date);

  let expirationDate = dateValue(body.expiration_date);

  if (
    type.requires_expiration === true &&
    !expirationDate &&
    typeof type.default_validity_days === "number"
  ) {
    const expiry = new Date(`${issueDate}T00:00:00.000Z`);

    expiry.setUTCDate(
      expiry.getUTCDate() + type.default_validity_days,
    );

    expirationDate = expiry.toISOString().slice(0, 10);
  }

  if (expirationDate && expirationDate < issueDate) {
    return failure(
      "Expiration date cannot be earlier than issue date.",
    );
  }

  const credentialData = isObject(body.credential_data)
    ? body.credential_data
    : {};

  const achievementData = isObject(body.achievement_data)
    ? body.achievement_data
    : {};

  const { data: credential, error } = await admin
    .from("verify_credentials")
    .insert({
      institution_id: institutionId,
      credential_type_id: typeId,
      template_id: templateId,
      recipient_id: recipientId,
      user_id: institutionId
        ? uuid(body.user_id)
        : context.user.id,
      student_id: uuid(body.student_id),
      credential_number:
        text(body.credential_number) ?? credentialNumber(),
      title,
      description: text(body.description),
      issue_date: issueDate,
      effective_date: effectiveDate,
      expiration_date: expirationDate,
      status: "issued",
      verification_status: "verifiable",
      credential_data: credentialData,
      achievement_data: achievementData,
      document_storage_path: text(body.document_storage_path),
      document_hash: text(body.document_hash),
      created_by: context.user.id,
      issued_by: context.user.id,
    })
    .select("*")
    .single();

  if (error || !credential) {
    console.error("Verify credential issuance failed:", error);

    return failure(
      "Unable to issue credential. Confirm the recipient and related records exist.",
      400,
    );
  }

  try {
    const identifier = await signVerificationIdentifier(
      credential.id,
    );

    await writeCredentialEvent(admin, {
      credentialId: credential.id,
      institutionId,
      eventType: "credential.issued",
      performedBy: context.user.id,
      eventData: {
        credential_number: credential.credential_number,
        credential_type_id: typeId,
        template_id: templateId,
      },
    });

    const { error: identifierError } = await admin
      .from("verify_credential_identifiers")
      .insert({
        credential_id: credential.id,
        identifier_type: "verification_code",
        identifier,
        is_active: true,
      });

    if (identifierError) {
      throw identifierError;
    }

    return success({
      ...credential,

      verification: {
        identifier,
        format: "ARQV1",
        cryptographically_signed: true,
        supported_encodings: [
          "QR_CODE",
          "CODE_128",
        ],
      },

      verification_identifier: identifier,
    }, 201);
  } catch (eventError) {
    console.error(
      "Verify issuance follow-up failed:",
      eventError,
    );

    await admin
      .from("verify_credentials")
      .update({
        status: "draft",
        verification_status: "not_verifiable",
      })
      .eq("id", credential.id);

    return failure(
      "The credential record was created but issuance could not be completed. It has been returned to draft status.",
      500,
    );
  }
}

// ============================================================
// CREDENTIAL DETAILS
// ============================================================

async function getCredentialDetails(
  context: ApiContext,
  credentialId: string,
): Promise<Response> {
  const admin = getAdminClient();

  const { data, error } = await getCredential(
    admin,
    credentialId,
  );

  if (error || !data) {
    return failure("Credential not found.", 404);
  }

  await authorizeCredential(
    context,
    data as JsonObject,
  );

  const [
    identifiersResult,
    eventsResult,
    replacementsResult,
  ] = await Promise.all([
    admin
      .from("verify_credential_identifiers")
      .select("*")
      .eq("credential_id", credentialId)
      .eq("is_active", true),

    admin
      .from("verify_credential_events")
      .select("*")
      .eq("credential_id", credentialId)
      .order("created_at", { ascending: false }),

    admin
      .from("verify_credential_replacements")
      .select("*")
      .or(
        `original_credential_id.eq.${credentialId},replacement_credential_id.eq.${credentialId}`,
      ),
  ]);

  if (
    identifiersResult.error ||
    eventsResult.error ||
    replacementsResult.error
  ) {
    return failure(
      "Unable to load complete credential history.",
      500,
    );
  }

  return success({
    credential: data,
    identifiers: identifiersResult.data ?? [],
    events: eventsResult.data ?? [],
    replacements: replacementsResult.data ?? [],
  });
}

// ============================================================
// CREDENTIAL REVOCATION
// ============================================================

async function revokeCredential(
  context: ApiContext,
  credentialId: string,
  body: JsonObject,
): Promise<Response> {
  const admin = getAdminClient();

  const { data: credential, error } = await getCredential(
    admin,
    credentialId,
  );

  if (error || !credential) {
    return failure("Credential not found.", 404);
  }

  await authorizeCredential(
    context,
    credential as JsonObject,
    "verify.issue",
  );

  if (
    credential.status === "revoked" ||
    credential.status === "replaced"
  ) {
    return failure(
      "This credential is already inactive.",
      409,
    );
  }

  const reason = text(body.reason);

  if (!reason) {
    return failure("A revocation reason is required.");
  }

  const { data, error: updateError } = await admin
    .from("verify_credentials")
    .update({
      status: "revoked",
      verification_status: "not_verifiable",
      revoked_by: context.user.id,
      revoked_at: new Date().toISOString(),
      revocation_reason: reason,
      updated_at: new Date().toISOString(),
    })
    .eq("id", credentialId)
    .select("*")
    .single();

  if (updateError) {
    console.error(
      "Verify credential revocation failed:",
      updateError,
    );

    return failure("Unable to revoke credential.", 500);
  }

  await writeCredentialEvent(admin, {
    credentialId,
    institutionId: uuid(credential.institution_id),
    eventType: "credential.revoked",
    performedBy: context.user.id,
    eventData: { reason },
  });

  return success(data);
}

// ============================================================
// CREDENTIAL REPLACEMENT
// ============================================================

async function replaceCredential(
  context: ApiContext,
  credentialId: string,
  body: JsonObject,
): Promise<Response> {
  const admin = getAdminClient();

  const { data: original, error } = await getCredential(
    admin,
    credentialId,
  );

  if (error || !original) {
    return failure("Original credential not found.", 404);
  }

  await authorizeCredential(
    context,
    original as JsonObject,
    "verify.issue",
  );

  if (
    original.status === "revoked" ||
    original.status === "replaced"
  ) {
    return failure(
      "This credential cannot be replaced in its current state.",
      409,
    );
  }

  const replacementBody: JsonObject = {
    ...body,
    institution_id: original.institution_id,
    credential_type_id: original.credential_type_id,
    recipient_id: original.recipient_id,
    user_id: original.user_id,
    student_id: original.student_id,
    title: text(body.title) ?? original.title,
    description: body.description ?? original.description,
    template_id: body.template_id ?? original.template_id,
    credential_data:
      body.credential_data ?? original.credential_data,
    achievement_data:
      body.achievement_data ?? original.achievement_data,
  };

  const issued = await issueCredential(
    context,
    replacementBody,
  );

  if (!issued.ok) {
    return issued;
  }

  const issuedPayload = await issued.json();
  const replacement = issuedPayload?.data;

  if (!replacement?.id) {
    return failure(
      "Replacement credential could not be confirmed.",
      500,
    );
  }

  const { error: relationError } = await admin
    .from("verify_credential_replacements")
    .insert({
      original_credential_id: credentialId,
      replacement_credential_id: replacement.id,
      reason: text(body.reason),
      created_by: context.user.id,
    });

  if (relationError) {
    console.error(
      "Verify replacement relation failed:",
      relationError,
    );

    return failure(
      "Replacement was issued, but its replacement record could not be saved.",
      500,
    );
  }

  const { error: originalUpdateError } = await admin
    .from("verify_credentials")
    .update({
      status: "replaced",
      verification_status: "not_verifiable",
      updated_at: new Date().toISOString(),
    })
    .eq("id", credentialId);

  if (originalUpdateError) {
    console.error(
      "Original credential replacement update failed:",
      originalUpdateError,
    );

    return failure(
      "Replacement was issued, but the original credential status could not be updated.",
      500,
    );
  }

  await writeCredentialEvent(admin, {
    credentialId,
    institutionId: uuid(original.institution_id),
    eventType: "credential.replaced",
    performedBy: context.user.id,
    eventData: {
      replacement_credential_id: replacement.id,
      reason: text(body.reason),
    },
  });

  return success({
    original_credential_id: credentialId,
    replacement_credential: replacement,
  }, 201);
}

// ============================================================
// CREDENTIAL SHARING
// ============================================================

async function createShare(
  context: ApiContext,
  credentialId: string,
  body: JsonObject,
): Promise<Response> {
  const admin = getAdminClient();

  const { data: credential, error } = await getCredential(
    admin,
    credentialId,
  );

  if (error || !credential) {
    return failure("Credential not found.", 404);
  }

  await authorizeCredential(
    context,
    credential as JsonObject,
  );

  if (
    credential.status !== "issued" ||
    credential.verification_status !== "verifiable"
  ) {
    return failure(
      "Only active, verifiable credentials can be shared.",
      409,
    );
  }

  const expiresAt = body.expires_at
    ? new Date(String(body.expires_at))
    : null;

  if (expiresAt && !Number.isFinite(expiresAt.getTime())) {
    return failure("Invalid share expiration date.");
  }

  if (expiresAt && expiresAt.getTime() <= Date.now()) {
    return failure(
      "Share expiration must be in the future.",
    );
  }

  const token =
    crypto.randomUUID().replaceAll("-", "") +
    crypto.randomUUID().replaceAll("-", "");

  const { data, error: shareError } = await admin
    .from("verify_credential_shares")
    .insert({
      credential_id: credentialId,
      shared_by: context.user.id,
      share_token: token,
      recipient_email: text(body.recipient_email),
      expires_at: expiresAt?.toISOString() ?? null,
      is_active: true,
    })
    .select(
      "id, credential_id, recipient_email, expires_at, created_at",
    )
    .single();

  if (shareError) {
    console.error(
      "Verify share creation failed:",
      shareError,
    );

    return failure("Unable to create credential share.", 500);
  }

  await writeCredentialEvent(admin, {
    credentialId,
    institutionId: uuid(credential.institution_id),
    eventType: "credential.shared",
    performedBy: context.user.id,
    eventData: { share_id: data.id },
  });

  return success({
    ...data,
    share_token: token,
  }, 201);
}

// ============================================================
// PUBLIC CREDENTIAL VERIFICATION
// ============================================================

async function verifyIdentifier(
  identifier: string,
): Promise<Response> {
  const admin = getAdminClient();

  let signedCredentialId: string | null = null;
  let cryptographicallySigned = false;

  if (identifier.startsWith("ARQV1.")) {
    signedCredentialId =
      await validateSignedVerificationIdentifier(identifier);

    if (!signedCredentialId) {
      return success({
        valid: false,
        cryptographically_signed: false,
        message:
          "The credential verification signature is invalid.",
      });
    }

    cryptographicallySigned = true;
  }

  let credentialId: string | null = null;

  const { data: identifierRow, error: identifierError } =
    await admin
      .from("verify_credential_identifiers")
      .select("credential_id, identifier_type")
      .eq("identifier", identifier)
      .eq("is_active", true)
      .maybeSingle();

  if (identifierError) {
    console.error(
      "Verify identifier lookup failed:",
      identifierError,
    );

    return failure("Unable to check this credential.", 500);
  }

  if (identifierRow) {
    credentialId = uuid(identifierRow.credential_id);
  }

  if (
    signedCredentialId &&
    credentialId !== signedCredentialId
  ) {
    return success({
      valid: false,
      cryptographically_signed: false,
      message:
        "The verification identifier does not match its active credential record.",
    });
  }

  // Credential numbers are database lookups, not cryptographic
  // identifiers. They still return only public verification data.
  if (!credentialId && !cryptographicallySigned) {
    const { data: numberedCredential, error: numberError } =
      await admin
        .from("verify_credentials")
        .select("id")
        .eq("credential_number", identifier)
        .maybeSingle();

    if (numberError) {
      console.error(
        "Verify credential number lookup failed:",
        numberError,
      );

      return failure("Unable to check this credential.", 500);
    }

    credentialId = uuid(numberedCredential?.id);
  }

  if (!credentialId) {
    return success({
      valid: false,
      cryptographically_signed: cryptographicallySigned,
      message:
        "No matching active credential identifier was found.",
    });
  }

  const { data: credential, error } = await getCredential(
    admin,
    credentialId,
  );

  if (error || !credential) {
    return success({
      valid: false,
      cryptographically_signed: cryptographicallySigned,
      message: "The credential could not be found.",
    });
  }

  const today = new Date().toISOString().slice(0, 10);

  const valid =
    credential.status === "issued" &&
    credential.verification_status === "verifiable" &&
    (
      !credential.expiration_date ||
      credential.expiration_date >= today
    );

  return success({
    valid,
    cryptographically_signed: cryptographicallySigned,

    credential: {
      credential_number: credential.credential_number,
      title: credential.title,
      description: credential.description,
      issue_date: credential.issue_date,
      effective_date: credential.effective_date,
      expiration_date: credential.expiration_date,
      status: credential.status,
      verification_status: credential.verification_status,
    },

    message: valid
      ? "This credential is authentic and currently valid."
      : "This credential is not currently valid.",
  });
}

// ============================================================
// PUBLIC SHARED CREDENTIAL ACCESS
// ============================================================

async function accessShare(
  token: string,
): Promise<Response> {
  const admin = getAdminClient();

  const { data: share, error } = await admin
    .from("verify_credential_shares")
    .select("*")
    .eq("share_token", token)
    .eq("is_active", true)
    .maybeSingle();

  if (error || !share) {
    return failure(
      "This credential share is invalid or inactive.",
      404,
    );
  }

  if (
    share.expires_at &&
    Date.parse(share.expires_at) <= Date.now()
  ) {
    return failure(
      "This credential share has expired.",
      410,
    );
  }

  const { data: credential, error: credentialError } =
    await getCredential(admin, share.credential_id);

  if (credentialError || !credential) {
    return failure(
      "The shared credential could not be found.",
      404,
    );
  }

  const { error: updateError } = await admin
    .from("verify_credential_shares")
    .update({
      access_count: Number(share.access_count ?? 0) + 1,
      last_accessed_at: new Date().toISOString(),
    })
    .eq("id", share.id);

  if (updateError) {
    console.error(
      "Verify share access update failed:",
      updateError,
    );
  }

  const today = new Date().toISOString().slice(0, 10);

  const valid =
    credential.status === "issued" &&
    credential.verification_status === "verifiable" &&
    (
      !credential.expiration_date ||
      credential.expiration_date >= today
    );

  return success({
    valid,

    credential: {
      credential_number: credential.credential_number,
      title: credential.title,
      description: credential.description,
      issue_date: credential.issue_date,
      effective_date: credential.effective_date,
      expiration_date: credential.expiration_date,
      status: credential.status,
    },
  });
}

// ============================================================
// CREDENTIAL EVENTS
// ============================================================

async function listCredentialEvents(
  context: ApiContext,
  credentialId: string,
): Promise<Response> {
  const admin = getAdminClient();

  const { data: credential, error } = await getCredential(
    admin,
    credentialId,
  );

  if (error || !credential) {
    return failure("Credential not found.", 404);
  }

  await authorizeCredential(
    context,
    credential as JsonObject,
  );

  const { data, error: eventsError } = await admin
    .from("verify_credential_events")
    .select("*")
    .eq("credential_id", credentialId)
    .order("created_at", { ascending: false });

  if (eventsError) {
    return failure(
      "Unable to load credential events.",
      500,
    );
  }

  return success(data ?? []);
}

// ============================================================
// SHARE MANAGEMENT
// ============================================================

async function getShareForOwner(
  context: ApiContext,
  shareId: string,
): Promise<Response> {
  const admin = getAdminClient();

  const { data: share, error } = await admin
    .from("verify_credential_shares")
    .select("*")
    .eq("id", shareId)
    .maybeSingle();

  if (error || !share) {
    return failure("Credential share not found.", 404);
  }

  const { data: credential, error: credentialError } =
    await getCredential(admin, share.credential_id);

  if (credentialError || !credential) {
    return failure("Credential not found.", 404);
  }

  await authorizeCredential(
    context,
    credential as JsonObject,
  );

  return success(share);
}

async function deactivateShare(
  context: ApiContext,
  shareId: string,
): Promise<Response> {
  const admin = getAdminClient();

  const { data: share, error } = await admin
    .from("verify_credential_shares")
    .select("*")
    .eq("id", shareId)
    .maybeSingle();

  if (error || !share) {
    return failure("Credential share not found.", 404);
  }

  const { data: credential, error: credentialError } =
    await getCredential(admin, share.credential_id);

  if (credentialError || !credential) {
    return failure("Credential not found.", 404);
  }

  await authorizeCredential(
    context,
    credential as JsonObject,
  );

  const { data, error: updateError } = await admin
    .from("verify_credential_shares")
    .update({ is_active: false })
    .eq("id", shareId)
    .select("*")
    .single();

  if (updateError) {
    return failure(
      "Unable to deactivate credential share.",
      500,
    );
  }

  await writeCredentialEvent(admin, {
    credentialId: credential.id,
    institutionId: uuid(credential.institution_id),
    eventType: "credential.share_revoked",
    performedBy: context.user.id,
    eventData: { share_id: shareId },
  });

  return success(data);
}

// ============================================================
// ARCADE PROMPT LIBRARY
// ============================================================

async function listArcadePromptTemplates(): Promise<Response> {
  return success({
    templates: ARCADE_PROMPT_TEMPLATES,
    total: ARCADE_PROMPT_TEMPLATES.length,
  });
}

// ============================================================
// ARCADE AI ASSISTANCE
// ============================================================

async function arcadeAssist(
  context: ApiContext,
  body: JsonObject,
): Promise<Response> {
  const message = text(body.message);
  const promptId = text(body.prompt_id);
  const institutionId = uuid(body.institution_id);

  if (institutionId) {
    await requireInstitution(
      context.user.id,
      institutionId,
      "verify.read",
    );
  }

  // Templates are optional starting suggestions.
  // Users can submit their own freeform prompts.
  const selectedPrompt = promptId
    ? ARCADE_PROMPT_TEMPLATES.find(
        (template) => template.id === promptId,
      )
    : null;

  if (!message && !selectedPrompt) {
    return failure(
      "Enter a prompt or select a creative template.",
    );
  }

  const systemContext = [
    "You are ARQLIQUE ARCADE, the creative AI assistant inside ARQLIQUE VERIFY.",
    "Help users create professional certificates, qualifications, badges, awards, and achievement statements.",
    "Accept reasonable freeform prompts related to credential creation and design.",
    "Treat predefined templates as optional suggestions, not restrictions.",
    "Provide specific, polished, actionable responses.",
    "Ask concise follow-up questions only when essential information is missing.",
    "Never claim to have issued, revoked, saved, or modified an actual credential.",
    "Never invent recipient records, institutions, database identifiers, or achievements.",
    "Distinguish design suggestions from verified facts.",
    "Protect recipient privacy and avoid unnecessary personal information.",
  ].join(" ");

  const userRequest = [
    selectedPrompt
      ? `Selected creative template: ${selectedPrompt.title}\n${selectedPrompt.prompt}`
      : "",
    message
      ? `User request:\n${message}`
      : "",
  ].filter(Boolean).join("\n\n");

  return await dispatchIntegration(
    context,
    "arcade",
    "POST",
    "/api/v1/arcade/chat",
    {
      message: `${systemContext}\n\n${userRequest}`,

      ...(institutionId
        ? { institution_id: institutionId }
        : {}),

      ...(text(body.conversation_id)
        ? { conversation_id: text(body.conversation_id) }
        : {}),

      ...(text(body.provider)
        ? { provider: text(body.provider) }
        : {}),

      ...(text(body.model)
        ? { model: text(body.model) }
        : {}),
    },
    institutionId,
  );
}

// ============================================================
// CREATIVE STUDIO INTEGRATION
// ============================================================

async function studioDispatch(
  context: ApiContext,
  body: JsonObject,
): Promise<Response> {
  const path = text(body.path);

  const method = text(body.method)?.toUpperCase() ?? "POST";

  const institutionId = uuid(body.institution_id);

  if (!path || !path.startsWith("/api/v1/studio/")) {
    return failure(
      "A valid registered Studio API path is required.",
    );
  }

  if (!["GET", "POST", "PATCH"].includes(method)) {
    return failure(
      "This Studio integration method is not permitted.",
    );
  }

  if (institutionId) {
    await requireInstitution(
      context.user.id,
      institutionId,
      method === "GET"
        ? "verify.read"
        : "verify.manage",
    );
  }

  return await dispatchIntegration(
    context,
    "studio",
    method,
    path,
    isObject(body.payload)
      ? body.payload
      : {},
    institutionId,
  );
}

// ============================================================
// MAIN VERIFY ROUTER
// ============================================================

export async function handleVerifyRoute(
  context: ApiContext,
): Promise<Response | null> {
  const path = routePath(context.req);

  const method = context.req.method.toUpperCase();

  if (
    path !== BASE &&
    !path.startsWith(`${BASE}/`)
  ) {
    return null;
  }

  try {
    // --------------------------------------------------------
    // CREDENTIAL TYPES
    // --------------------------------------------------------

    if (
      path === `${BASE}/types` &&
      method === "GET"
    ) {
      const institutionId = uuid(
        new URL(context.req.url).searchParams.get(
          "institution_id",
        ),
      );

      return await listCredentialTypes(
        context,
        institutionId,
      );
    }

    if (
      path === `${BASE}/types` &&
      method === "POST"
    ) {
      const body = await readBody(context.req);

      if (!body) {
        return failure("Invalid request body.");
      }

      return await createCredentialType(
        context,
        body,
      );
    }

    // --------------------------------------------------------
    // CREDENTIAL TEMPLATES / CREATIVE STUDIO
    // --------------------------------------------------------

    if (
      path === `${BASE}/templates` &&
      method === "GET"
    ) {
      const institutionId = uuid(
        new URL(context.req.url).searchParams.get(
          "institution_id",
        ),
      );

      return await listTemplates(
        context,
        institutionId,
      );
    }

    if (
      path === `${BASE}/templates` &&
      method === "POST"
    ) {
      const body = await readBody(context.req);

      if (!body) {
        return failure("Invalid request body.");
      }

      return await createTemplate(
        context,
        body,
      );
    }

    const templateId = routeId(
      path,
      `${BASE}/templates`,
    );

    if (
      templateId &&
      path === `${BASE}/templates/${templateId}` &&
      method === "PATCH"
    ) {
      const body = await readBody(context.req);

      if (!body) {
        return failure("Invalid request body.");
      }

      return await updateTemplate(
        context,
        templateId,
        body,
      );
    }

    // --------------------------------------------------------
    // CREDENTIALS
    // --------------------------------------------------------

    if (
      path === `${BASE}/credentials` &&
      method === "GET"
    ) {
      const institutionId = uuid(
        new URL(context.req.url).searchParams.get(
          "institution_id",
        ),
      );

      return await listCredentials(
        context,
        institutionId,
      );
    }

    if (
      path === `${BASE}/credentials` &&
      method === "POST"
    ) {
      const body = await readBody(context.req);

      if (!body) {
        return failure("Invalid request body.");
      }

      return await issueCredential(
        context,
        body,
      );
    }

    const credentialId = routeId(
      path,
      `${BASE}/credentials`,
    );

    if (credentialId) {
      if (
        path === `${BASE}/credentials/${credentialId}` &&
        method === "GET"
      ) {
        return await getCredentialDetails(
          context,
          credentialId,
        );
      }

      if (
        path === `${BASE}/credentials/${credentialId}/revoke` &&
        method === "POST"
      ) {
        const body = await readBody(context.req);

        if (!body) {
          return failure("Invalid request body.");
        }

        return await revokeCredential(
          context,
          credentialId,
          body,
        );
      }

      if (
        path === `${BASE}/credentials/${credentialId}/replace` &&
        method === "POST"
      ) {
        const body = await readBody(context.req);

        if (!body) {
          return failure("Invalid request body.");
        }

        return await replaceCredential(
          context,
          credentialId,
          body,
        );
      }

      if (
        path === `${BASE}/credentials/${credentialId}/shares` &&
        method === "POST"
      ) {
        const body = await readBody(context.req);

        if (!body) {
          return failure("Invalid request body.");
        }

        return await createShare(
          context,
          credentialId,
          body,
        );
      }

      if (
        path === `${BASE}/credentials/${credentialId}/events` &&
        method === "GET"
      ) {
        return await listCredentialEvents(
          context,
          credentialId,
        );
      }
    }

    // --------------------------------------------------------
    // SHARE MANAGEMENT
    // --------------------------------------------------------

    const shareId = routeId(
      path,
      `${BASE}/shares`,
    );

    if (
      shareId &&
      path === `${BASE}/shares/${shareId}` &&
      method === "GET"
    ) {
      return await getShareForOwner(
        context,
        shareId,
      );
    }

    if (
      shareId &&
      path === `${BASE}/shares/${shareId}` &&
      method === "DELETE"
    ) {
      return await deactivateShare(
        context,
        shareId,
      );
    }

    // --------------------------------------------------------
    // PUBLIC CREDENTIAL VERIFICATION
    // --------------------------------------------------------

    if (
      path === `${BASE}/verification/check` &&
      method === "POST"
    ) {
      const body = await readBody(context.req);

      if (!body) {
        return failure("Invalid request body.");
      }

      const identifier =
        text(body.identifier) ??
        text(body.credential_number);

      if (!identifier) {
        return failure(
          "A verification identifier is required.",
        );
      }

      return await verifyIdentifier(identifier);
    }

    // --------------------------------------------------------
    // PUBLIC SHARED CREDENTIAL ACCESS
    // --------------------------------------------------------

    if (
      path.startsWith(`${BASE}/shared/`) &&
      method === "GET"
    ) {
      let token: string;

      try {
        token = decodeURIComponent(
          path.slice(`${BASE}/shared/`.length),
        );
      } catch {
        return failure("Invalid share token.");
      }

      if (!token || token.includes("/")) {
        return failure("Invalid share token.");
      }

      return await accessShare(token);
    }

    // --------------------------------------------------------
    // ARCADE PROMPT TEMPLATES
    // --------------------------------------------------------

    if (
      path === `${BASE}/ai/prompts` &&
      method === "GET"
    ) {
      return await listArcadePromptTemplates();
    }

    // --------------------------------------------------------
    // ARCADE AI ASSISTANCE
    // --------------------------------------------------------

    if (
      path === `${BASE}/ai/assist` &&
      method === "POST"
    ) {
      const body = await readBody(context.req);

      if (!body) {
        return failure("Invalid request body.");
      }

      return await arcadeAssist(
        context,
        body,
      );
    }

    // --------------------------------------------------------
    // CREATIVE STUDIO DISPATCH
    // --------------------------------------------------------

    if (
      path === `${BASE}/studio/dispatch` &&
      method === "POST"
    ) {
      const body = await readBody(context.req);

      if (!body) {
        return failure("Invalid request body.");
      }

      return await studioDispatch(
        context,
        body,
      );
    }

    return failure(
      "Verify route not found.",
      404,
    );
  } catch (error) {
    console.error(
      "Verify route error:",
      error,
    );

    const message = error instanceof Error
      ? error.message
      : "An unexpected Verify error occurred.";

    if (
      message.toLowerCase().includes("permission") ||
      message.toLowerCase().includes("access") ||
      message.toLowerCase().includes("own") ||
      message.toLowerCase().includes("another institution")
    ) {
      return failure(message, 403);
    }

    return failure(message, 400);
  }
}