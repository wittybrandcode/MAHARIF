import { memo, useMemo, type RefObject } from 'react';
import { ArrowsClockwise, PenNib, UploadSimple } from '@phosphor-icons/react';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../../domain/componentResolver';
import type { FontMetrics, FontProject, GlyphDefinition } from '../../domain/types';
import { useVirtualWindow } from '../../hooks/useVirtualWindow';
import { localizeGlyphForm, useUiLocale, type UiLocale } from '../../i18n/uiLocale';
import { GlyphOutlineThumb } from '../GlyphOutlineThumb';
import { StudioTooltip } from '../StudioTooltip';
import { InventoryStatusIndicator } from './InventoryStatusIndicator';

const INVENTORY_TABLE_ROW_HEIGHT = 49;

interface InventoryGlyphTableRowProps {
  glyph: GlyphDefinition;
  fontMetrics: FontMetrics;
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  locale: UiLocale;
  isSelected: boolean;
  replaceSvgLabel: string;
  importSvgLabel: string;
  openWorkspaceLabel: string;
  onSelectGlyph: (glyphId: string) => void;
  onOpenWorkspace: (glyphId: string) => void;
  onOpenImportModal: (glyphId: string, initialFile?: File | null) => void;
  onOpenCardContextMenu: (clientX: number, clientY: number, glyphId: string) => void;
}

const InventoryGlyphTableRow = memo(function InventoryGlyphTableRow({
  glyph,
  fontMetrics,
  glyphsById,
  locale,
  isSelected,
  replaceSvgLabel,
  importSvgLabel,
  openWorkspaceLabel,
  onSelectGlyph,
  onOpenWorkspace,
  onOpenImportModal,
  onOpenCardContextMenu,
}: InventoryGlyphTableRowProps) {
  const hasArt = glyphHasResolvedArtwork(glyph, glyphsById);
  const tooltipSide = locale === 'ar' ? 'right' : 'left';

  return (
    <tr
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
        {hasArt ? (
          <div className="w-8 h-8 bg-surface-canvas border border-white/[0.08] rounded-none overflow-hidden">
            <GlyphOutlineThumb
              glyph={glyph}
              fontMetrics={fontMetrics}
              glyphsById={glyphsById}
              className="w-full h-full"
            />
          </div>
        ) : (
          <span dir="rtl" className="font-arabic-specimen text-lg text-ink-muted">
            {glyph.referenceDisplay}
          </span>
        )}
      </td>
      <td
        dir="ltr"
        className={`py-2 px-3 font-mono text-start ${
          isSelected ? 'text-accent-soft font-semibold' : 'text-ink-primary'
        }`}
      >
        {glyph.productionName}
      </td>
      <td className="py-2 px-3 text-ink-secondary">
        {glyph.transliteration}{' '}
        <span className="text-ink-muted" dir="rtl">
          ({glyph.arabicName})
        </span>
      </td>
      <td className="py-2 px-3 text-ink-secondary">
        {localizeGlyphForm(glyph.form, locale)}
      </td>
      <td dir="ltr" className="py-2 px-3 font-mono text-[11px] text-ink-muted text-start">
        {glyph.unicode
          ? `${glyph.unicode} (cmap)`
          : `GSUB · ${glyph.openTypeFeature ?? 'sub'}`}
      </td>
      <td className="py-2 px-3">
        <InventoryStatusIndicator status={glyph.status} locale={locale} />
      </td>
      <td dir="ltr" className="py-2 px-3 text-end font-mono tabular-nums text-ink-primary">
        {glyph.metrics.advanceWidth}
      </td>
      <td className="py-2 px-3 text-end">
        <div className="inline-flex items-center gap-1">
          <StudioTooltip
            label={glyph.asset ? replaceSvgLabel : importSvgLabel}
            side={tooltipSide}
          >
            <button
              type="button"
              aria-label={
                locale === 'ar'
                  ? `${glyph.asset ? 'استبدال' : 'استيراد'} SVG للحرف ${glyph.productionName}`
                  : `${glyph.asset ? 'Replace' : 'Import'} SVG for ${glyph.productionName}`
              }
              onClick={(e) => {
                e.stopPropagation();
                onSelectGlyph(glyph.id);
                onOpenImportModal(glyph.id);
              }}
              className="p-1.5 studio-btn rounded-none cursor-pointer"
            >
              {glyph.asset ? (
                <ArrowsClockwise weight="regular" className="w-3.5 h-3.5" />
              ) : (
                <UploadSimple weight="regular" className="w-3.5 h-3.5" />
              )}
            </button>
          </StudioTooltip>
          <StudioTooltip label={openWorkspaceLabel} side={tooltipSide}>
            <button
              type="button"
              aria-label={
                locale === 'ar'
                  ? `فتح ${glyph.productionName} في مساحة الرسم`
                  : `Open ${glyph.productionName} in Workspace`
              }
              onClick={(e) => {
                e.stopPropagation();
                onOpenWorkspace(glyph.id);
              }}
              className="p-1.5 studio-btn-elevated text-accent-soft rounded-none cursor-pointer"
            >
              <PenNib weight="fill" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>
        </div>
      </td>
    </tr>
  );
});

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

export const InventoryGlyphTable = memo(function InventoryGlyphTable({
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
  const { locale, tr, t } = useUiLocale();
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

  const replaceSvgLabel = t('workspace.replaceSvg');
  const importSvgLabel = t('workspace.importSvg');
  const openWorkspaceLabel = t('common.openInWorkspace');

  return (
    <div
      data-testid="inventory-glyph-table"
      data-virtualized={range.virtualized ? 'true' : 'false'}
      data-total-count={glyphs.length}
      data-rendered-count={visibleGlyphs.length}
      className="bg-surface-panel border border-white/[0.08] rounded-none overflow-x-auto"
    >
      <table className="w-full text-start border-collapse text-xs">
        <thead className="sticky top-0 z-10">
          <tr className="border-b border-white/[0.07] bg-surface-well text-[10.5px] font-medium text-ink-muted">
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
          {visibleGlyphs.map((glyph) => (
            <InventoryGlyphTableRow
              key={glyph.id}
              glyph={glyph}
              fontMetrics={project.metrics}
              glyphsById={glyphsById}
              locale={locale}
              isSelected={selectedGlyphId === glyph.id}
              replaceSvgLabel={replaceSvgLabel}
              importSvgLabel={importSvgLabel}
              openWorkspaceLabel={openWorkspaceLabel}
              onSelectGlyph={onSelectGlyph}
              onOpenWorkspace={onOpenWorkspace}
              onOpenImportModal={onOpenImportModal}
              onOpenCardContextMenu={onOpenCardContextMenu}
            />
          ))}
          {range.paddingBottom > 0 && (
            <tr aria-hidden="true">
              <td colSpan={8} className="p-0 border-0" style={{ height: range.paddingBottom }} />
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
});
