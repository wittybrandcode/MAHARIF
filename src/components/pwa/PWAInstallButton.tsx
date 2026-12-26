import { useState } from 'react';
import { DownloadSimple, ShareFat } from '@phosphor-icons/react';
import { useUiLocale } from '../../i18n/uiLocale';
import { usePWAInstall } from '../../services/usePWAInstall';
import { StudioTooltip } from '../StudioTooltip';
import { StudioModal } from '../ui/StudioModal';

export function PWAInstallButton() {
  const { locale, tr, t } = useUiLocale();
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
          className="h-[34px] px-2.5 inline-flex items-center gap-1.5 text-[12px] font-semibold studio-btn cursor-pointer whitespace-nowrap shrink-0"
        >
          <DownloadSimple weight="duotone" className="w-[19px] h-[19px] text-accent-primary shrink-0" />
          <span className="hidden 2xl:inline">{tr('Install App', 'تثبيت التطبيق')}</span>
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
          className="h-[34px] px-2.5 inline-flex items-center gap-1.5 text-[12px] font-semibold studio-btn cursor-pointer whitespace-nowrap shrink-0"
        >
          <DownloadSimple weight="duotone" className="w-[19px] h-[19px] text-accent-primary shrink-0" />
          <span>{tr('Install', 'تثبيت')}</span>
        </button>

        <StudioModal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          size="sm"
          title={tr('Install on iPhone / iPad', 'التثبيت على \u2066iPhone\u2069 و \u2066iPad\u2069')}
          closeLabel={t('common.close')}
          panelClassName="max-w-sm bg-surface-raised border-line-strong rounded-none shadow-2xl"
          bodyClassName="p-5 space-y-3"
          overlayClassName="backdrop-blur-none"
        >
          <ol className="text-xs text-ink-secondary space-y-2 leading-relaxed">
            <li className="flex items-center gap-2">
              <ShareFat weight="fill" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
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
            {t('common.close')}
          </button>
        </StudioModal>
      </>
    );
  }

  return null;
}
