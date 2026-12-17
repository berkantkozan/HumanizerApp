import { EMPIRICAL_PROFILES } from '../src/shared/corpusProfiles.ts';
import {
  analyzeStylometry,
  buildDeterministicChangeNotes,
  computeStructuralAndPhrasePenalty,
  detectTextLanguage,
  splitParagraphs,
  splitSentences,
} from '../src/shared/stylometry.ts';
import { extractStylometricFeatures, tokenizeWords } from '../src/shared/stylometryFeatures.ts';
import type {
  HumanizeEngine,
  HumanizeLanguage,
  HumanizeResponse,
  NeuralAuditSnapshot,
  RagContextSummary,
  RagRetrievedExample,
  RewriteDepth,
  StylometricMetrics,
  WritingRegister,
} from '../src/shared/types.ts';
import { createInteractionWithFallback } from './geminiClient.ts';
import {
  detectWithNeuralEngine,
  humanizeWithOpenModel,
  isNeuralEngineConfigured,
} from './neuralClient.ts';
import { type RagQueryResult, queryStyleRag } from './ragEngine.ts';

export interface HumanizeInput {
  text: string;
  language?: HumanizeLanguage;
  register?: WritingRegister;
  depth?: RewriteDepth;
  engine?: HumanizeEngine;
  preserveCitations?: boolean;
  userVoiceSample?: string;
  clientSourceNeuralAudit?: NeuralAuditSnapshot;
}

