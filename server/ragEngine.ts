import fs from 'fs';
import path from 'path';
import {
  EMPIRICAL_PROFILES,
  type LogisticModelWeights,
  getTriggeredStyleRules,
  scoreLogisticProbability,
} from '../src/shared/corpusProfiles.ts';
import {
  extractStylometricFeatures,
  tokenizeWords,
} from '../src/shared/stylometryFeatures.ts';
import type {
  RagAuditSnapshot,
  RagRetrievedExample,
  RagTriggeredRule,
  WritingRegister,
} from '../src/shared/types.ts';
import { embedTextWithGemini } from './geminiClient.ts';

interface RawIndexEntry {
  id: string;
  lang: 'tr' | 'en';
  label: 'human' | 'ai';
  register: WritingRegister;
  dataset: string;
  model: string;
  snippet: string;
  traits: string[];
  logProb: number;
  vec: number[];
  emb: string;
}

interface RawIndexFile {
  version: number;
  generatedAt: string;
  embeddingModel: string;
  embeddingDim: number;
  quantScale: number;
  models: {
    tr: LogisticModelWeights;
    trModern?: LogisticModelWeights;
    en: LogisticModelWeights;
  };
  counts: {
    total: number;
    embedded?: number;
    trHuman: number;
    trAi: number;
    enHuman: number;
    enAi: number;
  };
  idf: {
    tr: Record<string, number>;
    en: Record<string, number>;
  };
  entries: RawIndexEntry[];
}

interface LoadedEntry extends RawIndexEntry {
  embVec: Float32Array | null;
  tfidf: Map<string, number>;
  tfidfNorm: number;
}

interface LoadedIndex {
  meta: Omit<RawIndexFile, 'entries' | 'idf'>;
  idf: RawIndexFile['idf'];
  byLang: {
    tr: LoadedEntry[];
    en: LoadedEntry[];
  };
  all: LoadedEntry[];
}

let cachedIndex: LoadedIndex | null = null;
let loadAttempted = false;

function dequantizeBase64(b64: string, scale: number): Float32Array | null {
  if (!b64 || b64.length < 40) return null;
  try {
    const buf = Buffer.from(b64, 'base64');
    const out = new Float32Array(buf.length);
    let norm = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = buf.readInt8(i) / scale;
      out[i] = v;
      norm += v * v;
    }
    norm = Math.sqrt(norm) || 1;
    for (let i = 0; i < out.length; i++) out[i] /= norm;
    return out;
  } catch {
    return null;
  }
}

function buildTfidf(
  text: string,
  lang: 'tr' | 'en',
  idf: Record<string, number>
): { map: Map<string, number>; norm: number } {
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  const toks = tokenizeWords(text)
    .map((w) => w.toLocaleLowerCase(locale).replace(/[^\p{L}]/gu, ''))
    .filter((w) => w.length >= 3);
  const tf = new Map<string, number>();
  for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
  const map = new Map<string, number>();
  let sq = 0;
  for (const [t, c] of tf.entries()) {
    const w = idf[t];
    if (!w) continue;
    const val = (1 + Math.log(c)) * w;
    map.set(t, val);
    sq += val * val;
  }
  return { map, norm: Math.sqrt(sq) || 1 };
}

function cosineTfidf(a: Map<string, number>, aNorm: number, b: Map<string, number>, bNorm: number): number {
  if (a.size === 0 || b.size === 0) return 0;
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [k, v] of small.entries()) {
    const bv = big.get(k);
    if (bv !== undefined) dot += v * bv;
  }
  return dot / (aNorm * bNorm);
}

function dotFloat32(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  let s = 0;
  for (let i = 0; i < len; i++) s += a[i] * b[i];
  return s;
}

function cosineWeightedStyle(a: number[], b: number[], model: LogisticModelWeights): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let j = 0; j < a.length; j++) {
    const imp = Math.abs(model.weights[j] ?? 0) + 0.15;
    const std = model.stds[j] || 1;
    const mean = model.means[j] || 0;
    const sa = Math.max(-4, Math.min(4, (a[j] - mean) / std)) * imp;
    const sb = Math.max(-4, Math.min(4, (b[j] - mean) / std)) * imp;
    dot += sa * sb;
    na += sa * sa;
    nb += sb * sb;
  }
  return dot / (Math.sqrt(na * nb) || 1);
}

