import { createClient } from
  "https://esm.sh/@supabase/supabase-js@2";

import type { ApiContext } from "./router.ts";

import {
  getPaymentProvider,
} from "../_shared/arqliquepay-payment-providers.ts";

// ============================================================
// CONFIGURATION
// ============================================================

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SERVICE_ROLE_KEY = Deno.env.get(
  "SUPABASE_SERVICE_ROLE_KEY",
);

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  throw new Error(
    "ARQLIQUEPAY payment service configuration is missing.",
  );
}

const supabase = createClient(
  SUPABASE_URL,
  SERVICE_ROLE_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  },
);

const BASE = "/api/v1/arqliquepay";

const DEFAULT_PROVIDER = "flutterwave";

const MAX_IDEMPOTENCY_LENGTH = 150;

// ============================================================
// TYPES
// ============================================================

type PaymentTransaction = {
  id: string;
  billing_account_id: string;
  recipient_account_id: string | null;
  invoice_id: string | null;
  transaction_reference: string;
  idempotency_key: string;
  transaction_type: string;
  status: string;
  currency: string;
  amount_minor: number;
  provider_code: string | null;
  provider_transaction_id: string | null;
  description: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

type Invoice = {
  id: string;
  billing_account_id: string;
  seller_account_id: string | null;
  invoice_number: string;
  status: string;
  currency: string;
  amount_due_minor: number;
};

type Account = {
  email: string | null;
  display_name: string;
};

type VerifiedTransactionResult = {
  successful: boolean;
  providerTransactionId: string;
};

// ============================================================
// RESPONSE HELPERS
// ============================================================

function response(
  data: unknown,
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
  data: Record<string, unknown>,
  status = 200,
): Response {
  return response({
    success: true,
    ...data,
  }, status);
}

function error(
  message: string,
  status = 400,
): Response {
  return response({
    success: false,
    error: message,
  }, status);
}

// ============================================================
// VALIDATION HELPERS
// ============================================================

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      .test(value);
}

function safeInteger(value: unknown): number {
  const number = Number(value);

  if (!Number.isSafeInteger(number)) {
    return 0;
  }

  return number;
}

function validCurrency(value: unknown): value is string {
  return typeof value === "string" &&
    /^[A-Z]{3}$/.test(value);
}

function currencyDecimals(currency: string): number {
  if (!validCurrency(currency)) {
    throw new Error("Invalid currency.");
  }

  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    }).resolvedOptions().maximumFractionDigits;
  } catch {
    throw new Error("Unsupported currency.");
  }
}

function minorToMajor(
  amountMinor: number,
  currency: string,
): number {
  if (
    !Number.isSafeInteger(amountMinor) ||
    amountMinor <= 0
  ) {
    throw new Error("Invalid transaction amount.");
  }

  const amount = amountMinor /
    Math.pow(10, currencyDecimals(currency));

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Invalid transaction amount.");
  }

  return amount;
}

function majorToMinor(
  amount: number,
  currency: string,
): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Invalid provider amount.");
  }

  const result = Math.round(
    amount * Math.pow(10, currencyDecimals(currency)),
  );

  if (!Number.isSafeInteger(result)) {
    throw new Error("Invalid provider amount.");
  }

  return result;
}

function validIdempotencyKey(
  value: unknown,
): value is string {
  return typeof value === "string" &&
    value.length >= 8 &&
    value.length <= MAX_IDEMPOTENCY_LENGTH &&
    /^[a-zA-Z0-9._:-]+$/.test(value);
}

function normalizePath(pathname: string): string {
  return pathname
    .replace(
      /^\/functions\/v1\/api(?=\/|$)/,
      "/api",
    )
    .replace(
      /^\/v1(?=\/|$)/,
      "/api/v1",
    )
    .replace(/\/+$/, "") || "/";
}

async function readJsonBody(
  request: Request,
): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return null;
    }

    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

// ============================================================
// ACCOUNT AUTHORIZATION
// ============================================================

async function requireMembership(
  accountId: string,
  userId: string,
) {
  if (!isUuid(accountId) || !isUuid(userId)) {
    return {
      data: null,
      error: null,
    };
  }

  return await supabase
    .from("arqliquepay_account_members")
    .select("id,role,status")
    .eq("account_id", accountId)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
}

