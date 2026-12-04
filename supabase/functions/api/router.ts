import { handleLearnRoute } from "./learn.ts";
import { handleAssessRoute } from "./assess.ts";
import { handleVerifyRoute } from "./verify.ts";
import { handleTrailerRoute } from "./trailer.ts";

import { handleAuthSecurityRoute } from "./auth-security.ts";
import { handlePlatformAdminRoute } from "./platform-admin.ts";

import {
  badRequest,
  notFound,
} from "../_shared/errors.ts";

import { jsonResponse } from "../_shared/response.ts";
import { requirePermission } from "../_shared/authorization.ts";

import { handleArqliquepayRoute } from "./arqliquepay.ts";
import { handleArqliquepayPaymentsRoute } from "./arqliquepay-payments.ts";

import {
  calculateSubscriptionPrice,
} from "../_shared/ppp-subscription-pricing.ts";

import { handleStudioRoute } from "./studio.ts";
import { handleTehraRoute } from "./tehra.ts";
import { handleArcadeRoute } from "./arcade.ts";
import { handleTriviaRoute } from "./trivia.ts";

import { handleWebServicesRoute } from "./web-services.ts";
import { handleWebIntegrationRoute } from "./web-integration.ts";
import { handleIntegrationRoute } from "./integration.ts";

import { handleAcademicsRoute } from "./academics.ts";
import { handleNestRoute } from "./nest.ts";

import {
  handleInstitutionRegistrationRoute,
} from "./institution-registration.ts";

// ==========================================================
// SHARED API CONTEXT
// ==========================================================

export interface ApiContext {
  req: Request;

  user: {
    id: string;
    email?: string;
  };
}

type RouteHandler = (
  context: ApiContext,
) => Promise<Response>;

// ==========================================================
// NORMALIZE API PATH
// ==========================================================

function normalizePath(pathname: string): string {
  const normalized = pathname
    .replace(
      /^\/functions\/v1\/api(?=\/|$)/,
      "/api",
    )
    .replace(
      /^\/v1(?=\/|$)/,
      "/api/v1",
    )
    .replace(/\/+$/, "");

  return normalized || "/";
}

// ==========================================================
// STATIC API ROUTES
// ==========================================================

const routes: Record<string, RouteHandler> = {
  "GET /api/v1": async ({ user }) => {
    return jsonResponse({
      success: true,
      service: "ARQLIQUE API",
      version: "v1",
      authenticated: true,
      user: {
        id: user.id,
        email: user.email,
      },
      timestamp: new Date().toISOString(),
    });
  },

  "GET /api/v1/health": async () => {
    return jsonResponse({
      success: true,
      service: "ARQLIQUE API",
      version: "v1",
      status: "healthy",
      timestamp: new Date().toISOString(),
    });
  },

  // ========================================================
  // PURCHASING POWER PARITY PRICING
  // ========================================================

  "GET /api/v1/pricing/ppp": async ({ req }) => {
    const params = new URL(req.url).searchParams;

    const basePriceText = params.get("base_price_usd");
    const countryCode = params.get("country_code");
    const localCurrency = params.get("currency") ?? undefined;

    if (
      !basePriceText ||
      !countryCode ||
      !/^\d+(\.\d+)?$/.test(basePriceText)
    ) {
      throw badRequest(
        "Provide a valid base_price_usd and country_code.",
      );
    }

    const basePriceUsd = Number(basePriceText);

    if (
      !Number.isFinite(basePriceUsd) ||
      basePriceUsd <= 0
    ) {
      throw badRequest(
        "base_price_usd must be a positive number.",
      );
    }

    const result = await calculateSubscriptionPrice({
      basePriceUsd,
      countryCode,
      localCurrency,
    });

    return jsonResponse({
      success: true,
      data: result,
      timestamp: new Date().toISOString(),
    });
  },

  // ========================================================
  // ACADEMICS PERMISSION TEST
  // ========================================================

  "GET /api/v1/test/permission": async ({
    req,
    user,
  }) => {
    const institutionId =
      new URL(req.url).searchParams.get("institution_id");

    if (!institutionId) {
      throw badRequest(
        "institution_id query parameter is required.",
      );
    }

    await requirePermission(
      user.id,
      institutionId,
      "academics.read",
    );

    return jsonResponse({
      success: true,
      message: "RBAC permission check passed.",
      permission: "academics.read",
      institution_id: institutionId,
    });
  },
};

// ==========================================================
// CENTRAL API ROUTER
// ==========================================================

