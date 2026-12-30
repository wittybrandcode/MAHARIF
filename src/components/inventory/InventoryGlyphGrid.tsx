import { memo, useMemo, type DragEvent, type RefObject } from 'react';
import { Stack } from '@phosphor-icons/react';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../../domain/componentResolver';
import { classifyDroppedFiles } from '../../domain/importDropClassifier';
import {
  classifyInventoryCellVisualTier,
  type InventoryCellVisualTier,
} from '../../domain/libraryPresentationModel';
import type { FontMetrics, FontProject, GlyphDefinition } from '../../domain/types';
import {
  VIRTUAL_GRID_COLUMN_CLASS,
  type VirtualGridColumnCount,
} from '../../domain/virtualWindow';
import { useVirtualWindow } from '../../hooks/useVirtualWindow';
import { localizeGlyphForm, localizeGlyphStatus, useUiLocale, type UiLocale } from '../../i18n/uiLocale';
import { GlyphOutlineThumb } from '../GlyphOutlineThumb';
import { InventoryStatusIndicator } from './InventoryStatusIndicator';

const INVENTORY_GRID_CARD_ROW_HEIGHT = 162; // 154px card + 8px gap-2

const TIER_TOP_EDGE_CLASS: Record<InventoryCellVisualTier, string> = {
  ready: 'bg-accent-primary',
  composite: 'bg-sky-400/90',
  drawn: 'bg-ink-secondary/45',
  review: 'bg-status-warn',
  invalid: 'bg-status-danger',
  empty: 'bg-transparent',
};

const TIER_CARD_SURFACE_CLASS: Record<InventoryCellVisualTier, string> = {
  ready: 'bg-surface-panel border-accent-primary/25 hover:border-accent-primary/50',
  composite: 'bg-surface-panel border-sky-400/25 hover:border-sky-400/50',
  drawn: 'bg-surface-panel/90 border-white/[0.11] hover:border-white/[0.22]',
  review: 'bg-surface-panel border-status-warn/30 hover:border-status-warn/55',
  invalid: 'bg-surface-panel border-status-danger/35 hover:border-status-danger/60',
  empty: 'bg-surface-well/75 border-white/[0.06] hover:border-white/[0.14] hover:bg-surface-well',
};

interface InventoryGlyphCardProps {
  glyph: GlyphDefinition;
  fontMetrics: FontMetrics;
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  locale: UiLocale;
  isSelected: boolean;
  isDragTarget: boolean;
  onSetDragOverGlyphId: (id: string | null) => void;
  onClearBatchDrag: () => void;
  onSelectGlyph: (glyphId: string) => void;
  onOpenWorkspace: (glyphId: string) => void;
  onOpenImportModal: (glyphId: string, initialFile?: File | null) => void;
  onOpenBatchImportModal: (initialFiles?: File[]) => void;
  onOpenFontImport?: (initialFile?: File | null) => void;
  onOpenCardContextMenu: (clientX: number, clientY: number, glyphId: string) => void;
}

