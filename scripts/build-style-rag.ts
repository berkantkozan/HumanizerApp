#!/usr/bin/env npx tsx
/**
 * Kalem Studio — Style-RAG Index & Empirical Corpus Builder
 *
 * Fetches real labeled Turkish and English human-written and AI-generated texts
 * from open Hugging Face datasets, extracts 20 domain-agnostic stylometric
 * features, computes Monroe et al. (2008) log-odds lexical markers, generates
 * 256-dim `gemini-embedding-2` vectors (quantized Int8 base64), trains L2
 * logistic regression + evaluates hybrid RAG k-NN classification, and writes:
 *   - server/data/style-rag-index.json
 *   - /tmp/rag_build_summary.json (printed to stdout for verification)
 *
 * Usage:
 *   npx tsx scripts/build-style-rag.ts
 */

import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import {
  FEATURE_NAMES,
  type FeatureName,
  extractStylometricFeatures,
  splitSentencesFast,
  tokenizeWords,
} from '../src/shared/stylometryFeatures.ts';

const HF_BASE = 'https://datasets-server.huggingface.co';
const EMBEDDING_MODEL = 'gemini-embedding-2';
const EMBEDDING_DIM = 256;
const INDEX_PER_QUADRANT = 90; // 90 * 4 = 360 curated passages (100% embedded with gemini-embedding-2), while logistic/stats train on all ~2,260 docs

type Register = 'academic' | 'editorial' | 'technical' | 'conversational';

interface RawDoc {
  id: string;
  lang: 'tr' | 'en';
  label: 'human' | 'ai';
  register: Register;
  dataset: string;
  model: string;
  text: string;
  vec: number[];
  map: Record<FeatureName, number>;
  wordCount: number;
  sentenceCount: number;
}

interface LogisticModel {
  means: number[];
  stds: number[];
  weights: number[];
  bias: number;
}

