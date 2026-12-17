import { EMPIRICAL_PROFILES, scoreLogisticProbability } from './corpusProfiles.ts';
import {
  EN_AI_CONNECTORS,
  EN_AI_LEXICON,
  RE_EN_FALSE_RANGE,
  RE_EN_NEGPAR,
  RE_EN_TRAILING_ING,
  RE_EN_TRIAD,
  RE_TR_CALQUE,
  RE_TR_FALSE_RANGE,
  RE_TR_HEM_DE,
  RE_TR_NEGPAR,
  RE_TR_TRIAD,
  TR_AI_CONNECTORS,
  TR_AI_LEXICON,
  buildUnicodePhraseRegex,
  detectLanguageFast,
  extractStylometricFeatures,
  splitParagraphsFast,
  splitSentencesFast,
  tokenizeWords,
} from './stylometryFeatures.ts';
import type {
  CorpusDimensionDelta,
  NeuralAuditSnapshot,
  PatternFinding,
  RagAuditSnapshot,
  RewriteChangeNote,
  StylometricMetrics,
  VoiceFingerprint,
} from './types.ts';

interface PatternRule {
  regex: RegExp;
  category: PatternFinding['category'];
  severity: PatternFinding['severity'];
  explanationTr: string;
  explanationEn: string;
  replacementHintTr: string;
  replacementHintEn: string;
}

const RE_TR_CONN_RULE = buildUnicodePhraseRegex(TR_AI_CONNECTORS);
const RE_TR_LEX_HIGH = buildUnicodePhraseRegex([
  'günümüz dünyasında',
  'hızla gelişen',
  'dijital çağda',
  'modern dünyada',
  'küreselleşen dünyada',
  'önemli bir rol',
  'büyük önem',
  'hayati bir öneme',
  'hayati öneme',
  'kritik bir öneme',
  'kritik öneme',
  'kilit bir rol',
  'derinlemesine',
  'kapsamlı bir şekilde',
  'etkili bir şekilde',
  'verimli bir şekilde',
  'sürdürülebilir bir şekilde',
  'başarılı bir şekilde',
  'köklü bir şekilde',
  'belirgin bir şekilde',
  'kapsamlı bir biçimde',
  'etkili bir biçimde',
  'sürdürülebilir bir biçimde',
  'köklü bir biçimde',
  'olanak sağlar',
  'olanak sağlamakta',
  'olanak sağlamaktadır',
  'olanak tanır',
  'olanak tanımakta',
  'olanak tanımaktadır',
  'beraberinde getirir',
  'beraberinde getirmekte',
  'beraberinde getirmektedir',
  'katkı sağlar',
  'katkı sağlamakta',
  'katkı sağlamaktadır',
  'zemin hazırlar',
  'zemin hazırlamakta',
  'zemin hazırlamaktadır',
  'hızla yaygınlaşması',
  'hızla artan',
  'gözler önüne serer',
  'ışık tutar',
  'yol haritası',
  'dönüm noktası',
  'çığır açıcı',
  'çok boyutlu',
  'bütüncül',
  'dönüştürücü',
  'vazgeçilmez',
  'göz önünde bulundurulduğunda',
  'açısından bakıldığında',
  'olarak değerlendirilebilir',
  'sağlam bir',
  'derin etkiler',
  'önemli fırsatlar',
  'çeşitli zorluklar',
  'çeşitli riskler',
  'uyumlu hâle',
  'uyumlu hale',
]);
const RE_TR_LEX_MED = buildUnicodePhraseRegex(
  TR_AI_LEXICON.filter(
    (t) =>
      ![
        'önemli bir',
        'büyük bir',
        'ayrıca',
        'oldukça',
        'genellikle',
        'günümüz dünyasında',
        'hızla gelişen',
        'dijital çağda',
        'modern dünyada',
        'küreselleşen dünyada',
        'önemli bir rol',
        'büyük önem',
        'hayati bir öneme',
        'hayati öneme',
        'kritik bir öneme',
        'kritik öneme',
        'kilit bir rol',
        'derinlemesine',
        'kapsamlı bir şekilde',
        'etkili bir şekilde',
        'verimli bir şekilde',
        'sürdürülebilir bir şekilde',
        'başarılı bir şekilde',
        'köklü bir şekilde',
        'belirgin bir şekilde',
        'kapsamlı bir biçimde',
        'etkili bir biçimde',
        'sürdürülebilir bir biçimde',
        'köklü bir biçimde',
        'olanak sağlar',
        'olanak sağlamakta',
        'olanak sağlamaktadır',
        'olanak tanır',
        'olanak tanımakta',
        'olanak tanımaktadır',
        'beraberinde getirir',
        'beraberinde getirmekte',
        'beraberinde getirmektedir',
        'katkı sağlar',
        'katkı sağlamakta',
        'katkı sağlamaktadır',
        'zemin hazırlar',
        'zemin hazırlamakta',
        'zemin hazırlamaktadır',
        'hızla yaygınlaşması',
        'hızla artan',
        'gözler önüne serer',
        'ışık tutar',
        'yol haritası',
        'dönüm noktası',
        'çığır açıcı',
        'çok boyutlu',
        'bütüncül',
        'dönüştürücü',
        'vazgeçilmez',
        'göz önünde bulundurulduğunda',
        'açısından bakıldığında',
        'olarak değerlendirilebilir',
        'sağlam bir',
        'derin etkiler',
        'önemli fırsatlar',
        'çeşitli zorluklar',
        'çeşitli riskler',
        'uyumlu hâle',
        'uyumlu hale',
      ].includes(t)
  )
);

