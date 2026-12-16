import { BookOpen, Check, Code2, Globe, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { getStoredApiBaseUrl, setStoredApiBaseUrl } from '../lib/api';
import type { Translations } from '../lib/i18n';
import type { AppLanguage } from '../shared/types';

interface OpenSourceViewProps {
  appLang: AppLanguage;
  t: Translations;
}

const TURKISH_COMPARISON_EXAMPLES = [
  {
    categoryTr: '01. Basmakalıp Bağlaç Zincirleri',
    categoryEn: '01. Formulaic Transition Connectors',
    aiExample: '"Sonuç olarak, ... Bununla birlikte, ... Öte yandan, ... Bu bağlamda..."',
    humanExample:
      '"Gelinen noktada...", "Ne var ki...", "Kaldı ki...", "Anılan yaklaşım çerçevesinde..."',
    whyTr:
      'LLM’ler her paragraf başına aynı simetrik bağlaçları yerleştirir. Akademik Türkçe ise önceki cümledeki kavrama gönderme yaparak bağ kurar.',
    whyEn:
      'LLMs repeatedly open paragraphs with identical balanced connectors. Authentic Turkish academic writing links back to the preceding concept.',
  },
  {
    categoryTr: '02. Tekdüze "-maktadır / -mektedir" Kapanışı',
    categoryEn: '02. Repetitive "-maktadır / -mektedir" Endings',
    aiExample: '"...rol oynamaktadır. ...önem taşımaktadır. ...gözlemlenmektedir. ...gerekmektedir."',
    humanExample:
      '"...belirleyici olur.", "...ortaya koyar.", "...dikkat çeker.", "...görülmüştür."',
    whyTr:
      'Arka arkaya 4-5 cümlenin bildirme ekiyle bitmesi Turnitin ve GPTZero benzeri Türkçe dedektörlerde en güçlü yapaylık sinyalidir.',
    whyEn:
      'Ending consecutive sentences with "-maktadır/-mektedir" produces flat morphology that detectors flag immediately.',
  },
  {
    categoryTr: '03. İngilizce Çeviri Kokan Kalıplar',
    categoryEn: '03. English-Calqued Passive & Adverbials',
    aiExample: '"...tarafından etkili bir şekilde derinlemesine incelenmektedir."',
    humanExample: '"...araştırmacılarca ayrıntılı biçimde ele alınır."',
    whyTr:
      '"-bir şekilde" zarf kalabalığı ve "tarafından ... edilmektedir" yapıları İngilizce sözdiziminin mekanik kopyasıdır.',
    whyEn:
      'Literal translations of English "-ly" adverbs and "is being X by" passives flatten idiomatic Turkish syntax.',
  },
  {
    categoryTr: '04. Cümle Uzunluğu Tekdüzeliği (Burstiness)',
    categoryEn: '04. Uniform Sentence Cadence (Burstiness)',
    aiExample: '18 kelimelik cümle → 19 kelimelik cümle → 17 kelimelik cümle',
    humanExample: '7 kelimelik net tespit → 28 kelimelik çözümleyici tümce → 12 kelimelik örnek',
    whyTr:
      'İnsan yazarlar kısa, kesin hükümlerle uzun analitik açıklamaları doğal olarak harmanlar (yüksek standart sapma σ ≥ 6.0).',
    whyEn:
      'Human writers naturally alternate crisp, short assertions with longer analytical sentences (high standard deviation σ ≥ 6.0).',
  },
];

const MIT_LICENSE_TEXT = `MIT License

Copyright (c) 2026 Kalem Studio Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

export function OpenSourceView({ appLang, t }: OpenSourceViewProps) {
  const [backendUrl, setBackendUrl] = useState<string>(() => getStoredApiBaseUrl());
  const [savedFlag, setSavedFlag] = useState(false);
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'ok' | 'error'>('idle');

  const handleSaveBackend = (e: React.FormEvent) => {
    e.preventDefault();
    setStoredApiBaseUrl(backendUrl);
    setSavedFlag(true);
    setTestStatus('idle');
    setTimeout(() => setSavedFlag(false), 1800);
  };

  const handleTestConnection = async () => {
    const base = backendUrl.trim().replace(/\/+$/, '');
    if (!base) return;
    setTestStatus('testing');
    try {
      const res = await fetch(`${base}/api/health`);
      if (!res.ok) throw new Error('Health check failed');
      const data = (await res.json()) as { status?: string };
      setTestStatus(data.status === 'ok' ? 'ok' : 'error');
    } catch {
      setTestStatus('error');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="border-b border-[#E4E4DF] pb-6 dark:border-[#27272A]">
        <h1 className="font-display text-3xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
          {t.openSourceView.title}
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
          {t.openSourceView.subtitle}
        </p>
      </div>

      {/* Core Architectural Pillars */}
      <section className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
        <div className="rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] p-6 dark:border-[#27272A] dark:bg-[#151518]">
          <ShieldCheck className="h-5 w-5 text-[#1D4ED8] dark:text-[#3B82F6]" aria-hidden="true" />
          <h2 className="mt-3 font-display text-lg font-semibold text-[#18181B] dark:text-[#F4F4F0]">
            {t.openSourceView.principlesTitle}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
            {appLang === 'tr'
              ? 'İki aşamalı denetim motoru önce kaynak metindeki yapay örüntüleri deterministik olarak işaretler, ardından yeniden yazılan çıktıyı yeniden ölçerek sinyal %10 üstündeyse otomatik ikinci iyileştirme uygular.'
              : 'The two-pass forensic pipeline audits synthetic signatures deterministically before rewriting, then re-scores the output and runs a verification pass if synthetic signals remain above 10%.'}
          </p>
        </div>

        <div className="rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] p-6 dark:border-[#27272A] dark:bg-[#151518]">
          <BookOpen className="h-5 w-5 text-[#1D4ED8] dark:text-[#3B82F6]" aria-hidden="true" />
          <h2 className="mt-3 font-display text-lg font-semibold text-[#18181B] dark:text-[#F4F4F0]">
            {appLang === 'tr'
              ? 'DergiPark & YÖK Akademik Ölçütü'
              : 'Turkish Academic Register Fidelity'}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
            {appLang === 'tr'
              ? 'Metin içi atıflar, sayısal bulgular, tarihler ve alan terimleri bozulmadan korunur; yalnızca çeviri kokan sentaks ve tekrarlayan ek zincirleri dönüştürülür.'
              : 'In-text citations, statistics, and domain terms remain untouched while calqued syntax and repetitive predicative suffixes are rebuilt into idiomatic Turkish.'}
          </p>
        </div>

        <div className="rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] p-6 dark:border-[#27272A] dark:bg-[#151518]">
          <Code2 className="h-5 w-5 text-[#1D4ED8] dark:text-[#3B82F6]" aria-hidden="true" />
          <h2 className="mt-3 font-display text-lg font-semibold text-[#18181B] dark:text-[#F4F4F0]">
            {t.openSourceView.githubReadyTitle}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
            {t.openSourceView.githubReadyDesc}
          </p>
        </div>
      </section>

      {/* Turkish Linguistic Rules Showcase */}
      <section className="mt-10">
        <h2 className="font-display text-2xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
          {t.openSourceView.turkishRulesTitle}
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {TURKISH_COMPARISON_EXAMPLES.map((item) => (
            <div
              key={item.categoryTr}
              className="rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] p-5 dark:border-[#27272A] dark:bg-[#151518]"
            >
              <h3 className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F0]">
                {appLang === 'tr' ? item.categoryTr : item.categoryEn}
              </h3>
              <p className="mt-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
                {appLang === 'tr' ? 'YZ Kalıbı: ' : 'AI Pattern: '}
                <span className="font-mono-tabular">{item.aiExample}</span>
              </p>
              <p className="mt-1 text-xs font-medium text-[#15803D] dark:text-[#86EFAC]">
                {appLang === 'tr' ? 'Akademik Türkçe: ' : 'Authentic Prose: '}
                <span className="font-mono-tabular">{item.humanExample}</span>
              </p>
              <p className="mt-2.5 text-xs leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
                {appLang === 'tr' ? item.whyTr : item.whyEn}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* GitHub Pages Deployment & Remote Backend Connection */}
      <section className="mt-10 rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] p-6 dark:border-[#27272A] dark:bg-[#151518]">
        <div className="flex items-start gap-3">
          <Globe className="mt-0.5 h-5 w-5 shrink-0 text-[#1D4ED8] dark:text-[#3B82F6]" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
              {appLang === 'tr'
                ? 'GitHub Pages (gh-pages) Yayınlama ve Sunucu Bağlantısı'
                : 'GitHub Pages (gh-pages) Deployment & Backend Connection'}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
              {appLang === 'tr'
                ? 'Arayüzü doğrudan gh-pages dalında statik olarak yayınlayabilirsiniz. Statik sayfadan yapay zekâ motoruna ve PDF/DOCX dönüştürücüye bağlanmak için çalışan Express/Cloud Run sunucu adresinizi aşağıya girebilirsiniz.'
                : 'Deploy the frontend directly to your gh-pages branch via npm run deploy or the included GitHub Actions workflow. When running on github.io, enter your live backend server URL below to route AI humanization and document exports.'}
            </p>

            <pre className="mt-4 overflow-x-auto rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] p-3.5 font-mono-tabular text-xs text-[#18181B] dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#E4E4E7]">
              <code>{`npm run build:gh-pages\nnpm run deploy   # pushes dist/ to gh-pages branch`}</code>
            </pre>

            <form onSubmit={handleSaveBackend} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
              <input
                type="url"
                value={backendUrl}
                onChange={(e) => {
                  setBackendUrl(e.target.value);
                  setTestStatus('idle');
                }}
                placeholder="https://kalem-studio.onrender.com"
                aria-label="Backend server URL"
                className="flex-1 rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] px-3.5 py-2 text-sm text-[#18181B] focus:border-[#1D4ED8] focus:outline-none dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#F4F4F0] dark:focus:border-[#3B82F6]"
              />
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={!backendUrl.trim() || testStatus === 'testing'}
                className="inline-flex items-center justify-center rounded-lg border border-[#E4E4DF] px-4 py-2 text-sm font-medium text-[#18181B] transition-colors hover:bg-[#F8F8F6] disabled:opacity-45 cursor-pointer dark:border-[#27272A] dark:text-[#F4F4F0] dark:hover:bg-[#1E1E24]"
              >
                {testStatus === 'testing'
                  ? '...'
                  : appLang === 'tr'
                    ? 'Bağlantıyı Test Et'
                    : 'Test Connection'}
              </button>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] cursor-pointer dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
              >
                {savedFlag && <Check className="h-4 w-4" />}
                <span>
                  {savedFlag
                    ? appLang === 'tr'
                      ? 'Kaydedildi'
                      : 'Saved'
                    : appLang === 'tr'
                      ? 'Sunucu Adresini Kaydet'
                      : 'Save Backend URL'}
                </span>
              </button>
            </form>

            {testStatus === 'ok' && (
              <p className="mt-2.5 text-xs font-medium text-[#15803D] dark:text-[#4ADE80]">
                {appLang === 'tr'
                  ? 'Sunucu bağlantısı doğrulandı (/api/health: ok). Kaydet düğmesine basabilirsiniz.'
                  : 'Backend connection verified (/api/health: ok). Click Save Backend URL to use it.'}
              </p>
            )}
            {testStatus === 'error' && (
              <p className="mt-2.5 text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">
                {appLang === 'tr'
                  ? 'Sunucuya ulaşılamadı. Render ücretsiz planı uyku modundaysa 30-50 saniye bekleyip tekrar deneyin.'
                  : 'Could not reach backend. If Render free tier is waking up from sleep, wait 30–50 seconds and retry.'}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* MIT License */}
      <section className="mt-10 rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] p-6 dark:border-[#27272A] dark:bg-[#151518]">
        <h2 className="font-display text-xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
          {t.openSourceView.licenseTitle}
        </h2>
        <pre className="mt-4 overflow-x-auto rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] p-4 font-mono-tabular text-xs leading-relaxed text-[#52525B] dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#A1A1AA]">
          {MIT_LICENSE_TEXT}
        </pre>
      </section>
    </div>
  );
}
