// supabase/functions/_shared/ppp-pricing.ts

/**
 * ACADENCE PPP Pricing Engine
 *
 * Calculates subscription prices using:
 * 1. Original USD price
 * 2. Assigned PPP multiplier
 * 3. Optional local currency conversion
 *
 * This module does not calculate school payment fees.
 */

export const PPP_MULTIPLIERS = [
  0.95,
  1,
  1.5,
  2,
  2.5,
  3,
] as const;

export type PppMultiplier =
  (typeof PPP_MULTIPLIERS)[number];

export interface PppPricingInput {
  basePriceUsd: number;
  multiplier: PppMultiplier;

  /**
   * ISO 4217 currency code.
   * Defaults to USD.
   */
  localCurrency?: string;

  /**
   * Local currency units per 1 USD.
   *
   * Example:
   * 1500 means 1 USD = 1500 local currency units.
   */
  exchangeRate?: number;

  /**
   * Number of decimal places in the currency's
   * minor unit.
   *
   * Examples:
   * USD = 2
   * NGN = 2
   * JPY = 0
   */
  currencyMinorUnits?: number;
}

export interface PppPricingResult {
  basePriceUsd: number;
  multiplier: PppMultiplier;
  adjustedPriceUsd: number;
  currency: string;
  exchangeRate: number | null;
  finalPrice: number;
}

/**
 * Rounds a monetary value to the requested
 * number of decimal places.
 */
function roundMoney(
  amount: number,
  decimalPlaces: number,
): number {
  const factor = 10 ** decimalPlaces;

  return Math.round(
    (amount + Number.EPSILON) * factor,
  ) / factor;
}

/**
 * Calculates an ACADENCE subscription quote.
 */
export function calculatePppPrice(
  input: PppPricingInput,
): PppPricingResult {
  const {
    basePriceUsd,
    multiplier,
    localCurrency = "USD",
    exchangeRate,
    currencyMinorUnits = 2,
  } = input;

  // Validate the original USD price.
  if (
    !Number.isFinite(basePriceUsd) ||
    basePriceUsd < 0
  ) {
    throw new Error(
      "Base USD price must be a valid non-negative number.",
    );
  }

  // Validate the assigned PPP multiplier.
  if (
    !PPP_MULTIPLIERS.some(
      (allowed) => allowed === multiplier,
    )
  ) {
    throw new Error(
      "Unsupported PPP multiplier.",
    );
  }

  // Validate the currency code.
  if (
    !/^[A-Z]{3}$/.test(localCurrency)
  ) {
    throw new Error(
      "Currency must be a valid three-letter uppercase code.",
    );
  }

  // Validate currency precision.
  if (
    !Number.isInteger(currencyMinorUnits) ||
    currencyMinorUnits < 0 ||
    currencyMinorUnits > 4
  ) {
    throw new Error(
      "Currency decimal places must be an integer from 0 to 4.",
    );
  }

  // Calculate the adjusted USD price.
  const adjustedPriceUsd = roundMoney(
    basePriceUsd * multiplier,
    2,
  );

  // USD is the default billing currency.
  if (localCurrency === "USD") {
    return {
      basePriceUsd,
      multiplier,
      adjustedPriceUsd,
      currency: "USD",
      exchangeRate: null,
      finalPrice: adjustedPriceUsd,
    };
  }

  // Local currency requires a valid exchange rate.
  if (
    exchangeRate === undefined ||
    !Number.isFinite(exchangeRate) ||
    exchangeRate <= 0
  ) {
    throw new Error(
      "A valid exchange rate is required for local currency pricing.",
    );
  }

  // Convert the adjusted USD price.
  const convertedPrice =
    adjustedPriceUsd * exchangeRate;

  const finalPrice = roundMoney(
    convertedPrice,
    currencyMinorUnits,
  );

  return {
    basePriceUsd,
    multiplier,
    adjustedPriceUsd,
    currency: localCurrency,
    exchangeRate,
    finalPrice,
  };
}