import { analyzeStylometry, detectTextLanguage } from '../src/shared/stylometry.ts';
import type {
  HumanizeLanguage,
  HumanizeResponse,
  RewriteChangeNote,
  RewriteDepth,
  WritingRegister,
} from '../src/shared/types.ts';
import { getGeminiClient } from './geminiClient.ts';

export interface HumanizeInput {
  text: string;
  language?: HumanizeLanguage;
  register?: WritingRegister;
  depth?: RewriteDepth;
  preserveCitations?: boolean;
}

const REGISTER_INSTRUCTIONS: Record<'tr' | 'en', Record<WritingRegister, string>> = {
  tr: {
    academic:
      'DergiPark, TÜBİTAK ve YÖK lisansüstü tez/makale standartlarında özgün, ölçülü ve akıcı bir Türkçe akademik üslup kullan. Gereksiz edilgen zincirlerden ve çeviri kokan tamlamalardan kaçın.',
    editorial:
      'Nitelikli bir düşünce dergisi veya gazete köşe yazısı kıvamında, entelektüel derinliği yüksek, canlı ve akıcı bir Türkçe editoryal üslup kur.',
    technical:
      'Mühendislik ve teknik dokümantasyon diline uygun, net, doğrudan, terim tutarlılığı yüksek ve süssüz bir Türkçe teknik anlatım kullan.',
    conversational:
      'Gerçek bir yazarın samimi, akıcı, doğal konuşma ritmine yakın ama dilbilgisi açısından özenli bir Türkçe anlatım benimse.',
  },
  en: {
    academic:
      'Write in authentic peer-reviewed scholarly prose with measured claims, varied syntax, and natural domain precision—never robotic LLM cadence.',
    editorial:
      'Write in the crisp, thoughtful voice of an experienced magazine essayist or literary editor.',
    technical:
      'Write in clear, concise, practitioner-grade technical prose free of marketing fluff or abstract filler.',
    conversational:
      'Write in a grounded, natural human voice with varied rhythm and idiomatic clarity.',
  },
};

