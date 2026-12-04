import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { ApiContext } from "./router.ts";

type Obj = Record<string, unknown>;
type Db = ReturnType<typeof adminClient>;
type Scope = {
  id: string;
  role: string;
  isStaff: boolean;
  workspaceType: string;
  institutionId: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STAFF = new Set([
  "owner", "admin", "exam_admin", "examiner", "exam_officer",
  "question_manager", "marker", "moderator", "results_officer", "auditor"
]);
const CANDIDATE = new Set(["candidate", "learner", "member"]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });

const ok = (data: unknown, status = 200) =>
  json({ success: true, data }, status);

const fail = (
  message: string,
  status = 400,
  code = "REQUEST_FAILED"
) => json({ success: false, error: { code, message } }, status);

const isObj = (v: unknown): v is Obj =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const uuid = (v: unknown): v is string =>
  typeof v === "string" && UUID.test(v);

const text = (v: unknown, max = 4000): v is string =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max;

const num = (v: unknown, min = 0): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min;

const iso = (v: unknown): v is string =>
  typeof v === "string" && Number.isFinite(Date.parse(v));

function cleanPath(pathname: string): string {
  let path = pathname.replace(/\/+$/, "") || "/";

  // Remove the Supabase Edge Function prefix.
  path = path.replace(/^\/functions\/v1\/api(?=\/|$)/, "");

  // Normalise versioned API paths to the central router convention.
  if (path === "/v1" || path.startsWith("/v1/")) {
    path = `/api${path}`;
  }

  // Normalise an empty path.
  if (!path) path = "/";

  return path;
}

function adminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");

  if (!url || !raw) {
    throw new Error("Supabase server configuration is missing.");
  }

  let keys: Record<string, string>;

  try {
    keys = JSON.parse(raw) as Record<string, string>;
  } catch {
    throw new Error("Supabase secret-key configuration is invalid.");
  }

  const key = keys.default;

  if (!key) {
    throw new Error("Supabase default secret key is missing.");
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  });
}

function userClient(req: Request) {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_ANON_KEY");
  const auth = req.headers.get("Authorization");

  if (!url || !key || !auth?.startsWith("Bearer ")) {
    throw new Error("Authentication is required.");
  }

  return createClient(url, key, {
    global: {
      headers: { Authorization: auth }
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  });
}

async function audit(
  db: Db,
  scope: Scope,
  actor: string,
  action: string,
  resource: string,
  id: string | null,
  metadata: Obj = {}
) {
  const { error } = await db
    .from("assess_v2_audit_logs")
    .insert({
      workspace_id: scope.id,
      actor_user_id: actor,
      action,
      resource_type: resource,
      resource_id: id,
      metadata
    });

  if (error) {
    console.error("[Assess audit write failed]", error.code, error.message);
  }
}

function dbError(e: { code?: string; message?: string }) {
  console.error("[Assess V2 DB]", e.code, e.message);

  if (e.code === "23505")
    return fail("A conflicting record already exists.", 409, "CONFLICT");

  if (e.code === "23503")
    return fail("A referenced record is invalid.", 400, "INVALID_REFERENCE");

  if (e.code === "23514" || e.code === "22P02")
    return fail("The supplied data violates a validation rule.", 400, "INVALID_DATA");

  if (e.code === "42501")
    return fail("You are not authorised to perform this operation.", 403, "FORBIDDEN");

  if (e.code === "P0002")
    return fail("The requested record was not found.", 404, "NOT_FOUND");

  if (e.code === "55000")
    return fail(
      e.message || "This operation is not currently permitted.",
      409,
      "INVALID_STATE"
    );

  return fail("The Assess operation could not be completed.", 500, "DATABASE_ERROR");
}

async function resolveScope(
  db: Db,
  userId: string,
  url: URL,
  payload?: Obj
): Promise<Scope | Response> {
  const id = url.searchParams.get("workspace_id") ?? payload?.workspace_id;

  if (!uuid(id)) {
    return fail(
      "A valid workspace_id is required. Create or select an Assess workspace first.",
      400,
      "WORKSPACE_REQUIRED"
    );
  }

  const { data: ws, error: we } = await db
    .from("product_workspaces")
    .select("id,product,workspace_type,status,institution_id")
    .eq("id", id)
    .eq("product", "assess")
    .maybeSingle();

  if (we) return dbError(we);

  if (!ws || ws.status !== "active") {
    return fail("Assess workspace not found or inactive.", 404, "WORKSPACE_NOT_FOUND");
  }

  const { data: member, error: me } = await db
    .from("product_workspace_members")
    .select("role,status")
    .eq("workspace_id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (me) return dbError(me);

  if (!member || member.status !== "active") {
    return fail(
      "You do not have active access to this Assess workspace.",
      403,
      "WORKSPACE_ACCESS_DENIED"
    );
  }

  const role = String(member.role);
  const isStaff = STAFF.has(role);

  if (!isStaff && !CANDIDATE.has(role)) {
    return fail("Your workspace role does not permit Assess access.", 403, "ROLE_NOT_ALLOWED");
  }

  return {
    id,
    role,
    isStaff,
    workspaceType: ws.workspace_type,
    institutionId: ws.institution_id ?? null
  };
}

const staffOnly = (s: Scope) =>
  s.isStaff
    ? null
    : fail("An authorised examination staff role is required.", 403, "STAFF_REQUIRED");

async function ownedAssessment(db: Db, id: string, scope: Scope) {
  return await db
    .from("assess_v2_assessments")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", scope.id)
    .maybeSingle();
}

async function ownedAttempt(
  db: Db,
  id: string,
  userId: string,
  scope: Scope
) {
  return await db
    .from("assess_v2_attempts")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", scope.id)
    .eq("user_id", userId)
    .maybeSingle();
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return Array.from(new Uint8Array(digest))
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}

function newSessionToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));

  return Array.from(bytes)
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}

async function requireAttemptSession(
  req: Request,
  db: Db,
  attemptId: string,
  userId: string
) {
  const token = req.headers.get("X-Assess-Session");

  if (!token || token.length < 32 || token.length > 256) {
    return fail("A valid examination session token is required.", 401, "ATTEMPT_SESSION_REQUIRED");
  }

  const hash = await sha256(token);

  const { data, error } = await db
    .from("assess_v2_attempt_sessions")
    .select("id")
    .eq("attempt_id", attemptId)
    .eq("user_id", userId)
    .eq("token_hash", hash)
    .eq("status", "active")
    .maybeSingle();

  if (error) return dbError(error);

  return data
    ? null
    : fail(
        "This examination session is invalid or has been revoked. Recover the session before continuing.",
        401,
        "ATTEMPT_SESSION_INVALID"
      );
}
async function createWorkspace(context: ApiContext, db: Db) {
  const b = await body(context.req);

  if (!b || !text(b.name, 120)) {
    return fail("Workspace name is required.");
  }

  const kind = b.workspace_type ?? "personal";

  if (!["personal", "organisation", "examination_body", "institution"].includes(String(kind))) {
    return fail("Unsupported workspace type.");
  }

  if (kind === "institution" && !uuid(b.institution_id)) {
    return fail("institution_id is required for an institutional workspace.");
  }

  if (kind !== "institution" && b.institution_id !== undefined && b.institution_id !== null) {
    return fail("Only institutional workspaces may specify institution_id.");
  }

  if (kind === "institution") {
    return fail(
      "Institutional workspace creation must use the existing institution provisioning and membership workflow. Select an already-authorised Assess workspace instead.",
      409,
      "INSTITUTION_WORKSPACE_PROVISIONING_REQUIRED"
    );
  }

  const { data: ws, error } = await db
    .from("product_workspaces")
    .insert({
      product: "assess",
      workspace_type: kind,
      name: b.name.trim(),
      owner_user_id: context.user.id,
      created_by: context.user.id,
      status: "active",
      metadata: {}
    })
    .select("id,product,workspace_type,name,status,created_at")
    .single();

  if (error || !ws) {
    return error ? dbError(error) : fail("Workspace creation failed.", 500);
  }

  const { error: me } = await db
    .from("product_workspace_members")
    .insert({
      workspace_id: ws.id,
      user_id: context.user.id,
      role: "owner",
      status: "active",
      invited_by: context.user.id,
      joined_at: new Date().toISOString()
    });

  if (me) {
    await db.from("product_workspaces").delete().eq("id", ws.id);
    return dbError(me);
  }

  return ok(ws, 201);
}

