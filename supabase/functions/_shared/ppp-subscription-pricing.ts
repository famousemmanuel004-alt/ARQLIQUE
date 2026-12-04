import {
  calculatePppPrice,
  type PppPricingResult,
} from "./ppp-pricing.ts";

import {
  getPppCountryRule,
} from "./ppp-country-rules.ts";

import {
  getExchangeRate,
} from "./ppp-exchange-rates.ts";

export interface PppSubscriptionPricingInput {
  basePriceUsd: number;
  countryCode: string;
  localCurrency?: string;
}

export interface PppSubscriptionPricingResult {
  countryCode: string;
  countryName: string;
  pricing: PppPricingResult;
}

export async function calculateSubscriptionPrice(
  input: PppSubscriptionPricingInput,
): Promise<PppSubscriptionPricingResult> {
  const countryRule = getPppCountryRule(input.countryCode);

  const currency = (
    input.localCurrency ??
    (countryRule.countryCode === "NG" ? "NGN" : "USD")
  ).trim().toUpperCase();

  const exchange = await getExchangeRate(currency);

  const pricing = calculatePppPrice({
    basePriceUsd: input.basePriceUsd,
    multiplier: countryRule.multiplier,
    localCurrency: currency,
    exchangeRate: exchange.rate,
  });

  return {
    countryCode: countryRule.countryCode,
    countryName: countryRule.countryName,
    pricing,
  };
}
