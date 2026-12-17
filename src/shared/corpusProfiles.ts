import type { FeatureName } from './stylometryFeatures.ts';
import type { RagTriggeredRule } from './types.ts';

export interface CorpusSourceRecord {
  id: string;
  url: string;
  language: 'tr' | 'en';
  role: 'human' | 'ai' | 'paired';
  license: string;
  domains: string;
  models?: string;
  humanCount: number;
  aiCount: number;
  noteTr: string;
  noteEn: string;
}

export interface LogisticModelWeights {
  means: number[];
  stds: number[];
  weights: number[];
  bias: number;
}

export interface EmpiricalMarker {
  term: string;
  zScore: number;
}

export interface LanguageCorpusProfile {
  humanAnalyzed: number;
  aiAnalyzed: number;
  indexedHuman: number;
  indexedAi: number;
  logisticAccuracyPct: number;
  logisticAuc: number;
  logisticModernAccuracyPct?: number;
  logisticModernAuc?: number;
  embeddingKnnAccuracyPct: number;
  embeddingKnnAuc: number;
  hybridRagAccuracyPct: number;
  hybridRagAuc: number;
  humanMeans: Record<FeatureName, number>;
  aiMeans: Record<FeatureName, number>;
  academicHumanMeans: Record<FeatureName, number>;
  modernAiMeans: Record<FeatureName, number>;
  model: LogisticModelWeights;
  modelModern?: LogisticModelWeights;
  aiMarkers: EmpiricalMarker[];
  humanMarkers: EmpiricalMarker[];
}

export const CORPUS_META = {
  generatedAt: '2026-12-17',
  totalAnalyzed: 2260,
  totalIndexed: 360,
  embeddingModel: 'gemini-embedding-2',
  embeddingDim: 256,
  buildScript: 'npx tsx scripts/build-style-rag.ts',
};

export const CORPUS_SOURCES: CorpusSourceRecord[] = [
  {
    id: 'tum-nlp/neural-news-benchmark',
    url: 'https://huggingface.co/datasets/tum-nlp/neural-news-benchmark',
    language: 'tr',
    role: 'paired',
    license: 'OpenRAIL++',
    domains: 'News / Editorial',
    models: 'llama-chat-7b-finetuned, bloomz-3b-finetuned',
    humanCount: 240,
    aiCount: 240,
    noteTr: 'Aynı haber alanında eşleştirilmiş gerçek ve yapay zekâ Türkçe makaleleri.',
    noteEn: 'Domain-matched real and neural-generated Turkish news articles.',
  },
  {
    id: 'batubayk/TR-News',
    url: 'https://huggingface.co/datasets/batubayk/TR-News',
    language: 'tr',
    role: 'human',
    license: 'Open Research',
    domains: 'Journalism (Pre-2022)',
    humanCount: 220,
    aiCount: 0,
    noteTr: 'Nisan 2022 öncesi (ChatGPT öncesi) tamamen insan yazımı Türkçe haber ve köşe içerikleri.',
    noteEn: 'Pre-ChatGPT (published before April 2022) authentic human Turkish articles.',
  },
  {
    id: 'filiz-yalcin/turkish-thesis-abstracts',
    url: 'https://huggingface.co/datasets/filiz-yalcin/turkish-thesis-abstracts',
    language: 'tr',
    role: 'human',
    license: 'Apache-2.0',
    domains: 'Academic Thesis Abstracts',
    humanCount: 140,
    aiCount: 0,
    noteTr: 'Türkçe lisansüstü tez özetleri (akademik ve teknik üslup referansı).',
    noteEn: 'Turkish graduate thesis abstracts (academic & technical register reference).',
  },
  {
    id: 'CausalLM/GPT-4-Self-Instruct-Turkish',
    url: 'https://huggingface.co/datasets/CausalLM/GPT-4-Self-Instruct-Turkish',
    language: 'tr',
    role: 'ai',
    license: 'CC-BY-4.0',
    domains: 'Expository / Technical',
    models: 'GPT-4',
    humanCount: 0,
    aiCount: 250,
    noteTr: 'Düz metin paragraflarından filtrelenmiş modern GPT-4 Türkçe çıktıları.',
    noteEn: 'Clean prose paragraphs filtered from modern GPT-4 Turkish generations.',
  },
  {
    id: 'Quardo/Turkish-Alpaca-GPT-4O-V2',
    url: 'https://huggingface.co/datasets/Quardo/Turkish-Alpaca-GPT-4O-V2',
    language: 'tr',
    role: 'ai',
    license: 'WTFPL',
    domains: 'General / Editorial',
    models: 'GPT-4o',
    humanCount: 0,
    aiCount: 250,
    noteTr: 'Liste/kod dışı düz anlatımlardan seçilmiş GPT-4o Türkçe metinleri.',
    noteEn: 'Clean non-list prose paragraphs sampled from GPT-4o Turkish outputs.',
  },
  {
    id: 'liamdugan/raid',
    url: 'https://huggingface.co/datasets/liamdugan/raid',
    language: 'en',
    role: 'paired',
    license: 'MIT',
    domains: 'Abstracts, News, Books',
    models: 'GPT-4, ChatGPT, Llama-Chat, Mistral-Chat',
    humanCount: 360,
    aiCount: 360,
    noteTr: 'Saldırısız (attack=none), alan-eşleştirilmiş İngilizce insan ve çok-modelli YZ kıyaslaması.',
    noteEn: 'Unattacked (attack=none), domain-matched English human vs. multi-LLM benchmark.',
  },
  {
    id: 'tum-nlp/neural-news-benchmark',
    url: 'https://huggingface.co/datasets/tum-nlp/neural-news-benchmark',
    language: 'en',
    role: 'paired',
    license: 'OpenRAIL++',
    domains: 'News / Editorial',
    models: 'llama-chat-7b-finetuned, bloomz-3b-finetuned',
    humanCount: 100,
    aiCount: 100,
    noteTr: 'İngilizce bölümünden eşleştirilmiş gerçek ve yapay zekâ haber metinleri.',
    noteEn: 'Domain-matched English real and neural-generated news articles.',
  },
];

