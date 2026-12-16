import type { PatternFinding, StylometricMetrics } from './types.ts';

interface PatternRule {
  regex: RegExp;
  category: PatternFinding['category'];
  severity: PatternFinding['severity'];
  explanationTr: string;
  explanationEn: string;
  replacementHintTr: string;
  replacementHintEn: string;
}

const TURKISH_AI_RULES: PatternRule[] = [
  {
    regex: /\b(Sonuç olarak|Özetlemek gerekirse|Özetle ifade etmek gerekirse|Sonuç itibarıyla)\b/gi,
    category: 'cliche_connector',
    severity: 'high',
    explanationTr: 'Yapay zekâ modellerinin kapanış paragraflarında mekanik biçimde tekrarladığı basmakalıp sonuç bağlacı.',
    explanationEn: 'Formulaic conclusion connector overused by LLMs at the start of closing paragraphs.',
    replacementHintTr: 'Doğrudan bulguyu ifade eden tümce kurun veya "Tüm bu veriler ışığında", "Gelinen noktada" gibi doğal akademik geçişler kullanın.',
    replacementHintEn: 'Lead directly with the synthesis or use organic academic transitions.',
  },
  {
    regex: /\b(Bununla birlikte|Öte yandan|Ek olarak|Dahası|Ayrıca belirtilmelidir ki|Önemle belirtmek gerekir ki)\b/gi,
    category: 'cliche_connector',
    severity: 'high',
    explanationTr: 'Paragraf başlarında yapay denge kurmak için sıkça üretilen kalıp geçiş ifadesi.',
    explanationEn: 'Overused synthetic discourse marker inserted at paragraph or sentence boundaries.',
    replacementHintTr: '"Ne var ki", "Kaldı ki", "Nitekim", "Buna karşın" gibi bağlama duyarlı Türkçe bağlaçlarla değiştirin.',
    replacementHintEn: 'Replace with context-specific Turkish academic connectors like "Ne var ki" or "Nitekim".',
  },
  {
    regex: /\b(Bu bağlamda|Bu doğrultuda|Bu çerçevede|Bu noktada)\b/gi,
    category: 'cliche_connector',
    severity: 'medium',
    explanationTr: 'Arka arkaya kullanıldığında metni mekanikleştiren yapay referans bağlacı.',
    explanationEn: 'Repetitive referential frame marker common in Turkish LLM output.',
    replacementHintTr: 'Önceki kavrama doğrudan gönderme yapın ("Söz konusu yaklaşım", "Anılan süreç").',
    replacementHintEn: 'Refer directly to the preceding noun phrase instead of a generic frame.',
  },
  {
    regex: /\b(Günümüz dünyasında|Hızla gelişen|Dijital çağda|Modern dünyada|Küreselleşen dünyada)\b/gi,
    category: 'inflated_filler',
    severity: 'high',
    explanationTr: 'Akademik derinlikten uzak, yapay zekâ giriş paragraflarının tipik klişe açılışı.',
    explanationEn: 'Generic AI opening cliché lacking academic specificity.',
    replacementHintTr: 'Doğrudan araştırma sorusuna, tarihsel bağlama veya somut olguya odaklanın.',
    replacementHintEn: 'Open directly with the research question or concrete empirical context.',
  },
  {
    regex: /\b(önemli bir rol oynamaktadır|büyük önem taşımaktadır|hayati bir öneme sahiptir|kritik bir öneme sahiptir|kilit bir rol üstlenmektedir)\b/gi,
    category: 'inflated_filler',
    severity: 'high',
    explanationTr: 'İngilizce "plays a crucial role / is of vital importance" kalıbının birebir çevirisi.',
    explanationEn: 'Direct calque of English AI clichés ("plays a crucial role", "is of vital importance").',
    replacementHintTr: 'Etkiyi somut fiillerle anlatın ("belirleyici olur", "doğrudan etkiler", "temel dayanağını oluşturur").',
    replacementHintEn: 'State the specific mechanism or impact using concrete Turkish verbs.',
  },
  {
    regex: /\b(derinlemesine incelemek|kapsamlı bir şekilde|etkili bir şekilde|verimli bir şekilde|sürdürülebilir bir şekilde|başarılı bir şekilde)\b/gi,
    category: 'inflated_filler',
    severity: 'medium',
    explanationTr: 'İngilizce "-ly" zarflarının mekanik "-bir şekilde" çevirisi.',
    explanationEn: 'Calqued adverbial filler ("-bir şekilde") mimicking English "-ly" modifiers.',
    replacementHintTr: 'Tek sözcüklü Türkçe belirteçler veya doğrudan fiil kullanın ("ayrıntısıyla", "etkin biçimde", "kalıcı olarak").',
    replacementHintEn: 'Use concise Turkish adverbs or stronger verbs.',
  },
  {
    regex: /\b(göz önünde bulundurulduğunda|ele alındığında|açısından bakıldığında|tarafından gerçekleştirilmektedir|tarafından yürütülmektedir)\b/gi,
    category: 'calqued_passive',
    severity: 'medium',
    explanationTr: 'İngilizce edilgen yapının ("when considered / carried out by") Türkçe sözdizimine yapay aktarımı.',
    explanationEn: 'English-calqued passive/participial construction that flattens Turkish syntax.',
    replacementHintTr: 'Etken veya doğal Türkçe edilgen kurgu kullanın ("dikkate alındığında", "araştırmacılarca yürütülen...").',
    replacementHintEn: 'Prefer natural active voice or idiomatic Turkish passive morphology.',
  },
  {
    regex: /\b[\p{L}]+(maktadır|mektedir|taktadır|tektedir)\b/giu,
    category: 'copula_chain',
    severity: 'medium',
    explanationTr: 'Cümle sonlarında tekdüze "-maktadır/-mektedir" bildirme eki yoğunluğu.',
    explanationEn: 'Overuse of "-maktadır/-mektedir" predicative endings creating robotic cadence.',
    replacementHintTr: 'Geniş zaman (-r), şimdiki zaman veya doğal akademik fiillerle (-ar, -er, görülür, anlaşılır) çeşitlendirin.',
    replacementHintEn: 'Vary finite verb endings across sentences (aorist, nominal, or active verbs).',
  },
  {
    regex: /\b(Şüphesiz ki|Kuşkusuz ki|Hiç şüphe yok ki|Dikkat çekici bir şekilde|Çığır açıcı|Dönüm noktası)\b/gi,
    category: 'inflated_filler',
    severity: 'medium',
    explanationTr: 'Bilimsel üslupta kanıtsız abartı yaratan yapay vurgu ifadesi.',
    explanationEn: 'Unsubstantiated emphatic filler unsuitable for measured academic prose.',
    replacementHintTr: 'Kanıta dayalı ve ölçülü akademik ifadeler tercih edin.',
    replacementHintEn: 'Use measured, evidence-grounded academic phrasing.',
  },
];

