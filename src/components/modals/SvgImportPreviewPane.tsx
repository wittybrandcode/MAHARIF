import { CheckCircle } from '@phosphor-icons/react';
import { fontYToSvgY } from '../../domain/fontUnits';
import { getMarkZonePlacement, type SvgImportAnalysis } from '../../domain/svgImporter';
import type { FontMetrics, GlyphDefinition } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { ResolvedPathsLayer } from '../preview/primitives';
import { StudioCheckbox } from '../ui/StudioCheckbox';

interface SvgImportPreviewPaneProps {
  analysis: SvgImportAnalysis;
  targetGlyph: GlyphDefinition;
  fontMetrics: FontMetrics;
  isReplacing: boolean;
  autoFitToMetrics: boolean;
  preserveExistingMetrics: boolean;
  convertEvenOddToNonZero: boolean;
  expandStrokes: boolean;
  simplifyRedundantNodes: boolean;
  onSetAutoFitToMetrics: (val: boolean) => void;
  onSetPreserveExistingMetrics: (val: boolean) => void;
  onSetConvertEvenOddToNonZero: (val: boolean) => void;
  onSetExpandStrokes: (val: boolean) => void;
  onSetSimplifyRedundantNodes: (val: boolean) => void;
}

export function SvgImportPreviewPane({
  analysis,
  targetGlyph,
  fontMetrics: m,
  isReplacing,
  autoFitToMetrics,
  preserveExistingMetrics,
  convertEvenOddToNonZero,
  expandStrokes,
  simplifyRedundantNodes,
  onSetAutoFitToMetrics,
  onSetPreserveExistingMetrics,
  onSetConvertEvenOddToNonZero,
  onSetExpandStrokes,
  onSetSimplifyRedundantNodes,
}: SvgImportPreviewPaneProps) {
  const { tr } = useUiLocale();
  const previewBounds = analysis.boundsInFontUnits;
  if (!analysis.ok || !previewBounds) return null;

  const topFontY =
    Math.max(m.ascender, m.topMarkZoneTop, previewBounds.maxY) +
    Math.round(m.unitsPerEm * 0.18);
  const bottomFontY =
    Math.min(m.descender, m.bottomMarkZoneBottom, previewBounds.minY) -
    Math.round(m.unitsPerEm * 0.16);
  const viewHeight = Math.max(200, topFontY - bottomFontY);
  const previewAw =
    isReplacing && preserveExistingMetrics
      ? targetGlyph.metrics.advanceWidth
      : (analysis.suggestedAdvanceWidth ?? targetGlyph.metrics.advanceWidth);
  const minX = Math.min(0, previewBounds.minX);
  const maxX = Math.max(previewAw, previewBounds.maxX, Math.round(m.unitsPerEm * 0.5));
  const padX = Math.round(m.unitsPerEm * 0.25);
  const viewMinX = minX - padX;
  const viewWidth = Math.max(200, maxX - minX + padX * 2);
  const yOf = (fontY: number) => fontYToSvgY(fontY, topFontY);

  return (
    <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
      <div className="md:col-span-3 bg-surface-well border border-line-default rounded-none p-3 flex flex-col">
        <div className="flex items-center justify-between text-[11px] text-ink-muted mb-2">
          <span>
            {tr(
              `Normalized Font-Unit Preview (${m.unitsPerEm} UPM)`,
              `معاينة بعد المعايرة (${m.unitsPerEm} UPM)`,
            )}
          </span>
          <span dir="ltr" className="font-mono tabular-nums text-ink-primary">
            {Math.round(previewBounds.width)} × {Math.round(previewBounds.height)} u
          </span>
        </div>
        <div dir="ltr" className="h-[250px] w-full flex items-center justify-center">
          <svg
            data-testid="svg-import-preview-canvas"
            viewBox={`${viewMinX} 0 ${viewWidth} ${viewHeight}`}
            className="w-full h-full select-none"
            preserveAspectRatio="xMidYMid meet"
          >
            <rect
              x={viewMinX}
              y={yOf(m.topMarkZoneTop)}
              width={viewWidth}
              height={Math.max(0, yOf(m.topMarkZoneBottom) - yOf(m.topMarkZoneTop))}
              fill="rgba(140, 198, 63, 0.05)"
            />
            <rect
              x={viewMinX}
              y={yOf(m.bottomMarkZoneTop)}
              width={viewWidth}
              height={Math.max(0, yOf(m.bottomMarkZoneBottom) - yOf(m.bottomMarkZoneTop))}
              fill="rgba(140, 198, 63, 0.05)"
            />

            {previewAw > 0 && (
              <rect
                x={0}
                y={yOf(m.ascender)}
                width={previewAw}
                height={m.ascender - m.descender}
                fill="rgba(140, 198, 63, 0.04)"
                stroke="#8CC63F"
                strokeWidth={m.unitsPerEm * 0.003}
                strokeOpacity={0.45}
              />
            )}

            <line
              x1={viewMinX}
              y1={yOf(m.ascender)}
              x2={viewMinX + viewWidth}
              y2={yOf(m.ascender)}
              stroke="#6D7482"
              strokeWidth={m.unitsPerEm * 0.002}
              strokeOpacity={0.55}
            />
            <text
              x={viewMinX + m.unitsPerEm * 0.02}
              y={yOf(m.ascender) - m.unitsPerEm * 0.015}
              fill="#8E95A2"
              fontSize={m.unitsPerEm * 0.032}
              fontFamily="JetBrains Mono, monospace"
              opacity={0.9}
            >
              Asc {m.ascender}
            </text>
            <line
              x1={viewMinX}
              y1={yOf(m.arabicBodyHeight)}
              x2={viewMinX + viewWidth}
              y2={yOf(m.arabicBodyHeight)}
              stroke="#8CC63F"
              strokeWidth={m.unitsPerEm * 0.002}
              strokeDasharray={`${m.unitsPerEm * 0.015} ${m.unitsPerEm * 0.015}`}
              strokeOpacity={0.6}
            />
            <text
              x={viewMinX + m.unitsPerEm * 0.02}
              y={yOf(m.arabicBodyHeight) - m.unitsPerEm * 0.015}
              fill="#8CC63F"
              fontSize={m.unitsPerEm * 0.032}
              fontFamily="JetBrains Mono, monospace"
              opacity={0.9}
            >
              Body {m.arabicBodyHeight}
            </text>
            <line
              x1={viewMinX}
              y1={yOf(m.baseline)}
              x2={viewMinX + viewWidth}
              y2={yOf(m.baseline)}
              stroke="#DCE0E8"
              strokeWidth={m.unitsPerEm * 0.003}
              strokeOpacity={0.85}
            />
            <text
              x={viewMinX + m.unitsPerEm * 0.02}
              y={yOf(m.baseline) - m.unitsPerEm * 0.015}
              fill="#DCE0E8"
              fontSize={m.unitsPerEm * 0.032}
              fontFamily="JetBrains Mono, monospace"
              opacity={0.95}
            >
              Base 0
            </text>
            <line
              x1={viewMinX}
              y1={yOf(m.descender)}
              x2={viewMinX + viewWidth}
              y2={yOf(m.descender)}
              stroke="#6D7482"
              strokeWidth={m.unitsPerEm * 0.002}
              strokeOpacity={0.55}
            />
            <text
              x={viewMinX + m.unitsPerEm * 0.02}
              y={yOf(m.descender) - m.unitsPerEm * 0.015}
              fill="#8E95A2"
              fontSize={m.unitsPerEm * 0.032}
              fontFamily="JetBrains Mono, monospace"
              opacity={0.9}
            >
              Desc {m.descender}
            </text>

            <ResolvedPathsLayer
              paths={analysis.normalizedPathData}
              fillRule={analysis.fillRule}
              transform={`translate(0, ${topFontY}) scale(1, -1)`}
              fill="#F3F5F8"
            />
          </svg>
        </div>
      </div>

      <div className="md:col-span-2 flex flex-col justify-between space-y-4 text-xs">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-accent-primary font-medium">
              <CheckCircle weight="fill" className="w-3.5 h-3.5" />
              <span>{tr('Ready for Baseline', 'جاهز على خط الأساس')}</span>
            </div>
            <span dir="ltr" className="text-[10.5px] font-mono tabular-nums text-ink-muted">
              {m.unitsPerEm} UPM
            </span>
          </div>

          <dl className="bg-surface-raised border border-line-default rounded-none divide-y divide-line-default text-[11px]">
            <div className="px-3 py-2 flex justify-between">
              <dt className="text-ink-muted">{tr('Paths / Nodes', 'المسارات / النقاط')}</dt>
              <dd
                dir="ltr"
                data-testid="svg-import-nodes-value"
                className="font-mono tabular-nums text-ink-primary"
              >
                {analysis.pathCount}c ·{' '}
                {analysis.nodesReduced > 0 ? (
                  <span className="text-accent-primary">
                    {analysis.nodeCount + analysis.nodesReduced} → {analysis.nodeCount}n
                  </span>
                ) : (
                  <span>{analysis.nodeCount}n</span>
                )}
              </dd>
            </div>
            <div className="px-3 py-2 flex justify-between gap-2">
              <dt className="text-ink-muted">{tr('Fill rule', 'قاعدة التعبئة')}</dt>
              <dd
                dir="ltr"
                data-testid="svg-import-fill-rule-value"
                className={`font-mono ${
                  analysis.evenOddConverted
                    ? 'text-accent-primary'
                    : analysis.fillRule === 'evenodd'
                      ? 'text-status-warn-soft'
                      : 'text-ink-primary'
                }`}
              >
                {analysis.evenOddConverted
                  ? 'evenodd → nonzero'
                  : analysis.fillRule === 'evenodd'
                    ? 'evenodd → nonzero (OpenType)'
                    : analysis.fillRule}
              </dd>
            </div>
            <div className="px-3 py-2 flex justify-between">
              <dt className="text-ink-muted">{tr('Baseline & Y range', 'خط الأساس والمدى')}</dt>
              <dd dir="ltr" className="font-mono tabular-nums text-ink-primary">
                {Math.round(previewBounds.minY)} → {Math.round(previewBounds.maxY)}
              </dd>
            </div>
            <div className="px-3 py-2 flex justify-between">
              <dt className="text-ink-muted">{tr('Advance', 'عرض التقدم')}</dt>
              <dd dir="ltr" className="font-mono tabular-nums text-ink-primary">
                {previewAw} u
              </dd>
            </div>
          </dl>

          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2 text-ink-primary cursor-pointer">
              <StudioCheckbox
                checked={autoFitToMetrics}
                onChange={(e) => onSetAutoFitToMetrics(e.target.checked)}
              />
              <span className="text-[11px]">
                {tr('Auto-fit to ', 'ملاءمة تلقائية مع ')}
                {getMarkZonePlacement(targetGlyph) === 'bottom'
                  ? tr('Bottom Mark Zone', 'نطاق التشكيل السفلي')
                  : getMarkZonePlacement(targetGlyph) === 'top'
                    ? tr('Top Mark Zone', 'نطاق التشكيل العلوي')
                    : tr('Body Height', 'ارتفاع جسم الحرف')}
              </span>
            </label>

            {isReplacing && (
              <label className="flex items-center gap-2 text-ink-primary cursor-pointer">
                <StudioCheckbox
                  checked={preserveExistingMetrics}
                  onChange={(e) => onSetPreserveExistingMetrics(e.target.checked)}
                />
                <span className="text-[11px]">
                  {tr('Keep metrics, anchors & notes', 'الاحتفاظ بالمقاييس والمرتكزات والملاحظات')}
                </span>
              </label>
            )}

            {analysis.sourceFillRule === 'evenodd' && (
              <label className="flex items-center gap-2 text-ink-primary cursor-pointer">
                <StudioCheckbox
                  data-testid="svg-import-convert-evenodd-checkbox"
                  checked={convertEvenOddToNonZero}
                  onChange={(e) => onSetConvertEvenOddToNonZero(e.target.checked)}
                />
                <span className="text-[11px]">
                  {tr(
                    'Auto-convert evenodd to nonzero',
                    'تحويل evenodd تلقائياً إلى nonzero',
                  )}
                </span>
              </label>
            )}

            {analysis.hasStrokes && (
              <label className="flex items-center gap-2 text-ink-primary cursor-pointer">
                <StudioCheckbox
                  data-testid="svg-import-expand-strokes-checkbox"
                  checked={expandStrokes}
                  onChange={(e) => onSetExpandStrokes(e.target.checked)}
                />
                <span className="text-[11px]">
                  {tr(
                    'Expand strokes to outlines',
                    'توسيع السماكة إلى مسارات مغلقة',
                  )}
                </span>
              </label>
            )}
            <label className="flex items-center gap-2 text-ink-primary cursor-pointer">
              <StudioCheckbox
                data-testid="svg-import-simplify-checkbox"
                checked={simplifyRedundantNodes}
                onChange={(e) => onSetSimplifyRedundantNodes(e.target.checked)}
              />
              <span className="text-[11px]">
                {tr('Reduce redundant nodes', 'تقليل النقاط الزائدة تلقائياً')}
              </span>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
