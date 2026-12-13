import { useState } from 'react';
import { DownloadSimple, ShareFat, X } from '@phosphor-icons/react';
import { useUiLocale } from '../../i18n/uiLocale';
import { usePWAInstall } from '../../services/usePWAInstall';
import { StudioTooltip } from '../StudioTooltip';

export function PWAInstallButton() {
  const { locale, tr } = useUiLocale();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <StudioTooltip label={tr('Install MAHARIF desktop app', 'تثبيت محارف كتطبيق مستقل')} side="bottom">
        <button
          type="button"
          data-testid="pwa-install-btn"
          onClick={() => void install()}
          className="h-[28px] px-2.5 inline-flex items-center gap-1.5 text-[11px] font-semibold studio-btn cursor-pointer whitespace-nowrap shrink-0"
        >
          <DownloadSimple weight="fill" className="w-3.5 h-3.5 text-[#8CC63F] shrink-0" />
          <span className="hidden xl:inline">{tr('Install App', 'تثبيت التطبيق')}</span>
        </button>
      </StudioTooltip>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          data-testid="pwa-ios-install-btn"
          onClick={() => setShowIOSGuide(true)}
          className="h-[28px] px-2.5 inline-flex items-center gap-1.5 text-[11px] font-semibold studio-btn cursor-pointer whitespace-nowrap shrink-0"
        >
          <DownloadSimple weight="fill" className="w-3.5 h-3.5 text-[#8CC63F] shrink-0" />
          <span>{tr('Install', 'تثبيت')}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setShowIOSGuide(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              dir={locale === 'ar' ? 'rtl' : 'ltr'}
              className="w-full max-w-sm bg-[#242830] border border-[#494F5C] rounded-none p-5 shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#DCE0E8]">
                  {tr('Install on iPhone / iPad', 'التثبيت على iPhone وiPad')}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label={tr('Close', 'إغلاق')}
                  className="w-7 h-7 flex items-center justify-center studio-btn cursor-pointer"
                >
                  <X weight="bold" className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-[#B8BEC9] space-y-2 leading-relaxed">
                <li className="flex items-center gap-2">
                  <ShareFat weight="fill" className="w-3.5 h-3.5 text-[#8CC63F] shrink-0" />
                  <span>
                    {tr(
                      '1. Tap the Share button in the Safari toolbar.',
                      '١. اضغط على زر المشاركة (Share) في شريط Safari.',
                    )}
                  </span>
                </li>
                <li>
                  {tr(
                    '2. Scroll down and tap Add to Home Screen.',
                    '٢. مرّر للأسفل واختر «إضافة إلى الشاشة الرئيسية».',
                  )}
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-1.5 text-xs font-semibold studio-btn-elevated cursor-pointer"
              >
                {tr('Close', 'إغلاق')}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
