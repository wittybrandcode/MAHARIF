import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from 'react';
import { glyphHasResolvedArtwork } from '../../../domain/componentResolver';
import type {
  KerningCaliperMeasurement,
  KerningSidebearingSpan,
  KerningStageViewport,
} from '../../../domain/kerningStageEngine';
import type { FontMetrics, GlyphDefinition } from '../../../domain/types';
import { useUiLocale } from '../../../i18n/uiLocale';
import { GlyphCompositeLayers } from '../../preview/primitives';
import {
  KerningOpticalCaliperLayer,
  KerningRulerOverlay,
  KerningSidebearingGuidesLayer,
} from '../KerningRulerOverlay';

interface KerningPairSvgStageProps {
  stageSvgRef: RefObject<SVGSVGElement | null>;
  stagePlotContainerRef: RefObject<HTMLDivElement | null>;
  stageWidth: number;
  stageHeightPx: number;
  viewport: KerningStageViewport;
  metrics: FontMetrics;
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  rightName: string;
  leftName: string;
  rightGlyph: GlyphDefinition | null;
  leftGlyph: GlyphDefinition | null;
  rightAw: number;
  leftAw: number;
  rightSpan: KerningSidebearingSpan;
  leftSpan: KerningSidebearingSpan;
  caliper: KerningCaliperMeasurement | null;
  effectiveKern: number;
  isDragging: boolean;
  dragDelta: number;
  dragSource: 'left' | 'right' | 'bridge' | null;
  showCaliper: boolean;
  showSidebearings: boolean;
  pointerFontX: number | null;
  onPointerMove: (e: ReactPointerEvent<SVGSVGElement>) => void;
  onPointerLeave: () => void;
  onStartDragRight: (e: ReactMouseEvent) => void;
  onStartDragLeft: (e: ReactMouseEvent) => void;
  onStartDragBridge: (e: ReactMouseEvent) => void;
  onOpenGlyph: (glyphId: string) => void;
}

