import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import {
  Command,
  DownloadSimple,
  FileZip,
  Folders,
  GearSix,
  Hammer,
  List,
  PenNib,
  PlugsConnected,
  Plus,
  Ruler,
  SquaresFour,
  Translate,
  X,
} from '@phosphor-icons/react';
import type { FontProject, NavigationSection, SaveState } from '../domain/types';
import {
  STUDIO_BRAND,
  localizeSectionTitle,
  useUiLocale,
} from '../i18n/uiLocale';
import { MaharifWordmark, MaharifWordmarkFilters } from './MaharifWordmark';
import { StudioStatusBar } from './StudioStatusBar';
import { StudioTooltip } from './StudioTooltip';
import { PWAInstallButton } from './pwa/PWAInstallButton';

interface NavItem {
  id: NavigationSection;
  labelEn: string;
  labelAr: string;
  compactLabelEn?: string;
  compactLabelAr?: string;
  icon: typeof Folders;
  requiresProject: boolean;
  group: 'studio' | 'authoring' | 'arabic' | 'delivery';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'projects', labelEn: 'Projects', labelAr: 'المشاريع', icon: Folders, requiresProject: false, group: 'studio' },
  { id: 'inventory', labelEn: 'Inventory', labelAr: 'المخزون', icon: SquaresFour, requiresProject: true, group: 'authoring' },
  { id: 'workspace', labelEn: 'Workspace', labelAr: 'الرسم', icon: PenNib, requiresProject: true, group: 'authoring' },
  { id: 'bridge', labelEn: 'AI Bridge', labelAr: 'جسر Illustrator', compactLabelEn: 'Bridge', compactLabelAr: 'الجسر', icon: PlugsConnected, requiresProject: true, group: 'authoring' },
  { id: 'metrics', labelEn: 'Metrics & Kerning', labelAr: 'المقاييس والتقارب', compactLabelEn: 'Metrics', compactLabelAr: 'المقاييس', icon: Ruler, requiresProject: true, group: 'authoring' },
  { id: 'preview', labelEn: 'Shaping & Preview', labelAr: 'الربط والمعاينة', compactLabelEn: 'Preview', compactLabelAr: 'المعاينة', icon: Translate, requiresProject: true, group: 'arabic' },
  { id: 'build', labelEn: 'Build & Export', labelAr: 'البناء والتصدير', compactLabelEn: 'Export', compactLabelAr: 'التصدير', icon: Hammer, requiresProject: true, group: 'delivery' },
];

interface StudioShellProps {
  activeSection: NavigationSection;
  onSelectSection: (section: NavigationSection) => void;
  activeProject: FontProject | null;
  saveState: SaveState;
  validationErrorCount: number;
  onOpenNewProject: () => void;
  onOpenExportModal: () => void;
  onExportArchive: () => void;
  onOpenCommandPalette?: () => void;
  onOpenWelcome?: () => void;
  onOpenShortcuts?: () => void;
  onOpenPreferences?: () => void;
  onOpenStorageManager?: () => void;
  onOpenAbout?: () => void;
  topTabsBar?: ReactNode;
  children: ReactNode;
}

