import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { forbidden } from "./errors.ts";

// ==========================================================
// TYPES
// ==========================================================

type JsonObject = Record<string, unknown>;

interface AuthorizationConfig {
  supabaseUrl: string;
  secretKey: string;
}

// ==========================================================
// VALIDATION
// ==========================================================

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const PERMISSION_REGEX =
  /^[a-zA-Z0-9_.:-]{1,150}$/;

function validateUuid(
  value: string,
  fieldName: string,
): void {
  if (
    typeof value !== "string" ||
    !UUID_REGEX.test(value)
  ) {
    throw forbidden(
      `Invalid ${fieldName}.`,
    );
  }
}

function validatePermissionName(
  permissionName: string,
): void {
  if (
    typeof permissionName !== "string" ||
    !PERMISSION_REGEX.test(permissionName)
  ) {
    throw forbidden(
      "Invalid permission identifier.",
    );
  }
}

function validateRoles(
  roles: string[],
): string[] {
  if (!Array.isArray(roles) || roles.length === 0) {
    throw forbidden(
      "No permitted institutional roles were supplied.",
    );
  }

  const validated = [
    ...new Set(
      roles.filter(
        (role): role is string =>
          typeof role === "string" &&
          /^[a-zA-Z0-9_-]{1,100}$/.test(role),
      ),
    ),
  ];

  if (validated.length === 0) {
    throw forbidden(
      "No valid institutional roles were supplied.",
    );
  }

  return validated;
}

// ==========================================================
// SUPABASE ADMIN CONFIGURATION
// ==========================================================

function getAuthorizationConfig(): AuthorizationConfig {
  const supabaseUrl =
    Deno.env.get("SUPABASE_URL");

  const secretKeys =
    Deno.env.get("SUPABASE_SECRET_KEYS");

  if (!supabaseUrl || !secretKeys) {
    throw new Error(
      "Supabase authorization configuration is missing.",
    );
  }

  let parsedSecretKeys: JsonObject;

  try {
    parsedSecretKeys = JSON.parse(secretKeys) as JsonObject;
  } catch {
    throw new Error(
      "Supabase secret key configuration is invalid.",
    );
  }

  const secretKey =
    parsedSecretKeys["default"];

  if (
    typeof secretKey !== "string" ||
    secretKey.length === 0
  ) {
    throw new Error(
      "Supabase default secret key is missing.",
    );
  }

  return {
    supabaseUrl,
    secretKey,
  };
}

// ==========================================================
// PRIVILEGED DATABASE CLIENT
// ==========================================================

