import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { DocumentsView } from './components/DocumentsView';
import { ExportDrawer } from './components/ExportDrawer';
import { ExtensionView } from './components/ExtensionView';
import { Header } from './components/Header';
import { OpenSourceView } from './components/OpenSourceView';
import { StudioView } from './components/StudioView';
import {
  clearDriveToken,
  initDriveAuth,
  signInWithGoogleDrive,
  signOutGoogleDrive,
} from './lib/driveAuth';
import { apiUrl } from './lib/api';
import {
  detectWithBrowserModels,
  humanizeWithBrowserModel,
  loadBrowserModel,
  subscribeModelProgress,
  subscribeWorkerEvicted,
  unloadBrowserModel,
} from './lib/browserNeuralClient';
import {
  BROWSER_MODEL_SPECS,
  checkWebGpuSupport,
  clearAllBrowserModelCaches,
  createInitialBrowserModelStates,
  deleteBrowserModelFromCache,
  formatBrowserModelError,
  getModelSpec,
  inspectCachedBrowserModels,
} from './lib/browserNeuralConfig';
import { TRANSLATIONS } from './lib/i18n';
import { SAMPLE_PRESETS } from './lib/presets';
import {
  analyzeStylometry,
  buildDeterministicChangeNotes,
  detectTextLanguage,
  splitParagraphs,
} from './shared/stylometry';
import type {
  AppLanguage,
  BrowserModelId,
  BrowserModelState,
  HumanizeEngine,
  HumanizeLanguage,
  HumanizeResponse,
  NavSection,
  NeuralAuditSnapshot,
  NeuralEngineCapabilities,
  PatternFinding,
  RagContextSummary,
  RewriteChangeNote,
  RewriteDepth,
  StudioSession,
  StylometricMetrics,
  WritingRegister,
} from './shared/types';

const SESSIONS_STORAGE_KEY = 'kalem-sessions-v1';
const VOICE_SAMPLE_STORAGE_KEY = 'kalem-voice-sample-v1';
const AUTO_BROWSER_DETECT_KEY = 'kalem-auto-browser-detect';