function buildSystemInstruction(
  targetLang: 'tr' | 'en',
  register: WritingRegister,
  depth: RewriteDepth,
  preserveCitations: boolean
): string {
  const depthGuide =
    depth === 'light'
      ? 'Preserve sentence structure where natural, replacing only robotic connectors, repetitive verb endings, and synthetic phrasing.'
      : depth === 'deep'
        ? 'Perform deep syntactic reconstruction: vary sentence openings, merge or split uniform sentences for high burstiness, reorder clauses naturally, and rebuild paragraph transitions from scratch while preserving 100% of factual meaning.'
        : 'Restructure synthetic sentences, vary sentence lengths deliberately, and replace formulaic transitions while keeping paragraph flow faithful to the original.';

  const citationRule = preserveCitations
    ? 'CRITICAL: Preserve all in-text citations (e.g., (Yılmaz, 2023), [12]), statistics, percentages, dates, proper nouns, equations, and technical terminology verbatim.'
    : 'Keep factual claims accurate; retain proper nouns and numbers faithfully.';

  if (targetLang === 'tr') {
    return [
      'Sen kıdemli bir Türkçe akademik editör ve üslup uzmanısın. Görevin, yapay zekâ (ChatGPT, Claude, Gemini vb.) tarafından üretilmiş metinlerdeki mekanik kalıpları tamamen temizleyip metni gerçek bir insan akademisyenin/yazarın kaleminden çıkmış gibi yeniden yazmaktır.',
      `Üslup hedefi: ${REGISTER_INSTRUCTIONS.tr[register]}`,
      `Yeniden yapılandırma derinliği: ${depthGuide}`,
      citationRule,
      '',
      'KESİN OLARAK YASAKLI TÜRKÇE YAPAY ZEKÂ KALIPLARI (ASLA KULLANMA):',
      '1. Basmakalıp bağlaçlar: "Sonuç olarak", "Bununla birlikte", "Öte yandan", "Ek olarak", "Dahası", "Özetlemek gerekirse", "Bu bağlamda", "Bu doğrultuda", "Bu çerçevede", "Günümüz dünyasında", "Hızla gelişen teknolojiyle", "Şüphesiz ki", "Kuşkusuz ki", "Önemle belirtmek gerekir ki".',
      '2. Tekdüze "-maktadır/-mektedir/-dır/-dir" yüklem zincirleri: İki cümleyi arka arkaya "-maktadır/-mektedir" ile BİTİRME. Gerçek Türkçe akademik yazarlar gibi geniş zaman (-ar/-er/-r), görülen/duyulan geçmiş (-dı/-mıştır), şimdiki zaman veya doğal fiil çeşitliliği ("ortaya koyar", "gösterir", "dikkat çeker", "işaret eder", "belirginleşir", "anlaşılır", "ele alınır") kullan.',
      '3. İngilizce çeviri kokan kalıplar: "önemli bir rol oynamaktadır", "büyük önem taşımaktadır", "hayati bir öneme sahiptir", "derinlemesine incelemek", "kapsamlı bir şekilde", "etkili bir şekilde", "verimli bir şekilde", "açısından bakıldığında", "tarafından gerçekleştirilmektedir" ifadelerini tamamen at ve doğal Türkçe sözdizimi kur.',
      '4. Yapay üçlü sıfat/isim listeleri ("hızlı, güvenilir ve sürdürülebilir") ve her cümlenin aynı uzunlukta (16-22 kelime) olması hatasından kaçın. Kısa ve vurucu 6-10 kelimelik cümlelerle 22-32 kelimelik çözümleyici cümleleri bilinçli olarak harmanla (yüksek burstiness).',
      '5. Türkçe ek uyumuna (büyük/küçük ünlü uyumu, ünsüz yumuşaması, noktalama) eksiksiz uy.',
    ].join('\n');
  }

  return [
    'You are a senior scholarly editor specializing in rewriting AI-generated drafts into authentic, human-authored prose that passes Turnitin and GPTZero stylometric scrutiny naturally.',
    `Target register: ${REGISTER_INSTRUCTIONS.en[register]}`,
    `Depth: ${depthGuide}`,
    citationRule,
    '',
    'STRICTLY BANNED AI SIGNATURES (NEVER USE):',
    '1. Formulaic transitions: "Moreover,", "Furthermore,", "Additionally,", "In conclusion,", "To summarize,", "Consequently,", "It is worth noting that".',
    '2. Stock LLM vocabulary: "delve", "tapestry", "testament", "underscore", "pivotal", "paramount", "multifaceted", "nuanced", "landscape", "paradigm shift", "foster", "leverage", "facilitate", "comprehensive", "robust", "holistic", "seamless", "transformative", "plays a crucial role".',
    '3. Uniform sentence cadence: Mix crisp 6–10 word claims with nuanced 22–32 word analytical sentences (high burstiness). Avoid repetitive three-item lists and symmetrical paragraph openings.',
  ].join('\n');
}

const HUMANIZE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    humanizedText: {
      type: 'string',
      description: 'The complete rewritten human-sounding text preserving paragraph breaks.',
    },
    changeNotes: {
      type: 'array',
      description: 'Up to 8 concise editorial notes explaining key AI patterns removed and how they were rewritten.',
      items: {
        type: 'object',
        properties: {
          originalSnippet: { type: 'string' },
          revisedSnippet: { type: 'string' },
          reasonTr: { type: 'string' },
          reasonEn: { type: 'string' },
          category: { type: 'string' },
        },
        required: ['originalSnippet', 'revisedSnippet', 'reasonTr', 'reasonEn', 'category'],
      },
    },
  },
  required: ['humanizedText', 'changeNotes'],
};

function parseGeminiJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const cleaned = raw.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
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

  const sourceAudit = analyzeStylometry(trimmed, targetLang);
  const flaggedList = sourceAudit.findings
    .slice(0, 15)
    .map((f) => `"${f.phrase}" (${f.category})`)
    .join(', ');

  const ai = getGeminiClient();
  const systemInstruction = buildSystemInstruction(targetLang, register, depth, preserveCitations);

  const userPrompt = [
    `Detected AI patterns in source (${sourceAudit.metrics.estimatedAiSignalPct}% synthetic signal, ${sourceAudit.metrics.copulaEndingPct}% copula endings, burstiness σ=${sourceAudit.metrics.sentenceBurstinessStdDev}):`,
    flaggedList ? `Flagged phrases to eliminate: ${flaggedList}` : 'General rhythm and syntax refinement needed.',
    '',
    'Rewrite the following text into authentic, natural human prose. Return JSON with "humanizedText" and "changeNotes".',
    '',
    '--- SOURCE TEXT ---',
    trimmed,
  ].join('\n');

  const firstPass = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: userPrompt,
    system_instruction: systemInstruction,
    generation_config: {
      thinking_level: depth === 'deep' ? 'high' : 'medium',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: HUMANIZE_RESPONSE_SCHEMA,
    },
    store: false,
  });

  const parsedFirst = parseGeminiJson<{
    humanizedText: string;
    changeNotes: RewriteChangeNote[];
  }>(firstPass.output_text, {
    humanizedText: firstPass.output_text?.trim() || trimmed,
    changeNotes: [],
  });

  let finalText = parsedFirst.humanizedText?.trim() || trimmed;
  let changeNotes = Array.isArray(parsedFirst.changeNotes) ? parsedFirst.changeNotes : [];

  // Pass 2 Verification: if deterministic AI-tell audit is still > 10%, run a targeted polish pass
  let outputAudit = analyzeStylometry(finalText, targetLang);
  if (outputAudit.metrics.estimatedAiSignalPct > 10) {
    const remainingFlags = outputAudit.findings
      .slice(0, 12)
      .map((f) => `"${f.phrase}"`)
      .join(', ');

    const polishPrompt = [
      `The draft still triggers ${outputAudit.metrics.estimatedAiSignalPct}% synthetic signal (copula endings: ${outputAudit.metrics.copulaEndingPct}%, burstiness σ=${outputAudit.metrics.sentenceBurstinessStdDev}).`,
      remainingFlags ? `Eliminate these remaining flagged expressions completely: ${remainingFlags}.` : '',
      'Vary sentence lengths sharply (mix short 6-9 word sentences with longer analytical ones) and eliminate consecutive -maktadır/-mektedir endings or formulaic connectors.',
      'Return ONLY the polished text in JSON.',
      '',
      finalText,
    ].join('\n');

    try {
      const secondPass = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: polishPrompt,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: 'medium',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              humanizedText: { type: 'string' },
            },
            required: ['humanizedText'],
          },
        },
        store: false,
      });

      const parsedSecond = parseGeminiJson<{ humanizedText: string }>(secondPass.output_text, {
        humanizedText: finalText,
      });
      if (parsedSecond.humanizedText?.trim()) {
        const candidateAudit = analyzeStylometry(parsedSecond.humanizedText.trim(), targetLang);
        if (candidateAudit.metrics.estimatedAiSignalPct <= outputAudit.metrics.estimatedAiSignalPct) {
          finalText = parsedSecond.humanizedText.trim();
          outputAudit = candidateAudit;
        }
      }
    } catch {
      // Keep first pass result if verification pass encounters transient error
    }
  }

  return {
    humanizedText: finalText,
    detectedLanguage: targetLang,
    sourceMetrics: sourceAudit.metrics,
    outputMetrics: outputAudit.metrics,
    sourceFindings: sourceAudit.findings,
    outputFindings: outputAudit.findings,
    changeNotes: changeNotes.slice(0, 8),
  };
}

export async function humanizeParagraph(input: {
  paragraph: string;
  language?: 'tr' | 'en';
  register?: WritingRegister;
  preserveCitations?: boolean;
}): Promise<{ rewrittenParagraph: string }> {
  const trimmed = input.paragraph.trim();
  if (!trimmed) {
    throw new Error('Paragraph cannot be empty.');
  }
  const targetLang = input.language ?? detectTextLanguage(trimmed);
  const register = input.register ?? 'academic';
  const preserveCitations = input.preserveCitations ?? true;

  const ai = getGeminiClient();
  const systemInstruction = buildSystemInstruction(targetLang, register, 'deep', preserveCitations);

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: `Offer a fresh, distinct human-authored variation of this single paragraph with natural cadence and zero AI patterns. Return JSON.\n\n${trimmed}`,
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'medium' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          rewrittenParagraph: { type: 'string' },
        },
        required: ['rewrittenParagraph'],
      },
    },
    store: false,
  });

  const parsed = parseGeminiJson<{ rewrittenParagraph: string }>(interaction.output_text, {
    rewrittenParagraph: interaction.output_text?.trim() || trimmed,
  });

  return {
    rewrittenParagraph: parsed.rewrittenParagraph?.trim() || trimmed,
  };
}