async function listWorkspaces(userId: string, db: Db) {
  const { data, error } = await db
    .from("product_workspace_members")
    .select(
      "role,status,product_workspaces!inner(id,product,workspace_type,name,status,institution_id,created_at)"
    )
    .eq("user_id", userId)
    .eq("status", "active")
    .eq("product_workspaces.product", "assess");

  if (error) return dbError(error);

  return ok(
    (data ?? [])
      .filter((x: any) => x.product_workspaces?.status === "active")
      .map((x: any) => ({
        ...x.product_workspaces,
        role: x.role
      }))
  );
}

async function workspaceMembers(
  context: ApiContext,
  db: Db,
  workspaceId: string,
  method: string
) {
  if (!uuid(workspaceId)) return fail("Invalid workspace ID.");

  const { data: ws, error: we } = await db
    .from("product_workspaces")
    .select("id,product")
    .eq("id", workspaceId)
    .eq("product", "assess")
    .maybeSingle();

  if (we) return dbError(we);
  if (!ws) return fail("Assess workspace not found.", 404);

  const { data: caller, error: ce } = await db
    .from("product_workspace_members")
    .select("role,status")
    .eq("workspace_id", workspaceId)
    .eq("user_id", context.user.id)
    .eq("status", "active")
    .maybeSingle();

  if (ce) return dbError(ce);

  if (!caller || !["owner", "admin"].includes(caller.role)) {
    return fail("Workspace owner or administrator permission is required.", 403);
  }

  if (method === "GET") {
    const { data, error } = await db
      .from("product_workspace_members")
      .select("id,user_id,role,status,joined_at,created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at");

    return error ? dbError(error) : ok(data ?? []);
  }

  const b = await body(context.req);

  if (!b || !uuid(b.user_id)) {
    return fail("A valid user_id is required.");
  }

  const allowed = [
    "admin",
    "exam_admin",
    "examiner",
    "exam_officer",
    "question_manager",
    "marker",
    "moderator",
    "results_officer",
    "auditor",
    "candidate"
  ];

  if (!allowed.includes(String(b.role))) {
    return fail("Unsupported Assess workspace role.");
  }

  const { data, error } = await db
    .from("product_workspace_members")
    .upsert(
      {
        workspace_id: workspaceId,
        user_id: b.user_id,
        role: b.role,
        status: "active",
        invited_by: context.user.id,
        joined_at: new Date().toISOString()
      },
      { onConflict: "workspace_id,user_id" }
    )
    .select("id,user_id,role,status,joined_at")
    .single();

  return error ? dbError(error) : ok(data, 201);
}

async function createAssessment(
  context: ApiContext,
  db: Db,
  url: URL
) {
  const b = await body(context.req);

  if (!b) return fail("A valid JSON body is required.");

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const denied = staffOnly(s);
  if (denied) return denied;

  const assessmentTitle = b.title ?? b.name;

  if (!text(assessmentTitle, 240)) {
    return fail("title (or legacy name) is required (maximum 240 characters).");
  }

  if (!text(b.assessment_type, 80)) {
    return fail("assessment_type is required.");
  }

  if (
    b.duration_minutes !== undefined &&
    b.duration_minutes !== null &&
    (!num(b.duration_minutes, 1) ||
      !Number.isInteger(b.duration_minutes) ||
      b.duration_minutes > 10080)
  ) {
    return fail("duration_minutes must be an integer from 1 to 10080.");
  }

  if (
    b.max_attempts !== undefined &&
    (!num(b.max_attempts, 1) ||
      !Number.isInteger(b.max_attempts) ||
      b.max_attempts > 100)
  ) {
    return fail("max_attempts must be an integer from 1 to 100.");
  }

  if (b.pass_mark !== undefined && (!num(b.pass_mark) || b.pass_mark > 100)) {
    return fail("pass_mark must be between 0 and 100.");
  }

  for (const k of ["opens_at", "closes_at"]) {
    if (b[k] !== undefined && b[k] !== null && !iso(b[k])) {
      return fail(`${k} must be a valid timestamp.`);
    }
  }

  if (
    b.opens_at &&
    b.closes_at &&
    Date.parse(String(b.opens_at)) >= Date.parse(String(b.closes_at))
  ) {
    return fail("opens_at must be earlier than closes_at.");
  }

  const status = b.status ?? "draft";

  if (!["draft", "review", "approved"].includes(String(status))) {
    return fail("New assessments must start as draft, review or approved.");
  }

  const { data, error } = await db
    .from("assess_v2_assessments")
    .insert({
      workspace_id: s.id,
      institution_id: s.institutionId,
      created_by: context.user.id,
      title: assessmentTitle.trim(),
      description: b.description ?? null,
      instructions: b.instructions ?? null,
      assessment_type: b.assessment_type,
      subject: b.subject ?? null,
      category: b.category ?? null,
      status,
      duration_minutes: b.duration_minutes ?? null,
      opens_at: b.opens_at ?? null,
      closes_at: b.closes_at ?? null,
      max_attempts: b.max_attempts ?? 1,
      pass_mark: b.pass_mark ?? 50,
      randomize_questions: b.randomize_questions === true,
      randomize_options: b.randomize_options === true,
      allow_review: b.allow_review !== false,
      show_results: b.show_results ?? "after_release",
      require_identity_verification: b.require_identity_verification === true,
      verification_method:
        b.verification_method ??
        (b.require_identity_verification ? "provider_hosted" : "none"),
      integrity_settings: isObj(b.integrity_settings)
        ? b.integrity_settings
        : {},
      settings: isObj(b.settings) ? b.settings : {}
    })
    .select("*")
    .single();

  if (error) return dbError(error);

  await audit(
    db,
    s,
    context.user.id,
    "assessment.create",
    "assessment",
    data.id
  );

  return ok(data, 201);
}

async function listAssessments(
  context: ApiContext,
  db: Db,
  url: URL
) {
  const s = await resolveScope(db, context.user.id, url);
  if (s instanceof Response) return s;

  let q = db
    .from("assess_v2_assessments")
    .select(
      "id,workspace_id,title,description,assessment_type,subject,category,status,duration_minutes,opens_at,closes_at,max_attempts,pass_mark,total_marks,created_at,updated_at"
    )
    .eq("workspace_id", s.id)
    .order("created_at", { ascending: false });

  if (!s.isStaff) {
    q = q.in("status", [
      "published",
      "scheduled",
      "active",
      "completed",
      "results_published"
    ]);
  }

  const { data, error } = await q;

  return error ? dbError(error) : ok(data ?? []);
}

async function updateAssessment(
  context: ApiContext,
  db: Db,
  url: URL,
  id: string
) {
  const b = await body(context.req);

  if (!b) return fail("A valid JSON body is required.");

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const denied = staffOnly(s);
  if (denied) return denied;

  const { data: current, error: ce } = await ownedAssessment(db, id, s);

  if (ce) return dbError(ce);
  if (!current) return fail("Assessment not found.", 404);

  const allowed = [
    "title",
    "description",
    "instructions",
    "assessment_type",
    "subject",
    "category",
    "duration_minutes",
    "opens_at",
    "closes_at",
    "max_attempts",
    "pass_mark",
    "randomize_questions",
    "randomize_options",
    "allow_review",
    "show_results",
    "require_identity_verification",
    "verification_method",
    "integrity_settings",
    "settings"
  ];

  if (current.status !== "draft" && current.status !== "review") {
    return fail(
      "Only draft or review assessments can be edited. Create a new version for published content changes.",
      409,
      "ASSESSMENT_LOCKED"
    );
  }

  const patch: Obj = {};

  for (const k of allowed) {
    if (k in b) patch[k] = b[k];
  }

  if ("title" in patch && !text(patch.title, 240)) {
    return fail("Invalid title.");
  }

  patch.updated_at = new Date().toISOString();

  const { data, error } = await db
    .from("assess_v2_assessments")
    .update(patch)
    .eq("id", id)
    .eq("workspace_id", s.id)
    .select("*")
    .single();

  if (error) return dbError(error);

  await audit(
    db,
    s,
    context.user.id,
    "assessment.update",
    "assessment",
    id,
    { fields: Object.keys(patch) }
  );

  return ok(data);
}

