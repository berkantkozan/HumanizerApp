import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileUp,
  Moon,
  PenLine,
  RefreshCw,
  Sun,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { diffWords } from 'diff';
import { useMemo, useRef, useState } from 'react';
import { BrowserModelsPanel } from './BrowserModelsPanel';
import { getModelSpec } from '../lib/browserNeuralConfig';
import type { Translations } from '../lib/i18n';
import { SAMPLE_PRESETS } from '../lib/presets';
import { EMPIRICAL_PROFILES } from '../shared/corpusProfiles';
import {
  analyzeStylometry,
  extractVoiceFingerprint,
  splitParagraphs,
} from '../shared/stylometry';
import type {
  AppLanguage,
  BrowserModelId,
  BrowserModelState,
  HumanizeEngine,
  HumanizeLanguage,
  NeuralAuditSnapshot,
  OutputViewMode,
  PatternFinding,
  RagContextSummary,
  RewriteChangeNote,
  RewriteDepth,
  StylometricMetrics,
  WritingRegister,
} from '../shared/types';

interface StudioViewProps {
  appLang: AppLanguage;
  onChangeAppLang: (lang: AppLanguage) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  documentTitle: string;
  onChangeTitle: (title: string) => void;
  sourceText: string;
  onChangeSourceText: (text: string) => void;
  humanizedText: string;
  onChangeHumanizedText: (text: string) => void;
  humanizeLang: HumanizeLanguage;
  onChangeHumanizeLang: (lang: HumanizeLanguage) => void;
  register: WritingRegister;
  onChangeRegister: (reg: WritingRegister) => void;
  depth: RewriteDepth;
  onChangeDepth: (depth: RewriteDepth) => void;
  engine: HumanizeEngine;
  onChangeEngine: (engine: HumanizeEngine) => void;
  neuralConfigured: boolean;
  preserveCitations: boolean;
  onChangePreserveCitations: (val: boolean) => void;
  userVoiceSample: string;
  onChangeUserVoiceSample: (val: string) => void;
  isHumanizing: boolean;
  isScanningSource: boolean;
  onScanSource: () => Promise<void>;
  errorMsg: string | null;
  onRunHumanize: () => Promise<void>;
  onUploadFile: (file: File) => Promise<void>;
  isParsingFile: boolean;
  sourceMetricsOverride?: StylometricMetrics;
  outputMetricsOverride?: StylometricMetrics;
  sourceFindingsOverride?: PatternFinding[];
  outputFindingsOverride?: PatternFinding[];
  sourceNeuralAudit?: NeuralAuditSnapshot;
  outputNeuralAudit?: NeuralAuditSnapshot;
  generatorModel?: string;
  changeNotes: RewriteChangeNote[];
  ragContext?: RagContextSummary;
  onRerollParagraph: (paragraphIndex: number) => Promise<void>;
  rerollingParagraphIndex: number | null;
  browserModels: Record<BrowserModelId, BrowserModelState>;
  hasWebGpu: boolean | null;
  autoBrowserDetect: boolean;
  onChangeAutoBrowserDetect: (val: boolean) => void;
  onLoadBrowserModel: (id: BrowserModelId) => Promise<boolean>;
  onUnloadBrowserModel: (id: BrowserModelId) => Promise<void>;
  onDeleteBrowserModel: (id: BrowserModelId) => Promise<void>;
  onClearAllBrowserModels: () => Promise<void>;
  isBrowserModelsOpen: boolean;
  onToggleBrowserModelsOpen: () => void;
  onOpenBrowserModels: () => void;
  humanizeStageNote: string | null;
  t: Translations;
}

