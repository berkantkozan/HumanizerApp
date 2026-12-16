import { Cloud, FileText, FolderOpen, RefreshCw, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  downloadDriveFileAsBlob,
  listDriveDocuments,
  type DriveFileItem,
} from '../lib/driveAuth';
import type { Translations } from '../lib/i18n';
import type { AppLanguage, StudioSession } from '../shared/types';
import { GoogleSignInButton } from './GoogleSignInButton';

interface DocumentsViewProps {
  appLang: AppLanguage;
  sessions: StudioSession[];
  onLoadSession: (session: StudioSession) => void;
  onDeleteSession: (id: string) => void;
  onUploadFile: (file: File) => Promise<void>;
  isParsingFile: boolean;
  driveUser: User | null;
  driveToken: string | null;
  isSigningInDrive: boolean;
  onSignInDrive: () => Promise<void>;
  onDriveTokenExpired: () => void;
  t: Translations;
}

export function DocumentsView({
  appLang,
  sessions,
  onLoadSession,
  onDeleteSession,
  onUploadFile,
  isParsingFile,
  driveUser,
  driveToken,
  isSigningInDrive,
  onSignInDrive,
  onDriveTokenExpired,
  t,
}: DocumentsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [isLoadingDrive, setIsLoadingDrive] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [importingDriveId, setImportingDriveId] = useState<string | null>(null);

  const fetchDriveFiles = async () => {
    if (!driveToken) return;
    setIsLoadingDrive(true);
    setDriveError(null);
    try {
      const files = await listDriveDocuments(driveToken);
      setDriveFiles(files);
    } catch (err) {
      if (err instanceof Error && err.message === 'UNAUTHORIZED_DRIVE_TOKEN') {
        onDriveTokenExpired();
      } else {
        setDriveError(err instanceof Error ? err.message : 'Failed to load Drive documents.');
      }
    } finally {
      setIsLoadingDrive(false);
    }
  };

  useEffect(() => {
    if (driveToken) {
      fetchDriveFiles();
    } else {
      setDriveFiles([]);
    }
  }, [driveToken]);

  const handleImportDriveFile = async (item: DriveFileItem) => {
    if (!driveToken) return;
    setImportingDriveId(item.id);
    setDriveError(null);
    try {
      const { blob, fileName, mimeType } = await downloadDriveFileAsBlob(driveToken, item);
      const file = new File([blob], fileName, { type: mimeType });
      await onUploadFile(file);
    } catch (err) {
      if (err instanceof Error && err.message === 'UNAUTHORIZED_DRIVE_TOKEN') {
        onDriveTokenExpired();
      } else {
        setDriveError(err instanceof Error ? err.message : 'Could not import Drive file.');
      }
    } finally {
      setImportingDriveId(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="border-b border-[#E4E4DF] pb-6 dark:border-[#27272A]">
        <h1 className="font-display text-3xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
          {t.documentsView.title}
        </h1>
        <p className="mt-2 max-w-2xl text-base text-[#52525B] dark:text-[#A1A1AA]">
          {t.documentsView.subtitle}
        </p>
      </div>

      {/* Upload Zone */}
      <div className="mt-8 rounded-xl border border-dashed border-[#D4D4D0] bg-[#FFFFFF] p-8 text-center dark:border-[#3F3F46] dark:bg-[#151518]">
        <Upload className="mx-auto h-8 w-8 text-[#1D4ED8] dark:text-[#3B82F6]" aria-hidden="true" />
        <h2 className="mt-3 font-display text-xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
          {t.documentsView.uploadZoneTitle}
        </h2>
        <p className="mt-1.5 text-sm text-[#6B6B68] dark:text-[#A1A1AA]">
          {t.documentsView.uploadZoneDesc}
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.txt,.md"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) await onUploadFile(file);
            e.target.value = '';
          }}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isParsingFile}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-50 cursor-pointer dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
        >
          <FolderOpen className="h-4 w-4" aria-hidden="true" />
          <span>{isParsingFile ? t.editor.parsingFile : t.documentsView.browseFiles}</span>
        </button>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-2">
        {/* Recent Local Sessions */}
        <section className="rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] p-6 dark:border-[#27272A] dark:bg-[#151518]">
          <h2 className="font-display text-xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
            {t.documentsView.recentSessionsTitle}
          </h2>

          {sessions.length === 0 ? (
            <p className="mt-4 text-sm leading-relaxed text-[#6B6B68] dark:text-[#A1A1AA]">
              {t.documentsView.emptySessions}
            </p>
          ) : (
            <div className="mt-4 divide-y divide-[#E4E4DF] dark:divide-[#27272A]">
              {sessions.map((session) => (
                <div
                  key={session.id}
                  className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[#18181B] dark:text-[#F4F4F0]">
                      {session.title || session.sourceText.slice(0, 48)}
                    </p>
                    <p className="mt-0.5 flex items-center gap-2 text-xs text-[#6B6B68] font-mono-tabular dark:text-[#A1A1AA]">
                      <span>{new Date(session.updatedAt).toLocaleDateString(appLang === 'tr' ? 'tr-TR' : 'en-US')}</span>
                      <span aria-hidden="true">·</span>
                      <span>{session.register}</span>
                      {session.outputMetrics && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#15803D] dark:text-[#4ADE80]">
                            {session.outputMetrics.estimatedAiSignalPct}% AI
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onLoadSession(session)}
                      className="rounded-lg border border-[#E4E4DF] px-3 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8] cursor-pointer dark:border-[#27272A] dark:text-[#F4F4F0] dark:hover:border-[#3B82F6] dark:hover:text-[#93C5FD]"
                    >
                      {t.documentsView.openInStudio}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSession(session.id)}
                      aria-label={t.documentsView.deleteSession}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#6B6B68] transition-colors hover:text-[#B91C1C] cursor-pointer dark:text-[#A1A1AA] dark:hover:text-[#F87171]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Google Drive Documents */}
        <section className="rounded-xl border border-[#E4E4DF] bg-[#FFFFFF] p-6 dark:border-[#27272A] dark:bg-[#151518]">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
                {t.documentsView.driveImportTitle}
              </h2>
              <p className="mt-1 text-sm text-[#6B6B68] dark:text-[#A1A1AA]">
                {t.documentsView.driveImportDesc}
              </p>
            </div>
            {driveToken && (
              <button
                type="button"
                onClick={fetchDriveFiles}
                disabled={isLoadingDrive}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E4DF] px-3 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#F8F8F6] cursor-pointer dark:border-[#27272A] dark:text-[#F4F4F0] dark:hover:bg-[#1E1E24]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoadingDrive ? 'animate-spin' : ''}`} />
                <span>{t.documentsView.refreshDrive}</span>
              </button>
            )}
          </div>

          {!driveUser || !driveToken ? (
            <div className="mt-6 flex flex-col items-start gap-4 rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] p-5 dark:border-[#27272A] dark:bg-[#0D0D0F]">
              <div className="flex items-center gap-2.5 text-sm font-medium text-[#18181B] dark:text-[#F4F4F0]">
                <Cloud className="h-4 w-4 text-[#1D4ED8] dark:text-[#3B82F6]" />
                <span>{t.documentsView.connectDrive}</span>
              </div>
              <GoogleSignInButton onClick={onSignInDrive} disabled={isSigningInDrive} />
            </div>
          ) : (
            <div className="mt-4">
              {driveError && (
                <p className="mb-3 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">{driveError}</p>
              )}
              {isLoadingDrive ? (
                <div className="space-y-3 py-2">
                  <div className="h-10 animate-pulse rounded bg-[#F2F2EE] dark:bg-[#27272A]" />
                  <div className="h-10 animate-pulse rounded bg-[#F2F2EE] dark:bg-[#27272A]" />
                </div>
              ) : driveFiles.length === 0 ? (
                <p className="py-4 text-sm text-[#6B6B68] dark:text-[#A1A1AA]">
                  {appLang === 'tr'
                    ? 'Bu uygulama ile oluşturulan veya açılan henüz bir Drive belgesi bulunamadı.'
                    : 'No compatible Google Drive files found yet for this app.'}
                </p>
              ) : (
                <div className="divide-y divide-[#E4E4DF] dark:divide-[#27272A]">
                  {driveFiles.map((file) => (
                    <div
                      key={file.id}
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <FileText className="h-4 w-4 shrink-0 text-[#6B6B68] dark:text-[#A1A1AA]" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#18181B] dark:text-[#F4F4F0]">
                            {file.name}
                          </p>
                          {file.modifiedTime && (
                            <p className="text-xs text-[#6B6B68] font-mono-tabular dark:text-[#A1A1AA]">
                              {new Date(file.modifiedTime).toLocaleDateString()}
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleImportDriveFile(file)}
                        disabled={importingDriveId === file.id}
                        className="rounded-lg border border-[#E4E4DF] px-3 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8] disabled:opacity-50 cursor-pointer dark:border-[#27272A] dark:text-[#F4F4F0] dark:hover:border-[#3B82F6] dark:hover:text-[#93C5FD]"
                      >
                        {importingDriveId === file.id ? '...' : t.documentsView.importFromDrive}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
