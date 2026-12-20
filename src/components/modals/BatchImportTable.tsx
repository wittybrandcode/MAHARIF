import {
  ArrowsClockwise,
  CheckCircle,
  FileCode,
  Trash,
  Warning,
  WarningCircle,
} from '@phosphor-icons/react';
import type { BatchSvgItem, MatchConfidence } from '../../domain/batchSvgImporter';
import type { SvgImportAnalysis } from '../../domain/svgImporter';
import type { FontMetrics, GlyphDefinition } from '../../domain/types';
import { localizeGlyphForm, useUiLocale } from '../../i18n/uiLocale';
import { GlyphVectorPreview } from '../preview/primitives';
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
  if (!analysis.boundsInFontUnits || analysis.normalizedPathData.length === 0) return null;

  return (
    <GlyphVectorPreview
      source={{
        kind: 'paths',
        paths: analysis.normalizedPathData,
        fillRule: analysis.fillRule,
        bounds: analysis.boundsInFontUnits,
        advanceWidth,
      }}
      framing="metric"
      fontMetrics={fontMetrics}
      fillColor="#ECEEF2"
      baselineColor="#2E3440"
      showBaseline
    />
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
    <div className="flex-1 min-h-0 overflow-y-auto bg-surface-panel">
      {analyzedItems.length === 0 ? (
        <div className="py-12 px-6 text-center space-y-2">
          <FileCode weight="fill" className="w-6 h-6 text-[#6D7482] mx-auto" />
          <div className="text-xs text-ink-muted">
            {tr('No SVG files queued', 'لا توجد ملفات SVG في القائمة')}
          </div>
        </div>
      ) : (
        <table
          className="w-full text-start border-collapse text-xs"
          data-testid="batch-import-table"
        >
          <thead className="sticky top-0 z-10 bg-surface-hover border-b border-line-default text-[11px] font-medium text-ink-secondary">
            <tr>
              <th className="py-2 px-4 w-16 text-start">{tr('Preview', 'معاينة')}</th>
              <th className="py-2 px-3 text-start">{tr('Source File', 'الملف المصدر')}</th>
              <th className="py-2 px-3 w-72 text-start">{tr('Target Glyph Slot', 'خانة المحرف المستهدفة')}</th>
              <th className="py-2 px-3 text-start">{tr('Status', 'الحالة')}</th>
              <th className="py-2 px-4 text-end w-14">{tr('Remove', 'إزالة')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-default">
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
                      ? 'bg-status-danger-surface/30'
                      : isDuplicate
                        ? 'bg-status-warn-surface/40'
                        : 'hover:bg-surface-raised'
                  }`}
                >
                  <td className="py-2 px-4">
                    <div
                      dir="ltr"
                      className="w-11 h-11 bg-surface-well border border-line-default rounded-none overflow-hidden flex items-center justify-center"
                    >
                      {item.analysis?.ok && item.analysis.boundsInFontUnits ? (
                        <BatchPreviewThumb
                          analysis={item.analysis}
                          fontMetrics={fontMetrics}
                          advanceWidth={previewAw}
                        />
                      ) : item.status === 'error' ? (
                        <WarningCircle weight="fill" className="w-4 h-4 text-status-danger-soft" />
                      ) : (
                        <FileCode weight="fill" className="w-4 h-4 text-[#6D7482]" />
                      )}
                    </div>
                  </td>

                  <td className="py-2 px-3 max-w-[220px]">
                    <div
                      dir="ltr"
                      className="font-mono text-xs text-ink-primary truncate text-start"
                      title={item.filename}
                    >
                      {item.filename}
                    </div>
                    <div className="text-[10px] text-ink-muted mt-0.5">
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
                          ? '!border-status-warn-border !text-status-warn-soft'
                          : item.targetGlyphId
                            ? ''
                            : '!border-line-strong !text-ink-muted'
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
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-status-warn-soft">
                          <Warning weight="fill" className="w-3.5 h-3.5 shrink-0" />
                          {tr('Duplicate target slot', 'خانة مستهدفة مكررة')}
                        </div>
                      ) : item.status === 'new' ? (
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-accent-primary">
                          <CheckCircle weight="fill" className="w-3.5 h-3.5 shrink-0" />
                          {tr(
                            `New import · ${item.analysis?.pathCount ?? 0} paths`,
                            `استيراد جديد · ${item.analysis?.pathCount ?? 0} مسار`,
                          )}
                        </div>
                      ) : item.status === 'replace' ? (
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-accent-bright">
                          <ArrowsClockwise weight="fill" className="w-3.5 h-3.5 shrink-0" />
                          {tr(
                            `Replace existing · ${item.analysis?.pathCount ?? 0} paths`,
                            `استبدال الحالي · ${item.analysis?.pathCount ?? 0} مسار`,
                          )}
                        </div>
                      ) : item.status === 'warning' ? (
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-status-warn-soft">
                          <Warning weight="fill" className="w-3.5 h-3.5 shrink-0" />
                          {tr(
                            `Needs review (${item.analysis?.warnings.length ?? 0} warning${
                              item.analysis?.warnings.length === 1 ? '' : 's'
                            })`,
                            `يحتاج مراجعة (${item.analysis?.warnings.length ?? 0} تنبيهات)`,
                          )}
                        </div>
                      ) : item.status === 'error' ? (
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-status-danger-soft">
                          <WarningCircle weight="fill" className="w-3.5 h-3.5 shrink-0" />
                          {tr('Failed — skipped', 'فشل — تم التخطي')}
                        </div>
                      ) : (
                        <div className="text-[11px] text-ink-muted">
                          {tr('Choose a target slot to preview', 'اختر خانة مستهدفة للمعاينة')}
                        </div>
                      )}

                      {item.fileError && (
                        <p className="text-[10px] text-status-danger-soft line-clamp-2">
                          {item.fileError}
                        </p>
                      )}
                      {!item.fileError && item.analysis && item.analysis.errors.length > 0 && (
                        <p className="text-[10px] text-status-danger-soft line-clamp-2">
                          {item.analysis.errors[0]}
                        </p>
                      )}
                      {!item.fileError &&
                        item.analysis?.ok &&
                        item.analysis.warnings.length > 0 && (
                          <p className="text-[10px] text-status-warn-soft line-clamp-2">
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
