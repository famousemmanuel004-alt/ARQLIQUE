import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { badRequest } from "../_shared/errors.ts";
import { jsonResponse } from "../_shared/response.ts";

interface StudioApiContext {
  req: Request;
  user: {
    id: string;
    email?: string;
  };
}

function getUserClient(req: Request) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const authorization = req.headers.get("Authorization");

  if (!supabaseUrl || !anonKey) {
    throw new Error("Supabase environment is not configured.");
  }

  if (!authorization?.startsWith("Bearer ")) {
    throw badRequest("A valid authorization token is required.");
  }

  return createClient(supabaseUrl, anonKey, {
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

function validateStudioId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

function validateProductCode(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[a-z][a-z0-9_]{0,49}$/.test(value)
  );
}

async function readJsonBody(
  req: Request,
): Promise<Record<string, unknown>> {
  let body: unknown;

  try {
    body = await req.json();
  } catch {
    throw badRequest("A valid JSON request body is required.");
  }

  if (
    body === null ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    throw badRequest("The request body must be a JSON object.");
  }

  return body as Record<string, unknown>;
}

/**
 * Handles ACADENCE Studio product connection routes.
 *
 * Returns null when the request does not match a Studio route.
 *
 * All database access uses the authenticated user's Supabase client.
 * Database RPC functions must independently enforce workspace permissions.
 */
export async function handleStudioRoute(
  context: StudioApiContext,
): Promise<Response | null> {
  const { req } = context;
  const url = new URL(req.url);

  // Support requests routed through the Supabase Edge Function URL.
  const path = url.pathname
    .replace(/^\/functions\/v1\/api/, "")
    .replace(/\/+$/, "") || "/";

  const routeKey = `${req.method.toUpperCase()} ${path}`;

  const supportedRoutes = new Set([
    "GET /api/v1/studio/connections",
    "POST /api/v1/studio/connections",
    "POST /api/v1/studio/connections/disconnect",
  ]);

  if (!supportedRoutes.has(routeKey)) {
    return null;
  }

  const supabase = getUserClient(req);

  // List product connections for a Studio workspace.
  if (routeKey === "GET /api/v1/studio/connections") {
    const studioId = url.searchParams.get("studio_id");

    if (!validateStudioId(studioId)) {
      throw badRequest(
        "A valid studio_id query parameter is required.",
      );
    }

    const { data, error } = await supabase
      .from("studio_product_connections")
      .select(
        [
          "id",
          "studio_id",
          "product_code",
          "connection_status",
          "connected_at",
          "disconnected_at",
          "configuration",
          "last_error",
          "created_at",
          "updated_at",
        ].join(","),
      )
      .eq("studio_id", studioId)
      .order("updated_at", { ascending: false });

    if (error) {
      console.error(
        "Studio connection listing failed:",
        error.message,
      );

      throw new Error(
        "Unable to retrieve Studio product connections.",
      );
    }

    return jsonResponse({
      success: true,
      data: data ?? [],
      count: data?.length ?? 0,
      timestamp: new Date().toISOString(),
    });
  }

  // Request a product connection.
  // The database RPC must enforce workspace authorization and leave
  // connectivity verification to trusted backend code.
  if (routeKey === "POST /api/v1/studio/connections") {
    const body = await readJsonBody(req);

    const studioId = body.studio_id;
    const productCode = body.product_code;
    const configuration = body.configuration ?? {};

    if (!validateStudioId(studioId)) {
      throw badRequest("A valid studio_id is required.");
    }

    if (!validateProductCode(productCode)) {
      throw badRequest("A valid product_code is required.");
    }

    if (
      configuration === null ||
      typeof configuration !== "object" ||
      Array.isArray(configuration)
    ) {
      throw badRequest(
        "configuration must be a JSON object.",
      );
    }

    const { data, error } = await supabase.rpc(
      "studio_connect_product",
      {
        p_studio_id: studioId,
        p_product_code: productCode,
        p_configuration: configuration,
      },
    );

    if (error) {
      console.error(
        "Studio product connection request failed:",
        error.message,
      );

      throw new Error(
        "Unable to create the Studio product connection. " +
          "Check the product code and your Studio permissions.",
      );
    }

    return jsonResponse({
      success: true,
      message:
        "Product connection requested. Connectivity verification is still required.",
      data: {
        connection_id: data,
        studio_id: studioId,
        product_code: productCode,
        connection_status: "pending",
      },
      timestamp: new Date().toISOString(),
    });
  }

  // Disconnect a product from a Studio workspace.
  const body = await readJsonBody(req);

  const studioId = body.studio_id;
  const productCode = body.product_code;

  if (!validateStudioId(studioId)) {
    throw badRequest("A valid studio_id is required.");
  }

  if (!validateProductCode(productCode)) {
    throw badRequest("A valid product_code is required.");
  }

  const { data, error } = await supabase.rpc(
    "studio_disconnect_product",
    {
      p_studio_id: studioId,
      p_product_code: productCode,
    },
  );

  if (error) {
    console.error(
      "Studio product disconnection failed:",
      error.message,
    );

    throw new Error(
      "Unable to disconnect the Studio product. " +
        "Check your Studio permissions and product connection.",
    );
  }

  return jsonResponse({
    success: true,
    message: "Studio product disconnection processed.",
    data: {
      studio_id: studioId,
      product_code: productCode,
      result: data,
    },
    timestamp: new Date().toISOString(),
  });
}