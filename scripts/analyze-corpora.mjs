#!/usr/bin/env node
/**
 * Kalem Studio — Open Corpus Stylometric Profiling Script
 *
 * Fetches real, publicly accessible Turkish and English human-written and
 * AI-generated text samples from Hugging Face Datasets Server, computes
 * domain-agnostic stylometric distributions, Monroe et al. (2008) smoothed
 * log-odds lexical markers, and fits an L2-regularized logistic regression
 * classifier with 5-fold stratified cross-validation.
 *
 * Run:
 *   node scripts/analyze-corpora.mjs > /tmp/corpus_report.json
 *
 * Zero external npm dependencies (uses Node 18+ global fetch).
 */

const HF_BASE = 'https://datasets-server.huggingface.co';

const TR_AI_CONNECTORS = [
  'sonuç olarak', 'özetlemek gerekirse', 'özetle ifade etmek gerekirse', 'sonuç itibarıyla',
  'bununla birlikte', 'öte yandan', 'ek olarak', 'dahası', 'ayrıca belirtilmelidir ki',
  'önemle belirtmek gerekir ki', 'bu bağlamda', 'bu doğrultuda', 'bu çerçevede', 'bu noktada',
  'dikkat çekici bir şekilde', 'şüphesiz ki', 'kuşkusuz ki', 'hiç şüphe yok ki',
];

const TR_AI_LEXICON = [
  'günümüz dünyasında', 'hızla gelişen', 'dijital çağda', 'modern dünyada', 'küreselleşen dünyada',
  'önemli bir rol', 'büyük önem', 'hayati bir öneme', 'hayati öneme', 'kritik bir öneme',
  'kritik öneme', 'kilit bir rol', 'derinlemesine', 'kapsamlı bir şekilde', 'etkili bir şekilde',
  'verimli bir şekilde', 'sürdürülebilir bir şekilde', 'başarılı bir şekilde', 'ön plana çıkar',
  'ön plana çıkmakta', 'dikkat çeker', 'dikkat çekmekte', 'katkı sağlar', 'katkı sağlamakta',
  'katkı sunar', 'olanak sağlar', 'olanak sağlamakta', 'olanak tanır', 'zemin hazırlar',
  'beraberinde getirir', 'gözler önüne serer', 'ışık tutar', 'yol haritası', 'dönüm noktası',
  'çığır açıcı', 'çok boyutlu', 'bütüncül', 'dönüştürücü', 'vazgeçilmez', 'kapsamlı',
  'sürdürülebilir', 'hayati', 'kritik', 'göz önünde bulundurulduğunda', 'açısından bakıldığında',
  'olarak değerlendirilebilir', 'sağlam bir', 'derin etkiler', 'önemli fırsatlar',
  'çeşitli zorluklar', 'çeşitli riskler', 'olumlu yönde', 'uyumlu hâle', 'uyumlu hale',
];

const EN_AI_CONNECTORS = [
  'moreover', 'furthermore', 'additionally', 'in conclusion', 'to summarize', 'in summary',
  'consequently', 'nonetheless', 'nevertheless', 'subsequently', 'notwithstanding',
  'conversely', 'it is worth noting', 'it is important to note', 'notably', 'in essence',
  'ultimately', 'overall', 'to conclude', 'in addition',
];

// Kobak et al. (2024/2025) + Wikipedia WP:AISIGNS excess vocabulary
const EN_AI_LEXICON = [
  'delve', 'delves', 'delving', 'tapestry', 'testament', 'underscore', 'underscores',
  'underscoring', 'pivotal', 'paramount', 'multifaceted', 'nuanced', 'landscape',
  'paradigm', 'foster', 'fosters', 'fostering', 'leverage', 'leverages', 'leveraging',
  'facilitate', 'facilitates', 'facilitating', 'comprehensive', 'seamless', 'seamlessly',
  'robust', 'holistic', 'transformative', 'cutting-edge', 'groundbreaking', 'intricate',
  'intricacies', 'showcase', 'showcases', 'showcasing', 'meticulous', 'meticulously',
  'realm', 'commendable', 'bolster', 'garner', 'interplay', 'burgeoning', 'endeavor',
  'elucidate', 'streamline', 'resonate', 'elevate', 'embark', 'spearhead', 'catalyze',
  'navigate', 'linchpin', 'cornerstone', 'myriad', 'plethora', 'harness', 'harnessing',
  'augment', 'encompass', 'encompassing', 'accentuate', 'unravel', 'reiterate',
  'imperative', 'indispensable', 'poised', 'aforementioned', 'invaluable', 'crucial role',
  'vital role', 'ever-evolving', 'fast-paced', 'shed light', 'wide range of', 'plays a',
  'pave the way', 'paving the way', 'aligns with', 'resilience', 'synergy', 'dynamic',
  'unprecedented', 'enduring', 'profound', 'beacon', 'vibrant', 'bustling', 'enrich',
];

const FEATURE_NAMES = [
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
  'quoteOrQuestionPer100',
  'uniqueOpenerPct',
  'copulaEndingPct',
  'structuralTellPer100',
  'aiLexiconPer100',
  'consecutiveEndingRepeatPct',
  'commaPerSentence',
];

