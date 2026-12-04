export type BillingSubscriptionStatus =
  | "incomplete"
  | "trialing"
  | "active"
  | "past_due"
  | "paused"
  | "cancelled"
  | "expired";

export type EntitlementSource =
  | "subscription"
  | "trial"
  | "grace_period";

export interface SubscriptionEntitlementContext {
  subscriptionId: string;
  productId: string;
  planId: string;
  status: BillingSubscriptionStatus;

  currentPeriodEnd: string | null;
  trialEnd: string | null;

  /**
   * A scheduled cancellation does not necessarily
   * terminate access before the paid period ends.
   */
  cancelAtPeriodEnd: boolean;

  /**
   * Optional, explicitly configured payment grace period.
   */
  gracePeriodEnd?: string | null;
}

export interface PlanFeatureInput {
  featureId: string;
  productId: string;
  code: string;
  enabled: boolean;
  limitValue: number | null;
  featureIsActive: boolean;
}

export interface ResolvedEntitlement {
  featureId: string;
  productId: string;
  featureCode: string;

  enabled: boolean;
  limit: number | null;

  source: EntitlementSource | null;
  subscriptionId: string;

  validUntil: string | null;
}

export interface EntitlementResolution {
  subscriptionId: string;
  productId: string;
  planId: string;

  subscriptionStatus: BillingSubscriptionStatus;
  subscriptionEligible: boolean;

  resolvedAt: string;
  entitlements: ResolvedEntitlement[];
}

export interface EntitlementResolutionOptions {
  now?: Date;

  /**
   * Past-due access is disabled by default.
   * Enable only when the billing policy explicitly allows it.
   */
  allowPastDueGracePeriod?: boolean;
}

function isValidDate(value: string | null | undefined): boolean {
  if (!value) return false;

  return !Number.isNaN(Date.parse(value));
}

function isFutureDate(
  value: string | null | undefined,
  now: Date,
): boolean {
  return (
    isValidDate(value) &&
    Date.parse(value!) > now.getTime()
  );
}

function validateSubscription(
  subscription: SubscriptionEntitlementContext,
): void {
  if (!subscription.subscriptionId.trim()) {
    throw new Error("Subscription ID is required.");
  }

  if (!subscription.productId.trim()) {
    throw new Error("Product ID is required.");
  }

  if (!subscription.planId.trim()) {
    throw new Error("Plan ID is required.");
  }

  if (
    subscription.currentPeriodEnd &&
    !isValidDate(subscription.currentPeriodEnd)
  ) {
    throw new Error("Invalid subscription period end.");
  }

  if (
    subscription.trialEnd &&
    !isValidDate(subscription.trialEnd)
  ) {
    throw new Error("Invalid subscription trial end.");
  }

  if (
    subscription.gracePeriodEnd &&
    !isValidDate(subscription.gracePeriodEnd)
  ) {
    throw new Error("Invalid subscription grace period end.");
  }
}

function determineAccess(
  subscription: SubscriptionEntitlementContext,
  now: Date,
  allowPastDueGracePeriod: boolean,
): {
  eligible: boolean;
  source: EntitlementSource | null;
  validUntil: string | null;
} {
  switch (subscription.status) {
    case "active": {
      const validUntil = subscription.currentPeriodEnd;

      if (
        validUntil &&
        !isFutureDate(validUntil, now)
      ) {
        return {
          eligible: false,
          source: null,
          validUntil,
        };
      }

      return {
        eligible: true,
        source: "subscription",
        validUntil,
      };
    }

    case "trialing": {
      const validUntil =
        subscription.trialEnd ??
        subscription.currentPeriodEnd;

      if (
        validUntil &&
        !isFutureDate(validUntil, now)
      ) {
        return {
          eligible: false,
          source: null,
          validUntil,
        };
      }

      return {
        eligible: true,
        source: "trial",
        validUntil,
      };
    }

    case "past_due": {
      if (
        !allowPastDueGracePeriod ||
        !isFutureDate(subscription.gracePeriodEnd, now)
      ) {
        return {
          eligible: false,
          source: null,
          validUntil: subscription.gracePeriodEnd ?? null,
        };
      }

      return {
        eligible: true,
        source: "grace_period",
        validUntil: subscription.gracePeriodEnd ?? null,
      };
    }

    case "cancelled": {
      /**
       * Access can continue until the paid period ends
       * when cancellation was scheduled for period end.
       */
      if (
        subscription.cancelAtPeriodEnd &&
        isFutureDate(subscription.currentPeriodEnd, now)
      ) {
        return {
          eligible: true,
          source: "subscription",
          validUntil: subscription.currentPeriodEnd,
        };
      }

      return {
        eligible: false,
        source: null,
        validUntil: subscription.currentPeriodEnd,
      };
    }

    case "incomplete":
    case "paused":
    case "expired":
    default:
      return {
        eligible: false,
        source: null,
        validUntil: null,
      };
  }
}

