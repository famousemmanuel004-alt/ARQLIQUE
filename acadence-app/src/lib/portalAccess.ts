
import { supabase } from "./supabase";
import type { PortalRole } from "../portals";

export interface PortalMembership {
  institutionId: string | null;
  role: PortalRole;
  roleName: string;
}

interface RelatedRole {
  name: string;
  display_name: string | null;
}

interface UserRoleRow {
  institution_id: string | null;
  roles: RelatedRole | RelatedRole[] | null;
}

const SUPPORTED_ROLES = new Set<string>([
  "institution_admin",
  "teacher",
  "student",
  "parent",
]);

export async function getPortalMemberships(): Promise<
  PortalMembership[]
> {
  // --------------------------------------------------------
  // 1. VERIFY AUTHENTICATED USER
  // --------------------------------------------------------

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    console.error(
      "Portal authentication verification failed:",
      authError,
    );

    throw new Error(
      "Your authenticated session could not be verified. Please sign in again.",
    );
  }

  // --------------------------------------------------------
  // 2. FETCH INSTITUTIONAL ROLE MEMBERSHIPS
  // --------------------------------------------------------

  const { data, error } = await supabase
    .from("user_roles")
    .select(`
      institution_id,
      roles (
        name,
        display_name
      )
    `)
    .eq("user_id", user.id);

  if (error) {
    console.error(
      "Portal membership query failed:",
      error,
    );

    throw new Error(
      "Unable to retrieve your portal access. Please try again or contact your institution administrator.",
    );
  }

  // --------------------------------------------------------
  // 3. RESOLVE SUPPORTED PORTAL MEMBERSHIPS
  // --------------------------------------------------------

  const memberships: PortalMembership[] = [];

  const membershipKeys = new Set<string>();

  for (const row of (data ?? []) as UserRoleRow[]) {
    const relatedRoles = row.roles;

    const roleRecords = Array.isArray(relatedRoles)
      ? relatedRoles
      : relatedRoles
        ? [relatedRoles]
        : [];

    for (const roleRecord of roleRecords) {
      if (
        !roleRecord ||
        typeof roleRecord.name !== "string" ||
        !SUPPORTED_ROLES.has(roleRecord.name)
      ) {
        continue;
      }

      const role = roleRecord.name as PortalRole;

      const institutionId = row.institution_id ?? null;

      // Prevent duplicate memberships.
      const membershipKey = [
        institutionId ?? "personal",
        role,
      ].join(":");

      if (membershipKeys.has(membershipKey)) {
        continue;
      }

      membershipKeys.add(membershipKey);

      memberships.push({
        institutionId,
        role,
        roleName:
          roleRecord.display_name?.trim() ||
          roleRecord.name,
      });
    }
  }

  // --------------------------------------------------------
  // 4. RETURN RESOLVED MEMBERSHIPS
  // --------------------------------------------------------

  return memberships;
}