export function StudioView({
  appLang,
  onChangeAppLang,
  isDark,
  onToggleTheme,
  documentTitle,
  onChangeTitle,
  sourceText,
  onChangeSourceText,
  humanizedText,
  onChangeHumanizedText,
  humanizeLang,
  onChangeHumanizeLang,
  register,
  onChangeRegister,
  depth,
  onChangeDepth,
  engine,
  onChangeEngine,
  neuralConfigured,
  preserveCitations,
  onChangePreserveCitations,
  userVoiceSample,
  onChangeUserVoiceSample,
  isHumanizing,
  isScanningSource,
  onScanSource,
  errorMsg,
  onRunHumanize,
  onUploadFile,
  isParsingFile,
  sourceMetricsOverride,
  outputMetricsOverride,
  sourceFindingsOverride,
  outputFindingsOverride,
  sourceNeuralAudit,
  outputNeuralAudit,
  generatorModel,
  changeNotes,
  ragContext,
  onRerollParagraph,
  rerollingParagraphIndex,
  browserModels,
  hasWebGpu,
  autoBrowserDetect,
  onChangeAutoBrowserDetect,
  onLoadBrowserModel,
  onUnloadBrowserModel,
  onDeleteBrowserModel,
  onClearAllBrowserModels,
  isBrowserModelsOpen,
  onToggleBrowserModelsOpen,
  onOpenBrowserModels,
  humanizeStageNote,
  t,
}: StudioViewProps) {
  const [outputView, setOutputView] = useState<OutputViewMode>('clean');
  const [copied, setCopied] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);
  const [selectedFinding, setSelectedFinding] = useState<PatternFinding | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const forcedLang = humanizeLang === 'auto' ? undefined : humanizeLang;

  const liveSourceAudit = useMemo(
    () => analyzeStylometry(sourceText, forcedLang),
    [sourceText, forcedLang]
  );

  const liveOutputAudit = useMemo(
    () => analyzeStylometry(humanizedText, forcedLang, sourceText),
    [humanizedText, forcedLang, sourceText]
  );

  const voiceFingerprint = useMemo(
    () => extractVoiceFingerprint(userVoiceSample),
    [userVoiceSample]
  );
  const isVoiceActive = Boolean(voiceFingerprint && userVoiceSample.trim().length >= 120);

  const sourceMetrics = sourceMetricsOverride ?? liveSourceAudit.metrics;
  const outputMetrics = humanizedText.trim()
    ? outputMetricsOverride ?? liveOutputAudit.metrics
    : undefined;
  const sourceFindings = sourceFindingsOverride ?? liveSourceAudit.findings;
  const outputFindings = humanizedText.trim()
    ? outputFindingsOverride ?? liveOutputAudit.findings
    : [];

  const diffTokens = useMemo(() => {
    if (outputView !== 'diff' || !humanizedText.trim()) return [];
    return diffWords(sourceText, humanizedText);
  }, [outputView, sourceText, humanizedText]);

  const outputParagraphs = useMemo(() => splitParagraphs(humanizedText), [humanizedText]);

  const handleCopy = async () => {
    if (!humanizedText.trim()) return;
    await navigator.clipboard.writeText(humanizedText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await onUploadFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await onUploadFile(file);
    }
  };

  const getRiskDescriptor = (pct: number) => {
    if (pct <= 32) {
      return {
        label: t.metrics.lowRiskLabel,
        textClass: 'text-[#15803D] dark:text-[#4ADE80]',
      };
    }
    if (pct <= 58) {
      return {
        label: t.metrics.moderateRiskLabel,
        textClass: 'text-[#B45309] dark:text-[#FBBF24]',
      };
    }
    return {
      label: t.metrics.highRiskLabel,
      textClass: 'text-[#B91C1C] dark:text-[#F87171]',
    };
  };

  const renderHighlightedAuditText = (text: string, findings: PatternFinding[]) => {
    const phraseFindings = findings.filter(
      (f) =>
        f.category !== 'uniform_rhythm' &&
        f.category !== 'comma_density' &&
        f.category !== 'uniform_openers'
    );
    if (!phraseFindings.length) {
      return <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{text}</p>;
    }
    const uniquePhrases = Array.from(
      new Set(phraseFindings.map((f) => f.phrase).filter((p) => p.length > 2))
    ).sort((a, b) => b.length - a.length);

    if (!uniquePhrases.length) {
      return <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{text}</p>;
    }

    const escaped = uniquePhrases.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = new RegExp(`(${escaped.join('|')})`, 'giu');
    const parts = text.split(regex);
    const locale = sourceMetrics.detectedLanguage === 'tr' ? 'tr-TR' : 'en-US';

    return (
      <p className="whitespace-pre-wrap text-[15px] leading-relaxed">
        {parts.map((part, idx) => {
          const match = phraseFindings.find(
            (f) => f.phrase.toLocaleLowerCase(locale) === part.toLocaleLowerCase(locale)
          );
          if (!match) return <span key={idx}>{part}</span>;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => setSelectedFinding(match)}
              className="mx-0.5 inline rounded bg-[#B45309]/15 px-1 py-0.5 text-left font-medium text-[#92400E] underline decoration-[#B45309]/50 decoration-dotted underline-offset-4 transition-colors hover:bg-[#B45309]/25 cursor-pointer dark:bg-[#F59E0B]/20 dark:text-[#FCD34D] dark:hover:bg-[#F59E0B]/30"
            >
              {part}
            </button>
          );
        })}
      </p>
    );
  };

  const activeProfile = EMPIRICAL_PROFILES[outputMetrics?.detectedLanguage ?? sourceMetrics.detectedLanguage];
  const rebuiltPct =
    outputMetrics?.sourceOverlapPct !== undefined
      ? Math.max(0, 100 - outputMetrics.sourceOverlapPct)
      : undefined;

  const docLevelFindings = outputFindings.filter(
    (f) =>
      f.category === 'uniform_rhythm' ||
      f.category === 'comma_density' ||
      f.category === 'uniform_openers'
  );

  const targetLang: 'tr' | 'en' =
    humanizeLang === 'auto' ? sourceMetrics.detectedLanguage : humanizeLang;
  const activeOpenSpec = getModelSpec(targetLang === 'tr' ? 'ekrem-tr' : 'hip-en');
  const activeOpenState = browserModels[activeOpenSpec.id];
  const openBlockedByWebGpu =
    engine === 'open' && !neuralConfigured && targetLang === 'tr' && hasWebGpu === false;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Editorial Hero Lead */}
      <div className="flex flex-col justify-between gap-6 border-b border-[#E4E4DF] pb-7 lg:flex-row lg:items-end dark:border-[#27272A]">
        <div className="max-w-3xl">
          <h1
            className="font-display text-3xl font-semibold tracking-tight text-[#18181B] sm:text-4xl dark:text-[#F4F4F0]"
            style={{ textWrap: 'balance' }}
          >
            {t.hero.headline}
          </h1>
          <p className="mt-2.5 text-base leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
            {t.hero.subhead}
          </p>
        </div>

        {/* Workspace utility controls: UI Language (TR/EN) & Theme Switch */}
        <div className="flex items-center gap-2.5 self-start lg:self-end shrink-0">
          <div
            className="inline-flex items-center rounded-lg border border-[#E4E4DF] bg-[#FFFFFF] p-0.5 dark:border-[#27272A] dark:bg-[#151518]"
            role="group"
            aria-label="Interface language"
          >
            <button
              type="button"
              onClick={() => onChangeAppLang('tr')}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                appLang === 'tr'
                  ? 'bg-[#18181B] text-white dark:bg-[#F4F4F0] dark:text-[#0D0D0F]'
                  : 'text-[#6B6B68] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F0]'
              }`}
            >
              TR
            </button>
            <button
              type="button"
              onClick={() => onChangeAppLang('en')}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                appLang === 'en'
                  ? 'bg-[#18181B] text-white dark:bg-[#F4F4F0] dark:text-[#0D0D0F]'
                  : 'text-[#6B6B68] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F0]'
              }`}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E4E4DF] bg-[#FFFFFF] text-[#18181B] transition-colors hover:bg-[#F2F2EE] cursor-pointer dark:border-[#27272A] dark:bg-[#151518] dark:text-[#F4F4F0] dark:hover:bg-[#1E1E24]"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Workspace Controls Toolbar */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] p-4 dark:border-[#27272A] dark:bg-[#151518]">
        <div className="flex flex-wrap items-center gap-3">
          {/* Output Language */}
          <div className="flex items-center gap-2">
            <label
              htmlFor="humanize-lang"
              className="text-xs font-medium text-[#6B6B68] dark:text-[#A1A1AA] whitespace-nowrap"
            >
              {t.toolbar.outputLang}
            </label>
            <select
              id="humanize-lang"
              value={humanizeLang}
              onChange={(e) => onChangeHumanizeLang(e.target.value as HumanizeLanguage)}
              className="rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] px-2.5 py-1.5 text-xs font-medium text-[#18181B] focus:border-[#1D4ED8] focus:outline-none dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#F4F4F0]"
            >
              <option value="auto">{t.toolbar.auto}</option>
              <option value="tr">{t.toolbar.turkish}</option>
              <option value="en">{t.toolbar.english}</option>
            </select>
          </div>

          {/* Register */}
          <div className="flex items-center gap-2">
            <label
              htmlFor="writing-register"
              className="text-xs font-medium text-[#6B6B68] dark:text-[#A1A1AA] whitespace-nowrap"
            >
              {t.toolbar.register}
            </label>
            <select
              id="writing-register"
              value={register}
              onChange={(e) => onChangeRegister(e.target.value as WritingRegister)}
              className="rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] px-2.5 py-1.5 text-xs font-medium text-[#18181B] focus:border-[#1D4ED8] focus:outline-none dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#F4F4F0]"
            >
              <option value="academic">{t.toolbar.registers.academic}</option>
              <option value="editorial">{t.toolbar.registers.editorial}</option>
              <option value="technical">{t.toolbar.registers.technical}</option>
              <option value="conversational">{t.toolbar.registers.conversational}</option>
            </select>
          </div>

          {/* Depth segmented control */}
          <div className="flex items-center gap-1 rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] p-0.5 dark:border-[#27272A] dark:bg-[#0D0D0F]">
            {(['light', 'balanced', 'deep'] as const).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => onChangeDepth(level)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  depth === level
                    ? 'bg-white text-[#18181B] shadow-xs dark:bg-[#27272A] dark:text-[#F4F4F0]'
                    : 'text-[#6B6B68] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F0]'
                }`}
              >
                {t.toolbar.depths[level]}
              </button>
            ))}
          </div>

          {/* Engine segmented control: Hybrid (Gemini + neural loop) vs Open Model (browser or optional server) */}
          <div
            className="flex items-center gap-1 rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] p-0.5 dark:border-[#27272A] dark:bg-[#0D0D0F]"
            role="group"
            aria-label={appLang === 'tr' ? 'Yazım motoru' : 'Rewrite engine'}
          >
            {(
              [
                { id: 'hybrid', label: t.toolbar.engineHybrid },
                { id: 'open', label: t.toolbar.engineOpen },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeEngine(item.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  engine === item.id
                    ? 'bg-white text-[#18181B] shadow-xs dark:bg-[#27272A] dark:text-[#F4F4F0]'
                    : 'text-[#6B6B68] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F0]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Preserve Citations */}
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#52525B] cursor-pointer dark:text-[#D4D4D8] whitespace-nowrap">
            <input
              type="checkbox"
              checked={preserveCitations}
              onChange={(e) => onChangePreserveCitations(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#D4D4D0] accent-[#1D4ED8] dark:accent-[#3B82F6]"
            />
            <span>{t.toolbar.preserveCitations}</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Sample Presets */}
          <select
            aria-label={t.toolbar.presets}
            value=""
            onChange={(e) => {
              const preset = SAMPLE_PRESETS.find((p) => p.id === e.target.value);
              if (preset) {
                onChangeSourceText(preset.text);
                onChangeTitle(appLang === 'tr' ? preset.titleTr : preset.titleEn);
                onChangeHumanizeLang(preset.language);
                onChangeRegister(preset.register);
              }
            }}
            className="rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] px-2.5 py-2 text-xs font-medium text-[#52525B] focus:border-[#1D4ED8] focus:outline-none dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#D4D4D8]"
          >
            <option value="" disabled>
              {t.toolbar.presets}
            </option>
            <option value="tr-academic">{t.toolbar.presetTrAcademic}</option>
            <option value="tr-lit">{t.toolbar.presetTrLit}</option>
            <option value="en-essay">{t.toolbar.presetEnEssay}</option>
          </select>

          <button
            type="button"
            onClick={onRunHumanize}
            disabled={isHumanizing || !sourceText.trim() || openBlockedByWebGpu}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
          >
            <PenLine className="h-4 w-4" aria-hidden="true" />
            <span>{isHumanizing ? t.toolbar.humanizing : t.toolbar.humanizeCta}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {engine === 'open' && !neuralConfigured && (
        <div
          className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
            openBlockedByWebGpu
              ? 'border-[#D97706]/35 bg-[#FEF3C7]/55 text-[#78350F] dark:border-[#F59E0B]/30 dark:bg-[#451A03]/35 dark:text-[#FDE68A]'
              : 'border-[#1D4ED8]/25 bg-[#EFF6FF]/65 text-[#1E3A8A] dark:border-[#3B82F6]/25 dark:bg-[#1E3A8A]/20 dark:text-[#BFDBFE]'
          }`}
        >
          <span>
            {openBlockedByWebGpu
              ? appLang === 'tr'
                ? 'Türkçe Açık Model (Humanizer TR · 1,52 GB) için WebGPU destekli güncel Chrome veya Edge gerekir. İndirme olmadan Hibrit (Gemini) moduyla devam edebilirsiniz.'
                : 'Turkish Open Model (Humanizer TR · 1.52 GB) requires a WebGPU-capable browser (recent Chrome or Edge). Use Hybrid (Gemini) mode without downloading.'
              : appLang === 'tr'
                ? `Açık Model tarayıcınızda ücretsiz çalışır: ${
                    targetLang === 'tr'
                      ? 'Humanizer TR · Qwen3-1.7B (1,52 GB, WebGPU)'
                      : 'HIP Qwen3-0.6B (371 MB, WebGPU / WASM)'
                  } — ${
                    activeOpenState.status === 'ready'
                      ? 'bellekte hazır.'
                      : activeOpenState.status === 'cached'
                        ? 'önbellekte hazır (tekrar indirilmez).'
                        : 'ilk çalıştırmada tarayıcınıza bir kez indirilir.'
                  }`
                : `Open Model runs free inside your browser: ${
                    targetLang === 'tr'
                      ? 'Humanizer TR · Qwen3-1.7B (1.52 GB, WebGPU)'
                      : 'HIP Qwen3-0.6B (371 MB, WebGPU / WASM)'
                  } — ${
                    activeOpenState.status === 'ready'
                      ? 'ready in memory.'
                      : activeOpenState.status === 'cached'
                        ? 'cached locally (no re-download).'
                        : 'downloads once into your browser cache on first run.'
                  }`}
          </span>
          <div className="flex items-center gap-3 shrink-0">
            {openBlockedByWebGpu && (
              <button
                type="button"
                onClick={() => onChangeEngine('hybrid')}
                className="font-semibold underline underline-offset-2 cursor-pointer hover:opacity-80"
              >
                {appLang === 'tr' ? 'Hibrit moda geç' : 'Switch to Hybrid'}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenBrowserModels}
              className="font-semibold underline underline-offset-2 cursor-pointer hover:opacity-80"
            >
              {appLang === 'tr' ? 'Modelleri yönet →' : 'Manage models →'}
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Personal Voice Sample (injected as primary human RAG exemplar) */}
      <div className="mt-3 rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] dark:border-[#27272A] dark:bg-[#151518]">
        <button
          type="button"
          onClick={() => setIsVoiceOpen((prev) => !prev)}
          aria-expanded={isVoiceOpen}
          className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-xs transition-colors hover:bg-[#F8F8F6] rounded-xl cursor-pointer dark:hover:bg-[#1B1B20]"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <UserCheck
              className={`h-3.5 w-3.5 shrink-0 ${
                isVoiceActive
                  ? 'text-[#15803D] dark:text-[#4ADE80]'
                  : 'text-[#6B6B68] dark:text-[#A1A1AA]'
              }`}
              aria-hidden="true"
            />
            <span className="font-medium text-[#18181B] dark:text-[#F4F4F0]">
              {t.editor.voiceToggle}
            </span>
            {isVoiceActive && voiceFingerprint ? (
              <span className="font-mono-tabular text-[#15803D] dark:text-[#4ADE80]">
                · {t.editor.voiceActive} ({voiceFingerprint.wordCount}{' '}
                {appLang === 'tr' ? 'kel.' : 'w'} · CV {voiceFingerprint.sentenceLengthCV} ·{' '}
                {voiceFingerprint.detectedLanguage.toUpperCase()})
              </span>
            ) : (
              <span className="text-[#6B6B68] dark:text-[#A1A1AA]">
                · {appLang === 'tr' ? 'isteğe bağlı · RAG birincil referansı' : 'optional · primary RAG exemplar'}
              </span>
            )}
          </div>
          {isVoiceOpen ? (
            <ChevronUp className="h-4 w-4 text-[#6B6B68] shrink-0 dark:text-[#A1A1AA]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#6B6B68] shrink-0 dark:text-[#A1A1AA]" />
          )}
        </button>

        {isVoiceOpen && (
          <div className="border-t border-[#E4E4DF] px-4 py-3.5 dark:border-[#27272A]">
            <textarea
              value={userVoiceSample}
              onChange={(e) => onChangeUserVoiceSample(e.target.value)}
              placeholder={t.editor.voicePlaceholder}
              rows={4}
              maxLength={6000}
              className="w-full resize-y rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] p-3 text-sm leading-relaxed text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#1D4ED8] focus:outline-none dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#F4F4F0] dark:placeholder:text-[#52525B]"
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
              <span>
                {userVoiceSample.trim() && !isVoiceActive
                  ? t.editor.voiceTooShort
                  : isVoiceActive && voiceFingerprint
                    ? `${appLang === 'tr' ? 'Ölçülen ritim' : 'Measured fingerprint'}: ${
                        voiceFingerprint.avgSentenceLength
                      } ${appLang === 'tr' ? 'kel./cümle' : 'w/sent'} · σ ${
                        voiceFingerprint.sentenceBurstinessStdDev
                      } · CV ${voiceFingerprint.sentenceLengthCV} · ${
                        voiceFingerprint.commaPer100
                      } ${appLang === 'tr' ? 'virgül/100w' : 'commas/100w'}`
                    : t.editor.voiceHint}
              </span>
              {userVoiceSample.trim() && (
                <button
                  type="button"
                  onClick={() => onChangeUserVoiceSample('')}
                  className="font-medium text-[#6B6B68] hover:text-[#B91C1C] cursor-pointer dark:text-[#A1A1AA] dark:hover:text-[#F87171]"
                >
                  {t.editor.voiceClear}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Opt-In In-Browser Neural Models (WebGPU / WASM) */}
      <BrowserModelsPanel
        appLang={appLang}
        isOpen={isBrowserModelsOpen}
        onToggleOpen={onToggleBrowserModelsOpen}
        models={browserModels}
        hasWebGpu={hasWebGpu}
        autoBrowserDetect={autoBrowserDetect}
        onChangeAutoBrowserDetect={onChangeAutoBrowserDetect}
        onLoadModel={onLoadBrowserModel}
        onUnloadModel={onUnloadBrowserModel}
        onDeleteModel={onDeleteBrowserModel}
        onClearAll={onClearAllBrowserModels}
      />

      {errorMsg && (
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#B91C1C]/30 bg-[#B91C1C]/8 px-4 py-3 text-sm text-[#B91C1C] dark:border-[#EF4444]/30 dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Split-Pane Editorial Studio */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`mt-4 grid grid-cols-1 overflow-hidden rounded-xl border bg-[#FFFFFF] transition-colors lg:grid-cols-2 dark:bg-[#151518] ${
          isDragging
            ? 'border-[#1D4ED8] dark:border-[#3B82F6]'
            : 'border-[#E4E4DF] dark:border-[#27272A]'
        }`}
      >
        {/* Left Pane: Source Draft */}
        <div className="flex flex-col border-b border-[#E4E4DF] lg:border-r lg:border-b-0 dark:border-[#27272A]">
          <div className="flex items-center justify-between gap-3 border-b border-[#E4E4DF] px-5 py-3 dark:border-[#27272A]">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="text-xs font-semibold text-[#6B6B68] whitespace-nowrap dark:text-[#A1A1AA]">
                {t.editor.sourceLabel}
              </span>
              <span className="text-[#D4D4D0] dark:text-[#3F3F46]" aria-hidden="true">
                /
              </span>
              <input
                type="text"
                value={documentTitle}
                onChange={(e) => onChangeTitle(e.target.value)}
                placeholder={t.editor.docTitlePlaceholder}
                className="min-w-0 flex-1 bg-transparent text-sm font-medium text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none dark:text-[#F4F4F0] dark:placeholder:text-[#52525B]"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.md"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isParsingFile}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E4E4DF] px-2.5 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:bg-[#F8F8F6] whitespace-nowrap shrink-0 cursor-pointer dark:border-[#27272A] dark:text-[#F4F4F0] dark:hover:bg-[#1E1E24]"
              >
                <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isParsingFile ? t.editor.parsingFile : t.editor.uploadFile}</span>
              </button>

              {sourceText && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeSourceText('');
                    onChangeHumanizedText('');
                  }}
                  title={t.editor.clearText}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-[#6B6B68] transition-colors hover:text-[#B91C1C] whitespace-nowrap shrink-0 cursor-pointer dark:text-[#A1A1AA] dark:hover:text-[#F87171]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{t.editor.clearText}</span>
                </button>
              )}
            </div>
          </div>

          <div className="relative flex-1">
            <textarea
              value={sourceText}
              onChange={(e) => onChangeSourceText(e.target.value)}
              placeholder={t.editor.pastePlaceholder}
              rows={16}
              className="h-full min-h-[380px] w-full resize-none bg-transparent p-5 text-[15px] leading-[1.7] text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none dark:text-[#F4F4F0] dark:placeholder:text-[#52525B]"
            />
            {isDragging && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#1D4ED8]/8 backdrop-blur-[1px]">
                <p className="rounded-lg border border-[#1D4ED8]/30 bg-white px-4 py-2 text-sm font-medium text-[#1D4ED8] dark:bg-[#151518] dark:text-[#93C5FD]">
                  {t.editor.dropHint}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4E4DF] px-5 py-2.5 text-xs text-[#6B6B68] dark:border-[#27272A] dark:text-[#A1A1AA]">
            <div className="flex flex-wrap items-center gap-2 font-mono-tabular">
              <span>{sourceMetrics.wordCount} {appLang === 'tr' ? 'kelime' : 'words'}</span>
              <span aria-hidden="true">·</span>
              <span>{sourceMetrics.sentenceCount} {appLang === 'tr' ? 'cümle' : 'sentences'}</span>
              <span aria-hidden="true">·</span>
              <span>{sourceMetrics.detectedLanguage.toUpperCase()}</span>
            </div>
            {sourceMetrics.wordCount > 0 && (
              <div className="flex items-center gap-2 font-mono-tabular">
                <span>
                  {t.metrics.patternHits}: {sourceFindings.length}
                </span>
                <span aria-hidden="true">·</span>
                <span className={getRiskDescriptor(sourceMetrics.estimatedAiSignalPct).textClass}>
                  {sourceMetrics.estimatedAiSignalPct}%
                  {sourceMetrics.scoreSource === 'neural'
                    ? appLang === 'tr'
                      ? ' (nöral)'
                      : ' (neural)'
                    : ''}
                </span>
                {sourceMetrics.wordCount >= 15 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={onScanSource}
                      disabled={isScanningSource || isHumanizing}
                      className="font-sans font-medium text-[#1D4ED8] hover:underline disabled:opacity-50 cursor-pointer dark:text-[#93C5FD]"
                    >
                      {isScanningSource ? t.toolbar.scanning : t.toolbar.scanSource}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Pane: Humanized Output */}
        <div className="flex flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-[#E4E4DF] px-4 py-3 dark:border-[#27272A]">
            <div className="flex items-center gap-0.5 overflow-x-auto rounded-lg bg-[#F8F8F6] p-0.5 dark:bg-[#0D0D0F]">
              {(
                [
                  { id: 'clean', label: t.editor.viewClean },
                  { id: 'diff', label: t.editor.viewDiff },
                  { id: 'audit', label: t.editor.viewAudit },
                  { id: 'rag', label: t.editor.viewRag },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setOutputView(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    outputView === tab.id
                      ? 'bg-white text-[#18181B] shadow-xs dark:bg-[#27272A] dark:text-[#F4F4F0]'
                      : 'text-[#6B6B68] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F0]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleCopy}
              disabled={!humanizedText.trim()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E4E4DF] px-2.5 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:bg-[#F8F8F6] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer dark:border-[#27272A] dark:text-[#F4F4F0] dark:hover:bg-[#1E1E24]"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#15803D] dark:text-[#4ADE80]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copied ? t.editor.copied : t.editor.copyOutput}</span>
            </button>
          </div>

          <div className="flex-1">
            {isHumanizing ? (
              <div className="space-y-4 p-5" aria-busy="true">
                <p className="text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
                  {humanizeStageNote
                    ? humanizeStageNote
                    : engine === 'open'
                      ? !neuralConfigured
                        ? appLang === 'tr'
                          ? 'Açık ağırlıklı model tarayıcınızda çalışıyor — cihaz donanımına göre 15–60 saniye sürebilir...'
                          : 'The open-weight model is running inside your browser—this may take 15–60 seconds depending on your device...'
                        : appLang === 'tr'
                          ? 'Açık ağırlıklı model sunucuda metni yeniden yazıyor ve nöral dedektörle doğruluyor — CPU üzerinde 30–60 saniye sürebilir...'
                          : 'The open-weight model is rewriting your draft on the server and verifying with neural detectors—this may take 30–60 seconds on CPU...'
                      : appLang === 'tr'
                        ? 'Metin taranıyor, RAG referansları alınıyor ve doğal insan ritmiyle yeniden kuruluyor...'
                        : 'Scanning text, retrieving style exemplars, and drafting natural prose...'}
                </p>
                <div className="h-4 w-11/12 animate-pulse rounded bg-[#E4E4DF] dark:bg-[#27272A]" />
                <div className="h-4 w-full animate-pulse rounded bg-[#E4E4DF] dark:bg-[#27272A]" />
                <div className="h-4 w-4/5 animate-pulse rounded bg-[#E4E4DF] dark:bg-[#27272A]" />
                <div className="pt-3" />
                <div className="h-4 w-10/12 animate-pulse rounded bg-[#E4E4DF] dark:bg-[#27272A]" />
                <div className="h-4 w-full animate-pulse rounded bg-[#E4E4DF] dark:bg-[#27272A]" />
                <div className="h-4 w-3/4 animate-pulse rounded bg-[#E4E4DF] dark:bg-[#27272A]" />
              </div>
            ) : outputView === 'rag' ? (
              <div className="max-h-[460px] min-h-[380px] space-y-5 overflow-y-auto p-5 text-[#18181B] dark:text-[#F4F4F0]">
                {!ragContext ? (
                  <div className="space-y-3">
                    {(sourceNeuralAudit || outputNeuralAudit || generatorModel) && (
                      <div className="border-b border-[#E4E4DF] pb-3 dark:border-[#27272A]">
                        {(sourceNeuralAudit || outputNeuralAudit) && (
                          <p className="font-mono-tabular text-xs text-[#1D4ED8] dark:text-[#93C5FD]">
                            {(outputNeuralAudit ?? sourceNeuralAudit)!.runtime === 'browser'
                              ? appLang === 'tr'
                                ? 'Tarayıcı nöral dedektörü'
                                : 'In-browser neural detector'
                              : appLang === 'tr'
                                ? 'Nöral dedektör'
                                : 'Neural detectors'}
                            :{' '}
                            {(outputNeuralAudit ?? sourceNeuralAudit)!.engines
                              .map((eng) => {
                                const prev = sourceNeuralAudit?.engines.find(
                                  (s) => s.label === eng.label
                                );
                                return prev && outputNeuralAudit
                                  ? `${eng.label} ${prev.aiPct}% → ${eng.aiPct}%`
                                  : `${eng.label} ${eng.aiPct}%`;
                              })
                              .join(' · ')}
                          </p>
                        )}
                        {generatorModel && (
                          <p className="mt-1 font-mono-tabular text-xs text-[#15803D] dark:text-[#4ADE80]">
                            {appLang === 'tr' ? 'Üretim modeli' : 'Generator model'}: {generatorModel}
                          </p>
                        )}
                      </div>
                    )}
                    <p className="text-sm text-[#6B6B68] dark:text-[#A1A1AA]">
                      {humanizedText.trim() && engine === 'open'
                        ? appLang === 'tr'
                          ? 'Bu çıktı sunucu kullanmadan doğrudan tarayıcınızdaki açık ağırlıklı modelle üretildi; bu nedenle RAG sunucu pasajı çekilmedi.'
                          : 'This draft was generated directly in your browser by the open-weight model without calling the RAG backend.'
                        : t.metrics.ragEmpty}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="border-b border-[#E4E4DF] pb-3 dark:border-[#27272A]">
                      <p className="text-xs font-semibold text-[#18181B] dark:text-[#F4F4F0]">
                        {t.metrics.ragTitle}
                      </p>
                      {(sourceNeuralAudit || outputNeuralAudit) && (
                        <p className="mt-1 font-mono-tabular text-xs text-[#1D4ED8] dark:text-[#93C5FD]">
                          {appLang === 'tr' ? 'Nöral dedektör' : 'Neural detectors'}:{' '}
                          {(outputNeuralAudit ?? sourceNeuralAudit)!.engines
                            .map((eng) => {
                              const prev = sourceNeuralAudit?.engines.find((s) => s.label === eng.label);
                              return prev && outputNeuralAudit
                                ? `${eng.label} ${prev.aiPct}% → ${eng.aiPct}%`
                                : `${eng.label} ${eng.aiPct}%`;
                            })
                            .join(' · ')}
                        </p>
                      )}
                      {generatorModel && generatorModel !== 'gemini' && (
                        <p className="mt-1 font-mono-tabular text-xs text-[#15803D] dark:text-[#4ADE80]">
                          {appLang === 'tr' ? 'Üretim modeli' : 'Generator model'}: {generatorModel}
                        </p>
                      )}
                      <p className="mt-1 font-mono-tabular text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
                        {ragContext.embeddingUsed ? ragContext.embeddingModel : 'TF-IDF'} + 20-dim stylometry ·{' '}
                        {ragContext.languagePoolSize} {appLang === 'tr' ? 'indeksli pasaj' : 'indexed passages'} ·{' '}
                        k={ragContext.sourceAudit.k}: {ragContext.sourceAudit.aiNeighborCount}/
                        {ragContext.sourceAudit.k}
                        {ragContext.outputAudit
                          ? ` → ${ragContext.outputAudit.aiNeighborCount}/${ragContext.outputAudit.k} AI`
                          : ' AI'}
                      </p>
                      <p className="mt-1.5 text-xs text-[#52525B] dark:text-[#A1A1AA]">
                        {t.metrics.ragIsolationNote}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-[#15803D] dark:text-[#4ADE80]">
                        {t.metrics.ragHumanRefs}
                      </p>
                      <div className="mt-2 space-y-2.5">
                        {ragContext.humanExemplars.map((ex) => (
                          <div
                            key={ex.id}
                            className="rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] p-3 text-xs dark:border-[#27272A] dark:bg-[#0D0D0F]"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[#6B6B68] dark:text-[#A1A1AA]">
                              <span className="font-medium text-[#18181B] dark:text-[#F4F4F0]">
                                {ex.isPersonalVoice
                                  ? appLang === 'tr'
                                    ? 'Kendi Yazı Örneğiniz'
                                    : 'Your Writing Sample'
                                  : ex.dataset}
                              </span>
                              <span className="font-mono-tabular">
                                {ex.register} · {ex.similarityPct}%
                              </span>
                            </div>
                            <p className="mt-1.5 leading-relaxed text-[#3F3F46] dark:text-[#D4D4D8]">
                              “{ex.snippet.slice(0, 260)}
                              {ex.snippet.length > 260 ? '…' : ''}”
                            </p>
                            <p className="mt-1.5 font-mono-tabular text-[11px] text-[#6B6B68] dark:text-[#A1A1AA]">
                              {ex.traits.join(' · ')}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]">
                        {t.metrics.ragAiRefs}
                      </p>
                      <div className="mt-2 space-y-2.5">
                        {ragContext.aiAntiPatterns.slice(0, 2).map((ex) => (
                          <div
                            key={ex.id}
                            className="rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] p-3 text-xs dark:border-[#27272A] dark:bg-[#0D0D0F]"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[#6B6B68] dark:text-[#A1A1AA]">
                              <span className="font-medium text-[#18181B] dark:text-[#F4F4F0]">
                                {ex.dataset}
                              </span>
                              <span className="font-mono-tabular">
                                {ex.model} · {ex.similarityPct}%
                              </span>
                            </div>
                            <p className="mt-1.5 leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
                              “{ex.snippet.slice(0, 240)}
                              {ex.snippet.length > 240 ? '…' : ''}”
                            </p>
                            <p className="mt-1.5 font-mono-tabular text-[11px] text-[#991B1B] dark:text-[#FCA5A5]">
                              {ex.traits.join(' · ')}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {ragContext.triggeredRules.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold text-[#18181B] dark:text-[#F4F4F0]">
                          {t.metrics.ragRulesTitle}
                        </p>
                        <ul className="mt-2 space-y-2 text-xs text-[#52525B] dark:text-[#A1A1AA]">
                          {ragContext.triggeredRules.map((rule) => (
                            <li
                              key={rule.id}
                              className="border-b border-[#E4E4DF] pb-2 last:border-b-0 dark:border-[#27272A]"
                            >
                              <div className="flex items-center justify-between gap-2 font-medium text-[#18181B] dark:text-[#F4F4F0]">
                                <span>{appLang === 'tr' ? rule.titleTr : rule.titleEn}</span>
                                <span className="font-mono-tabular text-[#6B6B68] dark:text-[#A1A1AA]">
                                  {rule.observed} → {rule.target}
                                </span>
                              </div>
                              <p className="mt-0.5 leading-relaxed">
                                {appLang === 'tr' ? rule.guidanceTr : rule.guidanceEn}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : !humanizedText.trim() ? (
              <div className="flex h-full min-h-[380px] flex-col items-center justify-center px-8 py-12 text-center">
                <PenLine className="h-7 w-7 text-[#A1A1AA] dark:text-[#52525B]" aria-hidden="true" />
                <h2 className="mt-3 font-display text-lg font-semibold text-[#18181B] dark:text-[#F4F4F0]">
                  {t.editor.outputEmptyTitle}
                </h2>
                <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-[#6B6B68] dark:text-[#A1A1AA]">
                  {t.editor.outputEmptyDesc}
                </p>
              </div>
            ) : outputView === 'clean' ? (
              <div className="flex h-full flex-col">
                <textarea
                  value={humanizedText}
                  onChange={(e) => onChangeHumanizedText(e.target.value)}
                  rows={16}
                  aria-label={t.editor.outputLabel}
                  className="min-h-[340px] w-full flex-1 resize-none bg-transparent p-5 text-[15px] leading-[1.7] text-[#18181B] focus:outline-none dark:text-[#F4F4F0]"
                />
                {outputParagraphs.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#E4E4DF] px-5 py-2.5 dark:border-[#27272A]">
                    <span className="text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
                      {t.editor.rerollParagraph}:
                    </span>
                    {outputParagraphs.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={rerollingParagraphIndex !== null}
                        onClick={() => onRerollParagraph(idx)}
                        className="inline-flex items-center gap-1 rounded border border-[#E4E4DF] px-2 py-0.5 text-xs font-medium text-[#18181B] transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8] disabled:opacity-50 cursor-pointer dark:border-[#27272A] dark:text-[#D4D4D8] dark:hover:border-[#3B82F6] dark:hover:text-[#93C5FD]"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${
                            rerollingParagraphIndex === idx ? 'animate-spin' : ''
                          }`}
                        />
                        <span>P{idx + 1}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : outputView === 'diff' ? (
              <div className="max-h-[460px] min-h-[380px] overflow-y-auto p-5 text-[15px] leading-[1.75] text-[#18181B] dark:text-[#F4F4F0]">
                {diffTokens.map((part, i) => {
                  if (part.added) {
                    return (
                      <ins
                        key={i}
                        className="rounded bg-[#15803D]/15 px-0.5 text-[#14532D] no-underline dark:bg-[#22C55E]/20 dark:text-[#86EFAC]"
                      >
                        {part.value}
                      </ins>
                    );
                  }
                  if (part.removed) {
                    return (
                      <del
                        key={i}
                        className="rounded bg-[#B91C1C]/10 px-0.5 text-[#991B1B] line-through opacity-75 dark:bg-[#EF4444]/15 dark:text-[#FCA5A5]"
                      >
                        {part.value}
                      </del>
                    );
                  }
                  return <span key={i}>{part.value}</span>;
                })}
              </div>
            ) : (
              <div className="max-h-[460px] min-h-[380px] space-y-5 overflow-y-auto p-5 text-[#18181B] dark:text-[#F4F4F0]">
                {outputNeuralAudit?.paragraphs && outputNeuralAudit.paragraphs.length > 0 && (
                  <div className="border-b border-[#E4E4DF] pb-3 dark:border-[#27272A]">
                    <p className="text-xs font-semibold text-[#6B6B68] dark:text-[#A1A1AA]">
                      {appLang === 'tr' ? 'Paragraf Bazlı Nöral Skor' : 'Per-Paragraph Neural Score'}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2 font-mono-tabular text-xs">
                      {outputNeuralAudit.paragraphs.map((p) => (
                        <button
                          key={p.index}
                          type="button"
                          onClick={() => onRerollParagraph(p.index)}
                          disabled={rerollingParagraphIndex !== null}
                          title={appLang === 'tr' ? 'Bu paragrafı yeniden yaz' : 'Rewrite this paragraph'}
                          className={`rounded border border-[#E4E4DF] px-2 py-0.5 transition-colors hover:border-[#1D4ED8] disabled:opacity-50 cursor-pointer dark:border-[#27272A] ${
                            getRiskDescriptor(p.aiPct).textClass
                          }`}
                        >
                          P{p.index + 1}: {p.aiPct}%
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <p className="text-xs font-semibold text-[#6B6B68] dark:text-[#A1A1AA]">
                    {t.metrics.detectedStructuresTitle} ({outputFindings.length})
                  </p>
                  {outputFindings.length === 0 ? (
                    <p className="mt-2 text-sm text-[#15803D] dark:text-[#4ADE80]">
                      {t.metrics.noStructuresLeft}
                    </p>
                  ) : null}
                  {docLevelFindings.length > 0 && (
                    <div className="mt-2 space-y-1.5 text-xs text-[#92400E] dark:text-[#FCD34D]">
                      {docLevelFindings.map((df) => (
                        <p key={df.id}>
                          <span className="font-mono-tabular font-semibold">{df.phrase}:</span>{' '}
                          {appLang === 'tr' ? df.explanationTr : df.explanationEn}
                        </p>
                      ))}
                    </div>
                  )}
                  <div className="mt-3">
                    {renderHighlightedAuditText(humanizedText, outputFindings)}
                  </div>
                </div>

                {selectedFinding && (
                  <div className="rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] p-4 text-sm dark:border-[#27272A] dark:bg-[#0D0D0F]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#92400E] dark:text-[#FCD34D]">
                        “{selectedFinding.phrase}”
                      </span>
                      <span className="font-mono-tabular text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
                        {selectedFinding.category}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[#52525B] dark:text-[#D4D4D8]">
                      {appLang === 'tr'
                        ? selectedFinding.explanationTr
                        : selectedFinding.explanationEn}
                    </p>
                    <p className="mt-1.5 text-xs text-[#1D4ED8] dark:text-[#93C5FD]">
                      {appLang === 'tr'
                        ? selectedFinding.replacementHintTr
                        : selectedFinding.replacementHintEn}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4E4DF] px-5 py-2.5 text-xs text-[#6B6B68] dark:border-[#27272A] dark:text-[#A1A1AA]">
            <span>{t.editor.editDirectlyHint}</span>
            {outputMetrics && (
              <div className="flex items-center gap-2 font-mono-tabular">
                <span>{outputMetrics.wordCount} {appLang === 'tr' ? 'kelime' : 'words'}</span>
                <span aria-hidden="true">·</span>
                <span className={getRiskDescriptor(outputMetrics.estimatedAiSignalPct).textClass}>
                  {outputMetrics.estimatedAiSignalPct}%
                  {outputMetrics.scoreSource === 'neural'
                    ? appLang === 'tr'
                      ? ' (nöral)'
                      : ' (neural)'
                    : ''}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Full-Width 4-Column RAG & Stylometric Verification Strip */}
      {outputMetrics && (
        <>
          {ragContext?.fidelityNote && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D97706]/35 bg-[#FEF3C7]/55 px-4 py-3 text-xs leading-relaxed text-[#78350F] dark:border-[#F59E0B]/30 dark:bg-[#451A03]/35 dark:text-[#FDE68A]">
              <span>{ragContext.fidelityNote}</span>
              {!outputNeuralAudit && !neuralConfigured && (
                <button
                  type="button"
                  onClick={onOpenBrowserModels}
                  className="shrink-0 font-semibold underline underline-offset-2 cursor-pointer hover:opacity-80"
                >
                  {appLang === 'tr' ? 'Tarayıcı modelini aç →' : 'Open browser models →'}
                </button>
              )}
            </div>
          )}

          {!ragContext && !outputNeuralAudit && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] px-4 py-2.5 text-xs text-[#52525B] dark:border-[#27272A] dark:bg-[#151518] dark:text-[#A1A1AA]">
              <span>
                {appLang === 'tr'
                  ? 'Gerçek nöral YZ skoru almak için yukarıdaki panelden SlopTotal mmBERT dedektörünü (326 MB) bir kez tarayıcınıza indirebilirsiniz.'
                  : 'Download SlopTotal mmBERT (326 MB) once from the panel above to get a real neural AI score for this output.'}
              </span>
              <button
                type="button"
                onClick={onOpenBrowserModels}
                className="shrink-0 font-semibold text-[#1D4ED8] underline underline-offset-2 cursor-pointer hover:opacity-80 dark:text-[#93C5FD]"
              >
                {appLang === 'tr' ? 'Dedektörü indir →' : 'Download detector →'}
              </button>
            </div>
          )}

          <section className="mt-4 grid grid-cols-1 divide-y divide-[#E4E4DF] rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#151518]">
            <div className="p-5">
              <p className="text-xs font-medium text-[#6B6B68] dark:text-[#A1A1AA]">
                {outputMetrics.scoreSource === 'neural'
                  ? outputNeuralAudit?.runtime === 'browser'
                    ? appLang === 'tr'
                      ? 'Tarayıcı Nöral Dedektörü'
                      : 'In-Browser Neural Score'
                    : appLang === 'tr'
                      ? 'Nöral Dedektör YZ Skoru'
                      : 'Neural AI Detector Score'
                  : ragContext?.outputAudit
                    ? appLang === 'tr'
                      ? 'Yüzeysel RAG Tahmini'
                      : 'Surface RAG Estimate'
                    : appLang === 'tr'
                      ? 'Yüzeysel Üslup Tahmini'
                      : 'Surface Style Estimate'}
              </p>
              {(() => {
                const delta = outputMetrics.estimatedAiSignalPct - sourceMetrics.estimatedAiSignalPct;
                return (
                  <div className="mt-2 flex items-baseline gap-2 font-mono-tabular">
                    <span className={`text-sm text-[#A1A1AA] ${delta < 0 ? 'line-through' : ''}`}>
                      {sourceMetrics.estimatedAiSignalPct}%
                    </span>
                    {delta >= 0 && <span className="text-xs text-[#A1A1AA]">→</span>}
                    <span
                      className={`text-2xl font-semibold ${
                        getRiskDescriptor(outputMetrics.estimatedAiSignalPct).textClass
                      }`}
                    >
                      {outputMetrics.estimatedAiSignalPct}%
                    </span>
                    {delta < 0 && (
                      <span className="text-xs font-medium text-[#059669] dark:text-[#34D399]">
                        {delta}
                      </span>
                    )}
                    {delta > 0 && (
                      <span className="text-xs font-medium text-[#B45309] dark:text-[#FBBF24]">
                        +{delta}
                      </span>
                    )}
                    {delta === 0 && (
                      <span className="text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
                        {rebuiltPct === 0
                          ? appLang === 'tr'
                            ? 'korundu'
                            : 'kept'
                          : appLang === 'tr'
                            ? 'değişmedi'
                            : 'same'}
                      </span>
                    )}
                  </div>
                );
              })()}
              <p className="mt-1 text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
                {outputNeuralAudit
                  ? outputNeuralAudit.engines
                      .map((eng) => {
                        const prev = sourceNeuralAudit?.engines.find((s) => s.label === eng.label);
                        return prev
                          ? `${eng.label.split(' ')[0]} ${prev.aiPct}%→${eng.aiPct}%`
                          : `${eng.label.split(' ')[0]} ${eng.aiPct}%`;
                      })
                      .join(' · ')
                  : ragContext?.outputAudit
                    ? `${appLang === 'tr' ? 'k-NN komşu' : 'k-NN neighbors'}: ${
                        ragContext.sourceAudit.aiNeighborCount
                      }/${ragContext.sourceAudit.k} → ${ragContext.outputAudit.aiNeighborCount}/${
                        ragContext.outputAudit.k
                      } AI`
                    : getRiskDescriptor(outputMetrics.estimatedAiSignalPct).label}
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-[#6B6B68] dark:text-[#A1A1AA]">
                {t.metrics.burstiness}
              </p>
              <div className="mt-2 flex items-baseline gap-2.5 font-mono-tabular">
                <span className="text-sm text-[#A1A1AA]">
                  {sourceMetrics.sentenceLengthCV}
                </span>
                <span className="text-xs text-[#A1A1AA]">→</span>
                <span className="text-2xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
                  {outputMetrics.sentenceLengthCV}
                </span>
              </div>
              <p className="mt-1 font-mono-tabular text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
                σ {outputMetrics.sentenceBurstinessStdDev} ·{' '}
                {appLang === 'tr' ? 'İnsan ort.' : 'Human mean'}: {activeProfile.humanMeans.sentenceLengthCV}
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-[#6B6B68] dark:text-[#A1A1AA]">
                {outputMetrics.detectedLanguage === 'tr'
                  ? t.metrics.copulaDensity
                  : appLang === 'tr'
                    ? 'Yapısal Kalıp / 100 kel.'
                    : 'Structural Tells / 100w'}
              </p>
              <div className="mt-2 flex items-baseline gap-2.5 font-mono-tabular">
                {outputMetrics.detectedLanguage === 'tr' ? (
                  <>
                    <span className="text-sm text-[#A1A1AA]">{sourceMetrics.makMekEndingPct}%</span>
                    <span className="text-xs text-[#A1A1AA]">→</span>
                    <span className="text-2xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
                      {outputMetrics.makMekEndingPct}%
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-sm text-[#A1A1AA]">{sourceMetrics.structuralTellPer100}</span>
                    <span className="text-xs text-[#A1A1AA]">→</span>
                    <span className="text-2xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
                      {outputMetrics.structuralTellPer100}
                    </span>
                  </>
                )}
              </div>
              <p
                className={`mt-1 font-mono-tabular text-xs ${
                  outputMetrics.detectedLanguage === 'en' &&
                  outputMetrics.longWordPct >= sourceMetrics.longWordPct + 5
                    ? 'text-[#B45309] dark:text-[#FBBF24]'
                    : 'text-[#6B6B68] dark:text-[#A1A1AA]'
                }`}
              >
                {outputMetrics.detectedLanguage === 'tr'
                  ? `${appLang === 'tr' ? 'Virgül/100w' : 'Commas/100w'}: ${sourceMetrics.commaPer100} → ${outputMetrics.commaPer100}`
                  : `${appLang === 'tr' ? 'Uzun kel. (8+)' : 'Long words (8+)'}: ${sourceMetrics.longWordPct}% → ${outputMetrics.longWordPct}%`}
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-[#6B6B68] dark:text-[#A1A1AA]">
                {t.metrics.lexicalRichness}
              </p>
              <div className="mt-2 flex items-baseline gap-2.5 font-mono-tabular">
                <span className="text-2xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
                  {rebuiltPct !== undefined ? `${rebuiltPct}%` : `${outputMetrics.mattr40}%`}
                </span>
              </div>
              <p className="mt-1 font-mono-tabular text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
                {t.metrics.patternHits}: {sourceFindings.length} → {outputFindings.length} · MATTR {outputMetrics.mattr40}%
              </p>
            </div>
          </section>

          <p className="mt-2.5 text-xs leading-relaxed text-[#6B6B68] dark:text-[#A1A1AA]">
            {outputMetrics.scoreSource === 'neural'
              ? outputNeuralAudit?.runtime === 'browser'
                ? appLang === 'tr'
                  ? 'Not: Bu skorlar doğrudan tarayıcınızda çalışan açık kaynaklı nöral dedektörlerden (SlopTotal mmBERT / TMR RoBERTa) alınır; metin bu adım için dış sunucuya gönderilmez. Hiçbir araç ticari dedektörlerde %0 garantisi vermez.'
                  : 'Note: Scores come from open-source neural detectors running locally in your browser (SlopTotal mmBERT / TMR RoBERTa); no text is sent to a detector server. No tool guarantees 0% on commercial detectors.'
                : appLang === 'tr'
                  ? 'Not: Bu skorlar bağlı sunucu üzerinde çalışan açık kaynaklı nöral dedektörlerden (SlopTotal mmBERT, Desklib DeBERTa-v3 / ConvBERTurk) alınır; hiçbir araç ticari dedektörlerde %0 garantisi vermez. Kritik teslimlerde son okumayı elle yapın.'
                  : 'Note: Scores come from open-source neural detectors running on your connected model server (SlopTotal mmBERT, Desklib DeBERTa-v3 / ConvBERTurk). No tool guarantees 0% on commercial detectors—review critical drafts by hand.'
              : t.metrics.disclaimer}
          </p>

          {/* Compact Corpus Profile Comparison Table */}
          {outputMetrics.corpusDeltas && outputMetrics.corpusDeltas.length > 0 && (
            <section className="mt-6 overflow-hidden rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] dark:border-[#27272A] dark:bg-[#151518]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4DF] px-5 py-3 dark:border-[#27272A]">
                <h2 className="text-xs font-semibold text-[#18181B] dark:text-[#F4F4F0]">
                  {t.metrics.corpusCompareTitle} ({outputMetrics.detectedLanguage.toUpperCase()})
                </h2>
                {ragContext && (
                  <button
                    type="button"
                    onClick={() => setOutputView('rag')}
                    className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer dark:text-[#93C5FD]"
                  >
                    {appLang === 'tr' ? 'Kullanılan RAG pasajlarını gör →' : 'Inspect RAG exemplars →'}
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E4E4DF] bg-[#F8F8F6] text-[#6B6B68] dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#A1A1AA]">
                    <tr>
                      <th className="px-5 py-2.5 font-medium">{appLang === 'tr' ? 'Ölçüt' : 'Dimension'}</th>
                      <th className="px-4 py-2.5 font-medium font-mono-tabular">{t.metrics.before}</th>
                      <th className="px-4 py-2.5 font-medium font-mono-tabular">{t.metrics.after}</th>
                      <th className="px-4 py-2.5 font-medium font-mono-tabular">
                        {appLang === 'tr' ? 'İnsan Ort.' : 'Human Mean'}
                      </th>
                      <th className="px-5 py-2.5 font-medium font-mono-tabular">
                        {appLang === 'tr' ? 'YZ Ort.' : 'AI Mean'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E4DF] dark:divide-[#27272A]">
                    {outputMetrics.corpusDeltas.map((row) => {
                      const beforeRow = sourceMetrics.corpusDeltas?.find((d) => d.key === row.key);
                      const afterColor =
                        row.closerTo === 'human'
                          ? 'text-[#15803D] dark:text-[#4ADE80]'
                          : row.closerTo === 'ai'
                            ? 'text-[#B91C1C] dark:text-[#F87171]'
                            : 'text-[#18181B] dark:text-[#F4F4F0]';
                      return (
                        <tr key={row.key}>
                          <td className="px-5 py-2.5 text-[#18181B] dark:text-[#F4F4F0]">
                            {appLang === 'tr' ? row.labelTr : row.labelEn}
                          </td>
                          <td className="px-4 py-2.5 font-mono-tabular text-[#6B6B68] dark:text-[#A1A1AA]">
                            {beforeRow ? `${beforeRow.value}${row.unit}` : '—'}
                          </td>
                          <td className={`px-4 py-2.5 font-mono-tabular font-semibold ${afterColor}`}>
                            {row.value}
                            {row.unit}
                          </td>
                          <td className="px-4 py-2.5 font-mono-tabular text-[#52525B] dark:text-[#D4D4D8]">
                            {row.humanMean}
                            {row.unit}
                          </td>
                          <td className="px-5 py-2.5 font-mono-tabular text-[#6B6B68] dark:text-[#A1A1AA]">
                            {row.aiMean}
                            {row.unit}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {/* Editorial Transformation Notes */}
      {changeNotes.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display text-xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
            {t.metrics.editorialNotesTitle}
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {changeNotes.map((note, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] p-4 dark:border-[#27272A] dark:bg-[#151518]"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
                  <span className="font-mono-tabular">0{idx + 1}. {note.category}</span>
                </div>
                <p className="mt-2 text-xs text-[#991B1B] line-through opacity-80 dark:text-[#FCA5A5]">
                  {note.originalSnippet}
                </p>
                <p className="mt-1 text-sm font-medium text-[#15803D] dark:text-[#86EFAC]">
                  {note.revisedSnippet}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
                  {appLang === 'tr' ? note.reasonTr : note.reasonEn}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
