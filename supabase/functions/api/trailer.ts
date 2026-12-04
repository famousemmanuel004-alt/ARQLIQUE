import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import type { ApiContext } from "./router.ts";
import {
  handleTrailerDeliveryRoute,
} from "./trailer-delivery.ts";

// ==========================================================
// ARQLIQUE TRAILER API
// Universal Communication & Notification Infrastructure
// ==========================================================

type JsonObject = Record<string, unknown>;

type WorkspaceAccess = {
  id: string;
  owner_user_id: string;
  role: string;
  isOwner: boolean;
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";

const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

function getAdminClient() {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      "TRAILER server configuration is incomplete.",
    );
  }

  return createClient(
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );
}

function respond(
  data: JsonObject,
  status = 200,
): Response {
  return new Response(
    JSON.stringify(data),
    {
      status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    },
  );
}

function success(
  data: unknown,
  status = 200,
): Response {
  return respond({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  }, status);
}

function failure(
  message: string,
  status = 400,
): Response {
  return respond({
    success: false,
    error: message,
    timestamp: new Date().toISOString(),
  }, status);
}

async function readBody(
  req: Request,
): Promise<JsonObject> {
  try {
    const body = await req.json();

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      throw new Error("Invalid request body.");
    }

    return body as JsonObject;
  } catch {
    throw new Error("A valid JSON request body is required.");
  }
}

function requiredString(
  value: unknown,
  field: string,
): string {
  if (
    typeof value !== "string" ||
    value.trim().length === 0
  ) {
    throw new Error(`${field} is required.`);
  }

  return value.trim();
}