function cleanProse(raw: unknown): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/^#{1,6}\s+.*$/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isCleanProse(text: string, minWords = 55, minSents = 3, maxWords = 700): boolean {
  if (!text) return false;
  if (/```|http:\/\/|https:\/\/|\|\s*---/.test(text)) return false;
  if (/(?:^|\s)\d+[.)]\s+\S+.*\d+[.)]\s+\S+/.test(text)) return false;
  const words = tokenizeWords(text);
  if (words.length < minWords || words.length > maxWords) return false;
  const sents = splitSentencesFast(text);
  if (sents.length < minSents) return false;
  const alpha = (text.match(/\p{L}/gu) || []).length;
  if (alpha / Math.max(text.length, 1) < 0.68) return false;
  return true;
}

function trimSnippet(text: string, minChars = 240, maxChars = 460): string {
  const sents = splitSentencesFast(text);
  let out = '';
  for (const s of sents) {
    const next = out ? `${out} ${s}` : s;
    if (next.length > maxChars && out.length >= minChars) break;
    out = next;
    if (out.length >= 360) break;
  }
  if (!out) out = text.slice(0, maxChars).trim();
  if (out.length > maxChars + 40) {
    out = out.slice(0, maxChars).replace(/\s+\S*$/, '').trim() + '…';
  }
  return out;
}

function classifyAcademicRegister(text: string, lang: 'tr' | 'en'): Register {
  if (lang === 'tr') {
    return /\b(algoritma|yazılım|sensör|mühendislik|enerji|mimari|devre|sistem|veri seti|sinir ağı|optimizasyon|sinyal|motor|batarya|sıcaklık|malzeme)\b/i.test(
      text
    )
      ? 'technical'
      : 'academic';
  }
  return /\b(algorithm|neural|benchmark|architecture|latency|dataset|sensor|optimization|parameter|hardware|protocol|circuit|compiler|robot|network|transformer)\b/i.test(
    text
  )
    ? 'technical'
    : 'academic';
}

function buildTraits(doc: RawDoc): string[] {
  const m = doc.map;
  const traits: string[] = [];
  if (doc.label === 'ai') {
    if (m.sentenceLengthCV < 0.28) traits.push(`flat rhythm (CV ${m.sentenceLengthCV.toFixed(2)})`);
    else if (m.sentenceLengthCV < 0.34) traits.push(`even cadence (CV ${m.sentenceLengthCV.toFixed(2)})`);
    if (doc.lang === 'tr' && m.makMekEndingPct >= 25)
      traits.push(`-maktadır/-mektedir endings (${Math.round(m.makMekEndingPct)}%)`);
    if (doc.lang === 'tr' && m.commaPer100 >= 7.5)
      traits.push(`heavy comma padding (${m.commaPer100.toFixed(1)}/100w)`);
    if (doc.lang === 'en' && m.longWordPct >= 32)
      traits.push(`dense Latinate/long words (${Math.round(m.longWordPct)}%)`);
    if (m.structuralTellPer100 >= 1.2)
      traits.push(`formulaic connectors/syntax (${m.structuralTellPer100.toFixed(1)}/100w)`);
    if (m.aiLexiconPer100 >= 0.8)
      traits.push(`elevated AI lexicon (${m.aiLexiconPer100.toFixed(1)}/100w)`);
    if (m.shortSentencePct === 0) traits.push('no short punchy sentences');
    if (m.uniqueOpenerPct < 72) traits.push(`repetitive sentence openers (${Math.round(m.uniqueOpenerPct)}%)`);
    if (traits.length === 0) traits.push(`synthetic cadence (avg ${m.avgSentenceLength.toFixed(1)} w/sent)`);
  } else {
    if (m.sentenceLengthCV >= 0.4) traits.push(`strong burstiness (CV ${m.sentenceLengthCV.toFixed(2)})`);
    else if (m.sentenceLengthStdDev >= 7.0) traits.push(`varied length (σ ${m.sentenceLengthStdDev.toFixed(1)})`);
    if (m.shortSentencePct >= 15 && m.longSentencePct >= 25)
      traits.push('short-to-long sentence pivots');
    else if (m.longSentencePct >= 35) traits.push('organic nested clauses');
    if (m.parenPer100 >= 0.4) traits.push('natural parenthetical asides');
    if (m.semiColonColonPer100 >= 0.25) traits.push('varied punctuation (;/:)');
    if (m.commaPer100 <= 5.5) traits.push(`light comma pace (${m.commaPer100.toFixed(1)}/100w)`);
    if (m.humanAnchorPer100 >= 1.8) traits.push('grounded human discourse phrasing');
    if (m.structuralTellPer100 <= 0.4) traits.push('minimal stock connectors');
    if (traits.length === 0) traits.push(`authentic prose (avg ${m.avgSentenceLength.toFixed(1)} w/sent)`);
  }
  return traits.slice(0, 3);
}

async function fetchJson(url: string, retries = 3): Promise<any> {
  for (let i = 0; i < retries; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (r.ok) return await r.json();
      if ((r.status === 429 || r.status >= 500) && i < retries - 1) {
        await new Promise((res) => setTimeout(res, 600 * (i + 1)));
        continue;
      }
      throw new Error(`HTTP ${r.status}`);
    } catch (err) {
      if (i === retries - 1) throw err;
      await new Promise((res) => setTimeout(res, 400 * (i + 1)));
    }
  }
  throw new Error('Failed after retries');
}

async function fetchFiltered(opts: {
  dataset: string;
  config?: string;
  split?: string;
  where: string;
  target: number;
  maxPages?: number;
  extract: (row: any) => { text: string; model?: string; register?: Register } | null;
  minWords?: number;
}): Promise<Array<{ text: string; model?: string; register?: Register }>> {
  const { dataset, config = 'default', split = 'train', where, target, maxPages = 5, extract, minWords = 55 } = opts;
  const out: Array<{ text: string; model?: string; register?: Register }> = [];
  for (let p = 0; p < maxPages && out.length < target; p++) {
    const offset = p * 100;
    const url = `${HF_BASE}/filter?dataset=${encodeURIComponent(dataset)}&config=${encodeURIComponent(config)}&split=${encodeURIComponent(split)}&where=${encodeURIComponent(where)}&offset=${offset}&length=100`;
    let data;
    try {
      data = await fetchJson(url);
    } catch (err: any) {
      console.error(`WARN ${dataset} p=${p}: ${err.message}`);
      break;
    }
    const rows = data?.rows || [];
    if (!rows.length) break;
    for (const item of rows) {
      const ex = extract(item.row);
      if (!ex) continue;
      const cleaned = cleanProse(ex.text);
      if (isCleanProse(cleaned, minWords, 3)) {
        out.push({ ...ex, text: cleaned });
        if (out.length >= target) break;
      }
    }
    if (rows.length < 100) break;
  }
  return out;
}

async function fetchJsonStream(url: string, maxLines = 2400): Promise<any[]> {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  const items: any[] = [];
  try {
    while (items.length < maxLines) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line) continue;
        try {
          items.push(JSON.parse(line));
          if (items.length >= maxLines) break;
        } catch {
          // ignore
        }
      }
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return items;
}

function deterministicShuffle<T>(arr: T[], seed = 42): T[] {
  const a = [...arr];
  let s = seed >>> 0;
  for (let i = a.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function sigmoid(x: number): number {
  if (x >= 0) {
    const z = Math.exp(-x);
    return 1 / (1 + z);
  }
  const z = Math.exp(x);
  return z / (1 + z);
}

function fitLogistic(X: number[][], y: number[], l2 = 3.0, lr = 0.08, epochs = 650): LogisticModel {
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
  const weights = new Array(d).fill(0);
  let bias = 0;
  for (let ep = 0; ep < epochs; ep++) {
    const gw = new Array(d).fill(0);
    let gb = 0;
    for (let i = 0; i < n; i++) {
      let z = bias;
      for (let j = 0; j < d; j++) z += weights[j] * Xs[i][j];
      const err = sigmoid(z) - y[i];
      gb += err;
      for (let j = 0; j < d; j++) gw[j] += err * Xs[i][j];
    }
    const step = lr / (1 + ep * 0.002);
    bias -= step * (gb / n);
    for (let j = 0; j < d; j++) {
      weights[j] -= step * (gw[j] / n + (l2 / n) * weights[j]);
    }
  }
  return { means, stds, weights, bias };
}

function predictLogistic(m: LogisticModel, vec: number[]): number {
  let z = m.bias;
  for (let j = 0; j < vec.length; j++) {
    const s = Math.max(-4, Math.min(4, (vec[j] - m.means[j]) / m.stds[j]));
    z += m.weights[j] * s;
  }
  return sigmoid(z);
}

function computeAuc(probs: number[], labels: number[]): number {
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

function evaluateLogistic5Fold(humanVecs: number[][], aiVecs: number[][]) {
  const m = Math.min(humanVecs.length, aiVecs.length);
  const h = deterministicShuffle(humanVecs, 101).slice(0, m);
  const a = deterministicShuffle(aiVecs, 202).slice(0, m);
  const folded = [
    ...h.map((vec, i) => ({ vec, y: 0, fold: i % 5 })),
    ...a.map((vec, i) => ({ vec, y: 1, fold: i % 5 })),
  ];
  const probs: number[] = [];
  const labels: number[] = [];
  for (let k = 0; k < 5; k++) {
    const tr = folded.filter((x) => x.fold !== k);
    const va = folded.filter((x) => x.fold === k);
    const model = fitLogistic(tr.map((x) => x.vec), tr.map((x) => x.y));
    for (const v of va) {
      probs.push(predictLogistic(model, v.vec));
      labels.push(v.y);
    }
  }
  let correct = 0;
  for (let i = 0; i < probs.length; i++) if ((probs[i] >= 0.5 ? 1 : 0) === labels[i]) correct++;
  const full = fitLogistic(folded.map((x) => x.vec), folded.map((x) => x.y));
  return {
    balancedPerClass: m,
    accuracyPct: Number(((correct / probs.length) * 100).toFixed(1)),
    auc: Number(computeAuc(probs, labels).toFixed(3)),
    model: {
      means: full.means.map((v) => Number(v.toFixed(4))),
      stds: full.stds.map((v) => Number(v.toFixed(4))),
      weights: full.weights.map((v) => Number(v.toFixed(4))),
      bias: Number(full.bias.toFixed(4)),
    },
  };
}

function summarize(docs: RawDoc[]) {
  const stats: Record<string, { mean: number; std: number; median: number }> = {};
  for (let j = 0; j < FEATURE_NAMES.length; j++) {
    const col = docs.map((d) => d.vec[j]).sort((a, b) => a - b);
    const mean = col.reduce((a, b) => a + b, 0) / Math.max(col.length, 1);
    const std = Math.sqrt(col.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(col.length, 1));
    const median = col[Math.floor(col.length / 2)] || 0;
    stats[FEATURE_NAMES[j]] = {
      mean: Number(mean.toFixed(2)),
      std: Number(std.toFixed(2)),
      median: Number(median.toFixed(2)),
    };
  }
  return stats;
}

function l2Normalize(arr: number[]): number[] {
  let norm = 0;
  for (const v of arr) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  return arr.map((v) => v / norm);
}

function quantizeInt8Base64(normVec: number[]): string {
  // For 256-dim L2-normalized vectors, values almost always lie in [-0.28, 0.28].
  // Scale by 380 and clamp to [-127, 127] for sharp quantization fidelity.
  const buf = Buffer.allocUnsafe(normVec.length);
  for (let i = 0; i < normVec.length; i++) {
    const q = Math.max(-127, Math.min(127, Math.round(normVec[i] * 380)));
    buf.writeInt8(q, i);
  }
  return buf.toString('base64');
}

function dequantizeBase64(b64: string): Float32Array {
  const buf = Buffer.from(b64, 'base64');
  const out = new Float32Array(buf.length);
  let norm = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = buf.readInt8(i) / 380;
    out[i] = v;
    norm += v * v;
  }
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < out.length; i++) out[i] /= norm;
  return out;
}

function dotFloat32(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function cosineStdStyle(a: number[], b: number[], model: LogisticModel): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let j = 0; j < a.length; j++) {
    const imp = Math.abs(model.weights[j]) + 0.15;
    const sa = Math.max(-4, Math.min(4, (a[j] - model.means[j]) / model.stds[j])) * imp;
    const sb = Math.max(-4, Math.min(4, (b[j] - model.means[j]) / model.stds[j])) * imp;
    dot += sa * sb;
    na += sa * sa;
    nb += sb * sb;
  }
  return dot / (Math.sqrt(na * nb) || 1);
}

function evaluateRagLoo(
  docs: Array<{ label: 'human' | 'ai'; vec: number[]; embF: Float32Array; logProb: number }>,
  model: LogisticModel,
  k = 15
) {
  let embCorrect = 0;
  let styleCorrect = 0;
  let hybCorrect = 0;
  const embProbs: number[] = [];
  const hybProbs: number[] = [];
  const labels: number[] = [];

  for (let i = 0; i < docs.length; i++) {
    const q = docs[i];
    const y = q.label === 'ai' ? 1 : 0;
    const scores: Array<{ y: number; es: number; ss: number; hs: number }> = [];
    for (let j = 0; j < docs.length; j++) {
      if (i === j) continue;
      const d = docs[j];
      const es = dotFloat32(q.embF, d.embF);
      const ss = cosineStdStyle(q.vec, d.vec, model);
      scores.push({ y: d.label === 'ai' ? 1 : 0, es, ss, hs: 0.55 * es + 0.45 * ss });
    }
    const vote = (key: 'es' | 'ss' | 'hs') => {
      scores.sort((a, b) => b[key] - a[key]);
      let num = 0;
      let den = 0;
      for (let t = 0; t < k; t++) {
        const w = Math.exp(scores[t][key] * 6);
        num += w * scores[t].y;
        den += w;
      }
      return num / (den || 1);
    };
    const pe = vote('es');
    const ps = vote('ss');
    const ph = 0.55 * vote('hs') + 0.45 * q.logProb;
    if ((pe >= 0.5 ? 1 : 0) === y) embCorrect++;
    if ((ps >= 0.5 ? 1 : 0) === y) styleCorrect++;
    if ((ph >= 0.5 ? 1 : 0) === y) hybCorrect++;
    embProbs.push(pe);
    hybProbs.push(ph);
    labels.push(y);
  }
  return {
    embeddingKnnAccuracyPct: Number(((embCorrect / docs.length) * 100).toFixed(1)),
    embeddingKnnAuc: Number(computeAuc(embProbs, labels).toFixed(3)),
    styleKnnAccuracyPct: Number(((styleCorrect / docs.length) * 100).toFixed(1)),
    hybridRagAccuracyPct: Number(((hybCorrect / docs.length) * 100).toFixed(1)),
    hybridRagAuc: Number(computeAuc(hybProbs, labels).toFixed(3)),
  };
}

function makeDoc(
  prefix: string,
  idx: number,
  lang: 'tr' | 'en',
  label: 'human' | 'ai',
  register: Register,
  dataset: string,
  model: string,
  text: string
): RawDoc {
  const f = extractStylometricFeatures(text, lang);
  return {
    id: `${prefix}-${idx}`,
    lang,
    label,
    register,
    dataset,
    model,
    text,
    vec: f.vector,
    map: f.map,
    wordCount: f.wordCount,
    sentenceCount: f.sentenceCount,
  };
}

async function embedMissing(
  ai: GoogleGenAI,
  ids: string[],
  texts: string[],
  existingMap: Map<string, string>,
  embedLimit: number,
  batchSize = 20
): Promise<{ newlyEmbedded: number; totalEmbedded: number }> {
  let newlyEmbedded = 0;
  const todo: number[] = [];
  for (let i = 0; i < ids.length; i++) {
    if (!existingMap.has(ids[i])) todo.push(i);
  }
  const targetTodo = embedLimit > 0 ? todo.slice(0, embedLimit) : todo;
  for (let i = 0; i < targetTodo.length; i += batchSize) {
    const idxs = targetTodo.slice(i, i + batchSize);
    let attempt = 0;
    while (attempt < 4) {
      attempt++;
      try {
        const res = await ai.models.embedContent({
          model: EMBEDDING_MODEL,
          contents: idxs.map((idx) => ({ role: 'user', parts: [{ text: texts[idx].slice(0, 1400) }] })),
          config: {
            outputDimensionality: EMBEDDING_DIM,
            taskType: 'SEMANTIC_SIMILARITY',
          },
        });
        const embs = res.embeddings || [];
        if (embs.length !== idxs.length) {
          throw new Error(`Expected ${idxs.length} embeddings, got ${embs.length}`);
        }
        for (let k = 0; k < idxs.length; k++) {
          const vals = embs[k].values || [];
          existingMap.set(ids[idxs[k]], quantizeInt8Base64(l2Normalize(vals)));
          newlyEmbedded++;
        }
        console.error(`Embedded ${existingMap.size}/${ids.length} (+${newlyEmbedded} this run)`);
        break;
      } catch (err: any) {
        const msg = err?.message || String(err);
        if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
          const match = msg.match(/retry in\s+([\d.]+)s/i);
          const waitSec = match ? Math.ceil(Number(match[1])) + 2 : 62;
          if (embedLimit > 0) {
            console.error(`Rate limit hit; stopping cleanly at ${existingMap.size}/${ids.length} (retry in ~${waitSec}s).`);
            return { newlyEmbedded, totalEmbedded: existingMap.size };
          }
          console.error(`Rate limit hit; waiting ${waitSec}s before resuming...`);
          await new Promise((r) => setTimeout(r, waitSec * 1000));
          continue;
        }
        console.error(`WARN embed batch ${i} attempt ${attempt}: ${msg}`);
        if (attempt === 4) throw err;
        await new Promise((r) => setTimeout(r, 1200 * attempt));
      }
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  return { newlyEmbedded, totalEmbedded: existingMap.size };
}

function buildCompactIdf(docs: Array<{ lang: 'tr' | 'en'; text: string }>, lang: 'tr' | 'en') {
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  const sub = docs.filter((d) => d.lang === lang);
  const df = new Map<string, number>();
  for (const d of sub) {
    const seen = new Set(
      tokenizeWords(d.text)
        .map((w) => w.toLocaleLowerCase(locale).replace(/[^\p{L}]/gu, ''))
        .filter((w) => w.length >= 3)
    );
    for (const w of seen) df.set(w, (df.get(w) || 0) + 1);
  }
  const N = Math.max(sub.length, 1);
  const out: Record<string, number> = {};
  for (const [w, c] of df.entries()) {
    if (c >= 2 && c < N * 0.75) {
      out[w] = Number((Math.log((N + 1) / (c + 1)) + 1).toFixed(3));
    }
  }
  return out;
}

function pickStratified<T extends RawDoc>(groups: Array<{ items: T[]; share: number }>, total: number, seed: number): T[] {
  const picked: T[] = [];
  const used = new Set<string>();
  for (const g of groups) {
    const want = Math.min(g.items.length, Math.round(total * g.share));
    const shuf = deterministicShuffle(g.items, seed);
    let added = 0;
    for (const item of shuf) {
      if (used.has(item.id)) continue;
      picked.push(item);
      used.add(item.id);
      added++;
      if (added >= want) break;
    }
  }
  if (picked.length < total) {
    const pool = deterministicShuffle(groups.flatMap((g) => g.items), seed + 7);
    for (const item of pool) {
      if (picked.length >= total) break;
      if (!used.has(item.id)) {
        picked.push(item);
        used.add(item.id);
      }
    }
  }
  return picked.slice(0, total);
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is required to build gemini-embedding-2 RAG vectors.');
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const outDir = path.resolve(process.cwd(), 'server/data');
  const indexPath = path.join(outDir, 'style-rag-index.json');
  const limitArgEarly = process.argv.find((a) => a.startsWith('--embed-limit='));
  const embedLimitEarly = limitArgEarly ? Number(limitArgEarly.split('=')[1]) : 0;

  if (process.argv.includes('--embed-only') && fs.existsSync(indexPath)) {
    const idx = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    const existing = new Map<string, string>();
    for (const e of idx.entries) {
      if (e.emb && e.emb.length > 50) existing.set(e.id, e.emb);
    }
    const ids = idx.entries.map((e: any) => e.id);
    const texts = idx.entries.map((e: any) => e.snippet);
    await embedMissing(ai, ids, texts, existing, embedLimitEarly, 20);
    for (const e of idx.entries) {
      e.emb = existing.get(e.id) || '';
    }
    idx.counts.embedded = existing.size;
    fs.writeFileSync(indexPath, JSON.stringify(idx), 'utf8');
    const trEv = idx.entries
      .filter((e: any) => e.lang === 'tr' && e.emb.length > 50)
      .map((e: any) => ({ label: e.label, vec: e.vec, embF: dequantizeBase64(e.emb), logProb: e.logProb }));
    const enEv = idx.entries
      .filter((e: any) => e.lang === 'en' && e.emb.length > 50)
      .map((e: any) => ({ label: e.label, vec: e.vec, embF: dequantizeBase64(e.emb), logProb: e.logProb }));
    const trHasBoth = trEv.some((e: any) => e.label === 'human') && trEv.some((e: any) => e.label === 'ai');
    const enHasBoth = enEv.some((e: any) => e.label === 'human') && enEv.some((e: any) => e.label === 'ai');
    console.log(
      JSON.stringify({
        embedded: `${existing.size}/${idx.entries.length}`,
        sizeKb: Math.round(fs.statSync(indexPath).size / 1024),
        trRagLoo: trHasBoth && trEv.length >= 60 ? evaluateRagLoo(trEv, idx.models.tr, 15) : null,
        enRagLoo: enHasBoth && enEv.length >= 60 ? evaluateRagLoo(enEv, idx.models.en, 15) : null,
      })
    );
    return;
  }

  console.error('1/4 Fetching Turkish datasets...');
  const [trTumRealR, trNewsR, trThesesR, trTumNeuralR, trGpt4Raw, trGpt4oRaw] = await Promise.all([
    fetchFiltered({
      dataset: 'tum-nlp/neural-news-benchmark',
      where: `"language"='tr' AND "label"='real'`,
      target: 240,
      maxPages: 5,
      extract: (r) => ({ text: r.body, model: 'human', register: 'editorial' }),
    }),
    fetchFiltered({
      dataset: 'batubayk/TR-News',
      split: 'test',
      where: `"source"='haberturk' OR "source"='cumhuriyet'`,
      target: 220,
      maxPages: 5,
      extract: (r) => {
        if (!r.content || ['Fiskos', 'Magazin', 'Spor'].includes(r.topic)) return null;
        return { text: r.content, model: 'human', register: 'editorial' };
      },
      minWords: 65,
    }),
    fetchFiltered({
      dataset: 'filiz-yalcin/turkish-thesis-abstracts',
      where: `"id">0`,
      target: 140,
      maxPages: 3,
      extract: (r) => ({ text: r.abstract, model: 'human' }),
    }),
    fetchFiltered({
      dataset: 'tum-nlp/neural-news-benchmark',
      where: `"language"='tr' AND "label"='neural'`,
      target: 240,
      maxPages: 5,
      extract: (r) => ({ text: r.body, model: r.model || 'neural-lm', register: 'editorial' }),
    }),
    fetch('https://huggingface.co/datasets/CausalLM/GPT-4-Self-Instruct-Turkish/resolve/main/GPT-4-Self-Instruct-Turkish.json', {
      signal: AbortSignal.timeout(25000),
    })
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []),
    fetchJsonStream('https://huggingface.co/datasets/Quardo/Turkish-Alpaca-GPT-4O-V2/resolve/main/train.jsonl', 2200).catch(
      () => []
    ),
  ]);

  const trGpt4Texts: string[] = [];
  for (const row of Array.isArray(trGpt4Raw) ? trGpt4Raw : []) {
    const c = cleanProse(row?.output);
    if (isCleanProse(c, 55, 3)) {
      trGpt4Texts.push(c);
      if (trGpt4Texts.length >= 250) break;
    }
  }
  const trGpt4oTexts: string[] = [];
  for (const row of Array.isArray(trGpt4oRaw) ? trGpt4oRaw : []) {
    const c = cleanProse(row?.output);
    if (isCleanProse(c, 55, 3)) {
      trGpt4oTexts.push(c);
      if (trGpt4oTexts.length >= 250) break;
    }
  }

  console.error('2/4 Fetching English datasets...');
  const [
    enRaidHAbs, enRaidHNews, enRaidHBooks, enTumRealR,
    enRaidG4Abs, enRaidCgAbs, enRaidLlAbs,
    enRaidG4News, enRaidMiNews, enRaidG4Books, enTumNeuralR,
  ] = await Promise.all([
    fetchFiltered({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='abstracts' AND "attack"='none' AND "model"='human'`, target: 160, maxPages: 4, extract: (r) => ({ text: r.generation, model: 'human' }) }),
    fetchFiltered({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='news' AND "attack"='none' AND "model"='human'`, target: 110, maxPages: 4, extract: (r) => ({ text: r.generation, model: 'human', register: 'editorial' }) }),
    fetchFiltered({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='books' AND "attack"='none' AND "model"='human'`, target: 90, maxPages: 4, extract: (r) => ({ text: r.generation, model: 'human', register: 'conversational' }) }),
    fetchFiltered({ dataset: 'tum-nlp/neural-news-benchmark', where: `"language"='en' AND "label"='real'`, target: 100, maxPages: 3, extract: (r) => ({ text: r.body, model: 'human', register: 'editorial' }) }),
    fetchFiltered({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='abstracts' AND "attack"='none' AND "model"='gpt4'`, target: 70, maxPages: 3, extract: (r) => ({ text: r.generation, model: 'gpt4' }) }),
    fetchFiltered({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='abstracts' AND "attack"='none' AND "model"='chatgpt'`, target: 50, maxPages: 3, extract: (r) => ({ text: r.generation, model: 'chatgpt' }) }),
    fetchFiltered({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='abstracts' AND "attack"='none' AND "model"='llama-chat'`, target: 40, maxPages: 3, extract: (r) => ({ text: r.generation, model: 'llama-chat' }) }),
    fetchFiltered({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='news' AND "attack"='none' AND "model"='gpt4'`, target: 65, maxPages: 3, extract: (r) => ({ text: r.generation, model: 'gpt4', register: 'editorial' }) }),
    fetchFiltered({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='news' AND "attack"='none' AND "model"='mistral-chat'`, target: 45, maxPages: 3, extract: (r) => ({ text: r.generation, model: 'mistral-chat', register: 'editorial' }) }),
    fetchFiltered({ dataset: 'liamdugan/raid', config: 'raid', where: `"domain"='books' AND "attack"='none' AND "model"='gpt4'`, target: 90, maxPages: 3, extract: (r) => ({ text: r.generation, model: 'gpt4', register: 'conversational' }) }),
    fetchFiltered({ dataset: 'tum-nlp/neural-news-benchmark', where: `"language"='en' AND "label"='neural'`, target: 100, maxPages: 3, extract: (r) => ({ text: r.body, model: r.model || 'neural-lm', register: 'editorial' }) }),
  ]);

  const trH_tum = trTumRealR.map((x, i) => makeDoc('trh-tum', i, 'tr', 'human', 'editorial', 'tum-nlp/neural-news-benchmark', 'human', x.text));
  const trH_news = trNewsR.map((x, i) => makeDoc('trh-news', i, 'tr', 'human', 'editorial', 'batubayk/TR-News', 'human', x.text));
  const trH_thesis = trThesesR.map((x, i) => makeDoc('trh-yok', i, 'tr', 'human', classifyAcademicRegister(x.text, 'tr'), 'filiz-yalcin/turkish-thesis-abstracts', 'human', x.text));
  const trA_tum = trTumNeuralR.map((x, i) => makeDoc('tra-tum', i, 'tr', 'ai', 'editorial', 'tum-nlp/neural-news-benchmark', x.model || 'neural-lm', x.text));
  const trA_g4 = trGpt4Texts.map((t, i) => makeDoc('tra-g4', i, 'tr', 'ai', classifyAcademicRegister(t, 'tr'), 'CausalLM/GPT-4-Self-Instruct-Turkish', 'gpt-4', t));
  const trA_g4o = trGpt4oTexts.map((t, i) => makeDoc('tra-g4o', i, 'tr', 'ai', 'editorial', 'Quardo/Turkish-Alpaca-GPT-4O-V2', 'gpt-4o', t));

  const enH_abs = enRaidHAbs.map((x, i) => makeDoc('enh-abs', i, 'en', 'human', classifyAcademicRegister(x.text, 'en'), 'liamdugan/raid', 'human', x.text));
  const enH_news = enRaidHNews.map((x, i) => makeDoc('enh-news', i, 'en', 'human', 'editorial', 'liamdugan/raid', 'human', x.text));
  const enH_books = enRaidHBooks.map((x, i) => makeDoc('enh-book', i, 'en', 'human', 'conversational', 'liamdugan/raid', 'human', x.text));
  const enH_tum = enTumRealR.map((x, i) => makeDoc('enh-tum', i, 'en', 'human', 'editorial', 'tum-nlp/neural-news-benchmark', 'human', x.text));

  const enA_abs = [...enRaidG4Abs, ...enRaidCgAbs, ...enRaidLlAbs].map((x, i) => makeDoc('ena-abs', i, 'en', 'ai', classifyAcademicRegister(x.text, 'en'), 'liamdugan/raid', x.model || 'llm', x.text));
  const enA_news = [...enRaidG4News, ...enRaidMiNews].map((x, i) => makeDoc('ena-news', i, 'en', 'ai', 'editorial', 'liamdugan/raid', x.model || 'llm', x.text));
  const enA_books = enRaidG4Books.map((x, i) => makeDoc('ena-book', i, 'en', 'ai', 'conversational', 'liamdugan/raid', x.model || 'gpt4', x.text));
  const enA_tum = enTumNeuralR.map((x, i) => makeDoc('ena-tum', i, 'en', 'ai', 'editorial', 'tum-nlp/neural-news-benchmark', x.model || 'neural-lm', x.text));

  const trHumanAll = [...trH_tum, ...trH_news, ...trH_thesis];
  const trAiAll = [...trA_tum, ...trA_g4, ...trA_g4o];
  const trAiModern = [...trA_g4, ...trA_g4o];
  const enHumanAll = [...enH_abs, ...enH_news, ...enH_books, ...enH_tum];
  const enAiAll = [...enA_abs, ...enA_news, ...enA_books, ...enA_tum];

  console.error(`3/4 Training logistic models on TR (${trHumanAll.length}H / ${trAiAll.length}A) & EN (${enHumanAll.length}H / ${enAiAll.length}A)...`);
  const trLogEval = evaluateLogistic5Fold(trHumanAll.map((d) => d.vec), trAiAll.map((d) => d.vec));
  const trLogModernEval = evaluateLogistic5Fold(trHumanAll.map((d) => d.vec), trAiModern.map((d) => d.vec));
  const enLogEval = evaluateLogistic5Fold(enHumanAll.map((d) => d.vec), enAiAll.map((d) => d.vec));

  // Select curated stratified RAG exemplars (560 total)
  // For TR, give higher share to academic theses & GPT-4/4o so the RAG excels at modern academic + editorial writing
  const trHumanIdx = pickStratified(
    [
      { items: trH_thesis, share: 0.36 },
      { items: trH_news, share: 0.34 },
      { items: trH_tum, share: 0.30 },
    ],
    INDEX_PER_QUADRANT,
    11
  );
  const trAiIdx = pickStratified(
    [
      { items: trA_g4, share: 0.40 },
      { items: trA_g4o, share: 0.35 },
      { items: trA_tum, share: 0.25 },
    ],
    INDEX_PER_QUADRANT,
    22
  );
  const enHumanIdx = pickStratified(
    [
      { items: enH_abs, share: 0.42 },
      { items: enH_news, share: 0.24 },
      { items: enH_books, share: 0.18 },
      { items: enH_tum, share: 0.16 },
    ],
    INDEX_PER_QUADRANT,
    33
  );
  const enAiIdx = pickStratified(
    [
      { items: enA_abs, share: 0.42 },
      { items: enA_news, share: 0.24 },
      { items: enA_books, share: 0.18 },
      { items: enA_tum, share: 0.16 },
    ],
    INDEX_PER_QUADRANT,
    44
  );

  const indexedAll = [...trHumanIdx, ...trAiIdx, ...enHumanIdx, ...enAiIdx];
  const snippets = indexedAll.map((d) => trimSnippet(d.text));

  const limitArg = process.argv.find((a) => a.startsWith('--embed-limit='));
  const embedLimit = limitArg ? Number(limitArg.split('=')[1]) : 0;
  const skipEmbed = process.argv.includes('--skip-embed');

  fs.mkdirSync(outDir, { recursive: true });
  const existingMap = new Map<string, string>();
  if (fs.existsSync(indexPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
      for (const e of prev.entries || []) {
        if (e.id && typeof e.emb === 'string' && e.emb.length > 50) {
          existingMap.set(e.id, e.emb);
        }
      }
      console.error(`Loaded ${existingMap.size} cached embeddings from existing index.`);
    } catch {
      // ignore corrupted previous file
    }
  }

  const ids = indexedAll.map((d) => d.id);
  if (!skipEmbed) {
    console.error(`4/4 Generating ${EMBEDDING_MODEL} (${EMBEDDING_DIM}-dim) embeddings (cached: ${existingMap.size}/${ids.length})...`);
    await embedMissing(ai, ids, snippets, existingMap, embedLimit, 20);
  }

  const entries = indexedAll.map((d, i) => {
    const model = d.lang === 'tr' ? trLogEval.model : enLogEval.model;
    const logProb = Number(predictLogistic(model, d.vec).toFixed(3));
    return {
      id: d.id,
      lang: d.lang,
      label: d.label,
      register: d.register,
      dataset: d.dataset,
      model: d.model,
      snippet: snippets[i],
      traits: buildTraits(d),
      logProb,
      vec: d.vec.map((v) => Number(v.toFixed(3))),
      emb: existingMap.get(d.id) || '',
    };
  });

  const trEntriesEval = entries
    .filter((e) => e.lang === 'tr' && e.emb.length > 50)
    .map((e) => ({ label: e.label, vec: e.vec, embF: dequantizeBase64(e.emb), logProb: e.logProb }));
  const enEntriesEval = entries
    .filter((e) => e.lang === 'en' && e.emb.length > 50)
    .map((e) => ({ label: e.label, vec: e.vec, embF: dequantizeBase64(e.emb), logProb: e.logProb }));

  const trHasBoth = trEntriesEval.some((e) => e.label === 'human') && trEntriesEval.some((e) => e.label === 'ai');
  const enHasBoth = enEntriesEval.some((e) => e.label === 'human') && enEntriesEval.some((e) => e.label === 'ai');

  const trRagEval = trHasBoth && trEntriesEval.length >= 40 ? evaluateRagLoo(trEntriesEval, trLogEval.model, 15) : null;
  const enRagEval = enHasBoth && enEntriesEval.length >= 40 ? evaluateRagLoo(enEntriesEval, enLogEval.model, 15) : null;

  const idf = {
    tr: buildCompactIdf(entries.map((e) => ({ lang: e.lang, text: e.snippet })), 'tr'),
    en: buildCompactIdf(entries.map((e) => ({ lang: e.lang, text: e.snippet })), 'en'),
  };

  const embeddedCount = entries.filter((e) => e.emb.length > 50).length;
  const indexPayload = {
    version: 1,
    generatedAt: new Date().toISOString().slice(0, 10),
    embeddingModel: EMBEDDING_MODEL,
    embeddingDim: EMBEDDING_DIM,
    quantScale: 380,
    featureNames: FEATURE_NAMES,
    models: {
      tr: trLogEval.model,
      trModern: trLogModernEval.model,
      en: enLogEval.model,
    },
    counts: {
      total: entries.length,
      embedded: embeddedCount,
      trHuman: trHumanIdx.length,
      trAi: trAiIdx.length,
      enHuman: enHumanIdx.length,
      enAi: enAiIdx.length,
    },
    idf,
    entries,
  };
  fs.writeFileSync(indexPath, JSON.stringify(indexPayload), 'utf8');
  const sizeKb = Math.round(fs.statSync(indexPath).size / 1024);
  console.error(`Saved ${indexPath} (${sizeKb} KB, ${entries.length} entries, ${embeddedCount} embedded).`);

  const summary = {
    generatedAt: indexPayload.generatedAt,
    indexSizeKb: sizeKb,
    indexCounts: indexPayload.counts,
    corpusCounts: {
      tr: {
        humanTotal: trHumanAll.length,
        aiTotal: trAiAll.length,
        tumReal: trH_tum.length,
        trNewsPre2022: trH_news.length,
        thesisAbstracts: trH_thesis.length,
        tumNeural: trA_tum.length,
        gpt4Tr: trA_g4.length,
        gpt4oTr: trA_g4o.length,
      },
      en: {
        humanTotal: enHumanAll.length,
        aiTotal: enAiAll.length,
        raidHumanAbs: enH_abs.length,
        raidHumanNews: enH_news.length,
        raidHumanBooks: enH_books.length,
        tumRealEn: enH_tum.length,
        raidAiAbs: enA_abs.length,
        raidAiNews: enA_news.length,
        raidAiBooks: enA_books.length,
        tumNeuralEn: enA_tum.length,
      },
    },
    benchmarks: {
      tr: {
        logisticAll: { ...trLogEval, model: undefined },
        logisticVsModern: { ...trLogModernEval, model: undefined },
        ragLoo: trRagEval,
        humanStats: summarize(trHumanAll),
        aiStats: summarize(trAiAll),
        humanAcademicStats: summarize(trH_thesis),
        aiModernStats: summarize(trAiModern),
        model: trLogEval.model,
        modelModern: trLogModernEval.model,
      },
      en: {
        logisticAll: { ...enLogEval, model: undefined },
        ragLoo: enRagEval,
        humanStats: summarize(enHumanAll),
        aiStats: summarize(enAiAll),
        humanAbstractStats: summarize(enH_abs),
        aiAbstractStats: summarize(enA_abs),
        model: enLogEval.model,
      },
    },
  };

  fs.writeFileSync('/tmp/rag_build_summary.json', JSON.stringify(summary, null, 2), 'utf8');
  console.log(JSON.stringify({
    indexSizeKb: sizeKb,
    indexCounts: indexPayload.counts,
    corpusCounts: summary.corpusCounts,
    trLogisticAll: summary.benchmarks.tr.logisticAll,
    trLogisticModern: summary.benchmarks.tr.logisticVsModern,
    trRagLoo: trRagEval,
    enLogisticAll: summary.benchmarks.en.logisticAll,
    enRagLoo: enRagEval,
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
