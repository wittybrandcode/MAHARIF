import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Command,
  Compass,
  DotsThree,
  DownloadSimple,
  FileZip,
  Folders,
  GearSix,
  Hammer,
  Keyboard,
  PenNib,
  PlugsConnected,
  Plus,
  Ruler,
  SlidersHorizontal,
  Sparkle,
  SquaresFour,
  Translate,
} from '@phosphor-icons/react';
import {
  PRIMARY_NAV_GROUPS,
  PRIMARY_NAV_ITEMS,
  normalizeStudioSection,
  resolveHeaderBreadcrumb,
  resolveNavItemLabels,
} from '../domain/studioChromeModel';
import type { FontProject, NavigationSection, SaveState } from '../domain/types';
import { APP_RELEASE_INFO } from '../domain/welcomeScreenModel';
import { STUDIO_BRAND, useUiLocale } from '../i18n/uiLocale';
import { useStudioPreferences } from '../state/StudioPreferencesContext';
import { MaharifWordmark, MaharifWordmarkFilters } from './MaharifWordmark';
import { StudioStatusBar } from './StudioStatusBar';
import { StudioTooltip } from './StudioTooltip';

const NAV_ICONS: Partial<Record<NavigationSection, typeof Folders>> = {
  projects: Folders,
  inventory: SquaresFour,
  workspace: PenNib,
  bridge: PlugsConnected,
  metrics: Ruler,
  preview: Translate,
  build: Hammer,
};

interface StudioShellProps {
  activeSection: NavigationSection;
  onSelectSection: (section: NavigationSection) => void;
  activeProject: FontProject | null;
  saveState: SaveState;
  onRetrySave?: () => void;
  validationErrorCount: number;
  onOpenNewProject: () => void;
  onOpenExportModal: () => void;
  onExportArchive: () => void;
  onOpenCommandPalette?: () => void;
  onOpenWelcome?: () => void;
  onOpenShortcuts?: () => void;
  onOpenWorkflowGuide?: () => void;
  onOpenPreferences?: () => void;
  onOpenStorageManager?: () => void;
  onOpenAbout?: () => void;
  desktopUpdateVersion?: string | null;
  desktopUpdateDownloading?: boolean;
  onOpenDesktopUpdate?: () => void;
  topTabsBar?: ReactNode;
  children: ReactNode;
}

