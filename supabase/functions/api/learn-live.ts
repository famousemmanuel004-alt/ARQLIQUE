import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { AccessToken, RoomServiceClient } from "npm:livekit-server-sdk@2.20.1";
import { requireInstitutionAccess } from "../_shared/authorization.ts";
import type { ApiContext } from "./router.ts";

type JsonObject = Record<string, unknown>;
type LearnRole = "owner" | "admin" | "instructor" | "teacher" | "super_admin" | "institution_admin" | "student" | "learner" | "member";

type Scope = {
  kind: "institution" | "workspace";
  id: string;
  role: LearnRole;
  roles: string[];
  isStaff: boolean;
};

type LiveMode = "conference" | "broadcast" | "audio" | "podcast";

const BASE = "/api/v1/learn/live-classes";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const INSTITUTION_STAFF = [
  "super_admin",
  "institution_admin",
  "teacher",
  "owner",
  "admin",
  "instructor",
];

const INSTITUTION_LEARNERS = ["student"];
const WORKSPACE_STAFF = ["owner", "admin", "instructor"];
const WORKSPACE_LEARNERS = ["learner", "student", "member"];
const MODES: LiveMode[] = ["conference", "broadcast", "audio", "podcast"];

// ==========================================================
// RESPONSE HELPERS
// ==========================================================

function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null &&
    !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function fail(
  message: string,
  status = 400,
  code = "LEARN_LIVE_REQUEST_FAILED",
) {
  return json({
    success: false,
    error: { code, message },
  }, status);
}

function ok(data: unknown, status = 200) {
  return json({ success: true, data }, status);
}

