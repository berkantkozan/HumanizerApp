import type {
  NeuralAuditSnapshot,
  NeuralEngineCapabilities,
  RewriteDepth,
  WritingRegister,
} from '../src/shared/types.ts';

function resolveSpaceUrl(): string | null {
  const raw = process.env.HF_SPACE_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = process.env.HF_SPACE_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export function isNeuralEngineConfigured(): boolean {
  return resolveSpaceUrl() !== null;
}

let cachedStatus: { value: NeuralEngineCapabilities; expiresAt: number } | null = null;
let lastWarmPingAt = 0;

function triggerBackgroundWake(baseUrl: string): void {
  const now = Date.now();
  if (now - lastWarmPingAt < 25_000) return;
  lastWarmPingAt = now;
  const headers: Record<string, string> = {};
  const token = process.env.HF_SPACE_TOKEN?.trim();
  if (token) headers.Authorization = `Bearer ${token}`;
  fetch(`${baseUrl}/health`, {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(45_000),
  }).catch(() => {});
}

export async function getNeuralEngineStatus(opts?: {
  force?: boolean;
  timeoutMs?: number;
}): Promise<NeuralEngineCapabilities> {
  const baseUrl = resolveSpaceUrl();
  if (!baseUrl) {
    return {
      configured: false,
      available: false,
      detectorsLoaded: [],
      detectorsEnabled: [],
      humanizersEnabled: [],
      humanizersLoaded: [],
    };
  }

  const now = Date.now();
  if (!opts?.force && cachedStatus && now < cachedStatus.expiresAt) {
    return cachedStatus.value;
  }

  const timeoutMs = opts?.timeoutMs ?? 2000;
  try {
    const headers: Record<string, string> = {};
    const token = process.env.HF_SPACE_TOKEN?.trim();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}/health`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      status?: string;
      warmingUp?: boolean;
      detectorsLoaded?: string[];
      detectorsEnabled?: string[];
      humanizersEnabled?: string[];
      humanizersLoaded?: string[];
    };
    const value: NeuralEngineCapabilities = {
      configured: true,
      available: data.status === 'ok',
      warmingUp: Boolean(data.warmingUp),
      detectorsLoaded: Array.isArray(data.detectorsLoaded) ? data.detectorsLoaded : [],
      detectorsEnabled: Array.isArray(data.detectorsEnabled) ? data.detectorsEnabled : [],
      humanizersEnabled: Array.isArray(data.humanizersEnabled) ? data.humanizersEnabled : [],
      humanizersLoaded: Array.isArray(data.humanizersLoaded) ? data.humanizersLoaded : [],
    };
    cachedStatus = { value, expiresAt: now + (value.warmingUp ? 8_000 : 30_000) };
    return value;
  } catch {
    // Space may be asleep on HF free tier; poke it asynchronously without blocking /api/health
    triggerBackgroundWake(baseUrl);
    const value: NeuralEngineCapabilities = {
      configured: true,
      available: false,
      warmingUp: true,
      detectorsLoaded: [],
      detectorsEnabled: [],
      humanizersEnabled: [],
      humanizersLoaded: [],
    };
    cachedStatus = { value, expiresAt: now + 8_000 };
    return value;
  }
}

const detectCache = new Map<string, NeuralAuditSnapshot>();
const MAX_DETECT_CACHE = 80;

function makeDetectCacheKey(text: string, lang: 'tr' | 'en', includeParagraphs: boolean, fastOnly: boolean): string {
  const t = text.trim();
  const mid = Math.floor(t.length / 2);
  return `${lang}:${includeParagraphs ? 1 : 0}:${fastOnly ? 1 : 0}:${t.length}:${t.slice(0, 120)}:${t.slice(mid, mid + 80)}:${t.slice(-120)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function detectWithNeuralEngine(params: {
  text: string;
  lang: 'tr' | 'en';
  includeParagraphs?: boolean;
  fastOnly?: boolean;
  timeoutMs?: number;
}): Promise<NeuralAuditSnapshot | null> {
  const baseUrl = resolveSpaceUrl();
  if (!baseUrl) return null;

  const trimmed = params.text.trim();
  if (!trimmed) return null;

  const includeParagraphs = params.includeParagraphs ?? true;
  const fastOnly = params.fastOnly ?? false;
  const key = makeDetectCacheKey(trimmed, params.lang, includeParagraphs, fastOnly);
  const cached = detectCache.get(key);
  if (cached) return cached;

  const totalBudgetMs = params.timeoutMs ?? 45_000;
  const deadline = Date.now() + totalBudgetMs;

  for (let attempt = 0; attempt < 2; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining < 2500) break;
    try {
      const res = await fetch(`${baseUrl}/detect`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          text: trimmed.slice(0, 45000),
          lang: params.lang,
          include_paragraphs: includeParagraphs,
          fast_only: fastOnly,
        }),
        signal: AbortSignal.timeout(remaining),
      });

      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt === 0) {
        await sleep(3000);
        continue;
      }
      if (!res.ok) {
        console.warn(`[neuralClient] /detect returned HTTP ${res.status}`);
        return null;
      }
      const data = (await res.json()) as NeuralAuditSnapshot;
      if (typeof data.aiPct !== 'number' || !Array.isArray(data.engines)) {
        return null;
      }
      const normalized: NeuralAuditSnapshot = {
        aiPct: Math.max(0, Math.min(100, Math.round(data.aiPct))),
        verdict: data.verdict === 'clean' || data.verdict === 'mixed' || data.verdict === 'ai'
          ? data.verdict
          : data.aiPct < 30
            ? 'clean'
            : data.aiPct < 55
              ? 'mixed'
              : 'ai',
        engines: data.engines.map((e) => ({
          id: String(e.id || ''),
          label: String(e.label || e.id || 'Detector'),
          aiPct: Math.max(0, Math.min(100, Math.round(Number(e.aiPct) || 0))),
          weight: Number(e.weight) || 0,
          latencyMs: Number(e.latencyMs) || 0,
        })),
        paragraphs: Array.isArray(data.paragraphs)
          ? data.paragraphs.map((p) => ({
              index: Number(p.index) || 0,
              aiPct: Math.max(0, Math.min(100, Math.round(Number(p.aiPct) || 0))),
              verdict: p.verdict === 'clean' || p.verdict === 'mixed' || p.verdict === 'ai'
                ? p.verdict
                : p.aiPct < 30
                  ? 'clean'
                  : p.aiPct < 55
                    ? 'mixed'
                    : 'ai',
            }))
          : undefined,
        totalLatencyMs: Number(data.totalLatencyMs) || 0,
      };

      if (detectCache.size >= MAX_DETECT_CACHE) {
        const oldest = detectCache.keys().next().value;
        if (oldest !== undefined) detectCache.delete(oldest);
      }
      detectCache.set(key, normalized);
      return normalized;
    } catch (err) {
      if (attempt === 0 && deadline - Date.now() > 8000) {
        await sleep(2500);
        continue;
      }
      console.warn('[neuralClient] /detect unavailable:', err instanceof Error ? err.message : err);
      return null;
    }
  }

  return null;
}