async function publishAssessment(
  context: ApiContext,
  db: Db,
  url: URL,
  id: string
) {
  const b = await body(context.req) ?? {};

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const denied = staffOnly(s);
  if (denied) return denied;

  const { data: a, error: assessmentError } =
    await ownedAssessment(db, id, s);

  if (assessmentError) return dbError(assessmentError);
  if (!a) return fail("Assessment not found.", 404);

  if (!["approved", "draft", "review"].includes(a.status)) {
    return fail("Assessment cannot be published from its current state.", 409);
  }

  if (!a.duration_minutes && !a.closes_at) {
    return fail(
      "Set an examination duration or a closing timestamp before publishing.",
      409
    );
  }

  const { data: links, error: le } = await db
    .from("assess_v2_assessment_questions")
    .select(
      "question_id,marks_override,assess_v2_questions!inner(id,status,workspace_id,marks)"
    )
    .eq("assessment_id", id);

  if (le) return dbError(le);

  if (!links?.length) {
    return fail("Add at least one question before publishing.", 409);
  }

  let total = 0;

  for (const link of links as any[]) {
    if (
      link.assess_v2_questions.status !== "active" ||
      link.assess_v2_questions.workspace_id !== s.id
    ) {
      return fail(
        "Assessment contains an unavailable or out-of-workspace question.",
        409
      );
    }

    total += Number(
      link.marks_override ?? link.assess_v2_questions.marks
    );
  }

  if (!(total > 0)) {
    return fail("Assessment must have a positive total mark value.", 409);
  }

  const { data, error } = await db
    .from("assess_v2_assessments")
    .update({
      status: "published",
      total_marks: total,
      published_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    })
    .eq("id", id)
    .eq("workspace_id", s.id)
    .select("*")
    .single();

  if (error) return dbError(error);

  await audit(
    db,
    s,
    context.user.id,
    "assessment.publish",
    "assessment",
    id,
    {
      question_count: links.length,
      total_marks: total
    }
  );

  return ok(data);
}

// ============================================================
// QUESTION BANKS
// ============================================================

async function createBank(
  context: ApiContext,
  db: Db,
  url: URL
) {
  const b = await body(context.req);

  if (!b || !text(b.name, 160)) {
    return fail("Question-bank name is required.");
  }

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const denied = staffOnly(s);
  if (denied) return denied;

  const { data, error } = await db
    .from("assess_v2_question_banks")
    .insert({
      workspace_id: s.id,
      created_by: context.user.id,
      name: b.name.trim(),
      description: b.description ?? null,
      subject: b.subject ?? null,
      category: b.category ?? null,
      is_shared: b.is_shared === true
    })
    .select("*")
    .single();

  if (error) return dbError(error);

  await audit(
    db,
    s,
    context.user.id,
    "question_bank.create",
    "question_bank",
    data.id
  );

  return ok(data, 201);
}

async function listBanks(
  context: ApiContext,
  db: Db,
  url: URL
) {
  const s = await resolveScope(db, context.user.id, url);
  if (s instanceof Response) return s;

  const { data, error } = await db
    .from("assess_v2_question_banks")
    .select("*")
    .eq("workspace_id", s.id)
    .order("created_at", { ascending: false });

  return error ? dbError(error) : ok(data ?? []);
}

// ============================================================
// QUESTIONS
// ============================================================

async function createQuestion(
  context: ApiContext,
  db: Db,
  url: URL
) {
  const b = await body(context.req);

  if (
    !b ||
    !uuid(b.bank_id) ||
    !text(b.prompt, 30000) ||
    !text(b.question_type, 40)
  ) {
    return fail("bank_id, question_type and prompt are required.");
  }

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const denied = staffOnly(s);
  if (denied) return denied;

  const types = [
    "single_choice",
    "multiple_choice",
    "true_false",
    "short_answer",
    "fill_blank",
    "essay",
    "structured",
    "practical",
    "scenario",
    "matching",
    "ordering"
  ];

  if (!types.includes(String(b.question_type))) {
    return fail("Unsupported question_type.");
  }

  const { data: bank, error: be } = await db
    .from("assess_v2_question_banks")
    .select("id")
    .eq("id", b.bank_id)
    .eq("workspace_id", s.id)
    .maybeSingle();

  if (be) return dbError(be);

  if (!bank) {
    return fail("Question bank not found in this workspace.", 404);
  }

  if (
    b.options !== undefined &&
    (
      !Array.isArray(b.options) ||
      b.options.length > 100 ||
      b.options.some(
        (x: unknown) => !isObj(x) || !text(x.text, 2000)
      )
    )
  ) {
    return fail("options must be an array of valid option objects.");
  }

  const { data, error } = await db
    .from("assess_v2_questions")
    .insert({
      workspace_id: s.id,
      bank_id: b.bank_id,
      created_by: context.user.id,
      question_type: b.question_type,
      prompt: b.prompt.trim(),
      instructions: b.instructions ?? null,
      explanation: b.explanation ?? null,
      difficulty: b.difficulty ?? "medium",
      marks: num(b.marks) ? b.marks : 1,
      negative_marks: num(b.negative_marks) ? b.negative_marks : 0,
      tags: Array.isArray(b.tags)
        ? b.tags.filter((x: unknown) => typeof x === "string").slice(0, 50)
        : [],
      media: Array.isArray(b.media) ? b.media : [],
      answer_key: isObj(b.answer_key) ? b.answer_key : {},
      rubric: isObj(b.rubric) ? b.rubric : {}
    })
    .select(
      "id,workspace_id,bank_id,question_type,prompt,instructions,difficulty,marks,negative_marks,tags,media,status,created_at"
    )
    .single();

  if (error) return dbError(error);

  if (Array.isArray(b.options) && b.options.length) {
    const opts = b.options.map((o: any, i: number) => ({
      question_id: data.id,
      option_text: o.text.trim(),
      option_order: Number.isInteger(o.order) ? o.order : i + 1,
      is_correct: o.is_correct === true
    }));

    const { error: oe } = await db
      .from("assess_v2_question_options")
      .insert(opts);

    if (oe) {
      await db
        .from("assess_v2_questions")
        .delete()
        .eq("id", data.id);

      return dbError(oe);
    }
  }

  await audit(
    db,
    s,
    context.user.id,
    "question.create",
    "question",
    data.id
  );

  return ok(data, 201);
}

async function listQuestions(
  context: ApiContext,
  db: Db,
  url: URL
) {
  const s = await resolveScope(db, context.user.id, url);
  if (s instanceof Response) return s;

  if (!s.isStaff) {
    return fail(
      "Question-bank access is restricted to authorised staff.",
      403
    );
  }

  let q = db
    .from("assess_v2_questions")
    .select(
      "id,bank_id,question_type,prompt,instructions,difficulty,marks,negative_marks,tags,media,status,created_at"
    )
    .eq("workspace_id", s.id)
    .order("created_at", { ascending: false });

  const bankId = url.searchParams.get("bank_id");

  if (bankId) {
    if (!uuid(bankId)) return fail("Invalid bank_id.");
    q = q.eq("bank_id", bankId);
  }

  const { data, error } = await q;

  return error ? dbError(error) : ok(data ?? []);
}

// ============================================================
// ATTACH QUESTIONS TO AN ASSESSMENT
// ============================================================

async function attachQuestions(
  context: ApiContext,
  db: Db,
  url: URL,
  assessmentId: string
) {
  const b = await body(context.req);

  if (
    !b ||
    !Array.isArray(b.questions) ||
    b.questions.length < 1 ||
    b.questions.length > 500
  ) {
    return fail("questions must contain 1 to 500 question entries.");
  }

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const denied = staffOnly(s);
  if (denied) return denied;

  const { data: a, error: ae } =
    await ownedAssessment(db, assessmentId, s);

  if (ae) return dbError(ae);

  if (!a || !["draft", "review"].includes(a.status)) {
    return fail("Assessment is not editable.", 409);
  }

  const rows = b.questions.map((x: any, i: number) => ({
    assessment_id: assessmentId,
    question_id: x.question_id,
    question_order: Number.isInteger(x.question_order)
      ? x.question_order
      : i + 1,
    marks_override: num(x.marks_override)
      ? x.marks_override
      : null,
    section_name: text(x.section_name, 120)
      ? x.section_name
      : null,
    required: x.required !== false
  }));

  if (rows.some((x: any) => !uuid(x.question_id))) {
    return fail("Every question entry requires a valid question_id.");
  }

  const { data: questions, error: qe } = await db
    .from("assess_v2_questions")
    .select("id,workspace_id")
    .in("id", rows.map((x: any) => x.question_id))
    .eq("workspace_id", s.id);

  if (qe) return dbError(qe);

  const uniqueIds = new Set(
    rows.map((x: any) => x.question_id)
  );

  if ((questions ?? []).length !== uniqueIds.size) {
    return fail(
      "One or more questions do not belong to this workspace.",
      403
    );
  }

  const { error } = await db
    .from("assess_v2_assessment_questions")
    .upsert(rows, {
      onConflict: "assessment_id,question_id"
    });

  if (error) return dbError(error);

  await audit(
    db,
    s,
    context.user.id,
    "assessment.questions.attach",
    "assessment",
    assessmentId,
    { count: rows.length }
  );

  return ok({ attached: rows.length });
}

