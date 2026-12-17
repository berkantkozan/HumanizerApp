import { EMPIRICAL_PROFILES } from '../src/shared/corpusProfiles.ts';
import {
  analyzeStylometry,
  buildDeterministicChangeNotes,
  detectTextLanguage,
  splitParagraphs,
} from '../src/shared/stylometry.ts';
import { extractStylometricFeatures, tokenizeWords } from '../src/shared/stylometryFeatures.ts';
import type {
  HumanizeLanguage,
  HumanizeResponse,
  RagContextSummary,
  RagRetrievedExample,
  RewriteDepth,
  StylometricMetrics,
  WritingRegister,
} from '../src/shared/types.ts';
import { createInteractionWithFallback } from './geminiClient.ts';
import { type RagQueryResult, queryStyleRag } from './ragEngine.ts';

export interface HumanizeInput {
  text: string;
  language?: HumanizeLanguage;
  register?: WritingRegister;
  depth?: RewriteDepth;
  preserveCitations?: boolean;
  userVoiceSample?: string;
}

const REGISTER_GUIDE: Record<'tr' | 'en', Record<WritingRegister, string>> = {
  tr: {
    academic:
      'Özgün, ölçülü Türkçe akademik üslup (lisansüstü tez ve hakemli makale düzeyi). Doğal yan tümceler, yalın alan terimleri ve doğrudan bulgu cümleleri kullan; abartılı övgüden ve çeviri kokan edilgen zincirlerden uzak dur.',
    editorial:
      'Canlı, düşündürücü Türkçe deneme veya nitelikli dergi yazısı üslubu. Net gözlemler, doğal vurgu kaymaları ve okurla doğrudan konuşan sade bir anlatım kur.',
    technical:
      'Doğrudan, süssüz ve terim tutarlılığı yüksek Türkçe teknik rapor/mühendislik üslubu. Ölçülebilir ilişkileri kısa ve uzun cümleleri doğal harmanlayarak aktar.',
    conversational:
      'Dilbilgisi düzgün ama doğal, akıcı ve günlük düşünme ritmine yakın Türkçe anlatım.',
  },
  en: {
    academic:
      'Grounded, peer-reviewed scholarly prose with measured claims, direct plain verbs, and natural domain precision. Never sound theatrical, promotional, or like a textbook summary.',
    editorial:
      'Crisp, observant voice of an experienced magazine essayist or journalist—varied pacing, concrete phrasing, and zero filler signposting.',
    technical:
      'Clear, practitioner-grade engineering prose with consistent terminology, concrete mechanics, and zero marketing adjectives.',
    conversational:
      'Relaxed, authentic human voice with natural sentence swings and plain, idiomatic wording.',
  },
};

function randomSeed(): number {
  return Math.floor(Math.random() * 2_000_000_000) + 1;
}

