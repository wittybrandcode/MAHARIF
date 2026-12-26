import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Command,
  DownloadSimple,
  FileArchive,
  FolderOpen,
  Gear,
  Hammer,
  KeyReturn,
  PenNib,
  PlugsConnected,
  Plus,
  Ruler,
  SlidersHorizontal,
  SquaresFour,
  Translate,
  X,
} from '@phosphor-icons/react';
import { GLYPH_FORM_LABELS } from '../domain/arabicInventory';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../domain/componentResolver';
import {
  getInventoryCategoryTab,
  type InventoryCategoryTab,
} from '../domain/stylisticAlternates';
import type { FontProject, GlyphDefinition, NavigationSection } from '../domain/types';
import {
  localizeGlyphCategory,
  localizeGlyphForm,
  localizeGlyphStatus,
  useUiLocale,
} from '../i18n/uiLocale';
import { GlyphOutlineThumb } from './GlyphOutlineThumb';
import { StudioEmptyState } from './ui/StudioEmptyState';
import { StudioModal } from './ui/StudioModal';
import { StudioSearchInput } from './ui/StudioSearchInput';

interface GlyphPickerModalProps {
  open: boolean;
  project: FontProject;
  openGlyphIds: string[];
  activeGlyphId: string | null;
  onSelectGlyph: (glyphId: string) => void;
  onNavigateSection?: (section: NavigationSection) => void;
  onOpenExportModal?: () => void;
  onOpenNewProject?: () => void;
  onExportArchive?: () => void;
  onToggleLocale?: () => void;
  onOpenPreferences?: () => void;
  onClose: () => void;
}

interface StudioCommandItem {
  id: string;
  labelEn: string;
  labelAr: string;
  hintEn: string;
  hintAr: string;
  keywords: string;
  icon: typeof PenNib;
  run: () => void;
}

const CATEGORIES: InventoryCategoryTab[] = [
  'all',
  'arabic_letters',
  'hamza_forms',
  'diacritics',
  'numerals',
  'punctuation',
  'ligatures',
  'alternates',
  'latin_letters',
  'ornaments',
  'symbols',
];

