import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { ApiContext } from "./router.ts";

const BASE = "/api/v1/trivia";
const ACTIVATION_DELAY_MS = 10 * 60 * 1000;

type Seller = {
  id: string;
  owner_user_id: string;
  display_name: string;
  slug: string;
  status: string;
  onboarding_status: string;
  created_at: string;
  activation_eligible_at: string | null;
};

type Assessment = {
  account_ownership: boolean;
  store_name: boolean;
  store_slug: boolean;
  seller_status: boolean;
};

function getAdminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!url || !key) {
    throw new Error(
      "Trivia onboarding database configuration is unavailable.",
    );
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function normalizePath(pathname: string): string {
  return pathname.replace(/\/+$/, "") || "/";
}

function getChecks(store: Seller, ownerUserId: string): Assessment {
  return {
    account_ownership:
      store.owner_user_id === ownerUserId,

    store_name:
      typeof store.display_name === "string" &&
      store.display_name.trim().length >= 2 &&
      store.display_name.trim().length <= 120,

    store_slug:
      typeof store.slug === "string" &&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(store.slug),

    seller_status:
      ["pending", "active"].includes(store.status),
  };
}

// ==========================================================
// AUTOMATED SELLER ASSESSMENT
// Assessment does NOT activate stores.
// ==========================================================

export async function assessTriviaSellerOnboarding(
  sellerId: string,
  ownerUserId: string,
) {
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from("trivia_sellers")
    .select(`
      id,
      owner_user_id,
      display_name,
      slug,
      status,
      onboarding_status,
      created_at,
      activation_eligible_at
    `)
    .eq("id", sellerId)
    .maybeSingle();

  if (error) {
    console.error("Trivia onboarding lookup failed:", error);
    throw new Error("Unable to assess this store.");
  }

  if (!data) {
    throw new Error("Store not found.");
  }

  const store = data as Seller;

  if (store.owner_user_id !== ownerUserId) {
    throw new Error("Store ownership verification failed.");
  }

  if (store.status === "suspended") {
    return {
      seller_id: sellerId,
      status: "suspended",
      activated: false,
    };
  }

  if (
    store.onboarding_status === "rejected" ||
    store.onboarding_status === "under_review"
  ) {
    return {
      seller_id: sellerId,
      status: store.onboarding_status,
      activated: false,
    };
  }

  const checks = getChecks(store, ownerUserId);

  const allChecksPassed = Object.values(checks).every(Boolean);
  const now = new Date();

  if (!allChecksPassed) {
    const { error: updateError } = await supabase
      .from("trivia_sellers")
      .update({
        onboarding_status: "pending_checks",
        onboarding_checks: checks,
        onboarding_checked_at: now.toISOString(),
        activation_eligible_at: null,
        restriction_reason:
          "Complete the required store information before activation.",
      })
      .eq("id", sellerId)
      .eq("owner_user_id", ownerUserId)
      .eq("status", "pending");

    if (updateError) {
      console.error(updateError);
      throw new Error("Unable to update onboarding status.");
    }

    await supabase
      .from("trivia_seller_onboarding_events")
      .insert({
        seller_id: sellerId,
        actor_user_id: null,
        event_type: "assessment_completed",
        previous_status: store.onboarding_status,
        new_status: "pending_checks",
        risk_score: 0,
        checks,
        reason: "Required onboarding information is incomplete.",
        metadata: {
          version: 1,
          automated: true,
        },
      });

    return {
      seller_id: sellerId,
      status: "pending_checks",
      checks,
      activated: false,
      activation_eligible_at: null,
    };
  }

  // Existing active sellers remain active.
  if (store.status === "active") {
    const { error: updateError } = await supabase
      .from("trivia_sellers")
      .update({
        onboarding_status: "active",
        onboarding_checks: checks,
        onboarding_checked_at: now.toISOString(),
        onboarding_completed_at: now.toISOString(),
      })
      .eq("id", sellerId)
      .eq("owner_user_id", ownerUserId)
      .eq("status", "active");

    if (updateError) {
      throw new Error("Unable to synchronize seller status.");
    }

    return {
      seller_id: sellerId,
      status: "active",
      checks,
      activated: true,
    };
  }

  // Never reset an existing activation schedule.
  // The eligibility time is measured from registration.
  const registrationTime = new Date(store.created_at).getTime();

  if (!Number.isFinite(registrationTime)) {
    throw new Error("Invalid store registration timestamp.");
  }

  const eligibleAt = store.activation_eligible_at ??
    new Date(
      registrationTime + ACTIVATION_DELAY_MS,
    ).toISOString();

  const { error: updateError } = await supabase
    .from("trivia_sellers")
    .update({
      onboarding_status: "pending_checks",
      onboarding_checks: checks,
      onboarding_checked_at: now.toISOString(),
      activation_eligible_at: eligibleAt,
      restriction_reason: null,
    })
    .eq("id", sellerId)
    .eq("owner_user_id", ownerUserId)
    .eq("status", "pending");

  if (updateError) {
    console.error(updateError);
    throw new Error("Unable to schedule store activation.");
  }

  await supabase
    .from("trivia_seller_onboarding_events")
    .insert({
      seller_id: sellerId,
      actor_user_id: null,
      event_type: "assessment_completed",
      previous_status: store.onboarding_status,
      new_status: "pending_checks",
      risk_score: 0,
      checks,
      reason: "Automated checks passed. Store activation is scheduled.",
      metadata: {
        version: 2,
        automated: true,
        activation_delay_minutes: 10,
        activation_eligible_at: eligibleAt,
      },
    });

  return {
    seller_id: sellerId,
    status: "pending_checks",
    checks,
    activated: false,
    activation_eligible_at: eligibleAt,
    remaining_seconds: Math.max(
      0,
      Math.ceil(
        (new Date(eligibleAt).getTime() - now.getTime()) / 1000,
      ),
    ),
  };
}

// ==========================================================
// BACKGROUND ACTIVATION WORKER
// Called by a trusted scheduled process.
// ==========================================================

export async function processDueTriviaSellerActivations() {
  const supabase = getAdminClient();
  const now = new Date().toISOString();

  const { data: dueSellers, error } = await supabase
    .from("trivia_sellers")
    .select(`
      id,
      owner_user_id,
      status,
      onboarding_status,
      onboarding_checks,
      activation_eligible_at
    `)
    .eq("status", "pending")
    .eq("onboarding_status", "pending_checks")
    .not("activation_eligible_at", "is", null)
    .lte("activation_eligible_at", now)
    .limit(100);

  if (error) {
    console.error("Trivia activation queue lookup failed:", error);
    throw new Error("Unable to retrieve scheduled activations.");
  }

  let activated = 0;
  let skipped = 0;

  for (const seller of dueSellers ?? []) {
    const checks = seller.onboarding_checks as
      | Record<string, unknown>
      | null;

    const checksPassed = Boolean(
      checks &&
      checks.account_ownership === true &&
      checks.store_name === true &&
      checks.store_slug === true &&
      checks.seller_status === true
    );

    if (!checksPassed) {
      skipped++;
      continue;
    }

    // Conditional update makes activation idempotent.
    // A seller can only transition from pending to active once.
    const { data: updated, error: activationError } =
      await supabase
        .from("trivia_sellers")
        .update({
          status: "active",
          onboarding_status: "active",
          onboarding_completed_at: now,
          activated_at: now,
          restriction_reason: null,
        })
        .eq("id", seller.id)
        .eq("status", "pending")
        .eq("onboarding_status", "pending_checks")
        .lte("activation_eligible_at", now)
        .select("id")
        .maybeSingle();

    if (activationError) {
      console.error(
        "Trivia seller activation failed:",
        seller.id,
        activationError,
      );
      skipped++;
      continue;
    }

    // Another worker may already have activated this seller.
    if (!updated) {
      skipped++;
      continue;
    }

    const { error: auditError } = await supabase
      .from("trivia_seller_onboarding_events")
      .insert({
        seller_id: seller.id,
        actor_user_id: null,
        event_type: "automatic_activation",
        previous_status: "pending_checks",
        new_status: "active",
        risk_score: 0,
        checks,
        reason:
          "The scheduled activation period elapsed and the recorded checks passed.",
        metadata: {
          version: 2,
          automated: true,
          activation_delay_minutes: 10,
        },
      });

    if (auditError) {
      console.error(
        "Trivia activation audit event failed:",
        seller.id,
        auditError,
      );
    }

    activated++;
  }

  return {
    processed: (dueSellers ?? []).length,
    activated,
    skipped,
    processed_at: now,
  };
}

// ==========================================================
// OWNER-REQUESTED REASSESSMENT
// ==========================================================

export async function handleTriviaOnboardingRoute(
  context: ApiContext,
  normalizedPath?: string,
): Promise<Response | null> {
  const path = normalizePath(
    normalizedPath ?? new URL(context.req.url).pathname,
  );

  const method = context.req.method.toUpperCase();

  const match = path.match(
    /^\/api\/v1\/trivia\/sellers\/([0-9a-f-]+)\/onboarding\/recheck$/i,
  );

  if (!match) {
    return null;
  }

  if (method !== "POST") {
    return json({
      success: false,
      error: "Method not allowed.",
    }, 405);
  }

  try {
    const result = await assessTriviaSellerOnboarding(
      match[1],
      context.user.id,
    );

    return json({
      success: true,
      message: result.activated
        ? "Your store is already active."
        : "Your store assessment is complete. Activation will occur automatically when eligible.",
      data: result,
    });
  } catch (error) {
    console.error("Trivia onboarding error:", error);

    return json({
      success: false,
      error: error instanceof Error
        ? error.message
        : "Store assessment failed.",
    }, 400);
  }
}