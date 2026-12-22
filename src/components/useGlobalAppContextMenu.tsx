import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowCounterClockwise,
  ArrowUUpLeft,
  Command,
  DownloadSimple,
  FileZip,
  Folders,
  GearSix,
  Globe,
  Hammer,
  House,
  PenNib,
  Plus,
  Ruler,
  SlidersHorizontal,
  SquaresFour,
  Stack,
  Translate,
} from '@phosphor-icons/react';
import {
  normalizeNavigationSection,
  resolveLastWorkspaceTabGlyph,
  resolveOpenWorkspaceTabsForMenu,
  shouldInterceptGlobalContextMenu,
  type ContextMenuTargetLike,
} from '../domain/appContextMenuModel';
import type { FontProject, GlyphDefinition, NavigationSection } from '../domain/types';
import { STUDIO_BRAND, useUiLocale } from '../i18n/uiLocale';
import type { ContextMenuEntry } from './StudioContextMenu';

interface UseGlobalAppContextMenuParams {
  activeProject: FontProject | null;
  activeSection: NavigationSection;
  selectedGlyph: GlyphDefinition | null;
  lastWorkspaceGlyphId: string | null;
  openGlyphIds: string[];
  canReopenClosedTab: boolean;
  validationErrorCount: number;
  onNavigateSection: (section: NavigationSection) => void;
  onOpenWorkspaceGlyph: (glyphId: string) => void;
  onReopenLastClosedTab: () => void;
  onOpenCommandPalette: () => void;
  onOpenExportModal: () => void;
  onExportArchive: () => void;
  onOpenNewProject: () => void;
  onOpenWelcome?: () => void;
  onOpenPreferences?: () => void;
  onToggleLocale: () => void;
}

interface GlobalContextMenuState {
  clientX: number;
  clientY: number;
}

export const GLOBAL_CONTEXT_MENU_TEST_ID = 'app-global-context-menu';

