import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { DocumentsView } from './components/DocumentsView';
import { ExportDrawer } from './components/ExportDrawer';
import { ExtensionView } from './components/ExtensionView';
import { Header } from './components/Header';
import { OpenSourceView } from './components/OpenSourceView';
import { StudioView } from './components/StudioView';
import {
  clearDriveToken,
  initDriveAuth,
  signInWithGoogleDrive,
  signOutGoogleDrive,
} from './lib/driveAuth';
import { apiUrl } from './lib/api';
import { TRANSLATIONS } from './lib/i18n';
import { SAMPLE_PRESETS } from './lib/presets';
import { splitParagraphs } from './shared/stylometry';
import type {
  AppLanguage,
  HumanizeEngine,
  HumanizeLanguage,
  HumanizeResponse,
  NavSection,
  NeuralAuditSnapshot,
  NeuralEngineCapabilities,
  PatternFinding,
  RagContextSummary,
  RewriteChangeNote,
  RewriteDepth,
  StudioSession,
  StylometricMetrics,
  WritingRegister,
} from './shared/types';

const SESSIONS_STORAGE_KEY = 'kalem-sessions-v1';
const VOICE_SAMPLE_STORAGE_KEY = 'kalem-voice-sample-v1';

function loadSavedSessions(): StudioSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudioSession[]) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [appLang, setAppLang] = useState<AppLanguage>(() => {
    try {
      const saved = localStorage.getItem('kalem-lang');
      if (saved === 'tr' || saved === 'en') return saved;
    } catch {
      // ignore storage errors
    }
    return 'tr';
  });

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark');
    }
    return false;
  });

  const [activeSection, setActiveSection] = useState<NavSection>('studio');
  const [isExportOpen, setIsExportOpen] = useState(false);

  // Studio state (initialized with Turkish academic sample so first visit is immediately meaningful)
  const [documentTitle, setDocumentTitle] = useState<string>(SAMPLE_PRESETS[0].titleTr);
  const [sourceText, setSourceText] = useState<string>(SAMPLE_PRESETS[0].text);
  const [humanizedText, setHumanizedText] = useState<string>('');
  const [humanizeLang, setHumanizeLang] = useState<HumanizeLanguage>('auto');
  const [register, setRegister] = useState<WritingRegister>('academic');
  const [depth, setDepth] = useState<RewriteDepth>('balanced');
  const [engine, setEngine] = useState<HumanizeEngine>('hybrid');
  const [preserveCitations, setPreserveCitations] = useState<boolean>(true);
  const [userVoiceSample, setUserVoiceSample] = useState<string>(() => {
    try {
      return localStorage.getItem(VOICE_SAMPLE_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const [isHumanizing, setIsHumanizing] = useState(false);
  const [isScanningSource, setIsScanningSource] = useState(false);
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [rerollingParagraphIndex, setRerollingParagraphIndex] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [neuralCapabilities, setNeuralCapabilities] = useState<NeuralEngineCapabilities | null>(null);

  const [sourceMetricsOverride, setSourceMetricsOverride] = useState<StylometricMetrics | undefined>();
  const [outputMetricsOverride, setOutputMetricsOverride] = useState<StylometricMetrics | undefined>();
  const [sourceFindingsOverride, setSourceFindingsOverride] = useState<PatternFinding[] | undefined>();
  const [outputFindingsOverride, setOutputFindingsOverride] = useState<PatternFinding[] | undefined>();
  const [sourceNeuralAudit, setSourceNeuralAudit] = useState<NeuralAuditSnapshot | undefined>();
  const [outputNeuralAudit, setOutputNeuralAudit] = useState<NeuralAuditSnapshot | undefined>();
  const [generatorModel, setGeneratorModel] = useState<string | undefined>();
  const [changeNotes, setChangeNotes] = useState<RewriteChangeNote[]>([]);
  const [ragContext, setRagContext] = useState<RagContextSummary | undefined>();

  const [sessions, setSessions] = useState<StudioSession[]>(() => loadSavedSessions());

  // Google Drive Auth state (access token held in memory only)
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [isSigningInDrive, setIsSigningInDrive] = useState(false);
  const [driveAuthNotice, setDriveAuthNotice] = useState<string | null>(null);

  const refreshCapabilities = async (force = false) => {
    try {
      const res = await fetch(apiUrl(force ? '/api/health?force=1' : '/api/health'));
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) return;
      const data = (await res.json()) as { neuralEngine?: NeuralEngineCapabilities };
      if (data.neuralEngine) {
        setNeuralCapabilities(data.neuralEngine);
      }
    } catch {
      // Backend may be waking up or unreachable
    }
  };

  useEffect(() => {
    // Pre-warm remote backend (and trigger HF Space wake-up if configured)
    refreshCapabilities(false);

    const unsubscribe = initDriveAuth(
      (signedInUser, accessToken) => {
        setDriveUser(signedInUser);
        setDriveToken(accessToken);
      },
      () => {
        setDriveUser(null);
        setDriveToken(null);
      }
    );
    return unsubscribe;
  }, []);

  const handleToggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      try {
        localStorage.setItem('kalem-theme', next ? 'dark' : 'light');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleChangeAppLang = (lang: AppLanguage) => {
    setAppLang(lang);
    try {
      localStorage.setItem('kalem-lang', lang);
    } catch {
      // ignore
    }
  };

  const saveSessionToHistory = (session: StudioSession) => {
    setSessions((prev) => {
      const filtered = prev.filter((s) => s.id !== session.id);
      const updated = [session, ...filtered].slice(0, 20);
      try {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // ignore quota errors
      }
      return updated;
    });
  };

  const handleChangeVoiceSample = (val: string) => {
    setUserVoiceSample(val);
    try {
      if (val.trim()) {
        localStorage.setItem(VOICE_SAMPLE_STORAGE_KEY, val);
      } else {
        localStorage.removeItem(VOICE_SAMPLE_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  };

  const handleScanSource = async () => {
    if (!sourceText.trim()) return;
    setIsScanningSource(true);
    setErrorMsg(null);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 60000);
    try {
      const res = await fetch(apiUrl('/api/analyze'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          text: sourceText,
          language: humanizeLang,
          register,
        }),
      });
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        throw new Error(
          appLang === 'tr'
            ? 'Tarama için Açık Kaynak sekmesinden canlı sunucu adresini bağlayın.'
            : 'Connect your live backend URL in the Open Source tab to scan text.'
        );
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Analysis failed');
      setSourceMetricsOverride(data.metrics as StylometricMetrics);
      setSourceFindingsOverride(data.findings as PatternFinding[]);
      setSourceNeuralAudit(data.neuralAudit as NeuralAuditSnapshot | undefined);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setErrorMsg(
          appLang === 'tr'
            ? 'Tarama zaman aşımına uğradı. Hugging Face Space uyanıyor olabilir; birazdan tekrar deneyin.'
            : 'Scan timed out. Your Hugging Face Space may be waking up—please retry shortly.'
        );
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unexpected error while scanning.');
      }
    } finally {
      clearTimeout(timeoutId);
      setIsScanningSource(false);
    }
  };

  const handleRunHumanize = async () => {
    if (!sourceText.trim()) return;
    setIsHumanizing(true);
    setErrorMsg(null);
    setSourceMetricsOverride(undefined);
    setOutputMetricsOverride(undefined);
    setSourceFindingsOverride(undefined);
    setOutputFindingsOverride(undefined);
    setSourceNeuralAudit(undefined);
    setOutputNeuralAudit(undefined);
    setGeneratorModel(undefined);
    setRagContext(undefined);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), engine === 'open' ? 180000 : 110000);

    try {
      const res = await fetch(apiUrl('/api/humanize'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          text: sourceText,
          language: humanizeLang,
          register,
          depth,
          engine,
          preserveCitations,
          userVoiceSample: userVoiceSample.trim() || undefined,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          appLang === 'tr'
            ? 'Statik GitHub Pages ortamında yapay zekâ motoru için Açık Kaynak sekmesinden canlı sunucu adresini bağlayın.'
            : 'Static host detected. Connect your live backend server URL in the Open Source tab to run AI humanization.'
        );
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Humanization failed');
      }
      const typed = data as HumanizeResponse;
      setHumanizedText(typed.humanizedText);
      setSourceMetricsOverride(typed.sourceMetrics);
      setOutputMetricsOverride(typed.outputMetrics);
      setSourceFindingsOverride(typed.sourceFindings);
      setOutputFindingsOverride(typed.outputFindings);
      setSourceNeuralAudit(typed.sourceNeuralAudit);
      setOutputNeuralAudit(typed.outputNeuralAudit);
      setGeneratorModel(typed.generatorModel);
      setChangeNotes(typed.changeNotes || []);
      setRagContext(typed.ragContext);

      saveSessionToHistory({
        id: `${Date.now()}`,
        title: documentTitle.trim() || typed.humanizedText.slice(0, 48),
        sourceText,
        humanizedText: typed.humanizedText,
        language: humanizeLang,
        register,
        depth,
        engine: typed.engineUsed ?? engine,
        preserveCitations,
        sourceMetrics: typed.sourceMetrics,
        outputMetrics: typed.outputMetrics,
        sourceFindings: typed.sourceFindings,
        outputFindings: typed.outputFindings,
        sourceNeuralAudit: typed.sourceNeuralAudit,
        outputNeuralAudit: typed.outputNeuralAudit,
        generatorModel: typed.generatorModel,
        changeNotes: typed.changeNotes,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setErrorMsg(
          appLang === 'tr'
            ? 'İstek zaman aşımına uğradı. Sunucu uyanmış durumda, lütfen tekrar deneyin.'
            : 'Request timed out. The server should now be awake—please try again.'
        );
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unexpected error while humanizing.');
      }
    } finally {
      clearTimeout(timeoutId);
      setIsHumanizing(false);
    }
  };

  const handleRerollParagraph = async (paragraphIndex: number) => {
    const paragraphs = splitParagraphs(humanizedText);
    const target = paragraphs[paragraphIndex];
    if (!target) return;

    setRerollingParagraphIndex(paragraphIndex);
    setErrorMsg(null);
    try {
      const res = await fetch(apiUrl('/api/humanize/paragraph'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paragraph: target,
          language: humanizeLang === 'auto' ? undefined : humanizeLang,
          register,
          engine,
          preserveCitations,
          userVoiceSample: userVoiceSample.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not rewrite paragraph');
      }
      const nextParagraphs = [...paragraphs];
      nextParagraphs[paragraphIndex] = data.rewrittenParagraph;
      setHumanizedText(nextParagraphs.join('\n\n'));
      setOutputMetricsOverride(undefined);
      setOutputFindingsOverride(undefined);
      setOutputNeuralAudit(undefined);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to rewrite paragraph');
    } finally {
      setRerollingParagraphIndex(null);
    }
  };

  const handleUploadFile = async (file: File) => {
    setIsParsingFile(true);
    setErrorMsg(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(apiUrl('/api/documents/parse'), {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not read uploaded document.');
      }
      const baseTitle = file.name.replace(/\.[^/.]+$/, '');
      setDocumentTitle(baseTitle);
      setSourceText(data.extractedText);
      setHumanizedText('');
      setSourceMetricsOverride(undefined);
      setOutputMetricsOverride(undefined);
      setChangeNotes([]);
      setActiveSection('studio');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse document.');
    } finally {
      setIsParsingFile(false);
    }
  };

  const handleLoadSession = (session: StudioSession) => {
    setDocumentTitle(session.title);
    setSourceText(session.sourceText);
    setHumanizedText(session.humanizedText);
    setHumanizeLang(session.language);
    setRegister(session.register);
    setDepth(session.depth);
    if (session.engine) setEngine(session.engine);
    setPreserveCitations(session.preserveCitations);
    setSourceMetricsOverride(session.sourceMetrics);
    setOutputMetricsOverride(session.outputMetrics);
    setSourceFindingsOverride(session.sourceFindings);
    setOutputFindingsOverride(session.outputFindings);
    setSourceNeuralAudit(session.sourceNeuralAudit);
    setOutputNeuralAudit(session.outputNeuralAudit);
    setGeneratorModel(session.generatorModel);
    setChangeNotes(session.changeNotes || []);
    setRagContext(session.ragContext);
    setActiveSection('studio');
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => {
      const updated = prev.filter((s) => s.id !== id);
      try {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  };

  const handleSignInDrive = async () => {
    setIsSigningInDrive(true);
    setDriveAuthNotice(null);
    try {
      const res = await signInWithGoogleDrive();
      if (res) {
        setDriveUser(res.user);
        setDriveToken(res.accessToken);
      }
    } catch {
      setDriveAuthNotice(
        appLang === 'tr'
          ? 'Google oturumu iptal edildi veya açılır pencere engellendi.'
          : 'Google sign-in was cancelled or blocked. Please allow pop-ups and try again.'
      );
    } finally {
      setIsSigningInDrive(false);
    }
  };

  const handleSignOutDrive = async () => {
    await signOutGoogleDrive();
    setDriveUser(null);
    setDriveToken(null);
  };

  const handleDriveTokenExpired = () => {
    clearDriveToken();
    setDriveToken(null);
    setDriveAuthNotice(
      appLang === 'tr'
        ? 'Google Drive oturum süresi doldu. Lütfen yeniden bağlanın.'
        : 'Google Drive session expired. Please sign in again.'
    );
  };

  const t = TRANSLATIONS[appLang];
  const exportableContent = humanizedText.trim() || sourceText.trim();

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F8F6] text-[#18181B] dark:bg-[#0D0D0F] dark:text-[#F4F4F0]">
      <Header
        activeSection={activeSection}
        onNavigate={setActiveSection}
        onOpenExport={() => setIsExportOpen(true)}
        hasExportableText={Boolean(exportableContent)}
        t={t}
      />

      <main className="flex-1">
        {activeSection === 'studio' && (
          <StudioView
            appLang={appLang}
            onChangeAppLang={handleChangeAppLang}
            isDark={isDark}
            onToggleTheme={handleToggleTheme}
            documentTitle={documentTitle}
            onChangeTitle={setDocumentTitle}
            sourceText={sourceText}
            onChangeSourceText={(val) => {
              setSourceText(val);
              setSourceMetricsOverride(undefined);
              setSourceFindingsOverride(undefined);
              setSourceNeuralAudit(undefined);
            }}
            humanizedText={humanizedText}
            onChangeHumanizedText={(val) => {
              setHumanizedText(val);
              setOutputMetricsOverride(undefined);
              setOutputFindingsOverride(undefined);
              setOutputNeuralAudit(undefined);
            }}
            humanizeLang={humanizeLang}
            onChangeHumanizeLang={setHumanizeLang}
            register={register}
            onChangeRegister={setRegister}
            depth={depth}
            onChangeDepth={setDepth}
            engine={engine}
            onChangeEngine={setEngine}
            neuralConfigured={Boolean(neuralCapabilities?.configured)}
            preserveCitations={preserveCitations}
            onChangePreserveCitations={setPreserveCitations}
            userVoiceSample={userVoiceSample}
            onChangeUserVoiceSample={handleChangeVoiceSample}
            isHumanizing={isHumanizing}
            isScanningSource={isScanningSource}
            onScanSource={handleScanSource}
            errorMsg={errorMsg}
            onRunHumanize={handleRunHumanize}
            onUploadFile={handleUploadFile}
            isParsingFile={isParsingFile}
            sourceMetricsOverride={sourceMetricsOverride}
            outputMetricsOverride={outputMetricsOverride}
            sourceFindingsOverride={sourceFindingsOverride}
            outputFindingsOverride={outputFindingsOverride}
            sourceNeuralAudit={sourceNeuralAudit}
            outputNeuralAudit={outputNeuralAudit}
            generatorModel={generatorModel}
            changeNotes={changeNotes}
            ragContext={ragContext}
            onRerollParagraph={handleRerollParagraph}
            rerollingParagraphIndex={rerollingParagraphIndex}
            onOpenSetup={() => setActiveSection('opensource')}
            t={t}
          />
        )}

        {activeSection === 'documents' && (
          <DocumentsView
            appLang={appLang}
            sessions={sessions}
            onLoadSession={handleLoadSession}
            onDeleteSession={handleDeleteSession}
            onUploadFile={handleUploadFile}
            isParsingFile={isParsingFile}
            driveUser={driveUser}
            driveToken={driveToken}
            isSigningInDrive={isSigningInDrive}
            onSignInDrive={handleSignInDrive}
            onDriveTokenExpired={handleDriveTokenExpired}
            t={t}
          />
        )}

        {activeSection === 'extension' && (
          <ExtensionView appLang={appLang} t={t} />
        )}

        {activeSection === 'opensource' && (
          <OpenSourceView
            appLang={appLang}
            neuralCapabilities={neuralCapabilities}
            onRefreshCapabilities={() => refreshCapabilities(true)}
            t={t}
          />
        )}
      </main>

      <footer className="mt-16 border-t border-[#E4E4DF] py-6 dark:border-[#27272A]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-[#6B6B68] sm:flex-row sm:px-6 lg:px-8 dark:text-[#A1A1AA]">
          <p>
            Kalem Studio · MIT Open Source License
          </p>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setActiveSection('extension')}
              className="hover:text-[#18181B] cursor-pointer dark:hover:text-[#F4F4F0]"
            >
              {t.nav.extension}
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('opensource')}
              className="hover:text-[#18181B] cursor-pointer dark:hover:text-[#F4F4F0]"
            >
              {t.nav.opensource}
            </button>
          </div>
        </div>
      </footer>

      <ExportDrawer
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        documentTitle={documentTitle}
        onChangeTitle={setDocumentTitle}
        contentToExport={exportableContent}
        driveUser={driveUser}
        driveToken={driveToken}
        isSigningInDrive={isSigningInDrive}
        driveAuthNotice={driveAuthNotice}
        onSignInDrive={handleSignInDrive}
        onSignOutDrive={handleSignOutDrive}
        onDriveTokenExpired={handleDriveTokenExpired}
        t={t}
      />
    </div>
  );
}
