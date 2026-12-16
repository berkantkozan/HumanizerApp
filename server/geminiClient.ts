import { GoogleGenAI } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;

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
    if (model === 'gemini-4-hydrogen' && params.thinking_level) {
      payload.generation_config = { thinking_level: params.thinking_level };
    }
    return payload;
  };

  // Try gemini-4-hydrogen once with a 22s timeout; if overloaded or slow, switch straight to gemini-3.5-flash-lite
  try {
    return await withTimeout(
      ai.interactions.create(buildPayload('gemini-4-hydrogen') as never),
      22000
    );
  } catch (err) {
    if (!isTransientOrTimeoutError(err)) {
      throw err;
    }
  }

  // Fast fallback to free-tier compatible gemini-3.5-flash-lite with a 25s timeout
  return await withTimeout(
    ai.interactions.create(buildPayload('gemini-3.5-flash-lite') as never),
    25000
  );
}
