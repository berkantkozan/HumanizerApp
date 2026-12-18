export type AppLanguage = 'tr' | 'en';

export type HumanizeLanguage = 'auto' | 'tr' | 'en';

export type WritingRegister = 'academic' | 'editorial' | 'technical' | 'conversational';

export type RewriteDepth = 'light' | 'balanced' | 'deep';

export type HumanizeEngine = 'hybrid' | 'open';

export type OutputViewMode = 'clean' | 'diff' | 'audit' | 'rag';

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
    | 'triadic_list'
    | 'negative_parallelism'
    | 'trailing_participle'
    | 'excess_vocab'
    | 'false_range'
    | 'em_dash_overuse'
    | 'uniform_openers'
    | 'comma_density';
  severity: 'high' | 'medium' | 'low';
  explanationTr: string;
  explanationEn: string;
  replacementHintTr: string;
  replacementHintEn: string;
  paragraphIndex: number;
}

export interface CorpusDimensionDelta {
  key: string;
  labelTr: string;
  labelEn: string;
  unit: string;
  value: number;
  humanMean: number;
  aiMean: number;
  closerTo: 'human' | 'ai' | 'neutral';
}

export interface StylometricMetrics {
  wordCount: number;
  sentenceCount: number;
  paragraphCount: number;
  avgSentenceLength: number;
  sentenceBurstinessStdDev: number;
  sentenceLengthCV: number;
  adjSentenceDeltaMean: number;
  shortSentencePct: number;
  longSentencePct: number;
  avgWordLength: number;
  longWordPct: number;
  mattr40: number;
  lexicalDiversityPct: number;
  commaPer100: number;
  parenPer100: number;
  uniqueOpenerPct: number;
  copulaEndingPct: number;
  makMekEndingPct: number;
  structuralTellPer100: number;
  aiLexiconPer100: number;
  humanAnchorPer100: number;
  aiPatternHits: number;
  sourceOverlapPct?: number;
  logisticAiPct: number;
  estimatedAiSignalPct: number;
  scoreSource?: 'neural' | 'rag' | 'stylometry';
  detectedLanguage: 'tr' | 'en';
  corpusDeltas?: CorpusDimensionDelta[];
}

export interface NeuralEngineScore {
  id: string;
  label: string;
  aiPct: number;
  weight: number;
  latencyMs: number;
}

export interface NeuralParagraphScore {
  index: number;
  aiPct: number;
  verdict: 'clean' | 'mixed' | 'ai';
}

export interface NeuralAuditSnapshot {
  aiPct: number;
  verdict: 'clean' | 'mixed' | 'ai';
  engines: NeuralEngineScore[];
  paragraphs?: NeuralParagraphScore[];
  totalLatencyMs: number;
  runtime?: 'browser' | 'server';
}

export type BrowserModelId = 'sloptotal' | 'tmr' | 'hip-en' | 'ekrem-tr';

export type BrowserModelStatus = 'idle' | 'cached' | 'loading' | 'ready' | 'error';

export interface BrowserModelState {
  status: BrowserModelStatus;
  progress: number; // 0..100
  loadedMb?: number;
  totalMb?: number;
  file?: string;
  backend?: 'webgpu' | 'wasm';
  cached?: boolean;
  error?: string;
}

export interface NeuralEngineCapabilities {
  configured: boolean;
  available: boolean;
  warmingUp?: boolean;
  detectorsLoaded: string[];
  detectorsEnabled: string[];
  humanizersEnabled: string[];
  humanizersLoaded: string[];
}

export interface RagRetrievedExample {
  id: string;
  label: 'human' | 'ai';
  register: WritingRegister | 'personal';
  dataset: string;
  model: string;
  snippet: string;
  traits: string[];
  similarityPct: number;
  isPersonalVoice?: boolean;
}

export interface RagTriggeredRule {
  id: string;
  titleTr: string;
  titleEn: string;
  guidanceTr: string;
  guidanceEn: string;
  observed: string;
  target: string;
}

export interface RagAuditSnapshot {
  knnAiPct: number;
  logisticAiPct: number;
  hybridAiPct: number;
  k: number;
  aiNeighborCount: number;
  humanNeighborCount: number;
  embeddingUsed: boolean;
}

export interface RagContextSummary {
  embeddingModel: string;
  indexSize: number;
  languagePoolSize: number;
  embeddingUsed: boolean;
  sourceAudit: RagAuditSnapshot;
  outputAudit?: RagAuditSnapshot;
  humanExemplars: RagRetrievedExample[];
  aiAntiPatterns: RagRetrievedExample[];
  triggeredRules: RagTriggeredRule[];
  usedPersonalVoice: boolean;
  passesRun: number;
  semanticDeAnchored: boolean;
  fidelityNote?: string;
}

export interface VoiceFingerprint {
  wordCount: number;
  sentenceCount: number;
  avgSentenceLength: number;
  sentenceLengthCV: number;
  sentenceBurstinessStdDev: number;
  commaPer100: number;
  shortSentencePct: number;
  longSentencePct: number;
  makMekEndingPct: number;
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
  ragContext?: RagContextSummary;
  detectorMode?: 'neural' | 'heuristic';
  engineUsed?: HumanizeEngine;
  generatorModel?: string;
  sourceNeuralAudit?: NeuralAuditSnapshot;
  outputNeuralAudit?: NeuralAuditSnapshot;
}

export interface StudioSession {
  id: string;
  title: string;
  sourceText: string;
  humanizedText: string;
  language: HumanizeLanguage;
  register: WritingRegister;
  depth: RewriteDepth;
  engine?: HumanizeEngine;
  preserveCitations: boolean;
  sourceMetrics?: StylometricMetrics;
  outputMetrics?: StylometricMetrics;
  changeNotes?: RewriteChangeNote[];
  sourceFindings?: PatternFinding[];
  outputFindings?: PatternFinding[];
  ragContext?: RagContextSummary;
  sourceNeuralAudit?: NeuralAuditSnapshot;
  outputNeuralAudit?: NeuralAuditSnapshot;
  generatorModel?: string;
  updatedAt: string;
  sourceFileName?: string;
}
