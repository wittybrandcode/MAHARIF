import { useState } from 'react';
import {
  Check,
  Copy,
  GithubLogo,
  Hammer,
  HardDrive,
  Keyboard,
  PenNib,
  Translate,
  X,
} from '@phosphor-icons/react';
import { APP_RELEASE_INFO } from '../../domain/welcomeScreenModel';
import { useUiLocale } from '../../i18n/uiLocale';
import { MaharifWordmark } from '../MaharifWordmark';
import { StudioModal } from '../ui/StudioModal';

interface AboutReleaseModalProps {
  open: boolean;
  onClose: () => void;
  onOpenShortcuts?: () => void;
}

const CAPABILITY_ITEMS = [
  {
    id: 'vector',
    Icon: PenNib,
    titleEn: 'Live Spine & Vector Precision',
    titleAr: 'الرسم المتجهي والسبلاين الحي',
    summaryEn:
      'Variable-width calligraphic strokes with Tarwis and Chisel terminals on an integer grid down to 1u.',
    summaryAr:
      'مسارات متغيرة السماكة بنهايات الترويس والقصبة فوق شبكة هندسية صحيحة حتى دقة 1u.',
  },
  {
    id: 'shaping',
    Icon: Translate,
    titleEn: 'Arabic Shaping & HarfBuzz Proofing',
    titleAr: 'الربط العربي ومعاينة HarfBuzz',
    summaryEn:
      'Automatic positional joining, Lam-Alef ligatures, diacritic anchors, and class kerning.',
    summaryAr:
      'أشكال موضعية تلقائية، تراكيب لام ألف، نقاط إرساء للتشكيل، وتقنين فئوي مباشر.',
  },
  {
    id: 'export',
    Icon: Hammer,
    titleEn: 'Direct Offline Font Compilation',
    titleAr: 'بناء وتصدير الخطوط محلياً',
    summaryEn:
      'Export production OTF, TTF, Variable Fonts, and WOFF2 web kits alongside portable .mft projects.',
    summaryAr:
      'إنتاج ملفات OTF وTTF وWOFF2 والخطوط المتغيرة مع حفظ المشاريع بصيغة .mft.',
  },
  {
    id: 'local',
    Icon: HardDrive,
    titleEn: 'Local-First Privacy',
    titleAr: 'خصوصية وعمل محلي كامل',
    summaryEn:
      'Projects and snapshots stay directly on your device with full offline reliability.',
    summaryAr:
      'تُحفظ خطوطك ونسخك الاحتياطية على جهازك مباشرة وتعمل بكفاءة دون اتصال بالإنترنت.',
  },
] as const;

