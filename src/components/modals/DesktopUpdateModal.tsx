import {
  ArrowClockwise,
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  DownloadSimple,
  ShieldCheck,
  WarningCircle,
} from '@phosphor-icons/react';
import { useMemo } from 'react';
import { useUiLocale } from '../../i18n/uiLocale';
import {
  formatUpdatePubDate,
  formatUpdateSize,
  parseDesktopUpdateHighlights,
} from '../../services/desktopUpdateNotes';
import type { DesktopUpdateState } from '../../services/desktopUpdaterService';
import { StudioModal } from '../ui/StudioModal';

interface DesktopUpdateModalProps {
  open: boolean;
  state: DesktopUpdateState;
  autoCheckEnabled?: boolean;
  onToggleAutoCheck?: (enabled: boolean) => void;
  onClose: () => void;
  onInstallNow: () => void;
  onCancelDownload?: () => void;
  onSkipVersion: () => void;
}

function formatMegabytes(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

export function DesktopUpdateModal({
  open,
  state,
  autoCheckEnabled,
  onToggleAutoCheck,
  onClose,
  onInstallNow,
  onCancelDownload,
  onSkipVersion,
}: DesktopUpdateModalProps) {
  const { locale, tr } = useUiLocale();
  const isRtl = locale === 'ar';
  const update = state.update;
  const isDownloading = state.phase === 'downloading';
  const isReady = state.phase === 'readyToRestart';
  const isError = state.phase === 'error';
  const progressPct = Math.max(0, Math.min(100, Math.round(state.progress?.percent ?? 0)));
  const downloadedBytes = state.progress?.downloadedBytes ?? 0;
  const totalBytes = state.progress?.totalBytes ?? update?.downloadSizeBytes ?? null;
  const hasByteTotals = totalBytes !== null && totalBytes > 1024;

  const highlights = useMemo(
    () => (update ? parseDesktopUpdateHighlights(update.notes, update.version, locale) : []),
    [update, locale],
  );
  const formattedDate = useMemo(
    () => formatUpdatePubDate(update?.pubDate, locale),
    [update?.pubDate, locale],
  );
  const formattedSize = useMemo(
    () => formatUpdateSize(update?.downloadSizeBytes),
    [update?.downloadSizeBytes],
  );

  const errorGuidance =
    state.errorKind === 'network'
      ? tr(
          'Check your internet connection and click Retry.',
          'تحقق من اتصالك بالإنترنت ثم اضغط إعادة المحاولة.',
        )
      : state.errorKind === 'integrity'
        ? tr(
            'Security verification failed and the file was discarded. Please retry.',
            'فشل التحقق الأمني وتم حذف الملف. يرجى إعادة المحاولة.',
          )
        : state.errorKind === 'precheck'
          ? tr(
              'Save your active project manually first, then retry.',
              'احفظ مشروعك الحالي يدوياً أولاً ثم أعد المحاولة.',
            )
          : tr(
              'No changes were installed. You can safely retry.',
              'لم يتم تثبيت أي تغييرات. يمكنك إعادة المحاولة بأمان.',
            );

  const DirectionArrow = isRtl ? ArrowLeft : ArrowRight;

  return (
    <StudioModal
      open={open && Boolean(update)}
      onClose={isDownloading ? () => undefined : onClose}
      dismissible={!isDownloading}
      showCloseButton={!isDownloading}
      dir={isRtl ? 'rtl' : 'ltr'}
      titleId="desktop-update-modal-title"
      title={tr('Update Available', 'تحديث جديد متاح')}
      closeLabel={tr('Close', 'إغلاق')}
      icon={
        <img
          src="/icon.svg"
          alt=""
          aria-hidden="true"
          width={16}
          height={16}
          className="w-4 h-4 shrink-0 select-none"
        />
      }
      testId="desktop-update-modal"
      panelClassName="!max-w-[440px]"
      footer={
        update ? (
          <>
            <button
              type="button"
              disabled={isDownloading}
              onClick={onSkipVersion}
              className="h-8 px-2 text-[11.5px] text-ink-muted hover:text-ink-bright disabled:opacity-40 transition-colors cursor-pointer"
            >
              {tr('Skip version', 'تخطي الإصدار')}
            </button>

            <div className="flex items-center gap-2">
              {isDownloading && onCancelDownload ? (
                <button
                  type="button"
                  data-testid="desktop-update-cancel-btn"
                  onClick={onCancelDownload}
                  className="h-8 px-3 text-xs studio-btn cursor-pointer"
                >
                  {tr('Cancel Download', 'إلغاء التحميل')}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isDownloading}
                  onClick={onClose}
                  className="h-8 px-3 text-xs studio-btn disabled:opacity-40 cursor-pointer"
                >
                  {tr('Later', 'لاحقاً')}
                </button>
              )}
              <button
                type="button"
                data-testid="desktop-update-install-btn"
                disabled={isDownloading || isReady}
                onClick={onInstallNow}
                className="h-8 px-3.5 inline-flex items-center gap-1.5 text-xs studio-btn-primary disabled:opacity-50 cursor-pointer"
              >
                <DownloadSimple weight="bold" className="w-3.5 h-3.5" />
                <span>
                  {isDownloading
                    ? tr('Updating…', 'جارٍ التحديث…')
                    : isError
                      ? tr('Retry', 'إعادة المحاولة')
                      : tr('Update & Restart', 'تحديث وإعادة التشغيل')}
                </span>
              </button>
            </div>
          </>
        ) : undefined
      }
    >
      {update && (
        <div className="p-5 space-y-4 bg-surface-base overflow-y-auto">
          {/* Compact Version Transition & Release Metadata */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-line-subtle">
            <div className="inline-flex items-center gap-2">
              <span
                dir="ltr"
                className="text-xs font-mono text-ink-muted tabular-nums"
                title={tr('Current version', 'الإصدار الحالي')}
              >
                v{update.currentVersion}
              </span>
              <DirectionArrow
                aria-hidden="true"
                weight="bold"
                className="w-3.5 h-3.5 text-ink-dim shrink-0"
              />
              <span
                dir="ltr"
                className="text-sm font-mono font-semibold text-accent-soft tabular-nums"
                title={tr('New version', 'الإصدار الجديد')}
              >
                v{update.version}
              </span>
            </div>

            {(formattedDate || formattedSize) && (
              <div className="flex items-center gap-1.5 text-[11px] text-ink-muted tabular-nums">
                {formattedDate && <span>{formattedDate}</span>}
                {formattedDate && formattedSize && (
                  <span aria-hidden="true" className="text-ink-dim">
                    ·
                  </span>
                )}
                {formattedSize && <span dir="ltr" className="font-mono">{formattedSize}</span>}
              </div>
            )}
          </div>

          {/* Clean, Scannable Release Highlights */}
          <div className="space-y-2" data-testid="desktop-update-highlights">
            <div className="text-[11px] font-semibold text-ink-secondary">
              {tr("What's New", 'ما الجديد')}
            </div>
            <ul className="max-h-[168px] overflow-y-auto space-y-2 text-xs text-ink-secondary leading-relaxed">
              {highlights.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 bg-accent-primary shrink-0 mt-[7px]"
                  />
                  <span dir="auto" className="min-w-0 flex-1">
                    {item}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* Active Download Progress */}
          {isDownloading && (
            <div
              className="space-y-1.5 pt-1"
              data-testid="desktop-update-progress"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] text-ink-secondary">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <ArrowClockwise
                    weight="bold"
                    className="w-3.5 h-3.5 animate-spin text-accent-primary shrink-0"
                  />
                  <span className="truncate">
                    {tr('Downloading update…', 'جارٍ تحميل التحديث…')}
                  </span>
                </span>
                <span dir="ltr" className="font-mono tabular-nums text-accent-soft shrink-0">
                  {hasByteTotals
                    ? `${formatMegabytes(downloadedBytes)} / ${formatMegabytes(totalBytes)} MB · ${progressPct}%`
                    : `${progressPct}%`}
                </span>
              </div>
              <div className="h-1.5 w-full bg-surface-well border border-line-subtle overflow-hidden">
                <div
                  className="h-full bg-accent-primary transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Ready To Restart Confirmation */}
          {isReady && (
            <div className="flex items-center gap-2 px-3 py-2 bg-accent-surface border border-accent-border text-xs text-accent-soft">
              <CheckCircle weight="fill" className="w-4 h-4 shrink-0" />
              <span>
                {tr(
                  'Download verified — installing and restarting…',
                  'تم التحقق من التحديث — جارٍ التثبيت وإعادة التشغيل…',
                )}
              </span>
            </div>
          )}

          {/* Error & Recovery Guidance */}
          {isError && state.errorMessage && (
            <div
              role="alert"
              data-testid="desktop-update-error"
              className="flex items-start gap-2 px-3 py-2 bg-status-danger-surface border border-status-danger-border text-xs text-status-danger-soft"
            >
              <WarningCircle weight="fill" className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-0.5 min-w-0">
                <div dir="auto">{state.errorMessage}</div>
                <div className="text-[11px] opacity-90">{errorGuidance}</div>
              </div>
            </div>
          )}

          {/* Quiet Reassurance + Auto-Check Toggle */}
          {!isDownloading && !isReady && (
            <div className="pt-3 border-t border-line-subtle space-y-2.5">
              <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                <ShieldCheck weight="duotone" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
                <span>
                  {tr(
                    'Your active project is saved automatically before restarting.',
                    'سيُحفظ مشروعك تلقائياً قبل التثبيت وإعادة التشغيل.',
                  )}
                </span>
              </div>

              {typeof autoCheckEnabled === 'boolean' && onToggleAutoCheck && (
                <label className="flex items-center gap-2 text-[11px] text-ink-muted hover:text-ink-secondary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    data-testid="desktop-update-autocheck-toggle"
                    checked={autoCheckEnabled}
                    onChange={(e) => onToggleAutoCheck(e.target.checked)}
                    className="accent-accent-primary w-3.5 h-3.5 rounded-none cursor-pointer shrink-0"
                  />
                  <span>
                    {tr(
                      'Check for updates automatically on startup',
                      'فحص التحديثات تلقائياً عند التشغيل',
                    )}
                  </span>
                </label>
              )}
            </div>
          )}
        </div>
      )}
    </StudioModal>
  );
}
