export type AppLanguage = 'tr' | 'en';

export type HumanizeLanguage = 'auto' | 'tr' | 'en';

export type WritingRegister = 'academic' | 'editorial' | 'technical' | 'conversational';

export type RewriteDepth = 'light' | 'balanced' | 'deep';

export type OutputViewMode = 'clean' | 'diff' | 'audit';

export type NavSection = 'studio' | 'documents' | 'extension' | 'opensource';

export interface PatternFinding {
  id: string;
  phrase: string;
  category:
    | 'cliche_connector'
    | 'copula_chain'
    | 'calqued_passive'
    | 'inflated_filler'
    | 'uniform_rhythm'
    | 'triadic_list';
  severity: 'high' | 'medium' | 'low';
  explanationTr: string;
  explanationEn: string;
  replacementHintTr: string;
  replacementHintEn: string;
  paragraphIndex: number;
}

export interface StylometricMetrics {
  wordCount: number;
  sentenceCount: number;
  paragraphCount: number;
  avgSentenceLength: number;
  sentenceBurstinessStdDev: number;
  lexicalDiversityPct: number;
  copulaEndingPct: number;
  aiPatternHits: number;
  estimatedAiSignalPct: number;
  detectedLanguage: 'tr' | 'en';
}

export interface RewriteChangeNote {
  originalSnippet: string;
  revisedSnippet: string;
  reasonTr: string;
  reasonEn: string;
  category: string;
}

export interface HumanizeResponse {
  humanizedText: string;
  detectedLanguage: 'tr' | 'en';
  sourceMetrics: StylometricMetrics;
  outputMetrics: StylometricMetrics;
  sourceFindings: PatternFinding[];
  outputFindings: PatternFinding[];
  changeNotes: RewriteChangeNote[];
}

export interface StudioSession {
  id: string;
  title: string;
  sourceText: string;
  humanizedText: string;
  language: HumanizeLanguage;
  register: WritingRegister;
  depth: RewriteDepth;
  preserveCitations: boolean;
  sourceMetrics?: StylometricMetrics;
  outputMetrics?: StylometricMetrics;
  changeNotes?: RewriteChangeNote[];
  sourceFindings?: PatternFinding[];
  outputFindings?: PatternFinding[];
  updatedAt: string;
  sourceFileName?: string;
}
