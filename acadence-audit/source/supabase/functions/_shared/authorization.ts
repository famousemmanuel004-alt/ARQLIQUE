import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { forbidden } from "./errors.ts";

function getAdminClient() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS");

if (!secretKeys) {
  throw new Error("Supabase secret keys are not configured");
}

const parsedSecretKeys = JSON.parse(secretKeys);
const secretKey = parsedSecretKeys["default"];
  if (!supabaseUrl || !secretKey) {
    throw new Error("Supabase environment is not configured");
  }

  return createClient(supabaseUrl, secretKey);
}

export async function requireInstitutionAccess(
  userId: string,
  institutionId: string,
): Promise<void> {
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from("user_roles")
    .select("id")
    .eq("user_id", userId)
    .eq("institution_id", institutionId)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error("Unable to verify institution access");
  }

  if (!data) {
    throw forbidden(
      "You do not have access to this institution",
    );
  }
}

export async function requireRole(
  userId: string,
  institutionId: string,
  allowedRoles: string[],
): Promise<void> {
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("institution_id", institutionId)
    .in("role", allowedRoles)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error("Unable to verify user role");
  }

  if (!data) {
    throw forbidden("Insufficient permissions");
  }
}


export async function requirePermission(
  userId: string,
  institutionId: string,
  permissionName: string,
): Promise<void> {
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from("user_roles")
    .select(`
      id,
      role_id,
      roles!inner (
        id,
        role_permissions!inner (
          permissions!inner (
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
    throw new Error("Unable to verify permission");
  }

  if (!data) {
    throw forbidden(
      `Permission required: ${permissionName}`,
    );
  }
}