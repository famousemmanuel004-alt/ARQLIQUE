/**
 * ARQLIQUEPAY
 * Provider-independent payment integration layer.
 *
 * First provider: Flutterwave
 *
 * Responsibilities:
 * - Hosted checkout creation
 * - Server-side transaction verification
 * - Webhook signature verification
 * - Provider-independent adapter contract
 *
 * Never expose provider secret keys to the frontend.
 */

export type PaymentCustomer = {
  email: string;
  name?: string;
  phoneNumber?: string;
};

export type CreateCheckoutInput = {
  transactionReference: string;
  amount: number;
  currency: string;
  redirectUrl: string;
  customer: PaymentCustomer;
  description?: string;
};

export type CheckoutResult = {
  provider: string;
  transactionReference: string;
  checkoutUrl: string;
};

export type VerifyPaymentInput = {
  providerTransactionId: string;
  expectedReference: string;
  expectedAmount: number;
  expectedCurrency: string;
};

export type VerifiedPayment = {
  provider: string;
  providerTransactionId: string;
  transactionReference: string;
  status: string;
  amount: number;
  currency: string;
  successful: boolean;
};

export interface PaymentProviderAdapter {
  readonly code: string;

  createCheckout(
    input: CreateCheckoutInput,
  ): Promise<CheckoutResult>;

  verifyPayment(
    input: VerifyPaymentInput,
  ): Promise<VerifiedPayment>;

  verifyWebhook(request: Request): Promise<boolean>;
}

type FlutterwaveResponse<T> = {
  status?: string;
  message?: string;
  data?: T;
};

type FlutterwaveCheckoutData = {
  link?: string;
};

type FlutterwaveTransactionData = {
  id?: number;
  tx_ref?: string;
  status?: string;
  amount?: number;
  currency?: string;
};

function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim();

  if (!value) {
    throw new Error(`Missing server configuration: ${name}`);
  }

  return value;
}

function safeString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function safeNumber(value: unknown): number {
  const result = Number(value);

  if (!Number.isFinite(result)) {
    return 0;
  }

  return result;
}

function constantTimeEqual(
  first: string,
  second: string,
): boolean {
  const encoder = new TextEncoder();

  const a = encoder.encode(first);
  const b = encoder.encode(second);

  if (a.length !== b.length) {
    return false;
  }

  let difference = 0;

  for (let index = 0; index < a.length; index++) {
    difference |= a[index] ^ b[index];
  }

  return difference === 0;
}

async function flutterwaveRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const secretKey = requiredEnv("FLUTTERWAVE_SECRET_KEY");

  const response = await fetch(
    `https://api.flutterwave.com/v3${path}`,
    {
      ...options,
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        ...options.headers,
      },
    },
  );

  const result = await response.json().catch(() => null);

  if (!response.ok || !result) {
    console.error(
      "Flutterwave API request failed:",
      response.status,
    );

    throw new Error("Payment provider request failed.");
  }

  if (result.status !== "success") {
    console.error(
      "Flutterwave returned an unsuccessful response:",
      result.message,
    );

    throw new Error("Payment provider could not complete the request.");
  }

  return result as T;
}

/**
 * FLUTTERWAVE ADAPTER
 */
