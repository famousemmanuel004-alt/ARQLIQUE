import type { ApiContext } from "./router.ts";

import {
  getAdminClient,
} from "../_shared/authorization.ts";

import {
  ApiError,
  badRequest,
  forbidden,
  notFound,
} from "../_shared/errors.ts";

import {
  jsonResponse,
} from "../_shared/response.ts";

// ==========================================================
// TYPES
// ==========================================================

type PlatformAdmin = {
  id: string;
  user_id: string;
  status: string;
  display_name: string | null;
};

type PlatformPermission = {
  id: string;
  name: string;
  category: string;
  description: string | null;
};

type PlatformAuditStatus =
  | "success"
  | "failure"
  | "denied";

type PlatformAuditOptions = {
  action: string;
  resourceType: string;
  resourceId?: string | null;
  targetUserId?: string | null;
  metadata?: Record<string, unknown>;
  status?: PlatformAuditStatus;
};

type Pagination = {
  page: number;
  limit: number;
  from: number;
  to: number;
};

type PermissionRelation = {
  permission:
    | PlatformPermission
    | PlatformPermission[]
    | null;
};

// ==========================================================
// CONSTANTS
// ==========================================================

const PLATFORM_ADMIN_PREFIX =
  "/api/v1/platform-admin";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const MAX_OFFSET = 100_000;

const MAX_AUDIT_METADATA_BYTES = 16_384;
const MAX_USER_AGENT_LENGTH = 1024;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// ==========================================================
// INTERNAL ERROR HANDLING
// ==========================================================

function internalError(
  message: string,
  code = "PLATFORM_ADMIN_ERROR",
): ApiError {
  return new ApiError(
    message,
    500,
    code,
  );
}

// ==========================================================
// RESPONSE HELPERS
// ==========================================================

/**
 * Platform administration responses contain
 * privileged operational information.
 *
 * Disable browser and intermediary caching.
 */
function success(
  data: unknown,
  extra: Record<string, unknown> = {},
): Response {
  const response = jsonResponse({
    success: true,
    data,
    timestamp: new Date().toISOString(),
    ...extra,
  });

  const headers = new Headers(response.headers);

  headers.set(
    "Cache-Control",
    "private, no-store, no-cache, max-age=0",
  );

  headers.set(
    "Pragma",
    "no-cache",
  );

  headers.set(
    "X-Content-Type-Options",
    "nosniff",
  );

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// ==========================================================
// VALIDATION HELPERS
// ==========================================================

function isValidUuid(
  value: string,
): boolean {
  return UUID_PATTERN.test(value);
}

function validateUuid(
  value: string,
  fieldName: string,
): string {
  if (
    typeof value !== "string" ||
    !isValidUuid(value)
  ) {
    throw badRequest(
      `Invalid ${fieldName}.`,
    );
  }

  return value;
}

function validateRequiredText(
  value: string,
  fieldName: string,
  maxLength = 150,
): string {
  if (typeof value !== "string") {
    throw badRequest(
      `Invalid ${fieldName}.`,
    );
  }

  const normalized = value.trim();

  if (
    !normalized ||
    normalized.length > maxLength
  ) {
    throw badRequest(
      `Invalid ${fieldName}.`,
    );
  }

  return normalized;
}

function getOptionalSearch(
  url: URL,
  parameter: string,
  maxLength = 100,
): string | null {
  const value = url.searchParams.get(parameter);

  if (value === null) {
    return null;
  }

  const normalized = value.trim();

  if (!normalized) {
    return null;
  }

  if (normalized.length > maxLength) {
    throw badRequest(
      `The ${parameter} parameter is too long.`,
    );
  }

  return normalized;
}

// ==========================================================
// REQUEST PATH NORMALIZATION
// ==========================================================

/**
 * Normalizes both:
 *
 * /functions/v1/api/v1/platform-admin/overview
 *
 * and:
 *
 * /api/v1/platform-admin/overview
 *
 * into:
 *
 * /api/v1/platform-admin/overview
 */
function normalizePlatformAdminPath(
  pathname: string,
): string {
  let path = pathname;

  path = path.replace(
    /^\/functions\/v1\/api(?=\/|$)/,
    "",
  );

  path = path.replace(
    /^\/v1(?=\/|$)/,
    "/api/v1",
  );

  path = path.replace(/\/+$/, "");

  return path || "/";
}

// ==========================================================
// PLATFORM ADMIN IDENTITY
// ==========================================================

async function requirePlatformAdmin(
  userId: string,
): Promise<PlatformAdmin> {
  validateUuid(
    userId,
    "platform administrator identity",
  );

  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from("platform_admins")
    .select(`
      id,
      user_id,
      status,
      display_name
    `)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error(
      "Platform administrator verification failed:",
      error.message,
    );

    throw internalError(
      "Unable to verify platform administrator.",
      "PLATFORM_ADMIN_VERIFICATION_FAILED",
    );
  }

  if (
    !data ||
    data.status !== "active"
  ) {
    throw forbidden(
      "You do not have active platform administrator access.",
    );
  }

  return data as PlatformAdmin;
}

