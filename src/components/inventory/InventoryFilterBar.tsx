import { FolderPlus, ListBullets, SidebarSimple, SquaresFour } from '@phosphor-icons/react';
import type { GlyphCategory, GlyphDefinition, GlyphStatus } from '../../domain/types';
import { localizeGlyphCategory, localizeGlyphStatus, useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';
import { StudioSearchInput } from '../ui/StudioSearchInput';
import { StudioSelect } from '../ui/StudioSelect';

const CATEGORIES: Array<'all' | GlyphCategory> = [
  'all',
  'arabic_letters',
  'hamza_forms',
  'diacritics',
  'numerals',
  'punctuation',
  'ligatures',
  'alternates',
];

const STATUSES: Array<'all' | GlyphStatus> = [
  'all',
  'empty',
  'imported',
  'needs_review',
  'invalid',
  'ready',
];

interface InventoryFilterBarProps {
  progress: {
    total: number;
    counts: Record<GlyphStatus, number>;
  };
  search: string;
  onSearchChange: (val: string) => void;
  statusFilter: 'all' | GlyphStatus;
  onStatusFilterChange: (st: 'all' | GlyphStatus) => void;
  categoryFilter: 'all' | GlyphCategory;
  onCategoryFilterChange: (cat: 'all' | GlyphCategory) => void;
  categoryCounts: Record<string, number>;
  viewMode: 'grid' | 'table';
  onViewModeChange: (mode: 'grid' | 'table') => void;
  onOpenBatchImportModal: (initialFiles?: File[]) => void;
  selectedGlyph: GlyphDefinition | null;
  inspectorDrawerOpen: boolean;
  onToggleInspectorDrawer: () => void;
}

export function InventoryFilterBar({
  progress,
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  categoryFilter,
  onCategoryFilterChange,
  categoryCounts,
  viewMode,
  onViewModeChange,
  onOpenBatchImportModal,
  selectedGlyph,
  inspectorDrawerOpen,
  onToggleInspectorDrawer,
}: InventoryFilterBarProps) {
  const { locale, tr } = useUiLocale();

  return (
    <div className="px-4 py-2 border-b border-white/[0.07] bg-[#171B22] shrink-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="text-[12.5px] font-semibold text-[#F1F5F9] whitespace-nowrap">
            {tr('Glyph Inventory', 'مخزون الحروف')}
          </h1>
          <div className="flex items-center gap-1.5 text-[10.5px] text-[#8E95A2] font-mono tabular-nums">
            <span className="text-[#E5E9F0] font-medium">{progress.total}</span>
            <span aria-hidden="true" className="text-white/20">/</span>
            <span className="text-[#A8DC63]">
              {progress.counts.ready} {tr('ready', 'جاهز')}
            </span>
            <span aria-hidden="true" className="text-white/20">·</span>
            <span>
              {progress.counts.imported} {tr('imported', 'مستورد')}
            </span>
            {progress.counts.needs_review > 0 && (
              <>
                <span aria-hidden="true" className="text-white/20">·</span>
                <span className="text-[#C7CDD8]">
                  {progress.counts.needs_review} {tr('review', 'مراجعة')}
                </span>
              </>
            )}
            {progress.counts.invalid > 0 && (
              <>
                <span aria-hidden="true" className="text-white/20">·</span>
                <span className="text-[#F87171]">
                  {progress.counts.invalid} {tr('invalid', 'غير صالح')}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <StudioSearchInput
            size="xs"
            wrapperClassName="w-52"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={tr('Search glyph or Unicode…', 'بحث بالاسم أو Unicode…')}
            aria-label={tr('Search glyph inventory', 'البحث في مخزون الحروف')}
          />

          <label className="sr-only" htmlFor="inventory-status-filter">
            {tr('Filter by status', 'تصفية حسب الحالة')}
          </label>
          <StudioSelect
            id="inventory-status-filter"
            size="xs"
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value as 'all' | GlyphStatus)}
            className="text-[#DCE0E8]"
          >
            {STATUSES.map((st) => (
              <option key={st} value={st}>
                {st === 'all' ? tr('All statuses', 'كل الحالات') : localizeGlyphStatus(st, locale)}
              </option>
            ))}
          </StudioSelect>

          <div
            className="inline-flex items-center p-0.5 h-6 bg-[#111419] border border-white/[0.07] rounded-[6px]"
            role="group"
            aria-label={tr('Inventory layout mode', 'نمط عرض المخزون')}
          >
            <StudioTooltip label={tr('Grid', 'شبكة')} side="bottom">
              <button
                type="button"
                onClick={() => onViewModeChange('grid')}
                aria-label={tr('Grid view', 'عرض الشبكة')}
                aria-pressed={viewMode === 'grid'}
                className={`w-6 h-full rounded-[4px] inline-flex items-center justify-center transition-colors cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-[#232833] text-[#F5F7FA]'
                    : 'text-[#8E95A2] hover:text-[#DCE0E8]'
                }`}
              >
                <SquaresFour weight={viewMode === 'grid' ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
              </button>
            </StudioTooltip>
            <StudioTooltip label={tr('Table', 'جدول')} side="bottom">
              <button
                type="button"
                onClick={() => onViewModeChange('table')}
                aria-label={tr('Table view', 'عرض الجدول')}
                aria-pressed={viewMode === 'table'}
                className={`w-6 h-full rounded-[4px] inline-flex items-center justify-center transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-[#232833] text-[#F5F7FA]'
                    : 'text-[#8E95A2] hover:text-[#DCE0E8]'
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
            className="h-6 inline-flex items-center gap-1.5 px-2.5 text-[11px] font-medium studio-btn-elevated rounded-[5px] cursor-pointer whitespace-nowrap"
          >
            <FolderPlus weight="regular" className="w-3.5 h-3.5 text-[#9AA2B1]" />
            {tr('Batch SVG', 'دفعة SVG')}
          </button>

          {selectedGlyph && (
            <button
              type="button"
              data-testid="inventory-inspector-drawer-toggle"
              aria-expanded={inspectorDrawerOpen}
              aria-label={tr('Toggle glyph inspector drawer', 'تبديل لوحة المفتش')}
              onClick={onToggleInspectorDrawer}
              className="lg:hidden h-6 inline-flex items-center gap-1.5 px-2.5 text-[11px] font-medium studio-btn rounded-[5px] cursor-pointer whitespace-nowrap"
            >
              <SidebarSimple weight="regular" className="w-3.5 h-3.5 text-[#9AA2B1]" />
              <span>{tr('Inspector', 'المفتش')}</span>
            </button>
          )}
        </div>
      </div>

      <div
        className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="tablist"
        aria-label={tr('Glyph categories', 'فئات الحروف')}
      >
        <div className="inline-flex items-center p-0.5 bg-[#111419] border border-white/[0.07] rounded-[6px] gap-0.5">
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
                onClick={() => onCategoryFilterChange(cat)}
                className={`h-[22px] px-2.5 text-[10.5px] rounded-[4px] transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  active
                    ? 'bg-[#232833] text-[#F5F7FA] font-semibold'
                    : 'text-[#9AA2B1] hover:text-[#E5E9F0]'
                }`}
              >
                {cat === 'all' ? tr('All', 'الكل') : localizeGlyphCategory(cat, locale)}{' '}
                <span className="font-mono text-[9.5px] opacity-70">{count}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
