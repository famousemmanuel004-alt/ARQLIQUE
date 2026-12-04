import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";

const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const RESEND_WEBHOOK_SECRET =
  Deno.env.get("RESEND_WEBHOOK_SECRET") ?? "";

const MAX_BODY_SIZE = 1024 * 1024;

const TIMESTAMP_TOLERANCE_SECONDS = 300;

type JsonObject = Record<string, unknown>;

type ResendWebhookEvent = {
  type: string;
  created_at?: string;
  data: {
    email_id?: string;
    to?: string | string[];
    [key: string]: unknown;
  };
};

function jsonResponse(
  body: JsonObject,
  status = 200,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function getAdminClient() {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Supabase server configuration is missing.");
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

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);

  const result = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index++) {
    result[index] = binary.charCodeAt(index);
  }

  return result;
}

function constantTimeEqual(
  first: Uint8Array,
  second: Uint8Array,
): boolean {
  if (first.length !== second.length) {
    return false;
  }

  let difference = 0;

  for (let index = 0; index < first.length; index++) {
    difference |= first[index] ^ second[index];
  }

  return difference === 0;
}

async function verifyResendSignature(
  rawBody: string,
  request: Request,
): Promise<boolean> {
  if (!RESEND_WEBHOOK_SECRET) {
    console.error("RESEND_WEBHOOK_SECRET is not configured.");
    return false;
  }

  const messageId = request.headers.get("svix-id");

  const timestamp = request.headers.get("svix-timestamp");

  const signatureHeader = request.headers.get("svix-signature");

  if (!messageId || !timestamp || !signatureHeader) {
    return false;
  }

  if (!/^msg_[a-zA-Z0-9_-]+$/.test(messageId)) {
    return false;
  }

  if (!/^\d+$/.test(timestamp)) {
    return false;
  }

  const timestampSeconds = Number(timestamp);

  const currentTimestamp = Math.floor(Date.now() / 1000);

  if (
    !Number.isSafeInteger(timestampSeconds) ||
    Math.abs(currentTimestamp - timestampSeconds) >
      TIMESTAMP_TOLERANCE_SECONDS
  ) {
    return false;
  }

  if (!RESEND_WEBHOOK_SECRET.startsWith("whsec_")) {
    return false;
  }

  let secretBytes: Uint8Array;

  try {
    secretBytes = decodeBase64(
      RESEND_WEBHOOK_SECRET.slice(6),
    );
  } catch {
    return false;
  }

  const encoder = new TextEncoder();

  const signedContent = encoder.encode(
    `${messageId}.${timestamp}.${rawBody}`,
  );

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    secretBytes,
    {
      name: "HMAC",
      hash: "SHA-256",
    },
    false,
    ["sign"],
  );

  const signature = new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      cryptoKey,
      signedContent,
    ),
  );

  const signatures = signatureHeader
    .split(" ")
    .map((part) => part.trim())
    .filter(Boolean);

  for (const item of signatures) {
    const separator = item.indexOf(",");

    if (separator === -1) {
      continue;
    }

    const version = item.slice(0, separator);

    const suppliedSignature = item.slice(separator + 1);

    if (version !== "v1") {
      continue;
    }

    try {
      const suppliedBytes = decodeBase64(suppliedSignature);

      if (constantTimeEqual(signature, suppliedBytes)) {
        return true;
      }
    } catch {
      continue;
    }
  }

  return false;
}

