import type { BrowserModelId, NeuralAuditSnapshot, RewriteDepth } from '../shared/types';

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
  reject: (err: Error) => void;
  onHumanizeProgress?: (ev: HumanizeProgressEvent) => void;
}

let worker: Worker | null = null;
let nextRequestId = 1;
const pending = new Map<number, PendingRequest>();
const progressListeners = new Set<(ev: ModelLoadProgressEvent) => void>();

function ensureWorker(): Worker {
  if (worker) return worker;
  if (typeof Worker === 'undefined') {
    throw new Error('Web Workers are not supported in this browser.');
  }
  const instance = new Worker(new URL('./browserNeuralWorker.ts', import.meta.url), {
    type: 'module',
  });
  instance.addEventListener('message', (ev: MessageEvent) => {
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
      const req = pending.get(data.requestId);
      req?.onHumanizeProgress?.({
        chunkIndex: Number(data.chunkIndex) || 1,
        totalChunks: Number(data.totalChunks) || 1,
      });
      return;
    }

    if (typeof data.id === 'number') {
      const req = pending.get(data.id);
      if (!req) return;
      pending.delete(data.id);
      if (data.type === 'result') {
        req.resolve(data.result);
      } else {
        req.reject(new Error(data.error || 'Browser model worker failed.'));
      }
    }
  });

  instance.addEventListener('error', (ev) => {
    const msg = ev.message || 'Browser neural worker crashed.';
    for (const req of pending.values()) {
      req.reject(new Error(msg));
    }
    pending.clear();
    worker = null;
  });

  worker = instance;
  return instance;
}

function callWorker<T>(
  type: string,
  payload?: Record<string, unknown>,
  onHumanizeProgress?: (ev: HumanizeProgressEvent) => void
): Promise<T> {
  const instance = ensureWorker();
  const id = nextRequestId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, {
      resolve: (v) => resolve(v as T),
      reject,
      onHumanizeProgress,
    });
    instance.postMessage({ id, type, payload });
  });
}

export function subscribeModelProgress(cb: (ev: ModelLoadProgressEvent) => void): () => void {
  progressListeners.add(cb);
  return () => {
    progressListeners.delete(cb);
  };
}

export function loadBrowserModel(
  modelId: BrowserModelId
): Promise<{ backend: 'webgpu' | 'wasm' }> {
  return callWorker<{ backend: 'webgpu' | 'wasm' }>('load', { modelId });
}

export function unloadBrowserModel(modelId: BrowserModelId): Promise<void> {
  if (!worker) return Promise.resolve();
  return callWorker<void>('unload', { modelId });
}

export function detectWithBrowserModels(params: {
  text: string;
  lang: 'tr' | 'en';
  includeParagraphs?: boolean;
}): Promise<NeuralAuditSnapshot> {
  return callWorker<NeuralAuditSnapshot>('detect', {
    text: params.text,
    lang: params.lang,
    includeParagraphs: params.includeParagraphs ?? true,
  });
}

export function humanizeWithBrowserModel(
  params: {
    text: string;
    lang: 'tr' | 'en';
    depth: RewriteDepth;
    seed?: number;
  },
  onProgress?: (ev: HumanizeProgressEvent) => void
): Promise<{ text: string; model: string; chunksProcessed: number; latencyMs: number }> {
  return callWorker(
    'humanize',
    {
      text: params.text,
      lang: params.lang,
      depth: params.depth,
      seed: params.seed,
    },
    onProgress
  );
}
