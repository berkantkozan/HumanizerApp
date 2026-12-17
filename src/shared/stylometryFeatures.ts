/**
 * Shared domain-agnostic stylometric feature extraction used identically by:
 *   1. scripts/build-style-rag.ts (offline dataset profiling & RAG index build)
 *   2. src/shared/stylometry.ts (live browser & server auditing)
 *   3. server/ragEngine.ts (hybrid k-NN + logistic RAG scoring)
 *
 * All relative imports in shared modules use explicit `.ts` extensions for
 * native Node ESM execution in production.
 */

export const FEATURE_NAMES = [
  'avgSentenceLength',
  'sentenceLengthStdDev',
  'sentenceLengthCV',
  'adjSentenceDeltaMean',
  'shortSentencePct',
  'longSentencePct',
  'avgWordLength',
  'longWordPct',
  'mattr40',
  'commaPer100',
  'semiColonColonPer100',
  'parenPer100',
  'dashPer100',
  'uniqueOpenerPct',
  'makMekEndingPct',
  'dirEndingPct',
  'structuralTellPer100',
  'aiLexiconPer100',
  'humanAnchorPer100',
  'commaPerSentence',
] as const;

export type FeatureName = (typeof FEATURE_NAMES)[number];

export const TR_AI_CONNECTORS = [
  'sonuç olarak',
  'özetlemek gerekirse',
  'özetle ifade etmek gerekirse',
  'sonuç itibarıyla',
  'bununla birlikte',
  'öte yandan',
  'ek olarak',
  'dahası',
  'ayrıca belirtilmelidir ki',
  'önemle belirtmek gerekir ki',
  'bu bağlamda',
  'bu doğrultuda',
  'bu çerçevede',
  'bu noktada',
  'bu nedenle',
  'dikkat çekici bir şekilde',
  'şüphesiz ki',
  'kuşkusuz ki',
  'hiç şüphe yok ki',
  'aynı zamanda',
  'yanı sıra',
];

export const TR_AI_LEXICON = [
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
  'ön plana çıkar',
  'ön plana çıkmakta',
  'ön plana çıkmaktadır',
  'dikkat çeker',
  'dikkat çekmekte',
  'katkı sağlar',
  'katkı sağlamakta',
  'katkı sunar',
  'olanak sağlar',
  'olanak sağlamakta',
  'olanak tanır',
  'zemin hazırlar',
  'beraberinde getirir',
  'gözler önüne serer',
  'ışık tutar',
  'yol haritası',
  'dönüm noktası',
  'çığır açıcı',
  'çok boyutlu',
  'bütüncül',
  'dönüştürücü',
  'vazgeçilmez',
  'kapsamlı',
  'sürdürülebilir',
  'hayati',
  'kritik',
  'göz önünde bulundurulduğunda',
  'açısından bakıldığında',
  'olarak değerlendirilebilir',
  'sağlam bir',
  'derin etkiler',
  'önemli fırsatlar',
  'çeşitli zorluklar',
  'çeşitli riskler',
  'olumlu yönde',
  'uyumlu hâle',
  'uyumlu hale',
  'bu durum',
  'bu da',
  'ancak bu',
  've bu',
  'önemli bir',
  'büyük bir',
  'geniş bir',
  'son yıllarda',
  'olarak kabul',
  'ev sahipliği',
  'biridir',
  'sahiptir',
  'genellikle',
  'oldukça',
  'ayrıca',
];

export const TR_HUMAN_ANCHORS = [
  'elde edilen',
  'söz konusu',
  'daha önce',
  'ile ilgili',
  'olmak üzere',
  'böyle bir',
  'en az',
  'ardından',
  'bu çalışmada',
  'olduğu',
  'yaptığı',
  'yapılan',
  'henüz',
  'zaten',
  'oysa',
  'nitekim',
  'kaldı ki',
  'ne var ki',
  'buna karşın',
  'nedeniyle',
  'göre',
  'karşın',
  'yine de',
  'yaklaşık',
  'neredeyse',
];

export const EN_AI_CONNECTORS = [
  'moreover',
  'furthermore',
  'additionally',
  'in conclusion',
  'to summarize',
  'in summary',
  'consequently',
  'nonetheless',
  'nevertheless',
  'subsequently',
  'notwithstanding',
  'conversely',
  'it is worth noting',
  'it is important to note',
  'notably',
  'in essence',
  'ultimately',
  'overall',
  'to conclude',
  'in addition',
];

