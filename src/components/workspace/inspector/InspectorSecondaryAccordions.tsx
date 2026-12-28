import { useState } from 'react';
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowsClockwise,
  CaretRight,
  Copy,
  Exclude,
  Feather,
  FlipHorizontal,
  FlipVertical,
  Intersect,
  Sparkle,
  Subtract,
  Trash,
  Unite,
  Warning,
  WaveSine,
} from '@phosphor-icons/react';
import type { GlyphWindingReport } from '../../../domain/pathGeometry';
import type {
  BooleanOperationKind,
  CurveDiagnosticsReport,
} from '../../../domain/proVectorTools';
import type { BoundingBox, GlyphDefinition } from '../../../domain/types';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioTooltip } from '../../StudioTooltip';
import { StudioNumberInput } from '../../ui/StudioNumberInput';
import { STUDIO_TEXTAREA_CLASS } from '../../ui/studioFieldClasses';

interface InspectorSecondaryAccordionsProps {
  glyph: GlyphDefinition;
  transformedBounds: BoundingBox | null;
  confirmRemove: boolean;
  windingReport: GlyphWindingReport | null;
  outlineTopologyStats?: { contourCount: number; nodeCount: number };
  lastUnionSummary?: {
    operation?: BooleanOperationKind;
    beforeContours: number;
    afterContours: number;
    beforeNodes: number;
    afterNodes: number;
    intersectionCount: number;
  } | null;
  onReverseContour: () => void;
  onAutoFixWinding: () => void;
  onUnionContours?: () => void;
  onBooleanOp?: (op: BooleanOperationKind) => void;
  simplifyActive?: boolean;
  onToggleSimplify?: () => void;
  expandStrokeActive?: boolean;
  onToggleExpandStroke?: () => void;
  showCurvatureComb?: boolean;
  onToggleCurvatureComb?: () => void;
  curveDiagnostics?: CurveDiagnosticsReport | null;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>) => void;
  onOpenImportModal: (glyphId: string) => void;
  onRemoveArtwork: (glyphId: string) => void;
  onSetConfirmRemove: (confirm: boolean) => void;
  onGeometryTransform: (
    options:
      | { kind: 'flip_h' }
      | { kind: 'flip_v' }
      | { kind: 'rotate'; angleDeg: number }
      | { kind: 'slant'; angleDeg: number },
  ) => void;
  onDuplicateSelection: () => void;
  showGeometry?: boolean;
  showWinding?: boolean;
  showAsset?: boolean;
}