function optionalString(
  value: unknown,
): string | null {
  if (
    typeof value !== "string" ||
    value.trim().length === 0
  ) {
    return null;
  }

  return value.trim();
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

// ==========================================================
// WORKSPACE AUTHORIZATION
// ==========================================================

async function requireWorkspaceAccess(
  workspaceId: string,
  userId: string,
): Promise<WorkspaceAccess> {
  if (!isUuid(workspaceId)) {
    throw new Error("Invalid workspace ID.");
  }

  const supabase = getAdminClient();

  const { data: workspace, error: workspaceError } =
    await supabase
      .from("product_workspaces")
      .select("id, owner_user_id")
      .eq("id", workspaceId)
      .maybeSingle();

  if (workspaceError) {
    throw new Error("Unable to verify workspace access.");
  }

  if (!workspace) {
    throw new Error("Workspace not found.");
  }

  if (workspace.owner_user_id === userId) {
    return {
      id: workspace.id,
      owner_user_id: workspace.owner_user_id,
      role: "owner",
      isOwner: true,
    };
  }

  const { data: membership, error: membershipError } =
    await supabase
      .from("product_workspace_members")
      .select("role, status")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .eq("status", "active")
      .maybeSingle();

  if (membershipError || !membership) {
    throw new Error("You do not have access to this workspace.");
  }

  return {
    id: workspace.id,
    owner_user_id: workspace.owner_user_id,
    role: membership.role,
    isOwner: false,
  };
}

function requireWorkspaceAdministrator(
  access: WorkspaceAccess,
): void {
  const role = access.role.toLowerCase();

  const allowedRoles = [
    "owner",
    "admin",
    "administrator",
    "institution_admin",
    "workspace_admin",
  ];

  if (
    !access.isOwner &&
    !allowedRoles.includes(role)
  ) {
    throw new Error(
      "Workspace administrator permission is required.",
    );
  }
}

// ==========================================================
// PATH NORMALIZATION
// ==========================================================

function getTrailerPath(
  pathname: string,
): string | null {
  const normalized = pathname
    .replace(/^\/functions\/v1\/api/, "")
    .replace(/\/+$/, "") || "/";

  if (
    normalized === "/api/v1/trailer" ||
    normalized.startsWith("/api/v1/trailer/")
  ) {
    return normalized.replace(
      "/api/v1/trailer",
      "",
    ) || "/";
  }

  return null;
}

// ==========================================================
// HEALTH
// ==========================================================

async function handleHealth(): Promise<Response> {
  return success({
    service: "ARQLIQUE TRAILER",
    version: "v1",
    status: "healthy",
    capabilities: {
      notifications: true,
      templates: true,
      email_connections: true,
      channel_preferences: true,
      usage_metering: true,
      email_delivery: false,
      device_sms: "manual_composer",
      device_whatsapp: "manual_composer",
    },
  });
}

// ==========================================================
// NOTIFICATIONS
// ==========================================================

async function handleNotifications(
  context: ApiContext,
  supabase: ReturnType<typeof getAdminClient>,
  method: string,
  url: URL,
  notificationId?: string,
): Promise<Response> {
  const workspaceId =
    url.searchParams.get("workspace_id");

  if (!workspaceId) {
    return failure("workspace_id is required.");
  }

  await requireWorkspaceAccess(
    workspaceId,
    context.user.id,
  );

  if (method === "GET" && notificationId) {
    if (!isUuid(notificationId)) {
      return failure("Invalid notification ID.");
    }

    const { data, error } = await supabase
      .from("trailer_notifications")
      .select("*")
      .eq("id", notificationId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();

    if (error) {
      return failure("Unable to retrieve notification.", 500);
    }

    if (!data) {
      return failure("Notification not found.", 404);
    }

    return success(data);
  }

  if (method === "GET") {
    const limit = Math.min(
      Math.max(
        Number(url.searchParams.get("limit") ?? 50),
        1,
      ),
      100,
    );

    const status = url.searchParams.get("status");

    let query = supabase
      .from("trailer_notifications")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (status) {
      query = query.eq("status", status);
    }

    const { data, error } = await query;

    if (error) {
      return failure("Unable to retrieve notifications.", 500);
    }

    return success(data ?? []);
  }

  if (method === "POST" && !notificationId) {
    const body = await readBody(context.req);

    const sourceProduct = requiredString(
      body.source_product,
      "source_product",
    );

    const channel = requiredString(
      body.channel,
      "channel",
    );

    const message = requiredString(
      body.message,
      "message",
    );

    const validChannels = [
      "in_app",
      "email",
      "sms",
      "whatsapp",
    ];

    if (!validChannels.includes(channel)) {
      return failure("Unsupported notification channel.");
    }

    const recipientUserId =
      optionalString(body.recipient_user_id);

    const recipientEmail =
      optionalString(body.recipient_email);

    const recipientPhone =
      optionalString(body.recipient_phone);

    if (
      !recipientUserId &&
      !recipientEmail &&
      !recipientPhone
    ) {
      return failure("At least one recipient is required.");
    }

    if (
      recipientEmail &&
      !isValidEmail(recipientEmail)
    ) {
      return failure("Recipient email is invalid.");
    }

    const idempotencyKey =
      optionalString(body.idempotency_key);

    const record = {
      workspace_id: workspaceId,
      institution_id: optionalString(body.institution_id),
      source_product: sourceProduct,
      source_reference: optionalString(body.source_reference),
      recipient_user_id: recipientUserId,
      recipient_name: optionalString(body.recipient_name),
      recipient_email: recipientEmail,
      recipient_phone: recipientPhone,
      channel,
      template_id: optionalString(body.template_id),
      subject: optionalString(body.subject),
      message,
      priority: body.priority ?? "normal",
      status: "queued",
      scheduled_for: optionalString(body.scheduled_for),
      metadata:
        body.metadata &&
        typeof body.metadata === "object" &&
        !Array.isArray(body.metadata)
          ? body.metadata
          : {},
      idempotency_key: idempotencyKey,
      created_by: context.user.id,
      updated_by: context.user.id,
    };

    const { data, error } = await supabase
      .from("trailer_notifications")
      .insert(record)
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        return failure(
          "A notification with this idempotency key already exists.",
          409,
        );
      }

      return failure(
        "Unable to create notification.",
        500,
      );
    }

    await supabase
      .from("trailer_usage_events")
      .insert({
        workspace_id: workspaceId,
        notification_id: data.id,
        product: sourceProduct,
        channel,
        event_type: "notification_created",
        quantity: 1,
      });

    return success(data, 201);
  }

  if (
    method === "PATCH" &&
    notificationId
  ) {
    if (!isUuid(notificationId)) {
      return failure("Invalid notification ID.");
    }

    const body = await readBody(context.req);

    const updates: JsonObject = {
      updated_by: context.user.id,
      updated_at: new Date().toISOString(),
    };

    if (typeof body.status === "string") {
      const allowedStatuses = [
        "draft",
        "queued",
        "cancelled",
      ];

      if (!allowedStatuses.includes(body.status)) {
        return failure(
          "This endpoint only permits draft, queued or cancelled status updates.",
        );
      }

      updates.status = body.status;
    }

    const { data, error } = await supabase
      .from("trailer_notifications")
      .update(updates)
      .eq("id", notificationId)
      .eq("workspace_id", workspaceId)
      .select("*")
      .maybeSingle();

    if (error) {
      return failure("Unable to update notification.", 500);
    }

    if (!data) {
      return failure("Notification not found.", 404);
    }

    return success(data);
  }

  return failure("Method not allowed.", 405);
}

