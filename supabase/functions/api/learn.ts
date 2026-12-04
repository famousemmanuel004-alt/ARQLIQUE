import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireInstitutionAccess } from "../_shared/authorization.ts";
import { handleLearnLiveRoute } from "./learn-live.ts";
import type { ApiContext } from "./router.ts";

// ==========================================================
// ARQLIQUE LEARN — CORE API
// ==========================================================

type JsonRecord = Record<string, unknown>;
type ScopeType = "institution" | "workspace";

interface ProductScope {
  type: ScopeType;
  institutionId?: string;
  workspaceId?: string;
  role: string;
  isStaff: boolean;
}

interface LearnRequestContext {
  supabase: ReturnType<typeof createClient>;
  userId: string;
  scope: ProductScope;
}

const COURSE_STATUSES = ["draft", "published", "archived"] as const;
const ENROLLMENT_STATUSES = [
  "active",
  "completed",
  "cancelled",
  "suspended",
] as const;
const LESSON_PROGRESS_STATUSES = [
  "not_started",
  "in_progress",
  "completed",
] as const;

const COURSE_COLUMNS = [
  "id",
  "institution_id",
  "workspace_id",
  "campus_id",
  "academic_subject_id",
  "academic_level_id",
  "created_by",
  "title",
  "code",
  "description",
  "course_type",
  "status",
  "thumbnail_url",
  "estimated_duration_minutes",
  "is_public",
  "is_active",
  "published_at",
  "created_at",
  "updated_at",
].join(",");

const MODULE_COLUMNS = [
  "id",
  "course_id",
  "title",
  "description",
  "module_order",
  "is_active",
  "created_at",
  "updated_at",
].join(",");

const LESSON_COLUMNS = [
  "id",
  "module_id",
  "title",
  "description",
  "lesson_type",
  "lesson_order",
  "content",
  "video_url",
  "estimated_duration_minutes",
  "is_preview",
  "is_required",
  "is_active",
  "created_at",
  "updated_at",
].join(",");

const MATERIAL_COLUMNS = [
  "id",
  "institution_id",
  "course_id",
  "module_id",
  "lesson_id",
  "uploaded_by",
  "title",
  "description",
  "material_type",
  "storage_path",
  "external_url",
  "mime_type",
  "file_size_bytes",
  "is_downloadable",
  "is_active",
  "created_at",
].join(",");

function jsonResponse(
  data: unknown,
  status = 200,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function success(data: unknown, status = 200): Response {
  return jsonResponse({ success: true, data }, status);
}

function failure(
  message: string,
  status = 400,
  code = "LEARN_REQUEST_FAILED",
): Response {
  return jsonResponse({
    success: false,
    error: { code, message },
  }, status);
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null &&
    !Array.isArray(value);
}

async function readBody(request: Request): Promise<JsonRecord | null> {
  try {
    const value: unknown = await request.json();
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
}

function cleanText(
  value: unknown,
  maxLength = 500,
): string | null {
  if (typeof value !== "string") return null;
  const result = value.trim();
  if (!result || result.length > maxLength) return null;
  return result;
}

function optionalText(
  value: unknown,
  maxLength = 5000,
): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return null;
  const result = value.trim();
  if (result.length > maxLength) return null;
  return result || null;
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      .test(value);
}

function safeInteger(
  value: unknown,
  minimum: number,
  maximum: number,
): number | null {
  const number = Number(value);
  if (!Number.isInteger(number) || number < minimum ||
    number > maximum) return null;
  return number;
}

function roleIsStaff(role: string): boolean {
  return [
    "owner",
    "admin",
    "instructor",
    "teacher",
    "institution_admin",
    "super_admin",
  ].includes(role);
}

function scopeColumn(scope: ProductScope): string {
  return scope.type === "workspace" ? "workspace_id" : "institution_id";
}

function applyScope<T extends {
  eq: (column: string, value: string) => T;
}>(
  query: T,
  scope: ProductScope,
): T {
  const column = scopeColumn(scope);
  const value = scope.type === "workspace"
    ? scope.workspaceId
    : scope.institutionId;

  if (!value) throw new Error("A valid Learn scope is required.");
  return query.eq(column, value);
}

function scopeInsert(
  scope: ProductScope,
): Record<string, string | null> {
  return {
    institution_id: scope.type === "institution"
      ? scope.institutionId ?? null
      : null,
    workspace_id: scope.type === "workspace"
      ? scope.workspaceId ?? null
      : null,
  };
}

function getPathId(path: string, base: string): string | null {
  const suffix = path.slice(base.length).split("/").filter(Boolean);
  return suffix.length ? suffix[0] : null;
}

function getSupabase(context: ApiContext) {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!url || !serviceKey) {
    throw new Error("Learn database configuration is missing.");
  }

  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      headers: {
        Authorization: context.request.headers.get("Authorization") ??
          "",
      },
    },
  });
}

async function resolveUserId(
  context: ApiContext,
  supabase: ReturnType<typeof createClient>,
): Promise<string | null> {
  if (context.user?.id) return context.user.id;

  const token = context.request.headers.get("Authorization");
  if (!token) return null;

  const { data, error } = await supabase.auth.getUser(
    token.replace(/^Bearer\s+/i, ""),
  );

  if (error || !data.user) return null;
  return data.user.id;
}

// ==========================================================
// LEARN SCOPE RESOLUTION
// ==========================================================

async function resolveWorkspaceScope(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  workspaceId: string,
): Promise<ProductScope | null> {
  const { data: workspace, error: workspaceError } = await supabase
    .from("product_workspaces")
    .select("id, product, owner_user_id, status")
    .eq("id", workspaceId)
    .eq("product", "learn")
    .maybeSingle();

  if (workspaceError || !workspace || workspace.status !== "active") {
    return null;
  }

  const { data: membership } = await supabase
    .from("product_workspace_members")
    .select("role, status")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();

  let role = "";

  if (workspace.owner_user_id === userId) {
    role = "owner";
  } else if (membership?.status === "active") {
    role = String(membership.role ?? "");
  }

  if (!role) return null;

  return {
    type: "workspace",
    workspaceId,
    role,
    isStaff: roleIsStaff(role),
  };
}