const RE_EN_CONN_RULE = buildUnicodePhraseRegex(EN_AI_CONNECTORS);
const RE_EN_LEX_RULE = buildUnicodePhraseRegex(EN_AI_LEXICON);

const TURKISH_AI_RULES: PatternRule[] = [
  {
    regex: RE_TR_CONN_RULE,
    category: 'cliche_connector',
    severity: 'high',
    explanationTr: 'GPT-4/4o Türkçe korpusunda insan yazarlara kıyasla aşırı sık kullanılan geçiş bağlacı.',
    explanationEn: 'Formulaic Turkish discourse connector strongly over-represented in GPT-4/4o output.',
    replacementHintTr: 'Önceki kavrama doğrudan gönderme yapın ("söz konusu yaklaşım", "buna karşın", "oysa") veya bağlacı kaldırın.',
    replacementHintEn: 'Link directly to the preceding noun phrase or remove the mechanical connector.',
  },
  {
    regex: RE_TR_LEX_HIGH,
    category: 'inflated_filler',
    severity: 'high',
    explanationTr: 'İngilizce LLM kalıplarından Türkçeye aktarılan yüksek tespit olasılıklı klişe/dolgu ifade.',
    explanationEn: 'High-signal Turkish LLM cliché or English-calqued filler phrase.',
    replacementHintTr: 'Somut eylem fiili veya ölçülebilir ilişki kurun.',
    replacementHintEn: 'State the specific mechanism or outcome using plain Turkish verbs.',
  },
  {
    regex: RE_TR_LEX_MED,
    category: 'excess_vocab',
    severity: 'medium',
    explanationTr: 'Ampirik log-odds analizinde yapay zekâ Türkçe metinlerinde istatistiksel olarak öne çıkan ifade.',
    explanationEn: 'Empirically over-indexed phrasing in Turkish AI text from corpus log-odds analysis.',
    replacementHintTr: 'Tekrarı azaltıp doğrudan alana özgü yalın ifadeler kullanın.',
    replacementHintEn: 'Replace with direct, domain-specific phrasing.',
  },
  {
    regex: RE_TR_CALQUE,
    category: 'calqued_passive',
    severity: 'medium',
    explanationTr: '"-bir şekilde" zarf kalabalığı veya "tarafından ... edilmektedir" çeviri kokan edilgen yapı.',
    explanationEn: 'English-calqued "-bir şekilde" adverbial or "tarafından ... edil-" passive syntax.',
    replacementHintTr: 'Tek sözcüklü belirteç ("doğrudan", "ayrıntısıyla") veya doğal etken/edilgen Türkçe kurgu seçin.',
    replacementHintEn: 'Prefer concise Turkish adverbs or idiomatic active/passive morphology.',
  },
  {
    regex: RE_TR_NEGPAR,
    category: 'negative_parallelism',
    severity: 'medium',
    explanationTr: 'LLM’lerin sık tekrarladığı "sadece X değil, Y" karşıtlık şablonu.',
    explanationEn: 'Stock LLM negative-parallelism template ("not just X, but Y").',
    replacementHintTr: 'İki yargıyı doğrudan ve yalın biçimde birleştirin.',
    replacementHintEn: 'State both claims directly without the antithetical frame.',
  },
  {
    regex: RE_TR_HEM_DE,
    category: 'negative_parallelism',
    severity: 'low',
    explanationTr: 'Türkçe GPT-4/4o korpusunda en yüksek log-odds değerine sahip (z=+11.3) "hem ... hem de" simetrisi.',
    explanationEn: 'Top-ranked Turkish AI bigram (z=+11.3 in corpus): symmetrical "hem ... hem de" pairing.',
    replacementHintTr: 'Paragrafta birden fazla kullanıldıysa birini yalın "ve" ya da iki ayrı yan tümceye çevirin.',
    replacementHintEn: 'Reduce repeated symmetrical pairings in the same paragraph.',
  },
  {
    regex: RE_TR_TRIAD,
    category: 'triadic_list',
    severity: 'low',
    explanationTr: 'Yapay zekâ metinlerinde ritmik dolgu olarak tekrarlanan üçlü sıralama (A, B ve C).',
    explanationEn: 'Rule-of-three enumeration (A, B, and C) often overused by LLMs.',
    replacementHintTr: 'Yalnızca gerçekten gerekli öğeleri bırakın veya listeyi iki cümleye dağıtın.',
    replacementHintEn: 'Keep only essential items or break the triad apart.',
  },
  {
    regex: RE_TR_FALSE_RANGE,
    category: 'false_range',
    severity: 'low',
    explanationTr: 'İngilizce "from X to Y" yapısını andıran genelleştirici aralık kalıbı.',
    explanationEn: 'Broad "from X to Y" range framing common in synthetic prose.',
    replacementHintTr: 'Somut kapsamı doğrudan adlandırın.',
    replacementHintEn: 'Name the concrete scope directly.',
  },
  {
    regex: /(?<![\p{L}\p{N}])[\p{L}]+(?:maktadır|mektedir|taktadır|tektedir)(?![\p{L}\p{N}])/giu,
    category: 'copula_chain',
    severity: 'medium',
    explanationTr: '"-maktadır/-mektedir" bildirme eki; arka arkaya geldiğinde metne mekanik ritim verir.',
    explanationEn: 'Predicative "-maktadır/-mektedir" ending; repetitive chains flatten Turkish prose.',
    replacementHintTr: 'Geniş zaman (-r/-ar/-er), geçmiş zaman (-dı/-di) veya doğal etken fiillerle çeşitlendirin.',
    replacementHintEn: 'Alternate with aorist (-r/-ar/-er), past (-dı/-di), or active verbs.',
  },
];

