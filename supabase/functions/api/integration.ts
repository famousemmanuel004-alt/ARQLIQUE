import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import {
  getAdminClient,
  requireInstitutionAccess,
  requirePermission,
} from "../_shared/authorization.ts";

import { badRequest, forbidden } from "../_shared/errors.ts";
import { jsonResponse } from "../_shared/response.ts";
import { handleLearnRoute } from "./learn.ts";
import { handleAssessRoute } from "./assess.ts";
import { handleVerifyRoute } from "./verify.ts";
import { handleTrailerRoute } from "./trailer.ts";
import { handleAuthSecurityRoute } from "./auth-security.ts";
import { handlePlatformAdminRoute } from "./platform-admin.ts";
import { handleArqliquepayRoute } from "./arqliquepay.ts";
import { handleArqliquepayPaymentsRoute } from "./arqliquepay-payments.ts";
import { handleStudioRoute } from "./studio.ts";
import { handleTehraRoute } from "./tehra.ts";
import { handleArcadeRoute } from "./arcade.ts";
import { handleTriviaCoreRoute } from "./trivia.ts";
import { handleWebServicesRoute } from "./web-services.ts";
import { handleWebIntegrationRoute } from "./web-integration.ts";
import { handleAcademicsRoute } from "./academics.ts";
import { handleNestRoute } from "./nest.ts";

interface IntegrationContext {
  req: Request;
  user: {
    id: string;
    email?: string;
  };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const BASE = "/api/v1/integration";
const READ_PERMISSION = "integration_platform.read";
const MANAGE_PERMISSION = "integration_platform.manage";

function validUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function record(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

async function readRecord(
  req: Request,
): Promise<Record<string, unknown> | null> {
  const body: unknown = await req.json().catch(() => null);
  return record(body) ? body : null;
}

function response(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function errorResponse(message: string, status: number): Response {
  return response(
    {
      success: false,
      error: message,
    },
    status,
  );
}

function connectionMatch(path: string): RegExpMatchArray | null {
  return path.match(
    /^\/api\/v1\/integration\/connections\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})(?:\/(disconnect|test))?$/i,
  );
}

function endpointMatch(path: string): RegExpMatchArray | null {
  return path.match(
    /^\/api\/v1\/integration\/endpoints\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i,
  );
}

async function authorize(
  userId: string,
  institutionId: string,
  permission: string,
): Promise<void> {
  await requireInstitutionAccess(userId, institutionId);
  await requirePermission(userId, institutionId, permission);
}

function userClient(req: Request) {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_ANON_KEY");
  const authorization = req.headers.get("Authorization");

  if (!url || !key) {
    throw new Error("Supabase environment is not configured.");
  }

  if (!authorization?.startsWith("Bearer ")) {
    throw forbidden("Authentication is required.");
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: authorization,
      },
    },
  });
}

/**
 * ARQLIQUE Integration Platform — controlled product registry and dispatcher.
 *
 * The central router remains unchanged. Integration calls the same registered
 * product route handlers that router.ts calls for normal HTTP requests.
 * Destination handlers retain responsibility for their own RBAC and RLS.
 *
 * A caller may select only a registered product and a relative API path within
 * that product's fixed prefix. Arbitrary URLs, SQL, table names and handler
 * names are never accepted.
 */
type ProductRouteContext = IntegrationContext;
type ProductRouteHandler = (
  context: ProductRouteContext,
  path: string,
) => Promise<Response | null>;

type ProductRegistration = {
  code: string;
  name: string;
  routePrefix: string;
  description: string;
  dispatch: ProductRouteHandler;
};

const PRODUCT_REGISTRY: Record<string, ProductRegistration> = {
  academics: {
    code: "academics",
    name: "Academics",
    routePrefix: "/api/v1/academics",
    description: "Institution administration, academic sessions and records.",
    dispatch: (context) => handleAcademicsRoute(context),
  },
  learn: {
    code: "learn",
    name: "Learn",
    routePrefix: "/api/v1/learn",
    description: "Learning management, courses and learning activities.",
    dispatch: (context) => handleLearnRoute(context),
  },
  assess: {
    code: "assess",
    name: "Assess",
    routePrefix: "/api/v1/assess",
    description: "Assessments, examinations and assessment workflows.",
    dispatch: (context) => handleAssessRoute(context),
  },
  verify: {
    code: "verify",
    name: "Verify",
    routePrefix: "/api/v1/verify",
    description: "Credential issuance and verification.",
    dispatch: (context) => handleVerifyRoute(context),
  },
  arcade: {
    code: "arcade",
    name: "ARCADE",
    routePrefix: "/api/v1/arcade",
    description: "ARCADE assistant and approved ecosystem operations.",
    dispatch: (context) => handleArcadeRoute(context),
  },
  studio: {
    code: "studio",
    name: "Studio",
    routePrefix: "/api/v1/studio",
    description: "Studio workspaces, offerings and packages.",
    dispatch: (context) => handleStudioRoute(context),
  },
  nest: {
    code: "nest",
    name: "Nest",
    routePrefix: "/api/v1/nest",
    description: "Virtual school and international student workflows.",
    dispatch: (context) => handleNestRoute(context),
  },
  tehra: {
    code: "tehra",
    name: "TEHRA",
    routePrefix: "/api/v1/tehra",
    description: "Advertising campaigns and campaign operations.",
    dispatch: (context) => handleTehraRoute(context),
  },
  trivia: {
    code: "trivia",
    name: "Trivia",
    routePrefix: "/api/v1/trivia",
    description: "Learning-material marketplace and library.",
    dispatch: (context) => handleTriviaCoreRoute(context),
  },
  arqliquepay: {
    code: "arqliquepay",
    name: "ARQLIQUEPAY",
    routePrefix: "/api/v1/arqliquepay",
    description: "Billing, payments and payment operations.",
    dispatch: async (context, path) => {
      const paymentResponse = await handleArqliquepayPaymentsRoute(context);
      if (paymentResponse) return paymentResponse;
      return await handleArqliquepayRoute(context, path);
    },
  },
  web_services: {
    code: "web_services",
    name: "Web Services",
    routePrefix: "/api/v1/web-services",
    description: "API applications, credentials and service access.",
    dispatch: (context) => handleWebServicesRoute(context),
  },
  web_integration: {
    code: "web_integration",
    name: "Web Integration",
    routePrefix: "/api/v1/web-integration",
    description: "Domains, DNS, TLS and web delivery.",
    dispatch: (context) => handleWebIntegrationRoute(context),
  },
  auth_security: {
    code: "auth_security",
    name: "Auth & Security",
    routePrefix: "/api/v1/auth-security",
    description: "Authentication security and account protection.",
    dispatch: (context) => handleAuthSecurityRoute(context),
  },
  platform_admin: {
    code: "platform_admin",
    name: "Platform Admin",
    routePrefix: "/api/v1/platform-admin",
    description: "Global platform administration.",
    dispatch: (context) => handlePlatformAdminRoute(context),
  },
  trailer: {
    code: "trailer",
    name: "Trailer",
    routePrefix: "/api/v1/trailer",
    description: "Notifications and platform messaging delivery.",
    dispatch: (context) => handleTrailerRoute(context),
  },
};

function normalizeProductPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const path = value.trim();
  if (
    !path.startsWith("/api/v1/") ||
    path.length > 2048 ||
    path.includes("\\") ||
    path.split("?")[0].split("/").some((part) => part === "." || part === "..") ||
    /[\r\n]/.test(path)
  ) {
    return null;
  }
  return path;
}