// ============================================================
// DATABASE HELPERS
// ============================================================

async function getTransaction(
  transactionId: string,
) {
  return await supabase
    .from("arqliquepay_transactions")
    .select(`
      id,
      billing_account_id,
      recipient_account_id,
      invoice_id,
      transaction_reference,
      idempotency_key,
      transaction_type,
      status,
      currency,
      amount_minor,
      provider_code,
      provider_transaction_id,
      description,
      metadata,
      created_at
    `)
    .eq("id", transactionId)
    .maybeSingle();
}

async function getInvoice(
  invoiceId: string,
) {
  return await supabase
    .from("arqliquepay_invoices")
    .select(`
      id,
      billing_account_id,
      seller_account_id,
      invoice_number,
      status,
      currency,
      amount_due_minor
    `)
    .eq("id", invoiceId)
    .maybeSingle();
}

async function getBillingAccount(
  accountId: string,
) {
  return await supabase
    .from("arqliquepay_accounts")
    .select("email,display_name")
    .eq("id", accountId)
    .maybeSingle();
}

// ============================================================
// PAYMENT SETTLEMENT
// ============================================================

async function settleVerifiedTransaction(
  transaction: PaymentTransaction,
  providerTransactionId: string,
): Promise<boolean> {
  if (
    !providerTransactionId ||
    providerTransactionId.length > 200
  ) {
    throw new Error(
      "Invalid provider transaction identifier.",
    );
  }

  if (transaction.status === "successful") {
    return true;
  }

  if (transaction.status !== "pending") {
    throw new Error(
      "Transaction is not eligible for settlement.",
    );
  }

  const { data, error: settlementError } =
    await supabase.rpc(
      "arqliquepay_finalize_payment",
      {
        p_transaction_id: transaction.id,
        p_provider_transaction_id: providerTransactionId,
      },
    );

  if (settlementError) {
    console.error(
      "ARQLIQUEPAY settlement error:",
      settlementError,
    );

    throw new Error(
      "Payment settlement failed.",
    );
  }

  if (data !== true) {
    throw new Error(
      "Payment settlement was not confirmed.",
    );
  }

  const { data: updated, error: refreshError } =
    await getTransaction(transaction.id);

  if (refreshError || !updated) {
    throw new Error(
      "Could not confirm the settled transaction.",
    );
  }

  if (updated.status !== "successful") {
    throw new Error(
      "Transaction has not reached successful status.",
    );
  }

  return true;
}

// ============================================================
// EXISTING IDEMPOTENT TRANSACTION
// ============================================================

async function findExistingTransaction(
  accountId: string,
  idempotencyKey: string,
) {
  return await supabase
    .from("arqliquepay_transactions")
    .select("*")
    .eq("billing_account_id", accountId)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
}

// ============================================================
// CHECKOUT CREATION
// ============================================================

