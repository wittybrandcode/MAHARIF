import { useState, type ReactNode } from 'react';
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

function MaharifWordmark({ className = 'text-[24px]' }: { className?: string }) {
  return (
    <span
      dir="rtl"
      lang="ar"
      className={`relative inline-block font-logo-kufi font-bold leading-[1.25] tracking-normal whitespace-nowrap select-none ${className}`}
    >
      <span
        className="text-white"
        style={{
          clipPath: 'polygon(-8% -8%, 24% -8%, 24% 36.6%, 40% 36.6%, 40% -8%, 108% -8%, 108% 108%, -8% 108%)',
          filter: 'url(#maharif-white-body-filter)',
        }}
      >
        محارف
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 text-[#8CC63F]"
        style={{
          clipPath: 'polygon(24% -8%, 40% -8%, 40% 36.6%, 24% 36.6%)',
          filter: 'url(#maharif-green-dot-filter)',
        }}
      >
        محارف
      </span>
    </span>
  );
}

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
  topTabsBar,
  children,
}: StudioShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { locale, setLocale, tr } = useUiLocale();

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
      className="hidden lg:flex items-center gap-1 p-0.5 bg-[#202328] border border-[#434853] rounded-none min-w-0 select-none overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden studio-titlebar-nodrag"
    >
      {groups.map((group, groupIdx) => {
        const items = NAV_ITEMS.filter((item) => item.group === group.key);
        return (
          <div
            key={group.key}
            className={`flex items-center gap-1 shrink-0 ${
              groupIdx > 0 ? 'ps-1 ms-0.5 border-s border-[#3A3E47]' : ''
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
                    className={`relative h-[26px] px-2 xl:px-2.5 rounded-none border flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-1 focus-visible:outline-[#8CC63F] ${
                      isActive
                        ? 'bg-[#8CC63F] border-[#B5E472] text-[#0E1706]'
                        : disabled
                          ? 'bg-[#22252A] border-[#31353E] text-[#5C6370] cursor-not-allowed'
                          : 'bg-[#2C3038] border-[#434853] text-[#DCE0E8] hover:bg-[#3A404B] hover:border-[#59606F] hover:text-white cursor-pointer'
                    }`}
                  >
                    <Icon
                      weight="fill"
                      className={`w-[13px] h-[13px] shrink-0 ${
                        isActive ? 'text-[#0E1706]' : disabled ? 'text-[#5C6370]' : 'text-[#8CC63F]'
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
                          isActive ? 'text-[#0E1706] font-bold' : 'text-[#D9A74A]'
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
      <div className="h-[46px] px-3 flex items-center justify-between bg-[#2A2E37] border-b border-[#434853] shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectSection('projects');
            setMobileMenuOpen(false);
          }}
          aria-label={STUDIO_BRAND.bilingual}
          className="bg-transparent border-0 p-0 px-0.5 flex items-center justify-center cursor-pointer"
        >
          <MaharifWordmark className="text-[22px]" />
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label={tr('Close navigation menu', 'إغلاق قائمة التنقل')}
          className="w-7 h-7 flex items-center justify-center studio-btn cursor-pointer"
        >
          <X weight="bold" className="w-4 h-4" />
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
      <svg aria-hidden="true" className="absolute w-0 h-0 overflow-hidden pointer-events-none">
        <defs>
          <filter id="maharif-white-body-filter" colorInterpolationFilters="sRGB">
            <feFlood floodColor="#FFFFFF" floodOpacity="1" result="white" />
            <feComposite in="white" in2="SourceAlpha" operator="in" />
          </filter>
          <filter id="maharif-green-dot-filter" colorInterpolationFilters="sRGB">
            <feFlood floodColor="#8CC63F" floodOpacity="1" result="green" />
            <feComposite in="green" in2="SourceAlpha" operator="in" />
          </filter>
        </defs>
      </svg>
      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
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

      {/* Desktop Titlebar & Primary Mode Switcher — Studio-Grid-Director-Pro Charcoal Chrome */}
      <header className="h-[46px] shrink-0 bg-[#2A2E37] border-b border-[#434853] px-3 flex items-center justify-between gap-2 studio-titlebar-drag studio-bevel">
        <div className="flex items-center gap-2.5 min-w-0 shrink studio-titlebar-nodrag">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label={tr('Open navigation menu', 'فتح قائمة التنقل')}
            className="lg:hidden w-7 h-7 flex items-center justify-center studio-btn shrink-0 cursor-pointer"
          >
            <List weight="bold" className="w-4 h-4" />
          </button>

          {/* Brand Logo — ALWAYS displays محارف in Reem Kufi Fun (white, frameless, green Feh dot) */}
          <StudioTooltip label={STUDIO_BRAND.bilingual} side="bottom">
            <button
              type="button"
              onClick={() => onSelectSection('projects')}
              aria-label={STUDIO_BRAND.bilingual}
              data-testid="studio-brand-monogram"
              className="bg-transparent border-0 p-0 px-0.5 flex items-center justify-center cursor-pointer shrink-0 transition-opacity hover:opacity-90 focus-visible:outline-1 focus-visible:outline-[#8CC63F]"
            >
              <MaharifWordmark className="text-[24px]" />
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
                <span className="inline lg:hidden xl:inline text-[#B8BEC9] truncate max-w-[130px] xl:max-w-[165px]">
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

        {/* Right/End Window Actions Cluster */}
        <div className="flex items-center gap-1.5 shrink-0 studio-titlebar-nodrag">
          {activeProject && onOpenCommandPalette && (
            <StudioTooltip label={tr('Command Palette & Glyph Switcher', 'لوحة الأوامر والبحث')} shortcut="Ctrl+K" side="bottom">
              <button
                type="button"
                data-testid="header-command-palette-btn"
                onClick={onOpenCommandPalette}
                aria-label={tr('Command Palette', 'لوحة الأوامر')}
                className="hidden md:inline-flex h-[28px] px-2 items-center gap-1.5 text-[10px] font-mono studio-btn rounded-none cursor-pointer"
              >
                <Command weight="fill" className="w-3.5 h-3.5 text-[#8CC63F]" />
                <span className="hidden xl:inline">Ctrl+K</span>
              </button>
            </StudioTooltip>
          )}

          <PWAInstallButton />

          <div
            role="group"
            dir="ltr"
            aria-label={tr('Interface language', 'لغة الواجهة')}
            className="inline-flex p-0.5 bg-[#202328] border border-[#434853] rounded-none"
          >
            <button
              type="button"
              data-testid="ui-locale-en"
              aria-pressed={locale === 'en'}
              onClick={() => setLocale('en')}
              className={`px-1.5 py-0.5 text-[10px] font-mono font-bold rounded-none cursor-pointer transition-colors ${
                locale === 'en'
                  ? 'bg-[#8CC63F] text-[#0E1706]'
                  : 'bg-[#2C3038] text-[#B8BEC9] hover:text-white'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              data-testid="ui-locale-ar"
              aria-pressed={locale === 'ar'}
              onClick={() => setLocale('ar')}
              className={`px-1.5 py-0.5 text-[10px] font-mono font-bold rounded-none cursor-pointer transition-colors ${
                locale === 'ar'
                  ? 'bg-[#8CC63F] text-[#0E1706]'
                  : 'bg-[#2C3038] text-[#B8BEC9] hover:text-white'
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
              className="h-[28px] inline-flex items-center gap-1.5 px-3 text-[11px] studio-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus weight="bold" className="w-3.5 h-3.5" />
              <span>{tr('New Project', 'مشروع جديد')}</span>
            </button>
          ) : (
            <>
              <StudioTooltip label={tr('New Project', 'مشروع جديد')} side="bottom">
                <button
                  type="button"
                  onClick={onOpenNewProject}
                  aria-label={tr('New Project', 'مشروع جديد')}
                  className="w-[28px] h-[28px] flex items-center justify-center studio-btn cursor-pointer"
                >
                  <Plus weight="bold" className="w-3.5 h-3.5 text-[#8CC63F]" />
                </button>
              </StudioTooltip>
              <StudioTooltip label={tr('Save Project Archive (.mft)', 'حفظ ملف المشروع (.mft)')} side="bottom">
                <button
                  type="button"
                  data-testid="header-export-mft-btn"
                  onClick={onExportArchive}
                  aria-label={tr('Export .mft Project', 'تصدير مشروع .mft')}
                  className="w-[28px] h-[28px] flex items-center justify-center studio-btn cursor-pointer"
                >
                  <FileZip weight="fill" className="w-3.5 h-3.5 text-[#DCE0E8]" />
                </button>
              </StudioTooltip>
              <StudioTooltip label={tr('Project Settings', 'إعدادات المشروع')} side="bottom">
                <button
                  type="button"
                  data-testid="nav-settings"
                  aria-label={tr('Project Settings', 'إعدادات المشروع')}
                  aria-current={normalizedSection === 'settings' ? 'page' : undefined}
                  onClick={() => onSelectSection('settings')}
                  className={`w-[28px] h-[28px] flex items-center justify-center rounded-none transition-colors cursor-pointer ${
                    normalizedSection === 'settings'
                      ? 'studio-btn-active'
                      : 'studio-btn'
                  }`}
                >
                  <GearSix weight="fill" className="w-3.5 h-3.5" />
                </button>
              </StudioTooltip>
              <button
                type="button"
                data-testid="header-export-font-btn"
                onClick={onOpenExportModal}
                aria-label={tr('Export Font', 'تصدير الخط')}
                className="h-[28px] px-3 inline-flex items-center gap-1.5 text-[11px] studio-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
              >
                <DownloadSimple weight="fill" className="w-3.5 h-3.5 shrink-0" />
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
      />
    </div>
  );
}