export const EMPIRICAL_PROFILES: Record<'tr' | 'en', LanguageCorpusProfile> = {
  tr: {
    humanAnalyzed: 600,
    aiAnalyzed: 740,
    indexedHuman: 90,
    indexedAi: 90,
    logisticAccuracyPct: 79.8,
    logisticAuc: 0.883,
    logisticModernAccuracyPct: 92.8,
    logisticModernAuc: 0.973,
    embeddingKnnAccuracyPct: 88.9,
    embeddingKnnAuc: 0.962,
    hybridRagAccuracyPct: 92.2,
    hybridRagAuc: 0.987,
    humanMeans: {
      avgSentenceLength: 18.32,
      sentenceLengthStdDev: 7.94,
      sentenceLengthCV: 0.44,
      adjSentenceDeltaMean: 9.07,
      shortSentencePct: 13.29,
      longSentencePct: 37.52,
      avgWordLength: 6.88,
      longWordPct: 19.6,
      mattr40: 91.73,
      commaPer100: 5.99,
      semiColonColonPer100: 0.34,
      parenPer100: 0.51,
      dashPer100: 0.06,
      uniqueOpenerPct: 87.04,
      makMekEndingPct: 7.53,
      dirEndingPct: 13.23,
      structuralTellPer100: 0.8,
      aiLexiconPer100: 0.41,
      humanAnchorPer100: 1.35,
      commaPerSentence: 1.11,
    },
    aiMeans: {
      avgSentenceLength: 17.33,
      sentenceLengthStdDev: 8.41,
      sentenceLengthCV: 0.41,
      adjSentenceDeltaMean: 9.89,
      shortSentencePct: 12.51,
      longSentencePct: 25.51,
      avgWordLength: 6.84,
      longWordPct: 20.0,
      mattr40: 89.88,
      commaPer100: 6.93,
      semiColonColonPer100: 0.88,
      parenPer100: 0.41,
      dashPer100: 0.42,
      uniqueOpenerPct: 85.85,
      makMekEndingPct: 6.86,
      dirEndingPct: 23.85,
      structuralTellPer100: 1.74,
      aiLexiconPer100: 1.77,
      humanAnchorPer100: 0.95,
      commaPerSentence: 1.13,
    },
    academicHumanMeans: {
      avgSentenceLength: 19.75,
      sentenceLengthStdDev: 6.71,
      sentenceLengthCV: 0.34,
      adjSentenceDeltaMean: 8.17,
      shortSentencePct: 2.63,
      longSentencePct: 43.7,
      avgWordLength: 7.18,
      longWordPct: 24.4,
      mattr40: 90.05,
      commaPer100: 6.32,
      semiColonColonPer100: 0.3,
      parenPer100: 0.95,
      dashPer100: 0.03,
      uniqueOpenerPct: 80.72,
      makMekEndingPct: 29.39,
      dirEndingPct: 45.37,
      structuralTellPer100: 1.55,
      aiLexiconPer100: 1.06,
      humanAnchorPer100: 0.94,
      commaPerSentence: 1.26,
    },
    modernAiMeans: {
      avgSentenceLength: 16.84,
      sentenceLengthStdDev: 7.45,
      sentenceLengthCV: 0.36,
      adjSentenceDeltaMean: 9.64,
      shortSentencePct: 10.8,
      longSentencePct: 20.78,
      avgWordLength: 6.62,
      longWordPct: 18.32,
      mattr40: 89.22,
      commaPer100: 8.11,
      semiColonColonPer100: 1.02,
      parenPer100: 0.38,
      dashPer100: 0.55,
      uniqueOpenerPct: 85.12,
      makMekEndingPct: 9.62,
      dirEndingPct: 32.25,
      structuralTellPer100: 2.25,
      aiLexiconPer100: 2.23,
      humanAnchorPer100: 0.51,
      commaPerSentence: 1.29,
    },
    model: {
      means: [17.6539, 7.9607, 0.422, 9.1454, 12.9091, 31.3003, 6.8671, 19.8535, 90.8161, 6.4188, 0.5791, 0.4683, 0.2255, 86.4722, 7.3814, 18.3945, 1.2606, 1.0893, 1.1699, 1.1059],
      stds: [6.7916, 9.4084, 0.1959, 11.1173, 14.8802, 22.1716, 0.5145, 5.531, 5.8801, 3.0809, 1.2446, 1.263, 1.3027, 13.3891, 15.4468, 24.2927, 1.3477, 1.3969, 1.1362, 0.609],
      weights: [-0.105, 0.1441, -0.126, 0.0986, -0.127, -0.4416, 0.1952, 0.1469, -0.2591, 0.2165, 0.7312, -0.1558, 0.3321, 0.1228, -0.6957, -0.0133, 0.5174, 1.5524, -0.0259, -0.2287],
      bias: 0.2924,
    },
    modelModern: {
      means: [17.4867, 7.6422, 0.3993, 9.3312, 12.3797, 28.9628, 6.744, 18.8961, 90.5225, 7.0546, 0.6846, 0.4284, 0.2977, 86.2801, 8.2742, 22.4123, 1.5046, 1.3084, 0.9297, 1.1965],
      stds: [7.4935, 9.7749, 0.1945, 14.63, 14.9276, 22.9557, 0.4889, 5.5266, 4.5363, 3.2837, 1.5278, 1.0355, 1.3667, 12.7368, 15.894, 25.9375, 1.4763, 1.5979, 1.0539, 0.6605],
      weights: [-0.0933, -0.0179, -0.6238, 0.1266, -0.1757, -0.7528, -0.5826, -0.2529, -0.2902, 0.4535, 0.8804, -0.4716, 0.772, 0.2068, -0.2077, 0.4667, 0.7832, 1.4233, -0.7168, 0.0898],
      bias: 0.2022,
    },
    // Style/discourse markers from Monroe et al. (2008) log-odds analysis (topic nouns excluded)
    aiMarkers: [
      { term: 'önemli', zScore: 14.4 },
      { term: 'ayrıca', zScore: 12.72 },
      { term: 'genellikle', zScore: 12.21 },
      { term: 'hem de', zScore: 11.32 },
      { term: 'önemli bir', zScore: 10.18 },
      { term: 'sonuç', zScore: 9.48 },
      { term: 've bu', zScore: 8.94 },
      { term: 'aynı zamanda', zScore: 8.56 },
      { term: 'oldukça', zScore: 8.39 },
      { term: 'sonuç olarak', zScore: 8.34 },
      { term: 'özellikle', zScore: 7.61 },
      { term: 'biridir', zScore: 7.37 },
      { term: 'bu durum', zScore: 7.35 },
      { term: 'sahiptir', zScore: 7.25 },
      { term: 'büyük bir', zScore: 6.69 },
      { term: 'bir rol', zScore: 6.19 },
      { term: 'bu da', zScore: 5.91 },
      { term: 'ancak bu', zScore: 5.67 },
      { term: 'son yıllarda', zScore: 5.38 },
      { term: 'bu nedenle', zScore: 4.84 },
      { term: 'yanı sıra', zScore: 4.51 },
    ],
    humanMarkers: [
      { term: 'ilgili', zScore: -8.38 },
      { term: 'ardından', zScore: -6.85 },
      { term: 'yüzde', zScore: -6.25 },
      { term: 'olduğu', zScore: -6.16 },
      { term: 'yaptığı', zScore: -6.13 },
      { term: 'yapılan', zScore: -5.67 },
      { term: 'elde edilen', zScore: -4.55 },
      { term: 'söz konusu', zScore: -3.91 },
      { term: 'daha önce', zScore: -3.83 },
      { term: 'ile ilgili', zScore: -3.75 },
      { term: 'olmak üzere', zScore: -3.39 },
      { term: 'en az', zScore: -3.14 },
      { term: 'böyle bir', zScore: -2.81 },
      { term: 'bu çalışmada', zScore: -2.79 },
    ],
  },
  en: {
    humanAnalyzed: 460,
    aiAnalyzed: 460,
    indexedHuman: 90,
    indexedAi: 90,
    logisticAccuracyPct: 85.1,
    logisticAuc: 0.926,
    embeddingKnnAccuracyPct: 88.9,
    embeddingKnnAuc: 0.973,
    hybridRagAccuracyPct: 93.6,
    hybridRagAuc: 0.978,
    humanMeans: {
      avgSentenceLength: 23.21,
      sentenceLengthStdDev: 9.74,
      sentenceLengthCV: 0.42,
      adjSentenceDeltaMean: 11.32,
      shortSentencePct: 9.03,
      longSentencePct: 36.42,
      avgWordLength: 5.16,
      longWordPct: 20.56,
      mattr40: 84.71,
      commaPer100: 4.56,
      semiColonColonPer100: 0.26,
      parenPer100: 0.56,
      dashPer100: 0.27,
      uniqueOpenerPct: 77.59,
      makMekEndingPct: 0,
      dirEndingPct: 0,
      structuralTellPer100: 0.36,
      aiLexiconPer100: 0.12,
      humanAnchorPer100: 1.21,
      commaPerSentence: 1.06,
    },
    aiMeans: {
      avgSentenceLength: 23.26,
      sentenceLengthStdDev: 8.27,
      sentenceLengthCV: 0.34,
      adjSentenceDeltaMean: 9.44,
      shortSentencePct: 4.32,
      longSentencePct: 34.49,
      avgWordLength: 5.47,
      longWordPct: 25.0,
      mattr40: 87.33,
      commaPer100: 5.22,
      semiColonColonPer100: 0.14,
      parenPer100: 0.23,
      dashPer100: 0.15,
      uniqueOpenerPct: 74.02,
      makMekEndingPct: 0,
      dirEndingPct: 0,
      structuralTellPer100: 1.27,
      aiLexiconPer100: 0.79,
      humanAnchorPer100: 0.8,
      commaPerSentence: 1.21,
    },
    academicHumanMeans: {
      avgSentenceLength: 23.64,
      sentenceLengthStdDev: 8.25,
      sentenceLengthCV: 0.35,
      adjSentenceDeltaMean: 10.05,
      shortSentencePct: 3.65,
      longSentencePct: 39.18,
      avgWordLength: 5.76,
      longWordPct: 29.51,
      mattr40: 84.61,
      commaPer100: 4.43,
      semiColonColonPer100: 0.15,
      parenPer100: 0.94,
      dashPer100: 0.01,
      uniqueOpenerPct: 82.82,
      makMekEndingPct: 0,
      dirEndingPct: 0,
      structuralTellPer100: 0.47,
      aiLexiconPer100: 0.31,
      humanAnchorPer100: 1.0,
      commaPerSentence: 1.06,
    },
    modernAiMeans: {
      avgSentenceLength: 22.2,
      sentenceLengthStdDev: 5.61,
      sentenceLengthCV: 0.24,
      adjSentenceDeltaMean: 6.64,
      shortSentencePct: 0.48,
      longSentencePct: 28.08,
      avgWordLength: 6.23,
      longWordPct: 36.75,
      mattr40: 85.39,
      commaPer100: 4.54,
      semiColonColonPer100: 0.15,
      parenPer100: 0.46,
      dashPer100: 0.02,
      uniqueOpenerPct: 72.61,
      makMekEndingPct: 0,
      dirEndingPct: 0,
      structuralTellPer100: 1.77,
      aiLexiconPer100: 1.74,
      humanAnchorPer100: 0.39,
      commaPerSentence: 1.02,
    },
    model: {
      means: [23.2347, 9.0058, 0.3786, 10.3799, 6.6764, 35.457, 5.314, 22.7777, 86.0236, 4.8896, 0.1996, 0.3952, 0.2068, 75.8054, 0, 0, 0.8128, 0.4568, 1.0038, 1.1321],
      stds: [5.6441, 5.7036, 0.1677, 6.7845, 10.2119, 19.6123, 0.6228, 9.2403, 4.3059, 2.3551, 0.4216, 0.6295, 0.4204, 15.4794, 1, 1, 0.929, 0.8076, 0.8697, 0.6315],
      weights: [0.1746, 0.0824, -0.1823, 0.0486, -0.1828, -0.2081, -0.0025, -0.0603, 1.3196, -0.0073, -0.1479, -0.8023, -0.2016, -0.3958, 0, 0, 1.153, 1.0976, -0.3673, -0.108],
      bias: 0.1673,
    },
    aiMarkers: [
      { term: 'novel', zScore: 11.33 },
      { term: 'potential', zScore: 7.75 },
      { term: 'presents', zScore: 6.49 },
      { term: 'significant', zScore: 6.23 },
      { term: 'leverages', zScore: 6.09 },
      { term: 'in terms of', zScore: 5.79 },
      { term: 'including', zScore: 5.72 },
      { term: 'proposed method', zScore: 5.68 },
      { term: 'demonstrate', zScore: 5.54 },
      { term: 'novel approach', zScore: 5.4 },
      { term: 'existing', zScore: 5.36 },
      { term: 'ability to', zScore: 5.06 },
      { term: 'demonstrate that', zScore: 5.01 },
      { term: 'to improve', zScore: 4.55 },
    ],
    humanMarkers: [
      { term: 'after', zScore: -5.55 },
      { term: 'based', zScore: -5.43 },
      { term: 'it is', zScore: -5.32 },
      { term: 'before', zScore: -4.76 },
      { term: 'because', zScore: -4.69 },
      { term: 'then', zScore: -4.54 },
      { term: 'used', zScore: -4.45 },
      { term: 'the same', zScore: -4.16 },
      { term: 'would be', zScore: -4.04 },
      { term: 'still', zScore: -3.91 },
      { term: 'in order to', zScore: -3.54 },
      { term: 'there is', zScore: -3.26 },
      { term: 'we show', zScore: -3.26 },
      { term: 'but the', zScore: -3.19 },
      { term: 'does not', zScore: -3.16 },
    ],
  },
};