function getProductRegistration(code: unknown): ProductRegistration | null {
  if (typeof code !== "string") return null;
  return PRODUCT_REGISTRY[code.trim().toLowerCase()] ?? null;
}

function jsonBody(value: unknown): string | undefined {
  return value === undefined ? undefined : JSON.stringify(value);
}

async function dispatchProductRequest(
  context: IntegrationContext,
  body: Record<string, unknown>,
): Promise<Response> {
  const startedAt = Date.now();
  const sourceProduct =
    typeof body.source_product === "string"
      ? body.source_product.trim().toLowerCase()
      : "unknown";
  const source = getProductRegistration(sourceProduct);
  const target = getProductRegistration(body.target_product);
  const method =
    typeof body.method === "string" ? body.method.trim().toUpperCase() : "";
  const targetPath = normalizeProductPath(body.path);
  const institutionId =
    typeof body.institution_id === "string" ? body.institution_id : null;
  const requestId =
    context.req.headers.get("X-Request-Id") ?? crypto.randomUUID();

  if (!source) {
    return errorResponse("source_product is not registered with Integration.", 400);
  }
  if (!target) {
    return errorResponse("target_product is not registered with Integration.", 404);
  }
  if (target.code === "integration") {
    return errorResponse("Integration cannot dispatch to itself.", 400);
  }
  if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    return errorResponse("method must be GET, POST, PUT, PATCH or DELETE.", 400);
  }
  if (!targetPath || !(
    targetPath === target.routePrefix ||
    targetPath.startsWith(`${target.routePrefix}/`) ||
    targetPath.startsWith(`${target.routePrefix}?`)
  )) {
    return errorResponse(
      `path must be inside the registered ${target.name} API route prefix.`,
      400,
    );
  }
  if (institutionId !== null && !validUuid(institutionId)) {
    return errorResponse("institution_id must be a valid UUID when provided.", 400);
  }
  if (method !== "GET" && body.confirmed !== true) {
    return errorResponse(
      "Write operations require explicit confirmation: set confirmed to true.",
      409,
    );
  }
  if (method === "GET" && body.payload !== undefined) {
    return errorResponse("GET dispatches cannot include a payload.", 400);
  }
  if (body.payload !== undefined && !record(body.payload)) {
    return errorResponse("payload must be a JSON object.", 400);
  }

  // The caller's authenticated identity is retained. The target product route
  // independently enforces its own role, permission, workspace and RLS rules.
  if (institutionId) {
    await requireInstitutionAccess(context.user.id, institutionId);
  }

  const baseUrl = new URL(context.req.url);
  const targetUrl = new URL(targetPath, baseUrl.origin);
  const headers = new Headers();
  const authorization = context.req.headers.get("Authorization");
  if (authorization) headers.set("Authorization", authorization);
  headers.set("Content-Type", "application/json");
  headers.set("Accept", "application/json");
  headers.set("X-Request-Id", requestId);
  headers.set("X-ARQLIQUE-Integration-Dispatch", "true");
  headers.set("X-ARQLIQUE-Source-Product", sourceProduct);

  const payload = record(body.payload) ? { ...body.payload } : undefined;
  if (payload && institutionId && payload.institution_id === undefined) {
    payload.institution_id = institutionId;
  }

  const forwarded = new Request(targetUrl, {
    method,
    headers,
    ...(method !== "GET" && method !== "HEAD"
      ? { body: jsonBody(payload ?? {}) }
      : {}),
  });

  const targetContext: IntegrationContext = {
    req: forwarded,
    user: context.user,
  };

  let result: Response | null = null;
  let dispatchError: string | null = null;

  try {
    result = await target.dispatch(targetContext, targetUrl.pathname);
    if (!result) {
      return errorResponse(
        `${target.name} did not recognise the requested API route.`,
        404,
      );
    }

    // Read and validate the response without changing its status or body.
    const responseText = await result.clone().text();
    if (responseText.length > 5_000_000) {
      return errorResponse("The destination response exceeded the allowed size.", 502);
    }

    let parsedResponse: unknown = null;
    if (responseText) {
      try {
        parsedResponse = JSON.parse(responseText);
      } catch {
        return errorResponse(
          "The destination product returned an invalid JSON response.",
          502,
        );
      }
    }

    const destinationSucceeded =
      result.ok &&
      !(record(parsedResponse) && parsedResponse.success === false);
    const latency = Date.now() - startedAt;
    await writeDispatchLog({
      institutionId,
      method,
      requestId,
      sourceProduct,
      targetProduct: target.code,
      targetPath: targetUrl.pathname,
      statusCode: result.status,
      latency,
      success: destinationSucceeded,
      errorMessage: destinationSucceeded
        ? null
        : "Destination product reported an unsuccessful operation.",
    });

    const responseHeaders = new Headers({
      "Cache-Control": "no-store",
      "X-Request-Id": requestId,
    });
    if (result.status === 204 || result.status === 205 || result.status === 304) {
      return new Response(null, {
        status: result.status,
        headers: responseHeaders,
      });
    }
    responseHeaders.set("Content-Type", "application/json; charset=utf-8");
    return new Response(
      JSON.stringify({
        success: destinationSucceeded,
        integration: {
          request_id: requestId,
          source_product: sourceProduct,
          target_product: target.code,
          execution_status: destinationSucceeded ? "completed" : "failed",
          verified: true,
          latency_ms: latency,
        },
        data: parsedResponse,
      }),
      {
        status: result.status,
        headers: responseHeaders,
      },
    );
  } catch (error) {
    dispatchError = error instanceof Error ? error.message : "Product dispatch failed.";
    const latency = Date.now() - startedAt;
    await writeDispatchLog({
      institutionId,
      method,
      requestId,
      sourceProduct,
      targetProduct: target.code,
      targetPath: targetUrl.pathname,
      statusCode: 500,
      latency,
      success: false,
      errorMessage: dispatchError,
    });
    console.error("[ARQLIQUE Integration] product dispatch failed", {
      request_id: requestId,
      source_product: sourceProduct,
      target_product: target.code,
      error: dispatchError,
    });
    return errorResponse("The destination product could not complete the request.", 500);
  }
}

async function writeDispatchLog(input: {
  institutionId: string | null;
  method: string;
  requestId: string;
  sourceProduct: string;
  targetProduct: string;
  targetPath: string;
  statusCode: number;
  latency: number;
  success: boolean;
  errorMessage: string | null;
}): Promise<void> {
  try {
    const admin = getAdminClient();
    const { error } = await admin.from("integration_api_logs").insert({
      institution_id: input.institutionId,
      direction: "outbound",
      http_method: input.method,
      status: input.success ? "success" : "failed",
      status_code: input.statusCode,
      latency_ms: input.latency,
      request_id: input.requestId,
      error_code: input.success ? null : "PRODUCT_DISPATCH_FAILED",
      error_message: input.errorMessage,
      metadata: {
        source_product: input.sourceProduct,
        target_product: input.targetProduct,
        target_path: input.targetPath,
        dispatch_type: "internal_product",
      },
    });
    if (error) console.error("[ARQLIQUE Integration] dispatch log insert failed:", error.code);
  } catch (error) {
    console.error("[ARQLIQUE Integration] dispatch log unavailable:", error);
  }
}

