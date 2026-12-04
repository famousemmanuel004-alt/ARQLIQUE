// Provider configuration helpers. Provider API keys must only be stored as
// Supabase Edge Function secrets; never return them to clients.
export type ArcadeProvider = "openai" | "google" | "openrouter";

export function getConfiguredArcadeProviders() {
  return {
    openai: Boolean(Deno.env.get("OPENAI_API_KEY")),
    google: Boolean(Deno.env.get("GEMINI_API_KEY") || Deno.env.get("GOOGLE_API_KEY")),
    openrouter: Boolean(Deno.env.get("OPENROUTER_API_KEY")),
  };
}