// ==========================================================
// PLATFORM PERMISSION RESOLUTION
// ==========================================================

async function getPlatformPermissions(
  adminId: string,
): Promise<PlatformPermission[]> {
  validateUuid(
    adminId,
    "platform administrator identifier",
  );

  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from("platform_admin_permissions")
    .select(`
      permission:platform_permissions (
        id,
        name,
        category,
        description
      )
    `)
    .eq("platform_admin_id", adminId);

  if (error) {
    console.error(
      "Platform permission resolution failed:",
      error.message,
    );

    throw internalError(
      "Unable to resolve platform permissions.",
      "PLATFORM_PERMISSION_RESOLUTION_FAILED",
    );
  }

  const permissions: PlatformPermission[] = [];

  for (
    const item of (data ?? []) as PermissionRelation[]
  ) {
    const relation = item.permission;

    if (!relation) {
      continue;
    }

    if (Array.isArray(relation)) {
      permissions.push(...relation);
    } else {
      permissions.push(relation);
    }
  }

  const uniquePermissions = new Map<
    string,
    PlatformPermission
  >();

  for (const permission of permissions) {
    if (
      permission &&
      typeof permission.name === "string"
    ) {
      uniquePermissions.set(
        permission.name,
        permission,
      );
    }
  }

  return Array.from(
    uniquePermissions.values(),
  );
}

// ==========================================================
// REQUIRE PLATFORM PERMISSION
// ==========================================================

async function requirePlatformPermission(
  userId: string,
  permissionName: string,
): Promise<PlatformAdmin> {
  const requiredPermission = validateRequiredText(
    permissionName,
    "permission name",
    150,
  );

  const admin = await requirePlatformAdmin(
    userId,
  );

  const permissions = await getPlatformPermissions(
    admin.id,
  );

  const permitted = permissions.some(
    (permission) =>
      permission.name === requiredPermission,
  );

  if (!permitted) {
    throw forbidden(
      `Platform permission required: ${requiredPermission}`,
    );
  }

  return admin;
}

// ==========================================================
// PAGINATION
// ==========================================================

function parsePaginationValue(
  value: string | null,
  fallback: number,
  fieldName: string,
): number {
  if (value === null) {
    return fallback;
  }

  if (!/^\d+$/.test(value)) {
    throw badRequest(
      `Invalid ${fieldName} pagination parameter.`,
    );
  }

  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed)) {
    throw badRequest(
      `Invalid ${fieldName} pagination parameter.`,
    );
  }

  return parsed;
}

function getPagination(
  url: URL,
): Pagination {
  const page = parsePaginationValue(
    url.searchParams.get("page"),
    DEFAULT_PAGE,
    "page",
  );

  const limit = parsePaginationValue(
    url.searchParams.get("limit"),
    DEFAULT_LIMIT,
    "limit",
  );

  if (page < 1) {
    throw badRequest(
      "Page must be greater than zero.",
    );
  }

  if (
    limit < 1 ||
    limit > MAX_LIMIT
  ) {
    throw badRequest(
      `Limit must be between 1 and ${MAX_LIMIT}.`,
    );
  }

  const offset = (page - 1) * limit;

  if (
    !Number.isSafeInteger(offset) ||
    offset > MAX_OFFSET
  ) {
    throw badRequest(
      "Requested pagination offset is too large.",
    );
  }

  return {
    page,
    limit,
    from: offset,
    to: offset + limit - 1,
  };
}

