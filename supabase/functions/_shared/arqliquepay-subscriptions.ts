// ==========================================================
// ARQLIQUEPAY — SUBSCRIPTION LIFECYCLE ENGINE
// ==========================================================

export type SubscriptionStatus =
  | "incomplete"
  | "trialing"
  | "active"
  | "past_due"
  | "paused"
  | "cancelled"
  | "expired";

export type BillingInterval =
  | "day"
  | "week"
  | "month"
  | "year";

export type SubscriptionEvent =
  | "payment_succeeded"
  | "payment_failed"
  | "trial_started"
  | "trial_ended"
  | "renewal_succeeded"
  | "renewal_failed"
  | "payment_recovered"
  | "pause"
  | "resume"
  | "cancel"
  | "expire";

export interface SubscriptionSnapshot {
  id: string;
  billingAccountId: string;
  productId: string;
  planId: string;

  status: SubscriptionStatus;

  billingInterval: BillingInterval;

  currentPeriodStart: string;
  currentPeriodEnd: string;

  trialEndsAt: string | null;

  cancelAtPeriodEnd: boolean;
  cancelledAt: string | null;

  createdAt: string;
}

export interface SubscriptionTransition {
  previousStatus: SubscriptionStatus;
  nextStatus: SubscriptionStatus;
  event: SubscriptionEvent;
  changed: boolean;
}

// ==========================================================
// STATUS TRANSITIONS
// ==========================================================

const TRANSITIONS: Record<
  SubscriptionStatus,
  Partial<Record<SubscriptionEvent, SubscriptionStatus>>
> = {
  incomplete: {
    payment_succeeded: "active",
    payment_failed: "incomplete",
    trial_started: "trialing",
    cancel: "cancelled",
  },

  trialing: {
    payment_succeeded: "active",
    trial_ended: "expired",
    cancel: "cancelled",
    pause: "paused",
  },

  active: {
    renewal_succeeded: "active",
    renewal_failed: "past_due",
    payment_failed: "past_due",
    cancel: "cancelled",
    pause: "paused",
    expire: "expired",
  },

  past_due: {
    payment_recovered: "active",
    payment_succeeded: "active",
    renewal_succeeded: "active",
    cancel: "cancelled",
    pause: "paused",
    expire: "expired",
  },

  paused: {
    resume: "active",
    cancel: "cancelled",
    expire: "expired",
  },

  cancelled: {
    expire: "expired",
  },

  expired: {},
};

// ==========================================================
// VALIDATE SUBSCRIPTION TRANSITIONS
// ==========================================================

export function transitionSubscription(
  current: SubscriptionStatus,
  event: SubscriptionEvent,
): SubscriptionTransition {
  const next = TRANSITIONS[current][event];

  if (!next) {
    throw new Error(
      `Invalid subscription transition: ${current} + ${event}.`,
    );
  }

  return {
    previousStatus: current,
    nextStatus: next,
    event,
    changed: current !== next,
  };
}

// ==========================================================
// DATE VALIDATION
// ==========================================================

function parseDate(
  value: string,
  field: string,
): Date {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error(
      `${field} must be a valid date.`,
    );
  }

  return date;
}

// ==========================================================
// BILLING DATE CALCULATION
// ==========================================================

export function calculateNextBillingDate(
  currentPeriodEnd: string,
  interval: BillingInterval,
  anchorDay?: number,
): string {
  const current = parseDate(
    currentPeriodEnd,
    "currentPeriodEnd",
  );

  const next = new Date(current);

  switch (interval) {
    case "day":
      next.setUTCDate(next.getUTCDate() + 1);
      break;

    case "week":
      next.setUTCDate(next.getUTCDate() + 7);
      break;

    case "month": {
      const day = anchorDay ?? current.getUTCDate();

      if (
        !Number.isInteger(day) ||
        day < 1 ||
        day > 31
      ) {
        throw new Error(
          "Monthly billing anchor must be between 1 and 31.",
        );
      }

      const targetMonth =
        current.getUTCMonth() + 1;

      const targetYear =
        current.getUTCFullYear() +
        Math.floor(targetMonth / 12);

      const normalizedMonth = targetMonth % 12;

      const lastDay = new Date(
        Date.UTC(
          targetYear,
          normalizedMonth + 1,
          0,
        ),
      ).getUTCDate();

      next.setUTCFullYear(
        targetYear,
        normalizedMonth,
        Math.min(day, lastDay),
      );

      break;
    }

    case "year": {
      const month = current.getUTCMonth();
      const day = current.getUTCDate();

      const targetYear =
        current.getUTCFullYear() + 1;

      const lastDay = new Date(
        Date.UTC(targetYear, month + 1, 0),
      ).getUTCDate();

      next.setUTCFullYear(
        targetYear,
        month,
        Math.min(day, lastDay),
      );

      break;
    }

    default:
      throw new Error(
        "Unsupported billing interval.",
      );
  }

  return next.toISOString();
}

