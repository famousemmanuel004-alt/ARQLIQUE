import { OpenAIEmbeddings } from "@langchain/openai";

// Uses OpenAI's 1536-dimensional embedding model to match
// arcade_knowledge_chunks.embedding extensions.vector(1536).
export function createArcadeEmbeddings() {
  const apiKey = Deno.env.get("OPENAI_API_KEY");
  if (!apiKey) throw new Error("OPENAI_API_KEY is required for knowledge embeddings.");
  return new OpenAIEmbeddings({
    apiKey,
    model: "text-embedding-3-small",
    dimensions: 1536,
  });
}