function loadSavedSessions(): StudioSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudioSession[]) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [appLang, setAppLang] = useState<AppLanguage>(() => {
    try {
      const saved = localStorage.getItem('kalem-lang');
      if (saved === 'tr' || saved === 'en') return saved;
    } catch {
      // ignore storage errors
    }
    return 'tr';
  });

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark');
    }
    return false;
  });

  const [activeSection, setActiveSection] = useState<NavSection>('studio');
  const [isExportOpen, setIsExportOpen] = useState(false);

  // Studio state (initialized with Turkish academic sample so first visit is immediately meaningful)
  const [documentTitle, setDocumentTitle] = useState<string>(SAMPLE_PRESETS[0].titleTr);
  const [sourceText, setSourceText] = useState<string>(SAMPLE_PRESETS[0].text);
  const [humanizedText, setHumanizedText] = useState<string>('');
  const [humanizeLang, setHumanizeLang] = useState<HumanizeLanguage>('auto');
  const [register, setRegister] = useState<WritingRegister>('academic');
  const [depth, setDepth] = useState<RewriteDepth>('balanced');
  const [engine, setEngine] = useState<HumanizeEngine>('hybrid');
  const [preserveCitations, setPreserveCitations] = useState<boolean>(true);
  const [userVoiceSample, setUserVoiceSample] = useState<string>(() => {
    try {
      return localStorage.getItem(VOICE_SAMPLE_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const [isHumanizing, setIsHumanizing] = useState(false);
  const [isScanningSource, setIsScanningSource] = useState(false);
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [rerollingParagraphIndex, setRerollingParagraphIndex] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [neuralCapabilities, setNeuralCapabilities] = useState<NeuralEngineCapabilities | null>(null);
  const [humanizeStageNote, setHumanizeStageNote] = useState<string | null>(null);

  // Opt-in in-browser ONNX neural models (never downloaded automatically)
  const [browserModels, setBrowserModels] = useState<Record<BrowserModelId, BrowserModelState>>(() =>
    createInitialBrowserModelStates()
  );
  const browserModelsRef = useRef<Record<BrowserModelId, BrowserModelState>>(browserModels);
  const activeBrowserLoadRef = useRef<BrowserModelId | null>(null);
  const [hasWebGpu, setHasWebGpu] = useState<boolean | null>(null);
  const [isBrowserModelsOpen, setIsBrowserModelsOpen] = useState(false);
  const [autoBrowserDetect, setAutoBrowserDetect] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTO_BROWSER_DETECT_KEY);
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });

  const updateBrowserModels = (
    updater: (
      prev: Record<BrowserModelId, BrowserModelState>
    ) => Record<BrowserModelId, BrowserModelState>
  ) => {
    const next = updater(browserModelsRef.current);
    browserModelsRef.current = next;
    setBrowserModels(next);
  };

  const [sourceMetricsOverride, setSourceMetricsOverride] = useState<StylometricMetrics | undefined>();
  const [outputMetricsOverride, setOutputMetricsOverride] = useState<StylometricMetrics | undefined>();
  const [sourceFindingsOverride, setSourceFindingsOverride] = useState<PatternFinding[] | undefined>();
  const [outputFindingsOverride, setOutputFindingsOverride] = useState<PatternFinding[] | undefined>();
  const [sourceNeuralAudit, setSourceNeuralAudit] = useState<NeuralAuditSnapshot | undefined>();
  const [outputNeuralAudit, setOutputNeuralAudit] = useState<NeuralAuditSnapshot | undefined>();
  const [generatorModel, setGeneratorModel] = useState<string | undefined>();
  const [changeNotes, setChangeNotes] = useState<RewriteChangeNote[]>([]);
  const [ragContext, setRagContext] = useState<RagContextSummary | undefined>();

  const [sessions, setSessions] = useState<StudioSession[]>(() => loadSavedSessions());

  // Google Drive Auth state (access token held in memory only)
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [isSigningInDrive, setIsSigningInDrive] = useState(false);
  const [driveAuthNotice, setDriveAuthNotice] = useState<string | null>(null);

  const refreshCapabilities = async (force = false) => {
    try {
      const res = await fetch(apiUrl(force ? '/api/health?force=1' : '/api/health'));
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) return;
      const data = (await res.json()) as { neuralEngine?: NeuralEngineCapabilities };
      if (data.neuralEngine) {
        setNeuralCapabilities(data.neuralEngine);
      }
    } catch {
      // Backend may be waking up or unreachable
    }
  };

  useEffect(() => {
    // Pre-warm remote backend (and trigger optional HF Space wake-up if configured)
    refreshCapabilities(false);

    // Inspect WebGPU support & already-cached browser ONNX models (no network download)
    checkWebGpuSupport().then(setHasWebGpu);
    inspectCachedBrowserModels().then((cached) => {
      updateBrowserModels((prev) => {
        const next = { ...prev };
        for (const spec of BROWSER_MODEL_SPECS) {
          if (cached[spec.id] && next[spec.id].status === 'idle') {
            next[spec.id] = { status: 'cached', progress: 100, cached: true };
          }
        }
        return next;
      });
    });

    const unsubProgress = subscribeModelProgress((ev) => {
      updateBrowserModels((prev) => {
        if (prev[ev.modelId].status !== 'loading') return prev;
        return {
          ...prev,
          [ev.modelId]: {
            ...prev[ev.modelId],
            status: 'loading',
            progress: ev.progress,
            loadedMb: ev.loadedMb,
            totalMb: ev.totalMb,
            file: ev.file,
            error: undefined,
          },
        };
      });
    });

    const unsubEvicted = subscribeWorkerEvicted((modelId) => {
      inspectCachedBrowserModels().then((cached) => {
        updateBrowserModels((prev) => {
          const cur = prev[modelId];
          if (cur.status === 'loading') return prev;
          return {
            ...prev,
            [modelId]: cached[modelId]
              ? { status: 'cached', progress: 100, cached: true }
              : { status: 'idle', progress: 0, cached: false },
          };
        });
      });
    });

    const unsubscribe = initDriveAuth(
      (signedInUser, accessToken) => {
        setDriveUser(signedInUser);
        setDriveToken(accessToken);
      },
      () => {
        setDriveUser(null);
        setDriveToken(null);
      }
    );
    return () => {
      unsubProgress();
      unsubEvicted();
      unsubscribe();
    };
  }, []);

  const handleToggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      try {
        localStorage.setItem('kalem-theme', next ? 'dark' : 'light');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleChangeAppLang = (lang: AppLanguage) => {
    setAppLang(lang);
    try {
      localStorage.setItem('kalem-lang', lang);
    } catch {
      // ignore
    }
  };

  const saveSessionToHistory = (session: StudioSession) => {
    setSessions((prev) => {
      const filtered = prev.filter((s) => s.id !== session.id);
      const updated = [session, ...filtered].slice(0, 20);
      try {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // ignore quota errors
      }
      return updated;
    });
  };

  const handleChangeVoiceSample = (val: string) => {
    setUserVoiceSample(val);
    try {
      if (val.trim()) {
        localStorage.setItem(VOICE_SAMPLE_STORAGE_KEY, val);
      } else {
        localStorage.removeItem(VOICE_SAMPLE_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  };

  const handleChangeAutoBrowserDetect = (val: boolean) => {
    setAutoBrowserDetect(val);
    try {
      localStorage.setItem(AUTO_BROWSER_DETECT_KEY, val ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  };

  const handleOpenBrowserModels = () => {
    setActiveSection('studio');
    setIsBrowserModelsOpen(true);
    setTimeout(() => {
      document.getElementById('browser-models-panel')?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
  };

  const handleUnloadBrowserModel = async (id: BrowserModelId) => {
    if (activeBrowserLoadRef.current === id) return;
    await unloadBrowserModel(id).catch(() => {});
    const cachedMap = await inspectCachedBrowserModels();
    updateBrowserModels((prev) => ({
      ...prev,
      [id]: cachedMap[id]
        ? { status: 'cached', progress: 100, cached: true }
        : { status: 'idle', progress: 0, cached: false },
    }));
  };

  const handleLoadBrowserModel = async (id: BrowserModelId): Promise<boolean> => {
    const current = browserModelsRef.current[id];
    if (current.status === 'ready') return true;
    // Serialize loads so two heavy ONNX downloads/WASM heaps never compete for RAM.
    if (activeBrowserLoadRef.current !== null) return false;

    activeBrowserLoadRef.current = id;
    const wasCached = current.status === 'cached' || Boolean(current.cached);
    updateBrowserModels((prev) => ({
      ...prev,
      [id]: { status: 'loading', progress: wasCached ? 12 : 0, cached: wasCached, error: undefined },
    }));

    try {
      // Keep detectors (sloptotal + tmr) mutually exclusive with humanizers (hip-en / ekrem-tr)
      // in RAM; their cached weights stay on disk so swapping back never re-downloads.
      const targetSpec = getModelSpec(id);
      const toEvict = BROWSER_MODEL_SPECS.filter((s) => {
        if (s.id === id) return false;
        if (browserModelsRef.current[s.id].status !== 'ready') return false;
        return targetSpec.role === 'humanizer' ? true : s.role === 'humanizer';
      }).map((s) => s.id);

      if (toEvict.length > 0) {
        await Promise.allSettled(toEvict.map((eid) => unloadBrowserModel(eid)));
        const cachedBefore = await inspectCachedBrowserModels();
        updateBrowserModels((prev) => {
          const next = { ...prev };
          for (const eid of toEvict) {
            next[eid] = cachedBefore[eid]
              ? { status: 'cached', progress: 100, cached: true }
              : { status: 'idle', progress: 0, cached: false };
          }
          return next;
        });
        await new Promise((resolve) => setTimeout(resolve, 80));
      }

      const res = await loadBrowserModel(id);
      const cachedAfter = await inspectCachedBrowserModels();
      updateBrowserModels((prev) => ({
        ...prev,
        [id]: { status: 'ready', progress: 100, backend: res.backend, cached: cachedAfter[id] },
      }));
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Model load failed.';
      const cachedAfter = await inspectCachedBrowserModels();
      updateBrowserModels((prev) => ({
        ...prev,
        [id]: { status: 'error', progress: 0, error: message, cached: cachedAfter[id] },
      }));
      return false;
    } finally {
      activeBrowserLoadRef.current = null;
    }
  };

  const handleDeleteBrowserModel = async (id: BrowserModelId) => {
    if (activeBrowserLoadRef.current !== null) return;
    await unloadBrowserModel(id).catch(() => {});
    await deleteBrowserModelFromCache(id);
    updateBrowserModels((prev) => ({
      ...prev,
      [id]: { status: 'idle', progress: 0, cached: false },
    }));
  };

  const handleClearAllBrowserModels = async () => {
    if (activeBrowserLoadRef.current !== null) return;
    await Promise.allSettled(BROWSER_MODEL_SPECS.map((s) => unloadBrowserModel(s.id)));
    await clearAllBrowserModelCaches();
    const fresh = createInitialBrowserModelStates();
    browserModelsRef.current = fresh;
    setBrowserModels(fresh);
  };

  /** Loads detectors that are ALREADY ready or cached in this browser — never downloads silently. */
  const ensureBrowserDetectorsForLang = async (lang: 'tr' | 'en'): Promise<boolean> => {
    const candidates: BrowserModelId[] = lang === 'en' ? ['sloptotal', 'tmr'] : ['sloptotal'];
    for (const id of candidates) {
      const st = browserModelsRef.current[id].status;
      if (st === 'cached') {
        await handleLoadBrowserModel(id);
      }
    }
    return candidates.some((id) => browserModelsRef.current[id].status === 'ready');
  };

  const handleScanSource = async () => {
    if (!sourceText.trim()) return;
    setIsScanningSource(true);
    setErrorMsg(null);
    const controller = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const targetLang = humanizeLang !== 'auto' ? humanizeLang : detectTextLanguage(sourceText);
      if (!neuralCapabilities?.configured && autoBrowserDetect) {
        const hasLocalDetector = await ensureBrowserDetectorsForLang(targetLang);
        if (hasLocalDetector) {
          const neural = await detectWithBrowserModels({
            text: sourceText,
            lang: targetLang,
            includeParagraphs: true,
          });
          const audit = analyzeStylometry(sourceText, targetLang);
          setSourceMetricsOverride({
            ...audit.metrics,
            estimatedAiSignalPct: neural.aiPct,
            scoreSource: 'neural',
          });
          setSourceFindingsOverride(audit.findings);
          setSourceNeuralAudit(neural);
          return;
        }
      }

      timeoutId = setTimeout(() => controller.abort(), 60000);
      const res = await fetch(apiUrl('/api/analyze'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          text: sourceText,
          language: humanizeLang,
          register,
        }),
      });
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        throw new Error(
          appLang === 'tr'
            ? 'Tarama için Tarayıcı Nöral Modelleri panelinden SlopTotal indirin veya Açık Kaynak sekmesinden canlı sunucu adresini bağlayın.'
            : 'Download SlopTotal in the In-Browser Neural Models panel, or connect your live backend URL in the Open Source tab.'
        );
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Analysis failed');
      setSourceMetricsOverride(data.metrics as StylometricMetrics);
      setSourceFindingsOverride(data.findings as PatternFinding[]);
      setSourceNeuralAudit(data.neuralAudit as NeuralAuditSnapshot | undefined);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setErrorMsg(
          appLang === 'tr'
            ? 'Tarama zaman aşımına uğradı. Sunucu uyanıyor olabilir; birazdan tekrar deneyin.'
            : 'Scan timed out. The server may be waking up—please retry shortly.'
        );
      } else {
        const raw = err instanceof Error ? err.message : 'Unexpected error while scanning.';
        setErrorMsg(formatBrowserModelError(raw, appLang) || raw);
      }
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      setIsScanningSource(false);
    }
  };

  const handleRunHumanize = async () => {
    if (!sourceText.trim()) return;
    setIsHumanizing(true);
    setErrorMsg(null);
    setHumanizeStageNote(null);
    setSourceMetricsOverride(undefined);
    setOutputMetricsOverride(undefined);
    setSourceFindingsOverride(undefined);
    setOutputFindingsOverride(undefined);
    setSourceNeuralAudit(undefined);
    setOutputNeuralAudit(undefined);
    setGeneratorModel(undefined);
    setRagContext(undefined);

    const controller = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    try {
      const targetLang = humanizeLang !== 'auto' ? humanizeLang : detectTextLanguage(sourceText);
      const browserHumanizerId: BrowserModelId = targetLang === 'tr' ? 'ekrem-tr' : 'hip-en';
      const useBrowserOpen =
        engine === 'open' &&
        (!neuralCapabilities?.configured ||
          browserModelsRef.current[browserHumanizerId].status === 'ready');

      // Branch A: Open-weight model running directly inside the user's browser (offline-capable)
      if (useBrowserOpen) {
        if (browserHumanizerId === 'ekrem-tr' && hasWebGpu === false) {
          throw new Error(
            appLang === 'tr'
              ? 'Humanizer TR (Qwen3-1.7B, 1,52 GB) için WebGPU destekli güncel Chrome veya Edge gerekir. Hibrit (Gemini) moduyla devam edebilirsiniz.'
              : 'Humanizer TR (Qwen3-1.7B, 1.52 GB) requires a WebGPU-capable browser (recent Chrome or Edge). Switch to Hybrid (Gemini) mode instead.'
          );
        }

        // Scan source text with any already-cached/ready detector BEFORE loading the
        // humanizer so a large generator (e.g. 1.52 GB Humanizer TR) never shares RAM with detectors.
        let srcNeural: NeuralAuditSnapshot | undefined;
        let hasDetector = false;
        if (autoBrowserDetect) {
          const detectorIds: BrowserModelId[] = targetLang === 'en' ? ['sloptotal', 'tmr'] : ['sloptotal'];
          const anyDetectorAvailable = detectorIds.some((did) => {
            const st = browserModelsRef.current[did].status;
            return st === 'ready' || st === 'cached';
          });
          if (anyDetectorAvailable) {
            setHumanizeStageNote(
              appLang === 'tr'
                ? 'Önbellekteki tarayıcı dedektörü hazırlanıyor...'
                : 'Preparing cached in-browser detectors...'
            );
            hasDetector = await ensureBrowserDetectorsForLang(targetLang);
            if (hasDetector) {
              setHumanizeStageNote(
                appLang === 'tr'
                  ? 'Kaynak metin tarayıcı dedektörüyle taranıyor...'
                  : 'Scanning source text with in-browser detector...'
              );
              try {
                srcNeural = await detectWithBrowserModels({
                  text: sourceText,
                  lang: targetLang,
                  includeParagraphs: true,
                });
              } catch {
                srcNeural = undefined;
                hasDetector = false;
              }
            }
          }
        }

        if (browserModelsRef.current[browserHumanizerId].status !== 'ready') {
          setIsBrowserModelsOpen(true);
          setHumanizeStageNote(
            appLang === 'tr'
              ? 'Açık ağırlıklı model tarayıcınıza hazırlanıyor (ilerleme yukarıdaki panelde)...'
              : 'Preparing the open-weight model in your browser (see progress bar above)...'
          );
          const loaded = await handleLoadBrowserModel(browserHumanizerId);
          if (!loaded) {
            const rawErr = browserModelsRef.current[browserHumanizerId].error || '';
            throw new Error(
              formatBrowserModelError(rawErr, appLang, browserHumanizerId) ||
                (appLang === 'tr'
                  ? 'Tarayıcı modeli indirilemedi veya yüklenemedi.'
                  : 'Could not download or initialize the browser model.')
            );
          }
        }

        setHumanizeStageNote(
          appLang === 'tr'
            ? 'Açık ağırlıklı model tarayıcınızda yeniden yazıyor...'
            : 'Open-weight model is rewriting inside your browser...'
        );
        let gen: { text: string; model: string; chunksProcessed: number; latencyMs: number };
        try {
          gen = await humanizeWithBrowserModel(
            { text: sourceText, lang: targetLang, depth },
            ({ chunkIndex, totalChunks }) => {
              setHumanizeStageNote(
                appLang === 'tr'
                  ? `Tarayıcı modeli yeniden yazıyor (${chunkIndex}/${totalChunks})...`
                  : `Rewriting in browser (${chunkIndex}/${totalChunks})...`
              );
            }
          );
        } catch (err) {
          const raw = err instanceof Error ? err.message : String(err);
          throw new Error(formatBrowserModelError(raw, appLang, browserHumanizerId) || raw);
        }

        let finalText = gen.text;
        let outNeural: NeuralAuditSnapshot | undefined;
        if (hasDetector) {
          setHumanizeStageNote(
            appLang === 'tr'
              ? 'Çıktı tarayıcı dedektörüyle doğrulanıyor...'
              : 'Verifying output with in-browser detector...'
          );
          try {
            const detReady = await ensureBrowserDetectorsForLang(targetLang);
            if (detReady) {
              outNeural = await detectWithBrowserModels({
                text: finalText,
                lang: targetLang,
                includeParagraphs: true,
              });
            }
          } catch {
            outNeural = undefined;
          }

          if (
            outNeural &&
            depth === 'deep' &&
            browserHumanizerId !== 'ekrem-tr' &&
            sourceText.length <= 2400 &&
            outNeural.aiPct >= 42
          ) {
            setHumanizeStageNote(
              appLang === 'tr'
                ? 'Derin mod: alternatif yeniden yazım deneniyor...'
                : 'Deep mode: trying an alternate rewrite...'
            );
            try {
              const reloadedGen = await handleLoadBrowserModel(browserHumanizerId);
              if (reloadedGen) {
                const altGen = await humanizeWithBrowserModel(
                  {
                    text: sourceText,
                    lang: targetLang,
                    depth,
                    seed: Math.floor(Math.random() * 1e9),
                  },
                  ({ chunkIndex, totalChunks }) => {
                    setHumanizeStageNote(
                      appLang === 'tr'
                        ? `Alternatif geçiş (${chunkIndex}/${totalChunks})...`
                        : `Alternate pass (${chunkIndex}/${totalChunks})...`
                    );
                  }
                );
                if (altGen.text.trim()) {
                  const detReadyAgain = await ensureBrowserDetectorsForLang(targetLang);
                  if (detReadyAgain) {
                    const altNeural = await detectWithBrowserModels({
                      text: altGen.text,
                      lang: targetLang,
                      includeParagraphs: true,
                    });
                    if (altNeural.aiPct < outNeural.aiPct) {
                      finalText = altGen.text;
                      outNeural = altNeural;
                    }
                  }
                }
              }
            } catch {
              // Keep primary browser generation if alternate pass fails
            }
          }
        }

        const sourceAudit = analyzeStylometry(sourceText, targetLang);
        const outputAudit = analyzeStylometry(finalText, targetLang, sourceText);
        const srcMetrics: StylometricMetrics = srcNeural
          ? { ...sourceAudit.metrics, estimatedAiSignalPct: srcNeural.aiPct, scoreSource: 'neural' }
          : sourceAudit.metrics;
        const outMetrics: StylometricMetrics = outNeural
          ? { ...outputAudit.metrics, estimatedAiSignalPct: outNeural.aiPct, scoreSource: 'neural' }
          : outputAudit.metrics;

        const notes = buildDeterministicChangeNotes({
          lang: targetLang,
          sourceFindings: sourceAudit.findings,
          outputFindings: outputAudit.findings,
          sourceMetrics: srcMetrics,
          outputMetrics: outMetrics,
          sourceNeural: srcNeural,
          outputNeural: outNeural,
          generatorModel: gen.model,
          semanticDeAnchored: false,
          usedPersonalVoice: false,
        });

        setHumanizedText(finalText);
        setSourceMetricsOverride(srcMetrics);
        setOutputMetricsOverride(outMetrics);
        setSourceFindingsOverride(sourceAudit.findings);
        setOutputFindingsOverride(outputAudit.findings);
        setSourceNeuralAudit(srcNeural);
        setOutputNeuralAudit(outNeural);
        setGeneratorModel(gen.model);
        setChangeNotes(notes);
        setRagContext(undefined);

        saveSessionToHistory({
          id: `${Date.now()}`,
          title: documentTitle.trim() || finalText.slice(0, 48),
          sourceText,
          humanizedText: finalText,
          language: humanizeLang,
          register,
          depth,
          engine: 'open',
          preserveCitations,
          sourceMetrics: srcMetrics,
          outputMetrics: outMetrics,
          sourceFindings: sourceAudit.findings,
          outputFindings: outputAudit.findings,
          sourceNeuralAudit: srcNeural,
          outputNeuralAudit: outNeural,
          generatorModel: gen.model,
          changeNotes: notes,
          updatedAt: new Date().toISOString(),
        });
        return;
      }

      // Branch B: Hybrid (Gemini) or configured server-side Open Model
      let clientSrcNeural: NeuralAuditSnapshot | undefined;
      if (!neuralCapabilities?.configured && autoBrowserDetect) {
        const hasLocalDetector = await ensureBrowserDetectorsForLang(targetLang);
        if (hasLocalDetector) {
          setHumanizeStageNote(
            appLang === 'tr'
              ? 'Kaynak metin tarayıcı dedektörüyle taranıyor...'
              : 'Scanning source text with in-browser detector...'
          );
          try {
            clientSrcNeural = await detectWithBrowserModels({
              text: sourceText,
              lang: targetLang,
              includeParagraphs: true,
            });
          } catch {
            clientSrcNeural = undefined;
          }
        }
      }

      setHumanizeStageNote(
        engine === 'open'
          ? appLang === 'tr'
            ? 'Sunucudaki açık ağırlıklı model metni yeniden yazıyor...'
            : 'The server open-weight model is rewriting your draft...'
          : appLang === 'tr'
            ? 'Metin taranıyor, RAG referansları alınıyor ve doğal insan ritmiyle yeniden kuruluyor...'
            : 'Scanning text, retrieving style exemplars, and drafting natural prose...'
      );

      timeoutId = setTimeout(() => controller.abort(), engine === 'open' ? 180000 : 110000);
      const res = await fetch(apiUrl('/api/humanize'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          text: sourceText,
          language: humanizeLang,
          register,
          depth,
          engine,
          preserveCitations,
          userVoiceSample: userVoiceSample.trim() || undefined,
          clientSourceNeuralAudit: clientSrcNeural,
        }),
      });
      clearTimeout(timeoutId);
      timeoutId = undefined;

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        if (res.status >= 500) {
          throw new Error(
            appLang === 'tr'
              ? `Sunucu geçici olarak yanıt veremedi (HTTP ${res.status}). Render ücretsiz planı uyku modundan uyanıyor olabilir (30–60 sn); lütfen birazdan tekrar deneyin.`
              : `Backend server returned HTTP ${res.status}. On Render Free tier it may be waking from sleep (30–60s); please try again shortly.`
          );
        }
        throw new Error(
          appLang === 'tr'
            ? 'Statik sunucuda Hibrit motor için Açık Kaynak sekmesinden canlı sunucu adresini bağlayın veya Açık Model ile tarayıcınızda çalıştırın.'
            : 'Static host detected. Connect your live backend URL in the Open Source tab for Hybrid mode, or use Open Model directly in your browser.'
        );
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Humanization failed');
      }
      const typed = data as HumanizeResponse;

      let finalText = typed.humanizedText;
      let finalSourceMetrics = typed.sourceMetrics;
      let finalOutputMetrics = typed.outputMetrics;
      let finalOutputFindings = typed.outputFindings;
      let finalSourceNeural = typed.sourceNeuralAudit;
      let finalOutputNeural = typed.outputNeuralAudit;
      let finalNotes = typed.changeNotes || [];
      let finalRagContext = typed.ragContext;

      if (clientSrcNeural && !typed.outputNeuralAudit && finalText.trim()) {
        setHumanizeStageNote(
          appLang === 'tr'
            ? 'Çıktı tarayıcı dedektörüyle doğrulanıyor...'
            : 'Verifying output with in-browser detector...'
        );
        try {
          let outNeural = await detectWithBrowserModels({
            text: finalText,
            lang: typed.detectedLanguage,
            includeParagraphs: true,
          });
          const repairThreshold = depth === 'deep' ? 32 : 42;
          if (
            depth !== 'light' &&
            outNeural.aiPct >= repairThreshold &&
            finalText.trim() !== sourceText.trim()
          ) {
            setHumanizeStageNote(
              appLang === 'tr'
                ? 'Tarayıcı dedektörü yüksek sinyal gördü — hedefli onarım geçişi çalıştırılıyor...'
                : 'Browser detector flagged high signal — running a targeted repair pass...'
            );
            const repairCtrl = new AbortController();
            const repairTimer = setTimeout(() => repairCtrl.abort(), 70000);
            try {
              const repRes = await fetch(apiUrl('/api/humanize/repair'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: repairCtrl.signal,
                body: JSON.stringify({
                  sourceText,
                  draftText: finalText,
                  language: typed.detectedLanguage,
                  register,
                  depth,
                  preserveCitations,
                  userVoiceSample: userVoiceSample.trim() || undefined,
                  outputNeuralAudit: outNeural,
                }),
              });
              if (repRes.ok) {
                const rep = (await repRes.json()) as {
                  repairedText?: string;
                  fidelityOk?: boolean;
                };
                if (rep.fidelityOk && rep.repairedText?.trim()) {
                  const repNeural = await detectWithBrowserModels({
                    text: rep.repairedText,
                    lang: typed.detectedLanguage,
                    includeParagraphs: true,
                  });
                  if (repNeural.aiPct < outNeural.aiPct) {
                    finalText = rep.repairedText;
                    outNeural = repNeural;
                    const repairedAudit = analyzeStylometry(
                      finalText,
                      typed.detectedLanguage,
                      sourceText
                    );
                    finalOutputMetrics = repairedAudit.metrics;
                    finalOutputFindings = repairedAudit.findings;
                  }
                }
              }
            } catch {
              // Keep initial draft if targeted repair fails or times out
            } finally {
              clearTimeout(repairTimer);
            }
          }

          finalSourceNeural = clientSrcNeural;
          finalOutputNeural = outNeural;
          finalSourceMetrics = {
            ...finalSourceMetrics,
            estimatedAiSignalPct: clientSrcNeural.aiPct,
            scoreSource: 'neural',
          };
          finalOutputMetrics = {
            ...finalOutputMetrics,
            estimatedAiSignalPct: outNeural.aiPct,
            scoreSource: 'neural',
          };
          finalNotes = buildDeterministicChangeNotes({
            lang: typed.detectedLanguage,
            sourceFindings: typed.sourceFindings,
            outputFindings: finalOutputFindings,
            sourceMetrics: finalSourceMetrics,
            outputMetrics: finalOutputMetrics,
            sourceRag: typed.ragContext?.sourceAudit,
            outputRag: typed.ragContext?.outputAudit,
            sourceNeural: clientSrcNeural,
            outputNeural: outNeural,
            generatorModel: typed.generatorModel,
            semanticDeAnchored: Boolean(typed.ragContext?.semanticDeAnchored),
            usedPersonalVoice: Boolean(typed.ragContext?.usedPersonalVoice),
          });
          if (
            finalRagContext?.fidelityNote &&
            /HF Space|Tarayıcı Nöral|yüzeysel|heuristic|surface-only/i.test(
              finalRagContext.fidelityNote
            )
          ) {
            finalRagContext = { ...finalRagContext, fidelityNote: undefined };
          }
        } catch {
          // Keep server response unchanged if client detector scoring fails
        }
      }

      setHumanizedText(finalText);
      setSourceMetricsOverride(finalSourceMetrics);
      setOutputMetricsOverride(finalOutputMetrics);
      setSourceFindingsOverride(typed.sourceFindings);
      setOutputFindingsOverride(finalOutputFindings);
      setSourceNeuralAudit(finalSourceNeural);
      setOutputNeuralAudit(finalOutputNeural);
      setGeneratorModel(typed.generatorModel);
      setChangeNotes(finalNotes);
      setRagContext(finalRagContext);

      saveSessionToHistory({
        id: `${Date.now()}`,
        title: documentTitle.trim() || finalText.slice(0, 48),
        sourceText,
        humanizedText: finalText,
        language: humanizeLang,
        register,
        depth,
        engine: typed.engineUsed ?? engine,
        preserveCitations,
        sourceMetrics: finalSourceMetrics,
        outputMetrics: finalOutputMetrics,
        sourceFindings: typed.sourceFindings,
        outputFindings: finalOutputFindings,
        sourceNeuralAudit: finalSourceNeural,
        outputNeuralAudit: finalOutputNeural,
        generatorModel: typed.generatorModel,
        changeNotes: finalNotes,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setErrorMsg(
          appLang === 'tr'
            ? 'İstek zaman aşımına uğradı. Sunucu uyanmış durumda, lütfen tekrar deneyin.'
            : 'Request timed out. The server should now be awake—please try again.'
        );
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unexpected error while humanizing.');
      }
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      setHumanizeStageNote(null);
      setIsHumanizing(false);
    }
  };

  const handleRerollParagraph = async (paragraphIndex: number) => {
    const paragraphs = splitParagraphs(humanizedText);
    const target = paragraphs[paragraphIndex];
    if (!target) return;

    setRerollingParagraphIndex(paragraphIndex);
    setErrorMsg(null);
    try {
      const targetLang = humanizeLang !== 'auto' ? humanizeLang : detectTextLanguage(target);
      const browserHumanizerId: BrowserModelId = targetLang === 'tr' ? 'ekrem-tr' : 'hip-en';
      const useBrowserOpen =
        engine === 'open' &&
        (!neuralCapabilities?.configured ||
          browserModelsRef.current[browserHumanizerId].status === 'ready');

      let rewritten: string;
      if (useBrowserOpen) {
        if (browserHumanizerId === 'ekrem-tr' && hasWebGpu === false) {
          throw new Error(
            appLang === 'tr'
              ? 'Humanizer TR için WebGPU destekli tarayıcı (Chrome veya Edge) gerekir.'
              : 'Humanizer TR requires a WebGPU-capable browser (Chrome or Edge).'
          );
        }
        if (browserModelsRef.current[browserHumanizerId].status !== 'ready') {
          setIsBrowserModelsOpen(true);
          const ok = await handleLoadBrowserModel(browserHumanizerId);
          if (!ok) {
            const rawErr = browserModelsRef.current[browserHumanizerId].error || '';
            throw new Error(
              formatBrowserModelError(rawErr, appLang, browserHumanizerId) ||
                (appLang === 'tr' ? 'Tarayıcı modeli yüklenemedi.' : 'Could not load browser model.')
            );
          }
        }
        const gen = await humanizeWithBrowserModel({
          text: target,
          lang: targetLang,
          depth,
          seed: Math.floor(Math.random() * 1e9),
        });
        rewritten = gen.text;
      } else {
        const res = await fetch(apiUrl('/api/humanize/paragraph'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            paragraph: target,
            language: humanizeLang === 'auto' ? undefined : humanizeLang,
            register,
            engine,
            preserveCitations,
            userVoiceSample: userVoiceSample.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not rewrite paragraph');
        }
        rewritten = data.rewrittenParagraph;
      }

      const nextParagraphs = [...paragraphs];
      nextParagraphs[paragraphIndex] = rewritten;
      setHumanizedText(nextParagraphs.join('\n\n'));
      setOutputMetricsOverride(undefined);
      setOutputFindingsOverride(undefined);
      setOutputNeuralAudit(undefined);
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Failed to rewrite paragraph';
      setErrorMsg(formatBrowserModelError(raw, appLang) || raw);
    } finally {
      setRerollingParagraphIndex(null);
    }
  };

  const handleUploadFile = async (file: File) => {
    setIsParsingFile(true);
    setErrorMsg(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(apiUrl('/api/documents/parse'), {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not read uploaded document.');
      }
      const baseTitle = file.name.replace(/\.[^/.]+$/, '');
      setDocumentTitle(baseTitle);
      setSourceText(data.extractedText);
      setHumanizedText('');
      setSourceMetricsOverride(undefined);
      setOutputMetricsOverride(undefined);
      setChangeNotes([]);
      setActiveSection('studio');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse document.');
    } finally {
      setIsParsingFile(false);
    }
  };

  const handleLoadSession = (session: StudioSession) => {
    setDocumentTitle(session.title);
    setSourceText(session.sourceText);
    setHumanizedText(session.humanizedText);
    setHumanizeLang(session.language);
    setRegister(session.register);
    setDepth(session.depth);
    if (session.engine) setEngine(session.engine);
    setPreserveCitations(session.preserveCitations);
    setSourceMetricsOverride(session.sourceMetrics);
    setOutputMetricsOverride(session.outputMetrics);
    setSourceFindingsOverride(session.sourceFindings);
    setOutputFindingsOverride(session.outputFindings);
    setSourceNeuralAudit(session.sourceNeuralAudit);
    setOutputNeuralAudit(session.outputNeuralAudit);
    setGeneratorModel(session.generatorModel);
    setChangeNotes(session.changeNotes || []);
    setRagContext(session.ragContext);
    setActiveSection('studio');
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => {
      const updated = prev.filter((s) => s.id !== id);
      try {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  };

  const handleSignInDrive = async () => {
    setIsSigningInDrive(true);
    setDriveAuthNotice(null);
    try {
      const res = await signInWithGoogleDrive();
      if (res) {
        setDriveUser(res.user);
        setDriveToken(res.accessToken);
      }
    } catch (err) {
      const code = (err as { code?: string } | null)?.code || '';
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setDriveAuthNotice(
          appLang === 'tr'
            ? `Bu alan adı (${host}) Firebase Auth yetkili alan adlarında tanımlı değil. Google Drive dışa aktarımı için bu adresi Firebase konsolundan ekleyebilir veya uygulamayı yetkili adresten açabilirsiniz.`
            : `This domain (${host}) is not listed in Firebase Auth authorized domains. Add it in Firebase Console or open the app from an authorized host to use Google Drive export.`
        );
      } else {
        setDriveAuthNotice(
          appLang === 'tr'
            ? 'Google oturumu iptal edildi veya açılır pencere engellendi.'
            : 'Google sign-in was cancelled or blocked. Please allow pop-ups and try again.'
        );
      }
    } finally {
      setIsSigningInDrive(false);
    }
  };

  const handleSignOutDrive = async () => {
    await signOutGoogleDrive();
    setDriveUser(null);
    setDriveToken(null);
  };

  const handleDriveTokenExpired = () => {
    clearDriveToken();
    setDriveToken(null);
    setDriveAuthNotice(
      appLang === 'tr'
        ? 'Google Drive oturum süresi doldu. Lütfen yeniden bağlanın.'
        : 'Google Drive session expired. Please sign in again.'
    );
  };

  const t = TRANSLATIONS[appLang];
  const exportableContent = humanizedText.trim() || sourceText.trim();

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F8F6] text-[#18181B] dark:bg-[#0D0D0F] dark:text-[#F4F4F0]">
      <Header
        activeSection={activeSection}
        onNavigate={setActiveSection}
        onOpenExport={() => setIsExportOpen(true)}
        hasExportableText={Boolean(exportableContent)}
        t={t}
      />

      <main className="flex-1">
        {activeSection === 'studio' && (
          <StudioView
            appLang={appLang}
            onChangeAppLang={handleChangeAppLang}
            isDark={isDark}
            onToggleTheme={handleToggleTheme}
            documentTitle={documentTitle}
            onChangeTitle={setDocumentTitle}
            sourceText={sourceText}
            onChangeSourceText={(val) => {
              setSourceText(val);
              setSourceMetricsOverride(undefined);
              setSourceFindingsOverride(undefined);
              setSourceNeuralAudit(undefined);
            }}
            humanizedText={humanizedText}
            onChangeHumanizedText={(val) => {
              setHumanizedText(val);
              setOutputMetricsOverride(undefined);
              setOutputFindingsOverride(undefined);
              setOutputNeuralAudit(undefined);
            }}
            humanizeLang={humanizeLang}
            onChangeHumanizeLang={setHumanizeLang}
            register={register}
            onChangeRegister={setRegister}
            depth={depth}
            onChangeDepth={setDepth}
            engine={engine}
            onChangeEngine={setEngine}
            neuralConfigured={Boolean(neuralCapabilities?.configured)}
            preserveCitations={preserveCitations}
            onChangePreserveCitations={setPreserveCitations}
            userVoiceSample={userVoiceSample}
            onChangeUserVoiceSample={handleChangeVoiceSample}
            isHumanizing={isHumanizing}
            isScanningSource={isScanningSource}
            onScanSource={handleScanSource}
            errorMsg={errorMsg}
            onRunHumanize={handleRunHumanize}
            onUploadFile={handleUploadFile}
            isParsingFile={isParsingFile}
            sourceMetricsOverride={sourceMetricsOverride}
            outputMetricsOverride={outputMetricsOverride}
            sourceFindingsOverride={sourceFindingsOverride}
            outputFindingsOverride={outputFindingsOverride}
            sourceNeuralAudit={sourceNeuralAudit}
            outputNeuralAudit={outputNeuralAudit}
            generatorModel={generatorModel}
            changeNotes={changeNotes}
            ragContext={ragContext}
            onRerollParagraph={handleRerollParagraph}
            rerollingParagraphIndex={rerollingParagraphIndex}
            browserModels={browserModels}
            hasWebGpu={hasWebGpu}
            autoBrowserDetect={autoBrowserDetect}
            onChangeAutoBrowserDetect={handleChangeAutoBrowserDetect}
            onLoadBrowserModel={handleLoadBrowserModel}
            onUnloadBrowserModel={handleUnloadBrowserModel}
            onDeleteBrowserModel={handleDeleteBrowserModel}
            onClearAllBrowserModels={handleClearAllBrowserModels}
            isBrowserModelsOpen={isBrowserModelsOpen}
            onToggleBrowserModelsOpen={() => setIsBrowserModelsOpen((prev) => !prev)}
            onOpenBrowserModels={handleOpenBrowserModels}
            humanizeStageNote={humanizeStageNote}
            t={t}
          />
        )}

        {activeSection === 'documents' && (
          <DocumentsView
            appLang={appLang}
            sessions={sessions}
            onLoadSession={handleLoadSession}
            onDeleteSession={handleDeleteSession}
            onUploadFile={handleUploadFile}
            isParsingFile={isParsingFile}
            driveUser={driveUser}
            driveToken={driveToken}
            isSigningInDrive={isSigningInDrive}
            onSignInDrive={handleSignInDrive}
            onDriveTokenExpired={handleDriveTokenExpired}
            t={t}
          />
        )}

        {activeSection === 'extension' && (
          <ExtensionView appLang={appLang} t={t} />
        )}

        {activeSection === 'opensource' && (
          <OpenSourceView
            appLang={appLang}
            neuralCapabilities={neuralCapabilities}
            onRefreshCapabilities={() => refreshCapabilities(true)}
            onOpenBrowserModels={handleOpenBrowserModels}
            t={t}
          />
        )}
      </main>

      <footer className="mt-16 border-t border-[#E4E4DF] py-6 dark:border-[#27272A]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-[#6B6B68] sm:flex-row sm:px-6 lg:px-8 dark:text-[#A1A1AA]">
          <p>
            Kalem Studio · MIT Open Source License
          </p>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setActiveSection('extension')}
              className="hover:text-[#18181B] cursor-pointer dark:hover:text-[#F4F4F0]"
            >
              {t.nav.extension}
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('opensource')}
              className="hover:text-[#18181B] cursor-pointer dark:hover:text-[#F4F4F0]"
            >
              {t.nav.opensource}
            </button>
          </div>
        </div>
      </footer>

      <ExportDrawer
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        documentTitle={documentTitle}
        onChangeTitle={setDocumentTitle}
        contentToExport={exportableContent}
        driveUser={driveUser}
        driveToken={driveToken}
        isSigningInDrive={isSigningInDrive}
        driveAuthNotice={driveAuthNotice}
        onSignInDrive={handleSignInDrive}
        onSignOutDrive={handleSignOutDrive}
        onDriveTokenExpired={handleDriveTokenExpired}
        t={t}
      />
    </div>
  );
}