function buildPaginationMetadata(
  pagination: Pagination,
  total: number,
) {
  return {
    page: pagination.page,
    limit: pagination.limit,
    total,
    total_pages: Math.ceil(
      total / pagination.limit,
    ),
  };
}

// ==========================================================
// AUDIT LOGGING
// ==========================================================

/**
 * Records platform administrative activity.
 *
 * Actor identity always comes from the authenticated
 * API context, never from request-supplied metadata.
 *
 * IP addresses are deliberately omitted until a
 * trusted proxy configuration is established.
 *
 * Audit failures are fail-closed: callers must not
 * silently continue after an audit insertion failure.
 */
export async function recordPlatformAudit(
  context: ApiContext,
  options: PlatformAuditOptions,
): Promise<void> {
  const actorUserId = validateUuid(
    context.user.id,
    "audit actor identity",
  );

  const action = validateRequiredText(
    options.action,
    "audit action",
    150,
  );

  const resourceType = validateRequiredText(
    options.resourceType,
    "audit resource type",
    150,
  );

  const resourceId =
    options.resourceId ?? null;

  const targetUserId =
    options.targetUserId ?? null;

  if (resourceId !== null) {
    validateUuid(
      resourceId,
      "audit resource identifier",
    );
  }

  if (targetUserId !== null) {
    validateUuid(
      targetUserId,
      "audit target user identifier",
    );
  }

  const metadata = options.metadata ?? {};

  if (
    typeof metadata !== "object" ||
    metadata === null ||
    Array.isArray(metadata)
  ) {
    throw badRequest(
      "Audit metadata must be a JSON object.",
    );
  }

  let serializedMetadata: string;

  try {
    serializedMetadata = JSON.stringify(metadata);
  } catch {
    throw badRequest(
      "Audit metadata must contain valid JSON values.",
    );
  }

  if (
    new TextEncoder().encode(
      serializedMetadata,
    ).length > MAX_AUDIT_METADATA_BYTES
  ) {
    throw badRequest(
      "Audit metadata exceeds the maximum permitted size.",
    );
  }

  const status =
    options.status ?? "success";

  if (
    !["success", "failure", "denied"].includes(
      status,
    )
  ) {
    throw badRequest(
      "Invalid audit status.",
    );
  }

  const userAgent =
    context.req.headers.get("user-agent");

  const supabase = getAdminClient();

  const { error } = await supabase
    .from("platform_admin_audit_logs")
    .insert({
      actor_user_id: actorUserId,
      target_user_id: targetUserId,
      action,
      resource_type: resourceType,
      resource_id: resourceId,
      status,
      metadata: JSON.parse(serializedMetadata),
      user_agent: userAgent
        ? userAgent.slice(
          0,
          MAX_USER_AGENT_LENGTH,
        )
        : null,
    });

  if (error) {
    console.error(
      "Platform audit logging failed:",
      error.message,
    );

    throw internalError(
      "Unable to record platform administrative activity.",
      "PLATFORM_AUDIT_WRITE_FAILED",
    );
  }
}

// ==========================================================
// 1. GET CURRENT PLATFORM ADMIN
// ==========================================================

async function getCurrentPlatformAdmin(
  context: ApiContext,
): Promise<Response> {
  const admin = await requirePlatformAdmin(
    context.user.id,
  );

  const permissions = await getPlatformPermissions(
    admin.id,
  );

  const hasDashboardAccess = permissions.some(
    (permission) =>
      permission.name === "platform.dashboard.read",
  );

  if (!hasDashboardAccess) {
    throw forbidden(
      "Platform permission required: platform.dashboard.read",
    );
  }

  return success({
    administrator: admin,
    permissions,
  });
}