const ENGLISH_AI_RULES: PatternRule[] = [
  {
    regex: RE_EN_CONN_RULE,
    category: 'cliche_connector',
    severity: 'high',
    explanationTr: 'İngilizce LLM metinlerinde paragraf başlarında aşırı sık kullanılan kalıp bağlaç.',
    explanationEn: 'Formulaic transition word heavily over-represented in English LLM output.',
    replacementHintTr: 'Bağlacı kaldırın veya "still, yet, because, though" gibi yalın geçişler kullanın.',
    replacementHintEn: 'Drop the signposting or use plain connectors like "still", "yet", or "because".',
  },
  {
    regex: RE_EN_LEX_RULE,
    category: 'excess_vocab',
    severity: 'high',
    explanationTr: 'Kobak et al. ve RAID analizlerinde yapay zekâ metinlerinde belirgin biçimde fazla çıkan sözcük.',
    explanationEn: 'Excess LLM vocabulary flagged by Kobak et al. and our RAID corpus analysis.',
    replacementHintTr: 'Sade, somut ve alana özgü bir sözcükle değiştirin.',
    replacementHintEn: 'Replace with a plain, concrete domain word (e.g., use, show, build, help).',
  },
  {
    regex: RE_EN_TRAILING_ING,
    category: 'trailing_participle',
    severity: 'medium',
    explanationTr: 'Cümle sonuna eklenen ", highlighting / ensuring / fostering..." ortaç kuyruğu.',
    explanationEn: 'Trailing participial gloss (", -ing...") — a strong modern LLM syntactic fingerprint.',
    replacementHintTr: 'Kuyruğu kısa bir ikinci cümleye ayırın veya doğrudan yükleme bağlayın.',
    replacementHintEn: 'Split into a crisp follow-up sentence or rewrite with a finite verb.',
  },
  {
    regex: RE_EN_NEGPAR,
    category: 'negative_parallelism',
    severity: 'medium',
    explanationTr: 'LLM’lerin sık tekrarladığı "not just/only X, but Y" karşıtlık kalıbı.',
    explanationEn: 'Formulaic negative parallelism ("not only/just X, but Y").',
    replacementHintTr: 'Asıl yargıyı tek ve doğrudan tümceyle ifade edin.',
    replacementHintEn: 'State the main point directly without the "not just… but…" frame.',
  },
  {
    regex: RE_EN_TRIAD,
    category: 'triadic_list',
    severity: 'low',
    explanationTr: 'Üçlü sıfat/isim listesi (A, B, and C); sıklaştığında yapay ritim oluşturur.',
    explanationEn: 'Rule-of-three list (A, B, and C); frequent repetition signals LLM cadence.',
    replacementHintTr: 'En güçlü iki öğeye indirgeyin veya açımlayın.',
    replacementHintEn: 'Trim to the sharpest two items or expand one concretely.',
  },
  {
    regex: RE_EN_FALSE_RANGE,
    category: 'false_range',
    severity: 'low',
    explanationTr: 'Genişletilmiş "from X to Y" dolgu kalıbı.',
    explanationEn: 'Broad "from X to Y" framing often used as synthetic filler.',
    replacementHintTr: 'Somut örnek veya kapsam verin.',
    replacementHintEn: 'Name the concrete cases directly.',
  },
];

export function detectTextLanguage(text: string): 'tr' | 'en' {
  return detectLanguageFast(text);
}

export function splitParagraphs(text: string): string[] {
  return splitParagraphsFast(text);
}

export function splitSentences(text: string): string[] {
  return splitSentencesFast(text);
}

export function computeSourceOverlapPct(sourceText: string, outputText: string, lang: 'tr' | 'en'): number {
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  const norm = (t: string) =>
    tokenizeWords(t)
      .map((w) => w.toLocaleLowerCase(locale).replace(/[^\p{L}\p{N}]/gu, ''))
      .filter((w) => w.length >= 2);
  const sToks = norm(sourceText);
  const oToks = norm(outputText);
  if (sToks.length < 4 || oToks.length < 4) return 0;

  const trigrams = (arr: string[]) => {
    const set = new Set<string>();
    for (let i = 0; i <= arr.length - 3; i++) {
      set.add(`${arr[i]} ${arr[i + 1]} ${arr[i + 2]}`);
    }
    return set;
  };
  const sSet = trigrams(sToks);
  const oSet = trigrams(oToks);
  let shared = 0;
  for (const g of oSet) if (sSet.has(g)) shared++;
  return Math.round((shared / Math.max(oSet.size, 1)) * 100);
}

