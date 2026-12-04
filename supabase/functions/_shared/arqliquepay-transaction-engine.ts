import type {
  FeeCalculationResult,
} from "./arqliquepay-fees.ts";

// ==========================================================
// ARQLIQUEPAY — TRANSACTION PROCESSING CORE
// ==========================================================

export type TransactionStatus =
  | "pending"
  | "processing"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "refunded";

export type TransactionPurpose =
  | "product_subscription"
  | "school_fee"
  | "client_payment"
  | "marketplace_purchase"
  | "invoice_payment"
  | "usage_charge";

export interface TransactionInput {
  billingAccountId: string;
  recipientAccountId?: string;
  purpose: TransactionPurpose;
  reference: string;
  currency: string;
  grossAmountMinor: number;
  idempotencyKey: string;
  description?: string;
}

export interface TransactionSnapshot {
  billingAccountId: string;
  recipientAccountId: string | null;
  purpose: TransactionPurpose;
  reference: string;
  currency: string;
  grossAmountMinor: number;
  feeAmountMinor: number;
  customerChargeMinor: number;
  recipientAmountMinor: number;
  platformRevenueMinor: number;
  feeRuleCode: string;
  calculationMode: string;
  idempotencyKey: string;
  description: string | null;
  status: TransactionStatus;
}

const VALID_TRANSITIONS: Record<
  TransactionStatus,
  TransactionStatus[]
> = {
  pending: [
    "processing",
    "cancelled",
    "failed",
  ],
  processing: [
    "succeeded",
    "failed",
    "cancelled",
  ],
  succeeded: [
    "refunded",
  ],
  failed: [],
  cancelled: [],
  refunded: [],
};

// ==========================================================
// VALIDATION
// ==========================================================

function requireIdentifier(
  value: string,
  field: string,
): void {
  if (
    typeof value !== "string" ||
    value.trim().length === 0
  ) {
    throw new Error(`${field} is required.`);
  }
}

function validateMinorAmount(
  value: number,
  field: string,
): void {
  if (
    !Number.isSafeInteger(value) ||
    value <= 0
  ) {
    throw new Error(
      `${field} must be a positive safe integer in minor units.`,
    );
  }
}

// ==========================================================
// CREATE TRANSACTION SNAPSHOT
// ==========================================================

export function createTransactionSnapshot(
  input: TransactionInput,
  fee: FeeCalculationResult,
): TransactionSnapshot {
  requireIdentifier(
    input.billingAccountId,
    "billingAccountId",
  );

  requireIdentifier(
    input.reference,
    "reference",
  );

  requireIdentifier(
    input.idempotencyKey,
    "idempotencyKey",
  );

  validateMinorAmount(
    input.grossAmountMinor,
    "grossAmountMinor",
  );

  if (
    !/^[A-Za-z]{3}$/.test(input.currency)
  ) {
    throw new Error(
      "A valid three-letter currency is required.",
    );
  }

  if (
    fee.grossAmountMinor !== input.grossAmountMinor
  ) {
    throw new Error(
      "Fee calculation amount does not match transaction amount.",
    );
  }

  if (
    fee.currency !== input.currency.toUpperCase()
  ) {
    throw new Error(
      "Fee calculation currency does not match transaction currency.",
    );
  }

  if (
    fee.customerChargeMinor !==
    fee.recipientAmountMinor +
      fee.platformRevenueMinor
  ) {
    throw new Error(
      "Transaction financial amounts do not balance.",
    );
  }

  return {
    billingAccountId: input.billingAccountId,
    recipientAccountId:
      input.recipientAccountId ?? null,
    purpose: input.purpose,
    reference: input.reference,
    currency: input.currency.toUpperCase(),
    grossAmountMinor: fee.grossAmountMinor,
    feeAmountMinor: fee.feeAmountMinor,
    customerChargeMinor: fee.customerChargeMinor,
    recipientAmountMinor: fee.recipientAmountMinor,
    platformRevenueMinor: fee.platformRevenueMinor,
    feeRuleCode: fee.ruleCode,
    calculationMode: fee.calculationMode,
    idempotencyKey: input.idempotencyKey,
    description: input.description?.trim() || null,
    status: "pending",
  };
}

// ==========================================================
// TRANSACTION STATE MACHINE
// ==========================================================

export function canTransitionTransaction(
  current: TransactionStatus,
  next: TransactionStatus,
): boolean {
  return VALID_TRANSITIONS[current].includes(next);
}

export function transitionTransaction(
  current: TransactionStatus,
  next: TransactionStatus,
): TransactionStatus {
  if (!canTransitionTransaction(current, next)) {
    throw new Error(
      `Invalid transaction transition: ${current} → ${next}.`,
    );
  }

  return next;
}

// ==========================================================
// IDEMPOTENCY VALIDATION
// ==========================================================

export function validateIdempotencyKey(
  key: string,
): string {
  const normalized = key.trim();

  if (
    normalized.length < 16 ||
    normalized.length > 128 ||
    !/^[A-Za-z0-9._:-]+$/.test(normalized)
  ) {
    throw new Error(
      "Idempotency key must contain 16–128 valid characters.",
    );
  }

  return normalized;
}

// ==========================================================
// PAYMENT PROVIDER CONTRACT
// ==========================================================

export interface PaymentProviderRequest {
  transactionReference: string;
  amountMinor: number;
  currency: string;
  idempotencyKey: string;
  description?: string;
}

export interface PaymentProviderResult {
  providerReference: string;
  status:
    | "pending"
    | "processing"
    | "succeeded"
    | "failed";
}

export interface PaymentProviderAdapter {
  readonly providerCode: string;

  createPayment(
    request: PaymentProviderRequest,
  ): Promise<PaymentProviderResult>;

  verifyPayment(
    providerReference: string,
  ): Promise<PaymentProviderResult>;
}