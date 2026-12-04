// Multi-provider Dense Embedding Engine for Knowledge Base RAG
// Supports SiliconFlow (BGE-M3 / BGE-large), OpenAI (text-embedding-3-*),
// and Google Gemini (text-embedding-004). Returns null when no key is configured
// so callers cleanly fall back to BM25 + CJK n-gram lexical retrieval.

export type EmbeddingProviderName = "siliconflow" | "openai" | "google";

export interface EmbeddingProviderInfo {
  provider: EmbeddingProviderName;
  model: string;
}

export interface EmbeddingBatchResult {
  provider: EmbeddingProviderName;
  model: string;
  dimensions: number;
  vectors: number[][];
}

const MAX_TEXTS_PER_BATCH = 24;
const MAX_CHARS_PER_CHUNK = 4000;
const REQUEST_TIMEOUT_MS = 12_000;

function isRealSecretKey(value?: string): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed.length < 8) return false;
  return !/^(placeholder|sk-placeholder|your[-_]|changeme|none|null|xxx|test|dummy|fake)/i.test(
    trimmed
  );
}

export function getEmbeddingProviderInfo(): EmbeddingProviderInfo | null {
  if (isRealSecretKey(process.env.SILICONFLOW_API_KEY)) {
    return {
      provider: "siliconflow",
      model:
        process.env.SILICONFLOW_EMBEDDING_MODEL?.trim() || "BAAI/bge-m3",
    };
  }
  if (isRealSecretKey(process.env.OPENAI_API_KEY)) {
    return {
      provider: "openai",
      model:
        process.env.OPENAI_EMBEDDING_MODEL?.trim() || "text-embedding-3-small",
    };
  }
  if (isRealSecretKey(process.env.GOOGLE_GENERATIVE_AI_API_KEY)) {
    return {
      provider: "google",
      model:
        process.env.GOOGLE_EMBEDDING_MODEL?.trim() || "text-embedding-004",
    };
  }
  return null;
}

export function l2Normalize(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    const v = vec[i];
    sumSq += v * v;
  }
  if (sumSq <= 0 || !Number.isFinite(sumSq)) return vec;
  const inv = 1 / Math.sqrt(sumSq);
  return vec.map((v) => v * inv);
}

/**
 * Pads or truncates an L2-normalized embedding to `targetDim` (default 3072
 * to match Supabase `public.embeddings.embedding vector(3072)`).
 * Zero-padding preserves exact cosine similarity for any model <= 3072 dims.
 */
export function padEmbeddingToVectorDim(
  vec: number[],
  targetDim = 3072
): number[] {
  const norm = l2Normalize(vec);
  if (norm.length === targetDim) return norm;
  if (norm.length > targetDim) return l2Normalize(norm.slice(0, targetDim));
  const out = new Array<number>(targetDim).fill(0);
  for (let i = 0; i < norm.length; i++) {
    out[i] = norm[i];
  }
  return out;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const av = a[i];
    const bv = b[i];
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (!denom || !Number.isFinite(denom)) return 0;
  return dot / denom;
}

async function embedOpenAiCompatible(
  endpoint: string,
  apiKey: string,
  model: string,
  texts: string[]
): Promise<number[][]> {
  const results: number[][] = [];
  for (let i = 0; i < texts.length; i += MAX_TEXTS_PER_BATCH) {
    const batch = texts
      .slice(i, i + MAX_TEXTS_PER_BATCH)
      .map((t) => t.slice(0, MAX_CHARS_PER_CHUNK));

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ model, input: batch }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(
        `Embedding API ${res.status}: ${errText.slice(0, 180)}`
      );
    }

    const json = (await res.json()) as {
      data?: Array<{ index?: number; embedding?: number[] }>;
    };
    const sorted = [...(json.data ?? [])].sort(
      (a, b) => (a.index ?? 0) - (b.index ?? 0)
    );
    if (sorted.length !== batch.length) {
      throw new Error(
        `Embedding batch size mismatch: expected ${batch.length}, got ${sorted.length}`
      );
    }
    for (const item of sorted) {
      if (!Array.isArray(item.embedding) || item.embedding.length === 0) {
        throw new Error("Embedding item missing numeric vector");
      }
      results.push(l2Normalize(item.embedding));
    }
  }
  return results;
}

async function embedGoogleGemini(
  apiKey: string,
  model: string,
  texts: string[]
): Promise<number[][]> {
  const results: number[][] = [];
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:batchEmbedContents?key=${encodeURIComponent(apiKey)}`;

  for (let i = 0; i < texts.length; i += MAX_TEXTS_PER_BATCH) {
    const batch = texts
      .slice(i, i + MAX_TEXTS_PER_BATCH)
      .map((t) => t.slice(0, MAX_CHARS_PER_CHUNK));

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requests: batch.map((text) => ({
          model: `models/${model}`,
          content: { parts: [{ text }] },
        })),
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(
        `Gemini embedding API ${res.status}: ${errText.slice(0, 180)}`
      );
    }

    const json = (await res.json()) as {
      embeddings?: Array<{ values?: number[] }>;
    };
    const items = json.embeddings ?? [];
    if (items.length !== batch.length) {
      throw new Error(
        `Gemini embedding count mismatch: expected ${batch.length}, got ${items.length}`
      );
    }
    for (const item of items) {
      if (!Array.isArray(item.values) || item.values.length === 0) {
        throw new Error("Gemini embedding item missing values");
      }
      results.push(l2Normalize(item.values));
    }
  }
  return results;
}

/**
 * Generates L2-normalized dense embeddings for input texts using the first
 * configured provider (SiliconFlow BGE -> OpenAI -> Google Gemini).
 * Never throws on provider outages; logs a concise warning and returns null
 * so Knowledge Base RAG gracefully falls back to BM25 + CJK n-gram retrieval.
 */
export async function embedTexts(
  texts: string[]
): Promise<EmbeddingBatchResult | null> {
  const info = getEmbeddingProviderInfo();
  if (!info || texts.length === 0) return null;

  const cleaned = texts.map((t) => t.trim() || " ");
  try {
    let vectors: number[][];
    if (info.provider === "siliconflow") {
      const base = (
        process.env.SILICONFLOW_BASE_URL?.trim() ||
        "https://api.siliconflow.cn/v1"
      ).replace(/\/+$/, "");
      vectors = await embedOpenAiCompatible(
        `${base}/embeddings`,
        process.env.SILICONFLOW_API_KEY!.trim(),
        info.model,
        cleaned
      );
    } else if (info.provider === "openai") {
      vectors = await embedOpenAiCompatible(
        "https://api.openai.com/v1/embeddings",
        process.env.OPENAI_API_KEY!.trim(),
        info.model,
        cleaned
      );
    } else {
      vectors = await embedGoogleGemini(
        process.env.GOOGLE_GENERATIVE_AI_API_KEY!.trim(),
        info.model,
        cleaned
      );
    }

    return {
      provider: info.provider,
      model: info.model,
      dimensions: vectors[0]?.length ?? 0,
      vectors,
    };
  } catch (err) {
    console.warn(
      `[chat2geo-embeddings] ${info.provider}/${info.model} failed, falling back to BM25:`,
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}