const ENGLISH_AI_RULES: PatternRule[] = [
  {
    regex: /\b(Moreover|Furthermore|Additionally|In conclusion|To summarize|In summary|Consequently)\b/g,
    category: 'cliche_connector',
    severity: 'high',
    explanationTr: 'Yapay zekâ metinlerinde paragraf başlarında aşırı sık kullanılan kalıp bağlaç.',
    explanationEn: 'Formulaic transition word heavily over-indexed by AI detectors.',
    replacementHintTr: 'Cümleler arasında anlamsal köprü kurun veya daha doğal bağlaçlar seçin.',
    replacementHintEn: 'Link ideas semantically or vary transitions with natural cadence.',
  },
  {
    regex: /\b(delve|tapestry|testament|underscore|pivotal|paramount|multifaceted|nuanced|landscape|paradigm shift|foster|leverage)\b/gi,
    category: 'inflated_filler',
    severity: 'high',
    explanationTr: 'Büyük dil modellerinin en belirgin sözcük imzalarından biri.',
    explanationEn: 'High-frequency LLM lexical signature flagged by Turnitin and GPTZero.',
    replacementHintTr: 'Yerine sade, alana özgü ve somut akademik sözcükler kullanın.',
    replacementHintEn: 'Substitute with plain, domain-specific academic vocabulary.',
  },
  {
    regex: /\b(plays a crucial role|of paramount importance|in today's fast-paced world|it is worth noting that|a wide range of|shed light on)\b/gi,
    category: 'inflated_filler',
    severity: 'high',
    explanationTr: 'İçerik derinliği eklemeyen, yüksek tespit olasılıklı kalıp ifade.',
    explanationEn: 'Stock AI phrase that inflates sentence length without analytical precision.',
    replacementHintTr: 'Doğrudan olguyu veya ölçülebilir ilişkiyi yazın.',
    replacementHintEn: 'State the concrete claim or mechanism directly.',
  },
  {
    regex: /\b(facilitate|comprehensive|seamless|robust|holistic|transformative|cutting-edge|groundbreaking)\b/gi,
    category: 'inflated_filler',
    severity: 'medium',
    explanationTr: 'Yapay zekâ metinlerinde sık tekrarlanan soyut niteleyici.',
    explanationEn: 'Overused abstract modifier characteristic of synthetic prose.',
    replacementHintTr: 'Somut ve ölçülebilir sıfatlar tercih edin.',
    replacementHintEn: 'Use concrete, verifiable descriptors.',
  },
];

const TURKISH_CHARS_REGEX = /[ğüşöçıİĞÜŞÖÇ]/;

export function detectTextLanguage(text: string): 'tr' | 'en' {
  if (TURKISH_CHARS_REGEX.test(text)) return 'tr';
  const trWords = (text.match(/\b(ve|ile|bir|bu|için|olan|olarak|gibi|daha|ancak|fakat|ancak|çünkü)\b/gi) || []).length;
  const enWords = (text.match(/\b(the|and|that|with|for|from|this|which|are|were|however)\b/gi) || []).length;
  return trWords >= enWords ? 'tr' : 'en';
}

export function splitParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function splitSentences(text: string): string[] {
  return text
    .replace(/\n+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-ZÇĞİÖŞÜ0-9"“(\[])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function analyzeStylometry(
  text: string,
  forcedLang?: 'tr' | 'en'
): { metrics: StylometricMetrics; findings: PatternFinding[] } {
  const trimmed = text.trim();
  const detectedLanguage = forcedLang ?? detectTextLanguage(trimmed);

  if (!trimmed) {
    return {
      metrics: {
        wordCount: 0,
        sentenceCount: 0,
        paragraphCount: 0,
        avgSentenceLength: 0,
        sentenceBurstinessStdDev: 0,
        lexicalDiversityPct: 0,
        copulaEndingPct: 0,
        aiPatternHits: 0,
        estimatedAiSignalPct: 0,
        detectedLanguage,
      },
      findings: [],
    };
  }

  const paragraphs = splitParagraphs(trimmed);
  const sentences = splitSentences(trimmed);
  const words = trimmed.match(/[\p{L}\p{N}’'-]+/gu) || [];
  const wordCount = words.length;
  const sentenceCount = Math.max(sentences.length, 1);

  const sentenceLengths = sentences.map((s) => (s.match(/[\p{L}\p{N}’'-]+/gu) || []).length);
  const avgSentenceLength =
    sentenceLengths.reduce((acc, n) => acc + n, 0) / Math.max(sentenceLengths.length, 1);

  const variance =
    sentenceLengths.reduce((acc, n) => acc + Math.pow(n - avgSentenceLength, 2), 0) /
    Math.max(sentenceLengths.length, 1);
  const sentenceBurstinessStdDev = Number(Math.sqrt(variance).toFixed(2));

  const uniqueWords = new Set(words.map((w) => w.toLocaleLowerCase(detectedLanguage === 'tr' ? 'tr-TR' : 'en-US')));
  const lexicalDiversityPct =
    wordCount > 0 ? Number(((uniqueWords.size / wordCount) * 100).toFixed(1)) : 0;

  // Copula chain metric (Turkish -maktadır/-mektedir/-dır/-dir at sentence end)
  let copulaSentenceCount = 0;
  if (detectedLanguage === 'tr') {
    for (const s of sentences) {
      if (/([mk]t[ae]d[ıiuü]r|d[ıiuü]r|t[ıiuü]r)[.!?]?$/i.test(s.trim())) {
        copulaSentenceCount++;
      }
    }
  }
  const copulaEndingPct =
    detectedLanguage === 'tr' ? Number(((copulaSentenceCount / sentenceCount) * 100).toFixed(1)) : 0;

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

  // Check sentence-opener uniformity
  const openers = sentences
    .map((s) => s.split(/\s+/)[0]?.toLocaleLowerCase() || '')
    .filter(Boolean);
  const uniqueOpenerRatio = openers.length > 2 ? new Set(openers).size / openers.length : 1;

  // Compute an evidence-grounded synthetic signal percentage (0–98%)
  const densityPer100Words = wordCount > 0 ? (findings.length / wordCount) * 100 : 0;
  const highSeverityCount = findings.filter((f) => f.severity === 'high').length;
  const mediumSeverityCount = findings.filter((f) => f.severity === 'medium').length;

  let signalScore = 4; // baseline minimal noise
  signalScore += Math.min(42, highSeverityCount * 9 + mediumSeverityCount * 4.5 + densityPer100Words * 2.5);

  if (detectedLanguage === 'tr') {
    // High density of -maktadır/-mektedir is a huge Turnitin/GPTZero signal in Turkish
    if (copulaEndingPct >= 50) signalScore += 22;
    else if (copulaEndingPct >= 30) signalScore += 12;
    else if (copulaEndingPct >= 15) signalScore += 5;
  }

  // Low burstiness (monotonous sentence length) strongly correlates with AI detectors
  if (sentenceCount >= 3) {
    if (sentenceBurstinessStdDev < 3.2) signalScore += 18;
    else if (sentenceBurstinessStdDev < 4.8) signalScore += 10;
    else if (sentenceBurstinessStdDev < 6.0) signalScore += 4;
    else if (sentenceBurstinessStdDev >= 7.5) signalScore -= 2;
  }

  // Low opener diversity
  if (uniqueOpenerRatio < 0.6) {
    signalScore += 8;
  }

  // Clamp cleanly between 2% and 97%
  const estimatedAiSignalPct = Math.max(2, Math.min(97, Math.round(signalScore)));

  return {
    metrics: {
      wordCount,
      sentenceCount,
      paragraphCount: paragraphs.length,
      avgSentenceLength: Number(avgSentenceLength.toFixed(1)),
      sentenceBurstinessStdDev,
      lexicalDiversityPct,
      copulaEndingPct,
      aiPatternHits: findings.length,
      estimatedAiSignalPct,
      detectedLanguage,
    },
    findings,
  };
}
