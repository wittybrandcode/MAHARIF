import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { ANCHOR_CLASS_META } from '../../domain/anchorEngine';
import type { computeAdaptiveRulerTicks } from '../../domain/metricsRulerEngine';
import type {
  buildSpacingContextTokens,
  computeHorizontalSpacingBands,
  resolvePreviewMarksForGlyph,
  SpacingDragHandle,
} from '../../domain/spacingRulerEngine';
import type { Anchor, FontMetrics } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { ResolvedPathsLayer } from '../preview/primitives';
import {
  LEFT_RULER_W,
  STAGE_HEIGHT_PX,
  TOP_RULER_H,
  type SpacingViewport,
} from './spacingRulerStageHelpers';

type SpacingBands = NonNullable<ReturnType<typeof computeHorizontalSpacingBands>>;
type SpacingContextToken = ReturnType<typeof buildSpacingContextTokens>[number];
type ResolvedPreviewMark = ReturnType<typeof resolvePreviewMarksForGlyph>[number];
type RulerResult = ReturnType<typeof computeAdaptiveRulerTicks>;

export interface SpacingRulerCanvasProps {
  stageContainerRef: RefObject<HTMLDivElement | null>;
  svgRef: RefObject<SVGSVGElement | null>;
  stageWidth: number;
  metrics: FontMetrics;
  viewport: SpacingViewport;
  bands: SpacingBands;
  contextTokens: SpacingContextToken[];
  activeAnchors: Anchor[];
  activeFocusedAnchor: Anchor | undefined;
  showAnchors: boolean;
  showMarkPreview: boolean;
  activePreviewMark: ResolvedPreviewMark | null;
  fallbackMarkFontX: number;
  fallbackMarkFontY: number;
  lsbLinkExpr: string | null;
  rsbLinkExpr: string | null;
  draggingHandle: SpacingDragHandle | null;
  draggingAnchorId: string | null;
  hoveredAnchorId: string | null;
  pointerFontPos: { x: number; y: number } | null;
  horizontalRuler: RulerResult;
  verticalRuler: RulerResult;
  fontToPxX: (fx: number) => number;
  fontToPxY: (fy: number) => number;
  onSvgPointerMove: (e: ReactPointerEvent<SVGSVGElement>) => void;
  onSvgPointerLeave: () => void;
  onSpacingPointerDown: (handle: SpacingDragHandle, e: ReactPointerEvent<SVGGElement>) => void;
  onSpacingPointerMove: (handle: SpacingDragHandle, e: ReactPointerEvent<SVGGElement>) => void;
  onCommitSpacingDrag: (e: ReactPointerEvent<SVGGElement>) => void;
  onSpacingKeyDown: (handle: SpacingDragHandle, e: ReactKeyboardEvent<SVGGElement>) => void;
  onAnchorPointerDown: (anchorId: string, e: ReactPointerEvent<SVGGElement>) => void;
  onAnchorPointerMove: (anchorId: string, e: ReactPointerEvent<SVGGElement>) => void;
  onCommitAnchorDrag: (e: ReactPointerEvent<SVGGElement>) => void;
  onAnchorHoverChange: (anchorId: string | null) => void;
  onAnchorKeyDown: (anchor: Anchor, e: ReactKeyboardEvent<SVGGElement>) => void;
}