export function extractVoiceFingerprint(sampleText: string): VoiceFingerprint | null {
  const trimmed = sampleText.trim();
  if (!trimmed) return null;
  const lang = detectLanguageFast(trimmed);
  const f = extractStylometricFeatures(trimmed, lang);
  if (f.wordCount < 25) return null;
  return {
    wordCount: f.wordCount,
    sentenceCount: f.sentenceCount,
    avgSentenceLength: Number(f.map.avgSentenceLength.toFixed(1)),
    sentenceLengthCV: Number(f.map.sentenceLengthCV.toFixed(2)),
    sentenceBurstinessStdDev: Number(f.map.sentenceLengthStdDev.toFixed(1)),
    commaPer100: Number(f.map.commaPer100.toFixed(1)),
    shortSentencePct: Math.round(f.map.shortSentencePct),
    longSentencePct: Math.round(f.map.longSentencePct),
    makMekEndingPct: Math.round(f.map.makMekEndingPct),
    detectedLanguage: lang,
  };
}

function buildCorpusDeltas(
  lang: 'tr' | 'en',
  map: Record<string, number>
): CorpusDimensionDelta[] {
  const prof = EMPIRICAL_PROFILES[lang];
  const h = prof.humanMeans;
  const a = lang === 'tr' ? prof.modernAiMeans : prof.aiMeans;

  const closer = (val: number, hv: number, av: number): 'human' | 'ai' | 'neutral' => {
    const gap = Math.abs(hv - av);
    if (gap < 0.01) return 'neutral';
    const dh = Math.abs(val - hv);
    const da = Math.abs(val - av);
    if (Math.abs(dh - da) <= gap * 0.12) return 'neutral';
    return dh < da ? 'human' : 'ai';
  };

  if (lang === 'tr') {
    return [
      {
        key: 'sentenceLengthCV',
        labelTr: 'Ritim Varyasyonu (CV)',
        labelEn: 'Rhythm Variance (CV)',
        unit: '',
        value: Number(map.sentenceLengthCV.toFixed(2)),
        humanMean: h.sentenceLengthCV,
        aiMean: a.sentenceLengthCV,
        closerTo: closer(map.sentenceLengthCV, h.sentenceLengthCV, a.sentenceLengthCV),
      },
      {
        key: 'longSentencePct',
        labelTr: 'Uzun Cümle (20+ kel.)',
        labelEn: 'Long Sentences (20+ w)',
        unit: '%',
        value: Math.round(map.longSentencePct),
        humanMean: Math.round(h.longSentencePct),
        aiMean: Math.round(a.longSentencePct),
        closerTo: closer(map.longSentencePct, h.longSentencePct, a.longSentencePct),
      },
      {
        key: 'commaPer100',
        labelTr: 'Virgül / 100 Kelime',
        labelEn: 'Commas / 100 Words',
        unit: '',
        value: Number(map.commaPer100.toFixed(1)),
        humanMean: h.commaPer100,
        aiMean: a.commaPer100,
        closerTo: closer(map.commaPer100, h.commaPer100, a.commaPer100),
      },
      {
        key: 'structuralTellPer100',
        labelTr: 'Yapısal Kalıp / 100 kel.',
        labelEn: 'Structural Tells / 100w',
        unit: '',
        value: Number(map.structuralTellPer100.toFixed(1)),
        humanMean: h.structuralTellPer100,
        aiMean: a.structuralTellPer100,
        closerTo: closer(map.structuralTellPer100, h.structuralTellPer100, a.structuralTellPer100),
      },
      {
        key: 'aiLexiconPer100',
        labelTr: 'YZ Sözlüğü / 100 kel.',
        labelEn: 'AI Lexicon / 100w',
        unit: '',
        value: Number(map.aiLexiconPer100.toFixed(1)),
        humanMean: h.aiLexiconPer100,
        aiMean: a.aiLexiconPer100,
        closerTo: closer(map.aiLexiconPer100, h.aiLexiconPer100, a.aiLexiconPer100),
      },
      {
        key: 'humanAnchorPer100',
        labelTr: 'Doğal Bağ / 100 kel.',
        labelEn: 'Human Anchors / 100w',
        unit: '',
        value: Number(map.humanAnchorPer100.toFixed(1)),
        humanMean: h.humanAnchorPer100,
        aiMean: a.humanAnchorPer100,
        closerTo: closer(map.humanAnchorPer100, h.humanAnchorPer100, a.humanAnchorPer100),
      },
    ];
  }

  return [
    {
      key: 'sentenceLengthCV',
      labelTr: 'Ritim Varyasyonu (CV)',
      labelEn: 'Rhythm Variance (CV)',
      unit: '',
      value: Number(map.sentenceLengthCV.toFixed(2)),
      humanMean: h.sentenceLengthCV,
      aiMean: a.sentenceLengthCV,
      closerTo: closer(map.sentenceLengthCV, h.sentenceLengthCV, a.sentenceLengthCV),
    },
    {
      key: 'shortSentencePct',
      labelTr: 'Kısa Cümle (≤10 kel.)',
      labelEn: 'Short Sentences (≤10w)',
      unit: '%',
      value: Math.round(map.shortSentencePct),
      humanMean: Math.round(h.shortSentencePct),
      aiMean: Math.round(a.shortSentencePct),
      closerTo: closer(map.shortSentencePct, h.shortSentencePct, a.shortSentencePct),
    },
    {
      key: 'longWordPct',
      labelTr: 'Uzun Sözcük (8+ harf)',
      labelEn: 'Long Words (8+ chars)',
      unit: '%',
      value: Math.round(map.longWordPct),
      humanMean: Math.round(h.longWordPct),
      aiMean: Math.round(a.longWordPct),
      closerTo: closer(map.longWordPct, h.longWordPct, a.longWordPct),
    },
    {
      key: 'mattr40',
      labelTr: 'MATTR-40 Çeşitlilik',
      labelEn: 'MATTR-40 Diversity',
      unit: '%',
      value: Number(map.mattr40.toFixed(1)),
      humanMean: h.mattr40,
      aiMean: a.mattr40,
      closerTo: closer(map.mattr40, h.mattr40, a.mattr40),
    },
    {
      key: 'structuralTellPer100',
      labelTr: 'Yapısal Kalıp / 100 kel.',
      labelEn: 'Structural Tells / 100w',
      unit: '',
      value: Number(map.structuralTellPer100.toFixed(1)),
      humanMean: h.structuralTellPer100,
      aiMean: a.structuralTellPer100,
      closerTo: closer(map.structuralTellPer100, h.structuralTellPer100, a.structuralTellPer100),
    },
    {
      key: 'parenPer100',
      labelTr: 'Parantez / 100 kel.',
      labelEn: 'Parentheticals / 100w',
      unit: '',
      value: Number(map.parenPer100.toFixed(1)),
      humanMean: h.parenPer100,
      aiMean: a.parenPer100,
      closerTo: closer(map.parenPer100, h.parenPer100, a.parenPer100),
    },
  ];
}

