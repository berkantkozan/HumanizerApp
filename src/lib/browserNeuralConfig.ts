import type { AppLanguage, BrowserModelId, BrowserModelState } from '../shared/types';

export const KALEM_ONNX_CACHE_NAME = 'kalem-neural-models-v1';
export const TRANSFORMERS_CACHE_NAME = 'transformers-cache';

export const HF_SLOPTOTAL_REPO = 'sloptotal/multilingual-fast-ai-detector';
export const HF_TMR_REPO = 'onnx-community/tmr-ai-text-detector-ONNX';
export const HF_HIP_EN_REPO = '21amd21/hip-humanizer-web';
export const HF_EKREM_TR_REPO = 'ekremcet/humanizer-tr';

export interface BrowserModelSpec {
  id: BrowserModelId;
  role: 'detector' | 'humanizer';
  repoId: string;
  titleTr: string;
  titleEn: string;
  shortLabel: string;
  langLabel: string;
  languages: Array<'tr' | 'en'>;
  license: string;
  sizeMb: number;
  runtimeLabelTr: string;
  runtimeLabelEn: string;
  requiresWebGpu: boolean;
  /** Exact URL stored in KALEM_ONNX_CACHE_NAME, or substring matched inside transformers-cache */
  cacheMarker: string;
  cacheStore: 'kalem' | 'transformers';
  noteTr: string;
  noteEn: string;
}

export const BROWSER_MODEL_SPECS: BrowserModelSpec[] = [
  {
    id: 'sloptotal',
    role: 'detector',
    repoId: HF_SLOPTOTAL_REPO,
    titleTr: 'SlopTotal mmBERT (TR + EN Dedektör)',
    titleEn: 'SlopTotal mmBERT (EN + TR Detector)',
    shortLabel: 'SlopTotal',
    langLabel: 'TR + EN',
    languages: ['tr', 'en'],
    license: 'MIT',
    sizeMb: 326,
    runtimeLabelTr: 'CPU / WASM (tüm tarayıcılar)',
    runtimeLabelEn: 'CPU / WASM (all browsers)',
    requiresWebGpu: false,
    cacheMarker: `https://huggingface.co/${HF_SLOPTOTAL_REPO}/resolve/main/onnx/model_int8.onnx`,
    cacheStore: 'kalem',
    noteTr: '2.048 token bağlamlı kalibreli çok dilli dedektör (15 dil, Türkçe ve İngilizce).',
    noteEn: 'Calibrated 2,048-token multilingual detector covering 15 languages including EN & TR.',
  },
  {
    id: 'tmr',
    role: 'detector',
    repoId: HF_TMR_REPO,
    titleTr: 'TMR RoBERTa (EN Uzman Dedektör)',
    titleEn: 'TMR RoBERTa (EN Specialist Detector)',
    shortLabel: 'TMR',
    langLabel: 'EN',
    languages: ['en'],
    license: 'MIT',
    sizeMb: 120,
    runtimeLabelTr: 'CPU / WASM (tüm tarayıcılar)',
    runtimeLabelEn: 'CPU / WASM (all browsers)',
    requiresWebGpu: false,
    cacheMarker: `${HF_TMR_REPO}/resolve/main/onnx/model_int8.onnx`,
    cacheStore: 'transformers',
    noteTr: 'İngilizce için hafif RAID-benchmark RoBERTa dedektörü; SlopTotal ile birlikte ortalama alır.',
    noteEn: 'Lightweight RAID-benchmark RoBERTa detector for English; ensembles with SlopTotal when both are loaded.',
  },
  {
    id: 'hip-en',
    role: 'humanizer',
    repoId: HF_HIP_EN_REPO,
    titleTr: 'HIP Qwen3-0.6B (EN İnsansılaştırıcı)',
    titleEn: 'HIP Qwen3-0.6B (EN Humanizer)',
    shortLabel: 'HIP EN',
    langLabel: 'EN',
    languages: ['en'],
    license: 'Apache-2.0',
    sizeMb: 371,
    runtimeLabelTr: 'WebGPU veya CPU / WASM',
    runtimeLabelEn: 'WebGPU or CPU / WASM',
    requiresWebGpu: false,
    cacheMarker: `https://huggingface.co/${HF_HIP_EN_REPO}/resolve/main/model.onnx`,
    cacheStore: 'kalem',
    noteTr: 'CMU 2026 HIP açık ağırlıklı İngilizce insansılaştırıcı (WebGPU varsa hızlı, yoksa CPU’da çalışır).',
    noteEn: 'CMU 2026 HIP open-weight English humanizer (uses WebGPU when available, falls back to WASM).',
  },
  {
    id: 'ekrem-tr',
    role: 'humanizer',
    repoId: HF_EKREM_TR_REPO,
    titleTr: 'Humanizer TR · Qwen3-1.7B',
    titleEn: 'Humanizer TR · Qwen3-1.7B',
    shortLabel: 'Humanizer TR',
    langLabel: 'TR',
    languages: ['tr'],
    license: 'Apache-2.0',
    sizeMb: 1518,
    runtimeLabelTr: 'WebGPU gerekli (Chrome / Edge)',
    runtimeLabelEn: 'Requires WebGPU (Chrome / Edge)',
    requiresWebGpu: true,
    cacheMarker: `${HF_EKREM_TR_REPO}/resolve/main/onnx/model_q4f16.onnx`,
    cacheStore: 'transformers',
    noteTr: 'Tarayıcı için Q4F16 ONNX olarak hazırlanmış Türkçe insansılaştırıcı. İlk seferde 1,52 GB iner.',
    noteEn: 'Turkish humanizer quantized to Q4F16 ONNX for browser WebGPU. Downloads 1.52 GB once.',
  },
];

