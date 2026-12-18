import {
  AutoModelForCausalLM,
  AutoTokenizer,
  env as tfEnv,
  pipeline,
} from '@huggingface/transformers';
import * as ort from 'onnxruntime-web/webgpu';
import type {
  BrowserModelId,
  NeuralParagraphScore,
  RewriteDepth,
} from '../shared/types';
import {
  HF_EKREM_TR_REPO,
  HF_HIP_EN_REPO,
  HF_SLOPTOTAL_REPO,
  HF_TMR_REPO,
  KALEM_ONNX_CACHE_NAME,
} from './browserNeuralConfig';

interface WorkerScope {
  postMessage: (msg: unknown) => void;
  addEventListener: (type: 'message', listener: (ev: MessageEvent) => void) => void;
  crossOriginIsolated?: boolean;
}

const workerSelf = self as unknown as WorkerScope;

const DEFAULT_ORT_VERSION = '1.31.0-dev.20260914-8d85527a0';
const LOW_MEM_SESSION_OPTIONS = {
  enableCpuMemArena: false,
  enableMemPattern: false,
  graphOptimizationLevel: 'basic' as const,
};

tfEnv.allowLocalModels = false;
tfEnv.useBrowserCache = typeof caches !== 'undefined';

let configuredWasmMode: 'plain' | 'asyncify' | null = null;
let hostedModelId: BrowserModelId | null = null;

/**
 * Each Web Worker instance hosts at most one model. Configure ORT WASM paths
 * before the first session initializes so CPU-only models use the smaller
 * plain SIMD binary (no Asyncify stack instrumentation) and always run
 * single-threaded to avoid SharedArrayBuffer/pthread atomic traps.
 */