export function getAdminClient() {
  const config = getAuthorizationConfig();

  return createClient(
    config.supabaseUrl,
    config.secretKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
}

// ==========================================================
// DATABASE ERROR HANDLING
// ==========================================================

function handleAuthorizationDatabaseError(
  operation: string,
  error: { message?: string },
): never {
  // Keep detailed diagnostics server-side.
  // Never expose database internals to API callers.

  console.error(
    `[ARQLIQUE SECURITY] ${operation} failed.`,
    error.message ?? "Unknown database error",
  );

  throw new Error(
    "Unable to complete authorization verification.",
  );
}

// ==========================================================
// 1. INSTITUTION ACCESS
// ==========================================================

/**
 * Verifies that a user has an institutional
 * membership record.
 *
 * Uses the existing canonical user_roles table.
 */

export async function requireInstitutionAccess(
  userId: string,
  institutionId: string,
): Promise<void> {

  validateUuid(userId, "user ID");
  validateUuid(institutionId, "institution ID");

  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from("user_roles")
    .select("id")
    .eq("user_id", userId)
    .eq("institution_id", institutionId)
    .limit(1)
    .maybeSingle();

  if (error) {
    handleAuthorizationDatabaseError(
      "Institution access verification",
      error,
    );
  }

  if (!data) {
    throw forbidden(
      "You do not have access to this institution.",
    );
  }
}

// ==========================================================
// 2. INSTITUTION ROLE AUTHORIZATION
// ==========================================================

/**
 * Resolves institutional roles through:
 *
 * user_roles.role_id -> roles.id
 *
 * Canonical role identifier:
 * roles.name
 */

export async function requireRole(
  userId: string,
  institutionId: string,
  allowedRoles: string[],
): Promise<void> {

  validateUuid(userId, "user ID");
  validateUuid(institutionId, "institution ID");

  const roles = validateRoles(allowedRoles);

  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from("user_roles")
    .select(`
      id,
      role_id,
      roles!inner (
        id,
        name,
        display_name
      )
    `)
    .eq("user_id", userId)
    .eq("institution_id", institutionId)
    .in("roles.name", roles)
    .limit(1)
    .maybeSingle();

  if (error) {
    handleAuthorizationDatabaseError(
      "Institution role verification",
      error,
    );
  }

  if (!data) {
    throw forbidden(
      "You do not have the required institutional role.",
    );
  }
}

// ==========================================================
// 3. INSTITUTION PERMISSION AUTHORIZATION
// ==========================================================

/**
 * Resolves institutional permissions through:
 *
 * user_roles
 *    -> roles
 *       -> role_permissions
 *          -> permissions
 *
 * Permission identifier:
 * permissions.name
 */

export async function requirePermission(
  userId: string,
  institutionId: string,
  permissionName: string,
): Promise<void> {

  validateUuid(userId, "user ID");
  validateUuid(institutionId, "institution ID");

  validatePermissionName(permissionName);

  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from("user_roles")
    .select(`
      id,
      role_id,
      roles!inner (
        id,
        name,
        role_permissions!inner (
          id,
          permissions!inner (
            id,
            name
          )
        )
      )
    `)
    .eq("user_id", userId)
    .eq("institution_id", institutionId)
    .eq(
      "roles.role_permissions.permissions.name",
      permissionName,
    )
    .limit(1)
    .maybeSingle();

  if (error) {
    handleAuthorizationDatabaseError(
      "Institution permission verification",
      error,
    );
  }

  if (!data) {
    throw forbidden(
      `Permission required: ${permissionName}`,
    );
  }
}

// ==========================================================
// 4. MULTIPLE ROLE AUTHORIZATION
// ==========================================================

/**
 * Convenience helper for operations requiring
 * one of several institutional roles.
 */

export async function requireAnyRole(
  userId: string,
  institutionId: string,
  allowedRoles: string[],
): Promise<void> {

  await requireRole(
    userId,
    institutionId,
    allowedRoles,
  );
}

// ==========================================================
// 5. MULTIPLE PERMISSION AUTHORIZATION
// ==========================================================

/**
 * Requires every supplied permission.
 *
 * This intentionally uses AND logic:
 * all permissions must be granted.
 */

export async function requireAllPermissions(
  userId: string,
  institutionId: string,
  permissionNames: string[],
): Promise<void> {

  if (
    !Array.isArray(permissionNames) ||
    permissionNames.length === 0
  ) {
    throw forbidden(
      "At least one permission is required.",
    );
  }

  const permissions = [
    ...new Set(permissionNames),
  ];

  for (const permission of permissions) {
    await requirePermission(
      userId,
      institutionId,
      permission,
    );
  }
}

// ==========================================================
// 6. ANY PERMISSION AUTHORIZATION
// ==========================================================

/**
 * Requires at least one of the supplied permissions.
 */

export async function requireAnyPermission(
  userId: string,
  institutionId: string,
  permissionNames: string[],
): Promise<void> {

  if (
    !Array.isArray(permissionNames) ||
    permissionNames.length === 0
  ) {
    throw forbidden(
      "At least one permission is required.",
    );
  }

  let lastError: unknown;

  for (const permission of new Set(permissionNames)) {
    try {
      await requirePermission(
        userId,
        institutionId,
        permission,
      );

      return;
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.startsWith("Permission required:")
      ) {
        lastError = error;
        continue;
      }

      // Database/configuration errors must never
      // be interpreted as permission denials.

      throw error;
    }
  }

  if (lastError) {
    throw lastError;
  }

  throw forbidden(
    "You do not have any of the required permissions.",
  );
}