import { useMemo } from 'react';
import { ArrowsClockwise, PenNib, UploadSimple } from '@phosphor-icons/react';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../../domain/componentResolver';
import type { FontProject, GlyphDefinition } from '../../domain/types';
import { localizeGlyphForm, useUiLocale } from '../../i18n/uiLocale';
import { GlyphOutlineThumb } from '../GlyphOutlineThumb';
import { StudioTooltip } from '../StudioTooltip';
import { InventoryStatusIndicator } from './InventoryStatusIndicator';

interface InventoryGlyphTableProps {
  project: FontProject;
  glyphs: GlyphDefinition[];
  selectedGlyphId: string | null;
  onSelectGlyph: (glyphId: string) => void;
  onOpenWorkspace: (glyphId: string) => void;
  onOpenImportModal: (glyphId: string, initialFile?: File | null) => void;
  onOpenCardContextMenu: (clientX: number, clientY: number, glyphId: string) => void;
}

export function InventoryGlyphTable({
  project,
  glyphs,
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

  return (
    <div className="bg-[#22252A] border border-[#434853] rounded-none overflow-x-auto">
      <table className="w-full text-start border-collapse text-xs">
        <thead>
          <tr className="border-b border-[#434853] bg-[#2A2E37] text-[11px] font-medium text-[#8E95A2]">
            <th className="py-2 px-3 text-start">{tr('Ref', 'المرجع')}</th>
            <th className="py-2 px-3 text-start">{tr('Production Name', 'الاسم البرمجي')}</th>
            <th className="py-2 px-3 text-start">{tr('Arabic / Name', 'العربي / الاسم')}</th>
            <th className="py-2 px-3 text-start">{tr('Form', 'الشكل')}</th>
            <th className="py-2 px-3 text-start">{tr('Encoding', 'الترميز')}</th>
            <th className="py-2 px-3 text-start">{tr('Status', 'الحالة')}</th>
            <th className="py-2 px-3 text-end">{tr('Advance', 'العرض')}</th>
            <th className="py-2 px-3 text-end">{tr('Action', 'إجراء')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#343943]">
          {glyphs.map((glyph) => {
            const isSelected = selectedGlyphId === glyph.id;
            return (
              <tr
                key={glyph.id}
                onClick={() => onSelectGlyph(glyph.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onSelectGlyph(glyph.id);
                  onOpenCardContextMenu(e.clientX, e.clientY, glyph.id);
                }}
                className={`cursor-pointer transition-colors ${
                  isSelected ? 'bg-[#2A2E37]' : 'hover:bg-[#262A32]'
                }`}
              >
                <td className="py-2 px-3">
                  {glyphHasResolvedArtwork(glyph, glyphsById) ? (
                    <div className="w-8 h-8 bg-[#16181D] border border-[#3A3E47] rounded-none overflow-hidden">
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
                    isSelected ? 'text-[#8CC63F] font-semibold' : 'text-[#DCE0E8]'
                  }`}
                >
                  {glyph.productionName}
                </td>
                <td className="py-2 px-3 text-[#B8BEC9]">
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
                <td dir="ltr" className="py-2 px-3 text-end font-mono tabular-nums text-[#DCE0E8]">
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
                        className="p-1.5 studio-btn rounded-none cursor-pointer"
                      >
                        {glyph.asset ? (
                          <ArrowsClockwise weight="fill" className="w-3.5 h-3.5" />
                        ) : (
                          <UploadSimple weight="fill" className="w-3.5 h-3.5" />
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
                        className="p-1.5 studio-btn-primary rounded-none cursor-pointer"
                      >
                        <PenNib weight="fill" className="w-3.5 h-3.5" />
                      </button>
                    </StudioTooltip>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