async function resolveInstitutionScope(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  institutionId: string,
): Promise<ProductScope | null> {
  const access = await requireInstitutionAccess(
    supabase,
    userId,
    institutionId,
  );

  if (!access) return null;

  const role = String(
    (access as Record<string, unknown>).role ?? "",
  );

  return {
    type: "institution",
    institutionId,
    role,
    isStaff: roleIsStaff(role),
  };
}

async function resolveScope(
  context: ApiContext,
  supabase: ReturnType<typeof createClient>,
  userId: string,
  body?: JsonRecord | null,
): Promise<ProductScope | null> {
  const url = new URL(context.request.url);

  const workspaceId = url.searchParams.get("workspace_id") ??
    (isUuid(body?.workspace_id) ? body.workspace_id : null);

  const institutionId = url.searchParams.get("institution_id") ??
    (isUuid(body?.institution_id) ? body.institution_id : null);

  if (workspaceId && institutionId) return null;

  if (workspaceId) {
    return await resolveWorkspaceScope(
      supabase,
      userId,
      workspaceId,
    );
  }

  if (institutionId) {
    return await resolveInstitutionScope(
      supabase,
      userId,
      institutionId,
    );
  }

  return null;
}

function requireStaff(scope: ProductScope): Response | null {
  if (!scope.isStaff) {
    return failure(
      "You do not have permission to manage this Learn resource.",
      403,
      "LEARN_STAFF_REQUIRED",
    );
  }
  return null;
}

// ==========================================================
// COURSE ACCESS HELPERS
// ==========================================================

async function getCourse(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  courseId: string,
) {
  return await applyScope(
    supabase.from("learn_courses").select(COURSE_COLUMNS),
    scope,
  ).eq("id", courseId).maybeSingle();
}

async function getModule(
  supabase: ReturnType<typeof createClient>,
  courseId: string,
  moduleId: string,
) {
  return await supabase
    .from("learn_course_modules")
    .select(MODULE_COLUMNS)
    .eq("id", moduleId)
    .eq("course_id", courseId)
    .maybeSingle();
}

async function getLesson(
  supabase: ReturnType<typeof createClient>,
  moduleId: string,
  lessonId: string,
) {
  return await supabase
    .from("learn_lessons")
    .select(LESSON_COLUMNS)
    .eq("id", lessonId)
    .eq("module_id", moduleId)
    .maybeSingle();
}

async function hasActiveEnrollment(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  courseId: string,
  userId: string,
): Promise<boolean> {
  let query = supabase
    .from("learn_enrollments")
    .select("id")
    .eq("course_id", courseId)
    .eq("user_id", userId)
    .eq("enrollment_status", "active");

  query = applyScope(query, scope);

  const { data, error } = await query.maybeSingle();
  return !error && !!data;
}

async function canAccessCourse(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  course: JsonRecord,
  userId: string,
): Promise<boolean> {
  if (scope.isStaff) return true;

  if (course.status !== "published" || course.is_active !== true) {
    return false;
  }

  if (course.is_public === true) return true;

  return await hasActiveEnrollment(
    supabase,
    scope,
    String(course.id),
    userId,
  );
}

// ==========================================================
// WORKSPACE ROUTES
// ==========================================================