// ============================================================
// CANDIDATE MANAGEMENT
// ============================================================

async function createCandidate(
  context: ApiContext,
  db: Db,
  url: URL
) {
  const b = await body(context.req);

  if (!b || !text(b.full_name, 240)) {
    return fail("full_name is required.");
  }

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const denied = staffOnly(s);
  if (denied) return denied;

  if (
    b.user_id !== undefined &&
    b.user_id !== null &&
    !uuid(b.user_id)
  ) {
    return fail("Invalid user_id.");
  }

  if (
    b.institutional_student_id !== undefined &&
    b.institutional_student_id !== null &&
    !uuid(b.institutional_student_id)
  ) {
    return fail("Invalid institutional_student_id.");
  }

  const { data, error } = await db
    .from("assess_v2_candidates")
    .insert({
      workspace_id: s.id,
      user_id: b.user_id ?? null,
      institutional_student_id: b.institutional_student_id ?? null,
      candidate_reference: b.candidate_reference ?? null,
      full_name: b.full_name.trim(),
      email: b.email ?? null,
      created_by: context.user.id,
      metadata: isObj(b.metadata) ? b.metadata : {}
    })
    .select("*")
    .single();

  if (error) return dbError(error);

  await audit(
    db,
    s,
    context.user.id,
    "candidate.create",
    "candidate",
    data.id
  );

  return ok(data, 201);
}

// ============================================================
// EXAMINATION REGISTRATION
// ============================================================

async function registerCandidate(
  context: ApiContext,
  db: Db,
  url: URL,
  assessmentId: string
) {
  const b = await body(context.req);

  if (!b || !uuid(b.candidate_id)) {
    return fail("candidate_id is required.");
  }

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const denied = staffOnly(s);
  if (denied) return denied;

  const { data: a, error: ae } =
    await ownedAssessment(db, assessmentId, s);

  if (ae) return dbError(ae);
  if (!a) return fail("Assessment not found.", 404);

  const { data: c, error: ce } = await db
    .from("assess_v2_candidates")
    .select("id")
    .eq("id", b.candidate_id)
    .eq("workspace_id", s.id)
    .maybeSingle();

  if (ce) return dbError(ce);
  if (!c) return fail("Candidate not found in this workspace.", 404);

  const { data, error } = await db
    .from("assess_v2_registrations")
    .upsert(
      {
        assessment_id: assessmentId,
        candidate_id: b.candidate_id,
        status: b.status ?? "registered"
      },
      { onConflict: "assessment_id,candidate_id" }
    )
    .select("*")
    .single();

  if (error) return dbError(error);

  await audit(
    db,
    s,
    context.user.id,
    "candidate.register",
    "registration",
    data.id
  );

  return ok(data, 201);
}

// ============================================================
// START CBT ATTEMPT
// ============================================================

async function startAttempt(
  context: ApiContext,
  db: Db,
  url: URL
) {
  const b = await body(context.req);

  if (!b || !uuid(b.assessment_id)) {
    return fail("assessment_id is required.");
  }

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const { data: a, error: ae } =
    await ownedAssessment(db, b.assessment_id, s);

  if (ae) return dbError(ae);
  if (!a) return fail("Assessment not found.", 404);

  const { data: c, error: ce } = await db
    .from("assess_v2_candidates")
    .select("id")
    .eq("workspace_id", s.id)
    .eq("user_id", context.user.id)
    .eq("status", "active")
    .maybeSingle();

  if (ce) return dbError(ce);

  if (!c) {
    return fail(
      "No active candidate profile is linked to this account in this workspace.",
      403,
      "CANDIDATE_PROFILE_REQUIRED"
    );
  }

  const { data, error } = await db.rpc(
    "assess_v2_start_attempt",
    {
      p_assessment_id: b.assessment_id,
      p_candidate_id: c.id,
      p_user_id: context.user.id
    }
  );

  if (error) return dbError(error);

  const attempt = Array.isArray(data) ? data[0] : data;

  if (!attempt?.id) {
    return fail(
      "Attempt creation returned an invalid result.",
      500
    );
  }

  const token = newSessionToken();
  const tokenHash = await sha256(token);

  const { error: se } = await db
    .from("assess_v2_attempt_sessions")
    .insert({
      attempt_id: attempt.id,
      user_id: context.user.id,
      token_hash: tokenHash,
      status: "active"
    });

  if (se) {
    await db
      .from("assess_v2_attempts")
      .update({ status: "voided" })
      .eq("id", attempt.id);

    return dbError(se);
  }

  return ok(
    {
      attempt,
      session_token: token
    },
    201
  );
}

// ============================================================
// CANDIDATE ATTEMPT ACCESS
// ============================================================

async function candidateAttempt(
  context: ApiContext,
  db: Db,
  url: URL,
  attemptId: string,
  mode: "get" | "questions" | "answers"
) {
  if (!uuid(attemptId)) return fail("Invalid attempt ID.");

  const s = await resolveScope(db, context.user.id, url);
  if (s instanceof Response) return s;

  const { data: attempt, error } = await ownedAttempt(
    db,
    attemptId,
    context.user.id,
    s
  );

  if (error) return dbError(error);
  if (!attempt) return fail("Attempt not found.", 404);

  const sessionError = await requireAttemptSession(
    context.req,
    db,
    attemptId,
    context.user.id
  );

  if (sessionError) return sessionError;

  if (mode === "get") {
    return ok({
      id: attempt.id,
      assessment_id: attempt.assessment_id,
      status: attempt.status,
      attempt_number: attempt.attempt_number,
      started_at: attempt.started_at,
      expires_at: attempt.expires_at,
      submission_deadline: attempt.submission_deadline,
      submitted_at: attempt.submitted_at,
      last_activity_at: attempt.last_activity_at,
      session_version: attempt.session_version
    });
  }

  if (attempt.status !== "started") {
    return fail("This attempt is no longer accepting requests.", 409);
  }

  const now = Date.now();
  const deadline = attempt.expires_at
    ? Date.parse(attempt.expires_at)
    : attempt.submission_deadline
      ? Date.parse(attempt.submission_deadline)
      : null;

  if (deadline !== null && now >= deadline) {
    return fail("The examination attempt has expired.", 409, "ATTEMPT_EXPIRED");
  }

  if (mode === "questions") {
    const { data: links, error: le } = await db
      .from("assess_v2_assessment_questions")
      .select(
        "question_order,marks_override,section_name,required,assess_v2_questions!inner(id,question_type,prompt,instructions,difficulty,marks,media)"
      )
      .eq("assessment_id", attempt.assessment_id)
      .order("question_order");

    if (le) return dbError(le);

    const questionIds = (links ?? []).map(
      (x: any) => x.assess_v2_questions.id
    );

    let options: any[] = [];

    if (questionIds.length) {
      const { data, error: oe } = await db
        .from("assess_v2_question_options")
        .select("id,question_id,option_text,option_order")
        .in("question_id", questionIds)
        .order("option_order");

      if (oe) return dbError(oe);
      options = data ?? [];
    }

    const result = (links ?? []).map((link: any) => {
      const q = link.assess_v2_questions;

      return {
        id: q.id,
        question_type: q.question_type,
        prompt: q.prompt,
        instructions: q.instructions,
        difficulty: q.difficulty,
        marks: link.marks_override ?? q.marks,
        media: q.media,
        section_name: link.section_name,
        required: link.required,
        question_order: link.question_order,
        options: options
          .filter((o) => o.question_id === q.id)
          .map((o) => ({
            id: o.id,
            text: o.option_text,
            order: o.option_order
          }))
      };
    });

    return ok({
      attempt_id: attempt.id,
      questions: result,
      expires_at: attempt.expires_at,
      submission_deadline: attempt.submission_deadline
    });
  }

  const { data: answers, error: answerError } = await db
    .from("assess_v2_answers")
    .select("id,question_id,answer,updated_at")
    .eq("attempt_id", attemptId);

  if (answerError) return dbError(answerError);

  return ok({
    attempt_id: attempt.id,
    answers: answers ?? []
  });
}

// ============================================================
// SAVE ANSWER
// ============================================================

