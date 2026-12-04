
import { supabase } from "../supabase";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;

const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!SUPABASE_URL) {
  throw new Error("Missing VITE_SUPABASE_URL");
}

if (!SUPABASE_PUBLISHABLE_KEY) {
  throw new Error("Missing VITE_SUPABASE_PUBLISHABLE_KEY");
}

const API_BASE_URL =
  `${SUPABASE_URL.replace(/\/+$/, "")}/functions/v1/api`;

/* =========================================================
   API TYPES
========================================================= */

export interface ApiErrorResponse {
  success?: false;
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  } | string;
  message?: string;
  details?: unknown;
  hint?: string;
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly payload: unknown;

  constructor(
    message: string,
    status: number,
    payload?: unknown,
  ) {
    super(message, { cause: payload });

    this.name = "ApiRequestError";
    this.status = status;
    this.payload = payload;
  }
}

/* =========================================================
   ERROR HANDLING
========================================================= */

function getErrorMessage(
  result: unknown,
  fallback: string,
): string {
  if (typeof result === "string" && result.trim()) {
    return result;
  }

  if (!result || typeof result !== "object") {
    return fallback;
  }

  const response = result as ApiErrorResponse;

  if (typeof response.error === "string") {
    return response.error;
  }

  return (
    response.error?.message ??
    response.message ??
    fallback
  );
}

/* =========================================================
   AUTHENTICATION
========================================================= */

async function refreshAccessToken(): Promise<string> {
  const {
    data: { session },
    error,
  } = await supabase.auth.refreshSession();

  if (error) {
    throw new Error(
      `Unable to refresh your authentication session: ${error.message}`,
      { cause: error },
    );
  }

  if (!session?.access_token) {
    throw new Error(
      "Your authentication session has expired. Please sign in again.",
    );
  }

  return session.access_token;
}

async function getAccessToken(): Promise<string> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error) {
    throw new Error(
      `Unable to retrieve your authentication session: ${error.message}`,
      { cause: error },
    );
  }

  if (!session?.access_token) {
    throw new Error(
      "Authentication required. Please sign in again.",
    );
  }

  const expiresAt = session.expires_at;

  // Refresh shortly before expiration.
  if (
    typeof expiresAt === "number" &&
    expiresAt * 1000 <= Date.now() + 60_000
  ) {
    return await refreshAccessToken();
  }

  return session.access_token;
}

/* =========================================================
   API PATH NORMALIZATION
========================================================= */

function normalizeApiPath(path: string): string {
  if (!path) {
    return "";
  }

  let normalized = path.startsWith("/")
    ? path
    : `/${path}`;

  // API_BASE_URL already contains /functions/v1/api.
  if (
    normalized === "/api" ||
    normalized.startsWith("/api/")
  ) {
    normalized = normalized.slice(4);
  }

  return normalized;
}

/* =========================================================
   REQUEST HEADERS
========================================================= */

function buildHeaders(
  options: RequestInit,
  accessToken: string,
): Headers {
  const headers = new Headers(options.headers);

  headers.set(
    "Authorization",
    `Bearer ${accessToken}`,
  );

  headers.set(
    "apikey",
    SUPABASE_PUBLISHABLE_KEY,
  );

  headers.set(
    "Accept",
    "application/json",
  );

  const body = options.body;

  // Preserve browser-generated multipart boundaries.
  if (
    typeof FormData !== "undefined" &&
    body instanceof FormData
  ) {
    headers.delete("Content-Type");
  } else if (
    typeof body === "string" &&
    !headers.has("Content-Type")
  ) {
    headers.set(
      "Content-Type",
      "application/json",
    );
  }

  return headers;
}

/* =========================================================
   SEND REQUEST
========================================================= */

async function sendRequest(
  path: string,
  options: RequestInit,
  accessToken: string,
): Promise<Response> {
  const normalizedPath = normalizeApiPath(path);

  const url = `${API_BASE_URL}${normalizedPath}`;

  console.log("ARQLIQUE API REQUEST:", {
    originalPath: path,
    normalizedPath,
    finalURL: url,
    method: options.method ?? "GET",
  });

  const response = await fetch(url, {
    ...options,
    headers: buildHeaders(
      options,
      accessToken,
    ),
  });

  console.log("ARQLIQUE API RESPONSE:", {
    url,
    status: response.status,
    statusText: response.statusText,
  });

  return response;
}

/* =========================================================
   RESPONSE PARSING
========================================================= */

async function parseResponse<T>(
  response: Response,
): Promise<T> {
  const responseText = await response.text();

  let result: unknown = null;

  if (responseText.trim()) {
    try {
      result = JSON.parse(responseText);
    } catch {
      result = {
        message: responseText,
      };
    }
  }

  if (!response.ok) {
    const message = getErrorMessage(
      result,
      `API request failed: ${response.status} ${response.statusText}.`,
    );

    console.error("ARQLIQUE API ERROR:", {
      status: response.status,
      message,
      payload: result,
      url: response.url,
    });

    throw new ApiRequestError(
      message,
      response.status,
      result,
    );
  }

  if (!responseText.trim()) {
    return null as T;
  }

  return result as T;
}

/* =========================================================
   CENTRAL ARQLIQUE API REQUEST
========================================================= */

export async function apiRequest<T = unknown>(
  path = "",
  options: RequestInit = {},
): Promise<T> {
  let accessToken = await getAccessToken();

  let response: Response;

  try {
    response = await sendRequest(
      path,
      options,
      accessToken,
    );

    // Retry once with a refreshed token if authentication
    // fails. Do not retry other HTTP errors.
    if (response.status === 401) {
      console.warn(
        "ARQLIQUE API: Authentication rejected. Refreshing session and retrying once.",
      );

      accessToken = await refreshAccessToken();

      response = await sendRequest(
        path,
        options,
        accessToken,
      );
    }
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        "Unable to connect to the ARQLIQUE API. Check your network connection and Supabase API configuration.",
        { cause: error },
      );
    }

    throw error;
  }

  return parseResponse<T>(response);
}
