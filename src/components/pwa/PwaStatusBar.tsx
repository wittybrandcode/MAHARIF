import { ArrowsClockwise, WifiSlash, X } from '@phosphor-icons/react';
import { useUiLocale } from '../../i18n/uiLocale';
import { useOnlineStatus } from '../../services/useOnlineStatus';

interface PwaStatusBarProps {
  updateAvailable: boolean;
  onApplyUpdate: () => void;
  onDismissUpdate: () => void;
}

export function PwaStatusBar({
  updateAvailable,
  onApplyUpdate,
  onDismissUpdate,
}: PwaStatusBarProps) {
  const { locale, tr } = useUiLocale();
  const isOnline = useOnlineStatus();

  if (isOnline && !updateAvailable) {
    return null;
  }

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="fixed bottom-11 start-4 z-50 flex flex-col gap-2 max-w-[360px]"
    >
      {!isOnline && (
        <div
          data-testid="pwa-offline-indicator"
          role="status"
          className="flex items-center gap-2 px-3 py-2 bg-[#202328] border border-[#494F5C] text-[#DCE0E8] rounded-none shadow-xl text-xs font-semibold"
        >
          <WifiSlash weight="fill" className="w-3.5 h-3.5 text-[#8CC63F] shrink-0" />
          <span>
            {tr(
              'Offline Mode — Local Studio & WASM Shaper Active',
              'وضع عدم الاتصال — الاستوديو المحلي يعمل بكفاءة',
            )}
          </span>
        </div>
      )}

      {updateAvailable && (
        <div
          data-testid="pwa-update-banner"
          role="status"
          className="flex items-center justify-between gap-2.5 px-3 py-2 bg-[#242830] border border-[#8CC63F] text-[#DCE0E8] rounded-none shadow-xl text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ArrowsClockwise weight="fill" className="w-3.5 h-3.5 text-[#8CC63F] shrink-0" />
            <span className="truncate">
              {tr(
                'A studio update is ready.',
                'تتوفر نسخة محدثة من الاستوديو.',
              )}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="pwa-apply-update-btn"
              onClick={onApplyUpdate}
              className="px-2.5 py-1 text-[11px] studio-btn-primary cursor-pointer"
            >
              {tr('Reload', 'تحديث')}
            </button>
            <button
              type="button"
              data-testid="pwa-dismiss-update-btn"
              onClick={onDismissUpdate}
              aria-label={tr('Dismiss update notice', 'تأجيل التحديث')}
              className="p-1 studio-btn cursor-pointer"
            >
              <X weight="bold" className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
