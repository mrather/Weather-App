/**
 * Build the RAG index: chunk data/knowledge/*.md and embed each chunk.
 *
 *   npm run rag:build            # embeddings (needs OPENAI_API_KEY)
 *   npm run rag:build -- --no-embed   # keyword-only index, no API calls
 */
import "../_env";
import fs from "node:fs";
import path from "node:path";
import { EMBEDDING_MODEL, INDEX_PATH, embed, loadKnowledgeChunks, type KnowledgeIndex } from "../../src/lib/ai/rag";

async function main() {
  const chunks = loadKnowledgeChunks();
  if (chunks.length === 0) throw new Error("No chunks found in data/knowledge/*.md");

  const useEmbeddings = !process.argv.includes("--no-embed") && !!process.env.OPENAI_API_KEY;
  if (useEmbeddings) {
    const batch = 64;
    for (let i = 0; i < chunks.length; i += batch) {
      const slice = chunks.slice(i, i + batch);
      const vectors = await embed(slice.map((c) => `${c.source}\n${c.text}`));
      slice.forEach((c, j) => (c.embedding = vectors[j]));
    }
  }

  const index: KnowledgeIndex = {
    model: useEmbeddings ? EMBEDDING_MODEL : null,
    builtAt: new Date().toISOString(),
    chunks,
  };
  fs.mkdirSync(path.dirname(INDEX_PATH), { recursive: true });
  fs.writeFileSync(INDEX_PATH, JSON.stringify(index));
  console.log(`Wrote ${chunks.length} chunks to ${path.relative(process.cwd(), INDEX_PATH)} (${useEmbeddings ? EMBEDDING_MODEL : "keyword-only"})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
