import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import type { ApiContext } from "./router.ts";

import {
  badRequest,
  notFound,
} from "../_shared/errors.ts";

import { jsonResponse } from "../_shared/response.ts";

// ==========================================================
// ARQLIQUEPAY — CENTRAL BILLING API
// ==========================================================

type AccountType =
  | "individual"
  | "business"
  | "creator"
  | "merchant";

type AccountRole =
  | "owner"
  | "billing_admin"
  | "finance"
  | "viewer"
  | "member";

const ACCOUNT_TYPES: AccountType[] = [
  "individual",
  "business",
  "creator",
  "merchant",
];

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// ==========================================================
// DATABASE CLIENT
// ==========================================================

function getAdminClient() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get(
    "SUPABASE_SERVICE_ROLE_KEY",
  );

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "ARQLIQUEPAY database configuration is unavailable.",
    );
  }

  return createClient(
    supabaseUrl,
    serviceRoleKey,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    },
  );
}

// ==========================================================
// RESPONSE HELPERS
// ==========================================================

function normalizePath(pathname: string): string {
  const normalized = pathname
    .replace(
      /^\/functions\/v1\/api(?=\/|$)/,
      "/api",
    )
    .replace(
      /^\/v1(?=\/|$)/,
      "/api/v1",
    )
    .replace(/\/+$/, "");

  return normalized || "/";
}

function errorResponse(
  message: string,
  status = 500,
): Response {
  return new Response(
    JSON.stringify({
      success: false,
      error: message,
    }),
    {
      status,
      headers: {
        "Content-Type": "application/json",
      },
    },
  );
}

function successResponse(
  data: unknown,
  message = "Request completed successfully.",
  status = 200,
): Response {
  return new Response(
    JSON.stringify({
      success: true,
      message,
      data,
    }),
    {
      status,
      headers: {
        "Content-Type": "application/json",
      },
    },
  );
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    UUID_PATTERN.test(value)
  );
}

function isSafeMinorAmount(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

async function readJson(
  req: Request,
): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      throw new Error("Invalid JSON object.");
    }

    return body as Record<string, unknown>;
  } catch {
    throw badRequest(
      "A valid JSON request body is required.",
    );
  }
}

// ==========================================================
// ACCOUNT AUTHORIZATION
// ==========================================================

async function getAccountMembership(
  accountId: string,
  userId: string,
) {
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from("arqliquepay_account_members")
    .select(`
      id,
      account_id,
      user_id,
      role,
      status
    `)
    .eq("account_id", accountId)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();

  if (error) {
    console.error(
      "ARQLIQUEPAY membership lookup failed:",
      error,
    );

    throw new Error(
      "Unable to verify billing account membership.",
    );
  }

  return data;
}

async function requireAccountAccess(
  accountId: string,
  context: ApiContext,
  allowedRoles?: AccountRole[],
) {
  if (!isUuid(accountId)) {
    throw badRequest("Invalid billing account ID.");
  }

  const membership = await getAccountMembership(
    accountId,
    context.user.id,
  );

  if (!membership) {
    throw notFound(
      "Billing account not found or access denied.",
    );
  }

  if (
    allowedRoles &&
    !allowedRoles.includes(
      membership.role as AccountRole,
    )
  ) {
    throw badRequest(
      "You do not have permission to perform this billing operation.",
    );
  }

  return membership;
}

// ==========================================================
// GET BILLING ACCOUNTS
// ==========================================================