export function SpacingRulerCanvas({
  stageContainerRef,
  svgRef,
  stageWidth,
  metrics,
  viewport,
  bands,
  contextTokens,
  activeAnchors,
  activeFocusedAnchor,
  showAnchors,
  showMarkPreview,
  activePreviewMark,
  fallbackMarkFontX,
  fallbackMarkFontY,
  lsbLinkExpr,
  rsbLinkExpr,
  draggingHandle,
  draggingAnchorId,
  hoveredAnchorId,
  pointerFontPos,
  horizontalRuler,
  verticalRuler,
  fontToPxX,
  fontToPxY,
  onSvgPointerMove,
  onSvgPointerLeave,
  onSpacingPointerDown,
  onSpacingPointerMove,
  onCommitSpacingDrag,
  onSpacingKeyDown,
  onAnchorPointerDown,
  onAnchorPointerMove,
  onCommitAnchorDrag,
  onAnchorHoverChange,
  onAnchorKeyDown,
}: SpacingRulerCanvasProps) {
  const { tr } = useUiLocale();

  const originX0Px = fontToPxX(0);
  const inkMinXPx = fontToPxX(bands.inkMinX);
  const inkMaxXPx = fontToPxX(bands.inkMaxX);
  const awPx = fontToPxX(bands.advanceWidth);

  const ascY = fontToPxY(metrics.ascender);
  const bodyY = fontToPxY(metrics.arabicBodyHeight);
  const baseY = fontToPxY(metrics.baseline);
  const descY = fontToPxY(metrics.descender);

  const lsbBandLeftPx = Math.min(originX0Px, inkMinXPx);
  const lsbBandWidthPx = Math.abs(inkMinXPx - originX0Px);
  const rsbBandLeftPx = Math.min(inkMaxXPx, awPx);
  const rsbBandWidthPx = Math.abs(awPx - inkMaxXPx);

  return (
    <div
      ref={stageContainerRef}
      dir="ltr"
      className="relative w-full h-[288px] bg-surface-canvas select-none overflow-hidden"
    >
      <svg
        ref={svgRef}
        direction="ltr"
        width={stageWidth}
        height={STAGE_HEIGHT_PX}
        viewBox={`0 0 ${stageWidth} ${STAGE_HEIGHT_PX}`}
        className="block w-full h-full touch-none [direction:ltr]"
        onPointerMove={onSvgPointerMove}
        onPointerLeave={onSvgPointerLeave}
      >
        <defs>
          <clipPath id="spacing-stage-plot-clip">
            <rect
              x={LEFT_RULER_W}
              y={TOP_RULER_H}
              width={viewport.plotW}
              height={viewport.plotH}
            />
          </clipPath>
        </defs>

        {/* Plot Area Background */}
        <rect
          x={LEFT_RULER_W}
          y={TOP_RULER_H}
          width={viewport.plotW}
          height={viewport.plotH}
          fill="#0F1115"
        />

        {/* Clipped Plot Contents */}
        <g clipPath="url(#spacing-stage-plot-clip)">
          {/* Subtle Vertical Metric Grid Lines */}
          <line
            x1={LEFT_RULER_W}
            x2={stageWidth}
            y1={ascY}
            y2={ascY}
            stroke="#323845"
            strokeWidth={1}
            strokeDasharray="3 4"
            shapeRendering="crispEdges"
          />
          <line
            x1={LEFT_RULER_W}
            x2={stageWidth}
            y1={bodyY}
            y2={bodyY}
            stroke="#8CC63F"
            strokeOpacity={0.28}
            strokeWidth={1}
            strokeDasharray="4 4"
            shapeRendering="crispEdges"
          />
          <line
            x1={LEFT_RULER_W}
            x2={stageWidth}
            y1={descY}
            y2={descY}
            stroke="#323845"
            strokeWidth={1}
            strokeDasharray="3 4"
            shapeRendering="crispEdges"
          />

          {/* Optional Mark Zone Hint Bands when Mark Preview is active */}
          {showMarkPreview && (
            <>
              <rect
                x={LEFT_RULER_W}
                y={fontToPxY(metrics.topMarkZoneTop)}
                width={viewport.plotW}
                height={Math.max(
                  0,
                  fontToPxY(metrics.topMarkZoneBottom) - fontToPxY(metrics.topMarkZoneTop),
                )}
                fill="#8CC63F"
                fillOpacity={0.05}
              />
              <rect
                x={LEFT_RULER_W}
                y={fontToPxY(metrics.bottomMarkZoneTop)}
                width={viewport.plotW}
                height={Math.max(
                  0,
                  fontToPxY(metrics.bottomMarkZoneBottom) - fontToPxY(metrics.bottomMarkZoneTop),
                )}
                fill="#38BDF8"
                fillOpacity={0.05}
              />
            </>
          )}

          {/* Baseline (Y = 0u) */}
          <line
            x1={LEFT_RULER_W}
            x2={stageWidth}
            y1={baseY}
            y2={baseY}
            stroke="#525B6B"
            strokeWidth={1}
            shapeRendering="crispEdges"
          />

          {/* Active Glyph Sidebearing Shaded Bands (LSB & RSB) */}
          {lsbBandWidthPx > 0.5 && (
            <rect
              x={lsbBandLeftPx}
              y={TOP_RULER_H}
              width={lsbBandWidthPx}
              height={viewport.plotH}
              fill={bands.isLsbNegative ? '#F87171' : '#8CC63F'}
              fillOpacity={draggingHandle === 'lsb' ? 0.2 : bands.isLsbNegative ? 0.16 : 0.1}
            />
          )}
          {rsbBandWidthPx > 0.5 && (
            <rect
              x={rsbBandLeftPx}
              y={TOP_RULER_H}
              width={rsbBandWidthPx}
              height={viewport.plotH}
              fill={bands.isRsbNegative ? '#F87171' : '#38BDF8'}
              fillOpacity={draggingHandle === 'rsb' ? 0.2 : bands.isRsbNegative ? 0.16 : 0.1}
            />
          )}

          {/* Subtle Ink Width Bounds */}
          {inkMaxXPx > inkMinXPx + 2 && (
            <>
              <line
                x1={inkMinXPx}
                x2={inkMinXPx}
                y1={TOP_RULER_H}
                y2={STAGE_HEIGHT_PX}
                stroke={bands.isLsbNegative ? '#F87171' : '#8CC63F'}
                strokeOpacity={draggingHandle === 'lsb' ? 0.9 : 0.5}
                strokeWidth={1}
                strokeDasharray="3 3"
                shapeRendering="crispEdges"
              />
              <line
                x1={inkMaxXPx}
                x2={inkMaxXPx}
                y1={TOP_RULER_H}
                y2={STAGE_HEIGHT_PX}
                stroke={bands.isRsbNegative ? '#F87171' : '#38BDF8'}
                strokeOpacity={0.4}
                strokeWidth={1}
                strokeDasharray="3 3"
                shapeRendering="crispEdges"
              />
            </>
          )}

          {/* Contextual Arabic Spacing String (Neighbors + Active Glyph) */}
          {contextTokens.map((tok) => {
            const tokenOriginPxX = fontToPxX(tok.originX);
            const tokenWidthPx = tok.advanceWidth * viewport.scale;

            if (tok.isActive) {
              return (
                <g key={tok.key}>
                  {tok.hasRealArtwork && tok.paths.length > 0 ? (
                    <ResolvedPathsLayer
                      paths={tok.paths}
                      fillRule="nonzero"
                      transform={`translate(${fontToPxX(bands.liveOutlineShiftX)}, ${viewport.baselinePxY}) scale(${viewport.scale}, ${-viewport.scale})`}
                      fill="#EEF2F8"
                    />
                  ) : (
                    <>
                      <rect
                        x={inkMinXPx}
                        y={bodyY}
                        width={Math.max(4, inkMaxXPx - inkMinXPx)}
                        height={Math.max(10, baseY - bodyY)}
                        fill="#8CC63F"
                        fillOpacity={0.04}
                        stroke="#4E5666"
                        strokeWidth={1}
                        strokeDasharray="2 3"
                      />
                      <text
                        x={(inkMinXPx + inkMaxXPx) / 2}
                        y={baseY}
                        textAnchor="middle"
                        direction="rtl"
                        fill="#D6DCE8"
                        fillOpacity={0.38}
                        fontSize={Math.max(24, metrics.unitsPerEm * 0.72 * viewport.scale)}
                        className="font-arabic-specimen pointer-events-none"
                      >
                        {tok.fallbackChar}
                      </text>
                    </>
                  )}
                </g>
              );
            }

            if (tok.fallbackChar === ' ') {
              return null;
            }

            return (
              <g key={tok.key} className="pointer-events-none">
                {tok.hasRealArtwork && tok.paths.length > 0 ? (
                  <ResolvedPathsLayer
                    paths={tok.paths}
                    fillRule="nonzero"
                    transform={`translate(${tokenOriginPxX}, ${viewport.baselinePxY}) scale(${viewport.scale}, ${-viewport.scale})`}
                    fill="#9AA3B2"
                    fillOpacity={0.3}
                  />
                ) : (
                  <text
                    x={tokenOriginPxX + tokenWidthPx / 2}
                    y={baseY}
                    textAnchor="middle"
                    direction="rtl"
                    fill="#848D9D"
                    fillOpacity={0.26}
                    fontSize={Math.max(22, metrics.unitsPerEm * 0.7 * viewport.scale)}
                    className="font-arabic-specimen"
                  >
                    {tok.fallbackChar}
                  </text>
                )}
              </g>
            );
          })}

          {/* Live Diacritic Mark Preview Layer */}
          {showMarkPreview && activePreviewMark && (
            <g className="pointer-events-none" data-testid="spacing-mark-preview-layer">
              {activePreviewMark.hasRealArtwork &&
              activePreviewMark.paths.length > 0 &&
              activePreviewMark.attachment ? (
                <ResolvedPathsLayer
                  paths={activePreviewMark.paths}
                  fillRule="nonzero"
                  transform={`translate(${fontToPxX(activePreviewMark.attachment.deltaX)}, ${fontToPxY(activePreviewMark.attachment.deltaY)}) scale(${viewport.scale}, ${-viewport.scale})`}
                  fill="#A3D95B"
                  fillOpacity={0.9}
                />
              ) : (
                <g
                  transform={`translate(${fontToPxX(fallbackMarkFontX)}, ${fontToPxY(fallbackMarkFontY)}) scale(${viewport.scale}, ${-viewport.scale})`}
                >
                  {activePreviewMark.id === 'fatha' && (
                    <path
                      d="M -62 18 L 62 72 L 50 96 L -74 42 Z"
                      fill="#A3D95B"
                      fillOpacity={0.78}
                    />
                  )}
                  {activePreviewMark.id === 'kasra' && (
                    <path
                      d="M -62 -86 L 62 -32 L 50 -8 L -74 -62 Z"
                      fill="#38BDF8"
                      fillOpacity={0.82}
                    />
                  )}
                  {activePreviewMark.id === 'damma' && (
                    <path
                      d="M 10 98 C 46 98 56 68 38 46 C 24 28 -10 18 -46 12 L -52 30 C -22 36 2 44 12 56 C -8 54 -22 68 -16 84 C -10 95 0 98 10 98 Z M 8 80 C 0 80 -4 72 2 67 C 10 62 22 68 20 76 C 18 80 14 80 8 80 Z"
                      fill="#A3D95B"
                      fillOpacity={0.78}
                      fillRule="evenodd"
                    />
                  )}
                  {activePreviewMark.id === 'shadda' && (
                    <path
                      d="M -62 72 C -62 34 -42 18 -20 18 C -4 18 6 28 8 42 C 12 28 24 18 42 18 C 64 18 76 36 74 72 L 56 72 C 56 46 48 36 38 36 C 24 36 16 48 16 68 L -2 68 C -2 48 -10 36 -22 36 C -34 36 -44 46 -44 72 Z"
                      fill="#A3D95B"
                      fillOpacity={0.78}
                    />
                  )}
                </g>
              )}
            </g>
          )}

          {/* Origin 0u & Advance Width Vertical Axes */}
          <line
            x1={originX0Px}
            x2={originX0Px}
            y1={TOP_RULER_H}
            y2={STAGE_HEIGHT_PX}
            stroke="#8CC63F"
            strokeWidth={1.5}
            shapeRendering="crispEdges"
          />
          <line
            x1={awPx}
            x2={awPx}
            y1={TOP_RULER_H}
            y2={STAGE_HEIGHT_PX}
            stroke={rsbLinkExpr ? '#38BDF8' : draggingHandle === 'rsb' ? '#7DD3FC' : '#38BDF8'}
            strokeWidth={draggingHandle === 'rsb' ? 2 : 1.5}
            shapeRendering="crispEdges"
          />

          {/* Inline Sidebearing & Ink Dimension Labels */}
          {lsbBandWidthPx >= 36 && (
            <text
              x={lsbBandLeftPx + lsbBandWidthPx / 2}
              y={STAGE_HEIGHT_PX - 8}
              textAnchor="middle"
              fill={bands.isLsbNegative ? '#FCA5A5' : '#A3D95B'}
              fontSize={9.5}
              className="font-mono pointer-events-none"
            >
              {bands.lsb}u
            </text>
          )}
          {rsbBandWidthPx >= 36 && (
            <text
              x={rsbBandLeftPx + rsbBandWidthPx / 2}
              y={STAGE_HEIGHT_PX - 8}
              textAnchor="middle"
              fill={bands.isRsbNegative ? '#FCA5A5' : '#7DD3FC'}
              fontSize={9.5}
              className="font-mono pointer-events-none"
            >
              {bands.rsb}u
            </text>
          )}
          {inkMaxXPx - inkMinXPx >= 56 && (
            <g className="pointer-events-none">
              <line
                x1={inkMinXPx + 3}
                x2={inkMaxXPx - 3}
                y1={STAGE_HEIGHT_PX - 11}
                y2={STAGE_HEIGHT_PX - 11}
                stroke="#4E5666"
                strokeWidth={1}
              />
              <rect
                x={(inkMinXPx + inkMaxXPx) / 2 - 28}
                y={STAGE_HEIGHT_PX - 18}
                width={56}
                height={13}
                fill="#16181D"
              />
              <text
                x={(inkMinXPx + inkMaxXPx) / 2}
                y={STAGE_HEIGHT_PX - 8}
                textAnchor="middle"
                fill="#9BA2B0"
                fontSize={9.5}
                className="font-mono"
              >
                {bands.inkWidth}u
              </text>
            </g>
          )}

          {/* Direct-Drag LSB Handle */}
          <g
            role="slider"
            tabIndex={lsbLinkExpr ? -1 : 0}
            data-testid="spacing-handle-lsb"
            aria-label={
              lsbLinkExpr
                ? tr(`LSB locked by link ${lsbLinkExpr}`, `الهامش الأيسر مقفل بالرابط ${lsbLinkExpr}`)
                : tr(
                    `Drag left side bearing (${bands.lsb}u)`,
                    `سحب الهامش الأيسر (${bands.lsb}u)`,
                  )
            }
            aria-valuenow={bands.lsb}
            aria-disabled={Boolean(lsbLinkExpr)}
            onPointerDown={(e) => onSpacingPointerDown('lsb', e)}
            onPointerMove={(e) => onSpacingPointerMove('lsb', e)}
            onPointerUp={onCommitSpacingDrag}
            onPointerCancel={onCommitSpacingDrag}
            onKeyDown={(e) => onSpacingKeyDown('lsb', e)}
            className={lsbLinkExpr ? 'cursor-not-allowed' : 'cursor-ew-resize outline-none'}
          >
            <rect
              x={inkMinXPx - 7}
              y={TOP_RULER_H}
              width={14}
              height={viewport.plotH}
              fill="transparent"
            />
            <rect
              x={inkMinXPx - (lsbLinkExpr ? 34 : 24)}
              y={TOP_RULER_H + 5}
              width={lsbLinkExpr ? 68 : 48}
              height={18}
              fill={
                lsbLinkExpr ? '#152431' : draggingHandle === 'lsb' ? '#2E3B20' : '#1E232B'
              }
              stroke={lsbLinkExpr ? '#38BDF8' : '#8CC63F'}
              strokeWidth={1}
            />
            <text
              x={inkMinXPx}
              y={TOP_RULER_H + 17}
              textAnchor="middle"
              fill={lsbLinkExpr ? '#7DD3FC' : '#A3D95B'}
              fontSize={9.5}
              fontWeight={700}
              className="font-mono pointer-events-none"
            >
              {lsbLinkExpr ? lsbLinkExpr.slice(0, 10) : `LSB ${bands.lsb}`}
            </text>
          </g>

          {/* Direct-Drag RSB / Advance Width Handle */}
          <g
            role="slider"
            tabIndex={rsbLinkExpr ? -1 : 0}
            data-testid="spacing-handle-rsb"
            aria-label={
              rsbLinkExpr
                ? tr(`RSB locked by link ${rsbLinkExpr}`, `الهامش الأيمن مقفل بالرابط ${rsbLinkExpr}`)
                : tr(
                    `Drag advance width and right side bearing (AW ${bands.advanceWidth}u, RSB ${bands.rsb}u)`,
                    `سحب عرض التقدم والهامش الأيمن (AW ${bands.advanceWidth}u, RSB ${bands.rsb}u)`,
                  )
            }
            aria-valuenow={bands.advanceWidth}
            aria-disabled={Boolean(rsbLinkExpr)}
            onPointerDown={(e) => onSpacingPointerDown('rsb', e)}
            onPointerMove={(e) => onSpacingPointerMove('rsb', e)}
            onPointerUp={onCommitSpacingDrag}
            onPointerCancel={onCommitSpacingDrag}
            onKeyDown={(e) => onSpacingKeyDown('rsb', e)}
            className={rsbLinkExpr ? 'cursor-not-allowed' : 'cursor-ew-resize outline-none'}
          >
            <rect
              x={awPx - 7}
              y={TOP_RULER_H}
              width={14}
              height={viewport.plotH}
              fill="transparent"
            />
            <rect
              x={awPx - (rsbLinkExpr ? 34 : 28)}
              y={TOP_RULER_H + 5}
              width={rsbLinkExpr ? 68 : 56}
              height={18}
              fill={
                rsbLinkExpr ? '#152431' : draggingHandle === 'rsb' ? '#163042' : '#1E232B'
              }
              stroke="#38BDF8"
              strokeWidth={1}
            />
            <text
              x={awPx}
              y={TOP_RULER_H + 17}
              textAnchor="middle"
              fill="#7DD3FC"
              fontSize={9.5}
              fontWeight={700}
              className="font-mono pointer-events-none"
            >
              {rsbLinkExpr ? rsbLinkExpr.slice(0, 10) : `RSB ${bands.rsb}`}
            </text>
          </g>

          {/* Live Interactive 2D Anchor Handles */}
          {showAnchors &&
            activeAnchors.map((anc) => {
              const ax = fontToPxX(anc.x);
              const ay = fontToPxY(anc.y);
              const meta = ANCHOR_CLASS_META[anc.anchorClass];
              const isActive = draggingAnchorId === anc.id || hoveredAnchorId === anc.id;

              return (
                <g
                  key={anc.id}
                  role="slider"
                  tabIndex={0}
                  data-testid={`spacing-anchor-handle-${anc.name}`}
                  aria-label={tr(
                    `Drag anchor ${anc.name} at (${anc.x}, ${anc.y})`,
                    `سحب المرتكز ${anc.name} عند (${anc.x}, ${anc.y})`,
                  )}
                  aria-valuenow={anc.x}
                  onPointerDown={(e) => onAnchorPointerDown(anc.id, e)}
                  onPointerMove={(e) => onAnchorPointerMove(anc.id, e)}
                  onPointerUp={onCommitAnchorDrag}
                  onPointerCancel={onCommitAnchorDrag}
                  onPointerEnter={() => onAnchorHoverChange(anc.id)}
                  onPointerLeave={() => onAnchorHoverChange(null)}
                  onKeyDown={(e) => onAnchorKeyDown(anc, e)}
                  className="cursor-move outline-none"
                >
                  <circle cx={ax} cy={ay} r={11} fill="transparent" />
                  <line
                    x1={ax - 8}
                    x2={ax + 8}
                    y1={ay}
                    y2={ay}
                    stroke={meta.color}
                    strokeOpacity={isActive ? 1 : 0.65}
                    strokeWidth={1}
                  />
                  <line
                    x1={ax}
                    x2={ax}
                    y1={ay - 8}
                    y2={ay + 8}
                    stroke={meta.color}
                    strokeOpacity={isActive ? 1 : 0.65}
                    strokeWidth={1}
                  />
                  <polygon
                    points={`${ax},${ay - 5} ${ax + 5},${ay} ${ax},${ay + 5} ${ax - 5},${ay}`}
                    fill={isActive ? '#FFFFFF' : meta.color}
                    stroke="#101318"
                    strokeWidth={1.2}
                  />
                  <text
                    x={ax + 10}
                    y={ay + 3.5}
                    textAnchor="start"
                    fill={meta.color}
                    stroke="#16181D"
                    strokeWidth={3}
                    paintOrder="stroke"
                    fontSize={9.5}
                    fontWeight={700}
                    className="font-mono pointer-events-none"
                  >
                    {anc.name}
                    {isActive ? ` (${anc.x}, ${anc.y})` : ''}
                  </text>
                </g>
              );
            })}

          {/* Live Pointer Crosshair */}
          {pointerFontPos && (
            <g className="pointer-events-none">
              <line
                x1={fontToPxX(pointerFontPos.x)}
                x2={fontToPxX(pointerFontPos.x)}
                y1={TOP_RULER_H}
                y2={STAGE_HEIGHT_PX}
                stroke="#8CC63F"
                strokeOpacity={0.22}
                strokeWidth={1}
                strokeDasharray="2 3"
              />
            </g>
          )}

          {/* Floating Live Drag Telemetry Badge */}
          {(draggingHandle || activeFocusedAnchor) && (() => {
            const boxW = draggingHandle ? 216 : 168;
            const rawX = draggingHandle === 'lsb' ? inkMinXPx - boxW / 2 : draggingHandle === 'rsb' ? awPx - boxW / 2 : LEFT_RULER_W + 10;
            const boxX = Math.max(LEFT_RULER_W + 8, Math.min(stageWidth - boxW - 8, rawX));
            return (
              <g className="pointer-events-none" data-testid="spacing-live-drag-readout">
                <rect
                  x={boxX}
                  y={STAGE_HEIGHT_PX - 30}
                  width={boxW}
                  height={20}
                  fill="#101318"
                  stroke={draggingHandle ? '#8CC63F' : '#F472B6'}
                  strokeWidth={1}
                />
                <text
                  x={boxX + boxW / 2}
                  y={STAGE_HEIGHT_PX - 16.5}
                  textAnchor="middle"
                  fill="#EEF2F8"
                  fontSize={10}
                  className="font-mono"
                >
                  {draggingHandle
                    ? `LSB ${bands.lsb}u · RSB ${bands.rsb}u · AW ${bands.advanceWidth}u`
                    : activeFocusedAnchor
                      ? `${activeFocusedAnchor.name}: (${activeFocusedAnchor.x}, ${activeFocusedAnchor.y})`
                      : ''}
                </text>
              </g>
            );
          })()}
        </g>

        {/* Top Horizontal UPM Ruler */}
        <rect
          x={LEFT_RULER_W}
          y={0}
          width={viewport.plotW}
          height={TOP_RULER_H}
          fill="#1D2027"
        />
        <line
          x1={LEFT_RULER_W}
          x2={stageWidth}
          y1={TOP_RULER_H}
          y2={TOP_RULER_H}
          stroke="#3A3E47"
          strokeWidth={1}
          shapeRendering="crispEdges"
        />
        {horizontalRuler.ticks.map((tick) => {
          const px = LEFT_RULER_W + tick.positionPx;
          if (px < LEFT_RULER_W || px > stageWidth) return null;
          const tickLen = tick.tier === 'major' ? 9 : tick.tier === 'mid' ? 6 : 3.5;
          const clampedLabelX = Math.max(LEFT_RULER_W + 16, Math.min(stageWidth - 18, px));
          return (
            <g key={`h_${tick.value}`}>
              <line
                x1={px}
                x2={px}
                y1={TOP_RULER_H - tickLen}
                y2={TOP_RULER_H}
                stroke={
                  tick.isZero ? '#8CC63F' : tick.tier === 'major' ? '#8E95A2' : '#4E5563'
                }
                strokeWidth={tick.isZero ? 1.5 : 1}
                shapeRendering="crispEdges"
              />
              {tick.label !== null && (
                <text
                  x={clampedLabelX}
                  y={11}
                  textAnchor="middle"
                  fill={tick.isZero ? '#A3D95B' : '#8E95A2'}
                  fontSize={9}
                  fontWeight={tick.isZero ? 700 : 500}
                  className="font-mono"
                >
                  {tick.label}
                </text>
              )}
            </g>
          );
        })}

        {/* Top Ruler Live Pointer Marker */}
        {pointerFontPos && (
          <polygon
            points={`${fontToPxX(pointerFontPos.x)},${TOP_RULER_H} ${fontToPxX(pointerFontPos.x) - 3.5},${TOP_RULER_H - 5} ${fontToPxX(pointerFontPos.x) + 3.5},${TOP_RULER_H - 5}`}
            fill="#8CC63F"
          />
        )}

        {/* Left Vertical UPM Ruler */}
        <rect
          x={0}
          y={TOP_RULER_H}
          width={LEFT_RULER_W}
          height={viewport.plotH}
          fill="#1D2027"
        />
        <line
          x1={LEFT_RULER_W}
          x2={LEFT_RULER_W}
          y1={TOP_RULER_H}
          y2={STAGE_HEIGHT_PX}
          stroke="#3A3E47"
          strokeWidth={1}
          shapeRendering="crispEdges"
        />
        {verticalRuler.ticks.map((tick) => {
          const py = TOP_RULER_H + tick.positionPx;
          if (py < TOP_RULER_H + 6 || py > STAGE_HEIGHT_PX - 4) return null;
          const tickLen = tick.tier === 'major' ? 8 : tick.tier === 'mid' ? 5 : 3;
          return (
            <g key={`v_${tick.value}`}>
              <line
                x1={LEFT_RULER_W - tickLen}
                x2={LEFT_RULER_W}
                y1={py}
                y2={py}
                stroke={
                  tick.isZero ? '#8CC63F' : tick.tier === 'major' ? '#8E95A2' : '#4E5563'
                }
                strokeWidth={tick.isZero ? 1.5 : 1}
                shapeRendering="crispEdges"
              />
              {tick.label !== null && (
                <text
                  x={LEFT_RULER_W - 10}
                  y={py + 3}
                  textAnchor="end"
                  fill={tick.isZero ? '#A3D95B' : '#8E95A2'}
                  fontSize={9}
                  fontWeight={tick.isZero ? 700 : 500}
                  className="font-mono"
                >
                  {tick.label}
                </text>
              )}
            </g>
          );
        })}

        {/* Top-Left UPM Corner Box */}
        <rect x={0} y={0} width={LEFT_RULER_W} height={TOP_RULER_H} fill="#22262E" />
        <line
          x1={LEFT_RULER_W}
          x2={LEFT_RULER_W}
          y1={0}
          y2={TOP_RULER_H}
          stroke="#3A3E47"
          strokeWidth={1}
          shapeRendering="crispEdges"
        />
        <line
          x1={0}
          x2={LEFT_RULER_W}
          y1={TOP_RULER_H}
          y2={TOP_RULER_H}
          stroke="#3A3E47"
          strokeWidth={1}
          shapeRendering="crispEdges"
        />
        <text
          x={LEFT_RULER_W / 2}
          y={15}
          textAnchor="middle"
          fill="#8E95A2"
          fontSize={9}
          fontWeight={700}
          className="font-mono"
        >
          UPM
        </text>
      </svg>
    </div>
  );
}