async function saveAnswer(
  context: ApiContext,
  db: Db,
  url: URL,
  attemptId: string
) {
  if (!uuid(attemptId)) return fail("Invalid attempt ID.");

  const b = await body(context.req);

  if (!b || !uuid(b.question_id)) {
    return fail("question_id is required.");
  }

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const { data: attempt, error } = await ownedAttempt(
    db,
    attemptId,
    context.user.id,
    s
  );

  if (error) return dbError(error);
  if (!attempt) return fail("Attempt not found.", 404);

  const sessionError = await requireAttemptSession(
    context.req,
    db,
    attemptId,
    context.user.id
  );

  if (sessionError) return sessionError;

  if (attempt.status !== "started") {
    return fail("This attempt is no longer accepting answers.", 409);
  }

  const answer = b.answer;

  if (
    answer !== null &&
    answer !== undefined &&
    typeof answer !== "string" &&
    typeof answer !== "number" &&
    typeof answer !== "boolean" &&
    !Array.isArray(answer) &&
    !isObj(answer)
  ) {
    return fail("Unsupported answer format.");
  }

  if (JSON.stringify(answer ?? null).length > 50000) {
    return fail("Answer payload exceeds the permitted size.");
  }

  const { data, error: saveError } = await db.rpc(
    "assess_v2_save_answer",
    {
      p_attempt_id: attemptId,
      p_user_id: context.user.id,
      p_question_id: b.question_id,
      p_answer: answer ?? null
    }
  );

  if (saveError) return dbError(saveError);

  return ok({
    saved: true,
    result: data ?? null
  });
}

// ============================================================
// ATTEMPT HEARTBEAT
// ============================================================

async function heartbeat(
  context: ApiContext,
  db: Db,
  url: URL,
  attemptId: string
) {
  if (!uuid(attemptId)) return fail("Invalid attempt ID.");

  const b = await body(context.req) ?? {};

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const { data: attempt, error } = await ownedAttempt(
    db,
    attemptId,
    context.user.id,
    s
  );

  if (error) return dbError(error);
  if (!attempt) return fail("Attempt not found.", 404);

  const sessionError = await requireAttemptSession(
    context.req,
    db,
    attemptId,
    context.user.id
  );

  if (sessionError) return sessionError;

  if (attempt.status !== "started") {
    return fail("This attempt is no longer active.", 409);
  }

  const now = new Date().toISOString();

  const { error: updateError } = await db
    .from("assess_v2_attempt_sessions")
    .update({
      last_heartbeat_at: now
    })
    .eq("attempt_id", attemptId)
    .eq("user_id", context.user.id)
    .eq("status", "active");

  if (updateError) return dbError(updateError);

  const { error: attemptError } = await db
    .from("assess_v2_attempts")
    .update({
      last_activity_at: now
    })
    .eq("id", attemptId)
    .eq("workspace_id", s.id)
    .eq("user_id", context.user.id)
    .eq("status", "started");

  if (attemptError) return dbError(attemptError);

  return ok({
    heartbeat_at: now,
    expires_at: attempt.expires_at,
    submission_deadline: attempt.submission_deadline
  });
}

// ============================================================
// RECOVER ATTEMPT SESSION
// ============================================================

async function recoverAttemptSession(
  context: ApiContext,
  db: Db,
  url: URL,
  attemptId: string
) {
  if (!uuid(attemptId)) return fail("Invalid attempt ID.");

  const b = await body(context.req) ?? {};

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const { data: attempt, error } = await ownedAttempt(
    db,
    attemptId,
    context.user.id,
    s
  );

  if (error) return dbError(error);
  if (!attempt) return fail("Attempt not found.", 404);

  if (attempt.status !== "started") {
    return fail("Only an active attempt can be recovered.", 409);
  }

  const now = Date.now();
  const deadline = attempt.expires_at
    ? Date.parse(attempt.expires_at)
    : attempt.submission_deadline
      ? Date.parse(attempt.submission_deadline)
      : null;

  if (deadline !== null && now >= deadline) {
    return fail("This attempt has expired and cannot be recovered.", 409);
  }

  const token = newSessionToken();
  const tokenHash = await sha256(token);
  const timestamp = new Date().toISOString();

  const { error: revokeError } = await db
    .from("assess_v2_attempt_sessions")
    .update({
      status: "revoked",
      revoked_at: timestamp,
      revoked_reason: "session_recovered"
    })
    .eq("attempt_id", attemptId)
    .eq("user_id", context.user.id)
    .eq("status", "active");

  if (revokeError) return dbError(revokeError);

  const { error: insertError } = await db
    .from("assess_v2_attempt_sessions")
    .insert({
      attempt_id: attemptId,
      user_id: context.user.id,
      token_hash: tokenHash,
      status: "active"
    });

  if (insertError) return dbError(insertError);

  return ok({
    attempt_id: attemptId,
    session_token: token,
    expires_at: attempt.expires_at,
    submission_deadline: attempt.submission_deadline
  });
}

// ============================================================
// SUBMIT ATTEMPT
// ============================================================

async function submitAttempt(
  context: ApiContext,
  db: Db,
  url: URL,
  attemptId: string
) {
  if (!uuid(attemptId)) return fail("Invalid attempt ID.");

  const b = await body(context.req) ?? {};

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const { data: attempt, error } = await ownedAttempt(
    db,
    attemptId,
    context.user.id,
    s
  );

  if (error) return dbError(error);
  if (!attempt) return fail("Attempt not found.", 404);

  const sessionError = await requireAttemptSession(
    context.req,
    db,
    attemptId,
    context.user.id
  );

  if (sessionError) return sessionError;

  if (attempt.status !== "started" && attempt.status !== "submitted") {
    return fail("This attempt cannot be submitted in its current state.", 409);
  }

  const requestId = uuid(b.submission_request_id)
    ? b.submission_request_id
    : crypto.randomUUID();

  const { data, error: submitError } = await db.rpc(
    "assess_v2_submit_attempt",
    {
      p_attempt_id: attemptId,
      p_user_id: context.user.id,
      p_submission_request_id: requestId
    }
  );

  if (submitError) return dbError(submitError);

  return ok({
    submitted: true,
    submission_request_id: requestId,
    result: data ?? null
  });
}


// ============================================================
// IDENTITY VERIFICATION REQUEST
// ============================================================

async function createVerificationCheck(
  context: ApiContext,
  db: Db,
  url: URL,
  attemptId: string
) {
  if (!uuid(attemptId)) return fail("Invalid attempt ID.");

  const b = await body(context.req) ?? {};

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const { data: attempt, error } = await ownedAttempt(
    db,
    attemptId,
    context.user.id,
    s
  );

  if (error) return dbError(error);
  if (!attempt) return fail("Attempt not found.", 404);

  const sessionError = await requireAttemptSession(
    context.req,
    db,
    attemptId,
    context.user.id
  );

  if (sessionError) return sessionError;

  if (attempt.status !== "started") {
    return fail("Identity verification is only available during an active attempt.", 409);
  }

  const { data: assessment, error: assessmentError } =
    await ownedAssessment(db, attempt.assessment_id, s);

  if (assessmentError) return dbError(assessmentError);
  if (!assessment) return fail("Assessment not found.", 404);

  if (!assessment.require_identity_verification) {
    return fail("Identity verification is not required for this assessment.", 409);
  }

  if (assessment.verification_method === "provider_hosted") {
    return fail(
      "A hosted identity-verification provider has not been configured.",
      503,
      "IDENTITY_PROVIDER_NOT_CONFIGURED"
    );
  }

  if (assessment.verification_method !== "manual") {
    return fail("Unsupported verification method.", 409);
  }

  const { data, error: insertError } = await db
    .from("assess_v2_verification_checks")
    .insert({
      attempt_id: attemptId,
      user_id: context.user.id,
      provider: "manual",
      status: "pending",
      checked_at: new Date().toISOString(),
      metadata: {
        submitted_by_candidate: true
      }
    })
    .select("*")
    .single();

  if (insertError) return dbError(insertError);

  return ok(data, 201);
}

// ============================================================
// MANUAL IDENTITY VERIFICATION REVIEW
// ============================================================

