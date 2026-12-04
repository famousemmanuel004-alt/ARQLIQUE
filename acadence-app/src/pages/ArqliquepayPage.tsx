import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";

import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  BadgeCheck,
  Banknote,
  Bell,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleDollarSign,
  Clock3,
  CreditCard,
  Download,
  FileText,
  Filter,
  LayoutDashboard,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
  X,
  AlertCircle,
  Layers3,
} from "lucide-react";

import { apiRequest } from "../lib/api/client";
import "./arqliquepay.css";

// ==========================================================
// TYPES
// ==========================================================

type Account = {
  id: string;
  account_type: string;
  display_name: string;
  email?: string | null;
  phone?: string | null;
  currency: string;
  status: string;
  membership?: {
    role: string;
    status: string;
  } | null;
  created_at?: string;
};

type Transaction = {
  id: string;
  billing_account_id: string;
  recipient_account_id?: string | null;
  invoice_id?: string | null;
  transaction_reference: string;
  transaction_type: string;
  status: string;
  currency: string;
  amount_minor: number;
  provider_code?: string | null;
  provider_transaction_id?: string | null;
  description?: string | null;
  initiated_at?: string | null;
  completed_at?: string | null;
  created_at: string;
};

type Invoice = {
  id: string;
  billing_account_id: string;
  seller_account_id?: string | null;
  subscription_id?: string | null;
  invoice_number: string;
  status: string;
  currency: string;
  subtotal_minor: number;
  discount_minor: number;
  tax_minor: number;
  total_minor: number;
  amount_paid_minor: number;
  amount_due_minor: number;
  issue_date?: string | null;
  due_date?: string | null;
  paid_at?: string | null;
  notes?: string | null;
  created_at: string;
};

type Product = {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  product_type?: string | null;
  is_core?: boolean;
  is_active: boolean;
};

type FeeRule = {
  id: string;
  rule_code: string;
  scope_code: string;
  description?: string | null;
  fee_type: string;
  rate_basis_points?: number | null;
  fixed_amount_minor?: number | null;
  currency?: string | null;
  calculation_mode?: string | null;
  effective_from?: string | null;
  effective_until?: string | null;
};

type LedgerAccount = {
  id: string;
  account_code: string;
  account_name: string;
  account_type: string;
  currency: string;
  is_system: boolean;
  is_active: boolean;
};

type ApiEnvelope<T> = {
  success?: boolean;
  data?: T;
  count?: number;
  error?: string | { message?: string };
  message?: string;
  transactions?: T;
  checkout_url?: string;
  transaction_id?: string;
  transaction_reference?: string;
};

type Section =
  | "overview"
  | "transactions"
  | "invoices"
  | "products"
  | "fees"
  | "ledger";

type ModalType = "account" | "invoice" | null;

// ==========================================================
// CONSTANTS
// ==========================================================

const BASE = "/v1/arqliquepay";

const NAVIGATION: {
  id: Section;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  {
    id: "overview",
    label: "Overview",
    icon: LayoutDashboard,
  },
  {
    id: "transactions",
    label: "Transactions",
    icon: Activity,
  },
  {
    id: "invoices",
    label: "Invoices",
    icon: Receipt,
  },
  {
    id: "products",
    label: "Products & plans",
    icon: Layers3,
  },
  {
    id: "fees",
    label: "Fee management",
    icon: CircleDollarSign,
  },
  {
    id: "ledger",
    label: "Ledger accounts",
    icon: Banknote,
  },
];

const EMPTY_ACCOUNT_FORM = {
  account_type: "business",
  display_name: "",
  email: "",
  phone: "",
  country_code: "NG",
  currency: "NGN",
};

const EMPTY_INVOICE_FORM = {
  description: "",
  amount: "",
  due_date: "",
  notes: "",
};

// ==========================================================
// HELPERS
// ==========================================================

function unwrap<T>(result: unknown): T {
  if (
    result &&
    typeof result === "object" &&
    "success" in result &&
    (result as ApiEnvelope<unknown>).success === false
  ) {
    const error = (result as ApiEnvelope<unknown>).error;

    throw new Error(
      typeof error === "string"
        ? error
        : error?.message ?? "The request could not be completed.",
    );
  }

  if (
    result &&
    typeof result === "object" &&
    "data" in result
  ) {
    return (result as ApiEnvelope<T>).data as T;
  }

  return result as T;
}

async function request<T>(
  path: string,
  method: "GET" | "POST" = "GET",
  body?: Record<string, unknown>,
): Promise<T> {
  const result = await apiRequest<unknown>(path, {
    method,
    ...(body
      ? {
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        }
      : {}),
  });

  return unwrap<T>(result);
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

function currencyDigits(currency: string): number {
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    }).resolvedOptions().maximumFractionDigits;
  } catch {
    return 2;
  }
}

function minorToMajor(
  amount: number | null | undefined,
  currency: string,
): number {
  return Number(amount ?? 0) /
    Math.pow(10, currencyDigits(currency));
}

function formatMoney(
  amountMinor: number | null | undefined,
  currency: string,
): string {
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency,
      maximumFractionDigits: currencyDigits(currency),
    }).format(minorToMajor(amountMinor, currency));
  } catch {
    return `${currency} ${minorToMajor(amountMinor, currency).toFixed(2)}`;
  }
}

