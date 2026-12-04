import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import {
  badRequest,
  notFound,
} from "../_shared/errors.ts";

import { jsonResponse } from "../_shared/response.ts";
import { requirePermission } from "../_shared/authorization.ts";

import {
  calculateSubscriptionPrice,
} from "../_shared/ppp-subscription-pricing.ts";

import { handleStudioRoute } from "./studio.ts";

export interface ApiContext {
  req: Request;
  user: {
    id: string;
    email?: string;
  };
}

type RouteHandler = (
  context: ApiContext,
) => Promise<Response>;

function getUserSupabaseClient(req: Request) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const authorization = req.headers.get("Authorization");

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Supabase environment is not configured.");
  }

  if (!authorization?.startsWith("Bearer ")) {
    throw badRequest("A valid authorization token is required.");
  }

  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        Authorization: authorization,
      },
    },
  });
}

const routes: Record<string, RouteHandler> = {
  // ===============================================
  // SHARED ACADENCE API
  // ===============================================

  "GET /api/v1": async ({ user }) => {
    return jsonResponse({
      success: true,
      service: "ACADENCE API",
      version: "v1",
      authenticated: true,
      user: {
        id: user.id,
        email: user.email,
      },
      timestamp: new Date().toISOString(),
    });
  },

  "GET /api/v1/health": async () => {
    return jsonResponse({
      success: true,
      service: "ACADENCE API",
      version: "v1",
      status: "healthy",
      timestamp: new Date().toISOString(),
    });
  },

  // ===============================================
  // PURCHASING POWER PARITY PRICING
  // ===============================================

  "GET /api/v1/pricing/ppp": async ({ req }) => {
    const params = new URL(req.url).searchParams;

    const basePriceText = params.get("base_price_usd");
    const countryCode = params.get("country_code");
    const localCurrency = params.get("currency") ?? undefined;

    if (
      !basePriceText ||
      !countryCode ||
      !/^\d+(\.\d+)?$/.test(basePriceText)
    ) {
      throw badRequest(
        "Provide a valid base_price_usd and country_code.",
      );
    }

    const basePriceUsd = Number(basePriceText);

    if (
      !Number.isFinite(basePriceUsd) ||
      basePriceUsd <= 0
    ) {
      throw badRequest(
        "base_price_usd must be a positive number.",
      );
    }

    const result = await calculateSubscriptionPrice({
      basePriceUsd,
      countryCode,
      localCurrency,
    });

    return jsonResponse({
      success: true,
      data: result,
      timestamp: new Date().toISOString(),
    });
  },

  // ===============================================
  // EXISTING ACADEMICS PERMISSION CHECK
  // ===============================================

  "GET /api/v1/test/permission": async ({ req, user }) => {
    const institutionId =
      new URL(req.url).searchParams.get("institution_id");

    if (!institutionId) {
      throw badRequest(
        "institution_id query parameter is required.",
      );
    }

    await requirePermission(
      user.id,
      institutionId,
      "academics.read",
    );

    return jsonResponse({
      success: true,
      message: "RBAC permission check passed.",
      permission: "academics.read",
      institution_id: institutionId,
    });
  },

  // ===============================================
  // TRIVIA HEALTH
  // ===============================================

  "GET /api/v1/trivia/health": async ({ user }) => {
    return jsonResponse({
      success: true,
      service: "ACADENCE Trivia",
      status: "available",
      authenticated: true,
      user_id: user.id,
      timestamp: new Date().toISOString(),
    });
  },

  // ===============================================
  // TRIVIA BOOKSTORE CATALOGUE
  // ===============================================

  "GET /api/v1/trivia/materials": async ({ req }) => {
    const params = new URL(req.url).searchParams;

    const limit = Number(params.get("limit") ?? "20");
    const offset = Number(params.get("offset") ?? "0");

    const search = params.get("search")?.trim();
    const materialType = params.get("material_type");
    const accessModel = params.get("access_model");

    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      throw badRequest("limit must be between 1 and 50.");
    }

    if (!Number.isInteger(offset) || offset < 0) {
      throw badRequest("offset must be a non-negative integer.");
    }

    if (search && search.length > 100) {
      throw badRequest("search cannot exceed 100 characters.");
    }

    const allowedMaterialTypes = [
      "book",
      "ebook",
      "audiobook",
      "video",
      "course_notes",
      "worksheet",
      "past_question",
      "study_guide",
      "other",
    ];

    if (
      materialType &&
      !allowedMaterialTypes.includes(materialType)
    ) {
      throw badRequest("Invalid material_type filter.");
    }

    const allowedAccessModels = [
      "free",
      "one_time",
      "subscription",
    ];

    if (
      accessModel &&
      !allowedAccessModels.includes(accessModel)
    ) {
      throw badRequest("Invalid access_model filter.");
    }

    const supabase = getUserSupabaseClient(req);

    let query = supabase
      .from("trivia_materials")
      .select(
        [
          "id",
          "seller_id",
          "title",
          "slug",
          "description",
          "material_type",
          "access_model",
          "price_amount",
          "currency",
          "cover_image_url",
          "preview_url",
          "tags",
          "created_at",
          "published_at",
        ].join(","),
        { count: "exact" },
      )
      .eq("status", "published")
      .order("published_at", {
        ascending: false,
        nullsFirst: false,
      })
      .range(offset, offset + limit - 1);

    if (search) {
      query = query.ilike("title", "%" + search + "%");
    }

    if (materialType) {
      query = query.eq("material_type", materialType);
    }

    if (accessModel) {
      query = query.eq("access_model", accessModel);
    }

    const { data, error, count } = await query;

    if (error) {
      console.error(
        "Trivia catalogue query failed:",
        error.message,
      );

      throw new Error("Unable to retrieve bookstore materials.");
    }

    const materials = data ?? [];
    const total = count ?? 0;

    return jsonResponse({
      success: true,
      service: "ACADENCE Trivia",
      data: materials,
      pagination: {
        total,
        limit,
        offset,
        returned: materials.length,
        has_more: offset + materials.length < total,
      },
      filters: {
        search: search ?? null,
        material_type: materialType ?? null,
        access_model: accessModel ?? null,
      },
      timestamp: new Date().toISOString(),
    });
  },

  // ===============================================
  // TRIVIA DIGITAL LIBRARY
  // ===============================================

  "GET /api/v1/trivia/my-materials": async ({ req, user }) => {
    const supabase = getUserSupabaseClient(req);

    const { data, error } = await supabase
      .from("trivia_library_items")
      .select(
        [
          "id",
          "user_id",
          "material_id",
          "purchase_id",
          "access_reason",
          "granted_at",
          "expires_at",
          "revoked_at",
        ].join(","),
      )
      .eq("user_id", user.id)
      .is("revoked_at", null)
      .order("granted_at", {
        ascending: false,
      });

    if (error) {
      console.error(
        "Trivia library query failed:",
        error.message,
      );

      throw new Error("Unable to retrieve your Trivia library.");
    }

    const now = Date.now();

    // Validate the result shape and expiration field instead of
    // asserting an unsupported generated row type.
    const rawItems: unknown = data ?? [];
    const libraryItems: Array<Record<string, unknown>> =
      Array.isArray(rawItems)
        ? rawItems.filter(
            (item: unknown): item is Record<string, unknown> =>
              typeof item === "object" &&
              item !== null &&
              !Array.isArray(item),
          )
        : [];

    const activeItems = libraryItems.filter((item) => {
      const expiresAt = item.expires_at;

      if (expiresAt === null || expiresAt === undefined) {
        return true;
      }

      if (typeof expiresAt !== "string") {
        return false;
      }

      const expirationTime = Date.parse(expiresAt);
      return Number.isFinite(expirationTime) && expirationTime > now;
    });

    return jsonResponse({
      success: true,
      service: "ACADENCE Trivia",
      data: activeItems,
      count: activeItems.length,
      timestamp: new Date().toISOString(),
    });
  },
};

export async function routeRequest(
  context: ApiContext,
): Promise<Response> {
  const url = new URL(context.req.url);

  const path = url.pathname
    .replace(/^\/functions\/v1\/api/, "")
    .replace(/\/+$/, "") || "/";

  // Dispatch Studio requests before checking the existing route registry.
  const studioResponse = await handleStudioRoute(context);

  if (studioResponse) {
    return studioResponse;
  }

  const key = context.req.method + " " + path;
  const handler = routes[key];

  if (!handler) {
    throw notFound(
      "API route not found: " +
        context.req.method + " " + path,
    );
  }

  return handler(context);
}