export function useGlobalAppContextMenu({
  activeProject,
  activeSection,
  selectedGlyph,
  lastWorkspaceGlyphId,
  openGlyphIds,
  canReopenClosedTab,
  validationErrorCount,
  onNavigateSection,
  onOpenWorkspaceGlyph,
  onReopenLastClosedTab,
  onOpenCommandPalette,
  onOpenExportModal,
  onExportArchive,
  onOpenNewProject,
  onOpenWelcome,
  onOpenPreferences,
  onToggleLocale,
}: UseGlobalAppContextMenuParams) {
  const { locale, tr } = useUiLocale();
  const [menuState, setMenuState] = useState<GlobalContextMenuState | null>(null);

  const closeMenu = useCallback(() => {
    setMenuState(null);
  }, []);

  // Dismiss when active section or active project changes
  useEffect(() => {
    setMenuState(null);
  }, [activeSection, activeProject?.id]);

  // App-wide bubbling contextmenu interceptor that defers to specialized menus & editable text fields
  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      if (
        e.target instanceof Element &&
        e.target.closest(`[data-testid="${GLOBAL_CONTEXT_MENU_TEST_ID}"]`)
      ) {
        return;
      }

      if (e.defaultPrevented) {
        setMenuState(null);
        return;
      }

      const target =
        e.target && typeof e.target === 'object'
          ? (e.target as unknown as ContextMenuTargetLike)
          : null;

      if (
        !shouldInterceptGlobalContextMenu({
          defaultPrevented: e.defaultPrevented,
          target,
        })
      ) {
        setMenuState(null);
        return;
      }

      e.preventDefault();
      setMenuState({
        clientX: e.clientX,
        clientY: e.clientY,
      });
    };

    window.addEventListener('contextmenu', handleContextMenu);
    return () => window.removeEventListener('contextmenu', handleContextMenu);
  }, []);

  const normalizedSection = normalizeNavigationSection(activeSection);

  const lastWorkspaceGlyph = useMemo(
    () =>
      resolveLastWorkspaceTabGlyph({
        project: activeProject,
        lastWorkspaceGlyphId,
        selectedGlyphId: selectedGlyph?.id ?? null,
        openGlyphIds,
      }),
    [activeProject, lastWorkspaceGlyphId, selectedGlyph?.id, openGlyphIds],
  );

  const openTabsForMenu = useMemo(
    () =>
      resolveOpenWorkspaceTabsForMenu({
        project: activeProject,
        openGlyphIds,
        activeGlyphId: lastWorkspaceGlyph?.id ?? selectedGlyph?.id ?? null,
        maxVisible: 12,
      }),
    [activeProject, openGlyphIds, lastWorkspaceGlyph?.id, selectedGlyph?.id],
  );

  const entries = useMemo<ContextMenuEntry[]>(() => {
    const hasProject = Boolean(activeProject);
    const items: ContextMenuEntry[] = [
      {
        type: 'header',
        label: tr(STUDIO_BRAND.en, STUDIO_BRAND.ar),
        badge: activeProject
          ? `${activeProject.metadata.familyName}`
          : tr('Quick Navigation', 'تنقل سريع'),
      },
    ];

    if (hasProject && (lastWorkspaceGlyph || openTabsForMenu.length > 0 || canReopenClosedTab)) {
      if (lastWorkspaceGlyph) {
        const isAlreadyOnThatTab =
          normalizedSection === 'workspace' && selectedGlyph?.id === lastWorkspaceGlyph.id;
        items.push({
          type: 'item',
          id: 'app-last-workspace-tab',
          label: isAlreadyOnThatTab
            ? tr(
                `Active Tab · ${lastWorkspaceGlyph.productionName}`,
                `اللسان النشط · ${lastWorkspaceGlyph.productionName}`,
              )
            : tr(
                `Last Workspace Tab · ${lastWorkspaceGlyph.productionName}`,
                `آخر لسان في الرسم · ${lastWorkspaceGlyph.productionName}`,
              ),
          icon: <ArrowUUpLeft weight="bold" className="w-3.5 h-3.5" />,
          checked: isAlreadyOnThatTab,
          rightValue: lastWorkspaceGlyph.referenceDisplay || lastWorkspaceGlyph.unicode || undefined,
          onSelect: () => onOpenWorkspaceGlyph(lastWorkspaceGlyph.id),
        });
      }

      if (openTabsForMenu.length > 0) {
        items.push({
          type: 'submenu',
          id: 'app-open-workspace-tabs',
          label: tr(
            `Open Workspace Tabs (${openGlyphIds.length})`,
            `ألسنة الرسم المفتوحة (${openGlyphIds.length})`,
          ),
          icon: <Stack weight="fill" className="w-3.5 h-3.5" />,
          items: openTabsForMenu.map((glyph) => {
            const isCurrent =
              normalizedSection === 'workspace' && selectedGlyph?.id === glyph.id;
            const localizedName = locale === 'ar' ? glyph.arabicName : glyph.transliteration;
            return {
              type: 'item',
              id: `app-open-tab-${glyph.id}`,
              label: `${glyph.productionName} — ${localizedName}`,
              checked: isCurrent,
              icon: <PenNib weight="fill" className="w-3 h-3" />,
              rightValue: glyph.referenceDisplay || undefined,
              onSelect: () => onOpenWorkspaceGlyph(glyph.id),
            };
          }),
        });
      }

      if (canReopenClosedTab) {
        items.push({
          type: 'item',
          id: 'app-reopen-closed-tab',
          label: tr('Reopen Closed Tab', 'إعادة فتح آخر لسان مغلق'),
          icon: <ArrowCounterClockwise weight="bold" className="w-3.5 h-3.5" />,
          shortcut: 'Ctrl+Shift+T',
          onSelect: onReopenLastClosedTab,
        });
      }

      items.push({ type: 'separator' });
    }

    items.push(
      {
        type: 'item',
        id: 'app-nav-projects',
        label: tr('Projects', 'المشاريع'),
        icon: <Folders weight="fill" className="w-3.5 h-3.5" />,
        checked: normalizedSection === 'projects',
        onSelect: () => onNavigateSection('projects'),
      },
      {
        type: 'item',
        id: 'app-nav-inventory',
        label: tr('Inventory', 'المخزون'),
        icon: <SquaresFour weight="fill" className="w-3.5 h-3.5" />,
        checked: normalizedSection === 'inventory',
        disabled: !hasProject,
        onSelect: () => onNavigateSection('inventory'),
      },
      {
        type: 'item',
        id: 'app-nav-workspace',
        label: tr('Workspace', 'الرسم'),
        icon: <PenNib weight="fill" className="w-3.5 h-3.5" />,
        checked: normalizedSection === 'workspace',
        disabled: !hasProject,
        onSelect: () => onNavigateSection('workspace'),
      },
      {
        type: 'item',
        id: 'app-nav-metrics',
        label: tr('Metrics & Kerning', 'المقاييس والتقارب'),
        icon: <Ruler weight="fill" className="w-3.5 h-3.5" />,
        checked: normalizedSection === 'metrics',
        disabled: !hasProject,
        onSelect: () => onNavigateSection('metrics'),
      },
      {
        type: 'item',
        id: 'app-nav-preview',
        label: tr('Shaping & Preview', 'الربط والمعاينة'),
        icon: <Translate weight="fill" className="w-3.5 h-3.5" />,
        checked: normalizedSection === 'preview',
        disabled: !hasProject,
        onSelect: () => onNavigateSection('preview'),
      },
      {
        type: 'item',
        id: 'app-nav-build',
        label: tr('Build & Export', 'البناء والتصدير'),
        icon: <Hammer weight="fill" className="w-3.5 h-3.5" />,
        checked: normalizedSection === 'build',
        disabled: !hasProject,
        rightValue:
          hasProject && validationErrorCount > 0 ? `${validationErrorCount} !` : undefined,
        onSelect: () => onNavigateSection('build'),
      },
      {
        type: 'item',
        id: 'app-nav-settings',
        label: tr('Project Settings', 'إعدادات المشروع'),
        icon: <GearSix weight="fill" className="w-3.5 h-3.5" />,
        checked: normalizedSection === 'settings',
        disabled: !hasProject,
        onSelect: () => onNavigateSection('settings'),
      },
    );

    items.push({ type: 'separator' });

    if (hasProject) {
      items.push(
        {
          type: 'item',
          id: 'app-command-palette',
          label: tr('Quick Glyph Switcher', 'الانتقال السريع للحروف'),
          icon: <Command weight="fill" className="w-3.5 h-3.5" />,
          shortcut: 'Ctrl+K',
          onSelect: onOpenCommandPalette,
        },
        {
          type: 'item',
          id: 'app-export-font',
          label: tr('Export Font…', 'تصدير الخط…'),
          icon: <DownloadSimple weight="fill" className="w-3.5 h-3.5" />,
          onSelect: onOpenExportModal,
        },
        {
          type: 'item',
          id: 'app-save-archive',
          label: tr('Save Project (.mft)', 'حفظ نسخة المشروع (.mft)'),
          icon: <FileZip weight="fill" className="w-3.5 h-3.5" />,
          onSelect: onExportArchive,
        },
      );
    }

    items.push(
      {
        type: 'item',
        id: 'app-new-project',
        label: tr('New Project…', 'مشروع جديد…'),
        icon: <Plus weight="bold" className="w-3.5 h-3.5" />,
        onSelect: onOpenNewProject,
      },
      ...(onOpenWelcome
        ? [
            {
              type: 'item' as const,
              id: 'app-open-welcome',
              label: tr('Welcome Screen', 'الشاشة الترحيبية'),
              icon: <House weight="fill" className="w-3.5 h-3.5" />,
              onSelect: onOpenWelcome,
            },
          ]
        : []),
      ...(onOpenPreferences
        ? [
            {
              type: 'item' as const,
              id: 'app-open-preferences',
              label: tr('Studio Preferences…', 'تفضيلات التطبيق…'),
              icon: <SlidersHorizontal weight="fill" className="w-3.5 h-3.5" />,
              shortcut: 'Ctrl+,',
              onSelect: onOpenPreferences,
            },
          ]
        : []),
      { type: 'separator' },
      {
        type: 'item',
        id: 'app-toggle-locale',
        label: locale === 'ar' ? 'Switch to English' : 'التبديل إلى العربية',
        icon: <Globe weight="fill" className="w-3.5 h-3.5" />,
        rightValue: locale === 'ar' ? 'EN' : 'AR',
        onSelect: onToggleLocale,
      },
    );

    return items;
  }, [
    activeProject,
    canReopenClosedTab,
    lastWorkspaceGlyph,
    locale,
    normalizedSection,
    onExportArchive,
    onNavigateSection,
    onOpenCommandPalette,
    onOpenExportModal,
    onOpenNewProject,
    onOpenPreferences,
    onOpenWelcome,
    onOpenWorkspaceGlyph,
    onReopenLastClosedTab,
    onToggleLocale,
    openGlyphIds.length,
    openTabsForMenu,
    selectedGlyph?.id,
    tr,
    validationErrorCount,
  ]);

  return {
    open: Boolean(menuState),
    clientX: menuState?.clientX ?? 0,
    clientY: menuState?.clientY ?? 0,
    entries,
    closeMenu,
  };
}
