import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { ApiContext } from "./router.ts";
import {
  assessTriviaSellerOnboarding,
  handleTriviaOnboardingRoute,
} from "./trivia-onboarding.ts";

// ============================================================
// ARQLIQUE TRIVIA API
// ============================================================

type JsonObject = Record<string, unknown>;

type Seller = {
  id: string;
  owner_user_id: string;
  institution_id: string | null;
  display_name: string;
  slug: string;
  bio: string | null;
  status: "pending" | "active" | "suspended";
  created_at: string;
  updated_at: string;
};

type MaterialInput = {
  seller_id?: string;
  title?: string;
  slug?: string;
  description?: string | null;
  material_type?: string;
  access_model?: "free" | "one_time" | "subscription";
  price_amount?: number;
  currency?: string;
  storage_path?: string | null;
  cover_image_url?: string | null;
  preview_url?: string | null;
  tags?: string[];
  metadata?: JsonObject;
};

const API_PREFIX = "/api/v1/trivia";

const MAX_PAGE_SIZE = 50;
const DEFAULT_PAGE_SIZE = 20;

const MATERIAL_TYPES = new Set([
  "document",
  "ebook",
  "video",
  "audio",
  "course",
  "presentation",
  "worksheet",
  "other",
]);

const ACCESS_MODELS = new Set([
  "free",
  "one_time",
  "subscription",
]);

// ============================================================
// RESPONSE HELPERS
// ============================================================

function json(
  data: unknown,
  status = 200,
): Response {
  return new Response(
    JSON.stringify(data),
    {
      status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    },
  );
}

function success(
  data: unknown,
  status = 200,
): Response {
  return json({
    success: true,
    data,
  }, status);
}

function failure(
  message: string,
  status = 400,
): Response {
  return json({
    success: false,
    error: message,
  }, status);
}

function databaseFailure(
  error: { message?: string },
): Response {
  console.error("Trivia database error:", error.message);

  return failure(
    "The request could not be completed.",
    500,
  );
}

// ============================================================
// REQUEST HELPERS
// ============================================================

async function readBody(
  request: Request,
): Promise<JsonObject | null> {
  try {
    const body = await request.json();

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return null;
    }

    return body as JsonObject;
  } catch {
    return null;
  }
}

function stringValue(
  value: unknown,
  maxLength = 500,
): string {
  if (typeof value !== "string") {
    return "";
  }

  return value.trim().slice(0, maxLength);
}

function optionalString(
  value: unknown,
  maxLength = 2000,
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const result = value.trim().slice(0, maxLength);

  return result || null;
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      .test(value);
}

function isValidSlug(value: string): boolean {
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value);
}

function normalizeSlug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 160);
}

function pagination(url: URL): {
  page: number;
  limit: number;
  offset: number;
} {
  const pageValue = Number(url.searchParams.get("page"));
  const limitValue = Number(url.searchParams.get("limit"));

  const page = Number.isInteger(pageValue) && pageValue > 0
    ? pageValue
    : 1;

  const limit = Number.isInteger(limitValue) &&
      limitValue > 0
    ? Math.min(limitValue, MAX_PAGE_SIZE)
    : DEFAULT_PAGE_SIZE;

  return {
    page,
    limit,
    offset: (page - 1) * limit,
  };
}

function normalizePath(pathname: string): string {
  return pathname
    .replace(
      /^\/functions\/v1\/api(?=\/|$)/,
      "/api",
    )
    .replace(
      /^\/v1(?=\/|$)/,
      "/api/v1",
    )
    .replace(/\/+$/, "") || "/";
}

function safeMetadata(value: unknown): JsonObject {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return {};
  }

  return value as JsonObject;
}

// ============================================================
// SUPABASE CLIENT
// ============================================================

