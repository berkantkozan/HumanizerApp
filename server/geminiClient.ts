import { GoogleGenAI } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;
// Circuit breaker: if gemini-4-hydrogen hits 503 or stalls, temporarily route to gemini-3.5-flash-lite for 2 minutes
let primaryModelCooldownUntil = 0;

// Tiny in-memory LRU cache for query embeddings so re-auditing the same text is instant & saves free-tier RPM
const embeddingCache = new Map<string, Float32Array>();
const MAX_EMBED_CACHE = 80;
let embedCooldownUntil = 0;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

function isTransientOrTimeoutError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('REQUEST_TIMEOUT') ||
    msg.toLowerCase().includes('high demand') ||
    msg.toLowerCase().includes('overloaded') ||
    msg.toLowerCase().includes('try again later')
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`REQUEST_TIMEOUT after ${ms}ms`));
    }, ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export interface ResilientInteractionParams {
  input: string | Array<Record<string, unknown>>;
  system_instruction?: string;
  thinking_level?: 'low' | 'medium' | 'high';
  seed?: number;
  preferFast?: boolean;
  response_format?: {
    type: 'text';
    mime_type: 'application/json';
    schema?: Record<string, unknown>;
  };
}

export async function createInteractionWithFallback(params: ResilientInteractionParams) {
  const ai = getGeminiClient();

  const buildPayload = (model: string) => {
    const payload: Record<string, unknown> = {
      model,
      input: params.input,
      store: false,
    };
    if (params.system_instruction) {
      payload.system_instruction = params.system_instruction;
    }
    if (params.response_format) {
      payload.response_format = params.response_format;
    }
    // Never pass temperature/top_p to gemini-4-hydrogen or top_k to any model
    const genConfig: Record<string, unknown> = {};
    if (model === 'gemini-4-hydrogen' && params.thinking_level) {
      genConfig.thinking_level = params.thinking_level;
    }
    if (typeof params.seed === 'number') {
      genConfig.seed = params.seed;
    }
    if (Object.keys(genConfig).length > 0) {
      payload.generation_config = genConfig;
    }
    return payload;
  };

  const now = Date.now();
  if (!params.preferFast && now >= primaryModelCooldownUntil) {
    try {
      return await withTimeout(
        ai.interactions.create(buildPayload('gemini-4-hydrogen') as never),
        28000
      );
    } catch (err) {
      if (!isTransientOrTimeoutError(err)) {
        throw err;
      }
      primaryModelCooldownUntil = Date.now() + 60 * 1000;
    }
  }

  return await withTimeout(
    ai.interactions.create(buildPayload('gemini-3.5-flash-lite') as never),
    28000
  );
}

/**
 * Generates an L2-normalized 256-dim embedding using free-tier `gemini-embedding-2`.
 * Returns null gracefully if rate-limited, offline, or timed out so the RAG engine
 * seamlessly falls back to TF-IDF + 20-dim stylometric hybrid retrieval.
 */
export async function embedTextWithGemini(
  text: string,
  outputDimensionality = 256
): Promise<Float32Array | null> {
  if (!process.env.GEMINI_API_KEY) return null;
  const now = Date.now();
  if (now < embedCooldownUntil) return null;

  const snippet = text.trim().slice(0, 1800);
  if (!snippet) return null;

  const cacheKey = `${outputDimensionality}:${snippet.length}:${snippet.slice(0, 120)}:${snippet.slice(-80)}`;
  const cached = embeddingCache.get(cacheKey);
  if (cached) return cached;

  try {
    const ai = getGeminiClient();
    const res = await withTimeout(
      ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: [{ role: 'user', parts: [{ text: snippet }] }],
        config: {
          outputDimensionality,
          taskType: 'SEMANTIC_SIMILARITY',
        },
      }),
      4000
    );
    const values = res.embeddings?.[0]?.values;
    if (!values || values.length === 0) return null;

    const vec = new Float32Array(values.length);
    let norm = 0;
    for (let i = 0; i < values.length; i++) {
      vec[i] = values[i];
      norm += values[i] * values[i];
    }
    norm = Math.sqrt(norm) || 1;
    for (let i = 0; i < vec.length; i++) vec[i] /= norm;

    if (embeddingCache.size >= MAX_EMBED_CACHE) {
      const oldest = embeddingCache.keys().next().value;
      if (oldest !== undefined) embeddingCache.delete(oldest);
    }
    embeddingCache.set(cacheKey, vec);
    return vec;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
      embedCooldownUntil = Date.now() + 45 * 1000;
    }
    return null;
  }
}
