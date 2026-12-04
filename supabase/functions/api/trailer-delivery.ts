import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import type { ApiContext } from "./router.ts";

// ==========================================================
// ARQLIQUE TRAILER DELIVERY ENGINE
// ==========================================================

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";

const SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

function getAdminClient() {
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    throw new Error("TRAILER server configuration is incomplete.");
  }

  return createClient(
    SUPABASE_URL,
    SERVICE_ROLE_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );
}

function response(
  data: unknown,
  status = 200,
): Response {
  return new Response(
    JSON.stringify({
      success: status < 400,
      data: status < 400 ? data : undefined,
      error: status >= 400 ? data : undefined,
      timestamp: new Date().toISOString(),
    }),
    {
      status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    },
  );
}

function validUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function normalizePhone(value: string): string | null {
  // International E.164 format.
  // Example: +2348012345678
  const normalized = value.replace(/[\s()-]/g, "");

  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    return null;
  }

  return normalized;
}

function getComposerUrl(
  channel: string,
  phone: string,
  message: string,
): string | null {
  const encodedMessage = encodeURIComponent(message);

  if (channel === "sms") {
    return `sms:${phone}?body=${encodedMessage}`;
  }

  if (channel === "whatsapp") {
    const whatsappPhone = phone.replace("+", "");

    return (
      `https://wa.me/${whatsappPhone}` +
      `?text=${encodedMessage}`
    );
  }

  return null;
}

async function verifyWorkspace(
  workspaceId: string,
  userId: string,
) {
  const supabase = getAdminClient();

  const { data: workspace, error } = await supabase
    .from("product_workspaces")
    .select("id, owner_user_id")
    .eq("id", workspaceId)
    .maybeSingle();

  if (error || !workspace) {
    throw new Error("Workspace not found.");
  }

  if (workspace.owner_user_id === userId) {
    return;
  }

  const { data: member, error: memberError } =
    await supabase
      .from("product_workspace_members")
      .select("id, role")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .eq("status", "active")
      .maybeSingle();

  if (memberError || !member) {
    throw new Error("Workspace access denied.");
  }

  const allowedRoles = [
    "owner",
    "admin",
    "administrator",
    "institution_admin",
    "workspace_admin",
  ];

  if (!allowedRoles.includes(member.role.toLowerCase())) {
    throw new Error(
      "Administrator permission is required for delivery operations.",
    );
  }
}

async function readJson(req: Request) {
  try {
    const body = await req.json();

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      throw new Error();
    }

    return body as Record<string, unknown>;
  } catch {
    throw new Error("A valid JSON body is required.");
  }
}

// ==========================================================
// PREPARE DELIVERY
// ==========================================================