// ==========================================================
// 2. GLOBAL PLATFORM OVERVIEW
// ==========================================================

async function getPlatformOverview(
  context: ApiContext,
): Promise<Response> {
  await requirePlatformPermission(
    context.user.id,
    "platform.dashboard.read",
  );

  const supabase = getAdminClient();

  const [
    institutionsResult,
    activeInstitutionsResult,
    administratorsResult,
    activeAdministratorsResult,
  ] = await Promise.all([
    supabase
      .from("institutions")
      .select("id", {
        count: "exact",
        head: true,
      }),

    supabase
      .from("institutions")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("is_active", true),

    supabase
      .from("platform_admins")
      .select("id", {
        count: "exact",
        head: true,
      }),

    supabase
      .from("platform_admins")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("status", "active"),
  ]);

  const errors = [
    institutionsResult.error,
    activeInstitutionsResult.error,
    administratorsResult.error,
    activeAdministratorsResult.error,
  ].filter(Boolean);

  if (errors.length > 0) {
    console.error(
      "Platform overview query failed:",
      errors,
    );

    throw internalError(
      "Unable to load platform overview.",
      "PLATFORM_OVERVIEW_FAILED",
    );
  }

  return success({
    platform: {
      name: "ARQLIQUE",
      status: "operational",
    },

    institutions: {
      total: institutionsResult.count ?? 0,
      active:
        activeInstitutionsResult.count ?? 0,
    },

    administrators: {
      total: administratorsResult.count ?? 0,
      active:
        activeAdministratorsResult.count ?? 0,
    },

    generated_at: new Date().toISOString(),
  });
}

// ==========================================================
// 3. GLOBAL INSTITUTION DIRECTORY
// ==========================================================

async function getPlatformInstitutions(
  context: ApiContext,
): Promise<Response> {
  await requirePlatformPermission(
    context.user.id,
    "platform.institutions.read",
  );

  const url = new URL(context.req.url);

  const pagination = getPagination(url);

  const search = getOptionalSearch(
    url,
    "search",
  );

  const supabase = getAdminClient();

  let query = supabase
    .from("institutions")
    .select(`
      id,
      name,
      slug,
      code,
      institution_type,
      email,
      phone,
      website,
      country,
      state,
      city,
      is_active,
      created_at,
      updated_at
    `, {
      count: "exact",
    });

  if (search) {
    // User input is used only as an ILIKE value.
    // Remove wildcard and PostgREST filter syntax.
    const safeSearch = search
      .replace(/[%_(),\\]/g, "")
      .trim();

    if (safeSearch) {
      query = query.ilike(
        "name",
        `%${safeSearch}%`,
      );
    }
  }

  const {
    data,
    error,
    count,
  } = await query
    .order("created_at", {
      ascending: false,
    })
    .range(
      pagination.from,
      pagination.to,
    );

  if (error) {
    console.error(
      "Institution directory query failed:",
      error.message,
    );

    throw internalError(
      "Unable to retrieve institutions.",
      "PLATFORM_INSTITUTION_QUERY_FAILED",
    );
  }

  const total = count ?? 0;

  return success(
    data ?? [],
    {
      pagination: buildPaginationMetadata(
        pagination,
        total,
      ),
    },
  );
}

// ==========================================================
// 4. GLOBAL USER DIRECTORY
// ==========================================================

