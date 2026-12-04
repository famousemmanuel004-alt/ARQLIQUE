// ==========================================================
// ARQLIQUEPAY — DOUBLE-ENTRY FINANCIAL LEDGER
// ==========================================================

export type LedgerEntryType = "debit" | "credit";

export type LedgerAccountType =
  | "asset"
  | "liability"
  | "equity"
  | "revenue"
  | "expense";

export interface LedgerEntryInput {
  accountCode: string;
  accountType: LedgerAccountType;
  entryType: LedgerEntryType;
  amountMinor: number;
  currency: string;
  description: string;
}

export interface LedgerJournalInput {
  transactionReference: string;
  description: string;
  entries: LedgerEntryInput[];
}

export interface ValidatedLedgerEntry {
  accountCode: string;
  accountType: LedgerAccountType;
  entryType: LedgerEntryType;
  amountMinor: number;
  currency: string;
  description: string;
}

export interface ValidatedLedgerJournal {
  transactionReference: string;
  description: string;
  entries: ValidatedLedgerEntry[];
  totals: Array<{
    currency: string;
    debitMinor: number;
    creditMinor: number;
  }>;
  balanced: true;
}

// ==========================================================
// VALIDATION
// ==========================================================

function validateEntry(
  entry: LedgerEntryInput,
): void {
  if (
    !entry.accountCode ||
    entry.accountCode.trim().length === 0
  ) {
    throw new Error(
      "Ledger account code is required.",
    );
  }

  if (
    !Number.isSafeInteger(entry.amountMinor) ||
    entry.amountMinor <= 0
  ) {
    throw new Error(
      "Ledger amount must be a positive safe integer.",
    );
  }

  if (
    !/^[A-Za-z]{3}$/.test(entry.currency)
  ) {
    throw new Error(
      "Ledger entry requires a valid currency code.",
    );
  }

  if (
    entry.entryType !== "debit" &&
    entry.entryType !== "credit"
  ) {
    throw new Error(
      "Invalid ledger entry type.",
    );
  }

  const accountTypes: LedgerAccountType[] = [
    "asset",
    "liability",
    "equity",
    "revenue",
    "expense",
  ];

  if (!accountTypes.includes(entry.accountType)) {
    throw new Error(
      "Invalid ledger account type.",
    );
  }
}

// ==========================================================
// VALIDATE AND BALANCE JOURNAL
// ==========================================================

export function validateLedgerJournal(
  input: LedgerJournalInput,
): ValidatedLedgerJournal {
  if (
    !input.transactionReference ||
    !input.transactionReference.trim()
  ) {
    throw new Error(
      "Transaction reference is required.",
    );
  }

  if (
    !Array.isArray(input.entries) ||
    input.entries.length < 2
  ) {
    throw new Error(
      "A ledger journal requires at least two entries.",
    );
  }

  const totals = new Map<
    string,
    {
      debitMinor: number;
      creditMinor: number;
    }
  >();

  const entries: ValidatedLedgerEntry[] =
    input.entries.map((entry) => {
      validateEntry(entry);

      const currency = entry.currency.toUpperCase();

      const total = totals.get(currency) ?? {
        debitMinor: 0,
        creditMinor: 0,
      };

      if (entry.entryType === "debit") {
        total.debitMinor += entry.amountMinor;
      } else {
        total.creditMinor += entry.amountMinor;
      }

      if (
        !Number.isSafeInteger(total.debitMinor) ||
        !Number.isSafeInteger(total.creditMinor)
      ) {
        throw new Error(
          "Ledger total exceeds safe integer precision.",
        );
      }

      totals.set(currency, total);

      return {
        accountCode: entry.accountCode.trim(),
        accountType: entry.accountType,
        entryType: entry.entryType,
        amountMinor: entry.amountMinor,
        currency,
        description: entry.description.trim(),
      };
    });

  const currencyTotals = Array.from(
    totals.entries(),
  ).map(([currency, total]) => ({
    currency,
    ...total,
  }));

  for (const total of currencyTotals) {
    if (
      total.debitMinor !== total.creditMinor
    ) {
      throw new Error(
        `Unbalanced journal for ${total.currency}: ` +
        `debits ${total.debitMinor}, ` +
        `credits ${total.creditMinor}.`,
      );
    }
  }

  return {
    transactionReference:
      input.transactionReference.trim(),
    description: input.description.trim(),
    entries,
    totals: currencyTotals,
    balanced: true,
  };
}

// ==========================================================
// PAYMENT COLLECTION JOURNAL
// ==========================================================

export interface PaymentJournalInput {
  transactionReference: string;
  grossAmountMinor: number;
  feeAmountMinor: number;
  recipientAmountMinor: number;
  currency: string;
}

export function createPaymentJournal(
  input: PaymentJournalInput,
): ValidatedLedgerJournal {
  const {
    transactionReference,
    grossAmountMinor,
    feeAmountMinor,
    recipientAmountMinor,
    currency,
  } = input;

  if (
    !Number.isSafeInteger(grossAmountMinor) ||
    !Number.isSafeInteger(feeAmountMinor) ||
    !Number.isSafeInteger(recipientAmountMinor) ||
    grossAmountMinor <= 0 ||
    feeAmountMinor < 0 ||
    recipientAmountMinor < 0
  ) {
    throw new Error(
      "Invalid payment journal amounts.",
    );
  }

  if (
    feeAmountMinor + recipientAmountMinor !==
    grossAmountMinor
  ) {
    throw new Error(
      "Payment allocation does not equal gross amount.",
    );
  }

  return validateLedgerJournal({
    transactionReference,
    description: "Customer payment allocation",
    entries: [
      {
        accountCode: "PAYMENT_CLEARING",
        accountType: "asset",
        entryType: "debit",
        amountMinor: grossAmountMinor,
        currency,
        description: "Payment received",
      },
      {
        accountCode: "RECIPIENT_PAYABLE",
        accountType: "liability",
        entryType: "credit",
        amountMinor: recipientAmountMinor,
        currency,
        description: "Recipient funds payable",
      },
      ...(feeAmountMinor > 0
        ? [
            {
              accountCode: "PLATFORM_FEE_REVENUE",
              accountType: "revenue" as const,
              entryType: "credit" as const,
              amountMinor: feeAmountMinor,
              currency,
              description: "ARQLIQUEPAY platform fee",
            },
          ]
        : []),
    ],
  });
}