async function listWorkspaces(
  supabase: ReturnType<typeof createClient>,
  userId: string,
): Promise<Response> {
  const { data: owned, error: ownedError } = await supabase
    .from("product_workspaces")
    .select("id, product, owner_user_id, name, slug, status, created_at, updated_at")
    .eq("product", "learn")
    .eq("owner_user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: false });

  if (ownedError) {
    return failure("Unable to load Learn workspaces.", 500);
  }

  const { data: memberships, error: membershipError } = await supabase
    .from("product_workspace_members")
    .select("workspace_id, role, status")
    .eq("user_id", userId)
    .eq("status", "active");

  if (membershipError) {
    return failure("Unable to load workspace memberships.", 500);
  }

  const memberIds = (memberships ?? []).map((item: JsonRecord) =>
    String(item.workspace_id)
  );

  let joined: JsonRecord[] = [];

  if (memberIds.length) {
    const { data, error } = await supabase
      .from("product_workspaces")
      .select("id, product, owner_user_id, name, slug, status, created_at, updated_at")
      .eq("product", "learn")
      .eq("status", "active")
      .in("id", memberIds);

    if (error) return failure("Unable to load joined workspaces.", 500);
    joined = data ?? [];
  }

  const all = new Map<string, JsonRecord>();

  for (const workspace of owned ?? []) {
    all.set(String(workspace.id), {
      ...workspace,
      role: "owner",
    });
  }

  for (const workspace of joined) {
    const id = String(workspace.id);
    if (!all.has(id)) {
      const membership = (memberships ?? []).find(
        (item: JsonRecord) => item.workspace_id === id,
      );

      all.set(id, {
        ...workspace,
        role: membership?.role ?? "member",
      });
    }
  }

  return success([...all.values()]);
}

async function createWorkspace(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  body: JsonRecord,
): Promise<Response> {
  const name = cleanText(body.name, 120);
  const slug = cleanText(body.slug, 80);

  if (!name) return failure("Workspace name is required.");

  const safeSlug = (slug ?? name)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

  if (!safeSlug) return failure("A valid workspace slug is required.");

  const { data: workspace, error } = await supabase
    .from("product_workspaces")
    .insert({
      product: "learn",
      owner_user_id: userId,
      name,
      slug: safeSlug,
      status: "active",
    })
    .select("id, product, owner_user_id, name, slug, status, created_at, updated_at")
    .single();

  if (error || !workspace) {
    return failure(
      error?.code === "23505"
        ? "This workspace slug is already in use."
        : "Unable to create Learn workspace.",
      error?.code === "23505" ? 409 : 500,
    );
  }

  return success(workspace, 201);
}

async function listWorkspaceMembers(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
): Promise<Response> {
  if (scope.type !== "workspace" || !scope.workspaceId) {
    return failure("Workspace scope is required.", 400);
  }

  const staffError = requireStaff(scope);
  if (staffError) return staffError;

  const { data, error } = await supabase
    .from("product_workspace_members")
    .select("workspace_id, user_id, role, status, created_at")
    .eq("workspace_id", scope.workspaceId)
    .order("created_at", { ascending: true });

  if (error) return failure("Unable to load workspace members.", 500);
  return success(data ?? []);
}

async function addWorkspaceMember(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  body: JsonRecord,
): Promise<Response> {
  if (scope.type !== "workspace" || !scope.workspaceId) {
    return failure("Workspace scope is required.", 400);
  }

  const staffError = requireStaff(scope);
  if (staffError) return staffError;

  const userId = body.user_id;
  const role = cleanText(body.role, 40);

  if (!isUuid(userId) || !role) {
    return failure("A valid user ID and role are required.");
  }

  const allowedRoles = [
    "admin",
    "instructor",
    "learner",
    "member",
  ];

  if (!allowedRoles.includes(role)) {
    return failure("The requested workspace role is not supported.");
  }

  const { data, error } = await supabase
    .from("product_workspace_members")
    .upsert({
      workspace_id: scope.workspaceId,
      user_id: userId,
      role,
      status: "active",
    }, {
      onConflict: "workspace_id,user_id",
    })
    .select("workspace_id, user_id, role, status, created_at")
    .single();

  if (error) {
    return failure("Unable to add workspace member.", 500);
  }

  return success(data, 201);
}

async function updateWorkspaceMember(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  memberId: string,
  body: JsonRecord,
): Promise<Response> {
  if (scope.type !== "workspace" || !scope.workspaceId) {
    return failure("Workspace scope is required.", 400);
  }

  const staffError = requireStaff(scope);
  if (staffError) return staffError;

  if (!isUuid(memberId)) return failure("Invalid member ID.");

  const update: JsonRecord = {};

  if (body.role !== undefined) {
    const role = cleanText(body.role, 40);
    if (!role || !["admin", "instructor", "learner", "member"].includes(role)) {
      return failure("Invalid workspace role.");
    }
    update.role = role;
  }

  if (body.status !== undefined) {
    if (!["active", "suspended", "removed"].includes(String(body.status))) {
      return failure("Invalid member status.");
    }
    update.status = body.status;
  }

  if (!Object.keys(update).length) {
    return failure("No valid member changes were provided.");
  }

  const { data, error } = await supabase
    .from("product_workspace_members")
    .update(update)
    .eq("workspace_id", scope.workspaceId)
    .eq("user_id", memberId)
    .select("workspace_id, user_id, role, status, created_at")
    .maybeSingle();

  if (error) return failure("Unable to update workspace member.", 500);
  if (!data) return failure("Workspace member not found.", 404);

  return success(data);
}

// ==========================================================
// COURSE ROUTES
// ==========================================================

async function listCourses(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  userId: string,
): Promise<Response> {
  let query = applyScope(
    supabase.from("learn_courses").select(COURSE_COLUMNS),
    scope,
  );

  if (!scope.isStaff) {
    query = query.eq("status", "published").eq("is_active", true);
  }

  const { data, error } = await query.order("updated_at", {
    ascending: false,
  }).limit(200);

  if (error) return failure("Unable to load Learn courses.", 500);

  if (scope.isStaff) return success(data ?? []);

  const visible: JsonRecord[] = [];

  for (const course of data ?? []) {
    if (await canAccessCourse(supabase, scope, course, userId)) {
      visible.push(course);
    }
  }

  return success(visible);
}

async function createCourse(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  userId: string,
  body: JsonRecord,
): Promise<Response> {
  const staffError = requireStaff(scope);
  if (staffError) return staffError;

  const title = cleanText(body.title, 200);
  if (!title) return failure("Course title is required.");

  const courseType = cleanText(body.course_type, 50) ?? "academic";

  const insert: JsonRecord = {
    ...scopeInsert(scope),
    title,
    description: optionalText(body.description, 10000),
    course_type: courseType,
    status: "draft",
    created_by: userId,
    is_public: body.is_public === true,
    is_active: true,
  };

  const optionalFields = [
    "code",
    "thumbnail_url",
    "academic_subject_id",
    "academic_level_id",
    "campus_id",
  ];

  for (const field of optionalFields) {
    if (body[field] !== undefined) {
      if (
        ["academic_subject_id", "academic_level_id", "campus_id"].includes(field)
      ) {
        if (body[field] !== null && !isUuid(body[field])) {
          return failure(`Invalid ${field}.`);
        }
      } else {
        const value = optionalText(body[field], field === "thumbnail_url" ? 2000 : 80);
        if (body[field] !== null && value === null) {
          return failure(`Invalid ${field}.`);
        }
        insert[field] = value;
        continue;
      }

      insert[field] = body[field];
    }
  }

  if (body.estimated_duration_minutes !== undefined) {
    const duration = safeInteger(body.estimated_duration_minutes, 1, 100000);
    if (duration === null) {
      return failure("Invalid estimated course duration.");
    }
    insert.estimated_duration_minutes = duration;
  }

  const { data, error } = await supabase
    .from("learn_courses")
    .insert(insert)
    .select(COURSE_COLUMNS)
    .single();

  if (error || !data) {
    return failure("Unable to create course.", 500);
  }

  return success(data, 201);
}

async function updateCourse(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  courseId: string,
  body: JsonRecord,
): Promise<Response> {
  const staffError = requireStaff(scope);
  if (staffError) return staffError;

  if (!isUuid(courseId)) return failure("Invalid course ID.");

  const { data: existing, error: existingError } = await getCourse(
    supabase,
    scope,
    courseId,
  );

  if (existingError || !existing) {
    return failure("Course not found.", 404);
  }

  const update: JsonRecord = {};

  if (body.title !== undefined) {
    const title = cleanText(body.title, 200);
    if (!title) return failure("Invalid course title.");
    update.title = title;
  }

  if (body.description !== undefined) {
    const description = optionalText(body.description, 10000);
    if (body.description !== null && description === null) {
      return failure("Invalid course description.");
    }
    update.description = description;
  }

  if (body.status !== undefined) {
    const status = String(body.status);
    if (!COURSE_STATUSES.includes(status as typeof COURSE_STATUSES[number])) {
      return failure("Invalid course status.");
    }

    if (existing.status === "archived" && status === "published") {
      return failure("Archived courses cannot be republished.");
    }

    update.status = status;
    if (status === "published" && !existing.published_at) {
      update.published_at = new Date().toISOString();
    }
  }

  if (body.is_public !== undefined) {
    if (typeof body.is_public !== "boolean") {
      return failure("is_public must be a boolean.");
    }
    update.is_public = body.is_public;
  }

  if (body.is_active !== undefined) {
    if (typeof body.is_active !== "boolean") {
      return failure("is_active must be a boolean.");
    }
    update.is_active = body.is_active;
  }

  if (body.estimated_duration_minutes !== undefined) {
    const duration = safeInteger(body.estimated_duration_minutes, 1, 100000);
    if (duration === null) return failure("Invalid course duration.");
    update.estimated_duration_minutes = duration;
  }

  for (const field of ["code", "thumbnail_url", "course_type"]) {
    if (body[field] !== undefined) {
      const value = optionalText(body[field], field === "thumbnail_url" ? 2000 : 100);
      if (body[field] !== null && value === null) {
        return failure(`Invalid ${field}.`);
      }
      update[field] = value;
    }
  }

  if (!Object.keys(update).length) {
    return failure("No valid course changes were provided.");
  }

  const { data, error } = await applyScope(
    supabase.from("learn_courses").update(update),
    scope,
  ).eq("id", courseId).select(COURSE_COLUMNS).maybeSingle();

  if (error) return failure("Unable to update course.", 500);
  if (!data) return failure("Course not found.", 404);

  return success(data);
}

// ==========================================================
// MODULE ROUTES
// ==========================================================

async function listModules(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  userId: string,
  courseId: string,
): Promise<Response> {
  const { data: course, error: courseError } = await getCourse(
    supabase,
    scope,
    courseId,
  );

  if (courseError || !course) return failure("Course not found.", 404);

  if (!await canAccessCourse(supabase, scope, course, userId)) {
    return failure("You do not have access to this course.", 403);
  }

  const { data, error } = await supabase
    .from("learn_course_modules")
    .select(MODULE_COLUMNS)
    .eq("course_id", courseId)
    .eq("is_active", true)
    .order("module_order", { ascending: true });

  if (error) return failure("Unable to load course modules.", 500);
  return success(data ?? []);
}

async function createModule(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  courseId: string,
  body: JsonRecord,
): Promise<Response> {
  const staffError = requireStaff(scope);
  if (staffError) return staffError;

  const { data: course } = await getCourse(supabase, scope, courseId);
  if (!course) return failure("Course not found.", 404);

  const title = cleanText(body.title, 200);
  if (!title) return failure("Module title is required.");

  const order = body.module_order === undefined
    ? 1
    : safeInteger(body.module_order, 1, 100000);

  if (order === null) return failure("Invalid module order.");

  const { data, error } = await supabase
    .from("learn_course_modules")
    .insert({
      course_id: courseId,
      title,
      description: optionalText(body.description, 5000),
      module_order: order,
      is_active: true,
    })
    .select(MODULE_COLUMNS)
    .single();

  if (error || !data) return failure("Unable to create module.", 500);
  return success(data, 201);
}

async function updateModule(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  courseId: string,
  moduleId: string,
  body: JsonRecord,
): Promise<Response> {
  const staffError = requireStaff(scope);
  if (staffError) return staffError;

  const { data: course } = await getCourse(supabase, scope, courseId);
  if (!course) return failure("Course not found.", 404);

  const { data: module } = await getModule(supabase, courseId, moduleId);
  if (!module) return failure("Module not found.", 404);

  const update: JsonRecord = {};

  if (body.title !== undefined) {
    const title = cleanText(body.title, 200);
    if (!title) return failure("Invalid module title.");
    update.title = title;
  }

  if (body.description !== undefined) {
    update.description = optionalText(body.description, 5000);
  }

  if (body.module_order !== undefined) {
    const order = safeInteger(body.module_order, 1, 100000);
    if (order === null) return failure("Invalid module order.");
    update.module_order = order;
  }

  if (body.is_active !== undefined) {
    if (typeof body.is_active !== "boolean") {
      return failure("is_active must be a boolean.");
    }
    update.is_active = body.is_active;
  }

  if (!Object.keys(update).length) {
    return failure("No valid module changes were provided.");
  }

  const { data, error } = await supabase
    .from("learn_course_modules")
    .update(update)
    .eq("id", moduleId)
    .eq("course_id", courseId)
    .select(MODULE_COLUMNS)
    .maybeSingle();

  if (error) return failure("Unable to update module.", 500);
  if (!data) return failure("Module not found.", 404);
  return success(data);
}

// ==========================================================
// LESSON ROUTES
// ==========================================================

async function listLessons(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  userId: string,
  courseId: string,
  moduleId: string,
): Promise<Response> {
  const { data: course } = await getCourse(supabase, scope, courseId);
  if (!course) return failure("Course not found.", 404);

  if (!await canAccessCourse(supabase, scope, course, userId)) {
    return failure("You do not have access to this course.", 403);
  }

  const { data: module } = await getModule(
    supabase,
    courseId,
    moduleId,
  );

  if (!module) return failure("Module not found.", 404);

  let query = supabase
    .from("learn_lessons")
    .select(LESSON_COLUMNS)
    .eq("module_id", moduleId)
    .eq("is_active", true);

  if (!scope.isStaff) {
    query = query.or("is_preview.eq.true,is_required.eq.true");
  }

  const { data, error } = await query.order("lesson_order", {
    ascending: true,
  });

  if (error) return failure("Unable to load lessons.", 500);
  return success(data ?? []);
}

async function createLesson(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  courseId: string,
  moduleId: string,
  body: JsonRecord,
): Promise<Response> {
  const staffError = requireStaff(scope);
  if (staffError) return staffError;

  const { data: course } = await getCourse(supabase, scope, courseId);
  if (!course) return failure("Course not found.", 404);

  const { data: module } = await getModule(supabase, courseId, moduleId);
  if (!module) return failure("Module not found.", 404);

  const title = cleanText(body.title, 200);
  if (!title) return failure("Lesson title is required.");

  const order = body.lesson_order === undefined
    ? 1
    : safeInteger(body.lesson_order, 1, 100000);

  if (order === null) return failure("Invalid lesson order.");

  const lessonType = cleanText(body.lesson_type, 50) ?? "text";

  const insert: JsonRecord = {
    module_id: moduleId,
    title,
    description: optionalText(body.description, 5000),
    lesson_type: lessonType,
    lesson_order: order,
    content: optionalText(body.content, 100000),
    video_url: optionalText(body.video_url, 2000),
    is_preview: body.is_preview === true,
    is_required: body.is_required !== false,
    is_active: true,
  };

  if (body.estimated_duration_minutes !== undefined) {
    const duration = safeInteger(body.estimated_duration_minutes, 1, 100000);
    if (duration === null) return failure("Invalid lesson duration.");
    insert.estimated_duration_minutes = duration;
  }

  const { data, error } = await supabase
    .from("learn_lessons")
    .insert(insert)
    .select(LESSON_COLUMNS)
    .single();

  if (error || !data) return failure("Unable to create lesson.", 500);
  return success(data, 201);
}

async function updateLesson(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  courseId: string,
  moduleId: string,
  lessonId: string,
  body: JsonRecord,
): Promise<Response> {
  const staffError = requireStaff(scope);
  if (staffError) return staffError;

  const { data: course } = await getCourse(supabase, scope, courseId);
  if (!course) return failure("Course not found.", 404);

  const { data: lesson } = await getLesson(
    supabase,
    moduleId,
    lessonId,
  );

  if (!lesson) return failure("Lesson not found.", 404);

  const update: JsonRecord = {};

  for (const [field, maxLength] of [
    ["title", 200],
    ["description", 5000],
    ["content", 100000],
    ["video_url", 2000],
    ["lesson_type", 50],
  ] as const) {
    if (body[field] !== undefined) {
      const value = optionalText(body[field], maxLength);
      if (field === "title" && !value) {
        return failure("Lesson title cannot be empty.");
      }
      if (body[field] !== null && value === null) {
        return failure(`Invalid ${field}.`);
      }
      update[field] = value;
    }
  }

  if (body.lesson_order !== undefined) {
    const order = safeInteger(body.lesson_order, 1, 100000);
    if (order === null) return failure("Invalid lesson order.");
    update.lesson_order = order;
  }

  if (body.estimated_duration_minutes !== undefined) {
    const duration = safeInteger(body.estimated_duration_minutes, 1, 100000);
    if (duration === null) return failure("Invalid lesson duration.");
    update.estimated_duration_minutes = duration;
  }

  for (const field of ["is_preview", "is_required", "is_active"]) {
    if (body[field] !== undefined) {
      if (typeof body[field] !== "boolean") {
        return failure(`${field} must be a boolean.`);
      }
      update[field] = body[field];
    }
  }

  if (!Object.keys(update).length) {
    return failure("No valid lesson changes were provided.");
  }

  const { data, error } = await supabase
    .from("learn_lessons")
    .update(update)
    .eq("id", lessonId)
    .eq("module_id", moduleId)
    .select(LESSON_COLUMNS)
    .maybeSingle();

  if (error) return failure("Unable to update lesson.", 500);
  if (!data) return failure("Lesson not found.", 404);
  return success(data);
}

// ==========================================================
// ENROLLMENT ROUTES
// ==========================================================

async function listEnrollments(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  userId: string,
  courseId?: string,
): Promise<Response> {
  let query = applyScope(
    supabase.from("learn_enrollments").select("*"),
    scope,
  );

  if (!scope.isStaff) {
    query = query.eq("user_id", userId);
  }

  if (courseId) query = query.eq("course_id", courseId);

  const { data, error } = await query.order("enrolled_at", {
    ascending: false,
  }).limit(500);

  if (error) return failure("Unable to load enrolments.", 500);
  return success(data ?? []);
}

async function createEnrollment(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  userId: string,
  body: JsonRecord,
): Promise<Response> {
  const courseId = body.course_id;

  if (!isUuid(courseId)) return failure("A valid course ID is required.");

  const { data: course } = await getCourse(
    supabase,
    scope,
    courseId,
  );

  if (!course) return failure("Course not found.", 404);

  const targetUserId = scope.isStaff && isUuid(body.user_id)
    ? body.user_id
    : userId;

  if (!scope.isStaff && targetUserId !== userId) {
    return failure("You can only enrol yourself.", 403);
  }

  if (!scope.isStaff && course.status !== "published") {
    return failure("This course is not available for enrolment.", 403);
  }

  const insert = {
    ...scopeInsert(scope),
    course_id: courseId,
    user_id: targetUserId,
    enrolled_by: userId,
    enrollment_status: "active",
  };

  const { data, error } = await supabase
    .from("learn_enrollments")
    .upsert(insert, {
      onConflict: scope.type === "workspace"
        ? "workspace_id,course_id,user_id"
        : "institution_id,course_id,user_id",
    })
    .select("*")
    .single();

  if (error || !data) {
    return failure("Unable to create enrolment.", 500);
  }

  return success(data, 201);
}

async function updateEnrollment(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  userId: string,
  enrollmentId: string,
  body: JsonRecord,
): Promise<Response> {
  if (!isUuid(enrollmentId)) return failure("Invalid enrolment ID.");

  let query = applyScope(
    supabase.from("learn_enrollments").select("*"),
    scope,
  ).eq("id", enrollmentId);

  if (!scope.isStaff) query = query.eq("user_id", userId);

  const { data: enrollment } = await query.maybeSingle();
  if (!enrollment) return failure("Enrolment not found.", 404);

  const update: JsonRecord = {};

  if (scope.isStaff && body.enrollment_status !== undefined) {
    const status = String(body.enrollment_status);
    if (!ENROLLMENT_STATUSES.includes(status as typeof ENROLLMENT_STATUSES[number])) {
      return failure("Invalid enrolment status.");
    }
    update.enrollment_status = status;

    if (status === "completed") {
      update.completed_at = new Date().toISOString();
    }
  }

  if (!scope.isStaff && body.last_accessed === true) {
    update.last_accessed_at = new Date().toISOString();
    if (!enrollment.started_at) {
      update.started_at = new Date().toISOString();
    }
  }

  if (!Object.keys(update).length) {
    return failure("No valid enrolment changes were provided.");
  }

  const { data, error } = await applyScope(
    supabase.from("learn_enrollments").update(update),
    scope,
  ).eq("id", enrollmentId).select("*").maybeSingle();

  if (error) return failure("Unable to update enrolment.", 500);
  if (!data) return failure("Enrolment not found.", 404);
  return success(data);
}

// ==========================================================
// LESSON PROGRESS
// ==========================================================

async function updateLessonProgress(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  userId: string,
  courseId: string,
  lessonId: string,
  body: JsonRecord,
): Promise<Response> {
  const { data: course } = await getCourse(supabase, scope, courseId);
  if (!course) return failure("Course not found.", 404);

  const { data: modules } = await supabase
    .from("learn_course_modules")
    .select("id")
    .eq("course_id", courseId);

  const moduleIds = (modules ?? []).map((item: JsonRecord) =>
    String(item.id)
  );

  if (!moduleIds.length) return failure("Lesson not found.", 404);

  const { data: lesson } = await supabase
    .from("learn_lessons")
    .select("id, module_id, is_required, is_active")
    .eq("id", lessonId)
    .in("module_id", moduleIds)
    .maybeSingle();

  if (!lesson || lesson.is_active !== true) {
    return failure("Lesson not found.", 404);
  }

  if (!scope.isStaff) {
    const enrolled = await hasActiveEnrollment(
      supabase,
      scope,
      courseId,
      userId,
    );

    if (!enrolled) {
      return failure("An active course enrolment is required.", 403);
    }
  }

  let enrollmentQuery = applyScope(
    supabase.from("learn_enrollments").select("id, started_at"),
    scope,
  )
    .eq("course_id", courseId)
    .eq("user_id", userId)
    .eq("enrollment_status", "active");

  const { data: enrollment } = await enrollmentQuery.maybeSingle();

  if (!enrollment) {
    return failure("An active enrolment is required to track progress.", 403);
  }

  const progressPercent = body.progress_percent === undefined
    ? undefined
    : Number(body.progress_percent);

  if (
    progressPercent !== undefined &&
    (!Number.isFinite(progressPercent) || progressPercent < 0 ||
      progressPercent > 100)
  ) {
    return failure("Progress must be between 0 and 100.");
  }

  const timeSpent = body.time_spent_seconds === undefined
    ? 0
    : safeInteger(body.time_spent_seconds, 0, 86400);

  if (timeSpent === null) {
    return failure("Invalid time spent value.");
  }

  let status: string = "in_progress";

  if (body.status !== undefined) {
    status = String(body.status);
    if (!LESSON_PROGRESS_STATUSES.includes(status as typeof LESSON_PROGRESS_STATUSES[number])) {
      return failure("Invalid lesson progress status.");
    }
  } else if (progressPercent === 100) {
    status = "completed";
  }

  const now = new Date().toISOString();

  const { data: existing } = await supabase
    .from("learn_lesson_progress")
    .select("id, time_spent_seconds, first_started_at")
    .eq("enrollment_id", enrollment.id)
    .eq("lesson_id", lessonId)
    .maybeSingle();

  const previousSeconds = Number(existing?.time_spent_seconds ?? 0);
  const totalSeconds = Math.min(previousSeconds + timeSpent, 31536000);

  const update: JsonRecord = {
    enrollment_id: enrollment.id,
    lesson_id: lessonId,
    status,
    progress_percent: progressPercent ?? (status === "completed" ? 100 : 0),
    time_spent_seconds: totalSeconds,
    first_started_at: existing?.first_started_at ?? now,
    last_accessed_at: now,
    completed_at: status === "completed" ? now : null,
  };

  const { data, error } = await supabase
    .from("learn_lesson_progress")
    .upsert(update, {
      onConflict: "enrollment_id,lesson_id",
    })
    .select("*")
    .single();

  if (error || !data) {
    return failure("Unable to save lesson progress.", 500);
  }

  await supabase
    .from("learn_enrollments")
    .update({
      started_at: enrollment.started_at ?? now,
      last_accessed_at: now,
    })
    .eq("id", enrollment.id);

  await refreshCourseCompletion(
    supabase,
    String(enrollment.id),
    courseId,
  );

  return success(data);
}

async function refreshCourseCompletion(
  supabase: ReturnType<typeof createClient>,
  enrollmentId: string,
  courseId: string,
): Promise<void> {
  const { data: modules } = await supabase
    .from("learn_course_modules")
    .select("id")
    .eq("course_id", courseId)
    .eq("is_active", true);

  const moduleIds = (modules ?? []).map((item: JsonRecord) =>
    String(item.id)
  );

  if (!moduleIds.length) return;

  const { data: lessons } = await supabase
    .from("learn_lessons")
    .select("id, is_required, is_active")
    .in("module_id", moduleIds)
    .eq("is_active", true);

  const requiredLessons = (lessons ?? []).filter(
    (lesson: JsonRecord) => lesson.is_required === true,
  );

  if (!requiredLessons.length) return;

  const lessonIds = requiredLessons.map((lesson: JsonRecord) =>
    String(lesson.id)
  );

  const { data: progress } = await supabase
    .from("learn_lesson_progress")
    .select("lesson_id, status")
    .eq("enrollment_id", enrollmentId)
    .in("lesson_id", lessonIds);

  const completedIds = new Set(
    (progress ?? [])
      .filter((item: JsonRecord) => item.status === "completed")
      .map((item: JsonRecord) => String(item.lesson_id)),
  );

  const completed = completedIds.size;
  const percent = Math.round((completed / requiredLessons.length) * 100);
  const isComplete = completed === requiredLessons.length;

  await supabase
    .from("learn_enrollments")
    .update({
      completed_at: isComplete ? new Date().toISOString() : null,
      enrollment_status: isComplete ? "completed" : "active",
    })
    .eq("id", enrollmentId);

  // Completion is reflected on the existing enrollment record.
  // No separate completion table is assumed.
  void percent;
}

async function getCourseProgress(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  userId: string,
  courseId: string,
): Promise<Response> {
  const { data: course } = await getCourse(supabase, scope, courseId);
  if (!course) return failure("Course not found.", 404);

  let enrollmentQuery = applyScope(
    supabase.from("learn_enrollments").select("id, enrollment_status, enrolled_at, started_at, completed_at, last_accessed_at"),
    scope,
  ).eq("course_id", courseId);

  if (!scope.isStaff) enrollmentQuery = enrollmentQuery.eq("user_id", userId);

  const { data: enrollments, error } = await enrollmentQuery;

  if (error) return failure("Unable to load course progress.", 500);

  const enrollmentIds = (enrollments ?? []).map((item: JsonRecord) =>
    String(item.id)
  );

  if (!enrollmentIds.length) return success({
    course_id: courseId,
    enrollments: [],
    progress: [],
  });

  const { data: progress, error: progressError } = await supabase
    .from("learn_lesson_progress")
    .select("*")
    .in("enrollment_id", enrollmentIds);

  if (progressError) return failure("Unable to load lesson progress.", 500);

  return success({
    course_id: courseId,
    enrollments: enrollments ?? [],
    progress: progress ?? [],
  });
}

// ==========================================================
// MATERIAL ROUTES
// ==========================================================

async function listMaterials(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  userId: string,
  courseId?: string,
): Promise<Response> {
  let query = applyScope(
    supabase.from("learn_materials").select(MATERIAL_COLUMNS),
    scope,
  ).eq("is_active", true);

  if (courseId) query = query.eq("course_id", courseId);

  const { data, error } = await query.order("created_at", {
    ascending: false,
  }).limit(500);

  if (error) return failure("Unable to load learning materials.", 500);

  if (scope.isStaff) return success(data ?? []);

  const visible: JsonRecord[] = [];

  for (const material of data ?? []) {
    if (!material.course_id) continue;

    const { data: course } = await getCourse(
      supabase,
      scope,
      String(material.course_id),
    );

    if (
      course &&
      await canAccessCourse(supabase, scope, course, userId)
    ) {
      visible.push(material);
    }
  }

  return success(visible);
}

async function createMaterial(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  userId: string,
  body: JsonRecord,
): Promise<Response> {
  const staffError = requireStaff(scope);
  if (staffError) return staffError;

  const title = cleanText(body.title, 200);
  if (!title) return failure("Material title is required.");

  const courseId = body.course_id ?? null;
  const moduleId = body.module_id ?? null;
  const lessonId = body.lesson_id ?? null;

  if (courseId !== null && !isUuid(courseId)) {
    return failure("Invalid course ID.");
  }

  if (moduleId !== null && !isUuid(moduleId)) {
    return failure("Invalid module ID.");
  }

  if (lessonId !== null && !isUuid(lessonId)) {
    return failure("Invalid lesson ID.");
  }

  if (courseId) {
    const { data: course } = await getCourse(
      supabase,
      scope,
      String(courseId),
    );
    if (!course) return failure("Course not found.", 404);
  }

  if (moduleId && courseId) {
    const { data: module } = await getModule(
      supabase,
      String(courseId),
      String(moduleId),
    );
    if (!module) return failure("Module does not belong to this course.", 400);
  }

  if (lessonId && moduleId) {
    const { data: lesson } = await getLesson(
      supabase,
      String(moduleId),
      String(lessonId),
    );
    if (!lesson) return failure("Lesson does not belong to this module.", 400);
  }

  const materialType = cleanText(body.material_type, 50) ?? "document";
  const storagePath = optionalText(body.storage_path, 2000);
  const externalUrl = optionalText(body.external_url, 2000);

  if (!storagePath && !externalUrl) {
    return failure("A storage path or external URL is required.");
  }

  const insert: JsonRecord = {
    ...scopeInsert(scope),
    course_id: courseId,
    module_id: moduleId,
    lesson_id: lessonId,
    uploaded_by: userId,
    title,
    description: optionalText(body.description, 5000),
    material_type: materialType,
    storage_path: storagePath,
    external_url: externalUrl,
    mime_type: optionalText(body.mime_type, 200),
    is_downloadable: body.is_downloadable !== false,
    is_active: true,
  };

  if (body.file_size_bytes !== undefined) {
    const size = safeInteger(body.file_size_bytes, 0, 1073741824);
    if (size === null) return failure("Invalid material file size.");
    insert.file_size_bytes = size;
  }

  const { data, error } = await supabase
    .from("learn_materials")
    .insert(insert)
    .select(MATERIAL_COLUMNS)
    .single();

  if (error || !data) return failure("Unable to create material.", 500);
  return success(data, 201);
}

async function updateMaterial(
  supabase: ReturnType<typeof createClient>,
  scope: ProductScope,
  materialId: string,
  body: JsonRecord,
): Promise<Response> {
  const staffError = requireStaff(scope);
  if (staffError) return staffError;

  if (!isUuid(materialId)) return failure("Invalid material ID.");

  const { data: existing } = await applyScope(
    supabase.from("learn_materials").select(MATERIAL_COLUMNS),
    scope,
  ).eq("id", materialId).maybeSingle();

  if (!existing) return failure("Material not found.", 404);

  const update: JsonRecord = {};

  for (const [field, limit] of [
    ["title", 200],
    ["description", 5000],
    ["storage_path", 2000],
    ["external_url", 2000],
    ["mime_type", 200],
  ] as const) {
    if (body[field] !== undefined) {
      const value = optionalText(body[field], limit);
      if (field === "title" && !value) return failure("Material title is required.");
      if (body[field] !== null && value === null) {
        return failure(`Invalid ${field}.`);
      }
      update[field] = value;
    }
  }

  if (body.is_downloadable !== undefined) {
    if (typeof body.is_downloadable !== "boolean") {
      return failure("is_downloadable must be a boolean.");
    }
    update.is_downloadable = body.is_downloadable;
  }

  if (body.is_active !== undefined) {
    if (typeof body.is_active !== "boolean") {
      return failure("is_active must be a boolean.");
    }
    update.is_active = body.is_active;
  }

  if (!Object.keys(update).length) {
    return failure("No valid material changes were provided.");
  }

  const { data, error } = await applyScope(
    supabase.from("learn_materials").update(update),
    scope,
  ).eq("id", materialId).select(MATERIAL_COLUMNS).maybeSingle();

  if (error) return failure("Unable to update material.", 500);
  if (!data) return failure("Material not found.", 404);
  return success(data);
}

// ==========================================================
// ROUTE HANDLER
// ==========================================================

export async function handleLearnRoute(
  context: ApiContext,
): Promise<Response> {
  try {
    const request = context.request;
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "");
    const method = request.method.toUpperCase();

    const supabase = getSupabase(context);
    const userId = await resolveUserId(context, supabase);

    if (!userId) {
      return failure("Authentication is required.", 401, "UNAUTHENTICATED");
    }

    const body = method === "POST" || method === "PATCH" ||
        method === "PUT"
      ? await readBody(request)
      : null;

    if (
      ["POST", "PATCH", "PUT"].includes(method) &&
      body === null
    ) {
      return failure("A valid JSON request body is required.");
    }

    // Live classroom routes are handled by the dedicated LiveKit module.
    if (path.includes("/live-classes")) {
      return await handleLearnLiveRoute(context);
    }

    if (path.endsWith("/workspaces") && method === "GET") {
      return await listWorkspaces(supabase, userId);
    }

    if (path.endsWith("/workspaces") && method === "POST") {
      return await createWorkspace(supabase, userId, body!);
    }

    const scope = await resolveScope(
      context,
      supabase,
      userId,
      body,
    );

    if (!scope) {
      return failure(
        "Select a valid Learn workspace or institution to continue.",
        400,
        "LEARN_SCOPE_REQUIRED",
      );
    }

    // Workspace members
    if (path.endsWith("/workspace-members") && method === "GET") {
      return await listWorkspaceMembers(supabase, scope);
    }

    if (path.endsWith("/workspace-members") && method === "POST") {
      return await addWorkspaceMember(supabase, scope, body!);
    }

    const memberMatch = path.match(/\/workspace-members\/([^/]+)$/);

    if (memberMatch && method === "PATCH") {
      return await updateWorkspaceMember(
        supabase,
        scope,
        memberMatch[1],
        body!,
      );
    }

    // Courses
    if (path.endsWith("/courses") && method === "GET") {
      return await listCourses(supabase, scope, userId);
    }

    if (path.endsWith("/courses") && method === "POST") {
      return await createCourse(supabase, scope, userId, body!);
    }

    const courseProgressMatch = path.match(
      /\/courses\/([^/]+)\/progress$/,
    );

    if (courseProgressMatch && method === "GET") {
      return await getCourseProgress(
        supabase,
        scope,
        userId,
        courseProgressMatch[1],
      );
    }

    const courseModulesMatch = path.match(
      /\/courses\/([^/]+)\/modules$/,
    );

    if (courseModulesMatch && method === "GET") {
      return await listModules(
        supabase,
        scope,
        userId,
        courseModulesMatch[1],
      );
    }

    if (courseModulesMatch && method === "POST") {
      return await createModule(
        supabase,
        scope,
        courseModulesMatch[1],
        body!,
      );
    }

    const moduleMatch = path.match(
      /\/courses\/([^/]+)\/modules\/([^/]+)$/,
    );

    if (moduleMatch && method === "PATCH") {
      return await updateModule(
        supabase,
        scope,
        moduleMatch[1],
        moduleMatch[2],
        body!,
      );
    }

    const lessonsMatch = path.match(
      /\/courses\/([^/]+)\/modules\/([^/]+)\/lessons$/,
    );

    if (lessonsMatch && method === "GET") {
      return await listLessons(
        supabase,
        scope,
        userId,
        lessonsMatch[1],
        lessonsMatch[2],
      );
    }

    if (lessonsMatch && method === "POST") {
      return await createLesson(
        supabase,
        scope,
        lessonsMatch[1],
        lessonsMatch[2],
        body!,
      );
    }

    const lessonProgressMatch = path.match(
      /\/courses\/([^/]+)\/lessons\/([^/]+)\/progress$/,
    );

    if (lessonProgressMatch && method === "POST") {
      return await updateLessonProgress(
        supabase,
        scope,
        userId,
        lessonProgressMatch[1],
        lessonProgressMatch[2],
        body!,
      );
    }

    const lessonMatch = path.match(
      /\/courses\/([^/]+)\/modules\/([^/]+)\/lessons\/([^/]+)$/,
    );

    if (lessonMatch && method === "PATCH") {
      return await updateLesson(
        supabase,
        scope,
        lessonMatch[1],
        lessonMatch[2],
        lessonMatch[3],
        body!,
      );
    }

    const courseMatch = path.match(/\/courses\/([^/]+)$/);

    if (courseMatch && method === "PATCH") {
      return await updateCourse(
        supabase,
        scope,
        courseMatch[1],
        body!,
      );
    }

    // Enrolments
    if (path.endsWith("/enrollments") && method === "GET") {
      return await listEnrollments(
        supabase,
        scope,
        userId,
        url.searchParams.get("course_id") ?? undefined,
      );
    }

    if (path.endsWith("/enrollments") && method === "POST") {
      return await createEnrollment(
        supabase,
        scope,
        userId,
        body!,
      );
    }

    const enrollmentMatch = path.match(/\/enrollments\/([^/]+)$/);

    if (enrollmentMatch && method === "PATCH") {
      return await updateEnrollment(
        supabase,
        scope,
        userId,
        enrollmentMatch[1],
        body!,
      );
    }

    // Learning materials
    if (path.endsWith("/materials") && method === "GET") {
      return await listMaterials(
        supabase,
        scope,
        userId,
        url.searchParams.get("course_id") ?? undefined,
      );
    }

    if (path.endsWith("/materials") && method === "POST") {
      return await createMaterial(
        supabase,
        scope,
        userId,
        body!,
      );
    }

    const materialMatch = path.match(/\/materials\/([^/]+)$/);

    if (materialMatch && method === "PATCH") {
      return await updateMaterial(
        supabase,
        scope,
        materialMatch[1],
        body!,
      );
    }

    return failure("Learn endpoint not found.", 404, "NOT_FOUND");
  } catch (error) {
    console.error("[ARQLIQUE Learn]", error);

    const message = error instanceof Error
      ? error.message
      : "An unexpected Learn error occurred.";

    if (/permission|access denied|not authorised|not authorized/i.test(message)) {
      return failure(message, 403, "FORBIDDEN");
    }

    return failure(
      "An unexpected Learn service error occurred.",
      500,
      "LEARN_INTERNAL_ERROR",
    );
  }
}