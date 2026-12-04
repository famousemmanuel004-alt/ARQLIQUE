import type { PppMultiplier } from "./ppp-pricing.ts";

export interface PppCountryRule {
countryCode: string;
countryName: string;
multiplier: PppMultiplier;
}

/**

* ACADENCE subscription pricing rules.
*
* These are ACADENCE-configured pricing brackets,
* not official purchasing-power-parity statistics.
*
* Countries not listed here use the default multiplier.
  */
export const DEFAULT_PPP_MULTIPLIER: PppMultiplier = 1.5;
const COUNTRY_RULES: Record<string, PppCountryRule> = {
NG: {
countryCode: "NG",
countryName: "Nigeria",
multiplier: 1,
},

US: {
countryCode: "US",
countryName: "United States",
multiplier: 2,
},
};

export function getPppCountryRule(
countryCode: string,
): PppCountryRule {
const normalizedCode = countryCode.trim().toUpperCase();

if (!/^[A-Z]{2}$/.test(normalizedCode)) {
throw new Error(
"Country code must be a two-letter ISO country code.",
);
}

const configuredRule = COUNTRY_RULES[normalizedCode];

if (configuredRule) {
return configuredRule;
}

return {
countryCode: normalizedCode,
countryName: normalizedCode,
multiplier: DEFAULT_PPP_MULTIPLIER,
};
}