const TR_STOP = new Set([
  've', 'bir', 'bu', 'da', 'de', 'için', 'ile', 'olan', 'olarak', 'daha', 'en', 'gibi',
  'çok', 'her', 'ne', 'ki', 'o', 'ama', 'fakat', 'ancak', 'ya', 'veya', 'ise', 'hem',
  'kadar', 'sonra', 'önce', 'göre', 'üzere', 'tüm', 'bütün', 'diğer', 'aynı', 'olan',
  'olan', 'olduğunu', 'olan', 'birçok', 'bazı', 'kendi', 'bunu', 'bunun', 'bunlar',
  'şekilde', 'tarafından', 'arasında', 'üzerinde', 'hakkında', 'karşı', 'doğru',
  'mi', 'mı', 'mu', 'mü', 'var', 'yok', 'olan', 'etti', 'olan', 'yıl', 'yılında',
]);

const EN_STOP = new Set([
  'the', 'of', 'and', 'to', 'a', 'in', 'is', 'that', 'it', 'for', 'as', 'with', 'was',
  'on', 'are', 'by', 'be', 'this', 'or', 'from', 'at', 'an', 'have', 'has', 'had',
  'not', 'but', 'we', 'they', 'their', 'which', 'were', 'can', 'will', 'would', 'been',
  'its', 'also', 'more', 'one', 'all', 'about', 'into', 'than', 'who', 'he', 'she',
  'his', 'her', 'you', 'your', 'our', 'i', 'so', 'if', 'there', 'when', 'what', 'may',
  'such', 'these', 'those', 'them', 'other', 'out', 'up', 'some', 'only', 'no', 'new',
  'two', 'first', 'time', 'year', 'years', 'said', 'could', 'should', 'do', 'does', 'did',
]);

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildPhraseRegex(phrases) {
  const sorted = [...phrases].sort((a, b) => b.length - a.length).map(escapeRegex);
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${sorted.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
}

const RE_TR_CONN = buildPhraseRegex(TR_AI_CONNECTORS);
const RE_TR_LEX = buildPhraseRegex(TR_AI_LEXICON);
const RE_EN_CONN = buildPhraseRegex(EN_AI_CONNECTORS);
const RE_EN_LEX = buildPhraseRegex(EN_AI_LEXICON);

const RE_TR_TRIAD = /[\p{L}-]{3,}(?:\s+[\p{L}-]{2,})?,\s+[\p{L}-]{3,}(?:\s+[\p{L}-]{2,})?\s+ve\s+[\p{L}-]{3,}/giu;
const RE_EN_TRIAD = /[A-Za-z-]{3,}(?:\s+[A-Za-z-]{2,})?,\s+[A-Za-z-]{3,}(?:\s+[A-Za-z-]{2,})?,\s+and\s+[A-Za-z-]{3,}/gi;
const RE_TR_NEGPAR = /(?<![\p{L}])(?:sadece|yalnızca|hem)\s+[^.!?]{3,65}\s+(?:değil|olmakla kalmayıp|aynı zamanda)(?![\p{L}])/giu;
const RE_EN_NEGPAR = /\b(?:not\s+(?:only|just|merely))\b[^.!?]{3,65}\b(?:but(?:\s+also)?|rather|instead)\b/gi;
const RE_EN_TRAILING_ING = /,\s+(?:(?:thereby|thus|effectively|ultimately)\s+)?[a-z]{4,}ing\b/gi;
const RE_TR_CALQUE = /(?<![\p{L}])(?:[\p{L}]+\s+bir\s+şekilde|tarafından\s+[\p{L}]+\s*(?:edil|yapıl|gerçekleştiril|yürütül|kullanıl)[\p{L}]*|[\p{L}]+'?(?:ten|tan|den|dan)\s+[\p{L}]+'?(?:ye|ya|e|a)\s+kadar)(?![\p{L}])/giu;
const RE_EN_FALSE_RANGE = /\bfrom\s+[a-z-]{3,}(?:\s+[a-z-]{3,})?\s+to\s+[a-z-]{3,}(?:\s+[a-z-]{3,})?/gi;

function splitSentences(text) {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+(?=[A-ZÇĞİÖŞÜ0-9"“'(\[])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function getWords(text) {
  return text.match(/[\p{L}\p{N}’'-]+/gu) || [];
}

function countMatches(text, regex) {
  const r = new RegExp(regex.source, regex.flags);
  let count = 0;
  while (r.exec(text) !== null) count++;
  return count;
}

function computeMattr(lowerWords, windowSize = 40) {
  const n = lowerWords.length;
  if (n === 0) return 0;
  if (n <= windowSize) {
    return (new Set(lowerWords).size / n) * 100;
  }
  const counts = new Map();
  let unique = 0;
  for (let i = 0; i < windowSize; i++) {
    const w = lowerWords[i];
    const c = counts.get(w) || 0;
    if (c === 0) unique++;
    counts.set(w, c + 1);
  }
  let sum = unique / windowSize;
  const windows = n - windowSize + 1;
  for (let i = windowSize; i < n; i++) {
    const outW = lowerWords[i - windowSize];
    const outC = counts.get(outW) - 1;
    if (outC === 0) {
      counts.delete(outW);
      unique--;
    } else {
      counts.set(outW, outC);
    }
    const inW = lowerWords[i];
    const inC = counts.get(inW) || 0;
    if (inC === 0) unique++;
    counts.set(inW, inC + 1);
    sum += unique / windowSize;
  }
  return (sum / windows) * 100;
}

function extractFeatures(rawText, lang) {
  const text = rawText.trim();
  const sentences = splitSentences(text);
  const words = getWords(text);
  const wordCount = words.length;
  const sentCount = Math.max(sentences.length, 1);
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  const lowerWords = words.map((w) => w.toLocaleLowerCase(locale));

  const sentLens = sentences.map((s) => getWords(s).length).filter((n) => n > 0);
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

  const alphaWords = lowerWords.map((w) => w.replace(/[^\p{L}]/gu, '')).filter(Boolean);
  const avgWordLength = alphaWords.length > 0
    ? alphaWords.reduce((a, w) => a + w.length, 0) / alphaWords.length
    : 0;
  const longWordThresh = lang === 'tr' ? 10 : 8;
  const longWordPct = alphaWords.length > 0
    ? (alphaWords.filter((w) => w.length >= longWordThresh).length / alphaWords.length) * 100
    : 0;

  const mattr40 = computeMattr(lowerWords, 40);

  const per100 = (n) => (wordCount > 0 ? (n / wordCount) * 100 : 0);
  const commas = (text.match(/,/g) || []).length;
  const commaPer100 = per100(commas);
  const semiColonColonPer100 = per100((text.match(/[;:]/g) || []).length);
  const parenPer100 = per100((text.match(/\(/g) || []).length);
  const dashPer100 = per100((text.match(/[—–]|\s-\s/g) || []).length);
  const quoteOrQuestionPer100 = per100((text.match(/[?!“”"]/g) || []).length);

  const openers = sentences
    .map((s) => (getWords(s)[0] || '').toLocaleLowerCase(locale))
    .filter(Boolean);
  const uniqueOpenerPct = openers.length > 0 ? (new Set(openers).size / openers.length) * 100 : 100;

  let copulaEndingPct = 0;
  if (lang === 'tr') {
    let cop = 0;
    for (const s of sentences) {
      const cleaned = s.replace(/[.!?"”'’)\]]+$/g, '').trim().toLocaleLowerCase('tr-TR');
      if (/(?:maktadır|mektedir|taktadır|tektedir|dır|dir|dur|dür|tır|tir|tur|tür)$/.test(cleaned)) {
        cop++;
      }
    }
    copulaEndingPct = (cop / sentCount) * 100;
  }

  // Consecutive identical last-3-letter ending
  const endings = sentences.map((s) => {
    const cleaned = s.replace(/[^\p{L}]+$/gu, '').toLocaleLowerCase(locale);
    return cleaned.slice(-3);
  }).filter((e) => e.length === 3);
  let repeatEnd = 0;
  for (let i = 1; i < endings.length; i++) {
    if (endings[i] === endings[i - 1]) repeatEnd++;
  }
  const consecutiveEndingRepeatPct = endings.length > 1 ? (repeatEnd / (endings.length - 1)) * 100 : 0;

  let structuralHits = 0;
  let aiLexHits = 0;
  if (lang === 'tr') {
    structuralHits =
      countMatches(text, RE_TR_CONN) +
      countMatches(text, RE_TR_TRIAD) +
      countMatches(text, RE_TR_NEGPAR) +
      countMatches(text, RE_TR_CALQUE);
    aiLexHits = countMatches(text, RE_TR_LEX);
  } else {
    structuralHits =
      countMatches(text, RE_EN_CONN) +
      countMatches(text, RE_EN_TRIAD) +
      countMatches(text, RE_EN_NEGPAR) +
      countMatches(text, RE_EN_TRAILING_ING) +
      countMatches(text, RE_EN_FALSE_RANGE);
    aiLexHits = countMatches(text, RE_EN_LEX);
  }

  const structuralTellPer100 = per100(structuralHits);
  const aiLexiconPer100 = per100(aiLexHits);
  const commaPerSentence = commas / validSentCount;

  return {
    wordCount,
    sentCount,
    vec: [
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
      quoteOrQuestionPer100,
      uniqueOpenerPct,
      copulaEndingPct,
      structuralTellPer100,
      aiLexiconPer100,
      consecutiveEndingRepeatPct,
      commaPerSentence,
    ],
  };
}

function cleanProse(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let t = raw
    .replace(/\r\n/g, '\n')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/^#{1,6}\s+.*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  // Remove markdown bullet/numbered prefix only if stray; skip list-heavy docs instead
  return t;
}

function isCleanProse(text, minWords = 65, minSents = 3, maxWords = 650) {
  if (!text) return false;
  if (/```|http:\/\/|https:\/\/|\|\s*---/.test(text)) return false;
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const listLines = lines.filter((l) => /^(?:[-*•]|\d+[.)])\s+/.test(l)).length;
  if (listLines >= 2 && listLines / Math.max(lines.length, 1) > 0.25) return false;
  const words = getWords(text);
  if (words.length < minWords || words.length > maxWords) return false;
  const sents = splitSentences(text);
  if (sents.length < minSents) return false;
  // Require reasonable alphabetic ratio
  const alpha = (text.match(/\p{L}/gu) || []).length;
  if (alpha / Math.max(text.length, 1) < 0.68) return false;
  return true;
}

async function fetchJson(url, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
      if (r.ok) return await r.json();
      if ((r.status === 429 || r.status >= 500) && i < retries - 1) {
        await new Promise((res) => setTimeout(res, 700 * (i + 1)));
        continue;
      }
      throw new Error(`HTTP ${r.status} for ${url}`);
    } catch (err) {
      if (i === retries - 1) throw err;
      await new Promise((res) => setTimeout(res, 500 * (i + 1)));
    }
  }
  throw new Error(`Failed after retries: ${url}`);
}

async function fetchRows({ dataset, config = 'default', split = 'train', where, target, extract, startOffset = 0, step = 100, maxPages = 15, minWords = 65, minSents = 3 }) {
  const out = [];
  for (let p = 0; p < maxPages && out.length < target; p++) {
    const offset = startOffset + p * step;
    const url = where
      ? `${HF_BASE}/filter?dataset=${encodeURIComponent(dataset)}&config=${encodeURIComponent(config)}&split=${encodeURIComponent(split)}&where=${encodeURIComponent(where)}&offset=${offset}&length=${step}`
      : `${HF_BASE}/rows?dataset=${encodeURIComponent(dataset)}&config=${encodeURIComponent(config)}&split=${encodeURIComponent(split)}&offset=${offset}&length=${step}`;
    let data;
    try {
      data = await fetchJson(url);
    } catch (err) {
      console.error(`WARN fetch ${dataset} offset=${offset}: ${err.message}`);
      break;
    }
    const rows = data?.rows || [];
    if (rows.length === 0) break;
    for (const item of rows) {
      const extracted = extract(item.row);
      if (!extracted) continue;
      const cleaned = cleanProse(extracted);
      if (isCleanProse(cleaned, minWords, minSents)) {
        out.push(cleaned);
        if (out.length >= target) break;
      }
    }
    if (rows.length < step) break;
  }
  return out;
}

function summarizeVectors(vecs) {
  const n = vecs.length;
  const stats = {};
  for (let j = 0; j < FEATURE_NAMES.length; j++) {
    const col = vecs.map((v) => v[j]).sort((a, b) => a - b);
    const mean = col.reduce((a, b) => a + b, 0) / Math.max(n, 1);
    const variance = col.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(n, 1);
    const std = Math.sqrt(variance);
    const q = (p) => col[Math.min(col.length - 1, Math.floor(col.length * p))] || 0;
    stats[FEATURE_NAMES[j]] = {
      mean: Number(mean.toFixed(3)),
      std: Number(std.toFixed(3)),
      median: Number(q(0.5).toFixed(3)),
      p25: Number(q(0.25).toFixed(3)),
      p75: Number(q(0.75).toFixed(3)),
    };
  }
  return stats;
}

// Monroe et al. (2008) log-odds ratio with informative Dirichlet prior
function computeLogOdds(humanTexts, aiTexts, lang, ngram = 1) {
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  const stop = lang === 'tr' ? TR_STOP : EN_STOP;
  const hCounts = new Map();
  const aCounts = new Map();
  const hDocs = new Map();
  const aDocs = new Map();
  let hTotal = 0;
  let aTotal = 0;

  const tokenize = (text) => {
    const raw = (text.match(/[\p{L}]+/gu) || []).map((w) => w.toLocaleLowerCase(locale));
    if (ngram === 1) return raw.filter((w) => w.length >= 3);
    const bigs = [];
    for (let i = 0; i < raw.length - 1; i++) {
      if (raw[i].length >= 2 && raw[i + 1].length >= 2) {
        bigs.push(`${raw[i]} ${raw[i + 1]}`);
      }
    }
    return bigs;
  };

  for (const t of humanTexts) {
    const toks = tokenize(t);
    const seen = new Set();
    for (const tok of toks) {
      hCounts.set(tok, (hCounts.get(tok) || 0) + 1);
      hTotal++;
      if (!seen.has(tok)) {
        seen.add(tok);
        hDocs.set(tok, (hDocs.get(tok) || 0) + 1);
      }
    }
  }
  for (const t of aiTexts) {
    const toks = tokenize(t);
    const seen = new Set();
    for (const tok of toks) {
      aCounts.set(tok, (aCounts.get(tok) || 0) + 1);
      aTotal++;
      if (!seen.has(tok)) {
        seen.add(tok);
        aDocs.set(tok, (aDocs.get(tok) || 0) + 1);
      }
    }
  }

  const vocab = new Set([...hCounts.keys(), ...aCounts.keys()]);
  const alpha0 = vocab.size * 0.5;
  const results = [];
  for (const w of vocab) {
    if (ngram === 1 && stop.has(w)) continue;
    const hd = hDocs.get(w) || 0;
    const ad = aDocs.get(w) || 0;
    if (hd + ad < (ngram === 1 ? 18 : 10)) continue;
    const yi = aCounts.get(w) || 0;
    const yj = hCounts.get(w) || 0;
    const alphaW = 0.5;
    const delta =
      Math.log((yi + alphaW) / (aTotal + alpha0 - yi - alphaW)) -
      Math.log((yj + alphaW) / (hTotal + alpha0 - yj - alphaW));
    const sigma2 = 1 / (yi + alphaW) + 1 / (yj + alphaW);
    const z = delta / Math.sqrt(sigma2);
    results.push({
      term: w,
      z: Number(z.toFixed(2)),
      aiDocs: ad,
      humanDocs: hd,
      aiRatePer10k: Number(((yi / Math.max(aTotal, 1)) * 10000).toFixed(2)),
      humanRatePer10k: Number(((yj / Math.max(hTotal, 1)) * 10000).toFixed(2)),
    });
  }
  results.sort((a, b) => b.z - a.z);
  return {
    topAi: results.slice(0, 45),
    topHuman: results.slice(-45).reverse(),
  };
}

function sigmoid(x) {
  if (x >= 0) {
    const z = Math.exp(-x);
    return 1 / (1 + z);
  }
  const z = Math.exp(x);
  return z / (1 + z);
}

function fitLogistic(X, y, l2 = 1.5, lr = 0.08, epochs = 600) {
  const n = X.length;
  const d = X[0].length;
  const means = new Array(d).fill(0);
  const stds = new Array(d).fill(0);
  for (let j = 0; j < d; j++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += X[i][j];
    means[j] = s / n;
    let v = 0;
    for (let i = 0; i < n; i++) v += (X[i][j] - means[j]) ** 2;
    stds[j] = Math.sqrt(v / n) || 1;
  }
  const Xs = X.map((row) => row.map((v, j) => Math.max(-4, Math.min(4, (v - means[j]) / stds[j]))));
  const w = new Array(d).fill(0);
  let b = 0;

  for (let ep = 0; ep < epochs; ep++) {
    const gw = new Array(d).fill(0);
    let gb = 0;
    for (let i = 0; i < n; i++) {
      let z = b;
      for (let j = 0; j < d; j++) z += w[j] * Xs[i][j];
      const p = sigmoid(z);
      const err = p - y[i];
      gb += err;
      for (let j = 0; j < d; j++) gw[j] += err * Xs[i][j];
    }
    const step = lr / (1 + ep * 0.002);
    b -= step * (gb / n);
    for (let j = 0; j < d; j++) {
      w[j] -= step * (gw[j] / n + (l2 / n) * w[j]);
    }
  }
  return { means, stds, weights: w, bias: b };
}

function predictLogistic(model, vec) {
  let z = model.bias;
  for (let j = 0; j < vec.length; j++) {
    const s = Math.max(-4, Math.min(4, (vec[j] - model.means[j]) / model.stds[j]));
    z += model.weights[j] * s;
  }
  return sigmoid(z);
}

function computeAuc(probs, labels) {
  const pairs = probs.map((p, i) => ({ p, y: labels[i] })).sort((a, b) => b.p - a.p);
  let pos = 0;
  let neg = 0;
  for (const { y } of pairs) y === 1 ? pos++ : neg++;
  if (!pos || !neg) return 0.5;
  let tp = 0;
  let fp = 0;
  let prevTp = 0;
  let prevFp = 0;
  let auc = 0;
  for (const { y } of pairs) {
    if (y === 1) tp++;
    else fp++;
    auc += (fp - prevFp) * ((tp + prevTp) / 2);
    prevTp = tp;
    prevFp = fp;
  }
  return auc / (pos * neg);
}

function deterministicShuffle(arr, seed = 42) {
  const a = [...arr];
  let s = seed;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function evaluate5Fold(humanVecs, aiVecs) {
  const m = Math.min(humanVecs.length, aiVecs.length);
  const h = deterministicShuffle(humanVecs, 101).slice(0, m);
  const a = deterministicShuffle(aiVecs, 202).slice(0, m);
  const all = [
    ...h.map((vec) => ({ vec, y: 0 })),
    ...a.map((vec) => ({ vec, y: 1 })),
  ];
  const K = 5;
  const hFolds = h.map((vec, i) => ({ vec, y: 0, fold: i % K }));
  const aFolds = a.map((vec, i) => ({ vec, y: 1, fold: i % K }));
  const folded = [...hFolds, ...aFolds];

  const oofProbs = [];
  const oofLabels = [];
  for (let k = 0; k < K; k++) {
    const train = folded.filter((x) => x.fold !== k);
    const val = folded.filter((x) => x.fold === k);
    const model = fitLogistic(train.map((x) => x.vec), train.map((x) => x.y), 2.5);
    for (const v of val) {
      oofProbs.push(predictLogistic(model, v.vec));
      oofLabels.push(v.y);
    }
  }
  let correct = 0;
  let tp = 0;
  let tn = 0;
  let fp = 0;
  let fn = 0;
  for (let i = 0; i < oofProbs.length; i++) {
    const pred = oofProbs[i] >= 0.5 ? 1 : 0;
    if (pred === oofLabels[i]) correct++;
    if (pred === 1 && oofLabels[i] === 1) tp++;
    if (pred === 0 && oofLabels[i] === 0) tn++;
    if (pred === 1 && oofLabels[i] === 0) fp++;
    if (pred === 0 && oofLabels[i] === 1) fn++;
  }
  const fullModel = fitLogistic(all.map((x) => x.vec), all.map((x) => x.y), 2.5);
  return {
    balancedPerClass: m,
    accuracyPct: Number(((correct / oofProbs.length) * 100).toFixed(1)),
    auc: Number(computeAuc(oofProbs, oofLabels).toFixed(3)),
    humanRecallPct: Number(((tn / (tn + fp)) * 100).toFixed(1)),
    aiRecallPct: Number(((tp / (tp + fn)) * 100).toFixed(1)),
    model: {
      means: fullModel.means.map((v) => Number(v.toFixed(4))),
      stds: fullModel.stds.map((v) => Number(v.toFixed(4))),
      weights: fullModel.weights.map((v) => Number(v.toFixed(4))),
      bias: Number(fullModel.bias.toFixed(4)),
    },
  };
}

function cohensD(hStats, aStats) {
  const out = {};
  for (const name of FEATURE_NAMES) {
    const pooled = Math.sqrt((hStats[name].std ** 2 + aStats[name].std ** 2) / 2) || 1e-6;
    out[name] = Number(((aStats[name].mean - hStats[name].mean) / pooled).toFixed(3));
  }
  return out;
}

async function fetchJsonStream(url, maxLines = 1800) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status} for ${url}`);
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  const items = [];
  try {
    while (items.length < maxLines) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line) continue;
        try {
          items.push(JSON.parse(line));
          if (items.length >= maxLines) break;
        } catch {
          // skip malformed line
        }
      }
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return items;
}

async function fetchDirectJsonArray(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return await r.json();
}

async function main() {
  console.error('Fetching Turkish datasets...');
  const [trTumReal, trNewsPre2022, trTheses, trArticles, trTumNeural, trGpt4Raw, trGpt4oRaw] = await Promise.all([
    fetchRows({
      dataset: 'tum-nlp/neural-news-benchmark',
      where: `"language"='tr' AND "label"='real'`,
      target: 240,
      maxPages: 5,
      extract: (r) => r.body,
      minWords: 60,
    }),
    fetchRows({
      dataset: 'batubayk/TR-News',
      split: 'test',
      where: `"source"='haberturk' OR "source"='cumhuriyet'`,
      target: 220,
      maxPages: 6,
      extract: (r) => {
        if (!r.content) return null;
        if (['Fiskos', 'Magazin', 'Spor'].includes(r.topic)) return null;
        return r.content;
      },
      minWords: 70,
    }),
    fetchRows({
      dataset: 'filiz-yalcin/turkish-thesis-abstracts',
      where: `"id">0`,
      target: 180,
      maxPages: 4,
      extract: (r) => r.abstract,
      minWords: 60,
    }),
    fetchRows({
      dataset: 'beyzanurbektas/turkish-article-abstracts-dataset-bb',
      where: `"Title_TR"!=''`,
      target: 150,
      maxPages: 4,
      extract: (r) => r.Abstract_TR,
      minWords: 60,
    }),
    fetchRows({
      dataset: 'tum-nlp/neural-news-benchmark',
      where: `"language"='tr' AND "label"='neural'`,
      target: 240,
      maxPages: 5,
      extract: (r) => r.body,
      minWords: 55,
    }),
    fetchDirectJsonArray('https://huggingface.co/datasets/CausalLM/GPT-4-Self-Instruct-Turkish/resolve/main/GPT-4-Self-Instruct-Turkish.json').catch((e) => {
      console.error('WARN CausalLM:', e.message);
      return [];
    }),
    fetchJsonStream('https://huggingface.co/datasets/Quardo/Turkish-Alpaca-GPT-4O-V2/resolve/main/train.jsonl', 2200).catch((e) => {
      console.error('WARN Quardo:', e.message);
      return [];
    }),
  ]);

  const trGpt4 = [];
  for (const row of Array.isArray(trGpt4Raw) ? trGpt4Raw : []) {
    const c = cleanProse(row?.output);
    if (isCleanProse(c, 55, 3)) {
      trGpt4.push(c);
      if (trGpt4.length >= 260) break;
    }
  }
  const trGpt4o = [];
  for (const row of Array.isArray(trGpt4oRaw) ? trGpt4oRaw : []) {
    const c = cleanProse(row?.output);
    if (isCleanProse(c, 55, 3)) {
      trGpt4o.push(c);
      if (trGpt4o.length >= 260) break;
    }
  }

  console.error('TR fetched:', {
    trTumReal: trTumReal.length,
    trNewsPre2022: trNewsPre2022.length,
    trTheses: trTheses.length,
    trArticles: trArticles.length,
    trTumNeural: trTumNeural.length,
    trGpt4: trGpt4.length,
    trGpt4o: trGpt4o.length,
  });

  console.error('Fetching English datasets...');
  const [
    enRaidHumanAbs, enRaidHumanNews, enRaidHumanBooks,
    enRaidGpt4Abs, enRaidChatgptAbs, enRaidLlamaAbs,
    enRaidGpt4News, enRaidMistralNews, enRaidGpt4Books,
    enDmitvaHuman, enDmitvaAi,
  ] = await Promise.all([
    fetchRows({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='abstracts' AND "attack"='none' AND "model"='human'`, target: 160, maxPages: 4, extract: (r) => r.generation }),
    fetchRows({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='news' AND "attack"='none' AND "model"='human'`, target: 100, maxPages: 4, extract: (r) => r.generation }),
    fetchRows({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='books' AND "attack"='none' AND "model"='human'`, target: 80, maxPages: 4, extract: (r) => r.generation }),
    fetchRows({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='abstracts' AND "attack"='none' AND "model"='gpt4'`, target: 70, maxPages: 3, extract: (r) => r.generation }),
    fetchRows({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='abstracts' AND "attack"='none' AND "model"='chatgpt'`, target: 50, maxPages: 3, extract: (r) => r.generation }),
    fetchRows({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='abstracts' AND "attack"='none' AND "model"='llama-chat'`, target: 40, maxPages: 3, extract: (r) => r.generation }),
    fetchRows({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='news' AND "attack"='none' AND "model"='gpt4'`, target: 60, maxPages: 3, extract: (r) => r.generation }),
    fetchRows({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='news' AND "attack"='none' AND "model"='mistral-chat'`, target: 40, maxPages: 3, extract: (r) => r.generation }),
    fetchRows({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='books' AND "attack"='none' AND "model"='gpt4'`, target: 80, maxPages: 3, extract: (r) => r.generation }),
    fetchRows({ dataset: 'dmitva/human_ai_generated_text', where: `"id"!=''`, target: 220, maxPages: 4, extract: (r) => r.human_text }),
    fetchRows({ dataset: 'dmitva/human_ai_generated_text', where: `"id"!=''`, target: 220, maxPages: 4, extract: (r) => r.ai_text }),
  ]);

  console.error('EN fetched:', {
    enRaidHumanAbs: enRaidHumanAbs.length,
    enRaidHumanNews: enRaidHumanNews.length,
    enRaidHumanBooks: enRaidHumanBooks.length,
    enRaidAiAbs: enRaidGpt4Abs.length + enRaidChatgptAbs.length + enRaidLlamaAbs.length,
    enRaidAiNews: enRaidGpt4News.length + enRaidMistralNews.length,
    enRaidAiBooks: enRaidGpt4Books.length,
    enDmitvaHuman: enDmitvaHuman.length,
    enDmitvaAi: enDmitvaAi.length,
  });

  const trHumanTexts = [...trTumReal, ...trNewsPre2022, ...trTheses, ...trArticles];
  const trAiTexts = [...trTumNeural, ...trGpt4, ...trGpt4o];
  const enHumanTexts = [...enRaidHumanAbs, ...enRaidHumanNews, ...enRaidHumanBooks, ...enDmitvaHuman];
  const enAiTexts = [...enRaidGpt4Abs, ...enRaidChatgptAbs, ...enRaidLlamaAbs, ...enRaidGpt4News, ...enRaidMistralNews, ...enRaidGpt4Books, ...enDmitvaAi];

  const feat = (texts, lang) => texts.map((t) => extractFeatures(t, lang).vec);

  const trHVecs = feat(trHumanTexts, 'tr');
  const trAVecs = feat(trAiTexts, 'tr');
  const enHVecs = feat(enHumanTexts, 'en');
  const enAVecs = feat(enAiTexts, 'en');

  const trHStats = summarizeVectors(trHVecs);
  const trAStats = summarizeVectors(trAVecs);
  const enHStats = summarizeVectors(enHVecs);
  const enAStats = summarizeVectors(enAVecs);

  const trModernAiVecs = feat([...trGpt4, ...trGpt4o], 'tr');
  const trPre2022HumanVecs = feat([...trTumReal, ...trNewsPre2022], 'tr');
  const trAcademicHumanVecs = feat([...trTheses, ...trArticles], 'tr');

  const trEvalAll = evaluate5Fold(trHVecs, trAVecs);
  const trEvalModern = trModernAiVecs.length >= 20 ? evaluate5Fold(trHVecs, trModernAiVecs) : null;
  const enEvalAll = evaluate5Fold(enHVecs, enAVecs);

  // Sanity-check on the app's 3 AI-style sample presets + a real short human Turkish & English snippet
  const presetTr1 = `Günümüz dünyasında hızlı teknolojik gelişmeler eğitim süreçlerinde önemli bir rol oynamaktadır. Bu bağlamda, yapay zekâ destekli öğrenme sistemlerinin yükseköğretim kurumlarına entegrasyonu büyük önem taşımaktadır. Yapılan araştırmalar, kişiselleştirilmiş öğrenme ortamlarının öğrenci başarısını etkili bir şekilde artırdığını göstermektedir. Bununla birlikte, algoritmik değerlendirme araçlarının akademik dürüstlük açısından bakıldığında çeşitli riskler barındırdığı da gözlemlenmektedir. Öte yandan, öğretim üyelerinin dijital okuryazarlık düzeyleri bu dönüşümün sürdürülebilir bir şekilde gerçekleşmesinde hayati bir öneme sahiptir. Sonuç olarak, eğitim politikalarının teknolojik yeniliklerle uyumlu hâle getirilmesi gerekmektedir.`;
  const presetTrClean = `Hızlı teknolojik gelişmeler eğitim süreçlerini değiştirir. Bu durum yükseköğretimde yeni araçların denenmesine yol açar. Kişiselleştirilmiş sistemler öğrenci başarısını yükseltir. Algoritmik değerlendirme araçları ise akademik dürüstlük bakımından riskler barındırır. Öğretim üyelerinin dijital becerileri bu süreçte belirleyicidir. Eğitim politikalarının yeniliklere göre güncellenmesi gerekir.`;
  const presetEn1 = `In today's fast-paced global economy, supply chain resilience plays a crucial role in sustaining industrial competitiveness. Furthermore, digital twin technologies have emerged as a transformative paradigm shift that facilitates real-time risk visibility across multifaceted logistics networks. It is worth noting that firms leveraging predictive analytics demonstrate robust recovery capabilities during unforeseen disruptions. Moreover, cross-functional collaboration underscores the paramount importance of transparent data governance. In conclusion, adopting a holistic and comprehensive framework is a testament to long-term operational adaptability.`;

  const report = {
    generatedAt: new Date().toISOString().slice(0, 10),
    featureNames: FEATURE_NAMES,
    turkish: {
      counts: {
        humanTotal: trHumanTexts.length,
        aiTotal: trAiTexts.length,
        breakdown: {
          'tum-nlp/neural-news-benchmark (real, tr)': trTumReal.length,
          'batubayk/TR-News (pre-2022, tr)': trNewsPre2022.length,
          'filiz-yalcin/turkish-thesis-abstracts': trTheses.length,
          'beyzanurbektas/turkish-article-abstracts-dataset-bb': trArticles.length,
          'tum-nlp/neural-news-benchmark (neural, tr)': trTumNeural.length,
          'CausalLM/GPT-4-Self-Instruct-Turkish': trGpt4.length,
          'Quardo/Turkish-Alpaca-GPT-4O-V2': trGpt4o.length,
        },
      },
      humanStats: trHStats,
      aiStats: trAStats,
      subgroups: {
        humanPre2022News: summarizeVectors(trPre2022HumanVecs),
        humanAcademic: summarizeVectors(trAcademicHumanVecs),
        aiGpt4And4o: summarizeVectors(trModernAiVecs),
      },
      cohensD: cohensD(trHStats, trAStats),
      evalAll: trEvalAll,
      evalVsModernGpt4: trEvalModern,
      logOddsUnigrams: computeLogOdds(trHumanTexts, [...trGpt4, ...trGpt4o], 'tr', 1),
      logOddsBigrams: computeLogOdds(trHumanTexts, [...trGpt4, ...trGpt4o], 'tr', 2),
      presetChecks: {
        presetTr1AllProb: Number(predictLogistic(trEvalAll.model, extractFeatures(presetTr1, 'tr').vec).toFixed(3)),
        presetTrCleanAllProb: Number(predictLogistic(trEvalAll.model, extractFeatures(presetTrClean, 'tr').vec).toFixed(3)),
        presetTr1ModernProb: Number(predictLogistic(trEvalModern.model, extractFeatures(presetTr1, 'tr').vec).toFixed(3)),
        presetTrCleanModernProb: Number(predictLogistic(trEvalModern.model, extractFeatures(presetTrClean, 'tr').vec).toFixed(3)),
      },
    },
    english: {
      counts: {
        humanTotal: enHumanTexts.length,
        aiTotal: enAiTexts.length,
        breakdown: {
          'liamdugan/raid (human abstracts)': enRaidHumanAbs.length,
          'liamdugan/raid (human news)': enRaidHumanNews.length,
          'liamdugan/raid (human books)': enRaidHumanBooks.length,
          'dmitva/human_ai_generated_text (human)': enDmitvaHuman.length,
          'liamdugan/raid (ai abstracts: gpt4/chatgpt/llama)': enRaidGpt4Abs.length + enRaidChatgptAbs.length + enRaidLlamaAbs.length,
          'liamdugan/raid (ai news: gpt4/mistral)': enRaidGpt4News.length + enRaidMistralNews.length,
          'liamdugan/raid (ai books: gpt4)': enRaidGpt4Books.length,
          'dmitva/human_ai_generated_text (ai)': enDmitvaAi.length,
        },
      },
      humanStats: enHStats,
      aiStats: enAStats,
      subgroups: {
        humanAbstracts: summarizeVectors(feat(enRaidHumanAbs, 'en')),
        aiAbstracts: summarizeVectors(feat([...enRaidGpt4Abs, ...enRaidChatgptAbs, ...enRaidLlamaAbs], 'en')),
      },
      cohensD: cohensD(enHStats, enAStats),
      evalAll: enEvalAll,
      logOddsUnigrams: computeLogOdds(enHumanTexts, enAiTexts, 'en', 1),
      logOddsBigrams: computeLogOdds(enHumanTexts, enAiTexts, 'en', 2),
      presetChecks: {
        presetEn1Prob: Number(predictLogistic(enEvalAll.model, extractFeatures(presetEn1, 'en').vec).toFixed(3)),
      },
    },
  };

  process.stdout.write(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
