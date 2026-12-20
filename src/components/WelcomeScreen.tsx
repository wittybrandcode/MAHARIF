import { useEffect, useMemo, useRef } from 'react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import {
  ArrowLeft,
  ArrowRight,
  FileArrowUp,
  Folders,
  GithubLogo,
  Hammer,
  Keyboard,
  PenNib,
  Plus,
  Ruler,
  Sparkle,
  SquaresFour,
  Translate,
  X,
} from '@phosphor-icons/react';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../domain/componentResolver';
import type { FontProject, NavigationSection } from '../domain/types';
import {
  APP_RELEASE_INFO,
  WELCOME_SHORTCUT_ITEMS,
  type WelcomeShortcutActionId,
} from '../domain/welcomeScreenModel';
import { useUiLocale } from '../i18n/uiLocale';
import { StudioSpinner } from './ui/StudioSpinner';
import { MaharifWordmark } from './MaharifWordmark';
import { StudioTooltip } from './StudioTooltip';
import { StudioCheckbox } from './ui/StudioCheckbox';

const SHORTCUT_ICONS: Record<WelcomeShortcutActionId, typeof PenNib> = {
  workspace: PenNib,
  inventory: SquaresFour,
  metrics: Ruler,
  preview: Translate,
  build: Hammer,
  projects: Folders,
};

interface WelcomeScreenProps {
  targetProject: FontProject | null;
  projectCount: number;
  isLoadingProjects: boolean;
  showOnStartup: boolean;
  onToggleShowOnStartup: (next: boolean) => void;
  onDismiss: () => void;
  onLaunchSection: (section: NavigationSection) => void;
  onCreateNewProject: () => void;
  onImportFont: () => void;
  onOpenSampleProject?: () => void;
  onOpenAbout?: () => void;
  onOpenShortcuts?: () => void;
}