// ==========================================================
// TEMPLATES
// ==========================================================

async function handleTemplates(
  context: ApiContext,
  supabase: ReturnType<typeof getAdminClient>,
  method: string,
  url: URL,
): Promise<Response> {
  const workspaceId =
    url.searchParams.get("workspace_id");

  if (!workspaceId) {
    return failure("workspace_id is required.");
  }

  const access = await requireWorkspaceAccess(
    workspaceId,
    context.user.id,
  );

  if (method === "GET") {
    const { data, error } = await supabase
      .from("trailer_templates")
      .select("*")
      .or(`workspace_id.eq.${workspaceId},is_system.eq.true`)
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (error) {
      return failure("Unable to retrieve templates.", 500);
    }

    return success(data ?? []);
  }

  if (method === "POST") {
    requireWorkspaceAdministrator(access);

    const body = await readBody(context.req);

    const channel = requiredString(
      body.channel,
      "channel",
    );

    if (
      !["in_app", "email", "sms", "whatsapp"].includes(channel)
    ) {
      return failure("Unsupported template channel.");
    }

    const { data, error } = await supabase
      .from("trailer_templates")
      .insert({
        workspace_id: workspaceId,
        product: requiredString(
          body.product ?? "arqlique",
          "product",
        ),
        template_key: requiredString(
          body.template_key,
          "template_key",
        ),
        name: requiredString(body.name, "name"),
        description: optionalString(body.description),
        channel,
        subject: optionalString(body.subject),
        content: requiredString(body.content, "content"),
        variables: Array.isArray(body.variables)
          ? body.variables
          : [],
        is_system: false,
        is_active: true,
        created_by: context.user.id,
      })
      .select("*")
      .single();

    if (error) {
      return failure("Unable to create template.", 500);
    }

    return success(data, 201);
  }

  return failure("Method not allowed.", 405);
}

// ==========================================================
// EMAIL CONNECTIONS
// ==========================================================

async function handleEmailConnections(
  context: ApiContext,
  supabase: ReturnType<typeof getAdminClient>,
  method: string,
  url: URL,
): Promise<Response> {
  const workspaceId =
    url.searchParams.get("workspace_id");

  if (!workspaceId) {
    return failure("workspace_id is required.");
  }

  const access = await requireWorkspaceAccess(
    workspaceId,
    context.user.id,
  );

  requireWorkspaceAdministrator(access);

  if (method === "GET") {
    const { data, error } = await supabase
      .from("trailer_email_connections")
      .select(
        "id, workspace_id, provider_id, connection_name, provider_type, sender_name, sender_email, host, port, encryption, configuration, status, verified_at, last_success_at, last_error_at, last_error_message, created_at, updated_at",
      )
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false });

    if (error) {
      return failure(
        "Unable to retrieve email connections.",
        500,
      );
    }

    return success(data ?? []);
  }

  if (method === "POST") {
    const body = await readBody(context.req);

    const providerType = requiredString(
      body.provider_type ?? "api",
      "provider_type",
    );

    if (!["smtp", "api"].includes(providerType)) {
      return failure("Unsupported email provider type.");
    }

    const senderEmail = requiredString(
      body.sender_email,
      "sender_email",
    );

    if (!isValidEmail(senderEmail)) {
      return failure("A valid sender email is required.");
    }

    const host = optionalString(body.host);
    const port =
      body.port === undefined || body.port === null
        ? null
        : Number(body.port);

    if (
      providerType === "smtp" &&
      (
        !host ||
        !Number.isInteger(port) ||
        port! < 1 ||
        port! > 65535
      )
    ) {
      return failure(
        "SMTP connections require a valid host and port.",
      );
    }

    const { data, error } = await supabase
      .from("trailer_email_connections")
      .insert({
        workspace_id: workspaceId,
        provider_id: optionalString(body.provider_id),
        connection_name: requiredString(
          body.connection_name,
          "connection_name",
        ),
        provider_type: providerType,
        sender_name: requiredString(
          body.sender_name,
          "sender_name",
        ),
        sender_email: senderEmail,
        host,
        port,
        encryption: optionalString(body.encryption),
        credential_reference: null,
        configuration: {},
        status: "pending",
        created_by: context.user.id,
        updated_by: context.user.id,
      })
      .select(
        "id, workspace_id, connection_name, provider_type, sender_name, sender_email, host, port, encryption, status, created_at",
      )
      .single();

    if (error) {
      return failure(
        "Unable to create email connection.",
        500,
      );
    }

    return success(data, 201);
  }

  return failure("Method not allowed.", 405);
}