export async function routeRequest(
  context: ApiContext,
): Promise<Response> {
  const method = context.req.method.toUpperCase();

  const path = normalizePath(
    new URL(context.req.url).pathname,
  );

  const routeKey = `${method} ${path}`;

  // ========================================================
  // 1. STATIC ROUTES
  // ========================================================

  const staticHandler = routes[routeKey];

  if (staticHandler) {
    return await staticHandler(context);
  }

  // ========================================================
  // 2. AUTHENTICATION AND SECURITY
  // ========================================================

  const authSecurityResponse =
    await handleAuthSecurityRoute(context);

  if (authSecurityResponse) {
    return authSecurityResponse;
  }

  // ========================================================
  // 3. VERIFICATION
  // ========================================================

  const verifyResponse =
    await handleVerifyRoute(context);

  if (verifyResponse) {
    return verifyResponse;
  }

  // ========================================================
  // 4. PLATFORM ADMINISTRATION
  // ========================================================

  const platformAdminResponse =
    await handlePlatformAdminRoute(context);

  if (platformAdminResponse) {
    return platformAdminResponse;
  }

  // ========================================================
  // 5. TEHRA
  // ========================================================

  const tehraResponse =
    await handleTehraRoute(context);

  if (tehraResponse) {
    return tehraResponse;
  }

  // ========================================================
  // 6. ARCADE
  // ========================================================

  const arcadeResponse =
    await handleArcadeRoute(context);

  if (arcadeResponse) {
    return arcadeResponse;
  }

  // ========================================================
  // 7. INSTITUTION REGISTRATION
  // ========================================================

  const institutionRegistrationResponse =
    await handleInstitutionRegistrationRoute(
      context,
      path,
    );

  if (institutionRegistrationResponse) {
    return institutionRegistrationResponse;
  }

  // ========================================================
  // 8. ACADEMICS
  // ========================================================

  const academicsResponse =
    await handleAcademicsRoute(context);

  if (academicsResponse) {
    return academicsResponse;
  }

  // ========================================================
  // 9. LEARN
  // ========================================================

  const learnResponse =
    await handleLearnRoute(context);

  if (learnResponse) {
    return learnResponse;
  }

  // ========================================================
  // 10. ASSESS
  // ========================================================

  const assessResponse =
    await handleAssessRoute(context);

  if (assessResponse) {
    return assessResponse;
  }

  // ========================================================
  // 11. TRIVIA
  // ========================================================

  const triviaResponse =
    await handleTriviaRoute(context);

  if (triviaResponse) {
    return triviaResponse;
  }

  // ========================================================
  // 12. WEB SERVICES
  // ========================================================

  const webServicesResponse =
    await handleWebServicesRoute(context);

  if (webServicesResponse) {
    return webServicesResponse;
  }

  // ========================================================
  // 13. WEB INTEGRATION
  // ========================================================

  const webIntegrationResponse =
    await handleWebIntegrationRoute(context);

  if (webIntegrationResponse) {
    return webIntegrationResponse;
  }

  // ========================================================
  // 14. INTEGRATION PLATFORM
  // ========================================================

  const integrationResponse =
    await handleIntegrationRoute(context);

  if (integrationResponse) {
    return integrationResponse;
  }

  // ========================================================
  // 15. STUDIO
  // ========================================================

  const studioResponse =
    await handleStudioRoute(context);

  if (studioResponse) {
    return studioResponse;
  }

  // ========================================================
  // 16. NEST
  // ========================================================

  const nestResponse =
    await handleNestRoute(context);

  if (nestResponse) {
    return nestResponse;
  }

  // ========================================================
  // 17. ARQLIQUEPAY PAYMENTS
  //
  // Must run BEFORE the core ARQLIQUEPAY handler.
  // ========================================================

  if (
    path === "/api/v1/arqliquepay" ||
    path.startsWith("/api/v1/arqliquepay/")
  ) {
    const paymentResponse =
      await handleArqliquepayPaymentsRoute(context);

    if (paymentResponse) {
      return paymentResponse;
    }

    // ======================================================
    // 18. ARQLIQUEPAY CORE BILLING
    // ======================================================

    const billingResponse =
      await handleArqliquepayRoute(
        context,
        path,
      );

    if (billingResponse) {
      return billingResponse;
    }

    throw notFound(
      `ARQLIQUEPAY route not found: ${method} ${path}`,
    );
  }

  // ========================================================
  // 19. TRAILER
  // ========================================================

  const trailerResponse =
    await handleTrailerRoute(context);

  if (trailerResponse) {
    return trailerResponse;
  }

  // ========================================================
  // 20. ROUTE NOT FOUND
  // ========================================================

  throw notFound(
    `API route not found: ${method} ${path}`,
  );
}