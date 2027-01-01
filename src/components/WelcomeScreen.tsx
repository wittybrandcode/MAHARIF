import { useEffect, useMemo, useRef, useState } from 'react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import {
  ArrowLeft,
  ArrowRight,
  Compass,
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
import {
  MAHARIF_LOGO_BODY_PATHS,
  MAHARIF_LOGO_NUQTA_RECT,
} from '../domain/brandLogoPaths';
import { MaharifWordmark } from './MaharifWordmark';
import { StudioTooltip } from './StudioTooltip';
import { StudioCheckbox } from './ui/StudioCheckbox';
import { Pixels } from './ui/Pixels';
import { WelcomeDecorativeIcon } from './welcome/WelcomeDecorativeIcons';
import { WelcomeBootStage } from './welcome/WelcomeBootStage';
import {
  canEnterWelcomeContainers,
  computeStrokeFormationProgress,
  getInitialBootStagePhase,
  shouldRenderWelcomeContainers,
  type WelcomeBootStagePhase,
} from '../domain/welcomeBootState';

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
  skipBootPreloader?: boolean;
  showOnStartup: boolean;
  onToggleShowOnStartup: (next: boolean) => void;
  onDismiss: () => void;
  onLaunchSection: (section: NavigationSection) => void;
  onCreateNewProject: () => void;
  onImportFont: () => void;
  onOpenSampleProject?: () => void;
  onOpenWorkflowGuide?: () => void;
  onOpenAbout?: () => void;
  onOpenShortcuts?: () => void;
}

