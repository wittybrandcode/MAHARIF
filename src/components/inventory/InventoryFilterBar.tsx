import {
  FlowerLotus,
  FolderPlus,
  ListBullets,
  SidebarSimple,
  Sparkle,
  SquaresFour,
} from '@phosphor-icons/react';
import {
  EXTRA_INVENTORY_CATEGORIES,
  INVENTORY_QUICK_FILTERS,
  type InventoryQuickFilterId,
} from '../../domain/libraryPresentationModel';
import type { InventoryCategoryTab } from '../../domain/stylisticAlternates';
import type { GlyphDefinition, GlyphStatus } from '../../domain/types';
import { localizeGlyphCategory, localizeGlyphStatus, useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';
import { StudioSearchInput } from '../ui/StudioSearchInput';
import { StudioSelect } from '../ui/StudioSelect';

const STATUSES: Array<'all' | GlyphStatus> = [
  'all',
  'ready',
  'imported',
  'needs_review',
  'invalid',
  'empty',
];

interface InventoryFilterBarProps {
  progress: {
    total: number;
    outlinedTotal: number;
    counts: Record<GlyphStatus, number>;
  };
  search: string;
  onSearchChange: (val: string) => void;
  quickFilter: InventoryQuickFilterId;
  onQuickFilterChange: (next: InventoryQuickFilterId) => void;
  quickFilterCounts: Record<InventoryQuickFilterId, number>;
  statusFilter: 'all' | GlyphStatus;
  onStatusFilterChange: (st: 'all' | GlyphStatus) => void;
  categoryFilter: InventoryCategoryTab;
  onCategoryFilterChange: (cat: InventoryCategoryTab) => void;
  categoryCounts: Record<string, number>;
  viewMode: 'grid' | 'table';
  onViewModeChange: (mode: 'grid' | 'table') => void;
  onOpenBatchImportModal: (initialFiles?: File[]) => void;
  onOpenTemplatePacksModal?: () => void;
  onOpenAddAlternateModal?: () => void;
  selectedGlyph: GlyphDefinition | null;
  inspectorDrawerOpen: boolean;
  onToggleInspectorDrawer: () => void;
}

export function InventoryFilterBar({
  progress,
  search,
  onSearchChange,
  quickFilter,
  onQuickFilterChange,
  quickFilterCounts,
  statusFilter,
  onStatusFilterChange,
  categoryFilter,
  onCategoryFilterChange,
  categoryCounts,
  viewMode,
  onViewModeChange,
  onOpenBatchImportModal,
  onOpenTemplatePacksModal,
  onOpenAddAlternateModal,
  selectedGlyph,
  inspectorDrawerOpen,
  onToggleInspectorDrawer,
}: InventoryFilterBarProps) {
  const { locale, tr } = useUiLocale();
  const completionPercent =
    progress.total > 0 ? Math.round((progress.outlinedTotal / progress.total) * 100) : 0;

  const extraCategoriesAvailable = EXTRA_INVENTORY_CATEGORIES.filter(
    (cat) => (categoryCounts[cat] ?? 0) > 0,
  );

  return (
    <div
      data-testid="inventory-filter-bar"
      className="px-4 py-2 border-b border-white/[0.07] bg-surface-well shrink-0 space-y-2"
    >
      {/* Row 1: Title + Compact Progress + Search + Clean Utility Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-[12.5px] font-semibold text-ink-bright whitespace-nowrap">
            {tr('Glyph Inventory', 'مخزون الحروف')}
          </h1>

          <div className="hidden sm:flex items-center gap-2 text-[10.5px] font-mono tabular-nums text-ink-muted">
            <div className="w-16 h-1.5 bg-surface-canvas border border-white/[0.07] overflow-hidden shrink-0">
              <div
                className="h-full bg-accent-primary transition-all"
                style={{ width: `${completionPercent}%` }}
              />
            </div>
            <span dir="ltr" className="text-ink-primary font-medium">
              {progress.outlinedTotal}/{progress.total}
            </span>
            <span dir="ltr" className="text-accent-soft">
              {completionPercent}%
            </span>
            {progress.counts.needs_review > 0 && (
              <>
                <span aria-hidden="true" className="text-white/20">·</span>
                <span className="text-status-warn-soft">
                  {progress.counts.needs_review} {tr('review', 'مراجعة')}
                </span>
              </>
            )}
            {progress.counts.invalid > 0 && (
              <>
                <span aria-hidden="true" className="text-white/20">·</span>
                <span className="text-status-danger-soft">
                  {progress.counts.invalid} {tr('invalid', 'خلل')}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <StudioSearchInput
            size="xs"
            wrapperClassName="w-48 xl:w-56"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={tr('Search glyph, Arabic, or U+…', 'بحث بالاسم أو الحرف أو U+…')}
            aria-label={tr('Search glyph inventory', 'البحث في مخزون الحروف')}
          />

          <div
            className="inline-flex items-center p-0.5 h-6 bg-surface-input border border-white/[0.07] rounded-none shrink-0"
            role="group"
            aria-label={tr('Inventory layout mode', 'نمط عرض المخزون')}
          >
            <StudioTooltip label={tr('Grid view', 'عرض الشبكة')} side="bottom">
              <button
                type="button"
                onClick={() => onViewModeChange('grid')}
                aria-label={tr('Grid view', 'عرض الشبكة')}
                aria-pressed={viewMode === 'grid'}
                className={`w-6 h-full rounded-none inline-flex items-center justify-center transition-colors cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-surface-elevated text-ink-bright'
                    : 'text-ink-muted hover:text-ink-primary'
                }`}
              >
                <SquaresFour weight={viewMode === 'grid' ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
              </button>
            </StudioTooltip>
            <StudioTooltip label={tr('Table view', 'عرض الجدول')} side="bottom">
              <button
                type="button"
                onClick={() => onViewModeChange('table')}
                aria-label={tr('Table view', 'عرض الجدول')}
                aria-pressed={viewMode === 'table'}
                className={`w-6 h-full rounded-none inline-flex items-center justify-center transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-surface-elevated text-ink-bright'
                    : 'text-ink-muted hover:text-ink-primary'
                }`}
              >
                <ListBullets weight={viewMode === 'table' ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
              </button>
            </StudioTooltip>
          </div>

          <button
            type="button"
            onClick={() => onOpenBatchImportModal([])}
            data-testid="inventory-batch-import-btn"
            className="h-6 inline-flex items-center gap-1.5 px-2.5 text-[11px] font-medium studio-btn-elevated rounded-none cursor-pointer whitespace-nowrap shrink-0"
          >
            <FolderPlus weight="regular" className="w-3.5 h-3.5 text-ink-secondary" />
            <span>{tr('Batch SVG', 'دفعة SVG')}</span>
          </button>

          {onOpenAddAlternateModal && (
            <StudioTooltip label={tr('Add stylistic alternate glyph', 'إضافة بديل أسلوبي للحرف')} side="bottom">
              <button
                type="button"
                onClick={onOpenAddAlternateModal}
                data-testid="inventory-add-alternate-btn"
                className="h-6 inline-flex items-center gap-1 px-2 text-[11px] font-medium studio-btn rounded-none cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sparkle weight="fill" className="w-3 h-3 text-accent-soft" />
                <span>{tr('+ Alternate', '+ بديل')}</span>
              </button>
            </StudioTooltip>
          )}

          {onOpenTemplatePacksModal && (
            <StudioTooltip label={tr('Ornament & Symbol Packs', 'قوالب الزخارف والرموز')} side="bottom">
              <button
                type="button"
                onClick={onOpenTemplatePacksModal}
                data-testid="inventory-template-packs-btn"
                className="h-6 inline-flex items-center gap-1 px-2 text-[11px] font-medium studio-btn rounded-none cursor-pointer whitespace-nowrap shrink-0"
              >
                <FlowerLotus weight="regular" className="w-3.5 h-3.5 text-accent-soft" />
                <span className="hidden xl:inline">{tr('Packs', 'قوالب')}</span>
              </button>
            </StudioTooltip>
          )}

          {selectedGlyph && (
            <button
              type="button"
              data-testid="inventory-inspector-drawer-toggle"
              aria-expanded={inspectorDrawerOpen}
              aria-label={tr('Toggle glyph inspector drawer', 'تبديل لوحة المفتش')}
              onClick={onToggleInspectorDrawer}
              className="lg:hidden h-6 inline-flex items-center gap-1.5 px-2.5 text-[11px] font-medium studio-btn rounded-none cursor-pointer whitespace-nowrap shrink-0"
            >
              <SidebarSimple weight="regular" className="w-3.5 h-3.5 text-ink-secondary" />
              <span>{tr('Inspector', 'المفتش')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Flat, Fast Single-Row Filter Strip (All / Drawn / Missing / Positional Forms / Marks / Alternates) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          data-testid="inventory-quick-filters"
          className="inline-flex flex-wrap items-center p-0.5 bg-surface-input border border-white/[0.07] rounded-none gap-0.5"
          role="tablist"
          aria-label={tr('Quick glyph filters', 'مرشحات المخزون السريعة')}
        >
          {INVENTORY_QUICK_FILTERS.map((spec) => {
            const count = quickFilterCounts[spec.id] ?? 0;
            const active =
              quickFilter === spec.id &&
              categoryFilter === 'all' &&
              statusFilter === 'all';
            return (
              <button
                key={spec.id}
                type="button"
                role="tab"
                data-testid={`inventory-quick-filter-${spec.id}`}
                aria-selected={active}
                onClick={() => onQuickFilterChange(spec.id)}
                className={`h-[22px] px-2.5 text-[10.5px] rounded-none transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-surface-elevated text-ink-bright font-semibold'
                    : 'text-ink-secondary hover:text-ink-primary hover:bg-white/[0.03]'
                }`}
              >
                <span>{locale === 'ar' ? spec.labelAr : spec.labelEn}</span>
                <span
                  dir="ltr"
                  className={`font-mono text-[9.5px] ${
                    active ? 'text-accent-soft' : 'text-ink-subtle'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Quiet Optional Drill-Down Selects for Extra Script Categories & Exact Status */}
        <div className="flex items-center gap-1.5 shrink-0">
          {extraCategoriesAvailable.length > 0 && (
            <>
              <label className="sr-only" htmlFor="inventory-category-select">
                {tr('Filter by script category', 'تصفية حسب الفئة')}
              </label>
              <StudioSelect
                id="inventory-category-select"
                data-testid="inventory-category-select"
                size="xs"
                value={categoryFilter}
                onChange={(e) => onCategoryFilterChange(e.target.value as InventoryCategoryTab)}
                className="text-ink-secondary"
              >
                <option value="all">{tr('All groups', 'كل المجموعات')}</option>
                {extraCategoriesAvailable.map((cat) => (
                  <option key={cat} value={cat}>
                    {localizeGlyphCategory(cat, locale)} ({categoryCounts[cat] ?? 0})
                  </option>
                ))}
              </StudioSelect>
            </>
          )}

          <label className="sr-only" htmlFor="inventory-status-filter">
            {tr('Filter by status', 'تصفية حسب الحالة')}
          </label>
          <StudioSelect
            id="inventory-status-filter"
            size="xs"
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value as 'all' | GlyphStatus)}
            className="text-ink-secondary"
          >
            {STATUSES.map((st) => (
              <option key={st} value={st}>
                {st === 'all' ? tr('All statuses', 'كل الحالات') : localizeGlyphStatus(st, locale)}
              </option>
            ))}
          </StudioSelect>
        </div>
      </div>
    </div>
  );
}
