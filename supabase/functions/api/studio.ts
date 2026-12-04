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
    "POST /api/v1/studio/packages",
    "GET /api/v1/studio/connections",
    "POST /api/v1/studio/connections",
    "POST /api/v1/studio/connections/disconnect",
    "POST /api/v1/studio/invitations/email",
  ]);

  if (!supportedRoutes.has(routeKey)) {
    return null;
  }


 // Create a Studio offering package through the existing secured RPC.
  if (routeKey === "POST /api/v1/studio/packages") {
    const body = await readJsonBody(req);

    const offeringId = body.offering_id;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const pricingModel = typeof body.pricing_model === "string"
      ? body.pricing_model.trim().toLowerCase()
      : "free";
    const priceAmount = body.price_amount ?? 0;
    const currency = typeof body.currency === "string"
      ? body.currency.trim().toUpperCase()
      : "NGN";
    const billingInterval = body.billing_interval ?? null;
    const accessDurationDays = body.access_duration_days ?? null;
    const description = body.description ?? null;

    if (!validateStudioId(offeringId)) {
      throw badRequest("A valid offering_id is required.");
    }

    if (!name || name.length > 150) {
      throw badRequest("Package name must contain 1–150 characters.");
    }

    if (!["free", "one_time", "subscription"].includes(pricingModel)) {
      throw badRequest("Invalid pricing_model.");
    }

    if (
      typeof priceAmount !== "number" ||
      !Number.isFinite(priceAmount) ||
      priceAmount < 0
    ) {
      throw badRequest("price_amount must be a non-negative number.");
    }

    if (!/^[A-Z]{3}$/.test(currency)) {
      throw badRequest("currency must be a three-letter currency code.");
    }

    if (
      billingInterval !== null &&
      (
        typeof billingInterval !== "string" ||
        !["weekly", "monthly", "quarterly", "yearly"].includes(
          billingInterval,
        )
      )
    ) {
      throw badRequest("Invalid billing_interval.");
    }

    if (
      accessDurationDays !== null &&
      (
        !Number.isInteger(accessDurationDays) ||
        Number(accessDurationDays) <= 0
      )
    ) {
      throw badRequest("access_duration_days must be a positive integer or null.");
    }

    if (
      description !== null &&
      typeof description !== "string"
    ) {
      throw badRequest("description must be a string or null.");
    }

    const supabase = getUserClient(req);
 const { data, error } = await supabase.rpc(
      "studio_create_offering_package",
      {
        p_offering_id: offeringId,
        p_name: name,
        p_pricing_model: pricingModel,
        p_price_amount: priceAmount,
        p_currency: currency,
        p_billing_interval: billingInterval,
        p_access_duration_days: accessDurationDays,
        p_description: description,
      },
    );

    if (error) {
      console.error("Studio package creation failed:", error.message);
      throw new Error(
        "Unable to create the package. Verify offering access and pricing details.",
      );
    }

    return jsonResponse({
      success: true,
      message: "Studio offering package created successfully.",
      data: {
        package_id: data,
        offering_id: offeringId,
        name,
        pricing_model: pricingModel,
        price_amount: priceAmount,
        currency,
      },
      timestamp: new Date().toISOString(),
    });
  }


  // Create a Studio invitation and send it through Resend.
  if (routeKey === "POST /api/v1/studio/invitations/email") {
    const body = await readJsonBody(req);
    const studioId = body.studio_id;
    const email = typeof body.email === "string"
      ? body.email.trim().toLowerCase()
      : "";
    const role = typeof body.role === "string"
      ? body.role.trim().toLowerCase()
      : "learner";
    const expiry = body.expires_in_days ?? 7;

    if (!validateStudioId(studioId)) {
      throw badRequest("A valid studio_id is required.");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw badRequest("A valid invitation email address is required.");
    }
    if (!["manager", "instructor", "learner", "admin"].includes(role)) {
      throw badRequest("Invalid invitation role.");
    }
    if (!Number.isInteger(expiry) || Number(expiry) < 1 || Number(expiry) > 30) {
      throw badRequest("Invitation expiry must be between 1 and 30 days.");
    }
      const supabase = getUserClient(req);
    const { data, error } = await supabase.rpc(
      "studio_create_invitation_with_token",
      {
        p_studio_id: studioId,
        p_email: email,
        p_role: role,
        p_offering_id: null,
        p_expires_in_days: expiry,
      },
    );

    if (error) {
      console.error("Studio invitation creation failed:", error.message);
      throw new Error("Unable to create the Studio invitation.");
    }

    const invitation = Array.isArray(data) ? data[0] : data;
    if (
      !invitation ||
      typeof invitation.invitation_id !== "string" ||
      typeof invitation.invitation_token !== "string" ||
      !invitation.invitation_token
    ) {
      throw new Error("The invitation service did not return a valid token.");
    }

    const appBaseUrl = Deno.env.get("APP_BASE_URL");
    const brevoKey = Deno.env.get("BREVO_API_KEY");
    const fromEmail = Deno.env.get("BREVO_FROM_EMAIL");

    let invitationLink = "";
    try {
      if (!appBaseUrl) throw new Error("APP_BASE_URL is not configured.");
      const base = new URL(appBaseUrl);
      if (base.protocol !== "https:" && base.hostname !== "localhost") {
        throw new Error("APP_BASE_URL must use HTTPS.");
      }
      base.searchParams.set("studio_invitation", invitation.invitation_token);
      invitationLink = base.toString();
    } catch {
      return jsonResponse({
        success: true,
        email_sent: false,
        message: "Invitation created, but the acceptance URL is not configured.",
        invitation_id: invitation.invitation_id,
        invitation_token: invitation.invitation_token,
      });
    }

    if (!brevoKey || !fromEmail) {
      return jsonResponse({
        success: true,
        email_sent: false,
        message: "Invitation created, but email configuration is incomplete.",
        invitation_id: invitation.invitation_id,
        invitation_token: invitation.invitation_token,
        invitation_link: invitationLink,
      });
    }

    const emailResponse = await fetch("https://api.brevo.com/v3/smtp/email", {
method: "POST",
headers: {
"api-key": brevoKey,
"Content-Type": "application/json",
},
body: JSON.stringify({
sender: { email: fromEmail },
to: [{ email }],
subject: "You're invited to join an ACADENCE Studio workspace",
textContent: `You have been invited to join an ACADENCE Studio workspace as a ${role}.\n\nAccept your invitation here: ${invitationLink}\n\nIf you were not expecting this invitation, you can ignore this email.`,
htmlContent: `<p>You have been invited to join an ACADENCE Studio workspace as a <strong>${role}</strong>.</p><p><a href="${invitationLink}">Accept your invitation</a></p><p>If you were not expecting this invitation, you can ignore this email.</p>`,
}),
});
if (!emailResponse.ok) {
      const providerMessage = await emailResponse.text();
      console.error("Brevo email submission failed:", emailResponse.status, providerMessage.slice(0, 500));
      return jsonResponse({
        success: true,
        email_sent: false,
        message: "Invitation created, but Brevo could not accept the email. You can still share the invitation link.",
        invitation_id: invitation.invitation_id,
        invitation_token: invitation.invitation_token,
        invitation_link: invitationLink,
      });
    }

    return jsonResponse({
      success: true,
      email_sent: true,
      message: "Brevo accepted the invitation email for delivery.",
      invitation_id: invitation.invitation_id,
      invitation_token: invitation.invitation_token,
      invitation_link: invitationLink,
    });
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