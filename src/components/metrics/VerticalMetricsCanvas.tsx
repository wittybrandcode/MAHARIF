import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from 'react';
import {
  getVerticalMetricConstraints,
  type computeAdaptiveRulerTicks,
  type DraggableVerticalMetricKey,
  type selectVerticalSpecimenGlyphs,
} from '../../domain/metricsRulerEngine';
import type { FontMetrics } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { ResolvedPathsLayer } from '../preview/primitives';
import {
  BOTTOM_RULER_H,
  computeGuideSpanInfo,
  PLOT_PAD_TOP,
  RULER_GUTTER_W,
  type VERTICAL_GUIDES,
} from './verticalMetricsStageHelpers';

type SpecimenData = ReturnType<typeof selectVerticalSpecimenGlyphs>;
type RulerData = ReturnType<typeof computeAdaptiveRulerTicks>;
type GuideMeta = (typeof VERTICAL_GUIDES)[number];
type SpanInfo = ReturnType<typeof computeGuideSpanInfo>;

export interface VerticalMetricsSpecimenItem {
  item: SpecimenData['items'][number];
  originFontX: number;
}

export interface VerticalMetricsCanvasProps {
  hostRef: RefObject<HTMLDivElement | null>;
  stageSize: { width: number; height: number };
  plotW: number;
  plotH: number;
  pixelsPerUnit: number;
  metrics: FontMetrics;
  specimen: SpecimenData;
  specimenLayout: VerticalMetricsSpecimenItem[];
  verticalRuler: RulerData;
  horizontalRuler: RulerData;
  visibleGuides: GuideMeta[];
  relaxedTagYMap: Map<DraggableVerticalMetricKey, number>;
  activeGuideKey: DraggableVerticalMetricKey | null;
  activeSpan: SpanInfo | null;
  dragGuide: DraggableVerticalMetricKey | null;
  showMarkZones: boolean;
  showGrid: boolean;
  trackedRulerY: number | null;
  trackedRulerPx: number | null;
  fontYToPlotY: (fontY: number) => number;
  plotYToFontY: (plotY: number) => number;
  onHoverFontYChange: (fontY: number | null) => void;
  onHighlightField: (field: keyof Omit<FontMetrics, 'unitsPerEm'> | null) => void;
  onStartGuideDrag: (
    key: DraggableVerticalMetricKey,
    e: ReactPointerEvent<SVGGElement>,
  ) => void;
  onGuideKeyDown: (
    key: DraggableVerticalMetricKey,
    e: ReactKeyboardEvent<SVGGElement>,
  ) => void;
}

