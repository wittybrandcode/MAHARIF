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
      className="hidden lg:flex items-center p-0.5 bg-[#1B1E24] border border-[#3A3E47] rounded-none min-w-0 select-none overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden studio-titlebar-nodrag"
    >
      {groups.map((group, groupIdx) => {
        const items = NAV_ITEMS.filter((item) => item.group === group.key);
        return (
          <div
            key={group.key}
            className={`flex items-center gap-0.5 shrink-0 ${
              groupIdx > 0 ? 'ps-1 ms-1 border-s border-[#313640]' : ''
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
                    className={`relative h-[22px] px-2 xl:px-2.5 rounded-none border flex items-center gap-1.5 text-[11px] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-1 focus-visible:outline-[#8CC63F] ${
                      isActive
                        ? 'bg-[#1E2B16] border-[#4B6E2A] text-[#F1F5F9] font-semibold shadow-[inset_0_-1.5px_0_#8CC63F]'
                        : disabled
                          ? 'bg-transparent border-transparent text-[#555C69] font-medium cursor-not-allowed'
                          : 'bg-transparent border-transparent text-[#A9B0BD] font-medium hover:bg-[#2A2F3A] hover:text-white cursor-pointer'
                    }`}
                  >
                    <Icon
                      weight={isActive ? 'fill' : 'regular'}
                      className={`w-[13px] h-[13px] shrink-0 ${
                        isActive ? 'text-[#9BE048]' : disabled ? 'text-[#555C69]' : 'text-[#7F8796]'
                      }`}
                    />
                    {compactLabel !== itemLabel ? (
                      <>
                        <span className="xl:hidden">{compactLabel}</span>
                        <span className="hidden xl:inline">{itemLabel}</span>
                      </>
                    ) : (
                      <span>{itemLabel}</span>
                    )}
                    {item.id === 'build' && activeProject && validationErrorCount > 0 && (
                      <span
                        data-testid="nav-build-error-badge"
                        className={`text-[10px] font-mono tabular-nums leading-none ${
                          isActive ? 'text-[#E6C47A] font-bold' : 'text-[#D9A74A]'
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
      className={`flex flex-col h-full bg-[#242830] ${
        locale === 'ar' ? 'border-l border-[#434853]' : 'border-r border-[#434853]'
      }`}
    >
      <div className="h-[38px] px-2.5 flex items-center justify-between bg-[#2A2E37] border-b border-[#434853] shrink-0">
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
          <MaharifWordmark className="text-[20px]" />
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label={tr('Close navigation menu', 'إغلاق قائمة التنقل')}
          className="w-6 h-6 flex items-center justify-center studio-btn cursor-pointer"
        >
          <X weight="bold" className="w-3.5 h-3.5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {groups.map((group) => {
          const items = NAV_ITEMS.filter((item) => item.group === group.key);
          return (
            <div key={group.key}>
              <div className="px-2 mb-1.5 text-[10.5px] font-semibold text-[#8E95A2]">{group.label}</div>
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
                        className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-none border text-xs font-semibold transition-colors ${
                          isActive
                            ? 'bg-[#8CC63F] border-[#B5E472] text-[#0E1706]'
                            : disabled
                              ? 'bg-[#1D2026] border-[#31353E] text-[#5C6370] cursor-not-allowed'
                              : 'bg-[#2C3038] border-[#434853] text-[#DCE0E8] hover:bg-[#3A404B] cursor-pointer'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon
                            weight="fill"
                            className={`w-4 h-4 ${isActive ? 'text-[#0E1706]' : 'text-[#8CC63F]'}`}
                          />
                          <span>{itemLabel}</span>
                        </span>
                        {item.id === 'build' && activeProject && validationErrorCount > 0 && (
                          <span
                            className={`text-[11px] font-mono tabular-nums ${
                              isActive ? 'text-[#0E1706]' : 'text-[#D9A74A]'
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
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-none border text-xs font-semibold transition-colors ${
                        normalizedSection === 'settings'
                          ? 'bg-[#8CC63F] border-[#B5E472] text-[#0E1706]'
                          : 'bg-[#2C3038] border-[#434853] text-[#DCE0E8] hover:bg-[#3A404B] cursor-pointer'
                      }`}
                    >
                      <GearSix
                        weight="fill"
                        className={`w-4 h-4 ${
                          normalizedSection === 'settings' ? 'text-[#0E1706]' : 'text-[#8CC63F]'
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
      className="h-screen flex flex-col overflow-hidden bg-[#22252A] text-[#DCE0E8]"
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
          <div className="w-[248px] max-w-[82vw] h-full shadow-2xl">
            {renderMobileDrawer()}
          </div>
          <button
            type="button"
            aria-label={tr('Dismiss navigation drawer', 'إغلاق درج التنقل')}
            className="flex-1 bg-black/65"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Desktop Titlebar & Primary Mode Switcher — Compact Pro Chrome */}
      <header className="h-[38px] shrink-0 bg-[#272B34] border-b border-[#3A3E47] px-2.5 flex items-center justify-between gap-2 studio-titlebar-drag studio-bevel">
        <div className="flex items-center gap-2 min-w-0 shrink studio-titlebar-nodrag">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label={tr('Open navigation menu', 'فتح قائمة التنقل')}
            className="lg:hidden w-6 h-6 flex items-center justify-center studio-btn shrink-0 cursor-pointer"
          >
            <List weight="bold" className="w-3.5 h-3.5" />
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
              className="bg-transparent border-0 p-0 px-0.5 flex items-center justify-center cursor-pointer shrink-0 transition-opacity hover:opacity-90 focus-visible:outline-1 focus-visible:outline-[#8CC63F]"
            >
              <MaharifWordmark className="text-[21px]" />
            </button>
          </StudioTooltip>

          <nav aria-label={tr('Breadcrumb', 'مسار التنقل')} className="flex items-center gap-1.5 text-[11px] min-w-0">
            <button
              type="button"
              data-testid="studio-brand-breadcrumb"
              onClick={() => onSelectSection('projects')}
              className={
                locale === 'ar'
                  ? 'sr-only'
                  : 'font-bold tracking-tight text-[#DCE0E8] hover:text-[#8CC63F] transition-colors whitespace-nowrap shrink-0 cursor-pointer'
              }
            >
              {tr(STUDIO_BRAND.en, STUDIO_BRAND.ar)}
            </button>
            {activeProject && activeSection !== 'projects' ? (
              <>
                {locale !== 'ar' && (
                  <span className="inline lg:hidden xl:inline text-[#5C6370] shrink-0" aria-hidden="true">
                    /
                  </span>
                )}
                <span className="inline lg:hidden xl:inline text-[#A9B0BD] truncate max-w-[126px] xl:max-w-[160px]">
                  {activeProject.metadata.familyName} {activeProject.metadata.styleName}
                </span>
                <span className="inline lg:hidden 2xl:inline text-[#5C6370] shrink-0" aria-hidden="true">
                  /
                </span>
                <span className="inline lg:hidden 2xl:inline text-[#DCE0E8] font-semibold whitespace-nowrap shrink-0">
                  {localizeSectionTitle(activeSection, locale)}
                </span>
              </>
            ) : (
              <>
                <span className="text-[#5C6370] shrink-0" aria-hidden="true">
                  /
                </span>
                <span className="text-[#DCE0E8] font-semibold whitespace-nowrap shrink-0">
                  {tr('Projects', 'المشاريع')}
                </span>
              </>
            )}
          </nav>
        </div>

        {/* Inline Desktop Main Mode Switcher */}
        {renderPrimaryNavButtons()}

        {/* Right/End Window Actions Cluster — Unified 24px Compact Pro Controls */}
        <div className="flex items-center gap-1.5 shrink-0 studio-titlebar-nodrag">
          {activeProject && onOpenCommandPalette && (
            <StudioTooltip label={tr('Command Palette & Glyph Switcher', 'لوحة الأوامر والبحث')} shortcut="Ctrl+K" side="bottom">
              <button
                type="button"
                data-testid="header-command-palette-btn"
                onClick={onOpenCommandPalette}
                aria-label={tr('Command Palette', 'لوحة الأوامر')}
                className="hidden md:inline-flex h-6 px-2 items-center gap-1 text-[10px] font-mono studio-btn rounded-none cursor-pointer"
              >
                <Command weight="regular" className="w-3.5 h-3.5 text-[#8CC63F]" />
                <span dir="ltr" className="hidden xl:inline">Ctrl+K</span>
              </button>
            </StudioTooltip>
          )}

          <PWAInstallButton />

          <div
            role="group"
            dir="ltr"
            aria-label={tr('Interface language', 'لغة الواجهة')}
            className="studio-segmented h-6"
          >
            <button
              type="button"
              data-testid="ui-locale-en"
              aria-pressed={locale === 'en'}
              onClick={() => setLocale('en')}
              className={`h-full px-1.5 text-[10px] font-mono font-semibold cursor-pointer transition-colors ${
                locale === 'en'
                  ? 'bg-[#323844] text-[#F1F5F9]'
                  : 'bg-transparent text-[#7D8593] hover:text-[#DCE0E8] hover:bg-[#262B34]'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              data-testid="ui-locale-ar"
              aria-pressed={locale === 'ar'}
              onClick={() => setLocale('ar')}
              className={`h-full px-1.5 text-[10px] font-mono font-semibold cursor-pointer transition-colors ${
                locale === 'ar'
                  ? 'bg-[#323844] text-[#F1F5F9]'
                  : 'bg-transparent text-[#7D8593] hover:text-[#DCE0E8] hover:bg-[#262B34]'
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
              className="h-6 inline-flex items-center gap-1 px-2.5 text-[11px] studio-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus weight="bold" className="w-3 h-3" />
              <span>{tr('New Project', 'مشروع جديد')}</span>
            </button>
          ) : (
            <>
              <div className="studio-segmented h-6">
                <StudioTooltip label={tr('New Project', 'مشروع جديد')} side="bottom">
                  <button
                    type="button"
                    onClick={onOpenNewProject}
                    aria-label={tr('New Project', 'مشروع جديد')}
                    className="w-6 h-full flex items-center justify-center bg-transparent text-[#8CC63F] hover:bg-[#2C313C] hover:text-[#B5E472] transition-colors cursor-pointer"
                  >
                    <Plus weight="bold" className="w-3.5 h-3.5" />
                  </button>
                </StudioTooltip>
                <StudioTooltip label={tr('Save Project Archive (.mft)', 'حفظ ملف المشروع (.mft)')} side="bottom">
                  <button
                    type="button"
                    data-testid="header-export-mft-btn"
                    onClick={onExportArchive}
                    aria-label={tr('Export .mft Project', 'تصدير مشروع .mft')}
                    className="w-6 h-full flex items-center justify-center bg-transparent text-[#C7CDD8] hover:bg-[#2C313C] hover:text-white transition-colors cursor-pointer"
                  >
                    <FileZip weight="regular" className="w-3.5 h-3.5" />
                  </button>
                </StudioTooltip>
                <StudioTooltip label={tr('Project Settings', 'إعدادات المشروع')} side="bottom">
                  <button
                    type="button"
                    data-testid="nav-settings"
                    aria-label={tr('Project Settings', 'إعدادات المشروع')}
                    aria-current={normalizedSection === 'settings' ? 'page' : undefined}
                    onClick={() => onSelectSection('settings')}
                    className={`w-6 h-full flex items-center justify-center transition-colors cursor-pointer ${
                      normalizedSection === 'settings'
                        ? 'bg-[#8CC63F] text-[#0E1706]'
                        : 'bg-transparent text-[#C7CDD8] hover:bg-[#2C313C] hover:text-white'
                    }`}
                  >
                    <GearSix weight={normalizedSection === 'settings' ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
                  </button>
                </StudioTooltip>
              </div>
              <button
                type="button"
                data-testid="header-export-font-btn"
                onClick={onOpenExportModal}
                aria-label={tr('Export Font', 'تصدير الخط')}
                className="h-6 px-2.5 inline-flex items-center gap-1 text-[11px] studio-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
              >
                <DownloadSimple weight="bold" className="w-3.5 h-3.5 shrink-0" />
                <span>{tr('Export', 'تصدير')}</span>
              </button>
            </>
          )}
        </div>
      </header>

      {topTabsBar}

      {/* Active Viewport */}
      <main className="flex-1 min-h-0 overflow-hidden flex flex-col bg-[#1E2126]">
        {children}
      </main>

      {/* Bottom Desktop Status Bar */}
      <StudioStatusBar
        activeProject={activeProject}
        activeSection={normalizedSection}
        saveState={saveState}
        onOpenCommandPalette={onOpenCommandPalette}
        onOpenShortcuts={onOpenShortcuts}
        onOpenAbout={onOpenAbout}
      />
    </div>
  );
}
