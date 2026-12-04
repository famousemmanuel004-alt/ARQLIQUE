import { createClient } from
  "https://esm.sh/@supabase/supabase-js@2";

import {
  getPaymentProvider,
} from "../_shared/arqliquepay-payment-providers.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  },
);

function json(
  data: unknown,
  status = 200,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }

  try {
    const provider = getPaymentProvider("flutterwave");

    const signatureValid =
      await provider.verifyWebhook(request);

    if (!signatureValid) {
      return json({ error: "Invalid webhook signature." }, 401);
    }

    const event = await request.json();

    if (
      event?.event !== "charge.completed" ||
      !event?.data?.id ||
      !event?.data?.tx_ref
    ) {
      // Acknowledge unrelated events without processing them.
      return json({ received: true });
    }

    const reference = String(event.data.tx_ref);
    const providerTransactionId = String(event.data.id);

    const { data: transaction, error: lookupError } =
      await supabase
        .from("arqliquepay_transactions")
        .select("*")
        .eq("transaction_reference", reference)
        .eq("provider_code", "flutterwave")
        .maybeSingle();

    if (lookupError) {
      console.error("Webhook transaction lookup failed:", lookupError);
      return json({ error: "Transaction lookup failed." }, 500);
    }

    if (!transaction) {
      // Unknown references must not be credited.
      return json({ received: true });
    }

    if (transaction.status === "successful") {
      return json({
        received: true,
        already_processed: true,
      });
    }

    if (transaction.status !== "pending") {
      return json({ received: true });
    }

    const decimals = new Intl.NumberFormat("en", {
      style: "currency",
      currency: transaction.currency,
    }).resolvedOptions().maximumFractionDigits;

    const expectedAmount =
      Number(transaction.amount_minor) /
      Math.pow(10, decimals);

    const verified = await provider.verifyPayment({
      providerTransactionId,
      expectedReference: transaction.transaction_reference,
      expectedAmount,
      expectedCurrency: transaction.currency,
    });

    const verifiedMinor = Math.round(
      verified.amount * Math.pow(10, decimals),
    );

    if (
      !verified.successful ||
      verifiedMinor !== Number(transaction.amount_minor) ||
      verified.currency !== transaction.currency
    ) {
      console.warn(
        "Flutterwave webhook did not pass transaction verification.",
        reference,
      );

      return json({
        received: true,
        verified: false,
      });
    }

    const { error: settlementError } =
      await supabase.rpc(
        "arqliquepay_finalize_payment",
        {
          p_transaction_id: transaction.id,
          p_provider_transaction_id:
            verified.providerTransactionId,
        },
      );

    if (settlementError) {
      console.error("Webhook settlement failed:", settlementError);
      return json({ error: "Settlement failed." }, 500);
    }

    return json({
      received: true,
      settled: true,
      transaction_reference: reference,
    });

  } catch (error) {
    console.error("ARQLIQUEPAY webhook error:", error);

    return json({
      error: "Webhook processing failed.",
    }, 500);
  }
});