const InventoryGlyphCard = memo(function InventoryGlyphCard({
  glyph,
  fontMetrics,
  glyphsById,
  locale,
  isSelected,
  isDragTarget,
  onSetDragOverGlyphId,
  onClearBatchDrag,
  onSelectGlyph,
  onOpenWorkspace,
  onOpenImportModal,
  onOpenBatchImportModal,
  onOpenFontImport,
  onOpenCardContextMenu,
}: InventoryGlyphCardProps) {
  const hasResolvedArt = glyphHasResolvedArtwork(glyph, glyphsById);
  const componentCount = glyph.components?.length ?? 0;
  const visualTier = classifyInventoryCellVisualTier(glyph, hasResolvedArt);
  const isCompositeCell = visualTier === 'composite';

  return (
    <button
      type="button"
      data-cell-tier={visualTier}
      onClick={() => onSelectGlyph(glyph.id)}
      onDoubleClick={() => onOpenWorkspace(glyph.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onSelectGlyph(glyph.id);
        onOpenCardContextMenu(e.clientX, e.clientY, glyph.id);
      }}
      onDragOver={(e: DragEvent<HTMLButtonElement>) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        if (!isDragTarget) onSetDragOverGlyphId(glyph.id);
      }}
      onDragLeave={() => {
        if (isDragTarget) onSetDragOverGlyphId(null);
      }}
      onDrop={(e: DragEvent<HTMLButtonElement>) => {
        e.preventDefault();
        e.stopPropagation();
        onSetDragOverGlyphId(null);
        onClearBatchDrag();
        const files = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
        if (files.length === 0) return;
        const action = classifyDroppedFiles(files, 'inventory_slot');
        if (action.kind === 'font_binary' && onOpenFontImport) {
          onOpenFontImport(action.fontFile);
          return;
        }
        if (action.kind === 'batch_svg') {
          onOpenBatchImportModal(action.svgFiles);
          return;
        }
        if (action.kind === 'single_svg') {
          onSelectGlyph(glyph.id);
          onOpenImportModal(glyph.id, action.svgFile);
          return;
        }
        if (action.kind === 'unsupported') {
          onSelectGlyph(glyph.id);
          onOpenImportModal(glyph.id, action.firstFile);
        }
      }}
      aria-label={`${glyph.productionName} — ${glyph.transliteration} ${localizeGlyphForm(glyph.form, locale)}, ${localizeGlyphStatus(glyph.status, locale)}`}
      className={`h-[154px] group text-start border rounded-none transition-colors flex flex-col overflow-hidden cursor-pointer ${
        isDragTarget
          ? 'border-accent-primary bg-accent-surface ring-1 ring-accent-primary'
          : isSelected
            ? 'border-accent-primary/80 bg-surface-elevated ring-1 ring-accent-primary/25'
            : TIER_CARD_SURFACE_CLASS[visualTier]
      }`}
    >
      {/* 2px Semantic Top Edge Indicator for <1s visual scanning */}
      <div
        aria-hidden="true"
        className={`h-[2px] w-full shrink-0 ${TIER_TOP_EDGE_CLASS[visualTier]}`}
      />

      <div
        className={`px-2.5 py-1 border-b flex items-center justify-between gap-1 shrink-0 ${
          isSelected
            ? 'bg-accent-primary/[0.10] border-accent-primary/25'
            : visualTier === 'empty'
              ? 'bg-surface-well border-white/[0.04]'
              : 'bg-surface-panel border-white/[0.06]'
        }`}
      >
        <span
          dir="ltr"
          className={`text-[11px] font-mono truncate ${
            isSelected
              ? 'text-accent-soft font-semibold'
              : visualTier === 'empty'
                ? 'text-ink-secondary'
                : 'text-ink-bright font-medium'
          }`}
        >
          {glyph.productionName}
        </span>
        <span className="text-[10px] text-ink-muted shrink-0">
          {localizeGlyphForm(glyph.form, locale)}
        </span>
      </div>

      <div
        className={`h-[78px] flex items-center justify-center relative overflow-hidden shrink-0 ${
          hasResolvedArt ? 'bg-surface-canvas' : 'bg-surface-base/90'
        }`}
      >
        {hasResolvedArt ? (
          <>
            <GlyphOutlineThumb
              glyph={glyph}
              fontMetrics={fontMetrics}
              glyphsById={glyphsById}
              className="w-full h-full px-2 py-1"
            />
            <span
              dir="rtl"
              aria-hidden="true"
              className="absolute top-1 end-1.5 font-arabic-specimen text-[11px] text-ink-muted/45 select-none pointer-events-none"
            >
              {glyph.referenceDisplay}
            </span>
          </>
        ) : (
          <>
            <div
              className="absolute inset-x-0 bottom-4 border-b border-dashed border-white/[0.07]"
              aria-hidden="true"
            />
            <span
              dir="rtl"
              className="font-arabic-specimen text-4xl leading-none select-none text-ink-muted/40 group-hover:text-ink-muted/65 transition-colors"
            >
              {glyph.referenceDisplay}
            </span>
          </>
        )}

        {componentCount > 0 && (
          <span
            dir="ltr"
            title={
              locale === 'ar'
                ? `${componentCount} مكونات مرتبطة`
                : `${componentCount} linked component(s)`
            }
            className={`absolute bottom-1 start-1.5 inline-flex items-center gap-0.5 text-[9.5px] font-mono border px-1.5 py-0.5 rounded-none pointer-events-none ${
              isCompositeCell
                ? 'text-sky-300 bg-sky-500/[0.12] border-sky-400/35'
                : 'text-accent-soft bg-surface-well/90 border-white/[0.10]'
            }`}
          >
            <Stack weight="fill" className="w-2.5 h-2.5" />
            <span>{componentCount}</span>
          </span>
        )}

        {isDragTarget && (
          <div className="absolute inset-0 bg-accent-surface/95 flex items-center justify-center text-[11px] font-medium text-accent-soft px-2 text-center">
            {locale === 'ar' ? 'أفلت SVG أو خط OTF/TTF' : 'Drop SVG or OTF/TTF'}
          </div>
        )}
      </div>

      <div className="px-2.5 py-1.5 border-t border-white/[0.05] space-y-0.5 flex-1 flex flex-col justify-center">
        <div className="flex items-center justify-between gap-1 text-[11px]">
          <span
            className={`truncate ${
              visualTier === 'empty' ? 'text-ink-secondary' : 'text-ink-primary'
            }`}
          >
            {locale === 'ar' ? glyph.arabicName : glyph.transliteration}
          </span>
          <span
            dir="ltr"
            className="font-mono text-[9.5px] text-ink-subtle shrink-0 tabular-nums"
          >
            {glyph.unicode ?? `GSUB:${glyph.openTypeFeature ?? 'sub'}`}
          </span>
        </div>
        <div className="flex items-center justify-between gap-1">
          <InventoryStatusIndicator
            status={glyph.status}
            locale={locale}
            isComposite={isCompositeCell}
          />
          <span dir="ltr" className="text-[10px] font-mono text-ink-muted tabular-nums">
            {glyph.metrics.advanceWidth}u
          </span>
        </div>
      </div>
    </button>
  );
});