export function WelcomeScreen({
  targetProject,
  projectCount,
  isLoadingProjects,
  showOnStartup,
  onToggleShowOnStartup,
  onDismiss,
  onLaunchSection,
  onCreateNewProject,
  onImportFont,
  onOpenSampleProject,
  onOpenAbout,
  onOpenShortcuts,
}: WelcomeScreenProps) {
  const { locale, setLocale, tr } = useUiLocale();
  const isRtl = locale === 'ar';
  const DirectionalArrow = isRtl ? ArrowLeft : ArrowRight;
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(dialogRef, true);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onDismiss]);

  const targetProjectStats = useMemo(() => {
    if (!targetProject) return null;
    const glyphsById = buildGlyphLookupMap(targetProject.glyphs);
    const outlined = targetProject.glyphs.filter((g) =>
      glyphHasResolvedArtwork(g, glyphsById),
    ).length;
    return {
      outlined,
      total: targetProject.glyphs.length,
      upm: targetProject.metrics.unitsPerEm,
    };
  }, [targetProject]);

  return (
    <div
      ref={dialogRef}
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="maharif-welcome-heading"
      data-testid="welcome-screen"
      className="fixed inset-0 z-40 flex flex-col bg-surface-canvas text-ink-primary overflow-y-auto"
    >
      {/* Subtle architectural CAD baseline grid matching the glyph canvas */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 w-full h-full opacity-[0.09]"
      >
        <defs>
          <pattern
            id="maharif-welcome-grid"
            width="44"
            height="44"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 44 0 L 0 0 0 44"
              fill="none"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="0.75"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#maharif-welcome-grid)" />
        <line x1="0" y1="22%" x2="100%" y2="22%" stroke="#8CC63F" strokeOpacity="0.22" strokeDasharray="4 8" />
        <line x1="0" y1="78%" x2="100%" y2="78%" stroke="#8CC63F" strokeOpacity="0.16" strokeDasharray="4 8" />
      </svg>

      {/* Top Studio Launch Strip */}
      <header className="relative z-10 h-[44px] shrink-0 px-5 sm:px-7 border-b border-white/[0.07] bg-surface-base/90 backdrop-blur-md flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[11.5px] text-ink-muted min-w-0">
          <span className="font-semibold text-ink-bright whitespace-nowrap">
            {tr(APP_RELEASE_INFO.brandEn, APP_RELEASE_INFO.brandAr)}
          </span>
          <span aria-hidden="true" className="text-white/20">·</span>
          <span className="truncate hidden sm:inline">
            {tr(APP_RELEASE_INFO.editionEn, APP_RELEASE_INFO.editionAr)}
          </span>
          <span aria-hidden="true" className="text-white/20 hidden sm:inline">·</span>
          <button
            type="button"
            data-testid="welcome-about-btn"
            onClick={onOpenAbout}
            dir="ltr"
            title={tr('About MAHARIF & Release Notes', 'حول محارف وملاحظات الإصدار')}
            className="font-mono tabular-nums text-ink-secondary hover:text-ink-bright whitespace-nowrap cursor-pointer transition-colors"
          >
            {APP_RELEASE_INFO.releaseTag}
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenShortcuts && (
            <StudioTooltip label={tr('Keyboard Shortcuts', 'اختصارات لوحة المفاتيح')} shortcut="?" side="bottom">
              <button
                type="button"
                data-testid="welcome-shortcuts-btn"
                onClick={onOpenShortcuts}
                aria-label={tr('Keyboard Shortcuts', 'اختصارات لوحة المفاتيح')}
                className="h-7 px-2 inline-flex items-center gap-1.5 text-[11px] text-ink-secondary hover:text-ink-bright hover:bg-white/[0.06] rounded-none transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Keyboard weight="regular" className="w-3.5 h-3.5" />
                <span dir="ltr" className="font-mono text-[10.5px]">?</span>
              </button>
            </StudioTooltip>
          )}
          <div
            role="group"
            dir="ltr"
            aria-label={tr('Interface language', 'لغة الواجهة')}
            className="inline-flex items-center p-0.5 h-7 rounded-none bg-surface-input border border-white/[0.08]"
          >
            <button
              type="button"
              data-testid="welcome-locale-en"
              aria-pressed={locale === 'en'}
              onClick={() => setLocale('en')}
              className={`h-full px-2 text-[10.5px] font-mono rounded-none cursor-pointer transition-colors ${
                locale === 'en'
                  ? 'bg-surface-elevated text-ink-bright font-semibold shadow-sm'
                  : 'text-ink-muted hover:text-ink-primary'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              data-testid="welcome-locale-ar"
              aria-pressed={locale === 'ar'}
              onClick={() => setLocale('ar')}
              className={`h-full px-2 text-[10.5px] font-mono rounded-none cursor-pointer transition-colors ${
                locale === 'ar'
                  ? 'bg-surface-elevated text-ink-bright font-semibold shadow-sm'
                  : 'text-ink-muted hover:text-ink-primary'
              }`}
            >
              AR
            </button>
          </div>

          <button
            type="button"
            data-testid="welcome-dismiss-btn"
            onClick={onDismiss}
            aria-label={tr('Enter Studio', 'الدخول إلى الاستوديو')}
            className="h-7 px-2.5 inline-flex items-center gap-1.5 text-[11px] studio-btn rounded-none whitespace-nowrap shrink-0 cursor-pointer"
          >
            <X weight="bold" className="w-3 h-3 text-ink-secondary" />
            <span className="hidden sm:inline">{tr('Close', 'إغلاق')}</span>
          </button>
        </div>
      </header>

      {/* Main Asymmetric 2-Column Stage */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-5 sm:px-8 py-8 sm:py-12">
        <div className="w-full max-w-[1160px] grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Left/Start Brand Hero & Direct Actions */}
          <section className="lg:col-span-6 flex flex-col justify-between gap-7">
            <div className="space-y-6">
              {/* Iconic Kufi Wordmark + Bilingual Lockup */}
              <div className="space-y-3.5">
                <div className="flex items-end gap-4 flex-wrap">
                  <MaharifWordmark className="text-[62px] sm:text-[76px]" />
                  <div className="pb-2">
                    <div
                      dir="ltr"
                      className="text-[11px] font-mono tracking-[0.22em] text-accent-soft font-semibold"
                    >
                      MAHARIF STUDIO
                    </div>
                    <div className="text-xs text-ink-muted mt-0.5">
                      {tr(APP_RELEASE_INFO.editionEn, APP_RELEASE_INFO.editionAr)}
                    </div>
                  </div>
                </div>
                <div className="h-px w-full bg-white/[0.07]" />
              </div>

              {/* Slogan */}
              <h1
                id="maharif-welcome-heading"
                data-testid="welcome-slogan"
                className="text-xl sm:text-[26px] font-semibold text-ink-bright leading-[1.42] tracking-[-0.015em] max-w-xl [text-wrap:balance]"
              >
                {tr(APP_RELEASE_INFO.sloganEn, APP_RELEASE_INFO.sloganAr)}
              </h1>

              {/* Active Project Entry Strip + Single Dominant Primary CTA */}
              <div className="bg-surface-panel border border-white/[0.08] rounded-none p-5 space-y-4 shadow-[0_18px_48px_rgba(0,0,0,0.35)]">
                {targetProject && targetProjectStats ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] text-ink-muted">
                        {tr('Active Project', 'المشروع النشط')}
                      </div>
                      <div className="text-base font-semibold text-ink-bright truncate mt-0.5">
                        {targetProject.metadata.familyName}{' '}
                        <span className="font-normal text-ink-secondary">
                          {targetProject.metadata.styleName}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-ink-muted mt-1 font-mono tabular-nums">
                        <span dir="ltr" className="text-accent-soft">
                          {targetProjectStats.outlined}/{targetProjectStats.total}
                        </span>
                        <span>{tr('glyphs', 'حرف')}</span>
                        <span aria-hidden="true" className="text-white/20">·</span>
                        <span dir="ltr">{targetProjectStats.upm} UPM</span>
                        {projectCount > 1 && (
                          <>
                            <span aria-hidden="true" className="text-white/20">·</span>
                            <span>
                              {tr(`${projectCount} projects`, `${projectCount} مشاريع`)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid="welcome-continue-btn"
                      onClick={() => onLaunchSection('workspace')}
                      className="h-[38px] px-4 inline-flex items-center gap-2 text-xs studio-btn-primary rounded-none whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <PenNib weight="fill" className="w-4 h-4 shrink-0" />
                      <span>{tr('Open Workspace', 'ابدأ في مساحة الرسم')}</span>
                      <DirectionalArrow weight="bold" className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-ink-secondary leading-relaxed max-w-xs inline-flex items-center gap-2">
                      {isLoadingProjects ? (
                        <>
                          <StudioSpinner size="xs" tone="accent" />
                          <span>{tr('Loading your local font library…', 'جارٍ تحميل مكتبة الخطوط المحلية…')}</span>
                        </>
                      ) : (
                        tr(
                          'Create your first Arabic typeface project or import an existing font binary.',
                          'أنشئ مشروع خطك العربي الأول أو استورد ملف خط جاهز للبدء فوراً.',
                        )
                      )}
                    </div>
                    <button
                      type="button"
                      data-testid="welcome-continue-btn"
                      disabled={isLoadingProjects}
                      onClick={onCreateNewProject}
                      className="h-[38px] px-4 inline-flex items-center gap-2 text-xs studio-btn-primary rounded-none whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Plus weight="bold" className="w-4 h-4 shrink-0" />
                      <span>{tr('New Font Project', 'مشروع خط جديد')}</span>
                    </button>
                  </div>
                )}

                <div className="pt-3.5 border-t border-white/[0.07] flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="welcome-new-project-btn"
                    onClick={onCreateNewProject}
                    className="h-[34px] px-3 inline-flex items-center gap-1.5 text-xs studio-btn rounded-none whitespace-nowrap cursor-pointer"
                  >
                    <Plus weight="bold" className="w-3.5 h-3.5 text-ink-secondary" />
                    <span>{tr('New Font Project', 'مشروع خط جديد')}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="welcome-import-font-btn"
                    onClick={onImportFont}
                    className="h-[34px] px-3 inline-flex items-center gap-1.5 text-xs studio-btn rounded-none whitespace-nowrap cursor-pointer"
                  >
                    <FileArrowUp weight="regular" className="w-3.5 h-3.5 text-ink-secondary" />
                    <span>{tr('Import Font', 'استيراد خط')}</span>
                    <span dir="ltr" className="font-mono text-[11px] text-ink-subtle">
                      (.otf / .ttf)
                    </span>
                  </button>

                  {onOpenSampleProject && (
                    <button
                      type="button"
                      data-testid="welcome-sample-project-btn"
                      onClick={onOpenSampleProject}
                      className="h-[34px] px-3 inline-flex items-center gap-1.5 text-xs studio-btn-elevated rounded-none whitespace-nowrap cursor-pointer"
                    >
                      <Sparkle weight="fill" className="w-3.5 h-3.5 text-accent-soft" />
                      <span>{tr('Try Sample Font', 'جرّب الخط النموذجي')}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Startup Preference Toggle */}
            <label className="inline-flex items-center gap-2 text-xs text-ink-muted hover:text-ink-primary cursor-pointer select-none w-fit transition-colors">
              <StudioCheckbox
                data-testid="welcome-startup-toggle"
                checked={showOnStartup}
                onChange={(e) => onToggleShowOnStartup(e.target.checked)}
              />
              <span>
                {tr(
                  'Show welcome screen when opening MAHARIF',
                  'عرض الشاشة الترحيبية عند فتح التطبيق',
                )}
              </span>
            </label>
          </section>

          {/* Right/End Quick Launch Shortcuts Grid */}
          <section className="lg:col-span-6 flex flex-col justify-center">
            <div className="flex items-baseline justify-between gap-2 mb-3.5">
              <h2 className="text-[13px] font-semibold text-ink-bright">
                {tr('Quick Launch', 'اختصارات الدخول السريع')}
              </h2>
              <span className="text-[11px] text-ink-subtle truncate">
                {targetProject
                  ? tr(
                      `Jump directly into ${targetProject.metadata.familyName}`,
                      `انتقال مباشر داخل ${targetProject.metadata.familyName}`,
                    )
                  : tr('Direct studio modules', 'الانتقال المباشر إلى التبويبات')}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {WELCOME_SHORTCUT_ITEMS.map((item) => {
                const Icon = SHORTCUT_ICONS[item.id];
                const disabled = item.requiresProject && !targetProject;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`welcome-shortcut-${item.id}`}
                    disabled={disabled}
                    onClick={() => onLaunchSection(item.section)}
                    className={`group text-start p-4 rounded-none border flex flex-col justify-between gap-3 transition-colors duration-150 focus-visible:outline-1 focus-visible:outline-accent-primary ${
                      disabled
                        ? 'bg-surface-base/70 border-white/[0.04] text-[#5C6473] cursor-not-allowed'
                        : 'bg-surface-well border-white/[0.07] hover:bg-surface-panel hover:border-white/[0.14] text-ink-primary cursor-pointer'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon
                          weight="regular"
                          className={`w-4 h-4 shrink-0 transition-colors ${
                            disabled
                              ? 'text-[#4E5664]'
                              : 'text-ink-secondary group-hover:text-accent-soft'
                          }`}
                        />
                        <span className="text-[13px] font-semibold truncate group-hover:text-white">
                          {tr(item.titleEn, item.titleAr)}
                        </span>
                      </div>
                      <span
                        dir="ltr"
                        className="text-[10px] font-mono text-[#727B8A] group-hover:text-ink-secondary whitespace-nowrap shrink-0 pt-0.5"
                      >
                        {item.shortcutHint}
                      </span>
                    </div>

                    <div className="flex items-end justify-between gap-2">
                      <p
                        className={`text-[11.5px] leading-relaxed ${
                          disabled
                            ? 'text-[#5C6473]'
                            : 'text-ink-muted group-hover:text-[#C5CBD6]'
                        }`}
                      >
                        {tr(item.descriptionEn, item.descriptionAr)}
                      </p>
                      <DirectionalArrow
                        weight="bold"
                        className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                          disabled
                            ? 'text-[#434A57]'
                            : isRtl
                              ? 'text-[#6B7382] group-hover:text-accent-soft group-hover:-translate-x-0.5'
                              : 'text-[#6B7382] group-hover:text-accent-soft group-hover:translate-x-0.5'
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </main>

      {/* Bottom Version Metadata & GitHub Repository Footer */}
      <footer className="relative z-10 shrink-0 px-5 sm:px-8 py-3 border-t border-white/[0.06] bg-surface-input/90 flex flex-wrap items-center justify-between gap-3 text-[11.5px] text-ink-subtle">
        <div
          data-testid="welcome-version-info"
          className="flex flex-wrap items-center gap-x-2.5 gap-y-1"
        >
          <span className="text-ink-secondary font-medium">
            {tr(APP_RELEASE_INFO.brandEn, APP_RELEASE_INFO.brandAr)}
          </span>
          <span aria-hidden="true" className="text-white/20">·</span>
          <span className="inline-flex items-center gap-1">
            <span>{tr('Version', 'الإصدار')}</span>
            <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
              {APP_RELEASE_INFO.releaseTag}
            </span>
          </span>
          <span aria-hidden="true" className="text-white/20">·</span>
          <span>
            {tr('OpenType & HarfBuzz Engine', 'محرك OpenType و HarfBuzz')}
          </span>
          <span aria-hidden="true" className="text-white/20 hidden md:inline">·</span>
          <span className="hidden md:inline">
            {tr('Local-First Offline Studio', 'يعمل محلياً دون إنترنت')}
          </span>
        </div>

        <StudioTooltip label={APP_RELEASE_INFO.githubRepoLabel} side="top">
          <a
            href={APP_RELEASE_INFO.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="welcome-github-link"
            aria-label={tr(
              `GitHub Repository (${APP_RELEASE_INFO.githubRepoLabel})`,
              `مستودع GitHub (${APP_RELEASE_INFO.githubRepoLabel})`,
            )}
            className="w-8 h-8 inline-flex items-center justify-center rounded-none text-ink-muted hover:text-ink-bright hover:bg-white/[0.06] transition-colors shrink-0 focus-visible:outline-1 focus-visible:outline-accent-primary"
          >
            <GithubLogo weight="fill" className="w-4.5 h-4.5" />
          </a>
        </StudioTooltip>
      </footer>
    </div>
  );
}