export function loadStyleRagIndex(): LoadedIndex | null {
  if (loadAttempted) return cachedIndex;
  loadAttempted = true;
  const candidates = [
    path.resolve(process.cwd(), 'server/data/style-rag-index.json'),
    path.resolve(process.cwd(), 'dist/server/data/style-rag-index.json'),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) {
    console.warn('Style-RAG index not found. Run `npx tsx scripts/build-style-rag.ts` to generate it.');
    return null;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as RawIndexFile;
    const scale = raw.quantScale || 380;
    const all: LoadedEntry[] = raw.entries.map((e) => {
      const idfMap = e.lang === 'tr' ? raw.idf.tr : raw.idf.en;
      const { map, norm } = buildTfidf(e.snippet, e.lang, idfMap);
      return {
        ...e,
        embVec: dequantizeBase64(e.emb, scale),
        tfidf: map,
        tfidfNorm: norm,
      };
    });
    cachedIndex = {
      meta: {
        version: raw.version,
        generatedAt: raw.generatedAt,
        embeddingModel: raw.embeddingModel,
        embeddingDim: raw.embeddingDim,
        quantScale: scale,
        models: raw.models,
        counts: raw.counts,
      },
      idf: raw.idf,
      byLang: {
        tr: all.filter((e) => e.lang === 'tr'),
        en: all.filter((e) => e.lang === 'en'),
      },
      all,
    };
    return cachedIndex;
  } catch (err) {
    console.error('Failed to load Style-RAG index:', err);
    return null;
  }
}

export interface RagQueryResult {
  embeddingModel: string;
  indexSize: number;
  languagePoolSize: number;
  audit: RagAuditSnapshot;
  humanExemplars: RagRetrievedExample[];
  aiAntiPatterns: RagRetrievedExample[];
  triggeredRules: RagTriggeredRule[];
  usedPersonalVoice: boolean;
}

function pickDiverse<T extends { entry: LoadedEntry; score: number }>(
  ranked: T[],
  count: number,
  maxPerDataset = 2
): T[] {
  const out: T[] = [];
  const dsCounts = new Map<string, number>();
  for (const item of ranked) {
    const key = `${item.entry.dataset}:${item.entry.model}`;
    const c = dsCounts.get(key) ?? 0;
    if (c >= maxPerDataset) continue;
    out.push(item);
    dsCounts.set(key, c + 1);
    if (out.length >= count) break;
  }
  if (out.length < count) {
    for (const item of ranked) {
      if (!out.includes(item)) {
        out.push(item);
        if (out.length >= count) break;
      }
    }
  }
  return out;
}

