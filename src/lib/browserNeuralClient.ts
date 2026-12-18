import type {
  BrowserModelId,
  NeuralAuditSnapshot,
  NeuralEngineScore,
  NeuralParagraphScore,
  RewriteDepth,
} from '../shared/types';
import { HF_SLOPTOTAL_REPO, HF_TMR_REPO } from './browserNeuralConfig';

export interface ModelLoadProgressEvent {
  modelId: BrowserModelId;
  progress: number;
  loadedMb?: number;
  totalMb?: number;
  file?: string;
}

export interface HumanizeProgressEvent {
  chunkIndex: number;
  totalChunks: number;
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (err: WorkerCallError) => void;
  onHumanizeProgress?: (ev: HumanizeProgressEvent) => void;
}

interface WorkerCallError extends Error {
  attemptedBackend?: 'webgpu' | 'wasm';
  wasCrash?: boolean;
}

interface WorkerSlot {
  modelId: BrowserModelId;
  worker: Worker;
  loaded: boolean;
  backend?: 'webgpu' | 'wasm';
  terminated: boolean;
  pending: Map<number, PendingRequest>;
}

interface SingleDetectResult {
  aiPct: number;
  latencyMs: number;
  paragraphs: NeuralParagraphScore[];
}

const workers = new Map<BrowserModelId, WorkerSlot>();
let nextRequestId = 1;
const progressListeners = new Set<(ev: ModelLoadProgressEvent) => void>();
const evictedListeners = new Set<(modelId: BrowserModelId, reason: string) => void>();

function makeError(
  message: string,
  extra?: { attemptedBackend?: 'webgpu' | 'wasm'; wasCrash?: boolean }
): WorkerCallError {
  const err = new Error(message) as WorkerCallError;
  if (extra?.attemptedBackend) err.attemptedBackend = extra.attemptedBackend;
  if (extra?.wasCrash) err.wasCrash = extra.wasCrash;
  return err;
}

function isFatalWasmError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('memory access out of bounds') ||
    lower.includes('unaligned') ||
    lower.includes('out of memory') ||
    lower.includes('allocation failed') ||
    lower.includes('failed to allocate') ||
    lower.includes('runtimeerror') ||
    lower.includes('aborted') ||
    lower.includes('unreachable') ||
    lower.includes('worker crashed') ||
    lower.includes('device is lost')
  );
}

function isNetworkError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('model download failed') ||
    lower.includes('incomplete download') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('http 429') ||
    lower.includes('http 404')
  );
}

