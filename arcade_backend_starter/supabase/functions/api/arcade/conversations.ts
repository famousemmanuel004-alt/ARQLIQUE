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

export async function listArcadeConversations(userId: string, institutionId: string, limit = 20) {
  await requireInstitutionAccess(userId, institutionId);
  const db = adminClient();
  const { data, error } = await db.from("arcade_conversations")
    .select("id,title,conversation_type,status,created_at,updated_at")
    .eq("institution_id", institutionId)
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 50));
  if (error) throw new Error(`Could not list conversations: ${error.message}`);
  return data ?? [];
}

export async function getArcadeConversation(userId: string, institutionId: string, conversationId: string) {
  await requireInstitutionAccess(userId, institutionId);
  const db = adminClient();
  const { data: conversation, error } = await db.from("arcade_conversations")
    .select("id,title,conversation_type,status,created_at,updated_at")
    .eq("id", conversationId).eq("institution_id", institutionId).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Could not load conversation.");
  if (!conversation) return null;
  const { data: messages, error: messagesError } = await db.from("arcade_conversation_messages")
    .select("id,role,content,provider_id,model_id,metadata,created_at")
    .eq("conversation_id", conversationId).eq("institution_id", institutionId)
    .order("created_at", { ascending: true }).limit(500);
  if (messagesError) throw new Error("Could not load conversation messages.");
  return { ...conversation, messages: messages ?? [] };
}
