import { CloudUpload, ExternalLink, FileText, FileType, X, CheckCircle2, AlertCircle } from 'lucide-react';
import { useState } from 'react';
import type { User } from 'firebase/auth';
import type { Translations } from '../lib/i18n';
import { apiUrl } from '../lib/api';
import { uploadFileToGoogleDrive } from '../lib/driveAuth';
import { GoogleSignInButton } from './GoogleSignInButton';

interface ExportDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  documentTitle: string;
  onChangeTitle: (title: string) => void;
  contentToExport: string;
  driveUser: User | null;
  driveToken: string | null;
  isSigningInDrive: boolean;
  driveAuthNotice: string | null;
  onSignInDrive: () => Promise<void>;
  onSignOutDrive: () => Promise<void>;
  onDriveTokenExpired: () => void;
  t: Translations;
}

export function ExportDrawer({
  isOpen,
  onClose,
  documentTitle,
  onChangeTitle,
  contentToExport,
  driveUser,
  driveToken,
  isSigningInDrive,
  driveAuthNotice,
  onSignInDrive,
  onSignOutDrive,
  onDriveTokenExpired,
  t,
}: ExportDrawerProps) {
  const [downloadingFormat, setDownloadingFormat] = useState<'docx' | 'pdf' | 'txt' | null>(null);
  const [driveFormat, setDriveFormat] = useState<'docx' | 'pdf' | 'txt'>('docx');
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isUploadingDrive, setIsUploadingDrive] = useState(false);
  const [driveResult, setDriveResult] = useState<{ name: string; webViewLink?: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const effectiveTitle = documentTitle.trim() || 'kalem-humanized-document';

  const handleLocalDownload = async (format: 'docx' | 'pdf' | 'txt') => {
    setErrorMsg(null);
    setDownloadingFormat(format);
    const slug =
      effectiveTitle
        .toLowerCase()
        .replace(/[^a-z0-9ğüşöçıİĞÜŞÖÇ\s-]/gi, '')
        .replace(/\s+/g, '-')
        .slice(0, 60) || 'kalem-humanized';

    try {
      if (format === 'txt') {
        const txtBlob = new Blob([contentToExport], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(txtBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${slug}.txt`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        return;
      }

      const res = await fetch(apiUrl('/api/documents/export'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format,
          title: effectiveTitle,
          content: contentToExport,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Export failed' }));
        throw new Error(err.error || 'Export failed');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloadingFormat(null);
    }
  };

  const handleConfirmedDriveUpload = async () => {
    if (!driveToken) return;
    setShowConfirmModal(false);
    setErrorMsg(null);
    setDriveResult(null);
    setIsUploadingDrive(true);

    try {
      const exportRes = await fetch(apiUrl('/api/documents/export'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format: driveFormat,
          title: effectiveTitle,
          content: contentToExport,
          asBase64: true,
        }),
      });
      if (!exportRes.ok) {
        const err = await exportRes.json().catch(() => ({ error: 'Export preparation failed' }));
        throw new Error(err.error || 'Export preparation failed');
      }
      const { fileName, mimeType, base64 } = (await exportRes.json()) as {
        fileName: string;
        mimeType: string;
        base64: string;
      };

      const uploaded = await uploadFileToGoogleDrive({
        accessToken: driveToken,
        fileName,
        mimeType,
        base64Content: base64,
      });

      setDriveResult({ name: uploaded.name, webViewLink: uploaded.webViewLink });
    } catch (err) {
      if (err instanceof Error && err.message === 'UNAUTHORIZED_DRIVE_TOKEN') {
        onDriveTokenExpired();
        setErrorMsg('Google Drive session expired. Please sign in again.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Google Drive upload failed');
      }
    } finally {
      setIsUploadingDrive(false);
    }
  };

  const predictedDriveFilename = `${effectiveTitle}.${driveFormat}`;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={t.exportDrawer.title}
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#E4E4DF] bg-[#FFFFFF] dark:border-[#27272A] dark:bg-[#151518]">
        <div className="flex items-start justify-between gap-4 border-b border-[#E4E4DF] px-6 py-5 dark:border-[#27272A]">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#18181B] dark:text-[#F4F4F0]">
              {t.exportDrawer.title}
            </h2>
            <p className="mt-1 text-sm text-[#6B6B68] dark:text-[#A1A1AA]">
              {t.exportDrawer.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export drawer"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E4E4DF] text-[#6B6B68] transition-colors hover:text-[#18181B] cursor-pointer dark:border-[#27272A] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-8 overflow-y-auto px-6 py-6">
          <div>
            <label
              htmlFor="export-file-name"
              className="block text-sm font-medium text-[#18181B] dark:text-[#F4F4F0]"
            >
              {t.exportDrawer.fileNameLabel}
            </label>
            <input
              id="export-file-name"
              type="text"
              value={documentTitle}
              onChange={(e) => onChangeTitle(e.target.value)}
              placeholder="kalem-humanized-document"
              className="mt-2 w-full rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] px-3.5 py-2.5 text-sm text-[#18181B] focus:border-[#1D4ED8] focus:outline-none dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#F4F4F0] dark:focus:border-[#3B82F6]"
            />
          </div>

          <section>
            <h3 className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F0]">
              {t.exportDrawer.localDownloads}
            </h3>
            <div className="mt-3 space-y-2.5">
              <button
                type="button"
                onClick={() => handleLocalDownload('docx')}
                disabled={downloadingFormat !== null}
                className="flex w-full items-center justify-between rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] px-4 py-3 text-sm font-medium text-[#18181B] transition-colors hover:border-[#1D4ED8] hover:bg-white disabled:opacity-50 cursor-pointer dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#F4F4F0] dark:hover:border-[#3B82F6] dark:hover:bg-[#1C1C21]"
              >
                <span className="flex items-center gap-3">
                  <FileText className="h-4 w-4 text-[#1D4ED8] dark:text-[#3B82F6]" />
                  <span>{t.exportDrawer.downloadDocx}</span>
                </span>
                <span className="font-mono-tabular text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
                  {downloadingFormat === 'docx' ? '...' : '.docx'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleLocalDownload('pdf')}
                disabled={downloadingFormat !== null}
                className="flex w-full items-center justify-between rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] px-4 py-3 text-sm font-medium text-[#18181B] transition-colors hover:border-[#1D4ED8] hover:bg-white disabled:opacity-50 cursor-pointer dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#F4F4F0] dark:hover:border-[#3B82F6] dark:hover:bg-[#1C1C21]"
              >
                <span className="flex items-center gap-3">
                  <FileType className="h-4 w-4 text-[#1D4ED8] dark:text-[#3B82F6]" />
                  <span>{t.exportDrawer.downloadPdf}</span>
                </span>
                <span className="font-mono-tabular text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
                  {downloadingFormat === 'pdf' ? '...' : '.pdf'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleLocalDownload('txt')}
                disabled={downloadingFormat !== null}
                className="flex w-full items-center justify-between rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] px-4 py-3 text-sm font-medium text-[#18181B] transition-colors hover:border-[#1D4ED8] hover:bg-white disabled:opacity-50 cursor-pointer dark:border-[#27272A] dark:bg-[#0D0D0F] dark:text-[#F4F4F0] dark:hover:border-[#3B82F6] dark:hover:bg-[#1C1C21]"
              >
                <span className="flex items-center gap-3">
                  <FileText className="h-4 w-4 text-[#6B6B68] dark:text-[#A1A1AA]" />
                  <span>{t.exportDrawer.downloadTxt}</span>
                </span>
                <span className="font-mono-tabular text-xs text-[#6B6B68] dark:text-[#A1A1AA]">
                  {downloadingFormat === 'txt' ? '...' : '.txt'}
                </span>
              </button>
            </div>
          </section>

          <section className="border-t border-[#E4E4DF] pt-6 dark:border-[#27272A]">
            <h3 className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F0]">
              {t.exportDrawer.cloudStorage}
            </h3>

            {!driveUser || !driveToken ? (
              <div className="mt-3 space-y-4">
                <p className="text-sm leading-relaxed text-[#6B6B68] dark:text-[#A1A1AA]">
                  {t.exportDrawer.driveSignedOutDesc}
                </p>
                <GoogleSignInButton
                  onClick={onSignInDrive}
                  disabled={isSigningInDrive}
                />
                {driveAuthNotice && (
                  <p className="text-xs text-[#B45309] dark:text-[#F59E0B]">{driveAuthNotice}</p>
                )}
              </div>
            ) : (
              <div className="mt-3 space-y-4">
                <div className="flex items-center justify-between gap-3 rounded-lg border border-[#E4E4DF] bg-[#F8F8F6] px-3.5 py-2.5 text-xs dark:border-[#27272A] dark:bg-[#0D0D0F]">
                  <div className="min-w-0 truncate text-[#6B6B68] dark:text-[#A1A1AA]">
                    {t.exportDrawer.driveConnectedAs}{' '}
                    <span className="font-medium text-[#18181B] dark:text-[#F4F4F0]">
                      {driveUser.email || driveUser.displayName}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onSignOutDrive}
                    className="shrink-0 font-medium text-[#1D4ED8] hover:underline cursor-pointer dark:text-[#3B82F6]"
                  >
                    {t.exportDrawer.signOut}
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6B6B68] dark:text-[#A1A1AA]">
                    {t.exportDrawer.formatForDrive}
                  </label>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {(['docx', 'pdf', 'txt'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setDriveFormat(fmt)}
                        className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                          driveFormat === fmt
                            ? 'border-[#1D4ED8] bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#3B82F6] dark:bg-[#3B82F6]/15 dark:text-[#93C5FD]'
                            : 'border-[#E4E4DF] text-[#6B6B68] hover:text-[#18181B] dark:border-[#27272A] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F0]'
                        }`}
                      >
                        .{fmt}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowConfirmModal(true)}
                  disabled={isUploadingDrive}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-50 cursor-pointer dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
                >
                  <CloudUpload className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isUploadingDrive ? '...' : t.exportDrawer.saveToDrive}
                  </span>
                </button>
              </div>
            )}

            {driveResult && (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#15803D]/30 bg-[#15803D]/10 p-3.5 text-sm text-[#15803D] dark:border-[#22C55E]/30 dark:bg-[#22C55E]/10 dark:text-[#4ADE80]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{t.exportDrawer.driveSuccess}</p>
                  <p className="mt-0.5 truncate text-xs opacity-90">{driveResult.name}</p>
                  {driveResult.webViewLink && (
                    <a
                      href={driveResult.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold underline"
                    >
                      <span>{t.exportDrawer.openInDrive}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#B91C1C]/30 bg-[#B91C1C]/10 p-3.5 text-sm text-[#B91C1C] dark:border-[#EF4444]/30 dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>{errorMsg}</p>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Mandatory User Confirmation Dialog before writing to Google Drive */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-sm rounded-xl border border-[#E4E4DF] bg-white p-6 dark:border-[#27272A] dark:bg-[#151518]">
            <h3 className="font-display text-lg font-semibold text-[#18181B] dark:text-[#F4F4F0]">
              {t.exportDrawer.confirmDriveTitle}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#6B6B68] dark:text-[#A1A1AA]">
              <span className="font-medium text-[#18181B] dark:text-[#F4F4F0]">
                {predictedDriveFilename}
              </span>{' '}
              {t.exportDrawer.confirmDriveDesc}
            </p>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="rounded-lg border border-[#E4E4DF] px-4 py-2 text-sm font-medium text-[#18181B] hover:bg-[#F8F8F6] cursor-pointer dark:border-[#27272A] dark:text-[#F4F4F0] dark:hover:bg-[#1C1C21]"
              >
                {t.exportDrawer.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmedDriveUpload}
                className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] cursor-pointer dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
              >
                {t.exportDrawer.confirmSave}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