// Kobak et al. (2024/2025), Wikipedia WP:AISIGNS, and RAID empirical excess terms
export const EN_AI_LEXICON = [
  'delve',
  'delves',
  'delving',
  'tapestry',
  'testament',
  'underscore',
  'underscores',
  'underscoring',
  'pivotal',
  'paramount',
  'multifaceted',
  'nuanced',
  'landscape',
  'paradigm',
  'foster',
  'fosters',
  'fostering',
  'leverage',
  'leverages',
  'leveraging',
  'facilitate',
  'facilitates',
  'facilitating',
  'comprehensive',
  'seamless',
  'seamlessly',
  'robust',
  'holistic',
  'transformative',
  'cutting-edge',
  'groundbreaking',
  'intricate',
  'intricacies',
  'showcase',
  'showcases',
  'showcasing',
  'meticulous',
  'meticulously',
  'realm',
  'commendable',
  'bolster',
  'garner',
  'interplay',
  'burgeoning',
  'endeavor',
  'elucidate',
  'streamline',
  'resonate',
  'elevate',
  'embark',
  'spearhead',
  'catalyze',
  'navigate',
  'linchpin',
  'cornerstone',
  'myriad',
  'plethora',
  'harness',
  'harnessing',
  'augment',
  'encompass',
  'encompassing',
  'accentuate',
  'unravel',
  'reiterate',
  'imperative',
  'indispensable',
  'poised',
  'aforementioned',
  'invaluable',
  'crucial role',
  'vital role',
  'ever-evolving',
  'fast-paced',
  'shed light',
  'wide range of',
  'pave the way',
  'paving the way',
  'aligns with',
  'synergy',
  'unprecedented',
  'enduring',
  'profound',
  'beacon',
  'vibrant',
  'bustling',
  'enrich',
  'in terms of',
  'ability to',
  'novel approach',
  'demonstrate that',
  'plays a crucial',
  'plays a vital',
  'plays a pivotal',
];

export const EN_HUMAN_ANCHORS = [
  'because',
  'still',
  'though',
  'after',
  'before',
  'then',
  'rather',
  'yet',
  'based on',
  'in order to',
  'does not',
  'do not',
  'did not',
  'would be',
  'there is',
  'there are',
  'it is',
  'it was',
  'we show',
  'we find',
  'the same',
  'but the',
  'even',
  'just',
  'often',
  'roughly',
  'mostly',
];

