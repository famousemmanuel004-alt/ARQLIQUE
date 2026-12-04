import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { ChatOpenAI } from "@langchain/openai";
import { ChatGoogleGenerativeAI } from "@langchain/google";
import { StateGraph, MessagesAnnotation, START, END } from "@langchain/langgraph";
import { requireInstitutionAccess } from "../_shared/authorization.ts";
import { badRequest, notFound } from "../_shared/errors.ts";
import { jsonResponse } from "../_shared/response.ts";
import type { ApiContext } from "./router.ts";

type ProviderCode = "openai" | "google" | "openrouter";

function adminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (!url || !secretKeysRaw) throw new Error("Supabase service configuration is missing.");
  let keys: Record<string, string>;
  try { keys = JSON.parse(secretKeysRaw); } catch { throw new Error("SUPABASE_SECRET_KEYS must be valid JSON."); }
  const key = keys.default;
  if (!key) throw new Error("The default Supabase secret key is not configured.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function providerModel(provider: ProviderCode, modelName?: string) {
  if (provider === "openai") {
    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) throw new Error("OPENAI_API_KEY is not configured.");
    return new ChatOpenAI({ apiKey, model: modelName || "gpt-4o-mini", temperature: 0.2 });
  }
  if (provider === "google") {
    const apiKey = Deno.env.get("GEMINI_API_KEY") || Deno.env.get("GOOGLE_API_KEY");
    if (!apiKey) throw new Error("GEMINI_API_KEY (or GOOGLE_API_KEY) is not configured.");
    return new ChatGoogleGenerativeAI({ apiKey, model: modelName || "gemini-2.5-flash", temperature: 0.2 });
  }
  const apiKey = Deno.env.get("OPENROUTER_API_KEY");
  if (!apiKey) throw new Error("OPENROUTER_API_KEY is not configured.");
  return new ChatOpenAI({
    apiKey,
    model: modelName || "openai/gpt-4o-mini",
    temperature: 0.2,
    configuration: {
      baseURL: "https://openrouter.ai/api/v1",
      defaultHeaders: {
        "HTTP-Referer": Deno.env.get("ARCADE_SITE_URL") || "https://acadence.app",
        "X-Title": "ACADENCE ARCADE",
      },
    },
  });
}

function parseProvider(value: unknown): ProviderCode {
  if (value === "openai" || value === "google" || value === "openrouter") return value;
  throw badRequest("provider must be openai, google, or openrouter.");
}

function textFromContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && "text" in part) return String((part as {text: unknown}).text);
      return "";
    }).join("");
  }
  return String(content ?? "");
}

async function runAgent(provider: ProviderCode, modelName: string | undefined, userText: string) {
  const model = providerModel(provider, modelName);
  const graph = new StateGraph(MessagesAnnotation)
    .addNode("model", async (state) => ({ messages: [await model.invoke(state.messages)] }))
    .addEdge(START, "model")
    .addEdge("model", END)
    .compile();
  const result = await graph.invoke({
    messages: [{ role: "user", content: userText }],
  });
  const last = result.messages[result.messages.length - 1];
  return textFromContent(last?.content);
}

export async function handleArcadeRoute(context: ApiContext): Promise<Response | null> {
  const { req, user } = context;
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/functions\/v1\/api/, "").replace(/\/+$/, "") || "/";

  if (req.method === "GET" && path === "/api/v1/arcade/health") {
    return jsonResponse({
      success: true,
      service: "ACADENCE ARCADE",
      status: "available",
      providers: {
        openai: Boolean(Deno.env.get("OPENAI_API_KEY")),
        google: Boolean(Deno.env.get("GEMINI_API_KEY") || Deno.env.get("GOOGLE_API_KEY")),
        openrouter: Boolean(Deno.env.get("OPENROUTER_API_KEY")),
      },
      timestamp: new Date().toISOString(),
    });
  }

  if (req.method === "POST" && path === "/api/v1/arcade/chat") {
    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await req.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
      body = parsed as Record<string, unknown>;
    } catch {
      throw badRequest("Request body must be valid JSON.");
    }

    const institutionId = typeof body.institution_id === "string" ? body.institution_id : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const provider = parseProvider(body.provider ?? "openai");
    const modelName = typeof body.model === "string" ? body.model.trim() : undefined;
    const conversationId = typeof body.conversation_id === "string" ? body.conversation_id : undefined;

    if (!institutionId) throw badRequest("institution_id is required.");
    if (!message || message.length > 20000) throw badRequest("message must contain 1–20000 characters.");
    if (modelName && modelName.length > 160) throw badRequest("model cannot exceed 160 characters.");
    await requireInstitutionAccess(user.id, institutionId);

    const db = adminClient();
    let activeConversationId = conversationId;

    if (activeConversationId) {
      const { data: conversation, error } = await db
        .from("arcade_conversations")
        .select("id,user_id,institution_id,status")
        .eq("id", activeConversationId)
        .eq("institution_id", institutionId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) throw new Error("Unable to verify conversation ownership.");
      if (!conversation || conversation.status !== "active") throw notFound("Active conversation not found.");
    } else {
      const title = message.slice(0, 90);
      const { data, error } = await db
        .from("arcade_conversations")
        .insert({ institution_id: institutionId, user_id: user.id, title, conversation_type: "chat" })
        .select("id")
        .single();
      if (error || !data) {
        console.error("ARCADE conversation creation failed:", error?.message);
        throw new Error("Unable to create an ARCADE conversation.");
      }
      activeConversationId = data.id;
    }

    const { error: userMessageError } = await db
      .from("arcade_conversation_messages")
      .insert({
        institution_id: institutionId,
        conversation_id: activeConversationId,
        role: "user",
        content: message,
        metadata: { source: "api" },
      });
    if (userMessageError) {
      console.error("ARCADE user message save failed:", userMessageError.message);
      throw new Error("Unable to save your message.");
    }

    const startedAt = Date.now();
    let reply: string;
    try {
      reply = await runAgent(provider, modelName, message);
    } catch (error) {
      console.error("ARCADE model request failed:", error instanceof Error ? error.message : String(error));
      throw new Error("ARCADE could not complete the AI request. Verify the selected provider key and model.");
    }

    const { data: providerRow } = await db.from("arcade_ai_providers").select("id").eq("code", provider).maybeSingle();
    const { data: modelRow } = modelName
      ? await db.from("arcade_ai_models").select("id").eq("provider_id", providerRow?.id ?? "00000000-0000-0000-0000-000000000000").eq("model_identifier", modelName).maybeSingle()
      : { data: null };

    const { error: assistantMessageError } = await db
      .from("arcade_conversation_messages")
      .insert({
        institution_id: institutionId,
        conversation_id: activeConversationId,
        role: "assistant",
        content: reply,
        provider_id: providerRow?.id ?? null,
        model_id: modelRow?.id ?? null,
        metadata: { provider, model: modelName ?? null, latency_ms: Date.now() - startedAt },
      });
    if (assistantMessageError) {
      console.error("ARCADE assistant message save failed:", assistantMessageError.message);
      throw new Error("The response was generated but could not be saved.");
    }

    await db.from("arcade_conversations").update({ updated_at: new Date().toISOString() })
      .eq("id", activeConversationId).eq("institution_id", institutionId).eq("user_id", user.id);

    return jsonResponse({
      success: true,
      service: "ACADENCE ARCADE",
      data: {
        conversation_id: activeConversationId,
        provider,
        model: modelName ?? null,
        reply,
        latency_ms: Date.now() - startedAt,
      },
      timestamp: new Date().toISOString(),
    });
  }

  return null;
}
