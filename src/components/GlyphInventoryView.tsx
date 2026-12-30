import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  ArrowsClockwise,
  CheckCircle,
  FolderPlus,
  PenNib,
  Plus,
  Sparkle,
  Trash,
  UploadSimple,
} from '@phosphor-icons/react';
import { buildMissingRecommendedAnchors } from '../domain/anchorEngine';
import {
  isCoreArabicRootGlyph,
  type GenerateArabicSiblingsOptions,
  type GenerateArabicSiblingsResult,
} from '../domain/arabicRootBuilder';
import type { BatchAutoFixReport } from '../domain/batchAutoFix';
import {
  buildGlyphLookupMap,
  computeCompositeBounds,
  glyphHasResolvedArtwork,
} from '../domain/componentResolver';
import { classifyDroppedFiles } from '../domain/importDropClassifier';
import {
  computeInventoryQuickFilterCounts,
  matchesInventoryQuickFilter,
  type InventoryQuickFilterId,
} from '../domain/libraryPresentationModel';
import { computeProjectProgress } from '../domain/projectFactory';
import {
  getInventoryCategoryTab,
  type InventoryCategoryTab,
} from '../domain/stylisticAlternates';
import type {
  FontProject,
  GlyphDefinition,
  GlyphStatus,
} from '../domain/types';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { localizeGlyphForm, localizeGlyphStatus, useUiLocale } from '../i18n/uiLocale';
import type {
  InsertTemplatePackResult,
  TemplateInsertMode,
} from '../domain/arabicOrnamentTemplates';
import {
  AddAlternateModal,
  type AddAlternateSubmission,
} from './inventory/AddAlternateModal';
import { InventoryFilterBar } from './inventory/InventoryFilterBar';
import { InventoryGlyphGrid } from './inventory/InventoryGlyphGrid';
import { InventoryGlyphTable } from './inventory/InventoryGlyphTable';
import { InventoryQuickStartBanner } from './inventory/InventoryQuickStartBanner';
import { InventorySlotInspector } from './inventory/InventorySlotInspector';
import { TemplatePacksModal } from './inventory/TemplatePacksModal';
import { StudioContextMenu, type ContextMenuEntry } from './StudioContextMenu';
import { SplitPaneContainer } from './ui/SplitPaneContainer';
import { StudioEmptyState } from './ui/StudioEmptyState';

interface GlyphInventoryViewProps {
  project: FontProject;
  selectedGlyphId: string | null;
  onSelectGlyph: (glyphId: string) => void;
  onOpenWorkspace: (glyphId: string) => void;
  onAddToTabs?: (glyphId: string) => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>) => void;
  onOpenImportModal: (glyphId: string, initialFile?: File | null) => void;
  onOpenBatchImportModal: (initialFiles?: File[]) => void;
  onOpenFontImport?: (initialFile?: File | null) => void;
  onRemoveArtwork: (glyphId: string) => void;
  onSetGlyphStatus: (glyphId: string, status: GlyphStatus) => void;
  onGenerateArabicSiblings?: (
    options?: GenerateArabicSiblingsOptions,
  ) => GenerateArabicSiblingsResult | null;
  onBatchAutoFix?: () => BatchAutoFixReport | null;
  onOpenMergeLatinModal?: () => void;
  onInsertOrnamentTemplates?: (
    templateIds: readonly string[],
    mode: TemplateInsertMode,
  ) => InsertTemplatePackResult | null;
  onAddCustomGlyphSlot?: (input: AddAlternateSubmission) => GlyphDefinition | null;
  onRemoveCustomGlyphSlot?: (glyphId: string) => boolean;
}

