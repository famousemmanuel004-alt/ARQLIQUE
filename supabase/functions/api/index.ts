import { requireAuth } from "../_shared/auth.ts";

import {
  handleCors,
  errorResponse,
} from "../_shared/response.ts";

import { routeRequest } from "./router.ts";

import { handleResendWebhook } from "./trailer-webhook.ts";

// ==========================================================
// ARQLIQUE API — CENTRAL ENTRY POINT
//
// Responsibilities:
// 1. CORS and preflight handling.
// 2. Dedicated signed webhook handling.
// 3. Authentication.
// 4. MFA enforcement.
// 5. Central API routing.
// 6. Consistent error responses.
// ==========================================================

// ==========================================================
// CORS RESPONSE HANDLING
// ==========================================================

function withCorsHeaders(response: Response): Response {
  const headers = new Headers(response.headers);

  headers.set("Access-Control-Allow-Origin", "*");

  headers.set(
    "Access-Control-Allow-Headers",
    "authorization, x-client-info, apikey, content-type",
  );

  headers.set(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  );

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// ==========================================================
// NORMALIZE REQUEST PATH
// ==========================================================

function normalizeRequestPath(pathname: string): string {
  let path = pathname.replace(/\/+$/, "") || "/";

  const functionPrefix = "/functions/v1/api";

  // Normalize Supabase Edge Function paths.
  if (
    path === functionPrefix ||
    path.startsWith(`${functionPrefix}/`)
  ) {
    path = path.slice(functionPrefix.length) || "/";
  }

  // Normalize version-prefixed paths.
  if (
    path === "/v1" ||
    path.startsWith("/v1/")
  ) {
    path = `/api${path}`;
  }

  return path;
}

// ==========================================================
// RESEND WEBHOOK MATCHING
//
// Only the exact POST endpoint bypasses Supabase user
// authentication. Signature verification remains mandatory
// inside handleResendWebhook().
// ==========================================================

function isResendWebhookRequest(req: Request): boolean {
  if (req.method.toUpperCase() !== "POST") {
    return false;
  }

  const pathname = normalizeRequestPath(
    new URL(req.url).pathname,
  );

  return pathname === "/api/v1/trailer/webhooks/resend";
}

// ==========================================================
// JSON SECURITY RESPONSE
// ==========================================================

function mfaRequiredResponse(): Response {
  return new Response(
    JSON.stringify({
      success: false,
      code: "MFA_REQUIRED",
      message:
        "Complete ARQLIQUE authenticator verification before accessing this service.",
    }),
    {
      status: 403,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    },
  );
}

// ==========================================================
// ARQLIQUE API ENTRY POINT
// ==========================================================

Deno.serve(async (req: Request): Promise<Response> => {
  try {
    // ------------------------------------------------------
    // 1. CORS PREFLIGHT
    // ------------------------------------------------------

    const corsResponse = handleCors(req);

    if (corsResponse) {
      return withCorsHeaders(corsResponse);
    }

    // ------------------------------------------------------
    // 2. DEDICATED RESEND WEBHOOK
    // ------------------------------------------------------

    if (isResendWebhookRequest(req)) {
      const webhookResponse =
        await handleResendWebhook(req);

      return withCorsHeaders(webhookResponse);
    }

    // ------------------------------------------------------
    // 3. AUTHENTICATION
    //
    // Let the shared error handler preserve the actual
    // authentication error classification.
    // Do not convert every failure into HTTP 401.
    // ------------------------------------------------------

    const user = await requireAuth(req);

    // ------------------------------------------------------
    // 4. MULTI-FACTOR AUTHENTICATION
    // ------------------------------------------------------

    if (user.mfaRequired && !user.mfaVerified) {
      return withCorsHeaders(
        mfaRequiredResponse(),
      );
    }

    // ------------------------------------------------------
    // 5. CENTRAL API ROUTING
    // ------------------------------------------------------

    const response = await routeRequest({
      req,
      user,
    });

    return withCorsHeaders(response);
  } catch (error) {
    // ------------------------------------------------------
    // 6. CENTRALIZED ERROR HANDLING
    // ------------------------------------------------------

    console.error(
      "ARQLIQUE API REQUEST FAILED:",
      error instanceof Error
        ? {
            name: error.name,
            message: error.message,
            stack: error.stack,
          }
        : error,
    );

    return withCorsHeaders(
      errorResponse(error),
    );
  }
});