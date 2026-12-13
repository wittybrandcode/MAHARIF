import {
  ArrowsClockwise,
  CheckCircle,
  FileCode,
  Trash,
  Warning,
  WarningCircle,
} from '@phosphor-icons/react';
import type { BatchSvgItem, MatchConfidence } from '../../domain/batchSvgImporter';
import { fontYToSvgY } from '../../domain/fontUnits';
import type { SvgImportAnalysis } from '../../domain/svgImporter';
import type { FontMetrics, GlyphDefinition } from '../../domain/types';
import { localizeGlyphForm, useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';
import { StudioSelect } from '../ui/StudioSelect';

function BatchPreviewThumb({
  analysis,
  fontMetrics,
  advanceWidth,
}: {
  analysis: SvgImportAnalysis;
  fontMetrics: FontMetrics;
  advanceWidth: number;
}) {
  const bounds = analysis.boundsInFontUnits;
  if (!bounds || analysis.normalizedPathData.length === 0) return null;

  const m = fontMetrics;
  const topFontY = Math.max(m.ascender, m.topMarkZoneTop, bounds.maxY) + m.unitsPerEm * 0.14;
  const bottomFontY =
    Math.min(m.descender, m.bottomMarkZoneBottom, bounds.minY) - m.unitsPerEm * 0.12;
  const viewHeight = Math.max(100, topFontY - bottomFontY);

  const contentMinX = Math.min(0, bounds.minX);
  const contentMaxX = Math.max(advanceWidth, bounds.maxX, m.unitsPerEm * 0.45);
  const padX = Math.max(m.unitsPerEm * 0.18, (contentMaxX - contentMinX) * 0.18);
  const viewMinX = contentMinX - padX;
  const viewWidth = Math.max(100, contentMaxX - contentMinX + padX * 2);
  const baselineSvgY = fontYToSvgY(m.baseline, topFontY);

  return (
    <svg
      viewBox={`${viewMinX} 0 ${viewWidth} ${viewHeight}`}
      className="w-full h-full"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <line
        x1={viewMinX}
        y1={baselineSvgY}
        x2={viewMinX + viewWidth}
        y2={baselineSvgY}
        stroke="#2E3440"
        strokeWidth={Math.max(4, m.unitsPerEm * 0.01)}
        strokeDasharray={`${m.unitsPerEm * 0.03} ${m.unitsPerEm * 0.03}`}
      />
      <g transform={`translate(0, ${topFontY}) scale(1, -1)`}>
        <path d={analysis.normalizedPathData.join(' ')} fill="#ECEEF2" fillRule="nonzero" />
      </g>
    </svg>
  );
}

function getMatchKindLabel(kind: MatchConfidence, tr: (en: string, ar: string) => string): string {
  switch (kind) {
    case 'production_name':
      return tr('Matched · Name', 'مطابق · الاسم');
    case 'unicode':
      return tr('Matched · Unicode', 'مطابق · يونيكود');
    case 'arabic_char':
      return tr('Matched · Arabic', 'مطابق · الحرف العربي');
    case 'manual':
      return tr('Assigned · Manual', 'محدد · يدوياً');
    case 'unmatched':
      return tr('Unmatched filename', 'اسم ملف غير مطابق');
  }
}

interface BatchImportTableProps {
  analyzedItems: BatchSvgItem[];
  glyphs: GlyphDefinition[];
  glyphById: Map<string, GlyphDefinition>;
  duplicateGlyphIds: Set<string>;
  fontMetrics: FontMetrics;
  preserveExistingMetrics: boolean;
  onSlotChange: (rowId: string, nextGlyphId: string) => void;
  onRemoveRow: (rowId: string) => void;
}

export function BatchImportTable({
  analyzedItems,
  glyphs,
  glyphById,
  duplicateGlyphIds,
  fontMetrics,
  preserveExistingMetrics,
  onSlotChange,
  onRemoveRow,
}: BatchImportTableProps) {
  const { locale, tr } = useUiLocale();

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-[#1B1E24]">
      {analyzedItems.length === 0 ? (
        <div className="py-12 px-6 text-center space-y-2">
          <FileCode weight="fill" className="w-6 h-6 text-[#6D7482] mx-auto" />
          <div className="text-xs text-[#8E95A2]">
            {tr('No SVG files queued', 'لا توجد ملفات SVG في القائمة')}
          </div>
        </div>
      ) : (
        <table
          className="w-full text-start border-collapse text-xs"
          data-testid="batch-import-table"
        >
          <thead className="sticky top-0 z-10 bg-[#2A2E37] border-b border-[#434853] text-[11px] font-medium text-[#B8BEC9]">
            <tr>
              <th className="py-2 px-4 w-16 text-start">{tr('Preview', 'معاينة')}</th>
              <th className="py-2 px-3 text-start">{tr('Source File', 'الملف المصدر')}</th>
              <th className="py-2 px-3 w-72 text-start">{tr('Target Glyph Slot', 'خانة المحرف المستهدفة')}</th>
              <th className="py-2 px-3 text-start">{tr('Status', 'الحالة')}</th>
              <th className="py-2 px-4 text-end w-14">{tr('Remove', 'إزالة')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#3A3E47]">
            {analyzedItems.map((item) => {
              const targetGlyph = item.targetGlyphId
                ? glyphById.get(item.targetGlyphId) ?? null
                : null;
              const isDuplicate =
                item.targetGlyphId !== null && duplicateGlyphIds.has(item.targetGlyphId);
              const previewAw = targetGlyph
                ? targetGlyph.asset && preserveExistingMetrics
                  ? targetGlyph.metrics.advanceWidth
                  : (item.analysis?.suggestedAdvanceWidth ?? targetGlyph.metrics.advanceWidth)
                : fontMetrics.defaultAdvanceWidth;

              return (
                <tr
                  key={item.id}
                  data-testid={`batch-row-${item.filename}`}
                  className={`${
                    item.status === 'error'
                      ? 'bg-[#522026]/30'
                      : isDuplicate
                        ? 'bg-[#2C2618]/40'
                        : 'hover:bg-[#242830]'
                  }`}
                >
                  <td className="py-2 px-4">
                    <div
                      dir="ltr"
                      className="w-11 h-11 bg-[#16181D] border border-[#434853] rounded-none overflow-hidden flex items-center justify-center"
                    >
                      {item.analysis?.ok && item.analysis.boundsInFontUnits ? (
                        <BatchPreviewThumb
                          analysis={item.analysis}
                          fontMetrics={fontMetrics}
                          advanceWidth={previewAw}
                        />
                      ) : item.status === 'error' ? (
                        <WarningCircle weight="fill" className="w-4 h-4 text-[#FECACA]" />
                      ) : (
                        <FileCode weight="fill" className="w-4 h-4 text-[#6D7482]" />
                      )}
                    </div>
                  </td>

                  <td className="py-2 px-3 max-w-[220px]">
                    <div
                      dir="ltr"
                      className="font-mono text-xs text-[#DCE0E8] truncate text-start"
                      title={item.filename}
                    >
                      {item.filename}
                    </div>
                    <div className="text-[10px] text-[#8E95A2] mt-0.5">
                      {getMatchKindLabel(item.matchKind, tr)}
                    </div>
                  </td>

                  <td className="py-2 px-3">
                    <StudioSelect
                      dir="ltr"
                      size="sm"
                      wrapperClassName="w-full"
                      value={item.targetGlyphId ?? ''}
                      onChange={(e) => onSlotChange(item.id, e.target.value)}
                      aria-label={tr(`Target slot for ${item.filename}`, `الخانة المستهدفة للملف ${item.filename}`)}
                      data-testid="batch-row-slot-select"
                      className={
                        isDuplicate
                          ? '!border-[#6B5A2E] !text-[#E6C47A]'
                          : item.targetGlyphId
                            ? ''
                            : '!border-[#494F5C] !text-[#8E95A2]'
                      }
                    >
                      <option value="">{tr('— Skip / Unmatched —', '— تخطي / غير مطابق —')}</option>
                      {glyphs.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.productionName} · {g.transliteration} ({localizeGlyphForm(g.form, locale)})
                          {g.unicode ? ` · ${g.unicode}` : ''}
                          {g.asset ? tr(' [Has Art]', ' [مرسوم]') : ''}
                        </option>
                      ))}
                    </StudioSelect>
                  </td>

                  <td className="py-2 px-3">
                    <div className="space-y-0.5">
                      {isDuplicate ? (
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#E6C47A]">
                          <Warning weight="fill" className="w-3.5 h-3.5 shrink-0" />
                          {tr('Duplicate target slot', 'خانة مستهدفة مكررة')}
                        </div>
                      ) : item.status === 'new' ? (
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#8CC63F]">
                          <CheckCircle weight="fill" className="w-3.5 h-3.5 shrink-0" />
                          {tr(
                            `New import · ${item.analysis?.pathCount ?? 0} paths`,
                            `استيراد جديد · ${item.analysis?.pathCount ?? 0} مسار`,
                          )}
                        </div>
                      ) : item.status === 'replace' ? (
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#D9F99D]">
                          <ArrowsClockwise weight="fill" className="w-3.5 h-3.5 shrink-0" />
                          {tr(
                            `Replace existing · ${item.analysis?.pathCount ?? 0} paths`,
                            `استبدال الحالي · ${item.analysis?.pathCount ?? 0} مسار`,
                          )}
                        </div>
                      ) : item.status === 'warning' ? (
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#E6C47A]">
                          <Warning weight="fill" className="w-3.5 h-3.5 shrink-0" />
                          {tr(
                            `Needs review (${item.analysis?.warnings.length ?? 0} warning${
                              item.analysis?.warnings.length === 1 ? '' : 's'
                            })`,
                            `يحتاج مراجعة (${item.analysis?.warnings.length ?? 0} تنبيهات)`,
                          )}
                        </div>
                      ) : item.status === 'error' ? (
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#FECACA]">
                          <WarningCircle weight="fill" className="w-3.5 h-3.5 shrink-0" />
                          {tr('Failed — skipped', 'فشل — تم التخطي')}
                        </div>
                      ) : (
                        <div className="text-[11px] text-[#8E95A2]">
                          {tr('Choose a target slot to preview', 'اختر خانة مستهدفة للمعاينة')}
                        </div>
                      )}

                      {item.fileError && (
                        <p className="text-[10px] text-[#FECACA] line-clamp-2">
                          {item.fileError}
                        </p>
                      )}
                      {!item.fileError && item.analysis && item.analysis.errors.length > 0 && (
                        <p className="text-[10px] text-[#FECACA] line-clamp-2">
                          {item.analysis.errors[0]}
                        </p>
                      )}
                      {!item.fileError &&
                        item.analysis?.ok &&
                        item.analysis.warnings.length > 0 && (
                          <p className="text-[10px] text-[#E6C47A] line-clamp-2">
                            {item.analysis.warnings[0]}
                          </p>
                        )}
                    </div>
                  </td>

                  <td className="py-2 px-4 text-end">
                    <StudioTooltip
                      label={tr('Remove from batch', 'إزالة من الدفعة')}
                      side={locale === 'ar' ? 'right' : 'left'}
                    >
                      <button
                        type="button"
                        onClick={() => onRemoveRow(item.id)}
                        aria-label={tr(`Remove ${item.filename} from batch`, `إزالة ${item.filename} من الدفعة`)}
                        className="studio-btn-danger p-1.5 rounded-none transition-colors cursor-pointer"
                      >
                        <Trash weight="fill" className="w-3.5 h-3.5" />
                      </button>
                    </StudioTooltip>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
