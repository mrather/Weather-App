import fs from "node:fs";
import path from "node:path";
import OpenAI from "openai";

/**
 * RAG over the Skyline Trends knowledge base (data/knowledge/*.md).
 *
 * - `npm run rag:build` chunks the markdown files and embeds each chunk with
 *   OpenAI embeddings into data/rag/index.json.
 * - At runtime we embed the query and rank chunks by cosine similarity.
 * - If there's no index, no API key, or embedding fails, we fall back to a
 *   keyword-overlap ranker over the raw markdown, so RAG never breaks the app.
 *
 * A JSON file is plenty for a few hundred chunks. If this grows into
 * thousands of chunks (e.g. every past narrative), swap in pgvector, Turso,
 * or another vector store behind the same searchKnowledge() signature.
 */

export type KnowledgeChunk = {
  id: string;
  source: string; // file name + heading
  text: string;
  embedding?: number[];
};

export type KnowledgeIndex = {
  model: string | null;
  builtAt: string;
  chunks: KnowledgeChunk[];
};

export const EMBEDDING_MODEL = process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small";

const ROOT = process.cwd();
export const KNOWLEDGE_DIR = path.join(ROOT, "data", "knowledge");
export const INDEX_PATH = path.join(ROOT, "data", "rag", "index.json");

/** Split markdown into chunks at ## headings, keeping the file title as context. */
export function chunkMarkdown(fileName: string, md: string): KnowledgeChunk[] {
  const title = md.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? fileName;
  const sections = md.split(/^##\s+/m);
  const chunks: KnowledgeChunk[] = [];
  sections.forEach((section, i) => {
    const body = (i === 0 ? section.replace(/^#\s+.+$/m, "") : section).trim();
    if (body.length < 40) return;
    const heading = i === 0 ? "Overview" : body.split("\n")[0].trim();
    const text = i === 0 ? body : body.split("\n").slice(1).join("\n").trim();
    chunks.push({ id: `${fileName}#${i}`, source: `${title} / ${heading}`, text });
  });
  return chunks;
}

export function loadKnowledgeChunks(): KnowledgeChunk[] {
  if (!fs.existsSync(KNOWLEDGE_DIR)) return [];
  return fs
    .readdirSync(KNOWLEDGE_DIR)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .flatMap((f) => chunkMarkdown(f, fs.readFileSync(path.join(KNOWLEDGE_DIR, f), "utf8")));
}

let cached: KnowledgeIndex | null = null;

export function loadIndex(): KnowledgeIndex {
  if (cached) return cached;
  if (fs.existsSync(INDEX_PATH)) {
    cached = JSON.parse(fs.readFileSync(INDEX_PATH, "utf8")) as KnowledgeIndex;
  } else {
    cached = { model: null, builtAt: new Date().toISOString(), chunks: loadKnowledgeChunks() };
  }
  return cached;
}

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

const STOP = new Set("the a an and or of to in on for is are be with this that it as at by from".split(" "));
function tokens(s: string): string[] {
  return s.toLowerCase().split(/[^a-z0-9%]+/).filter((t) => t.length > 2 && !STOP.has(t));
}

export function keywordRank(query: string, chunks: KnowledgeChunk[], k: number): KnowledgeChunk[] {
  const q = new Set(tokens(query));
  return chunks
    .map((c) => {
      const ts = tokens(`${c.source} ${c.text}`);
      const hits = ts.filter((t) => q.has(t)).length;
      return { c, score: hits / Math.sqrt(ts.length || 1) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map((x) => x.c);
}

export async function embed(texts: string[], client?: OpenAI): Promise<number[][]> {
  const c = client ?? new OpenAI();
  const res = await c.embeddings.create({ model: EMBEDDING_MODEL, input: texts });
  return res.data.map((d) => d.embedding);
}

export async function searchKnowledge(query: string, k = 3): Promise<KnowledgeChunk[]> {
  const index = loadIndex();
  if (index.chunks.length === 0 || !query.trim()) return [];

  const hasVectors = index.model && index.chunks.every((c) => c.embedding?.length);
  if (hasVectors && process.env.OPENAI_API_KEY) {
    try {
      const [qv] = await embed([query]);
      return index.chunks
        .map((c) => ({ c, score: cosine(qv, c.embedding as number[]) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, k)
        .map((x) => x.c);
    } catch {
      // fall through to keyword search
    }
  }
  return keywordRank(query, index.chunks, k);
}