async function listAccounts(
  context: ApiContext,
): Promise<Response> {
  const supabase = getAdminClient();

  const {
    data: memberships,
    error: membershipError,
  } = await supabase
    .from("arqliquepay_account_members")
    .select("account_id, role, status")
    .eq("user_id", context.user.id)
    .eq("status", "active");

  if (membershipError) {
    console.error(membershipError);

    return errorResponse(
      "Unable to retrieve billing accounts.",
    );
  }

  const accountIds = [
    ...new Set(
      (memberships ?? []).map(
        (membership) => membership.account_id,
      ),
    ),
  ];

  if (!accountIds.length) {
    return jsonResponse({
      success: true,
      data: [],
      count: 0,
    });
  }

  const {
    data: accounts,
    error,
  } = await supabase
    .from("arqliquepay_accounts")
    .select(`
      id,
      account_type,
      display_name,
      owner_user_id,
      institution_id,
      email,
      phone,
      country_code,
      currency,
      status,
      metadata,
      created_at,
      updated_at
    `)
    .in("id", accountIds)
    .eq("status", "active");

  if (error) {
    console.error(error);

    return errorResponse(
      "Unable to retrieve billing accounts.",
    );
  }

  const membershipMap = new Map(
    (memberships ?? []).map((membership) => [
      membership.account_id,
      membership,
    ]),
  );

  const result = (accounts ?? []).map((account) => ({
    ...account,
    membership: membershipMap.get(account.id) ?? null,
  }));

  return jsonResponse({
    success: true,
    data: result,
    count: result.length,
  });
}

// ==========================================================
// CREATE BILLING ACCOUNT
// ==========================================================

async function createAccount(
  context: ApiContext,
): Promise<Response> {
  const body = await readJson(context.req);

  const accountType = body.account_type;
  const displayName = body.display_name;
  const currency = body.currency ?? "NGN";

  if (
    typeof accountType !== "string" ||
    !ACCOUNT_TYPES.includes(accountType as AccountType)
  ) {
    throw badRequest("Invalid billing account type.");
  }

  if (
    typeof displayName !== "string" ||
    displayName.trim().length < 2 ||
    displayName.trim().length > 120
  ) {
    throw badRequest(
      "display_name must contain between 2 and 120 characters.",
    );
  }

  if (
    typeof currency !== "string" ||
    !/^[A-Za-z]{3}$/.test(currency)
  ) {
    throw badRequest("Invalid currency code.");
  }

  const email =
    typeof body.email === "string"
      ? body.email.trim()
      : null;

  const phone =
    typeof body.phone === "string"
      ? body.phone.trim()
      : null;

  const countryCode =
    typeof body.country_code === "string"
      ? body.country_code.toUpperCase()
      : null;

  if (
    countryCode &&
    !/^[A-Z]{2}$/.test(countryCode)
  ) {
    throw badRequest(
      "country_code must contain two letters.",
    );
  }

  const supabase = getAdminClient();

  const {
    data: account,
    error: accountError,
  } = await supabase
    .from("arqliquepay_accounts")
    .insert({
      account_type: accountType,
      display_name: displayName.trim(),
      currency: currency.toUpperCase(),
      owner_user_id: context.user.id,
      email,
      phone,
      country_code: countryCode,
      status: "active",
      metadata: {},
    })
    .select()
    .single();

  if (accountError || !account) {
    console.error(accountError);

    return errorResponse(
      "Unable to create billing account.",
    );
  }

  const { error: membershipError } = await supabase
    .from("arqliquepay_account_members")
    .insert({
      account_id: account.id,
      user_id: context.user.id,
      role: "owner",
      status: "active",
    });

  if (membershipError) {
    console.error(membershipError);

    await supabase
      .from("arqliquepay_accounts")
      .delete()
      .eq("id", account.id)
      .eq("owner_user_id", context.user.id);

    return errorResponse(
      "Account creation could not be completed.",
    );
  }

  return successResponse(
    {
      ...account,
      membership: {
        role: "owner",
        status: "active",
      },
    },
    "Billing account created successfully.",
    201,
  );
}

// ==========================================================
// GET PRODUCT CATALOG
// ==========================================================

async function listProducts(): Promise<Response> {
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from("products")
    .select(`
      id,
      code,
      name,
      description,
      product_type,
      is_core,
      is_active,
      created_at,
      updated_at
    `)
    .eq("is_active", true)
    .order("name");

  if (error) {
    console.error(error);

    return errorResponse(
      "Unable to retrieve products.",
    );
  }

  return jsonResponse({
    success: true,
    data: data ?? [],
    count: data?.length ?? 0,
  });
}

// ==========================================================
// GET PRODUCT PLANS
// ==========================================================