export function WelcomeScreen({
  targetProject,
  isLoadingProjects,
  skipBootPreloader = false,
  showOnStartup,
  onToggleShowOnStartup,
  onDismiss,
  onLaunchSection,
  onCreateNewProject,
  onImportFont,
  onOpenSampleProject,
  onOpenWorkflowGuide,
  onOpenAbout,
  onOpenShortcuts,
}: WelcomeScreenProps) {
  const { locale, setLocale, tr } = useUiLocale();
  const isRtl = locale === 'ar';
  const DirectionalArrow = isRtl ? ArrowLeft : ArrowRight;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const mountTimeRef = useRef<number>(
    typeof performance !== 'undefined' ? performance.now() : Date.now(),
  );
  const initialStrokeRef = useRef<number>(
    typeof window !== 'undefined'
      ? Math.max(
          0.08,
          Math.min(
            0.55,
            Number(
              (window as Window & { __MAHARIF_BOOT_STROKE__?: number })
                .__MAHARIF_BOOT_STROKE__ ?? 0.08,
            ),
          ),
        )
      : 0.08,
  );
  const loadCompletedAtRef = useRef<number | null>(
    skipBootPreloader || !isLoadingProjects ? 0 : null,
  );
  const [stagePhase, setStagePhase] = useState<WelcomeBootStagePhase>(() =>
    skipBootPreloader ? 'ready' : getInitialBootStagePhase(isLoadingProjects),
  );
  const [strokeProgress, setStrokeProgress] = useState<number>(() =>
    skipBootPreloader || !isLoadingProjects ? 1 : initialStrokeRef.current,
  );

  useModalFocusTrap(dialogRef, true, dialogRef);

  useEffect(() => {
    if (!isLoadingProjects && loadCompletedAtRef.current === null) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      loadCompletedAtRef.current = Math.max(0, now - mountTimeRef.current);
    }
  }, [isLoadingProjects]);

  // Stage 01 -> Stage 02: progressively form the full `محارف` stroke right-to-left
  // while loading, then fill pure crisp white and await the user's click.
  useEffect(() => {
    if (stagePhase !== 'loading') return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;

    const step = () => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const elapsedMs = Math.max(0, now - mountTimeRef.current);
      const nextProgress = computeStrokeFormationProgress({
        elapsedMs,
        isLoadingProjects,
        loadCompletedAtMs: loadCompletedAtRef.current,
        initialProgress: initialStrokeRef.current,
        prefersReducedMotion,
      });

      setStrokeProgress(nextProgress);

      if (!isLoadingProjects && nextProgress >= 1) {
        setStagePhase('awaiting-click');
        return;
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isLoadingProjects, stagePhase]);

  const handleEnterFromBootStage = () => {
    if (!canEnterWelcomeContainers(stagePhase)) return;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setStagePhase(prefersReducedMotion ? 'ready' : 'exiting');
  };

  // Stage 03: dissolve the wordmark stage cleanly while Liquid Glass containers stagger in
  useEffect(() => {
    if (stagePhase !== 'exiting') return;
    const finishExitTimer = window.setTimeout(() => {
      setStagePhase('ready');
    }, 420);
    return () => {
      window.clearTimeout(finishExitTimer);
    };
  }, [stagePhase]);

  const showBoxes = shouldRenderWelcomeContainers(stagePhase);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const openDialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (openDialogs.length > 1) {
        const topDialog = openDialogs[openDialogs.length - 1];
        if (topDialog !== dialogRef.current) return;
      }
      e.preventDefault();
      onDismiss();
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
      tabIndex={-1}
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="maharif-welcome-heading"
      data-testid="welcome-screen"
      className="fixed inset-0 z-40 flex flex-col bg-[#090B0E] text-ink-primary overflow-y-auto focus:outline-none"
    >
      {/* Animated Pixels Wave Background tailored to MAHARIF #8CC63F palette */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <Pixels
          angle={-90}
          colors={['#223E0E', '#5A9622', '#8CC63F']}
          contrast={1.3}
          gap={0}
          glow={0}
          intensity={0.44}
          interactive={false}
          levels={6}
          scale={1}
          seed={0}
          shimmer={0.35}
          shape="round"
          size={7}
          speed={0.55}
        />
        {/* Subtle depth vignette & CAD baseline hairlines */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_28%,rgba(7,9,12,0.72)_100%)]" />
        <svg className="absolute inset-0 w-full h-full opacity-[0.14]">
          <line
            x1="0"
            y1="22%"
            x2="100%"
            y2="22%"
            stroke="var(--color-accent-primary)"
            strokeOpacity="0.22"
            strokeDasharray="4 8"
          />
          <line
            x1="0"
            y1="78%"
            x2="100%"
            y2="78%"
            stroke="var(--color-accent-primary)"
            strokeOpacity="0.16"
            strokeDasharray="4 8"
          />
        </svg>
      </div>

      {/* Cinematic 3-Stage Boot Preloader: RTL Stroke Formation -> White Fill -> Click to Enter */}
      {stagePhase !== 'ready' && (
        <WelcomeBootStage
          phase={stagePhase}
          strokeProgress={strokeProgress}
          onEnter={handleEnterFromBootStage}
          loadingLabel={tr(
            'Loading MAHARIF studio…',
            'جارٍ تحميل استوديو محارف…',
          )}
          enterLabel={tr(
            'Enter MAHARIF Studio',
            'الدخول إلى استوديو محارف',
          )}
        />
      )}

      {/* Main Precision-Aligned 2-Column Stage — staggered reveal once interfaces load */}
      {showBoxes && (
      <main className="relative z-10 flex-1 flex items-center justify-center px-5 sm:px-8 py-6 sm:py-10">
        <div className="w-full max-w-[1160px]">

          {/* Synchronized Container Grid — top edges & bottom edges aligned to 0px tolerance */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
            {/* Start Column: Stacked Liquid Glass Brand Identity Card + Active Project Launch Card */}
            <section
              data-testid="welcome-hero-column"
              className="lg:col-span-6 flex flex-col gap-3"
            >
              {/* Brand Identity Container: Replaceable Release Cover + Cropped محارف Stroke + Liquid Glass */}
              <div
                data-testid="welcome-brand-card"
                className="group flex-1 welcome-liquid-glass-brand welcome-border-sweep welcome-card-enter welcome-stagger-0 rounded-none p-6 sm:p-7 flex flex-col justify-center"
              >
                {/* Layer 1: Replaceable per-version cover artwork (swap path in APP_RELEASE_INFO.releaseCoverImage) */}
                {APP_RELEASE_INFO.releaseCoverImage && (
                  <img
                    src={APP_RELEASE_INFO.releaseCoverImage}
                    alt=""
                    aria-hidden="true"
                    data-testid="welcome-release-cover"
                    className={`pointer-events-none select-none absolute inset-0 w-full h-full object-cover opacity-85 transition-transform duration-300 ${
                      isRtl ? '' : '-scale-x-100'
                    }`}
                  />
                )}

                {/* Layer 2: Contrast-safe Liquid Glass specular sheen & directional readability scrim */}
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 ${
                    isRtl
                      ? 'bg-[linear-gradient(250deg,rgba(10,13,17,0.74)_0%,rgba(10,13,17,0.36)_46%,rgba(140,198,63,0.05)_100%)]'
                      : 'bg-[linear-gradient(110deg,rgba(10,13,17,0.74)_0%,rgba(10,13,17,0.36)_46%,rgba(140,198,63,0.05)_100%)]'
                  }`}
                />

                {/* Layer 3: Oversized cropped `محارف` unified outer-contour gradient stroke */}
                {APP_RELEASE_INFO.releaseCoverStrokeWatermark && (
                  <svg
                    aria-hidden="true"
                    data-testid="welcome-brand-stroke-watermark"
                    viewBox="0 0 560 280"
                    preserveAspectRatio="xMidYMid slice"
                    className="pointer-events-none select-none absolute inset-0 w-full h-full"
                  >
                    <defs>
                      <filter
                        id="maharif-unified-stroke-filter"
                        x="-10%"
                        y="-10%"
                        width="120%"
                        height="120%"
                        colorInterpolationFilters="sRGB"
                      >
                        <feMorphology
                          in="SourceAlpha"
                          operator="dilate"
                          radius="1.25"
                          result="expanded"
                        />
                        <feComposite
                          in="expanded"
                          in2="SourceAlpha"
                          operator="out"
                          result="ring"
                        />
                        <feFlood floodColor="#FFFFFF" floodOpacity="1" result="white" />
                        <feComposite in="white" in2="ring" operator="in" />
                      </filter>

                      <mask
                        id="maharif-crop-stroke-mask"
                        maskUnits="userSpaceOnUse"
                        x="0"
                        y="0"
                        width="560"
                        height="280"
                      >
                        <g
                          transform={
                            isRtl
                              ? 'translate(-155 12) scale(0.68)'
                              : 'translate(180 12) scale(0.68)'
                          }
                          fill="#FFFFFF"
                          filter="url(#maharif-unified-stroke-filter)"
                        >
                          {MAHARIF_LOGO_BODY_PATHS.map((d, index) => (
                            <path key={index} d={d} />
                          ))}
                          <rect
                            x={MAHARIF_LOGO_NUQTA_RECT.x}
                            y={MAHARIF_LOGO_NUQTA_RECT.y}
                            width={MAHARIF_LOGO_NUQTA_RECT.width}
                            height={MAHARIF_LOGO_NUQTA_RECT.height}
                            transform={MAHARIF_LOGO_NUQTA_RECT.transform}
                          />
                        </g>
                      </mask>

                      <linearGradient
                        id="maharif-crop-stroke-grad"
                        x1={isRtl ? '0%' : '100%'}
                        y1="0%"
                        x2={isRtl ? '60%' : '40%'}
                        y2="92%"
                      >
                        <stop offset="0%" stopColor="#E4FCBE" stopOpacity="0.68" />
                        <stop offset="46%" stopColor="#8CC63F" stopOpacity="0.34" />
                        <stop offset="82%" stopColor="#8CC63F" stopOpacity="0.10" />
                        <stop offset="100%" stopColor="#8CC63F" stopOpacity="0" />
                      </linearGradient>
                    </defs>

                    <g className="welcome-stroke-glow-hover">
                      <g mask="url(#maharif-crop-stroke-mask)">
                        <rect
                          width="560"
                          height="280"
                          fill="url(#maharif-crop-stroke-grad)"
                        />
                        <rect
                          width="560"
                          height="280"
                          fill="#F3FFE0"
                          className="welcome-stroke-sweep-layer"
                        />
                      </g>
                    </g>
                  </svg>
                )}

                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-white/[0.06] to-transparent"
                />

                {/* Layer 4: Foreground Brand Lockup (clicking the logo opens About & Release Notes) */}
                <div className="relative z-10">
                  <div className="flex flex-col items-start">
                    {onOpenAbout ? (
                      <StudioTooltip
                        label={tr('Release Notes', 'ملاحظات الإصدار')}
                        side="top"
                      >
                        <button
                          type="button"
                          data-testid="welcome-about-btn"
                          onClick={onOpenAbout}
                          aria-label={tr('About MAHARIF & Release Notes', 'حول محارف وملاحظات الإصدار')}
                          className="group/logo flex flex-col items-start text-start rounded-none cursor-pointer transition-opacity hover:opacity-95 focus-visible:outline-1 focus-visible:outline-accent-primary"
                        >
                          <div className="flex items-center gap-3.5">
                            <img
                              src="/icon.svg"
                              alt=""
                              aria-hidden="true"
                              width={48}
                              height={48}
                              className="w-11 h-11 sm:w-12 sm:h-12 shrink-0 select-none"
                            />
                            <MaharifWordmark className="text-[64px] sm:text-[74px] leading-[1.08]" />
                          </div>
                          <div
                            dir="ltr"
                            data-testid="welcome-brand-version"
                            className="mt-1.5 inline-flex items-baseline gap-2.5 text-[13px] font-mono font-semibold tracking-[0.34em] text-accent-soft group-hover/logo:text-accent-bright uppercase transition-colors"
                          >
                            <span>{APP_RELEASE_INFO.brandEn}</span>
                            <span className="tracking-[0.16em] text-ink-secondary/85 group-hover/logo:text-ink-bright normal-case transition-colors">
                              {APP_RELEASE_INFO.releaseTag}
                            </span>
                          </div>
                        </button>
                      </StudioTooltip>
                    ) : (
                      <>
                        <div className="flex items-center gap-3.5">
                          <img
                            src="/icon.svg"
                            alt=""
                            aria-hidden="true"
                            width={48}
                            height={48}
                            className="w-11 h-11 sm:w-12 sm:h-12 shrink-0 select-none"
                          />
                          <MaharifWordmark className="text-[64px] sm:text-[74px] leading-[1.08]" />
                        </div>
                        <div
                          dir="ltr"
                          data-testid="welcome-brand-version"
                          className="mt-1.5 inline-flex items-baseline gap-2.5 text-[13px] font-mono font-semibold tracking-[0.34em] text-accent-soft uppercase"
                        >
                          <span>{APP_RELEASE_INFO.brandEn}</span>
                          <span className="tracking-[0.16em] text-ink-secondary/85 normal-case">
                            {APP_RELEASE_INFO.releaseTag}
                          </span>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="h-px w-full bg-white/[0.12] my-4" />

                  <h1
                    id="maharif-welcome-heading"
                    data-testid="welcome-slogan"
                    className="text-lg sm:text-[22px] font-semibold text-ink-bright leading-[1.35] tracking-[-0.01em]"
                  >
                    {tr(
                      'Arabic Type Design & Engineering',
                      'محارف لتصميم وهندسة الخطوط العربية',
                    )}
                  </h1>

                  <p className="mt-2.5 text-[13px] text-ink-secondary/85 leading-relaxed">
                    {tr(APP_RELEASE_INFO.sloganEn, APP_RELEASE_INFO.sloganAr)}
                  </p>
                </div>
              </div>

              {/* Active Project Entry & Direct Creation Card — Liquid Glass */}
              <div
                data-testid="welcome-project-card"
                className="welcome-liquid-glass welcome-border-sweep welcome-card-enter welcome-stagger-1 overflow-hidden rounded-none p-5 space-y-4"
              >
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

                <div
                  data-testid="welcome-quick-links-box"
                  className="pt-3.5 border-t border-white/[0.07] grid grid-cols-1 sm:grid-cols-2 gap-2"
                >
                  <button
                    type="button"
                    data-testid="welcome-new-project-btn"
                    onClick={onCreateNewProject}
                    className="h-[34px] px-3 inline-flex items-center justify-center gap-1.5 text-xs studio-btn rounded-none whitespace-nowrap cursor-pointer"
                  >
                    <Plus weight="bold" className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
                    <span className="truncate">{tr('New Font Project', 'مشروع خط جديد')}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="welcome-import-font-btn"
                    onClick={onImportFont}
                    className="h-[34px] px-3 inline-flex items-center justify-center gap-1.5 text-xs studio-btn rounded-none whitespace-nowrap cursor-pointer"
                  >
                    <FileArrowUp weight="regular" className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
                    <span className="truncate">{tr('Import Font', 'استيراد خط')}</span>
                    <span dir="ltr" className="font-mono text-[10.5px] text-ink-subtle shrink-0">
                      .otf/.ttf
                    </span>
                  </button>

                  {onOpenSampleProject && (
                    <button
                      type="button"
                      data-testid="welcome-sample-project-btn"
                      onClick={onOpenSampleProject}
                      className="h-[34px] px-3 inline-flex items-center justify-center gap-1.5 text-xs studio-btn-elevated rounded-none whitespace-nowrap cursor-pointer"
                    >
                      <Sparkle weight="fill" className="w-3.5 h-3.5 text-accent-soft shrink-0" />
                      <span className="truncate">{tr('Try Sample Font', 'جرّب الخط النموذجي')}</span>
                    </button>
                  )}

                  {onOpenWorkflowGuide && (
                    <button
                      type="button"
                      data-testid="welcome-workflow-guide-btn"
                      onClick={onOpenWorkflowGuide}
                      className="h-[34px] px-3 inline-flex items-center justify-center gap-1.5 text-xs studio-btn-elevated border-accent-primary/35 hover:border-accent-primary/70 rounded-none whitespace-nowrap cursor-pointer"
                    >
                      <Compass weight="duotone" className="w-4 h-4 text-accent-primary shrink-0" />
                      <span className="truncate">
                        {tr('Workflow Guide', 'دليل مسار التصميم')}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* End Column: Equal-Height 3×2 Quick Launch Grid */}
            <section
              data-testid="welcome-shortcuts-column"
              className="lg:col-span-6 flex flex-col"
            >
              <div
                data-testid="welcome-shortcuts-grid"
                className="flex-1 grid grid-cols-1 sm:grid-cols-2 sm:grid-rows-3 gap-3"
              >
                {WELCOME_SHORTCUT_ITEMS.map((item, idx) => {
                  const Icon = SHORTCUT_ICONS[item.id];
                  const disabled = item.requiresProject && !targetProject;
                  const staggerClass = `welcome-stagger-${Math.min(7, idx + 2)}`;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`welcome-shortcut-${item.id}`}
                      disabled={disabled}
                      onClick={() => onLaunchSection(item.section)}
                      className={`group relative overflow-hidden h-full text-start p-4 rounded-none flex flex-col justify-between gap-3 focus-visible:outline-1 focus-visible:outline-accent-primary welcome-card-enter ${staggerClass} ${
                        disabled
                          ? 'welcome-liquid-glass-disabled text-ink-subtle/60 cursor-not-allowed'
                          : 'welcome-liquid-glass welcome-liquid-glass-interactive welcome-border-sweep text-ink-primary cursor-pointer'
                      }`}
                    >
                      {/* Top-End Emerald Sheen (mirrors the Brand Card corner glow) */}
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 welcome-card-corner-bloom transition-opacity duration-200 ${
                          disabled
                            ? 'opacity-25'
                            : 'opacity-70 group-hover:opacity-100'
                        }`}
                      />

                      {/* Oversized 2× 1px Cropped Stroke-Drawn Icon Watermark (176px, rotated 5°) with Slow Hover Light Sweep + Glow */}
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none select-none absolute -top-9 -end-9 rotate-[5deg] welcome-card-corner-stroke welcome-stroke-glow-hover ${
                          disabled
                            ? 'opacity-30'
                            : 'opacity-70 group-hover:opacity-100 group-hover:scale-[1.03]'
                        }`}
                      >
                        <div className="relative w-[176px] h-[176px]">
                          <WelcomeDecorativeIcon
                            id={item.id}
                            className="w-full h-full text-[#C8F08D]"
                          />
                          {!disabled && (
                            <WelcomeDecorativeIcon
                              id={item.id}
                              className="absolute inset-0 w-full h-full text-[#F6FFE8] welcome-stroke-sweep-layer"
                            />
                          )}
                        </div>
                      </div>

                      {/* Card Foreground Header with Enlarged Leading Icon */}
                      <div className="relative z-10 flex items-center gap-2.5 min-w-0 pe-12">
                        <Icon
                          weight="regular"
                          className={`w-6 h-6 shrink-0 transition-colors ${
                            disabled
                              ? 'text-ink-subtle/50'
                              : 'text-ink-secondary group-hover:text-accent-soft'
                          }`}
                        />
                        <span className="text-[13.5px] font-semibold truncate group-hover:text-ink-bright">
                          {tr(item.titleEn, item.titleAr)}
                        </span>
                      </div>

                      <p
                        className={`relative z-10 text-[11.5px] leading-relaxed ${
                          disabled
                            ? 'text-ink-subtle/60'
                            : 'text-ink-secondary/80 group-hover:text-ink-primary'
                        }`}
                      >
                        {tr(item.descriptionEn, item.descriptionAr)}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      </main>
      )}

      {/* Bottom Utility Footer — direction-locked Liquid Glass bar */}
      {showBoxes && (
      <footer
        dir="ltr"
        className="relative z-10 shrink-0 px-5 sm:px-7 py-2.5 welcome-liquid-glass-footer welcome-footer-enter flex flex-wrap items-center justify-between gap-3 text-[11.5px] text-ink-subtle"
      >
        <label className="inline-flex items-center gap-2 text-[11.5px] text-ink-muted hover:text-ink-primary cursor-pointer select-none transition-colors">
          <StudioCheckbox
            data-testid="welcome-startup-toggle"
            checked={showOnStartup}
            onChange={(e) => onToggleShowOnStartup(e.target.checked)}
          />
          <span dir={isRtl ? 'rtl' : 'ltr'}>
            {tr(
              'Show welcome screen when opening MAHARIF',
              'عرض الشاشة الترحيبية عند فتح التطبيق',
            )}
          </span>
        </label>

        <div className="flex items-center gap-1.5 shrink-0">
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
              className="w-7 h-7 inline-flex items-center justify-center rounded-none text-ink-muted hover:text-ink-bright hover:bg-white/[0.06] transition-colors shrink-0 focus-visible:outline-1 focus-visible:outline-accent-primary"
            >
              <GithubLogo weight="fill" className="w-4 h-4" />
            </a>
          </StudioTooltip>

          {onOpenWorkflowGuide && (
            <StudioTooltip
              label={tr('Font Design Workflow Guide', 'دليل مسار تصميم الخط')}
              side="top"
            >
              <button
                type="button"
                data-testid="welcome-footer-guide-btn"
                onClick={onOpenWorkflowGuide}
                aria-label={tr('Font Design Workflow Guide', 'دليل مسار تصميم الخط')}
                className="w-7 h-7 inline-flex items-center justify-center rounded-none text-accent-soft hover:text-accent-bright hover:bg-white/[0.06] transition-colors shrink-0 cursor-pointer focus-visible:outline-1 focus-visible:outline-accent-primary"
              >
                <Compass weight="duotone" className="w-4 h-4" />
              </button>
            </StudioTooltip>
          )}

          {onOpenShortcuts && (
            <StudioTooltip
              label={tr('Keyboard Shortcuts', 'اختصارات لوحة المفاتيح')}
              shortcut="?"
              side="top"
            >
              <button
                type="button"
                data-testid="welcome-shortcuts-btn"
                onClick={onOpenShortcuts}
                aria-label={tr('Keyboard Shortcuts', 'اختصارات لوحة المفاتيح')}
                className="w-7 h-7 inline-flex items-center justify-center rounded-none text-ink-muted hover:text-ink-bright hover:bg-white/[0.06] transition-colors shrink-0 cursor-pointer focus-visible:outline-1 focus-visible:outline-accent-primary"
              >
                <Keyboard weight="regular" className="w-4 h-4" />
              </button>
            </StudioTooltip>
          )}

          <StudioTooltip
            label={
              locale === 'ar'
                ? 'Switch to English (EN)'
                : 'التبديل إلى العربية (AR)'
            }
            side="top"
          >
            <button
              type="button"
              data-testid="welcome-locale-toggle"
              onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
              aria-label={tr('Switch to Arabic', 'التبديل إلى الإنجليزية')}
              className="w-7 h-7 inline-flex items-center justify-center rounded-none text-ink-muted hover:text-ink-bright hover:bg-white/[0.06] transition-colors shrink-0 cursor-pointer focus-visible:outline-1 focus-visible:outline-accent-primary"
            >
              <Translate weight="regular" className="w-4 h-4" />
            </button>
          </StudioTooltip>

          <span aria-hidden="true" className="w-px h-4 bg-white/[0.08] mx-1" />

          <StudioTooltip label={tr('Close', 'إغلاق')} shortcut="Esc" side="top">
            <button
              type="button"
              data-testid="welcome-dismiss-btn"
              onClick={onDismiss}
              aria-label={tr('Close', 'إغلاق')}
              className="w-7 h-7 inline-flex items-center justify-center rounded-none studio-btn text-ink-secondary hover:text-ink-bright shrink-0 cursor-pointer focus-visible:outline-1 focus-visible:outline-accent-primary"
            >
              <X weight="bold" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>
        </div>
      </footer>
      )}
    </div>
  );
}