async function getPlatformUsers(
  context: ApiContext,
): Promise<Response> {
  const admin = await requirePlatformAdmin(
    context.user.id,
  );

  const permissions = await getPlatformPermissions(
    admin.id,
  );

  const hasUserReadPermission = permissions.some(
    (permission) =>
      permission.name === "platform.users.read",
  );

  if (!hasUserReadPermission) {
    throw forbidden(
      "Platform permission required: platform.users.read",
    );
  }

  // PII requires a separate explicit permission.
  const canReadUserEmail = permissions.some(
    (permission) =>
      permission.name === "platform.users.pii.read",
  );

  const url = new URL(context.req.url);

  const pagination = getPagination(url);

  const supabase = getAdminClient();

  // Fetch one additional user to establish whether
  // another page actually exists.
  const requestedPageSize = pagination.limit + 1;

  const { data, error } =
    await supabase.auth.admin.listUsers({
      page: pagination.page,
      perPage: requestedPageSize,
    });

  if (error) {
    console.error(
      "Platform user directory query failed:",
      error.message,
    );

    throw internalError(
      "Unable to retrieve platform users.",
      "PLATFORM_USER_QUERY_FAILED",
    );
  }

  const allUsers = data?.users ?? [];

  const hasMore =
    allUsers.length > pagination.limit;

  const pageUsers = allUsers.slice(
    0,
    pagination.limit,
  );

  const users = pageUsers.map(
    (user) => {
      const result: Record<string, unknown> = {
        id: user.id,
        created_at: user.created_at,
        last_sign_in_at:
          user.last_sign_in_at ?? null,
        banned_until:
          user.banned_until ?? null,
      };

      if (canReadUserEmail) {
        result.email = user.email ?? null;

        result.email_confirmed_at =
          user.email_confirmed_at ?? null;
      }

      return result;
    },
  );

  return success(
    users,
    {
      pagination: {
        page: pagination.page,
        limit: pagination.limit,
        total: null,
        has_more: hasMore,
      },
    },
  );
}

// ==========================================================
// 5. GLOBAL ADMINISTRATIVE AUDIT LOGS
// ==========================================================

async function getPlatformAuditLogs(
  context: ApiContext,
): Promise<Response> {
  await requirePlatformPermission(
    context.user.id,
    "platform.audit.read",
  );

  const url = new URL(context.req.url);

  const pagination = getPagination(url);

  const action = getOptionalSearch(
    url,
    "action",
    150,
  );

  const resourceType = getOptionalSearch(
    url,
    "resource_type",
    150,
  );

  const supabase = getAdminClient();

  let query = supabase
    .from("platform_admin_audit_logs")
    .select(`
      id,
      actor_user_id,
      target_user_id,
      action,
      resource_type,
      resource_id,
      status,
      metadata,
      ip_address,
      user_agent,
      created_at
    `, {
      count: "exact",
    });

  if (action) {
    query = query.eq(
      "action",
      action,
    );
  }

  if (resourceType) {
    query = query.eq(
      "resource_type",
      resourceType,
    );
  }

  const {
    data,
    error,
    count,
  } = await query
    .order("created_at", {
      ascending: false,
    })
    .range(
      pagination.from,
      pagination.to,
    );

  if (error) {
    console.error(
      "Platform audit query failed:",
      error.message,
    );

    throw internalError(
      "Unable to retrieve platform audit logs.",
      "PLATFORM_AUDIT_QUERY_FAILED",
    );
  }

  const total = count ?? 0;

  return success(
    data ?? [],
    {
      pagination: buildPaginationMetadata(
        pagination,
        total,
      ),
    },
  );
}

// ==========================================================
// CENTRAL PLATFORM ADMIN ROUTER
// ==========================================================

export async function handlePlatformAdminRoute(
  context: ApiContext,
): Promise<Response | null> {
  const url = new URL(context.req.url);

  const path = normalizePlatformAdminPath(
    url.pathname,
  );

  const method =
    context.req.method.toUpperCase();

  const key = `${method} ${path}`;

  switch (key) {
    case "GET /api/v1/platform-admin/me":
      return await getCurrentPlatformAdmin(
        context,
      );

    case "GET /api/v1/platform-admin/overview":
      return await getPlatformOverview(
        context,
      );

    case "GET /api/v1/platform-admin/institutions":
      return await getPlatformInstitutions(
        context,
      );

    case "GET /api/v1/platform-admin/users":
      return await getPlatformUsers(
        context,
      );

    case "GET /api/v1/platform-admin/audit-logs":
      return await getPlatformAuditLogs(
        context,
      );

    default:
      if (
        path === PLATFORM_ADMIN_PREFIX ||
        path.startsWith(
          `${PLATFORM_ADMIN_PREFIX}/`,
        )
      ) {
        throw notFound(
          "Platform administration route not found.",
        );
      }

      return null;
  }
}