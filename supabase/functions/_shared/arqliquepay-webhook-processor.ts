import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import {
  parsePaymentWebhookEvent,
  type VerifiedWebhook,
} from "./arqliquepay-webhooks.ts";

// ==========================================================
// ARQLIQUEPAY — PERSISTENT WEBHOOK PROCESSOR
// ==========================================================

function getAdminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!url || !key) {
    throw new Error(
      "Webhook database configuration is unavailable.",
    );
  }

  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);

  const digest = await crypto.subtle.digest(
    "SHA-256",
    bytes,
  );

  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export interface WebhookProcessingResult {
  accepted: boolean;
  duplicate: boolean;
  eventId: string;
  status: "processing" | "duplicate";
}

// ==========================================================
// CLAIM VERIFIED EVENT
// ==========================================================

export async function claimVerifiedWebhook(
  providerCode: string,
  verified: VerifiedWebhook,
): Promise<WebhookProcessingResult> {
  const event = parsePaymentWebhookEvent(
    verified.body,
  );

  const payloadHash = await sha256(
    verified.body,
  );

  const supabase = getAdminClient();

  const { data, error } = await supabase.rpc(
    "claim_arqliquepay_webhook_event",
    {
      p_provider_code: providerCode,
      p_provider_event_id: event.id,
      p_payload_hash: payloadHash,
      p_event_type: event.type,
    },
  );

  if (error) {
    console.error(
      "ARQLIQUEPAY webhook claim failed:",
      error,
    );

    throw new Error(
      "Unable to register webhook event.",
    );
  }

  if (data !== true) {
    return {
      accepted: false,
      duplicate: true,
      eventId: event.id,
      status: "duplicate",
    };
  }

  return {
    accepted: true,
    duplicate: false,
    eventId: event.id,
    status: "processing",
  };
}

// ==========================================================
// COMPLETE EVENT
// ==========================================================

export async function completeWebhookEvent(
  providerCode: string,
  eventId: string,
): Promise<void> {
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from("arqliquepay_webhook_events")
    .update({
      processing_status: "succeeded",
      processed_at: new Date().toISOString(),
      failure_reason: null,
      updated_at: new Date().toISOString(),
    })
    .eq("provider_code", providerCode.toLowerCase())
    .eq("provider_event_id", eventId)
    .eq("processing_status", "processing")
    .select("id");

  if (error || !data || data.length !== 1) {
    console.error(
      "ARQLIQUEPAY webhook completion failed:",
      error,
    );

    throw new Error(
      "Unable to complete webhook event.",
    );
  }
}

// ==========================================================
// MARK EVENT AS FAILED
// ==========================================================

export async function failWebhookEvent(
  providerCode: string,
  eventId: string,
  reason: string,
): Promise<void> {
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from("arqliquepay_webhook_events")
    .update({
      processing_status: "failed",
      failure_reason: reason.slice(0, 1000),
      updated_at: new Date().toISOString(),
    })
    .eq("provider_code", providerCode.toLowerCase())
    .eq("provider_event_id", eventId)
    .eq("processing_status", "processing")
    .select("id");

  if (error || !data || data.length !== 1) {
    console.error(
      "ARQLIQUEPAY webhook failure update failed:",
      error,
    );

    throw new Error(
      "Unable to update webhook event status.",
    );
  }
}