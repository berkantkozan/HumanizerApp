import { Check, ChevronDown, ChevronUp, Cpu, Download, Power, Trash2 } from 'lucide-react';
import { BROWSER_MODEL_SPECS, formatBrowserModelError } from '../lib/browserNeuralConfig';
import type { AppLanguage, BrowserModelId, BrowserModelState } from '../shared/types';

interface BrowserModelsPanelProps {
  appLang: AppLanguage;
  isOpen: boolean;
  onToggleOpen: () => void;
  models: Record<BrowserModelId, BrowserModelState>;
  hasWebGpu: boolean | null;
  autoBrowserDetect: boolean;
  onChangeAutoBrowserDetect: (val: boolean) => void;
  onLoadModel: (id: BrowserModelId) => Promise<boolean>;
  onUnloadModel: (id: BrowserModelId) => Promise<void>;
  onDeleteModel: (id: BrowserModelId) => Promise<void>;
  onClearAll: () => Promise<void>;
}

function formatSize(mb: number): string {
  if (mb >= 1000) return `${(mb / 1000).toFixed(2)} GB`;
  return `${mb} MB`;
}

export function BrowserModelsPanel({
  appLang,
  isOpen,
  onToggleOpen,
  models,
  hasWebGpu,
  autoBrowserDetect,
  onChangeAutoBrowserDetect,
  onLoadModel,
  onUnloadModel,
  onDeleteModel,
  onClearAll,
}: BrowserModelsPanelProps) {
  const readySpecs = BROWSER_MODEL_SPECS.filter((s) => models[s.id].status === 'ready');
  const cachedCount = BROWSER_MODEL_SPECS.filter(
    (s) =>
      models[s.id].status === 'ready' ||
      models[s.id].status === 'cached' ||
      Boolean(models[s.id].cached)
  ).length;
  const loadingSpec = BROWSER_MODEL_SPECS.find((s) => models[s.id].status === 'loading');
  const anyLoading = Boolean(loadingSpec);

  return (
    <div
      id="browser-models-panel"
      className="mt-2.5 rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] dark:border-[#27272A] dark:bg-[#151518]"
    >
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-left text-xs transition-colors hover:bg-[#F8F8F6] cursor-pointer dark:hover:bg-[#1B1B20]"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <Cpu
            className={`h-3.5 w-3.5 shrink-0 ${
              readySpecs.length > 0
                ? 'text-[#15803D] dark:text-[#4ADE80]'
                : cachedCount > 0
                  ? 'text-[#1D4ED8] dark:text-[#3B82F6]'
                  : 'text-[#6B6B68] dark:text-[#A1A1AA]'
            }`}
            aria-hidden="true"
          />
          <span className="font-medium text-[#18181B] dark:text-[#F4F4F0]">
            {appLang === 'tr' ? 'Tarayıcı Nöral Modelleri' : 'In-Browser Neural Models'}
          </span>
          {loadingSpec ? (
            <span className="font-mono-tabular text-[#1D4ED8] dark:text-[#93C5FD]">
              · {loadingSpec.shortLabel}{' '}
              {appLang === 'tr' ? 'indiriliyor' : 'loading'} {models[loadingSpec.id].progress}%
            </span>
          ) : readySpecs.length > 0 ? (
            <span className="font-mono-tabular text-[#15803D] dark:text-[#4ADE80]">
              · {readySpecs.map((s) => s.shortLabel).join(', ')}{' '}
              {appLang === 'tr' ? 'hazır' : 'ready'}
            </span>
          ) : cachedCount > 0 ? (
            <span className="font-mono-tabular text-[#1D4ED8] dark:text-[#93C5FD]">
              · {cachedCount}/{BROWSER_MODEL_SPECS.length}{' '}
              {appLang === 'tr' ? 'önbellekte (indirme gerekmez)' : 'cached (ready offline)'}
            </span>
          ) : (
            <span className="text-[#6B6B68] dark:text-[#A1A1AA]">
              ·{' '}
              {appLang === 'tr'
                ? 'isteğe bağlı · cihazda ücretsiz çalışır, sunucu gerekmez'
                : 'optional · runs free on your device, no server needed'}
            </span>
          )}
        </div>
        {isOpen ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-[#6B6B68] dark:text-[#A1A1AA]" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-[#6B6B68] dark:text-[#A1A1AA]" />
        )}
      </button>

      {isOpen && (
        <div className="border-t border-[#E4E4DF] px-4 py-3.5 dark:border-[#27272A]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#52525B] dark:text-[#A1A1AA]">
            <p className="max-w-3xl leading-relaxed">
              {appLang === 'tr'
                ? 'Modeller yalnızca siz istediğinizde tarayıcınızın önbelleğine bir kez indirilir ve cihazınızda ücretsiz çalışır (sunucu veya kota yok). Her ziyaretçi kendi tarayıcısında bir kez indirir; istemeyenler indirme olmadan Hibrit (Gemini) moduyla devam edebilir.'
                : 'Models are downloaded once into your browser cache only when you choose and run free on your own device (no server or quota). Each visitor caches them once on their own browser; anyone can skip downloading and use Hybrid (Gemini) mode.'}
            </p>
            <label className="inline-flex shrink-0 items-center gap-2 font-medium text-[#18181B] cursor-pointer dark:text-[#D4D4D8]">
              <input
                type="checkbox"
                checked={autoBrowserDetect}
                onChange={(e) => onChangeAutoBrowserDetect(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-[#D4D4D0] accent-[#1D4ED8] dark:accent-[#3B82F6]"
              />
              <span>
                {appLang === 'tr'
                  ? 'Dedektörü otomatik kullan'
                  : 'Auto-use cached detector'}
              </span>
            </label>
          </div>

          {hasWebGpu === false && (
            <p className="mt-2 text-[11px] text-[#92400E] dark:text-[#FCD34D]">
              {appLang === 'tr'
                ? 'Not: Bu tarayıcıda WebGPU algılanmadı. SlopTotal, TMR ve HIP EN CPU (WASM) üzerinde çalışır; yalnızca Türkçe Humanizer TR (1,52 GB) için WebGPU destekli Chrome/Edge gerekir.'
                : 'Note: WebGPU was not detected in this browser. SlopTotal, TMR, and HIP EN run on CPU (WASM); only Humanizer TR (1.52 GB) requires WebGPU (Chrome/Edge).'}
            </p>
          )}

          {anyLoading && (
            <p className="mt-2 text-[11px] text-[#1D4ED8] dark:text-[#93C5FD]">
              {appLang === 'tr'
                ? 'Bellek kullanımını korumak için bir seferde yalnızca bir model indirilir ve yüklenir.'
                : 'Only one model downloads and initializes at a time to stay within browser memory limits.'}
            </p>
          )}

          <div className="mt-3 divide-y divide-[#E4E4DF] rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#0D0D0F]">
            {BROWSER_MODEL_SPECS.map((spec) => {
              const st = models[spec.id];
              const blockedByWebGpu = spec.requiresWebGpu && hasWebGpu === false;
              const isCachedOnDisk =
                st.status === 'ready' || st.status === 'cached' || Boolean(st.cached);

              return (
                <div
                  key={spec.id}
                  className="flex flex-col justify-between gap-3 px-3.5 py-2.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <a
                        href={`https://huggingface.co/${spec.repoId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-[#18181B] hover:text-[#1D4ED8] hover:underline dark:text-[#F4F4F0] dark:hover:text-[#93C5FD]"
                      >
                        {appLang === 'tr' ? spec.titleTr : spec.titleEn}
                      </a>
                      <span className="font-mono-tabular text-[11px] text-[#6B6B68] dark:text-[#A1A1AA]">
                        {formatSize(spec.sizeMb)} · {spec.license} ·{' '}
                        {appLang === 'tr' ? spec.runtimeLabelTr : spec.runtimeLabelEn}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
                      {appLang === 'tr' ? spec.noteTr : spec.noteEn}
                    </p>
                    {st.status === 'loading' && (
                      <div className="mt-1.5 flex items-center gap-2.5">
                        <div className="h-1.5 w-44 max-w-full overflow-hidden rounded-full bg-[#E4E4DF] dark:bg-[#27272A]">
                          <div
                            className="h-full rounded-full bg-[#1D4ED8] transition-all duration-150 dark:bg-[#3B82F6]"
                            style={{ width: `${Math.max(4, st.progress)}%` }}
                          />
                        </div>
                        <span className="font-mono-tabular text-[11px] text-[#1D4ED8] dark:text-[#93C5FD]">
                          {st.progress}%
                          {st.loadedMb !== undefined && st.totalMb
                            ? ` · ${st.loadedMb}/${st.totalMb} MB`
                            : st.file
                              ? ` · ${st.file}`
                              : ''}
                        </span>
                      </div>
                    )}
                    {st.status === 'error' && st.error && (
                      <p className="mt-1 text-[11px] text-[#B91C1C] dark:text-[#FCA5A5]">
                        {formatBrowserModelError(st.error, appLang, spec.id)}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {st.status === 'ready' ? (
                      <>
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#15803D]/30 bg-[#15803D]/10 px-2.5 py-1 text-[11px] font-medium text-[#15803D] dark:border-[#4ADE80]/30 dark:bg-[#4ADE80]/10 dark:text-[#4ADE80]">
                          <Check className="h-3 w-3" aria-hidden="true" />
                          <span>
                            {appLang === 'tr' ? 'Hazır' : 'Ready'}
                            {st.backend ? ` (${st.backend.toUpperCase()})` : ''}
                          </span>
                        </span>
                        <button
                          type="button"
                          disabled={anyLoading}
                          onClick={() => onUnloadModel(spec.id)}
                          title={
                            appLang === 'tr'
                              ? 'Bellekten (RAM) boşalt — indirilen dosya önbellekte kalır'
                              : 'Unload from RAM — keeps downloaded file cached'
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-[#E4E4DF] bg-white px-2 py-1 text-[11px] font-medium text-[#52525B] transition-colors hover:border-[#A1A1AA] hover:text-[#18181B] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer dark:border-[#27272A] dark:bg-[#151518] dark:text-[#A1A1AA] dark:hover:border-[#52525B] dark:hover:text-[#F4F4F0]"
                        >
                          <Power className="h-3 w-3" aria-hidden="true" />
                          <span>{appLang === 'tr' ? 'Boşalt' : 'Unload'}</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={anyLoading || blockedByWebGpu}
                        onClick={() => onLoadModel(spec.id)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#E4E4DF] bg-white px-2.5 py-1 text-xs font-medium text-[#18181B] transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer dark:border-[#27272A] dark:bg-[#151518] dark:text-[#F4F4F0] dark:hover:border-[#3B82F6] dark:hover:text-[#93C5FD]"
                      >
                        <Download className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {st.status === 'loading'
                            ? `${st.progress}%`
                            : st.status === 'cached'
                              ? appLang === 'tr'
                                ? 'Belleğe Yükle'
                                : 'Load Cached'
                              : st.status === 'error'
                                ? appLang === 'tr'
                                  ? 'Tekrar Dene'
                                  : 'Retry'
                                : appLang === 'tr'
                                  ? 'İndir'
                                  : 'Download'}
                        </span>
                      </button>
                    )}

                    {isCachedOnDisk && st.status !== 'loading' && (
                      <button
                        type="button"
                        disabled={anyLoading}
                        onClick={() => onDeleteModel(spec.id)}
                        title={
                          appLang === 'tr' ? 'Tarayıcı önbelleğinden sil' : 'Remove from browser cache'
                        }
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#6B6B68] transition-colors hover:text-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer dark:text-[#A1A1AA] dark:hover:text-[#F87171]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {cachedCount > 0 && (
            <div className="mt-2.5 flex justify-end">
              <button
                type="button"
                disabled={anyLoading}
                onClick={onClearAll}
                className="text-[11px] font-medium text-[#6B6B68] hover:text-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer dark:text-[#A1A1AA] dark:hover:text-[#F87171]"
              >
                {appLang === 'tr' ? 'Tüm model önbelleğini temizle' : 'Clear all cached models'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
