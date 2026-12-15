import { useMemo } from 'react';
import type {
  KerningCaliperMeasurement,
  KerningSidebearingSpan,
  KerningStageViewport,
} from '../../domain/kerningStageEngine';
import { computeAdaptiveRulerTicks } from '../../domain/metricsRulerEngine';
import type { FontMetrics } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';

interface KerningRulerAxesProps {
  viewport: KerningStageViewport;
  metrics: FontMetrics;
  effectiveKern: number;
  isDragging: boolean;
  pointerFontX: number | null;
}

/**
 * Calibrated Top Horizontal UPM Ruler (zeroed at the kerning seam `rightOriginX = 0u`)
 * and Left Vertical UPM Ruler (`Ascender / Body / Baseline / Descender`),
 * rendered in exact 1:1 CSS pixels inside an LTR SVG coordinate frame.
 */
export function KerningRulerOverlay({
  viewport,
  metrics,
  effectiveKern,
  isDragging,
  pointerFontX,
}: KerningRulerAxesProps) {
  const horizontalRuler = useMemo(
    () =>
      computeAdaptiveRulerTicks(viewport.rulerXMin, viewport.rulerXMax, viewport.plotW, {
        minMajorPx: 58,
        invertedY: false,
        unitsPerEm: metrics.unitsPerEm,
      }),
    [metrics.unitsPerEm, viewport.plotW, viewport.rulerXMax, viewport.rulerXMin],
  );

  const verticalRuler = useMemo(
    () =>
      computeAdaptiveRulerTicks(viewport.rulerYMin, viewport.rulerYMax, viewport.plotH, {
        minMajorPx: 44,
        invertedY: true,
        unitsPerEm: metrics.unitsPerEm,
      }),
    [metrics.unitsPerEm, viewport.plotH, viewport.rulerYMax, viewport.rulerYMin],
  );

  const fontToPxX = (fx: number) => viewport.seamOriginPxX + fx * viewport.scale;
  const fontToPxY = (fy: number) => viewport.baselinePxY - fy * viewport.scale;

  const seam0PxX = fontToPxX(0);
  const shiftedSeamPxX = fontToPxX(-effectiveKern);
  const kernSpanLeftPx = Math.min(seam0PxX, shiftedSeamPxX);
  const kernSpanWidthPx = Math.abs(shiftedSeamPxX - seam0PxX);

  const ascY = fontToPxY(metrics.ascender);
  const bodyY = fontToPxY(metrics.arabicBodyHeight);
  const descY = fontToPxY(metrics.descender);

  return (
    <g data-testid="kerning-ruler-overlay" className="pointer-events-none select-none">
      {/* Top Horizontal UPM Ruler (0u = Seam between Right & Left glyphs) */}
      <rect
        x={viewport.leftRulerW}
        y={0}
        width={viewport.plotW}
        height={viewport.topRulerH}
        fill="#1D2027"
      />

      {/* Active kerning displacement bar embedded directly in the top ruler */}
      {effectiveKern !== 0 && kernSpanWidthPx > 0.5 && (
        <rect
          x={Math.max(viewport.leftRulerW, kernSpanLeftPx)}
          y={viewport.topRulerH - 5}
          width={Math.max(
            0,
            Math.min(viewport.stageWidth, kernSpanLeftPx + kernSpanWidthPx) -
              Math.max(viewport.leftRulerW, kernSpanLeftPx),
          )}
          height={5}
          fill={effectiveKern < 0 ? '#F59E0B' : '#8CC63F'}
          fillOpacity={isDragging ? 0.92 : 0.62}
        />
      )}

      <line
        x1={viewport.leftRulerW}
        x2={viewport.stageWidth}
        y1={viewport.topRulerH}
        y2={viewport.topRulerH}
        stroke="#3A3E47"
        strokeWidth={1}
        shapeRendering="crispEdges"
      />

      {horizontalRuler.ticks.map((tick) => {
        const px = viewport.leftRulerW + tick.positionPx;
        if (px < viewport.leftRulerW || px > viewport.stageWidth) return null;
        const tickLen = tick.tier === 'major' ? 9 : tick.tier === 'mid' ? 6 : 3.5;
        const clampedLabelX = Math.max(
          viewport.leftRulerW + 16,
          Math.min(viewport.stageWidth - 18, px),
        );
        return (
          <g key={`kh_${tick.value}`}>
            <line
              x1={px}
              x2={px}
              y1={viewport.topRulerH - tickLen}
              y2={viewport.topRulerH}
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

      {/* Live Kerning Shift Marker on Top Ruler */}
      {(effectiveKern !== 0 || isDragging) &&
        shiftedSeamPxX >= viewport.leftRulerW &&
        shiftedSeamPxX <= viewport.stageWidth && (
          <polygon
            points={`${shiftedSeamPxX},${viewport.topRulerH} ${shiftedSeamPxX - 4},${viewport.topRulerH - 6} ${shiftedSeamPxX + 4},${viewport.topRulerH - 6}`}
            fill={effectiveKern < 0 ? '#F59E0B' : '#8CC63F'}
          />
        )}

      {/* Live Pointer Marker on Top Ruler */}
      {pointerFontX !== null &&
        fontToPxX(pointerFontX) >= viewport.leftRulerW &&
        fontToPxX(pointerFontX) <= viewport.stageWidth && (
          <line
            x1={fontToPxX(pointerFontX)}
            x2={fontToPxX(pointerFontX)}
            y1={viewport.topRulerH - 8}
            y2={viewport.topRulerH}
            stroke="#38BDF8"
            strokeWidth={1.2}
          />
        )}

      {/* Left Vertical UPM Ruler */}
      <rect
        x={0}
        y={viewport.topRulerH}
        width={viewport.leftRulerW}
        height={viewport.plotH}
        fill="#1D2027"
      />
      <line
        x1={viewport.leftRulerW}
        x2={viewport.leftRulerW}
        y1={viewport.topRulerH}
        y2={viewport.stageHeight}
        stroke="#3A3E47"
        strokeWidth={1}
        shapeRendering="crispEdges"
      />

      {/* Metric highlight ticks on vertical ruler edge (Asc / Body / Desc) */}
      {[
        { y: ascY, color: '#94A3B8' },
        { y: bodyY, color: '#8CC63F' },
        { y: descY, color: '#94A3B8' },
      ].map((mTick, idx) =>
        mTick.y >= viewport.topRulerH && mTick.y <= viewport.stageHeight ? (
          <line
            key={`vm_${idx}`}
            x1={viewport.leftRulerW - 4}
            x2={viewport.leftRulerW}
            y1={mTick.y}
            y2={mTick.y}
            stroke={mTick.color}
            strokeWidth={1.5}
            shapeRendering="crispEdges"
          />
        ) : null,
      )}

      {verticalRuler.ticks.map((tick) => {
        const py = viewport.topRulerH + tick.positionPx;
        if (py < viewport.topRulerH + 6 || py > viewport.stageHeight - 4) return null;
        const tickLen = tick.tier === 'major' ? 8 : tick.tier === 'mid' ? 5 : 3;
        return (
          <g key={`kv_${tick.value}`}>
            <line
              x1={viewport.leftRulerW - tickLen}
              x2={viewport.leftRulerW}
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
                x={viewport.leftRulerW - 10}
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

      {/* Top-Left Corner UPM Badge */}
      <rect
        x={0}
        y={0}
        width={viewport.leftRulerW}
        height={viewport.topRulerH}
        fill="#22262E"
      />
      <line
        x1={viewport.leftRulerW}
        x2={viewport.leftRulerW}
        y1={0}
        y2={viewport.topRulerH}
        stroke="#3A3E47"
        strokeWidth={1}
        shapeRendering="crispEdges"
      />
      <line
        x1={0}
        x2={viewport.leftRulerW}
        y1={viewport.topRulerH}
        y2={viewport.topRulerH}
        stroke="#3A3E47"
        strokeWidth={1}
        shapeRendering="crispEdges"
      />
      <text
        x={viewport.leftRulerW / 2}
        y={15}
        textAnchor="middle"
        fill="#8E95A2"
        fontSize={9}
        fontWeight={700}
        className="font-mono"
      >
        UPM
      </text>
    </g>
  );
}

interface KerningSidebearingGuidesProps {
  viewport: KerningStageViewport;
  metrics: FontMetrics;
  rightSpan: KerningSidebearingSpan;
  leftSpan: KerningSidebearingSpan;
}

/**
 * Renders subtle LSB/RSB shaded sidebearing strips for both glyphs on the Kerning Stage
 * so the designer can distinguish natural glyph sidebearings from kerning adjustments.
 */
export function KerningSidebearingGuidesLayer({
  viewport,
  metrics,
  rightSpan,
  leftSpan,
}: KerningSidebearingGuidesProps) {
  const fontToPxX = (fx: number) => viewport.seamOriginPxX + fx * viewport.scale;
  const ascY = viewport.baselinePxY - metrics.ascender * viewport.scale;
  const descY = viewport.baselinePxY - metrics.descender * viewport.scale;
  const bandH = Math.max(24, descY - ascY);

  const renderSpanBands = (span: KerningSidebearingSpan, prefix: string, accent: string) => {
    const originPx = fontToPxX(span.originX);
    const inkMinPx = fontToPxX(span.inkMinX);
    const inkMaxPx = fontToPxX(span.inkMaxX);
    const awEndPx = fontToPxX(span.originX + span.advanceWidth);

    const lsbX = Math.min(originPx, inkMinPx);
    const lsbW = Math.abs(inkMinPx - originPx);
    const rsbX = Math.min(inkMaxPx, awEndPx);
    const rsbW = Math.abs(awEndPx - inkMaxPx);

    return (
      <g key={prefix}>
        {lsbW > 0.5 && (
          <rect
            x={lsbX}
            y={ascY}
            width={lsbW}
            height={bandH}
            fill={span.lsb < 0 ? '#F87171' : accent}
            fillOpacity={span.lsb < 0 ? 0.16 : 0.08}
          />
        )}
        {rsbW > 0.5 && (
          <rect
            x={rsbX}
            y={ascY}
            width={rsbW}
            height={bandH}
            fill={span.rsb < 0 ? '#F87171' : accent}
            fillOpacity={span.rsb < 0 ? 0.16 : 0.08}
          />
        )}
        <line
          x1={inkMinPx}
          x2={inkMinPx}
          y1={ascY}
          y2={descY}
          stroke={accent}
          strokeOpacity={0.35}
          strokeWidth={1}
          strokeDasharray="2 3"
        />
        <line
          x1={inkMaxPx}
          x2={inkMaxPx}
          y1={ascY}
          y2={descY}
          stroke={accent}
          strokeOpacity={0.35}
          strokeWidth={1}
          strokeDasharray="2 3"
        />
      </g>
    );
  };

  return (
    <g data-testid="kerning-sidebearing-guides" className="pointer-events-none">
      {renderSpanBands(rightSpan, 'right', '#38BDF8')}
      {renderSpanBands(leftSpan, 'left', '#8CC63F')}
    </g>
  );
}

interface KerningOpticalCaliperProps {
  viewport: KerningStageViewport;
  caliper: KerningCaliperMeasurement;
}

/**
 * Live Optical Ink Caliper rendered directly at `contactY` between the closest opposing contours
 * of the Right and Left glyphs, switching instantly to alert red on ink collision (`< 0u`).
 */
export function KerningOpticalCaliperLayer({
  viewport,
  caliper,
}: KerningOpticalCaliperProps) {
  const { locale, tr } = useUiLocale();

  const fontToPxX = (fx: number) => viewport.seamOriginPxX + fx * viewport.scale;
  const fontToPxY = (fy: number) => viewport.baselinePxY - fy * viewport.scale;

  const leftPx = fontToPxX(caliper.leftInkX);
  const rightPx = fontToPxX(caliper.rightInkX);
  const yPx = Math.max(
    viewport.topRulerH + 34,
    Math.min(viewport.stageHeight - 26, fontToPxY(caliper.contactY)),
  );

  const isCollision = caliper.classification === 'collision';
  const color = isCollision
    ? '#F87171'
    : caliper.classification === 'tight'
      ? '#FBBF24'
      : caliper.classification === 'loose'
        ? '#38BDF8'
        : '#8CC63F';

  const minX = Math.min(leftPx, rightPx);
  const maxX = Math.max(leftPx, rightPx);
  const spanPx = maxX - minX;
  const midX = (leftPx + rightPx) / 2;

  const signedGap = `\u2066${caliper.minGapUnits}u\u2069`;
  const labelText = isCollision
    ? locale === 'ar'
      ? `تصادم ${signedGap}`
      : `Collision ${signedGap}`
    : caliper.isEstimated
      ? locale === 'ar'
        ? `فجوة: ${signedGap}`
        : `Gap: ${signedGap}`
      : tr(`Ink gap: ${signedGap}`, `فجوة الحبر: ${signedGap}`);

  const visibleCharCount = labelText.replace(/[\u2066\u2069]/g, '').length;
  const badgeW = Math.max(92, Math.round(visibleCharCount * 7.2 + 20));
  const badgeH = 20;
  const badgeX = Math.max(
    viewport.leftRulerW + 8,
    Math.min(viewport.stageWidth - badgeW - 8, midX - badgeW / 2),
  );
  const badgeY = Math.max(viewport.topRulerH + 28, yPx - 28);

  return (
    <g
      data-testid="kerning-optical-caliper"
      data-classification={caliper.classification}
      data-gap-units={caliper.minGapUnits}
      className="pointer-events-none select-none"
    >
      {/* Collision overlap band */}
      {isCollision && spanPx > 0.5 && (
        <rect
          x={minX}
          y={yPx - 14}
          width={spanPx}
          height={28}
          fill="#F87171"
          fillOpacity={0.2}
        />
      )}

      {/* Horizontal double-headed caliper bar */}
      <line
        x1={minX}
        x2={maxX}
        y1={yPx}
        y2={yPx}
        stroke={color}
        strokeWidth={1.75}
      />

      {/* Vertical contact end-stops at both ink edges */}
      <line
        x1={leftPx}
        x2={leftPx}
        y1={yPx - 7}
        y2={yPx + 7}
        stroke={color}
        strokeWidth={1.75}
      />
      <line
        x1={rightPx}
        x2={rightPx}
        y1={yPx - 7}
        y2={yPx + 7}
        stroke={color}
        strokeWidth={1.75}
      />

      {/* Arrowheads when span is wide enough */}
      {spanPx >= 14 && (
        <>
          <polygon
            points={`${minX},${yPx} ${minX + 5},${yPx - 3} ${minX + 5},${yPx + 3}`}
            fill={color}
          />
          <polygon
            points={`${maxX},${yPx} ${maxX - 5},${yPx - 3} ${maxX - 5},${yPx + 3}`}
            fill={color}
          />
        </>
      )}

      {/* Connector stem from caliper midpoint to readout tag */}
      <line
        x1={midX}
        x2={midX}
        y1={badgeY + badgeH}
        y2={yPx}
        stroke={color}
        strokeOpacity={0.6}
        strokeWidth={1}
        strokeDasharray="2 2"
      />

      {/* Crisp dark-backed caliper readout tag */}
      <rect
        x={badgeX}
        y={badgeY}
        width={badgeW}
        height={badgeH}
        fill="#101318"
        fillOpacity={0.95}
        stroke={color}
        strokeWidth={1}
      />
      <text
        x={badgeX + badgeW / 2}
        y={badgeY + 13.5}
        textAnchor="middle"
        direction={locale === 'ar' ? 'rtl' : 'ltr'}
        fill={color}
        fontSize={10}
        fontWeight={700}
        className="font-mono"
      >
        {labelText}
      </text>
    </g>
  );
}