export function GlyphPickerModal({
  open,
  project,
  openGlyphIds,
  activeGlyphId,
  onSelectGlyph,
  onNavigateSection,
  onOpenExportModal,
  onOpenNewProject,
  onExportArchive,
  onToggleLocale,
  onOpenPreferences,
  onClose,
}: GlyphPickerModalProps) {
  const { locale, tr } = useUiLocale();
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<InventoryCategoryTab>('all');
  const [activeCommandIdx, setActiveCommandIdx] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setCategoryFilter('all');
    setActiveCommandIdx(0);
  }, [open]);

  const commands = useMemo<StudioCommandItem[]>(() => {
    const list: StudioCommandItem[] = [];
    if (onNavigateSection) {
      list.push(
        {
          id: 'cmd-inventory',
          labelEn: 'Go to Glyph Inventory',
          labelAr: 'الانتقال إلى مخزون الحروف',
          hintEn: 'View',
          hintAr: 'قسم',
          keywords: 'inventory grid slots glyphs مخزون حروف',
          icon: SquaresFour,
          run: () => onNavigateSection('inventory'),
        },
        {
          id: 'cmd-workspace',
          labelEn: 'Go to Glyph Workspace',
          labelAr: 'الانتقال إلى مساحة الرسم',
          hintEn: 'View',
          hintAr: 'قسم',
          keywords: 'workspace draw bezier editor رسم مساحة',
          icon: PenNib,
          run: () => onNavigateSection('workspace'),
        },
        {
          id: 'cmd-bridge',
          labelEn: 'Open Adobe Illustrator Bridge',
          labelAr: 'فتح جسر Adobe Illustrator',
          hintEn: 'View',
          hintAr: 'قسم',
          keywords: 'illustrator bridge jsx svg sheet sync artboard جسر اليستريتور كراسة',
          icon: PlugsConnected,
          run: () => onNavigateSection('bridge'),
        },
        {
          id: 'cmd-metrics',
          labelEn: 'Go to Metrics & Anchors',
          labelAr: 'الانتقال إلى المقاييس والمرتكزات',
          hintEn: 'View',
          hintAr: 'قسم',
          keywords: 'metrics anchors baseline ascender مقاييس مرتكزات',
          icon: Ruler,
          run: () => onNavigateSection('metrics'),
        },
        {
          id: 'cmd-kerning',
          labelEn: 'Go to Kerning Editor',
          labelAr: 'الانتقال إلى محرر التقارب',
          hintEn: 'View',
          hintAr: 'قسم',
          keywords: 'kerning pairs classes تقارب أزواج',
          icon: Ruler,
          run: () => onNavigateSection('kerning'),
        },
        {
          id: 'cmd-preview',
          labelEn: 'Go to Shaping & Preview',
          labelAr: 'الانتقال إلى الربط والمعاينة',
          hintEn: 'View',
          hintAr: 'قسم',
          keywords: 'preview shaping harfbuzz opentype معاينة ربط',
          icon: Translate,
          run: () => onNavigateSection('preview'),
        },
        {
          id: 'cmd-build',
          labelEn: 'Go to Build & Export',
          labelAr: 'الانتقال إلى البناء والتصدير',
          hintEn: 'View',
          hintAr: 'قسم',
          keywords: 'build export compile validate otf ttf woff2 بناء تصدير',
          icon: Hammer,
          run: () => onNavigateSection('build'),
        },
        {
          id: 'cmd-settings',
          labelEn: 'Open Project Settings',
          labelAr: 'فتح إعدادات المشروع',
          hintEn: 'View',
          hintAr: 'قسم',
          keywords: 'settings metadata coverage snapshots إعدادات بيانات',
          icon: Gear,
          run: () => onNavigateSection('settings'),
        },
        {
          id: 'cmd-projects',
          labelEn: 'Switch Project / Dashboard',
          labelAr: 'العودة إلى قائمة المشاريع',
          hintEn: 'Studio',
          hintAr: 'الاستوديو',
          keywords: 'projects dashboard launcher مشاريع',
          icon: FolderOpen,
          run: () => onNavigateSection('projects'),
        },
      );
    }
    if (onOpenExportModal) {
      list.push({
        id: 'cmd-export-modal',
        labelEn: 'Quick Export Font (.OTF / .TTF / .WOFF2)…',
        labelAr: 'تصدير سريع للخط (.OTF / .TTF / .WOFF2)…',
        hintEn: 'Action',
        hintAr: 'إجراء',
        keywords: 'export download otf ttf woff2 webfont تصدير خط',
        icon: DownloadSimple,
        run: onOpenExportModal,
      });
    }
    if (onExportArchive) {
      list.push({
        id: 'cmd-export-mft',
        labelEn: 'Download Project Archive (.mft)',
        labelAr: 'حفظ أرشيف المشروع (.mft)',
        hintEn: 'Action',
        hintAr: 'إجراء',
        keywords: 'archive mft backup save حفظ أرشيف',
        icon: FileArchive,
        run: onExportArchive,
      });
    }
    if (onOpenNewProject) {
      list.push({
        id: 'cmd-new-project',
        labelEn: 'Create New Typeface Project…',
        labelAr: 'إنشاء مشروع خط جديد…',
        hintEn: 'Action',
        hintAr: 'إجراء',
        keywords: 'new project create جديد مشروع',
        icon: Plus,
        run: onOpenNewProject,
      });
    }
    if (onOpenPreferences) {
      list.push({
        id: 'cmd-studio-preferences',
        labelEn: 'Open Studio Preferences (Ctrl+,)',
        labelAr: 'فتح تفضيلات التطبيق العامة (Ctrl+,)',
        hintEn: 'Preferences',
        hintAr: 'تفضيلات',
        keywords: 'preferences settings nudge handles autosave shortcuts تفضيلات اعدادات تحريك حفظ اختصارات',
        icon: SlidersHorizontal,
        run: onOpenPreferences,
      });
    }
    if (onToggleLocale) {
      list.push({
        id: 'cmd-toggle-locale',
        labelEn: 'Switch Interface Language (AR / EN)',
        labelAr: 'تبديل لغة الواجهة (عربي / English)',
        hintEn: 'Preferences',
        hintAr: 'تفضيلات',
        keywords: 'language arabic english locale rtl ltr لغة عربي انجليزي',
        icon: Translate,
        run: onToggleLocale,
      });
    }
    return list;
  }, [
    onExportArchive,
    onNavigateSection,
    onOpenExportModal,
    onOpenNewProject,
    onOpenPreferences,
    onToggleLocale,
  ]);

  const isCommandMode = query.trimStart().startsWith('>');

  const filteredCommands = useMemo(() => {
    if (!isCommandMode) return [];
    const cmdQ = query.trimStart().slice(1).trim().toLowerCase();
    if (!cmdQ) return commands;
    return commands.filter(
      (c) =>
        c.labelEn.toLowerCase().includes(cmdQ) ||
        c.labelAr.includes(cmdQ) ||
        c.keywords.toLowerCase().includes(cmdQ),
    );
  }, [commands, isCommandMode, query]);

  useEffect(() => {
    setActiveCommandIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open || !isCommandMode || filteredCommands.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveCommandIdx((prev) => (prev + 1) % filteredCommands.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveCommandIdx((prev) => (prev - 1 + filteredCommands.length) % filteredCommands.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filteredCommands.length, isCommandMode, open]);

  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: project.glyphs.length };
    for (const g of project.glyphs) {
      const tab = getInventoryCategoryTab(g);
      counts[tab] = (counts[tab] ?? 0) + 1;
    }
    return counts;
  }, [project.glyphs]);

  const filteredGlyphs = useMemo(() => {
    if (isCommandMode) return [];
    const q = query.trim().toLowerCase();
    return project.glyphs.filter((g) => {
      if (categoryFilter !== 'all' && getInventoryCategoryTab(g) !== categoryFilter) return false;
      if (!q) return true;
      return (
        g.productionName.toLowerCase().includes(q) ||
        g.transliteration.toLowerCase().includes(q) ||
        g.arabicName.includes(q) ||
        g.baseChar.includes(q) ||
        (g.unicode?.toLowerCase().includes(q) ?? false) ||
        (g.baseUnicode?.toLowerCase().includes(q) ?? false) ||
        g.form.toLowerCase().includes(q) ||
        GLYPH_FORM_LABELS[g.form].toLowerCase().includes(q) ||
        localizeGlyphForm(g.form, 'ar').includes(q)
      );
    });
  }, [project.glyphs, categoryFilter, isCommandMode, query]);

  if (!open || typeof document === 'undefined') return null;

  const openSet = new Set(openGlyphIds);

  const handlePickGlyph = (glyph: GlyphDefinition) => {
    onSelectGlyph(glyph.id);
    onClose();
  };

  const handleRunCommand = (cmd: StudioCommandItem) => {
    onClose();
    cmd.run();
  };

  return createPortal(
    <StudioModal
      open={open}
      onClose={onClose}
      initialFocusRef={searchInputRef}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      ariaLabel={tr('Open glyph in tab', 'فتح لسان حرف')}
      testId="glyph-tab-launcher"
      overlayClassName="z-[150] bg-black/75 items-start pt-[8vh] backdrop-blur-none"
      panelClassName="max-w-3xl max-h-[82vh] bg-surface-raised border-line-strong rounded-none shadow-2xl studio-bevel"
      header={
        <div className="px-3.5 py-2.5 border-b border-line-default bg-surface-hover flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Command weight="fill" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
            <h2 className="text-xs font-semibold text-ink-primary whitespace-nowrap">
              {tr('Open Glyph Tab', 'فتح لسان حرف')}
            </h2>
            <span dir="ltr" className="text-[11px] font-mono tabular-nums text-ink-muted">
              {isCommandMode
                ? `${filteredCommands.length} ${tr('commands', 'أوامر')}`
                : `${filteredGlyphs.length} / ${project.glyphs.length}`}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {commands.length > 0 && (
              <button
                type="button"
                data-testid="command-palette-mode-toggle"
                onClick={() => {
                  setQuery((prev) => (prev.trimStart().startsWith('>') ? '' : '> '));
                  searchInputRef.current?.focus();
                }}
                className={`h-[24px] px-2 text-[10px] font-mono rounded-none transition-colors cursor-pointer ${
                  isCommandMode ? 'studio-btn-active' : 'studio-btn text-ink-secondary'
                }`}
              >
                &gt; {tr('Commands', 'الأوامر')}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Close glyph picker modal', 'إغلاق منتقي الحروف')}
              className="studio-btn p-1 rounded-none transition-colors cursor-pointer"
            >
              <X weight="fill" className="w-4 h-4" />
            </button>
          </div>
        </div>
      }
    >

        {/* Search & Category Strip */}
        <div className="px-3.5 py-2.5 border-b border-line-default bg-surface-raised space-y-2 shrink-0">
          <StudioSearchInput
            ref={searchInputRef}
            size="md"
            wrapperClassName="w-full"
            data-testid="glyph-picker-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (isCommandMode && filteredCommands[activeCommandIdx]) {
                  e.preventDefault();
                  handleRunCommand(filteredCommands[activeCommandIdx]);
                } else if (!isCommandMode && filteredGlyphs[0]) {
                  e.preventDefault();
                  handlePickGlyph(filteredGlyphs[0]);
                }
              }
            }}
            placeholder={tr(
              'Search glyph (beh.medi, ب, U+0628) or type > for commands…',
              'ابحث عن حرف (beh.medi، ب، U+0628) أو اكتب > للأوامر السريعة…',
            )}
            aria-label={tr('Search glyph to open in tab', 'البحث عن حرف لفتحه في لسان')}
          />

          {!isCommandMode && (
            <div
              className="flex flex-wrap items-center gap-1"
              role="tablist"
              aria-label={tr('Filter glyph categories', 'تصفية تصنيفات الحروف')}
            >
              {CATEGORIES.map((cat) => {
                const count = categoryCounts[cat] ?? 0;
                if (cat !== 'all' && count === 0) return null;
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded-none transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                      active ? 'studio-btn-active' : 'studio-btn text-ink-secondary'
                    }`}
                  >
                    {cat === 'all' ? tr('All', 'الكل') : localizeGlyphCategory(cat, locale)}{' '}
                    <span className="font-mono text-[10px] opacity-75">{count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Scrollable Results Viewport */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 bg-surface-panel">
          {isCommandMode ? (
            filteredCommands.length === 0 ? (
              <div className="py-10 text-center text-xs text-ink-muted">
                {tr('No matching studio commands', 'لا توجد أوامر مطابقة')}
              </div>
            ) : (
              <div className="divide-y divide-line-default border border-line-default rounded-none bg-surface-raised">
                {filteredCommands.map((cmd, idx) => {
                  const Icon = cmd.icon;
                  const active = idx === activeCommandIdx;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      data-testid={cmd.id}
                      onMouseEnter={() => setActiveCommandIdx(idx)}
                      onClick={() => handleRunCommand(cmd)}
                      className={`w-full px-3 py-2 flex items-center justify-between gap-3 text-xs text-start transition-colors cursor-pointer ${
                        active
                          ? 'bg-accent-surface text-ink-primary'
                          : 'text-ink-primary hover:bg-surface-hover'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon weight="fill" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
                        <span className="truncate font-medium">
                          {locale === 'ar' ? cmd.labelAr : cmd.labelEn}
                        </span>
                      </span>
                      <span className="flex items-center gap-2 text-[10px] font-mono text-ink-muted shrink-0">
                        <span>{locale === 'ar' ? cmd.hintAr : cmd.hintEn}</span>
                        {active && <KeyReturn weight="fill" className="w-3 h-3 text-accent-primary" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )
          ) : filteredGlyphs.length === 0 ? (
            <StudioEmptyState
              compact
              title={tr('No matching glyph slots', 'لا توجد خانات حروف مطابقة')}
              action={
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setCategoryFilter('all');
                  }}
                  className="studio-btn-elevated px-3 py-1.5 text-xs font-medium rounded-none cursor-pointer"
                >
                  {tr('Reset Search', 'إعادة ضبط البحث')}
                </button>
              }
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
              {filteredGlyphs.map((g) => {
                const isOpen = openSet.has(g.id);
                const isActive = g.id === activeGlyphId;
                return (
                  <button
                    key={g.id}
                    type="button"
                    data-testid={`glyph-picker-item-${g.productionName}`}
                    onClick={() => handlePickGlyph(g)}
                    aria-label={`${g.productionName} — ${
                      locale === 'ar' ? g.arabicName : g.transliteration
                    } ${localizeGlyphForm(g.form, locale)}, ${localizeGlyphStatus(g.status, locale)}`}
                    className={`group text-start rounded-none border transition-colors flex flex-col overflow-hidden cursor-pointer ${
                      isActive
                        ? 'bg-accent-surface border-accent-primary'
                        : isOpen
                          ? 'bg-surface-raised border-accent-border hover:border-accent-primary'
                          : 'bg-surface-raised border-line-default hover:border-accent-primary hover:bg-surface-hover'
                    }`}
                  >
                    <div
                      dir="ltr"
                      className="px-2 py-1 border-b border-line-default bg-surface-hover flex items-center justify-between gap-1"
                    >
                      <span className="text-[11px] font-mono text-ink-primary truncate">
                        {g.productionName}
                      </span>
                      {isOpen && (
                        <Check
                          weight="fill"
                          aria-label={tr('Already open in tab', 'مفتوح في لسان')}
                          className="w-3 h-3 text-accent-primary shrink-0"
                        />
                      )}
                    </div>

                    <div className="h-14 flex items-center justify-center bg-surface-well relative overflow-hidden">
                      {glyphHasResolvedArtwork(g, glyphsById) ? (
                        <GlyphOutlineThumb
                          glyph={g}
                          fontMetrics={project.metrics}
                          glyphsById={glyphsById}
                          className="w-full h-full px-2 py-1"
                        />
                      ) : (
                        <span
                          dir="rtl"
                          className="font-arabic-specimen text-2xl leading-none text-ink-muted group-hover:text-ink-primary select-none"
                        >
                          {g.referenceDisplay}
                        </span>
                      )}
                    </div>

                    <div className="px-2 py-1 border-t border-line-default flex items-center justify-between gap-1 text-[10px]">
                      <span className="text-ink-secondary truncate">
                        {localizeGlyphForm(g.form, locale)}
                      </span>
                      <span dir="ltr" className="font-mono text-ink-muted shrink-0">
                        {g.unicode ?? g.openTypeFeature ?? 'sub'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Quick Navigation & Keyboard Hints */}
        <div className="px-3.5 py-2 border-t border-line-default bg-surface-hover flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-ink-muted shrink-0">
          {commands.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1">
              {commands.slice(0, 5).map((cmd) => (
                <button
                  key={cmd.id}
                  type="button"
                  onClick={() => handleRunCommand(cmd)}
                  className="studio-btn px-1.5 py-0.5 rounded-none cursor-pointer transition-colors"
                >
                  {locale === 'ar' ? cmd.labelAr.replace('الانتقال إلى ', '') : cmd.labelEn.replace('Go to ', '')}
                </button>
              ))}
            </div>
          ) : (
            <span />
          )}

          <span dir="ltr" className="hidden sm:inline">
            Enter {tr('Open', 'فتح')} · &gt; {tr('Commands', 'أوامر')} · Esc {tr('Close', 'إغلاق')}
          </span>
        </div>
    </StudioModal>,
    document.body,
  );
}