export function StudioShell({
  activeSection,
  onSelectSection,
  activeProject,
  saveState,
  validationErrorCount,
  onOpenNewProject,
  onOpenExportModal,
  onExportArchive,
  onOpenCommandPalette,
  onOpenWelcome,
  onOpenShortcuts,
  onOpenPreferences,
  onOpenStorageManager,
  onOpenAbout,
  topTabsBar,
  children,
}: StudioShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileDrawerRef = useRef<HTMLDivElement | null>(null);
  const { locale, setLocale, tr } = useUiLocale();

  useModalFocusTrap(mobileDrawerRef, mobileMenuOpen);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [mobileMenuOpen]);

  const normalizedSection: NavigationSection =
    activeSection === 'kerning'
      ? 'metrics'
      : activeSection === 'shaping'
        ? 'preview'
        : activeSection === 'validation'
          ? 'build'
          : activeSection;

  const groups: Array<{ key: NavItem['group']; label: string }> = [
    { key: 'studio', label: tr('Studio', 'الاستوديو') },
    { key: 'authoring', label: tr('Authoring', 'التصميم والرسم') },
    { key: 'arabic', label: tr('Arabic Script', 'الخط العربي') },
    { key: 'delivery', label: tr('Build & Export', 'البناء والتصدير') },
  ];

  const handleNavClick = (item: NavItem) => {
    if (item.requiresProject && !activeProject) return;
    onSelectSection(item.id);
    setMobileMenuOpen(false);
  };

  const renderPrimaryNavButtons = () => (
    <nav
      aria-label={tr('Primary workspace navigation', 'شريط التنقل الرئيسي')}
      data-testid="studio-top-nav"
      className="hidden lg:flex items-center h-9 p-[2px] bg-surface-input border border-white/[0.09] shadow-[inset_0_1px_2px_rgba(0,0,0,0.32)] rounded-none min-w-0 select-none overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden studio-titlebar-nodrag"
    >
      {groups.map((group, groupIdx) => {
        const items = NAV_ITEMS.filter((item) => item.group === group.key);
        return (
          <div
            key={group.key}
            className={`flex items-center h-full gap-0.5 shrink-0 ${
              groupIdx > 0 ? 'ps-1 ms-1 2xl:ps-1.5 2xl:ms-1.5 border-s border-white/[0.1]' : ''
            }`}
          >
            {items.map((item) => {
              const Icon = item.icon;
              const isActive = normalizedSection === item.id;
              const disabled = item.requiresProject && !activeProject;
              const itemLabel = locale === 'ar' ? item.labelAr : item.labelEn;
              const compactLabel =
                locale === 'ar' ? (item.compactLabelAr ?? item.labelAr) : (item.compactLabelEn ?? item.labelEn);
              return (
                <StudioTooltip
                  key={item.id}
                  label={
                    item.id === 'build' && activeProject && validationErrorCount > 0
                      ? `${itemLabel} (${validationErrorCount} ${tr('errors', 'أخطاء')})`
                      : itemLabel
                  }
                  side="bottom"
                >
                  <button
                    type="button"
                    data-testid={`nav-${item.id}`}
                    disabled={disabled}
                    onClick={() => handleNavClick(item)}
                    aria-label={itemLabel}
                    aria-current={isActive ? 'page' : undefined}
                    className={`group relative h-full px-2 2xl:px-3 rounded-none border flex items-center gap-1.5 2xl:gap-2 text-[12px] whitespace-nowrap shrink-0 transition-all duration-150 focus-visible:outline-1 focus-visible:outline-accent-primary ${
                      isActive
                        ? 'bg-surface-elevated border-white/[0.12] text-ink-bright font-semibold shadow-[inset_0_-2px_0_var(--color-accent-primary),0_1px_2px_rgba(0,0,0,0.28)]'
                        : disabled
                          ? 'bg-transparent border-transparent text-line-strong font-medium cursor-not-allowed'
                          : 'bg-transparent border-transparent text-ink-secondary font-medium hover:bg-white/[0.06] hover:text-ink-bright cursor-pointer'
                    }`}
                  >
                    <Icon
                      weight={isActive ? 'duotone' : 'regular'}
                      className={`w-[19px] h-[19px] shrink-0 transition-colors ${
                        isActive
                          ? 'text-accent-primary'
                          : disabled
                            ? 'text-line-strong'
                            : 'text-ink-secondary group-hover:text-ink-bright'
                      }`}
                    />
                    {compactLabel !== itemLabel ? (
                      <>
                        <span className="2xl:hidden">{compactLabel}</span>
                        <span className="hidden 2xl:inline">{itemLabel}</span>
                      </>
                    ) : (
                      <span>{itemLabel}</span>
                    )}
                    {item.id === 'build' && activeProject && validationErrorCount > 0 && (
                      <span
                        data-testid="nav-build-error-badge"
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
        );
      })}
    </nav>
  );

  const renderMobileDrawer = () => (
    <div
      className={`flex flex-col h-full bg-surface-panel ${
        locale === 'ar' ? 'border-l border-white/[0.09]' : 'border-r border-white/[0.09]'
      }`}
    >
      <div className="h-12 px-3.5 flex items-center justify-between bg-surface-well border-b border-white/[0.09] shrink-0">
        <button
          type="button"
          onClick={() => {
            if (onOpenWelcome) {
              onOpenWelcome();
            } else {
              onSelectSection('projects');
            }
            setMobileMenuOpen(false);
          }}
          aria-label={STUDIO_BRAND.bilingual}
          className="bg-transparent border-0 p-0 px-0.5 flex items-center justify-center cursor-pointer"
        >
          <MaharifWordmark className="text-[23px]" />
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label={tr('Close navigation menu', 'إغلاق قائمة التنقل')}
          className="w-8 h-8 flex items-center justify-center studio-btn cursor-pointer"
        >
          <X weight="bold" className="w-[19px] h-[19px]" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {groups.map((group) => {
          const items = NAV_ITEMS.filter((item) => item.group === group.key);
          return (
            <div key={group.key}>
              <div className="px-2 mb-1.5 text-[11px] font-medium text-ink-subtle">{group.label}</div>
              <ul className="space-y-1">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = normalizedSection === item.id;
                  const disabled = item.requiresProject && !activeProject;
                  const itemLabel = locale === 'ar' ? item.labelAr : item.labelEn;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => handleNavClick(item)}
                        className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-none border text-[13px] font-medium transition-colors ${
                          isActive
                            ? 'bg-surface-elevated border-white/[0.12] text-ink-bright font-semibold shadow-[inset_0_-2px_0_var(--color-accent-primary)]'
                            : disabled
                              ? 'bg-transparent border-transparent text-line-strong cursor-not-allowed'
                              : 'bg-transparent border-transparent text-ink-secondary hover:bg-white/[0.06] hover:text-ink-bright cursor-pointer'
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon
                            weight={isActive ? 'duotone' : 'regular'}
                            className={`w-5 h-5 shrink-0 ${
                              isActive ? 'text-accent-primary' : disabled ? 'text-line-strong' : 'text-ink-secondary'
                            }`}
                          />
                          <span>{itemLabel}</span>
                        </span>
                        {item.id === 'build' && activeProject && validationErrorCount > 0 && (
                          <span
                            className={`text-[11px] font-mono tabular-nums ${
                              isActive ? 'text-status-warn-soft' : 'text-status-warn'
                            }`}
                          >
                            {validationErrorCount}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
                {group.key === 'delivery' && activeProject && (
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSection('settings');
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-none border text-[13px] font-medium transition-colors ${
                        normalizedSection === 'settings'
                          ? 'bg-surface-elevated border-white/[0.12] text-ink-bright font-semibold shadow-[inset_0_-2px_0_var(--color-accent-primary)]'
                          : 'bg-transparent border-transparent text-ink-secondary hover:bg-white/[0.06] hover:text-ink-bright cursor-pointer'
                      }`}
                    >
                      <GearSix
                        weight={normalizedSection === 'settings' ? 'duotone' : 'regular'}
                        className={`w-5 h-5 shrink-0 ${
                          normalizedSection === 'settings' ? 'text-accent-primary' : 'text-ink-secondary'
                        }`}
                      />
                      <span>{localizeSectionTitle('settings', locale)}</span>
                    </button>
                  </li>
                )}
              </ul>
            </div>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="h-screen flex flex-col overflow-hidden bg-surface-base text-ink-primary"
    >
      <MaharifWordmarkFilters />
      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          ref={mobileDrawerRef}
          role="dialog"
          aria-modal="true"
          aria-label={tr('Navigation menu', 'قائمة التنقل')}
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div className="w-[260px] max-w-[82vw] h-full shadow-2xl">
            {renderMobileDrawer()}
          </div>
          <button
            type="button"
            aria-label={tr('Dismiss navigation drawer', 'إغلاق درج التنقل')}
            className="flex-1 bg-black/70 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Desktop Titlebar & Primary Mode Switcher — Elevated Architectural Studio Chrome */}
      <header className="h-12 shrink-0 bg-surface-panel border-b border-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] px-3 xl:px-3.5 flex items-center justify-between gap-2 xl:gap-3 studio-titlebar-drag">
        <div className="flex items-center gap-2 min-w-0 shrink studio-titlebar-nodrag">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label={tr('Open navigation menu', 'فتح قائمة التنقل')}
            className="lg:hidden w-8 h-8 flex items-center justify-center studio-btn shrink-0 cursor-pointer"
          >
            <List weight="bold" className="w-5 h-5" />
          </button>

          {/* Brand Logo — ALWAYS displays محارف in Reem Kufi Fun (white, frameless, green Feh dot) */}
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
              className="bg-transparent border-0 p-0 px-0.5 flex items-center justify-center cursor-pointer shrink-0 transition-opacity hover:opacity-90 focus-visible:outline-1 focus-visible:outline-accent-primary"
            >
              <MaharifWordmark className="text-[24px]" />
            </button>
          </StudioTooltip>

          <span className="hidden sm:inline-block w-px h-5 bg-white/[0.1] shrink-0" aria-hidden="true" />

          <nav aria-label={tr('Breadcrumb', 'مسار التنقل')} className="flex items-center gap-1.5 text-[12px] min-w-0">
            <button
              type="button"
              data-testid="studio-brand-breadcrumb"
              onClick={() => onSelectSection('projects')}
              className={
                locale === 'ar'
                  ? 'sr-only'
                  : 'font-semibold tracking-tight text-ink-primary hover:text-ink-bright transition-colors whitespace-nowrap shrink-0 cursor-pointer'
              }
            >
              {tr(STUDIO_BRAND.en, STUDIO_BRAND.ar)}
            </button>
            {activeProject && activeSection !== 'projects' ? (
              <>
                {locale !== 'ar' && (
                  <span className="inline lg:hidden xl:inline text-white/25 shrink-0" aria-hidden="true">
                    /
                  </span>
                )}
                <span
                  dir="auto"
                  className="inline lg:hidden xl:inline text-ink-secondary truncate max-w-[96px] 2xl:max-w-[164px]"
                >
                  {activeProject.metadata.familyName} {activeProject.metadata.styleName}
                </span>
                <span className="inline lg:hidden 2xl:inline text-white/25 shrink-0" aria-hidden="true">
                  /
                </span>
                <span className="inline lg:hidden 2xl:inline text-ink-bright font-medium whitespace-nowrap shrink-0">
                  {localizeSectionTitle(activeSection, locale)}
                </span>
              </>
            ) : (
              <>
                {locale !== 'ar' && (
                  <span className="text-white/25 shrink-0" aria-hidden="true">
                    /
                  </span>
                )}
                <span className="text-ink-bright font-medium whitespace-nowrap shrink-0">
                  {tr('Projects', 'المشاريع')}
                </span>
              </>
            )}
          </nav>
        </div>

        {/* Inline Desktop Main Mode Switcher */}
        {renderPrimaryNavButtons()}

        {/* Right/End Window Actions Cluster — Tactile 34px Studio Controls with 19px Icons */}
        <div className="flex items-center gap-1.5 xl:gap-2 shrink-0 studio-titlebar-nodrag">
          {activeProject && onOpenCommandPalette && (
            <StudioTooltip label={tr('Command Palette & Glyph Switcher', 'لوحة الأوامر والبحث')} shortcut="Ctrl+K" side="bottom">
              <button
                type="button"
                data-testid="header-command-palette-btn"
                onClick={onOpenCommandPalette}
                aria-label={tr('Command Palette', 'لوحة الأوامر')}
                className="hidden md:inline-flex h-[34px] px-2.5 items-center gap-1.5 text-[11px] font-mono studio-btn cursor-pointer shrink-0"
              >
                <Command weight="regular" className="w-[19px] h-[19px] text-ink-secondary shrink-0" />
                <span dir="ltr" className="hidden 2xl:inline text-ink-secondary">Ctrl+K</span>
              </button>
            </StudioTooltip>
          )}

          <PWAInstallButton />

          <div
            role="group"
            dir="ltr"
            aria-label={tr('Interface language', 'لغة الواجهة')}
            className="studio-segmented h-[34px] p-[2px] gap-[2px] border-white/[0.09]"
          >
            <button
              type="button"
              data-testid="ui-locale-en"
              aria-pressed={locale === 'en'}
              onClick={() => setLocale('en')}
              className={`h-full px-2 rounded-none text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                locale === 'en'
                  ? 'bg-surface-raised text-ink-bright border border-white/[0.1]'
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
              className={`h-full px-2 rounded-none text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                locale === 'ar'
                  ? 'bg-surface-raised text-ink-bright border border-white/[0.1]'
                  : 'bg-transparent border border-transparent text-ink-muted hover:text-ink-bright hover:bg-white/[0.05]'
              }`}
            >
              AR
            </button>
          </div>

          {activeSection === 'projects' || !activeProject ? (
            <button
              type="button"
              onClick={onOpenNewProject}
              aria-label={tr('New Project', 'مشروع جديد')}
              className="h-[34px] inline-flex items-center gap-2 px-3.5 text-[12px] studio-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus weight="bold" className="w-[18px] h-[18px] shrink-0" />
              <span>{tr('New Project', 'مشروع جديد')}</span>
            </button>
          ) : (
            <>
              <div className="studio-segmented h-[34px] p-[2px] gap-[2px] border-white/[0.09]">
                <StudioTooltip label={tr('New Project', 'مشروع جديد')} side="bottom">
                  <button
                    type="button"
                    onClick={onOpenNewProject}
                    aria-label={tr('New Project', 'مشروع جديد')}
                    className="w-[34px] h-full rounded-none flex items-center justify-center bg-transparent text-ink-secondary hover:bg-white/[0.08] hover:text-ink-bright transition-colors cursor-pointer"
                  >
                    <Plus weight="bold" className="w-[19px] h-[19px]" />
                  </button>
                </StudioTooltip>
                <StudioTooltip label={tr('Save Project Archive (.mft)', 'حفظ ملف المشروع (.mft)')} side="bottom">
                  <button
                    type="button"
                    data-testid="header-export-mft-btn"
                    onClick={onExportArchive}
                    aria-label={tr('Export .mft Project', 'تصدير مشروع .mft')}
                    className="w-[34px] h-full rounded-none flex items-center justify-center bg-transparent text-ink-secondary hover:bg-white/[0.08] hover:text-ink-bright transition-colors cursor-pointer"
                  >
                    <FileZip weight="regular" className="w-[19px] h-[19px]" />
                  </button>
                </StudioTooltip>
                <StudioTooltip label={tr('Project Settings', 'إعدادات المشروع')} side="bottom">
                  <button
                    type="button"
                    data-testid="nav-settings"
                    aria-label={tr('Project Settings', 'إعدادات المشروع')}
                    aria-current={normalizedSection === 'settings' ? 'page' : undefined}
                    onClick={() => onSelectSection('settings')}
                    className={`w-[34px] h-full rounded-none flex items-center justify-center transition-colors cursor-pointer ${
                      normalizedSection === 'settings'
                        ? 'bg-surface-elevated text-accent-primary shadow-[inset_0_-2px_0_var(--color-accent-primary)]'
                        : 'bg-transparent text-ink-secondary hover:bg-white/[0.08] hover:text-ink-bright'
                    }`}
                  >
                    <GearSix
                      weight={normalizedSection === 'settings' ? 'duotone' : 'regular'}
                      className="w-[19px] h-[19px]"
                    />
                  </button>
                </StudioTooltip>
              </div>
              <button
                type="button"
                data-testid="header-export-font-btn"
                onClick={onOpenExportModal}
                aria-label={tr('Export Font', 'تصدير الخط')}
                className="h-[34px] px-3.5 inline-flex items-center gap-2 text-[12px] studio-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
              >
                <DownloadSimple weight="bold" className="w-[19px] h-[19px] shrink-0" />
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
        onOpenCommandPalette={onOpenCommandPalette}
        onOpenShortcuts={onOpenShortcuts}
        onOpenPreferences={onOpenPreferences}
        onOpenStorageManager={onOpenStorageManager}
        onOpenAbout={onOpenAbout}
      />
    </div>
  );
}