export function computeStructuralAndPhrasePenalty(params: {
  lang: 'tr' | 'en';
  wordCount: number;
  sentenceCount: number;
  sentenceLengthCV: number;
  makMekEndingPct: number;
  findings: PatternFinding[];
}): number {
  const { lang, wordCount, sentenceCount, sentenceLengthCV, makMekEndingPct, findings } = params;
  let penalty = 0;
  if (lang === 'tr' && makMekEndingPct >= 50) penalty += 12;
  else if (lang === 'tr' && makMekEndingPct >= 35) penalty += 6;
  if (sentenceCount >= 4 && sentenceLengthCV < 0.22) penalty += 10;

  // High-precision phrase-density safeguard (catches conjugated/cliché-packed AI drafts even on news-like topics)
  let weightedHits = 0;
  for (const f of findings) {
    if (f.category === 'uniform_rhythm' || f.category === 'comma_density' || f.category === 'uniform_openers') {
      continue;
    }
    if (f.category === 'copula_chain' && makMekEndingPct < 30) {
      continue;
    }
    if (f.severity === 'high') weightedHits += 1.0;
    else if (f.severity === 'medium') weightedHits += 0.45;
    else weightedHits += 0.1;
  }
  const per100 = (weightedHits / Math.max(wordCount, 25)) * 100;
  if (per100 >= 2.2) {
    penalty += Math.min(38, Math.round((per100 - 1.8) * 6));
  }
  return penalty;
}