async function manualVerificationReview(
  context: ApiContext,
  db: Db,
  url: URL,
  checkId: string
) {
  if (!uuid(checkId)) return fail("Invalid verification-check ID.");

  const b = await body(context.req);

  if (!b || !["verified", "rejected"].includes(String(b.status))) {
    return fail("status must be verified or rejected.");
  }

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const denied = staffOnly(s);
  if (denied) return denied;

  const { data: check, error } = await db
    .from("assess_v2_verification_checks")
    .select("id,attempt_id,status")
    .eq("id", checkId)
    .maybeSingle();

  if (error) return dbError(error);
  if (!check) return fail("Verification check not found.", 404);

  const { data: attempt, error: ae } = await db
    .from("assess_v2_attempts")
    .select("id,workspace_id,status,user_id")
    .eq("id", check.attempt_id)
    .eq("workspace_id", s.id)
    .maybeSingle();

  if (ae) return dbError(ae);
  if (!attempt) return fail("Attempt not found in this workspace.", 404);

  if (attempt.status !== "started") {
    return fail("The attempt is no longer active.", 409);
  }

  const timestamp = new Date().toISOString();
  const verified = b.status === "verified";

  const { data, error: updateError } = await db
    .from("assess_v2_verification_checks")
    .update({
      status: b.status,
      verified_at: verified ? timestamp : null,
      metadata: {
        reviewed_by: context.user.id,
        review_notes: text(b.notes, 2000) ? b.notes : null
      }
    })
    .eq("id", checkId)
    .select("*")
    .single();

  if (updateError) return dbError(updateError);

  if (verified) {
    const { error: attemptError } = await db
      .from("assess_v2_attempts")
      .update({
        identity_verified_at: timestamp
      })
      .eq("id", attempt.id)
      .eq("workspace_id", s.id)
      .eq("status", "started");

    if (attemptError) return dbError(attemptError);
  } else {
    const { error: attemptError } = await db
      .from("assess_v2_attempts")
      .update({
        identity_verified_at: null
      })
      .eq("id", attempt.id)
      .eq("workspace_id", s.id);

    if (attemptError) return dbError(attemptError);
  }

  await audit(
    db,
    s,
    context.user.id,
    "verification.review",
    "verification_check",
    checkId,
    { status: b.status }
  );

  return ok(data);
}

// ============================================================
// EXAM GUARD — CREATE INTEGRITY EVENT
// ============================================================

async function createIntegrityEvent(
  context: ApiContext,
  db: Db,
  url: URL,
  attemptId: string
) {
  if (!uuid(attemptId)) return fail("Invalid attempt ID.");

  const b = await body(context.req);

  if (!b || !text(b.event_type, 100)) {
    return fail("event_type is required.");
  }

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const { data: attempt, error } = await ownedAttempt(
    db,
    attemptId,
    context.user.id,
    s
  );

  if (error) return dbError(error);
  if (!attempt) return fail("Attempt not found.", 404);

  const sessionError = await requireAttemptSession(
    context.req,
    db,
    attemptId,
    context.user.id
  );

  if (sessionError) return sessionError;

  if (attempt.status !== "started") {
    return fail("Integrity events cannot be submitted for an inactive attempt.", 409);
  }

  const allowedEvents = [
    "tab_hidden",
    "window_blur",
    "fullscreen_exit",
    "copy_attempt",
    "paste_attempt",
    "context_menu",
    "multiple_faces_detected",
    "face_not_detected",
    "camera_interruption",
    "network_interruption",
    "browser_reconnect",
    "device_change",
    "manual_observation",
    "other"
  ];

  if (!allowedEvents.includes(String(b.event_type))) {
    return fail("Unsupported integrity event type.");
  }

  const severity = ["low", "medium", "high"].includes(String(b.severity))
    ? b.severity
    : "low";

  const { data, error: insertError } = await db
    .from("assess_v2_integrity_events")
    .insert({
      attempt_id: attemptId,
      event_type: b.event_type,
      severity,
      occurred_at: iso(b.occurred_at)
        ? b.occurred_at
        : new Date().toISOString(),
      metadata: isObj(b.metadata) ? b.metadata : {},
      review_status: "pending"
    })
    .select("*")
    .single();

  if (insertError) return dbError(insertError);

  return ok(data, 201);
}

// ============================================================
// EXAM GUARD — HUMAN REVIEW
// ============================================================

async function reviewIntegrityEvent(
  context: ApiContext,
  db: Db,
  url: URL,
  eventId: string
) {
  if (!uuid(eventId)) return fail("Invalid integrity-event ID.");

  const b = await body(context.req);

  if (
    !b ||
    !["reviewed", "dismissed", "escalated"].includes(String(b.review_status))
  ) {
    return fail("review_status must be reviewed, dismissed or escalated.");
  }

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const denied = staffOnly(s);
  if (denied) return denied;

  const { data: event, error } = await db
    .from("assess_v2_integrity_events")
    .select("id,attempt_id")
    .eq("id", eventId)
    .maybeSingle();

  if (error) return dbError(error);
  if (!event) return fail("Integrity event not found.", 404);

  const { data: attempt, error: ae } = await db
    .from("assess_v2_attempts")
    .select("id")
    .eq("id", event.attempt_id)
    .eq("workspace_id", s.id)
    .maybeSingle();

  if (ae) return dbError(ae);
  if (!attempt) return fail("Attempt not found in this workspace.", 404);

  const { data, error: updateError } = await db
    .from("assess_v2_integrity_events")
    .update({
      review_status: b.review_status,
      reviewed_by: context.user.id,
      reviewed_at: new Date().toISOString(),
      review_notes: text(b.notes, 3000) ? b.notes : null
    })
    .eq("id", eventId)
    .select("*")
    .single();

  if (updateError) return dbError(updateError);

  await audit(
    db,
    s,
    context.user.id,
    "integrity_event.review",
    "integrity_event",
    eventId,
    { review_status: b.review_status }
  );

  return ok(data);
}

// ============================================================
// MARKING CENTRE
// ============================================================

async function markAttempt(
  context: ApiContext,
  db: Db,
  url: URL,
  attemptId: string
) {
  if (!uuid(attemptId)) return fail("Invalid attempt ID.");

  const b = await body(context.req);

  if (
    !b ||
    !Array.isArray(b.marks) ||
    b.marks.length < 1 ||
    b.marks.length > 500
  ) {
    return fail("marks must contain 1 to 500 marking entries.");
  }

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  if (!["owner", "admin", "exam_admin", "examiner", "marker"].includes(s.role)) {
    return fail("Your role does not permit marking.", 403);
  }

  const { data: attempt, error } = await db
    .from("assess_v2_attempts")
    .select("id,assessment_id,status,workspace_id")
    .eq("id", attemptId)
    .eq("workspace_id", s.id)
    .maybeSingle();

  if (error) return dbError(error);
  if (!attempt) return fail("Attempt not found.", 404);

  if (!["submitted", "marked", "moderated"].includes(attempt.status)) {
    return fail("Only submitted attempts can be marked.", 409);
  }

  const questionIds = b.marks.map((x: any) => x.question_id);

  if (questionIds.some((id: unknown) => !uuid(id))) {
    return fail("Every marking entry requires a valid question_id.");
  }

  const uniqueIds = new Set(questionIds);

  if (uniqueIds.size !== questionIds.length) {
    return fail("Duplicate question marking entries are not allowed.");
  }

  const { data: links, error: linkError } = await db
    .from("assess_v2_assessment_questions")
    .select("question_id,marks_override,assess_v2_questions!inner(marks)")
    .eq("assessment_id", attempt.assessment_id)
    .in("question_id", questionIds);

  if (linkError) return dbError(linkError);

  if ((links ?? []).length !== uniqueIds.size) {
    return fail("One or more questions do not belong to this assessment.");
  }

  const maxMarks = new Map<string, number>();

  for (const link of links as any[]) {
    maxMarks.set(
      link.question_id,
      Number(link.marks_override ?? link.assess_v2_questions.marks)
    );
  }

  for (const item of b.marks) {
    if (
      !num(item.marks_awarded) ||
      item.marks_awarded > (maxMarks.get(item.question_id) ?? -1)
    ) {
      return fail(
        "Awarded marks must be between zero and the question's maximum marks."
      );
    }
  }

  const rows = b.marks.map((item: any) => ({
    attempt_id: attemptId,
    question_id: item.question_id,
    marker_user_id: context.user.id,
    marks_awarded: item.marks_awarded,
    feedback: text(item.feedback, 5000) ? item.feedback : null,
    status: "marked"
  }));

  const { data, error: insertError } = await db
    .from("assess_v2_marks")
    .upsert(rows, {
      onConflict: "attempt_id,question_id"
    })
    .select("*");

  if (insertError) return dbError(insertError);

  const { error: statusError } = await db
    .from("assess_v2_attempts")
    .update({ status: "marked" })
    .eq("id", attemptId)
    .eq("workspace_id", s.id);

  if (statusError) return dbError(statusError);

  await audit(
    db,
    s,
    context.user.id,
    "attempt.mark",
    "attempt",
    attemptId,
    { questions_marked: rows.length }
  );

  return ok({
    attempt_id: attemptId,
    marks: data ?? []
  });
}

// ============================================================
// MODERATION
// ============================================================