interface InventoryGlyphGridProps {
  project: FontProject;
  glyphs: GlyphDefinition[];
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  filterResetKey?: string;
  selectedGlyphId: string | null;
  dragOverGlyphId: string | null;
  onSetDragOverGlyphId: (id: string | null) => void;
  onClearBatchDrag: () => void;
  onSelectGlyph: (glyphId: string) => void;
  onOpenWorkspace: (glyphId: string) => void;
  onOpenImportModal: (glyphId: string, initialFile?: File | null) => void;
  onOpenBatchImportModal: (initialFiles?: File[]) => void;
  onOpenFontImport?: (initialFile?: File | null) => void;
  onOpenCardContextMenu: (clientX: number, clientY: number, glyphId: string) => void;
}

export const InventoryGlyphGrid = memo(function InventoryGlyphGrid({
  project,
  glyphs,
  scrollContainerRef,
  filterResetKey,
  selectedGlyphId,
  dragOverGlyphId,
  onSetDragOverGlyphId,
  onClearBatchDrag,
  onSelectGlyph,
  onOpenWorkspace,
  onOpenImportModal,
  onOpenBatchImportModal,
  onOpenFontImport,
  onOpenCardContextMenu,
}: InventoryGlyphGridProps) {
  const { locale } = useUiLocale();
  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );

  const { range, columnCount } = useVirtualWindow({
    scrollContainerRef,
    itemCount: glyphs.length,
    rowHeight: INVENTORY_GRID_CARD_ROW_HEIGHT,
    columnMode: 'responsive-grid',
    overscanRows: 3,
    minVirtualizeCount: 48,
    resetKey: filterResetKey,
  });

  const visibleGlyphs = useMemo(
    () => glyphs.slice(range.startIndex, range.endIndex),
    [glyphs, range.endIndex, range.startIndex],
  );

  const gridColsClass =
    VIRTUAL_GRID_COLUMN_CLASS[columnCount as VirtualGridColumnCount] ?? 'grid-cols-4';

  return (
    <div
      data-testid="inventory-glyph-grid"
      data-virtualized={range.virtualized ? 'true' : 'false'}
      data-total-count={glyphs.length}
      data-rendered-count={visibleGlyphs.length}
    >
      {range.paddingTop > 0 && (
        <div aria-hidden="true" style={{ height: range.paddingTop }} />
      )}
      <div className={`grid ${gridColsClass} gap-2`}>
        {visibleGlyphs.map((glyph) => (
          <InventoryGlyphCard
            key={glyph.id}
            glyph={glyph}
            fontMetrics={project.metrics}
            glyphsById={glyphsById}
            locale={locale}
            isSelected={selectedGlyphId === glyph.id}
            isDragTarget={dragOverGlyphId === glyph.id}
            onSetDragOverGlyphId={onSetDragOverGlyphId}
            onClearBatchDrag={onClearBatchDrag}
            onSelectGlyph={onSelectGlyph}
            onOpenWorkspace={onOpenWorkspace}
            onOpenImportModal={onOpenImportModal}
            onOpenBatchImportModal={onOpenBatchImportModal}
            onOpenFontImport={onOpenFontImport}
            onOpenCardContextMenu={onOpenCardContextMenu}
          />
        ))}
      </div>
      {range.paddingBottom > 0 && (
        <div aria-hidden="true" style={{ height: range.paddingBottom }} />
      )}
    </div>
  );
});
