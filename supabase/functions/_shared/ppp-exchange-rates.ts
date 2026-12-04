export interface ExchangeRateResult {
  baseCurrency: "USD";
  targetCurrency: string;
  rate: number;
  lastUpdatedAt: string;
}

const API_URL = "https://open.er-api.com/v6/latest/USD";
const MAX_RATE_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export async function getExchangeRate(
  targetCurrency: string,
): Promise<ExchangeRateResult> {
  const currency = targetCurrency.trim().toUpperCase();

  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new Error("Currency must be a valid three-letter code.");
  }

  if (currency === "USD") {
    return {
      baseCurrency: "USD",
      targetCurrency: "USD",
      rate: 1,
      lastUpdatedAt: new Date().toISOString(),
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(API_URL, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new Error("Exchange-rate provider is unavailable.");
    }

    const data = await response.json();
    const rate = data.rates?.[currency];

    if (
      data.result !== "success" ||
      typeof rate !== "number" ||
      !Number.isFinite(rate) ||
      rate <= 0
    ) {
      throw new Error(`No valid exchange rate available for ${currency}.`);
    }

    const updatedAt = new Date(data.time_last_update_utc);

    if (Number.isNaN(updatedAt.getTime())) {
      throw new Error("Exchange-rate update timestamp is invalid.");
    }

    const ageMs = Date.now() - updatedAt.getTime();

    if (ageMs < 0 || ageMs > MAX_RATE_AGE_MS) {
      throw new Error("Exchange rate is stale. Please try again later.");
    }

    return {
      baseCurrency: "USD",
      targetCurrency: currency,
      rate,
      lastUpdatedAt: updatedAt.toISOString(),
    };
  } finally {
    clearTimeout(timeout);
  }
}
