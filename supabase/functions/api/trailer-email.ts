import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import type { ApiContext } from "./router.ts";

// ==========================================================
// ARQLIQUE TRAILER — MANAGED EMAIL DELIVERY
// Provider: Resend
// ==========================================================

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";

const SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const RESEND_API_KEY =
  Deno.env.get("RESEND_API_KEY") ?? "";

const TRAILER_FROM_EMAIL =
  Deno.env.get("TRAILER_FROM_EMAIL") ?? "";

const TRAILER_FROM_NAME =
  Deno.env.get("TRAILER_FROM_NAME") ?? "ARQLIQUE TRAILER";

function adminClient() {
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

function respond(
  data: unknown,
  status = 200,
): Response {
  return new Response(
    JSON.stringify({
      success: status < 400,
      ...(status < 400
        ? { data }
        : { error: data }),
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

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });
}

async function verifyWorkspaceAdministrator(
  workspaceId: string,
  userId: string,
): Promise<void> {
  const supabase = adminClient();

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
      .select("role")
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
      "Workspace administrator permission is required.",
    );
  }
}

// ==========================================================
// RESEND PROVIDER
// ==========================================================

async function sendWithResend(input: {
  to: string;
  subject: string;
  message: string;
  idempotencyKey: string;
}): Promise<{
  id: string;
}> {
  if (
    !RESEND_API_KEY ||
    !TRAILER_FROM_EMAIL
  ) {
    throw new Error(
      "Managed email delivery is not configured.",
    );
  }

  const from =
    `${TRAILER_FROM_NAME} <${TRAILER_FROM_EMAIL}>`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      </head>
      <body style="
        margin: 0;
        padding: 32px 16px;
        background: #f4f7fb;
        font-family: Arial, sans-serif;
        color: #1b2939;
      ">
        <div style="
          max-width: 600px;
          margin: 0 auto;
          background: #ffffff;
          border: 1px solid #e5eaf1;
          border-radius: 12px;
          overflow: hidden;
        ">
          <div style="
            padding: 22px 28px;
            background: #111827;
            color: #ffffff;
            font-weight: 700;
            font-size: 18px;
          ">
            ARQLIQUE
          </div>

          <div style="padding: 32px 28px;">
            <h2 style="margin-top: 0;">
              ${escapeHtml(input.subject)}
            </h2>

            <div style="
              font-size: 15px;
              line-height: 1.8;
              white-space: pre-wrap;
            ">${escapeHtml(input.message)}</div>
          </div>

          <div style="
            padding: 18px 28px;
            background: #f8fafc;
            color: #788596;
            font-size: 12px;
          ">
            Sent through ARQLIQUE TRAILER.
          </div>
        </div>
      </body>
    </html>
  `;

  const response = await fetch(
    "https://api.resend.com/emails",
    {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey,
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        text: input.message,
        html,
      }),
    },
  );

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    const providerMessage =
      typeof result.message === "string"
        ? result.message
        : "Email provider rejected the request.";

    throw new Error(
      `Email provider error (${response.status}): ${providerMessage}`,
    );
  }

  if (
    typeof result.id !== "string" ||
    !result.id
  ) {
    throw new Error(
      "Email provider returned an invalid response.",
    );
  }

  return {
    id: result.id,
  };
}

// ==========================================================
// SEND EMAIL NOTIFICATION
// ==========================================================

async function sendNotificationEmail(
  context: ApiContext,
  notificationId: string,
  workspaceId: string,
): Promise<Response> {
  if (
    !validUuid(notificationId) ||
    !validUuid(workspaceId)
  ) {
    return respond("Invalid notification or workspace ID.", 400);
  }

  await verifyWorkspaceAdministrator(
    workspaceId,
    context.user.id,
  );

  const supabase = adminClient();

  const { data: notification, error } = await supabase
    .from("trailer_notifications")
    .select("*")
    .eq("id", notificationId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (error) {
    return respond("Unable to retrieve notification.", 500);
  }

  if (!notification) {
    return respond("Notification not found.", 404);
  }

  if (notification.channel !== "email") {
    return respond(
      "This notification is not an email notification.",
      400,
    );
  }

  if (!notification.recipient_email) {
    return respond("Email recipient is missing.", 400);
  }

  if (
    !["queued", "prepared", "failed"].includes(
      notification.status,
    )
  ) {
    return respond(
      "Notification is not eligible for email delivery.",
      409,
    );
  }

  if (
    !RESEND_API_KEY ||
    !TRAILER_FROM_EMAIL
  ) {
    return respond(
      "Managed email delivery is not configured on the server.",
      503,
    );
  }

  // Check recipient preferences.
  const { data: preferences, error: preferenceError } =
    await supabase
      .from("trailer_channel_preferences")
      .select("is_enabled, consent_status")
      .eq("workspace_id", workspaceId)
      .eq("channel", "email")
      .eq("recipient_email", notification.recipient_email);

  if (preferenceError) {
    return respond(
      "Unable to verify email preferences.",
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
    return respond(
      "The recipient has disabled email communication or withdrawn consent.",
      403,
    );
  }

  // Prevent an already accepted attempt from being sent again.
  const { data: acceptedAttempts, error: acceptedError } =
    await supabase
      .from("trailer_delivery_attempts")
      .select("id, provider_message_id")
      .eq("notification_id", notificationId)
      .eq("status", "accepted")
      .limit(1);

  if (acceptedError) {
    return respond(
      "Unable to verify previous delivery attempts.",
      500,
    );
  }

  if (acceptedAttempts?.length) {
    return respond(
      "This email has already been accepted by the provider.",
      409,
    );
  }

  // Determine the next attempt number.
  const { data: previousAttempts, error: attemptReadError } =
    await supabase
      .from("trailer_delivery_attempts")
      .select("attempt_number")
      .eq("notification_id", notificationId)
      .order("attempt_number", { ascending: false })
      .limit(1);

  if (attemptReadError) {
    return respond(
      "Unable to retrieve delivery history.",
      500,
    );
  }

  const attemptNumber =
    (previousAttempts?.[0]?.attempt_number ?? 0) + 1;

  // Reserve an attempt before calling the provider.
  const { data: attempt, error: attemptError } =
    await supabase
      .from("trailer_delivery_attempts")
      .insert({
        notification_id: notificationId,
        attempt_number: attemptNumber,
        channel: "email",
        provider_name: "resend",
        status: "pending",
        metadata: {
          initiated_by: context.user.id,
        },
      })
      .select("id")
      .single();

  if (attemptError || !attempt) {
    return respond(
      "Unable to reserve an email delivery attempt.",
      409,
    );
  }

  const idempotencyKey =
    notification.idempotency_key
      ? `trailer-${notification.idempotency_key}`
      : `trailer-email-${notificationId}`;

  try {
    const providerResult = await sendWithResend({
      to: notification.recipient_email,
      subject:
        notification.subject ??
        "Notification from ARQLIQUE",
      message: notification.message,
      idempotencyKey,
    });

    const now = new Date().toISOString();

    const { error: updateAttemptError } =
      await supabase
        .from("trailer_delivery_attempts")
        .update({
          status: "accepted",
          provider_message_id: providerResult.id,
          completed_at: now,
          metadata: {
            initiated_by: context.user.id,
            provider: "resend",
            provider_accepted: true,
          },
        })
        .eq("id", attempt.id);

    if (updateAttemptError) {
      // The provider may already have accepted the email.
      // Do not automatically retry without reconciling state.
      return respond(
        {
          message:
            "Provider accepted the email, but local status reconciliation failed.",
          provider_message_id: providerResult.id,
          attempt_id: attempt.id,
        },
        502,
      );
    }

    const { error: updateNotificationError } =
      await supabase
        .from("trailer_notifications")
        .update({
          status: "sent",
          submitted_at: now,
          processed_at: now,
          updated_at: now,
          updated_by: context.user.id,
        })
        .eq("id", notificationId)
        .eq("workspace_id", workspaceId);

    if (updateNotificationError) {
      return respond(
        {
          message:
            "Email was accepted, but notification status reconciliation failed.",
          provider_message_id: providerResult.id,
        },
        502,
      );
    }

    await supabase
      .from("trailer_usage_events")
      .insert({
        workspace_id: workspaceId,
        notification_id: notificationId,
        product: notification.source_product,
        channel: "email",
        event_type: "email_submitted",
        quantity: 1,
        metadata: {
          provider: "resend",
        },
      });

    return respond({
      notification_id: notificationId,
      attempt_id: attempt.id,
      provider: "resend",
      provider_message_id: providerResult.id,
      status: "sent",
      delivery_confirmed: false,
      message:
        "The email provider accepted the message. Final recipient delivery has not yet been confirmed.",
    }, 201);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Email delivery failed.";

    await supabase
      .from("trailer_delivery_attempts")
      .update({
        status: "failed",
        completed_at: new Date().toISOString(),
        response_message: message.slice(0, 1000),
      })
      .eq("id", attempt.id);

    await supabase
      .from("trailer_notifications")
      .update({
        status: "failed",
        updated_at: new Date().toISOString(),
      })
      .eq("id", notificationId)
      .eq("workspace_id", workspaceId);

    return respond(message, 502);
  }
}

// ==========================================================
// ROUTE HANDLER
// ==========================================================

export async function handleTrailerEmailRoute(
  context: ApiContext,
  path: string,
): Promise<Response | null> {
  const match = path.match(
    /^\/notifications\/([0-9a-f-]+)\/send-email$/i,
  );

  if (!match) {
    return null;
  }

  if (context.req.method.toUpperCase() !== "POST") {
    return respond("Method not allowed.", 405);
  }

  try {
    const workspaceId =
      new URL(context.req.url).searchParams.get(
        "workspace_id",
      );

    if (!workspaceId) {
      return respond("workspace_id is required.", 400);
    }

    return await sendNotificationEmail(
      context,
      match[1],
      workspaceId,
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Email delivery failed.";

    return respond(
      message,
      message.includes("access") ||
        message.includes("permission")
        ? 403
        : 400,
    );
  }
}