export function getModelSpec(id: BrowserModelId): BrowserModelSpec {
  return BROWSER_MODEL_SPECS.find((m) => m.id === id) ?? BROWSER_MODEL_SPECS[0];
}

export function createInitialBrowserModelStates(): Record<BrowserModelId, BrowserModelState> {
  return {
    sloptotal: { status: 'idle', progress: 0 },
    tmr: { status: 'idle', progress: 0 },
    'hip-en': { status: 'idle', progress: 0 },
    'ekrem-tr': { status: 'idle', progress: 0 },
  };
}

export function formatBrowserModelError(
  raw: string | undefined,
  appLang: AppLanguage,
  modelId?: BrowserModelId
): string {
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (raw.includes('WEBGPU_REQUIRED')) {
    return appLang === 'tr'
      ? 'Bu model için WebGPU destekli tarayıcı (güncel Chrome veya Edge) gerekir. İndirmesiz Hibrit (Gemini) moduyla devam edebilirsiniz.'
      : 'This model requires a WebGPU-capable browser (recent Chrome or Edge). You can use zero-download Hybrid (Gemini) mode instead.';
  }
  if (lower.includes('shader-f16') || lower.includes('does not support fp16')) {
    return appLang === 'tr'
      ? 'Tarayıcınızın GPU/WebGPU sürücüsü FP16 shader desteğini sunmuyor. İndirmesiz Hibrit (Gemini) modunu kullanabilirsiniz.'
      : 'Your browser WebGPU driver does not support FP16 shaders. Use zero-download Hybrid (Gemini) mode instead.';
  }
  if (
    lower.includes('memory access out of bounds') ||
    lower.includes('unaligned') ||
    lower.includes('out of memory') ||
    lower.includes('allocation failed') ||
    lower.includes('failed to allocate') ||
    lower.includes('array buffer allocation') ||
    lower.includes('rangeerror') ||
    lower.includes('aborted') ||
    lower.includes('unreachable') ||
    /\boom\b/.test(lower)
  ) {
    if (modelId === 'ekrem-tr') {
      return appLang === 'tr'
        ? 'Tarayıcı bellek (WASM/GPU) sınırına ulaştı. Humanizer TR tek parça 1,52 GB ONNX dosyasıdır; diğer sekmeleri kapatıp tekrar deneyin veya indirmesiz Hibrit (Gemini) modunu kullanın.'
        : 'Browser hit its WASM/GPU memory limit. Humanizer TR is a single 1.52 GB ONNX file—close other tabs and retry, or use zero-download Hybrid (Gemini) mode.';
    }
    return appLang === 'tr'
      ? 'Tarayıcı bellek (WASM) sınırına ulaştı. Diğer sekmeleri kapatıp veya yüklü modelleri boşaltıp tekrar deneyin; dilerseniz indirmesiz Hibrit (Gemini) modunu kullanabilirsiniz.'
      : 'Browser hit its WASM memory limit. Close other tabs or unload active models and retry, or switch to zero-download Hybrid (Gemini) mode.';
  }
  if (lower.includes('http 429') || lower.includes('rate limit')) {
    return appLang === 'tr'
      ? 'Hugging Face indirme hız sınırına ulaşıldı (HTTP 429). Kısa süre sonra tekrar deneyin.'
      : 'Hugging Face rate limit reached (HTTP 429). Please wait briefly and try again.';
  }
  if (
    lower.includes('model download failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('incomplete download')
  ) {
    return appLang === 'tr'
      ? 'Model indirilirken bağlantı kesildi veya engellendi. İnternet bağlantınızı kontrol edip tekrar deneyin.'
      : 'Model download was interrupted or blocked. Check your connection and try again.';
  }
  if (lower.includes('worker crashed') || lower.includes('terminated')) {
    return appLang === 'tr'
      ? 'Model çalışanı belleği temizlemek için yeniden başlatıldı. Lütfen tekrar deneyin.'
      : 'The model worker stopped to release memory. Please try loading it again.';
  }
  return raw.slice(0, 180);
}

export async function checkWebGpuSupport(): Promise<boolean> {
  try {
    const nav = navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown | null> } };
    if (!nav.gpu) return false;
    const adapter = await nav.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

export async function inspectCachedBrowserModels(): Promise<Record<BrowserModelId, boolean>> {
  const result: Record<BrowserModelId, boolean> = {
    sloptotal: false,
    tmr: false,
    'hip-en': false,
    'ekrem-tr': false,
  };
  if (typeof caches === 'undefined') return result;

  try {
    const [kalemCache, tfCache] = await Promise.all([
      caches.has(KALEM_ONNX_CACHE_NAME).then((ok) => (ok ? caches.open(KALEM_ONNX_CACHE_NAME) : null)),
      caches.has(TRANSFORMERS_CACHE_NAME).then((ok) => (ok ? caches.open(TRANSFORMERS_CACHE_NAME) : null)),
    ]);

    const kalemKeys = kalemCache ? (await kalemCache.keys()).map((r) => r.url) : [];
    const tfKeys = tfCache ? (await tfCache.keys()).map((r) => r.url) : [];

    for (const spec of BROWSER_MODEL_SPECS) {
      if (spec.cacheStore === 'kalem') {
        result[spec.id] = kalemKeys.some((u) => u === spec.cacheMarker || u.includes(spec.cacheMarker));
      } else {
        result[spec.id] = tfKeys.some((u) => u.includes(spec.cacheMarker));
      }
    }
  } catch {
    // Ignore Cache API errors (e.g., restricted private context)
  }
  return result;
}

export async function deleteBrowserModelFromCache(id: BrowserModelId): Promise<void> {
  if (typeof caches === 'undefined') return;
  const spec = getModelSpec(id);
  try {
    for (const name of [KALEM_ONNX_CACHE_NAME, TRANSFORMERS_CACHE_NAME]) {
      if (!(await caches.has(name))) continue;
      const cache = await caches.open(name);
      const keys = await cache.keys();
      await Promise.all(
        keys
          .filter((req) => req.url.includes(spec.repoId))
          .map((req) => cache.delete(req))
      );
    }
  } catch {
    // Ignore cache deletion errors
  }
}

export async function clearAllBrowserModelCaches(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    await Promise.all([
      caches.delete(KALEM_ONNX_CACHE_NAME),
      caches.delete(TRANSFORMERS_CACHE_NAME),
    ]);
  } catch {
    // Ignore cache deletion errors
  }
}