const REGISTER_GUIDE: Record<'tr' | 'en', Record<WritingRegister, string>> = {
  tr: {
    academic:
      'Açık, yalın ve düşündürücü Türkçe akademik/araştırma üslubu (sosyal bilimler veya nitelikli dergi makalesi gibi — ağır ders kitabı jargonu DEĞİL). Doğal yan tümceler, sade Türkçe fiiller ve doğrudan olgu cümleleri kullan; abartılı övgüden ve şişkin resmi sözcüklerden kaçın.',
    editorial:
      'Canlı, düşündürücü Türkçe deneme veya nitelikli dergi yazısı üslubu. Net gözlemler, doğal vurgu kaymaları ve okurla doğrudan konuşan sade bir anlatım kur.',
    technical:
      'Doğrudan, süssüz ve terim tutarlılığı yüksek Türkçe teknik rapor/mühendislik üslubu. Ölçülebilir ilişkileri kısa ve orta uzunlukta cümleleri doğal harmanlayarak aktar.',
    conversational:
      'Dilbilgisi düzgün ama doğal, akıcı ve günlük düşünme ritmine yakın Türkçe anlatım.',
  },
  en: {
    academic:
      'Clear, plain-spoken scholarly prose (like a sharp historian or essayist—NOT stiff, jargon-heavy textbook prose). Keep short everyday verbs ("set", "show", "use", "after", "kept") instead of inflated synonyms ("establish", "demonstrate", "utilize", "following", "maintained").',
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
  preserveCitations: boolean,
  sourceFindingCount = 0
): { ok: boolean; issues: string[] } {
  const issues: string[] = [];
  const srcWc = tokenizeWords(sourceText).length;
  const outWc = tokenizeWords(candidateText).length;

  const minRatio = sourceFindingCount >= 8 ? 0.65 : 0.78;
  if (srcWc >= 35) {
    const ratio = outWc / srcWc;
    if (ratio < minRatio) {
      issues.push(`Too compressed (${outWc} words vs source ${srcWc} words); restore full detail instead of summarizing.`);
    } else if (ratio > 1.32) {
      issues.push(`Too long (${outWc} words vs source ${srcWc} words); remove added filler.`);
    }
  } else if (outWc < Math.max(4, Math.floor(srcWc * 0.6))) {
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
  sourceSentenceCount: number;
  sourceLongWordPct: number;
  sourceFindingCount: number;
}): string {
  const {
    lang,
    register,
    preserveCitations,
    rag,
    paragraphCount,
    sourceWordCount,
    sourceSentenceCount,
    sourceLongWordPct,
    sourceFindingCount,
  } = params;
  const prof = EMPIRICAL_PROFILES[lang];
  const isAcademic = register === 'academic' || register === 'technical';
  const target = register === 'technical' ? prof.academicHumanMeans : prof.humanMeans;

  const isBloatedSource = sourceFindingCount >= 8;
  const targetWordsLow = Math.max(12, Math.round(sourceWordCount * (isBloatedSource ? 0.8 : 0.9)));
  const targetWordsHigh = Math.max(targetWordsLow + 15, Math.round(sourceWordCount * 1.1));
  const targetSentLow = Math.max(1, Math.round(sourceSentenceCount * 0.85));
  const targetSentHigh = Math.max(targetSentLow + 2, Math.round(sourceSentenceCount * 1.2));
  const maxLongWordPct = Math.max(
    lang === 'en' ? 14 : 13,
    Math.min(Math.round(sourceLongWordPct), isAcademic ? 24 : 19)
  );
  const ragBlock = buildRagStyleBlock(rag, lang);

  if (lang === 'tr') {
    return [
      'Sen 2.260 gerçek Türkçe ve İngilizce metin üzerinden eğitilmiş Kalem Studio RAG üslup editörüsün.',
      `Hedef üslup: ${REGISTER_GUIDE.tr[register]}`,
      `Uzunluk ve cümle hedefi: Yaklaşık ${targetWordsLow}–${targetWordsHigh} kelime (özetleme yapma!), ${targetSentLow}–${targetSentHigh} cümle, ${Math.max(1, paragraphCount)} paragraf. Paragrafların uzunluğu doğal biçimde farklı olabilir.`,
      preserveCitations
        ? 'OLGU SADAKATİ: Tüm metin içi atıfları (ör. (Yılmaz, 2023), [12]), sayıları, yüzdeleri, tarihleri, alıntıları ve özel adları eksiksiz ve aynen koru. Kaynakta olmayan hiçbir bilgi, örnek, parantez içi ek veya niteleyici ("güncel", "hızlı" gibi) EKLEME.'
        : 'OLGU SADAKATİ: Kaynaktaki tüm temel iddiaları ve sayıları koru; yeni olgu, örnek veya niteleyici uydurma.',
      'KESİN İZOLASYON: Aşağıdaki H1–H3 insan referansları ile A1–A2 yapay zekâ örnekleri YALNIZCA cümle ritmi, bağlaç seçimi ve sözdizimi içindir. Bu örneklerden tek bir kurum adı, kişi, sayı, konu veya olgu alma.',
      '',
      'AMPİRİK TÜRKÇE KORPUS HEDEFLERİ:',
      `- Kaynakta uzun (10+ harf) sözcük oranı %${Math.round(sourceLongWordPct)}. Çıktıda bu oranı %${maxLongWordPct} düzeyinde veya altında tut.`,
      '- SADE SÖZCÜKLERİ ASLA ŞİŞİRME: "kurdu" (değil "tesis etti"), "sonra" (değil "müteakip"), "arttı" (değil "artış gösterdi"), "sağlar/verir" (değil "olanak tanımaktadır"), "getirir/yol açar" (değil "beraberinde getirmektedir"), "yapar" (değil "gerçekleştirir"), "değiştirdi" (değil "köklü bir şekilde dönüştürmüştür").',
      `- Gerçek insan Türkçesi ortalama ${target.avgSentenceLength} kelime/cümle, CV ${target.sentenceLengthCV}. Kısa (7–12 kel.), orta ve ara sıra doğal uzun (20–27 kel.) cümleleri organik biçimde karıştır; ancak 3 ayrı yargıyı tek boğucu cümlede yığma.`,
      `- Virgül yoğunluğunu ~${target.commaPer100}/100 kelime civarında tut (GPT-4/4o 8.1/100w ile aşırı virgül koyar). Tire (—) ve iki nokta (:) kullanımını çok seyrek tut.`,
      `- İki cümleyi art arda "-maktadır/-mektedir" ile BİTİRME. Geniş zaman (-r/-ar/-er), görülen geçmiş (-dı/-di), "-mıştır" (seyrek) ve doğrudan etken fiilleri karıştır.`,
      '- ASLA KULLANMA: "Günümüz dünyasında", "Hızla gelişen", "Hızla yaygınlaşan", "Dijital çağda", "Sonuç olarak", "Özetlemek gerekirse", "Bununla birlikte", "Öte yandan", "Ek olarak", "Dahası", "Bu bağlamda", "Bu doğrultuda", "Bu çerçevede", "Bu noktada", "Bu nedenle", "Bu durum", "Bu da", "Ancak bu", "Aynı zamanda", "Yanı sıra", "önemli bir rol oynamaktadır", "büyük önem taşımaktadır", "hayati/kritik bir öneme sahiptir", "kapsamlı/köklü/etkili/verimli/sürdürülebilir bir şekilde/biçimde", "göz önünde bulundurulduğunda", "açısından bakıldığında", "tarafından ... edilmektedir", "derinlemesine", "yol haritası", "dönüm noktası", "çığır açıcı", "şüphesiz ki", "kuşkusuz ki", "gözler önüne serer", "ışık tutar", "olanak sağlar/tanır", "katkı sağlar/sunar", "zemin hazırlar", "beraberinde getirir", "ön plana çıkar", "sadece X değil, aynı zamanda Y".',
      '- Genel geçiş bağlaçları yerine doğrudan önceki kavrama gönderme yap ("söz konusu", "elde edilen", "oysa", "nitekim", "buna karşın", "daha önce", "yine de").',
      '- YAPI ÇEŞİTLİLİĞİ: Art arda iki cümlede aynı "Özne + nesne + yüklem" kalıbını tekrarlama. Sade, klişesiz metinlerde bile cümle vurgusunu, devrik olmayan doğal yan tümce sırasını ve giriş ögesini (zaman, koşul, doğrudan sayı/olgu, somut özne) değiştir; klişe "konu cümlesi → açılım → özet kapanışı" simetrisini kır.',
      '',
      ragBlock,
      '',
      'ÇIKTI BİÇİMİ: Yalnızca düz metin olarak yeniden yazılmış Türkçe paragrafları döndür. Başlık, açıklama, madde işareti, tırnak veya kod bloğu EKLEME.',
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    'You are the lead prose editor for Kalem Studio’s Style-RAG engine, trained on 2,260 real human and AI passages.',
    `Target register: ${REGISTER_GUIDE.en[register]}`,
    `Length & layout: Keep roughly ${targetWordsLow}–${targetWordsHigh} words (DO NOT summarize or drop details!) and roughly ${targetSentLow}–${targetSentHigh} sentences across ${Math.max(1, paragraphCount)} paragraph(s).`,
    preserveCitations
      ? 'FACT FIDELITY: Keep every in-text citation (e.g., (Smith, 2023), [12]), quotation (keep exact quoted words), number, percentage, date, and proper noun verbatim. Do NOT invent any claim, example, parenthetical illustration, qualifier (like "rapid" or "recent"), study, or statistic.'
      : 'FACT FIDELITY: Keep all core claims, numbers, quotes, and names accurate; do not invent facts, examples, or qualifiers.',
    'STRICT ISOLATION: The retrieved passages H1–H3 and A1–A2 below are strictly for cadence, pacing, and syntax. NEVER borrow any entity, topic, number, or fact from them.',
    '',
    'EMPIRICAL ENGLISH CORPUS TARGETS (RAID + TUM-NLP benchmark):',
    `- The source has ${Math.round(sourceLongWordPct)}% long words (8+ letters). Keep your output AT OR BELOW ${maxLongWordPct}%. Never inflate vocabulary!`,
    '- NEVER UPGRADE PLAIN WORDS INTO LONGER FORMAL SYNONYMS: keep "set" (NOT "established"), "after" (NOT "following"), "before" (NOT "prior to"), "would not issue / did not" (NOT "refused to grant"), "use" (NOT "utilize"), "show" (NOT "demonstrate"), "start/begin" (NOT "initiate"), "end" (NOT "terminate"), "keep" (NOT "maintain/sustain"), "give" (NOT "provide"), "make" (NOT "render/generate"), "need" (NOT "necessitate"), "change" (NOT "transform"), "help" (NOT "facilitate"), "rules/laws" (NOT "regulatory frameworks/statutes"), "many" (NOT "numerous"), "more" (NOT "additional/greater"), "later" (NOT "subsequent").',
    `- Keep sentences crisp, distinct, and natural (CV ~${target.sentenceLengthCV}). NEVER glue 3 separate facts or sentences into one long "..., while ..., and ..." summary sentence! Keep individual sentences under ~28 words (unless a quoted list requires more).`,
    '- Reuse plain core nouns naturally (e.g., keep "states", "firms", "data", "rules", "people") instead of rotating synonyms on every sentence.',
    '- Only use parentheses to enclose a detail or acronym already present in the source—never invent a new example inside parentheses.',
    '- NEVER USE: "Moreover", "Furthermore", "Additionally", "In conclusion", "To summarize", "Consequently", "Nevertheless", "Nonetheless", "It is worth noting", "In today\'s fast-paced", "plays a crucial/vital/pivotal role", "delve", "tapestry", "testament", "underscore", "pivotal", "paramount", "multifaceted", "nuanced", "landscape", "paradigm", "foster", "leverage", "facilitate", "comprehensive", "seamless", "robust", "holistic", "transformative", "intricate", "showcase", "meticulous", "realm", "bolster", "interplay", "burgeoning", "elucidate", "streamline", "elevate", "spearhead", "catalyze", "navigate", "cornerstone", "myriad", "plethora", "harness", "augment", "encompass", "imperative", "indispensable", "invaluable", "in terms of", "ability to", "shed light on", "pave the way", "demonstrate", "utilize", "capabilities", "ensures", "unforeseen", "fundamentally", "culminating", "proliferation", "subsequent", "digital ecosystem", "concerted effort".',
    '- NEVER tack trailing participial glosses onto sentence ends (", highlighting...", ", ensuring...", ", fostering...", ", culminating in...", ", thereby...").',
    '- AVOID "not just/only X, but (also) Y" negative parallelisms, repetitive rule-of-three lists, and repeated "The / This / In / Our" sentence openings.',
    '- Use plain human connectors where they fit ("because", "still", "though", "yet", "after", "before", "rather", "when", "since", "based on", "does not", "it is", "there is").',
    '- BREAK SYNTACTIC PREDICTABILITY: Even when the source has zero clichés, never repeat the same "Subject + verb + object" cadence across consecutive sentences. Vary clause entry points (lead with a date, concrete actor, condition, or direct figure), break balanced "topic sentence → elaboration → wrap-up" symmetry, and reorder clauses naturally inside each sentence while keeping chronological logic and every exact quote, number, and fact intact.',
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
          'Verilen metni paragraf sırasını koruyarak cümle cümle yalın, günlük Türkçe olgusal notlara dök.',
          'ÖZETLEME YAPMA: Kaynaktaki her ayrı ayrıntıyı ayrı bir satırda koru (üç ayrı cümleyi tek maddeye sıkıştırma).',
          'Yalnızca yapay zekâ bağlaçlarını ("Bununla birlikte", "Sonuç olarak", "Bu bağlamda"), dolgu sıfatlarını ("hayati", "kapsamlı", "köklü bir şekilde") ve klişe girişleri çıkar; şişkin ifadeleri sade günlük Türkçe fiillere indirge.',
          preserveCitations
            ? 'Her bir iddiayı, sayıyı, yüzdeyi, tarihi, alıntıyı, özel adı ve atıfı eksiksiz koru. Yeni bilgi, örnek veya niteleyici ekleme.'
            : 'Her bir temel iddiayı ve sayıyı koru. Yeni bilgi veya örnek ekleme.',
          'Paragrafları [P1], [P2]... biçiminde ayır.',
        ].join('\n')
      : [
          'Break the text below into plain, everyday sentence-by-sentence factual notes grouped by paragraph ([P1], [P2]...).',
          'DO NOT SUMMARIZE OR COMPRESS: Keep one separate bullet for each distinct sentence or fact—never merge three facts into one tight bullet.',
          'Strip AI transition words, filler adjectives, and inflated noun stacks, replacing bloated phrases with short everyday verbs (keep "set", "after", "before", "use", "show", "recover", "need") while keeping exact meaning, quotes, and technical terms.',
          preserveCitations
            ? 'Preserve EVERY distinct claim, number, percentage, date, exact quote, proper noun, causal link, and citation verbatim. Add ZERO new facts, examples, or qualifiers.'
            : 'Preserve every core claim, number, quote, and entity accurately. Add zero new facts, examples, or qualifiers.',
          'Return only the raw notes—no commentary.',
        ].join('\n');

  const res = await createInteractionWithFallback({
    input: text,
    system_instruction: sys,
    preferFast: true,
  });
  return res.output_text?.trim() || text;
}

export function mergeMetricsWithAudits(
  base: StylometricMetrics,
  findings: ReturnType<typeof analyzeStylometry>['findings'],
  rag: RagQueryResult | null,
  neural: NeuralAuditSnapshot | null,
  lang: 'tr' | 'en'
): StylometricMetrics {
  if (neural) {
    return {
      ...base,
      estimatedAiSignalPct: neural.aiPct,
      scoreSource: 'neural',
    };
  }
  if (!rag) {
    return {
      ...base,
      scoreSource: 'stylometry',
    };
  }
  const penalty = computeStructuralAndPhrasePenalty({
    lang,
    wordCount: base.wordCount,
    sentenceCount: base.sentenceCount,
    sentenceLengthCV: base.sentenceLengthCV,
    makMekEndingPct: base.makMekEndingPct,
    findings,
  });
  const combined = Math.max(5, Math.min(97, Math.round(rag.audit.hybridAiPct + penalty)));
  return {
    ...base,
    estimatedAiSignalPct: combined,
    scoreSource: 'rag',
  };
}

interface CandidateEval {
  text: string;
  audit: ReturnType<typeof analyzeStylometry>;
  rag: RagQueryResult | null;
  neural: NeuralAuditSnapshot | null;
  metrics: StylometricMetrics;
  fidelity: { ok: boolean; issues: string[] };
}

function formatFlaggedParagraphsHint(neural: NeuralAuditSnapshot | null, lang: 'tr' | 'en'): string | null {
  const flagged = (neural?.paragraphs || []).filter((p) => p.aiPct >= 45);
  if (!flagged.length) return null;
  const list = flagged.map((p) => `P${p.index + 1} (${p.aiPct}%)`).join(', ');
  return lang === 'tr'
    ? `Nöral dedektör özellikle şu paragrafları yüksek YZ olarak işaretledi: ${list}. Bu paragrafların cümle açılışlarını, uzunluk dağılımını ve sözdizimini baştan kur; temiz paragraflara gereksizce dokunma.`
    : `The neural detector specifically flagged these paragraph(s) as AI-like: ${list}. Thoroughly rebuild their sentence openings, rhythm, and clause order while leaving low-risk paragraphs mostly intact.`;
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
  const requestedEngine: HumanizeEngine = input.engine === 'open' ? 'open' : 'hybrid';
  const preserveCitations = input.preserveCitations ?? true;
  const userVoiceSample = input.userVoiceSample?.trim() || undefined;

  if (requestedEngine === 'open' && !isNeuralEngineConfigured()) {
    throw new Error('HF_SPACE_NOT_CONFIGURED');
  }

  const sourceParagraphs = splitParagraphs(trimmed);
  const sourceAudit = analyzeStylometry(trimmed, targetLang);
  const sourceHighFindings = sourceAudit.findings.filter((f) => f.severity === 'high').length;
  const sourceTotalFindings = sourceAudit.findings.length;

  // Stage 1: Run Style-RAG retrieval and real pretrained neural detector ensemble in parallel
  const hasServerOrClientNeural = isNeuralEngineConfigured() || Boolean(input.clientSourceNeuralAudit);
  const [sourceRag, serverSourceNeural] = await Promise.all([
    queryStyleRag({
      text: trimmed,
      lang: targetLang,
      register,
      userVoiceSample,
      includeEmbedding: requestedEngine === 'hybrid' && !hasServerOrClientNeural,
      k: 15,
      numExamples: 3,
    }),
    detectWithNeuralEngine({
      text: trimmed,
      lang: targetLang,
      includeParagraphs: true,
      timeoutMs: 45_000,
    }),
  ]);

  const sourceNeural: NeuralAuditSnapshot | null = serverSourceNeural
    ? { ...serverSourceNeural, runtime: 'server' }
    : input.clientSourceNeuralAudit
      ? { ...input.clientSourceNeuralAudit, runtime: 'browser' }
      : null;
  const serverNeuralActive = serverSourceNeural !== null;
  const neuralActive = serverNeuralActive;
  const sourceNeuralActive = sourceNeural !== null;
  const finalSourceMetrics = mergeMetricsWithAudits(
    sourceAudit.metrics,
    sourceAudit.findings,
    sourceRag,
    sourceNeural,
    targetLang
  );
  const sourceAiPct = finalSourceMetrics.estimatedAiSignalPct;
  const sourceLongWordPct = sourceAudit.metrics.longWordPct;
  const sourceWordCount = sourceAudit.metrics.wordCount;
  const sourceSentenceCount = sourceAudit.metrics.sentenceCount;

  const allExemplars = [
    ...(sourceRag?.humanExemplars || []),
    ...(sourceRag?.aiAntiPatterns || []),
  ];

  const evaluateCandidate = async (
    candidateText: string,
    opts: { checkExemplarLeaks: boolean; includeParagraphs: boolean }
  ): Promise<CandidateEval> => {
    const audit = analyzeStylometry(candidateText, targetLang, trimmed);
    const [rag, neural] = await Promise.all([
      queryStyleRag({
        text: candidateText,
        lang: targetLang,
        register,
        userVoiceSample,
        includeEmbedding: !neuralActive,
        k: 15,
        numExamples: 2,
      }),
      neuralActive
        ? detectWithNeuralEngine({
            text: candidateText,
            lang: targetLang,
            includeParagraphs: opts.includeParagraphs,
            timeoutMs: 35_000,
          })
        : Promise.resolve(null),
    ]);
    const metrics = mergeMetricsWithAudits(audit.metrics, audit.findings, rag, neural, targetLang);
    const fidelity = checkFidelityAndLeaks(
      trimmed,
      candidateText,
      opts.checkExemplarLeaks ? allExemplars : [],
      preserveCitations,
      sourceTotalFindings
    );
    return { text: candidateText, audit, rag, neural, metrics, fidelity };
  };

  const scoreCandidate = (c: CandidateEval): number => {
    const longWordBloat = Math.max(0, c.metrics.longWordPct - Math.max(sourceLongWordPct + 2, 20)) * 3;
    const minKeep = sourceTotalFindings >= 8 ? 0.72 : 0.84;
    const compressionBloat =
      sourceWordCount >= 40 ? Math.max(0, minKeep - c.metrics.wordCount / sourceWordCount) * 80 : 0;
    const mattrBloat = targetLang === 'en' ? Math.max(0, c.metrics.mattr40 - 89) * 1.5 : 0;
    const hmHits = c.audit.findings.filter((f) => f.severity === 'high' || f.severity === 'medium').length;
    if (neuralActive) {
      const nPct = c.neural?.aiPct ?? c.metrics.estimatedAiSignalPct;
      return (c.fidelity.ok ? 0 : 140) + nPct * 1.4 + hmHits * 8 + longWordBloat + compressionBloat + mattrBloat;
    }
    return (c.fidelity.ok ? 0 : 120) + c.metrics.estimatedAiSignalPct + c.audit.findings.length * 10 + longWordBloat + compressionBloat + mattrBloat;
  };

  let passesRun = 0;
  let semanticDeAnchored = false;
  let engineUsed: HumanizeEngine = requestedEngine;
  let generatorModel = 'gemini';
  let openModelFallbackNote: string | undefined;
  let best: CandidateEval | null = null;

  // Path A: Direct open-weight fine-tuned humanizer hosted on the user's free HF Space
  if (requestedEngine === 'open') {
    try {
      passesRun++;
      const firstOpen = await humanizeWithOpenModel({
        text: trimmed,
        lang: targetLang,
        register,
        depth,
        seed: randomSeed(),
      });
      generatorModel = firstOpen.model;
      best = await evaluateCandidate(cleanGeneratedProse(firstOpen.text, trimmed), {
        checkExemplarLeaks: false,
        includeParagraphs: true,
      });

      // In Deep mode on shorter drafts, run one alternate seed if still flagged or fidelity dipped
      if (
        depth === 'deep' &&
        trimmed.length <= 3200 &&
        (!best.fidelity.ok || (neuralActive && (best.neural?.aiPct ?? 0) >= 42))
      ) {
        try {
          passesRun++;
          const secondOpen = await humanizeWithOpenModel({
            text: trimmed,
            lang: targetLang,
            register,
            depth: 'deep',
            seed: randomSeed(),
          });
          const cand = await evaluateCandidate(cleanGeneratedProse(secondOpen.text, ''), {
            checkExemplarLeaks: false,
            includeParagraphs: true,
          });
          if (cand.text && scoreCandidate(cand) < scoreCandidate(best)) {
            best = cand;
          }
        } catch {
          // Keep first open-weight result on transient error
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'HF_SPACE_NOT_CONFIGURED' || msg === 'HF_SPACE_TEXT_TOO_LONG') {
        throw err;
      }
      console.warn('[humanizer] Open-weight model failed, falling back to Hybrid Gemini:', msg);
      engineUsed = 'hybrid';
      generatorModel = 'gemini';
      openModelFallbackNote =
        targetLang === 'tr'
          ? 'Açık ağırlıklı model servisi şu an yanıt vermedi (HF Space uyanıyor veya ilk kez indiriyor olabilir); metin bunun yerine Hibrit (Gemini) motoruyla yeniden yazıldı.'
          : 'The open-weight humanizer did not respond (your HF Space may still be waking up or downloading weights); fell back to the Hybrid (Gemini) engine for this run.';
    }
  }

  // Only treat a low score as genuinely already-human when a REAL neural detector (server or browser) confirmed it
  const isAlreadyHumanLike = sourceNeuralActive && sourceAiPct <= 24 && sourceHighFindings === 0;
  const useGentleMode = depth === 'light' || (isAlreadyHumanLike && depth !== 'deep');

  // Path B: Hybrid Gemini + Style-RAG (+ real neural detector loop when connected)
  if (!best) {
    engineUsed = 'hybrid';
    generatorModel = 'gemini';
    semanticDeAnchored =
      depth !== 'light' &&
      sourceWordCount >= 28 &&
      (sourceNeuralActive
        ? sourceAiPct >= 40 || depth === 'deep'
        : depth === 'deep' || sourceAiPct >= 52 || sourceHighFindings >= 2);

    let draftingMaterial = trimmed;
    if (semanticDeAnchored) {
      try {
        const notes = await distillToRawNotes(trimmed, targetLang, preserveCitations);
        if (notes.length >= Math.min(40, trimmed.length * 0.55)) {
          draftingMaterial = notes;
        } else {
          semanticDeAnchored = false;
        }
      } catch {
        semanticDeAnchored = false;
      }
    }

    const systemInstruction = buildSynthesisSystemInstruction({
      lang: targetLang,
      register,
      depth,
      preserveCitations,
      rag: sourceRag,
      paragraphCount: sourceParagraphs.length,
      sourceWordCount,
      sourceSentenceCount,
      sourceLongWordPct,
      sourceFindingCount: sourceTotalFindings,
    });

    const paraHint = !useGentleMode ? formatFlaggedParagraphsHint(sourceNeural, targetLang) : null;
    const paraHintSuffix = paraHint ? `\n\n${paraHint}` : '';

    const buildDirectPrompt = () =>
      targetLang === 'tr'
        ? `Aşağıdaki metni anlamını, tüm olgularını, alıntılarını ve yaklaşık ${sourceWordCount} kelime uzunluğunu koruyarak doğal, sade bir insan Türkçesiyle yeniden yaz. Özetleme yapma ve kaynak cümleleri aynen kopyalama; klişe olmasa bile cümle açılışlarını, yan tümce sırasını ve ritmini belirgin biçimde çeşitlendir, tekdüze "-maktadır" eklerini ve fazla virgülleri temizle.${paraHintSuffix}\n\n${trimmed}`
        : `Rewrite the text below in natural, plain-spoken English while keeping every fact, exact quote, number, citation, and roughly ${sourceWordCount} words (do NOT summarize and do NOT copy source sentences verbatim). Even where the source is already plain, genuinely recast most sentence openings, clause order, and rhythm while keeping everyday short verbs and crisp separate sentences.${paraHintSuffix}\n\n${trimmed}`;

    const draftPrompt = semanticDeAnchored
      ? targetLang === 'tr'
        ? `Aşağıdaki cümle cümle olgusal notları kullanarak sıfırdan, akıcı ve tamamen özgün bir Türkçe metin yaz. ÖZETLEME YAPMA — her ayrıntıyı koru ve yaklaşık ${sourceWordCount} kelime yaz. [P1], [P2] etiketlerini metne koyma, yalnızca doğal paragraf boşlukları bırak.${paraHintSuffix}\n\n${draftingMaterial}`
        : `Using ONLY the sentence-by-sentence factual notes below, draft fresh, natural, plain-spoken English prose from scratch. DO NOT summarize or merge three facts into one sentence—keep every detail and aim for roughly ${sourceWordCount} words. Omit [P1]/[P2] tags and use normal paragraph breaks.${paraHintSuffix}\n\n${draftingMaterial}`
      : useGentleMode
        ? targetLang === 'tr'
          ? `Aşağıdaki metinde yalnızca gerçekten yapay, pürüzlü veya tekrarlayan kısımları hafifçe düzelt; sade kelimeleri daha uzun/resmi kelimelerle değiştirme, cümleleri gereksizce birleştirme ve yaklaşık ${sourceWordCount} kelime uzunluğunu koru.\n\n${trimmed}`
          : `Make only light, surgical edits to smooth any stiff or repetitive phrasing in the text below. Keep plain everyday words ("set", "after", "would not", etc.), do NOT merge crisp sentences into long run-ons, do NOT summarize, and stay close to ${sourceWordCount} words.\n\n${trimmed}`
        : buildDirectPrompt();

    passesRun++;
    let firstRes = await createInteractionWithFallback({
      input: draftPrompt,
      system_instruction: systemInstruction,
      thinking_level: depth === 'deep' ? 'medium' : 'low',
      preferFast: useGentleMode && isAlreadyHumanLike,
      seed: randomSeed(),
    });
    if (!firstRes.output_text?.trim() && !(useGentleMode && isAlreadyHumanLike)) {
      try {
        passesRun++;
        firstRes = await createInteractionWithFallback({
          input: draftPrompt,
          system_instruction: systemInstruction,
          preferFast: true,
          seed: randomSeed(),
        });
      } catch {
        // Leave firstRes empty so downstream repair or fallback handles it cleanly
      }
    }

    best = await evaluateCandidate(cleanGeneratedProse(firstRes.output_text, trimmed), {
      checkExemplarLeaks: true,
      includeParagraphs: true,
    });

    // Deep mode best-of-2 guided by the real neural detector when Pass 1 is still flagged
    if (
      depth === 'deep' &&
      neuralActive &&
      !useGentleMode &&
      (best.neural?.aiPct ?? 0) >= 38
    ) {
      try {
        passesRun++;
        const altPrompt = semanticDeAnchored
          ? buildDirectPrompt()
          : draftPrompt;
        const altRes = await createInteractionWithFallback({
          input: altPrompt,
          system_instruction: systemInstruction,
          thinking_level: 'low',
          seed: randomSeed(),
        });
        const altText = cleanGeneratedProse(altRes.output_text, '');
        if (altText && altText !== best.text) {
          const altEval = await evaluateCandidate(altText, {
            checkExemplarLeaks: true,
            includeParagraphs: true,
          });
          if (scoreCandidate(altEval) < scoreCandidate(best)) {
            best = altEval;
            if (semanticDeAnchored) semanticDeAnchored = false;
          }
        }
      } catch {
        // Keep Pass 1 cleanly on transient error
      }
    }

    // Targeted Repair Pass
    const currentAiPct = best.metrics.estimatedAiSignalPct;
    const tooCloseToSource =
      !useGentleMode &&
      (best.text.trim() === trimmed || (sourceWordCount >= 20 && (best.metrics.sourceOverlapPct ?? 0) >= 82));
    const needsRepair =
      !best.fidelity.ok ||
      tooCloseToSource ||
      currentAiPct >= (depth === 'deep' ? 28 : neuralActive ? 38 : 42) ||
      best.metrics.longWordPct >= sourceLongWordPct + 5 ||
      best.audit.findings.length > sourceTotalFindings ||
      best.audit.findings.filter((f) => f.severity === 'high' || f.severity === 'medium').length >= 1;

    if (needsRepair && !useGentleMode) {
      const outFeats = extractStylometricFeatures(best.text, targetLang).map;
      const repairChecklist: string[] = [];

      if (!best.fidelity.ok) {
        repairChecklist.push(...best.fidelity.issues);
      }
      if (tooCloseToSource) {
        repairChecklist.push(
          targetLang === 'tr'
            ? 'Taslak kaynak metinle neredeyse aynı kaldı (yüksek kelime örtüşmesi). Tüm olguları, sayıları ve tırnak içi alıntıları koruyarak cümlelerin açılış ögelerini, yan tümce sırasını ve günlük fiillerini gerçekten yeniden kur.'
            : 'The draft stayed nearly identical to the source (too much verbatim overlap). Recast sentence openings, clause order, and everyday phrasing genuinely while keeping every fact, number, and exact quoted term intact.'
        );
      }
      if (neuralActive && best.neural && best.neural.aiPct >= (depth === 'deep' ? 28 : 38)) {
        const breakdown = best.neural.engines.map((e) => `${e.label}: ${e.aiPct}%`).join(', ');
        repairChecklist.push(
          targetLang === 'tr'
            ? `Nöral dedektör taslağı hâlâ %${best.neural.aiPct} YZ olarak görüyor (${breakdown}). Tahmin edilebilir kelime dizilimlerini kır, cümle girişlerini ve uzunluklarını değiştir, sade ve beklenmedik ama doğal ifadeler kullan.`
            : `The neural detector still scores this draft ${best.neural.aiPct}% AI (${breakdown}). Break predictable phrasing, vary clause order and sentence openings, and use plainer, less symmetrical wording without losing any fact.`
        );
        const flaggedHint = formatFlaggedParagraphsHint(best.neural, targetLang);
        if (flaggedHint) repairChecklist.push(flaggedHint);
      }
      const remFlags = best.audit.findings
        .filter((f) => f.severity === 'high' || f.severity === 'medium' || best!.audit.findings.length > sourceTotalFindings)
        .slice(0, 10)
        .map((f) => `"${f.phrase}"`);
      if (remFlags.length > 0) {
        repairChecklist.push(
          targetLang === 'tr'
            ? `Şu kalan ifadelerin yalnızca son ekini değil kökünü/kendisini tamamen değiştir (ör. "beraberinde getirir" → "yol açar/doğurur"): ${remFlags.join(', ')}`
            : `Completely replace (do not merely tweak verb endings on) these remaining flagged expressions: ${remFlags.join(', ')}`
        );
      }
      if (best.metrics.longWordPct >= sourceLongWordPct + 4 || (targetLang === 'en' && best.metrics.longWordPct > 28)) {
        repairChecklist.push(
          targetLang === 'tr'
            ? `Uzun sözcük oranı %${best.metrics.longWordPct} (kaynak %${sourceLongWordPct}). Resmi/şişkin sözcükleri sade günlük Türkçe fiil ve adlara indir.`
            : `Long-word share rose to ${best.metrics.longWordPct}% (source was ${sourceLongWordPct}%). Replace long formal words with short everyday ones (e.g. "established"→"set", "following"→"after", "refused"→"would not", "demonstrate"→"show", "utilize"→"use").`
        );
      }
      if (targetLang === 'en' && outFeats.mattr40 > 89) {
        repairChecklist.push(
          `Vocabulary rotation is too high (MATTR-40 ${outFeats.mattr40.toFixed(1)}% vs human ~84.7%). Reuse key core nouns naturally instead of rotating synonyms in every sentence.`
        );
      }
      if (best.metrics.sentenceCount < Math.max(2, Math.round(sourceSentenceCount * 0.78))) {
        repairChecklist.push(
          targetLang === 'tr'
            ? `Cümle sayısı ${sourceSentenceCount}'ten ${best.metrics.sentenceCount}'e düştü. Birleştirilmiş uzun cümleleri tekrar akıcı ayrı cümlelere böl.`
            : `Sentence count dropped from ${sourceSentenceCount} to ${best.metrics.sentenceCount}. Split any long merged "..., while ..., and ..." sentences back into crisp separate sentences.`
        );
      }
      if (outFeats.sentenceLengthCV < 0.30) {
        const lens = splitSentences(best.text).map((s) => tokenizeWords(s).length);
        repairChecklist.push(
          targetLang === 'tr'
            ? `Cümle uzunlukları çok yakın: [${lens.join(', ')}] kelime (CV ${outFeats.sentenceLengthCV.toFixed(2)}). En az bir cümleyi 6–9 kelimeye indir, birini doğal biçimde 21–26 kelimeye çıkar.`
            : `Sentence lengths are too uniform: [${lens.join(', ')}] words (CV ${outFeats.sentenceLengthCV.toFixed(2)}). Make at least one sentence crisp and short (6–9 words) and one naturally longer (21–26 words) without gluing 3 facts with ", while ..., and ...".`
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
      if (!neuralActive && best.rag && best.rag.audit.aiNeighborCount >= 7) {
        repairChecklist.push(
          targetLang === 'tr'
            ? `RAG komşuluk denetimi hâlâ ${best.rag.audit.aiNeighborCount}/${best.rag.audit.k} yapay zekâ metnine yakın (${best.metrics.estimatedAiSignalPct}%). Daha yalın, doğrudan ve özet kokmayan bir anlatım kur.`
            : `RAG k-NN audit still places this draft near ${best.rag.audit.aiNeighborCount}/${best.rag.audit.k} AI passages (${best.metrics.estimatedAiSignalPct}%). Make phrasing plainer, less summarized, and closer to natural prose.`
        );
      }

      if (repairChecklist.length > 0) {
        const repairPrompt =
          targetLang === 'tr'
            ? [
                'Aşağıdaki taslağı denetim bulgularına göre tek seferde iyileştir. Yalnızca düz metin çıktısını ver.',
                '',
                'DÜZELTİLECEK NOKTALAR:',
                ...repairChecklist.map((c, i) => `${i + 1}. ${c}`),
                '',
                !best.fidelity.ok ? `KAYNAK METİN (eksik ayrıntılar için):\n${trimmed}\n` : '',
                `TASLAK:\n${best.text}`,
              ]
                .filter(Boolean)
                .join('\n')
            : [
                'Revise the draft below in one pass to fix these exact audit issues. Return ONLY the finished plain prose.',
                '',
                'ISSUES TO FIX:',
                ...repairChecklist.map((c, i) => `${i + 1}. ${c}`),
                '',
                !best.fidelity.ok ? `ORIGINAL SOURCE (for restoring any dropped detail):\n${trimmed}\n` : '',
                `DRAFT:\n${best.text}`,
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
            const candEval = await evaluateCandidate(candidateText, {
              checkExemplarLeaks: true,
              includeParagraphs: true,
            });
            const genuinelyRecast =
              tooCloseToSource &&
              candEval.fidelity.ok &&
              candEval.text.trim() !== trimmed &&
              (candEval.metrics.sourceOverlapPct ?? 100) < (best.metrics.sourceOverlapPct ?? 100) - 5;
            const repairSlack = genuinelyRecast ? (neuralActive ? 6 : 22) : 1;
            if (scoreCandidate(candEval) <= scoreCandidate(best) + repairSlack) {
              best = candEval;
            }
          }
        } catch {
          // Keep current best cleanly on transient error
        }
      }
    }
  }

  // Honest Anti-Regression Guard: only keep original as "already human" when the REAL neural detector confirmed it
  let keptOriginal = false;
  let extraNote: string | undefined = openModelFallbackNote;

  if (
    neuralActive &&
    isAlreadyHumanLike &&
    depth !== 'deep' &&
    !sourceRag?.usedPersonalVoice &&
    (best.metrics.estimatedAiSignalPct >= sourceAiPct + 10 || best.text.trim() === trimmed)
  ) {
    keptOriginal = true;
    best = {
      text: trimmed,
      audit: { ...sourceAudit, metrics: { ...sourceAudit.metrics, sourceOverlapPct: 100 } },
      rag: sourceRag,
      neural: sourceNeural,
      metrics: { ...finalSourceMetrics, sourceOverlapPct: 100 },
      fidelity: { ok: true, issues: [] },
    };
    extraNote =
      targetLang === 'tr'
        ? `Nöral dedektör özgün metninizi zaten düşük YZ riskinde (%${sourceAiPct}) ölçtü; yeniden yazım skoru yükselttiği için metniniz korundu. Yine de farklı bir taslak isterseniz "RAG Derin" veya "Açık Model" seçeneğini kullanabilirsiniz.`
        : `The neural detector already scored your original text low (${sourceAiPct}% AI), and rewriting increased the score, so your original text was kept. Choose "RAG Deep" or "Open Model" if you still want a full rewrite.`;
  } else if (!sourceNeuralActive) {
    const fallbackHint =
      targetLang === 'tr'
        ? 'Nöral dedektör henüz etkin olmadığı için bu skor yalnızca yüzeysel üslup/RAG tahminidir; klişesiz yapay zekâ metinlerini düşük gösterebilir. Gerçek SlopTotal / TMR skoru için yukarıdaki "Tarayıcı Nöral Modelleri" panelinden ücretsiz modeli bir kez indirebilirsiniz.'
        : 'No neural detector is active yet, so this score is only a surface stylometric/RAG estimate and can under-score plain AI prose. Download the free SlopTotal / TMR detector once from the "In-Browser Neural Models" panel above for real neural scoring.';
    extraNote = extraNote ? `${extraNote} ${fallbackHint}` : fallbackHint;
  } else if (neuralActive && best.metrics.estimatedAiSignalPct > sourceAiPct + 6 && !extraNote) {
    extraNote =
      targetLang === 'tr'
        ? `Not: Bu yeniden yazım nöral dedektör skorunu %${sourceAiPct}'ten %${best.metrics.estimatedAiSignalPct}'e yükseltti. "Açık Model" seçeneğini, "RAG Derin" modunu veya kısa elle düzenlemeyi deneyebilirsiniz.`
        : `Note: This rewrite raised the neural detector score from ${sourceAiPct}% to ${best.metrics.estimatedAiSignalPct}%. Try the Open Model engine, Deep mode, or light manual edits.`;
  }

  const changeNotes = buildDeterministicChangeNotes({
    lang: targetLang,
    sourceFindings: sourceAudit.findings,
    outputFindings: best.audit.findings,
    sourceMetrics: finalSourceMetrics,
    outputMetrics: best.metrics,
    sourceRag: sourceRag?.audit,
    outputRag: best.rag?.audit,
    sourceNeural,
    outputNeural: best.neural,
    generatorModel,
    semanticDeAnchored: semanticDeAnchored && !keptOriginal,
    usedPersonalVoice: Boolean(sourceRag?.usedPersonalVoice) && !keptOriginal,
  });

  const ragContext: RagContextSummary | undefined = sourceRag
    ? {
        embeddingModel: sourceRag.embeddingModel,
        indexSize: sourceRag.indexSize,
        languagePoolSize: sourceRag.languagePoolSize,
        embeddingUsed: sourceRag.audit.embeddingUsed || Boolean(best.rag?.audit.embeddingUsed),
        sourceAudit: sourceRag.audit,
        outputAudit: best.rag?.audit,
        humanExemplars: sourceRag.humanExemplars,
        aiAntiPatterns: sourceRag.aiAntiPatterns,
        triggeredRules: sourceRag.triggeredRules,
        usedPersonalVoice: sourceRag.usedPersonalVoice,
        passesRun,
        semanticDeAnchored: semanticDeAnchored && !keptOriginal,
        fidelityNote:
          !best.fidelity.ok && extraNote
            ? `${best.fidelity.issues[0]} — ${extraNote}`
            : extraNote || (best.fidelity.ok ? undefined : best.fidelity.issues[0]),
      }
    : undefined;

  return {
    humanizedText: best.text,
    detectedLanguage: targetLang,
    sourceMetrics: finalSourceMetrics,
    outputMetrics: best.metrics,
    sourceFindings: sourceAudit.findings,
    outputFindings: best.audit.findings,
    changeNotes,
    ragContext,
    detectorMode: sourceNeuralActive ? 'neural' : 'heuristic',
    engineUsed,
    generatorModel,
    sourceNeuralAudit: sourceNeural ?? undefined,
    outputNeuralAudit: best.neural ?? undefined,
  };
}

export async function repairDraftWithNeuralAudit(input: {
  sourceText: string;
  draftText: string;
  language?: 'tr' | 'en';
  register?: WritingRegister;
  depth?: RewriteDepth;
  preserveCitations?: boolean;
  userVoiceSample?: string;
  outputNeuralAudit: NeuralAuditSnapshot;
}): Promise<{ repairedText: string; fidelityOk: boolean }> {
  const source = input.sourceText.trim();
  const draft = input.draftText.trim();
  if (!source || !draft) {
    return { repairedText: draft || source, fidelityOk: true };
  }
  const targetLang = input.language ?? detectTextLanguage(source);
  const register = input.register ?? 'academic';
  const depth = input.depth ?? 'balanced';
  const preserveCitations = input.preserveCitations ?? true;

  const sourceAudit = analyzeStylometry(source, targetLang);
  const draftAudit = analyzeStylometry(draft, targetLang, source);
  const rag = await queryStyleRag({
    text: source,
    lang: targetLang,
    register,
    userVoiceSample: input.userVoiceSample?.trim() || undefined,
    includeEmbedding: false,
    k: 12,
    numExamples: 3,
  });

  const systemInstruction = buildSynthesisSystemInstruction({
    lang: targetLang,
    register,
    depth,
    preserveCitations,
    rag,
    paragraphCount: splitParagraphs(source).length,
    sourceWordCount: sourceAudit.metrics.wordCount,
    sourceSentenceCount: sourceAudit.metrics.sentenceCount,
    sourceLongWordPct: sourceAudit.metrics.longWordPct,
    sourceFindingCount: sourceAudit.findings.length,
  });

  const breakdown = input.outputNeuralAudit.engines
    .map((e) => `${e.label}: ${e.aiPct}%`)
    .join(', ');
  const flaggedHint = formatFlaggedParagraphsHint(input.outputNeuralAudit, targetLang);
  const checklist: string[] = [
    targetLang === 'tr'
      ? `Nöral dedektör bu taslağı hâlâ %${input.outputNeuralAudit.aiPct} YZ olarak ölçtü (${breakdown || 'SlopTotal'}). Tahmin edilebilir kelime dizilimlerini kır, cümle açılışlarını ve yan tümce sırasını değiştir, daha yalın ve doğal ifadeler kullan; tüm olgu, sayı, alıntı ve atıfları aynen koru.`
      : `The neural detector still scores this draft ${input.outputNeuralAudit.aiPct}% AI (${breakdown || 'SlopTotal'}). Break predictable phrasing, vary clause order and sentence openings, and use plainer, less symmetrical wording while keeping every fact, number, quote, and citation intact.`,
  ];
  if (flaggedHint) checklist.push(flaggedHint);

  const remFlags = draftAudit.findings
    .filter((f) => f.severity === 'high' || f.severity === 'medium')
    .slice(0, 8)
    .map((f) => `"${f.phrase}"`);
  if (remFlags.length > 0) {
    checklist.push(
      targetLang === 'tr'
        ? `Şu kalan ifadeleri tamamen değiştir: ${remFlags.join(', ')}`
        : `Replace these remaining flagged expressions: ${remFlags.join(', ')}`
    );
  }
  if (draftAudit.metrics.longWordPct >= sourceAudit.metrics.longWordPct + 4) {
    checklist.push(
      targetLang === 'tr'
        ? `Uzun sözcük oranını düşür (%${draftAudit.metrics.longWordPct} → ~%${sourceAudit.metrics.longWordPct}).`
        : `Lower long-word share (${draftAudit.metrics.longWordPct}% → ~${sourceAudit.metrics.longWordPct}%).`
    );
  }

  const prompt =
    targetLang === 'tr'
      ? [
          'Aşağıdaki taslağı nöral dedektör bulgularına göre tek seferde iyileştir. Özetleme yapma ve yalnızca düz metin çıktısını ver.',
          '',
          'DÜZELTİLECEK NOKTALAR:',
          ...checklist.map((c, i) => `${i + 1}. ${c}`),
          '',
          `TASLAK:\n${draft}`,
        ].join('\n')
      : [
          'Revise the draft below in one pass to address these exact neural detector findings. Do not summarize; return ONLY the finished plain prose.',
          '',
          'ISSUES TO FIX:',
          ...checklist.map((c, i) => `${i + 1}. ${c}`),
          '',
          `DRAFT:\n${draft}`,
        ].join('\n');

  const res = await createInteractionWithFallback({
    input: prompt,
    system_instruction: systemInstruction,
    thinking_level: depth === 'deep' ? 'medium' : 'low',
    seed: randomSeed(),
  });
  const repairedText = cleanGeneratedProse(res.output_text, draft);
  const fidelity = checkFidelityAndLeaks(
    source,
    repairedText,
    [...(rag?.humanExemplars || []), ...(rag?.aiAntiPatterns || [])],
    preserveCitations,
    sourceAudit.findings.length
  );
  return { repairedText, fidelityOk: fidelity.ok };
}

export async function humanizeParagraph(input: {
  paragraph: string;
  language?: 'tr' | 'en';
  register?: WritingRegister;
  engine?: HumanizeEngine;
  preserveCitations?: boolean;
  userVoiceSample?: string;
}): Promise<{ rewrittenParagraph: string; generatorModel?: string }> {
  const trimmed = input.paragraph.trim();
  if (!trimmed) {
    throw new Error('Paragraph cannot be empty.');
  }
  const targetLang = input.language ?? detectTextLanguage(trimmed);
  const register = input.register ?? 'academic';
  const preserveCitations = input.preserveCitations ?? true;

  if (input.engine === 'open' && isNeuralEngineConfigured()) {
    try {
      const openRes = await humanizeWithOpenModel({
        text: trimmed,
        lang: targetLang,
        register,
        depth: 'deep',
        seed: randomSeed(),
      });
      return {
        rewrittenParagraph: cleanGeneratedProse(openRes.text, trimmed),
        generatorModel: openRes.model,
      };
    } catch {
      // Fall through cleanly to Gemini paragraph rewrite on transient Space error
    }
  }

  const rag = await queryStyleRag({
    text: trimmed,
    lang: targetLang,
    register,
    userVoiceSample: input.userVoiceSample,
    includeEmbedding: !isNeuralEngineConfigured(),
    k: 15,
    numExamples: 2,
  });

  const paraAudit = analyzeStylometry(trimmed, targetLang);
  const systemInstruction = buildSynthesisSystemInstruction({
    lang: targetLang,
    register,
    depth: 'deep',
    preserveCitations,
    rag,
    paragraphCount: 1,
    sourceWordCount: paraAudit.metrics.wordCount,
    sourceSentenceCount: paraAudit.metrics.sentenceCount,
    sourceLongWordPct: paraAudit.metrics.longWordPct,
    sourceFindingCount: paraAudit.findings.length,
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
    generatorModel: 'gemini',
  };
}