async function handleProductDispatchRoutes(
  context: IntegrationContext,
  path: string,
): Promise<Response | null> {
  const method = context.req.method.toUpperCase();

  if (path === `${BASE}/products` && method === "GET") {
    const products = Object.values(PRODUCT_REGISTRY).map((product) => ({
      code: product.code,
      name: product.name,
      route_prefix: product.routePrefix,
      description: product.description,
      status: "registered",
      authorization: "destination_product_enforced",
    }));
    return response({
      success: true,
      data: products,
      count: products.length,
      note: "Registration means the route handler is connected; each product still controls its own capabilities and permissions.",
    });
  }

  if (
    path === `${BASE}/dispatch` ||
    path === `${BASE}/actions/execute`
  ) {
    if (method !== "POST") return errorResponse("Method not allowed.", 405);
    const body = await readRecord(context.req);
    if (!body) return errorResponse("A valid JSON request body is required.", 400);
    return await dispatchProductRequest(context, body);
  }

  if (path === `${BASE}/actions/resolve` && method === "POST") {
    const body = await readRecord(context.req);
    if (!body) return errorResponse("A valid JSON request body is required.", 400);
    const target = getProductRegistration(body.target_product);
    const targetPath = normalizeProductPath(body.path);
    const methodValue =
      typeof body.method === "string" ? body.method.trim().toUpperCase() : "";
    if (!target || !targetPath ||
      !(targetPath === target.routePrefix || targetPath.startsWith(`${target.routePrefix}/`) || targetPath.startsWith(`${target.routePrefix}?`)) ||
      !["GET", "POST", "PUT", "PATCH", "DELETE"].includes(methodValue)
    ) {
      return errorResponse("The requested product route is not registered or valid.", 400);
    }
    return response({
      success: true,
      data: {
        target_product: target.code,
        method: methodValue,
        path: targetPath,
        requires_confirmation: methodValue !== "GET",
        execution_status: "not_executed",
        destination_authorization: "enforced_by_target_product",
      },
    });
  }

  return null;
}

