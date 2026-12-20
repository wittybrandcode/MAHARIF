import { GithubLogo, Keyboard, Sparkle, X } from '@phosphor-icons/react';
import { APP_RELEASE_INFO, APP_RELEASE_NOTES } from '../../domain/welcomeScreenModel';
import { useUiLocale } from '../../i18n/uiLocale';
import { MaharifWordmark } from '../MaharifWordmark';
import { StudioModal } from '../ui/StudioModal';

interface AboutReleaseModalProps {
  open: boolean;
  onClose: () => void;
  onOpenShortcuts?: () => void;
}

const ENGINE_STACK = [
  'HarfBuzz WASM',
  'SFNT CFF / TrueType',
  'WOFF2 Brotli',
  'GSUB / GPOS / GDEF / OS/2',
  'Local .mft + Offline PWA',
] as const;

export function AboutReleaseModal({
  open,
  onClose,
  onOpenShortcuts,
}: AboutReleaseModalProps) {
  const { locale, tr } = useUiLocale();
  const isRtl = locale === 'ar';

  return (
    <StudioModal
      open={open}
      onClose={onClose}
      dir={isRtl ? 'rtl' : 'ltr'}
      ariaLabelledBy="about-maharif-title"
      testId="about-release-modal"
      overlayClassName="bg-black/70"
      panelClassName="max-w-[640px] max-h-[86vh] bg-surface-panel border-line-strong rounded-none shadow-2xl text-ink-primary"
      header={
        <div className="px-5 py-3.5 bg-surface-raised border-b border-line-default flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <MaharifWordmark className="text-[28px]" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 id="about-maharif-title" className="text-sm font-bold text-white truncate">
                  {tr(APP_RELEASE_INFO.brandEn, APP_RELEASE_INFO.brandAr)}
                </h2>
                <span
                  dir="ltr"
                  data-testid="about-version-tag"
                  className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-accent-primary text-accent-ink tabular-nums"
                >
                  {APP_RELEASE_INFO.releaseTag}
                </span>
              </div>
              <p className="text-[11px] text-[#9BA3B2] truncate">
                {tr(APP_RELEASE_INFO.editionEn, APP_RELEASE_INFO.editionAr)}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="about-modal-close-btn"
            onClick={onClose}
            aria-label={tr('Close About dialog', 'إغلاق نافذة حول محارف')}
            className="w-7 h-7 flex items-center justify-center studio-btn cursor-pointer shrink-0"
          >
            <X weight="bold" className="w-3.5 h-3.5" />
          </button>
        </div>
      }
    >

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Release Highlights */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-ink-primary">
                <Sparkle weight="fill" className="w-3.5 h-3.5 text-accent-primary" />
                <span>{tr('Version 1.0.0 Production Highlights', 'أبرز مزايا الإصدار الأول 1.0.0')}</span>
              </div>
              <span dir="ltr" className="text-[10px] font-mono text-ink-muted">
                {APP_RELEASE_INFO.license} · {APP_RELEASE_INFO.releaseDate}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {APP_RELEASE_NOTES.map((note) => (
                <div
                  key={note.id}
                  className="p-3 bg-surface-base border border-line-subtle space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#F3F5F8]">
                      {tr(note.titleEn, note.titleAr)}
                    </span>
                    <span
                      dir="ltr"
                      className="text-[9.5px] font-mono text-accent-primary shrink-0"
                    >
                      {note.tag}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#9BA3B2]">
                    {tr(note.summaryEn, note.summaryAr)}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Local Engine Stack */}
          <section className="space-y-2">
            <div className="text-[10.5px] font-mono uppercase tracking-[0.06em] text-ink-muted">
              {tr('BUILT-IN LOCAL ENGINES', 'المحركات المحلية المدمجة')}
            </div>
            <div dir="ltr" className="flex flex-wrap gap-1.5">
              {ENGINE_STACK.map((item) => (
                <span
                  key={item}
                  className="px-2 py-1 text-[10.5px] font-mono bg-surface-raised border border-line-default text-[#C5CBD6]"
                >
                  {item}
                </span>
              ))}
            </div>
          </section>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 bg-surface-base border-t border-line-default flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            {onOpenShortcuts && (
              <button
                type="button"
                data-testid="about-open-shortcuts-btn"
                onClick={() => {
                  onClose();
                  onOpenShortcuts();
                }}
                className="h-[28px] px-2.5 inline-flex items-center gap-1.5 text-xs studio-btn cursor-pointer"
              >
                <Keyboard weight="fill" className="w-3.5 h-3.5 text-accent-primary" />
                <span>{tr('Keyboard Shortcuts (?)', 'اختصارات لوحة المفاتيح (?)')}</span>
              </button>
            )}

            <a
              href={APP_RELEASE_INFO.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-[28px] px-2.5 inline-flex items-center gap-1.5 text-xs studio-btn cursor-pointer"
            >
              <GithubLogo weight="fill" className="w-3.5 h-3.5 text-ink-secondary" />
              <span dir="ltr" className="font-mono text-[11px]">
                {APP_RELEASE_INFO.githubRepoLabel}
              </span>
            </a>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="h-[28px] px-3.5 text-xs studio-btn-primary cursor-pointer"
          >
            {tr('Done', 'تم')}
          </button>
        </div>
    </StudioModal>
  );
}
