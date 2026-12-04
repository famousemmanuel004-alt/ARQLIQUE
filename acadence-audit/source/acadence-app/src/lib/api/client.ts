import { supabase } from "../supabase";

const API_BASE_URL =
  `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/api`;

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
  };
}

export async function apiRequest<T = unknown>(
  path = "",
  options: RequestInit = {},
): Promise<T> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error("Authentication required");
  }

  const headers = new Headers(options.headers);

  headers.set(
    "Authorization",
    `Bearer ${session.access_token}`,
  );

  headers.set("Content-Type", "application/json");

  const response = await fetch(
    `${API_BASE_URL}${path}`,
    {
      ...options,
      headers,
    },
  );

  const result = await response.json();

  if (!response.ok) {
    const errorResult = result as ApiErrorResponse;

    throw new Error(
      errorResult.error?.message ??
        "An API request failed",
    );
  }

  return result as T;
}