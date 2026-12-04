import {
  resolveSubscriptionEntitlements,
  type EntitlementResolution,
  type PlanFeatureInput,
  type SubscriptionEntitlementContext,
} from "./arqliquepay-entitlements.ts";

export type EntitlementSyncAction =
  | "activate"
  | "update"
  | "suspend"
  | "revoke";

export interface EntitlementSyncEvent {
  eventId: string;
  idempotencyKey: string;

  /**
   * Trusted product catalog identity.
   * productId is the database UUID.
   * productCode is the stable catalog code.
   */
  productId: string;
  productCode: string;

  subscription: SubscriptionEntitlementContext;
  planFeatures: PlanFeatureInput[];

  occurredAt: string;
  action: EntitlementSyncAction;
}

export interface EntitlementSyncCommand {
  eventId: string;
  idempotencyKey: string;

  productId: string;
  productCode: string;

  subscriptionId: string;
  planId: string;

  action: EntitlementSyncAction;

  resolution: EntitlementResolution;
  occurredAt: string;
}

export interface EntitlementSyncResult {
  success: boolean;
  productId: string;
  subscriptionId: string;
  action: EntitlementSyncAction;

  message: string;
  externalReference?: string;
}

export interface ProductEntitlementAdapter {
  readonly productCode: string;

  apply(
    command: EntitlementSyncCommand,
  ): Promise<EntitlementSyncResult>;
}

export interface EntitlementSyncFailure {
  productId: string;
  subscriptionId: string;
  eventId: string;
  message: string;
}

export interface EntitlementSyncReport {
  eventId: string;
  success: boolean;
  results: EntitlementSyncResult[];
  failures: EntitlementSyncFailure[];
  completedAt: string;
}

export class EntitlementSyncError extends Error {
  constructor(
    message: string,
    public readonly report?: EntitlementSyncReport,
  ) {
    super(message);
    this.name = "EntitlementSyncError";
  }
}

const PRODUCT_CODE_PATTERN =
  /^[a-z][a-z0-9_]{1,63}$/;

const EVENT_ID_PATTERN =
  /^[a-zA-Z0-9:_-]{8,160}$/;

function validateEvent(event: EntitlementSyncEvent): void {
  if (!EVENT_ID_PATTERN.test(event.eventId)) {
    throw new Error("Invalid entitlement event ID.");
  }

  if (
    !event.idempotencyKey ||
    event.idempotencyKey.length < 8 ||
    event.idempotencyKey.length > 200
  ) {
    throw new Error("Invalid idempotency key.");
  }

  if (!PRODUCT_CODE_PATTERN.test(event.productCode)) {
    throw new Error("Invalid product code.");
  }

  if (!event.productId.trim()) {
    throw new Error("Product UUID is required.");
  }

  if (
    event.productId !== event.subscription.productId
  ) {
    throw new Error(
      "Product UUID does not match the subscription.",
    );
  }

  if (!event.subscription.subscriptionId.trim()) {
    throw new Error("Subscription ID is required.");
  }

  if (Number.isNaN(Date.parse(event.occurredAt))) {
    throw new Error("Invalid event timestamp.");
  }

  for (const feature of event.planFeatures) {
    if (feature.productId !== event.productId) {
      throw new Error(
        `Feature ${feature.code} belongs to a different product.`,
      );
    }
  }
}

function createSyncCommand(
  event: EntitlementSyncEvent,
): EntitlementSyncCommand {
  const resolution = resolveSubscriptionEntitlements(
    event.subscription,
    event.planFeatures,
    {
      allowPastDueGracePeriod: false,
    },
  );

  if (
    event.action === "suspend" ||
    event.action === "revoke"
  ) {
    resolution.subscriptionEligible = false;

    for (const entitlement of resolution.entitlements) {
      entitlement.enabled = false;
      entitlement.limit = null;
      entitlement.source = null;
      entitlement.validUntil = null;
    }
  }

  return {
    eventId: event.eventId,
    idempotencyKey: event.idempotencyKey,

    productId: event.productId,
    productCode: event.productCode,

    subscriptionId: event.subscription.subscriptionId,
    planId: event.subscription.planId,

    action: event.action,

    resolution,
    occurredAt: event.occurredAt,
  };
}

export class EntitlementSyncRegistry {
  private readonly adapters =
    new Map<string, ProductEntitlementAdapter>();

  register(adapter: ProductEntitlementAdapter): void {
    const code = adapter.productCode.trim().toLowerCase();

    if (!PRODUCT_CODE_PATTERN.test(code)) {
      throw new Error(
        `Invalid adapter product code: ${adapter.productCode}`,
      );
    }

    if (this.adapters.has(code)) {
      throw new Error(
        `Adapter already registered for ${code}.`,
      );
    }

    this.adapters.set(code, adapter);
  }

  get(
    productCode: string,
  ): ProductEntitlementAdapter | undefined {
    return this.adapters.get(
      productCode.trim().toLowerCase(),
    );
  }

  has(productCode: string): boolean {
    return this.adapters.has(
      productCode.trim().toLowerCase(),
    );
  }

  listRegisteredProducts(): string[] {
    return [...this.adapters.keys()];
  }
}

export async function synchronizeProductEntitlements(
  event: EntitlementSyncEvent,
  registry: EntitlementSyncRegistry,
): Promise<EntitlementSyncReport> {
  validateEvent(event);

  const adapter = registry.get(event.productCode);

  if (!adapter) {
    throw new EntitlementSyncError(
      `No adapter registered for ${event.productCode}.`,
    );
  }

  const command = createSyncCommand(event);

  try {
    const result = await adapter.apply(command);

    if (!result.success) {
      throw new Error(
        result.message || "Product synchronization failed.",
      );
    }

    if (
      result.productId !== event.productId ||
      result.subscriptionId !==
        event.subscription.subscriptionId
    ) {
      throw new Error(
        "Adapter returned mismatched product or subscription identity.",
      );
    }

    return {
      eventId: event.eventId,
      success: true,
      results: [result],
      failures: [],
      completedAt: new Date().toISOString(),
    };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Unknown synchronization error.";

    const report: EntitlementSyncReport = {
      eventId: event.eventId,
      success: false,
      results: [],
      failures: [
        {
          productId: event.productId,
          subscriptionId: event.subscription.subscriptionId,
          eventId: event.eventId,
          message,
        },
      ],
      completedAt: new Date().toISOString(),
    };

    throw new EntitlementSyncError(message, report);
  }
}