export function GlyphInventoryView({
  project,
  selectedGlyphId,
  onSelectGlyph,
  onOpenWorkspace,
  onAddToTabs,
  onUpdateGlyph,
  onOpenImportModal,
  onOpenBatchImportModal,
  onOpenFontImport,
  onRemoveArtwork,
  onSetGlyphStatus,
  onGenerateArabicSiblings,
  onBatchAutoFix,
  onOpenMergeLatinModal,
  onInsertOrnamentTemplates,
  onAddCustomGlyphSlot,
  onRemoveCustomGlyphSlot,
}: GlyphInventoryViewProps) {
  const { locale, tr } = useUiLocale();
  const isDesktopLg = useMediaQuery('(min-width: 1024px)');
  const [quickFilter, setQuickFilter] = useState<InventoryQuickFilterId>('all');
  const [categoryFilter, setCategoryFilter] = useState<InventoryCategoryTab>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | GlyphStatus>('all');
  const [rootsOnlyFilter, setRootsOnlyFilter] = useState(false);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [templatePacksOpen, setTemplatePacksOpen] = useState(false);
  const [addAlternateModal, setAddAlternateModal] = useState<{
    open: boolean;
    baseGlyphId: string | null;
  }>({ open: false, baseGlyphId: null });
  const inventoryScrollRef = useRef<HTMLDivElement | null>(null);
  const [inspectorDrawerOpen, setInspectorDrawerOpen] = useState(false);
  const [dragOverGlyphId, setDragOverGlyphId] = useState<string | null>(null);
  const [batchDragOver, setBatchDragOver] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [cardContextMenu, setCardContextMenu] = useState<{
    clientX: number;
    clientY: number;
    glyphId: string;
  } | null>(null);

  useEffect(() => {
    setConfirmRemoveId(null);
  }, [selectedGlyphId]);

  const progress = useMemo(() => computeProjectProgress(project), [project]);
  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );

  const quickFilterCounts = useMemo(
    () => computeInventoryQuickFilterCounts(project.glyphs, glyphsById),
    [project.glyphs, glyphsById],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: project.glyphs.length };
    for (const g of project.glyphs) {
      const tab = getInventoryCategoryTab(g);
      counts[tab] = (counts[tab] ?? 0) + 1;
    }
    return counts;
  }, [project.glyphs]);

  const handleQuickFilterChange = (next: InventoryQuickFilterId) => {
    setQuickFilter(next);
    setCategoryFilter('all');
    setStatusFilter('all');
  };

  const handleCategoryFilterChange = (cat: InventoryCategoryTab) => {
    setCategoryFilter(cat);
    if (cat !== 'all') {
      setQuickFilter('all');
    }
  };

  const handleStatusFilterChange = (st: 'all' | GlyphStatus) => {
    setStatusFilter(st);
    if (st !== 'all') {
      setQuickFilter('all');
    }
  };

  const resetAllFilters = () => {
    setSearch('');
    setQuickFilter('all');
    setCategoryFilter('all');
    setStatusFilter('all');
    setRootsOnlyFilter(false);
  };

  const handleClearBatchDrag = useCallback(() => {
    setBatchDragOver(false);
  }, []);

  const handleOpenCardContextMenu = useCallback(
    (clientX: number, clientY: number, glyphId: string) => {
      setCardContextMenu({ clientX, clientY, glyphId });
    },
    [],
  );

  const filteredGlyphs = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return project.glyphs.filter((glyph) => {
      if (rootsOnlyFilter && !isCoreArabicRootGlyph(glyph)) return false;
      if (quickFilter !== 'all' && !matchesInventoryQuickFilter(glyph, quickFilter, glyphsById)) {
        return false;
      }
      if (categoryFilter !== 'all' && getInventoryCategoryTab(glyph) !== categoryFilter) {
        return false;
      }
      if (statusFilter !== 'all' && glyph.status !== statusFilter) return false;
      if (!q) return true;
      return (
        glyph.productionName.toLowerCase().includes(q) ||
        glyph.transliteration.toLowerCase().includes(q) ||
        glyph.arabicName.includes(q) ||
        glyph.baseChar.includes(q) ||
        (glyph.unicode?.toLowerCase().includes(q) ?? false) ||
        (glyph.baseUnicode?.toLowerCase().includes(q) ?? false) ||
        glyph.form.toLowerCase().includes(q)
      );
    });
  }, [project.glyphs, glyphsById, rootsOnlyFilter, quickFilter, categoryFilter, statusFilter, deferredSearch]);

  const selectedGlyph = useMemo(() => {
    return (
      project.glyphs.find((g) => g.id === selectedGlyphId) ??
      filteredGlyphs[0] ??
      project.glyphs[0] ??
      null
    );
  }, [project.glyphs, selectedGlyphId, filteredGlyphs]);

  const handleNumericMetricChange = (
    glyph: GlyphDefinition,
    field: 'advanceWidth' | 'leftSideBearing' | 'rightSideBearing',
    rawValue: string,
  ) => {
    const num = Number(rawValue);
    if (!Number.isFinite(num)) return;
    const clamped = field === 'advanceWidth' ? Math.max(0, Math.round(num)) : Math.round(num);
    const nextMetrics = { ...glyph.metrics, [field]: clamped };
    if (field === 'advanceWidth') {
      const bounds = computeCompositeBounds(glyph, glyphsById);
      if (bounds) {
        nextMetrics.rightSideBearing = Math.round(clamped - bounds.maxX);
      }
    }
    onUpdateGlyph(glyph.id, { metrics: nextMetrics });
  };

  const contextMenuGlyph = cardContextMenu
    ? project.glyphs.find((g) => g.id === cardContextMenu.glyphId) ?? null
    : null;

  const inventoryContextMenuEntries: ContextMenuEntry[] = contextMenuGlyph
    ? [
        {
          type: 'header',
          label: contextMenuGlyph.productionName,
          badge: contextMenuGlyph.unicode ?? localizeGlyphForm(contextMenuGlyph.form, locale),
        },
        {
          type: 'item',
          id: 'inv-open-workspace',
          label: tr('Open in Glyph Workspace', 'فتح في مساحة الرسم'),
          icon: <PenNib weight="fill" className="w-3.5 h-3.5" />,
          onSelect: () => onOpenWorkspace(contextMenuGlyph.id),
        },
        ...(onAddToTabs
          ? [
              {
                type: 'item' as const,
                id: 'inv-add-to-tabs',
                label: tr('Add to Open Tabs', 'إضافة إلى التبويبات المفتوحة'),
                icon: <Plus weight="fill" className="w-3.5 h-3.5" />,
                onSelect: () => onAddToTabs(contextMenuGlyph.id),
              },
            ]
          : []),
        {
          type: 'item',
          id: 'inv-import-svg',
          label: contextMenuGlyph.asset
            ? tr('Replace SVG Outline…', 'استبدال مسار SVG…')
            : tr('Import SVG Outline…', 'استيراد مسار SVG…'),
          icon: contextMenuGlyph.asset ? (
            <ArrowsClockwise weight="fill" className="w-3.5 h-3.5" />
          ) : (
            <UploadSimple weight="fill" className="w-3.5 h-3.5" />
          ),
          onSelect: () => {
            onSelectGlyph(contextMenuGlyph.id);
            onOpenImportModal(contextMenuGlyph.id);
          },
        },
        {
          type: 'item',
          id: 'inv-auto-anchors',
          label: tr('Auto-Place Anchors', 'وضع المرتكزات تلقائياً'),
          icon: <Sparkle weight="fill" className="w-3.5 h-3.5" />,
          onSelect: () => {
            const nextAnchors = buildMissingRecommendedAnchors(contextMenuGlyph, project.metrics);
            if (nextAnchors.length !== contextMenuGlyph.anchors.length) {
              onUpdateGlyph(contextMenuGlyph.id, { anchors: nextAnchors });
            }
          },
        },
        ...(glyphHasResolvedArtwork(contextMenuGlyph, glyphsById)
          ? [
              { type: 'separator' } as ContextMenuEntry,
              {
                type: 'submenu',
                id: 'inv-status-sub',
                label: tr('Slot Status', 'حالة الخانة'),
                icon: <CheckCircle weight="fill" className="w-3.5 h-3.5" />,
                items: (['imported', 'needs_review', 'ready'] as const).map((st) => ({
                  type: 'item',
                  id: `inv-status-${st}`,
                  label: localizeGlyphStatus(st, locale),
                  checked: contextMenuGlyph.status === st,
                  onSelect: () => onSetGlyphStatus(contextMenuGlyph.id, st),
                })),
              } as ContextMenuEntry,
            ]
          : []),
        ...(contextMenuGlyph.asset
          ? [
              { type: 'separator' } as ContextMenuEntry,
              {
                type: 'item',
                id: 'inv-remove-outline',
                label: tr('Remove Outline…', 'إزالة المسار…'),
                icon: <Trash weight="fill" className="w-3.5 h-3.5" />,
                danger: true,
                onSelect: () => {
                  onSelectGlyph(contextMenuGlyph.id);
                  setConfirmRemoveId(contextMenuGlyph.id);
                },
              } as ContextMenuEntry,
            ]
          : []),
      ]
    : [];

  const mainInventoryPane = (
    <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        <InventoryFilterBar
          progress={progress}
          search={search}
          onSearchChange={setSearch}
          quickFilter={quickFilter}
          onQuickFilterChange={handleQuickFilterChange}
          quickFilterCounts={quickFilterCounts}
          statusFilter={statusFilter}
          onStatusFilterChange={handleStatusFilterChange}
          categoryFilter={categoryFilter}
          onCategoryFilterChange={handleCategoryFilterChange}
          categoryCounts={categoryCounts}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          onOpenBatchImportModal={onOpenBatchImportModal}
          onOpenTemplatePacksModal={
            onInsertOrnamentTemplates ? () => setTemplatePacksOpen(true) : undefined
          }
          onOpenAddAlternateModal={
            onAddCustomGlyphSlot
              ? () =>
                  setAddAlternateModal({
                    open: true,
                    baseGlyphId:
                      selectedGlyph && selectedGlyph.category !== 'alternates'
                        ? selectedGlyph.id
                        : null,
                  })
              : undefined
          }
          selectedGlyph={selectedGlyph}
          inspectorDrawerOpen={inspectorDrawerOpen}
          onToggleInspectorDrawer={() => setInspectorDrawerOpen((prev) => !prev)}
        />

        <InventoryQuickStartBanner
          project={project}
          rootsOnlyFilter={rootsOnlyFilter}
          onToggleRootsOnlyFilter={() => setRootsOnlyFilter((prev) => !prev)}
          onOpenWorkspace={onOpenWorkspace}
          onGenerateArabicSiblings={onGenerateArabicSiblings}
          onBatchAutoFix={onBatchAutoFix}
          onOpenMergeLatinModal={onOpenMergeLatinModal}
        />

        <div
          ref={inventoryScrollRef}
          className="flex-1 overflow-y-auto p-4 relative"
          data-testid="glyph-inventory-list"
          onDragOver={(e: DragEvent<HTMLDivElement>) => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            if (!batchDragOver) setBatchDragOver(true);
          }}
          onDragLeave={(e: DragEvent<HTMLDivElement>) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setBatchDragOver(false);
            }
          }}
          onDrop={(e: DragEvent<HTMLDivElement>) => {
            e.preventDefault();
            setBatchDragOver(false);
            setDragOverGlyphId(null);
            const files = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
            if (files.length === 0) return;
            const action = classifyDroppedFiles(files, 'inventory');
            if (action.kind === 'font_binary' && onOpenFontImport) {
              onOpenFontImport(action.fontFile);
              return;
            }
            if (action.kind === 'batch_svg') {
              onOpenBatchImportModal(action.svgFiles);
              return;
            }
            onOpenBatchImportModal(files);
          }}
        >
          {batchDragOver && !dragOverGlyphId && (
            <div
              data-testid="inventory-file-drop-banner"
              className="mb-4 px-4 py-3 rounded-none border border-accent-primary/60 bg-accent-primary/[0.08] flex items-center gap-2.5 text-xs text-ink-bright"
            >
              <FolderPlus weight="fill" className="w-4 h-4 text-accent-soft shrink-0" />
              <span>
                {tr(
                  'Drop .svg files for Batch Import, or .otf / .ttf font to import',
                  'أفلت ملفات .svg للاستيراد المجمّع، أو ملف خط .otf / .ttf للاستيراد',
                )}
              </span>
            </div>
          )}

          {filteredGlyphs.length === 0 ? (
            <StudioEmptyState
              testId="inventory-empty-state"
              icon={<PenNib weight="regular" className="w-5 h-5 text-ink-muted" />}
              title={
                quickFilter === 'drawn' && search.trim() === ''
                  ? tr('No glyphs drawn yet', 'لا توجد حروف مرسومة بعد')
                  : quickFilter === 'alternates' && search.trim() === ''
                    ? tr('No stylistic alternates yet', 'لا توجد بدائل أسلوبية بعد')
                    : tr('No matching glyph slots', 'لا توجد خانات حروف مطابقة')
              }
              description={
                quickFilter === 'drawn' && search.trim() === ''
                  ? tr(
                      'Switch to Missing or All to open a glyph in the Workspace, or batch-import SVG outlines.',
                      'انتقل إلى «ناقص» أو «الكل» لفتح حرف في مساحة الرسم، أو استورد دفعة ملفات SVG.',
                    )
                  : quickFilter === 'alternates' && search.trim() === ''
                    ? tr(
                        'Add stylistic alternates (.ss01, .swsh, .salt) to enrich calligraphic variety in your font.',
                        'أضف بدائل أسلوبية (.ss01 أو .swsh أو .salt) لإثراء التنوع الخطي في مشروعك.',
                      )
                    : tr(
                        'Try clearing the search input or resetting active filters to view all glyph slots.',
                        'جرّب مسح عبارة البحث أو إعادة ضبط المرشحات لعرض كافة خانات الحروف.',
                      )
              }
              action={
                <button
                  type="button"
                  data-testid="inventory-reset-filters-btn"
                  onClick={resetAllFilters}
                  className="px-3.5 py-1.5 text-xs font-medium studio-btn-elevated rounded-none cursor-pointer"
                >
                  {tr('Show All Glyphs', 'عرض كل الحروف')}
                </button>
              }
              secondaryAction={
                quickFilter === 'alternates' && onAddCustomGlyphSlot ? (
                  <button
                    type="button"
                    onClick={() => setAddAlternateModal({ open: true, baseGlyphId: null })}
                    className="px-3.5 py-1.5 text-xs font-medium studio-btn rounded-none cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Sparkle weight="fill" className="w-3.5 h-3.5 text-accent-soft" />
                    <span>{tr('+ Add Alternate', '+ إضافة بديل')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenBatchImportModal([])}
                    className="px-3.5 py-1.5 text-xs font-medium studio-btn rounded-none cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <FolderPlus weight="regular" className="w-3.5 h-3.5 text-ink-secondary" />
                    <span>{tr('Batch Import SVG', 'استيراد دفعة SVG')}</span>
                  </button>
                )
              }
            />
          ) : viewMode === 'grid' ? (
            <InventoryGlyphGrid
              project={project}
              glyphs={filteredGlyphs}
              scrollContainerRef={inventoryScrollRef}
              filterResetKey={`${rootsOnlyFilter}|${quickFilter}|${categoryFilter}|${statusFilter}|${deferredSearch}|${viewMode}`}
              selectedGlyphId={selectedGlyph?.id ?? null}
              dragOverGlyphId={dragOverGlyphId}
              onSetDragOverGlyphId={setDragOverGlyphId}
              onClearBatchDrag={handleClearBatchDrag}
              onSelectGlyph={onSelectGlyph}
              onOpenWorkspace={onOpenWorkspace}
              onOpenImportModal={onOpenImportModal}
              onOpenBatchImportModal={onOpenBatchImportModal}
              onOpenFontImport={onOpenFontImport}
              onOpenCardContextMenu={handleOpenCardContextMenu}
            />
          ) : (
            <InventoryGlyphTable
              project={project}
              glyphs={filteredGlyphs}
              scrollContainerRef={inventoryScrollRef}
              filterResetKey={`${rootsOnlyFilter}|${quickFilter}|${categoryFilter}|${statusFilter}|${deferredSearch}|${viewMode}`}
              selectedGlyphId={selectedGlyph?.id ?? null}
              onSelectGlyph={onSelectGlyph}
              onOpenWorkspace={onOpenWorkspace}
              onOpenImportModal={onOpenImportModal}
              onOpenCardContextMenu={handleOpenCardContextMenu}
            />
          )}
        </div>
      </div>
  );

  return (
    <div dir={locale === 'ar' ? 'rtl' : 'ltr'} className="flex-1 min-h-0 flex overflow-hidden bg-surface-base">
      {selectedGlyph && isDesktopLg ? (
        <SplitPaneContainer
          testId="inventory-inspector-split"
          storageKey="maharif-split-inventory-inspector"
          direction="horizontal"
          defaultPrimarySize={320}
          minPrimarySize={260}
          maxPrimarySize={440}
          primarySide="end"
          collapsible
          collapseLabel={tr('Resize or collapse slot inspector', 'تغيير عرض أو طي مفتش الخانة')}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          secondary={mainInventoryPane}
          primary={
            <InventorySlotInspector
              dockedInSplitPane
              project={project}
              selectedGlyph={selectedGlyph}
              confirmRemoveId={confirmRemoveId}
              inspectorDrawerOpen={inspectorDrawerOpen}
              onSetConfirmRemoveId={setConfirmRemoveId}
              onCloseDrawer={() => setInspectorDrawerOpen(false)}
              onOpenWorkspace={onOpenWorkspace}
              onSelectGlyph={onSelectGlyph}
              onOpenImportModal={onOpenImportModal}
              onOpenBatchImportModal={onOpenBatchImportModal}
              onRemoveArtwork={onRemoveArtwork}
              onSetGlyphStatus={onSetGlyphStatus}
              onUpdateGlyph={onUpdateGlyph}
              onNumericMetricChange={handleNumericMetricChange}
              onOpenAddAlternateModal={
                onAddCustomGlyphSlot
                  ? (baseGlyphId) => setAddAlternateModal({ open: true, baseGlyphId })
                  : undefined
              }
              onRemoveCustomGlyphSlot={onRemoveCustomGlyphSlot}
            />
          }
        />
      ) : (
        <>
          {mainInventoryPane}
          {selectedGlyph && (
            <InventorySlotInspector
              project={project}
              selectedGlyph={selectedGlyph}
              confirmRemoveId={confirmRemoveId}
              inspectorDrawerOpen={inspectorDrawerOpen}
              onSetConfirmRemoveId={setConfirmRemoveId}
              onCloseDrawer={() => setInspectorDrawerOpen(false)}
              onOpenWorkspace={onOpenWorkspace}
              onSelectGlyph={onSelectGlyph}
              onOpenImportModal={onOpenImportModal}
              onOpenBatchImportModal={onOpenBatchImportModal}
              onRemoveArtwork={onRemoveArtwork}
              onSetGlyphStatus={onSetGlyphStatus}
              onUpdateGlyph={onUpdateGlyph}
              onNumericMetricChange={handleNumericMetricChange}
              onOpenAddAlternateModal={
                onAddCustomGlyphSlot
                  ? (baseGlyphId) => setAddAlternateModal({ open: true, baseGlyphId })
                  : undefined
              }
              onRemoveCustomGlyphSlot={onRemoveCustomGlyphSlot}
            />
          )}
        </>
      )}

      <StudioContextMenu
        open={Boolean(cardContextMenu)}
        clientX={cardContextMenu?.clientX ?? 0}
        clientY={cardContextMenu?.clientY ?? 0}
        entries={inventoryContextMenuEntries}
        onClose={() => setCardContextMenu(null)}
        testId="inventory-context-menu"
      />

      {onAddCustomGlyphSlot && (
        <AddAlternateModal
          open={addAlternateModal.open}
          project={project}
          initialBaseGlyphId={addAlternateModal.baseGlyphId}
          onClose={() => setAddAlternateModal({ open: false, baseGlyphId: null })}
          onCreateAlternate={(input, openInWorkspace) => {
            const created = onAddCustomGlyphSlot(input);
            if (!created) return null;
            setRootsOnlyFilter(false);
            setStatusFilter('all');
            setSearch('');
            setCategoryFilter('all');
            setQuickFilter('alternates');
            inventoryScrollRef.current?.scrollTo({ top: 0 });
            onSelectGlyph(created.id);
            if (openInWorkspace) {
              onOpenWorkspace(created.id);
            }
            return created;
          }}
        />
      )}

      {onInsertOrnamentTemplates && (
        <TemplatePacksModal
          open={templatePacksOpen}
          project={project}
          onClose={() => setTemplatePacksOpen(false)}
          onInsertTemplates={onInsertOrnamentTemplates}
          onJumpToCategory={(cat) => {
            setRootsOnlyFilter(false);
            setStatusFilter('all');
            setSearch('');
            setQuickFilter('all');
            setCategoryFilter(cat);
          }}
        />
      )}
    </div>
  );
}
