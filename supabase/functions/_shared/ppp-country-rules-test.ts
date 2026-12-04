import {
DEFAULT_PPP_MULTIPLIER,
getPppCountryRule,
} from "./ppp-country-rules.ts";

Deno.test("Nigeria uses multiplier 1", () => {
const rule = getPppCountryRule("NG");

if (rule.multiplier !== 1) {
throw new Error("Nigeria should use multiplier 1");
}

if (rule.countryName !== "Nigeria") {
throw new Error("Nigeria country name is incorrect");
}
});

Deno.test("United States uses multiplier 2", () => {
const rule = getPppCountryRule("US");

if (rule.multiplier !== 2) {
throw new Error("United States should use multiplier 2");
}
});

Deno.test("Country codes are case-insensitive", () => {
const rule = getPppCountryRule("ng");

if (rule.multiplier !== 1) {
throw new Error("Lowercase country code failed");
}
});

Deno.test("Unknown countries use the default multiplier", () => {
const rule = getPppCountryRule("GH");

if (rule.multiplier !== DEFAULT_PPP_MULTIPLIER) {
throw new Error("Unknown country should use the default multiplier");
}
});

Deno.test("Invalid country codes are rejected", () => {
let rejected = false;

try {
getPppCountryRule("NGA");
} catch {
rejected = true;
}

if (!rejected) {
throw new Error("Invalid country code was accepted");
}
});