function cleanGeneratedProse(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  let text = raw.trim();
  // Strip accidental markdown fences
  text = text.replace(/^```(?:text|markdown|tr|en)?\s*/i, '').replace(/\s*```$/i, '').trim();
  // Strip accidental leading commentary label like "Here is the rewritten text:" or "Yeniden yazılmış metin:"
  text = text
    .replace(
      /^(?:here\s+is\s+(?:the\s+)?(?:rewritten|revised|repaired|updated)\s+(?:text|draft|version|paragraph)|rewritten\s+(?:text|paragraph)|revised\s+(?:text|paragraph)|output|yeniden\s+yazılmı[şs]\s+metin|düzenlenmi[şs]\s+metin|çıktı)\s*:\s*/i,
      ''
    )
    .trim();
  // Strip surrounding outer quotes if the entire output is wrapped in quotes
  if (
    (text.startsWith('"') && text.endsWith('"') && text.indexOf('"', 1) === text.length - 1) ||
    (text.startsWith('“') && text.endsWith('”') && text.indexOf('”', 1) === text.length - 1)
  ) {
    text = text.slice(1, -1).trim();
  }
  // Remove stray bold/heading markdown that shouldn't appear in plain manuscript prose
  text = text.replace(/^#{1,6}\s+/gm, '').replace(/\*\*([^*\n]+)\*\*/g, '$1');
  // Normalize excessive blank lines
  text = text.replace(/\n{3,}/g, '\n\n');

  // If LLM emitted more than 1 em-dash per ~180 words, softly convert excess spaced em-dashes to commas
  const wc = Math.max(tokenizeWords(text).length, 1);
  const emDashes = (text.match(/—/g) || []).length;
  if (emDashes > Math.max(1, Math.floor(wc / 180))) {
    let seen = 0;
    const limit = Math.max(0, Math.floor(wc / 220));
    text = text.replace(/\s*—\s*/g, () => {
      seen++;
      return seen <= limit ? ' — ' : ', ';
    });
  }

  return text.trim() || fallback;
}

function extractProtectedTokens(text: string): { citations: string[]; numbers: string[] } {
  const citations = Array.from(
    new Set([
      ...(text.match(/\([A-ZÇĞİÖŞÜ][^()]{2,40},\s*(?:19|20)\d{2}[a-z]?(?::\s*\d+[-–]?\d*)?\)/g) || []),
      ...(text.match(/\[\d{1,3}(?:\s*[-–,]\s*\d{1,3})*\]/g) || []),
    ])
  );
  const numbers = Array.from(
    new Set(text.match(/(?:%\s*\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s*%|\b(?:19|20)\d{2}\b|\b\d+[.,]\d+\b)/g) || [])
  );
  return { citations, numbers };
}

function extractProperNouns(text: string): Set<string> {
  // Capture capitalized words NOT at sentence/line start (likely proper nouns / acronyms)
  const out = new Set<string>();
  const matches =
    text.match(
      /(?<![.!?\n]\s)(?<!\n)(?<!^)(?<![\p{L}\p{N}])(?:[A-ZÇĞİÖŞÜ]{2,}|[A-ZÇĞİÖŞÜ][a-zçğıöşü]{3,})(?![\p{L}\p{N}])/gu
    ) || [];
  for (const m of matches) {
    out.add(m.toLowerCase());
  }
  return out;
}

function checkFidelityAndLeaks(
  sourceText: string,
  candidateText: string,
  exemplars: RagRetrievedExample[],
  preserveCitations: boolean
): { ok: boolean; issues: string[] } {
  const issues: string[] = [];
  const srcWc = tokenizeWords(sourceText).length;
  const outWc = tokenizeWords(candidateText).length;

  if (srcWc >= 35) {
    const ratio = outWc / srcWc;
    if (ratio < 0.62) {
      issues.push(`Too short (${outWc} words vs source ${srcWc} words); restore omitted details.`);
    } else if (ratio > 1.48) {
      issues.push(`Too long (${outWc} words vs source ${srcWc} words); remove added filler.`);
    }
  } else if (outWc < Math.max(4, Math.floor(srcWc * 0.55))) {
    issues.push(`Output dropped too much of the source sentence.`);
  }

  if (preserveCitations) {
    const { citations, numbers } = extractProtectedTokens(sourceText);
    const missingCites = citations.filter((c) => !candidateText.includes(c));
    if (missingCites.length > 0) {
      issues.push(`Restore missing citation(s): ${missingCites.slice(0, 4).join(', ')}`);
    }
    const missingNums = numbers.filter((n) => !candidateText.includes(n.replace(/\s+/g, '')));
    if (missingNums.length > 0 && missingNums.length <= 6) {
      // Allow loose whitespace/percent check
      const trulyMissing = missingNums.filter((n) => {
        const digits = n.replace(/[^\d.,]/g, '');
        return digits && !candidateText.includes(digits);
      });
      if (trulyMissing.length > 0) {
        issues.push(`Restore missing figure(s): ${trulyMissing.slice(0, 4).join(', ')}`);
      }
    }
  }

  // Check if any distinctive proper noun from retrieved corpus exemplars accidentally leaked in
  const srcLower = sourceText.toLowerCase();
  const outNouns = extractProperNouns(candidateText);
  const leaked: string[] = [];
  for (const ex of exemplars) {
    if (ex.isPersonalVoice) continue;
    const exNouns = extractProperNouns(ex.snippet);
    for (const noun of exNouns) {
      if (noun.length < 4) continue;
      if (outNouns.has(noun) && !srcLower.includes(noun) && !leaked.includes(noun)) {
        leaked.push(noun);
      }
    }
  }
  if (leaked.length > 0) {
    issues.push(`Remove leaked topic term(s) from style exemplars: ${leaked.slice(0, 4).join(', ')}`);
  }

  return { ok: issues.length === 0, issues };
}

function buildRagStyleBlock(rag: RagQueryResult | null, lang: 'tr' | 'en'): string {
  if (!rag) return '';
  const lines: string[] = [];

  lines.push(
    lang === 'tr'
      ? '=== RAG REFERANS ÖRNEKLERİ (YALNIZCA RİTİM VE SÖZDİZİMİ İÇİNDİR — ASLA OLGU/KONU/İSİM KOPYALAMA!) ==='
      : '=== RETRIEVED STYLE-RAG EXEMPLARS (STUDY CADENCE & SYNTAX ONLY — NEVER COPY ANY FACT, ENTITY, OR TOPIC!) ==='
  );

  lines.push(
    lang === 'tr'
      ? '\n[GERÇEK İNSAN YAZIM REFERANSLARI — BU RİTMİ VE DOĞALLIĞI ÖRNEK AL]:'
      : '\n[REAL HUMAN REFERENCE PASSAGES — MATCH THIS CADENCE & NATURALNESS]:'
  );
  rag.humanExemplars.forEach((ex, i) => {
    const tag = ex.isPersonalVoice
      ? lang === 'tr'
        ? 'KULLANICININ KENDİ YAZI ÖRNEĞİ (BİRİNCİL HEDEF)'
        : "USER'S OWN WRITING SAMPLE (PRIMARY VOICE TARGET)"
      : `${ex.dataset} · ${ex.register} · ${ex.traits.join(', ')}`;
    lines.push(`H${i + 1} (${tag}):\n"${ex.snippet}"`);
  });

  lines.push(
    lang === 'tr'
      ? '\n[GERÇEK YAPAY ZEKÂ ANTI-ÖRNEKLERİ — BU KALIP VE RİTİMDEN KESİNLİKLE KAÇIN]:'
      : '\n[REAL AI ANTI-PATTERNS NEAR YOUR DRAFT — AVOID THIS VOICE & CADENCE]:'
  );
  rag.aiAntiPatterns.slice(0, 2).forEach((ex, i) => {
    lines.push(`A${i + 1} (${ex.model} · ${ex.traits.join(', ')}):\n"${ex.snippet}"`);
  });

  if (rag.triggeredRules.length > 0) {
    lines.push(
      lang === 'tr'
        ? '\n[KORPUS FARKINA GÖRE TETİKLENEN DÜZELTME KURALLARI]:'
        : '\n[CORPUS-GAP RULES TRIGGERED BY THIS DRAFT]:'
    );
    for (const r of rag.triggeredRules) {
      lines.push(
        `- ${lang === 'tr' ? r.titleTr : r.titleEn} (${r.observed} → ${r.target}): ${
          lang === 'tr' ? r.guidanceTr : r.guidanceEn
        }`
      );
    }
  }

  return lines.join('\n');
}

function buildSynthesisSystemInstruction(params: {
  lang: 'tr' | 'en';
  register: WritingRegister;
  depth: RewriteDepth;
  preserveCitations: boolean;
  rag: RagQueryResult | null;
  paragraphCount: number;
  sourceWordCount: number;
}): string {
  const { lang, register, preserveCitations, rag, paragraphCount, sourceWordCount } = params;
  const prof = EMPIRICAL_PROFILES[lang];
  const isAcademic = register === 'academic' || register === 'technical';
  const target = isAcademic ? prof.academicHumanMeans : prof.humanMeans;

  const targetWordsLow = Math.max(12, Math.round(sourceWordCount * 0.85));
  const targetWordsHigh = Math.max(targetWordsLow + 15, Math.round(sourceWordCount * 1.15));
  const ragBlock = buildRagStyleBlock(rag, lang);

  if (lang === 'tr') {
    return [
      'Sen 1.340 gerçek Türkçe insan ve yapay zekâ metni üzerinden eğitilmiş Kalem Studio RAG üslup motorunun baş editörüsün.',
      `Hedef üslup: ${REGISTER_GUIDE.tr[register]}`,
      `Uzunluk ve paragraf hedefi: Yaklaşık ${targetWordsLow}–${targetWordsHigh} kelime, ${Math.max(1, paragraphCount)} paragraf (paragrafların uzunluğu doğal biçimde birbirinden farklı olabilir; hepsini aynı boyda yapma).`,
      preserveCitations
        ? 'OLGU SADAKATİ: Tüm metin içi atıfları (ör. (Yılmaz, 2023), [12]), sayıları, yüzdeleri, tarihleri ve özel adları eksiksiz ve aynen koru. Kaynakta olmayan hiçbir bilgi, örnek, parantez içi ek veya niteleyici ("güncel", "hızlı" gibi) EKLEME.'
        : 'OLGU SADAKATİ: Kaynaktaki tüm temel iddiaları ve sayıları koru; yeni olgu, örnek veya niteleyici uydurma.',
      'KESİN İZOLASYON: Aşağıdaki H1–H3 insan referansları ile A1–A2 yapay zekâ örnekleri YALNIZCA cümle ritmi, bağlaç seçimi ve sözdizimi içindir. Bu örneklerden tek bir kurum adı, kişi, sayı, konu veya olgu alma.',
      '',
      'AMPİRİK TÜRKÇE KORPUS HEDEFLERİ (2.260 belgeli kıyaslama):',
      `- Gerçek insan Türkçesi ortalama ${target.avgSentenceLength} kelime/cümle, CV ${target.sentenceLengthCV} (GPT-4/4o daha kısa ve tekdüze yazar: 14.8–16.8 kel., uzun cümle oranı yalnızca %20.8). Metnin yaklaşık %35–42'sini 20+ kelimelik doğal yan tümceli ("-dığı, -erek, -en") akıcı Türkçe cümlelerden, kalanını kısa (6–10 kel.) ve orta cümlelerden organik biçimde kur.`,
      `- Virgül yoğunluğunu ~${target.commaPer100}/100 kelime civarında tut (GPT-4/4o 8.1/100w ile aşırı virgül koyar). Tire (—) ve iki nokta (:) kullanımını sıfıra yakın tut.`,
      `- İki cümleyi art arda "-maktadır/-mektedir" ile BİTİRME. Geniş zaman (-r/-ar/-er), görülen geçmiş (-dı/-di), "-mıştır" (seyrek) ve doğrudan etken fiilleri karıştır.`,
      '- ASLA KULLANMA: "Günümüz dünyasında", "Hızla gelişen", "Dijital çağda", "Sonuç olarak", "Özetlemek gerekirse", "Bununla birlikte", "Öte yandan", "Ek olarak", "Dahası", "Bu bağlamda", "Bu doğrultuda", "Bu çerçevede", "Bu noktada", "Bu nedenle", "Bu durum", "Bu da", "Ancak bu", "Aynı zamanda", "Yanı sıra", "önemli bir rol oynamaktadır", "büyük önem taşımaktadır", "hayati/kritik bir öneme sahiptir", "kapsamlı/etkili/verimli/sürdürülebilir bir şekilde", "göz önünde bulundurulduğunda", "açısından bakıldığında", "tarafından ... edilmektedir", "derinlemesine", "yol haritası", "dönüm noktası", "çığır açıcı", "şüphesiz ki", "kuşkusuz ki", "gözler önüne serer", "ışık tutar", "olanak sağlar", "katkı sağlar", "zemin hazırlar", "beraberinde getirir", "ön plana çıkar", "sadece X değil, aynı zamanda Y".',
      '- "hem ... hem de" yapısını en fazla tüm metinde 0–1 kez kullan; mekanik üçlü sıfat listeleri ("hızlı, güvenilir ve sürdürülebilir") kurma.',
      '- Mekanik "6 kelime kısa → 25 kelime uzun → 6 kelime kısa" şablonu yapma; gerçek bir insan gibi iki uzun cümle peş peşe gelebilir, ardından kısa bir cümle akışı kesebilir.',
      '- Genel geçiş bağlaçları yerine doğrudan önceki kavrama gönderme yap ("söz konusu uygulama", "elde edilen bulgular", "oysa", "nitekim", "buna karşın", "daha önce").',
      '',
      ragBlock,
      '',
      'ÇIKTI BİÇİMİ: Yalnızca düz metin olarak yeniden yazılmış Türkçe paragrafları döndür. Başlık, açıklama, madde işareti, tırnak veya kod bloğu EKLEME.',
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    'You are the lead prose editor for Kalem Studio’s Style-RAG engine, trained on 920 domain-matched English human and multi-LLM documents.',
    `Target register: ${REGISTER_GUIDE.en[register]}`,
    `Length & layout: Roughly ${targetWordsLow}–${targetWordsHigh} words across ${Math.max(1, paragraphCount)} paragraph(s). Let paragraph lengths vary naturally rather than matching every paragraph to the same size.`,
    preserveCitations
      ? 'FACT FIDELITY: Keep every in-text citation (e.g., (Smith, 2023), [12]), number, percentage, date, and proper noun verbatim. Do NOT invent any claim, example, parenthetical illustration, qualifier (like "rapid" or "recent"), study, or statistic.'
      : 'FACT FIDELITY: Keep all core claims, numbers, and names accurate; do not invent facts, examples, or qualifiers.',
    'STRICT ISOLATION: The retrieved passages H1–H3 and A1–A2 below are strictly for cadence, pacing, and syntax. NEVER borrow any entity, topic, number, or fact from them.',
    '',
    'EMPIRICAL ENGLISH CORPUS TARGETS (RAID + TUM-NLP benchmark):',
    `- Human English averages CV ${target.sentenceLengthCV} (σ ~${target.sentenceLengthStdDev}, avg ${target.avgSentenceLength} words/sent) vs. AI abstracts at CV 0.24 (σ 5.61). Include at least 1–2 concise sentences (≤10 words) alongside longer 25–36 word multi-clause sentences—organically, NOT in a mechanical alternating short-long pattern.`,
    `- Keep vocabulary direct: AI inflates 8+ letter words (${prof.modernAiMeans.longWordPct}% in abstracts vs. ${prof.academicHumanMeans.longWordPct}% human) and over-rotates synonyms (MATTR ${prof.aiMeans.mattr40} vs. ${prof.humanMeans.mattr40}). Reuse plain core nouns naturally (e.g., keep "firms", "data", "risk", "teams") and unpack stiff noun stacks into plain verbs (e.g., "recover" instead of "demonstrate recovery capabilities"; "need" or "work together" instead of "necessitates collaboration"; "stay competitive" instead of "sustain competitiveness"; "adjust over time" instead of "operational adaptability").`,
    isAcademic
      ? `- Only use a parenthetical aside if it encloses a detail, acronym, or caveat already present in the source—never invent a new illustrative example inside parentheses.`
      : '- Keep punctuation understated and avoid stacking commas on every clause.',
    '- NEVER USE: "Moreover", "Furthermore", "Additionally", "In conclusion", "To summarize", "Consequently", "Nevertheless", "Nonetheless", "It is worth noting", "In today\'s fast-paced", "plays a crucial/vital/pivotal role", "delve", "tapestry", "testament", "underscore", "pivotal", "paramount", "multifaceted", "nuanced", "landscape", "paradigm", "foster", "leverage", "facilitate", "comprehensive", "seamless", "robust", "holistic", "transformative", "intricate", "showcase", "meticulous", "realm", "bolster", "interplay", "burgeoning", "elucidate", "streamline", "elevate", "spearhead", "catalyze", "navigate", "cornerstone", "myriad", "plethora", "harness", "augment", "encompass", "imperative", "indispensable", "invaluable", "in terms of", "ability to", "shed light on", "pave the way", "demonstrate", "utilize", "capabilities", "ensures", "unforeseen".',
    '- NEVER tack trailing participial glosses onto sentence ends (", highlighting...", ", ensuring...", ", fostering...", ", thereby demonstrating...").',
    '- AVOID "not just/only X, but (also) Y" negative parallelisms, repetitive rule-of-three lists ("A, B, and C"), and repeated "The / This / In / Our" sentence openings.',
    '- Use plain human connectors and phrasing where they fit ("because", "still", "though", "yet", "after", "before", "rather", "when", "since", "based on", "does not", "it is", "there is").',
    '',
    ragBlock,
    '',
    'OUTPUT FORMAT: Return ONLY the finished plain-text prose paragraphs. No preamble, no labels, no markdown headings, no bullets, no surrounding quotes.',
  ]
    .filter(Boolean)
    .join('\n');
}

async function distillToRawNotes(text: string, lang: 'tr' | 'en', preserveCitations: boolean): Promise<string> {
  const sys =
    lang === 'tr'
      ? [
          'Verilen metni paragraf sırasını koruyarak yalın, üslupsuz, kısa olgusal notlara dönüştür.',
          'TÜM bağlaçları ("Bununla birlikte", "Sonuç olarak", "Bu bağlamda"), dolgu sıfatları ("hayati", "kapsamlı", "etkili bir şekilde") ve klişe girişleri tamamen at. Şişkin ifadeleri yalın günlük Türkçe fiillere çevir.',
          preserveCitations
            ? 'Her bir iddiayı, sayıyı, yüzdeyi, tarihi, özel adı ve atıfı eksiksiz koru. Hiçbir yeni bilgi, örnek veya niteleyici ekleme.'
            : 'Her bir temel iddiayı ve sayıyı koru. Yeni bilgi veya örnek ekleme.',
          'Paragrafları [P1], [P2]... biçiminde ayır ve her paragrafın altına yalnızca sade kısa madde notları yaz.',
        ].join('\n')
      : [
          'Convert the text below into plain, unstyled, everyday factual bullet notes grouped by paragraph ([P1], [P2]...).',
          'Strip ALL transition words, framing phrases, filler adjectives, and syntactic templates. Rewrite inflated noun stacks into simple plain verbs inside the notes (while preserving exact meaning and technical terms).',
          preserveCitations
            ? 'Preserve EVERY distinct claim, number, percentage, date, proper noun, causal link, and citation verbatim. Add ZERO new facts, examples, or qualifiers.'
            : 'Preserve every core claim, number, and entity accurately. Add zero new facts, examples, or qualifiers.',
          'Return only the raw bullet notes—no commentary.',
        ].join('\n');

  const res = await createInteractionWithFallback({
    input: text,
    system_instruction: sys,
    preferFast: true, // Distilling into raw bullets is fast & deterministic on flash-lite, saving ~10s latency
  });
  return res.output_text?.trim() || text;
}

function mergeMetricsWithRag(
  base: StylometricMetrics,
  rag: RagQueryResult | null,
  lang: 'tr' | 'en'
): StylometricMetrics {
  if (!rag) return base;
  // Blend structural penalty lightly when extreme
  let penalty = 0;
  if (lang === 'tr' && base.makMekEndingPct >= 50) penalty += 10;
  else if (lang === 'tr' && base.makMekEndingPct >= 35) penalty += 5;
  if (base.sentenceCount >= 4 && base.sentenceLengthCV < 0.22) penalty += 8;
  const combined = Math.max(5, Math.min(97, Math.round(rag.audit.hybridAiPct + penalty)));
  return {
    ...base,
    estimatedAiSignalPct: combined,
  };
}

export async function humanizeDocument(input: HumanizeInput): Promise<HumanizeResponse> {
  const trimmed = input.text.trim();
  if (!trimmed) {
    throw new Error('Input text cannot be empty.');
  }

  const targetLang: 'tr' | 'en' =
    input.language && input.language !== 'auto' ? input.language : detectTextLanguage(trimmed);
  const register: WritingRegister = input.register ?? 'academic';
  const depth: RewriteDepth = input.depth ?? 'balanced';
  const preserveCitations = input.preserveCitations ?? true;
  const userVoiceSample = input.userVoiceSample?.trim() || undefined;

  const sourceParagraphs = splitParagraphs(trimmed);
  const sourceAudit = analyzeStylometry(trimmed, targetLang);

  // Stage 1: Hybrid RAG Retrieval & Diagnosis (gemini-embedding-2 + 20-dim stylometry)
  const sourceRag = await queryStyleRag({
    text: trimmed,
    lang: targetLang,
    register,
    userVoiceSample,
    includeEmbedding: true,
    k: 15,
    numExamples: 3,
  });

  const semanticDeAnchored = depth !== 'light' && sourceAudit.metrics.wordCount >= 28;
  let passesRun = 0;

  // Stage 2: Semantic De-Anchoring (break original AI phrasing skeleton by distilling to raw notes first)
  let draftingMaterial = trimmed;
  if (semanticDeAnchored) {
    try {
      const notes = await distillToRawNotes(trimmed, targetLang, preserveCitations);
      if (notes.length >= Math.min(40, trimmed.length * 0.35)) {
        draftingMaterial = notes;
      }
    } catch {
      // Fall back to direct source if distillation call fails transiently
    }
  }

  // Stage 3: RAG-Grounded Contrastive Synthesis (plain free-form prose, NO JSON schema masking!)
  const systemInstruction = buildSynthesisSystemInstruction({
    lang: targetLang,
    register,
    depth,
    preserveCitations,
    rag: sourceRag,
    paragraphCount: sourceParagraphs.length,
    sourceWordCount: sourceAudit.metrics.wordCount,
  });

  const draftPrompt = semanticDeAnchored
    ? targetLang === 'tr'
      ? `Aşağıdaki yalın olgusal notları kullanarak sıfırdan, akıcı ve tamamen özgün bir Türkçe metin yaz. [P1], [P2] etiketlerini metne koyma, yalnızca doğal paragraf boşlukları bırak. Tüm olguları ve sayıları eksiksiz aktar.\n\n${draftingMaterial}`
      : `Using ONLY the raw factual notes below, draft fresh, natural, publication-grade English prose from scratch. Do not include [P1]/[P2] tags—use normal paragraph breaks. Include every fact, number, and citation.\n\n${draftingMaterial}`
    : targetLang === 'tr'
      ? `Aşağıdaki metni anlamını ve tüm olgularını koruyarak hafifçe elden geçir; yalnızca yapay zekâ kalıplarını, tekdüze "-maktadır" eklerini ve fazla virgülleri temizle.\n\n${trimmed}`
      : `Lightly edit the text below while keeping its core meaning and structure, removing only formulaic AI transitions, excess stock words, and mechanical phrasing.\n\n${trimmed}`;

  passesRun++;
  const firstRes = await createInteractionWithFallback({
    input: draftPrompt,
    system_instruction: systemInstruction,
    thinking_level: depth === 'deep' ? 'medium' : 'low',
    seed: randomSeed(),
  });

  let bestText = cleanGeneratedProse(firstRes.output_text, trimmed);
  let bestAudit = analyzeStylometry(bestText, targetLang, trimmed);
  let bestRag = await queryStyleRag({
    text: bestText,
    lang: targetLang,
    register,
    userVoiceSample,
    includeEmbedding: true,
    k: 15,
    numExamples: 3,
  });
  let bestMetrics = mergeMetricsWithRag(bestAudit.metrics, bestRag, targetLang);
  const allExemplars = [
    ...(sourceRag?.humanExemplars || []),
    ...(sourceRag?.aiAntiPatterns || []),
  ];
  let bestFidelity = checkFidelityAndLeaks(trimmed, bestText, allExemplars, preserveCitations);

  // Stage 4: Live RAG Re-Audit & Targeted Repair Pass (triggers when fidelity fails, score elevated, or deep mode)
  const needsRepair =
    !bestFidelity.ok ||
    bestMetrics.estimatedAiSignalPct >= (depth === 'deep' ? 28 : 38) ||
    bestAudit.findings.filter((f) => f.severity === 'high').length >= 1 ||
    bestAudit.findings.length >= 3 ||
    (depth === 'deep' && bestRag && bestRag.audit.aiNeighborCount >= 5);

  if (needsRepair && depth !== 'light') {
    const outFeats = extractStylometricFeatures(bestText, targetLang).map;
    const repairChecklist: string[] = [];

    if (!bestFidelity.ok) {
      repairChecklist.push(...bestFidelity.issues);
    }
    const remHigh = bestAudit.findings
      .filter((f) => f.severity === 'high' || f.severity === 'medium')
      .slice(0, 10)
      .map((f) => `"${f.phrase}"`);
    if (remHigh.length > 0) {
      repairChecklist.push(
        targetLang === 'tr'
          ? `Şu kalan ifadeleri tamamen çıkar/değiştir: ${remHigh.join(', ')}`
          : `Completely replace these remaining flagged expressions: ${remHigh.join(', ')}`
      );
    }
    if (outFeats.sentenceLengthCV < 0.34) {
      repairChecklist.push(
        targetLang === 'tr'
          ? `Cümle uzunluk varyasyonu düşük (CV ${outFeats.sentenceLengthCV.toFixed(2)}). İki kısa cümleyi akıcı bir 24–30 kelimelik yan tümceli cümlede birleştir ve bir cümleyi 6–9 kelimeye kısalt.`
          : `Sentence-length variance is too flat (CV ${outFeats.sentenceLengthCV.toFixed(2)}). Combine two adjacent sentences into a 26–34 word multi-clause sentence and trim one sentence to ≤9 words.`
      );
    }
    if (targetLang === 'tr' && outFeats.longSentencePct < 25 && bestMetrics.sentenceCount >= 4) {
      repairChecklist.push(
        `Uzun cümle oranı %${Math.round(outFeats.longSentencePct)} (insan hedefi ~%37). En az bir cümleyi "-dığı/-erek/-en" ile 22+ kelimeye genişlet (yeni olgu eklemeden, iki yakın cümleyi birleştirerek).`
      );
    }
    if (targetLang === 'tr' && outFeats.commaPer100 > 7.4) {
      repairChecklist.push(
        `Virgül yoğunluğu yüksek (${outFeats.commaPer100.toFixed(1)}/100w, hedef ~6.0). Gereksiz bağlaç virgüllerini temizle.`
      );
    }
    if (targetLang === 'tr' && outFeats.makMekEndingPct > 25) {
      repairChecklist.push(
        `"-maktadır/-mektedir" oranı %${Math.round(outFeats.makMekEndingPct)}. Art arda gelen bildirme eklerini geniş zaman (-r/-ar/-er) veya doğal geçmiş zamanla (-dı/-mıştır) değiştir.`
      );
    }
    if (targetLang === 'en' && outFeats.shortSentencePct < 3 && bestMetrics.sentenceCount >= 4) {
      repairChecklist.push(
        `Zero short sentences (≤10 words). Make one sentence crisp and direct (6–10 words).`
      );
    }
    if (targetLang === 'en' && outFeats.longWordPct > 33) {
      repairChecklist.push(
        `Long-word share is ${Math.round(outFeats.longWordPct)}% (human abstracts ~29.5%). Swap overly Latinate verbs/nouns for simpler plain English.`
      );
    }
    if (bestRag && bestRag.audit.aiNeighborCount >= 6) {
      repairChecklist.push(
        targetLang === 'tr'
          ? `RAG komşuluk denetimi hâlâ ${bestRag.audit.aiNeighborCount}/${bestRag.audit.k} yapay zekâ metnine yakın (${bestRag.audit.hybridAiPct}%). Cümle sıralamasını ve geçişlerini daha doğal, özgüvenli bir insan yazar gibi yeniden kur.`
          : `RAG k-NN audit still places this draft near ${bestRag.audit.aiNeighborCount}/${bestRag.audit.k} AI passages (${bestRag.audit.hybridAiPct}%). Loosen overly symmetrical phrasing and move closer to the human reference cadence.`
      );
    }

    if (repairChecklist.length > 0) {
      const repairPrompt =
        targetLang === 'tr'
          ? [
              'Aşağıdaki taslağı RAG denetim bulgularına göre tek seferde iyileştir. Yalnızca düz metin çıktısını ver.',
              '',
              'DÜZELTİLECEK NOKTALAR:',
              ...repairChecklist.map((c, i) => `${i + 1}. ${c}`),
              '',
              !bestFidelity.ok ? `KAYNAK OLGULAR (referans için):\n${draftingMaterial}\n` : '',
              `TASLAK:\n${bestText}`,
            ]
              .filter(Boolean)
              .join('\n')
          : [
              'Revise the draft below in one pass to fix these exact Style-RAG audit issues. Return ONLY the finished plain prose.',
              '',
              'ISSUES TO FIX:',
              ...repairChecklist.map((c, i) => `${i + 1}. ${c}`),
              '',
              !bestFidelity.ok ? `SOURCE FACTS (for restoration only):\n${draftingMaterial}\n` : '',
              `DRAFT:\n${bestText}`,
            ]
              .filter(Boolean)
              .join('\n');

      try {
        passesRun++;
        const secondRes = await createInteractionWithFallback({
          input: repairPrompt,
          system_instruction: systemInstruction,
          thinking_level: 'low',
          seed: randomSeed(),
        });
        const candidateText = cleanGeneratedProse(secondRes.output_text, '');
        if (candidateText) {
          const candAudit = analyzeStylometry(candidateText, targetLang, trimmed);
          const candRag = await queryStyleRag({
            text: candidateText,
            lang: targetLang,
            register,
            userVoiceSample,
            includeEmbedding: true,
            k: 15,
            numExamples: 3,
          });
          const candMetrics = mergeMetricsWithRag(candAudit.metrics, candRag, targetLang);
          const candFidelity = checkFidelityAndLeaks(trimmed, candidateText, allExemplars, preserveCitations);

          const scoreCandidate = (ok: boolean, m: StylometricMetrics, hits: number) =>
            (ok ? 0 : 120) + m.estimatedAiSignalPct + hits * 3;

          if (
            scoreCandidate(candFidelity.ok, candMetrics, candAudit.findings.length) <=
            scoreCandidate(bestFidelity.ok, bestMetrics, bestAudit.findings.length) + 1
          ) {
            bestText = candidateText;
            bestAudit = candAudit;
            bestRag = candRag;
            bestMetrics = candMetrics;
            bestFidelity = candFidelity;
          }
        }
      } catch {
        // Keep first candidate cleanly on transient error
      }
    }
  }

  const finalSourceMetrics = mergeMetricsWithRag(sourceAudit.metrics, sourceRag, targetLang);
  const changeNotes = buildDeterministicChangeNotes({
    lang: targetLang,
    sourceFindings: sourceAudit.findings,
    outputFindings: bestAudit.findings,
    sourceMetrics: finalSourceMetrics,
    outputMetrics: bestMetrics,
    sourceRag: sourceRag?.audit,
    outputRag: bestRag?.audit,
    semanticDeAnchored,
    usedPersonalVoice: Boolean(sourceRag?.usedPersonalVoice),
  });

  const ragContext: RagContextSummary | undefined = sourceRag
    ? {
        embeddingModel: sourceRag.embeddingModel,
        indexSize: sourceRag.indexSize,
        languagePoolSize: sourceRag.languagePoolSize,
        embeddingUsed: sourceRag.audit.embeddingUsed || Boolean(bestRag?.audit.embeddingUsed),
        sourceAudit: sourceRag.audit,
        outputAudit: bestRag?.audit,
        humanExemplars: sourceRag.humanExemplars,
        aiAntiPatterns: sourceRag.aiAntiPatterns,
        triggeredRules: sourceRag.triggeredRules,
        usedPersonalVoice: sourceRag.usedPersonalVoice,
        passesRun,
        semanticDeAnchored,
        fidelityNote: bestFidelity.ok ? undefined : bestFidelity.issues[0],
      }
    : undefined;

  return {
    humanizedText: bestText,
    detectedLanguage: targetLang,
    sourceMetrics: finalSourceMetrics,
    outputMetrics: bestMetrics,
    sourceFindings: sourceAudit.findings,
    outputFindings: bestAudit.findings,
    changeNotes,
    ragContext,
  };
}

export async function humanizeParagraph(input: {
  paragraph: string;
  language?: 'tr' | 'en';
  register?: WritingRegister;
  preserveCitations?: boolean;
  userVoiceSample?: string;
}): Promise<{ rewrittenParagraph: string }> {
  const trimmed = input.paragraph.trim();
  if (!trimmed) {
    throw new Error('Paragraph cannot be empty.');
  }
  const targetLang = input.language ?? detectTextLanguage(trimmed);
  const register = input.register ?? 'academic';
  const preserveCitations = input.preserveCitations ?? true;

  const rag = await queryStyleRag({
    text: trimmed,
    lang: targetLang,
    register,
    userVoiceSample: input.userVoiceSample,
    includeEmbedding: true,
    k: 15,
    numExamples: 2,
  });

  const systemInstruction = buildSynthesisSystemInstruction({
    lang: targetLang,
    register,
    depth: 'deep',
    preserveCitations,
    rag,
    paragraphCount: 1,
    sourceWordCount: tokenizeWords(trimmed).length,
  });

  const prompt =
    targetLang === 'tr'
      ? `Bu tek paragrafı tüm olgularını ve atıflarını koruyarak bambaşka bir cümle sırası ve doğal insan ritmiyle yeniden yaz. Yalnızca paragraf metnini döndür.\n\n${trimmed}`
      : `Rewrite this single paragraph with a genuinely different sentence opening, fresh clause order, and authentic human cadence while keeping every fact and citation. Return ONLY the paragraph text.\n\n${trimmed}`;

  const res = await createInteractionWithFallback({
    input: prompt,
    system_instruction: systemInstruction,
    thinking_level: 'low',
    seed: randomSeed(),
  });

  return {
    rewrittenParagraph: cleanGeneratedProse(res.output_text, trimmed),
  };
}