function configureOrtRuntime(useAsyncify: boolean): void {
  const mode = useAsyncify ? 'asyncify' : 'plain';
  if (configuredWasmMode === mode) return;
  configuredWasmMode = mode;

  const tfOnnx = (
    tfEnv.backends as {
      onnx?: {
        versions?: { web?: string };
        wasm?: {
          numThreads?: number;
          proxy?: boolean;
          wasmPaths?: unknown;
          wasmBinary?: unknown;
        };
      };
    } | undefined
  )?.onnx;

  const ver =
    (ort.env.versions as { web?: string } | undefined)?.web ||
    tfOnnx?.versions?.web ||
    DEFAULT_ORT_VERSION;
  const prefix = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ver}/dist/`;
  const suffix = useAsyncify ? '.asyncify' : '';
  const wasmPaths = {
    mjs: `${prefix}ort-wasm-simd-threaded${suffix}.mjs`,
    wasm: `${prefix}ort-wasm-simd-threaded${suffix}.wasm`,
  };

  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmPaths = wasmPaths;
  ort.env.wasm.wasmBinary = undefined;

  if (tfOnnx?.wasm) {
    tfOnnx.wasm.numThreads = 1;
    tfOnnx.wasm.proxy = false;
    tfOnnx.wasm.wasmPaths = { ...wasmPaths };
    tfOnnx.wasm.wasmBinary = undefined;
  }
}

function yieldMacrotask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

const EKREM_TR_SYSTEM_PROMPT =
  'Sen Türkçe metinleri doğallaştıran deneyimli bir editörsün. Verilen metindeki tüm olguları, ' +
  'sayıları, tarihleri, özel adları ve olumsuzlukları %100 eksiksiz koruyarak; yapay zekâ ' +
  'kalıplarını, markdown başlık/kalın vurgu/madde listesi/uzun tire biçimlendirmesini ve klişe ' +
  'geçişleri kaldırıp metni gerçek bir insanın yazdığı doğal, düzgün ve akıcı Türkçeyle yeniden ' +
  'yaz. Yeni bilgi ekleme, anlamı değiştirme, açıklama yapma; yalnızca yeniden yazılmış metni döndür.';

interface SlopCalibration {
  max_tokens?: number;
  band_knots?: Array<[number, number]>;
}

interface SlopLoaded {
  tokenizer: Awaited<ReturnType<typeof AutoTokenizer.from_pretrained>>;
  session: ort.InferenceSession;
  inputNames: Set<string>;
  maxTokens: number;
  knotX: number[];
  knotY: number[];
}

interface HipLoaded {
  tokenizer: Awaited<ReturnType<typeof AutoTokenizer.from_pretrained>>;
  session: ort.InferenceSession;
  pastNames: string[];
  hasPositionIds: boolean;
  hasAttentionMask: boolean;
  backend: 'webgpu' | 'wasm';
  eosId: number;
}

interface EkremLoaded {
  tokenizer: Awaited<ReturnType<typeof AutoTokenizer.from_pretrained>>;
  model: Awaited<ReturnType<typeof AutoModelForCausalLM.from_pretrained>>;
}

type TextClassPipe = (
  text: string,
  options?: { top_k?: number | null; truncation?: boolean }
) => Promise<Array<{ label: string; score: number }>>;

let slopState: SlopLoaded | null = null;
let tmrPipe: TextClassPipe | null = null;
let hipState: HipLoaded | null = null;
let ekremState: EkremLoaded | null = null;

const inFlightLoads = new Map<BrowserModelId, Promise<{ backend: 'webgpu' | 'wasm' }>>();

function postProgress(
  modelId: BrowserModelId,
  progress: number,
  extra?: { loadedMb?: number; totalMb?: number; file?: string }
): void {
  workerSelf.postMessage({
    type: 'progress',
    modelId,
    progress: Math.max(0, Math.min(100, Math.round(progress))),
    ...extra,
  });
}

function postHumanizeProgress(requestId: number, chunkIndex: number, totalChunks: number): void {
  workerSelf.postMessage({
    type: 'humanize-progress',
    requestId,
    chunkIndex,
    totalChunks,
  });
}

type TokenIdBuffer = BigInt64Array | Int32Array | number[];

function toBigIntIds(data: TokenIdBuffer): bigint[] {
  const out: bigint[] = new Array(data.length);
  for (let i = 0; i < data.length; i++) {
    out[i] = BigInt(data[i]);
  }
  return out;
}

function toNumberIds(data: TokenIdBuffer): number[] {
  const out: number[] = new Array(data.length);
  for (let i = 0; i < data.length; i++) {
    out[i] = Number(data[i]);
  }
  return out;
}

async function hasWebGpuAdapter(): Promise<boolean> {
  try {
    const nav = navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown | null> } };
    if (!nav.gpu) return false;
    return Boolean(await nav.gpu.requestAdapter());
  } catch {
    return false;
  }
}

async function fetchCachedBytes(
  url: string,
  expectedBytes: number,
  onProgress: (ratio: number, loadedBytes: number, totalBytes: number) => void
): Promise<Uint8Array> {
  const minValidBytes = expectedBytes > 4 * 1024 * 1024 ? 1024 * 1024 : 1;

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(KALEM_ONNX_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached && cached.ok) {
        onProgress(0.95, expectedBytes, expectedBytes);
        const buf = await cached.arrayBuffer();
        if (buf.byteLength >= minValidBytes) {
          const bytes = new Uint8Array(buf);
          onProgress(1, bytes.byteLength, bytes.byteLength);
          return bytes;
        }
        // Discard truncated/corrupt cache entry before re-fetching
        await cache.delete(url).catch(() => {});
      }
    } catch {
      // Fall through to network fetch
    }
  }

  const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (!res.ok) {
    throw new Error(`Model download failed (HTTP ${res.status}).`);
  }

  const headerLen = Number(res.headers.get('content-length') || 0);
  const totalBytes = headerLen > 0 ? headerLen : expectedBytes;

  let blob: Blob | null = null;
  if (res.body) {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    let lastEmit = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        const now = performance.now();
        if (now - lastEmit > 140) {
          lastEmit = now;
          onProgress(totalBytes > 0 ? Math.min(0.99, loaded / totalBytes) : 0.5, loaded, totalBytes);
        }
      }
    }
    if (headerLen > 0 && loaded < headerLen) {
      chunks.length = 0;
      throw new Error('Incomplete download.');
    }
    blob = new Blob(chunks as BlobPart[], { type: 'application/octet-stream' });
    chunks.length = 0;
  } else {
    blob = await res.blob();
  }

  const finalSize = blob.size;
  if (finalSize < minValidBytes) {
    blob = null;
    throw new Error('Incomplete download.');
  }
  onProgress(1, finalSize, finalSize);

  let storedInCache = false;
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(KALEM_ONNX_CACHE_NAME);
      await cache.put(
        url,
        new Response(blob, {
          status: 200,
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Length': String(finalSize),
          },
        })
      );
      storedInCache = true;
    } catch {
      // Cache quota or private browsing; fall back to reading directly from blob
    }
  }

  if (storedInCache) {
    // Drop the in-memory Blob before allocating the contiguous ArrayBuffer from disk cache
    blob = null;
    await yieldMacrotask();
    try {
      const cache = await caches.open(KALEM_ONNX_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached && cached.ok) {
        const bytes = new Uint8Array(await cached.arrayBuffer());
        if (bytes.byteLength >= minValidBytes) {
          return bytes;
        }
      }
    } catch {
      // Fall through to re-fetch only if cache read unexpectedly failed
    }
    const retryRes = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!retryRes.ok) {
      throw new Error(`Model download failed (HTTP ${retryRes.status}).`);
    }
    return new Uint8Array(await retryRes.arrayBuffer());
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  blob = null;
  return bytes;
}

function tagBackendError(err: unknown, backend: 'webgpu' | 'wasm'): Error {
  const wrapped = err instanceof Error ? err : new Error(String(err));
  (wrapped as Error & { attemptedBackend?: 'webgpu' | 'wasm' }).attemptedBackend = backend;
  return wrapped;
}

async function loadModelInternal(
  modelId: BrowserModelId,
  forceWasm: boolean
): Promise<{ backend: 'webgpu' | 'wasm' }> {
  if (hostedModelId && hostedModelId !== modelId) {
    throw new Error('WORKER_MODEL_MISMATCH');
  }
  hostedModelId = modelId;

  if (modelId === 'sloptotal') {
    if (slopState) return { backend: 'wasm' };
    configureOrtRuntime(false);
    postProgress('sloptotal', 1, { file: 'calibration.json' });
    const calUrl = `https://huggingface.co/${HF_SLOPTOTAL_REPO}/resolve/main/calibration.json`;
    let cal: SlopCalibration = {};
    try {
      const calRes = await fetch(calUrl, { mode: 'cors', credentials: 'omit' });
      if (calRes.ok) cal = (await calRes.json()) as SlopCalibration;
    } catch {
      // Offline or transient error: fall back to embedded calibrated band_knots below
    }
    const knots = cal.band_knots ?? [
      [-4.3047, 0],
      [0.6953, 30],
      [0.9805, 45],
      [1.2109, 55],
      [1.6102, 80],
      [5.6102, 100],
    ];

    const tokenizer = await AutoTokenizer.from_pretrained(HF_SLOPTOTAL_REPO, {
      progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
        if (typeof info.progress === 'number') {
          postProgress('sloptotal', 2 + info.progress * 0.1, {
            file: info.file || 'tokenizer.json',
          });
        }
      },
    });

    const onnxUrl = `https://huggingface.co/${HF_SLOPTOTAL_REPO}/resolve/main/onnx/model_int8.onnx`;
    let modelBytes: Uint8Array | null = await fetchCachedBytes(
      onnxUrl,
      294 * 1024 * 1024,
      (ratio, loaded, total) => {
        postProgress('sloptotal', 12 + ratio * 84, {
          loadedMb: Math.round(loaded / 1048576),
          totalMb: Math.round(total / 1048576),
          file: 'model_int8.onnx',
        });
      }
    );

    postProgress('sloptotal', 97, { file: 'ONNX Runtime init' });
    await yieldMacrotask();
    let session: ort.InferenceSession;
    try {
      session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: ['wasm'],
        ...LOW_MEM_SESSION_OPTIONS,
      });
    } catch (err) {
      throw tagBackendError(err, 'wasm');
    } finally {
      modelBytes = null;
    }

    slopState = {
      tokenizer,
      session,
      inputNames: new Set(session.inputNames),
      maxTokens: Number(cal.max_tokens) || 2048,
      knotX: knots.map((k) => Number(k[0])),
      knotY: knots.map((k) => Number(k[1])),
    };
    postProgress('sloptotal', 100, { file: 'ready' });
    return { backend: 'wasm' };
  }

  if (modelId === 'tmr') {
    if (tmrPipe) return { backend: 'wasm' };
    configureOrtRuntime(false);
    postProgress('tmr', 2, { file: 'tokenizer' });
    try {
      const loaded = await pipeline('text-classification', HF_TMR_REPO, {
        dtype: 'int8',
        device: 'wasm',
        session_options: LOW_MEM_SESSION_OPTIONS,
        progress_callback: (info: {
          status?: string;
          progress?: number;
          loaded?: number;
          total?: number;
          file?: string;
        }) => {
          if (info.file?.endsWith('.onnx') && info.status === 'done') {
            postProgress('tmr', 98, { file: 'ONNX Runtime init' });
          } else if (info.file?.endsWith('.onnx') && typeof info.progress === 'number') {
            postProgress('tmr', 10 + info.progress * 0.87, {
              loadedMb: info.loaded ? Math.round(info.loaded / 1048576) : undefined,
              totalMb: info.total ? Math.round(info.total / 1048576) : undefined,
              file: info.file,
            });
          } else if (typeof info.progress === 'number') {
            postProgress('tmr', Math.min(10, info.progress * 0.1), { file: info.file });
          }
        },
      });
      tmrPipe = loaded as unknown as TextClassPipe;
    } catch (err) {
      throw tagBackendError(err, 'wasm');
    }
    postProgress('tmr', 100, { file: 'ready' });
    return { backend: 'wasm' };
  }

  if (modelId === 'hip-en') {
    if (hipState) return { backend: hipState.backend };
    const useWebGpu = !forceWasm && (await hasWebGpuAdapter());
    const backend: 'webgpu' | 'wasm' = useWebGpu ? 'webgpu' : 'wasm';
    configureOrtRuntime(useWebGpu);

    postProgress('hip-en', 2, { file: 'tokenizer.json' });
    const tokenizer = await AutoTokenizer.from_pretrained(HF_HIP_EN_REPO, {
      progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
        if (typeof info.progress === 'number') {
          postProgress('hip-en', 2 + info.progress * 0.06, {
            file: info.file || 'tokenizer.json',
          });
        }
      },
    });

    const onnxUrl = `https://huggingface.co/${HF_HIP_EN_REPO}/resolve/main/model.onnx`;
    let modelBytes: Uint8Array | null = await fetchCachedBytes(
      onnxUrl,
      360 * 1024 * 1024,
      (ratio, loaded, total) => {
        postProgress('hip-en', 8 + ratio * 88, {
          loadedMb: Math.round(loaded / 1048576),
          totalMb: Math.round(total / 1048576),
          file: 'model.onnx',
        });
      }
    );

    postProgress('hip-en', 97, {
      file: useWebGpu ? 'WebGPU init' : 'ONNX Runtime init',
    });
    await yieldMacrotask();
    let session: ort.InferenceSession;
    try {
      // Do not retry WASM inside this worker if WebGPU init fails; the client
      // terminates this worker and retries cleanly with forceWasm=true.
      session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: useWebGpu ? ['webgpu', 'wasm'] : ['wasm'],
        ...LOW_MEM_SESSION_OPTIONS,
      });
    } catch (err) {
      throw tagBackendError(err, backend);
    } finally {
      modelBytes = null;
    }

    hipState = {
      tokenizer,
      session,
      pastNames: session.inputNames.filter((n) => n.startsWith('past_key_values.')),
      hasPositionIds: session.inputNames.includes('position_ids'),
      hasAttentionMask: session.inputNames.includes('attention_mask'),
      backend,
      eosId: 151643,
    };
    postProgress('hip-en', 100, { file: 'ready' });
    return { backend };
  }

  // ekrem-tr
  if (ekremState) return { backend: 'webgpu' };
  const canWebGpu = await hasWebGpuAdapter();
  if (!canWebGpu) {
    throw new Error('WEBGPU_REQUIRED');
  }
  configureOrtRuntime(true);
  postProgress('ekrem-tr', 1, { file: 'tokenizer' });
  const tokenizer = await AutoTokenizer.from_pretrained(HF_EKREM_TR_REPO, {
    progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
      if (typeof info.progress === 'number') {
        postProgress('ekrem-tr', Math.min(4, info.progress * 0.04), { file: info.file });
      }
    },
  });
  let model: Awaited<ReturnType<typeof AutoModelForCausalLM.from_pretrained>>;
  try {
    model = await AutoModelForCausalLM.from_pretrained(HF_EKREM_TR_REPO, {
      dtype: 'q4f16',
      device: 'webgpu',
      session_options: LOW_MEM_SESSION_OPTIONS,
      progress_callback: (info: {
        status?: string;
        progress?: number;
        loaded?: number;
        total?: number;
        file?: string;
      }) => {
        if (info.file?.endsWith('.onnx') && info.status === 'done') {
          postProgress('ekrem-tr', 98, { file: 'WebGPU init' });
        } else if (info.file?.endsWith('.onnx') && typeof info.progress === 'number') {
          postProgress('ekrem-tr', 4 + info.progress * 0.93, {
            loadedMb: info.loaded ? Math.round(info.loaded / 1048576) : undefined,
            totalMb: info.total ? Math.round(info.total / 1048576) : undefined,
            file: 'model_q4f16.onnx',
          });
        }
      },
    });
  } catch (err) {
    throw tagBackendError(err, 'webgpu');
  }
  ekremState = { tokenizer, model };
  postProgress('ekrem-tr', 100, { file: 'ready' });
  return { backend: 'webgpu' };
}

