import { ChatOpenAI } from "@langchain/openai";
import { ChatGoogleGenerativeAI } from "@langchain/google";
import { StateGraph, MessagesAnnotation, START, END } from "@langchain/langgraph";

type Provider = "openai" | "google" | "openrouter";

function makeModel(provider: Provider, modelName?: string) {
  if (provider === "google") {
    const apiKey = Deno.env.get("GEMINI_API_KEY") || Deno.env.get("GOOGLE_API_KEY");
    if (!apiKey) throw new Error("Gemini API key is not configured.");
    return new ChatGoogleGenerativeAI({ apiKey, model: modelName || "gemini-2.5-flash" });
  }
  if (provider === "openrouter") {
    const apiKey = Deno.env.get("OPENROUTER_API_KEY");
    if (!apiKey) throw new Error("OpenRouter API key is not configured.");
    return new ChatOpenAI({
      apiKey,
      model: modelName || "openai/gpt-4o-mini",
      configuration: { baseURL: "https://openrouter.ai/api/v1" },
    });
  }
  const apiKey = Deno.env.get("OPENAI_API_KEY");
  if (!apiKey) throw new Error("OpenAI API key is not configured.");
  return new ChatOpenAI({ apiKey, model: modelName || "gpt-4o-mini" });
}

// A minimal LangGraph workflow. Persisting durable checkpoints requires a
// dedicated LangGraph checkpointer adapter and is a separate integration step.
export async function runArcadeAgent(input: string, provider: Provider = "openai", modelName?: string) {
  const model = makeModel(provider, modelName);
  const graph = new StateGraph(MessagesAnnotation)
    .addNode("assistant", async (state) => ({ messages: [await model.invoke(state.messages)] }))
    .addEdge(START, "assistant")
    .addEdge("assistant", END)
    .compile();
  const result = await graph.invoke({ messages: [{ role: "user", content: input }] });
  const last = result.messages[result.messages.length - 1];
  return typeof last?.content === "string" ? last.content : JSON.stringify(last?.content ?? "");
}
