import { useMemo, type DragEvent, type RefObject } from 'react';
import { Stack } from '@phosphor-icons/react';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../../domain/componentResolver';
import type { FontProject, GlyphDefinition } from '../../domain/types';
import {
  VIRTUAL_GRID_COLUMN_CLASS,
  type VirtualGridColumnCount,
} from '../../domain/virtualWindow';
import { useVirtualWindow } from '../../hooks/useVirtualWindow';
import { localizeGlyphForm, localizeGlyphStatus, useUiLocale } from '../../i18n/uiLocale';
import { GlyphOutlineThumb } from '../GlyphOutlineThumb';
import { InventoryStatusIndicator } from './InventoryStatusIndicator';

const INVENTORY_GRID_CARD_ROW_HEIGHT = 162; // 154px card + 8px gap-2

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
  onOpenCardContextMenu: (clientX: number, clientY: number, glyphId: string) => void;
}

export function InventoryGlyphGrid({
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
  onOpenCardContextMenu,
}: InventoryGlyphGridProps) {
  const { locale, tr } = useUiLocale();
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
        {visibleGlyphs.map((glyph) => {
          const isSelected = selectedGlyphId === glyph.id;
          const isDragTarget = dragOverGlyphId === glyph.id;
          const hasResolvedArt = glyphHasResolvedArtwork(glyph, glyphsById);
          const componentCount = glyph.components?.length ?? 0;
          return (
            <button
              key={glyph.id}
              type="button"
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
                if (dragOverGlyphId !== glyph.id) onSetDragOverGlyphId(glyph.id);
              }}
              onDragLeave={() => {
                if (dragOverGlyphId === glyph.id) onSetDragOverGlyphId(null);
              }}
              onDrop={(e: DragEvent<HTMLButtonElement>) => {
                e.preventDefault();
                e.stopPropagation();
                onSetDragOverGlyphId(null);
                onClearBatchDrag();
                const files = e.dataTransfer.files;
                if (!files || files.length === 0) return;
                if (files.length > 1) {
                  onOpenBatchImportModal(Array.from(files));
                } else {
                  onSelectGlyph(glyph.id);
                  onOpenImportModal(glyph.id, files[0]);
                }
              }}
              aria-label={`${glyph.productionName} — ${glyph.transliteration} ${localizeGlyphForm(glyph.form, locale)}, ${localizeGlyphStatus(glyph.status, locale)}`}
              className={`h-[154px] group text-start border rounded-none transition-colors flex flex-col overflow-hidden cursor-pointer ${
                isDragTarget
                  ? 'border-accent-primary bg-accent-surface ring-1 ring-accent-primary'
                  : isSelected
                    ? 'border-accent-primary/75 bg-[#1C222B] ring-1 ring-accent-primary/25'
                    : 'bg-surface-well border-white/[0.06] hover:border-white/[0.15] hover:bg-[#1B2029]'
              }`}
            >
              <div
                className={`px-2.5 py-1 border-b flex items-center justify-between gap-1 shrink-0 ${
                  isSelected
                    ? 'bg-accent-primary/[0.10] border-accent-primary/25'
                    : 'bg-surface-panel/70 border-white/[0.05]'
                }`}
              >
                <span
                  dir="ltr"
                  className={`text-[11px] font-mono truncate ${
                    isSelected ? 'text-accent-soft font-semibold' : 'text-ink-primary'
                  }`}
                >
                  {glyph.productionName}
                </span>
                <span className="text-[10px] text-ink-muted shrink-0">
                  {localizeGlyphForm(glyph.form, locale)}
                </span>
              </div>

              <div className="h-20 flex items-center justify-center relative bg-surface-canvas overflow-hidden shrink-0">
                {hasResolvedArt ? (
                  <>
                    <GlyphOutlineThumb
                      glyph={glyph}
                      fontMetrics={project.metrics}
                      glyphsById={glyphsById}
                      className="w-full h-full px-2 py-1"
                    />
                    <span
                      dir="rtl"
                      aria-hidden="true"
                      className="absolute top-1 right-1.5 font-arabic-specimen text-xs text-ink-muted/50 select-none pointer-events-none"
                    >
                      {glyph.referenceDisplay}
                    </span>
                  </>
                ) : (
                  <>
                    <div
                      className="absolute inset-x-0 bottom-4 border-b border-dashed border-white/[0.08]"
                      aria-hidden="true"
                    />
                    <span
                      dir="rtl"
                      className="font-arabic-specimen text-4xl leading-none select-none text-[#7E8696]"
                    >
                      {glyph.referenceDisplay}
                    </span>
                  </>
                )}
                {componentCount > 0 && (
                  <span
                    dir="ltr"
                    title={tr(
                      `${componentCount} linked component(s)`,
                      `${componentCount} مكونات مرتبطة`,
                    )}
                    className="absolute bottom-1 left-1.5 inline-flex items-center gap-0.5 text-[10px] font-mono text-accent-soft bg-surface-well/90 border border-white/[0.10] px-1.5 py-0.5 rounded-none pointer-events-none"
                  >
                    <Stack weight="fill" className="w-2.5 h-2.5" />
                    <span>{componentCount}</span>
                  </span>
                )}
                {isDragTarget && (
                  <div className="absolute inset-0 bg-accent-surface/95 flex items-center justify-center text-[11px] font-medium text-accent-soft">
                    {tr('Drop SVG here', 'أفلت ملف SVG هنا')}
                  </div>
                )}
              </div>

              <div className="px-2.5 py-1.5 border-t border-white/[0.05] space-y-0.5 flex-1 flex flex-col justify-center">
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <span className="text-ink-primary truncate">
                    {locale === 'ar' ? glyph.arabicName : glyph.transliteration}
                  </span>
                  <span
                    dir="ltr"
                    className="font-mono text-[10px] text-ink-muted shrink-0 tabular-nums"
                  >
                    {glyph.unicode ?? `GSUB:${glyph.openTypeFeature ?? 'sub'}`}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <InventoryStatusIndicator status={glyph.status} locale={locale} />
                  <span dir="ltr" className="text-[10px] font-mono text-ink-muted tabular-nums">
                    {glyph.metrics.advanceWidth}u
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
      {range.paddingBottom > 0 && (
        <div aria-hidden="true" style={{ height: range.paddingBottom }} />
      )}
    </div>
  );
}