async function moderateMark(
  context: ApiContext,
  db: Db,
  url: URL,
  attemptId: string
) {
  if (!uuid(attemptId)) return fail("Invalid attempt ID.");

  const b = await body(context.req);

  if (
    !b ||
    !uuid(b.question_id) ||
    !["approved", "returned", "adjusted"].includes(String(b.decision))
  ) {
    return fail("question_id and a valid moderation decision are required.");
  }

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  if (!["owner", "admin", "exam_admin", "moderator"].includes(s.role)) {
    return fail("Your role does not permit moderation.", 403);
  }

  const { data: attempt, error } = await db
    .from("assess_v2_attempts")
    .select("id,assessment_id,status")
    .eq("id", attemptId)
    .eq("workspace_id", s.id)
    .maybeSingle();

  if (error) return dbError(error);
  if (!attempt) return fail("Attempt not found.", 404);

  const { data: mark, error: markError } = await db
    .from("assess_v2_marks")
    .select("*")
    .eq("attempt_id", attemptId)
    .eq("question_id", b.question_id)
    .maybeSingle();

  if (markError) return dbError(markError);
  if (!mark) return fail("Mark not found.", 404);

  if (
    b.decision === "adjusted" &&
    (!num(b.marks_awarded) || !text(b.reason, 20) || b.marks_awarded > 100000)
  ) {
    return fail("An adjusted mark and moderation reason are required.");
  }

  const { data, error: insertError } = await db
    .from("assess_v2_moderation")
    .insert({
      attempt_id: attemptId,
      question_id: b.question_id,
      mark_id: mark.id,
      moderator_user_id: context.user.id,
      decision: b.decision,
      original_marks: mark.marks_awarded,
      adjusted_marks: b.decision === "adjusted"
        ? b.marks_awarded
        : mark.marks_awarded,
      reason: text(b.reason, 3000) ? b.reason : null
    })
    .select("*")
    .single();

  if (insertError) return dbError(insertError);

  if (b.decision === "adjusted") {
    const { error: updateError } = await db
      .from("assess_v2_marks")
      .update({
        marks_awarded: b.marks_awarded,
        status: "moderated"
      })
      .eq("id", mark.id);

    if (updateError) return dbError(updateError);
  }

  await audit(
    db,
    s,
    context.user.id,
    "attempt.moderate",
    "attempt",
    attemptId,
    {
      question_id: b.question_id,
      decision: b.decision
    }
  );

  return ok(data, 201);
}

// ============================================================
// RESULTS
// ============================================================

async function listResults(
  context: ApiContext,
  db: Db,
  url: URL
) {
  const s = await resolveScope(db, context.user.id, url);
  if (s instanceof Response) return s;

  const assessmentId = url.searchParams.get("assessment_id");

  let q = db
    .from("assess_v2_results")
    .select("*")
    .eq("workspace_id", s.id)
    .order("created_at", { ascending: false });

  if (assessmentId) {
    if (!uuid(assessmentId)) return fail("Invalid assessment_id.");
    q = q.eq("assessment_id", assessmentId);
  }

  if (!s.isStaff) {
    q = q.eq("user_id", context.user.id);
  }

  const { data, error } = await q;

  return error ? dbError(error) : ok(data ?? []);
}

// ============================================================
// PUBLISH RESULTS
// ============================================================

async function publishResults(
  context: ApiContext,
  db: Db,
  url: URL,
  assessmentId: string
) {
  if (!uuid(assessmentId)) return fail("Invalid assessment ID.");

  const b = await body(context.req) ?? {};

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const denied = staffOnly(s);
  if (denied) return denied;

  const { data: assessment, error } =
    await ownedAssessment(db, assessmentId, s);

  if (error) return dbError(error);
  if (!assessment) return fail("Assessment not found.", 404);

  const { data: attempts, error: attemptError } = await db
    .from("assess_v2_attempts")
    .select("id,candidate_id,user_id,status")
    .eq("assessment_id", assessmentId)
    .eq("workspace_id", s.id)
    .in("status", ["submitted", "marked", "moderated"]);

  if (attemptError) return dbError(attemptError);

  if (!attempts?.length) {
    return fail("There are no completed attempts to publish.", 409);
  }

  const attemptIds = attempts.map((x: any) => x.id);

  const { data: marks, error: markError } = await db
    .from("assess_v2_marks")
    .select("attempt_id,marks_awarded")
    .in("attempt_id", attemptIds);

  if (markError) return dbError(markError);

  const totals = new Map<string, number>();

  for (const mark of marks ?? []) {
    totals.set(
      mark.attempt_id,
      (totals.get(mark.attempt_id) ?? 0) + Number(mark.marks_awarded)
    );
  }

  const totalMarks = Number(assessment.total_marks ?? 0);

  if (!(totalMarks > 0)) {
    return fail("Assessment total marks must be configured before results publication.", 409);
  }

  const rows = attempts.map((attempt: any) => {
    const score = totals.get(attempt.id) ?? 0;
    const percentage = (score / totalMarks) * 100;

    return {
      workspace_id: s.id,
      assessment_id: assessmentId,
      attempt_id: attempt.id,
      candidate_id: attempt.candidate_id,
      user_id: attempt.user_id,
      score,
      total_marks: totalMarks,
      percentage,
      passed: percentage >= Number(assessment.pass_mark ?? 50),
      published_at: new Date().toISOString()
    };
  });

  const { data, error: resultError } = await db
    .from("assess_v2_results")
    .upsert(rows, {
      onConflict: "attempt_id"
    })
    .select("*");

  if (resultError) return dbError(resultError);

  const { error: updateError } = await db
    .from("assess_v2_assessments")
    .update({
      status: "results_published",
      updated_at: new Date().toISOString()
    })
    .eq("id", assessmentId)
    .eq("workspace_id", s.id);

  if (updateError) return dbError(updateError);

  await audit(
    db,
    s,
    context.user.id,
    "assessment.results.publish",
    "assessment",
    assessmentId,
    { published_count: rows.length }
  );

  return ok({
    assessment_id: assessmentId,
    published_count: data?.length ?? 0,
    results: data ?? []
  });
}

// ============================================================
// ISSUE CERTIFICATE RECORD
// ============================================================

async function issueCertificate(
  context: ApiContext,
  db: Db,
  url: URL,
  assessmentId: string
) {
  if (!uuid(assessmentId)) return fail("Invalid assessment ID.");

  const b = await body(context.req);

  if (!b || !uuid(b.result_id)) {
    return fail("result_id is required.");
  }

  const s = await resolveScope(db, context.user.id, url, b);
  if (s instanceof Response) return s;

  const denied = staffOnly(s);
  if (denied) return denied;

  const { data: assessment, error: ae } =
    await ownedAssessment(db, assessmentId, s);

  if (ae) return dbError(ae);
  if (!assessment) return fail("Assessment not found.", 404);

  const { data: result, error: re } = await db
    .from("assess_v2_results")
    .select("id,assessment_id,candidate_id,user_id,passed")
    .eq("id", b.result_id)
    .eq("workspace_id", s.id)
    .eq("assessment_id", assessmentId)
    .maybeSingle();

  if (re) return dbError(re);
  if (!result) return fail("Published result not found.", 404);

  if (result.passed !== true) {
    return fail("A certificate cannot be issued for an unsuccessful result.", 409);
  }

  const certificateNumber = `ARQ-${crypto.randomUUID().replaceAll("-", "").toUpperCase()}`;

  const { data, error } = await db
    .from("assess_v2_certificates")
    .insert({
      workspace_id: s.id,
      assessment_id: assessmentId,
      result_id: result.id,
      candidate_id: result.candidate_id,
      user_id: result.user_id,
      certificate_number: certificateNumber,
      status: "issued",
      issued_at: new Date().toISOString(),
      metadata: {}
    })
    .select("*")
    .single();

  if (error) return dbError(error);

  await audit(
    db,
    s,
    context.user.id,
    "certificate.issue",
    "certificate",
    data.id
  );

  return ok(data, 201);
}// ============================================================
// ARQLIQUE ASSESS V2 — MAIN API ROUTE DISPATCHER
// ============================================================

