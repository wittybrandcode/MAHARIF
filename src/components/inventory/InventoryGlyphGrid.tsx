import { useMemo, type DragEvent } from 'react';
import { Stack } from '@phosphor-icons/react';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../../domain/componentResolver';
import type { FontProject, GlyphDefinition } from '../../domain/types';
import { localizeGlyphForm, localizeGlyphStatus, useUiLocale } from '../../i18n/uiLocale';
import { GlyphOutlineThumb } from '../GlyphOutlineThumb';
import { InventoryStatusIndicator } from './InventoryStatusIndicator';

interface InventoryGlyphGridProps {
  project: FontProject;
  glyphs: GlyphDefinition[];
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

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2">
      {glyphs.map((glyph) => {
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
            className={`group text-start bg-[#242830] border rounded-none transition-colors flex flex-col overflow-hidden cursor-pointer ${
              isDragTarget
                ? 'border-[#8CC63F] bg-[#1D2817] ring-1 ring-[#8CC63F]'
                : isSelected
                  ? 'border-[#8CC63F] bg-[#2A2E37]'
                  : 'border-[#434853] hover:border-[#6A7180]'
            }`}
          >
            <div
              className={`px-2 py-1 border-b flex items-center justify-between gap-1 ${
                isSelected ? 'bg-[#1D2817] border-[#4A6B29]' : 'bg-[#2A2E37] border-[#3A3E47]'
              }`}
            >
              <span
                dir="ltr"
                className={`text-[11px] font-mono truncate ${
                  isSelected ? 'text-[#8CC63F] font-semibold' : 'text-[#DCE0E8]'
                }`}
              >
                {glyph.productionName}
              </span>
              <span className="text-[10px] text-[#8E95A2] shrink-0">
                {localizeGlyphForm(glyph.form, locale)}
              </span>
            </div>

            <div className="h-20 flex items-center justify-center relative bg-[#16181D] overflow-hidden">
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
                    className="absolute top-1 right-1.5 font-arabic-specimen text-xs text-[#8E95A2]/60 select-none pointer-events-none"
                  >
                    {glyph.referenceDisplay}
                  </span>
                </>
              ) : (
                <>
                  <div
                    className="absolute inset-x-0 bottom-4 border-b border-dashed border-[#3A3E47]"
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
                  className="absolute bottom-1 left-1.5 inline-flex items-center gap-0.5 text-[10px] font-mono text-[#8CC63F] bg-[#1D2817] border border-[#4A6B29] px-1 py-0.5 rounded-none pointer-events-none"
                >
                  <Stack weight="fill" className="w-2.5 h-2.5" />
                  <span>{componentCount}</span>
                </span>
              )}
              {isDragTarget && (
                <div className="absolute inset-0 bg-[#1D2817]/95 flex items-center justify-center text-[11px] font-medium text-[#8CC63F]">
                  {tr('Drop SVG here', 'أفلت ملف SVG هنا')}
                </div>
              )}
            </div>

            <div className="px-2 py-1.5 border-t border-[#3A3E47] space-y-0.5">
              <div className="flex items-center justify-between gap-1 text-[11px]">
                <span className="text-[#DCE0E8] truncate">
                  {locale === 'ar' ? glyph.arabicName : glyph.transliteration}
                </span>
                <span
                  dir="ltr"
                  className="font-mono text-[10px] text-[#8E95A2] shrink-0 tabular-nums"
                >
                  {glyph.unicode ?? `GSUB:${glyph.openTypeFeature ?? 'sub'}`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-1">
                <InventoryStatusIndicator status={glyph.status} locale={locale} />
                <span dir="ltr" className="text-[10px] font-mono text-[#8E95A2] tabular-nums">
                  {glyph.metrics.advanceWidth}u
                </span>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