export function analyzeStylometry(
  text: string,
  forcedLang?: 'tr' | 'en',
  referenceSourceText?: string
): { metrics: StylometricMetrics; findings: PatternFinding[] } {
  const trimmed = text.trim();
  const detectedLanguage = forcedLang ?? detectLanguageFast(trimmed);

  if (!trimmed) {
    return {
      metrics: {
        wordCount: 0,
        sentenceCount: 0,
        paragraphCount: 0,
        avgSentenceLength: 0,
        sentenceBurstinessStdDev: 0,
        sentenceLengthCV: 0,
        adjSentenceDeltaMean: 0,
        shortSentencePct: 0,
        longSentencePct: 0,
        avgWordLength: 0,
        longWordPct: 0,
        mattr40: 0,
        lexicalDiversityPct: 0,
        commaPer100: 0,
        parenPer100: 0,
        uniqueOpenerPct: 0,
        copulaEndingPct: 0,
        makMekEndingPct: 0,
        structuralTellPer100: 0,
        aiLexiconPer100: 0,
        humanAnchorPer100: 0,
        aiPatternHits: 0,
        logisticAiPct: 0,
        estimatedAiSignalPct: 0,
        detectedLanguage,
      },
      findings: [],
    };
  }

  const raw = extractStylometricFeatures(trimmed, detectedLanguage);
  const paragraphs = splitParagraphsFast(trimmed);
  const sentences = splitSentencesFast(trimmed);
  const rules = detectedLanguage === 'tr' ? TURKISH_AI_RULES : ENGLISH_AI_RULES;

  const findings: PatternFinding[] = [];
  let counter = 0;

  paragraphs.forEach((paragraph, paragraphIndex) => {
    for (const rule of rules) {
      const regex = new RegExp(rule.regex.source, rule.regex.flags);
      let match: RegExpExecArray | null;
      while ((match = regex.exec(paragraph)) !== null) {
        counter++;
        findings.push({
          id: `finding-${paragraphIndex}-${counter}`,
          phrase: match[0],
          category: rule.category,
          severity: rule.severity,
          explanationTr: rule.explanationTr,
          explanationEn: rule.explanationEn,
          replacementHintTr: rule.replacementHintTr,
          replacementHintEn: rule.replacementHintEn,
          paragraphIndex,
        });
        if (findings.length >= 60) break;
      }
      if (findings.length >= 60) break;
    }
  });

  // Document-level structural diagnostics (honest even when zero cliché words remain!)
  if (sentences.length >= 4 && raw.map.sentenceLengthCV < 0.25) {
    counter++;
    findings.push({
      id: `finding-doc-${counter}`,
      phrase: `CV ${raw.map.sentenceLengthCV.toFixed(2)}`,
      category: 'uniform_rhythm',
      severity: 'medium',
      explanationTr:
        'Tüm cümleler birbirine çok yakın uzunlukta. Sözcükler temizlense bile bu tekdüzelik dedektörlerde yapay sinyal üretir.',
      explanationEn:
        'Sentence lengths cluster too tightly. Even without clichés, monotone cadence triggers AI detectors.',
      replacementHintTr: 'Kısa (6–10 kelime) bir tespitle uzun (22–32 kelime) yan tümceli bir cümleyi bir arada kullanın.',
      replacementHintEn: 'Pair a short 6–10 word statement with a longer 22–32 word multi-clause sentence.',
      paragraphIndex: 0,
    });
  }

  if (detectedLanguage === 'tr' && raw.wordCount >= 50 && raw.map.commaPer100 > 8.2) {
    counter++;
    findings.push({
      id: `finding-doc-${counter}`,
      phrase: `${raw.map.commaPer100.toFixed(1)} virgül/100w`,
      category: 'comma_density',
      severity: 'low',
      explanationTr:
        'Virgül yoğunluğu insan Türkçe ortalamasının (6.0/100w) oldukça üzerinde; GPT-4/4o ortalamasına (8.1) yakın.',
      explanationEn:
        'Comma density is well above the human Turkish corpus mean (6.0/100w) and matches GPT-4/4o (8.1/100w).',
      replacementHintTr: 'Gereksiz bağlaç virgüllerini azaltıp doğal Türkçe ortaçlarla bağlayın.',
      replacementHintEn: 'Trim unnecessary commas and bind clauses with native Turkish participles.',
      paragraphIndex: 0,
    });
  }

  if (sentences.length >= 4 && raw.map.uniqueOpenerPct < 65) {
    counter++;
    findings.push({
      id: `finding-doc-${counter}`,
      phrase: `${Math.round(raw.map.uniqueOpenerPct)}% benzersiz açılış`,
      category: 'uniform_openers',
      severity: 'low',
      explanationTr: 'Birden fazla cümle aynı sözcükle başlıyor.',
      explanationEn: 'Several sentences begin with the exact same opening word.',
      replacementHintTr: 'Cümle açılışlarını özne, zaman zarfı veya doğrudan olguyla çeşitlendirin.',
      replacementHintEn: 'Vary sentence openings across subjects, conditions, and concrete facts.',
      paragraphIndex: 0,
    });
  }

  // Empirical logistic regression probability from our 2,260-document corpus
  const prof = EMPIRICAL_PROFILES[detectedLanguage];
  let logProb = scoreLogisticProbability(prof.model, raw.vector);
  if (detectedLanguage === 'tr' && prof.modelModern) {
    // Weight the 92.8% modern GPT-4/4o TR model above the 79.8% legacy news-heavy model
    const modernProb = scoreLogisticProbability(prof.modelModern, raw.vector);
    logProb = 0.25 * logProb + 0.75 * modernProb;
  }

  if (raw.wordCount < 30) {
    // Very short inputs are uncertain; pull slightly toward 45% instead of overclaiming
    logProb = 0.55 * logProb + 0.45 * 0.45;
  }

  const logisticAiPct = Math.round(logProb * 100);
  const structuralPenalty = computeStructuralAndPhrasePenalty({
    lang: detectedLanguage,
    wordCount: raw.wordCount,
    sentenceCount: raw.sentenceCount,
    sentenceLengthCV: raw.map.sentenceLengthCV,
    makMekEndingPct: raw.map.makMekEndingPct,
    findings,
  });
  const estimatedAiSignalPct = Math.max(6, Math.min(97, Math.round(logisticAiPct + structuralPenalty)));

  const sourceOverlapPct =
    referenceSourceText && referenceSourceText.trim()
      ? computeSourceOverlapPct(referenceSourceText, trimmed, detectedLanguage)
      : undefined;

  return {
    metrics: {
      wordCount: raw.wordCount,
      sentenceCount: Math.max(raw.sentenceCount, 1),
      paragraphCount: raw.paragraphCount,
      avgSentenceLength: Number(raw.map.avgSentenceLength.toFixed(1)),
      sentenceBurstinessStdDev: Number(raw.map.sentenceLengthStdDev.toFixed(2)),
      sentenceLengthCV: Number(raw.map.sentenceLengthCV.toFixed(2)),
      adjSentenceDeltaMean: Number(raw.map.adjSentenceDeltaMean.toFixed(1)),
      shortSentencePct: Math.round(raw.map.shortSentencePct),
      longSentencePct: Math.round(raw.map.longSentencePct),
      avgWordLength: Number(raw.map.avgWordLength.toFixed(2)),
      longWordPct: Math.round(raw.map.longWordPct),
      mattr40: Number(raw.map.mattr40.toFixed(1)),
      lexicalDiversityPct: Number(raw.lexicalDiversityPct.toFixed(1)),
      commaPer100: Number(raw.map.commaPer100.toFixed(1)),
      parenPer100: Number(raw.map.parenPer100.toFixed(1)),
      uniqueOpenerPct: Math.round(raw.map.uniqueOpenerPct),
      copulaEndingPct: Number(raw.copulaEndingPct.toFixed(1)),
      makMekEndingPct: Number(raw.map.makMekEndingPct.toFixed(1)),
      structuralTellPer100: Number(raw.map.structuralTellPer100.toFixed(2)),
      aiLexiconPer100: Number(raw.map.aiLexiconPer100.toFixed(2)),
      humanAnchorPer100: Number(raw.map.humanAnchorPer100.toFixed(2)),
      aiPatternHits: findings.length,
      sourceOverlapPct,
      logisticAiPct,
      estimatedAiSignalPct,
      detectedLanguage,
      corpusDeltas: buildCorpusDeltas(detectedLanguage, raw.map),
    },
    findings,
  };
}