async function listProductPlans(
  productId: string,
): Promise<Response> {
  if (!isUuid(productId)) {
    throw badRequest("Invalid product ID.");
  }

  const supabase = getAdminClient();

  const { data: product, error: productError } =
    await supabase
      .from("products")
      .select("id, code, name, is_active")
      .eq("id", productId)
      .maybeSingle();

  if (productError) {
    console.error(productError);

    return errorResponse(
      "Unable to retrieve product.",
    );
  }

  if (!product || !product.is_active) {
    throw notFound("Product not found or inactive.");
  }

  const { data, error } = await supabase
    .from("product_plans")
    .select(`
      id,
      product_id,
      code,
      name,
      description,
      billing_interval,
      price_amount,
      currency,
      is_free,
      is_active,
      created_at,
      updated_at
    `)
    .eq("product_id", productId)
    .eq("is_active", true)
    .order("price_amount");

  if (error) {
    console.error(error);

    return errorResponse(
      "Unable to retrieve subscription plans.",
    );
  }

  return jsonResponse({
    success: true,
    product,
    data: data ?? [],
    count: data?.length ?? 0,
  });
}

// ==========================================================
// GET ACTIVE FEE RULES
// ==========================================================

async function listFeeRules(): Promise<Response> {
  const supabase = getAdminClient();

  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from("arqliquepay_fee_rules")
    .select(`
      id,
      rule_code,
      scope_code,
      description,
      fee_type,
      rate_basis_points,
      fixed_amount_minor,
      currency,
      calculation_mode,
      effective_from,
      effective_until,
      configuration
    `)
    .eq("status", "active")
    .order("rule_code");

  if (error) {
    console.error(error);

    return errorResponse(
      "Unable to retrieve fee rules.",
    );
  }

  const activeRules = (data ?? []).filter((rule) => {
    if (
      rule.effective_from &&
      rule.effective_from > now
    ) {
      return false;
    }

    if (
      rule.effective_until &&
      rule.effective_until <= now
    ) {
      return false;
    }

    return true;
  });

  return jsonResponse({
    success: true,
    data: activeRules,
    count: activeRules.length,
  });
}

// ==========================================================
// GET PRODUCT METERS
// ==========================================================

async function listMeters(
  productId: string,
): Promise<Response> {
  if (!isUuid(productId)) {
    throw badRequest("Invalid product ID.");
  }

  const supabase = getAdminClient();

  const { data: product, error: productError } =
    await supabase
      .from("products")
      .select("id, code, name")
      .eq("id", productId)
      .eq("is_active", true)
      .maybeSingle();

  if (productError) {
    console.error(productError);

    return errorResponse(
      "Unable to retrieve product.",
    );
  }

  if (!product) {
    throw notFound("Product not found.");
  }

  const { data, error } = await supabase
    .from("arqliquepay_meters")
    .select(`
      id,
      product_id,
      meter_code,
      name,
      description,
      unit_name,
      aggregation_type,
      billing_type,
      configuration
    `)
    .eq("product_id", productId)
    .eq("is_active", true)
    .order("name");

  if (error) {
    console.error(error);

    return errorResponse(
      "Unable to retrieve product meters.",
    );
  }

  return jsonResponse({
    success: true,
    product,
    data: data ?? [],
    count: data?.length ?? 0,
  });
}

// ==========================================================
// CREATE INVOICE
// ==========================================================

