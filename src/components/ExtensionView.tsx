import { Check, Copy, Download, Puzzle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { getApiBaseUrl } from '../lib/api';
import { downloadExtensionZip, getExtensionFiles } from '../lib/extensionBundle';
import type { Translations } from '../lib/i18n';
import type { AppLanguage } from '../shared/types';

interface ExtensionViewProps {
  appLang: AppLanguage;
  t: Translations;
}

export function ExtensionView({ appLang, t }: ExtensionViewProps) {
  const apiOrigin =
    getApiBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');
  const files = useMemo(() => getExtensionFiles(apiOrigin), [apiOrigin]);
  const [activeFilePath, setActiveFilePath] = useState(files[0].path);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [isZipping, setIsZipping] = useState(false);

  const activeFile = files.find((f) => f.path === activeFilePath) ?? files[0];

  const handleDownloadZip = async () => {
    setIsZipping(true);
    try {
      await downloadExtensionZip(apiOrigin);
    } finally {
      setIsZipping(false);
    }
  };

  const handleCopyCode = async () => {
    await navigator.clipboard.writeText(activeFile.content);
    setCopiedPath(activeFile.path);
    setTimeout(() => setCopiedPath(null), 1800);
  };

  const steps = [
    { num: '01.', title: t.extensionView.step1Title, desc: t.extensionView.step1Desc },
    { num: '02.', title: t.extensionView.step2Title, desc: t.extensionView.step2Desc },
    { num: '03.', title: t.extensionView.step3Title, desc: t.extensionView.step3Desc },
    { num: '04.', title: t.extensionView.step4Title, desc: t.extensionView.step4Desc },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-6 border-b border-[#E4E4DF] pb-6 lg:flex-row lg:items-end dark:border-[#27272A]">
        <div className="max-w-2xl">
          <h1 className="font-display text-3xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
            {t.extensionView.title}
          </h1>
          <p className="mt-2 text-base leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
            {t.extensionView.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadZip}
          disabled={isZipping}
          className="inline-flex items-center gap-2 self-start rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer lg:self-end dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>{isZipping ? '...' : t.extensionView.downloadBundle}</span>
        </button>
      </div>

      {/* Installation Steps */}
      <section className="mt-8">
        <h2 className="font-display text-xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
          {t.extensionView.stepsTitle}
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step) => (
            <div
              key={step.num}
              className="rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] p-5 dark:border-[#27272A] dark:bg-[#151518]"
            >
              <span className="font-mono-tabular text-xs font-semibold text-[#1D4ED8] dark:text-[#3B82F6]">
                {step.num}
              </span>
              <h3 className="mt-2 text-sm font-semibold text-[#18181B] dark:text-[#F4F4F0]">
                {step.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
                {step.desc}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-4 flex items-center gap-2 text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
          <Puzzle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t.extensionView.endpointNote}</span>
        </p>
      </section>

      {/* Boilerplate Source Inspector */}
      <section className="mt-8 overflow-hidden rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] dark:border-[#27272A] dark:bg-[#151518]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4DF] px-4 py-3 dark:border-[#27272A]">
          <div className="flex flex-wrap items-center gap-1">
            {files.map((file) => (
              <button
                key={file.path}
                type="button"
                onClick={() => setActiveFilePath(file.path)}
                className={`rounded-md px-3 py-1.5 font-mono-tabular text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeFile.path === file.path
                    ? 'bg-[#18181B] text-white dark:bg-[#F4F4F0] dark:text-[#0D0D0F]'
                    : 'text-[#6B6B68] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F0]'
                }`}
              >
                {file.path}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCopyCode}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E4E4DF] px-3 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#F8F8F6] cursor-pointer dark:border-[#27272A] dark:text-[#F4F4F0] dark:hover:bg-[#1E1E24]"
          >
            {copiedPath === activeFile.path ? (
              <Check className="h-3.5 w-3.5 text-[#15803D] dark:text-[#4ADE80]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copiedPath === activeFile.path ? t.editor.copied : t.extensionView.copyCode}</span>
          </button>
        </div>

        <div className="border-b border-[#E4E4DF] bg-[#F8F8F6] px-4 py-2 text-xs text-[#6B6B68] dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#A1A1AA]">
          {appLang === 'tr' ? activeFile.descriptionTr : activeFile.descriptionEn}
        </div>

        <pre className="max-h-[420px] overflow-auto p-5 font-mono-tabular text-xs leading-relaxed text-[#18181B] dark:text-[#E4E4E7]">
          <code>{activeFile.content}</code>
        </pre>
      </section>
    </div>
  );
}