export function AboutReleaseModal({
  open,
  onClose,
  onOpenShortcuts,
}: AboutReleaseModalProps) {
  const { locale, tr } = useUiLocale();
  const isRtl = locale === 'ar';
  const [copied, setCopied] = useState(false);

  const handleCopyVersionInfo = async () => {
    const infoLine = `${APP_RELEASE_INFO.brandEn} ${APP_RELEASE_INFO.releaseTag} (${APP_RELEASE_INFO.releaseDate}) · ${APP_RELEASE_INFO.license} · ${APP_RELEASE_INFO.githubUrl}`;
    try {
      await navigator.clipboard.writeText(infoLine);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <StudioModal
      open={open}
      onClose={onClose}
      dir={isRtl ? 'rtl' : 'ltr'}
      ariaLabelledBy="about-maharif-title"
      testId="about-release-modal"
      overlayClassName="!bg-black/48 !backdrop-blur-md"
      panelClassName="!max-w-[540px] max-h-[86vh] !bg-transparent !border-0 !shadow-none welcome-liquid-glass-modal rounded-none text-ink-primary"
      header={
        <div className="px-6 pt-5 pb-4 border-b border-white/[0.08] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 id="about-maharif-title" className="sr-only">
              {tr(`${APP_RELEASE_INFO.brandEn} ${APP_RELEASE_INFO.releaseTag}`, `${APP_RELEASE_INFO.brandAr} ${APP_RELEASE_INFO.releaseTag}`)}
            </h2>
            <MaharifWordmark className="text-[36px] leading-[1.08]" />
            <div
              dir="ltr"
              data-testid="about-version-tag"
              className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-ink-muted tabular-nums"
            >
              <span className="text-accent-soft font-semibold tracking-[0.22em]">
                {APP_RELEASE_INFO.brandEn}
              </span>
              <span aria-hidden="true" className="text-white/20">·</span>
              <span className="text-ink-primary">{APP_RELEASE_INFO.releaseTag}</span>
              <span aria-hidden="true" className="text-white/20">·</span>
              <span>{APP_RELEASE_INFO.releaseDate}</span>
              <span aria-hidden="true" className="text-white/20">·</span>
              <span>{APP_RELEASE_INFO.license}</span>
            </div>
          </div>

          <button
            type="button"
            data-testid="about-modal-close-btn"
            onClick={onClose}
            aria-label={tr('Close', 'إغلاق')}
            className="w-7 h-7 inline-flex items-center justify-center rounded-none text-ink-muted hover:text-ink-bright hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
          >
            <X weight="bold" className="w-3.5 h-3.5" />
          </button>
        </div>
      }
    >
      {/* Clean, spacious body — zero cards-in-cards or badge clutter */}
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
        <ul className="divide-y divide-white/[0.07]">
          {CAPABILITY_ITEMS.map(({ id, Icon, titleEn, titleAr, summaryEn, summaryAr }) => (
            <li key={id} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
              <Icon
                weight="regular"
                className="w-4 h-4 text-accent-soft shrink-0 mt-0.5"
              />
              <div className="min-w-0 space-y-0.5">
                <div className="text-[13px] font-semibold text-ink-bright leading-snug">
                  {tr(titleEn, titleAr)}
                </div>
                <p className="text-[12px] text-ink-secondary/80 leading-relaxed">
                  {tr(summaryEn, summaryAr)}
                </p>
              </div>
            </li>
          ))}
        </ul>

        {/* Calm typographic quick-reference specs (zero pill/chip clutter) */}
        <div className="pt-4 border-t border-white/[0.08] grid grid-cols-3 gap-4">
          <div className="text-start">
            <div className="text-[10.5px] text-ink-muted">
              {tr('Formats', 'الصيغ')}
            </div>
            <div className="mt-1 text-[11px] font-mono text-ink-primary">
              <span dir="ltr" className="inline-block">OTF · TTF · WOFF2</span>
            </div>
          </div>

          <div className="text-start">
            <div className="text-[10.5px] text-ink-muted">
              {tr('OpenType', 'معايير OpenType')}
            </div>
            <div className="mt-1 text-[11px] font-mono text-ink-primary">
              <span dir="ltr" className="inline-block">GSUB · GPOS · GDEF</span>
            </div>
          </div>

          <div className="text-start">
            <div className="text-[10.5px] text-ink-muted">
              {tr('Workspace', 'التخزين')}
            </div>
            <div className="mt-1 text-[11px] font-medium text-ink-primary">
              {tr('Offline .mft', 'محلي بصيغة .mft')}
            </div>
          </div>
        </div>
      </div>

      {/* Minimal, genuinely useful Footer */}
      <div className="px-6 py-3 border-t border-white/[0.08] bg-white/[0.02] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1">
          {onOpenShortcuts && (
            <button
              type="button"
              data-testid="about-open-shortcuts-btn"
              onClick={() => {
                onClose();
                onOpenShortcuts();
              }}
              className="h-7 px-2.5 inline-flex items-center gap-1.5 text-[11.5px] text-ink-secondary hover:text-ink-bright hover:bg-white/[0.07] rounded-none transition-colors cursor-pointer"
            >
              <Keyboard weight="regular" className="w-3.5 h-3.5" />
              <span>{tr('Shortcuts', 'الاختصارات')}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="about-copy-version-btn"
            onClick={() => {
              void handleCopyVersionInfo();
            }}
            className="h-7 px-2.5 inline-flex items-center gap-1.5 text-[11.5px] text-ink-secondary hover:text-ink-bright hover:bg-white/[0.07] rounded-none transition-colors cursor-pointer"
          >
            {copied ? (
              <Check weight="bold" className="w-3.5 h-3.5 text-accent-soft" />
            ) : (
              <Copy weight="regular" className="w-3.5 h-3.5" />
            )}
            <span>
              {copied
                ? tr('Copied', 'تم النسخ')
                : tr('Copy Info', 'نسخ الإصدار')}
            </span>
          </button>

          <a
            href={APP_RELEASE_INFO.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-7 px-2.5 inline-flex items-center gap-1.5 text-[11.5px] text-ink-secondary hover:text-ink-bright hover:bg-white/[0.07] rounded-none transition-colors cursor-pointer"
          >
            <GithubLogo weight="fill" className="w-3.5 h-3.5" />
            <span dir="ltr">GitHub</span>
          </a>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="h-7 px-3.5 text-[11.5px] studio-btn-primary rounded-none cursor-pointer"
        >
          {tr('Done', 'تم')}
        </button>
      </div>
    </StudioModal>
  );
}