async function createCheckout(
  context: ApiContext,
): Promise<Response> {
  const body = await readJsonBody(context.req);

  if (!body) {
    return error("Invalid request body.");
  }

  const invoiceId = body.invoice_id;
  const idempotencyKey = body.idempotency_key;

  if (!isUuid(invoiceId)) {
    return error("A valid invoice ID is required.");
  }

  if (!validIdempotencyKey(idempotencyKey)) {
    return error("Invalid idempotency key.");
  }

  // ----------------------------------------------------------
  // 1. Retrieve invoice
  // ----------------------------------------------------------

  const {
    data: invoice,
    error: invoiceError,
  } = await getInvoice(invoiceId);

  if (invoiceError) {
    console.error("Invoice lookup failed:", invoiceError);
    return error("Could not retrieve invoice.", 500);
  }

  if (!invoice) {
    return error("Invoice not found.", 404);
  }

  const typedInvoice = invoice as Invoice;

  // ----------------------------------------------------------
  // 2. Verify account membership
  // ----------------------------------------------------------

  const { data: membership, error: membershipError } =
    await requireMembership(
      typedInvoice.billing_account_id,
      context.user.id,
    );

  if (membershipError) {
    console.error(
      "Account membership lookup failed:",
      membershipError,
    );

    return error("Could not verify account access.", 500);
  }

  if (!membership) {
    return error(
      "You do not have access to this invoice.",
      403,
    );
  }

  // ----------------------------------------------------------
  // 3. Validate invoice balance
  // ----------------------------------------------------------

  const amountMinor = safeInteger(
    typedInvoice.amount_due_minor,
  );

  if (amountMinor <= 0) {
    return error(
      "This invoice has no outstanding balance.",
      409,
    );
  }

  if (!validCurrency(typedInvoice.currency)) {
    return error("Invoice currency is invalid.", 500);
  }

  if (
    typedInvoice.status === "paid" ||
    typedInvoice.status === "cancelled" ||
    typedInvoice.status === "void"
  ) {
    return error(
      "This invoice cannot receive another payment.",
      409,
    );
  }

  // ----------------------------------------------------------
  // 4. Check idempotency
  // ----------------------------------------------------------

  const {
    data: existing,
    error: existingError,
  } = await findExistingTransaction(
    typedInvoice.billing_account_id,
    idempotencyKey,
  );

  if (existingError) {
    console.error(
      "Idempotency lookup failed:",
      existingError,
    );

    return error(
      "Could not verify the payment request.",
      500,
    );
  }

  if (existing) {
    if (
      existing.invoice_id !== typedInvoice.id ||
      Number(existing.amount_minor) !== amountMinor
    ) {
      return error(
        "This idempotency key belongs to another payment request.",
        409,
      );
    }

    if (existing.status === "successful") {
      return success({
        already_paid: true,
        transaction: existing,
      });
    }

    if (existing.status !== "pending") {
      return error(
        "This transaction cannot be reused.",
        409,
      );
    }

    // We intentionally do not create another provider checkout.
    // The existing transaction must first be verified.
    return error(
      "A transaction already exists for this request. Verify its payment status before retrying.",
      409,
    );
  }

  // ----------------------------------------------------------
  // 5. Validate account contact details
  // ----------------------------------------------------------

  const {
    data: account,
    error: accountError,
  } = await getBillingAccount(
    typedInvoice.billing_account_id,
  );

  if (accountError) {
    console.error(
      "Billing account lookup failed:",
      accountError,
    );

    return error(
      "Could not retrieve billing account information.",
      500,
    );
  }

  const typedAccount = account as Account | null;

  if (
    !typedAccount?.email ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
      typedAccount.email,
    )
  ) {
    return error(
      "The billing account needs a valid email address.",
      422,
    );
  }

  // ----------------------------------------------------------
  // 6. Create internal transaction
  // ----------------------------------------------------------

  const transactionReference =
    `ARQ-${crypto.randomUUID().toUpperCase()}`;

  const { data: transaction, error: insertError } =
    await supabase
      .from("arqliquepay_transactions")
      .insert({
        billing_account_id:
          typedInvoice.billing_account_id,

        recipient_account_id:
          typedInvoice.seller_account_id,

        invoice_id: typedInvoice.id,

        transaction_reference:
          transactionReference,

        idempotency_key: idempotencyKey,

        transaction_type: "invoice_payment",

        status: "pending",

        currency: typedInvoice.currency,

        amount_minor: amountMinor,

        provider_code: DEFAULT_PROVIDER,

        description:
          `Payment for invoice ${typedInvoice.invoice_number}`,

        metadata: {
          source: "arqliquepay",
          invoice_number: typedInvoice.invoice_number,
        },
      })
      .select()
      .single();

  if (insertError || !transaction) {
    console.error(
      "Transaction creation failed:",
      insertError,
    );

    return error(
      "Could not create payment transaction.",
      500,
    );
  }

  // ----------------------------------------------------------
  // 7. Create provider checkout
  // ----------------------------------------------------------

  try {
    const provider = getPaymentProvider(
      DEFAULT_PROVIDER,
    );

    const redirectUrl = Deno.env.get(
      "ARQLIQUEPAY_CHECKOUT_REDIRECT_URL",
    );

    if (!redirectUrl) {
      throw new Error(
        "Checkout redirect URL is not configured.",
      );
    }

    const checkout = await provider.createCheckout({
      transactionReference,

      amount: minorToMajor(
        amountMinor,
        typedInvoice.currency,
      ),

      currency: typedInvoice.currency,

      redirectUrl,

      customer: {
        email: typedAccount.email,
        name: typedAccount.display_name,
      },

      description:
        `ARQLIQUEPAY invoice ${typedInvoice.invoice_number}`,
    });

    if (!checkout.checkoutUrl) {
      throw new Error(
        "Payment provider did not return a checkout URL.",
      );
    }

    let checkoutUrl: URL;

    try {
      checkoutUrl = new URL(checkout.checkoutUrl);
    } catch {
      throw new Error(
        "Payment provider returned an invalid checkout URL.",
      );
    }

    if (
      checkoutUrl.protocol !== "https:" ||
      checkoutUrl.hostname !== "checkout.flutterwave.com"
    ) {
      throw new Error(
        "Payment provider returned an untrusted checkout URL.",
      );
    }

    return success({
      transaction_id: transaction.id,

      transaction_reference:
        transactionReference,

      checkout_url: checkoutUrl.toString(),

      provider: checkout.provider,

      amount_minor: amountMinor,

      currency: typedInvoice.currency,
    }, 201);

  } catch (checkoutError) {
    console.error(
      "Checkout creation failed:",
      checkoutError,
    );

    // Preserve pending state.
    // A provider timeout does not prove that checkout creation failed.

    return error(
      "Checkout could not be confirmed. Check the transaction before retrying.",
      502,
    );
  }
}

