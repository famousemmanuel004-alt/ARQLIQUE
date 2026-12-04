// ==========================================================
// ARQLIQUEPAY — TRANSACTION FEE ENGINE
// ==========================================================

export type FeeCalculationMode =
  | "deduct_from_gross"
  | "add_to_customer";

export type FeeType =
  | "percentage"
  | "fixed";

export interface FeeRule {
  rule_code: string;
  fee_type: FeeType;
  calculation_mode: FeeCalculationMode;
  fixed_amount_minor: number;
  rate_basis_points: number;
  status: "draft" | "active" | "paused" | "retired";
}

export interface FeeCalculationInput {
  grossAmountMinor: number;
  currency: string;
  rule: FeeRule;
}

export interface FeeCalculationResult {
  ruleCode: string;
  currency: string;
  calculationMode: FeeCalculationMode;
  grossAmountMinor: number;
  feeAmountMinor: number;
  customerChargeMinor: number;
  recipientAmountMinor: number;
  platformRevenueMinor: number;
}

// ==========================================================
// VALIDATION
// ==========================================================

function validateAmount(
  amount: number,
  field: string,
): void {
  if (
    !Number.isSafeInteger(amount) ||
    amount < 0
  ) {
    throw new Error(
      `${field} must be a non-negative safe integer.`,
    );
  }
}

// ==========================================================
// CALCULATE TRANSACTION FEE
// ==========================================================

export function calculateTransactionFee(
  input: FeeCalculationInput,
): FeeCalculationResult {
  const { grossAmountMinor, currency, rule } = input;

  validateAmount(
    grossAmountMinor,
    "grossAmountMinor",
  );

  validateAmount(
    rule.fixed_amount_minor,
    "fixed_amount_minor",
  );

  if (
    !Number.isInteger(rule.rate_basis_points) ||
    rule.rate_basis_points < 0 ||
    rule.rate_basis_points > 10000
  ) {
    throw new Error(
      "Fee rate must be between 0 and 10000 basis points.",
    );
  }

  if (rule.status !== "active") {
    throw new Error(
      "Only active fee rules can be applied.",
    );
  }

  if (!/^[A-Za-z]{3}$/.test(currency)) {
    throw new Error(
      "A valid three-letter currency is required.",
    );
  }

  if (
    rule.calculation_mode !== "deduct_from_gross" &&
    rule.calculation_mode !== "add_to_customer"
  ) {
    throw new Error(
      "Unsupported fee calculation mode.",
    );
  }

  let feeAmountMinor = 0;

  // Percentage fee uses integer minor units.
  if (rule.fee_type === "percentage") {
    feeAmountMinor = Math.round(
      (
        grossAmountMinor *
        rule.rate_basis_points
      ) / 10000,
    );
  } else if (rule.fee_type === "fixed") {
    feeAmountMinor = rule.fixed_amount_minor;
  } else {
    throw new Error(
      "Unsupported fee type.",
    );
  }

  validateAmount(
    feeAmountMinor,
    "feeAmountMinor",
  );

  let customerChargeMinor: number;
  let recipientAmountMinor: number;

  if (
    rule.calculation_mode === "deduct_from_gross"
  ) {
    if (feeAmountMinor > grossAmountMinor) {
      throw new Error(
        "Fee cannot exceed the gross transaction amount.",
      );
    }

    customerChargeMinor = grossAmountMinor;

    recipientAmountMinor =
      grossAmountMinor - feeAmountMinor;
  } else {
    customerChargeMinor =
      grossAmountMinor + feeAmountMinor;

    recipientAmountMinor = grossAmountMinor;
  }

  validateAmount(
    customerChargeMinor,
    "customerChargeMinor",
  );

  return {
    ruleCode: rule.rule_code,
    currency: currency.toUpperCase(),
    calculationMode: rule.calculation_mode,
    grossAmountMinor,
    feeAmountMinor,
    customerChargeMinor,
    recipientAmountMinor,
    platformRevenueMinor: feeAmountMinor,
  };
}