export async function queryStyleRag(params: {
  text: string;
  lang: 'tr' | 'en';
  register: WritingRegister;
  userVoiceSample?: string;
  includeEmbedding?: boolean;
  k?: number;
  numExamples?: number;
}): Promise<RagQueryResult | null> {
  const idx = loadStyleRagIndex();
  if (!idx) return null;

  const {
    text,
    lang,
    register,
    userVoiceSample,
    includeEmbedding = true,
    k = 15,
    numExamples = 3,
  } = params;

  const pool = idx.byLang[lang];
  if (pool.length === 0) return null;

  const features = extractStylometricFeatures(text, lang);
  const prof = EMPIRICAL_PROFILES[lang];
  const model = lang === 'tr' ? idx.meta.models.tr : idx.meta.models.en;

  let logProb = scoreLogisticProbability(model, features.vector);
  if (lang === 'tr' && idx.meta.models.trModern) {
    const modProb = scoreLogisticProbability(idx.meta.models.trModern, features.vector);
    logProb = 0.45 * logProb + 0.55 * modProb;
  }
  const logisticAiPct = Math.round(logProb * 100);

  const embeddedPoolCount = pool.filter((e) => e.embVec !== null).length;
  const queryEmb =
    includeEmbedding && embeddedPoolCount >= 20
      ? await embedTextWithGemini(text, idx.meta.embeddingDim)
      : null;
  const embeddingUsed = queryEmb !== null;

  const idfMap = lang === 'tr' ? idx.idf.tr : idx.idf.en;
  const qTfidf = buildTfidf(text, lang, idfMap);

  const scored = pool.map((entry) => {
    const styleSim = cosineWeightedStyle(features.vector, entry.vec, model);
    const lexSim = cosineTfidf(qTfidf.map, qTfidf.norm, entry.tfidf, entry.tfidfNorm);
    const semSim =
      embeddingUsed && entry.embVec ? dotFloat32(queryEmb, entry.embVec) : lexSim;
    const hasEmb = embeddingUsed && entry.embVec !== null;
    // Hybrid classification similarity: 55% neural embedding + 45% weighted stylometry (or 30% TF-IDF + 70% stylometry when offline)
    const hybridSim = hasEmb ? 0.55 * semSim + 0.45 * styleSim : 0.30 * lexSim + 0.70 * styleSim;
    return { entry, styleSim, semSim, lexSim, hybridSim, hasEmb };
  });

  // k-NN softmax-weighted audit
  const byHybrid = [...scored].sort((a, b) => b.hybridSim - a.hybridSim);
  const effectiveK = Math.min(k, byHybrid.length);
  const neighbors = byHybrid.slice(0, effectiveK);
  let aiWeight = 0;
  let totalWeight = 0;
  let aiNeighborCount = 0;
  for (const n of neighbors) {
    const w = Math.exp(n.hybridSim * 6);
    totalWeight += w;
    if (n.entry.label === 'ai') {
      aiWeight += w;
      aiNeighborCount++;
    }
  }
  const knnAiPct = Math.round((aiWeight / (totalWeight || 1)) * 100);
  const humanNeighborCount = effectiveK - aiNeighborCount;

  // Honest hybrid blend (55% k-NN neighborhood + 45% 2,260-doc logistic regression)
  let rawHybrid = 0.55 * knnAiPct + 0.45 * logisticAiPct;
  if (features.wordCount < 30) {
    rawHybrid = 0.6 * rawHybrid + 0.4 * 45;
  }
  const hybridAiPct = Math.max(5, Math.min(97, Math.round(rawHybrid)));

  // Retrieve top AI anti-patterns most similar to the user's draft (prefer modern LLM models slightly)
  const aiRanked = scored
    .filter((s) => s.entry.label === 'ai')
    .map((s) => {
      const modernBonus = /gpt-4|gpt4|chatgpt|mistral|llama-chat/i.test(s.entry.model) ? 0.08 : 0;
      const regBonus = s.entry.register === register ? 0.06 : 0;
      return { ...s, score: s.hybridSim + modernBonus + regBonus };
    })
    .sort((a, b) => b.score - a.score);
  const aiPicked = pickDiverse(aiRanked, numExamples, 1);

  // Retrieve top Human cadence exemplars: match register + domain proximity + authentic low-AI stylometry!
  const humanRanked = scored
    .filter((s) => s.entry.label === 'human')
    .map((s) => {
      const regBonus =
        s.entry.register === register
          ? 0.28
          : (register === 'academic' && s.entry.register === 'technical') ||
              (register === 'technical' && s.entry.register === 'academic')
            ? 0.14
            : 0;
      const authenticity = 1 - s.entry.logProb;
      const burstBonus = s.entry.vec[2] >= 0.34 ? 0.08 : 0; // sentenceLengthCV
      return {
        ...s,
        score: regBonus + 0.42 * s.semSim + 0.35 * authenticity + burstBonus,
      };
    })
    .sort((a, b) => b.score - a.score);

  const humanExemplars: RagRetrievedExample[] = [];
  let usedPersonalVoice = false;
  const trimmedVoice = userVoiceSample?.trim() || '';
  if (trimmedVoice.length >= 120) {
    const vf = extractStylometricFeatures(trimmedVoice, lang);
    if (vf.wordCount >= 25) {
      usedPersonalVoice = true;
      humanExemplars.push({
        id: 'personal-voice-sample',
        label: 'human',
        register: 'personal',
        dataset: 'Personal Voice Sample',
        model: 'you',
        snippet: trimmedVoice.slice(0, 700),
        traits: [
          `avg ${vf.map.avgSentenceLength.toFixed(1)} w/sent`,
          `CV ${vf.map.sentenceLengthCV.toFixed(2)}`,
          `${vf.map.commaPer100.toFixed(1)} commas/100w`,
        ],
        similarityPct: 100,
        isPersonalVoice: true,
      });
    }
  }

  const corpusHumanNeeded = Math.max(1, numExamples - humanExemplars.length);
  const humanPicked = pickDiverse(humanRanked, corpusHumanNeeded, 2);
  for (const h of humanPicked) {
    humanExemplars.push({
      id: h.entry.id,
      label: 'human',
      register: h.entry.register,
      dataset: h.entry.dataset,
      model: h.entry.model,
      snippet: h.entry.snippet,
      traits: h.entry.traits,
      similarityPct: Math.max(1, Math.min(99, Math.round(((h.semSim + 1) / 2) * 100))),
    });
  }

  const aiAntiPatterns: RagRetrievedExample[] = aiPicked.map((a) => ({
    id: a.entry.id,
    label: 'ai',
    register: a.entry.register,
    dataset: a.entry.dataset,
    model: a.entry.model,
    snippet: a.entry.snippet,
    traits: a.entry.traits,
    similarityPct: Math.max(1, Math.min(99, Math.round(((a.hybridSim + 1) / 2) * 100))),
  }));

  const triggeredRules = getTriggeredStyleRules(lang, features.map, register);

  return {
    embeddingModel: idx.meta.embeddingModel,
    indexSize: idx.all.length,
    languagePoolSize: pool.length,
    audit: {
      knnAiPct,
      logisticAiPct,
      hybridAiPct,
      k: effectiveK,
      aiNeighborCount,
      humanNeighborCount,
      embeddingUsed,
    },
    humanExemplars,
    aiAntiPatterns,
    triggeredRules,
    usedPersonalVoice,
  };
}