export function VerticalMetricsCanvas({
  hostRef,
  stageSize,
  plotW,
  plotH,
  pixelsPerUnit,
  metrics,
  specimen,
  specimenLayout,
  verticalRuler,
  horizontalRuler,
  visibleGuides,
  relaxedTagYMap,
  activeGuideKey,
  activeSpan,
  dragGuide,
  showMarkZones,
  showGrid,
  trackedRulerY,
  trackedRulerPx,
  fontYToPlotY,
  plotYToFontY,
  onHoverFontYChange,
  onHighlightField,
  onStartGuideDrag,
  onGuideKeyDown,
}: VerticalMetricsCanvasProps) {
  const { locale, tr } = useUiLocale();

  const baselineY = fontYToPlotY(metrics.baseline);
  const topMarkTopY = fontYToPlotY(metrics.topMarkZoneTop);
  const topMarkBotY = fontYToPlotY(metrics.topMarkZoneBottom);
  const botMarkTopY = fontYToPlotY(metrics.bottomMarkZoneTop);
  const botMarkBotY = fontYToPlotY(metrics.bottomMarkZoneBottom);

  return (
    <div
      ref={hostRef}
      dir="ltr"
      className={`relative flex-1 min-h-[290px] xl:min-h-[330px] rounded-none bg-surface-canvas border select-none overflow-hidden transition-colors ${
        dragGuide ? 'border-accent-primary/70' : 'border-white/[0.08]'
      }`}
      onPointerMove={(e) => {
        if (dragGuide) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const relY = e.clientY - rect.top;
        if (relY >= 0 && relY <= plotH) {
          onHoverFontYChange(Math.round(plotYToFontY(relY)));
        } else {
          onHoverFontYChange(null);
        }
      }}
      onPointerLeave={() => {
        if (!dragGuide) onHoverFontYChange(null);
      }}
    >
      <svg
        data-testid="global-metrics-diagram"
        direction="ltr"
        width={stageSize.width}
        height={stageSize.height}
        viewBox={`0 0 ${stageSize.width} ${stageSize.height}`}
        className="block w-full h-full touch-none [direction:ltr]"
        role="img"
        aria-label={tr(
          'Interactive Arabic vertical metrics ruler stage',
          'مسرح المقاييس الرأسية التفاعلي بمسطرة وحدات الخط',
        )}
      >
        <defs>
          <clipPath id="metrics-stage-plot-clip">
            <rect x={RULER_GUTTER_W} y={0} width={plotW} height={plotH} />
          </clipPath>
        </defs>

        {/* Plot Background */}
        <rect x={RULER_GUTTER_W} y={0} width={plotW} height={plotH} fill="#0F1115" />

        {/* Clipped Plot Content */}
        <g clipPath="url(#metrics-stage-plot-clip)">
          {/* Fine UPM Horizontal & Vertical Grid */}
          {showGrid && (
            <g pointerEvents="none">
              {verticalRuler.ticks.map((t) => {
                const py = PLOT_PAD_TOP + t.positionPx;
                if (t.tier === 'minor') return null;
                return (
                  <line
                    key={`gy-${t.value}`}
                    x1={RULER_GUTTER_W}
                    y1={py}
                    x2={RULER_GUTTER_W + plotW}
                    y2={py}
                    stroke={t.tier === 'major' ? '#242933' : '#1E222B'}
                    strokeWidth={1}
                    shapeRendering="crispEdges"
                  />
                );
              })}
              {horizontalRuler.ticks.map((t) => {
                if (t.tier !== 'major') return null;
                const px = RULER_GUTTER_W + t.positionPx;
                return (
                  <line
                    key={`gx-${t.value}`}
                    x1={px}
                    y1={0}
                    x2={px}
                    y2={plotH}
                    stroke="#1E222B"
                    strokeWidth={1}
                    shapeRendering="crispEdges"
                  />
                );
              })}
            </g>
          )}

          {/* Top & Bottom Tashkeel Mark Zone Bands */}
          {showMarkZones && (
            <g pointerEvents="none">
              <rect
                x={RULER_GUTTER_W}
                y={Math.min(topMarkTopY, topMarkBotY)}
                width={plotW}
                height={Math.max(2, Math.abs(topMarkBotY - topMarkTopY))}
                fill="rgba(140, 198, 63, 0.085)"
              />
              <rect
                x={RULER_GUTTER_W}
                y={Math.min(botMarkTopY, botMarkBotY)}
                width={plotW}
                height={Math.max(2, Math.abs(botMarkBotY - botMarkTopY))}
                fill="rgba(56, 189, 248, 0.075)"
              />
            </g>
          )}

          {/* Live Project Specimen Overlay OR Ghost Reference */}
          {specimen.hasRealArtwork ? (
            <g data-testid="metrics-real-specimen" pointerEvents="none">
              {specimenLayout.map(({ item, originFontX }) => {
                const stageOriginX =
                  RULER_GUTTER_W + plotW * 0.5 + originFontX * pixelsPerUnit;
                const hasOverflow = item.exceedsAscender || item.exceedsDescender;
                const fillColor = hasOverflow ? '#F59E0B' : '#DCE0E8';
                const topBoundY = item.bounds ? fontYToPlotY(item.bounds.maxY) : null;
                const botBoundY = item.bounds ? fontYToPlotY(item.bounds.minY) : null;
                const boxLeftPx = item.bounds
                  ? stageOriginX + item.bounds.minX * pixelsPerUnit
                  : stageOriginX;
                const boxRightPx = item.bounds
                  ? stageOriginX + item.bounds.maxX * pixelsPerUnit
                  : stageOriginX + item.advanceWidth * pixelsPerUnit;

                return (
                  <g key={item.glyph.id}>
                    <ResolvedPathsLayer
                      paths={item.paths}
                      fillRule={item.glyph.asset?.fillRule ?? 'nonzero'}
                      transform={`translate(${stageOriginX}, ${baselineY}) scale(${pixelsPerUnit}, ${-pixelsPerUnit})`}
                      fill={fillColor}
                      fillOpacity={0.34}
                      stroke={fillColor}
                      strokeOpacity={0.62}
                      strokeWidth={1 / Math.max(0.05, pixelsPerUnit)}
                    />

                    {item.role === 'body' && specimen.topMark && (
                      <ResolvedPathsLayer
                        paths={specimen.topMark.paths}
                        fillRule="nonzero"
                        transform={`translate(${stageOriginX + item.advanceWidth * 0.25 * pixelsPerUnit}, ${baselineY}) scale(${pixelsPerUnit}, ${-pixelsPerUnit})`}
                        fill="#8CC63F"
                        fillOpacity={0.5}
                      />
                    )}
                    {item.role === 'body' && specimen.bottomMark && (
                      <ResolvedPathsLayer
                        paths={specimen.bottomMark.paths}
                        fillRule="nonzero"
                        transform={`translate(${stageOriginX + item.advanceWidth * 0.25 * pixelsPerUnit}, ${baselineY}) scale(${pixelsPerUnit}, ${-pixelsPerUnit})`}
                        fill="#38BDF8"
                        fillOpacity={0.5}
                      />
                    )}

                    {topBoundY !== null && (
                      <g>
                        <line
                          x1={boxLeftPx}
                          y1={topBoundY}
                          x2={boxRightPx}
                          y2={topBoundY}
                          stroke={item.exceedsAscender ? '#F87171' : '#8CC63F'}
                          strokeOpacity={item.exceedsAscender ? 0.95 : 0.45}
                          strokeWidth={item.exceedsAscender ? 1.5 : 1}
                        />
                        {item.exceedsAscender && item.bounds && (
                          <text
                            x={(boxLeftPx + boxRightPx) * 0.5}
                            y={topBoundY - 4}
                            textAnchor="middle"
                            fill="#F87171"
                            fontSize={9}
                            fontFamily="IBM Plex Mono, monospace"
                          >
                            +{Math.round(item.bounds.maxY - metrics.ascender)}u
                          </text>
                        )}
                      </g>
                    )}
                    {botBoundY !== null && item.bounds && item.bounds.minY < -8 && (
                      <g>
                        <line
                          x1={boxLeftPx}
                          y1={botBoundY}
                          x2={boxRightPx}
                          y2={botBoundY}
                          stroke={item.exceedsDescender ? '#F87171' : '#38BDF8'}
                          strokeOpacity={item.exceedsDescender ? 0.95 : 0.45}
                          strokeWidth={item.exceedsDescender ? 1.5 : 1}
                        />
                        {item.exceedsDescender && (
                          <text
                            x={(boxLeftPx + boxRightPx) * 0.5}
                            y={botBoundY + 10}
                            textAnchor="middle"
                            fill="#F87171"
                            fontSize={9}
                            fontFamily="IBM Plex Mono, monospace"
                          >
                            {Math.round(item.bounds.minY - metrics.descender)}u
                          </text>
                        )}
                      </g>
                    )}
                  </g>
                );
              })}
            </g>
          ) : (
            <g data-testid="metrics-ghost-specimen" pointerEvents="none">
              <text
                x={RULER_GUTTER_W + plotW * 0.5}
                y={baselineY}
                textAnchor="middle"
                fill="#DCE0E8"
                fillOpacity={0.2}
                fontSize={Math.max(48, Math.min(180, metrics.unitsPerEm * pixelsPerUnit * 0.88))}
                fontFamily="Noto Naskh Arabic, serif"
              >
                ع رِ بَ ا
              </text>
            </g>
          )}

          {/* Baseline 0u Fixed Reference Line */}
          <g pointerEvents="none">
            <line
              x1={RULER_GUTTER_W}
              y1={baselineY}
              x2={RULER_GUTTER_W + plotW}
              y2={baselineY}
              stroke="#8CC63F"
              strokeOpacity={0.9}
              strokeWidth={1.5}
              shapeRendering="crispEdges"
            />
            <text
              x={RULER_GUTTER_W + plotW - 6}
              y={baselineY - 4}
              textAnchor="end"
              fill="#8CC63F"
              fontSize={9.5}
              fontWeight={600}
              fontFamily="IBM Plex Mono, monospace"
            >
              Base 0
            </text>
          </g>

          {/* Live Hover Crosshair Line across Plot */}
          {trackedRulerPx !== null && !dragGuide && (
            <line
              x1={RULER_GUTTER_W}
              y1={trackedRulerPx}
              x2={RULER_GUTTER_W + plotW}
              y2={trackedRulerPx}
              stroke="#8CC63F"
              strokeOpacity={0.32}
              strokeDasharray="3 3"
              strokeWidth={1}
              pointerEvents="none"
            />
          )}

          {/* Live Span Callout during Active Drag or Hover Highlight */}
          {activeSpan && (
            <g data-testid="metrics-span-callout" pointerEvents="none">
              {(() => {
                const y1 = fontYToPlotY(activeSpan.toY);
                const y2 = fontYToPlotY(activeSpan.fromY);
                const topY = Math.min(y1, y2);
                const botY = Math.max(y1, y2);
                const midY = (topY + botY) * 0.5;
                const calloutX = RULER_GUTTER_W + plotW * 0.5;
                const calloutText = `${activeSpan.shortCode} ${activeSpan.deltaText}`;
                const calloutW = Math.max(66, calloutText.length * 6.4 + 14);
                return (
                  <>
                    <line
                      x1={calloutX}
                      y1={topY + 2}
                      x2={calloutX}
                      y2={botY - 2}
                      stroke={activeSpan.color}
                      strokeOpacity={0.9}
                      strokeWidth={1.5}
                    />
                    <line
                      x1={calloutX - 5}
                      y1={topY + 2}
                      x2={calloutX + 5}
                      y2={topY + 2}
                      stroke={activeSpan.color}
                      strokeWidth={1.5}
                    />
                    <line
                      x1={calloutX - 5}
                      y1={botY - 2}
                      x2={calloutX + 5}
                      y2={botY - 2}
                      stroke={activeSpan.color}
                      strokeWidth={1.5}
                    />
                    <rect
                      x={calloutX + 8}
                      y={midY - 10}
                      width={calloutW}
                      height={20}
                      fill="#16181D"
                      fillOpacity={0.94}
                      stroke={activeSpan.color}
                      strokeOpacity={0.75}
                      strokeWidth={1}
                    />
                    <text
                      x={calloutX + 14}
                      y={midY + 3.5}
                      fill={activeSpan.color}
                      fontSize={10}
                      fontWeight={600}
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {calloutText}
                    </text>
                  </>
                );
              })()}
            </g>
          )}

          {/* Interactive Direct-Drag Metric Guides */}
          {visibleGuides.map((guide) => {
            const val = metrics[guide.key];
            const py = fontYToPlotY(val);
            const tagCenterY = relaxedTagYMap.get(guide.key) ?? py;
            const isDraggingThis = dragGuide === guide.key;
            const isHighlighted = activeGuideKey === guide.key;
            const bounds = getVerticalMetricConstraints(guide.key, metrics);
            const tagW = guide.handleSide === 'right' ? 76 : 70;
            const tagX =
              guide.handleSide === 'right'
                ? RULER_GUTTER_W + plotW - tagW - 4
                : RULER_GUTTER_W + 6;
            const tagY = tagCenterY - 8.5;
            const leaderOffset = Math.abs(tagCenterY - py);

            return (
              <g
                key={guide.key}
                data-testid={`metric-guide-${guide.key}`}
                role="slider"
                tabIndex={0}
                aria-label={`${locale === 'ar' ? guide.labelAr : guide.labelEn} (${val}u)`}
                aria-valuemin={bounds.min}
                aria-valuemax={bounds.max}
                aria-valuenow={val}
                aria-orientation="vertical"
                className="cursor-ns-resize focus:outline-none"
                onPointerDown={(e) => onStartGuideDrag(guide.key, e)}
                onPointerEnter={() => {
                  if (!dragGuide) onHighlightField(guide.key);
                }}
                onPointerLeave={() => {
                  if (!dragGuide) onHighlightField(null);
                }}
                onKeyDown={(e) => onGuideKeyDown(guide.key, e)}
              >
                <rect
                  x={RULER_GUTTER_W}
                  y={py - 6}
                  width={plotW}
                  height={12}
                  fill="transparent"
                />

                <line
                  x1={RULER_GUTTER_W}
                  y1={py}
                  x2={RULER_GUTTER_W + plotW}
                  y2={py}
                  stroke={guide.color}
                  strokeOpacity={isDraggingThis || isHighlighted ? 1 : guide.isMarkZone ? 0.55 : 0.72}
                  strokeWidth={isDraggingThis ? 2 : isHighlighted ? 1.5 : 1}
                  strokeDasharray={guide.dashed ? '4 3' : undefined}
                  shapeRendering="crispEdges"
                />

                {leaderOffset > 2 && (
                  <line
                    x1={guide.handleSide === 'right' ? tagX : tagX + tagW}
                    y1={tagCenterY}
                    x2={guide.handleSide === 'right' ? tagX - 6 : tagX + tagW + 6}
                    y2={py}
                    stroke={guide.color}
                    strokeOpacity={0.65}
                    strokeWidth={1}
                  />
                )}

                <rect
                  x={tagX}
                  y={tagY}
                  width={tagW}
                  height={17}
                  fill={isDraggingThis ? '#8CC63F' : isHighlighted ? '#282E3A' : '#1B1E24'}
                  fillOpacity={isDraggingThis ? 1 : 0.94}
                  stroke={isDraggingThis ? '#8CC63F' : guide.color}
                  strokeOpacity={isDraggingThis || isHighlighted ? 1 : 0.55}
                  strokeWidth={1}
                />
                <text
                  x={tagX + 5}
                  y={tagCenterY + 3}
                  fill={isDraggingThis ? '#14171C' : guide.color}
                  fontSize={9.5}
                  fontWeight={isDraggingThis || isHighlighted ? 700 : 500}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {guide.shortLabel} {val}
                </text>
              </g>
            );
          })}
        </g>

        {/* Left Calibrated Vertical UPM Ruler Gutter */}
        <g data-testid="vertical-upm-ruler" pointerEvents="none">
          <rect x={0} y={0} width={RULER_GUTTER_W} height={plotH} fill="#15181F" />
          <line
            x1={RULER_GUTTER_W}
            y1={0}
            x2={RULER_GUTTER_W}
            y2={plotH}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={1}
            shapeRendering="crispEdges"
          />
          {verticalRuler.ticks.map((tick) => {
            const py = PLOT_PAD_TOP + tick.positionPx;
            if (py < 2 || py > plotH - 2) return null;
            const tickLen = tick.tier === 'major' ? 10 : tick.tier === 'mid' ? 6 : 3.5;
            return (
              <g key={`vt-${tick.value}`}>
                <line
                  x1={RULER_GUTTER_W - tickLen}
                  y1={py}
                  x2={RULER_GUTTER_W}
                  y2={py}
                  stroke={tick.isZero ? '#8CC63F' : tick.tier === 'major' ? '#7C8596' : '#3C4250'}
                  strokeWidth={tick.isZero ? 1.5 : 1}
                  shapeRendering="crispEdges"
                />
                {tick.label !== null && (
                  <text
                    x={RULER_GUTTER_W - 13}
                    y={py + 3}
                    textAnchor="end"
                    fill={tick.isZero ? '#A8DC63' : '#7C8596'}
                    fontSize={9}
                    fontWeight={tick.isZero ? 700 : 400}
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {tick.label}
                  </text>
                )}
              </g>
            );
          })}

          {trackedRulerPx !== null &&
            trackedRulerY !== null &&
            trackedRulerPx >= 8 &&
            trackedRulerPx <= plotH - 8 && (
              <g data-testid="vertical-ruler-crosshair">
                <rect
                  x={2}
                  y={trackedRulerPx - 8}
                  width={RULER_GUTTER_W - 4}
                  height={16}
                  rx={0}
                  fill={dragGuide ? '#8CC63F' : '#232833'}
                  stroke="#8CC63F"
                  strokeWidth={1}
                />
                <text
                  x={RULER_GUTTER_W * 0.5}
                  y={trackedRulerPx + 3}
                  textAnchor="middle"
                  fill={dragGuide ? '#0E1706' : '#F5F7FA'}
                  fontSize={9}
                  fontWeight={700}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {trackedRulerY > 0 ? `+${trackedRulerY}` : trackedRulerY}
                </text>
              </g>
            )}
        </g>

        {/* Bottom Calibrated Horizontal UPM Scale Strip */}
        <g data-testid="horizontal-upm-ruler" pointerEvents="none">
          <rect x={0} y={plotH} width={stageSize.width} height={BOTTOM_RULER_H} fill="#15181F" />
          <line
            x1={0}
            y1={plotH}
            x2={stageSize.width}
            y2={plotH}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={1}
            shapeRendering="crispEdges"
          />
          <line
            x1={RULER_GUTTER_W}
            y1={plotH}
            x2={RULER_GUTTER_W}
            y2={stageSize.height}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={1}
            shapeRendering="crispEdges"
          />
          <text
            x={RULER_GUTTER_W * 0.5}
            y={plotH + 14}
            textAnchor="middle"
            fill="#6E7582"
            fontSize={8.5}
            fontFamily="IBM Plex Mono, monospace"
          >
            UPM
          </text>
          {horizontalRuler.ticks.map((tick) => {
            const px = RULER_GUTTER_W + tick.positionPx;
            if (px < RULER_GUTTER_W + 4 || px > stageSize.width - 4) return null;
            const tickLen = tick.tier === 'major' ? 7 : tick.tier === 'mid' ? 4.5 : 3;
            return (
              <g key={`ht-${tick.value}`}>
                <line
                  x1={px}
                  y1={plotH}
                  x2={px}
                  y2={plotH + tickLen}
                  stroke={tick.isZero ? '#8CC63F' : tick.tier === 'major' ? '#7D8596' : '#434853'}
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
                {tick.label !== null &&
                  px >= RULER_GUTTER_W + 20 &&
                  px <= stageSize.width - 20 && (
                    <text
                      x={px}
                      y={plotH + 17}
                      textAnchor="middle"
                      fill={tick.isZero ? '#8CC63F' : '#7D8596'}
                      fontSize={8.5}
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {tick.label}
                    </text>
                  )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Quiet Corner Caption (Specimen State or Drag Hint) */}
      <div
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        className="pointer-events-none absolute top-1.5 left-[56px] right-2 flex items-center justify-between gap-2 text-[10px] text-ink-subtle"
      >
        <span className="bg-surface-well/85 px-1.5 py-0.5 truncate">
          {specimen.hasRealArtwork
            ? tr(
                `Project Specimen (${specimen.items.map((i) => i.glyph.referenceDisplay).join(' ')})`,
                `عينة المشروع (${specimen.items.map((i) => i.glyph.referenceDisplay).join(' ')})`,
              )
            : tr(
                'Ghost Reference · Draw glyphs to compare real ink',
                'مرجع إرشادي · ارسم المحارف لمقارنة الحبر الحقيقي',
              )}
        </span>
        {trackedRulerY !== null && (
          <span
            dir="ltr"
            className="bg-surface-well/90 px-1.5 py-0.5 font-mono tabular-nums text-accent-primary shrink-0"
          >
            Y: {trackedRulerY > 0 ? `+${trackedRulerY}` : trackedRulerY}u
          </span>
        )}
      </div>
    </div>
  );
}