function getUserClient(
  request: Request,
) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get(
    "SUPABASE_ANON_KEY",
  ) ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");

  if (!supabaseUrl || !anonKey) {
    throw new Error(
      "Supabase API configuration is missing.",
    );
  }

  const authorization =
    request.headers.get("Authorization");

  if (!authorization?.startsWith("Bearer ")) {
    throw new Error("Authentication required.");
  }

  return createClient(
    supabaseUrl,
    anonKey,
    {
      global: {
        headers: {
          Authorization: authorization,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );
}

// ============================================================
// VALIDATION
// ============================================================

function validateMaterialInput(
  input: MaterialInput,
): string | null {
  const title = stringValue(input.title, 200);

  if (title.length < 2) {
    return "Material title must contain at least 2 characters.";
  }

  if (
    input.material_type &&
    !MATERIAL_TYPES.has(input.material_type)
  ) {
    return "Unsupported material type.";
  }

  const accessModel = input.access_model ?? "one_time";

  if (!ACCESS_MODELS.has(accessModel)) {
    return "Unsupported material access model.";
  }

  const price = Number(input.price_amount ?? 0);

  if (!Number.isFinite(price) || price < 0) {
    return "Material price must be a valid non-negative number.";
  }

  if (
    accessModel === "free" &&
    price !== 0
  ) {
    return "Free materials must have a price of zero.";
  }

  if (
    accessModel === "subscription" &&
    price !== 0
  ) {
    return "Subscription materials must have a price of zero. The store subscription plan determines access pricing.";
  }

  if (
    accessModel === "one_time" &&
    price <= 0
  ) {
    return "One-time purchase materials must have a positive price.";
  }

  if (
    input.currency &&
    !/^[A-Za-z]{3}$/.test(input.currency)
  ) {
    return "Currency must be a valid three-letter currency code.";
  }

  if (
    input.slug &&
    !isValidSlug(input.slug)
  ) {
    return "Material slug contains invalid characters.";
  }

  if (
    input.tags !== undefined &&
    (
      !Array.isArray(input.tags) ||
      input.tags.length > 30 ||
      input.tags.some(
        (tag) =>
          typeof tag !== "string" ||
          tag.length > 60,
      )
    )
  ) {
    return "Material tags are invalid.";
  }

  return null;
}

// ============================================================
// SELLER HELPERS
// ============================================================

async function getOwnedSeller(
  supabase: ReturnType<typeof getUserClient>,
  userId: string,
  sellerId: string,
): Promise<Seller | null> {
  const { data, error } = await supabase
    .from("trivia_sellers")
    .select("*")
    .eq("id", sellerId)
    .eq("owner_user_id", userId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return data as Seller;
}

async function getActiveSeller(
  supabase: ReturnType<typeof getUserClient>,
  sellerId: string,
): Promise<Seller | null> {
  const { data, error } = await supabase
    .from("trivia_sellers")
    .select("*")
    .eq("id", sellerId)
    .eq("status", "active")
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return data as Seller;
}

async function listOwnedSellers(
  supabase: ReturnType<typeof getUserClient>,
  userId: string,
) {
  return await supabase
    .from("trivia_sellers")
    .select("*")
    .eq("owner_user_id", userId)
    .order("created_at", { ascending: false });
}

// ============================================================
// MATERIAL SANITIZATION
// ============================================================

function publicMaterial<T extends Record<string, unknown>>(
  material: T,
): JsonObject {
  const result = { ...material } as JsonObject;

  delete result.storage_path;
  delete result.file_path;
  delete result.original_file_url;
  delete result.download_url;
  delete result.private_url;

  return result;
}

// ============================================================
// HEALTH
// ============================================================

async function getHealth(): Promise<Response> {
  return success({
    service: "ARQLIQUE Trivia",
    status: "healthy",
    version: "1.0.0",
    timestamp: new Date().toISOString(),
  });
}

// ============================================================
// PUBLIC MATERIAL CATALOGUE
// ============================================================

async function listMaterials(
  supabase: ReturnType<typeof getUserClient>,
  url: URL,
): Promise<Response> {
  const { page, limit, offset } = pagination(url);

  let query = supabase
    .from("trivia_materials")
    .select(
      `
        id,
        seller_id,
        title,
        slug,
        description,
        material_type,
        access_model,
        price_amount,
        currency,
        cover_image_url,
        preview_url,
        tags,
        metadata,
        status,
        created_at,
        updated_at
      `,
      { count: "exact" },
    )
    .eq("status", "published")
    .order("created_at", { ascending: false });

  const search = stringValue(
    url.searchParams.get("search"),
    120,
  );

  const materialType = stringValue(
    url.searchParams.get("material_type"),
    60,
  );

  const accessModel = stringValue(
    url.searchParams.get("access_model"),
    30,
  );

  const sellerId = url.searchParams.get("seller_id");

  if (search) {
    query = query.ilike("title", `%${search}%`);
  }

  if (materialType) {
    if (!MATERIAL_TYPES.has(materialType)) {
      return failure("Invalid material_type.");
    }

    query = query.eq("material_type", materialType);
  }

  if (accessModel) {
    if (!ACCESS_MODELS.has(accessModel)) {
      return failure("Invalid access_model.");
    }

    query = query.eq("access_model", accessModel);
  }

  if (sellerId) {
    if (!isUuid(sellerId)) {
      return failure("Invalid seller_id.");
    }

    query = query.eq("seller_id", sellerId);
  }

  const { data, error, count } = await query.range(
    offset,
    offset + limit - 1,
  );

  if (error) {
    return databaseFailure(error);
  }

  return success({
    materials: (data ?? []).map((item) =>
      publicMaterial(item as Record<string, unknown>)
    ),
    pagination: {
      page,
      limit,
      total: count ?? 0,
      total_pages: Math.ceil((count ?? 0) / limit),
    },
  });
}

// ============================================================
// PUBLIC MATERIAL DETAILS
// ============================================================

async function getMaterial(
  supabase: ReturnType<typeof getUserClient>,
  materialId: string,
): Promise<Response> {
  if (!isUuid(materialId)) {
    return failure("Invalid material ID.");
  }

  const { data, error } = await supabase
    .from("trivia_materials")
    .select(`
      id,
      seller_id,
      title,
      slug,
      description,
      material_type,
      access_model,
      price_amount,
      currency,
      cover_image_url,
      preview_url,
      tags,
      metadata,
      status,
      created_at,
      updated_at
    `)
    .eq("id", materialId)
    .eq("status", "published")
    .maybeSingle();

  if (error) {
    return databaseFailure(error);
  }

  if (!data) {
    return failure("Material not found.", 404);
  }

  return success(
    publicMaterial(data as Record<string, unknown>),
  );
}

// ============================================================
// SELLER DIRECTORY
// ============================================================

async function listSellers(
  supabase: ReturnType<typeof getUserClient>,
  url: URL,
): Promise<Response> {
  const { page, limit, offset } = pagination(url);

  const search = stringValue(
    url.searchParams.get("search"),
    120,
  );

  let query = supabase
    .from("trivia_sellers")
    .select(`
      id,
      display_name,
      slug,
      bio,
      status,
      created_at
    `, { count: "exact" })
    .eq("status", "active")
    .order("created_at", { ascending: false });

  if (search) {
    query = query.ilike(
      "display_name",
      `%${search}%`,
    );
  }

  const { data, error, count } = await query.range(
    offset,
    offset + limit - 1,
  );

  if (error) {
    return databaseFailure(error);
  }

  return success({
    sellers: data ?? [],
    pagination: {
      page,
      limit,
      total: count ?? 0,
      total_pages: Math.ceil((count ?? 0) / limit),
    },
  });
}

// ============================================================
// PUBLIC SELLER PROFILE
// ============================================================

async function getSellerBySlug(
  supabase: ReturnType<typeof getUserClient>,
  slug: string,
): Promise<Response> {
  if (!isValidSlug(slug)) {
    return failure("Invalid store slug.");
  }

  const { data: seller, error } = await supabase
    .from("trivia_sellers")
    .select(`
      id,
      display_name,
      slug,
      bio,
      status,
      created_at
    `)
    .eq("slug", slug)
    .eq("status", "active")
    .maybeSingle();

  if (error) {
    return databaseFailure(error);
  }

  if (!seller) {
    return failure("Store not found.", 404);
  }

  const { data: profile, error: profileError } =
    await supabase
      .from("trivia_seller_profiles")
      .select(`
        display_name,
        slug,
        bio,
        avatar_url,
        banner_url
      `)
      .eq("seller_id", seller.id)
      .maybeSingle();

  if (profileError) {
    return databaseFailure(profileError);
  }

  const { data: materials, error: materialsError } =
    await supabase
      .from("trivia_materials")
      .select(`
        id,
        seller_id,
        title,
        slug,
        description,
        material_type,
        access_model,
        price_amount,
        currency,
        cover_image_url,
        preview_url,
        tags,
        created_at
      `)
      .eq("seller_id", seller.id)
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(30);

  if (materialsError) {
    return databaseFailure(materialsError);
  }

  return success({
    seller,
    profile: profile ?? null,
    materials: materials ?? [],
  });
}

// ============================================================
// REGISTER STORE
// ============================================================

async function registerSeller(
  supabase: ReturnType<typeof getUserClient>,
  userId: string,
  body: JsonObject,
): Promise<Response> {
  const displayName = stringValue(body.display_name, 160);

  const slug = normalizeSlug(
    stringValue(body.slug, 160) || displayName,
  );

  const bio = optionalString(body.bio, 2000);

  if (displayName.length < 2) {
    return failure(
      "Store name must contain at least 2 characters.",
    );
  }

  if (!isValidSlug(slug) || slug === "me") {
    return failure(
      "Choose a valid store slug. The slug 'me' is reserved.",
    );
  }

  const { data: existing, error: existingError } =
    await supabase
      .from("trivia_sellers")
      .select("id")
      .eq("slug", slug)
      .maybeSingle();

  if (existingError) {
    return databaseFailure(existingError);
  }

  if (existing) {
    return failure(
      "That store URL is already in use.",
      409,
    );
  }

  const { data: seller, error } = await supabase
    .from("trivia_sellers")
    .insert({
      owner_user_id: userId,
      display_name: displayName,
      slug,
      bio,
      status: "pending",
    })
    .select("*")
    .single();

  if (error) {
    return databaseFailure(error);
  }

  const { error: profileError } = await supabase
    .from("trivia_seller_profiles")
    .upsert({
      seller_id: seller.id,
      display_name: displayName,
      slug,
      bio,
    });

  if (profileError) {
    console.error(
      "Trivia seller profile creation failed:",
      profileError.message,
    );
  }

  let onboardingResult: {
    status: string;
    activated: boolean;
    [key: string]: unknown;
  } = {
    status: "pending_checks",
    activated: false,
  };

  try {
    onboardingResult = await assessTriviaSellerOnboarding(
      seller.id,
      userId,
    );
  } catch (error) {
    console.error(
      "Trivia seller onboarding failed:",
      error,
    );
  }

  const { data: refreshedSeller, error: refreshError } =
    await supabase
      .from("trivia_sellers")
      .select("*")
      .eq("id", seller.id)
      .single();

  if (refreshError) {
    console.error(
      "Trivia seller refresh failed:",
      refreshError.message,
    );
  }

  return success({
    seller: refreshedSeller ?? seller,
    onboarding: onboardingResult,
    message:
      "Your store has been registered. Automated onboarding checks are in progress.",
  }, 201);
}

// ============================================================
// SELLER DASHBOARD
// ============================================================

async function getSellerDashboard(
  supabase: ReturnType<typeof getUserClient>,
  userId: string,
  sellerId: string,
): Promise<Response> {
  if (!isUuid(sellerId)) {
    return failure("Invalid seller ID.");
  }

  const seller = await getOwnedSeller(
    supabase,
    userId,
    sellerId,
  );

  if (!seller) {
    return failure("Store not found.", 404);
  }

  const [
    profileResult,
    materialsResult,
    purchasesResult,
    subscriptionsResult,
  ] = await Promise.all([
    supabase
      .from("trivia_seller_profiles")
      .select("*")
      .eq("seller_id", sellerId)
      .maybeSingle(),

    supabase
      .from("trivia_materials")
      .select("*")
      .eq("seller_id", sellerId)
      .order("created_at", { ascending: false }),

    supabase
      .from("trivia_purchases")
      .select("id,status,gross_amount,currency,created_at")
      .eq("seller_id", sellerId)
      .order("created_at", { ascending: false })
      .limit(100),

    supabase
      .from("trivia_subscriptions")
      .select("id,status,created_at")
      .eq("seller_id", sellerId)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  if (
    profileResult.error ||
    materialsResult.error ||
    purchasesResult.error ||
    subscriptionsResult.error
  ) {
    return databaseFailure(
      profileResult.error ??
      materialsResult.error ??
      purchasesResult.error ??
      subscriptionsResult.error!,
    );
  }

  const materials = materialsResult.data ?? [];
  const purchases = purchasesResult.data ?? [];
  const subscriptions = subscriptionsResult.data ?? [];

  return success({
    seller,
    profile: profileResult.data ?? null,

    materials,

    statistics: {
      total_materials: materials.length,
      published_materials: materials.filter(
        (item) => item.status === "published",
      ).length,

      draft_materials: materials.filter(
        (item) => item.status === "draft",
      ).length,

      total_purchases: purchases.length,

      successful_purchases: purchases.filter(
        (item) => item.status === "successful",
      ).length,

      total_subscriptions: subscriptions.length,

      active_subscriptions: subscriptions.filter(
        (item) => item.status === "active",
      ).length,
    },

    recent_purchases: purchases.slice(0, 10),

    recent_subscriptions: subscriptions.slice(0, 10),
  });
}

// ============================================================
// UPDATE STORE PROFILE
// ============================================================

async function updateSeller(
  supabase: ReturnType<typeof getUserClient>,
  userId: string,
  sellerId: string,
  body: JsonObject,
): Promise<Response> {
  if (!isUuid(sellerId)) {
    return failure("Invalid seller ID.");
  }

  const seller = await getOwnedSeller(
    supabase,
    userId,
    sellerId,
  );

  if (!seller) {
    return failure("Store not found.", 404);
  }

  const displayName = body.display_name === undefined
    ? seller.display_name
    : stringValue(body.display_name, 160);

  const bio = body.bio === undefined
    ? seller.bio
    : optionalString(body.bio, 2000);

  if (displayName.length < 2) {
    return failure(
      "Store name must contain at least 2 characters.",
    );
  }

  const { data: profile, error } = await supabase
    .from("trivia_seller_profiles")
    .upsert({
      seller_id: sellerId,
      display_name: displayName,
      slug: seller.slug,
      bio,
    })
    .select("*")
    .single();

  if (error) {
    return databaseFailure(error);
  }

  return success({
    profile,
    message: "Store profile updated.",
  });
}

// ============================================================
// CREATE MATERIAL
// ============================================================

async function createMaterial(
  supabase: ReturnType<typeof getUserClient>,
  userId: string,
  body: JsonObject,
): Promise<Response> {
  const input = body as MaterialInput;

  if (!isUuid(input.seller_id)) {
    return failure("A valid seller_id is required.");
  }

  const seller = await getOwnedSeller(
    supabase,
    userId,
    input.seller_id,
  );

  if (!seller) {
    return failure(
      "You do not own this store.",
      403,
    );
  }

  if (seller.status === "suspended") {
    return failure(
      "Your store must be active before uploading materials.",
      403,
    );
  }

  const validationError = validateMaterialInput(input);

  if (validationError) {
    return failure(validationError);
  }

  const title = stringValue(input.title, 200);

  const slug = normalizeSlug(
    stringValue(input.slug, 160) || title,
  );

  if (!slug) {
    return failure("A valid material slug is required.");
  }

  const { data: existing, error: existingError } =
    await supabase
      .from("trivia_materials")
      .select("id")
      .eq("seller_id", seller.id)
      .eq("slug", slug)
      .maybeSingle();

  if (existingError) {
    return databaseFailure(existingError);
  }

  if (existing) {
    return failure(
      "A material with this slug already exists in this store.",
      409,
    );
  }

  const { data, error } = await supabase
    .from("trivia_materials")
    .insert({
      seller_id: seller.id,
      title,
      slug,
      description: optionalString(
        input.description,
        10000,
      ),
      material_type: input.material_type ?? "document",
      access_model: input.access_model ?? "one_time",
      price_amount: Number(input.price_amount ?? 0),
      currency: stringValue(input.currency, 3)
        .toUpperCase() || "NGN",
      cover_image_url: optionalString(input.cover_image_url, 2000),
      preview_url: optionalString(input.preview_url, 2000),
      tags: input.tags ?? [],
      metadata: safeMetadata(input.metadata),
      status: "draft",
    })
    .select("*")
    .single();

  if (error) {
    return databaseFailure(error);
  }

  return success({
    material: data,
    message: "Material created as a draft.",
  }, 201);
}

// ============================================================
// UPDATE MATERIAL
// ============================================================

async function updateMaterial(
  supabase: ReturnType<typeof getUserClient>,
  userId: string,
  materialId: string,
  body: JsonObject,
): Promise<Response> {
  if (!isUuid(materialId)) {
    return failure("Invalid material ID.");
  }

  // Integration can request publication using the existing
  // material update action and an explicit status value.
  if (body.status === "published") {
    return await publishMaterial(
      supabase,
      userId,
      materialId,
    );
  }

  const { data: existing, error: existingError } =
    await supabase
      .from("trivia_materials")
      .select("*")
      .eq("id", materialId)
      .maybeSingle();

  if (existingError) {
    return databaseFailure(existingError);
  }

  if (!existing) {
    return failure("Material not found.", 404);
  }

  const seller = await getOwnedSeller(
    supabase,
    userId,
    existing.seller_id,
  );

  if (!seller) {
    return failure(
      "You do not own this material.",
      403,
    );
  }

  const merged: MaterialInput = {
    title: body.title === undefined
      ? existing.title
      : stringValue(body.title, 200),

    slug: body.slug === undefined
      ? existing.slug
      : normalizeSlug(stringValue(body.slug, 160)),

    description: body.description === undefined
      ? existing.description
      : optionalString(body.description, 10000),

    material_type: body.material_type === undefined
      ? existing.material_type
      : stringValue(body.material_type, 60),

    access_model: body.access_model === undefined
      ? existing.access_model
      : body.access_model as MaterialInput["access_model"],

    price_amount: body.price_amount === undefined
      ? Number(existing.price_amount)
      : Number(body.price_amount),

    currency: body.currency === undefined
      ? existing.currency
      : stringValue(body.currency, 3).toUpperCase(),

    tags: body.tags === undefined
      ? existing.tags
      : body.tags as string[],

    metadata: body.metadata === undefined
      ? existing.metadata
      : safeMetadata(body.metadata),

    cover_image_url: body.cover_image_url === undefined
      ? existing.cover_image_url
      : optionalString(body.cover_image_url, 2000),

    preview_url: body.preview_url === undefined
      ? existing.preview_url
      : optionalString(body.preview_url, 2000),
  };

  const validationError = validateMaterialInput(merged);

  if (validationError) {
    return failure(validationError);
  }

  const { data, error } = await supabase
    .from("trivia_materials")
    .update({
      title: merged.title,
      slug: merged.slug,
      description: merged.description,
      material_type: merged.material_type,
      access_model: merged.access_model,
      price_amount: merged.price_amount,
      currency: merged.currency,
      tags: merged.tags,
      metadata: merged.metadata,
      cover_image_url: merged.cover_image_url,
      preview_url: merged.preview_url,
    })
    .eq("id", materialId)
    .select("*")
    .single();

  if (error) {
    return databaseFailure(error);
  }

  return success({
    material: data,
    message: "Material updated.",
  });
}
// ============================================================
// PUBLISH MATERIAL
// ============================================================

async function publishMaterial(
  supabase: ReturnType<typeof getUserClient>,
  userId: string,
  materialId: string,
): Promise<Response> {
  if (!isUuid(materialId)) {
    return failure("Invalid material ID.");
  }

  const { data: material, error: materialError } =
    await supabase
      .from("trivia_materials")
      .select("*")
      .eq("id", materialId)
      .maybeSingle();

  if (materialError) {
    return databaseFailure(materialError);
  }

  if (!material) {
    return failure("Material not found.", 404);
  }

  const seller = await getOwnedSeller(
    supabase,
    userId,
    material.seller_id,
  );

  if (!seller) {
    return failure(
      "You do not own this material.",
      403,
    );
  }

  if (seller.status !== "active") {
    return failure(
      "Your store must be active before publishing materials.",
      403,
    );
  }

  const validationError = validateMaterialInput({
    title: material.title,
    slug: material.slug,
    material_type: material.material_type,
    access_model: material.access_model,
    price_amount: Number(material.price_amount),
    currency: material.currency,
    tags: material.tags,
  });

  if (validationError) {
    return failure(validationError);
  }

  const { data, error } = await supabase
    .from("trivia_materials")
    .update({
      status: "published",
    })
    .eq("id", materialId)
    .select("*")
    .single();

  if (error) {
    return databaseFailure(error);
  }

  return success({
    material: data,
    message: "Material published.",
  });
}

// ============================================================
// ARCHIVE MATERIAL
// ============================================================

async function archiveMaterial(
  supabase: ReturnType<typeof getUserClient>,
  userId: string,
  materialId: string,
): Promise<Response> {
  if (!isUuid(materialId)) {
    return failure("Invalid material ID.");
  }

  const { data: material, error: findError } =
    await supabase
      .from("trivia_materials")
      .select("id,seller_id")
      .eq("id", materialId)
      .maybeSingle();

  if (findError) {
    return databaseFailure(findError);
  }

  if (!material) {
    return failure("Material not found.", 404);
  }

  const seller = await getOwnedSeller(
    supabase,
    userId,
    material.seller_id,
  );

  if (!seller) {
    return failure(
      "You do not own this material.",
      403,
    );
  }

  const { error } = await supabase
    .from("trivia_materials")
    .update({
      status: "archived",
    })
    .eq("id", materialId);

  if (error) {
    return databaseFailure(error);
  }

  return success({
    message: "Material archived.",
  });
}

// ============================================================
// USER LIBRARY
// ============================================================

async function getMyMaterials(
  supabase: ReturnType<typeof getUserClient>,
  userId: string,
): Promise<Response> {
  const { data, error } = await supabase
    .from("trivia_library_items")
    .select(`
      id,
      user_id,
      material_id,
      purchase_id,
      access_reason,
      granted_at,
      expires_at,
      revoked_at,
      trivia_materials (
        id,
        seller_id,
        title,
        slug,
        description,
        material_type,
        access_model,
        price_amount,
        currency,
        cover_image_url,
        preview_url,
        status
      )
    `)
    .eq("user_id", userId)
    .is("revoked_at", null)
    .order("granted_at", { ascending: false });

  if (error) {
    return databaseFailure(error);
  }

  const now = Date.now();

  const materials = (data ?? [])
    .filter((item) => {
      if (!item.expires_at) {
        return true;
      }

      return new Date(item.expires_at).getTime() > now;
    })
    .map((item) => ({
      ...item,
      material: item.trivia_materials,
      trivia_materials: undefined,
    }));

  return success({
    materials,
    total: materials.length,
  });
}

// ============================================================
// TRIVIA CORE ROUTER
//
// Integration calls this handler directly.
// It must never call the Integration gateway.
// ============================================================

export async function handleTriviaCoreRoute(
  context: ApiContext,
): Promise<Response | null> {
  const request = context.req;
  const method = request.method.toUpperCase();

  const url = new URL(request.url);
  const path = normalizePath(url.pathname);

  if (
    path !== API_PREFIX &&
    !path.startsWith(`${API_PREFIX}/`)
  ) {
    return null;
  }

  if (
    method === "GET" &&
    path === `${API_PREFIX}/health`
  ) {
    return await getHealth();
  }

  let supabase: ReturnType<typeof getUserClient>;

  try {
    supabase = getUserClient(request);
  } catch {
    return failure("Authentication required.", 401);
  }

  const userId = context.user.id;

  const onboardingResponse =
    await handleTriviaOnboardingRoute(context, path);

  if (onboardingResponse) {
    return onboardingResponse;
  }

  // ==========================================================
  // PUBLIC MATERIAL ROUTES
  // ==========================================================

  if (
    method === "GET" &&
    path === `${API_PREFIX}/materials`
  ) {
    return await listMaterials(supabase, url);
  }

  const materialMatch = path.match(
    new RegExp(
      `^${API_PREFIX}/materials/([0-9a-f-]{36})$`,
      "i",
    ),
  );

  if (
    method === "GET" &&
    materialMatch
  ) {
    return await getMaterial(
      supabase,
      materialMatch[1],
    );
  }

  // ==========================================================
  // SELLER DIRECTORY
  // ==========================================================

  if (
    method === "GET" &&
    path === `${API_PREFIX}/sellers`
  ) {
    return await listSellers(supabase, url);
  }

  // ==========================================================
  // SELLER REGISTRATION
  // ==========================================================

  if (
    method === "POST" &&
    path === `${API_PREFIX}/sellers`
  ) {
    const body = await readBody(request);

    if (!body) {
      return failure("Invalid request body.");
    }

    return await registerSeller(
      supabase,
      userId,
      body,
    );
  }

  // ==========================================================
  // SELLER DASHBOARD / PROFILE
  // ==========================================================

  if (
    path === `${API_PREFIX}/sellers/me` &&
    method === "GET"
  ) {
    const sellerId = url.searchParams.get("seller_id");

    if (!sellerId) {
      const { data, error } = await listOwnedSellers(
        supabase,
        userId,
      );

      if (error) {
        return databaseFailure(error);
      }

      return success({
        sellers: data ?? [],
        selected_seller: data?.[0] ?? null,
      });
    }

    return await getSellerDashboard(
      supabase,
      userId,
      sellerId,
    );
  }

  if (
    path === `${API_PREFIX}/sellers/me` &&
    method === "PATCH"
  ) {
    const body = await readBody(request);

    if (!body) {
      return failure("Invalid request body.");
    }

    const sellerId = stringValue(
      body.seller_id,
      100,
    );

    if (!sellerId) {
      return failure("seller_id is required.");
    }

    return await updateSeller(
      supabase,
      userId,
      sellerId,
      body,
    );
  }

  // ==========================================================
  // SELLER PROFILE BY SLUG
  // ==========================================================

  const sellerSlugMatch = path.match(
    new RegExp(
      `^${API_PREFIX}/sellers/([a-z0-9-]+)$`,
      "i",
    ),
  );

  if (
    method === "GET" &&
    sellerSlugMatch &&
    sellerSlugMatch[1] !== "me"
  ) {
    return await getSellerBySlug(
      supabase,
      sellerSlugMatch[1],
    );
  }

  // ==========================================================
  // MATERIAL CREATION
  // ==========================================================

  if (
    method === "POST" &&
    path === `${API_PREFIX}/materials`
  ) {
    const body = await readBody(request);

    if (!body) {
      return failure("Invalid request body.");
    }

    return await createMaterial(
      supabase,
      userId,
      body,
    );
  }

  // ==========================================================
  // MATERIAL UPDATE / PUBLISH
  // ==========================================================

  const materialActionMatch = path.match(
    new RegExp(
      `^${API_PREFIX}/materials/([0-9a-f-]{36})(?:/(publish))?$`,
      "i",
    ),
  );

  if (
    materialActionMatch &&
    method === "PATCH"
  ) {
    const materialId = materialActionMatch[1];

    if (materialActionMatch[2] === "publish") {
      return await publishMaterial(
        supabase,
        userId,
        materialId,
      );
    }

    const body = await readBody(request);

    if (!body) {
      return failure("Invalid request body.");
    }

    return await updateMaterial(
      supabase,
      userId,
      materialId,
      body,
    );
  }

  // ==========================================================
  // MATERIAL ARCHIVING
  // ==========================================================

  if (
    method === "DELETE" &&
    materialMatch
  ) {
    return await archiveMaterial(
      supabase,
      userId,
      materialMatch[1],
    );
  }

  // ==========================================================
  // USER LIBRARY
  // ==========================================================

  if (
    method === "GET" &&
    path === `${API_PREFIX}/my-materials`
  ) {
    return await getMyMaterials(
      supabase,
      userId,
    );
  }

  return null;
}

// ============================================================
// INTEGRATION GATEWAY
//
// router.ts calls this function.
// It forwards Trivia requests to Integration Platform.
// It does not access Trivia tables directly.
// ============================================================

type TriviaIntegrationAction = {
  action_code: string;
  input?: JsonObject;
  confirmed?: boolean;
};

function resolveTriviaAction(
  method: string,
  path: string,
  url: URL,
  body: JsonObject,
): TriviaIntegrationAction | null {
  // ----------------------------------------------------------
  // MATERIAL CATALOGUE
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    path === `${API_PREFIX}/materials`
  ) {
    return {
      action_code: "trivia.materials.list",
      input: {
        search: url.searchParams.get("search") ?? undefined,
        material_type:
          url.searchParams.get("material_type") ?? undefined,
        access_model:
          url.searchParams.get("access_model") ?? undefined,
        seller_id:
          url.searchParams.get("seller_id") ?? undefined,
        page: url.searchParams.get("page") ?? undefined,
        limit: url.searchParams.get("limit") ?? undefined,
      },
    };
  }

  // ----------------------------------------------------------
  // MATERIAL DETAILS
  // ----------------------------------------------------------

  const materialMatch = path.match(
    new RegExp(
      `^${API_PREFIX}/materials/([0-9a-f-]{36})$`,
      "i",
    ),
  );

  if (
    method === "GET" &&
    materialMatch
  ) {
    return {
      action_code: "trivia.materials.get",
      input: {
        material_id: materialMatch[1],
      },
    };
  }

  // ----------------------------------------------------------
  // SELLER DIRECTORY
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    path === `${API_PREFIX}/sellers`
  ) {
    return {
      action_code: "trivia.sellers.list",
      input: {
        search: url.searchParams.get("search") ?? undefined,
        page: url.searchParams.get("page") ?? undefined,
        limit: url.searchParams.get("limit") ?? undefined,
      },
    };
  }

  // ----------------------------------------------------------
  // SELLER REGISTRATION
  // ----------------------------------------------------------

  if (
    method === "POST" &&
    path === `${API_PREFIX}/sellers`
  ) {
    return {
      action_code: "trivia.sellers.create",
      input: {
        display_name: body.display_name,
        slug: body.slug,
        bio: body.bio,
      },
      confirmed: true,
    };
  }

  // ----------------------------------------------------------
  // SELLER DASHBOARD
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    path === `${API_PREFIX}/sellers/me`
  ) {
    return {
      action_code: "trivia.sellers.me.get",
      input: {
        seller_id: url.searchParams.get("seller_id") ?? undefined,
      },
    };
  }

  // ----------------------------------------------------------
  // SELLER PROFILE UPDATE
  // ----------------------------------------------------------

  if (
    method === "PATCH" &&
    path === `${API_PREFIX}/sellers/me`
  ) {
    return {
      action_code: "trivia.sellers.me.update",
      input: {
        seller_id: body.seller_id,
        display_name: body.display_name,
        bio: body.bio,
      },
      confirmed: true,
    };
  }

  // ----------------------------------------------------------
  // SELLER PROFILE BY SLUG
  // ----------------------------------------------------------

  const sellerSlugMatch = path.match(
    new RegExp(
      `^${API_PREFIX}/sellers/([a-z0-9-]+)$`,
      "i",
    ),
  );

  if (
    method === "GET" &&
    sellerSlugMatch &&
    sellerSlugMatch[1] !== "me"
  ) {
    return {
      action_code: "trivia.sellers.get",
      input: {
        slug: sellerSlugMatch[1],
      },
    };
  }

  // ----------------------------------------------------------
  // MATERIAL CREATION
  // ----------------------------------------------------------

  if (
    method === "POST" &&
    path === `${API_PREFIX}/materials`
  ) {
    return {
      action_code: "trivia.materials.create",
      input: {
        seller_id: body.seller_id,
        title: body.title,
        slug: body.slug,
        description: body.description,
        material_type: body.material_type,
        access_model: body.access_model,
        price_amount: body.price_amount,
        currency: body.currency,
        cover_image_url: body.cover_image_url,
        preview_url: body.preview_url,
        tags: body.tags,
        metadata: body.metadata,
      },
      confirmed: true,
    };
  }

  // ----------------------------------------------------------
  // MATERIAL UPDATE
  // ----------------------------------------------------------

  const materialActionMatch = path.match(
    new RegExp(
      `^${API_PREFIX}/materials/([0-9a-f-]{36})(?:/(publish))?$`,
      "i",
    ),
  );

  if (
    method === "PATCH" &&
    materialActionMatch
  ) {
    return {
      action_code: "trivia.materials.update",
      input: {
        material_id: materialActionMatch[1],
        title: body.title,
        slug: body.slug,
        description: body.description,
        material_type: body.material_type,
        access_model: body.access_model,
        price_amount: body.price_amount,
        currency: body.currency,
        cover_image_url: body.cover_image_url,
        preview_url: body.preview_url,
        tags: body.tags,
        metadata: body.metadata,
        status: materialActionMatch[2] === "publish"
          ? "published"
          : body.status,
      },
      confirmed: true,
    };
  }

  // ----------------------------------------------------------
  // MATERIAL ARCHIVING
  // ----------------------------------------------------------

  if (
    method === "DELETE" &&
    materialMatch
  ) {
    return {
      action_code: "trivia.materials.archive",
      input: {
        material_id: materialMatch[1],
      },
      confirmed: true,
    };
  }

  // ----------------------------------------------------------
  // USER LIBRARY
  // ----------------------------------------------------------

  if (
    method === "GET" &&
    path === `${API_PREFIX}/my-materials`
  ) {
    return {
      action_code: "trivia.library.list",
    };
  }

  return null;
}

// ============================================================
// INTEGRATION GATEWAY HANDLER
// ============================================================

// ============================================================
// INTEGRATION GATEWAY HANDLER
//
// Forwards original Trivia API requests through Integration.
// Integration dispatches them to handleTriviaCoreRoute().
// This handler never accesses Trivia tables directly.
// ============================================================

export async function handleTriviaRoute(
  context: ApiContext,
): Promise<Response | null> {
  const request = context.req;
  const method = request.method.toUpperCase();

  const url = new URL(request.url);
  const path = normalizePath(url.pathname);

  // Only handle Trivia routes.
  if (
    path !== API_PREFIX &&
    !path.startsWith(`${API_PREFIX}/`)
  ) {
    return null;
  }

  // Health is a local liveness endpoint.
  if (
    method === "GET" &&
    path === `${API_PREFIX}/health`
  ) {
    return await getHealth();
  }

  // Require authenticated user context.
  if (!context.user?.id) {
    return failure("Authentication required.", 401);
  }

  const authorization =
    request.headers.get("Authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return failure("Authentication required.", 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");

  if (!supabaseUrl) {
    console.error(
      "Trivia Integration gateway: SUPABASE_URL is missing.",
    );

    return failure(
      "Integration service is not configured.",
      500,
    );
  }

  // ----------------------------------------------------------
  // VALIDATE THAT THE REQUEST MAPS TO A SUPPORTED TRIVIA ROUTE
  // ----------------------------------------------------------

  let originalBody: JsonObject = {};

  if (method !== "GET" && method !== "HEAD") {
    try {
      const text = await request.clone().text();

      if (text.trim()) {
        const parsed: unknown = JSON.parse(text);

        if (
          !parsed ||
          typeof parsed !== "object" ||
          Array.isArray(parsed)
        ) {
          return failure("Invalid request body.");
        }

        originalBody = parsed as JsonObject;
      }
    } catch {
      return failure("Invalid request body.");
    }
  }

  const action = resolveTriviaAction(
    method,
    path,
    url,
    originalBody,
  );

  if (!action) {
    return failure(
      "This Trivia route is not registered with the Integration Platform.",
      404,
    );
  }

  // ----------------------------------------------------------
  // BUILD THE ORIGINAL TRIVIA REQUEST
  //
  // This is the format expected by dispatchProductRequest()
  // in integration.ts.
  // ----------------------------------------------------------

  const originalPath = `${path}${url.search}`;

  const dispatchBody: JsonObject = {
    source_product: "trivia",
    target_product: "trivia",
    method,
    path: originalPath,
  };

  // Integration requires a payload object for writes.
  // GET and HEAD requests must not include payload.
  if (
    method !== "GET" &&
    method !== "HEAD"
  ) {
    dispatchBody.payload = originalBody;
    dispatchBody.confirmed = true;
  }

  // ----------------------------------------------------------
  // INTEGRATION ENDPOINT
  // ----------------------------------------------------------

  const integrationUrl =
    `${supabaseUrl.replace(/\/+$/, "")}` +
    "/functions/v1/api/v1/integration/actions/execute";

  const headers = new Headers({
    "Authorization": authorization,
    "Content-Type": "application/json",
    "Accept": "application/json",
  });

  const requestId =
    request.headers.get("X-Request-Id");

  if (requestId) {
    headers.set("X-Request-Id", requestId);
  }

  // ----------------------------------------------------------
  // DISPATCH THROUGH INTEGRATION
  // ----------------------------------------------------------

  let integrationResponse: Response;

  try {
    integrationResponse = await fetch(
      integrationUrl,
      {
        method: "POST",
        headers,
        body: JSON.stringify(dispatchBody),
        signal: AbortSignal.timeout(30_000),
      },
    );
  } catch (error) {
    console.error(
      "Trivia Integration dispatch failed:",
      error,
    );

    return failure(
      "The Integration Platform could not be reached.",
      502,
    );
  }

  // ----------------------------------------------------------
  // PROCESS INTEGRATION RESPONSE
  // ----------------------------------------------------------

  const responseText =
    await integrationResponse.text();

  let responseBody: unknown;

  try {
    responseBody = responseText
      ? JSON.parse(responseText)
      : null;
  } catch {
    console.error(
      "Trivia Integration returned a non-JSON response.",
    );

    return failure(
      "The Integration Platform returned an invalid response.",
      502,
    );
  }

  return new Response(
    responseBody === null
      ? null
      : JSON.stringify(responseBody),
    {
      status: integrationResponse.status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    },
  );
}
