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

function isTransientOverloadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.toLowerCase().includes('high demand') ||
    msg.toLowerCase().includes('overloaded') ||
    msg.toLowerCase().includes('try again later')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

  // Attempt 1 & 2 on primary model (gemini-4-hydrogen) with backoff on 503 demand spikes
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await ai.interactions.create(buildPayload('gemini-4-hydrogen') as never);
    } catch (err) {
      if (!isTransientOverloadError(err)) {
        throw err;
      }
      if (attempt === 0) {
        await sleep(1200);
      }
    }
  }

  // Fallback to free-tier compatible gemini-3.5-flash-lite if gemini-4-hydrogen is experiencing a spike
  try {
    return await ai.interactions.create(buildPayload('gemini-3.5-flash-lite') as never);
  } catch (fallbackErr) {
    if (isTransientOverloadError(fallbackErr)) {
      await sleep(1500);
      return await ai.interactions.create(buildPayload('gemini-3.5-flash-lite') as never);
    }
    throw fallbackErr;
  }
}
