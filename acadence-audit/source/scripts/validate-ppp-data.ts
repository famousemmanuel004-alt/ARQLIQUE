/**
 * ACADENCE PPP COUNTRY DATA VALIDATOR
 *
 * Purpose:
 * 1. Retrieve World Bank country/economy information.
 * 2. Retrieve GDP per capita, PPP data for one reference year.
 * 3. Retrieve the Price Level Index for secondary review.
 * 4. Calculate proposed ACADENCE subscription-pricing regions.
 * 5. Report missing data without silently assigning defaults.
 *
 * IMPORTANT:
 * These are proposed ACADENCE subscription-pricing rules.
 * They are NOT official World Bank country classifications.
 *
 * This script does not change the database or production prices.
 */

const REFERENCE_YEAR = 2024;

const GDP_PPP_INDICATOR = "NY.GDP.PCAP.PP.CD";
const PRICE_LEVEL_INDICATOR = "PA.NUS.GDP.PLI";

const OUTPUT_DIRECTORY = "reports";

const MULTIPLIERS = [
  0.95,
  1,
  1.5,
  2,
  2.5,
  3,
] as const;

interface WorldBankCountry {
  id: string;
  iso2Code: string;
  name: string;
  region: {
    id: string;
    value: string;
  };
}

interface WorldBankObservation {
  countryiso3code: string;
  date: string;
  value: number | null;
}

interface WorldBankResponse {
  page: number;
  pages: number;
  total: number;
}

interface CountryResult {
  countryCode: string;
  countryCode3: string;
  countryName: string;
  referenceYear: number;
  gdpPerCapitaPpp: number | null;
  priceLevelIndex: number | null;
  region: number | null;
  multiplier: number | null;
  status: string;
}

interface Benchmarks {
  nigeria: number;
  unitedStates: number;
  threshold1: number;
  threshold2: number;
  threshold3: number;
  threshold4: number;
  threshold5: number;
}

function log(message: string): void {
  console.log("[ACADENCE PPP] " + message);
}

function assert(
  condition: boolean,
  message: string,
): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function fetchJson<T>(url: string): Promise<T> {
  log(`Downloading: ${url}`);

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "ACADENCE-PPP-Data-Validator",
    },
  });

  if (!response.ok) {
    throw new Error(
      `World Bank request failed: HTTP ${response.status}. URL: ${url}`,
    );
  }

  return await response.json() as T;
}

/**
 * World Bank API responses normally contain:
 * [metadata, records]
 *
 * Some requests may instead return an API error object or null.
 * Handle those responses explicitly.
 */
async function fetchWorldBankRecords<T>(
  url: string,
): Promise<T[]> {
  const response = await fetchJson<unknown>(url);

  assert(
    Array.isArray(response) && response.length >= 2,
    `Unexpected World Bank API response: ${url}`,
  );

  const metadata = response[0] as WorldBankResponse;
  const records = response[1];

  assert(
    metadata !== null &&
      typeof metadata === "object" &&
      Number.isFinite(metadata.pages),
    `World Bank response metadata is invalid: ${url}`,
  );

  assert(
    Array.isArray(records),
    `World Bank returned no records array: ${url}`,
  );

  return records as T[];
}

async function fetchCountries(): Promise<WorldBankCountry[]> {
  const url =
    "https://api.worldbank.org/v2/country?format=json&per_page=400";

  const countries =
    await fetchWorldBankRecords<WorldBankCountry>(url);

  /*
   * Remove regional and income-group aggregates.
   * World Bank aggregate records normally have region ID "NA".
   *
   * This produces a World Bank economy list. It is NOT guaranteed
   * to include every ISO-listed country or territory.
   */
  return countries.filter((country) => {
    return (
      /^[A-Z]{2}$/.test(country.iso2Code) &&
      /^[A-Z]{3}$/.test(country.id) &&
      country.region?.id !== "NA"
    );
  });
}

async function fetchIndicator(
  indicator: string,
): Promise<Map<string, number>> {
  const url =
    `https://api.worldbank.org/v2/country/all/indicator/` +
    `${indicator}?format=json&date=${REFERENCE_YEAR}&per_page=20000`;

  const observations =
    await fetchWorldBankRecords<WorldBankObservation>(url);

  const values = new Map<string, number>();

  for (const observation of observations) {
    const code = observation.countryiso3code;
    const value = observation.value;

    if (
      /^[A-Z]{3}$/.test(code) &&
      value !== null &&
      Number.isFinite(value)
    ) {
      values.set(code, value);
    }
  }

  return values;
}

