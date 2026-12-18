import { useMemo, type RefObject } from 'react';
import { ArrowsClockwise, PenNib, UploadSimple } from '@phosphor-icons/react';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../../domain/componentResolver';
import type { FontProject, GlyphDefinition } from '../../domain/types';
import { useVirtualWindow } from '../../hooks/useVirtualWindow';
import { localizeGlyphForm, useUiLocale } from '../../i18n/uiLocale';
import { GlyphOutlineThumb } from '../GlyphOutlineThumb';
import { StudioTooltip } from '../StudioTooltip';
import { InventoryStatusIndicator } from './InventoryStatusIndicator';

const INVENTORY_TABLE_ROW_HEIGHT = 49;

interface InventoryGlyphTableProps {
  project: FontProject;
  glyphs: GlyphDefinition[];
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  filterResetKey?: string;
  selectedGlyphId: string | null;
  onSelectGlyph: (glyphId: string) => void;
  onOpenWorkspace: (glyphId: string) => void;
  onOpenImportModal: (glyphId: string, initialFile?: File | null) => void;
  onOpenCardContextMenu: (clientX: number, clientY: number, glyphId: string) => void;
}

export function InventoryGlyphTable({
  project,
  glyphs,
  scrollContainerRef,
  filterResetKey,
  selectedGlyphId,
  onSelectGlyph,
  onOpenWorkspace,
  onOpenImportModal,
  onOpenCardContextMenu,
}: InventoryGlyphTableProps) {
  const { locale, tr } = useUiLocale();
  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );

  const { range } = useVirtualWindow({
    scrollContainerRef,
    itemCount: glyphs.length,
    rowHeight: INVENTORY_TABLE_ROW_HEIGHT,
    columnMode: 'fixed',
    fixedColumns: 1,
    overscanRows: 6,
    minVirtualizeCount: 60,
    resetKey: filterResetKey,
  });

  const visibleGlyphs = useMemo(
    () => glyphs.slice(range.startIndex, range.endIndex),
    [glyphs, range.endIndex, range.startIndex],
  );

  return (
    <div
      data-testid="inventory-glyph-table"
      data-virtualized={range.virtualized ? 'true' : 'false'}
      data-total-count={glyphs.length}
      data-rendered-count={visibleGlyphs.length}
      className="bg-[#1A1E26] border border-white/[0.08] rounded-[8px] overflow-x-auto"
    >
      <table className="w-full text-start border-collapse text-xs">
        <thead className="sticky top-0 z-10">
          <tr className="border-b border-white/[0.07] bg-[#181C24] text-[10.5px] font-medium text-[#8E95A2]">
            <th className="py-2.5 px-3 text-start">{tr('Ref', 'المرجع')}</th>
            <th className="py-2.5 px-3 text-start">{tr('Production Name', 'الاسم البرمجي')}</th>
            <th className="py-2.5 px-3 text-start">{tr('Arabic / Name', 'العربي / الاسم')}</th>
            <th className="py-2.5 px-3 text-start">{tr('Form', 'الشكل')}</th>
            <th className="py-2.5 px-3 text-start">{tr('Encoding', 'الترميز')}</th>
            <th className="py-2.5 px-3 text-start">{tr('Status', 'الحالة')}</th>
            <th className="py-2.5 px-3 text-end">{tr('Advance', 'العرض')}</th>
            <th className="py-2.5 px-3 text-end">{tr('Action', 'إجراء')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.05]">
          {range.paddingTop > 0 && (
            <tr aria-hidden="true">
              <td colSpan={8} className="p-0 border-0" style={{ height: range.paddingTop }} />
            </tr>
          )}
          {visibleGlyphs.map((glyph) => {
            const isSelected = selectedGlyphId === glyph.id;
            return (
              <tr
                key={glyph.id}
                onClick={() => onSelectGlyph(glyph.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSelectGlyph(glyph.id);
                  onOpenCardContextMenu(e.clientX, e.clientY, glyph.id);
                }}
                className={`h-[49px] cursor-pointer transition-colors ${
                  isSelected ? 'bg-white/[0.05]' : 'hover:bg-white/[0.025]'
                }`}
              >
                <td className="py-2 px-3">
                  {glyphHasResolvedArtwork(glyph, glyphsById) ? (
                    <div className="w-8 h-8 bg-[#0F1115] border border-white/[0.08] rounded-[4px] overflow-hidden">
                      <GlyphOutlineThumb
                        glyph={glyph}
                        fontMetrics={project.metrics}
                        glyphsById={glyphsById}
                        className="w-full h-full"
                      />
                    </div>
                  ) : (
                    <span dir="rtl" className="font-arabic-specimen text-lg text-[#8E95A2]">
                      {glyph.referenceDisplay}
                    </span>
                  )}
                </td>
                <td
                  dir="ltr"
                  className={`py-2 px-3 font-mono text-start ${
                    isSelected ? 'text-[#A8DC63] font-semibold' : 'text-[#E5E9F0]'
                  }`}
                >
                  {glyph.productionName}
                </td>
                <td className="py-2 px-3 text-[#C7CDD8]">
                  {glyph.transliteration}{' '}
                  <span className="text-[#8E95A2]" dir="rtl">
                    ({glyph.arabicName})
                  </span>
                </td>
                <td className="py-2 px-3 text-[#B8BEC9]">
                  {localizeGlyphForm(glyph.form, locale)}
                </td>
                <td dir="ltr" className="py-2 px-3 font-mono text-[11px] text-[#8E95A2] text-start">
                  {glyph.unicode
                    ? `${glyph.unicode} (cmap)`
                    : `GSUB · ${glyph.openTypeFeature ?? 'sub'}`}
                </td>
                <td className="py-2 px-3">
                  <InventoryStatusIndicator status={glyph.status} locale={locale} />
                </td>
                <td dir="ltr" className="py-2 px-3 text-end font-mono tabular-nums text-[#E5E9F0]">
                  {glyph.metrics.advanceWidth}
                </td>
                <td className="py-2 px-3 text-end">
                  <div className="inline-flex items-center gap-1">
                    <StudioTooltip
                      label={glyph.asset ? tr('Replace SVG', 'استبدال SVG') : tr('Import SVG', 'استيراد SVG')}
                      side={locale === 'ar' ? 'right' : 'left'}
                    >
                      <button
                        type="button"
                        aria-label={tr(
                          `${glyph.asset ? 'Replace' : 'Import'} SVG for ${glyph.productionName}`,
                          `${glyph.asset ? 'استبدال' : 'استيراد'} SVG للحرف ${glyph.productionName}`,
                        )}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectGlyph(glyph.id);
                          onOpenImportModal(glyph.id);
                        }}
                        className="p-1.5 studio-btn rounded-[5px] cursor-pointer"
                      >
                        {glyph.asset ? (
                          <ArrowsClockwise weight="regular" className="w-3.5 h-3.5" />
                        ) : (
                          <UploadSimple weight="regular" className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </StudioTooltip>
                    <StudioTooltip
                      label={tr('Open in Workspace', 'فتح في مساحة الرسم')}
                      side={locale === 'ar' ? 'right' : 'left'}
                    >
                      <button
                        type="button"
                        aria-label={tr(
                          `Open ${glyph.productionName} in Workspace`,
                          `فتح ${glyph.productionName} في مساحة الرسم`,
                        )}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenWorkspace(glyph.id);
                        }}
                        className="p-1.5 studio-btn-elevated text-[#A8DC63] rounded-[5px] cursor-pointer"
                      >
                        <PenNib weight="fill" className="w-3.5 h-3.5" />
                      </button>
                    </StudioTooltip>
                  </div>
                </td>
              </tr>
            );
          })}
          {range.paddingBottom > 0 && (
            <tr aria-hidden="true">
              <td colSpan={8} className="p-0 border-0" style={{ height: range.paddingBottom }} />
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
