import {
  calculateSubscriptionPrice,
} from "./ppp-subscription-pricing.ts";

Deno.test("Nigeria subscription price is calculated correctly", async () => {
  const result = await calculateSubscriptionPrice({
    basePriceUsd: 20,
    countryCode: "NG",
    localCurrency: "USD",
  });

  if (result.pricing.finalPrice !== 20) {
    throw new Error("Nigeria subscription price should be 20 USD");
  }

  if (result.countryName !== "Nigeria") {
    throw new Error("Nigeria country name is incorrect");
  }
});

Deno.test("United States subscription price is calculated correctly", async () => {
  const result = await calculateSubscriptionPrice({
    basePriceUsd: 20,
    countryCode: "US",
    localCurrency: "USD",
  });

  if (result.pricing.finalPrice !== 40) {
    throw new Error("United States subscription price should be 40 USD");
  }
});

Deno.test("Unknown country uses the default multiplier", async () => {
  const result = await calculateSubscriptionPrice({
    basePriceUsd: 20,
    countryCode: "GH",
    localCurrency: "USD",
  });

  if (result.pricing.finalPrice !== 30) {
    throw new Error("Default subscription price should be 30 USD");
  }
});

Deno.test("Invalid country code is rejected", async () => {
  let rejected = false;

  try {
    await calculateSubscriptionPrice({
      basePriceUsd: 20,
      countryCode: "NGA",
      localCurrency: "USD",
    });
  } catch {
    rejected = true;
  }

  if (!rejected) {
    throw new Error("Invalid country code was accepted");
  }
});

Deno.test("Negative subscription prices are rejected", async () => {
  let rejected = false;

  try {
    await calculateSubscriptionPrice({
      basePriceUsd: -20,
      countryCode: "NG",
      localCurrency: "USD",
    });
  } catch {
    rejected = true;
  }

  if (!rejected) {
    throw new Error("Negative subscription price was accepted");
  }
});