function formatDate(value?: string | null): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(value?: string | null): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusClass(status: string): string {
  const normalized = status.toLowerCase();

  if (
    ["successful", "paid", "active", "completed"].includes(normalized)
  ) {
    return "ap-status-success";
  }

  if (
    ["pending", "draft", "processing", "initiated"].includes(normalized)
  ) {
    return "ap-status-pending";
  }

  if (
    ["failed", "cancelled", "suspended", "overdue"].includes(normalized)
  ) {
    return "ap-status-danger";
  }

  return "ap-status-neutral";
}

function titleCase(value: string): string {
  return value
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

// ==========================================================
// MAIN COMPONENT
// ==========================================================

export default function ArqliquepayPage() {
  const [section, setSection] = useState<Section>("overview");

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState("");

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [feeRules, setFeeRules] = useState<FeeRule[]>([]);
  const [ledgerAccounts, setLedgerAccounts] = useState<LedgerAccount[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [modal, setModal] = useState<ModalType>(null);

  const [accountForm, setAccountForm] = useState(EMPTY_ACCOUNT_FORM);
  const [invoiceForm, setInvoiceForm] = useState(EMPTY_INVOICE_FORM);

  const [search, setSearch] = useState("");
  const [transactionFilter, setTransactionFilter] = useState("all");

  const [checkoutUrl, setCheckoutUrl] = useState("");
  const [checkoutTransaction, setCheckoutTransaction] = useState("");

  const selectedAccount = useMemo(
    () => accounts.find((account) => account.id === selectedAccountId) ?? null,
    [accounts, selectedAccountId],
  );

  // --------------------------------------------------------
  // LOAD ACCOUNTS
  // --------------------------------------------------------

  const loadAccounts = useCallback(async () => {
    const result = await request<Account[]>(
      `${BASE}/accounts`,
    );

    const nextAccounts = Array.isArray(result) ? result : [];

    setAccounts(nextAccounts);

    setSelectedAccountId((current) => {
      if (current && nextAccounts.some((account) => account.id === current)) {
        return current;
      }

      return nextAccounts[0]?.id ?? "";
    });

    return nextAccounts;
  }, []);

  // --------------------------------------------------------
  // LOAD GLOBAL CATALOGUES
  // --------------------------------------------------------

  const loadCatalogues = useCallback(async () => {
    const [productResult, feeResult] = await Promise.allSettled([
      request<Product[]>(`${BASE}/products`),
      request<FeeRule[]>(`${BASE}/fees/rules`),
    ]);

    if (productResult.status === "fulfilled") {
      setProducts(
        Array.isArray(productResult.value)
          ? productResult.value
          : [],
      );
    }

    if (feeResult.status === "fulfilled") {
      setFeeRules(
        Array.isArray(feeResult.value)
          ? feeResult.value
          : [],
      );
    }
  }, []);

  // --------------------------------------------------------
  // LOAD ACCOUNT DATA
  // --------------------------------------------------------

  const loadAccountData = useCallback(async (accountId: string) => {
    if (!accountId) {
      setTransactions([]);
      setInvoices([]);
      setLedgerAccounts([]);
      return;
    }

    const query = encodeURIComponent(accountId);

    const [transactionResult, invoiceResult, ledgerResult] =
      await Promise.allSettled([
        request<ApiEnvelope<Transaction[]> | Transaction[]>(
          `${BASE}/transactions?account_id=${query}&limit=100`,
        ),
        request<Invoice[]>(
          `${BASE}/accounts/${query}/invoices`,
        ),
        request<LedgerAccount[]>(
          `${BASE}/accounts/${query}/ledger-accounts`,
        ),
      ]);

    if (transactionResult.status === "fulfilled") {
      const value = transactionResult.value;

      const records = Array.isArray(value)
        ? value
        : Array.isArray(value?.transactions)
          ? value.transactions
          : [];

      setTransactions(records);
    } else {
      setTransactions([]);
      console.error(
        "ARQLIQUEPAY transactions:",
        transactionResult.reason,
      );
    }

    if (invoiceResult.status === "fulfilled") {
      setInvoices(
        Array.isArray(invoiceResult.value)
          ? invoiceResult.value
          : [],
      );
    } else {
      setInvoices([]);
      console.error(
        "ARQLIQUEPAY invoices:",
        invoiceResult.reason,
      );
    }

    if (ledgerResult.status === "fulfilled") {
      setLedgerAccounts(
        Array.isArray(ledgerResult.value)
          ? ledgerResult.value
          : [],
      );
    } else {
      setLedgerAccounts([]);
      console.error(
        "ARQLIQUEPAY ledger:",
        ledgerResult.reason,
      );
    }
  }, []);

  // --------------------------------------------------------
  // INITIAL LOAD
  // --------------------------------------------------------

  const initialize = useCallback(async () => {
    setError("");

    try {
      const loadedAccounts = await loadAccounts();

      await loadCatalogues();

      if (loadedAccounts.length > 0) {
        await loadAccountData(loadedAccounts[0].id);
      }
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    }
  }, [loadAccounts, loadCatalogues, loadAccountData]);

  useEffect(() => {
    let mounted = true;

    async function run() {
      setLoading(true);

      try {
        await initialize();
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void run();

    return () => {
      mounted = false;
    };
  }, [initialize]);

  useEffect(() => {
    if (!selectedAccountId) return;

    void loadAccountData(selectedAccountId);
  }, [selectedAccountId, loadAccountData]);

  // --------------------------------------------------------
  // REFRESH
  // --------------------------------------------------------

  async function handleRefresh() {
    setRefreshing(true);
    setError("");

    try {
      await loadAccounts();
      await loadCatalogues();

      if (selectedAccountId) {
        await loadAccountData(selectedAccountId);
      }

      setSuccessMessage("Your billing information has been refreshed.");
    } catch (refreshError) {
      setError(getErrorMessage(refreshError));
    } finally {
      setRefreshing(false);
    }
  }

  // --------------------------------------------------------
  // CREATE ACCOUNT
  // --------------------------------------------------------

  async function handleCreateAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSubmitting(true);
    setError("");
    setSuccessMessage("");

    try {
      const result = await request<Account>(
        `${BASE}/accounts`,
        "POST",
        {
          account_type: accountForm.account_type,
          display_name: accountForm.display_name.trim(),
          email: accountForm.email.trim() || undefined,
          phone: accountForm.phone.trim() || undefined,
          country_code: accountForm.country_code,
          currency: accountForm.currency,
        },
      );

      await loadAccounts();

      if (result?.id) {
        setSelectedAccountId(result.id);
      }

      setAccountForm(EMPTY_ACCOUNT_FORM);
      setModal(null);
      setSuccessMessage("Billing account created successfully.");
    } catch (createError) {
      setError(getErrorMessage(createError));
    } finally {
      setSubmitting(false);
    }
  }

  // --------------------------------------------------------
  // CREATE INVOICE
  // --------------------------------------------------------

  async function handleCreateInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedAccount) {
      setError("Select a billing account first.");
      return;
    }

    const amount = Number(invoiceForm.amount);

    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter a valid invoice amount.");
      return;
    }

    const amountMinor = Math.round(
      amount * Math.pow(10, currencyDigits(selectedAccount.currency)),
    );

    setSubmitting(true);
    setError("");
    setSuccessMessage("");

    try {
      await request<unknown>(
        `${BASE}/invoices`,
        "POST",
        {
          billing_account_id: selectedAccount.id,
          items: [
            {
              description: invoiceForm.description.trim(),
              quantity: 1,
              unit_amount_minor: amountMinor,
            },
          ],
          due_date: invoiceForm.due_date || null,
          notes: invoiceForm.notes.trim() || undefined,
        },
      );

      await loadAccountData(selectedAccount.id);

      setInvoiceForm(EMPTY_INVOICE_FORM);
      setModal(null);
      setSuccessMessage("Invoice created successfully.");
    } catch (createError) {
      setError(getErrorMessage(createError));
    } finally {
      setSubmitting(false);
    }
  }

  // --------------------------------------------------------
  // START CHECKOUT
  // --------------------------------------------------------

  async function handleCheckout(invoice: Invoice) {
    if (!invoice.id) return;

    setError("");
    setSuccessMessage("");
    setCheckoutUrl("");
    setCheckoutTransaction("");
    setSubmitting(true);

    try {
      const result = await request<{
        success?: boolean;
        transaction_id: string;
        transaction_reference: string;
        checkout_url: string;
        provider?: string;
      }>(
        `${BASE}/payments/checkout`,
        "POST",
        {
          invoice_id: invoice.id,
          idempotency_key: crypto.randomUUID(),
        },
      );

      if (!result?.checkout_url) {
        throw new Error("The payment provider did not return a checkout link.");
      }

      setCheckoutUrl(result.checkout_url);
      setCheckoutTransaction(
        result.transaction_reference ?? result.transaction_id,
      );

      setSuccessMessage(
        "Checkout created. Continue using the secure payment link below.",
      );

      await loadAccountData(invoice.billing_account_id);
    } catch (checkoutError) {
      setError(getErrorMessage(checkoutError));
    } finally {
      setSubmitting(false);
    }
  }

  // --------------------------------------------------------
  // FILTERING
  // --------------------------------------------------------

  const filteredTransactions = useMemo(() => {
    const query = search.trim().toLowerCase();

    return transactions.filter((transaction) => {
      const matchesSearch =
        !query ||
        transaction.transaction_reference.toLowerCase().includes(query) ||
        (transaction.description ?? "").toLowerCase().includes(query) ||
        transaction.status.toLowerCase().includes(query);

      const matchesStatus =
        transactionFilter === "all" ||
        transaction.status.toLowerCase() === transactionFilter;

      return matchesSearch && matchesStatus;
    });
  }, [transactions, search, transactionFilter]);

  const filteredInvoices = useMemo(() => {
    const query = search.trim().toLowerCase();

    return invoices.filter((invoice) => {
      return (
        !query ||
        invoice.invoice_number.toLowerCase().includes(query) ||
        invoice.status.toLowerCase().includes(query)
      );
    });
  }, [invoices, search]);

  // --------------------------------------------------------
  // FINANCIAL SUMMARY
  // --------------------------------------------------------

  const summary = useMemo(() => {
    const successful = transactions.filter(
      (item) => item.status.toLowerCase() === "successful",
    );

    const pending = transactions.filter(
      (item) => item.status.toLowerCase() === "pending",
    );

    const collections = successful.reduce(
      (total, item) => total + Number(item.amount_minor || 0),
      0,
    );

    const outstanding = invoices.reduce(
      (total, invoice) => total + Number(invoice.amount_due_minor || 0),
      0,
    );

    return {
      collections,
      successfulCount: successful.length,
      pendingCount: pending.length,
      transactionCount: transactions.length,
      outstanding,
    };
  }, [transactions, invoices]);

  // --------------------------------------------------------
  // EXPORT TRANSACTIONS
  // --------------------------------------------------------

  function exportTransactions() {
    if (!transactions.length) {
      setError("There are no transactions to export.");
      return;
    }

    const headers = [
      "Reference",
      "Description",
      "Type",
      "Status",
      "Amount Minor",
      "Currency",
      "Date",
    ];

    const rows = transactions.map((transaction) => [
      transaction.transaction_reference,
      transaction.description ?? "",
      transaction.transaction_type,
      transaction.status,
      String(transaction.amount_minor),
      transaction.currency,
      transaction.created_at,
    ]);

    const csv = [headers, ...rows]
      .map((row) =>
        row
          .map((value) => `"${String(value).replace(/"/g, '""')}"`)
          .join(","),
      )
      .join("\n");

    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "arqliquepay-transactions.csv";
    link.click();

    URL.revokeObjectURL(url);
  }

  // --------------------------------------------------------
  // LOADING SCREEN
  // --------------------------------------------------------

  if (loading) {
    return (
      <div className="ap-loading">
        <div className="ap-loading-mark">
          <Wallet size={28} />
        </div>

        <Loader2 className="ap-spin" size={25} />

        <p>Preparing ARQLIQUEPAY...</p>
      </div>
    );
  }

  // --------------------------------------------------------
  // RENDER
  // --------------------------------------------------------

  return (
    <div className="arqliquepay-page">

      {/* HEADER */}

      <header className="ap-header">
        <div className="ap-header-brand">
          <div className="ap-brand-icon">
            <Wallet size={23} />
          </div>

          <div>
            <div className="ap-eyebrow">ARQLIQUE FINANCIAL SERVICES</div>
            <h1>ARQLIQUEPAY</h1>
            <p>Central billing and payment management</p>
          </div>
        </div>

        <div className="ap-header-actions">
          <div className="ap-secure-indicator">
            <ShieldCheck size={15} />
            <span>Secure workspace</span>
          </div>

          <button
            type="button"
            className="ap-icon-button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            aria-label="Refresh"
          >
            <RefreshCw
              size={17}
              className={refreshing ? "ap-spin" : ""}
            />
          </button>

          <button
            type="button"
            className="ap-primary-button"
            onClick={() => setModal("account")}
          >
            <Plus size={17} />
            New account
          </button>
        </div>
      </header>

      {/* NOTIFICATIONS */}

      {error && (
        <div className="ap-alert ap-alert-error">
          <AlertCircle size={18} />
          <span>{error}</span>

          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Dismiss error"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {successMessage && (
        <div className="ap-alert ap-alert-success">
          <CheckCircle2 size={18} />
          <span>{successMessage}</span>

          <button
            type="button"
            onClick={() => setSuccessMessage("")}
            aria-label="Dismiss message"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* ACCOUNT SELECTOR */}

      <section className="ap-account-bar">
        <div className="ap-account-heading">
          <div className="ap-account-avatar">
            <Building2 size={19} />
          </div>

          <div>
            <span>ACTIVE BILLING ACCOUNT</span>

            <strong>
              {selectedAccount?.display_name ?? "No billing account"}
            </strong>
          </div>
        </div>

        {accounts.length > 0 ? (
          <div className="ap-account-select-wrap">
            <select
              value={selectedAccountId}
              onChange={(event) => setSelectedAccountId(event.target.value)}
              aria-label="Select billing account"
            >
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.display_name}
                </option>
              ))}
            </select>

            <ChevronDown size={16} />
          </div>
        ) : (
          <button
            type="button"
            className="ap-secondary-button"
            onClick={() => setModal("account")}
          >
            <Plus size={16} />
            Create your first account
          </button>
        )}

        {selectedAccount && (
          <div className="ap-account-meta">
            <span className="ap-account-type">
              {titleCase(selectedAccount.account_type)}
            </span>

            <span className="ap-account-currency">
              {selectedAccount.currency}
            </span>

            <span className={`ap-status ${statusClass(selectedAccount.status)}`}>
              {titleCase(selectedAccount.status)}
            </span>
          </div>
        )}
      </section>

      {/* NAVIGATION */}

      <nav className="ap-navigation">
        {NAVIGATION.map((item) => {
          const Icon = item.icon;

          return (
            <button
              key={item.id}
              type="button"
              className={section === item.id ? "active" : ""}
              onClick={() => {
                setSection(item.id);
                setSearch("");
              }}
            >
              <Icon size={17} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* MAIN CONTENT */}

      <main className="ap-content">

        {/* OVERVIEW */}

        {section === "overview" && (
          <>
            <div className="ap-section-heading">
              <div>
                <span className="ap-eyebrow">FINANCIAL OVERVIEW</span>
                <h2>Welcome to your payment centre</h2>
                <p>
                  Monitor collections, invoices and transaction activity.
                </p>
              </div>

              <button
                type="button"
                className="ap-secondary-button"
                onClick={() => setSection("transactions")}
              >
                View transactions
                <ArrowUpRight size={16} />
              </button>
            </div>

            {!selectedAccount ? (
              <div className="ap-empty-state">
                <div className="ap-empty-icon">
                  <Wallet size={30} />
                </div>

                <h3>Create your billing account</h3>

                <p>
                  Create a billing account to start managing invoices,
                  payments and financial records.
                </p>

                <button
                  type="button"
                  className="ap-primary-button"
                  onClick={() => setModal("account")}
                >
                  <Plus size={17} />
                  Create billing account
                </button>
              </div>
            ) : (
              <>
                <div className="ap-stat-grid">

                  <article className="ap-stat-card ap-stat-highlight">
                    <div className="ap-stat-top">
                      <span>Successful collections</span>
                      <div className="ap-stat-icon green">
                        <ArrowDownLeft size={19} />
                      </div>
                    </div>

                    <strong>
                      {formatMoney(
                        summary.collections,
                        selectedAccount.currency,
                      )}
                    </strong>

                    <small>
                      From successful transactions in the retrieved records
                    </small>
                  </article>

                  <article className="ap-stat-card">
                    <div className="ap-stat-top">
                      <span>Transactions</span>
                      <div className="ap-stat-icon blue">
                        <Activity size={19} />
                      </div>
                    </div>

                    <strong>{summary.transactionCount}</strong>

                    <small>Retrieved transaction records</small>
                  </article>

                  <article className="ap-stat-card">
                    <div className="ap-stat-top">
                      <span>Pending transactions</span>
                      <div className="ap-stat-icon amber">
                        <Clock3 size={19} />
                      </div>
                    </div>

                    <strong>{summary.pendingCount}</strong>

                    <small>Awaiting final payment status</small>
                  </article>

                  <article className="ap-stat-card">
                    <div className="ap-stat-top">
                      <span>Outstanding invoices</span>
                      <div className="ap-stat-icon purple">
                        <FileText size={19} />
                      </div>
                    </div>

                    <strong>
                      {formatMoney(
                        summary.outstanding,
                        selectedAccount.currency,
                      )}
                    </strong>

                    <small>Outstanding amount across retrieved invoices</small>
                  </article>
                </div>

                <div className="ap-overview-grid">

                  <section className="ap-panel ap-activity-panel">
                    <div className="ap-panel-heading">
                      <div>
                        <h3>Recent transactions</h3>
                        <p>Your latest payment activity</p>
                      </div>

                      <button
                        type="button"
                        className="ap-text-button"
                        onClick={() => setSection("transactions")}
                      >
                        View all
                        <ArrowUpRight size={15} />
                      </button>
                    </div>

                    {transactions.length === 0 ? (
                      <EmptyState
                        icon={<Activity size={25} />}
                        title="No transactions yet"
                        description="Transactions will appear here when payments are initiated."
                      />
                    ) : (
                      <div className="ap-transaction-list">
                        {transactions.slice(0, 6).map((transaction) => (
                          <TransactionRow
                            key={transaction.id}
                            transaction={transaction}
                          />
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="ap-panel ap-quick-panel">
                    <div className="ap-panel-heading">
                      <div>
                        <h3>Quick actions</h3>
                        <p>Manage your billing operations</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="ap-quick-action"
                      onClick={() => setModal("invoice")}
                      disabled={!selectedAccount}
                    >
                      <div className="ap-quick-icon purple">
                        <Plus size={19} />
                      </div>

                      <div>
                        <strong>Create invoice</strong>
                        <span>Generate a new billing invoice</span>
                      </div>

                      <ArrowUpRight size={17} />
                    </button>

                    <button
                      type="button"
                      className="ap-quick-action"
                      onClick={() => setSection("transactions")}
                    >
                      <div className="ap-quick-icon green">
                        <CreditCard size={19} />
                      </div>

                      <div>
                        <strong>View transactions</strong>
                        <span>Review payment records</span>
                      </div>

                      <ArrowUpRight size={17} />
                    </button>

                    <button
                      type="button"
                      className="ap-quick-action"
                      onClick={() => setSection("fees")}
                    >
                      <div className="ap-quick-icon amber">
                        <CircleDollarSign size={19} />
                      </div>

                      <div>
                        <strong>Fee management</strong>
                        <span>Review active fee rules</span>
                      </div>

                      <ArrowUpRight size={17} />
                    </button>

                    <button
                      type="button"
                      className="ap-quick-action"
                      onClick={exportTransactions}
                    >
                      <div className="ap-quick-icon blue">
                        <Download size={19} />
                      </div>

                      <div>
                        <strong>Export transactions</strong>
                        <span>Download your transaction records</span>
                      </div>

                      <ArrowUpRight size={17} />
                    </button>
                  </section>
                </div>

                <section className="ap-panel ap-account-summary">
                  <div className="ap-panel-heading">
                    <div>
                      <h3>Account information</h3>
                      <p>Billing account details</p>
                    </div>

                    <BadgeCheck size={21} />
                  </div>

                  <div className="ap-information-grid">
                    <InfoItem
                      label="Account name"
                      value={selectedAccount.display_name}
                    />

                    <InfoItem
                      label="Account type"
                      value={titleCase(selectedAccount.account_type)}
                    />

                    <InfoItem
                      label="Currency"
                      value={selectedAccount.currency}
                    />

                    <InfoItem
                      label="Your role"
                      value={titleCase(
                        selectedAccount.membership?.role ?? "member",
                      )}
                    />

                    <InfoItem
                      label="Account email"
                      value={selectedAccount.email || "Not provided"}
                    />

                    <InfoItem
                      label="Created"
                      value={formatDate(selectedAccount.created_at)}
                    />
                  </div>
                </section>
              </>
            )}
          </>
        )}

        {/* TRANSACTIONS */}

        {section === "transactions" && (
          <>
            <div className="ap-section-heading">
              <div>
                <span className="ap-eyebrow">PAYMENT ACTIVITY</span>
                <h2>Transactions</h2>
                <p>Review and track payments associated with this account.</p>
              </div>

              <button
                type="button"
                className="ap-secondary-button"
                onClick={exportTransactions}
              >
                <Download size={16} />
                Export CSV
              </button>
            </div>

            <section className="ap-panel">
              <div className="ap-table-toolbar">
                <div className="ap-search">
                  <Search size={17} />

                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search reference or description..."
                  />
                </div>

                <div className="ap-filter-control">
                  <Filter size={16} />

                  <select
                    value={transactionFilter}
                    onChange={(event) =>
                      setTransactionFilter(event.target.value)
                    }
                  >
                    <option value="all">All statuses</option>
                    <option value="successful">Successful</option>
                    <option value="pending">Pending</option>
                    <option value="failed">Failed</option>
                  </select>
                </div>
              </div>

              {filteredTransactions.length === 0 ? (
                <EmptyState
                  icon={<Activity size={25} />}
                  title="No matching transactions"
                  description="Transactions matching your search will appear here."
                />
              ) : (
                <div className="ap-table-scroll">
                  <table className="ap-table">
                    <thead>
                      <tr>
                        <th>Transaction</th>
                        <th>Type</th>
                        <th>Date</th>
                        <th>Provider</th>
                        <th>Status</th>
                        <th className="align-right">Amount</th>
                      </tr>
                    </thead>

                    <tbody>
                      {filteredTransactions.map((transaction) => (
                        <tr key={transaction.id}>
                          <td>
                            <strong>
                              {transaction.transaction_reference}
                            </strong>

                            <small>
                              {transaction.description || "Payment transaction"}
                            </small>
                          </td>

                          <td>{titleCase(transaction.transaction_type)}</td>

                          <td>{formatDateTime(transaction.created_at)}</td>

                          <td>
                            {transaction.provider_code
                              ? titleCase(transaction.provider_code)
                              : "—"}
                          </td>

                          <td>
                            <StatusBadge status={transaction.status} />
                          </td>

                          <td className="align-right ap-money-cell">
                            {formatMoney(
                              transaction.amount_minor,
                              transaction.currency,
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

        {/* INVOICES */}

        {section === "invoices" && (
          <>
            <div className="ap-section-heading">
              <div>
                <span className="ap-eyebrow">BILLING MANAGEMENT</span>
                <h2>Invoices</h2>
                <p>Create invoices and manage outstanding payments.</p>
              </div>

              <button
                type="button"
                className="ap-primary-button"
                onClick={() => setModal("invoice")}
                disabled={!selectedAccount}
              >
                <Plus size={17} />
                Create invoice
              </button>
            </div>

            {checkoutUrl && (
              <div className="ap-checkout-card">
                <div>
                  <span className="ap-eyebrow">SECURE CHECKOUT READY</span>
                  <strong>Payment checkout has been created</strong>
                  <small>{checkoutTransaction}</small>
                </div>

                <a
                  href={checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ap-primary-button"
                >
                  Continue to payment
                  <ArrowUpRight size={16} />
                </a>
              </div>
            )}

            <section className="ap-panel">
              <div className="ap-table-toolbar">
                <div className="ap-search">
                  <Search size={17} />

                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search invoice number..."
                  />
                </div>

                <span className="ap-record-count">
                  {filteredInvoices.length} invoices
                </span>
              </div>

              {filteredInvoices.length === 0 ? (
                <EmptyState
                  icon={<Receipt size={25} />}
                  title="No invoices found"
                  description="Create your first invoice to begin managing billing."
                />
              ) : (
                <div className="ap-table-scroll">
                  <table className="ap-table">
                    <thead>
                      <tr>
                        <th>Invoice</th>
                        <th>Issued</th>
                        <th>Due date</th>
                        <th>Status</th>
                        <th className="align-right">Total</th>
                        <th className="align-right">Outstanding</th>
                        <th>Action</th>
                      </tr>
                    </thead>

                    <tbody>
                      {filteredInvoices.map((invoice) => (
                        <tr key={invoice.id}>
                          <td>
                            <strong>{invoice.invoice_number}</strong>
                            <small>{invoice.id.slice(0, 8)}</small>
                          </td>

                          <td>{formatDate(invoice.issue_date)}</td>

                          <td>{formatDate(invoice.due_date)}</td>

                          <td>
                            <StatusBadge status={invoice.status} />
                          </td>

                          <td className="align-right ap-money-cell">
                            {formatMoney(invoice.total_minor, invoice.currency)}
                          </td>

                          <td className="align-right ap-money-cell">
                            {formatMoney(
                              invoice.amount_due_minor,
                              invoice.currency,
                            )}
                          </td>

                          <td>
                            {Number(invoice.amount_due_minor) > 0 ? (
                              <button
                                type="button"
                                className="ap-small-button"
                                onClick={() => void handleCheckout(invoice)}
                                disabled={submitting}
                              >
                                {submitting ? (
                                  <Loader2 size={14} className="ap-spin" />
                                ) : (
                                  <CreditCard size={14} />
                                )}

                                Checkout
                              </button>
                            ) : (
                              <span className="ap-paid-label">
                                <CheckCircle2 size={14} />
                                Paid
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

        {/* PRODUCTS */}

        {section === "products" && (
          <>
            <div className="ap-section-heading">
              <div>
                <span className="ap-eyebrow">ARQLIQUE ECOSYSTEM</span>
                <h2>Products & plans</h2>
                <p>Explore the products available in the billing catalogue.</p>
              </div>
            </div>

            <div className="ap-product-grid">
              {products.length === 0 ? (
                <EmptyState
                  icon={<Layers3 size={25} />}
                  title="No products available"
                  description="The product catalogue returned no active products."
                />
              ) : (
                products.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                  />
                ))
              )}
            </div>
          </>
        )}

        {/* FEES */}

        {section === "fees" && (
          <>
            <div className="ap-section-heading">
              <div>
                <span className="ap-eyebrow">PRICING & COMMISSIONS</span>
                <h2>Fee management</h2>
                <p>Review the active fee rules configured for ARQLIQUEPAY.</p>
              </div>
            </div>

            <section className="ap-panel">
              {feeRules.length === 0 ? (
                <EmptyState
                  icon={<CircleDollarSign size={25} />}
                  title="No active fee rules"
                  description="No active fee rules were returned by the billing API."
                />
              ) : (
                <div className="ap-fee-grid">
                  {feeRules.map((rule) => (
                    <article className="ap-fee-card" key={rule.id}>
                      <div className="ap-fee-icon">
                        <CircleDollarSign size={21} />
                      </div>

                      <div className="ap-fee-topline">
                        <span>{rule.rule_code}</span>
                        <StatusBadge status="active" />
                      </div>

                      <h3>{titleCase(rule.scope_code)}</h3>

                      <p>
                        {rule.description || "Configured billing fee rule."}
                      </p>

                      <div className="ap-fee-value">
                        {rule.fee_type === "percentage" ||
                        rule.rate_basis_points != null
                          ? `${(Number(rule.rate_basis_points ?? 0) / 100).toFixed(2)}%`
                          : rule.fixed_amount_minor != null
                            ? formatMoney(
                                rule.fixed_amount_minor,
                                rule.currency || selectedAccount?.currency || "NGN",
                              )
                            : titleCase(rule.fee_type)}
                      </div>

                      <small>
                        {rule.calculation_mode
                          ? titleCase(rule.calculation_mode)
                          : "Calculation mode not specified"}
                      </small>

                      <div className="ap-fee-dates">
                        <span>
                          Effective: {formatDate(rule.effective_from)}
                        </span>

                        <span>
                          Until: {formatDate(rule.effective_until)}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* LEDGER */}

        {section === "ledger" && (
          <>
            <div className="ap-section-heading">
              <div>
                <span className="ap-eyebrow">FINANCIAL RECORDS</span>
                <h2>Ledger accounts</h2>
                <p>Review the financial ledger accounts for this billing account.</p>
              </div>
            </div>

            <section className="ap-panel">
              {ledgerAccounts.length === 0 ? (
                <EmptyState
                  icon={<Banknote size={25} />}
                  title="No ledger accounts available"
                  description="No active ledger accounts were returned for this billing account."
                />
              ) : (
                <div className="ap-table-scroll">
                  <table className="ap-table">
                    <thead>
                      <tr>
                        <th>Account code</th>
                        <th>Account name</th>
                        <th>Account type</th>
                        <th>Currency</th>
                        <th>Classification</th>
                        <th>Status</th>
                      </tr>
                    </thead>

                    <tbody>
                      {ledgerAccounts.map((ledger) => (
                        <tr key={ledger.id}>
                          <td>
                            <strong>{ledger.account_code}</strong>
                          </td>

                          <td>{ledger.account_name}</td>

                          <td>{titleCase(ledger.account_type)}</td>

                          <td>{ledger.currency}</td>

                          <td>
                            {ledger.is_system ? "System" : "Custom"}
                          </td>

                          <td>
                            <StatusBadge
                              status={ledger.is_active ? "active" : "inactive"}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

      </main>

      {/* FOOTER */}

      <footer className="ap-footer">
        <div>
          <ShieldCheck size={15} />
          <span>ARQLIQUEPAY · Secure billing infrastructure</span>
        </div>

        <span>Financial records are retrieved from your billing account.</span>
      </footer>

      {/* ACCOUNT MODAL */}

      {modal === "account" && (
        <Modal
          title="Create billing account"
          subtitle="Set up an account for your financial operations."
          onClose={() => setModal(null)}
        >
          <form
            className="ap-form"
            onSubmit={handleCreateAccount}
          >
            <label>
              Account type

              <select
                value={accountForm.account_type}
                onChange={(event) =>
                  setAccountForm({
                    ...accountForm,
                    account_type: event.target.value,
                  })
                }
              >
                <option value="individual">Individual</option>
                <option value="business">Business</option>
                <option value="creator">Creator</option>
                <option value="merchant">Merchant</option>
              </select>
            </label>

            <label>
              Account name

              <input
                required
                minLength={2}
                maxLength={120}
                value={accountForm.display_name}
                onChange={(event) =>
                  setAccountForm({
                    ...accountForm,
                    display_name: event.target.value,
                  })
                }
                placeholder="Enter account name"
              />
            </label>

            <div className="ap-form-row">
              <label>
                Email

                <input
                  type="email"
                  value={accountForm.email}
                  onChange={(event) =>
                    setAccountForm({
                      ...accountForm,
                      email: event.target.value,
                    })
                  }
                  placeholder="billing@example.com"
                />
              </label>

              <label>
                Phone

                <input
                  value={accountForm.phone}
                  onChange={(event) =>
                    setAccountForm({
                      ...accountForm,
                      phone: event.target.value,
                    })
                  }
                  placeholder="Phone number"
                />
              </label>
            </div>

            <div className="ap-form-row">
              <label>
                Country code

                <input
                  maxLength={2}
                  value={accountForm.country_code}
                  onChange={(event) =>
                    setAccountForm({
                      ...accountForm,
                      country_code: event.target.value.toUpperCase(),
                    })
                  }
                />
              </label>

              <label>
                Currency

                <select
                  value={accountForm.currency}
                  onChange={(event) =>
                    setAccountForm({
                      ...accountForm,
                      currency: event.target.value,
                    })
                  }
                >
                  <option value="NGN">NGN — Nigerian Naira</option>
                  <option value="USD">USD — US Dollar</option>
                  <option value="GBP">GBP — British Pound</option>
                  <option value="EUR">EUR — Euro</option>
                  <option value="GHS">GHS — Ghanaian Cedi</option>
                  <option value="KES">KES — Kenyan Shilling</option>
                </select>
              </label>
            </div>

            <div className="ap-modal-actions">
              <button
                type="button"
                className="ap-secondary-button"
                onClick={() => setModal(null)}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="ap-primary-button"
                disabled={submitting}
              >
                {submitting ? (
                  <Loader2 size={16} className="ap-spin" />
                ) : (
                  <Plus size={16} />
                )}

                Create account
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* INVOICE MODAL */}

      {modal === "invoice" && (
        <Modal
          title="Create invoice"
          subtitle={`Create an invoice for ${selectedAccount?.display_name ?? "your account"}.`}
          onClose={() => setModal(null)}
        >
          <form
            className="ap-form"
            onSubmit={handleCreateInvoice}
          >
            <label>
              Invoice description

              <input
                required
                maxLength={500}
                value={invoiceForm.description}
                onChange={(event) =>
                  setInvoiceForm({
                    ...invoiceForm,
                    description: event.target.value,
                  })
                }
                placeholder="e.g. Platform subscription"
              />
            </label>

            <label>
              Amount ({selectedAccount?.currency ?? "NGN"})

              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                value={invoiceForm.amount}
                onChange={(event) =>
                  setInvoiceForm({
                    ...invoiceForm,
                    amount: event.target.value,
                  })
                }
                placeholder="0.00"
              />
            </label>

            <label>
              Due date

              <input
                type="date"
                value={invoiceForm.due_date}
                onChange={(event) =>
                  setInvoiceForm({
                    ...invoiceForm,
                    due_date: event.target.value,
                  })
                }
              />
            </label>

            <label>
              Notes

              <textarea
                rows={3}
                maxLength={2000}
                value={invoiceForm.notes}
                onChange={(event) =>
                  setInvoiceForm({
                    ...invoiceForm,
                    notes: event.target.value,
                  })
                }
                placeholder="Optional invoice notes..."
              />
            </label>

            <div className="ap-modal-actions">
              <button
                type="button"
                className="ap-secondary-button"
                onClick={() => setModal(null)}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="ap-primary-button"
                disabled={submitting}
              >
                {submitting ? (
                  <Loader2 size={16} className="ap-spin" />
                ) : (
                  <FileText size={16} />
                )}

                Create invoice
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

// ==========================================================
// REUSABLE COMPONENTS
// ==========================================================

function EmptyState({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="ap-empty-state">
      <div className="ap-empty-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`ap-status ${statusClass(status)}`}>
      <span className="ap-status-dot" />
      {titleCase(status)}
    </span>
  );
}

function TransactionRow({
  transaction,
}: {
  transaction: Transaction;
}) {
  const successful = transaction.status.toLowerCase() === "successful";

  return (
    <div className="ap-transaction-row">
      <div className={`ap-transaction-icon ${successful ? "success" : "pending"}`}>
        {successful ? (
          <ArrowDownLeft size={18} />
        ) : (
          <Clock3 size={18} />
        )}
      </div>

      <div className="ap-transaction-description">
        <strong>
          {transaction.description || transaction.transaction_reference}
        </strong>

        <small>
          {transaction.transaction_reference} ·{" "}
          {formatDate(transaction.created_at)}
        </small>
      </div>

      <div className="ap-transaction-amount">
        <strong>
          {formatMoney(transaction.amount_minor, transaction.currency)}
        </strong>

        <StatusBadge status={transaction.status} />
      </div>
    </div>
  );
}

function InfoItem({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="ap-info-item">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ProductCard({ product }: { product: Product }) {
  return (
    <article className="ap-product-card">
      <div className="ap-product-icon">
        <Layers3 size={22} />
      </div>

      <div className="ap-product-heading">
        <h3>{product.name}</h3>

        <StatusBadge status={product.is_active ? "active" : "inactive"} />
      </div>

      <p>{product.description || "ARQLIQUE ecosystem product."}</p>

      <div className="ap-product-meta">
        <span>{product.code}</span>

        <span>
          {product.is_core ? "Core product" : titleCase(product.product_type || "Product")}
        </span>
      </div>

      <div className="ap-product-footer">
        <span>Product catalogue</span>
        <BadgeCheck size={17} />
      </div>
    </article>
  );
}

function Modal({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="ap-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="ap-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ap-modal-title"
      >
        <div className="ap-modal-header">
          <div>
            <h2 id="ap-modal-title">{title}</h2>
            <p>{subtitle}</p>
          </div>

          <button
            type="button"
            className="ap-icon-button"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={19} />
          </button>
        </div>

        {children}
      </section>
    </div>
  );
}