async function readBody(req: Request): Promise<JsonObject | null> {
  try {
    const value: unknown = await req.json();
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
}

// ==========================================================
// DATABASE CLIENT
// ==========================================================

function getAdminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const rawKeys = Deno.env.get("SUPABASE_SECRET_KEYS");

  if (!url || !rawKeys) {
    throw new Error("Supabase service configuration is missing.");
  }

  let keys: Record<string, string>;

  try {
    keys = JSON.parse(rawKeys) as Record<string, string>;
  } catch {
    throw new Error("Supabase secret-key configuration is invalid.");
  }

  if (!keys.default) {
    throw new Error("Supabase default secret key is missing.");
  }

  return createClient(url, keys.default, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

// ==========================================================
// ROLE RESOLUTION
// ==========================================================

function roleNames(rows: unknown[]): string[] {
  return rows.map((row) => {
    if (!isRecord(row)) return "";

    const relation = row.roles;

    if (Array.isArray(relation)) {
      const first = relation[0];

      return isRecord(first) && typeof first.name === "string"
        ? first.name
        : "";
    }

    return isRecord(relation) && typeof relation.name === "string"
      ? relation.name
      : "";
  }).filter(Boolean);
}

// ==========================================================
// SCOPE RESOLUTION
// ==========================================================

async function resolveScope(
  context: ApiContext,
  url: URL,
  body?: JsonObject,
): Promise<Scope | Response> {
  const workspaceId =
    url.searchParams.get("workspace_id") ?? body?.workspace_id;

  const institutionId =
    url.searchParams.get("institution_id") ?? body?.institution_id;

  if (workspaceId && institutionId) {
    return fail(
      "Provide either workspace_id or institution_id, not both.",
      400,
      "AMBIGUOUS_SCOPE",
    );
  }

  const admin = getAdminClient();

  // --------------------------------------------------------
  // WORKSPACE SCOPE
  // --------------------------------------------------------

  if (
    workspaceId !== undefined &&
    workspaceId !== null &&
    workspaceId !== ""
  ) {
    if (!isUuid(workspaceId)) {
      return fail(
        "A valid workspace_id is required.",
        400,
        "INVALID_WORKSPACE",
      );
    }

    const { data: workspace, error: workspaceError } = await admin
      .from("product_workspaces")
      .select("id, product, status")
      .eq("id", workspaceId)
      .eq("product", "learn")
      .eq("status", "active")
      .maybeSingle();

    if (workspaceError) {
      throw new Error("Unable to verify the Learn workspace.");
    }

    if (!workspace) {
      return fail(
        "Learn workspace not found or unavailable.",
        404,
        "WORKSPACE_NOT_FOUND",
      );
    }

    const { data: membership, error: membershipError } = await admin
      .from("product_workspace_members")
      .select("role, status")
      .eq("workspace_id", workspaceId)
      .eq("user_id", context.user.id)
      .eq("status", "active")
      .maybeSingle();

    if (membershipError) {
      throw new Error("Unable to verify Learn workspace membership.");
    }

    if (!membership) {
      return fail(
        "You do not have active access to this Learn workspace.",
        403,
        "WORKSPACE_ACCESS_DENIED",
      );
    }

    const role = String(membership.role);
    const isStaff = WORKSPACE_STAFF.includes(role);

    if (!isStaff && !WORKSPACE_LEARNERS.includes(role)) {
      return fail(
        "Your Learn workspace role does not permit classroom access.",
        403,
        "ROLE_NOT_ALLOWED",
      );
    }

    return {
      kind: "workspace",
      id: workspaceId,
      role: role as LearnRole,
      roles: [role],
      isStaff,
    };
  }

  // --------------------------------------------------------
  // INSTITUTION SCOPE
  // --------------------------------------------------------

  if (!isUuid(institutionId)) {
    return fail(
      "Provide a valid workspace_id or institution_id.",
      400,
      "SCOPE_REQUIRED",
    );
  }

  await requireInstitutionAccess(context.user.id, institutionId);

  const { data: memberships, error: roleError } = await admin
    .from("user_roles")
    .select("id, roles!inner(name)")
    .eq("user_id", context.user.id)
    .eq("institution_id", institutionId);

  if (roleError) {
    throw new Error("Unable to verify institutional Learn permissions.");
  }

  const roles = roleNames(memberships ?? []);

  const allowed = roles.filter((role) =>
    INSTITUTION_STAFF.includes(role) ||
    INSTITUTION_LEARNERS.includes(role)
  );

  if (!allowed.length) {
    return fail(
      "You are not authorised to use Learn in this institution.",
      403,
      "ROLE_NOT_ALLOWED",
    );
  }

  return {
    kind: "institution",
    id: institutionId,
    role: allowed[0] as LearnRole,
    roles: allowed,
    isStaff: allowed.some((role) =>
      INSTITUTION_STAFF.includes(role)
    ),
  };
}

// ==========================================================
// SCOPE HELPERS
// ==========================================================

function scopeColumn(
  scope: Scope,
): "institution_id" | "workspace_id" {
  return scope.kind === "institution"
    ? "institution_id"
    : "workspace_id";
}

function applyScope<T>(query: T, scope: Scope): T {
  return (query as any).eq(
    scopeColumn(scope),
    scope.id,
  ) as T;
}

function scopeInsert(
  scope: Scope,
): Record<string, string | null> {
  return scope.kind === "institution"
    ? {
      institution_id: scope.id,
      workspace_id: null,
    }
    : {
      institution_id: null,
      workspace_id: scope.id,
    };
}

// ==========================================================
// LIVEKIT CONFIGURATION
// ==========================================================

function livekitConfiguration() {
  const rawUrl = Deno.env.get("LIVEKIT_URL");
  const apiKey = Deno.env.get("LIVEKIT_API_KEY");
  const apiSecret = Deno.env.get("LIVEKIT_API_SECRET");

  if (!rawUrl || !apiKey || !apiSecret) {
    throw new Error(
      "LiveKit is not configured. Check LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET Supabase secrets.",
    );
  }

  const parsed = new URL(rawUrl);

  if (!["wss:", "https:"].includes(parsed.protocol)) {
    throw new Error(
      "LIVEKIT_URL must use wss:// or https://.",
    );
  }

  const websocketUrl = parsed.protocol === "https:"
    ? rawUrl.replace(/^https:/i, "wss:")
    : rawUrl;

  const serviceUrl = parsed.protocol === "wss:"
    ? rawUrl.replace(/^wss:/i, "https:")
    : rawUrl;

  return {
    websocketUrl,
    serviceUrl: serviceUrl.replace(/\/$/, ""),
    apiKey,
    apiSecret,
  };
}

function serviceClient() {
  const config = livekitConfiguration();

  return new RoomServiceClient(
    config.serviceUrl,
    config.apiKey,
    config.apiSecret,
  );
}

// ==========================================================
// INPUT VALIDATION
// ==========================================================

function safeString(
  value: unknown,
  field: string,
  max: number,
  required = false,
): string | null {
  if (
    value === undefined ||
    value === null ||
    value === ""
  ) {
    if (required) throw new Error(`${field} is required.`);
    return null;
  }

  if (
    typeof value !== "string" ||
    value.trim().length > max ||
    (required && !value.trim())
  ) {
    throw new Error(
      `${field} must be a string of at most ${max} characters${
        required ? " and cannot be empty" : ""
      }.`,
    );
  }

  return value.trim() || null;
}

function parseDate(
  value: unknown,
  field: string,
  required = false,
): string | null {
  if (
    value === undefined ||
    value === null ||
    value === ""
  ) {
    if (required) throw new Error(`${field} is required.`);
    return null;
  }

  if (
    typeof value !== "string" ||
    !Number.isFinite(Date.parse(value))
  ) {
    throw new Error(`${field} must be a valid date/time.`);
  }

  return new Date(value).toISOString();
}

// ==========================================================
// CLASS ACCESS
// ==========================================================

async function getClass(
  admin: ReturnType<typeof getAdminClient>,
  scope: Scope,
  classId: string,
) {
  if (!isUuid(classId)) {
    return {
      data: null,
      error: {
        message: "Invalid class ID.",
        code: "22P02",
      },
    };
  }

  let query: any = admin
    .from("learn_live_classes")
    .select("*")
    .eq("id", classId);

  query = applyScope(query, scope);

  return await query.maybeSingle();
}

async function staffClassAccess(
  scope: Scope,
  classRecord: JsonObject,
  userId: string,
): Promise<boolean> {
  return scope.isStaff || classRecord.created_by === userId;
}

async function learnerCanAccessClass(
  admin: ReturnType<typeof getAdminClient>,
  scope: Scope,
  classRecord: JsonObject,
  userId: string,
): Promise<boolean> {
  if (scope.isStaff) return true;

  // There is no invitation/guest-access table in the installed schema.
  // Learners can therefore enter only classes attached to courses for
  // which they have active Learn enrolment.
  // Unlinked classes remain staff-only until invitations are implemented.

  if (!isUuid(classRecord.course_id)) return false;

  let query: any = admin
    .from("learn_enrollments")
    .select("id")
    .eq("course_id", classRecord.course_id)
    .eq("user_id", userId)
    .eq("enrollment_status", "active");

  query = applyScope(query, scope);

  const { data, error } = await query.maybeSingle();

  if (error) {
    throw new Error(
      "Unable to verify the learner's course enrolment.",
    );
  }

  return !!data;
}

// ==========================================================
// LIST LIVE CLASSES
// ==========================================================

async function listClasses(
  context: ApiContext,
  url: URL,
): Promise<Response> {
  const scopeResult = await resolveScope(context, url);

  if (scopeResult instanceof Response) return scopeResult;

  const scope = scopeResult;
  const admin = getAdminClient();

  let query: any = admin
    .from("learn_live_classes")
    .select("*")
    .order("scheduled_start_at", { ascending: true })
    .limit(200);

  query = applyScope(query, scope);

  const status = url.searchParams.get("status");

  if (status) {
    if (
      !["scheduled", "live", "ended", "cancelled"].includes(status)
    ) {
      return fail("Invalid class status filter.");
    }

    query = query.eq("status", status);
  }

  const courseId = url.searchParams.get("course_id");

  if (courseId) {
    if (!isUuid(courseId)) return fail("Invalid course_id.");

    query = query.eq("course_id", courseId);
  }

  const { data, error } = await query;

  if (error) {
    return fail(
      "Unable to retrieve live classes.",
      500,
      "DATABASE_ERROR",
    );
  }

  if (scope.isStaff) return ok(data ?? []);

  const visible: JsonObject[] = [];

  for (const item of data ?? []) {
    if (
      await learnerCanAccessClass(
        admin,
        scope,
        item as JsonObject,
        context.user.id,
      )
    ) {
      visible.push(item as JsonObject);
    }
  }

  return ok(visible);
}

// ==========================================================
// CREATE LIVE CLASS
// ==========================================================

async function createClass(
  context: ApiContext,
  url: URL,
): Promise<Response> {
  const body = await readBody(context.req);

  if (!body) {
    return fail("A valid JSON request body is required.");
  }

  const scopeResult = await resolveScope(
    context,
    url,
    body,
  );

  if (scopeResult instanceof Response) return scopeResult;

  const scope = scopeResult;

  if (!scope.isStaff) {
    return fail(
      "Only authorised instructors and administrators can schedule a live class.",
      403,
      "STAFF_REQUIRED",
    );
  }

  const title = safeString(
    body.title,
    "title",
    180,
    true,
  )!;

  const description = safeString(
    body.description,
    "description",
    3000,
  );

  const mode = body.mode ?? "conference";

  if (
    typeof mode !== "string" ||
    !MODES.includes(mode as LiveMode)
  ) {
    return fail(
      "mode must be conference, broadcast, audio or podcast.",
    );
  }

  const scheduledStart = parseDate(
    body.scheduled_start_at,
    "scheduled_start_at",
    true,
  )!;

  const scheduledEnd = parseDate(
    body.scheduled_end_at,
    "scheduled_end_at",
  );

  if (
    scheduledEnd &&
    Date.parse(scheduledEnd) <= Date.parse(scheduledStart)
  ) {
    return fail(
      "scheduled_end_at must be later than scheduled_start_at.",
    );
  }

  const maxParticipants = body.max_participants === undefined
    ? 100
    : body.max_participants;

  if (
    !Number.isInteger(maxParticipants) ||
    Number(maxParticipants) < 2 ||
    Number(maxParticipants) > 500
  ) {
    return fail(
      "max_participants must be an integer between 2 and 500.",
    );
  }

  if (
    body.allow_screen_share !== undefined &&
    typeof body.allow_screen_share !== "boolean"
  ) {
    return fail("allow_screen_share must be a boolean.");
  }

  const admin = getAdminClient();

  let courseId: string | null = null;

  if (
    body.course_id !== undefined &&
    body.course_id !== null &&
    body.course_id !== ""
  ) {
    if (!isUuid(body.course_id)) {
      return fail("course_id must be a valid UUID.");
    }

    let courseQuery: any = admin
      .from("learn_courses")
      .select("id")
      .eq("id", body.course_id);

    courseQuery = applyScope(courseQuery, scope);

    const { data: course, error: courseError } =
      await courseQuery.maybeSingle();

    if (courseError) {
      return fail(
        "Unable to validate the selected course.",
        500,
        "DATABASE_ERROR",
      );
    }

    if (!course) {
      return fail(
        "The selected course does not belong to this Learn scope.",
        403,
        "COURSE_SCOPE_MISMATCH",
      );
    }

    courseId = body.course_id;
  }

  const roomName = `learn-${crypto.randomUUID()}`;

  const { data, error } = await admin
    .from("learn_live_classes")
    .insert({
      ...scopeInsert(scope),
      course_id: courseId,
      title,
      description,
      mode,
      status: "scheduled",
      room_name: roomName,
      scheduled_start_at: scheduledStart,
      scheduled_end_at: scheduledEnd,
      max_participants: maxParticipants,
      allow_screen_share: body.allow_screen_share !== false,
      created_by: context.user.id,
      updated_by: context.user.id,
    })
    .select("*")
    .single();

  if (error) {
    console.error(
      "Learn live class create failed:",
      error.code,
      error.message,
    );

    return fail(
      "Unable to schedule this live class.",
      error.code === "23505" ? 409 : 400,
      "DATABASE_ERROR",
    );
  }

  return ok(data, 201);
}

// ==========================================================
// UPDATE SCHEDULED CLASS
// ==========================================================

async function updateClass(
  context: ApiContext,
  url: URL,
  classId: string,
): Promise<Response> {
  const body = await readBody(context.req);

  if (!body) {
    return fail("A valid JSON request body is required.");
  }

  const scopeResult = await resolveScope(
    context,
    url,
    body,
  );

  if (scopeResult instanceof Response) return scopeResult;

  const scope = scopeResult;
  const admin = getAdminClient();

  const existing = await getClass(
    admin,
    scope,
    classId,
  );

  if (existing.error) {
    return fail(
      "Unable to retrieve the live class.",
      500,
      "DATABASE_ERROR",
    );
  }

  if (!existing.data) {
    return fail(
      "Live class not found.",
      404,
      "CLASS_NOT_FOUND",
    );
  }

  if (
    !(await staffClassAccess(
      scope,
      existing.data,
      context.user.id,
    ))
  ) {
    return fail(
      "You cannot manage this live class.",
      403,
      "FORBIDDEN",
    );
  }

  if (existing.data.status !== "scheduled") {
    return fail(
      "Only scheduled classes can be edited.",
      409,
      "CLASS_NOT_EDITABLE",
    );
  }

  const updates: JsonObject = {
    updated_by: context.user.id,
    updated_at: new Date().toISOString(),
  };

  if ("title" in body) {
    updates.title = safeString(
      body.title,
      "title",
      180,
      true,
    );
  }

  if ("description" in body) {
    updates.description = safeString(
      body.description,
      "description",
      3000,
    );
  }

  if ("mode" in body) {
    if (
      typeof body.mode !== "string" ||
      !MODES.includes(body.mode as LiveMode)
    ) {
      return fail("Invalid live class mode.");
    }

    updates.mode = body.mode;
  }

  if ("scheduled_start_at" in body) {
    updates.scheduled_start_at = parseDate(
      body.scheduled_start_at,
      "scheduled_start_at",
      true,
    );
  }

  if ("scheduled_end_at" in body) {
    updates.scheduled_end_at = parseDate(
      body.scheduled_end_at,
      "scheduled_end_at",
    );
  }

  if ("max_participants" in body) {
    if (
      !Number.isInteger(body.max_participants) ||
      Number(body.max_participants) < 2 ||
      Number(body.max_participants) > 500
    ) {
      return fail(
        "max_participants must be between 2 and 500.",
      );
    }

    updates.max_participants = body.max_participants;
  }

  if ("allow_screen_share" in body) {
    if (typeof body.allow_screen_share !== "boolean") {
      return fail("allow_screen_share must be a boolean.");
    }

    updates.allow_screen_share = body.allow_screen_share;
  }

  const nextStart = String(
    updates.scheduled_start_at ??
      existing.data.scheduled_start_at,
  );

  const nextEnd = updates.scheduled_end_at === null
    ? null
    : String(
      updates.scheduled_end_at ??
        existing.data.scheduled_end_at ??
        "",
    );

  if (
    nextEnd &&
    Date.parse(nextEnd) <= Date.parse(nextStart)
  ) {
    return fail(
      "scheduled_end_at must be later than scheduled_start_at.",
    );
  }

  const { data, error } = await admin
    .from("learn_live_classes")
    .update(updates)
    .eq("id", classId)
    .select("*")
    .maybeSingle();

  if (error) {
    return fail(
      "Unable to update this live class.",
      400,
      "DATABASE_ERROR",
    );
  }

  if (!data) {
    return fail(
      "Live class not found.",
      404,
      "CLASS_NOT_FOUND",
    );
  }

  return ok(data);
}

// ==========================================================
// START CLASS
// ==========================================================

async function startClass(
  context: ApiContext,
  url: URL,
  classId: string,
): Promise<Response> {
  const scopeResult = await resolveScope(context, url);

  if (scopeResult instanceof Response) return scopeResult;

  const scope = scopeResult;
  const admin = getAdminClient();

  const existing = await getClass(
    admin,
    scope,
    classId,
  );

  if (existing.error) {
    return fail(
      "Unable to retrieve the live class.",
      500,
      "DATABASE_ERROR",
    );
  }

  if (!existing.data) {
    return fail(
      "Live class not found.",
      404,
      "CLASS_NOT_FOUND",
    );
  }

  if (
    !(await staffClassAccess(
      scope,
      existing.data,
      context.user.id,
    ))
  ) {
    return fail(
      "Only authorised staff can start this class.",
      403,
      "STAFF_REQUIRED",
    );
  }

  if (existing.data.status !== "scheduled") {
    return fail(
      "This class is not scheduled and cannot be started.",
      409,
      "INVALID_CLASS_STATE",
    );
  }

  try {
    const service = serviceClient();

    try {
      await service.createRoom({
        name: String(existing.data.room_name),
        emptyTimeout: 10 * 60,
        maxParticipants: Number(existing.data.max_participants),
      });
    } catch (createError) {
      const rooms = await service.listRooms([
        String(existing.data.room_name),
      ]);

      if (!rooms.length) throw createError;
    }
  } catch (error) {
    console.error("LiveKit room creation failed:", error);

    return fail(
      "LiveKit could not create the classroom. Check the LiveKit service configuration.",
      502,
      "LIVEKIT_ROOM_CREATE_FAILED",
    );
  }

  const now = new Date().toISOString();

  const { data, error } = await admin
    .from("learn_live_classes")
    .update({
      status: "live",
      started_at: now,
      updated_by: context.user.id,
      updated_at: now,
    })
    .eq("id", classId)
    .eq("status", "scheduled")
    .select("*")
    .maybeSingle();

  if (error || !data) {
    try {
      await serviceClient().deleteRoom(
        String(existing.data.room_name),
      );
    } catch {
      // Best-effort cleanup if the database transition fails.
    }

    return fail(
      "The class room was created but its scheduled status could not be updated. Refresh and try again.",
      409,
      "CLASS_START_UPDATE_FAILED",
    );
  }

  return ok(data);
}

// ==========================================================
// END CLASS
// ==========================================================

async function endClass(
  context: ApiContext,
  url: URL,
  classId: string,
): Promise<Response> {
  const scopeResult = await resolveScope(context, url);

  if (scopeResult instanceof Response) return scopeResult;

  const scope = scopeResult;
  const admin = getAdminClient();

  const existing = await getClass(
    admin,
    scope,
    classId,
  );

  if (existing.error) {
    return fail(
      "Unable to retrieve the live class.",
      500,
      "DATABASE_ERROR",
    );
  }

  if (!existing.data) {
    return fail(
      "Live class not found.",
      404,
      "CLASS_NOT_FOUND",
    );
  }

  if (
    !(await staffClassAccess(
      scope,
      existing.data,
      context.user.id,
    ))
  ) {
    return fail(
      "Only authorised staff can end this class.",
      403,
      "STAFF_REQUIRED",
    );
  }

  if (existing.data.status !== "live") {
    return fail(
      "Only a live class can be ended.",
      409,
      "INVALID_CLASS_STATE",
    );
  }

  // Close the application-level admission gate first.
  // If LiveKit cleanup is temporarily unavailable, the API
  // will no longer issue new join tokens.

  const now = new Date().toISOString();

  const { data, error } = await admin
    .from("learn_live_classes")
    .update({
      status: "ended",
      ended_at: now,
      updated_by: context.user.id,
      updated_at: now,
    })
    .eq("id", classId)
    .eq("status", "live")
    .select("*")
    .maybeSingle();

  if (error || !data) {
    return fail(
      "The class state changed before it could be ended. Refresh and try again.",
      409,
      "CLASS_END_UPDATE_FAILED",
    );
  }

  try {
    await serviceClient().deleteRoom(
      String(existing.data.room_name),
    );
  } catch (cleanupError) {
    // Keep the class ended: token issuance is blocked.
    // Operations can reconcile the orphaned room later.
    console.error(
      "LiveKit room cleanup pending for ended Learn class:",
      classId,
      cleanupError,
    );
  }

  return ok(data);
}

// ==========================================================
// CANCEL SCHEDULED CLASS
// ==========================================================

async function cancelClass(
  context: ApiContext,
  url: URL,
  classId: string,
): Promise<Response> {
  const scopeResult = await resolveScope(context, url);

  if (scopeResult instanceof Response) return scopeResult;

  const scope = scopeResult;

  if (!scope.isStaff) {
    return fail(
      "Only authorised staff can cancel a class.",
      403,
      "STAFF_REQUIRED",
    );
  }

  const admin = getAdminClient();

  const existing = await getClass(
    admin,
    scope,
    classId,
  );

  if (existing.error) {
    return fail(
      "Unable to retrieve the live class.",
      500,
      "DATABASE_ERROR",
    );
  }

  if (!existing.data) {
    return fail(
      "Live class not found.",
      404,
      "CLASS_NOT_FOUND",
    );
  }

  if (existing.data.status !== "scheduled") {
    return fail(
      "Only scheduled classes can be cancelled.",
      409,
      "INVALID_CLASS_STATE",
    );
  }

  const { data, error } = await admin
    .from("learn_live_classes")
    .update({
      status: "cancelled",
      updated_by: context.user.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", classId)
    .eq("status", "scheduled")
    .select("*")
    .maybeSingle();

  if (error) {
    return fail(
      "Unable to cancel this class.",
      400,
      "DATABASE_ERROR",
    );
  }

  return data
    ? ok(data)
    : fail(
      "The class state changed before cancellation.",
      409,
      "INVALID_CLASS_STATE",
    );
}

// ==========================================================
// PARTICIPANT MODERATION
// ==========================================================

async function removeParticipant(
  context: ApiContext,
  url: URL,
  classId: string,
  identity: string,
): Promise<Response> {
  const scopeResult = await resolveScope(context, url);

  if (scopeResult instanceof Response) return scopeResult;

  const scope = scopeResult;

  if (!scope.isStaff) {
    return fail(
      "Only authorised staff can moderate participants.",
      403,
      "STAFF_REQUIRED",
    );
  }

  if (
    !identity ||
    identity.length > 128 ||
    /[\r\n]/.test(identity)
  ) {
    return fail("Invalid participant identity.");
  }

  const admin = getAdminClient();

  const existing = await getClass(
    admin,
    scope,
    classId,
  );

  if (existing.error) {
    return fail(
      "Unable to retrieve the live class.",
      500,
      "DATABASE_ERROR",
    );
  }

  if (
    !existing.data ||
    existing.data.status !== "live"
  ) {
    return fail(
      "Live class not found or not active.",
      404,
      "CLASS_NOT_FOUND",
    );
  }

  try {
    await serviceClient().removeParticipant(
      String(existing.data.room_name),
      identity,
    );

    return ok({
      class_id: classId,
      participant_identity: identity,
      removed: true,
    });
  } catch (error) {
    console.error(
      "Learn participant moderation failed:",
      error,
    );

    return fail(
      "Unable to remove this participant.",
      502,
      "LIVEKIT_MODERATION_FAILED",
    );
  }
}

// ==========================================================
// CREATE LIVEKIT JOIN TOKEN
// ==========================================================

async function createJoinToken(
  context: ApiContext,
  url: URL,
  classId: string,
): Promise<Response> {
  const scopeResult = await resolveScope(context, url);

  if (scopeResult instanceof Response) return scopeResult;

  const scope = scopeResult;
  const admin = getAdminClient();

  const result = await getClass(
    admin,
    scope,
    classId,
  );

  if (result.error) {
    return fail(
      "Unable to retrieve the live class.",
      500,
      "DATABASE_ERROR",
    );
  }

  if (!result.data) {
    return fail(
      "Live class not found.",
      404,
      "CLASS_NOT_FOUND",
    );
  }

  const liveClass = result.data as JsonObject;

  if (liveClass.status !== "live") {
    return fail(
      "This classroom is not currently live.",
      409,
      "CLASS_NOT_LIVE",
    );
  }

  if (
    !(await learnerCanAccessClass(
      admin,
      scope,
      liveClass,
      context.user.id,
    ))
  ) {
    return fail(
      "You need an active enrolment in this class's course to join. Unlinked classes are staff-only until an invitation workflow is installed.",
      403,
      "CLASS_ACCESS_DENIED",
    );
  }

  // Verify current participant capacity before issuing a token.

  try {
    const participants = await serviceClient().listParticipants(
      String(liveClass.room_name),
    );

    if (
      participants.length >= Number(liveClass.max_participants)
    ) {
      return fail(
        "This classroom has reached its participant limit.",
        409,
        "CLASS_FULL",
      );
    }
  } catch (error) {
    console.error(
      "Unable to verify Learn classroom capacity:",
      error,
    );

    return fail(
      "Unable to verify classroom availability.",
      502,
      "LIVEKIT_CAPACITY_CHECK_FAILED",
    );
  }

  let role = "attendee";
  let canPublish = false;

  let canPublishSources: Array<
    "microphone" | "camera" | "screen_share" | "screen_share_audio"
  > = [];

  const mode = String(liveClass.mode) as LiveMode;

  if (mode === "conference") {
    role = scope.isStaff ? "presenter" : "participant";
    canPublish = true;
    canPublishSources = ["microphone", "camera"];

    if (
      scope.isStaff &&
      liveClass.allow_screen_share === true
    ) {
      canPublishSources.push(
        "screen_share",
        "screen_share_audio",
      );
    }
  } else if (mode === "audio") {
    role = scope.isStaff ? "presenter" : "participant";
    canPublish = true;
    canPublishSources = ["microphone"];
  } else if (mode === "broadcast" && scope.isStaff) {
    role = "presenter";
    canPublish = true;
    canPublishSources = ["microphone", "camera"];

    if (liveClass.allow_screen_share === true) {
      canPublishSources.push(
        "screen_share",
        "screen_share_audio",
      );
    }
  } else if (mode === "podcast" && scope.isStaff) {
    role = "host";
    canPublish = true;
    canPublishSources = ["microphone"];
  }

  let config: ReturnType<typeof livekitConfiguration>;

  try {
    config = livekitConfiguration();
  } catch (error) {
    return fail(
      error instanceof Error
        ? error.message
        : "LiveKit is not configured.",
      503,
      "LIVEKIT_NOT_CONFIGURED",
    );
  }

  // Hash the internal user UUID to avoid exposing a direct account
  // identifier to LiveKit.

  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(context.user.id),
  );

  const identityHash = Array.from(
    new Uint8Array(digest),
  )
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 20);

  const identity = `u_${identityHash}`;

  const token = new AccessToken(
    config.apiKey,
    config.apiSecret,
    {
      identity,
      name: `${role}-${identity.slice(-6)}`,
      ttl: "15m",
    },
  );

  token.addGrant({
    roomJoin: true,
    room: String(liveClass.room_name),
    canPublish,
    canPublishSources,
    canPublishData: true,
    canSubscribe: true,
  });

  try {
    return ok({
      token: await token.toJwt(),
      server_url: config.websocketUrl,
      room_name: liveClass.room_name,
      class_id: liveClass.id,
      mode,
      participant_role: role,
      can_publish: canPublish,
      can_screen_share: canPublishSources.includes("screen_share"),
      expires_in_seconds: 900,
    });
  } catch (error) {
    console.error(
      "LiveKit participant token generation failed:",
      error,
    );

    return fail(
      "Unable to create a classroom access token.",
      500,
      "LIVEKIT_TOKEN_FAILED",
    );
  }
}

// ==========================================================
// LIST CLASS PARTICIPANTS
// ==========================================================

async function listParticipants(
  context: ApiContext,
  url: URL,
  classId: string,
): Promise<Response> {
  const scopeResult = await resolveScope(context, url);

  if (scopeResult instanceof Response) return scopeResult;

  const scope = scopeResult;
  const admin = getAdminClient();

  const result = await getClass(
    admin,
    scope,
    classId,
  );

  if (result.error) {
    return fail(
      "Unable to retrieve the live class.",
      500,
      "DATABASE_ERROR",
    );
  }

  if (!result.data) {
    return fail(
      "Live class not found.",
      404,
      "CLASS_NOT_FOUND",
    );
  }

  if (!scope.isStaff) {
    return fail(
      "Only authorised staff can view the live participant list.",
      403,
      "STAFF_REQUIRED",
    );
  }

  try {
    const participants = await serviceClient().listParticipants(
      String(result.data.room_name),
    );

    return ok(
      participants.map((participant) => ({
        identity: participant.identity,
        name: participant.name,
        state: participant.state,
        joined_at: String(participant.joinedAt ?? ""),
      })),
    );
  } catch (error) {
    console.error(
      "LiveKit participant listing failed:",
      error,
    );

    return fail(
      "Unable to retrieve live participants.",
      502,
      "LIVEKIT_PARTICIPANTS_FAILED",
    );
  }
}

// ==========================================================
// MAIN LIVE-CLASS ROUTER
// ==========================================================

export async function handleLearnLiveRoute(
  context: ApiContext,
): Promise<Response | null> {
  const url = new URL(context.req.url);

  const path = url.pathname
    .replace(/^\/functions\/v1\/api/, "")
    .replace(/\/+$/, "") || "/";

  const method = context.req.method.toUpperCase();

  if (
    path !== BASE &&
    !path.startsWith(`${BASE}/`)
  ) {
    return null;
  }

  if (!context.user?.id) {
    return fail(
      "Authentication is required.",
      401,
      "UNAUTHENTICATED",
    );
  }

  if (
    !context.req.headers
      .get("Authorization")
      ?.startsWith("Bearer ")
  ) {
    return fail(
      "A valid authorization token is required.",
      401,
      "UNAUTHENTICATED",
    );
  }

  try {
    if (path === BASE && method === "GET") {
      return await listClasses(context, url);
    }

    if (path === BASE && method === "POST") {
      return await createClass(context, url);
    }

    const participantsMatch = path.match(
      /^\/api\/v1\/learn\/live-classes\/([^/]+)\/participants$/,
    );

    if (
      participantsMatch &&
      method === "GET"
    ) {
      return await listParticipants(
        context,
        url,
        participantsMatch[1],
      );
    }

    const removeParticipantMatch = path.match(
      /^\/api\/v1\/learn\/live-classes\/([^/]+)\/participants\/([^/]+)$/,
    );

    if (
      removeParticipantMatch &&
      method === "DELETE"
    ) {
      return await removeParticipant(
        context,
        url,
        removeParticipantMatch[1],
        decodeURIComponent(removeParticipantMatch[2]),
      );
    }

    const actionMatch = path.match(
      /^\/api\/v1\/learn\/live-classes\/([^/]+)\/(join-token|start|end|cancel)$/,
    );

    if (actionMatch) {
      const [, classId, action] = actionMatch;

      if (method !== "POST") {
        return fail(
          "Method not allowed.",
          405,
          "METHOD_NOT_ALLOWED",
        );
      }

      if (action === "join-token") {
        return await createJoinToken(
          context,
          url,
          classId,
        );
      }

      if (action === "start") {
        return await startClass(
          context,
          url,
          classId,
        );
      }

      if (action === "end") {
        return await endClass(
          context,
          url,
          classId,
        );
      }

      return await cancelClass(
        context,
        url,
        classId,
      );
    }

    const itemMatch = path.match(
      /^\/api\/v1\/learn\/live-classes\/([^/]+)$/,
    );

    if (itemMatch) {
      const classId = itemMatch[1];

      if (method === "GET") {
        const scopeResult = await resolveScope(
          context,
          url,
        );

        if (scopeResult instanceof Response) {
          return scopeResult;
        }

        const admin = getAdminClient();

        const result = await getClass(
          admin,
          scopeResult,
          classId,
        );

        if (result.error) {
          return fail(
            "Unable to retrieve the live class.",
            500,
            "DATABASE_ERROR",
          );
        }

        if (!result.data) {
          return fail(
            "Live class not found.",
            404,
            "CLASS_NOT_FOUND",
          );
        }

        if (
          !(await learnerCanAccessClass(
            admin,
            scopeResult,
            result.data as JsonObject,
            context.user.id,
          ))
        ) {
          return fail(
            "Live class not found.",
            404,
            "CLASS_NOT_FOUND",
          );
        }

        return ok(result.data);
      }

      if (method === "PATCH") {
        return await updateClass(
          context,
          url,
          classId,
        );
      }

      return fail(
        "Method not allowed.",
        405,
        "METHOD_NOT_ALLOWED",
      );
    }

    return fail(
      "Learn live-class endpoint not found.",
      404,
      "ROUTE_NOT_FOUND",
    );
  } catch (error) {
    console.error(
      "Learn live-class API request failed:",
      error,
    );

    const message = error instanceof Error
      ? error.message
      : "Unable to process the live-class request.";

    if (
      message.toLowerCase().includes("permission") ||
      message.toLowerCase().includes("access")
    ) {
      return fail(
        "You are not authorised to perform this operation.",
        403,
        "FORBIDDEN",
      );
    }

    return fail(
      message,
      500,
      "INTERNAL_ERROR",
    );
  }
}