export function sigmoid(x: number): number {
  if (x >= 0) {
    const z = Math.exp(-x);
    return 1 / (1 + z);
  }
  const z = Math.exp(x);
  return z / (1 + z);
}

export function scoreLogisticProbability(model: LogisticModelWeights, vec: number[]): number {
  let z = model.bias;
  for (let j = 0; j < vec.length; j++) {
    const s = Math.max(-4, Math.min(4, (vec[j] - model.means[j]) / (model.stds[j] || 1)));
    z += model.weights[j] * s;
  }
  return sigmoid(z);
}

export function getTriggeredStyleRules(
  lang: 'tr' | 'en',
  map: Record<FeatureName, number>,
  register: string
): RagTriggeredRule[] {
  const rules: RagTriggeredRule[] = [];
  const prof = EMPIRICAL_PROFILES[lang];
  const isAcademic = register === 'academic' || register === 'technical';
  const target = isAcademic ? prof.academicHumanMeans : prof.humanMeans;

  if (lang === 'tr') {
    if (map.sentenceLengthCV < 0.34) {
      rules.push({
        id: 'tr-cv-low',
        titleTr: 'Cümle uzunluk varyasyonu düşük',
        titleEn: 'Low sentence-length variance',
        guidanceTr:
          'İnsan Türkçe metinlerinde CV ~0.44 iken GPT-4/4o daha tekdüze (0.31–0.36) yazar. Bir iki 24–30 kelimelik yan tümceli cümleyi 6–10 kelimelik kısa tespitlerle organik biçimde harmanla.',
        guidanceEn:
          'Human Turkish averages CV ~0.44 while GPT-4/4o clusters tightly around 0.31–0.36. Mix 24–30 word nested Turkish clauses with crisp 6–10 word pivots.',
        observed: `CV ${map.sentenceLengthCV.toFixed(2)}`,
        target: `CV ≥ 0.38`,
      });
    }
    if (map.longSentencePct < 24) {
      rules.push({
        id: 'tr-long-low',
        titleTr: 'Uzun yan tümceli cümle eksik',
        titleEn: 'Too few long nested clauses',
        guidanceTr:
          'Gerçek insan Türkçe metinlerin %37–44’ü 20+ kelimedir; GPT-4/4o cümleleri kısa ve kesik tutar (%20.8). İlişkili iki kısa yargıyı "-dığı/-erek/-en" ortaçlarıyla tek akıcı Türkçe cümlede birleştir.',
        guidanceEn:
          '37–44% of human Turkish sentences are 20+ words vs. 20.8% in GPT-4/4o. Merge closely related short clauses using native Turkish participles (-dığı/-erek/-en).',
        observed: `${Math.round(map.longSentencePct)}%`,
        target: `${Math.round(target.longSentencePct)}%`,
      });
    }
    if (map.commaPer100 > 7.2) {
      rules.push({
        id: 'tr-comma-high',
        titleTr: 'Virgül yoğunluğu yüksek',
        titleEn: 'Elevated comma density',
        guidanceTr:
          'GPT-4/4o Türkçede 100 kelimede 8.1 virgül kullanır; insan yazarlar 6.0 civarındadır. Bağlaç sonrası mekanik virgülleri kaldır ve tümceleri doğal Türkçe eklerle bağla.',
        guidanceEn:
          'GPT-4/4o packs 8.1 commas/100w in Turkish vs. 6.0 in human prose. Cut mechanical post-connector commas and bind clauses with native morphology.',
        observed: `${map.commaPer100.toFixed(1)}/100w`,
        target: `~${target.commaPer100.toFixed(1)}/100w`,
      });
    }
    if (map.makMekEndingPct > 28) {
      rules.push({
        id: 'tr-makmek-high',
        titleTr: 'Tekdüze "-maktadır/-mektedir" yüklemleri',
        titleEn: 'Heavy "-maktadır/-mektedir" endings',
        guidanceTr:
          'İki cümleyi art arda "-maktadır/-mektedir" ile bitirme. Geniş zaman (-r/-ar/-er), görülen geçmiş (-dı/-di), "-mıştır" (seyrek) veya doğal etken fiillerle çeşitlendir.',
        guidanceEn:
          'Avoid ending consecutive sentences with "-maktadır/-mektedir". Rotate aorist (-r/-ar/-er), past (-dı/-di), occasional "-mıştır", and active verbs.',
        observed: `${Math.round(map.makMekEndingPct)}%`,
        target: isAcademic ? '≤ 22%' : '≤ 10%',
      });
    }
    if (map.aiLexiconPer100 >= 1.2 || map.structuralTellPer100 >= 1.5) {
      rules.push({
        id: 'tr-lex-high',
        titleTr: 'Yapay zekâ kalıp ve sözcük yoğunluğu',
        titleEn: 'High AI discourse-marker density',
        guidanceTr:
          'GPT-4/4o "hem de, önemli bir, aynı zamanda, sonuç olarak, bu durum, bu da, ancak bu, bu nedenle, yanı sıra, önemlidir, sahiptir, genellikle, oldukça" ifadelerini aşırı sık üretir. Tamamını doğrudan olgu ve eylem fiilleriyle değiştir.',
        guidanceEn:
          'Eliminate over-indexed GPT-4/4o Turkish discourse markers ("hem de", "aynı zamanda", "bu durum", "sonuç olarak", "önemli bir", "bu da", "oldukça") and lead directly with domain claims.',
        observed: `${(map.aiLexiconPer100 + map.structuralTellPer100).toFixed(1)}/100w`,
        target: `≤ ${(prof.humanMeans.aiLexiconPer100 + prof.humanMeans.structuralTellPer100).toFixed(1)}/100w`,
      });
    }
    if (map.dashPer100 > 0.35 || map.semiColonColonPer100 > 0.9) {
      rules.push({
        id: 'tr-punct-dash',
        titleTr: 'Tire / iki nokta fazlalığı',
        titleEn: 'Excess dash or colon usage',
        guidanceTr:
          'İnsan Türkçe korpusunda tire (0.06/100w) ve iki nokta (0.34/100w) çok seyrektir; GPT-4/4o bunları 3–9 kat fazla kullanır. Gerektiğinde kısa parantez açıklaması tercih et.',
        guidanceEn:
          'Human Turkish rarely uses dashes (0.06/100w) or colons (0.34/100w) compared to GPT-4/4o. Use plain clauses or occasional parenthetical asides instead.',
        observed: `${(map.dashPer100 + map.semiColonColonPer100).toFixed(1)}/100w`,
        target: `≤ 0.4/100w`,
      });
    }
    if (map.humanAnchorPer100 < 0.7) {
      rules.push({
        id: 'tr-anchor-low',
        titleTr: 'Doğal Türkçe gönderim bağları az',
        titleEn: 'Low organic Turkish anchor phrasing',
        guidanceTr:
          'İnsan Türkçe metinler genel "Bu bağlamda" yerine doğrudan önceki kavrama "söz konusu, elde edilen, daha önce, bu çalışmada, buna karşın, nitekim, oysa" gibi doğal bağlarla gönderme yapar.',
        guidanceEn:
          'Human Turkish replaces generic framing ("Bu bağlamda") with direct anaphora such as "söz konusu", "elde edilen", "daha önce", "oysa", "nitekim".',
        observed: `${map.humanAnchorPer100.toFixed(1)}/100w`,
        target: `≥ 1.1/100w`,
      });
    }
  } else {
    if (map.sentenceLengthCV < 0.34) {
      rules.push({
        id: 'en-cv-low',
        titleTr: 'İngilizce cümle ritmi çok tekdüze',
        titleEn: 'Flat sentence-length rhythm',
        guidanceTr:
          'RAID korpusunda insan metinler CV ~0.42 (özetler 0.35), YZ özetleri ise 0.24’tür. Birkaç kısa (8–12 kelime) cümleyi tek bir doğal 20–26 kelimelik cümleyle karıştır; asla 3 ayrı yargıyı ", while ..., and ..." ile tek 40+ kelimelik cümlede birleştirme.',
        guidanceEn:
          'Human prose averages CV ~0.42 vs. 0.24 for AI abstracts in RAID. Mix a couple of crisp 8–12 word sentences with one natural 20–26 word sentence—never glue 3 separate facts into a single "..., while ..., and ..." run-on.',
        observed: `CV ${map.sentenceLengthCV.toFixed(2)}`,
        target: `CV ≥ 0.36`,
      });
    }
    if (map.shortSentencePct < 3) {
      rules.push({
        id: 'en-short-low',
        titleTr: 'Kısa cümle neredeyse yok',
        titleEn: 'Missing short sentences',
        guidanceTr:
          'YZ akademik özetlerinin yalnızca %0.5’i ≤10 kelimedir; insan özetlerinde bu oran 7.6 kat fazladır (%3.7, genelde %9.0). 1–2 keskin kısa cümle ekle.',
        guidanceEn:
          'AI abstracts contain almost zero ≤10-word sentences (0.5%) vs. 3.7% in human abstracts (9.0% overall). Include 1–2 concise sentences to break monotone cadence.',
        observed: `${Math.round(map.shortSentencePct)}%`,
        target: `${Math.round(target.shortSentencePct)}–12%`,
      });
    }
    if (map.longWordPct > (isAcademic ? 28 : 22)) {
      rules.push({
        id: 'en-wordlen-high',
        titleTr: 'Uzun / şişirilmiş sözcük yoğunluğu',
        titleEn: 'Inflated long-word density',
        guidanceTr:
          'YZ metinleri sade sözcükler yerine eş anlamlı uzun Latince kökenli sözcükler seçer (özetlerde %36.8 vs. insan %29.5). "utilize→use, facilitate→help, demonstrate→show, leverage→use" gibi yalın fiiller kullan.',
        guidanceEn:
          'AI inflates 8+ letter words (36.8% vs. 29.5% in human abstracts). Swap thesaurus inflation for direct verbs (use, show, cut, test, help, fit).',
        observed: `${Math.round(map.longWordPct)}%`,
        target: `≤ ${Math.round(target.longWordPct)}%`,
      });
    }
    if (map.mattr40 > 86.2) {
      rules.push({
        id: 'en-mattr-high',
        titleTr: 'Aşırı eş anlamlı rotasyonu (MATTR)',
        titleEn: 'Over-rotated synonym variety (MATTR)',
        guidanceTr:
          'İnsan yazarlar temel terimleri ("method, system, gap, result") doğal olarak tekrarlar (MATTR ~84.7); YZ her cümlede yeni eş anlamlı üretir (87.3). Doğal terim tutarlılığını koru.',
        guidanceEn:
          'Human writers naturally reuse core terms instead of rotating synonyms every sentence (MATTR ~84.7 vs. 87.3 in AI). Keep plain terminology consistent.',
        observed: `${map.mattr40.toFixed(1)}%`,
        target: `~${target.mattr40.toFixed(1)}%`,
      });
    }
    if (isAcademic && map.longWordPct >= 25 && map.parenPer100 < 0.35) {
      rules.push({
        id: 'en-paren-low',
        titleTr: 'Parantez içi somut açıklama eksik',
        titleEn: 'Few parenthetical clarifications',
        guidanceTr:
          'İnsan akademik özetleri YZ’nin 2 katı parantez kullanır (0.94 vs. 0.46/100w). Yalnızca kaynakta zaten geçen bir kısaltma veya ayrıntı varsa parantez içinde ver; asla yeni örnek uydurma.',
        guidanceEn:
          'Human academic abstracts use twice as many parentheticals as AI (0.94 vs. 0.46/100w). Only use parentheses to enclose a detail or acronym already in the source—never invent new examples.',
        observed: `${map.parenPer100.toFixed(1)}/100w`,
        target: `~0.9/100w`,
      });
    }
    if (map.aiLexiconPer100 >= 0.7 || map.structuralTellPer100 >= 1.1) {
      rules.push({
        id: 'en-lex-high',
        titleTr: 'Kalıp bağlaç veya YZ sözlüğü tespit edildi',
        titleEn: 'High AI lexicon / structural tells',
        guidanceTr:
          'RAID ve Kobak et al. bulgularına göre "Moreover, Furthermore, delve, leverage, novel, multifaceted, underscore, comprehensive, in terms of, ability to" ve sondaki ", -ing..." ortaç ekleri en güçlü YZ imzalarıdır.',
        guidanceEn:
          'Remove stock connectors, trailing ", -ing..." participial glosses, negative parallelisms ("not just X, but Y"), and excess words (novel, leverage, underscore, multifaceted, in terms of).',
        observed: `${(map.aiLexiconPer100 + map.structuralTellPer100).toFixed(1)}/100w`,
        target: `≤ 0.8/100w`,
      });
    }
    if (map.uniqueOpenerPct < 78) {
      rules.push({
        id: 'en-opener-low',
        titleTr: 'Tekrarlayan cümle başlangıçları',
        titleEn: 'Repetitive sentence openings',
        guidanceTr:
          'Cümleleri arka arkaya "The / This / In / Our / Furthermore" ile başlatma. İnsan özetlerinde benzersiz açılış oranı %82.8, YZ’de %72.6’dır.',
        guidanceEn:
          'Avoid repeated "The / This / In / Our" openers. Human abstracts average 82.8% unique openers vs. 72.6% in AI.',
        observed: `${Math.round(map.uniqueOpenerPct)}%`,
        target: `≥ 82%`,
      });
    }
  }

  return rules.slice(0, 5);
}
