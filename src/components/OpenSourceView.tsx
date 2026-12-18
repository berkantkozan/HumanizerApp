import { Check, Code2, Cpu, Database, Download, Globe, Layers, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiUrl, getApiBaseUrl, getStoredApiBaseUrl, setStoredApiBaseUrl } from '../lib/api';
import { BROWSER_MODEL_SPECS } from '../lib/browserNeuralConfig';
import type { Translations } from '../lib/i18n';
import { CORPUS_META, CORPUS_SOURCES, EMPIRICAL_PROFILES } from '../shared/corpusProfiles';
import type { AppLanguage, NeuralEngineCapabilities } from '../shared/types';

interface OpenSourceViewProps {
  appLang: AppLanguage;
  neuralCapabilities?: NeuralEngineCapabilities | null;
  onRefreshCapabilities?: () => Promise<void>;
  onOpenBrowserModels?: () => void;
  t: Translations;
}

interface CorpusEntryPreview {
  id: string;
  lang: 'tr' | 'en';
  label: 'human' | 'ai';
  register: string;
  dataset: string;
  model: string;
  snippet: string;
  traits: string[];
  hasEmbedding: boolean;
  avgSentenceLength: number;
  sentenceLengthCV: number;
}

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

export function OpenSourceView({
  appLang,
  neuralCapabilities,
  onRefreshCapabilities,
  onOpenBrowserModels,
  t,
}: OpenSourceViewProps) {
  const [backendUrl, setBackendUrl] = useState<string>(() => getStoredApiBaseUrl());
  const [savedFlag, setSavedFlag] = useState(false);
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'ok' | 'error'>('idle');
  const [testNeuralNote, setTestNeuralNote] = useState<string | null>(null);
  const [bundleError, setBundleError] = useState<string | null>(null);
  const [isDownloadingBundle, setIsDownloadingBundle] = useState(false);

  const [benchLang, setBenchLang] = useState<'tr' | 'en'>(appLang);
  const [explorerLabel, setExplorerLabel] = useState<'all' | 'human' | 'ai'>('all');
  const [explorerQuery, setExplorerQuery] = useState('');
  const [explorerItems, setExplorerItems] = useState<CorpusEntryPreview[]>([]);
  const [explorerTotal, setExplorerTotal] = useState<number>(0);
  const [explorerLoading, setExplorerLoading] = useState(false);
  const [explorerOffline, setExplorerOffline] = useState(false);

  const profile = EMPIRICAL_PROFILES[benchLang];

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setExplorerLoading(true);
      setExplorerOffline(false);
      try {
        const qs = new URLSearchParams({
          lang: benchLang,
          label: explorerLabel,
          q: explorerQuery.trim(),
          limit: '6',
        });
        const res = await fetch(apiUrl(`/api/rag/corpus?${qs.toString()}`));
        const ct = res.headers.get('content-type') || '';
        if (!res.ok || !ct.includes('application/json')) throw new Error('offline');
        const data = (await res.json()) as { total: number; items: CorpusEntryPreview[] };
        if (!cancelled) {
          setExplorerItems(data.items || []);
          setExplorerTotal(data.total || 0);
        }
      } catch {
        if (!cancelled) {
          setExplorerOffline(true);
          setExplorerItems([]);
        }
      } finally {
        if (!cancelled) setExplorerLoading(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [benchLang, explorerLabel, explorerQuery]);

  const handleSaveBackend = (e: React.FormEvent) => {
    e.preventDefault();
    setStoredApiBaseUrl(backendUrl);
    setSavedFlag(true);
    setTestStatus('idle');
    setTestNeuralNote(null);
    onRefreshCapabilities?.();
    setTimeout(() => setSavedFlag(false), 1800);
  };

  const handleTestConnection = async () => {
    const base =
      backendUrl.trim().replace(/\/+$/, '') ||
      getApiBaseUrl() ||
      (typeof window !== 'undefined' ? window.location.origin : '');
    if (!base) return;
    setTestStatus('testing');
    setTestNeuralNote(null);
    try {
      const res = await fetch(`${base}/api/health?force=1`);
      if (!res.ok) throw new Error('Health check failed');
      const data = (await res.json()) as {
        status?: string;
        neuralEngine?: NeuralEngineCapabilities;
      };
      if (data.status === 'ok') {
        setTestStatus('ok');
        const ne = data.neuralEngine;
        if (ne?.configured && ne.available) {
          const loaded = ne.detectorsLoaded.length ? ne.detectorsLoaded.join(', ') : 'hazırlanıyor';
          setTestNeuralNote(
            appLang === 'tr'
              ? `Nöral HF Space bağlı (${loaded}).`
              : `Neural HF Space connected (${loaded}).`
          );
        } else if (ne?.configured) {
          setTestNeuralNote(
            appLang === 'tr'
              ? 'HF_SPACE_URL tanımlı; Space şu an uyku modundan uyanıyor olabilir (30–60 sn).'
              : 'HF_SPACE_URL is set; your Space may be waking from sleep (30–60s).'
          );
        } else {
          setTestNeuralNote(
            appLang === 'tr'
              ? 'HF_SPACE_URL henüz tanımlı değil (yalnızca yüzeysel RAG tahmini etkin).'
              : 'HF_SPACE_URL is not configured yet (surface RAG fallback only).'
          );
        }
      } else {
        setTestStatus('error');
      }
    } catch {
      setTestStatus('error');
    }
  };

  const handleDownloadHfBundle = async () => {
    setIsDownloadingBundle(true);
    setBundleError(null);
    try {
      const res = await fetch(apiUrl('/api/hf-space/bundle'));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'kalem-hf-space.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setBundleError(
        appLang === 'tr'
          ? 'Paket indirilemedi; önce canlı sunucuyu bağlayın veya GitHub deponuzdaki /hf-space klasörünü doğrudan kullanın.'
          : 'Could not download bundle; connect your live backend first or upload the /hf-space folder directly from your GitHub repo.'
      );
    } finally {
      setIsDownloadingBundle(false);
    }
  };

  const comparisonRows =
    benchLang === 'tr'
      ? [
          {
            labelTr: 'Ortalama Cümle Uzunluğu (kelime)',
            labelEn: 'Avg. Sentence Length (words)',
            h: profile.humanMeans.avgSentenceLength,
            hAcad: profile.academicHumanMeans.avgSentenceLength,
            a: profile.modernAiMeans.avgSentenceLength,
          },
          {
            labelTr: 'Cümle Ritim Varyasyonu (CV = σ / ort.)',
            labelEn: 'Rhythm Variance (CV = σ / mean)',
            h: profile.humanMeans.sentenceLengthCV,
            hAcad: profile.academicHumanMeans.sentenceLengthCV,
            a: profile.modernAiMeans.sentenceLengthCV,
          },
          {
            labelTr: 'Uzun Cümle Oranı (20+ kelime, %)',
            labelEn: 'Long Sentences (20+ words, %)',
            h: `${profile.humanMeans.longSentencePct}%`,
            hAcad: `${profile.academicHumanMeans.longSentencePct}%`,
            a: `${profile.modernAiMeans.longSentencePct}%`,
          },
          {
            labelTr: 'Virgül Yoğunluğu (/ 100 kelime)',
            labelEn: 'Comma Density (/ 100 words)',
            h: profile.humanMeans.commaPer100,
            hAcad: profile.academicHumanMeans.commaPer100,
            a: profile.modernAiMeans.commaPer100,
          },
          {
            labelTr: 'Parantez Kullanımı (/ 100 kelime)',
            labelEn: 'Parentheticals (/ 100 words)',
            h: profile.humanMeans.parenPer100,
            hAcad: profile.academicHumanMeans.parenPer100,
            a: profile.modernAiMeans.parenPer100,
          },
          {
            labelTr: 'Tire & İki Nokta (/ 100 kelime)',
            labelEn: 'Dashes & Colons (/ 100 words)',
            h: (profile.humanMeans.dashPer100 + profile.humanMeans.semiColonColonPer100).toFixed(2),
            hAcad: (
              profile.academicHumanMeans.dashPer100 +
              profile.academicHumanMeans.semiColonColonPer100
            ).toFixed(2),
            a: (profile.modernAiMeans.dashPer100 + profile.modernAiMeans.semiColonColonPer100).toFixed(2),
          },
          {
            labelTr: 'Yapısal YZ Kalıbı (/ 100 kelime)',
            labelEn: 'Structural AI Tells (/ 100 words)',
            h: profile.humanMeans.structuralTellPer100,
            hAcad: profile.academicHumanMeans.structuralTellPer100,
            a: profile.modernAiMeans.structuralTellPer100,
          },
          {
            labelTr: 'YZ Sözlüğü (/ 100 kelime)',
            labelEn: 'AI Excess Lexicon (/ 100 words)',
            h: profile.humanMeans.aiLexiconPer100,
            hAcad: profile.academicHumanMeans.aiLexiconPer100,
            a: profile.modernAiMeans.aiLexiconPer100,
          },
          {
            labelTr: 'Doğal İnsan Bağları (/ 100 kelime)',
            labelEn: 'Human Discourse Anchors (/ 100 words)',
            h: profile.humanMeans.humanAnchorPer100,
            hAcad: profile.academicHumanMeans.humanAnchorPer100,
            a: profile.modernAiMeans.humanAnchorPer100,
          },
        ]
      : [
          {
            labelTr: 'Cümle Ritim Sapması (σ)',
            labelEn: 'Sentence Length Std. Dev. (σ)',
            h: profile.humanMeans.sentenceLengthStdDev,
            hAcad: profile.academicHumanMeans.sentenceLengthStdDev,
            a: profile.modernAiMeans.sentenceLengthStdDev,
          },
          {
            labelTr: 'Cümle Ritim Varyasyonu (CV)',
            labelEn: 'Rhythm Variance (CV = σ / mean)',
            h: profile.humanMeans.sentenceLengthCV,
            hAcad: profile.academicHumanMeans.sentenceLengthCV,
            a: profile.modernAiMeans.sentenceLengthCV,
          },
          {
            labelTr: 'Kısa Cümle Oranı (≤10 kelime, %)',
            labelEn: 'Short Sentences (≤10 words, %)',
            h: `${profile.humanMeans.shortSentencePct}%`,
            hAcad: `${profile.academicHumanMeans.shortSentencePct}%`,
            a: `${profile.modernAiMeans.shortSentencePct}%`,
          },
          {
            labelTr: 'Uzun Sözcük Oranı (8+ harf, %)',
            labelEn: 'Long Words (8+ chars, %)',
            h: `${profile.humanMeans.longWordPct}%`,
            hAcad: `${profile.academicHumanMeans.longWordPct}%`,
            a: `${profile.modernAiMeans.longWordPct}%`,
          },
          {
            labelTr: 'MATTR-40 Sözcük Çeşitliliği (%)',
            labelEn: 'MATTR-40 Lexical Diversity (%)',
            h: `${profile.humanMeans.mattr40}%`,
            hAcad: `${profile.academicHumanMeans.mattr40}%`,
            a: `${profile.modernAiMeans.mattr40}%`,
          },
          {
            labelTr: 'Parantez Kullanımı (/ 100 kelime)',
            labelEn: 'Parentheticals (/ 100 words)',
            h: profile.humanMeans.parenPer100,
            hAcad: profile.academicHumanMeans.parenPer100,
            a: profile.modernAiMeans.parenPer100,
          },
          {
            labelTr: 'Benzersiz Cümle Açılışı (%)',
            labelEn: 'Unique Sentence Openers (%)',
            h: `${profile.humanMeans.uniqueOpenerPct}%`,
            hAcad: `${profile.academicHumanMeans.uniqueOpenerPct}%`,
            a: `${profile.modernAiMeans.uniqueOpenerPct}%`,
          },
          {
            labelTr: 'Yapısal YZ Kalıbı (/ 100 kelime)',
            labelEn: 'Structural AI Tells (/ 100 words)',
            h: profile.humanMeans.structuralTellPer100,
            hAcad: profile.academicHumanMeans.structuralTellPer100,
            a: profile.modernAiMeans.structuralTellPer100,
          },
          {
            labelTr: 'YZ Sözlüğü (/ 100 kelime)',
            labelEn: 'AI Excess Lexicon (/ 100 words)',
            h: profile.humanMeans.aiLexiconPer100,
            hAcad: profile.academicHumanMeans.aiLexiconPer100,
            a: profile.modernAiMeans.aiLexiconPer100,
          },
          {
            labelTr: 'Doğal İnsan Bağları (/ 100 kelime)',
            labelEn: 'Human Discourse Anchors (/ 100 words)',
            h: profile.humanMeans.humanAnchorPer100,
            hAcad: profile.academicHumanMeans.humanAnchorPer100,
            a: profile.modernAiMeans.humanAnchorPer100,
          },
        ];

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
          <Database className="h-5 w-5 text-[#1D4ED8] dark:text-[#3B82F6]" aria-hidden="true" />
          <h2 className="mt-3 font-display text-lg font-semibold text-[#18181B] dark:text-[#F4F4F0]">
            {t.openSourceView.principlesTitle}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
            {appLang === 'tr'
              ? `Her taslak hem 256 boyutlu ${CORPUS_META.embeddingModel} vektörü hem de 20 boyutlu üslup vektörüyle taranır. ${CORPUS_META.totalIndexed} indeksli pasaj içinden en yakın yapay zekâ anti-örnekleri ve aynı türdeki gerçek insan referansları çekilir.`
              : `Every draft is queried in dual vector space: 256-dim ${CORPUS_META.embeddingModel} embeddings plus 20-dim importance-weighted stylometry. The index retrieves nearest AI anti-patterns to avoid and authentic same-register human exemplars to guide cadence.`}
          </p>
        </div>

        <div className="rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] p-6 dark:border-[#27272A] dark:bg-[#151518]">
          <Layers className="h-5 w-5 text-[#1D4ED8] dark:text-[#3B82F6]" aria-hidden="true" />
          <h2 className="mt-3 font-display text-lg font-semibold text-[#18181B] dark:text-[#F4F4F0]">
            {appLang === 'tr'
              ? 'Anlamsal Ayrıştırma ve Yeniden Yazım'
              : 'Semantic De-Anchoring Pipeline'}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
            {appLang === 'tr'
              ? 'Dengeli ve Derin modlarda kaynak metin önce üslupsuz olgusal notlara indirgenir; ardından model orijinal YZ cümle iskeletini görmeden, yalnızca bu notlar ve getirilen RAG insan örnekleriyle düz metin (JSON kısıtsız) üretir.'
              : 'In Balanced and Deep modes, drafts are distilled into terse unstyled factual notes first. The model then writes fresh plain prose (without JSON grammar constraints) from those notes plus retrieved human exemplars—with a citation & entity-leak guard.'}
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

      {/* Free In-Browser ONNX Neural Models (Default — Zero Server) */}
      <section className="mt-10 overflow-hidden rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] dark:border-[#27272A] dark:bg-[#151518]">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4E4DF] p-6 dark:border-[#27272A]">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-[#15803D] dark:text-[#4ADE80]">
              <Cpu className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="text-xs font-semibold">
                {appLang === 'tr'
                  ? 'Tarayıcı İçi ONNX · WebGPU / WASM (Bugün Ücretsiz, Sunucu Gerekmez)'
                  : 'In-Browser ONNX · WebGPU / WASM (Free Today, No Server Needed)'}
              </span>
            </div>
            <h2 className="mt-2 font-display text-2xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
              {appLang === 'tr'
                ? 'Hazır Açık Kaynak Nöral Dedektörler ve İnsansılaştırıcılar'
                : 'Integrated Pretrained Neural Detectors & Open-Weight Humanizers'}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
              {appLang === 'tr'
                ? 'Hugging Face artık ücretsiz cpu-basic Docker Space’ler için PRO abonelik, ücretsiz ZeroGPU içinse en az 30 günlük hesap istiyor. Bu nedenle Kalem Studio aşağıdaki 4 açık kaynaklı ONNX modelini doğrudan tarayıcınızda çalıştırır — GitHub Pages ve Hugging Face Static Space üzerinde tamamen ücretsiz, kotasız ve beklemeden.'
                : 'Hugging Face now requires a PRO subscription for cpu-basic Docker Spaces and a 30+ day account for free ZeroGPU. Kalem Studio therefore runs the 4 open-source ONNX models below directly inside your browser—100% free with no quota on both GitHub Pages and Hugging Face Static Spaces.'}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-[#6B6B68] dark:text-[#A1A1AA]">
              {appLang === 'tr'
                ? 'İsteğe bağlı indirme: Her ziyaretçi yalnızca istediği modeli tıkladığında kendi tarayıcı önbelleğine bir kez indirir; sayfa açılışında otomatik indirme yapılmaz. İndirmek istemeyenler Hibrit (Gemini) moduyla sıfır indirmeyle devam edebilir.'
                : 'Opt-in caching: each visitor downloads a model once into their own browser cache only when they click to use it—never on page load. Anyone can skip downloading and keep using Hybrid (Gemini) mode.'}
            </p>
          </div>

          {onOpenBrowserModels && (
            <button
              type="button"
              onClick={onOpenBrowserModels}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap shrink-0 cursor-pointer dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
            >
              <span>
                {appLang === 'tr' ? 'Stüdyoda Modelleri Aç →' : 'Open Models in Studio →'}
              </span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E4E4DF] bg-[#F8F8F6] text-[#6B6B68] dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#A1A1AA]">
              <tr>
                <th className="px-6 py-2.5 font-medium">{appLang === 'tr' ? 'Görev' : 'Role'}</th>
                <th className="px-3 py-2.5 font-medium">{appLang === 'tr' ? 'Dil' : 'Lang'}</th>
                <th className="px-4 py-2.5 font-medium">Model</th>
                <th className="px-3 py-2.5 font-medium">{appLang === 'tr' ? 'Boyut' : 'Size'}</th>
                <th className="px-3 py-2.5 font-medium">{appLang === 'tr' ? 'Lisans' : 'License'}</th>
                <th className="px-6 py-2.5 font-medium">{appLang === 'tr' ? 'Çalışma Şekli' : 'Runtime'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4DF] dark:divide-[#27272A]">
              {BROWSER_MODEL_SPECS.map((spec) => (
                <tr key={spec.id}>
                  <td className="px-6 py-2.5 text-[#18181B] dark:text-[#F4F4F0]">
                    {spec.role === 'detector'
                      ? appLang === 'tr'
                        ? 'YZ Dedektörü'
                        : 'AI Detector'
                      : appLang === 'tr'
                        ? 'Açık İnsansılaştırıcı'
                        : 'Open Humanizer'}
                  </td>
                  <td className="px-3 py-2.5 font-mono-tabular text-[#52525B] dark:text-[#D4D4D8]">
                    {spec.langLabel}
                  </td>
                  <td className="px-4 py-2.5 font-mono-tabular font-medium text-[#18181B] dark:text-[#F4F4F0]">
                    <a
                      href={`https://huggingface.co/${spec.repoId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-[#1D4ED8] hover:underline dark:hover:text-[#93C5FD]"
                    >
                      {spec.repoId}
                    </a>
                  </td>
                  <td className="px-3 py-2.5 font-mono-tabular text-[#52525B] dark:text-[#D4D4D8]">
                    {spec.sizeMb >= 1000 ? `${(spec.sizeMb / 1000).toFixed(2)} GB` : `${spec.sizeMb} MB`}
                  </td>
                  <td className="px-3 py-2.5 font-mono-tabular text-[#6B6B68] dark:text-[#A1A1AA]">
                    {spec.license}
                  </td>
                  <td className="px-6 py-2.5 text-[#52525B] dark:text-[#D4D4D8]">
                    {appLang === 'tr' ? spec.runtimeLabelTr : spec.runtimeLabelEn}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Optional Server-Side Docker Neural Model Service */}
      <section
        id="hf-space-setup"
        className="mt-6 overflow-hidden rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] dark:border-[#27272A] dark:bg-[#151518]"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4E4DF] p-6 dark:border-[#27272A]">
          <div className="max-w-2xl">
            <span className="text-xs font-semibold text-[#6B6B68] dark:text-[#A1A1AA]">
              {appLang === 'tr'
                ? 'İsteğe Bağlı Sunucu Servisi · Docker (/hf-space)'
                : 'Optional Server-Side Service · Docker (/hf-space)'}
            </span>
            <h3 className="mt-1 font-display text-lg font-semibold text-[#18181B] dark:text-[#F4F4F0]">
              {appLang === 'tr'
                ? 'Kendi Sunucunuzda veya HF PRO Üzerinde Çalıştırın'
                : 'Self-Host via Docker, Local Python, or HF PRO'}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
              {appLang === 'tr'
                ? 'Ziyaretçilerin tarayıcıya model indirmesini istemiyorsanız ve 16 GB+ RAM’li kendi Docker sunucunuz, yerel bilgisayarınız veya Hugging Face PRO aboneliğiniz varsa /hf-space FastAPI servisini dağıtıp Render’da HF_SPACE_URL ile bağlayabilirsiniz. (Not: HF Docker cpu-basic artık PRO gerektirir; ücretsiz ZeroGPU için hesabın en az 30 günlük olması gerekir.)'
                : 'If you prefer keeping model weights off visitor browsers and have a 16 GB+ RAM Docker host, local machine, or Hugging Face PRO subscription, deploy the /hf-space FastAPI service and point HF_SPACE_URL on Render to it. (Note: HF Docker cpu-basic now requires PRO; free ZeroGPU requires an account at least 30 days old.)'}
            </p>
            {neuralCapabilities?.configured && (
              <p className="mt-2 text-xs font-medium text-[#15803D] dark:text-[#4ADE80]">
                {neuralCapabilities.available
                  ? appLang === 'tr'
                    ? `Bağlı sunucu etkin — yüklü dedektörler: ${neuralCapabilities.detectorsLoaded.join(', ') || 'hazırlanıyor'}.`
                    : `Connected server active — loaded detectors: ${neuralCapabilities.detectorsLoaded.join(', ') || 'warming up'}.`
                  : appLang === 'tr'
                    ? 'HF_SPACE_URL tanımlı; servis uykudan uyanıyor veya ilk kez model indiriyor olabilir.'
                    : 'HF_SPACE_URL is configured; the service may be waking from sleep or downloading weights.'}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleDownloadHfBundle}
            disabled={isDownloadingBundle}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] px-4 py-2 text-xs font-medium text-[#18181B] transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#F4F4F0] dark:hover:border-[#3B82F6] dark:hover:text-[#93C5FD]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {isDownloadingBundle
                ? '...'
                : appLang === 'tr'
                  ? 'Docker Paketini İndir (.zip)'
                  : 'Download Docker Bundle (.zip)'}
            </span>
          </button>
        </div>

        {bundleError && (
          <p className="border-b border-[#E4E4DF] bg-[#FEF3C7]/40 px-6 py-2.5 text-xs text-[#78350F] dark:border-[#27272A] dark:bg-[#451A03]/25 dark:text-[#FDE68A]">
            {bundleError}
          </p>
        )}

        <div className="overflow-x-auto border-b border-[#E4E4DF] dark:border-[#27272A]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E4E4DF] bg-[#F8F8F6] text-[#6B6B68] dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#A1A1AA]">
              <tr>
                <th className="px-6 py-2.5 font-medium">{appLang === 'tr' ? 'Görev' : 'Role'}</th>
                <th className="px-3 py-2.5 font-medium">{appLang === 'tr' ? 'Dil' : 'Lang'}</th>
                <th className="px-4 py-2.5 font-medium">Model</th>
                <th className="px-3 py-2.5 font-medium">{appLang === 'tr' ? 'Lisans' : 'License'}</th>
                <th className="px-6 py-2.5 font-medium">{appLang === 'tr' ? 'Çalışma Şekli' : 'Runtime'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4DF] dark:divide-[#27272A]">
              {[
                {
                  roleTr: 'Birincil YZ Dedektörü',
                  roleEn: 'Primary AI Detector',
                  lang: 'EN + TR',
                  id: 'sloptotal/multilingual-fast-ai-detector',
                  license: 'MIT',
                  note: 'INT8 ONNX · 294 MB · 2.048 token',
                },
                {
                  roleTr: 'Uzman YZ Dedektörü',
                  roleEn: 'Specialist AI Detector',
                  lang: 'EN',
                  id: 'desklib/ai-text-detector-v1.01',
                  license: 'MIT',
                  note: 'DeBERTa-v3-large · PyTorch CPU',
                },
                {
                  roleTr: 'Uzman YZ Dedektörü',
                  roleEn: 'Specialist AI Detector',
                  lang: 'TR',
                  id: 'ads2009/turkish-ai-text-detector-convbert-last',
                  license: 'Apache-2.0',
                  note: 'ConvBERTurk · PyTorch CPU',
                },
                {
                  roleTr: 'Açık Ağırlıklı İnsansılaştırıcı',
                  roleEn: 'Open-Weight Humanizer',
                  lang: 'TR',
                  id: 'ekremcet/humanizer-tr',
                  license: 'Apache-2.0',
                  note: 'Qwen3-1.7B Q4F16 ONNX · 1.52 GB',
                },
                {
                  roleTr: 'Açık Ağırlıklı İnsansılaştırıcı',
                  roleEn: 'Open-Weight Humanizer',
                  lang: 'EN',
                  id: 'mradermacher/authormist-originality-GGUF',
                  license: 'MIT',
                  note: 'Qwen2.5-3B RL Q4_K_M GGUF · 1.84 GB',
                },
              ].map((m) => (
                <tr key={m.id}>
                  <td className="px-6 py-2.5 text-[#18181B] dark:text-[#F4F4F0]">
                    {appLang === 'tr' ? m.roleTr : m.roleEn}
                  </td>
                  <td className="px-3 py-2.5 font-mono-tabular text-[#52525B] dark:text-[#D4D4D8]">{m.lang}</td>
                  <td className="px-4 py-2.5 font-mono-tabular font-medium text-[#18181B] dark:text-[#F4F4F0]">
                    <a
                      href={`https://huggingface.co/${m.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-[#1D4ED8] hover:underline dark:hover:text-[#93C5FD]"
                    >
                      {m.id}
                    </a>
                  </td>
                  <td className="px-3 py-2.5 font-mono-tabular text-[#6B6B68] dark:text-[#A1A1AA]">{m.license}</td>
                  <td className="px-6 py-2.5 font-mono-tabular text-[#52525B] dark:text-[#D4D4D8]">{m.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-3 text-xs leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
          <div className="rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] p-4 dark:border-[#27272A] dark:bg-[#0D0D0F]">
            <p className="font-mono-tabular font-semibold text-[#18181B] dark:text-[#F4F4F0]">
              01 · {appLang === 'tr' ? 'Ortam Seç' : 'Pick a Host'}
            </p>
            <p className="mt-1.5">
              {appLang === 'tr'
                ? '16 GB+ RAM’li herhangi bir VPS/Docker sunucusu, yerel bilgisayar (Python 3.11) veya Hugging Face PRO (Docker → CPU basic) üzerinde çalıştırabilirsiniz.'
                : 'Run on any 16 GB+ RAM Docker host/VPS, your local machine (Python 3.11), or a Hugging Face PRO Space (Docker → CPU basic).'}
            </p>
          </div>
          <div className="rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] p-4 dark:border-[#27272A] dark:bg-[#0D0D0F]">
            <p className="font-mono-tabular font-semibold text-[#18181B] dark:text-[#F4F4F0]">
              02 · {appLang === 'tr' ? 'Derle ve Başlat' : 'Build & Start'}
            </p>
            <p className="mt-1.5">
              {appLang === 'tr'
                ? 'Depodaki /hf-space (veya .zip) içindeki 4 dosyayı kullanın: docker build -t kalem-models . ve docker run -p 7860:7860 -e SPACE_API_KEY=... kalem-models.'
                : 'Use the 4 files from /hf-space (or the zip): docker build -t kalem-models . and docker run -p 7860:7860 -e SPACE_API_KEY=... kalem-models.'}
            </p>
          </div>
          <div className="rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] p-4 dark:border-[#27272A] dark:bg-[#0D0D0F]">
            <p className="font-mono-tabular font-semibold text-[#18181B] dark:text-[#F4F4F0]">
              03 · {appLang === 'tr' ? 'Backend’e Bağla' : 'Link to Backend'}
            </p>
            <p className="mt-1.5">
              {appLang === 'tr'
                ? 'Render backend servisinizin Environment sekmesine HF_SPACE_URL (ve kullandıysanız HF_SPACE_TOKEN) ekleyip kaydedin. Sunucu dedektörleri otomatik devreye girer.'
                : 'In your Render backend Environment tab, add HF_SPACE_URL (plus HF_SPACE_TOKEN if you set SPACE_API_KEY) and save. Server-side detectors activate automatically.'}
            </p>
          </div>
        </div>
      </section>

      {/* Empirical Benchmarks & Model Evaluation */}
      <section className="mt-10 rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] overflow-hidden dark:border-[#27272A] dark:bg-[#151518]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4DF] p-6 dark:border-[#27272A]">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
              {t.openSourceView.turkishRulesTitle}
            </h2>
            <p className="mt-1 text-xs font-mono-tabular text-[#6B6B68] dark:text-[#A1A1AA]">
              {CORPUS_META.totalAnalyzed} {appLang === 'tr' ? 'analiz edilen belge' : 'documents analyzed'} ·{' '}
              {CORPUS_META.totalIndexed} {appLang === 'tr' ? 'RAG vektör pasajı' : 'indexed RAG passages'} ·{' '}
              {CORPUS_META.embeddingModel} ({CORPUS_META.embeddingDim}-dim Int8) · {CORPUS_META.generatedAt}
            </p>
          </div>

          <div className="inline-flex items-center rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] p-0.5 dark:border-[#27272A] dark:bg-[#0D0D0F]">
            <button
              type="button"
              onClick={() => setBenchLang('tr')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                benchLang === 'tr'
                  ? 'bg-white text-[#18181B] shadow-xs dark:bg-[#27272A] dark:text-[#F4F4F0]'
                  : 'text-[#6B6B68] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F0]'
              }`}
            >
              {appLang === 'tr' ? 'Türkçe (1.340)' : 'Turkish (1,340)'}
            </button>
            <button
              type="button"
              onClick={() => setBenchLang('en')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                benchLang === 'en'
                  ? 'bg-white text-[#18181B] shadow-xs dark:bg-[#27272A] dark:text-[#F4F4F0]'
                  : 'text-[#6B6B68] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F0]'
              }`}
            >
              {appLang === 'tr' ? 'İngilizce (920)' : 'English (920)'}
            </button>
          </div>
        </div>

        {/* Cross-Validation Metric Strip */}
        <div className="grid grid-cols-1 divide-y divide-[#E4E4DF] border-b border-[#E4E4DF] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4 dark:divide-[#27272A] dark:border-[#27272A]">
          <div className="p-5">
            <p className="text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
              {appLang === 'tr' ? 'İnsan / YZ Analiz Edilen' : 'Human / AI Analyzed'}
            </p>
            <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
              {profile.humanAnalyzed} / {profile.aiAnalyzed}
            </p>
            <p className="mt-0.5 font-mono-tabular text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
              {appLang === 'tr' ? 'İndeksli' : 'Indexed'}: {profile.indexedHuman} H · {profile.indexedAi} AI
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
              {benchLang === 'tr'
                ? appLang === 'tr'
                  ? 'Lojistik CV (vs. GPT-4/4o)'
                  : 'Logistic 5-Fold (vs. GPT-4/4o)'
                : appLang === 'tr'
                  ? 'Lojistik 5-Kat CV Doğruluğu'
                  : 'Logistic 5-Fold Accuracy'}
            </p>
            <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
              {benchLang === 'tr' && profile.logisticModernAccuracyPct
                ? `${profile.logisticModernAccuracyPct}%`
                : `${profile.logisticAccuracyPct}%`}
            </p>
            <p className="mt-0.5 font-mono-tabular text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
              ROC-AUC{' '}
              {benchLang === 'tr' && profile.logisticModernAuc
                ? profile.logisticModernAuc
                : profile.logisticAuc}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
              {appLang === 'tr' ? 'Embedding k-NN (LOO)' : 'Embedding k-NN (LOO)'}
            </p>
            <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
              {profile.embeddingKnnAccuracyPct > 0 ? `${profile.embeddingKnnAccuracyPct}%` : '—'}
            </p>
            <p className="mt-0.5 font-mono-tabular text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
              {profile.embeddingKnnAuc > 0 ? `ROC-AUC ${profile.embeddingKnnAuc}` : 'gemini-embedding-2'}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
              {appLang === 'tr' ? 'Hibrit RAG (LOO, k=15)' : 'Hybrid RAG (LOO, k=15)'}
            </p>
            <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#15803D] dark:text-[#4ADE80]">
              {profile.hybridRagAccuracyPct > 0 ? `${profile.hybridRagAccuracyPct}%` : '—'}
            </p>
            <p className="mt-0.5 font-mono-tabular text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
              {profile.hybridRagAuc > 0 ? `ROC-AUC ${profile.hybridRagAuc}` : '55% k-NN + 45% logistic'}
            </p>
          </div>
        </div>

        {/* Human vs AI Averages Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E4E4DF] bg-[#F8F8F6] text-[#6B6B68] dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#A1A1AA]">
              <tr>
                <th className="px-6 py-3 font-medium">{appLang === 'tr' ? 'Ölçülen Özellik' : 'Measured Feature'}</th>
                <th className="px-4 py-3 font-medium font-mono-tabular">
                  {appLang === 'tr' ? 'İnsan (Genel)' : 'Human (All)'}
                </th>
                <th className="px-4 py-3 font-medium font-mono-tabular">
                  {appLang === 'tr' ? 'İnsan (Akademik)' : 'Human (Academic)'}
                </th>
                <th className="px-6 py-3 font-medium font-mono-tabular">
                  {benchLang === 'tr'
                    ? 'GPT-4 / GPT-4o'
                    : appLang === 'tr'
                      ? 'YZ (Özetler)'
                      : 'AI (Abstracts)'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4DF] dark:divide-[#27272A]">
              {comparisonRows.map((r) => (
                <tr key={r.labelEn}>
                  <td className="px-6 py-2.5 text-[#18181B] dark:text-[#F4F4F0]">
                    {appLang === 'tr' ? r.labelTr : r.labelEn}
                  </td>
                  <td className="px-4 py-2.5 font-mono-tabular font-medium text-[#15803D] dark:text-[#4ADE80]">
                    {r.h}
                  </td>
                  <td className="px-4 py-2.5 font-mono-tabular text-[#52525B] dark:text-[#D4D4D8]">
                    {r.hAcad}
                  </td>
                  <td className="px-6 py-2.5 font-mono-tabular font-medium text-[#B91C1C] dark:text-[#FCA5A5]">
                    {r.a}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Monroe et al. Log-Odds Markers */}
        <div className="grid grid-cols-1 divide-y divide-[#E4E4DF] border-t border-[#E4E4DF] md:grid-cols-2 md:divide-x md:divide-y-0 dark:divide-[#27272A] dark:border-[#27272A]">
          <div className="p-6">
            <h3 className="text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]">
              {appLang === 'tr'
                ? 'YZ Korpusunda Öne Çıkan İfadeler (Log-Odds z)'
                : 'Empirically Over-Indexed in AI Corpus (Log-Odds z)'}
            </h3>
            <p className="mt-2 font-mono-tabular text-xs leading-relaxed text-[#52525B] dark:text-[#D4D4D8]">
              {profile.aiMarkers.map((m) => `${m.term} (+${m.zScore})`).join(' · ')}
            </p>
          </div>
          <div className="p-6">
            <h3 className="text-xs font-semibold text-[#15803D] dark:text-[#4ADE80]">
              {appLang === 'tr'
                ? 'İnsan Korpusunda Öne Çıkan İfadeler (Log-Odds z)'
                : 'Empirically Over-Indexed in Human Corpus (Log-Odds z)'}
            </h3>
            <p className="mt-2 font-mono-tabular text-xs leading-relaxed text-[#52525B] dark:text-[#D4D4D8]">
              {profile.humanMarkers.map((m) => `${m.term} (${m.zScore})`).join(' · ')}
            </p>
          </div>
        </div>
      </section>

      {/* Live RAG Corpus Explorer */}
      <section className="mt-10 rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] p-6 dark:border-[#27272A] dark:bg-[#151518]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
              {appLang === 'tr' ? 'Canlı RAG İndeks Gezgini' : 'Live RAG Corpus Explorer'}
            </h2>
            <p className="mt-1 text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
              {appLang === 'tr'
                ? 'Modelin yeniden yazım sırasında referans aldığı gerçek insan ve yapay zekâ pasajlarını inceleyin.'
                : 'Inspect the actual labeled human and AI passages stored inside the Style-RAG index.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] p-0.5 dark:border-[#27272A] dark:bg-[#0D0D0F]">
              {(['all', 'human', 'ai'] as const).map((lbl) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => setExplorerLabel(lbl)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    explorerLabel === lbl
                      ? 'bg-white text-[#18181B] shadow-xs dark:bg-[#27272A] dark:text-[#F4F4F0]'
                      : 'text-[#6B6B68] dark:text-[#A1A1AA]'
                  }`}
                >
                  {lbl === 'all'
                    ? appLang === 'tr'
                      ? 'Tümü'
                      : 'All'
                    : lbl === 'human'
                      ? appLang === 'tr'
                        ? 'İnsan'
                        : 'Human'
                      : 'AI'}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#A1A1AA]" />
              <input
                type="text"
                value={explorerQuery}
                onChange={(e) => setExplorerQuery(e.target.value)}
                placeholder={appLang === 'tr' ? 'Kelime veya model ara...' : 'Filter term or model...'}
                className="rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] py-1.5 pr-3 pl-8 text-xs text-[#18181B] focus:border-[#1D4ED8] focus:outline-none dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#F4F4F0]"
              />
            </div>
          </div>
        </div>

        {explorerOffline ? (
          <p className="mt-4 text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
            {appLang === 'tr'
              ? 'Canlı RAG indeksine erişmek için aşağıdan çalışan sunucu adresini bağlayın.'
              : 'Connect your live backend server URL below to browse the indexed RAG passages.'}
          </p>
        ) : explorerLoading ? (
          <p className="mt-4 text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
            {appLang === 'tr' ? 'Yükleniyor...' : 'Loading...'}
          </p>
        ) : (
          <>
            <p className="mt-3 font-mono-tabular text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
              {explorerTotal} {appLang === 'tr' ? 'eşleşen pasaj' : 'matching entries'} ({benchLang.toUpperCase()})
            </p>
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
              {explorerItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] p-3.5 text-xs dark:border-[#27272A] dark:bg-[#0D0D0F]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`font-semibold ${
                        item.label === 'human'
                          ? 'text-[#15803D] dark:text-[#4ADE80]'
                          : 'text-[#B91C1C] dark:text-[#F87171]'
                      }`}
                    >
                      {item.label === 'human'
                        ? appLang === 'tr'
                          ? 'İNSAN'
                          : 'HUMAN'
                        : `AI · ${item.model}`}
                    </span>
                    <span className="font-mono-tabular text-[#6B6B68] dark:text-[#A1A1AA]">
                      {item.register} · {item.avgSentenceLength} w/s · CV {item.sentenceLengthCV}
                    </span>
                  </div>
                  <p className="mt-1.5 leading-relaxed text-[#3F3F46] dark:text-[#D4D4D8]">
                    {item.snippet.slice(0, 260)}
                    {item.snippet.length > 260 ? '…' : ''}
                  </p>
                  <p className="mt-1.5 font-mono-tabular text-[11px] text-[#6B6B68] dark:text-[#A1A1AA]">
                    {item.dataset} · {item.traits.join(' · ')}
                  </p>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Cited Open Datasets Table */}
      <section className="mt-10 overflow-hidden rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] dark:border-[#27272A] dark:bg-[#151518]">
        <div className="border-b border-[#E4E4DF] px-6 py-4 dark:border-[#27272A]">
          <h2 className="font-display text-xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
            {appLang === 'tr' ? 'Kullanılan Açık Veri Setleri' : 'Source Datasets & Attribution'}
          </h2>
          <pre className="mt-2.5 overflow-x-auto rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] px-3 py-2 font-mono-tabular text-xs text-[#52525B] dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#D4D4D8]">
            <code>{`${CORPUS_META.buildScript}   # fetches datasets & builds server/data/style-rag-index.json`}</code>
          </pre>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E4E4DF] bg-[#F8F8F6] text-[#6B6B68] dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#A1A1AA]">
              <tr>
                <th className="px-6 py-2.5 font-medium">Dataset</th>
                <th className="px-3 py-2.5 font-medium">{appLang === 'tr' ? 'Dil' : 'Lang'}</th>
                <th className="px-3 py-2.5 font-medium">{appLang === 'tr' ? 'Tür' : 'Role'}</th>
                <th className="px-3 py-2.5 font-medium font-mono-tabular">H / AI</th>
                <th className="px-3 py-2.5 font-medium">{appLang === 'tr' ? 'Lisans' : 'License'}</th>
                <th className="px-6 py-2.5 font-medium">{appLang === 'tr' ? 'Açıklama' : 'Notes'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4DF] dark:divide-[#27272A]">
              {CORPUS_SOURCES.map((src) => (
                <tr key={`${src.id}-${src.language}`}>
                  <td className="px-6 py-2.5 font-mono-tabular font-medium text-[#18181B] dark:text-[#F4F4F0]">
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-[#1D4ED8] hover:underline dark:hover:text-[#93C5FD]"
                    >
                      {src.id}
                    </a>
                  </td>
                  <td className="px-3 py-2.5 font-mono-tabular uppercase text-[#52525B] dark:text-[#D4D4D8]">
                    {src.language}
                  </td>
                  <td className="px-3 py-2.5 text-[#52525B] dark:text-[#D4D4D8]">{src.role}</td>
                  <td className="px-3 py-2.5 font-mono-tabular text-[#18181B] dark:text-[#F4F4F0]">
                    {src.humanCount} / {src.aiCount}
                  </td>
                  <td className="px-3 py-2.5 font-mono-tabular text-[#6B6B68] dark:text-[#A1A1AA]">
                    {src.license}
                  </td>
                  <td className="px-6 py-2.5 text-[#52525B] dark:text-[#A1A1AA]">
                    {appLang === 'tr' ? src.noteTr : src.noteEn}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* GitHub Pages Deployment & Remote Backend Connection */}
      <section className="mt-10 rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] p-6 dark:border-[#27272A] dark:bg-[#151518]">
        <div className="flex items-start gap-3">
          <Globe className="mt-0.5 h-5 w-5 shrink-0 text-[#1D4ED8] dark:text-[#3B82F6]" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
              {appLang === 'tr'
                ? 'Statik Yayınlama (GitHub Pages / HF Space) ve Sunucu Bağlantısı'
                : 'Static Hosting (GitHub Pages / HF Space) & Backend Connection'}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
              {appLang === 'tr'
                ? 'Arayüz GitHub Pages ve Hugging Face Static Space üzerinde statik olarak yayınlanır ve varsayılan Render sunucusuna bağlanır. Kendi sunucunuzu kullanmak için adresini aşağıya girebilirsiniz.'
                : 'The frontend deploys statically to GitHub Pages and Hugging Face Static Spaces and connects to the default Render backend automatically. Enter a custom backend URL below to override it.'}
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
                placeholder={getApiBaseUrl() || 'https://humanizerapp-i4hz.onrender.com'}
                aria-label="Backend server URL"
                className="flex-1 rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] px-3.5 py-2 text-sm text-[#18181B] focus:border-[#1D4ED8] focus:outline-none dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#F4F4F0] dark:focus:border-[#3B82F6]"
              />
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testStatus === 'testing'}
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
                  ? 'Sunucu bağlantısı doğrulandı (/api/health: ok).'
                  : 'Backend connection verified (/api/health: ok).'}{' '}
                {testNeuralNote ? testNeuralNote : ''}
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