function calculateBenchmarks(
  gdpValues: Map<string, number>,
): Benchmarks {
  const nigeria = gdpValues.get("NGA");
  const unitedStates = gdpValues.get("USA");

  assert(
    nigeria !== undefined && nigeria > 0,
    `World Bank GDP-per-capita PPP data for Nigeria is missing in ${REFERENCE_YEAR}.`,
  );

  assert(
    unitedStates !== undefined && unitedStates > 0,
    `World Bank GDP-per-capita PPP data for the United States is missing in ${REFERENCE_YEAR}.`,
  );

  const benchmarks: Benchmarks = {
    nigeria,
    unitedStates,
    threshold1: nigeria * 0.75,
    threshold2: nigeria * 1.5,
    threshold3: unitedStates * 0.75,
    threshold4: unitedStates * 1.25,
    threshold5: unitedStates * 1.75,
  };

  const thresholds = [
    benchmarks.threshold1,
    benchmarks.threshold2,
    benchmarks.threshold3,
    benchmarks.threshold4,
    benchmarks.threshold5,
  ];

  for (let index = 1; index < thresholds.length; index++) {
    assert(
      thresholds[index] > thresholds[index - 1],
      "Pricing thresholds overlap or are out of order. Review the policy before continuing.",
    );
  }

  return benchmarks;
}

function assignRegion(
  value: number,
  benchmarks: Benchmarks,
): { region: number; multiplier: number } {
  if (value < benchmarks.threshold1) {
    return { region: 1, multiplier: 0.95 };
  }

  if (value < benchmarks.threshold2) {
    return { region: 2, multiplier: 1 };
  }

  if (value < benchmarks.threshold3) {
    return { region: 3, multiplier: 1.5 };
  }

  if (value < benchmarks.threshold4) {
    return { region: 4, multiplier: 2 };
  }

  if (value < benchmarks.threshold5) {
    return { region: 5, multiplier: 2.5 };
  }

  return { region: 6, multiplier: 3 };
}