// ============================================================
// VERIFY PAYMENT
// ============================================================

async function verifyPayment(
  context: ApiContext,
): Promise<Response> {
  const body = await readJsonBody(context.req);

  if (!body) {
    return error("Invalid request body.");
  }

  const transactionId = body.transaction_id;
  const providerTransactionId =
    body.provider_transaction_id;

  if (!isUuid(transactionId)) {
    return error("Invalid transaction ID.");
  }

  if (
    typeof providerTransactionId !== "string" ||
    !/^\d+$/.test(providerTransactionId) ||
    providerTransactionId.length > 100
  ) {
    return error(
      "Invalid provider transaction ID.",
    );
  }

  // ----------------------------------------------------------
  // 1. Retrieve transaction
  // ----------------------------------------------------------

  const {
    data: transaction,
    error: transactionError,
  } = await getTransaction(transactionId);

  if (transactionError) {
    console.error(
      "Transaction lookup failed:",
      transactionError,
    );

    return error(
      "Could not retrieve transaction.",
      500,
    );
  }

  if (!transaction) {
    return error("Transaction not found.", 404);
  }

  const typedTransaction =
    transaction as PaymentTransaction;

  // ----------------------------------------------------------
  // 2. Verify account membership
  // ----------------------------------------------------------

  const {
    data: membership,
    error: membershipError,
  } = await requireMembership(
    typedTransaction.billing_account_id,
    context.user.id,
  );

  if (membershipError) {
    return error(
      "Could not verify account access.",
      500,
    );
  }

  if (!membership) {
    return error("Access denied.", 403);
  }

  // ----------------------------------------------------------
  // 3. Handle already-settled transaction
  // ----------------------------------------------------------

  if (typedTransaction.status === "successful") {
    return success({
      already_verified: true,
      transaction: typedTransaction,
    });
  }

  if (typedTransaction.status !== "pending") {
    return error(
      "Transaction is not pending.",
      409,
    );
  }

  // ----------------------------------------------------------
  // 4. Validate provider
  // ----------------------------------------------------------

  const providerCode =
    typedTransaction.provider_code ?? DEFAULT_PROVIDER;

  if (providerCode !== DEFAULT_PROVIDER) {
    return error(
      "Unsupported payment provider.",
      400,
    );
  }

  try {
    const provider = getPaymentProvider(providerCode);

    const expectedAmount = minorToMajor(
      safeInteger(typedTransaction.amount_minor),
      typedTransaction.currency,
    );

    // --------------------------------------------------------
    // 5. Verify with provider
    // --------------------------------------------------------

    const verified = await provider.verifyPayment({
      providerTransactionId,

      expectedReference:
        typedTransaction.transaction_reference,

      expectedAmount,

      expectedCurrency:
        typedTransaction.currency,
    });

    const verifiedMinor = majorToMinor(
      verified.amount,
      typedTransaction.currency,
    );

    if (
      !verified.successful ||
      verifiedMinor !==
        safeInteger(typedTransaction.amount_minor) ||
      verified.currency !== typedTransaction.currency
    ) {
      return error(
        "The payment could not be verified.",
        409,
      );
    }

    if (!verified.providerTransactionId) {
      return error(
        "The provider did not confirm a transaction identifier.",
        409,
      );
    }

    // --------------------------------------------------------
    // 6. Finalize database transaction
    // --------------------------------------------------------

    const settled = await settleVerifiedTransaction(
      typedTransaction,
      verified.providerTransactionId,
    );

    if (!settled) {
      return error(
        "Payment settlement was not confirmed.",
        500,
      );
    }

    // --------------------------------------------------------
    // 7. Return verified transaction
    // --------------------------------------------------------

    const {
      data: updated,
      error: updatedError,
    } = await getTransaction(
      typedTransaction.id,
    );

    if (updatedError || !updated) {
      return error(
        "Payment was settled, but transaction confirmation could not be retrieved.",
        500,
      );
    }

    if (updated.status !== "successful") {
      return error(
        "Payment settlement is still being confirmed.",
        409,
      );
    }

    return success({
      verified: true,
      transaction: updated,
    });

  } catch (verificationError) {
    console.error(
      "Payment verification failed:",
      verificationError,
    );

    return error(
      "Payment verification is temporarily unavailable.",
      502,
    );
  }
}