export function KerningPairSvgStage({
  stageSvgRef,
  stagePlotContainerRef,
  stageWidth,
  stageHeightPx,
  viewport,
  metrics,
  glyphsById,
  rightName,
  leftName,
  rightGlyph,
  leftGlyph,
  rightAw,
  leftAw,
  rightSpan,
  leftSpan,
  caliper,
  effectiveKern,
  isDragging,
  dragDelta,
  dragSource,
  showCaliper,
  showSidebearings,
  pointerFontX,
  onPointerMove,
  onPointerLeave,
  onStartDragRight,
  onStartDragLeft,
  onStartDragBridge,
  onOpenGlyph,
}: KerningPairSvgStageProps) {
  const { tr } = useUiLocale();

  const fontToPxX = (fx: number) => viewport.seamOriginPxX + fx * viewport.scale;
  const fontToPxY = (fy: number) => viewport.baselinePxY - fy * viewport.scale;

  const renderGlyphArtworkOrSpecimen = (
    glyph: GlyphDefinition | null,
    originFontX: number,
    aw: number,
    isLeftInteractive: boolean,
  ) => {
    const fill = isLeftInteractive ? '#8CC63F' : '#ECEFF4';
    const originPxX = fontToPxX(originFontX);
    const baselinePxY = viewport.baselinePxY;
    const s = viewport.scale;

    if (glyph && glyphHasResolvedArtwork(glyph, glyphsById)) {
      return (
        <g transform={`translate(${originPxX}, ${baselinePxY}) scale(${s}, ${-s})`}>
          <GlyphCompositeLayers glyph={glyph} glyphsById={glyphsById} fill={fill} />
        </g>
      );
    }
    return (
      <text
        x={fontToPxX(originFontX + aw / 2)}
        y={baselinePxY}
        textAnchor="middle"
        direction="rtl"
        fill={isLeftInteractive ? '#8CC63F' : '#B8BEC9'}
        fillOpacity={0.82}
        fontSize={Math.max(24, metrics.unitsPerEm * 0.56 * s)}
        className="font-arabic-specimen"
      >
        {glyph?.referenceDisplay ?? '?'}
      </text>
    );
  };

  const ascPxY = fontToPxY(metrics.ascender);
  const bodyPxY = fontToPxY(metrics.arabicBodyHeight);
  const basePxY = fontToPxY(metrics.baseline);
  const descPxY = fontToPxY(metrics.descender);
  const stageBandHeightPx = Math.max(24, descPxY - ascPxY);

  const rightBoxXPx = fontToPxX(viewport.rightOriginX);
  const rightBoxWPx = rightAw * viewport.scale;
  const leftBoxXPx = fontToPxX(viewport.leftOriginX);
  const leftBoxWPx = leftAw * viewport.scale;

  const seamRightPx = fontToPxX(viewport.rightOriginX);
  const seamLeftPx = fontToPxX(viewport.leftOriginX + leftAw);
  const bridgeLeftPx = Math.min(seamRightPx, seamLeftPx);
  const bridgeWidthPx = Math.abs(seamRightPx - seamLeftPx);
  const seamCenterPx = (seamRightPx + seamLeftPx) / 2;
  const bridgeHitWidthPx = Math.max(26, bridgeWidthPx);
  const bridgeHitXPx = seamCenterPx - bridgeHitWidthPx / 2;

  return (
    <div
      ref={stagePlotContainerRef}
      dir="ltr"
      className="relative w-full h-[348px] bg-surface-canvas overflow-hidden select-none"
    >
      <svg
        ref={stageSvgRef}
        direction="ltr"
        data-testid="kerning-stage-svg"
        width={stageWidth}
        height={stageHeightPx}
        viewBox={`0 0 ${stageWidth} ${stageHeightPx}`}
        className="w-full h-full block select-none [direction:ltr]"
        role="img"
        aria-label={tr(
          `Kerning pair preview ${rightName} and ${leftName}`,
          `معاينة تقارب الزوج ${rightName} و ${leftName}`,
        )}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
      >
        <defs>
          <clipPath id="kerning-stage-plot-clip">
            <rect
              x={viewport.leftRulerW}
              y={viewport.topRulerH}
              width={viewport.plotW}
              height={viewport.plotH}
            />
          </clipPath>
        </defs>

        <rect
          x={viewport.leftRulerW}
          y={viewport.topRulerH}
          width={viewport.plotW}
          height={viewport.plotH}
          fill="#0F1115"
        />

        <g clipPath="url(#kerning-stage-plot-clip)">
          <line
            x1={viewport.leftRulerW}
            y1={ascPxY}
            x2={stageWidth}
            y2={ascPxY}
            stroke="#434B5B"
            strokeOpacity={0.55}
            strokeWidth={1}
            strokeDasharray="3 4"
            shapeRendering="crispEdges"
          />
          <line
            x1={viewport.leftRulerW}
            y1={bodyPxY}
            x2={stageWidth}
            y2={bodyPxY}
            stroke="#8CC63F"
            strokeOpacity={0.28}
            strokeDasharray="4 4"
            strokeWidth={1}
            shapeRendering="crispEdges"
          />
          <line
            x1={viewport.leftRulerW}
            y1={basePxY}
            x2={stageWidth}
            y2={basePxY}
            stroke="#8E95A2"
            strokeOpacity={0.55}
            strokeWidth={1}
            shapeRendering="crispEdges"
          />
          <line
            x1={viewport.leftRulerW}
            y1={descPxY}
            x2={stageWidth}
            y2={descPxY}
            stroke="#434B5B"
            strokeOpacity={0.45}
            strokeWidth={1}
            strokeDasharray="3 4"
            shapeRendering="crispEdges"
          />

          <line
            x1={seamRightPx}
            y1={viewport.topRulerH}
            x2={seamRightPx}
            y2={stageHeightPx}
            stroke="#8CC63F"
            strokeOpacity={0.35}
            strokeWidth={1}
            strokeDasharray="3 3"
            shapeRendering="crispEdges"
          />

          {showSidebearings && (
            <KerningSidebearingGuidesLayer
              viewport={viewport}
              metrics={metrics}
              rightSpan={rightSpan}
              leftSpan={leftSpan}
            />
          )}

          {effectiveKern !== 0 && (
            <rect
              x={bridgeLeftPx}
              y={ascPxY}
              width={Math.max(1.5, bridgeWidthPx)}
              height={stageBandHeightPx}
              fill={
                effectiveKern < 0
                  ? isDragging
                    ? 'rgba(245, 158, 11, 0.22)'
                    : 'rgba(245, 158, 11, 0.13)'
                  : isDragging
                    ? 'rgba(140, 198, 63, 0.22)'
                    : 'rgba(140, 198, 63, 0.12)'
              }
              stroke={effectiveKern < 0 ? '#F59E0B' : '#8CC63F'}
              strokeOpacity={isDragging ? 0.95 : 0.6}
              strokeDasharray="4 3"
              strokeWidth={isDragging ? 1.5 : 1}
              pointerEvents="none"
            />
          )}

          <g
            data-testid="kerning-right-drag-handle"
            onMouseDown={onStartDragRight}
            className="cursor-ew-resize"
          >
            <rect
              x={rightBoxXPx}
              y={ascPxY}
              width={rightBoxWPx}
              height={stageBandHeightPx}
              fill={
                dragSource === 'right'
                  ? 'rgba(236, 239, 244, 0.08)'
                  : 'rgba(255, 255, 255, 0.015)'
              }
              stroke={dragSource === 'right' ? '#DCE0E8' : '#3E4451'}
              strokeWidth={dragSource === 'right' ? 1.5 : 1}
            />
            {renderGlyphArtworkOrSpecimen(rightGlyph, viewport.rightOriginX, rightAw, false)}
            <text
              x={rightBoxXPx + rightBoxWPx / 2}
              y={Math.min(stageHeightPx - 8, descPxY + 16)}
              textAnchor="middle"
              fill="#B8BEC9"
              fontSize={10.5}
              className="font-mono cursor-pointer"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => {
                if (rightGlyph) onOpenGlyph(rightGlyph.id);
              }}
            >
              {rightName}
            </text>
          </g>

          <g
            data-testid="kerning-left-drag-handle"
            onMouseDown={onStartDragLeft}
            className="cursor-ew-resize"
          >
            <rect
              x={leftBoxXPx}
              y={ascPxY}
              width={leftBoxWPx}
              height={stageBandHeightPx}
              fill={
                dragSource === 'left'
                  ? 'rgba(140, 198, 63, 0.12)'
                  : 'rgba(140, 198, 63, 0.045)'
              }
              stroke="#8CC63F"
              strokeOpacity={dragSource === 'left' ? 1 : 0.78}
              strokeWidth={dragSource === 'left' ? 1.75 : 1.25}
            />
            {renderGlyphArtworkOrSpecimen(leftGlyph, viewport.leftOriginX, leftAw, true)}
            <text
              x={leftBoxXPx + leftBoxWPx / 2}
              y={Math.min(stageHeightPx - 8, descPxY + 16)}
              textAnchor="middle"
              fill="#8CC63F"
              fontSize={10.5}
              className="font-mono"
            >
              {leftName}
            </text>
          </g>

          <g
            data-testid="kerning-bridge-drag-handle"
            onMouseDown={onStartDragBridge}
            className="cursor-ew-resize"
          >
            <rect
              x={bridgeHitXPx}
              y={ascPxY}
              width={bridgeHitWidthPx}
              height={stageBandHeightPx}
              fill="transparent"
            />
            <line
              x1={seamCenterPx}
              y1={ascPxY}
              x2={seamCenterPx}
              y2={descPxY}
              stroke={
                dragSource === 'bridge' || isDragging
                  ? '#38BDF8'
                  : effectiveKern < 0
                    ? '#F59E0B'
                    : '#8CC63F'
              }
              strokeOpacity={dragSource === 'bridge' || isDragging ? 0.95 : 0.55}
              strokeWidth={dragSource === 'bridge' || isDragging ? 1.75 : 1.25}
            />
            <rect
              x={seamCenterPx - 14}
              y={Math.max(viewport.topRulerH + 4, ascPxY - 9)}
              width={28}
              height={18}
              fill={isDragging ? '#8CC63F' : '#242830'}
              stroke={isDragging ? '#8CC63F' : '#4A5160'}
              strokeWidth={1}
            />
            <text
              x={seamCenterPx}
              y={Math.max(viewport.topRulerH + 16, ascPxY + 3.5)}
              textAnchor="middle"
              fill={isDragging ? '#14171C' : '#DCE0E8'}
              fontSize={11}
              fontWeight={700}
              className="font-mono"
            >
              ↔
            </text>
          </g>

          {showCaliper && caliper && (
            <KerningOpticalCaliperLayer viewport={viewport} caliper={caliper} />
          )}

          {isDragging && (
            <g data-testid="kerning-drag-badge" pointerEvents="none">
              <rect
                x={viewport.leftRulerW + 10}
                y={stageHeightPx - 30}
                width={dragDelta !== 0 ? 156 : 92}
                height={20}
                fill="#101318"
                fillOpacity={0.96}
                stroke="#8CC63F"
                strokeWidth={1}
              />
              <text
                x={viewport.leftRulerW + 18}
                y={stageHeightPx - 16.5}
                textAnchor="start"
                fill="#8CC63F"
                fontSize={10.5}
                fontWeight={700}
                className="font-mono"
              >
                {effectiveKern > 0 ? `+${effectiveKern}` : effectiveKern}u
                {dragDelta !== 0
                  ? ` (Δ${dragDelta > 0 ? `+${dragDelta}` : dragDelta})`
                  : ''}
              </text>
            </g>
          )}
        </g>

        <KerningRulerOverlay
          viewport={viewport}
          metrics={metrics}
          effectiveKern={effectiveKern}
          isDragging={isDragging}
          pointerFontX={pointerFontX}
        />
      </svg>
    </div>
  );
}