export async function handleIntegrationRoute(
  context: IntegrationContext,
): Promise<Response | null> {
  const { req, user } = context;
  const url = new URL(req.url);
  const method = req.method.toUpperCase();
      

  const path =
  url.pathname.replace(/^\/functions\/v1/, "").replace(/\/+$/, "") || "/";

  if (!user?.id) {
    throw forbidden("Authentication is required.");
  }

  const productDispatchResponse = await handleProductDispatchRoutes(context, path);
  if (productDispatchResponse) return productDispatchResponse;

  const route = `${method} ${path}`;
  const connectionRoute = connectionMatch(path);
  const endpointRoute = endpointMatch(path);

  const knownRoutes = new Set([
    `GET ${BASE}/providers`,
    `GET ${BASE}/definitions`,

    `GET ${BASE}/connections`,
    `POST ${BASE}/connections`,

    `GET ${BASE}/endpoints`,
    `POST ${BASE}/endpoints`,

    `GET ${BASE}/webhooks`,
    `POST ${BASE}/webhooks`,

    `GET ${BASE}/webhook-deliveries`,
    `POST ${BASE}/webhook-deliveries/retry`,

    `GET ${BASE}/sync-jobs`,
    `POST ${BASE}/sync-jobs`,
    `GET ${BASE}/sync-records`,

    `GET ${BASE}/mappings`,
    `POST ${BASE}/mappings`,

    `GET ${BASE}/events`,
    `POST ${BASE}/events`,

    `GET ${BASE}/logs`,
  ]);

  const itemRoute =
    (connectionRoute !== null &&
      (
        (method === "PATCH" && !connectionRoute[2]) ||
        (method === "POST" &&
          (
            connectionRoute[2] === "disconnect" ||
            connectionRoute[2] === "test"
          ))
      )) ||
    (endpointRoute !== null &&
      (method === "PATCH" || method === "DELETE"));

  if (!knownRoutes.has(route) && !itemRoute) {
    return null;
  }

  const admin = getAdminClient();

  // ---------------------------------------------------------
  // PROVIDER REGISTRY
  // ---------------------------------------------------------

  if (route === `GET ${BASE}/providers`) {
    const supabase = userClient(req);

    const { data, error } = await supabase
      .from("integration_providers")
      .select(
        "id,code,name,description,provider_type,website_url,documentation_url,logo_url,is_active",
      )
      .eq("is_active", true)
      .order("name");

    if (error) {
      console.error("Integration provider query failed:", error.code);
      return errorResponse("Unable to retrieve providers.", 500);
    }

    return jsonResponse({
      success: true,
      data: data ?? [],
      count: data?.length ?? 0,
    });
  }

  // ---------------------------------------------------------
  // INTEGRATION DEFINITION REGISTRY
  // ---------------------------------------------------------

  if (route === `GET ${BASE}/definitions`) {
    const supabase = userClient(req);
    const providerId = url.searchParams.get("provider_id");

    if (providerId !== null && !validUuid(providerId)) {
      throw badRequest("provider_id must be a valid UUID.");
    }

    let query = supabase
      .from("integration_definitions")
      .select(
        "id,provider_id,code,name,description,integration_type,configuration_schema,supported_operations,is_active",
      )
      .eq("is_active", true)
      .order("name");

    if (providerId) {
      query = query.eq("provider_id", providerId);
    }

    const { data, error } = await query;

    if (error) {
      console.error("Integration definition query failed:", error.code);
      return errorResponse("Unable to retrieve definitions.", 500);
    }

    return jsonResponse({
      success: true,
      data: data ?? [],
      count: data?.length ?? 0,
    });
  }

  // ---------------------------------------------------------
  // LIST INSTITUTION CONNECTIONS
  // ---------------------------------------------------------

  if (route === `GET ${BASE}/connections`) {
    const institutionId = url.searchParams.get("institution_id");

    if (!validUuid(institutionId)) {
      throw badRequest("A valid institution_id is required.");
    }

    await authorize(user.id, institutionId, READ_PERMISSION);

    const { data, error } = await admin
      .from("institution_integrations")
      .select(`
        id,
        institution_id,
        integration_definition_id,
        name,
        status,
        created_at,
        updated_at,
        integration_connections(
          id,
          connection_type,
          external_connection_id,
          access_scopes,
          status,
          expires_at,
          last_used_at,
          created_at,
          updated_at
        )
      `)
      .eq("institution_id", institutionId)
      .order("updated_at", { ascending: false });

    if (error) {
      console.error("Connection list failed:", error.code);
      return errorResponse("Unable to retrieve connections.", 500);
    }

    return jsonResponse({
      success: true,
      institution_id: institutionId,
      data: data ?? [],
      count: data?.length ?? 0,
    });
  }

  // ---------------------------------------------------------
  // CREATE CONNECTION
  // ---------------------------------------------------------

  if (route === `POST ${BASE}/connections`) {
    const body: unknown = await req.json().catch(() => null);

    if (!record(body)) {
      throw badRequest("A valid JSON request body is required.");
    }

    const institutionId = body.institution_id;
    const definitionId = body.integration_definition_id;
    const name = body.name;
    const connectionType = body.connection_type ?? "api";

    if (!validUuid(institutionId)) {
      throw badRequest("institution_id must be a valid UUID.");
    }

    if (!validUuid(definitionId)) {
      throw badRequest(
        "integration_definition_id must be a valid UUID.",
      );
    }

    if (
      typeof name !== "string" ||
      name.trim().length < 1 ||
      name.trim().length > 150
    ) {
      throw badRequest("name must contain 1–150 characters.");
    }

    if (
      typeof connectionType !== "string" ||
      !["api", "oauth2", "webhook", "database", "other"].includes(
        connectionType,
      )
    ) {
      throw badRequest("connection_type is not supported.");
    }

    await authorize(user.id, institutionId, MANAGE_PERMISSION);

    const { data: definition, error: definitionError } = await admin
      .from("integration_definitions")
      .select("id")
      .eq("id", definitionId)
      .eq("is_active", true)
      .maybeSingle();

    if (definitionError) {
      console.error("Definition validation failed:", definitionError.code);
      return errorResponse(
        "Unable to validate integration definition.",
        500,
      );
    }

    if (!definition) {
      throw badRequest("The integration definition is unavailable.");
    }

    const { data: parent, error: parentError } = await admin
      .from("institution_integrations")
      .insert({
        institution_id: institutionId,
        integration_definition_id: definitionId,
        name: name.trim(),
        status: "pending",
        created_by: user.id,
        updated_by: user.id,
      })
      .select(
        "id,institution_id,integration_definition_id,name,status,created_at,updated_at",
      )
      .single();

    if (parentError || !parent) {
      console.error(
        "Parent integration creation failed:",
        parentError?.code,
      );

      return errorResponse(
        parentError?.code === "23505"
          ? "This integration already exists."
          : "Unable to create the integration.",
        parentError?.code === "23505" ? 409 : 400,
      );
    }

    const { data: connection, error: connectionError } = await admin
      .from("integration_connections")
      .insert({
        institution_integration_id: parent.id,
        connection_type: connectionType,
        status: "pending",
        access_scopes: [],
      })
      .select(
        "id,institution_integration_id,connection_type,external_connection_id,access_scopes,status,expires_at,last_used_at,created_at,updated_at",
      )
      .single();

    if (connectionError || !connection) {
      const { error: rollbackError } = await admin
        .from("institution_integrations")
        .delete()
        .eq("id", parent.id);

      if (rollbackError) {
        console.error(
          "Integration creation rollback failed:",
          rollbackError.code,
        );
      }

      console.error(
        "Connection creation failed:",
        connectionError?.code,
      );

      return errorResponse(
        "Unable to create the integration connection.",
        400,
      );
    }

    return response(
      {
        success: true,
        data: {
          integration: parent,
          connection,
        },
      },
      201,
    );
  }

  // ---------------------------------------------------------
  // LIST ENDPOINTS
  // ---------------------------------------------------------

  if (route === `GET ${BASE}/endpoints`) {
    const institutionId = url.searchParams.get("institution_id");

    if (!validUuid(institutionId)) {
      throw badRequest("A valid institution_id is required.");
    }

    await authorize(user.id, institutionId, READ_PERMISSION);

    const { data: integrations, error: integrationError } = await admin
      .from("institution_integrations")
      .select("id")
      .eq("institution_id", institutionId);

    if (integrationError) {
      console.error(
        "Endpoint integration lookup failed:",
        integrationError.code,
      );

      return errorResponse(
        "Unable to retrieve integration endpoints.",
        500,
      );
    }

    const integrationIds = (integrations ?? []).map((item) => item.id);

    if (integrationIds.length === 0) {
      return jsonResponse({
        success: true,
        data: [],
        count: 0,
      });
    }

    const { data, error } = await admin
      .from("integration_endpoints")
      .select(
        "id,institution_integration_id,name,endpoint_type,url,http_method,timeout_ms,is_active,created_at,updated_at",
      )
      .in("institution_integration_id", integrationIds)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      console.error("Endpoint listing failed:", error.code);
      return errorResponse(
        "Unable to retrieve integration endpoints.",
        500,
      );
    }

    return jsonResponse({
      success: true,
      data: data ?? [],
      count: data?.length ?? 0,
    });
  }

  // ---------------------------------------------------------
  // CREATE ENDPOINT
  // ---------------------------------------------------------

  if (route === `POST ${BASE}/endpoints`) {
    const body: unknown = await req.json().catch(() => null);

    if (!record(body)) {
      throw badRequest("A valid JSON request body is required.");
    }

    const integrationId = body.institution_integration_id;
    const name = body.name;
    const endpointUrl = body.url;
    const endpointType = body.endpoint_type ?? "api";
    const httpMethod = body.http_method ?? "POST";
    const timeoutMs = body.timeout_ms ?? 10000;

    if (!validUuid(integrationId)) {
      throw badRequest(
        "institution_integration_id must be a valid UUID.",
      );
    }

    if (
      typeof name !== "string" ||
      name.trim().length < 1 ||
      name.trim().length > 150
    ) {
      throw badRequest("name must contain 1–150 characters.");
    }

    if (
      typeof endpointUrl !== "string" ||
      endpointUrl.length > 2048
    ) {
      throw badRequest("A valid endpoint URL is required.");
    }

    let parsedUrl: URL;

    try {
      parsedUrl = new URL(endpointUrl);
    } catch {
      throw badRequest("The endpoint URL is invalid.");
    }

    if (
      parsedUrl.protocol !== "https:" ||
      parsedUrl.username ||
      parsedUrl.password
    ) {
      throw badRequest(
        "Endpoints must use HTTPS and cannot contain URL credentials.",
      );
    }

    if (
      typeof endpointType !== "string" ||
      !["api", "webhook", "sync", "other"].includes(endpointType)
    ) {
      throw badRequest("Unsupported endpoint_type.");
    }

    if (
      typeof httpMethod !== "string" ||
      !["GET", "POST", "PUT", "PATCH", "DELETE"].includes(
        httpMethod.toUpperCase(),
      )
    ) {
      throw badRequest("Unsupported HTTP method.");
    }

    if (
      typeof timeoutMs !== "number" ||
      !Number.isInteger(timeoutMs) ||
      timeoutMs < 1000 ||
      timeoutMs > 60000
    ) {
      throw badRequest(
        "timeout_ms must be an integer between 1000 and 60000.",
      );
    }

    const { data: integration, error: lookupError } = await admin
      .from("institution_integrations")
      .select("id,institution_id")
      .eq("id", integrationId)
      .maybeSingle();

    if (lookupError) {
      console.error("Endpoint parent lookup failed:", lookupError.code);
      return errorResponse(
        "Unable to validate the institution integration.",
        500,
      );
    }

    if (!integration) {
      return errorResponse(
        "Institution integration not found.",
        404,
      );
    }

    await authorize(
      user.id,
      integration.institution_id,
      MANAGE_PERMISSION,
    );

    const { data, error } = await admin
      .from("integration_endpoints")
      .insert({
        institution_integration_id: integrationId,
        name: name.trim(),
        endpoint_type: endpointType,
        url: parsedUrl.toString(),
        http_method: httpMethod.toUpperCase(),
        timeout_ms: timeoutMs,
        headers: {},
        is_active: true,
      })
      .select(
        "id,institution_integration_id,name,endpoint_type,url,http_method,timeout_ms,is_active,created_at,updated_at",
      )
      .single();

    if (error) {
      console.error("Endpoint creation failed:", error.code);
      return errorResponse(
        "Unable to register the integration endpoint.",
        400,
      );
    }

    return response(
      {
        success: true,
        data,
      },
      201,
    );
  }

  // ---------------------------------------------------------
  // UPDATE OR DEACTIVATE ENDPOINT
  // ---------------------------------------------------------

  if (endpointRoute && (method === "PATCH" || method === "DELETE")) {
    const endpointId = endpointRoute[1];

    if (!validUuid(endpointId)) {
      throw badRequest("Invalid endpoint ID.");
    }

    const { data: endpoint, error: endpointError } = await admin
      .from("integration_endpoints")
      .select(
        "id,institution_integration_id,name,url,endpoint_type,http_method,timeout_ms,is_active",
      )
      .eq("id", endpointId)
      .maybeSingle();

    if (endpointError) {
      console.error("Endpoint lookup failed:", endpointError.code);
      return errorResponse("Unable to retrieve endpoint.", 500);
    }

    if (!endpoint) {
      return errorResponse("Endpoint not found.", 404);
    }

    const { data: integration, error: integrationError } = await admin
      .from("institution_integrations")
      .select("id,institution_id")
      .eq("id", endpoint.institution_integration_id)
      .maybeSingle();

    if (integrationError) {
      console.error(
        "Endpoint integration lookup failed:",
        integrationError.code,
      );

      return errorResponse(
        "Unable to retrieve the associated integration.",
        500,
      );
    }

    if (!integration) {
      return errorResponse(
        "Associated integration not found.",
        404,
      );
    }

    await authorize(
      user.id,
      integration.institution_id,
      MANAGE_PERMISSION,
    );

    // DELETE means soft-deactivation, not physical deletion.
    if (method === "DELETE") {
      if (!endpoint.is_active) {
        return jsonResponse({
          success: true,
          message: "Endpoint is already inactive.",
          endpoint_id: endpointId,
          is_active: false,
        });
      }

      const { data, error } = await admin
        .from("integration_endpoints")
        .update({
          is_active: false,
        })
        .eq("id", endpointId)
        .eq("institution_integration_id", integration.id)
        .select("id,is_active,updated_at")
        .maybeSingle();

      if (error) {
        console.error("Endpoint deactivation failed:", error.code);
        return errorResponse(
          "Unable to deactivate the endpoint.",
          500,
        );
      }

      if (!data) {
        return errorResponse("Endpoint not found.", 404);
      }

      return jsonResponse({
        success: true,
        message: "Endpoint deactivated successfully.",
        data,
      });
    }

    const body: unknown = await req.json().catch(() => null);

    if (!record(body)) {
      throw badRequest("A valid JSON object is required.");
    }

    const allowedFields = [
      "name",
      "url",
      "endpoint_type",
      "http_method",
      "timeout_ms",
      "is_active",
    ];

    if (Object.keys(body).length === 0) {
      throw badRequest("Provide at least one field to update.");
    }

    if (Object.keys(body).some((key) => !allowedFields.includes(key))) {
      throw badRequest("Unsupported endpoint field.");
    }

    const updates: Record<string, unknown> = {};

    if ("name" in body) {
      if (
        typeof body.name !== "string" ||
        body.name.trim().length < 1 ||
        body.name.trim().length > 150
      ) {
        throw badRequest(
          "Endpoint name must contain 1–150 characters.",
        );
      }

      updates.name = body.name.trim();
    }

    if ("url" in body) {
      if (typeof body.url !== "string" || body.url.length > 2048) {
        throw badRequest("A valid HTTPS endpoint URL is required.");
      }

      let parsedUrl: URL;

      try {
        parsedUrl = new URL(body.url);
      } catch {
        throw badRequest("A valid HTTPS endpoint URL is required.");
      }

      if (
        parsedUrl.protocol !== "https:" ||
        parsedUrl.username ||
        parsedUrl.password
      ) {
        throw badRequest(
          "Endpoint URLs must use HTTPS and contain no embedded credentials.",
        );
      }

      updates.url = parsedUrl.toString();
    }

    if ("endpoint_type" in body) {
      if (
        typeof body.endpoint_type !== "string" ||
        !["api", "webhook", "sync", "other"].includes(
          body.endpoint_type,
        )
      ) {
        throw badRequest("Invalid endpoint type.");
      }

      updates.endpoint_type = body.endpoint_type;
    }

    if ("http_method" in body) {
      if (
        typeof body.http_method !== "string" ||
        !["GET", "POST", "PUT", "PATCH", "DELETE"].includes(
          body.http_method.toUpperCase(),
        )
      ) {
        throw badRequest("Invalid HTTP method.");
      }

      updates.http_method = body.http_method.toUpperCase();
    }

    if ("timeout_ms" in body) {
      if (
        typeof body.timeout_ms !== "number" ||
        !Number.isInteger(body.timeout_ms) ||
        body.timeout_ms < 1000 ||
        body.timeout_ms > 60000
      ) {
        throw badRequest(
          "Timeout must be an integer between 1000 and 60000 milliseconds.",
        );
      }

      updates.timeout_ms = body.timeout_ms;
    }

    if ("is_active" in body) {
      if (typeof body.is_active !== "boolean") {
        throw badRequest("is_active must be a boolean.");
      }

      updates.is_active = body.is_active;
    }

    const { data, error } = await admin
      .from("integration_endpoints")
      .update(updates)
      .eq("id", endpointId)
      .eq("institution_integration_id", integration.id)
      .select(
        "id,institution_integration_id,name,url,endpoint_type,http_method,timeout_ms,is_active,created_at,updated_at",
      )
      .maybeSingle();

    if (error) {
      console.error("Endpoint update failed:", error.code);
      return errorResponse("Unable to update endpoint.", 500);
    }

    if (!data) {
      return errorResponse("Endpoint not found.", 404);
    }

    return jsonResponse({
      success: true,
      data,
    });
  }


    // ---------------------------------------------------------
  // WEBHOOK ENDPOINTS
  // ---------------------------------------------------------

  if (route === `GET ${BASE}/webhooks`) {
    const institutionId = url.searchParams.get("institution_id");

    if (!validUuid(institutionId)) {
      return errorResponse("A valid institution_id is required.", 400);
    }

    await authorize(user.id, institutionId, READ_PERMISSION);

    const { data, error } = await admin
      .from("integration_webhook_endpoints")
      .select(
        "id,institution_id,name,endpoint_url,subscribed_events,status,retry_enabled,max_retries,created_by,created_at,updated_at",
      )
      .eq("institution_id", institutionId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) return errorResponse("Unable to load webhook endpoints.", 500);
    return response(data ?? []);
  }

  if (route === `POST ${BASE}/webhooks`) {
    const body = (await readRecord(req)) ?? {};
    const institutionId = body.institution_id;
    const name = body.name;
    const endpointUrl = body.endpoint_url;
    const subscribedEvents = body.subscribed_events;
    const retryEnabled = body.retry_enabled ?? true;
    const maxRetries = body.max_retries ?? 5;

    if (!validUuid(institutionId)) {
      return errorResponse("A valid institution_id is required.", 400);
    }

    if (typeof name !== "string" || !name.trim() || name.length > 150) {
      return errorResponse("A valid webhook name is required.", 400);
    }

    if (
      typeof endpointUrl !== "string" ||
      endpointUrl.length > 2048
    ) {
      return errorResponse("A valid HTTPS endpoint_url is required.", 400);
    }

    let parsedEndpoint: URL;

    try {
      parsedEndpoint = new URL(endpointUrl);
    } catch {
      return errorResponse("The webhook endpoint URL is invalid.", 400);
    }

    if (
      parsedEndpoint.protocol !== "https:" ||
      parsedEndpoint.username ||
      parsedEndpoint.password
    ) {
      return errorResponse(
        "Webhook endpoints must use HTTPS and cannot contain embedded credentials.",
        400,
      );
    }

    if (
      !Array.isArray(subscribedEvents) ||
      subscribedEvents.length === 0 ||
      subscribedEvents.length > 100 ||
      !subscribedEvents.every(
        (event) =>
          typeof event === "string" &&
          event.trim().length > 0 &&
          event.length <= 150,
      )
    ) {
      return errorResponse("A valid subscribed_events array is required.", 400);
    }

    if (typeof retryEnabled !== "boolean") {
      return errorResponse("retry_enabled must be a boolean.", 400);
    }

    if (
      typeof maxRetries !== "number" ||
      !Number.isInteger(maxRetries) ||
      maxRetries < 0 ||
      maxRetries > 10
    ) {
      return errorResponse(
        "max_retries must be an integer between 0 and 10.",
        400,
      );
    }

    await authorize(user.id, institutionId, MANAGE_PERMISSION);

    const { data, error } = await admin
      .from("integration_webhook_endpoints")
      .insert({
        institution_id: institutionId,
        name: name.trim(),
        endpoint_url: parsedEndpoint.toString(),
        subscribed_events: subscribedEvents,
        retry_enabled: retryEnabled,
        max_retries: maxRetries,
        created_by: user.id,
        status: "active",
      })
      .select(
        "id,institution_id,name,endpoint_url,subscribed_events,status,retry_enabled,max_retries,created_at",
      )
      .single();

    if (error) return errorResponse("Unable to create webhook endpoint.", 500);
    return response(data, 201);
  }

  // ---------------------------------------------------------
  // WEBHOOK DELIVERY HISTORY
  // ---------------------------------------------------------

  if (route === `GET ${BASE}/webhook-deliveries`) {
    const endpointId = url.searchParams.get("webhook_endpoint_id");

    if (!validUuid(endpointId)) {
      return errorResponse("A valid webhook_endpoint_id is required.", 400);
    }

    const { data: endpoint, error: endpointError } = await admin
      .from("integration_webhook_endpoints")
      .select("id,institution_id")
      .eq("id", endpointId)
      .maybeSingle();

    if (endpointError) {
      return errorResponse("Unable to verify the webhook endpoint.", 500);
    }

    if (!endpoint) return errorResponse("Webhook endpoint not found.", 404);

    await authorize(user.id, endpoint.institution_id, READ_PERMISSION);

    const { data, error } = await admin
      .from("integration_webhook_deliveries")
      .select(
        "id,webhook_endpoint_id,event_type,event_id,attempt_number,status,response_status_code,error_message,scheduled_at,delivered_at,created_at,updated_at",
      )
      .eq("webhook_endpoint_id", endpointId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) return errorResponse("Unable to load webhook deliveries.", 500);
    return response(data ?? []);
  }

  if (route === `POST ${BASE}/webhook-deliveries/retry`) {
    const body = await readRecord(req);

    if (!body) {
      return errorResponse("A valid JSON request body is required.", 400);
    }

    const deliveryId = body.delivery_id;

    if (!validUuid(deliveryId)) {
      return errorResponse("A valid delivery_id is required.", 400);
    }

    const { data: delivery, error: deliveryError } = await admin
      .from("integration_webhook_deliveries")
      .select(
        "id,webhook_endpoint_id,status,attempt_number",
      )
      .eq("id", deliveryId)
      .maybeSingle();

    if (deliveryError) {
      return errorResponse("Unable to load webhook delivery.", 500);
    }

    if (!delivery) return errorResponse("Webhook delivery not found.", 404);

    const { data: endpoint, error: endpointError } = await admin
      .from("integration_webhook_endpoints")
      .select("id,institution_id,status,retry_enabled,max_retries")
      .eq("id", delivery.webhook_endpoint_id)
      .maybeSingle();

    if (endpointError) {
      return errorResponse("Unable to verify webhook endpoint.", 500);
    }

    if (!endpoint) return errorResponse("Webhook endpoint not found.", 404);

    await authorize(user.id, endpoint.institution_id, MANAGE_PERMISSION);

    if (endpoint.status !== "active" || !endpoint.retry_enabled) {
      return errorResponse(
        "This webhook endpoint is inactive or retries are disabled.",
        409,
      );
    }

    if (delivery.status !== "failed") {
      return errorResponse(
        "Only failed deliveries can be retried.",
        409,
      );
    }

    if (delivery.attempt_number >= endpoint.max_retries + 1) {
      return errorResponse("The webhook retry limit has been reached.", 409);
    }

    const { data, error } = await admin
      .from("integration_webhook_deliveries")
      .update({
        status: "pending",
        scheduled_at: new Date().toISOString(),
        attempt_number: delivery.attempt_number + 1,
        error_message: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", deliveryId)
      .eq("status", "failed")
      .select("id,status,attempt_number,scheduled_at")
      .maybeSingle();

    if (error) return errorResponse("Unable to queue webhook retry.", 500);

    if (!data) {
      return errorResponse(
        "The delivery changed before it could be queued. Refresh and try again.",
        409,
      );
    }

    return response({
      message: "Retry queued. A delivery worker must process it.",
      delivery: data,
    });
  }

  // ---------------------------------------------------------
  // SYNCHRONIZATION JOBS
  // ---------------------------------------------------------

  if (route === `GET ${BASE}/sync-jobs`) {
    const institutionId = url.searchParams.get("institution_id");

    if (!validUuid(institutionId)) {
      return errorResponse("A valid institution_id is required.", 400);
    }

    await authorize(user.id, institutionId, READ_PERMISSION);

    const { data, error } = await admin
      .from("integration_sync_jobs")
      .select(
        "id,institution_id,institution_integration_id,direction,resource_type,status,records_processed,records_created,records_updated,records_failed,error_message,started_at,completed_at,created_at,updated_at",
      )
      .eq("institution_id", institutionId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) return errorResponse("Unable to load synchronization jobs.", 500);
    return response(data ?? []);
  }

  if (route === `POST ${BASE}/sync-jobs`) {
    const body = (await readRecord(req)) ?? {};
    const institutionId = body.institution_id;
    const integrationId = body.institution_integration_id;
    const direction = body.direction;
    const resourceType = body.resource_type;

    if (!validUuid(institutionId) || !validUuid(integrationId)) {
      return errorResponse(
        "Valid institution_id and institution_integration_id are required.",
        400,
      );
    }

    if (!["inbound", "outbound", "bidirectional"].includes(String(direction))) {
      return errorResponse(
        "direction must be inbound, outbound, or bidirectional.",
        400,
      );
    }

    if (
      typeof resourceType !== "string" ||
      !resourceType.trim() ||
      resourceType.length > 100
    ) {
      return errorResponse("A valid resource_type is required.", 400);
    }

    const { data: integration, error: integrationError } = await admin
      .from("institution_integrations")
      .select("id,institution_id,status")
      .eq("id", integrationId)
      .eq("institution_id", institutionId)
      .maybeSingle();

    if (integrationError) {
      return errorResponse("Unable to verify institution integration.", 500);
    }

    if (!integration) {
      return errorResponse(
        "The integration does not belong to this institution.",
        404,
      );
    }

    if (integration.status !== "active") {
      return errorResponse("The integration is not active.", 409);
    }

    await authorize(user.id, institutionId, MANAGE_PERMISSION);

    const { data: job, error: jobError } = await admin
      .from("integration_sync_jobs")
      .insert({
        institution_id: institutionId,
        institution_integration_id: integrationId,
        direction,
        resource_type: resourceType.trim(),
        status: "queued",
      })
      .select("*")
      .single();

    if (jobError) return errorResponse("Unable to create synchronization job.", 500);

    const { error: queueError } = await admin
      .from("background_jobs")
      .insert({
        job_name: "integration.sync",
        queue_name: "integration",
        payload: {
          sync_job_id: job.id,
          institution_integration_id: integrationId,
          direction,
          resource_type: resourceType.trim(),
        },
        institution_id: institutionId,
        status: "queued",
      });

    if (queueError) {
      await admin
        .from("integration_sync_jobs")
        .delete()
        .eq("id", job.id)
        .eq("status", "queued");

      return errorResponse(
        "The synchronization job could not be queued. No job was accepted.",
        500,
      );
    }

    return response({
      message: "Synchronization job queued for background processing.",
      job,
    }, 201);
  }

  // ---------------------------------------------------------
  // SYNCHRONIZATION RECORDS
  // ---------------------------------------------------------

  if (route === `GET ${BASE}/sync-records`) {
    const syncJobId = url.searchParams.get("sync_job_id");

    if (!validUuid(syncJobId)) {
      return errorResponse("A valid sync_job_id is required.", 400);
    }

    const { data: job, error: jobError } = await admin
      .from("integration_sync_jobs")
      .select("id,institution_id")
      .eq("id", syncJobId)
      .maybeSingle();

    if (jobError) return errorResponse("Unable to verify synchronization job.", 500);
    if (!job) return errorResponse("Synchronization job not found.", 404);

    await authorize(user.id, job.institution_id, READ_PERMISSION);

    const { data, error } = await admin
      .from("integration_sync_records")
      .select(
        "id,sync_job_id,resource_type,local_record_id,external_record_id,operation,status,error_message,metadata,created_at,updated_at",
      )
      .eq("sync_job_id", syncJobId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) return errorResponse("Unable to load synchronization records.", 500);
    return response(data ?? []);
  }

  // ---------------------------------------------------------
  // FIELD MAPPINGS
  // ---------------------------------------------------------

  if (route === `GET ${BASE}/mappings`) {
    const integrationId = url.searchParams.get("institution_integration_id");

    if (!validUuid(integrationId)) {
      return errorResponse(
        "A valid institution_integration_id is required.",
        400,
      );
    }

    const { data: integration, error: integrationError } = await admin
      .from("institution_integrations")
      .select("id,institution_id")
      .eq("id", integrationId)
      .maybeSingle();

    if (integrationError) return errorResponse("Unable to verify integration.", 500);
    if (!integration) return errorResponse("Integration not found.", 404);

    await authorize(user.id, integration.institution_id, READ_PERMISSION);

    const { data, error } = await admin
      .from("integration_mappings")
      .select(
        "id,institution_integration_id,resource_type,local_field,external_field,transformation_type,transformation_config,is_required,is_active,created_at,updated_at",
      )
      .eq("institution_integration_id", integrationId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) return errorResponse("Unable to load field mappings.", 500);
    return response(data ?? []);
  }

  if (route === `POST ${BASE}/mappings`) {
    const body = (await readRecord(req)) ?? {};
    const integrationId = body.institution_integration_id;
    const resourceType = body.resource_type;
    const localField = body.local_field;
    const externalField = body.external_field;
    const transformationType = body.transformation_type ?? "direct";
    const transformationConfig = body.transformation_config ?? {};
    const isRequired = body.is_required ?? false;

    if (!validUuid(integrationId)) {
      return errorResponse(
        "A valid institution_integration_id is required.",
        400,
      );
    }

    for (
      const [fieldName, value] of [
        ["resource_type", resourceType],
        ["local_field", localField],
        ["external_field", externalField],
      ] as const
    ) {
      if (
        typeof value !== "string" ||
        !value.trim() ||
        value.length > 150
      ) {
        return errorResponse(`${fieldName} is required and must be valid.`, 400);
      }
    }

    if (
      typeof transformationType !== "string" ||
      !["direct", "static", "lookup", "custom"].includes(transformationType)
    ) {
      return errorResponse("Unsupported transformation_type.", 400);
    }

    if (
      !transformationConfig ||
      typeof transformationConfig !== "object" ||
      Array.isArray(transformationConfig)
    ) {
      return errorResponse("transformation_config must be an object.", 400);
    }

    if (typeof isRequired !== "boolean") {
      return errorResponse("is_required must be a boolean.", 400);
    }

    const { data: integration, error: integrationError } = await admin
      .from("institution_integrations")
      .select("id,institution_id")
      .eq("id", integrationId)
      .maybeSingle();

    if (integrationError) return errorResponse("Unable to verify integration.", 500);
    if (!integration) return errorResponse("Integration not found.", 404);

    await authorize(user.id, integration.institution_id, MANAGE_PERMISSION);

    const { data, error } = await admin
      .from("integration_mappings")
      .insert({
        institution_integration_id: integrationId,
        resource_type: (resourceType as string).trim(),
        local_field: (localField as string).trim(),
        external_field: (externalField as string).trim(),
        transformation_type: transformationType,
        transformation_config: transformationConfig,
        is_required: isRequired,
        is_active: true,
      })
      .select("*")
      .single();

    if (error) return errorResponse("Unable to create field mapping.", 500);
    return response(data, 201);
  }

  // ---------------------------------------------------------
  // INTEGRATION EVENTS
  // ---------------------------------------------------------

  if (route === `GET ${BASE}/events`) {
    const institutionId = url.searchParams.get("institution_id");

    if (!validUuid(institutionId)) {
      return errorResponse("A valid institution_id is required.", 400);
    }

    await authorize(user.id, institutionId, READ_PERMISSION);

    const { data, error } = await admin
      .from("integration_events")
      .select(
        "id,institution_id,institution_integration_id,event_type,event_source,event_key,processed,processed_at,error_message,created_at",
      )
      .eq("institution_id", institutionId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) return errorResponse("Unable to load integration events.", 500);
    return response(data ?? []);
  }

  if (route === `POST ${BASE}/events`) {
    const body = (await readRecord(req)) ?? {};
    const institutionId = body.institution_id;
    const integrationId = body.institution_integration_id ?? null;
    const eventType = body.event_type;
    const eventSource = body.event_source ?? null;
    const eventKey = body.event_key ?? null;
    const payload = body.payload ?? {};

    if (!validUuid(institutionId)) {
      return errorResponse("A valid institution_id is required.", 400);
    }

    if (
      typeof eventType !== "string" ||
      !eventType.trim() ||
      eventType.length > 150
    ) {
      return errorResponse("A valid event_type is required.", 400);
    }

    if (integrationId !== null && !validUuid(integrationId)) {
      return errorResponse(
        "institution_integration_id must be a valid UUID when provided.",
        400,
      );
    }

    if (
      eventSource !== null &&
      (typeof eventSource !== "string" || eventSource.length > 150)
    ) {
      return errorResponse("event_source is invalid.", 400);
    }

    if (
      eventKey !== null &&
      (typeof eventKey !== "string" || !eventKey.trim() || eventKey.length > 255)
    ) {
      return errorResponse("event_key is invalid.", 400);
    }

    if (
      !payload ||
      typeof payload !== "object" ||
      Array.isArray(payload)
    ) {
      return errorResponse("payload must be a JSON object.", 400);
    }

    await authorize(user.id, institutionId, MANAGE_PERMISSION);

    if (integrationId) {
      const { data: integration, error: integrationError } = await admin
        .from("institution_integrations")
        .select("id")
        .eq("id", integrationId)
        .eq("institution_id", institutionId)
        .maybeSingle();

      if (integrationError) {
        return errorResponse("Unable to verify institution integration.", 500);
      }

      if (!integration) {
        return errorResponse(
          "The integration does not belong to this institution.",
          400,
        );
      }
    }

    if (eventKey) {
      const { data: existing, error: existingError } = await admin
        .from("integration_events")
        .select("id,institution_id,event_type,event_key,processed,created_at")
        .eq("institution_id", institutionId)
        .eq("event_type", eventType.trim())
        .eq("event_key", eventKey)
        .maybeSingle();

      if (existingError) {
        return errorResponse("Unable to check event idempotency.", 500);
      }

      if (existing) {
        return response({ duplicate: true, event: existing });
      }
    }

    const { data, error } = await admin
      .from("integration_events")
      .insert({
        institution_id: institutionId,
        institution_integration_id: integrationId,
        event_type: eventType.trim(),
        event_source: eventSource,
        event_key: eventKey,
        payload,
        processed: false,
      })
      .select(
        "id,institution_id,institution_integration_id,event_type,event_source,event_key,processed,created_at",
      )
      .single();

    if (error) return errorResponse("Unable to record integration event.", 500);

    return response({
      message: "Event recorded for processing.",
      event: data,
    }, 201);
  }

  // ---------------------------------------------------------
  // INTEGRATION API LOGS
  // ---------------------------------------------------------

  if (route === `GET ${BASE}/logs`) {
    const institutionId = url.searchParams.get("institution_id");

    if (!validUuid(institutionId)) {
      return errorResponse("A valid institution_id is required.", 400);
    }

    await authorize(user.id, institutionId, READ_PERMISSION);

    const { data, error } = await admin
      .from("integration_api_logs")
      .select(
        "id,institution_id,institution_integration_id,endpoint_id,direction,http_method,status,status_code,latency_ms,request_id,error_code,error_message,metadata,created_at",
      )
      .eq("institution_id", institutionId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) return errorResponse("Unable to load integration API logs.", 500);
    return response(data ?? []);
  }

  // ---------------------------------------------------------
  // CONNECTION ITEM OPERATIONS
  // ---------------------------------------------------------

  if (!connectionRoute) {
    return null;
  }

  const connectionId = connectionRoute[1];
  const action = connectionRoute[2];

  const { data: connection, error: lookupError } = await admin
    .from("integration_connections")
    .select(`
      id,
      institution_integration_id,
      connection_type,
      external_connection_id,
      access_scopes,
      status,
      expires_at,
      last_used_at,
      institution_integrations!inner(
        id,
        institution_id,
        integration_definition_id,
        name,
        status
      )
    `)
    .eq("id", connectionId)
    .maybeSingle();

  if (lookupError) {
    console.error("Connection lookup failed:", lookupError.code);
    return errorResponse("Unable to locate the connection.", 500);
  }

  if (!connection) {
    return errorResponse("Connection not found.", 404);
  }

  const parentValue = connection.institution_integrations;
  const parent = Array.isArray(parentValue)
    ? parentValue[0]
    : parentValue;

  if (!parent || !validUuid(parent.institution_id)) {
    return errorResponse("Connection parent is invalid.", 500);
  }

  const institutionId = parent.institution_id;

  if (method === "PATCH" && !action) {
    await authorize(user.id, institutionId, MANAGE_PERMISSION);

    const body: unknown = await req.json().catch(() => null);

    if (!record(body)) {
      throw badRequest("A valid JSON request body is required.");
    }

    const allowedFields = [
      "connection_type",
      "external_connection_id",
      "access_scopes",
    ];

    if (Object.keys(body).some((key) => !allowedFields.includes(key))) {
      throw badRequest("Unsupported connection field.");
    }

    const updates: Record<string, unknown> = {};

    if ("connection_type" in body) {
      if (
        typeof body.connection_type !== "string" ||
        !["api", "oauth2", "webhook", "database", "other"].includes(
          body.connection_type,
        )
      ) {
        throw badRequest("connection_type is not supported.");
      }

      updates.connection_type = body.connection_type;
    }

    if ("external_connection_id" in body) {
      if (
        body.external_connection_id !== null &&
        (
          typeof body.external_connection_id !== "string" ||
          body.external_connection_id.length > 255
        )
      ) {
        throw badRequest(
          "external_connection_id must be at most 255 characters or null.",
        );
      }

      updates.external_connection_id = body.external_connection_id;
    }

    if ("access_scopes" in body) {
      if (
        !Array.isArray(body.access_scopes) ||
        !body.access_scopes.every(
          (scope) =>
            typeof scope === "string" && scope.length <= 150,
        )
      ) {
        throw badRequest(
          "access_scopes must be an array of strings.",
        );
      }

      updates.access_scopes = body.access_scopes;
    }

    if (Object.keys(updates).length === 0) {
      throw badRequest("Provide at least one supported field to update.");
    }

    const { data, error } = await admin
      .from("integration_connections")
      .update(updates)
      .eq("id", connectionId)
      .eq(
        "institution_integration_id",
        connection.institution_integration_id,
      )
      .select(
        "id,institution_integration_id,connection_type,external_connection_id,access_scopes,status,expires_at,last_used_at,created_at,updated_at",
      )
      .maybeSingle();

    if (error) {
      console.error("Connection update failed:", error.code);
      return errorResponse("Unable to update the connection.", 400);
    }

    if (!data) {
      return errorResponse("Connection not found.", 404);
    }

    return jsonResponse({
      success: true,
      data,
    });
  }

  if (method === "POST" && action === "disconnect") {
    await authorize(user.id, institutionId, MANAGE_PERMISSION);

    const { data, error } = await admin
      .from("integration_connections")
      .update({
        status: "inactive",
      })
      .eq("id", connectionId)
      .select(
        "id,institution_integration_id,connection_type,status,updated_at",
      )
      .maybeSingle();

    if (error) {
      console.error("Connection disconnect failed:", error.code);
      return errorResponse("Unable to disconnect this connection.", 400);
    }

    if (!data) {
      return errorResponse("Connection not found.", 404);
    }

    return jsonResponse({
      success: true,
      message: "Connection disconnected.",
      data,
    });
  }

  if (method === "POST" && action === "test") {
    await authorize(user.id, institutionId, READ_PERMISSION);

    const { data: definition, error } = await admin
      .from("integration_definitions")
      .select("id,is_active")
      .eq("id", parent.integration_definition_id)
      .maybeSingle();

    if (error) {
      console.error("Connection readiness check failed:", error.code);
      return errorResponse(
        "Unable to check connection readiness.",
        500,
      );
    }

    const ready =
      definition?.is_active === true &&
      connection.status !== "inactive" &&
      connection.status !== "revoked";

    return jsonResponse({
      success: true,
      data: {
        connection_id: connection.id,
        status: connection.status,
        configuration_check: ready ? "passed" : "failed",
        provider_definition_available: definition?.is_active === true,
        external_connectivity_tested: false,
        checked_at: new Date().toISOString(),
      },
    });
  }

  return null;
}