import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import type { ApiContext } from "./router.ts";

/* =========================================================
   ARQLIQUE AUTHENTICATION SECURITY SERVICE

   Responsibilities:
   - Validate authenticated sessions
   - Read verified JWT security claims
   - Report MFA requirements
   - Report MFA assurance level
   - Support Integration Platform dispatch

   MFA:
   Supabase Auth TOTP

   Device trust:
   Separate backend-controlled implementation
========================================================= */

type JwtClaims = Record<string, unknown>;

type SecurityState = {
  authenticated: boolean;
  mfaRequired: boolean;
  mfaVerified: boolean;
  assuranceLevel: string;
};

/* =========================================================
   STANDARD RESPONSE
========================================================= */

function response(
  data: Record<string, unknown>,
  status = 200,
): Response {
  return new Response(
    JSON.stringify(data),
    {
      status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        Pragma: "no-cache",
      },
    },
  );
}

/* =========================================================
   SUPABASE VALIDATION CLIENT

   Public key only.
   Never use the service-role key for session validation.
========================================================= */

function getValidationClient() {
  const url = Deno.env.get("SUPABASE_URL");

  const publicKey =
    Deno.env.get("SUPABASE_ANON_KEY") ??
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY");

  if (!url || !publicKey) {
    throw new Error(
      "Supabase authentication configuration is missing.",
    );
  }

  return createClient(url, publicKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/* =========================================================
   BEARER TOKEN EXTRACTION
========================================================= */

function getBearerToken(
  req: Request,
): string | null {
  const authorization =
    req.headers.get("Authorization");

  if (!authorization) {
    return null;
  }

  const match = authorization.match(
    /^Bearer\s+(\S+)$/i,
  );

  return match?.[1] ?? null;
}

/* =========================================================
   VALIDATE AUTHENTICATED SESSION
========================================================= */

async function getVerifiedClaims(
  context: ApiContext,
): Promise<JwtClaims | null> {
  const token = getBearerToken(context.req);

  if (!token) {
    return null;
  }

  const client = getValidationClient();

  const { data, error } =
    await client.auth.getClaims(token);

  if (error || !data?.claims) {
    return null;
  }

  const claims =
    data.claims as JwtClaims;

  /*
   * Confirm that the JWT belongs to the authenticated
   * user already established by the API router.
   */

  if (
    typeof claims.sub !== "string" ||
    claims.sub !== context.user.id
  ) {
    return null;
  }

  return claims;
}

/* =========================================================
   SECURITY STATE EVALUATION
========================================================= */

function evaluateSecurityState(
  claims: JwtClaims,
): SecurityState {
  const mfaRequired =
    claims.arqlique_mfa_required === true;

  const assuranceLevel =
    typeof claims.aal === "string"
      ? claims.aal
      : "aal1";

  /*
   * MFA is considered verified only when the
   * authenticated session has reached AAL2.
   *
   * Whether MFA is required is evaluated separately.
   */

  const mfaVerified =
    assuranceLevel === "aal2";

  return {
    authenticated: true,
    mfaRequired,
    mfaVerified,
    assuranceLevel,
  };
}

/* =========================================================
   GET AUTHENTICATION SECURITY STATE
========================================================= */

async function getSecurityState(
  context: ApiContext,
): Promise<Response> {
  let claims: JwtClaims | null;

  try {
    claims = await getVerifiedClaims(context);
  } catch (error) {
    console.error(
      "ARQLIQUE security-state validation failed:",
      error instanceof Error
        ? error.message
        : "Unknown error",
    );

    return response(
      {
        success: false,
        message:
          "Authentication security validation is unavailable.",
      },
      503,
    );
  }

  if (!claims) {
    return response(
      {
        success: false,
        message:
          "Your authentication session is invalid or expired.",
      },
      401,
    );
  }

  const security =
    evaluateSecurityState(claims);

  return response({
    success: true,
    security,
  });
}

/* =========================================================
   ROUTE NORMALIZATION
========================================================= */

function normalizePath(
  pathname: string,
): string {
  return pathname
    .replace(/^\/functions\/v1\/api/, "")
    .replace(/\/+$/, "") || "/";
}

/* =========================================================
   AUTH SECURITY ROUTE HANDLER

   Integration Platform prefix:
   /api/v1/auth-security
========================================================= */

export async function handleAuthSecurityRoute(
  context: ApiContext,
): Promise<Response | null> {
  const url = new URL(context.req.url);

  const path =
    normalizePath(url.pathname);

  if (
    path === "/api/v1/auth-security/state" &&
    context.req.method === "GET"
  ) {
    return getSecurityState(context);
  }

  if (
    path.startsWith("/api/v1/auth-security/")
  ) {
    return response(
      {
        success: false,
        message:
          "The requested authentication security endpoint is not implemented.",
      },
      404,
    );
  }

  return null;
}