function csvCell(
  value: string | number | null,
): string {
  if (value === null) {
    return "";
  }

  const text = String(value);

  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

function toCsv(rows: CountryResult[]): string {
  const headers: (keyof CountryResult)[] = [
    "countryCode",
    "countryCode3",
    "countryName",
    "referenceYear",
    "gdpPerCapitaPpp",
    "priceLevelIndex",
    "region",
    "multiplier",
    "status",
  ];

  const lines = [
    headers.join(","),
    ...rows.map((row) =>
      headers
        .map((header) => csvCell(row[header] as string | number | null))
        .join(",")
    ),
  ];

  return lines.join("\r\n") + "\r\n";
}

async function main(): Promise<void> {
  log(`Starting validation for reference year ${REFERENCE_YEAR}.`);

  const countries = await fetchCountries();

  assert(
    countries.length > 0,
    "No individual World Bank economies were returned.",
  );

  log(`World Bank economy entries found: ${countries.length}`);

  /*
   * GDP PPP is mandatory.
   * Price Level Index is secondary, so its failure does not stop
   * the main data validation.
   */
  const gdpValues = await fetchIndicator(GDP_PPP_INDICATOR);

  let priceLevelValues = new Map<string, number>();
  let priceLevelDownloadSucceeded = true;

  try {
    priceLevelValues = await fetchIndicator(
      PRICE_LEVEL_INDICATOR,
    );
  } catch (error) {
    priceLevelDownloadSucceeded = false;

    console.warn("");
    console.warn(
      "[ACADENCE PPP] WARNING: Price Level Index data could not be downloaded.",
    );

    console.warn(
      "[ACADENCE PPP] The main PPP validation will continue.",
    );

    console.warn(
      error instanceof Error ? error.message : String(error),
    );

    console.warn(
      "[ACADENCE PPP] Missing secondary data must be reviewed separately.",
    );
  }

  const benchmarks = calculateBenchmarks(gdpValues);

  log(`Nigeria PPP benchmark: ${benchmarks.nigeria.toFixed(2)}`);

  log(
    `United States PPP benchmark: ${benchmarks.unitedStates.toFixed(2)}`,
  );

  console.log("");
  log("Calculated pricing thresholds:");

  log(`Region 1 upper boundary: ${benchmarks.threshold1.toFixed(2)}`);
  log(`Region 2 upper boundary: ${benchmarks.threshold2.toFixed(2)}`);
  log(`Region 3 upper boundary: ${benchmarks.threshold3.toFixed(2)}`);
  log(`Region 4 upper boundary: ${benchmarks.threshold4.toFixed(2)}`);
  log(`Region 5 upper boundary: ${benchmarks.threshold5.toFixed(2)}`);

  const results: CountryResult[] = countries
    .map((country): CountryResult => {
      const gdpValue = gdpValues.get(country.id) ?? null;

      const priceLevel =
        priceLevelValues.get(country.id) ?? null;

      if (gdpValue === null || gdpValue <= 0) {
        return {
          countryCode: country.iso2Code,
          countryCode3: country.id,
          countryName: country.name,
          referenceYear: REFERENCE_YEAR,
          gdpPerCapitaPpp: null,
          priceLevelIndex: priceLevel,
          region: 3,
          multiplier: 1.5,
          status: "FALLBACK_MISSING_PPP_DATA",
        };
      }

      const assignment = assignRegion(
        gdpValue,
        benchmarks,
      );

      let status = "ASSIGNED_REQUIRES_REVIEW";

      if (priceLevel === null) {
        status = "ASSIGNED_PLI_MISSING_REVIEW";
      }

      if (!priceLevelDownloadSucceeded) {
        status = "ASSIGNED_PLI_DOWNLOAD_FAILED_REVIEW";
      }

      return {
        countryCode: country.iso2Code,
        countryCode3: country.id,
        countryName: country.name,
        referenceYear: REFERENCE_YEAR,
        gdpPerCapitaPpp: gdpValue,
        priceLevelIndex: priceLevel,
        region: assignment.region,
        multiplier: assignment.multiplier,
        status,
      };
    })
    .sort((a, b) => a.countryName.localeCompare(b.countryName));

  const missing = results.filter(
    (row) => row.status === "FALLBACK_MISSING_PPP_DATA",
  );

  const assigned = results.filter(
    (row) =>
      row.region !== null &&
      row.status !== "FALLBACK_MISSING_PPP_DATA",
  );

  const counts = new Map<number, number>();

  for (const row of assigned) {
    const region = row.region!;

    counts.set(
      region,
      (counts.get(region) ?? 0) + 1,
    );
  }

  await Deno.mkdir(OUTPUT_DIRECTORY, {
    recursive: true,
  });

  const mainCsvPath =
    `${OUTPUT_DIRECTORY}/ppp-country-reference-${REFERENCE_YEAR}.csv`;

  const missingCsvPath =
    `${OUTPUT_DIRECTORY}/ppp-country-missing-${REFERENCE_YEAR}.csv`;

  const jsonPath =
    `${OUTPUT_DIRECTORY}/ppp-country-validation-${REFERENCE_YEAR}.json`;

  await Deno.writeTextFile(
    mainCsvPath,
    toCsv(results),
  );

  await Deno.writeTextFile(
    missingCsvPath,
    toCsv(missing),
  );

  await Deno.writeTextFile(
    jsonPath,
    JSON.stringify(
      {
        referenceYear: REFERENCE_YEAR,
        indicator: GDP_PPP_INDICATOR,
        secondaryIndicator: PRICE_LEVEL_INDICATOR,
        priceLevelDownloadSucceeded,
        benchmarkValues: benchmarks,
        worldBankEconomyCount: countries.length,
        assignedCount: assigned.length,
        missingGdpPppCount: missing.length,
        regionCounts: Object.fromEntries(counts),
        countries: results,
      },
      null,
      2,
    ) + "\n",
  );

  console.log("");
  log("VALIDATION SUMMARY");

  log(`Reference year: ${REFERENCE_YEAR}`);
  log(`Economy entries: ${countries.length}`);
  log(`Assigned using available PPP data: ${assigned.length}`);
  log(`Missing PPP data: ${missing.length}`);
  log(`Fallback pricing assignments (x1.5): ${missing.length}`);

  for (let region = 1; region <= 6; region++) {
    log(
      `Region ${region} (×${MULTIPLIERS[region - 1]}): ${counts.get(region) ?? 0}`,
    );
  }

  console.log("");

  log(`Main CSV: ${mainCsvPath}`);
  log(`Missing-data CSV: ${missingCsvPath}`);
  log(`Full JSON report: ${jsonPath}`);

  if (missing.length > 0) {
    console.warn(
      "WARNING: Some economies lack PPP data and use the x1.5 fallback pricing policy.",
    );
  }

  if (!priceLevelDownloadSucceeded) {
    console.warn(
      "WARNING: The secondary Price Level Index download failed.",
    );
  }

  console.log("");

  log(
    "Validation finished. These proposed assignments are not yet production-approved.",
  );
}

if (import.meta.main) {
  await main();
}