export function resolveSubscriptionEntitlements(
  subscription: SubscriptionEntitlementContext,
  planFeatures: PlanFeatureInput[],
  options: EntitlementResolutionOptions = {},
): EntitlementResolution {
  validateSubscription(subscription);

  const now = options.now ?? new Date();

  if (Number.isNaN(now.getTime())) {
    throw new Error("Invalid entitlement resolution date.");
  }

  const access = determineAccess(
    subscription,
    now,
    options.allowPastDueGracePeriod ?? false,
  );

  const seenFeatureCodes = new Set<string>();

  const entitlements: ResolvedEntitlement[] =
    planFeatures.map((feature) => {
      if (!feature.featureId.trim()) {
        throw new Error("Feature ID is required.");
      }

      if (!feature.code.trim()) {
        throw new Error("Feature code is required.");
      }

      if (feature.productId !== subscription.productId) {
        throw new Error(
          `Feature ${feature.code} belongs to a different product.`,
        );
      }

      if (seenFeatureCodes.has(feature.code)) {
        throw new Error(
          `Duplicate feature code: ${feature.code}`,
        );
      }

      seenFeatureCodes.add(feature.code);

      if (
        feature.limitValue !== null &&
        (
          !Number.isSafeInteger(feature.limitValue) ||
          feature.limitValue < 0
        )
      ) {
        throw new Error(
          `Invalid limit for feature ${feature.code}.`,
        );
      }

      const enabled =
        access.eligible &&
        feature.featureIsActive &&
        feature.enabled;

      return {
        featureId: feature.featureId,
        productId: feature.productId,
        featureCode: feature.code,

        enabled,
        limit: enabled ? feature.limitValue : null,

        source: enabled ? access.source : null,
        subscriptionId: subscription.subscriptionId,

        validUntil: enabled ? access.validUntil : null,
      };
    });

  return {
    subscriptionId: subscription.subscriptionId,
    productId: subscription.productId,
    planId: subscription.planId,

    subscriptionStatus: subscription.status,
    subscriptionEligible: access.eligible,

    resolvedAt: now.toISOString(),
    entitlements,
  };
}

export function canUseEntitlement(
  resolution: EntitlementResolution,
  featureCode: string,
  now: Date = new Date(),
): {
  allowed: boolean;
  limit: number | null;
  reason:
    | "allowed"
    | "feature_not_found"
    | "feature_disabled"
    | "subscription_expired";
} {
  const feature = resolution.entitlements.find(
    (item) => item.featureCode === featureCode,
  );

  if (!feature) {
    return {
      allowed: false,
      limit: null,
      reason: "feature_not_found",
    };
  }

  if (!feature.enabled) {
    return {
      allowed: false,
      limit: null,
      reason: "feature_disabled",
    };
  }

  if (
    feature.validUntil &&
    (
      !isValidDate(feature.validUntil) ||
      Date.parse(feature.validUntil) <= now.getTime()
    )
  ) {
    return {
      allowed: false,
      limit: null,
      reason: "subscription_expired",
    };
  }

  return {
    allowed: true,
    limit: feature.limit,
    reason: "allowed",
  };
}