export function InspectorSecondaryAccordions({
  glyph,
  transformedBounds,
  confirmRemove,
  windingReport,
  outlineTopologyStats,
  lastUnionSummary,
  onReverseContour,
  onAutoFixWinding,
  onUnionContours,
  onBooleanOp,
  simplifyActive = false,
  onToggleSimplify,
  expandStrokeActive = false,
  onToggleExpandStroke,
  showCurvatureComb = false,
  onToggleCurvatureComb,
  curveDiagnostics = null,
  onUpdateGlyph,
  onOpenImportModal,
  onRemoveArtwork,
  onSetConfirmRemove,
  onGeometryTransform,
  onDuplicateSelection,
  showGeometry = true,
  showWinding = true,
  showAsset = true,
}: InspectorSecondaryAccordionsProps) {
  const { locale, tr } = useUiLocale();
  const [rotateDegInput, setRotateDegInput] = useState('15');
  const [slantDegInput, setSlantDegInput] = useState('12');

  return (
    <>
      {showGeometry && glyph.asset && (
        <details
          data-testid="inspector-accordion-geometry"
          className="pt-3 border-t border-line-default group"
        >
          <summary className="flex items-center justify-between gap-2 cursor-pointer select-none list-none text-[11px] font-bold uppercase tracking-wider text-ink-secondary hover:text-white">
            <span className="inline-flex items-center gap-1.5">
              <CaretRight
                weight="fill"
                className={`w-3 h-3 text-accent-primary transition-transform group-open:rotate-90 ${
                  locale === 'ar' ? 'rotate-180' : ''
                }`}
              />
              <span>{tr('Rotate, Slant & Flip', 'تدوير، إمالة وقلب')}</span>
            </span>
          </summary>

          <div className="pt-2.5 space-y-2.5">
            <div
              dir="ltr"
              data-testid="workspace-geometry-strip"
              className="flex items-center justify-between gap-1 p-1 bg-surface-well border border-line-default rounded-none"
            >
              <StudioTooltip label={tr('Flip Horizontal', 'قلب أفقي')} side="top">
                <button
                  type="button"
                  data-testid="workspace-flip-h"
                  onClick={() => onGeometryTransform({ kind: 'flip_h' })}
                  aria-label={tr('Flip Horizontal', 'قلب أفقي')}
                  className="studio-btn flex-1 py-1 flex items-center justify-center rounded-none cursor-pointer"
                >
                  <FlipHorizontal weight="fill" className="w-3.5 h-3.5" />
                </button>
              </StudioTooltip>
              <StudioTooltip label={tr('Flip Vertical', 'قلب عمودي')} side="top">
                <button
                  type="button"
                  data-testid="workspace-flip-v"
                  onClick={() => onGeometryTransform({ kind: 'flip_v' })}
                  aria-label={tr('Flip Vertical', 'قلب عمودي')}
                  className="studio-btn flex-1 py-1 flex items-center justify-center rounded-none cursor-pointer"
                >
                  <FlipVertical weight="fill" className="w-3.5 h-3.5" />
                </button>
              </StudioTooltip>
              <StudioTooltip label={tr('Rotate 90° CCW', 'تدوير 90° عكس الساعة')} side="top">
                <button
                  type="button"
                  data-testid="workspace-rotate-ccw"
                  onClick={() => onGeometryTransform({ kind: 'rotate', angleDeg: 90 })}
                  aria-label={tr('Rotate 90 CCW', 'تدوير 90 عكس الساعة')}
                  className="studio-btn flex-1 py-1 flex items-center justify-center rounded-none cursor-pointer"
                >
                  <ArrowCounterClockwise weight="fill" className="w-3.5 h-3.5" />
                </button>
              </StudioTooltip>
              <StudioTooltip label={tr('Rotate 90° CW', 'تدوير 90° مع الساعة')} side="top">
                <button
                  type="button"
                  data-testid="workspace-rotate-cw"
                  onClick={() => onGeometryTransform({ kind: 'rotate', angleDeg: -90 })}
                  aria-label={tr('Rotate 90 CW', 'تدوير 90 مع الساعة')}
                  className="studio-btn flex-1 py-1 flex items-center justify-center rounded-none cursor-pointer"
                >
                  <ArrowClockwise weight="fill" className="w-3.5 h-3.5" />
                </button>
              </StudioTooltip>
              <StudioTooltip
                label={tr('Duplicate Contour / Selection', 'تكرار المسار أو التحديد')}
                shortcut="Ctrl+D"
                side="top"
              >
                <button
                  type="button"
                  data-testid="workspace-duplicate-contour"
                  onClick={onDuplicateSelection}
                  aria-label={tr('Duplicate Contour', 'تكرار المسار')}
                  className="studio-btn flex-1 py-1 flex items-center justify-center rounded-none hover:text-accent-primary cursor-pointer"
                >
                  <Copy weight="fill" className="w-3.5 h-3.5" />
                </button>
              </StudioTooltip>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-1">
                <StudioNumberInput
                  size="xs"
                  step={1}
                  unit="°"
                  className="flex-1 min-w-0"
                  aria-label={tr('Rotate angle degrees', 'زاوية التدوير بالدرجات')}
                  value={rotateDegInput}
                  onChange={(e) => setRotateDegInput(e.target.value)}
                />
                <button
                  type="button"
                  data-testid="workspace-apply-rotate"
                  onClick={() => {
                    const deg = Number(rotateDegInput);
                    if (Number.isFinite(deg) && deg !== 0) {
                      onGeometryTransform({ kind: 'rotate', angleDeg: deg });
                    }
                  }}
                  className="studio-btn px-2 py-1 text-[10px] font-semibold rounded-none cursor-pointer shrink-0"
                >
                  {tr('Rot°', 'دور')}
                </button>
              </div>
              <div className="flex items-center gap-1">
                <StudioNumberInput
                  size="xs"
                  step={1}
                  unit="°"
                  className="flex-1 min-w-0"
                  aria-label={tr('Slant angle degrees', 'زاوية الإمالة بالدرجات')}
                  value={slantDegInput}
                  onChange={(e) => setSlantDegInput(e.target.value)}
                />
                <button
                  type="button"
                  data-testid="workspace-apply-slant"
                  onClick={() => {
                    const deg = Number(slantDegInput);
                    if (Number.isFinite(deg) && deg !== 0) {
                      onGeometryTransform({ kind: 'slant', angleDeg: deg });
                    }
                  }}
                  className="studio-btn px-2 py-1 text-[10px] font-semibold rounded-none cursor-pointer shrink-0"
                >
                  {tr('Slant°', 'إمالة')}
                </button>
              </div>
            </div>
          </div>
        </details>
      )}

      {showWinding && windingReport && (
        <details
          data-testid="inspector-accordion-winding"
          className="pt-3 border-t border-line-default group"
        >
          <summary className="flex items-center justify-between gap-2 cursor-pointer select-none list-none text-[11px] font-bold uppercase tracking-wider text-ink-secondary hover:text-white">
            <span className="inline-flex items-center gap-1.5">
              <CaretRight
                weight="fill"
                className={`w-3 h-3 text-accent-primary transition-transform group-open:rotate-90 ${
                  locale === 'ar' ? 'rotate-180' : ''
                }`}
              />
              <span
                className={
                  windingReport.hasWindingIssues || windingReport.hasOverlapOrSelfIntersection
                    ? 'text-status-warn-soft'
                    : undefined
                }
              >
                {tr('Winding Check', 'فحص اتجاه المسار')}
              </span>
            </span>
            <span
              dir="ltr"
              className={`font-mono text-[10px] tabular-nums ${
                windingReport.hasWindingIssues || windingReport.hasOverlapOrSelfIntersection
                  ? 'text-status-warn-soft'
                  : 'text-accent-primary'
              }`}
            >
              {windingReport.hasWindingIssues
                ? tr('Fix', 'إصلاح')
                : windingReport.hasOverlapOrSelfIntersection
                  ? `${windingReport.outerCount}/${windingReport.counterCount} · !`
                  : `${windingReport.outerCount}/${windingReport.counterCount} OK`}
            </span>
          </summary>

          <div data-testid="workspace-winding-panel" className="pt-2.5 space-y-2">
            {windingReport.hasWindingIssues && windingReport.issueMessage ? (
              <div className="flex items-start gap-1.5 text-[10px] text-status-warn-soft leading-relaxed">
                <Warning weight="fill" className="w-3.5 h-3.5 text-status-warn-soft shrink-0 mt-0.5" />
                <span>{windingReport.issueMessage}</span>
              </div>
            ) : (
              <div dir="ltr" className="text-[10px] text-accent-primary font-mono">
                CCW / CW OK ({windingReport.outerCount} / {windingReport.counterCount})
              </div>
            )}

            {windingReport.hasOverlapOrSelfIntersection && (
              <div
                data-testid="workspace-overlap-warning"
                className="flex items-start gap-1.5 text-[10px] text-status-warn-soft bg-status-warn-surface border border-status-warn-border rounded-none p-1.5 leading-relaxed"
              >
                <Warning weight="fill" className="w-3.5 h-3.5 text-status-warn-soft shrink-0 mt-0.5" />
                <span>
                  {windingReport.selfIntersectingCount > 0 && windingReport.overlappingContourCount > 0
                    ? tr(
                        `${windingReport.overlappingContourCount} overlapping & ${windingReport.selfIntersectingCount} self-intersecting contours.`,
                        `${windingReport.overlappingContourCount} مسار متداخل و${windingReport.selfIntersectingCount} متقاطع ذاتيًا.`,
                      )
                    : windingReport.selfIntersectingCount > 0
                      ? tr(
                          `${windingReport.selfIntersectingCount} self-intersecting contour(s) may create voids.`,
                          `${windingReport.selfIntersectingCount} مسار متقاطع ذاتيًا قد يسبب فراغات.`,
                        )
                      : tr(
                          `${windingReport.overlappingContourCount} overlapping contours (aligned as outer on export).`,
                          `${windingReport.overlappingContourCount} مسارات متداخلة (تُوحَّد كخارجية عند التصدير).`,
                        )}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="workspace-reverse-contour"
                onClick={onReverseContour}
                className="studio-btn py-1 px-2 text-[11px] font-semibold rounded-none cursor-pointer truncate"
              >
                {tr('Reverse', 'عكس')}
              </button>
              <button
                type="button"
                data-testid="workspace-autofix-winding"
                disabled={!windingReport.hasWindingIssues}
                onClick={onAutoFixWinding}
                className={`py-1 px-2 text-[11px] font-semibold rounded-none border truncate ${
                  windingReport.hasWindingIssues
                    ? 'studio-btn-primary cursor-pointer'
                    : 'studio-btn opacity-40 cursor-not-allowed'
                }`}
              >
                {tr('Auto-Fix', 'إصلاح')}
              </button>
            </div>

            {(onBooleanOp || onUnionContours) && (
              <div className="space-y-2 pt-1.5 border-t border-line-subtle">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-ink-secondary">
                  <span>{tr('Boolean Operations', 'العمليات البولينية')}</span>
                  {outlineTopologyStats && (
                    <span dir="ltr" className="font-mono font-normal text-ink-muted tabular-nums">
                      {outlineTopologyStats.contourCount}c · {outlineTopologyStats.nodeCount}n
                    </span>
                  )}
                </div>

                <div
                  dir="ltr"
                  data-testid="workspace-boolean-ops"
                  className="grid grid-cols-4 gap-1"
                >
                  <StudioTooltip
                    label={tr(
                      'Union — Merge overlapping contours & resolve self-intersections',
                      'دمج — توحيد المسارات المتداخلة وفك التقاطعات',
                    )}
                    shortcut="Shift+U"
                    side="top"
                  >
                    <button
                      type="button"
                      data-testid="workspace-union-contours"
                      disabled={!glyph.asset || (outlineTopologyStats?.contourCount ?? 0) === 0}
                      onClick={() => (onBooleanOp ? onBooleanOp('union') : onUnionContours?.())}
                      aria-label={tr('Union Contours', 'دمج المسارات')}
                      className={`py-1.5 px-1 text-[10px] font-semibold rounded-none flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        windingReport.hasOverlapOrSelfIntersection
                          ? 'studio-btn-primary'
                          : 'studio-btn-elevated'
                      }`}
                    >
                      <Unite weight="fill" className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{tr('Union', 'دمج')}</span>
                    </button>
                  </StudioTooltip>

                  <StudioTooltip
                    label={tr(
                      'Subtract — Cut top contour(s) out of base contour',
                      'طرح — قص المسار العلوي من المسار الأساسي',
                    )}
                    side="top"
                  >
                    <button
                      type="button"
                      data-testid="workspace-boolean-subtract"
                      disabled={!glyph.asset || (outlineTopologyStats?.contourCount ?? 0) < 2}
                      onClick={() => onBooleanOp?.('subtract')}
                      aria-label={tr('Subtract Contours', 'طرح المسارات')}
                      className="studio-btn-elevated py-1.5 px-1 text-[10px] font-semibold rounded-none flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Subtract weight="fill" className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{tr('Subtract', 'طرح')}</span>
                    </button>
                  </StudioTooltip>

                  <StudioTooltip
                    label={tr(
                      'Intersect — Keep only the shared overlapping area',
                      'تقاطع — الإبقاء على منطقة التقاطع المشتركة فقط',
                    )}
                    side="top"
                  >
                    <button
                      type="button"
                      data-testid="workspace-boolean-intersect"
                      disabled={!glyph.asset || (outlineTopologyStats?.contourCount ?? 0) < 2}
                      onClick={() => onBooleanOp?.('intersect')}
                      aria-label={tr('Intersect Contours', 'تقاطع المسارات')}
                      className="studio-btn-elevated py-1.5 px-1 text-[10px] font-semibold rounded-none flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Intersect weight="fill" className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{tr('Intersect', 'تقاطع')}</span>
                    </button>
                  </StudioTooltip>

                  <StudioTooltip
                    label={tr(
                      'Exclude (XOR) — Punch out overlapping regions',
                      'استبعاد (XOR) — تفريغ مناطق التداخل المشتركة',
                    )}
                    side="top"
                  >
                    <button
                      type="button"
                      data-testid="workspace-boolean-exclude"
                      disabled={!glyph.asset || (outlineTopologyStats?.contourCount ?? 0) === 0}
                      onClick={() => onBooleanOp?.('exclude')}
                      aria-label={tr('Exclude Contours', 'استبعاد التداخل')}
                      className="studio-btn-elevated py-1.5 px-1 text-[10px] font-semibold rounded-none flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Exclude weight="fill" className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{tr('Exclude', 'استبعاد')}</span>
                    </button>
                  </StudioTooltip>
                </div>

                {outlineTopologyStats && (
                  <div
                    data-testid="workspace-union-stats"
                    className="flex items-center justify-between gap-2 text-[10px] font-mono text-ink-muted px-0.5"
                  >
                    <span>
                      {tr(
                        `${outlineTopologyStats.contourCount} contours · ${outlineTopologyStats.nodeCount} nodes`,
                        `${outlineTopologyStats.contourCount} مسار · ${outlineTopologyStats.nodeCount} نقطة`,
                      )}
                    </span>
                    {lastUnionSummary && (
                      <span dir="ltr" className="text-accent-primary tabular-nums">
                        {lastUnionSummary.beforeContours}→{lastUnionSummary.afterContours}c ·{' '}
                        {lastUnionSummary.beforeNodes}→{lastUnionSummary.afterNodes}n
                      </span>
                    )}
                  </div>
                )}

                {(onToggleSimplify || onToggleCurvatureComb || onToggleExpandStroke) && (
                  <div className="space-y-1.5 pt-1 border-t border-line-subtle">
                    {(onToggleSimplify || onToggleCurvatureComb) && (
                      <div className="grid grid-cols-2 gap-1.5">
                        {onToggleSimplify && (
                          <button
                            type="button"
                            data-testid="workspace-open-simplify"
                            disabled={!glyph.asset}
                            aria-pressed={simplifyActive}
                            onClick={onToggleSimplify}
                            className={`py-1.5 px-2 text-[10.5px] font-semibold rounded-none inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              simplifyActive ? 'studio-btn-active' : 'studio-btn'
                            }`}
                          >
                            <Sparkle weight="fill" className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{tr('Simplify Path', 'تبسيط المسار')}</span>
                          </button>
                        )}
                        {onToggleCurvatureComb && (
                          <button
                            type="button"
                            data-testid="workspace-inspector-curvature"
                            disabled={!glyph.asset}
                            aria-pressed={showCurvatureComb}
                            onClick={onToggleCurvatureComb}
                            className={`py-1.5 px-2 text-[10.5px] font-semibold rounded-none inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              showCurvatureComb ? 'studio-btn-active' : 'studio-btn'
                            }`}
                          >
                            <WaveSine weight="bold" className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{tr('Curvature', 'الانحناء')}</span>
                          </button>
                        )}
                      </div>
                    )}
                    {onToggleExpandStroke && (
                      <button
                        type="button"
                        data-testid="workspace-inspector-expand-stroke"
                        disabled={!glyph.asset}
                        aria-pressed={expandStrokeActive}
                        onClick={onToggleExpandStroke}
                        className={`w-full py-1.5 px-2 text-[10.5px] font-semibold rounded-none inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          expandStrokeActive ? 'studio-btn-active' : 'studio-btn-elevated'
                        }`}
                      >
                        <Feather
                          weight="fill"
                          className={`w-3.5 h-3.5 shrink-0 ${expandStrokeActive ? 'text-current' : 'text-status-warn'}`}
                        />
                        <span className="truncate">
                          {tr('Expand Stroke (Qalam)', 'تحويل الحد لمسار مغلق')}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {showCurvatureComb && curveDiagnostics && (
                  <div
                    data-testid="workspace-curve-diagnostics-summary"
                    className="flex items-center justify-between gap-2 px-2 py-1 bg-surface-well border border-line-default text-[10px] font-mono tabular-nums"
                  >
                    <span className={curveDiagnostics.kinks.length > 0 ? 'text-status-warn' : 'text-accent-primary'}>
                      {tr(
                        `Kinks: ${curveDiagnostics.kinks.length}`,
                        `انكسارات: ${curveDiagnostics.kinks.length}`,
                      )}
                    </span>
                    <span className={curveDiagnostics.inflections.length > 0 ? 'text-[#F472B6]' : 'text-ink-muted'}>
                      {tr(
                        `Inflections: ${curveDiagnostics.inflections.length}`,
                        `انعطافات: ${curveDiagnostics.inflections.length}`,
                      )}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </details>
      )}

      {showAsset && (
      <details
        data-testid="inspector-accordion-asset"
        open={confirmRemove || undefined}
        className="pt-3 border-t border-line-default group"
      >
        <summary className="flex items-center justify-between gap-2 cursor-pointer select-none list-none text-[11px] font-bold uppercase tracking-wider text-ink-secondary hover:text-white">
          <span className="inline-flex items-center gap-1.5">
            <CaretRight
              weight="fill"
              className={`w-3 h-3 text-accent-primary transition-transform group-open:rotate-90 ${
                locale === 'ar' ? 'rotate-180' : ''
              }`}
            />
            <span>{tr('Notes & Asset Actions', 'الملاحظات وإدارة الملف')}</span>
          </span>
          <span dir={glyph.asset ? 'ltr' : 'auto'} className="text-[10px] font-mono text-ink-muted">
            {glyph.asset
              ? `${Math.round(transformedBounds?.width ?? 0)}×${Math.round(transformedBounds?.height ?? 0)}`
              : (glyph.components?.length ?? 0) > 0
                ? tr(
                    `Composite (${glyph.components!.length})`,
                    `مركب (${glyph.components!.length})`,
                  )
                : tr('Empty', 'فارغ')}
          </span>
        </summary>

        <div className="pt-2.5 space-y-3">
          <div className="space-y-1">
            <label htmlFor="ws-glyph-notes" className="block text-[10px] text-ink-muted">
              {tr('Notes', 'ملاحظات')}
            </label>
            <textarea
              id="ws-glyph-notes"
              data-testid="workspace-glyph-notes"
              rows={2}
              dir="auto"
              value={glyph.notes}
              onChange={(e) => onUpdateGlyph(glyph.id, { notes: e.target.value })}
              placeholder={tr('Glyph notes…', 'ملاحظات الحرف…')}
              className={`${STUDIO_TEXTAREA_CLASS} px-2 py-1.5 text-[11px]`}
            />
          </div>

          {glyph.asset && (
            <>
              <dl className="divide-y divide-surface-hover text-[11px]">
                <div className="py-1.5 flex justify-between gap-2">
                  <dt className="text-ink-muted">{tr('File', 'الملف')}</dt>
                  <dd
                    dir="ltr"
                    className="font-mono text-ink-primary truncate max-w-[165px]"
                    title={glyph.asset.originalFilename}
                  >
                    {glyph.asset.originalFilename}
                  </dd>
                </div>
                <div className="py-1.5 flex justify-between gap-2">
                  <dt className="text-ink-muted">{tr('Size', 'الحجم')}</dt>
                  <dd dir="ltr" className="font-mono text-ink-primary tabular-nums">
                    {Math.round(transformedBounds?.width ?? 0)} ×{' '}
                    {Math.round(transformedBounds?.height ?? 0)} u
                  </dd>
                </div>
                <div className="py-1.5 flex justify-between gap-2">
                  <dt className="text-ink-muted">Y</dt>
                  <dd dir="ltr" className="font-mono text-ink-primary tabular-nums">
                    {Math.round(transformedBounds?.minY ?? 0)} →{' '}
                    {Math.round(transformedBounds?.maxY ?? 0)}
                  </dd>
                </div>
              </dl>

              {glyph.asset.warnings.length > 0 && (
                <div className="bg-status-warn-surface border border-status-warn-border rounded-none p-2.5 space-y-1 text-[11px] text-status-warn-soft">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <Warning weight="fill" className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {tr(
                        `Outline Warnings (${glyph.asset.warnings.length})`,
                        `تحذيرات المسار (${glyph.asset.warnings.length})`,
                      )}
                    </span>
                  </div>
                  <ul className="list-disc ps-4 space-y-0.5 text-[10px]">
                    {glyph.asset.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {confirmRemove ? (
                <div className="bg-[#2C181C] border border-status-danger-border rounded-none p-2.5 space-y-2 text-[11px]">
                  <p className="text-status-danger-soft">
                    {tr('Remove outline from', 'إزالة الرسم من')}{' '}
                    <span dir="ltr" className="font-mono">
                      {glyph.productionName}
                    </span>
                    {tr('?', '؟')}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSetConfirmRemove(false)}
                      className="studio-btn flex-1 py-1 rounded-none cursor-pointer"
                    >
                      {tr('Cancel', 'إلغاء')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveArtwork(glyph.id);
                        onSetConfirmRemove(false);
                      }}
                      className="studio-btn-danger flex-1 py-1 rounded-none cursor-pointer"
                    >
                      {tr('Confirm', 'تأكيد')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <StudioTooltip label={tr('Replace SVG outline', 'استبدال رسم SVG')} side="top">
                    <button
                      type="button"
                      onClick={() => onOpenImportModal(glyph.id)}
                      className="studio-btn-elevated flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] rounded-none cursor-pointer"
                    >
                      <ArrowsClockwise weight="fill" className="w-3 h-3" />
                      {tr('Replace', 'استبدال')}
                    </button>
                  </StudioTooltip>
                  <StudioTooltip label={tr('Remove SVG outline', 'إزالة رسم SVG')} side="top">
                    <button
                      type="button"
                      aria-label={tr('Remove outline', 'إزالة الرسم')}
                      onClick={() => onSetConfirmRemove(true)}
                      className="studio-btn p-1.5 hover:bg-status-danger-surface hover:text-status-danger-soft rounded-none cursor-pointer"
                    >
                      <Trash weight="fill" className="w-3.5 h-3.5" />
                    </button>
                  </StudioTooltip>
                </div>
              )}
            </>
          )}
        </div>
      </details>
      )}
    </>
  );
}