function isObject(value: unknown): value is JsonObject {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

async function recordWebhookEvent(
  event: ResendWebhookEvent,
  providerEventId: string,
) {
  const supabase = getAdminClient();

  const providerMessageId =
    typeof event.data.email_id === "string"
      ? event.data.email_id
      : null;

  const { error: insertError } = await supabase
    .from("trailer_webhook_events")
    .insert({
      provider: "resend",
      provider_event_id: providerEventId,
      event_type: event.type,
      provider_message_id: providerMessageId,
      processing_status: "received",
    });

  if (insertError?.code === "23505") {
    const { data: existing, error } = await supabase
      .from("trailer_webhook_events")
      .select("processing_status")
      .eq("provider", "resend")
      .eq("provider_event_id", providerEventId)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (
      existing?.processing_status === "processed" ||
      existing?.processing_status === "ignored"
    ) {
      return {
        duplicate: true,
        eventId: providerEventId,
      };
    }

    // A previous processing attempt failed.
    // Allow Resend's retry to attempt reconciliation again.
    const { error: updateError } = await supabase
      .from("trailer_webhook_events")
      .update({
        processing_status: "processing",
        error_message: null,
      })
      .eq("provider", "resend")
      .eq("provider_event_id", providerEventId);

    if (updateError) {
      throw updateError;
    }

    return {
      duplicate: false,
      eventId: providerEventId,
    };
  }

  if (insertError) {
    throw insertError;
  }

  const { error: updateError } = await supabase
    .from("trailer_webhook_events")
    .update({
      processing_status: "processing",
    })
    .eq("provider", "resend")
    .eq("provider_event_id", providerEventId);

  if (updateError) {
    throw updateError;
  }

  return {
    duplicate: false,
    eventId: providerEventId,
  };
}

async function processEmailEvent(
  event: ResendWebhookEvent,
): Promise<"processed" | "ignored"> {
  const supabase = getAdminClient();

  const providerMessageId = event.data.email_id;

  if (
    typeof providerMessageId !== "string" ||
    !providerMessageId
  ) {
    throw new Error("Webhook does not contain an email ID.");
  }

  const { data: attempt, error: attemptError } = await supabase
    .from("trailer_delivery_attempts")
    .select(
      "id, notification_id, status",
    )
    .eq("provider_name", "resend")
    .eq("provider_message_id", providerMessageId)
    .maybeSingle();

  if (attemptError) {
    throw attemptError;
  }

  // The event may belong to an email sent outside TRAILER.
  if (!attempt) {
    return "ignored";
  }

  const { data: notification, error: notificationError } =
    await supabase
      .from("trailer_notifications")
      .select(
        "id, workspace_id, recipient_email, status",
      )
      .eq("id", attempt.notification_id)
      .maybeSingle();

  if (notificationError) {
    throw notificationError;
  }

  if (!notification) {
    throw new Error("Associated TRAILER notification was not found.");
  }

  const now = new Date().toISOString();

  let attemptStatus: string | null = null;

  let notificationStatus: string | null = null;

  let notificationUpdate: Record<string, unknown> = {};

  switch (event.type) {
    case "email.sent": {
      attemptStatus = "accepted";

      notificationStatus = "sent";

      notificationUpdate = {
        status: "sent",
        submitted_at: now,
      };

      break;
    }

    case "email.delivered": {
      attemptStatus = "delivered";

      notificationStatus = "delivered";

      notificationUpdate = {
        status: "delivered",
        delivered_at: now,
      };

      break;
    }

    case "email.bounced": {
      attemptStatus = "failed";

      notificationStatus = "failed";

      notificationUpdate = {
        status: "failed",
      };

      break;
    }

    case "email.complained": {
      attemptStatus = "failed";

      notificationStatus = "failed";

      notificationUpdate = {
        status: "failed",
      };

      // A complaint is an explicit signal that this email
      // recipient should no longer receive email through
      // this workspace.
      if (notification.recipient_email) {
        const { error: preferenceError } = await supabase
          .from("trailer_channel_preferences")
          .update({
            is_enabled: false,
            consent_status: "withdrawn",
            consent_updated_at: now,
          })
          .eq("workspace_id", notification.workspace_id)
          .eq("channel", "email")
          .eq(
            "recipient_email",
            notification.recipient_email,
          );

        if (preferenceError) {
          throw preferenceError;
        }
      }

      break;
    }

    case "email.delivery_delayed": {
      // A delay is not a delivery failure.
      // Preserve the accepted/sent status.
      return "processed";
    }

    default: {
      return "ignored";
    }
  }

  if (attemptStatus) {
    const { error } = await supabase
      .from("trailer_delivery_attempts")
      .update({
        status: attemptStatus,
        completed_at: now,
        metadata: {
          webhook_event_type: event.type,
          webhook_received_at: now,
        },
      })
      .eq("id", attempt.id);

    if (error) {
      throw error;
    }
  }

  if (notificationStatus) {
    const { error } = await supabase
      .from("trailer_notifications")
      .update(notificationUpdate)
      .eq("id", notification.id);

    if (error) {
      throw error;
    }
  }

  if (event.type === "email.delivered") {
    const { error } = await supabase
      .from("trailer_usage_events")
      .insert({
        workspace_id: notification.workspace_id,
        notification_id: notification.id,
        channel: "email",
        event_type: "email_delivered",
        quantity: 1,
        metadata: {
          provider: "resend",
          provider_message_id: providerMessageId,
        },
      });

    if (error) {
      throw error;
    }
  }

  return "processed";
}

export async function handleResendWebhook(
  request: Request,
): Promise<Response> {
  if (request.method !== "POST") {
    return jsonResponse(
      {
        success: false,
        message: "Method not allowed.",
      },
      405,
    );
  }

  const contentLength = Number(
    request.headers.get("content-length") ?? "0",
  );

  if (
    Number.isFinite(contentLength) &&
    contentLength > MAX_BODY_SIZE
  ) {
    return jsonResponse(
      {
        success: false,
        message: "Webhook payload is too large.",
      },
      413,
    );
  }

  let rawBody: string;

  try {
    rawBody = await request.text();
  } catch {
    return jsonResponse(
      {
        success: false,
        message: "Unable to read webhook payload.",
      },
      400,
    );
  }

  if (new TextEncoder().encode(rawBody).length > MAX_BODY_SIZE) {
    return jsonResponse(
      {
        success: false,
        message: "Webhook payload is too large.",
      },
      413,
    );
  }

  const validSignature = await verifyResendSignature(
    rawBody,
    request,
  );

  if (!validSignature) {
    return jsonResponse(
      {
        success: false,
        message: "Invalid webhook signature.",
      },
      401,
    );
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return jsonResponse(
      {
        success: false,
        message: "Invalid JSON payload.",
      },
      400,
    );
  }

  if (
    !isObject(parsed) ||
    typeof parsed.type !== "string" ||
    !isObject(parsed.data)
  ) {
    return jsonResponse(
      {
        success: false,
        message: "Invalid Resend event structure.",
      },
      400,
    );
  }

  const event = parsed as ResendWebhookEvent;

  const providerEventId = request.headers.get("svix-id");

  if (!providerEventId) {
    return jsonResponse(
      {
        success: false,
        message: "Missing provider event identifier.",
      },
      400,
    );
  }

  try {
    const recorded = await recordWebhookEvent(
      event,
      providerEventId,
    );

    if (recorded.duplicate) {
      return jsonResponse({
        success: true,
        duplicate: true,
      });
    }

    const result = await processEmailEvent(event);

    const supabase = getAdminClient();

    const { error } = await supabase
      .from("trailer_webhook_events")
      .update({
        processing_status: result,
        processed_at: new Date().toISOString(),
        error_message: null,
      })
      .eq("provider", "resend")
      .eq("provider_event_id", providerEventId);

    if (error) {
      throw error;
    }

    return jsonResponse({
      success: true,
      processed: result === "processed",
      ignored: result === "ignored",
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Webhook processing failed.";

    console.error("TRAILER webhook processing error:", message);

    try {
      const supabase = getAdminClient();

      await supabase
        .from("trailer_webhook_events")
        .update({
          processing_status: "failed",
          error_message: message.slice(0, 1000),
        })
        .eq("provider", "resend")
        .eq("provider_event_id", providerEventId);
    } catch (recordError) {
      console.error(
        "Unable to record webhook failure:",
        recordError,
      );
    }

    // A non-2xx response allows the provider to retry.
    return jsonResponse(
      {
        success: false,
        message: "Webhook processing failed.",
      },
      500,
    );
  }
}