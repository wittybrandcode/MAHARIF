import {
  ArrowClockwise,
  CheckCircle,
  DownloadSimple,
  ShieldCheck,
  WarningCircle,
} from '@phosphor-icons/react';
import { useUiLocale } from '../../i18n/uiLocale';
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
  const totalBytes = state.progress?.totalBytes ?? null;
  const hasByteTotals = totalBytes !== null && totalBytes > 1024;

  const errorGuidance =
    state.errorKind === 'network'
      ? tr(
          'Check your internet connection or network firewall, then click Retry Update.',
          'تحقق من اتصالك بالإنترنت أو إعدادات الشبكة ثم اضغط إعادة المحاولة.',
        )
      : state.errorKind === 'integrity'
        ? tr(
            'The downloaded installer failed security verification and was discarded. Try again or download manually from GitHub Releases.',
            'لم يجتز ملف التثبيت التحقق الأمني وتم حذفه لحمايتك. أعد المحاولة أو حمّله يدوياً من إصدارات GitHub.',
          )
        : state.errorKind === 'precheck'
          ? tr(
              'Could not save a safety backup of your active project before updating. Save your project first, then retry.',
              'تعذّر حفظ نسخة احتياطية لمشروعك الحالي قبل التحديث. احفظ مشروعك أولاً ثم أعد المحاولة.',
            )
          : tr(
              'No changes were installed. You can safely retry the update.',
              'لم يتم تثبيت أي تغييرات. يمكنك إعادة المحاولة بأمان.',
            );

  return (
    <StudioModal
      open={open && Boolean(update)}
      onClose={isDownloading ? () => undefined : onClose}
      dismissible={!isDownloading}
      showCloseButton={!isDownloading}
      dir={isRtl ? 'rtl' : 'ltr'}
      titleId="desktop-update-modal-title"
      title={tr('MAHARIF Desktop Update Available', 'يتوفر تحديث جديد لتطبيق محارف')}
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
      panelClassName="!max-w-[480px]"
      footer={
        update ? (
          <>
            <button
              type="button"
              disabled={isDownloading}
              onClick={onSkipVersion}
              className="h-8 px-2.5 text-[11.5px] text-ink-muted hover:text-ink-bright disabled:opacity-40 transition-colors cursor-pointer"
            >
              {tr('Skip this version', 'تخطي هذا الإصدار')}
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
                      ? tr('Retry Update', 'إعادة المحاولة')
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
            <div className="flex items-center justify-between gap-3 px-3 py-2.5 bg-surface-base border border-line-subtle">
              <div>
                <div className="text-[10.5px] text-ink-muted">
                  {tr('Current Version', 'الإصدار الحالي')}
                </div>
                <div dir="ltr" className="text-xs font-mono text-ink-secondary tabular-nums mt-0.5">
                  v{update.currentVersion}
                </div>
              </div>
              <span aria-hidden="true" className="text-ink-dim font-mono text-xs">
                →
              </span>
              <div className="text-end">
                <div className="text-[10.5px] text-ink-muted">
                  {tr('New Release', 'الإصدار الجديد')}
                </div>
                <div dir="ltr" className="text-xs font-mono font-semibold text-accent-soft tabular-nums mt-0.5">
                  v{update.version}
                </div>
              </div>
            </div>

            {update.notes.trim().length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-ink-secondary">
                  {tr('Release Highlights', 'أبرز ما في هذا الإصدار')}
                </div>
                <div className="max-h-[150px] overflow-y-auto px-3 py-2.5 bg-surface-well border border-line-subtle text-xs text-ink-secondary leading-relaxed whitespace-pre-wrap">
                  {update.notes}
                </div>
              </div>
            )}

            <div className="flex items-start gap-2 px-3 py-2 bg-surface-base border border-line-subtle text-[11px] text-ink-muted">
              <ShieldCheck weight="duotone" className="w-4 h-4 text-accent-primary shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                {tr(
                  'Downloaded directly from official GitHub Releases over HTTPS with integrity verification. Your active project is automatically snapshotted, upgraded silently in place, and MAHARIF restarts automatically.',
                  'يُحمّل التحديث مباشرة من إصدارات GitHub الرسمية عبر HTTPS مع التحقق من سلامة الملف. سيُحفظ مشروعك تلقائياً ويُثبّت التحديث بصمت ويعيد محارف التشغيل دون إعادة تنصيب يدوية.',
                )}
              </p>
            </div>

            {typeof autoCheckEnabled === 'boolean' && onToggleAutoCheck && !isDownloading && !isReady && (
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
                    'Automatically check for updates on startup (uncheck to stay on this version)',
                    'فحص التحديثات تلقائياً عند كل تشغيل (أزل العلامة للامتناع عن التنبيهات التلقائية)',
                  )}
                </span>
              </label>
            )}

            {isDownloading && (
              <div className="space-y-1.5" data-testid="desktop-update-progress">
                <div className="flex items-center justify-between gap-2 text-[11px] text-ink-secondary">
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <ArrowClockwise weight="bold" className="w-3.5 h-3.5 animate-spin text-accent-primary shrink-0" />
                    <span className="truncate">
                      {tr('Downloading update directly from GitHub…', 'جارٍ تحميل التحديث مباشرة من GitHub…')}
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

            {isReady && (
              <div className="flex items-center gap-2 px-3 py-2 bg-accent-surface border border-accent-border text-xs text-accent-soft">
                <CheckCircle weight="fill" className="w-4 h-4 shrink-0" />
                <span>
                  {tr(
                    'Update verified. Installing silently & restarting MAHARIF…',
                    'تم التحقق من التحديث. جارٍ التثبيت الصامت وإعادة تشغيل محارف تلقائياً…',
                  )}
                </span>
              </div>
            )}

            {isError && state.errorMessage && (
              <div
                role="alert"
                data-testid="desktop-update-error"
                className="flex items-start gap-2 px-3 py-2 bg-status-danger-surface border border-status-danger-border text-xs text-status-danger-soft"
              >
                <WarningCircle weight="fill" className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <div>{state.errorMessage}</div>
                  <div className="text-[11px] opacity-90">{errorGuidance}</div>
                </div>
              </div>
            )}
          </div>
      )}
    </StudioModal>
  );
}
