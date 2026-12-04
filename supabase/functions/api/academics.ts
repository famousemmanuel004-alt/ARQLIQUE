import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import {
  requireInstitutionAccess,
  requirePermission,
} from "../_shared/authorization.ts";

import type { ApiContext } from "./router.ts";

/**
 * ARQLIQUE ACADEMICS
 *
 * Core institutional administration API.
 *
 * Architecture:
 *
 * Frontend
 *    |
 * API Router
 *    |
 * Academics API
 *    |
 *    +---- Academics-owned institutional records
 *    |
 *    +---- Integration Platform (cross-product communication)
 *
 * Academics must never communicate directly with other product APIs.
 * All cross-product requests must pass through Integration.
 */

type JsonObject = Record<string, unknown>;

type AcademicSession = {
  id: string;
  institution_id: string;
  name: string;
  start_date: string;
  end_date: string;
  status: string;
  is_current: boolean;
  is_active: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

type AcademicTerm = {
  id: string;
  institution_id: string;
  academic_session_id: string;
  name: string;
  term_number: number;
  term_type: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  is_active: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

const BASE = "/api/v1/academics";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SESSION_STATUSES = [
  "upcoming",
  "active",
  "completed",
] as const;

const SESSION_FIELDS = new Set([
  "name",
  "start_date",
  "end_date",
  "status",
  "is_current",
  "is_active",
]);

const TERM_FIELDS = new Set([
  "academic_session_id",
  "name",
  "term_number",
  "term_type",
  "start_date",
  "end_date",
  "is_current",
  "is_active",
]);

// ---------------------------------------------------------
// RESPONSE HELPERS
// ---------------------------------------------------------

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function success(data: unknown, status = 200): Response {
  return json(
    {
      success: true,
      data,
    },
    status,
  );
}

function failure(
  message: string,
  status: number,
  code: string,
): Response {
  return json(
    {
      success: false,
      error: {
        code,
        message,
      },
    },
    status,
  );
}

// ---------------------------------------------------------
// GENERAL VALIDATION
// ---------------------------------------------------------

function normalizePath(pathname: string): string {
  const functionPrefix = "/functions/v1/api";

  let path = pathname.replace(/\/+$/, "");

  if (path === functionPrefix) {
    path = "/";
  } else if (path.startsWith(`${functionPrefix}/`)) {
    path = path.slice(functionPrefix.length);
  }

  if (path === "/v1") {
    path = "/api/v1";
  } else if (path.startsWith("/v1/")) {
    path = `/api${path}`;
  }

  return path || "/";
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    UUID_PATTERN.test(value);
}

function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" &&
    value !== null &&
    !Array.isArray(value);
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" &&
    value.trim().length > 0;
}

function isValidDate(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value;
}

function validDateRange(
  startDate: unknown,
  endDate: unknown,
): boolean {
  return isValidDate(startDate) &&
    isValidDate(endDate) &&
    startDate < endDate;
}

function getInstitutionId(url: URL): string | null {
  const institutionId = url.searchParams.get("institution_id");

  return isUuid(institutionId) ? institutionId : null;
}

// ---------------------------------------------------------
// AUTHENTICATED DATABASE CLIENT
// ---------------------------------------------------------

function getAuthenticatedClient(req: Request) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const authorization = req.headers.get("Authorization");

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Supabase configuration is missing.");
  }

  if (!authorization?.startsWith("Bearer ")) {
    throw new Error("Authentication is required.");
  }

  return createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: {
        Authorization: authorization,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

// ---------------------------------------------------------
// INTEGRATION PLATFORM BRIDGE
// ---------------------------------------------------------

export type AcademicsIntegrationRequest = {
  target_product: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  institution_id?: string;
  payload?: JsonObject;
  confirmed?: boolean;
};

export type AcademicsIntegrationResult = {
  success: boolean;
  integration?: {
    request_id?: string;
    source_product?: string;
    target_product?: string;
    execution_status?: string;
    verified?: boolean;
    latency_ms?: number;
  };
  data?: unknown;
  error?: unknown;
};

/**
 * The ONLY supported server-side bridge for Academics
 * to communicate with other ARQLIQUE products.
 *
 * This calls the central API router's Integration endpoint.
 *
 * It does not call Learn, Assess, Verify, ARQLIQUEPAY,
 * Trailer or any other product directly.
 *
 * Destination products retain their own authorization,
 * business logic and database security.
 */
export async function dispatchAcademicsIntegration(
  req: Request,
  userId: string,
  input: AcademicsIntegrationRequest,
): Promise<AcademicsIntegrationResult> {
  if (!userId) {
    throw new Error("Authenticated user is required.");
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const authorization = req.headers.get("Authorization");

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Supabase configuration is missing.");
  }

  if (!authorization?.startsWith("Bearer ")) {
    throw new Error("Authentication is required.");
  }

  const targetProduct = input.target_product.trim().toLowerCase();

  if (
    !/^[a-z][a-z0-9_]*$/.test(targetProduct) ||
    targetProduct === "academics" ||
    targetProduct === "integration"
  ) {
    throw new Error("Invalid Integration destination product.");
  }

  const method = input.method.toUpperCase();

  if (
    !["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method)
  ) {
    throw new Error("Unsupported Integration HTTP method.");
  }

  if (
    typeof input.path !== "string" ||
    !input.path.startsWith("/api/v1/") ||
    input.path.length > 2048 ||
    input.path.includes("\\") ||
    /[\r\n]/.test(input.path) ||
    input.path.split("?")[0].split("/").some(
      (part) => part === "." || part === "..",
    )
  ) {
    throw new Error("Invalid Integration destination path.");
  }

  if (
    input.institution_id !== undefined &&
    !isUuid(input.institution_id)
  ) {
    throw new Error("Invalid institution_id.");
  }

  if (
    method !== "GET" &&
    input.confirmed !== true
  ) {
    throw new Error(
      "Integration write operations require explicit confirmation.",
    );
  }

  if (method === "GET" && input.payload !== undefined) {
    throw new Error("GET requests cannot include a payload.");
  }

  if (
    input.payload !== undefined &&
    !isRecord(input.payload)
  ) {
    throw new Error("Integration payload must be a JSON object.");
  }

  const integrationUrl =
    `${supabaseUrl.replace(/\/+$/, "")}` +
    "/functions/v1/api/api/v1/integration/dispatch";

  const requestBody: JsonObject = {
    source_product: "academics",
    target_product: targetProduct,
    method,
    path: input.path,
  };

  if (input.institution_id) {
    requestBody.institution_id = input.institution_id;
  }

  if (input.payload !== undefined) {
    requestBody.payload = input.payload;
  }

  if (method !== "GET") {
    requestBody.confirmed = input.confirmed === true;
  }

  const response = await fetch(integrationUrl, {
    method: "POST",
    headers: {
      Authorization: authorization,
      apikey: supabaseAnonKey,
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Request-Id": crypto.randomUUID(),
    },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(30000),
  });

  const responseText = await response.text();

  let result: unknown;

  try {
    result = responseText ? JSON.parse(responseText) : null;
  } catch {
    throw new Error(
      "Integration returned an invalid JSON response.",
    );
  }

  if (!isRecord(result)) {
    throw new Error("Integration returned an invalid response.");
  }

  if (!response.ok || result.success !== true) {
    throw new Error(
      "The Integration Platform could not complete the request.",
    );
  }

  return result as AcademicsIntegrationResult;
}

// ---------------------------------------------------------
// DATABASE ERROR HANDLING
// ---------------------------------------------------------

function databaseError(
  error: { code?: string; message?: string },
): Response {
  console.error("[ARQLIQUE Academics] Database error:", {
    code: error.code,
    message: error.message,
  });

  if (error.code === "23505") {
    return failure(
      "A record with these unique values already exists.",
      409,
      "DUPLICATE_RECORD",
    );
  }

  if (error.code === "23503") {
    return failure(
      "The requested relationship does not exist or is invalid.",
      400,
      "INVALID_RELATIONSHIP",
    );
  }

  if (error.code === "23514" || error.code === "22P02") {
    return failure(
      "The supplied data violates a database constraint.",
      400,
      "INVALID_DATA",
    );
  }

  if (error.code === "42501") {
    return failure(
      "You do not have permission to perform this operation.",
      403,
      "FORBIDDEN",
    );
  }

  return failure(
    "The database operation could not be completed.",
    500,
    "DATABASE_ERROR",
  );
}

// ---------------------------------------------------------
// REQUEST BODY
// ---------------------------------------------------------

async function parseBody(
  req: Request,
): Promise<JsonObject | Response> {
  let body: unknown;

  try {
    body = await req.json();
  } catch {
    return failure(
      "A valid JSON request body is required.",
      400,
      "INVALID_JSON",
    );
  }

  if (!isRecord(body)) {
    return failure(
      "The request body must be a JSON object.",
      400,
      "INVALID_BODY",
    );
  }

  return body;
}

function validateFields(
  body: JsonObject,
  allowedFields: Set<string>,
): string | null {
  const unknownFields = Object.keys(body).filter(
    (key) => !allowedFields.has(key),
  );

  return unknownFields.length > 0
    ? `Unsupported field(s): ${unknownFields.join(", ")}.`
    : null;
}

// ---------------------------------------------------------
// INSTITUTION AUTHORIZATION
// ---------------------------------------------------------

async function authorizeInstitution(
  userId: string,
  institutionId: string,
  permission: string,
): Promise<Response | null> {
  try {
    await requireInstitutionAccess(userId, institutionId);

    await requirePermission(
      userId,
      institutionId,
      permission,
    );

    return null;
  } catch (error) {
    console.error(
      "[ARQLIQUE Academics] Authorization failed:",
      error instanceof Error ? error.message : String(error),
    );

    return failure(
      "You are not authorized to perform this operation for this institution.",
      403,
      "FORBIDDEN",
    );
  }
}

// ---------------------------------------------------------
// SESSION VALIDATION
// ---------------------------------------------------------

function validateSession(
  body: JsonObject,
  partial = false,
): string | null {
  if (!partial || "name" in body) {
    if (
      !isNonEmptyString(body.name) ||
      body.name.trim().length > 150
    ) {
      return "name must contain 1–150 characters.";
    }
  }

  if (!partial || "start_date" in body) {
    if (!isValidDate(body.start_date)) {
      return "start_date must be a valid YYYY-MM-DD date.";
    }
  }

  if (!partial || "end_date" in body) {
    if (!isValidDate(body.end_date)) {
      return "end_date must be a valid YYYY-MM-DD date.";
    }
  }

  if (
    "start_date" in body &&
    "end_date" in body &&
    !validDateRange(body.start_date, body.end_date)
  ) {
    return "start_date must be earlier than end_date.";
  }

  if (
    "status" in body &&
    (
      typeof body.status !== "string" ||
      !SESSION_STATUSES.includes(
        body.status as typeof SESSION_STATUSES[number],
      )
    )
  ) {
    return "status must be upcoming, active, or completed.";
  }

  if ("is_current" in body && !isBoolean(body.is_current)) {
    return "is_current must be a boolean.";
  }

  if ("is_active" in body && !isBoolean(body.is_active)) {
    return "is_active must be a boolean.";
  }

  return null;
}

// ---------------------------------------------------------
// TERM VALIDATION
// ---------------------------------------------------------

function validateTerm(
  body: JsonObject,
  partial = false,
): string | null {
  if ("academic_session_id" in body || !partial) {
    if (!isUuid(body.academic_session_id)) {
      return "academic_session_id must be a valid UUID.";
    }
  }

  if (!partial || "name" in body) {
    if (
      !isNonEmptyString(body.name) ||
      body.name.trim().length > 150
    ) {
      return "name must contain 1–150 characters.";
    }
  }

  if (!partial || "term_number" in body) {
    if (
      typeof body.term_number !== "number" ||
      !Number.isSafeInteger(body.term_number) ||
      body.term_number <= 0 ||
      body.term_number > 32767
    ) {
      return "term_number must be a positive integer no greater than 32767.";
    }
  }

  if (!partial || "term_type" in body) {
    if (!isNonEmptyString(body.term_type)) {
      return "term_type must be a non-empty string.";
    }
  }

  if (!partial || "start_date" in body) {
    if (!isValidDate(body.start_date)) {
      return "start_date must be a valid YYYY-MM-DD date.";
    }
  }

  if (!partial || "end_date" in body) {
    if (!isValidDate(body.end_date)) {
      return "end_date must be a valid YYYY-MM-DD date.";
    }
  }

  if (
    "start_date" in body &&
    "end_date" in body &&
    !validDateRange(body.start_date, body.end_date)
  ) {
    return "start_date must be earlier than end_date.";
  }

  if ("is_current" in body && !isBoolean(body.is_current)) {
    return "is_current must be a boolean.";
  }

  if ("is_active" in body && !isBoolean(body.is_active)) {
    return "is_active must be a boolean.";
  }

  return null;
}

// ---------------------------------------------------------
// SESSION RELATIONSHIP VALIDATION
// ---------------------------------------------------------

async function sessionBelongsToInstitution(
  client: ReturnType<typeof getAuthenticatedClient>,
  sessionId: string,
  institutionId: string,
): Promise<boolean | Response> {
  const { data, error } = await client
    .from("academic_sessions")
    .select("id")
    .eq("id", sessionId)
    .eq("institution_id", institutionId)
    .maybeSingle();

  if (error) {
    return databaseError(error);
  }

  return data !== null;
}

// ---------------------------------------------------------
// ACADEMIC SESSIONS
// ---------------------------------------------------------

async function listSessions(
  client: ReturnType<typeof getAuthenticatedClient>,
  institutionId: string,
  url: URL,
): Promise<Response> {
  let query = client
    .from("academic_sessions")
    .select("*")
    .eq("institution_id", institutionId);

  const active = url.searchParams.get("is_active");
  const status = url.searchParams.get("status");

  if (active !== null) {
    if (active !== "true" && active !== "false") {
      return failure(
        "is_active must be true or false.",
        400,
        "INVALID_QUERY",
      );
    }

    query = query.eq("is_active", active === "true");
  }

  if (status !== null) {
    if (
      !SESSION_STATUSES.includes(
        status as typeof SESSION_STATUSES[number],
      )
    ) {
      return failure(
        "Invalid academic session status.",
        400,
        "INVALID_QUERY",
      );
    }

    query = query.eq("status", status);
  }

  const { data, error } = await query
    .order("start_date", { ascending: false });

  if (error) {
    return databaseError(error);
  }

  return json({
    success: true,
    data: data as AcademicSession[],
    count: data?.length ?? 0,
  });
}

async function createSession(
  client: ReturnType<typeof getAuthenticatedClient>,
  userId: string,
  institutionId: string,
  req: Request,
): Promise<Response> {
  const parsed = await parseBody(req);

  if (parsed instanceof Response) return parsed;

  const fieldError = validateFields(parsed, SESSION_FIELDS);

  if (fieldError) {
    return failure(fieldError, 400, "INVALID_FIELDS");
  }

  const validationError = validateSession(parsed);

  if (validationError) {
    return failure(validationError, 400, "VALIDATION_ERROR");
  }

  const now = new Date().toISOString();

  const payload = {
    name: (parsed.name as string).trim(),
    start_date: parsed.start_date,
    end_date: parsed.end_date,
    status: parsed.status ?? "upcoming",
    is_current: parsed.is_current ?? false,
    is_active: parsed.is_active ?? true,
    institution_id: institutionId,
    created_by: userId,
    updated_by: userId,
    created_at: now,
    updated_at: now,
  };

  const { data, error } = await client
    .from("academic_sessions")
    .insert(payload)
    .select("*")
    .single();

  if (error) return databaseError(error);

  return success(data as AcademicSession, 201);
}

async function getSession(
  client: ReturnType<typeof getAuthenticatedClient>,
  institutionId: string,
  sessionId: string,
): Promise<Response> {
  const { data, error } = await client
    .from("academic_sessions")
    .select("*")
    .eq("id", sessionId)
    .eq("institution_id", institutionId)
    .maybeSingle();

  if (error) return databaseError(error);

  if (!data) {
    return failure(
      "Academic session not found.",
      404,
      "SESSION_NOT_FOUND",
    );
  }

  return success(data as AcademicSession);
}

async function updateSession(
  client: ReturnType<typeof getAuthenticatedClient>,
  userId: string,
  institutionId: string,
  sessionId: string,
  req: Request,
): Promise<Response> {
  const parsed = await parseBody(req);

  if (parsed instanceof Response) return parsed;

  if (Object.keys(parsed).length === 0) {
    return failure(
      "Provide at least one field to update.",
      400,
      "EMPTY_UPDATE",
    );
  }

  const fieldError = validateFields(parsed, SESSION_FIELDS);

  if (fieldError) {
    return failure(fieldError, 400, "INVALID_FIELDS");
  }

  const validationError = validateSession(parsed, true);

  if (validationError) {
    return failure(validationError, 400, "VALIDATION_ERROR");
  }

  if ("start_date" in parsed || "end_date" in parsed) {
    const { data: existing, error: readError } = await client
      .from("academic_sessions")
      .select("start_date,end_date")
      .eq("id", sessionId)
      .eq("institution_id", institutionId)
      .maybeSingle();

    if (readError) return databaseError(readError);

    if (!existing) {
      return failure(
        "Academic session not found.",
        404,
        "SESSION_NOT_FOUND",
      );
    }

    const startDate = parsed.start_date ?? existing.start_date;
    const endDate = parsed.end_date ?? existing.end_date;

    if (!validDateRange(startDate, endDate)) {
      return failure(
        "start_date must be earlier than end_date.",
        400,
        "VALIDATION_ERROR",
      );
    }
  }

  const payload: JsonObject = {
    ...parsed,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  };

  if (typeof payload.name === "string") {
    payload.name = payload.name.trim();
  }

  const { data, error } = await client
    .from("academic_sessions")
    .update(payload)
    .eq("id", sessionId)
    .eq("institution_id", institutionId)
    .select("*")
    .maybeSingle();

  if (error) return databaseError(error);

  if (!data) {
    return failure(
      "Academic session not found or update not permitted.",
      404,
      "SESSION_NOT_FOUND",
    );
  }

  return success(data as AcademicSession);
}

// ---------------------------------------------------------
// ACADEMIC TERMS
// ---------------------------------------------------------

async function listTerms(
  client: ReturnType<typeof getAuthenticatedClient>,
  institutionId: string,
  url: URL,
): Promise<Response> {
  let query = client
    .from("academic_terms")
    .select("*")
    .eq("institution_id", institutionId);

  const sessionId = url.searchParams.get("academic_session_id");
  const active = url.searchParams.get("is_active");

  if (sessionId !== null) {
    if (!isUuid(sessionId)) {
      return failure(
        "academic_session_id must be a valid UUID.",
        400,
        "INVALID_QUERY",
      );
    }

    query = query.eq("academic_session_id", sessionId);
  }

  if (active !== null) {
    if (active !== "true" && active !== "false") {
      return failure(
        "is_active must be true or false.",
        400,
        "INVALID_QUERY",
      );
    }

    query = query.eq("is_active", active === "true");
  }

  const { data, error } = await query
    .order("term_number", { ascending: true });

  if (error) return databaseError(error);

  return json({
    success: true,
    data: data as AcademicTerm[],
    count: data?.length ?? 0,
  });
}

async function createTerm(
  client: ReturnType<typeof getAuthenticatedClient>,
  userId: string,
  institutionId: string,
  req: Request,
): Promise<Response> {
  const parsed = await parseBody(req);

  if (parsed instanceof Response) return parsed;

  const fieldError = validateFields(parsed, TERM_FIELDS);

  if (fieldError) {
    return failure(fieldError, 400, "INVALID_FIELDS");
  }

  const validationError = validateTerm(parsed);

  if (validationError) {
    return failure(validationError, 400, "VALIDATION_ERROR");
  }

  const sessionCheck = await sessionBelongsToInstitution(
    client,
    parsed.academic_session_id as string,
    institutionId,
  );

  if (sessionCheck instanceof Response) return sessionCheck;

  if (!sessionCheck) {
    return failure(
      "The academic session does not belong to this institution or does not exist.",
      400,
      "INVALID_SESSION",
    );
  }

  const now = new Date().toISOString();

  const payload = {
    institution_id: institutionId,
    academic_session_id: parsed.academic_session_id,
    name: (parsed.name as string).trim(),
    term_number: parsed.term_number,
    term_type: parsed.term_type,
    start_date: parsed.start_date,
    end_date: parsed.end_date,
    is_current: parsed.is_current ?? false,
    is_active: parsed.is_active ?? true,
    created_by: userId,
    updated_by: userId,
    created_at: now,
    updated_at: now,
  };

  const { data, error } = await client
    .from("academic_terms")
    .insert(payload)
    .select("*")
    .single();

  if (error) return databaseError(error);

  return success(data as AcademicTerm, 201);
}

async function getTerm(
  client: ReturnType<typeof getAuthenticatedClient>,
  institutionId: string,
  termId: string,
): Promise<Response> {
  const { data, error } = await client
    .from("academic_terms")
    .select("*")
    .eq("id", termId)
    .eq("institution_id", institutionId)
    .maybeSingle();

  if (error) return databaseError(error);

  if (!data) {
    return failure(
      "Academic term not found.",
      404,
      "TERM_NOT_FOUND",
    );
  }

  return success(data as AcademicTerm);
}

async function updateTerm(
  client: ReturnType<typeof getAuthenticatedClient>,
  userId: string,
  institutionId: string,
  termId: string,
  req: Request,
): Promise<Response> {
  const parsed = await parseBody(req);

  if (parsed instanceof Response) return parsed;

  if (Object.keys(parsed).length === 0) {
    return failure(
      "Provide at least one field to update.",
      400,
      "EMPTY_UPDATE",
    );
  }

  const fieldError = validateFields(parsed, TERM_FIELDS);

  if (fieldError) {
    return failure(fieldError, 400, "INVALID_FIELDS");
  }

  const validationError = validateTerm(parsed, true);

  if (validationError) {
    return failure(validationError, 400, "VALIDATION_ERROR");
  }

  const { data: existing, error: readError } = await client
    .from("academic_terms")
    .select("academic_session_id,start_date,end_date")
    .eq("id", termId)
    .eq("institution_id", institutionId)
    .maybeSingle();

  if (readError) return databaseError(readError);

  if (!existing) {
    return failure(
      "Academic term not found.",
      404,
      "TERM_NOT_FOUND",
    );
  }

  const sessionId = parsed.academic_session_id ??
    existing.academic_session_id;

  if (sessionId !== existing.academic_session_id) {
    const sessionCheck = await sessionBelongsToInstitution(
      client,
      sessionId as string,
      institutionId,
    );

    if (sessionCheck instanceof Response) return sessionCheck;

    if (!sessionCheck) {
      return failure(
        "The academic session does not belong to this institution or does not exist.",
        400,
        "INVALID_SESSION",
      );
    }
  }

  const startDate = parsed.start_date ?? existing.start_date;
  const endDate = parsed.end_date ?? existing.end_date;

  if (!validDateRange(startDate, endDate)) {
    return failure(
      "start_date must be earlier than end_date.",
      400,
      "VALIDATION_ERROR",
    );
  }

  const payload: JsonObject = {
    ...parsed,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  };

  if (typeof payload.name === "string") {
    payload.name = payload.name.trim();
  }

  const { data, error } = await client
    .from("academic_terms")
    .update(payload)
    .eq("id", termId)
    .eq("institution_id", institutionId)
    .select("*")
    .maybeSingle();

  if (error) return databaseError(error);

  if (!data) {
    return failure(
      "Academic term not found or update not permitted.",
      404,
      "TERM_NOT_FOUND",
    );
  }

  return success(data as AcademicTerm);
}

// ---------------------------------------------------------
// MAIN ACADEMICS ROUTER HANDLER
// ---------------------------------------------------------

export async function handleAcademicsRoute(
  context: ApiContext,
): Promise<Response | null> {
  const { req, user } = context;
  const method = req.method.toUpperCase();
  const url = new URL(req.url);
  const path = normalizePath(url.pathname);

  const sessionCollection =
    path === `${BASE}/sessions`;

  const termCollection =
    path === `${BASE}/terms`;

  const sessionMatch = path.match(
    /^\/api\/v1\/academics\/sessions\/([^/]+)$/,
  );

  const termMatch = path.match(
    /^\/api\/v1\/academics\/terms\/([^/]+)$/,
  );

  const recognizedPath =
    sessionCollection ||
    termCollection ||
    sessionMatch !== null ||
    termMatch !== null;

  if (!recognizedPath) {
    return null;
  }

  if (method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }

  if (!["GET", "POST", "PATCH"].includes(method)) {
    return failure(
      "This HTTP method is not supported for the requested Academics endpoint.",
      405,
      "METHOD_NOT_ALLOWED",
    );
  }

  if (!user?.id) {
    return failure(
      "Authentication is required.",
      401,
      "UNAUTHENTICATED",
    );
  }

  const institutionId = getInstitutionId(url);

  if (!institutionId) {
    return failure(
      "A valid institution_id UUID is required.",
      400,
      "INVALID_INSTITUTION_ID",
    );
  }

  let sessionId: string | null = null;
  let termId: string | null = null;

  if (sessionMatch) {
    try {
      sessionId = decodeURIComponent(sessionMatch[1]);
    } catch {
      return failure(
        "Invalid academic session ID.",
        400,
        "INVALID_SESSION_ID",
      );
    }

    if (!isUuid(sessionId)) {
      return failure(
        "The academic session ID must be a valid UUID.",
        400,
        "INVALID_SESSION_ID",
      );
    }
  }

  if (termMatch) {
    try {
      termId = decodeURIComponent(termMatch[1]);
    } catch {
      return failure(
        "Invalid academic term ID.",
        400,
        "INVALID_TERM_ID",
      );
    }

    if (!isUuid(termId)) {
      return failure(
        "The academic term ID must be a valid UUID.",
        400,
        "INVALID_TERM_ID",
      );
    }
  }

  const permission =
    method === "GET"
      ? "academics.read"
      : method === "POST"
      ? "academics.create"
      : "academics.update";

  const authorizationError = await authorizeInstitution(
    user.id,
    institutionId,
    permission,
  );

  if (authorizationError) {
    return authorizationError;
  }

  let client: ReturnType<typeof getAuthenticatedClient>;

  try {
    client = getAuthenticatedClient(req);
  } catch {
    return failure(
      "The authenticated Supabase client could not be initialized.",
      500,
      "CLIENT_CONFIGURATION_ERROR",
    );
  }

  try {
    if (sessionCollection) {
      if (method === "GET") {
        return await listSessions(client, institutionId, url);
      }

      if (method === "POST") {
        return await createSession(
          client,
          user.id,
          institutionId,
          req,
        );
      }
    }

    if (sessionId) {
      if (method === "GET") {
        return await getSession(
          client,
          institutionId,
          sessionId,
        );
      }

      if (method === "PATCH") {
        return await updateSession(
          client,
          user.id,
          institutionId,
          sessionId,
          req,
        );
      }
    }

    if (termCollection) {
      if (method === "GET") {
        return await listTerms(client, institutionId, url);
      }

      if (method === "POST") {
        return await createTerm(
          client,
          user.id,
          institutionId,
          req,
        );
      }
    }

    if (termId) {
      if (method === "GET") {
        return await getTerm(
          client,
          institutionId,
          termId,
        );
      }

      if (method === "PATCH") {
        return await updateTerm(
          client,
          user.id,
          institutionId,
          termId,
          req,
        );
      }
    }

    return failure(
      "The requested Academics operation is not available.",
      404,
      "ROUTE_NOT_FOUND",
    );
  } catch (error) {
    console.error(
      "[ARQLIQUE Academics] Unexpected handler error:",
      error,
    );

    return failure(
      "The Academics request could not be completed.",
      500,
      "INTERNAL_ERROR",
    );
  }
}