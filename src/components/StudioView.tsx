import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  FileUp,
  Moon,
  PenLine,
  RefreshCw,
  Sun,
  Trash2,
} from 'lucide-react';
import { diffWords } from 'diff';
import { useMemo, useRef, useState } from 'react';
import type { Translations } from '../lib/i18n';
import { SAMPLE_PRESETS } from '../lib/presets';
import { analyzeStylometry, splitParagraphs } from '../shared/stylometry';
import type {
  AppLanguage,
  HumanizeLanguage,
  OutputViewMode,
  PatternFinding,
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
  preserveCitations: boolean;
  onChangePreserveCitations: (val: boolean) => void;
  isHumanizing: boolean;
  errorMsg: string | null;
  onRunHumanize: () => Promise<void>;
  onUploadFile: (file: File) => Promise<void>;
  isParsingFile: boolean;
  sourceMetricsOverride?: StylometricMetrics;
  outputMetricsOverride?: StylometricMetrics;
  sourceFindingsOverride?: PatternFinding[];
  outputFindingsOverride?: PatternFinding[];
  changeNotes: RewriteChangeNote[];
  onRerollParagraph: (paragraphIndex: number) => Promise<void>;
  rerollingParagraphIndex: number | null;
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
  preserveCitations,
  onChangePreserveCitations,
  isHumanizing,
  errorMsg,
  onRunHumanize,
  onUploadFile,
  isParsingFile,
  sourceMetricsOverride,
  outputMetricsOverride,
  sourceFindingsOverride,
  outputFindingsOverride,
  changeNotes,
  onRerollParagraph,
  rerollingParagraphIndex,
  t,
}: StudioViewProps) {
  const [outputView, setOutputView] = useState<OutputViewMode>('clean');
  const [copied, setCopied] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFinding, setSelectedFinding] = useState<PatternFinding | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const forcedLang = humanizeLang === 'auto' ? undefined : humanizeLang;

  const liveSourceAudit = useMemo(
    () => analyzeStylometry(sourceText, forcedLang),
    [sourceText, forcedLang]
  );

  const liveOutputAudit = useMemo(
    () => analyzeStylometry(humanizedText, forcedLang),
    [humanizedText, forcedLang]
  );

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
    if (pct <= 10) {
      return {
        label: t.metrics.lowRiskLabel,
        textClass: 'text-[#15803D] dark:text-[#4ADE80]',
      };
    }
    if (pct <= 35) {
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
    if (!findings.length) {
      return <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{text}</p>;
    }
    const uniquePhrases = Array.from(
      new Set(findings.map((f) => f.phrase).filter((p) => p.length > 2))
    ).sort((a, b) => b.length - a.length);

    if (!uniquePhrases.length) {
      return <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{text}</p>;
    }

    const escaped = uniquePhrases.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
    const parts = text.split(regex);

    return (
      <p className="whitespace-pre-wrap text-[15px] leading-relaxed">
        {parts.map((part, idx) => {
          const match = findings.find(
            (f) => f.phrase.toLocaleLowerCase() === part.toLocaleLowerCase()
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
            disabled={isHumanizing || !sourceText.trim()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
          >
            <PenLine className="h-4 w-4" aria-hidden="true" />
            <span>{isHumanizing ? t.toolbar.humanizing : t.toolbar.humanizeCta}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#B91C1C]/30 bg-[#B91C1C]/8 px-4 py-3 text-sm text-[#B91C1C] dark:border-[#EF4444]/30 dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Split-Pane Editorial Studio (single unified border, zero nested cards) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`mt-5 grid grid-cols-1 overflow-hidden rounded-xl border bg-[#FFFFFF] transition-colors lg:grid-cols-2 dark:bg-[#151518] ${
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

          {/* Unboxed typographic metadata bar */}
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
                  {sourceMetrics.estimatedAiSignalPct}% AI
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right Pane: Humanized Output */}
        <div className="flex flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-[#E4E4DF] px-5 py-3 dark:border-[#27272A]">
            <div className="flex items-center gap-1 rounded-lg bg-[#F8F8F6] p-0.5 dark:bg-[#0D0D0F]">
              {(
                [
                  { id: 'clean', label: t.editor.viewClean },
                  { id: 'diff', label: t.editor.viewDiff },
                  { id: 'audit', label: t.editor.viewAudit },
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
                <div className="h-4 w-11/12 animate-pulse rounded bg-[#E4E4DF] dark:bg-[#27272A]" />
                <div className="h-4 w-full animate-pulse rounded bg-[#E4E4DF] dark:bg-[#27272A]" />
                <div className="h-4 w-4/5 animate-pulse rounded bg-[#E4E4DF] dark:bg-[#27272A]" />
                <div className="pt-3" />
                <div className="h-4 w-10/12 animate-pulse rounded bg-[#E4E4DF] dark:bg-[#27272A]" />
                <div className="h-4 w-full animate-pulse rounded bg-[#E4E4DF] dark:bg-[#27272A]" />
                <div className="h-4 w-3/4 animate-pulse rounded bg-[#E4E4DF] dark:bg-[#27272A]" />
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
              <div className="min-h-[380px] overflow-y-auto p-5 text-[15px] leading-[1.75] text-[#18181B] dark:text-[#F4F4F0]">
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
              <div className="min-h-[380px] space-y-5 overflow-y-auto p-5 text-[#18181B] dark:text-[#F4F4F0]">
                <div>
                  <p className="text-xs font-semibold text-[#6B6B68] dark:text-[#A1A1AA]">
                    {t.metrics.detectedStructuresTitle} ({outputFindings.length})
                  </p>
                  {outputFindings.length === 0 ? (
                    <p className="mt-2 text-sm text-[#15803D] dark:text-[#4ADE80]">
                      {t.metrics.noStructuresLeft}
                    </p>
                  ) : null}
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
                  {outputMetrics.estimatedAiSignalPct}% AI
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Full-Width 4-Column Stylometric Verification Strip */}
      {outputMetrics && (
        <section className="mt-6 grid grid-cols-1 divide-y divide-[#E4E4DF] rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#151518]">
          <div className="p-5">
            <p className="text-xs font-medium text-[#6B6B68] dark:text-[#A1A1AA]">
              {t.metrics.aiSignal}
            </p>
            <div className="mt-2 flex items-baseline gap-2.5 font-mono-tabular">
              <span className="text-sm text-[#A1A1AA] line-through">
                {sourceMetrics.estimatedAiSignalPct}%
              </span>
              <span
                className={`text-2xl font-semibold ${
                  getRiskDescriptor(outputMetrics.estimatedAiSignalPct).textClass
                }`}
              >
                {outputMetrics.estimatedAiSignalPct}%
              </span>
            </div>
            <p className="mt-1 text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
              {getRiskDescriptor(outputMetrics.estimatedAiSignalPct).label}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-[#6B6B68] dark:text-[#A1A1AA]">
              {t.metrics.burstiness}
            </p>
            <div className="mt-2 flex items-baseline gap-2.5 font-mono-tabular">
              <span className="text-sm text-[#A1A1AA]">
                {sourceMetrics.sentenceBurstinessStdDev}
              </span>
              <span className="text-xs text-[#A1A1AA]">→</span>
              <span className="text-2xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
                {outputMetrics.sentenceBurstinessStdDev}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
              {appLang === 'tr' ? 'Hedef: ≥ 6.0 doğal ritim' : 'Target: ≥ 6.0 natural variance'}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-[#6B6B68] dark:text-[#A1A1AA]">
              {t.metrics.copulaDensity}
            </p>
            <div className="mt-2 flex items-baseline gap-2.5 font-mono-tabular">
              <span className="text-sm text-[#A1A1AA]">
                {sourceMetrics.detectedLanguage === 'tr'
                  ? `${sourceMetrics.copulaEndingPct}%`
                  : 'N/A'}
              </span>
              <span className="text-xs text-[#A1A1AA]">→</span>
              <span className="text-2xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
                {outputMetrics.detectedLanguage === 'tr'
                  ? `${outputMetrics.copulaEndingPct}%`
                  : 'N/A'}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
              {appLang === 'tr' ? 'Yüklem çeşitliliği dengesi' : 'Turkish suffix variety'}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-[#6B6B68] dark:text-[#A1A1AA]">
              {t.metrics.lexicalRichness}
            </p>
            <div className="mt-2 flex items-baseline gap-2.5 font-mono-tabular">
              <span className="text-sm text-[#A1A1AA]">
                {sourceMetrics.lexicalDiversityPct}%
              </span>
              <span className="text-xs text-[#A1A1AA]">→</span>
              <span className="text-2xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
                {outputMetrics.lexicalDiversityPct}%
              </span>
            </div>
            <p className="mt-1 text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
              {t.metrics.patternHits}: {sourceFindings.length} → {outputFindings.length}
            </p>
          </div>
        </section>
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