// ============================================================
// TRANSACTION HISTORY
// ============================================================

async function listTransactions(
  context: ApiContext,
): Promise<Response> {
  const url = new URL(context.req.url);

  const accountId =
    url.searchParams.get("account_id");

  if (!accountId || !isUuid(accountId)) {
    return error(
      "A valid account_id is required.",
    );
  }

  // ----------------------------------------------------------
  // Verify membership
  // ----------------------------------------------------------

  const {
    data: membership,
    error: membershipError,
  } = await requireMembership(
    accountId,
    context.user.id,
  );

  if (membershipError) {
    return error(
      "Could not verify account access.",
      500,
    );
  }

  if (!membership) {
    return error("Access denied.", 403);
  }

  // ----------------------------------------------------------
  // Pagination
  // ----------------------------------------------------------

  const rawLimit = Number(
    url.searchParams.get("limit") ?? 25,
  );

  const limit = Number.isInteger(rawLimit)
    ? Math.min(Math.max(rawLimit, 1), 100)
    : 25;

  // ----------------------------------------------------------
  // Retrieve transactions
  // ----------------------------------------------------------

  const {
    data,
    error: queryError,
  } = await supabase
    .from("arqliquepay_transactions")
    .select(`
      id,
      billing_account_id,
      recipient_account_id,
      invoice_id,
      transaction_reference,
      transaction_type,
      status,
      currency,
      amount_minor,
      provider_code,
      provider_transaction_id,
      description,
      initiated_at,
      completed_at,
      created_at
    `)
    .eq("billing_account_id", accountId)
    .order("created_at", {
      ascending: false,
    })
    .limit(limit);

  if (queryError) {
    console.error(
      "Transaction listing failed:",
      queryError,
    );

    return error(
      "Could not retrieve transactions.",
      500,
    );
  }

  return success({
    transactions: data ?? [],
    pagination: {
      limit,
      returned: data?.length ?? 0,
    },
  });
}

// ============================================================
// MAIN ROUTE HANDLER
// ============================================================

export async function handleArqliquepayPaymentsRoute(
  context: ApiContext,
): Promise<Response | null> {
  const path = normalizePath(
    new URL(context.req.url).pathname,
  );

  const method = context.req.method.toUpperCase();

  try {
    if (
      path === `${BASE}/payments/checkout` &&
      method === "POST"
    ) {
      return await createCheckout(context);
    }

    if (
      path === `${BASE}/payments/verify` &&
      method === "POST"
    ) {
      return await verifyPayment(context);
    }

    if (
      path === `${BASE}/transactions` &&
      method === "GET"
    ) {
      return await listTransactions(context);
    }

    return null;

  } catch (routeError) {
    console.error(
      "ARQLIQUEPAY payment route error:",
      routeError,
    );

    return error(
      "Payment service encountered an internal error.",
      500,
    );
  }
}