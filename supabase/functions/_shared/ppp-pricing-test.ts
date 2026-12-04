import {
calculatePppPrice,
PPP_MULTIPLIERS,
} from "./ppp-pricing.ts";

Deno.test("PPP multipliers", () => {
const expectedPrices = [19, 20, 30, 40, 50, 60];

for (let i = 0; i < PPP_MULTIPLIERS.length; i++) {
const result = calculatePppPrice({
basePriceUsd: 20,
multiplier: PPP_MULTIPLIERS[i],
});
if (result.finalPrice !== expectedPrices[i]) {
  throw new Error("PPP multiplier calculation failed");
}

}
});

Deno.test("Local currency conversion", () => {
const result = calculatePppPrice({
basePriceUsd: 20,
multiplier: 0.95,
localCurrency: "NGN",
exchangeRate: 1500,
});

if (result.finalPrice !== 28500) {
throw new Error("Converted price is incorrect");
}

if (result.currency !== "NGN") {
throw new Error("Currency is incorrect");
}
});

Deno.test("Negative prices are rejected", () => {
let rejected = false;

try {
calculatePppPrice({
basePriceUsd: -20,
multiplier: 1,
});
} catch {
rejected = true;
}

if (!rejected) {
throw new Error("Negative price was accepted");
}
});

Deno.test("Unsupported multipliers are rejected", () => {
let rejected = false;

try {
calculatePppPrice({
basePriceUsd: 20,
multiplier: 1.25 as 1,
});
} catch {
rejected = true;
}

if (!rejected) {
throw new Error("Unsupported multiplier was accepted");
}
});

Deno.test("Missing exchange rates are rejected", () => {
let rejected = false;

try {
calculatePppPrice({
basePriceUsd: 20,
multiplier: 1,
localCurrency: "NGN",
});
} catch {
rejected = true;
}

if (!rejected) {
throw new Error("Missing exchange rate was accepted");
}
});

Deno.test("Invalid exchange rates are rejected", () => {
let rejected = false;

try {
calculatePppPrice({
basePriceUsd: 20,
multiplier: 1,
localCurrency: "NGN",
exchangeRate: 0,
});
} catch {
rejected = true;
}

if (!rejected) {
throw new Error("Invalid exchange rate was accepted");
}
});