function verdictFor(score: number): 'clean' | 'mixed' | 'ai' {
  if (score < 30) return 'clean';
  if (score < 55) return 'mixed';
  return 'ai';
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function terminateSlot(slot: WorkerSlot, reason: string, notifyEviction: boolean): void {
  if (slot.terminated) return;
  const wasLoaded = slot.loaded;
  slot.terminated = true;
  slot.loaded = false;
  if (workers.get(slot.modelId) === slot) {
    workers.delete(slot.modelId);
  }
  try {
    slot.worker.terminate();
  } catch {
    // Ignore terminate errors
  }
  for (const req of slot.pending.values()) {
    req.reject(makeError(reason, { wasCrash: true }));
  }
  slot.pending.clear();
  if (notifyEviction && wasLoaded) {
    for (const cb of evictedListeners) cb(slot.modelId, reason);
  }
}

export function terminateModelWorker(modelId: BrowserModelId): void {
  const slot = workers.get(modelId);
  if (!slot) return;
  terminateSlot(slot, 'Model worker terminated.', false);
}

function spawnWorker(modelId: BrowserModelId): WorkerSlot {
  if (typeof Worker === 'undefined') {
    throw new Error('Web Workers are not supported in this browser.');
  }
  terminateModelWorker(modelId);

  const instance = new Worker(new URL('./browserNeuralWorker.ts', import.meta.url), {
    type: 'module',
  });

  const slot: WorkerSlot = {
    modelId,
    worker: instance,
    loaded: false,
    terminated: false,
    pending: new Map<number, PendingRequest>(),
  };

  instance.addEventListener('message', (ev: MessageEvent) => {
    if (slot.terminated) return;
    const data = ev.data as {
      type?: string;
      id?: number;
      requestId?: number;
      modelId?: BrowserModelId;
      progress?: number;
      loadedMb?: number;
      totalMb?: number;
      file?: string;
      chunkIndex?: number;
      totalChunks?: number;
      result?: unknown;
      error?: string;
      attemptedBackend?: 'webgpu' | 'wasm';
    };
    if (!data?.type) return;

    if (data.type === 'progress' && data.modelId) {
      const event: ModelLoadProgressEvent = {
        modelId: data.modelId,
        progress: Number(data.progress) || 0,
        loadedMb: data.loadedMb,
        totalMb: data.totalMb,
        file: data.file,
      };
      for (const cb of progressListeners) cb(event);
      return;
    }

    if (data.type === 'humanize-progress' && typeof data.requestId === 'number') {
      const req = slot.pending.get(data.requestId);
      req?.onHumanizeProgress?.({
        chunkIndex: Number(data.chunkIndex) || 1,
        totalChunks: Number(data.totalChunks) || 1,
      });
      return;
    }

    if (typeof data.id === 'number') {
      const req = slot.pending.get(data.id);
      if (!req) return;
      slot.pending.delete(data.id);
      if (data.type === 'result') {
        req.resolve(data.result);
      } else {
        req.reject(
          makeError(data.error || 'Browser model worker failed.', {
            attemptedBackend: data.attemptedBackend,
          })
        );
      }
    }
  });

  instance.addEventListener('error', (ev) => {
    const msg = ev.message || 'Browser neural worker crashed.';
    terminateSlot(slot, msg, true);
  });

  instance.addEventListener('messageerror', () => {
    terminateSlot(slot, 'Browser neural worker crashed.', true);
  });

  workers.set(modelId, slot);
  return slot;
}

function callSlot<T>(
  slot: WorkerSlot,
  type: string,
  payload?: Record<string, unknown>,
  onHumanizeProgress?: (ev: HumanizeProgressEvent) => void
): Promise<T> {
  if (slot.terminated) {
    return Promise.reject(makeError('Browser neural worker crashed.', { wasCrash: true }));
  }
  const id = nextRequestId++;
  return new Promise<T>((resolve, reject) => {
    slot.pending.set(id, {
      resolve: (v) => resolve(v as T),
      reject,
      onHumanizeProgress,
    });
    slot.worker.postMessage({ id, type, payload });
  });
}

async function runLoadAttempt(
  modelId: BrowserModelId,
  forceWasm: boolean
): Promise<{ backend: 'webgpu' | 'wasm' }> {
  const slot = spawnWorker(modelId);
  try {
    const res = await callSlot<{ backend: 'webgpu' | 'wasm' }>(slot, 'load', {
      modelId,
      forceWasm,
    });
    if (slot.terminated) {
      throw makeError('Model worker terminated.', { wasCrash: true });
    }
    slot.loaded = true;
    slot.backend = res.backend;
    return res;
  } catch (err) {
    // Always terminate a worker whose load failed so a poisoned WASM heap or rejected init chain cannot survive.
    terminateSlot(slot, err instanceof Error ? err.message : String(err), false);
    throw err;
  }
}

export function subscribeModelProgress(cb: (ev: ModelLoadProgressEvent) => void): () => void {
  progressListeners.add(cb);
  return () => {
    progressListeners.delete(cb);
  };
}

export function subscribeWorkerEvicted(
  cb: (modelId: BrowserModelId, reason: string) => void
): () => void {
  evictedListeners.add(cb);
  return () => {
    evictedListeners.delete(cb);
  };
}

export function isModelWorkerLoaded(modelId: BrowserModelId): boolean {
  const slot = workers.get(modelId);
  return Boolean(slot && slot.loaded && !slot.terminated);
}

export async function loadBrowserModel(
  modelId: BrowserModelId
): Promise<{ backend: 'webgpu' | 'wasm' }> {
  const existing = workers.get(modelId);
  if (existing && existing.loaded && !existing.terminated && existing.backend) {
    return { backend: existing.backend };
  }

  try {
    return await runLoadAttempt(modelId, false);
  } catch (err) {
    const callErr = err as WorkerCallError;
    const message = callErr?.message || String(err);
    const shouldRetryHipOnWasm =
      modelId === 'hip-en' &&
      !isNetworkError(message) &&
      (callErr?.attemptedBackend === 'webgpu' || Boolean(callErr?.wasCrash));

    if (shouldRetryHipOnWasm) {
      await delay(80);
      return await runLoadAttempt('hip-en', true);
    }
    throw err;
  }
}

export async function unloadBrowserModel(modelId: BrowserModelId): Promise<void> {
  // Terminating the dedicated worker is the only reliable way to release grown WebAssembly.Memory back to the OS.
  terminateModelWorker(modelId);
}

async function runSingleDetector(
  modelId: 'sloptotal' | 'tmr',
  text: string,
  includeParagraphs: boolean
): Promise<SingleDetectResult> {
  const slot = workers.get(modelId);
  if (!slot || !slot.loaded || slot.terminated) {
    throw makeError(`${modelId.toUpperCase()}_NOT_LOADED`);
  }
  try {
    return await callSlot<SingleDetectResult>(slot, 'detect', {
      modelId,
      text,
      includeParagraphs,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (isFatalWasmError(message)) {
      terminateSlot(slot, message, true);
    }
    throw err;
  }
}

export async function detectWithBrowserModels(params: {
  text: string;
  lang: 'tr' | 'en';
  includeParagraphs?: boolean;
}): Promise<NeuralAuditSnapshot> {
  const t0 = performance.now();
  const hasSlop = isModelWorkerLoaded('sloptotal');
  const hasTmr = params.lang === 'en' && isModelWorkerLoaded('tmr');

  if (!hasSlop && !hasTmr) {
    throw new Error(params.lang === 'tr' ? 'NO_TR_DETECTOR_LOADED' : 'NO_DETECTOR_LOADED');
  }

  const includeParagraphs = params.includeParagraphs ?? true;
  const engines: NeuralEngineScore[] = [];
  let paragraphs: NeuralParagraphScore[] = [];

  if (hasSlop) {
    const r = await runSingleDetector('sloptotal', params.text, includeParagraphs);
    engines.push({
      id: HF_SLOPTOTAL_REPO,
      label: 'SlopTotal mmBERT',
      aiPct: Math.round(r.aiPct),
      weight: params.lang === 'en' ? 0.65 : 1.0,
      latencyMs: r.latencyMs,
    });
    if (includeParagraphs) paragraphs = r.paragraphs;
  }

  if (hasTmr) {
    const r = await runSingleDetector('tmr', params.text, includeParagraphs && !hasSlop);
    engines.push({
      id: HF_TMR_REPO,
      label: 'TMR RoBERTa',
      aiPct: Math.round(r.aiPct),
      weight: 0.35,
      latencyMs: r.latencyMs,
    });
    if (includeParagraphs && !hasSlop) paragraphs = r.paragraphs;
  }

  const totalW = engines.reduce((acc, e) => acc + e.weight, 0) || 1;
  const ensemble = Math.max(
    0,
    Math.min(100, Math.round(engines.reduce((acc, e) => acc + e.aiPct * (e.weight / totalW), 0)))
  );
  for (const e of engines) {
    e.weight = Math.round((e.weight / totalW) * 100) / 100;
  }

  return {
    aiPct: ensemble,
    verdict: verdictFor(ensemble),
    engines,
    paragraphs,
    totalLatencyMs: Math.round((performance.now() - t0) * 10) / 10,
    runtime: 'browser',
  };
}

export async function humanizeWithBrowserModel(
  params: {
    text: string;
    lang: 'tr' | 'en';
    depth: RewriteDepth;
    seed?: number;
  },
  onProgress?: (ev: HumanizeProgressEvent) => void
): Promise<{ text: string; model: string; chunksProcessed: number; latencyMs: number }> {
  const modelId: BrowserModelId = params.lang === 'tr' ? 'ekrem-tr' : 'hip-en';
  const slot = workers.get(modelId);
  if (!slot || !slot.loaded || slot.terminated) {
    throw new Error(params.lang === 'tr' ? 'EKREM_TR_NOT_LOADED' : 'HIP_EN_NOT_LOADED');
  }
  try {
    return await callSlot(
      slot,
      'humanize',
      {
        text: params.text,
        lang: params.lang,
        depth: params.depth,
        seed: params.seed,
      },
      onProgress
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (isFatalWasmError(message)) {
      terminateSlot(slot, message, true);
    }
    throw err;
  }
}
