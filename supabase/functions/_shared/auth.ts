import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import {
  ApiError,
  unauthorized,
} from "./errors.ts";

// ==========================================================
// AUTHENTICATED USER
// ==========================================================

export interface AuthenticatedUser {
  id: string;
  email?: string;
  mfaRequired: boolean;
  mfaVerified: boolean;
  aal: string;
}

// ==========================================================
// JWT CLAIMS
// ==========================================================

interface AuthClaims extends Record<string, unknown> {
  sub?: string;
  aal?: string;
  arqlique_mfa_required?: boolean;
}

// ==========================================================
// AUTHENTICATION SERVICE ERRORS
// ==========================================================

function authenticationUnavailable(): ApiError {
  return new ApiError(
    "Authentication service is temporarily unavailable.",
    503,
    "AUTH_SERVICE_UNAVAILABLE",
  );
}

function authenticationConfigurationError(): ApiError {
  return new ApiError(
    "Authentication service configuration is missing.",
    500,
    "AUTH_CONFIGURATION_ERROR",
  );
}

// ==========================================================
// CLASSIFY SUPABASE AUTH ERRORS
// ==========================================================

function classifyAuthError(error: unknown): ApiError {
  if (
    typeof error === "object" &&
    error !== null &&
    "status" in error
  ) {
    const status = Number(
      (error as { status?: unknown }).status,
    );

    if (status === 429 || status >= 500 || status === 0) {
      return authenticationUnavailable();
    }

    if (status >= 400 && status < 500) {
      return unauthorized(
        "Invalid or expired authentication token.",
      );
    }
  }

  // Unknown verification failures are treated as
  // service failures rather than incorrectly rejecting
  // a potentially valid user session.

  return authenticationUnavailable();
}

// ==========================================================
// AUTHENTICATION REQUEST VALIDATION
// ==========================================================

function extractBearerToken(req: Request): string {
  const authorization = req.headers.get("Authorization");

  if (!authorization) {
    throw unauthorized("Authentication required.");
  }

  const match = authorization.match(
    /^Bearer\s+(\S+)$/i,
  );

  if (!match) {
    throw unauthorized(
      "A valid bearer authentication token is required.",
    );
  }

  return match[1];
}

// ==========================================================
// AUTHENTICATE REQUEST
// ==========================================================

export async function requireAuth(
  req: Request,
): Promise<AuthenticatedUser> {

  // --------------------------------------------------------
  // 1. Validate authorization header
  // --------------------------------------------------------

  const token = extractBearerToken(req);

  // --------------------------------------------------------
  // 2. Load Supabase configuration
  // --------------------------------------------------------

  const supabaseUrl = Deno.env.get("SUPABASE_URL");

  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");

  if (!supabaseUrl || !supabaseAnonKey) {
    console.error(
      "Authentication configuration is incomplete.",
    );

    throw authenticationConfigurationError();
  }

  // --------------------------------------------------------
  // 3. Create authenticated Supabase client
  // --------------------------------------------------------

  const supabase = createClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },

      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    },
  );

  // --------------------------------------------------------
  // 4. Verify authenticated user with Supabase Auth
  // --------------------------------------------------------

  let userData;

  try {
    const result = await supabase.auth.getUser(token);

    if (result.error || !result.data?.user) {
      throw classifyAuthError(result.error);
    }

    userData = result.data.user;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    console.error(
      "Supabase user verification failed:",
      error instanceof Error ? error.name : "Unknown error",
    );

    throw classifyAuthError(error);
  }

  // --------------------------------------------------------
  // 5. Verify email confirmation
  // --------------------------------------------------------

  if (
    userData.email &&
    !userData.email_confirmed_at
  ) {
    throw unauthorized(
      "Email verification is required.",
    );
  }

  // --------------------------------------------------------
  // 6. Verify JWT claims
  // --------------------------------------------------------

  let claims: AuthClaims;

  try {
    const result = await supabase.auth.getClaims(token);

    if (result.error || !result.data?.claims) {
      throw classifyAuthError(result.error);
    }

    claims = result.data.claims as AuthClaims;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    console.error(
      "JWT claims verification failed:",
      error instanceof Error ? error.name : "Unknown error",
    );

    throw classifyAuthError(error);
  }

  // --------------------------------------------------------
  // 7. Verify token subject
  // --------------------------------------------------------

  if (
    typeof claims.sub !== "string" ||
    claims.sub !== userData.id
  ) {
    throw unauthorized(
      "Authentication identity verification failed.",
    );
  }

  // --------------------------------------------------------
  // 8. Evaluate authentication assurance level
  // --------------------------------------------------------

  const aal =
    typeof claims.aal === "string"
      ? claims.aal
      : "aal1";

  const mfaVerified = aal === "aal2";

  // --------------------------------------------------------
  // 9. Evaluate ARQLIQUE MFA policy
  // --------------------------------------------------------

  const mfaRequired =
    claims.arqlique_mfa_required === true;

  // --------------------------------------------------------
  // 10. Return authenticated identity
  // --------------------------------------------------------

  return {
    id: userData.id,
    email: userData.email ?? undefined,
    mfaRequired,
    mfaVerified,
    aal,
  };
}