// ==========================================================
// CHANNEL PREFERENCES
// ==========================================================

async function handlePreferences(
  context: ApiContext,
  supabase: ReturnType<typeof getAdminClient>,
  method: string,
  url: URL,
): Promise<Response> {
  const workspaceId =
    url.searchParams.get("workspace_id");

  if (!workspaceId) {
    return failure("workspace_id is required.");
  }

  await requireWorkspaceAccess(
    workspaceId,
    context.user.id,
  );

  if (method === "GET") {
    const { data, error } = await supabase
      .from("trailer_channel_preferences")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false });

    if (error) {
      return failure(
        "Unable to retrieve channel preferences.",
        500,
      );
    }

    return success(data ?? []);
  }

  if (method === "POST") {
    const body = await readBody(context.req);

    const channel = requiredString(
      body.channel,
      "channel",
    );

    if (
      !["in_app", "email", "sms", "whatsapp"].includes(channel)
    ) {
      return failure("Unsupported preference channel.");
    }

    const recipientUserId =
      optionalString(body.recipient_user_id);

    const recipientEmail =
      optionalString(body.recipient_email);

    const recipientPhone =
      optionalString(body.recipient_phone);

    if (
      !recipientUserId &&
      !recipientEmail &&
      !recipientPhone
    ) {
      return failure("A recipient is required.");
    }

    if (
      recipientEmail &&
      !isValidEmail(recipientEmail)
    ) {
      return failure("Invalid recipient email.");
    }

    const consentStatus =
      body.consent_status ?? "unknown";

    if (
      !["unknown", "granted", "withdrawn"].includes(
        String(consentStatus),
      )
    ) {
      return failure("Invalid consent status.");
    }

    const { data, error } = await supabase
      .from("trailer_channel_preferences")
      .insert({
        workspace_id: workspaceId,
        recipient_user_id: recipientUserId,
        recipient_email: recipientEmail,
        recipient_phone: recipientPhone,
        channel,
        is_enabled: body.is_enabled !== false,
        consent_status: consentStatus,
        consent_updated_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (error) {
      return failure(
        "Unable to save channel preference.",
        500,
      );
    }

    return success(data, 201);
  }

  return failure("Method not allowed.", 405);
}

// ==========================================================
// USAGE
// ==========================================================

async function handleUsage(
  context: ApiContext,
  supabase: ReturnType<typeof getAdminClient>,
  method: string,
  url: URL,
): Promise<Response> {
  if (method !== "GET") {
    return failure("Method not allowed.", 405);
  }

  const workspaceId =
    url.searchParams.get("workspace_id");

  if (!workspaceId) {
    return failure("workspace_id is required.");
  }

  const access = await requireWorkspaceAccess(
    workspaceId,
    context.user.id,
  );

  requireWorkspaceAdministrator(access);

  const { data, error } = await supabase
    .from("trailer_usage_events")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return failure("Unable to retrieve usage records.", 500);
  }

  return success(data ?? []);
}

// ==========================================================
// MAIN TRAILER ROUTER
// ==========================================================

export async function handleTrailerRoute(
  context: ApiContext,
): Promise<Response | null> {
  const url = new URL(context.req.url);

  const path = getTrailerPath(url.pathname);

  if (path === null) {
    return null;
  }

    const deliveryResponse =
    await handleTrailerDeliveryRoute(
      context,
      path,
    );

  if (deliveryResponse) {
    return deliveryResponse;
  }

  const method = context.req.method.toUpperCase();

  try {
    if (
      path === "/health" &&
      method === "GET"
    ) {
      return await handleHealth();
    }

    const supabase = getAdminClient();

    if (
      path === "/notifications" ||
      /^\/notifications\/[^/]+$/.test(path)
    ) {
      const notificationId =
        path.split("/")[2];

      return await handleNotifications(
        context,
        supabase,
        method,
        url,
        notificationId,
      );
    }

    if (path === "/templates") {
      return await handleTemplates(
        context,
        supabase,
        method,
        url,
      );
    }

    if (path === "/email-connections") {
      return await handleEmailConnections(
        context,
        supabase,
        method,
        url,
      );
    }

    if (path === "/preferences") {
      return await handlePreferences(
        context,
        supabase,
        method,
        url,
      );
    }

    if (path === "/usage") {
      return await handleUsage(
        context,
        supabase,
        method,
        url,
      );
    }

    return failure("TRAILER endpoint not found.", 404);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "TRAILER request failed.";

    const status =
      message.includes("not found")
        ? 404
        : message.includes("permission") ||
            message.includes("access")
          ? 403
          : 400;

    return failure(message, status);
  }
}