async function prepareDelivery(
  context: ApiContext,
  notificationId: string,
  workspaceId: string,
): Promise<Response> {
  if (!validUuid(notificationId) || !validUuid(workspaceId)) {
    return response("Invalid notification or workspace ID.", 400);
  }

  await verifyWorkspace(workspaceId, context.user.id);

  const supabase = getAdminClient();

  const { data: notification, error } = await supabase
    .from("trailer_notifications")
    .select("*")
    .eq("id", notificationId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (error) {
    return response("Unable to retrieve notification.", 500);
  }

  if (!notification) {
    return response("Notification not found.", 404);
  }

  if (
    !["draft", "queued", "prepared"].includes(
      notification.status,
    )
  ) {
    return response(
      "This notification cannot be prepared in its current state.",
      409,
    );
  }

  const channel = notification.channel;

  let composerUrl: string | null = null;
  let providerStatus = "manual_delivery_required";

  // --------------------------------------------------------
  // EMAIL
  // --------------------------------------------------------

  if (channel === "email") {
    if (!notification.recipient_email) {
      return response("An email recipient is required.", 400);
    }

    const { data: connection, error: connectionError } =
      await supabase
        .from("trailer_email_connections")
        .select("id, status")
        .eq("workspace_id", workspaceId)
        .eq("status", "active")
        .limit(1)
        .maybeSingle();

    if (connectionError) {
      return response(
        "Unable to check email configuration.",
        500,
      );
    }

    if (!connection) {
      return response(
        "No active email connection is configured. Configure an email provider before sending.",
        409,
      );
    }

    // Provider delivery is not implemented in this stage.
    // Do not pretend that an email has been sent.
    providerStatus = "provider_delivery_not_implemented";

    return response({
      notification_id: notificationId,
      channel,
      status: providerStatus,
      message:
        "An email provider is configured, but the delivery adapter must be connected before sending.",
    }, 409);
  }

  // --------------------------------------------------------
  // SMS / WHATSAPP
  // --------------------------------------------------------

  if (
    channel === "sms" ||
    channel === "whatsapp"
  ) {
    if (!notification.recipient_phone) {
      return response(
        "A recipient phone number is required.",
        400,
      );
    }

    const phone = normalizePhone(
      notification.recipient_phone,
    );

    if (!phone) {
      return response(
        "The recipient phone number must use international E.164 format.",
        400,
      );
    }

    // Explicit opt-outs must always be respected.
    const { data: preferences, error: preferenceError } =
      await supabase
        .from("trailer_channel_preferences")
        .select("is_enabled, consent_status")
        .eq("workspace_id", workspaceId)
        .eq("channel", channel)
        .eq("recipient_phone", notification.recipient_phone);

    if (preferenceError) {
      return response(
        "Unable to verify recipient preferences.",
        500,
      );
    }

    if (
      preferences?.some(
        (preference) =>
          !preference.is_enabled ||
          preference.consent_status === "withdrawn",
      )
    ) {
      return response(
        "The recipient has disabled this communication channel or withdrawn consent.",
        403,
      );
    }

    composerUrl = getComposerUrl(
      channel,
      phone,
      notification.message,
    );

    if (!composerUrl) {
      return response("Unable to prepare message.", 500);
    }

    providerStatus = "prepared";
  }

  // --------------------------------------------------------
  // IN-APP
  // --------------------------------------------------------

  if (channel === "in_app") {
    providerStatus = "prepared";
  }

  // --------------------------------------------------------
  // CREATE DELIVERY ATTEMPT
  // --------------------------------------------------------

  const { data: previousAttempts, error: attemptReadError } =
    await supabase
      .from("trailer_delivery_attempts")
      .select("attempt_number")
      .eq("notification_id", notificationId)
      .order("attempt_number", { ascending: false })
      .limit(1);

  if (attemptReadError) {
    return response(
      "Unable to retrieve delivery history.",
      500,
    );
  }

  const attemptNumber =
    (previousAttempts?.[0]?.attempt_number ?? 0) + 1;

  const { data: attempt, error: attemptError } =
    await supabase
      .from("trailer_delivery_attempts")
      .insert({
        notification_id: notificationId,
        attempt_number: attemptNumber,
        channel,
        provider_name:
          channel === "sms" || channel === "whatsapp"
            ? "client_device"
            : "arqlique",
        status: "prepared",
        metadata: {
          prepared_by: context.user.id,
          delivery_method:
            channel === "sms" || channel === "whatsapp"
              ? "manual_composer"
              : "internal",
        },
      })
      .select("*")
      .single();

  if (attemptError) {
    return response(
      "Unable to create delivery attempt.",
      500,
    );
  }

  const { error: updateError } = await supabase
    .from("trailer_notifications")
    .update({
      status: "prepared",
      processed_at: new Date().toISOString(),
      updated_by: context.user.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", notificationId)
    .eq("workspace_id", workspaceId);

  if (updateError) {
    return response(
      "Delivery attempt was created, but notification status could not be updated.",
      500,
    );
  }

  return response({
    notification_id: notificationId,
    attempt_id: attempt.id,
    channel,
    status: providerStatus,
    composer_url: composerUrl,
    delivery_confirmed: false,
    message:
      channel === "sms" || channel === "whatsapp"
        ? "Message prepared. The administrator must open the composer and manually confirm sending."
        : "Notification prepared.",
  }, 201);
}

// ==========================================================
// RECORD COMPOSER OPENED
// ==========================================================

async function markComposerOpened(
  context: ApiContext,
  attemptId: string,
  workspaceId: string,
): Promise<Response> {
  if (!validUuid(attemptId) || !validUuid(workspaceId)) {
    return response("Invalid attempt or workspace ID.", 400);
  }

  await verifyWorkspace(workspaceId, context.user.id);

  const supabase = getAdminClient();

  const { data: attempt, error } = await supabase
    .from("trailer_delivery_attempts")
    .select(`
      id,
      notification_id,
      status,
      channel,
      trailer_notifications!inner (
        workspace_id
      )
    `)
    .eq("id", attemptId)
    .maybeSingle();

  if (error || !attempt) {
    return response("Delivery attempt not found.", 404);
  }

  const notification = Array.isArray(
    attempt.trailer_notifications,
  )
    ? attempt.trailer_notifications[0]
    : attempt.trailer_notifications;

  if (notification.workspace_id !== workspaceId) {
    return response("Workspace access denied.", 403);
  }

  if (
    !["sms", "whatsapp"].includes(attempt.channel)
  ) {
    return response(
      "Composer tracking is only available for SMS and WhatsApp.",
      400,
    );
  }

  if (attempt.status !== "prepared") {
    return response(
      "Only prepared delivery attempts can be opened.",
      409,
    );
  }

  const { error: updateError } = await supabase
    .from("trailer_delivery_attempts")
    .update({
      status: "composer_opened",
      completed_at: new Date().toISOString(),
      metadata: {
        opened_by: context.user.id,
      },
    })
    .eq("id", attemptId)
    .eq("status", "prepared");

  if (updateError) {
    return response("Unable to update delivery attempt.", 500);
  }

  await supabase
    .from("trailer_notifications")
    .update({
      status: "composer_opened",
      updated_at: new Date().toISOString(),
    })
    .eq("id", attempt.notification_id);

  return response({
    attempt_id: attemptId,
    status: "composer_opened",
    delivery_confirmed: false,
  });
}

// ==========================================================
// RECORD MANUAL SUBMISSION
// ==========================================================

async function markSubmitted(
  context: ApiContext,
  attemptId: string,
  workspaceId: string,
): Promise<Response> {
  if (!validUuid(attemptId) || !validUuid(workspaceId)) {
    return response("Invalid attempt or workspace ID.", 400);
  }

  const body = await readJson(context.req);

  if (body.confirm_sent !== true) {
    return response(
      "Explicit confirmation is required.",
      400,
    );
  }

  await verifyWorkspace(workspaceId, context.user.id);

  const supabase = getAdminClient();

  const { data: attempt, error } = await supabase
    .from("trailer_delivery_attempts")
    .select(`
      id,
      notification_id,
      status,
      channel,
      trailer_notifications!inner (
        workspace_id
      )
    `)
    .eq("id", attemptId)
    .maybeSingle();

  if (error || !attempt) {
    return response("Delivery attempt not found.", 404);
  }

  const notification = Array.isArray(
    attempt.trailer_notifications,
  )
    ? attempt.trailer_notifications[0]
    : attempt.trailer_notifications;

  if (notification.workspace_id !== workspaceId) {
    return response("Workspace access denied.", 403);
  }

  if (
    !["sms", "whatsapp"].includes(attempt.channel)
  ) {
    return response(
      "Manual submission tracking only supports SMS and WhatsApp.",
      400,
    );
  }

  if (
    !["prepared", "composer_opened"].includes(
      attempt.status,
    )
  ) {
    return response(
      "This attempt cannot be marked as submitted.",
      409,
    );
  }

  const now = new Date().toISOString();

  const { error: updateError } = await supabase
    .from("trailer_delivery_attempts")
    .update({
      status: "submitted",
      completed_at: now,
      metadata: {
        submitted_by: context.user.id,
        submission_confirmation: "user_confirmed",
      },
    })
    .eq("id", attemptId)
    .in("status", ["prepared", "composer_opened"]);

  if (updateError) {
    return response("Unable to record submission.", 500);
  }

  await supabase
    .from("trailer_notifications")
    .update({
      status: "submitted",
      submitted_at: now,
      updated_at: now,
      updated_by: context.user.id,
    })
    .eq("id", attempt.notification_id);

  return response({
    attempt_id: attemptId,
    status: "submitted",
    delivery_confirmed: false,
    message:
      "The administrator confirmed submission. Recipient delivery has not been independently verified.",
  });
}

// ==========================================================
// MAIN DELIVERY ROUTER
// ==========================================================

export async function handleTrailerDeliveryRoute(
  context: ApiContext,
  path: string,
): Promise<Response | null> {
  const method = context.req.method.toUpperCase();

  const prepareMatch = path.match(
    /^\/notifications\/([0-9a-f-]+)\/prepare$/i,
  );

  const openedMatch = path.match(
    /^\/attempts\/([0-9a-f-]+)\/opened$/i,
  );

  const submittedMatch = path.match(
    /^\/attempts\/([0-9a-f-]+)\/submitted$/i,
  );

  if (!prepareMatch && !openedMatch && !submittedMatch) {
    return null;
  }

  if (method !== "POST") {
    return response("Method not allowed.", 405);
  }

  try {
    const url = new URL(context.req.url);

    const workspaceId =
      url.searchParams.get("workspace_id");

    if (!workspaceId) {
      return response("workspace_id is required.", 400);
    }

    if (prepareMatch) {
      return await prepareDelivery(
        context,
        prepareMatch[1],
        workspaceId,
      );
    }

    if (openedMatch) {
      return await markComposerOpened(
        context,
        openedMatch[1],
        workspaceId,
      );
    }

    if (submittedMatch) {
      return await markSubmitted(
        context,
        submittedMatch![1],
        workspaceId,
      );
    }

    return null;
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Delivery operation failed.";

    return response(
      message,
      message.includes("access") ||
        message.includes("permission")
        ? 403
        : 400,
    );
  }
}