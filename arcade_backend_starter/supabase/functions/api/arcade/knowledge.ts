import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireInstitutionAccess } from "../../_shared/authorization.ts";

function adminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (!url || !raw) throw new Error("Supabase service configuration is missing.");
  const key = (JSON.parse(raw) as Record<string, string>).default;
  if (!key) throw new Error("The default Supabase secret key is missing.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function createKnowledgeCollection(userId: string, institutionId: string, name: string, description?: string) {
  await requireInstitutionAccess(userId, institutionId);
  const db = adminClient();
  const { data, error } = await db.from("arcade_knowledge_collections")
    .insert({ institution_id: institutionId, name, description: description ?? null, created_by: userId })
    .select("id,institution_id,name,description,created_at")
    .single();
  if (error) throw new Error(`Could not create knowledge collection: ${error.message}`);
  return data;
}

export async function listKnowledgeCollections(userId: string, institutionId: string) {
  await requireInstitutionAccess(userId, institutionId);
  const db = adminClient();
  const { data, error } = await db.from("arcade_knowledge_collections")
    .select("id,name,description,metadata,created_at,updated_at")
    .eq("institution_id", institutionId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not list knowledge collections: ${error.message}`);
  return data ?? [];
}