export class FlutterwaveAdapter
  implements PaymentProviderAdapter {
  readonly code = "flutterwave";

  async createCheckout(
    input: CreateCheckoutInput,
  ): Promise<CheckoutResult> {
    if (
      !input.transactionReference ||
      input.transactionReference.length > 100
    ) {
      throw new Error("Invalid transaction reference.");
    }

    if (
      !Number.isFinite(input.amount) ||
      input.amount <= 0
    ) {
      throw new Error("Invalid payment amount.");
    }

    const currency = input.currency.toUpperCase();

    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new Error("Invalid payment currency.");
    }

    if (
      !input.customer.email ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
        input.customer.email,
      )
    ) {
      throw new Error("A valid customer email is required.");
    }

    let redirectUrl: URL;

    try {
      redirectUrl = new URL(input.redirectUrl);
    } catch {
      throw new Error("Invalid payment redirect URL.");
    }

    if (redirectUrl.protocol !== "https:") {
      throw new Error("Payment redirect URL must use HTTPS.");
    }

    const environment = Deno.env.get(
      "FLUTTERWAVE_ENV",
    )?.trim().toLowerCase() ?? "sandbox";

    if (
      environment === "live" &&
      Deno.env.get("ARQLIQUEPAY_LIVE_PAYMENTS_ENABLED") !==
        "true"
    ) {
      throw new Error(
        "Live payments have not been enabled for ARQLIQUEPAY.",
      );
    }

    const response =
      await flutterwaveRequest<
        FlutterwaveResponse<FlutterwaveCheckoutData>
      >(
        "/payments",
        {
          method: "POST",
          body: JSON.stringify({
            tx_ref: input.transactionReference,
            amount: input.amount,
            currency,
            redirect_url: input.redirectUrl,
            customer: {
              email: input.customer.email,
              name: input.customer.name,
              phone_number: input.customer.phoneNumber,
            },
            customizations: {
              title: "ARQLIQUEPAY",
              description: input.description ??
                "Secure payment powered by ARQLIQUEPAY",
            },
          }),
        },
      );

    const checkoutUrl = safeString(response.data?.link);

    if (
      !checkoutUrl.startsWith(
        "https://checkout.flutterwave.com/",
      )
    ) {
      throw new Error(
        "Payment provider returned an invalid checkout URL.",
      );
    }

    return {
      provider: this.code,
      transactionReference: input.transactionReference,
      checkoutUrl,
    };
  }

  async verifyPayment(
    input: VerifyPaymentInput,
  ): Promise<VerifiedPayment> {
    if (!/^\d+$/.test(input.providerTransactionId)) {
      throw new Error("Invalid provider transaction ID.");
    }

    const response =
      await flutterwaveRequest<
        FlutterwaveResponse<FlutterwaveTransactionData>
      >(
        `/transactions/${encodeURIComponent(
          input.providerTransactionId,
        )}/verify`,
        {
          method: "GET",
        },
      );

    const data = response.data;

    if (!data) {
      throw new Error(
        "Payment provider returned no transaction details.",
      );
    }

    const reference = safeString(data.tx_ref);
    const status = safeString(data.status).toLowerCase();
    const amount = safeNumber(data.amount);
    const currency = safeString(data.currency).toUpperCase();

    const successful =
      status === "successful" &&
      reference === input.expectedReference &&
      currency === input.expectedCurrency.toUpperCase() &&
      amount >= input.expectedAmount;

    return {
      provider: this.code,
      providerTransactionId: String(data.id ?? ""),
      transactionReference: reference,
      status,
      amount,
      currency,
      successful,
    };
  }

  async verifyWebhook(
    request: Request,
  ): Promise<boolean> {
    const configuredHash = Deno.env.get(
      "FLUTTERWAVE_SECRET_HASH",
    );

    if (!configuredHash) {
      console.error(
        "Flutterwave webhook secret hash is not configured.",
      );

      return false;
    }

    const suppliedHash =
      request.headers.get("verif-hash") ?? "";

    if (!suppliedHash) {
      return false;
    }

    return constantTimeEqual(
      suppliedHash,
      configuredHash,
    );
  }
}

/**
 * PROVIDER REGISTRY
 *
 * Other providers can be registered here later
 * without changing the transaction engine.
 */

const paymentProviders = new Map<
  string,
  PaymentProviderAdapter
>();

paymentProviders.set(
  "flutterwave",
  new FlutterwaveAdapter(),
);

export function getPaymentProvider(
  providerCode: string,
): PaymentProviderAdapter {
  const provider = paymentProviders.get(
    providerCode.toLowerCase(),
  );

  if (!provider) {
    throw new Error("Unsupported payment provider.");
  }

  return provider;
}

export function registerPaymentProvider(
  provider: PaymentProviderAdapter,
): void {
  if (paymentProviders.has(provider.code)) {
    throw new Error(
      `Payment provider already registered: ${provider.code}`,
    );
  }

  paymentProviders.set(provider.code, provider);
}

export function getAvailablePaymentProviders(): string[] {
  return Array.from(paymentProviders.keys());
}