async function createInvoice(
  context: ApiContext,
): Promise<Response> {
  const body = await readJson(context.req);

  const accountId = body.billing_account_id;

  if (!isUuid(accountId)) {
    throw badRequest(
      "A valid billing_account_id is required.",
    );
  }

  await requireAccountAccess(
    accountId,
    context,
    ["owner", "billing_admin", "finance"],
  );

  if (
    !Array.isArray(body.items) ||
    body.items.length === 0 ||
    body.items.length > 100
  ) {
    throw badRequest(
      "Provide between 1 and 100 invoice items.",
    );
  }

  const items: {
    product_id: string | null;
    description: string;
    quantity: number;
    unit_amount_minor: number;
    total_amount_minor: number;
    metadata: Record<string, unknown>;
  }[] = [];

  let subtotal = 0;

  for (const rawItem of body.items) {
    if (
      !rawItem ||
      typeof rawItem !== "object" ||
      Array.isArray(rawItem)
    ) {
      throw badRequest("Invalid invoice item.");
    }

    const item = rawItem as Record<string, unknown>;

    const description = item.description;
    const quantity = item.quantity ?? 1;
    const unitAmount = item.unit_amount_minor;

    if (
      typeof description !== "string" ||
      !description.trim() ||
      description.length > 500
    ) {
      throw badRequest(
        "Each invoice item requires a valid description.",
      );
    }

    if (
      typeof quantity !== "number" ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0
    ) {
      throw badRequest(
        "Invoice item quantity must be a positive integer.",
      );
    }

    if (!isSafeMinorAmount(unitAmount) || unitAmount === 0) {
      throw badRequest(
        "Invoice item amounts must be positive integer minor units.",
      );
    }

    const total = quantity * unitAmount;

    if (!Number.isSafeInteger(total)) {
      throw badRequest(
        "Invoice item amount exceeds the supported limit.",
      );
    }

    subtotal += total;

    if (!Number.isSafeInteger(subtotal)) {
      throw badRequest(
        "Invoice total exceeds the supported limit.",
      );
    }

    const productId =
      item.product_id === undefined ||
      item.product_id === null
        ? null
        : item.product_id;

    if (
      productId !== null &&
      !isUuid(productId)
    ) {
      throw badRequest(
        "Invalid invoice item product ID.",
      );
    }

    items.push({
      product_id: productId,
      description: description.trim(),
      quantity,
      unit_amount_minor: unitAmount,
      total_amount_minor: total,
      metadata: {},
    });
  }

  const discount = body.discount_minor ?? 0;
  const tax = body.tax_minor ?? 0;

  if (
    !isSafeMinorAmount(discount) ||
    !isSafeMinorAmount(tax)
  ) {
    throw badRequest(
      "Discount and tax must be non-negative integer minor amounts.",
    );
  }

  if (discount > subtotal) {
    throw badRequest(
      "Discount cannot exceed the invoice subtotal.",
    );
  }

  const total = subtotal - discount + tax;

  if (!Number.isSafeInteger(total)) {
    throw badRequest(
      "Invoice total exceeds the supported limit.",
    );
  }

  const dueDate =
    typeof body.due_date === "string"
      ? body.due_date
      : null;

  if (
    dueDate &&
    !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)
  ) {
    throw badRequest(
      "due_date must use YYYY-MM-DD format.",
    );
  }

  const supabase = getAdminClient();

  const { data: account, error: accountError } =
    await supabase
      .from("arqliquepay_accounts")
      .select("id, currency, status")
      .eq("id", accountId)
      .eq("status", "active")
      .maybeSingle();

  if (accountError || !account) {
    return errorResponse(
      "Billing account could not be verified.",
    );
  }

  const invoiceNumber =
    `ARQ-${Date.now()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  const { data: invoice, error: invoiceError } =
    await supabase
      .from("arqliquepay_invoices")
      .insert({
        billing_account_id: accountId,
        invoice_number: invoiceNumber,
        status: "draft",
        currency: account.currency,
        subtotal_minor: subtotal,
        discount_minor: discount,
        tax_minor: tax,
        total_minor: total,
        amount_paid_minor: 0,
        amount_due_minor: total,
        issue_date: new Date().toISOString().slice(0, 10),
        due_date: dueDate,
        notes:
          typeof body.notes === "string"
            ? body.notes.slice(0, 2000)
            : null,
        metadata: {},
      })
      .select()
      .single();

  if (invoiceError || !invoice) {
    console.error(invoiceError);

    return errorResponse(
      "Unable to create invoice.",
    );
  }

  const invoiceItems = items.map((item) => ({
    ...item,
    invoice_id: invoice.id,
  }));

  const { data: createdItems, error: itemError } =
    await supabase
      .from("arqliquepay_invoice_items")
      .insert(invoiceItems)
      .select();

  if (itemError) {
    console.error(itemError);

    await supabase
      .from("arqliquepay_invoices")
      .delete()
      .eq("id", invoice.id)
      .eq("billing_account_id", accountId);

    return errorResponse(
      "Invoice items could not be saved. Invoice creation was rolled back.",
    );
  }

  return successResponse(
    {
      invoice,
      items: createdItems ?? [],
    },
    "Invoice created successfully.",
    201,
  );
}

// ==========================================================
// LIST BILLING ACCOUNT INVOICES
// ==========================================================

async function listInvoices(
  context: ApiContext,
  accountId: string,
): Promise<Response> {
  await requireAccountAccess(
    accountId,
    context,
  );

  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from("arqliquepay_invoices")
    .select(`
      id,
      billing_account_id,
      seller_account_id,
      subscription_id,
      invoice_number,
      status,
      currency,
      subtotal_minor,
      discount_minor,
      tax_minor,
      total_minor,
      amount_paid_minor,
      amount_due_minor,
      issue_date,
      due_date,
      paid_at,
      notes,
      metadata,
      created_at,
      updated_at
    `)
    .eq("billing_account_id", accountId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error);

    return errorResponse(
      "Unable to retrieve invoices.",
    );
  }

  return jsonResponse({
    success: true,
    data: data ?? [],
    count: data?.length ?? 0,
  });
}

// ==========================================================
// GET SINGLE INVOICE
// ==========================================================

async function getInvoice(
  context: ApiContext,
  invoiceId: string,
): Promise<Response> {
  if (!isUuid(invoiceId)) {
    throw badRequest("Invalid invoice ID.");
  }

  const supabase = getAdminClient();

  const { data: invoice, error } = await supabase
    .from("arqliquepay_invoices")
    .select(`
      id,
      billing_account_id,
      seller_account_id,
      subscription_id,
      invoice_number,
      status,
      currency,
      subtotal_minor,
      discount_minor,
      tax_minor,
      total_minor,
      amount_paid_minor,
      amount_due_minor,
      issue_date,
      due_date,
      paid_at,
      notes,
      metadata,
      created_at,
      updated_at
    `)
    .eq("id", invoiceId)
    .maybeSingle();

  if (error) {
    console.error(error);

    return errorResponse(
      "Unable to retrieve invoice.",
    );
  }

  if (!invoice) {
    throw notFound("Invoice not found.");
  }

  await requireAccountAccess(
    invoice.billing_account_id,
    context,
  );

  const { data: items, error: itemError } =
    await supabase
      .from("arqliquepay_invoice_items")
      .select(`
        id,
        invoice_id,
        product_id,
        description,
        quantity,
        unit_amount_minor,
        total_amount_minor,
        metadata,
        created_at
      `)
      .eq("invoice_id", invoiceId)
      .order("created_at");

  if (itemError) {
    console.error(itemError);

    return errorResponse(
      "Unable to retrieve invoice items.",
    );
  }

  return jsonResponse({
    success: true,
    data: {
      ...invoice,
      items: items ?? [],
    },
  });
}

// ==========================================================
// GET BILLING ACCOUNT LEDGER ACCOUNTS
// ==========================================================

async function listLedgerAccounts(
  context: ApiContext,
  accountId: string,
): Promise<Response> {
  await requireAccountAccess(
    accountId,
    context,
    ["owner", "billing_admin", "finance"],
  );

  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from("arqliquepay_ledger_accounts")
    .select(`
      id,
      billing_account_id,
      account_code,
      account_name,
      account_type,
      currency,
      is_system,
      is_active,
      created_at
    `)
    .eq("billing_account_id", accountId)
    .eq("is_active", true)
    .order("account_code");

  if (error) {
    console.error(error);

    return errorResponse(
      "Unable to retrieve ledger accounts.",
    );
  }

  return jsonResponse({
    success: true,
    data: data ?? [],
    count: data?.length ?? 0,
  });
}

// ==========================================================
// GET SERVICE INFORMATION
// ==========================================================

function serviceInformation(): Response {
  return jsonResponse({
    success: true,
    service: "ARQLIQUEPAY",
    version: "v1",

    description:
      "Central billing, subscription, invoicing and payment infrastructure for the ARQLIQUE ecosystem.",

    capabilities: [
      "billing_accounts",
      "account_memberships",
      "product_catalog",
      "subscription_plan_catalog",
      "fee_rule_retrieval",
      "usage_meter_catalog",
      "invoice_creation",
      "invoice_management",
      "financial_ledger_accounts",
      "subscription_lifecycle_engine",
      "transaction_engine",
      "ppp_pricing_engine",
      "entitlement_resolution",
      "webhook_security",
    ],

    payment_processing:
      "Provider configuration and transaction persistence must be completed before live payments are enabled.",
  });
}

// ==========================================================
// CENTRAL ROUTE HANDLER
// ==========================================================

// ==========================================================
// CENTRAL ROUTE HANDLER
// ==========================================================

export async function handleArqliquepayRoute(
  context: ApiContext,
  normalizedPath?: string,
): Promise<Response | null> {
  const method = context.req.method.toUpperCase();
  const url = new URL(context.req.url);

  const path =
    normalizedPath ?? normalizePath(url.pathname);

  const base = "/api/v1/arqliquepay";

  console.log("ARQLIQUEPAY ROUTE DIAGNOSTIC", {
    method,
    originalPath: url.pathname,
    normalizedPath: path,
    expectedBase: base,
    matchesBase:
      path === base ||
      path.startsWith(`${base}/`),
  });

  if (
    path !== base &&
    !path.startsWith(`${base}/`)
  ) {
    return null;
  }

  // SERVICE INFORMATION
  if (method === "GET" && path === base) {
    return serviceInformation();
  }

  // BILLING ACCOUNTS
  if (method === "GET" && path === `${base}/accounts`) {
    return listAccounts(context);
  }

  if (method === "POST" && path === `${base}/accounts`) {
    return createAccount(context);
  }

  // PRODUCT CATALOG
  if (method === "GET" && path === `${base}/products`) {
    return listProducts();
  }

  // PRODUCT PLANS
  const plansMatch = path.match(
    /^\/api\/v1\/arqliquepay\/products\/([0-9a-f-]+)\/plans$/i,
  );

  if (method === "GET" && plansMatch) {
    return listProductPlans(plansMatch[1]);
  }

  // PRODUCT USAGE METERS
  const metersMatch = path.match(
    /^\/api\/v1\/arqliquepay\/products\/([0-9a-f-]+)\/meters$/i,
  );

  if (method === "GET" && metersMatch) {
    return listMeters(metersMatch[1]);
  }

  // FEE RULES
  if (method === "GET" && path === `${base}/fees/rules`) {
    return listFeeRules();
  }

  // CREATE INVOICE
  if (method === "POST" && path === `${base}/invoices`) {
    return createInvoice(context);
  }

  // ACCOUNT INVOICES
  const invoicesMatch = path.match(
    /^\/api\/v1\/arqliquepay\/accounts\/([0-9a-f-]+)\/invoices$/i,
  );

  if (method === "GET" && invoicesMatch) {
    return listInvoices(context, invoicesMatch[1]);
  }

  // SINGLE INVOICE
  const invoiceMatch = path.match(
    /^\/api\/v1\/arqliquepay\/invoices\/([0-9a-f-]+)$/i,
  );

  if (method === "GET" && invoiceMatch) {
    return getInvoice(context, invoiceMatch[1]);
  }

  // ACCOUNT LEDGER ACCOUNTS
  const ledgerMatch = path.match(
    /^\/api\/v1\/arqliquepay\/accounts\/([0-9a-f-]+)\/ledger-accounts$/i,
  );

  if (method === "GET" && ledgerMatch) {
    return listLedgerAccounts(context, ledgerMatch[1]);
  }

  throw notFound(
    `ARQLIQUEPAY route not found: ${method} ${path}`,
  );
}