export async function handleAssessRoute(
  context: ApiContext
): Promise<Response | null> {
  const url = new URL(context.req.url);
  const path = cleanPath(url.pathname);
  const method = context.req.method.toUpperCase();

  if (!path.startsWith("/api/v1/assess")) {
    return null;
  }

  try {
    const db = adminClient();

    // --------------------------------------------------------
    // WORKSPACES
    // --------------------------------------------------------

    let match = path.match(
      /^\/api\/v1\/assess\/workspaces\/([^/]+)\/members$/
    );

    if (match && ["GET", "POST"].includes(method)) {
      return await workspaceMembers(
        context,
        db,
        match[1],
        method
      );
    }

    if (
      path === "/api/v1/assess/workspaces" &&
      method === "GET"
    ) {
      return await listWorkspaces(context.user.id, db);
    }

    if (
      path === "/api/v1/assess/workspaces" &&
      method === "POST"
    ) {
      return await createWorkspace(context, db);
    }

    if (
      path === "/api/v1/assess/workspaces/personal" &&
      method === "POST"
    ) {
      const { data: existing, error } = await db
        .from("product_workspace_members")
        .select(
          "product_workspaces!inner(id,product,workspace_type,name,status)"
        )
        .eq("user_id", context.user.id)
        .eq("role", "owner")
        .eq("status", "active")
        .eq("product_workspaces.product", "assess")
        .eq("product_workspaces.workspace_type", "personal")
        .limit(1)
        .maybeSingle();

      if (error) return dbError(error);

      if (existing) {
        return ok((existing as any).product_workspaces);
      }

      const { data: ws, error: we } = await db
        .from("product_workspaces")
        .insert({
          product: "assess",
          workspace_type: "personal",
          name: "Personal Assess Workspace",
          owner_user_id: context.user.id,
          created_by: context.user.id,
          status: "active",
          metadata: {}
        })
        .select(
          "id,product,workspace_type,name,status"
        )
        .single();

      if (we) return dbError(we);

      const { error: me } = await db
        .from("product_workspace_members")
        .insert({
          workspace_id: ws.id,
          user_id: context.user.id,
          role: "owner",
          status: "active",
          invited_by: context.user.id,
          joined_at: new Date().toISOString()
        });

      if (me) {
        await db
          .from("product_workspaces")
          .delete()
          .eq("id", ws.id);

        return dbError(me);
      }

      return ok(ws, 201);
    }

    // --------------------------------------------------------
    // ASSESSMENTS
    // --------------------------------------------------------

    if (
      path === "/api/v1/assess/assessments" &&
      method === "GET"
    ) {
      return await listAssessments(context, db, url);
    }

    if (
      path === "/api/v1/assess/assessments" &&
      method === "POST"
    ) {
      return await createAssessment(context, db, url);
    }

    match = path.match(
      /^\/api\/v1\/assess\/assessments\/([^/]+)\/publish$/
    );

    if (match && method === "POST") {
      return await publishAssessment(
        context,
        db,
        url,
        match[1]
      );
    }

    match = path.match(
      /^\/api\/v1\/assess\/assessments\/([^/]+)\/questions$/
    );

    if (match && method === "POST") {
      return await attachQuestions(
        context,
        db,
        url,
        match[1]
      );
    }

    match = path.match(
      /^\/api\/v1\/assess\/assessments\/([^/]+)\/registrations$/
    );

    if (match && method === "POST") {
      return await registerCandidate(
        context,
        db,
        url,
        match[1]
      );
    }

    match = path.match(
      /^\/api\/v1\/assess\/assessments\/([^/]+)\/results\/publish$/
    );

    if (match && method === "POST") {
      return await publishResults(
        context,
        db,
        url,
        match[1]
      );
    }

    match = path.match(
      /^\/api\/v1\/assess\/assessments\/([^/]+)\/certificates$/
    );

    if (match && method === "POST") {
      return await issueCertificate(
        context,
        db,
        url,
        match[1]
      );
    }

    match = path.match(
      /^\/api\/v1\/assess\/assessments\/([^/]+)$/
    );

    if (match && method === "PATCH") {
      return await updateAssessment(
        context,
        db,
        url,
        match[1]
      );
    }

    // --------------------------------------------------------
    // QUESTION BANKS
    // --------------------------------------------------------

    if (
      path === "/api/v1/assess/question-banks" &&
      method === "GET"
    ) {
      return await listBanks(context, db, url);
    }

    if (
      path === "/api/v1/assess/question-banks" &&
      method === "POST"
    ) {
      return await createBank(context, db, url);
    }

    // --------------------------------------------------------
    // QUESTIONS
    // --------------------------------------------------------

    if (
      path === "/api/v1/assess/questions" &&
      method === "GET"
    ) {
      return await listQuestions(context, db, url);
    }

    if (
      path === "/api/v1/assess/questions" &&
      method === "POST"
    ) {
      return await createQuestion(context, db, url);
    }

    // --------------------------------------------------------
    // CANDIDATES
    // --------------------------------------------------------

    if (
      path === "/api/v1/assess/candidates" &&
      method === "POST"
    ) {
      return await createCandidate(context, db, url);
    }

    // --------------------------------------------------------
    // CBT ATTEMPTS
    // --------------------------------------------------------

    if (
      path === "/api/v1/assess/attempts" &&
      method === "POST"
    ) {
      return await startAttempt(context, db, url);
    }

    match = path.match(
      /^\/api\/v1\/assess\/attempts\/([^/]+)\/session\/recover$/
    );

    if (match && method === "POST") {
      return await recoverAttemptSession(
        context,
        db,
        url,
        match[1]
      );
    }

    match = path.match(
      /^\/api\/v1\/assess\/attempts\/([^/]+)\/questions$/
    );

    if (match && method === "GET") {
      return await candidateAttempt(
        context,
        db,
        url,
        match[1],
        "questions"
      );
    }

    match = path.match(
      /^\/api\/v1\/assess\/attempts\/([^/]+)\/answers$/
    );

    if (match && method === "GET") {
      return await candidateAttempt(
        context,
        db,
        url,
        match[1],
        "answers"
      );
    }

    if (match && method === "POST") {
      return await saveAnswer(
        context,
        db,
        url,
        match[1]
      );
    }

    match = path.match(
      /^\/api\/v1\/assess\/attempts\/([^/]+)\/heartbeat$/
    );

    if (match && method === "POST") {
      return await heartbeat(
        context,
        db,
        url,
        match[1]
      );
    }

    match = path.match(
      /^\/api\/v1\/assess\/attempts\/([^/]+)\/integrity-events$/
    );

    if (match && method === "POST") {
      return await createIntegrityEvent(
        context,
        db,
        url,
        match[1]
      );
    }

    match = path.match(
      /^\/api\/v1\/assess\/attempts\/([^/]+)\/submit$/
    );

    if (match && method === "POST") {
      return await submitAttempt(
        context,
        db,
        url,
        match[1]
      );
    }

    match = path.match(
      /^\/api\/v1\/assess\/attempts\/([^/]+)\/marks$/
    );

    if (match && method === "POST") {
      return await markAttempt(
        context,
        db,
        url,
        match[1]
      );
    }

    match = path.match(
      /^\/api\/v1\/assess\/attempts\/([^/]+)\/moderation$/
    );

    if (match && method === "POST") {
      return await moderateMark(
        context,
        db,
        url,
        match[1]
      );
    }

    match = path.match(
      /^\/api\/v1\/assess\/integrity-events\/([^/]+)\/review$/
    );

    if (match && method === "POST") {
      return await reviewIntegrityEvent(
        context,
        db,
        url,
        match[1]
      );
    }

    // --------------------------------------------------------
    // RESULTS
    // --------------------------------------------------------

    if (
      path === "/api/v1/assess/results" &&
      method === "GET"
    ) {
      return await listResults(context, db, url);
    }

    // --------------------------------------------------------
    // IDENTITY VERIFICATION
    // --------------------------------------------------------

    match = path.match(
      /^\/api\/v1\/assess\/attempts\/([^/]+)\/verification$/
    );

    if (match && method === "POST") {
      return await createVerificationCheck(
        context,
        db,
        url,
        match[1]
      );
    }

    match = path.match(
      /^\/api\/v1\/assess\/verification-checks\/([^/]+)\/review$/
    );

    if (match && method === "POST") {
      return await manualVerificationReview(
        context,
        db,
        url,
        match[1]
      );
    }

    // --------------------------------------------------------
    // INDIVIDUAL ATTEMPT
    // --------------------------------------------------------

    match = path.match(
      /^\/api\/v1\/assess\/attempts\/([^/]+)$/
    );

    if (match && method === "GET") {
      return await candidateAttempt(
        context,
        db,
        url,
        match[1],
        "get"
      );
    }

    return fail(
      "Assess endpoint not found.",
      404,
      "ROUTE_NOT_FOUND"
    );

  } catch (e) {
    console.error("[ARQLIQUE Assess V2]", e);

    const message = e instanceof Error ? e.message : "";

    if (message.includes("Authentication is required")) {
      return fail(
        "Authentication is required.",
        401,
        "UNAUTHENTICATED"
      );
    }

    return fail(
      "Unable to process the Assess request.",
      500,
      "INTERNAL_ERROR"
    );
  }
}