export function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildUnicodePhraseRegex(phrases: string[]): RegExp {
  const sorted = [...phrases].sort((a, b) => b.length - a.length).map(escapeRegex);
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${sorted.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
}

export const RE_TR_CONN = buildUnicodePhraseRegex(TR_AI_CONNECTORS);
export const RE_TR_LEX = buildUnicodePhraseRegex(TR_AI_LEXICON);
export const RE_TR_HUMAN = buildUnicodePhraseRegex(TR_HUMAN_ANCHORS);
export const RE_EN_CONN = buildUnicodePhraseRegex(EN_AI_CONNECTORS);
export const RE_EN_LEX = buildUnicodePhraseRegex(EN_AI_LEXICON);
export const RE_EN_HUMAN = buildUnicodePhraseRegex(EN_HUMAN_ANCHORS);

export const RE_TR_TRIAD =
  /[\p{L}-]{3,}(?:\s+[\p{L}-]{2,})?,\s+[\p{L}-]{3,}(?:\s+[\p{L}-]{2,})?\s+ve\s+[\p{L}-]{3,}/giu;
export const RE_EN_TRIAD =
  /[A-Za-z-]{3,}(?:\s+[A-Za-z-]{2,})?,\s+[A-Za-z-]{3,}(?:\s+[A-Za-z-]{2,})?,\s+and\s+[A-Za-z-]{3,}/gi;
export const RE_TR_NEGPAR =
  /(?<![\p{L}])(?:sadece|yalnızca)\s+[^.!?\n]{3,65}\s+(?:değil|olmakla kalmayıp)(?![\p{L}])/giu;
export const RE_TR_HEM_DE =
  /(?<![\p{L}])hem\s+[^.!?\n]{2,45}\s+hem\s+de(?![\p{L}])/giu;
export const RE_EN_NEGPAR =
  /\bnot\s+(?:only|just|merely)\b[^.!?\n]{3,65}\b(?:but(?:\s+also)?|rather|instead)\b/gi;
export const RE_EN_TRAILING_ING =
  /,\s+(?:(?:thereby|thus|effectively|ultimately)\s+)?[a-z]{4,}ing\b/gi;
export const RE_TR_CALQUE =
  /(?<![\p{L}])(?:[\p{L}]+\s+bir\s+(?:şekilde|biçimde)|tarafından\s+[\p{L}]+(?:\s+[\p{L}]+)?\s*(?:edil|yapıl|gerçekleştiril|yürütül|kullanıl)[\p{L}]*)(?![\p{L}])/giu;
export const RE_TR_FALSE_RANGE =
  /(?<![\p{L}])[\p{L}]+'?(?:ten|tan|den|dan)\s+[\p{L}]+'?(?:ye|ya)\s+kadar(?![\p{L}])/giu;
export const RE_EN_FALSE_RANGE =
  /\bfrom\s+[a-z-]{3,}(?:\s+[a-z-]{3,})?\s+to\s+[a-z-]{3,}(?:\s+[a-z-]{3,})?\b/gi;

const TURKISH_CHARS_REGEX = /[ğüşöçıİĞÜŞÖÇ]/;

export function detectLanguageFast(text: string): 'tr' | 'en' {
  if (TURKISH_CHARS_REGEX.test(text)) return 'tr';
  const trWords = (
    text.match(/(?<![\p{L}])(?:ve|ile|bir|bu|icin|olan|olarak|gibi|daha|ancak|fakat|cunku|ise|kadar)(?![\p{L}])/giu) ||
    []
  ).length;
  const enWords = (
    text.match(/\b(?:the|and|that|with|for|from|this|which|are|were|however|have|has|was|not)\b/gi) ||
    []
  ).length;
  return trWords > enWords ? 'tr' : 'en';
}

export function splitParagraphsFast(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function splitSentencesFast(text: string): string[] {
  // Protect common abbreviations (Dr., Prof., vs., vb., e.g., i.e., Fig., St., No.)
  const protectedText = text
    .replace(/\r\n/g, '\n')
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(
      /\b(Dr|Prof|Doç|Yrd|Av|Mr|Mrs|Ms|St|vs|vb|vd|bkz|ör|Fig|Eq|No|al|i\.e|e\.g)\./gi,
      '$1\u0000'
    )
    .trim();

  return protectedText
    .split(/(?<=[.!?])\s+(?=[A-ZÇĞİÖŞÜ0-9"“'(\[])/)
    .map((s) => s.replace(/\u0000/g, '.').trim())
    .filter((s) => s.length > 0);
}

export function tokenizeWords(text: string): string[] {
  return text.match(/[\p{L}\p{N}’'-]+/gu) || [];
}

function countRegex(text: string, regex: RegExp): number {
  const r = new RegExp(regex.source, regex.flags);
  let c = 0;
  while (r.exec(text) !== null) c++;
  return c;
}

export function computeMattr(lowerWords: string[], windowSize = 40): number {
  const n = lowerWords.length;
  if (n === 0) return 0;
  if (n <= windowSize) {
    return (new Set(lowerWords).size / n) * 100;
  }
  const counts = new Map<string, number>();
  let unique = 0;
  for (let i = 0; i < windowSize; i++) {
    const w = lowerWords[i];
    const c = counts.get(w) ?? 0;
    if (c === 0) unique++;
    counts.set(w, c + 1);
  }
  let sum = unique / windowSize;
  const windows = n - windowSize + 1;
  for (let i = windowSize; i < n; i++) {
    const outW = lowerWords[i - windowSize];
    const outC = (counts.get(outW) ?? 1) - 1;
    if (outC === 0) {
      counts.delete(outW);
      unique--;
    } else {
      counts.set(outW, outC);
    }
    const inW = lowerWords[i];
    const inC = counts.get(inW) ?? 0;
    if (inC === 0) unique++;
    counts.set(inW, inC + 1);
    sum += unique / windowSize;
  }
  return (sum / windows) * 100;
}

export interface RawFeatureExtraction {
  wordCount: number;
  sentenceCount: number;
  paragraphCount: number;
  paragraphLengthCV: number;
  consecutiveEndingRepeatPct: number;
  lexicalDiversityPct: number;
  copulaEndingPct: number;
  trailingParticipleCount: number;
  triadicListCount: number;
  negParallelismCount: number;
  connectorCount: number;
  aiLexiconCount: number;
  map: Record<FeatureName, number>;
  vector: number[];
}

export function extractStylometricFeatures(rawText: string, lang: 'tr' | 'en'): RawFeatureExtraction {
  const text = rawText.trim();
  const paragraphs = splitParagraphsFast(text);
  const sentences = splitSentencesFast(text);
  const words = tokenizeWords(text);
  const wordCount = words.length;
  const sentCount = Math.max(sentences.length, 1);
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  const lowerWords = words.map((w) => w.toLocaleLowerCase(locale));

  const sentLens = sentences.map((s) => tokenizeWords(s).length).filter((n) => n > 0);
  const validSentCount = Math.max(sentLens.length, 1);
  const avgSentenceLength = sentLens.reduce((a, b) => a + b, 0) / validSentCount;
  const variance = sentLens.reduce((a, b) => a + (b - avgSentenceLength) ** 2, 0) / validSentCount;
  const sentenceLengthStdDev = Math.sqrt(variance);
  const sentenceLengthCV = avgSentenceLength > 0 ? sentenceLengthStdDev / avgSentenceLength : 0;

  let adjDeltaSum = 0;
  for (let i = 1; i < sentLens.length; i++) {
    adjDeltaSum += Math.abs(sentLens[i] - sentLens[i - 1]);
  }
  const adjSentenceDeltaMean = sentLens.length > 1 ? adjDeltaSum / (sentLens.length - 1) : 0;

  const shortThresh = lang === 'tr' ? 8 : 10;
  const longThresh = lang === 'tr' ? 20 : 25;
  const shortSentencePct = (sentLens.filter((n) => n <= shortThresh).length / validSentCount) * 100;
  const longSentencePct = (sentLens.filter((n) => n >= longThresh).length / validSentCount) * 100;

  const paraLens = paragraphs.map((p) => tokenizeWords(p).length).filter((n) => n > 0);
  let paragraphLengthCV = 0;
  if (paraLens.length >= 2) {
    const pMean = paraLens.reduce((a, b) => a + b, 0) / paraLens.length;
    const pVar = paraLens.reduce((a, b) => a + (b - pMean) ** 2, 0) / paraLens.length;
    paragraphLengthCV = pMean > 0 ? Math.sqrt(pVar) / pMean : 0;
  }

  const alphaWords = lowerWords.map((w) => w.replace(/[^\p{L}]/gu, '')).filter(Boolean);
  const avgWordLength =
    alphaWords.length > 0 ? alphaWords.reduce((a, w) => a + w.length, 0) / alphaWords.length : 0;
  const longWordThresh = lang === 'tr' ? 10 : 8;
  const longWordPct =
    alphaWords.length > 0
      ? (alphaWords.filter((w) => w.length >= longWordThresh).length / alphaWords.length) * 100
      : 0;

  const mattr40 = computeMattr(lowerWords, 40);
  const lexicalDiversityPct = wordCount > 0 ? (new Set(lowerWords).size / wordCount) * 100 : 0;

  const per100 = (n: number) => (wordCount > 0 ? (n / wordCount) * 100 : 0);
  const commas = (text.match(/,/g) || []).length;
  const commaPer100 = per100(commas);
  const semiColonColonPer100 = per100((text.match(/[;:]/g) || []).length);
  const parenPer100 = per100((text.match(/\(/g) || []).length);
  const dashPer100 = per100((text.match(/[—–]|\s-\s/g) || []).length);

  const openers = sentences
    .map((s) => (tokenizeWords(s)[0] || '').toLocaleLowerCase(locale))
    .filter(Boolean);
  const uniqueOpenerPct = openers.length > 0 ? (new Set(openers).size / openers.length) * 100 : 100;

  let makMekCount = 0;
  let dirOnlyCount = 0;
  if (lang === 'tr') {
    for (const s of sentences) {
      const cleaned = s.replace(/[.!?"”'’)\]]+$/g, '').trim().toLocaleLowerCase('tr-TR');
      if (/(?:maktadır|mektedir|taktadır|tektedir)$/.test(cleaned)) {
        makMekCount++;
      } else if (/(?:dır|dir|dur|dür|tır|tir|tur|tür)$/.test(cleaned)) {
        dirOnlyCount++;
      }
    }
  }
  const makMekEndingPct = lang === 'tr' ? (makMekCount / sentCount) * 100 : 0;
  const dirEndingPct = lang === 'tr' ? (dirOnlyCount / sentCount) * 100 : 0;
  const copulaEndingPct = makMekEndingPct + dirEndingPct;

  const endings = sentences
    .map((s) => s.replace(/[^\p{L}]+$/gu, '').toLocaleLowerCase(locale).slice(-3))
    .filter((e) => e.length === 3);
  let repeatEnd = 0;
  for (let i = 1; i < endings.length; i++) {
    if (endings[i] === endings[i - 1]) repeatEnd++;
  }
  const consecutiveEndingRepeatPct =
    endings.length > 1 ? (repeatEnd / (endings.length - 1)) * 100 : 0;

  let connectorCount = 0;
  let triadicListCount = 0;
  let negParallelismCount = 0;
  let trailingParticipleCount = 0;
  let structuralHits = 0;
  let aiLexiconCount = 0;
  let humanAnchorCount = 0;

  if (lang === 'tr') {
    connectorCount = countRegex(text, RE_TR_CONN);
    triadicListCount = countRegex(text, RE_TR_TRIAD);
    negParallelismCount = countRegex(text, RE_TR_NEGPAR) + countRegex(text, RE_TR_HEM_DE);
    const calqueCount = countRegex(text, RE_TR_CALQUE);
    const rangeCount = countRegex(text, RE_TR_FALSE_RANGE);
    structuralHits = connectorCount + triadicListCount + negParallelismCount + calqueCount + rangeCount;
    aiLexiconCount = countRegex(text, RE_TR_LEX);
    humanAnchorCount = countRegex(text, RE_TR_HUMAN);
  } else {
    connectorCount = countRegex(text, RE_EN_CONN);
    triadicListCount = countRegex(text, RE_EN_TRIAD);
    negParallelismCount = countRegex(text, RE_EN_NEGPAR);
    trailingParticipleCount = countRegex(text, RE_EN_TRAILING_ING);
    const rangeCount = countRegex(text, RE_EN_FALSE_RANGE);
    structuralHits =
      connectorCount + triadicListCount + negParallelismCount + trailingParticipleCount + rangeCount;
    aiLexiconCount = countRegex(text, RE_EN_LEX);
    humanAnchorCount = countRegex(text, RE_EN_HUMAN);
  }

  const structuralTellPer100 = per100(structuralHits);
  const aiLexiconPer100 = per100(aiLexiconCount);
  const humanAnchorPer100 = per100(humanAnchorCount);
  const commaPerSentence = commas / validSentCount;

  const map: Record<FeatureName, number> = {
    avgSentenceLength,
    sentenceLengthStdDev,
    sentenceLengthCV,
    adjSentenceDeltaMean,
    shortSentencePct,
    longSentencePct,
    avgWordLength,
    longWordPct,
    mattr40,
    commaPer100,
    semiColonColonPer100,
    parenPer100,
    dashPer100,
    uniqueOpenerPct,
    makMekEndingPct,
    dirEndingPct,
    structuralTellPer100,
    aiLexiconPer100,
    humanAnchorPer100,
    commaPerSentence,
  };

  const vector = FEATURE_NAMES.map((name) => map[name]);

  return {
    wordCount,
    sentenceCount: sentences.length,
    paragraphCount: paragraphs.length,
    paragraphLengthCV,
    consecutiveEndingRepeatPct,
    lexicalDiversityPct,
    copulaEndingPct,
    trailingParticipleCount,
    triadicListCount,
    negParallelismCount,
    connectorCount,
    aiLexiconCount,
    map,
    vector,
  };
}
