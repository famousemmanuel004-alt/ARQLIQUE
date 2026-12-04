// ==========================================================
// ARQLIQUEPAY — SECURE WEBHOOK VERIFICATION
// ==========================================================

export interface WebhookVerificationConfig {
  secret: string;
  signature: string;
  timestamp: string;
  rawBody: string;
  toleranceSeconds?: number;
}

export interface VerifiedWebhook {
  timestamp: number;
  body: string;
  signature: string;
}

// ==========================================================
// CONSTANT-TIME BYTE COMPARISON
// ==========================================================

function constantTimeEqual(
  a: Uint8Array,
  b: Uint8Array,
): boolean {
  if (a.length !== b.length) {
    return false;
  }

  let difference = 0;

  for (let i = 0; i < a.length; i++) {
    difference |= a[i] ^ b[i];
  }

  return difference === 0;
}

// ==========================================================
// HEX SIGNATURE DECODER
// ==========================================================

function decodeHex(value: string): Uint8Array {
  const normalized = value
    .replace(/^sha256=/i, "")
    .trim()
    .toLowerCase();

  if (
    !/^[a-f0-9]{64}$/.test(normalized)
  ) {
    throw new Error(
      "Invalid webhook signature format.",
    );
  }

  const bytes = new Uint8Array(32);

  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(
      normalized.slice(i * 2, i * 2 + 2),
      16,
    );
  }

  return bytes;
}

// ==========================================================
// HMAC SHA-256
// ==========================================================

async function calculateHmacSha256(
  secret: string,
  message: string,
): Promise<Uint8Array> {
  const encoder = new TextEncoder();

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    {
      name: "HMAC",
      hash: "SHA-256",
    },
    false,
    ["sign"],
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(message),
  );

  return new Uint8Array(signature);
}

// ==========================================================
// WEBHOOK SIGNATURE VERIFICATION
// ==========================================================

export async function verifyWebhookSignature(
  config: WebhookVerificationConfig,
): Promise<VerifiedWebhook> {
  const {
    secret,
    signature,
    timestamp,
    rawBody,
    toleranceSeconds = 300,
  } = config;

  if (!secret || secret.length < 16) {
    throw new Error(
      "Webhook signing secret is missing or invalid.",
    );
  }

  if (!signature || !timestamp) {
    throw new Error(
      "Webhook signature and timestamp are required.",
    );
  }

  if (
    !Number.isInteger(toleranceSeconds) ||
    toleranceSeconds < 1 ||
    toleranceSeconds > 3600
  ) {
    throw new Error(
      "Invalid webhook timestamp tolerance.",
    );
  }

  if (typeof rawBody !== "string") {
    throw new Error(
      "Raw webhook request body is required.",
    );
  }

  const timestampSeconds = Number(timestamp);

  if (
    !Number.isSafeInteger(timestampSeconds) ||
    timestampSeconds <= 0
  ) {
    throw new Error(
      "Invalid webhook timestamp.",
    );
  }

  const currentTimestamp = Math.floor(
    Date.now() / 1000,
  );

  if (
    Math.abs(
      currentTimestamp - timestampSeconds,
    ) > toleranceSeconds
  ) {
    throw new Error(
      "Webhook timestamp has expired.",
    );
  }

  // The provider must sign this exact format.
  const signedPayload =
    `${timestamp}.${rawBody}`;

  const expectedSignature =
    await calculateHmacSha256(
      secret,
      signedPayload,
    );

  const receivedSignature =
    decodeHex(signature);

  if (
    !constantTimeEqual(
      expectedSignature,
      receivedSignature,
    )
  ) {
    throw new Error(
      "Webhook signature verification failed.",
    );
  }

  return {
    timestamp: timestampSeconds,
    body: rawBody,
    signature,
  };
}

// ==========================================================
// WEBHOOK EVENT VALIDATION
// ==========================================================

export interface PaymentWebhookEvent {
  id: string;
  type: string;
  created_at?: string;
  data: Record<string, unknown>;
}

export function parsePaymentWebhookEvent(
  rawBody: string,
): PaymentWebhookEvent {
  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new Error(
      "Webhook payload must contain valid JSON.",
    );
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    Array.isArray(parsed)
  ) {
    throw new Error(
      "Invalid webhook event structure.",
    );
  }

  const event = parsed as Record<string, unknown>;

  if (
    typeof event.id !== "string" ||
    event.id.trim().length === 0
  ) {
    throw new Error(
      "Webhook event ID is required.",
    );
  }

  if (
    typeof event.type !== "string" ||
    event.type.trim().length === 0
  ) {
    throw new Error(
      "Webhook event type is required.",
    );
  }

  if (
    typeof event.data !== "object" ||
    event.data === null ||
    Array.isArray(event.data)
  ) {
    throw new Error(
      "Webhook event data must be an object.",
    );
  }

  return {
    id: event.id,
    type: event.type,
    created_at:
      typeof event.created_at === "string"
        ? event.created_at
        : undefined,
    data: event.data as Record<string, unknown>,
  };
}