// ==========================================================
// TRIAL VALIDATION
// ==========================================================

export function calculateTrialEnd(
  trialStart: string,
  trialDays: number,
): string {
  const start = parseDate(
    trialStart,
    "trialStart",
  );

  if (
    !Number.isInteger(trialDays) ||
    trialDays < 1 ||
    trialDays > 365
  ) {
    throw new Error(
      "Trial duration must be between 1 and 365 days.",
    );
  }

  start.setUTCDate(
    start.getUTCDate() + trialDays,
  );

  return start.toISOString();
}

// ==========================================================
// SUBSCRIPTION CANCELLATION
// ==========================================================

export interface CancellationDecision {
  cancelImmediately: boolean;
  cancelAtPeriodEnd: boolean;
  effectiveAt: string;
}

export function scheduleSubscriptionCancellation(
  currentPeriodEnd: string,
  immediate = false,
  now = new Date(),
): CancellationDecision {
  const periodEnd = parseDate(
    currentPeriodEnd,
    "currentPeriodEnd",
  );

  if (periodEnd.getTime() <= now.getTime()) {
    return {
      cancelImmediately: true,
      cancelAtPeriodEnd: false,
      effectiveAt: now.toISOString(),
    };
  }

  if (immediate) {
    return {
      cancelImmediately: true,
      cancelAtPeriodEnd: false,
      effectiveAt: now.toISOString(),
    };
  }

  return {
    cancelImmediately: false,
    cancelAtPeriodEnd: true,
    effectiveAt: periodEnd.toISOString(),
  };
}

// ==========================================================
// PAYMENT RETRY SCHEDULE
// ==========================================================

export interface RetryPolicy {
  maxAttempts: number;
  initialDelayMinutes: number;
  maximumDelayMinutes: number;
}

export function calculatePaymentRetryAt(
  attempt: number,
  policy: RetryPolicy,
  now = new Date(),
): string | null {
  if (
    !Number.isInteger(attempt) ||
    attempt < 1
  ) {
    throw new Error(
      "Retry attempt must be a positive integer.",
    );
  }

  if (
    !Number.isInteger(policy.maxAttempts) ||
    policy.maxAttempts < 1 ||
    !Number.isInteger(policy.initialDelayMinutes) ||
    policy.initialDelayMinutes < 1 ||
    !Number.isInteger(policy.maximumDelayMinutes) ||
    policy.maximumDelayMinutes < policy.initialDelayMinutes
  ) {
    throw new Error(
      "Invalid payment retry policy.",
    );
  }

  if (attempt >= policy.maxAttempts) {
    return null;
  }

  const delayMinutes = Math.min(
    policy.initialDelayMinutes *
      Math.pow(2, attempt - 1),
    policy.maximumDelayMinutes,
  );

  const retryAt = new Date(
    now.getTime() +
      delayMinutes * 60 * 1000,
  );

  return retryAt.toISOString();
}

// ==========================================================
// PLAN CHANGE DECISION
// ==========================================================

export type PlanChangeType =
  | "upgrade"
  | "downgrade"
  | "no_change";

export interface PlanChangeDecision {
  changeType: PlanChangeType;
  effectiveImmediately: boolean;
  effectiveAt: string;
}

export function determinePlanChange(
  currentPriceMinor: number,
  newPriceMinor: number,
  currentPeriodEnd: string,
  now = new Date(),
): PlanChangeDecision {
  if (
    !Number.isSafeInteger(currentPriceMinor) ||
    !Number.isSafeInteger(newPriceMinor) ||
    currentPriceMinor < 0 ||
    newPriceMinor < 0
  ) {
    throw new Error(
      "Plan prices must be non-negative safe integers.",
    );
  }

  const periodEnd = parseDate(
    currentPeriodEnd,
    "currentPeriodEnd",
  );

  if (currentPriceMinor === newPriceMinor) {
    return {
      changeType: "no_change",
      effectiveImmediately: false,
      effectiveAt: periodEnd.toISOString(),
    };
  }

  if (newPriceMinor > currentPriceMinor) {
    return {
      changeType: "upgrade",
      effectiveImmediately: true,
      effectiveAt: now.toISOString(),
    };
  }

  return {
    changeType: "downgrade",
    effectiveImmediately: false,
    effectiveAt: periodEnd.toISOString(),
  };
}

// ==========================================================
// SUBSCRIPTION PERIOD VALIDATION
// ==========================================================

export function validateSubscriptionPeriod(
  start: string,
  end: string,
): void {
  const periodStart = parseDate(
    start,
    "currentPeriodStart",
  );

  const periodEnd = parseDate(
    end,
    "currentPeriodEnd",
  );

  if (
    periodEnd.getTime() <= periodStart.getTime()
  ) {
    throw new Error(
      "Subscription period end must be after its start.",
    );
  }
}