export function StudioShell({
  activeSection,
  onSelectSection,
  activeProject,
  saveState,
  onRetrySave,
  validationErrorCount,
  onOpenNewProject,
  onOpenExportModal,
  onExportArchive,
  onOpenCommandPalette,
  onOpenWelcome,
  onOpenShortcuts,
  onOpenWorkflowGuide,
  onOpenPreferences,
  onOpenStorageManager,
  onOpenAbout,
  desktopUpdateVersion,
  desktopUpdateDownloading,
  onOpenDesktopUpdate,
  topTabsBar,
  children,
}: StudioShellProps) {
  const { locale, setLocale, tr } = useUiLocale();
  const { preferences } = useStudioPreferences();
  const [studioMenuOpen, setStudioMenuOpen] = useState(false);
  const studioMenuRef = useRef<HTMLDivElement | null>(null);

  const normalizedSection = normalizeStudioSection(activeSection);
  const breadcrumb = resolveHeaderBreadcrumb({
    locale,
    activeProject,
    activeSection,
  });

  useEffect(() => {
    if (!studioMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (studioMenuRef.current && !studioMenuRef.current.contains(target)) {
        setStudioMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setStudioMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [studioMenuOpen]);

  const handleNavClick = (section: NavigationSection, requiresProject: boolean) => {
    if (requiresProject && !activeProject) return;
    onSelectSection(section);
  };

  const runMenuAction = (action?: () => void) => {
    setStudioMenuOpen(false);
    action?.();
  };

  const renderPrimaryNav = () => (
    <nav
      aria-label={tr('Primary workspace navigation', 'شريط التنقل الرئيسي')}
      data-testid="studio-top-nav"
      className="h-[32px] p-[2px] bg-surface-well border border-white/[0.08] rounded-none flex items-center shrink-0 select-none studio-titlebar-nodrag"
    >
      {PRIMARY_NAV_GROUPS.map((group, groupIdx) => {
        const items = PRIMARY_NAV_ITEMS.filter((item) => item.group === group.key);
        return (
          <div key={group.key} className="flex items-center h-full shrink-0">
            {groupIdx > 0 && (
              <span
                aria-hidden="true"
                className="w-px h-3.5 bg-white/[0.1] mx-1 2xl:mx-1.5 shrink-0"
              />
            )}
            <div className="flex items-center h-full gap-0.5 shrink-0">
              {items.map((item) => {
                const Icon = NAV_ICONS[item.id] ?? Folders;
                const isActive = normalizedSection === item.id;
                const disabled = item.requiresProject && !activeProject;
                const { fullLabel, compactLabel, hasCompactVariant } = resolveNavItemLabels(
                  item,
                  locale,
                );
                return (
                  <StudioTooltip
                    key={item.id}
                    label={
                      item.id === 'build' && activeProject && validationErrorCount > 0
                        ? `${fullLabel} (${validationErrorCount} ${tr('errors', 'أخطاء')})`
                        : fullLabel
                    }
                    side="bottom"
                  >
                    <button
                      type="button"
                      data-testid={`nav-${item.id}`}
                      disabled={disabled}
                      onClick={() => handleNavClick(item.id, item.requiresProject)}
                      aria-label={fullLabel}
                      aria-current={isActive ? 'page' : undefined}
                      className={`group relative h-full px-1.5 xl:px-2 2xl:px-2.5 rounded-none flex items-center gap-1 xl:gap-1.5 text-[11.5px] xl:text-[12px] leading-none whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-1 focus-visible:outline-accent-primary ${
                        isActive
                          ? 'bg-surface-elevated text-ink-bright font-semibold shadow-[inset_0_-2px_0_var(--color-accent-primary)]'
                          : disabled
                            ? 'bg-transparent text-ink-dim/60 font-medium cursor-not-allowed'
                            : 'bg-transparent text-ink-secondary font-medium hover:bg-white/[0.05] hover:text-ink-bright cursor-pointer'
                      }`}
                    >
                      <Icon
                        weight={isActive ? 'duotone' : 'regular'}
                        className={`w-[15px] h-[15px] shrink-0 transition-colors ${
                          isActive
                            ? 'text-accent-primary'
                            : disabled
                              ? 'text-ink-dim/60'
                              : 'text-ink-muted group-hover:text-ink-bright'
                        }`}
                      />
                      {hasCompactVariant ? (
                        <>
                          <span className="2xl:hidden">{compactLabel}</span>
                          <span className="hidden 2xl:inline">{fullLabel}</span>
                        </>
                      ) : (
                        <span>{fullLabel}</span>
                      )}
                      {item.id === 'build' && activeProject && validationErrorCount > 0 && (
                        <span
                          data-testid="nav-build-error-badge"
                          dir="ltr"
                          className={`text-[10.5px] font-mono tabular-nums leading-none ${
                            isActive ? 'text-status-warn-soft font-semibold' : 'text-status-warn'
                          }`}
                        >
                          ({validationErrorCount})
                        </span>
                      )}
                    </button>
                  </StudioTooltip>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );

  const renderStudioMenuPopover = () =>
    studioMenuOpen ? (
      <div
        role="menu"
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        data-testid="header-studio-menu-popover"
        aria-label={tr('Studio quick menu', 'قائمة الاستوديو السريعة')}
        className="absolute end-0 top-full mt-1.5 w-60 studio-popover-surface z-[140] py-1"
      >
        {activeProject && onOpenCommandPalette && (
          <button
            type="button"
            role="menuitem"
            data-testid="studio-menu-command-palette"
            onClick={() => runMenuAction(onOpenCommandPalette)}
            className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[12px] text-ink-primary hover:bg-white/[0.06] hover:text-ink-bright transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Command weight="regular" className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
              <span className="truncate">{tr('Command Palette', 'لوحة الأوامر والبحث')}</span>
            </span>
            <kbd
              dir="ltr"
              className="text-[10px] font-mono text-ink-muted bg-white/[0.05] px-1.5 py-0.5 shrink-0"
            >
              Ctrl+K
            </kbd>
          </button>
        )}

        {activeProject && activeSection !== 'projects' && (
          <button
            type="button"
            role="menuitem"
            data-testid="studio-menu-new-project"
            onClick={() => runMenuAction(onOpenNewProject)}
            className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[12px] text-ink-primary hover:bg-white/[0.06] hover:text-ink-bright transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Plus weight="bold" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
              <span className="truncate">{tr('New Font Project', 'مشروع خط جديد')}</span>
            </span>
          </button>
        )}

        {activeProject && (onOpenCommandPalette || activeSection !== 'projects') && (
          <div className="my-1 border-t border-white/[0.07]" role="separator" />
        )}

        {onOpenPreferences && (
          <button
            type="button"
            role="menuitem"
            data-testid="studio-menu-preferences"
            onClick={() => runMenuAction(onOpenPreferences)}
            className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[12px] text-ink-primary hover:bg-white/[0.06] hover:text-ink-bright transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              <SlidersHorizontal weight="regular" className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
              <span className="truncate">{tr('Studio Preferences', 'تفضيلات التطبيق')}</span>
            </span>
            <kbd
              dir="ltr"
              className="text-[10px] font-mono text-ink-muted bg-white/[0.05] px-1.5 py-0.5 shrink-0"
            >
              Ctrl+,
            </kbd>
          </button>
        )}

        {onOpenWorkflowGuide && (
          <button
            type="button"
            role="menuitem"
            data-testid="studio-menu-workflow-guide"
            onClick={() => runMenuAction(onOpenWorkflowGuide)}
            className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[12px] text-ink-primary hover:bg-white/[0.06] hover:text-ink-bright transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Compass weight="regular" className="w-3.5 h-3.5 text-accent-soft shrink-0" />
              <span className="truncate">{tr('Workflow Guide', 'دليل مسار التصميم')}</span>
            </span>
          </button>
        )}

        {onOpenShortcuts && (
          <button
            type="button"
            role="menuitem"
            data-testid="studio-menu-shortcuts"
            onClick={() => runMenuAction(onOpenShortcuts)}
            className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[12px] text-ink-primary hover:bg-white/[0.06] hover:text-ink-bright transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Keyboard weight="regular" className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
              <span className="truncate">{tr('Keyboard Shortcuts', 'اختصارات لوحة المفاتيح')}</span>
            </span>
            <kbd
              dir="ltr"
              className="text-[10px] font-mono text-ink-muted bg-white/[0.05] px-1.5 py-0.5 shrink-0"
            >
              ?
            </kbd>
          </button>
        )}

        {onOpenAbout && (
          <>
            <div className="my-1 border-t border-white/[0.07]" role="separator" />
            <button
              type="button"
              role="menuitem"
              data-testid="studio-menu-about"
              onClick={() => runMenuAction(onOpenAbout)}
              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[12px] text-ink-secondary hover:bg-white/[0.06] hover:text-ink-bright transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Sparkle weight="duotone" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
                <span className="truncate">{tr("What's New & About", 'ما الجديد وحول محارف')}</span>
              </span>
              <span dir="ltr" className="text-[10px] font-mono tabular-nums text-ink-muted shrink-0">
                {APP_RELEASE_INFO.releaseTag}
              </span>
            </button>
          </>
        )}
      </div>
    ) : null;

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="h-screen flex flex-col overflow-hidden bg-surface-base text-ink-primary"
    >
      <MaharifWordmarkFilters />

      {/* Desktop Titlebar & Primary Mode Switcher — Calm 3-Zone Architectural Chrome */}
      <header className="h-12 shrink-0 bg-surface-panel border-b border-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] px-3 xl:px-4 flex items-center justify-between gap-2 xl:gap-3 studio-titlebar-drag">
        {/* Zone 1 (Start): Brand Mark & Concise Active Context */}
        <div className="min-w-0 shrink 2xl:flex-1 flex items-center gap-2 studio-titlebar-nodrag">
          <StudioTooltip
            label={
              onOpenWelcome
                ? tr(`${STUDIO_BRAND.bilingual} — Welcome Screen`, `${STUDIO_BRAND.bilingual} — الشاشة الترحيبية`)
                : STUDIO_BRAND.bilingual
            }
            side="bottom"
          >
            <button
              type="button"
              onClick={() => (onOpenWelcome ? onOpenWelcome() : onSelectSection('projects'))}
              aria-label={STUDIO_BRAND.bilingual}
              data-testid="studio-brand-monogram"
              className="bg-transparent border-0 p-0 flex items-center gap-2 cursor-pointer shrink-0 transition-opacity hover:opacity-90 focus-visible:outline-1 focus-visible:outline-accent-primary"
            >
              <img
                src="/icon.svg"
                alt=""
                aria-hidden="true"
                width={22}
                height={22}
                className="w-[22px] h-[22px] shrink-0 select-none"
              />
              <MaharifWordmark className="text-[22px]" />
            </button>
          </StudioTooltip>

          <span className="inline-block w-px h-4 bg-white/[0.1] shrink-0" aria-hidden="true" />

          <nav
            aria-label={tr('Breadcrumb', 'مسار التنقل')}
            className="flex items-center gap-1.5 text-[12px] min-w-0"
          >
            {breadcrumb.showVisibleBrandText ? (
              <button
                type="button"
                data-testid="studio-brand-breadcrumb"
                onClick={() => onSelectSection('projects')}
                className="font-semibold tracking-tight text-ink-secondary hover:text-ink-bright transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {breadcrumb.brandText}
              </button>
            ) : (
              <span data-testid="studio-brand-breadcrumb" className="sr-only">
                {breadcrumb.brandText}
              </span>
            )}

            {breadcrumb.showVisibleBrandText && (
              <span className="text-white/20 shrink-0 select-none" aria-hidden="true">
                /
              </span>
            )}

            {breadcrumb.isProjectContext ? (
              <StudioTooltip
                label={tr(`Back to Projects (${breadcrumb.contextLabel})`, `العودة إلى المشاريع (${breadcrumb.contextLabel})`)}
                side="bottom"
              >
                <button
                  type="button"
                  onClick={() => onSelectSection('projects')}
                  dir="auto"
                  className="text-ink-bright font-medium hover:text-accent-soft transition-colors truncate max-w-[116px] xl:max-w-[148px] 2xl:max-w-[210px] cursor-pointer text-start"
                >
                  {breadcrumb.contextLabel}
                </button>
              </StudioTooltip>
            ) : (
              <span className="text-ink-bright font-medium whitespace-nowrap shrink-0">
                {breadcrumb.contextLabel}
              </span>
            )}

            {breadcrumb.secondaryHint && (
              <>
                <span className="hidden 2xl:inline text-white/20 shrink-0 select-none" aria-hidden="true">
                  /
                </span>
                <span className="hidden 2xl:inline text-ink-secondary whitespace-nowrap shrink-0">
                  {breadcrumb.secondaryHint}
                </span>
              </>
            )}
          </nav>
        </div>

        {/* Zone 2 (Center): Primary Workspace Navigation */}
        {renderPrimaryNav()}

        {/* Zone 3 (End): Language, Release Notes, Compact Utilities, Single Primary CTA */}
        <div className="shrink-0 2xl:flex-1 flex items-center justify-end gap-1.5 xl:gap-2 studio-titlebar-nodrag">
          {/* Compact Bilingual Switcher */}
          <div
            role="group"
            dir="ltr"
            aria-label={tr('Interface language', 'لغة الواجهة')}
            className="studio-segmented h-[30px] p-[2px] gap-[2px] border-white/[0.08] shrink-0"
          >
            <button
              type="button"
              data-testid="ui-locale-en"
              aria-pressed={locale === 'en'}
              onClick={() => setLocale('en')}
              className={`h-full px-1.5 rounded-none text-[10.5px] font-mono font-semibold cursor-pointer transition-colors ${
                locale === 'en'
                  ? 'bg-surface-elevated text-ink-bright border border-white/[0.1]'
                  : 'bg-transparent border border-transparent text-ink-muted hover:text-ink-bright hover:bg-white/[0.05]'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              data-testid="ui-locale-ar"
              aria-pressed={locale === 'ar'}
              onClick={() => setLocale('ar')}
              className={`h-full px-1.5 rounded-none text-[10.5px] font-mono font-semibold cursor-pointer transition-colors ${
                locale === 'ar'
                  ? 'bg-surface-elevated text-ink-bright border border-white/[0.1]'
                  : 'bg-transparent border border-transparent text-ink-muted hover:text-ink-bright hover:bg-white/[0.05]'
              }`}
            >
              AR
            </button>
          </div>

          {/* Always-Visible Release Version & Updates Trigger */}
          {(onOpenAbout || (desktopUpdateVersion && onOpenDesktopUpdate)) && (
            <StudioTooltip
              label={
                desktopUpdateVersion
                  ? tr(
                      `Update v${desktopUpdateVersion} available — click to install`,
                      `يتوفر التحديث v${desktopUpdateVersion} — اضغط للتثبيت`,
                    )
                  : tr(
                      `Version ${APP_RELEASE_INFO.releaseTag} — What's New & Updates`,
                      `الإصدار ${APP_RELEASE_INFO.releaseTag} — ما الجديد والتحديثات`,
                    )
              }
              side="bottom"
            >
              <button
                type="button"
                data-testid="header-whats-new-btn"
                onClick={() => {
                  if (desktopUpdateVersion && onOpenDesktopUpdate) {
                    onOpenDesktopUpdate();
                  } else {
                    onOpenAbout?.();
                  }
                }}
                aria-label={
                  desktopUpdateVersion
                    ? tr(`Install update v${desktopUpdateVersion}`, `تثبيت التحديث v${desktopUpdateVersion}`)
                    : tr(
                        `Version ${APP_RELEASE_INFO.releaseTag} — What's New & Updates`,
                        `الإصدار ${APP_RELEASE_INFO.releaseTag} — ما الجديد والتحديثات`,
                      )
                }
                className={`relative h-[30px] px-2 rounded-none inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums cursor-pointer shrink-0 transition-colors ${
                  desktopUpdateVersion
                    ? 'bg-accent-surface border border-accent-border text-accent-soft hover:bg-accent-primary/20'
                    : 'studio-btn text-ink-primary hover:text-ink-bright border-accent-primary/25'
                }`}
              >
                <Sparkle
                  weight="duotone"
                  className="w-[14px] h-[14px] text-accent-primary shrink-0"
                />
                <span dir="ltr" className="font-semibold leading-none">
                  {desktopUpdateVersion ? `v${desktopUpdateVersion}` : APP_RELEASE_INFO.releaseTag}
                </span>
                {desktopUpdateVersion && (
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 bg-accent-primary shrink-0 animate-pulse"
                  />
                )}
              </button>
            </StudioTooltip>
          )}

          {/* Optional Direct Preferences Trigger (when explicitly enabled in Studio Preferences) */}
          {onOpenPreferences && preferences.general.showPreferencesInTopBar && (
            <StudioTooltip
              label={tr('Studio Preferences', 'تفضيلات التطبيق')}
              shortcut="Ctrl+,"
              side="bottom"
            >
              <button
                type="button"
                data-testid="header-preferences-btn"
                onClick={onOpenPreferences}
                aria-label={tr('Studio Preferences', 'تفضيلات التطبيق')}
                className="w-[30px] h-[30px] rounded-none inline-flex items-center justify-center studio-btn text-ink-secondary hover:text-ink-bright cursor-pointer shrink-0"
              >
                <SlidersHorizontal weight="regular" className="w-[15px] h-[15px]" />
              </button>
            </StudioTooltip>
          )}

          {activeSection === 'projects' || !activeProject ? (
            <>
              <div ref={studioMenuRef} className="relative shrink-0">
                <StudioTooltip label={tr('Studio Menu', 'قائمة الاستوديو')} side="bottom">
                  <button
                    type="button"
                    data-testid="header-studio-menu-btn"
                    aria-label={tr('Studio Menu', 'قائمة الاستوديو')}
                    aria-haspopup="menu"
                    aria-expanded={studioMenuOpen}
                    onClick={() => setStudioMenuOpen((prev) => !prev)}
                    className={`w-[30px] h-[30px] rounded-none inline-flex items-center justify-center studio-btn cursor-pointer transition-colors ${
                      studioMenuOpen
                        ? 'bg-surface-elevated text-ink-bright border-white/[0.16]'
                        : 'text-ink-secondary hover:text-ink-bright'
                    }`}
                  >
                    <DotsThree weight="bold" className="w-[17px] h-[17px]" />
                  </button>
                </StudioTooltip>
                {renderStudioMenuPopover()}
              </div>

              <button
                type="button"
                onClick={onOpenNewProject}
                aria-label={tr('New Project', 'مشروع جديد')}
                className="h-[30px] inline-flex items-center gap-1.5 px-3 text-[12px] studio-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus weight="bold" className="w-[15px] h-[15px] shrink-0" />
                <span>{tr('New Project', 'مشروع جديد')}</span>
              </button>
            </>
          ) : (
            <>
              {/* Compact Project Utility Rail: Save .mft | Project Settings | Studio Quick Menu */}
              <div
                ref={studioMenuRef}
                className="relative studio-segmented h-[30px] p-[2px] gap-[2px] border-white/[0.08] shrink-0"
              >
                <StudioTooltip label={tr('Save Project Archive (.mft)', 'حفظ ملف المشروع (.mft)')} side="bottom">
                  <button
                    type="button"
                    data-testid="header-export-mft-btn"
                    onClick={onExportArchive}
                    aria-label={tr('Export .mft Project', 'تصدير مشروع .mft')}
                    className="flex w-[28px] h-full rounded-none items-center justify-center bg-transparent text-ink-secondary hover:bg-white/[0.07] hover:text-ink-bright transition-colors cursor-pointer"
                  >
                    <FileZip weight="regular" className="w-[15px] h-[15px]" />
                  </button>
                </StudioTooltip>
                <StudioTooltip label={tr('Project Settings', 'إعدادات المشروع')} side="bottom">
                  <button
                    type="button"
                    data-testid="nav-settings"
                    aria-label={tr('Project Settings', 'إعدادات المشروع')}
                    aria-current={normalizedSection === 'settings' ? 'page' : undefined}
                    onClick={() => onSelectSection('settings')}
                    className={`w-[28px] h-full rounded-none flex items-center justify-center transition-colors cursor-pointer ${
                      normalizedSection === 'settings'
                        ? 'bg-surface-elevated text-accent-primary shadow-[inset_0_-2px_0_var(--color-accent-primary)]'
                        : 'bg-transparent text-ink-secondary hover:bg-white/[0.07] hover:text-ink-bright'
                    }`}
                  >
                    <GearSix
                      weight={normalizedSection === 'settings' ? 'duotone' : 'regular'}
                      className="w-[15px] h-[15px]"
                    />
                  </button>
                </StudioTooltip>
                <StudioTooltip label={tr('More Studio Actions (Ctrl+K)', 'خيارات الاستوديو (Ctrl+K)')} side="bottom">
                  <button
                    type="button"
                    data-testid="header-studio-menu-btn"
                    aria-label={tr('Studio Menu', 'قائمة الاستوديو')}
                    aria-haspopup="menu"
                    aria-expanded={studioMenuOpen}
                    onClick={() => setStudioMenuOpen((prev) => !prev)}
                    className={`w-[28px] h-full rounded-none flex items-center justify-center transition-colors cursor-pointer ${
                      studioMenuOpen
                        ? 'bg-surface-elevated text-ink-bright'
                        : 'bg-transparent text-ink-secondary hover:bg-white/[0.07] hover:text-ink-bright'
                    }`}
                  >
                    <DotsThree weight="bold" className="w-[17px] h-[17px]" />
                  </button>
                </StudioTooltip>
                {renderStudioMenuPopover()}
              </div>

              <button
                type="button"
                data-testid="header-export-font-btn"
                onClick={onOpenExportModal}
                aria-label={tr('Export Font', 'تصدير الخط')}
                className="h-[30px] px-3 inline-flex items-center gap-1.5 text-[12px] studio-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
              >
                <DownloadSimple weight="bold" className="w-[15px] h-[15px] shrink-0" />
                <span>{tr('Export', 'تصدير')}</span>
              </button>
            </>
          )}
        </div>
      </header>

      {topTabsBar}

      {/* Active Viewport */}
      <main className="flex-1 min-h-0 overflow-hidden flex flex-col bg-surface-base">
        {children}
      </main>

      {/* Bottom Desktop Status Bar */}
      <StudioStatusBar
        activeProject={activeProject}
        activeSection={normalizedSection}
        saveState={saveState}
        onRetrySave={onRetrySave}
        desktopUpdateVersion={desktopUpdateVersion}
        desktopUpdateDownloading={desktopUpdateDownloading}
        onOpenDesktopUpdate={onOpenDesktopUpdate}
        onOpenShortcuts={onOpenShortcuts}
        onOpenWorkflowGuide={onOpenWorkflowGuide}
        onOpenPreferences={onOpenPreferences}
        onOpenStorageManager={onOpenStorageManager}
        onOpenAbout={onOpenAbout}
      />
    </div>
  );
}