export function getRagIndexStats() {
  const idx = loadStyleRagIndex();
  if (!idx) return null;
  const embedded = idx.all.filter((e) => e.embVec !== null).length;
  return {
    version: idx.meta.version,
    generatedAt: idx.meta.generatedAt,
    embeddingModel: idx.meta.embeddingModel,
    embeddingDim: idx.meta.embeddingDim,
    counts: {
      ...idx.meta.counts,
      embedded,
    },
    benchmarks: {
      tr: {
        logisticAccuracyPct: EMPIRICAL_PROFILES.tr.logisticAccuracyPct,
        logisticAuc: EMPIRICAL_PROFILES.tr.logisticAuc,
        logisticModernAccuracyPct: EMPIRICAL_PROFILES.tr.logisticModernAccuracyPct,
        logisticModernAuc: EMPIRICAL_PROFILES.tr.logisticModernAuc,
        embeddingKnnAccuracyPct: EMPIRICAL_PROFILES.tr.embeddingKnnAccuracyPct,
        hybridRagAccuracyPct: EMPIRICAL_PROFILES.tr.hybridRagAccuracyPct,
        hybridRagAuc: EMPIRICAL_PROFILES.tr.hybridRagAuc,
      },
      en: {
        logisticAccuracyPct: EMPIRICAL_PROFILES.en.logisticAccuracyPct,
        logisticAuc: EMPIRICAL_PROFILES.en.logisticAuc,
        embeddingKnnAccuracyPct: EMPIRICAL_PROFILES.en.embeddingKnnAccuracyPct,
        hybridRagAccuracyPct: EMPIRICAL_PROFILES.en.hybridRagAccuracyPct,
        hybridRagAuc: EMPIRICAL_PROFILES.en.hybridRagAuc,
      },
    },
  };
}

export function searchRagCorpus(params: {
  lang?: 'tr' | 'en' | 'all';
  label?: 'human' | 'ai' | 'all';
  query?: string;
  limit?: number;
}) {
  const idx = loadStyleRagIndex();
  if (!idx) return { total: 0, items: [] };
  const lang = params.lang || 'all';
  const label = params.label || 'all';
  const q = (params.query || '').trim().toLocaleLowerCase(lang === 'tr' ? 'tr-TR' : 'en-US');
  const limit = Math.max(1, Math.min(30, params.limit || 8));

  let items = idx.all;
  if (lang === 'tr' || lang === 'en') items = items.filter((e) => e.lang === lang);
  if (label === 'human' || label === 'ai') items = items.filter((e) => e.label === label);
  if (q) {
    items = items.filter(
      (e) =>
        e.snippet.toLocaleLowerCase(e.lang === 'tr' ? 'tr-TR' : 'en-US').includes(q) ||
        e.dataset.toLowerCase().includes(q) ||
        e.model.toLowerCase().includes(q) ||
        e.traits.some((t) => t.toLowerCase().includes(q))
    );
  }
  return {
    total: items.length,
    items: items.slice(0, limit).map((e) => ({
      id: e.id,
      lang: e.lang,
      label: e.label,
      register: e.register,
      dataset: e.dataset,
      model: e.model,
      snippet: e.snippet,
      traits: e.traits,
      hasEmbedding: e.embVec !== null,
      avgSentenceLength: Number(e.vec[0].toFixed(1)),
      sentenceLengthCV: Number(e.vec[2].toFixed(2)),
    })),
  };
}
