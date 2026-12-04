import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * ACADENCE Studio Connection Verification
 *
 * Records the outcome of a product-connection check performed by
 * trusted backend code.
 *
 * This helper does not perform the external connectivity check.
 * It records the outcome supplied by the trusted caller.
 */

export interface StudioConnectionCheckInput {
  studioId: string;
  productCode: string;
  succeeded: boolean;
  errorMessage?: string;
  details?: Record<string, unknown>;
}

/**
 * Creates a privileged Supabase client.
 *
 * SUPABASE_SECRET_KEYS must contain a JSON object with a "default" key.
 * The secret key must never be exposed to frontend code.
 */
function getAdminClient() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS");

  if (!supabaseUrl || !secretKeys) {
    throw new Error(
      "Studio verification: Supabase backend configuration is missing.",
    );
  }

  let parsedSecretKeys: Record<string, string>;

  try {
    const parsed: unknown = JSON.parse(secretKeys);

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      throw new Error("Invalid secret-key configuration format.");
    }

    parsedSecretKeys = parsed as Record<string, string>;
  } catch {
    throw new Error(
      "Studio verification: Supabase secret-key configuration is invalid.",
    );
  }

  const secretKey = parsedSecretKeys["default"];

  if (typeof secretKey !== "string" || secretKey.trim() === "") {
    throw new Error(
      "Studio verification: The default Supabase secret key is missing.",
    );
  }

  return createClient(supabaseUrl, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Records a Studio product-connection check using the existing RPC.
 *
 * The caller must be trusted backend code. Never expose this privileged
 * helper directly to untrusted clients.
 */
export async function recordStudioConnectionCheck(
  input: StudioConnectionCheckInput,
): Promise<void> {
  if (!input.studioId.trim()) {
    throw new Error("Studio ID is required.");
  }

  if (!input.productCode.trim()) {
    throw new Error("Product code is required.");
  }

  if (typeof input.succeeded !== "boolean") {
    throw new Error("Connection-check outcome must be a boolean.");
  }

  const supabase = getAdminClient();

  const { error } = await supabase.rpc(
    "studio_record_product_connection_check",
    {
      p_studio_id: input.studioId,
      p_product_code: input.productCode,
      p_check_succeeded: input.succeeded,
      p_error_message: input.errorMessage ?? null,
      p_check_details: input.details ?? {},
    },
  );

  if (error) {
    console.error(
      "Studio connection verification recording failed:",
      error.message,
    );

    throw new Error(
      "Unable to record the Studio connection verification result.",
    );
  }
}