import { useEffect, useState } from 'react';
import { Monitor } from '@phosphor-icons/react';
import { MaharifWordmark, MaharifWordmarkFilters } from './MaharifWordmark';

export const MIN_DESKTOP_VIEWPORT_WIDTH = 1024;

function readInitialLocale(): 'ar' | 'en' {
  if (typeof window === 'undefined') return 'ar';
  try {
    const saved = window.localStorage.getItem('maharif-ui-locale');
    if (saved === 'ar' || saved === 'en') return saved;
  } catch {
    // Ignore restricted storage access
  }
  const docLang = typeof document !== 'undefined' ? document.documentElement.lang : '';
  if (docLang === 'ar' || docLang === 'en') return docLang;
  return 'ar';
}

function readViewportWidth(): number {
  if (typeof window === 'undefined') return MIN_DESKTOP_VIEWPORT_WIDTH;
  return window.innerWidth;
}

/**
 * Architectural desktop-only viewport guard.
 * Overlays narrow/mobile viewports (< 1024px) without unmounting studio state,
 * ensuring resizing a desktop window back to >= 1024px preserves active work.
 */
export function DesktopOnlyGate() {
  const [viewportWidth, setViewportWidth] = useState<number>(readViewportWidth);
  const [locale, setLocale] = useState<'ar' | 'en'>(readInitialLocale);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      setViewportWidth(window.innerWidth);
      setLocale(readInitialLocale());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'maharif-ui-locale' && (e.newValue === 'ar' || e.newValue === 'en')) {
        setLocale(e.newValue);
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  if (viewportWidth >= MIN_DESKTOP_VIEWPORT_WIDTH) {
    return null;
  }

  const isAr = locale === 'ar';

  const handleToggleLocale = (next: 'ar' | 'en') => {
    setLocale(next);
    try {
      window.localStorage.setItem('maharif-ui-locale', next);
    } catch {
      // Ignore restricted storage access
    }
  };

  return (
    <div
      data-testid="desktop-only-gate"
      role="dialog"
      aria-modal="true"
      aria-labelledby="desktop-only-gate-title"
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[200] bg-surface-canvas text-ink-primary flex flex-col items-center justify-center p-6 overflow-y-auto"
    >
      <MaharifWordmarkFilters />

      <div className="w-full max-w-md bg-surface-panel border border-white/[0.11] rounded-none shadow-[0_24px_64px_rgba(0,0,0,0.62)]">
        {/* Top Brand & Locale Bar */}
        <div className="px-5 py-4 bg-surface-well border-b border-white/[0.08] flex items-center justify-between gap-3">
          <MaharifWordmark className="text-[24px]" />
          <div
            role="group"
            dir="ltr"
            aria-label={isAr ? 'لغة الرسالة' : 'Language'}
            className="studio-segmented h-7 p-[2px] gap-[2px] border-white/[0.09]"
          >
            <button
              type="button"
              onClick={() => handleToggleLocale('en')}
              aria-pressed={!isAr}
              className={`h-full px-2 rounded-none text-[10.5px] font-mono font-semibold cursor-pointer transition-colors ${
                !isAr
                  ? 'bg-surface-raised text-ink-bright border border-white/[0.1]'
                  : 'bg-transparent border border-transparent text-ink-muted hover:text-ink-bright'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => handleToggleLocale('ar')}
              aria-pressed={isAr}
              className={`h-full px-2 rounded-none text-[10.5px] font-mono font-semibold cursor-pointer transition-colors ${
                isAr
                  ? 'bg-surface-raised text-ink-bright border border-white/[0.1]'
                  : 'bg-transparent border border-transparent text-ink-muted hover:text-ink-bright'
              }`}
            >
              AR
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 bg-surface-base">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 shrink-0 bg-surface-well border border-accent-primary/35 rounded-none flex items-center justify-center text-accent-primary">
              <Monitor weight="duotone" className="w-5 h-5" />
            </div>
            <div className="space-y-1.5 min-w-0">
              <h1
                id="desktop-only-gate-title"
                className="text-[15px] font-semibold text-ink-bright leading-snug"
              >
                {isAr
                  ? 'استوديو محارف مخصّص لشاشات سطح المكتب فقط'
                  : 'MAHARIF Studio Requires a Desktop Display'}
              </h1>
              <p className="text-xs text-ink-secondary leading-relaxed">
                {isAr ? (
                  <>
                    هندسة الخطوط العربية، وتحرير منحنيات بيزييه بدقة عالية، وضبط مرتكزات التشكيل وجداول{' '}
                    <bdi dir="ltr">OpenType</bdi> تتطلب شاشة حاسوب كبيرة — ومصممة للعمل على سطح المكتب وبيئة{' '}
                    <bdi dir="ltr">Tauri</bdi>.
                  </>
                ) : (
                  'Arabic typeface engineering, precision Bezier editing, mark anchors, and OpenType inspection require a desktop workstation display — engineered for large screens and native Tauri builds.'
                )}
              </p>
            </div>
          </div>

          {/* Viewport Diagnostics Table */}
          <div className="border border-white/[0.08] bg-surface-panel divide-y divide-white/[0.06] text-xs">
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-ink-subtle">
                {isAr ? 'عرض النافذة الحالي' : 'Current Viewport Width'}
              </span>
              <span dir="ltr" className="font-mono tabular-nums text-status-warn-soft font-semibold">
                {viewportWidth}px
              </span>
            </div>
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-ink-subtle">
                {isAr ? 'الحد الأدنى المطلوب' : 'Minimum Required Width'}
              </span>
              <span dir="ltr" className="font-mono tabular-nums text-accent-soft font-semibold">
                {MIN_DESKTOP_VIEWPORT_WIDTH}px
              </span>
            </div>
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-ink-subtle">
                {isAr ? 'البيئة المدعومة' : 'Supported Environment'}
              </span>
              <span className="font-mono text-[11px] text-ink-primary">
                {isAr ? (
                  <>
                    حاسوب مكتبي · <bdi dir="ltr">Tauri</bdi>
                  </>
                ) : (
                  'Desktop · Tauri Ready'
                )}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-ink-subtle leading-relaxed">
            {isAr ? (
              <>
                يرجى فتح التطبيق على شاشة حاسوب مكتبي أو توسيع نافذة المتصفح إلى{' '}
                <bdi dir="ltr" className="font-mono tabular-nums">
                  1024px
                </bdi>{' '}
                على الأقل للمتابعة دون فقدان عملك.
              </>
            ) : (
              'Open MAHARIF on a desktop computer or expand your window to at least 1024px wide to resume automatically without losing work.'
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