function loadModel(
  modelId: BrowserModelId,
  forceWasm: boolean
): Promise<{ backend: 'webgpu' | 'wasm' }> {
  const existing = inFlightLoads.get(modelId);
  if (existing) return existing;
  const p = loadModelInternal(modelId, forceWasm).finally(() => {
    inFlightLoads.delete(modelId);
  });
  inFlightLoads.set(modelId, p);
  return p;
}

async function unloadModel(modelId: BrowserModelId): Promise<void> {
  if (modelId === 'sloptotal' && slopState) {
    await slopState.session.release().catch(() => {});
    slopState = null;
  } else if (modelId === 'tmr' && tmrPipe) {
    const disposable = tmrPipe as unknown as { dispose?: () => Promise<void> };
    await disposable.dispose?.().catch(() => {});
    tmrPipe = null;
  } else if (modelId === 'hip-en' && hipState) {
    await hipState.session.release().catch(() => {});
    hipState = null;
  } else if (modelId === 'ekrem-tr' && ekremState) {
    const disposable = ekremState.model as unknown as { dispose?: () => Promise<void> };
    await disposable.dispose?.().catch(() => {});
    ekremState = null;
  }
}

function normalizeForDetection(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\u200b\u200c\u200d\ufeff]/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitParagraphs(text: string): string[] {
  return text
    .trim()
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function splitIntoChunks(text: string, maxWords: number): string[][] {
  const out: string[][] = [];
  for (const para of splitParagraphs(text)) {
    const words = para.split(/\s+/);
    if (words.length <= maxWords) {
      out.push([para]);
      continue;
    }
    const sentences = para
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const chunks: string[] = [];
    let buf: string[] = [];
    let bufWords = 0;
    for (const sent of sentences) {
      const sw = sent.split(/\s+/).length;
      if (buf.length > 0 && bufWords + sw > maxWords) {
        chunks.push(buf.join(' '));
        buf = [sent];
        bufWords = sw;
      } else {
        buf.push(sent);
        bufWords += sw;
      }
    }
    if (buf.length > 0) chunks.push(buf.join(' '));
    out.push(chunks.length > 0 ? chunks : [para]);
  }
  return out;
}

function interpLinear(x: number, xs: number[], ys: number[]): number {
  if (xs.length === 0) return 50;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  for (let i = 1; i < xs.length; i++) {
    if (x <= xs[i]) {
      const t = (x - xs[i - 1]) / (xs[i] - xs[i - 1] || 1);
      return ys[i - 1] + t * (ys[i] - ys[i - 1]);
    }
  }
  return ys[ys.length - 1];
}

function verdictFor(score: number): 'clean' | 'mixed' | 'ai' {
  if (score < 30) return 'clean';
  if (score < 55) return 'mixed';
  return 'ai';
}

async function runSlopIds(state: SlopLoaded, ids: bigint[]): Promise<number> {
  const len = ids.length;
  const inputTensor = new ort.Tensor('int64', BigInt64Array.from(ids), [1, len]);
  const maskData = new BigInt64Array(len);
  maskData.fill(1n);
  const maskTensor = new ort.Tensor('int64', maskData, [1, len]);
  const feed: Record<string, ort.Tensor> = {
    input_ids: inputTensor,
    attention_mask: maskTensor,
  };
  let typeTensor: ort.Tensor | null = null;
  if (state.inputNames.has('token_type_ids')) {
    typeTensor = new ort.Tensor('int64', new BigInt64Array(len), [1, len]);
    feed.token_type_ids = typeTensor;
  }
  try {
    const outputs = await state.session.run(feed);
    const firstKey = Object.keys(outputs)[0];
    const outTensor = outputs[firstKey];
    const data = (await outTensor.getData()) as Float32Array;
    const logit = Number(data[0]);
    for (const t of Object.values(outputs)) t.dispose();
    return logit;
  } finally {
    inputTensor.dispose();
    maskTensor.dispose();
    typeTensor?.dispose();
  }
}

async function predictSlop(text: string): Promise<{ aiPct: number; latencyMs: number }> {
  const state = slopState!;
  const t0 = performance.now();
  const enc = state.tokenizer(text, { truncation: false }) as {
    input_ids: { data: BigInt64Array | Int32Array | number[] };
  };
  const raw = toBigIntIds(enc.input_ids.data);
  if (raw.length === 0) return { aiPct: 0, latencyMs: 0 };

  let meanLogit: number;
  if (raw.length <= state.maxTokens) {
    meanLogit = await runSlopIds(state, raw);
  } else {
    const win = Math.max(512, state.maxTokens - 2);
    const stride = Math.floor(win * 0.75);
    const cls = raw[0];
    const sep = raw[raw.length - 1];
    const body = raw.length > 2 ? raw.slice(1, -1) : raw;
    let sum = 0;
    let weightSum = 0;
    let count = 0;
    for (let start = 0; start < body.length; start += stride) {
      const chunk = body.slice(start, start + win);
      if (chunk.length < 24 && count > 0) break;
      const logit = await runSlopIds(state, [cls, ...chunk, sep]);
      sum += logit * chunk.length;
      weightSum += chunk.length;
      count++;
      if (count >= 4) break;
    }
    meanLogit = weightSum > 0 ? sum / weightSum : -4;
  }

  const score = Math.max(0, Math.min(100, interpLinear(meanLogit, state.knotX, state.knotY)));
  return {
    aiPct: Math.round(score * 10) / 10,
    latencyMs: Math.round((performance.now() - t0) * 10) / 10,
  };
}

async function predictTmr(text: string): Promise<{ aiPct: number; latencyMs: number }> {
  const pipe = tmrPipe!;
  const t0 = performance.now();
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return { aiPct: 0, latencyMs: 0 };

  const win = 300;
  const stride = 220;
  let sum = 0;
  let wSum = 0;
  let count = 0;

  for (let start = 0; start < words.length; start += stride) {
    const slice = words.slice(start, start + win);
    if (slice.length < 20 && count > 0) break;
    const rows = await pipe(slice.join(' '), { top_k: null, truncation: true });
    const aiRow = rows.find((r) => {
      const lbl = String(r.label).toLowerCase();
      return lbl === 'ai' || lbl === 'label_1' || lbl.includes('generated') || lbl.includes('fake');
    });
    const humanRow = rows.find((r) => {
      const lbl = String(r.label).toLowerCase();
      return lbl === 'human' || lbl === 'label_0' || lbl.includes('real');
    });
    const prob = aiRow ? aiRow.score : humanRow ? 1 - humanRow.score : 0.5;
    sum += prob * 100 * slice.length;
    wSum += slice.length;
    count++;
    if (count >= 4) break;
    if (start + win >= words.length) break;
  }

  const score = wSum > 0 ? Math.max(0, Math.min(100, sum / wSum)) : 0;
  return {
    aiPct: Math.round(score * 10) / 10,
    latencyMs: Math.round((performance.now() - t0) * 10) / 10,
  };
}

async function detectSingle(params: {
  modelId: 'sloptotal' | 'tmr';
  text: string;
  includeParagraphs: boolean;
}): Promise<{ aiPct: number; latencyMs: number; paragraphs: NeuralParagraphScore[] }> {
  const cleaned = normalizeForDetection(params.text);
  if (!cleaned) {
    throw new Error('Empty text.');
  }

  let predict: (input: string) => Promise<{ aiPct: number; latencyMs: number }>;
  if (params.modelId === 'sloptotal') {
    if (!slopState) throw new Error('SLOPTOTAL_NOT_LOADED');
    predict = predictSlop;
  } else {
    if (!tmrPipe) throw new Error('TMR_NOT_LOADED');
    predict = predictTmr;
  }

  const main = await predict(cleaned);
  const paragraphs: NeuralParagraphScore[] = [];
  if (params.includeParagraphs) {
    const paras = splitParagraphs(cleaned);
    if (paras.length >= 2 && paras.length <= 14) {
      for (let i = 0; i < paras.length; i++) {
        if (paras[i].split(/\s+/).length < 18) continue;
        const pr = await predict(paras[i]);
        const pct = Math.max(0, Math.min(100, Math.round(pr.aiPct)));
        paragraphs.push({ index: i, aiPct: pct, verdict: verdictFor(pct) });
      }
    }
  }

  return {
    aiPct: main.aiPct,
    latencyMs: main.latencyMs,
    paragraphs,
  };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleNextToken(
  logits: Float32Array,
  offset: number,
  vocabSize: number,
  generated: number[],
  rng: () => number,
  temperature: number,
  topP: number,
  repetitionPenalty: number
): number {
  const scores = new Float64Array(vocabSize);
  let maxVal = -Infinity;
  for (let i = 0; i < vocabSize; i++) {
    scores[i] = logits[offset + i];
  }

  if (repetitionPenalty > 1.0 && generated.length > 0) {
    const start = Math.max(0, generated.length - 128);
    const seen = new Set<number>();
    for (let i = start; i < generated.length; i++) {
      const tid = generated[i];
      if (seen.has(tid) || tid < 0 || tid >= vocabSize) continue;
      seen.add(tid);
      if (scores[tid] > 0) scores[tid] /= repetitionPenalty;
      else scores[tid] *= repetitionPenalty;
    }
  }

  if (temperature <= 0.05) {
    let bestIdx = 0;
    let bestVal = scores[0];
    for (let i = 1; i < vocabSize; i++) {
      if (scores[i] > bestVal) {
        bestVal = scores[i];
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  for (let i = 0; i < vocabSize; i++) {
    const v = scores[i] / temperature;
    scores[i] = v;
    if (v > maxVal) maxVal = v;
  }

  let sumExp = 0;
  for (let i = 0; i < vocabSize; i++) {
    const e = Math.exp(scores[i] - maxVal);
    scores[i] = e;
    sumExp += e;
  }

  // Keep top-64 candidates by probability (fast in JS over 151k vocab), then apply nucleus top-p
  const TOP_K = 64;
  const topIds = new Int32Array(TOP_K);
  const topProbs = new Float64Array(TOP_K);
  topProbs.fill(-1);
  let minSlot = 0;
  let minProb = -1;

  for (let i = 0; i < vocabSize; i++) {
    const p = scores[i] / sumExp;
    if (p > minProb) {
      topIds[minSlot] = i;
      topProbs[minSlot] = p;
      minSlot = 0;
      minProb = topProbs[0];
      for (let j = 1; j < TOP_K; j++) {
        if (topProbs[j] < minProb) {
          minProb = topProbs[j];
          minSlot = j;
        }
      }
    }
  }

  const pairs: Array<{ id: number; p: number }> = [];
  for (let j = 0; j < TOP_K; j++) {
    if (topProbs[j] > 0) pairs.push({ id: topIds[j], p: topProbs[j] });
  }
  pairs.sort((a, b) => b.p - a.p);

  let cum = 0;
  let keepCount = 0;
  for (let j = 0; j < pairs.length; j++) {
    cum += pairs[j].p;
    keepCount++;
    if (cum >= topP) break;
  }
  keepCount = Math.max(1, keepCount);

  let keptSum = 0;
  for (let j = 0; j < keepCount; j++) keptSum += pairs[j].p;
  let r = rng() * keptSum;
  for (let j = 0; j < keepCount; j++) {
    r -= pairs[j].p;
    if (r <= 0) return pairs[j].id;
  }
  return pairs[0]?.id ?? 0;
}

function stripArtifacts(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/<\/target_text>[\s\S]*$/i, '')
    .replace(/<\/?(?:source_text|target_text)>/gi, '')
    .replace(/<\|im_end\|>/g, '')
    .replace(/<\|endoftext\|>/g, '')
    .replace(/^```(?:text|markdown|tr|en)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

async function generateHipChunk(
  state: HipLoaded,
  chunk: string,
  temperature: number,
  seed: number
): Promise<string> {
  const prompt = `<source_text>${chunk}</source_text><target_text>`;
  const enc = state.tokenizer(prompt, { add_special_tokens: false }) as {
    input_ids: { data: BigInt64Array | Int32Array | number[] };
  };
  const promptIds = toBigIntIds(enc.input_ids.data);
  const chunkEnc = state.tokenizer(chunk, { add_special_tokens: false }) as {
    input_ids: { data: { length: number } };
  };
  const chunkTokLen = Math.max(24, chunkEnc.input_ids.data.length);
  const maxNew = Math.min(420, Math.max(72, Math.round(chunkTokLen * 1.55)));
  const rng = mulberry32(seed);

  const past: Record<string, ort.Tensor> = {};
  for (const name of state.pastNames) {
    past[name] = new ort.Tensor('float32', new Float32Array(0), [1, 8, 0, 128]);
  }

  let curIds = promptIds;
  let totalLen = promptIds.length;
  const generated: number[] = [];

  try {
    for (let step = 0; step < maxNew; step++) {
      const inputTensor = new ort.Tensor('int64', BigInt64Array.from(curIds), [1, curIds.length]);
      let maskTensor: ort.Tensor | null = null;
      let posTensor: ort.Tensor | null = null;
      const feed: Record<string, ort.Tensor> = { input_ids: inputTensor };
      if (state.hasAttentionMask) {
        const mask = new BigInt64Array(totalLen);
        mask.fill(1n);
        maskTensor = new ort.Tensor('int64', mask, [1, totalLen]);
        feed.attention_mask = maskTensor;
      }
      if (state.hasPositionIds) {
        if (step === 0) {
          const pos = new BigInt64Array(curIds.length);
          for (let i = 0; i < curIds.length; i++) pos[i] = BigInt(i);
          posTensor = new ort.Tensor('int64', pos, [1, curIds.length]);
        } else {
          posTensor = new ort.Tensor('int64', BigInt64Array.from([BigInt(totalLen - 1)]), [1, 1]);
        }
        feed.position_ids = posTensor;
      }
      for (const name of state.pastNames) {
        feed[name] = past[name];
      }

      const outputs = await state.session.run(feed);
      inputTensor.dispose();
      maskTensor?.dispose();
      posTensor?.dispose();

      const logitsTensor = outputs.logits;
      const dims = logitsTensor.dims;
      const seqOut = Number(dims[1]);
      const vocabSize = Number(dims[2]);
      const logitsData = (await logitsTensor.getData()) as Float32Array;
      const nextId = sampleNextToken(
        logitsData,
        (seqOut - 1) * vocabSize,
        vocabSize,
        generated,
        rng,
        temperature,
        0.9,
        1.05
      );
      logitsTensor.dispose();

      const consumed = new Set<string>(['logits']);
      for (const pastName of state.pastNames) {
        const presentName = pastName.replace(/^past_key_values\./, 'present.');
        if (outputs[presentName]) {
          past[pastName].dispose();
          past[pastName] = outputs[presentName];
          consumed.add(presentName);
        }
      }
      for (const [k, t] of Object.entries(outputs)) {
        if (!consumed.has(k)) t.dispose();
      }

      if (nextId === state.eosId) break;
      generated.push(nextId);

      // Check for </target_text> terminator every few tokens
      if (generated.length >= 4 && generated.length % 3 === 0) {
        const tail = state.tokenizer.decode(generated.slice(-10), {
          skip_special_tokens: false,
        });
        if (tail.includes('</target_text>')) break;
      }

      curIds = [BigInt(nextId)];
      totalLen++;
    }
  } finally {
    for (const t of Object.values(past)) {
      t.dispose();
    }
  }

  const decoded = state.tokenizer.decode(generated, { skip_special_tokens: true });
  return stripArtifacts(decoded) || chunk;
}

async function generateEkremChunk(
  state: EkremLoaded,
  chunk: string,
  temperature: number
): Promise<string> {
  const prompt =
    `<|im_start|>system\n${EKREM_TR_SYSTEM_PROMPT}<|im_end|>\n` +
    `<|im_start|>user\n${chunk}<|im_end|>\n` +
    `<|im_start|>assistant\n<think>\n\n</think>\n\n`;

  const inputs = state.tokenizer(prompt, { add_special_tokens: false }) as {
    input_ids: { dims: number[]; data: BigInt64Array | Int32Array | number[] };
    attention_mask: unknown;
  };
  const promptLen = Number(inputs.input_ids.dims[1]);
  const chunkWords = Math.max(12, chunk.split(/\s+/).length);
  const maxNew = Math.min(540, Math.max(96, Math.round(chunkWords * 2.4)));

  const output = (await state.model.generate({
    ...inputs,
    max_new_tokens: maxNew,
    do_sample: temperature > 0.05,
    temperature,
    top_p: 0.9,
    repetition_penalty: 1.05,
  } as Parameters<typeof state.model.generate>[0])) as {
    data?: BigInt64Array | Int32Array | number[];
  };

  const allIds = output?.data ? toNumberIds(output.data) : [];
  const genIds = allIds.slice(promptLen);
  const decoded = state.tokenizer.decode(genIds, { skip_special_tokens: true });
  return stripArtifacts(decoded) || chunk;
}

async function humanizeText(
  requestId: number,
  params: { text: string; lang: 'tr' | 'en'; depth: RewriteDepth; seed?: number }
): Promise<{ text: string; model: string; chunksProcessed: number; latencyMs: number }> {
  const t0 = performance.now();
  const cleaned = params.text.replace(/\r\n/g, '\n').trim();
  if (!cleaned) throw new Error('Empty text.');

  if (params.lang === 'tr') {
    if (!ekremState) throw new Error('EKREM_TR_NOT_LOADED');
    const temp = params.depth === 'light' ? 0.25 : params.depth === 'deep' ? 0.5 : 0.35;
    const paraChunks = splitIntoChunks(cleaned, 180);
    const totalChunks = paraChunks.reduce((acc, c) => acc + c.length, 0);
    const rebuilt: string[] = [];
    let idx = 0;
    for (const chunks of paraChunks) {
      const parts: string[] = [];
      for (const ch of chunks) {
        idx++;
        postHumanizeProgress(requestId, idx, totalChunks);
        parts.push(await generateEkremChunk(ekremState, ch, temp));
      }
      rebuilt.push(parts.join(' ').trim());
    }
    return {
      text: rebuilt.filter(Boolean).join('\n\n'),
      model: `${HF_EKREM_TR_REPO} (tarayıcı WebGPU)`,
      chunksProcessed: totalChunks,
      latencyMs: Math.round((performance.now() - t0) * 10) / 10,
    };
  }

  if (!hipState) throw new Error('HIP_EN_NOT_LOADED');
  const temp = params.depth === 'light' ? 0.45 : params.depth === 'deep' ? 0.85 : 0.7;
  const paraChunks = splitIntoChunks(cleaned, 155);
  const totalChunks = paraChunks.reduce((acc, c) => acc + c.length, 0);
  const baseSeed = typeof params.seed === 'number' ? params.seed : Math.floor(Math.random() * 1e9);
  const rebuilt: string[] = [];
  let idx = 0;
  for (const chunks of paraChunks) {
    const parts: string[] = [];
    for (const ch of chunks) {
      idx++;
      postHumanizeProgress(requestId, idx, totalChunks);
      parts.push(await generateHipChunk(hipState, ch, temp, baseSeed + idx * 31));
    }
    rebuilt.push(parts.join(' ').trim());
  }
  return {
    text: rebuilt.filter(Boolean).join('\n\n'),
    model: `${HF_HIP_EN_REPO} (tarayıcı ${hipState.backend.toUpperCase()})`,
    chunksProcessed: totalChunks,
    latencyMs: Math.round((performance.now() - t0) * 10) / 10,
  };
}

// Serialize worker execution so GPU/WASM runs never contend
let taskChain: Promise<void> = Promise.resolve();

workerSelf.addEventListener('message', (ev: MessageEvent) => {
  const msg = ev.data as { id: number; type: string; payload?: Record<string, unknown> };
  if (!msg || typeof msg.id !== 'number') return;

  taskChain = taskChain.then(async () => {
    try {
      let result: unknown;
      if (msg.type === 'load') {
        result = await loadModel(
          msg.payload?.modelId as BrowserModelId,
          Boolean(msg.payload?.forceWasm)
        );
      } else if (msg.type === 'unload') {
        await unloadModel(msg.payload?.modelId as BrowserModelId);
        result = { ok: true };
      } else if (msg.type === 'detect') {
        result = await detectSingle({
          modelId: msg.payload?.modelId === 'tmr' ? 'tmr' : 'sloptotal',
          text: String(msg.payload?.text || ''),
          includeParagraphs: msg.payload?.includeParagraphs !== false,
        });
      } else if (msg.type === 'humanize') {
        result = await humanizeText(msg.id, {
          text: String(msg.payload?.text || ''),
          lang: msg.payload?.lang === 'tr' ? 'tr' : 'en',
          depth: (msg.payload?.depth as RewriteDepth) || 'balanced',
          seed: typeof msg.payload?.seed === 'number' ? msg.payload.seed : undefined,
        });
      } else {
        throw new Error(`Unknown worker action: ${msg.type}`);
      }
      workerSelf.postMessage({ type: 'result', id: msg.id, result });
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      const attemptedBackend = (err as { attemptedBackend?: 'webgpu' | 'wasm' } | null)
        ?.attemptedBackend;
      workerSelf.postMessage({ type: 'error', id: msg.id, error, attemptedBackend });
    }
  });
});