export function buildDeterministicChangeNotes(params: {
  lang: 'tr' | 'en';
  sourceFindings: PatternFinding[];
  outputFindings: PatternFinding[];
  sourceMetrics: StylometricMetrics;
  outputMetrics: StylometricMetrics;
  sourceRag?: RagAuditSnapshot;
  outputRag?: RagAuditSnapshot;
  sourceNeural?: NeuralAuditSnapshot | null;
  outputNeural?: NeuralAuditSnapshot | null;
  generatorModel?: string;
  semanticDeAnchored: boolean;
  usedPersonalVoice: boolean;
}): RewriteChangeNote[] {
  const {
    lang,
    sourceFindings,
    outputFindings,
    sourceMetrics,
    outputMetrics,
    sourceRag,
    outputRag,
    sourceNeural,
    outputNeural,
    generatorModel,
    semanticDeAnchored,
    usedPersonalVoice,
  } = params;

  const notes: RewriteChangeNote[] = [];

  if (sourceNeural && outputNeural) {
    const delta = outputNeural.aiPct - sourceNeural.aiPct;
    const engineNames = outputNeural.engines.map((e) => e.label).join(' + ') || 'Neural Ensemble';
    const srcBreakdown = sourceNeural.engines.map((e) => `${e.label} ${e.aiPct}%`).join(' · ');
    const outBreakdown = outputNeural.engines.map((e) => `${e.label} ${e.aiPct}%`).join(' · ');
    let reasonTr: string;
    let reasonEn: string;
    if (delta < 0) {
      reasonTr = `${engineNames} nöral dedektör ortalaması ${Math.abs(delta)} puan düştü.`;
      reasonEn = `${engineNames} neural detector ensemble dropped by ${Math.abs(delta)} points.`;
    } else if (delta === 0) {
      reasonTr = `${engineNames} nöral dedektör skoru %${outputNeural.aiPct} düzeyinde kaldı.`;
      reasonEn = `${engineNames} neural detector ensemble stayed at ${outputNeural.aiPct}%.`;
    } else {
      reasonTr = `${engineNames} nöral dedektör skoru ${delta} puan yükseldi; "Derin" modunu, "Açık Model" seçeneğini veya kısa elle düzenlemeyi deneyebilirsiniz.`;
      reasonEn = `${engineNames} neural detector ensemble rose by ${delta} points; try Deep mode, the Open Model engine, or a quick manual pass.`;
    }
    notes.push({
      originalSnippet: `${sourceNeural.aiPct}% (${srcBreakdown})`,
      revisedSnippet: `${outputNeural.aiPct}% (${outBreakdown})`,
      reasonTr,
      reasonEn,
      category: 'neural_detector',
    });
  } else if (sourceRag && outputRag) {
    const delta = outputMetrics.estimatedAiSignalPct - sourceMetrics.estimatedAiSignalPct;
    const methodTr = outputRag.embeddingUsed
      ? 'gemini-embedding-2 ve 20 boyutlu üslup vektörüyle'
      : '20 boyutlu üslup vektörü ve TF-IDF ile';
    const methodEn = outputRag.embeddingUsed
      ? 'gemini-embedding-2 + 20-dim stylometry'
      : '20-dim stylometry + TF-IDF';

    let reasonTr: string;
    let reasonEn: string;
    if (delta < 0) {
      reasonTr = `${methodTr} yapılan yüzeysel RAG k-NN tahmini ${Math.abs(delta)} puan düştü.`;
      reasonEn = `Surface RAG k-NN estimate (${methodEn}) dropped by ${Math.abs(delta)} points.`;
    } else if (delta === 0) {
      reasonTr = `${methodTr} yapılan yüzeysel RAG tahmini %${outputMetrics.estimatedAiSignalPct} düzeyinde kaldı.`;
      reasonEn = `Surface RAG k-NN estimate (${methodEn}) stayed at ${outputMetrics.estimatedAiSignalPct}%.`;
    } else {
      reasonTr = `${methodTr} yapılan yüzeysel RAG tahmini ${delta} puan yükseldi.`;
      reasonEn = `Surface RAG k-NN estimate (${methodEn}) rose by ${delta} points.`;
    }

    notes.push({
      originalSnippet: `${sourceRag.aiNeighborCount}/${sourceRag.k} AI (${sourceMetrics.estimatedAiSignalPct}%)`,
      revisedSnippet: `${outputRag.aiNeighborCount}/${outputRag.k} AI (${outputMetrics.estimatedAiSignalPct}%)`,
      reasonTr,
      reasonEn,
      category: 'rag_neighborhood',
    });
  }

  if (generatorModel && generatorModel !== 'gemini') {
    notes.push({
      originalSnippet: lang === 'tr' ? 'Standart prompt yeniden yazımı' : 'Standard LLM prompt rewrite',
      revisedSnippet: generatorModel,
      reasonTr: 'Metin, token olasılık dağılımını doğal insan yazımına yaklaştırmak için özel eğitilmiş açık ağırlıklı modelle yeniden yazıldı.',
      reasonEn: 'Draft was rewritten directly with a specialized fine-tuned open-weight humanizer model to shift underlying token probabilities.',
      category: 'open_model',
    });
  }

  if (semanticDeAnchored && outputMetrics.sourceOverlapPct !== undefined) {
    const rebuiltPct = Math.max(0, 100 - outputMetrics.sourceOverlapPct);
    notes.push({
      originalSnippet: lang === 'tr' ? 'Doğrudan kaynak cümle iskeleti' : 'Original AI syntactic skeleton',
      revisedSnippet:
        lang === 'tr'
          ? `%${rebuiltPct} oranında yeni söz dizimi (3-gram örtüşmesi: %${outputMetrics.sourceOverlapPct})`
          : `${rebuiltPct}% fresh phrasing (3-gram overlap: ${outputMetrics.sourceOverlapPct}%)`,
      reasonTr:
        'Kaynak metin önce yalın olgusal notlara ayrıştırıldı, ardından bu notlardan özgün cümlelerle yeniden yazıldı.',
      reasonEn:
        'Source prose was first distilled into unstyled factual notes, then drafted fresh so original AI clause order could not leak through.',
      category: 'semantic_rebuild',
    });
  }

  // Group removed high/medium phrase findings
  const outPhraseSet = new Set(outputFindings.map((f) => f.phrase.toLocaleLowerCase(lang === 'tr' ? 'tr-TR' : 'en-US')));
  const removed = sourceFindings.filter(
    (f) =>
      !outPhraseSet.has(f.phrase.toLocaleLowerCase(lang === 'tr' ? 'tr-TR' : 'en-US')) &&
      f.category !== 'uniform_rhythm' &&
      f.category !== 'comma_density' &&
      f.category !== 'uniform_openers'
  );
  const removedConnectors = Array.from(
    new Set(removed.filter((f) => f.category === 'cliche_connector').map((f) => f.phrase))
  ).slice(0, 5);
  if (removedConnectors.length > 0) {
    notes.push({
      originalSnippet: removedConnectors.join(' · '),
      revisedSnippet: lang === 'tr' ? 'Doğrudan anlamsal geçişlerle değiştirildi' : 'Replaced with direct semantic links',
      reasonTr: `${removedConnectors.length} basmakalıp geçiş bağlacı temizlendi.`,
      reasonEn: `Removed ${removedConnectors.length} formulaic transition connector(s) flagged in the AI corpus.`,
      category: 'cliche_connector',
    });
  }

  const removedLex = Array.from(
    new Set(
      removed
        .filter((f) => f.category === 'inflated_filler' || f.category === 'excess_vocab' || f.category === 'calqued_passive')
        .map((f) => f.phrase)
    )
  ).slice(0, 6);
  if (removedLex.length > 0) {
    notes.push({
      originalSnippet: removedLex.join(' · '),
      revisedSnippet: lang === 'tr' ? 'Yalın, somut ifadelerle yeniden kuruldu' : 'Rewritten with plain, concrete wording',
      reasonTr: 'Yapay zekâ korpusunda aşırı sık çıkan dolgu/çeviri ifadeler çıkarıldı.',
      reasonEn: 'Replaced excess LLM vocabulary and calqued filler with plain domain language.',
      category: 'excess_vocab',
    });
  }

  if (Math.abs(outputMetrics.sentenceLengthCV - sourceMetrics.sentenceLengthCV) >= 0.04) {
    notes.push({
      originalSnippet: `CV ${sourceMetrics.sentenceLengthCV} (σ=${sourceMetrics.sentenceBurstinessStdDev})`,
      revisedSnippet: `CV ${outputMetrics.sentenceLengthCV} (σ=${outputMetrics.sentenceBurstinessStdDev})`,
      reasonTr: 'Cümle uzunluk dağılımı gerçek insan korpus ritmine yaklaştırıldı.',
      reasonEn: 'Adjusted sentence-length distribution toward the empirical human corpus variance.',
      category: 'rhythm_variance',
    });
  }

  if (lang === 'tr' && sourceMetrics.makMekEndingPct > outputMetrics.makMekEndingPct + 5) {
    notes.push({
      originalSnippet: `%${sourceMetrics.makMekEndingPct} "-maktadır/-mektedir"`,
      revisedSnippet: `%${outputMetrics.makMekEndingPct} "-maktadır/-mektedir"`,
      reasonTr: 'Tekdüze bildirme eki kapanışları geniş zaman ve doğal fiil çekimleriyle çeşitlendirildi.',
      reasonEn: 'Diversified consecutive Turkish "-maktadır/-mektedir" endings into natural finite tenses.',
      category: 'copula_chain',
    });
  }

  if (usedPersonalVoice) {
    notes.push({
      originalSnippet: lang === 'tr' ? 'Genel üslup profili' : 'Generic corpus baseline',
      revisedSnippet: lang === 'tr' ? 'Kişisel yazı örneği referansı' : 'Personal voice sample exemplar',
      reasonTr: 'Paylaştığınız kendi yazı örneğiniz RAG sisteminde birincil insan referansı olarak kullanıldı.',
      reasonEn: 'Your own writing sample was injected as the primary human style exemplar during retrieval.',
      category: 'personal_voice',
    });
  }

  return notes.slice(0, 6);
}