export async function humanizeWithOpenModel(params: {
  text: string;
  lang: 'tr' | 'en';
  register: WritingRegister;
  depth: RewriteDepth;
  seed?: number;
  timeoutMs?: number;
}): Promise<{ text: string; model: string; chunksProcessed: number; latencyMs: number }> {
  const baseUrl = resolveSpaceUrl();
  if (!baseUrl) {
    throw new Error('HF_SPACE_NOT_CONFIGURED');
  }

  const trimmed = params.text.trim();
  if (trimmed.length > 12000) {
    throw new Error('HF_SPACE_TEXT_TOO_LONG');
  }

  const res = await fetch(`${baseUrl}/humanize`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      text: trimmed,
      lang: params.lang,
      register: params.register,
      depth: params.depth,
      seed: params.seed,
    }),
    signal: AbortSignal.timeout(params.timeoutMs ?? 150_000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`HF_SPACE_HTTP_${res.status}: ${body.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    text?: string;
    model?: string;
    chunksProcessed?: number;
    latencyMs?: number;
  };
  if (!data.text || !data.text.trim()) {
    throw new Error('HF_SPACE_EMPTY_RESPONSE');
  }

  return {
    text: data.text.trim(),
    model: data.model || (params.lang === 'tr' ? 'ekremcet/humanizer-tr' : 'authormist-originality'),
    chunksProcessed: Number(data.chunksProcessed) || 1,
    latencyMs: Number(data.latencyMs) || 0,
  };
}
