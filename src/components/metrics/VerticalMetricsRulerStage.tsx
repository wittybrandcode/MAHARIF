import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  computeAdaptiveRulerTicks,
  detectMatchingArabicPreset,
  selectVerticalSpecimenGlyphs,
  snapMetricValue,
  type ArabicMetricPresetId,
  type DraggableVerticalMetricKey,
} from '../../domain/metricsRulerEngine';
import type { FontMetrics, GlyphDefinition } from '../../domain/types';
import { VerticalMetricsCanvas } from './VerticalMetricsCanvas';
import {
  VerticalMetricsSummaryBar,
  VerticalMetricsTopControls,
} from './VerticalMetricsControls';
import {
  BOTTOM_RULER_H,
  computeGuideSpanInfo,
  PLOT_PAD_BOTTOM,
  PLOT_PAD_TOP,
  resolveModifier,
  resolveNonOverlappingTagY,
  RULER_GUTTER_W,
  VERTICAL_GUIDES,
  type StageZoomMode,
} from './verticalMetricsStageHelpers';

interface VerticalMetricsRulerStageProps {
  metrics: FontMetrics;
  glyphs: readonly GlyphDefinition[];
  highlightedField: keyof Omit<FontMetrics, 'unitsPerEm'> | null;
  onHighlightField: (field: keyof Omit<FontMetrics, 'unitsPerEm'> | null) => void;
  onFieldChange: (field: DraggableVerticalMetricKey, nextValue: number) => void;
  onApplyPreset: (nextMetrics: FontMetrics, presetId: ArabicMetricPresetId) => void;
}

export function VerticalMetricsRulerStage({
  metrics,
  glyphs,
  highlightedField,
  onHighlightField,
  onFieldChange,
  onApplyPreset,
}: VerticalMetricsRulerStageProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 520, height: 320 });
  const [zoomMode, setZoomMode] = useState<StageZoomMode>('fit');
  const [showMarkZones, setShowMarkZones] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [hoverFontY, setHoverFontY] = useState<number | null>(null);
  const [dragGuide, setDragGuide] = useState<DraggableVerticalMetricKey | null>(null);
  const [lockedViewport, setLockedViewport] = useState<{
    visMinY: number;
    visMaxY: number;
    pixelsPerUnit: number;
  } | null>(null);

  const metricsRef = useRef(metrics);
  metricsRef.current = metrics;

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 80 && rect.height > 80) {
        setStageSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const specimen = useMemo(
    () => selectVerticalSpecimenGlyphs(glyphs, metrics),
    [glyphs, metrics],
  );

  const activePresetId = useMemo(
    () => detectMatchingArabicPreset(metrics),
    [metrics],
  );

  const plotW = Math.max(120, stageSize.width - RULER_GUTTER_W);
  const plotH = Math.max(140, stageSize.height - BOTTOM_RULER_H);
  const innerPlotH = Math.max(80, plotH - PLOT_PAD_TOP - PLOT_PAD_BOTTOM);

  const computedViewport = useMemo(() => {
    const pad = metrics.unitsPerEm * 0.14;
    const naturalTop = Math.max(
      metrics.topMarkZoneTop,
      metrics.ascender,
      specimen.maxInkY ?? metrics.ascender,
    ) + pad;
    const naturalBottom = Math.min(
      metrics.bottomMarkZoneBottom,
      metrics.descender,
      specimen.minInkY ?? metrics.descender,
    ) - pad;
    const naturalSpan = Math.max(400, naturalTop - naturalBottom);
    const centerY = (naturalTop + naturalBottom) * 0.5;

    let effectiveSpan = naturalSpan;
    if (zoomMode === '100') {
      effectiveSpan = metrics.unitsPerEm * 1.45;
    } else if (zoomMode === '150') {
      effectiveSpan = metrics.unitsPerEm * 0.98;
    }

    const minY = centerY - effectiveSpan * 0.5;
    const maxY = centerY + effectiveSpan * 0.5;
    let ppu = innerPlotH / Math.max(1, maxY - minY);

    if (zoomMode === 'fit' && specimen.hasRealArtwork && specimen.items.length > 0) {
      const gapUnits = Math.round(metrics.unitsPerEm * 0.14);
      const totalAdvance =
        specimen.items.reduce((sum, item) => sum + item.advanceWidth, 0) +
        gapUnits * Math.max(0, specimen.items.length - 1);
      const safeInnerWidth = Math.max(120, plotW - 176);
      if (totalAdvance > 0 && totalAdvance * ppu > safeInnerWidth) {
        const fittedPpu = safeInnerWidth / totalAdvance;
        const clampedPpu = Math.max(ppu * 0.62, fittedPpu);
        const adjustedSpan = innerPlotH / Math.max(1e-5, clampedPpu);
        return {
          visMinY: centerY - adjustedSpan * 0.5,
          visMaxY: centerY + adjustedSpan * 0.5,
          pixelsPerUnit: clampedPpu,
        };
      }
    }

    return { visMinY: minY, visMaxY: maxY, pixelsPerUnit: ppu };
  }, [innerPlotH, metrics, plotW, specimen.hasRealArtwork, specimen.items, specimen.maxInkY, specimen.minInkY, zoomMode]);

  const { visMinY, visMaxY, pixelsPerUnit } = lockedViewport ?? computedViewport;

  const fontYToPlotY = useCallback(
    (fontY: number) => PLOT_PAD_TOP + (visMaxY - fontY) * pixelsPerUnit,
    [pixelsPerUnit, visMaxY],
  );

  const plotYToFontY = useCallback(
    (plotY: number) => visMaxY - (plotY - PLOT_PAD_TOP) / Math.max(1e-5, pixelsPerUnit),
    [pixelsPerUnit, visMaxY],
  );

  const verticalRuler = useMemo(
    () =>
      computeAdaptiveRulerTicks(visMinY, visMaxY, innerPlotH, {
        minMajorPx: 42,
        invertedY: true,
        unitsPerEm: metrics.unitsPerEm,
      }),
    [innerPlotH, metrics.unitsPerEm, visMaxY, visMinY],
  );

  const horizSpanUnits = plotW / Math.max(1e-5, pixelsPerUnit);
  const visMinX = -horizSpanUnits * 0.5;
  const visMaxX = horizSpanUnits * 0.5;

  const horizontalRuler = useMemo(
    () =>
      computeAdaptiveRulerTicks(visMinX, visMaxX, plotW, {
        minMajorPx: 68,
        invertedY: false,
        unitsPerEm: metrics.unitsPerEm,
      }),
    [metrics.unitsPerEm, plotW, visMaxX, visMinX],
  );

  const visibleGuides = useMemo(
    () => VERTICAL_GUIDES.filter((g) => showMarkZones || !g.isMarkZone),
    [showMarkZones],
  );

  const activeGuideKey: DraggableVerticalMetricKey | null = useMemo(() => {
    if (dragGuide) return dragGuide;
    if (highlightedField && VERTICAL_GUIDES.some((g) => g.key === highlightedField)) {
      return highlightedField as DraggableVerticalMetricKey;
    }
    return null;
  }, [dragGuide, highlightedField]);

  const activeSpan = useMemo(
    () => (activeGuideKey ? computeGuideSpanInfo(activeGuideKey, metrics) : null),
    [activeGuideKey, metrics],
  );

  const relaxedTagYMap = useMemo(() => {
    const minY = 24;
    const maxY = Math.max(minY + 20, plotH - 12);
    const leftItems = visibleGuides
      .filter((g) => g.handleSide === 'left')
      .map((g) => ({ key: g.key, trueY: fontYToPlotY(metrics[g.key]) }));
    const rightItems = visibleGuides
      .filter((g) => g.handleSide === 'right')
      .map((g) => ({ key: g.key, trueY: fontYToPlotY(metrics[g.key]) }));

    const merged = new Map<DraggableVerticalMetricKey, number>();
    resolveNonOverlappingTagY(leftItems, 23, minY, maxY).forEach((y, k) => merged.set(k, y));
    resolveNonOverlappingTagY(rightItems, 23, minY, maxY).forEach((y, k) => merged.set(k, y));
    return merged;
  }, [fontYToPlotY, metrics, plotH, visibleGuides]);

  useEffect(() => {
    if (!dragGuide) return;

    const handlePointerMove = (e: PointerEvent) => {
      const host = hostRef.current;
      if (!host) return;
      const rect = host.getBoundingClientRect();
      const relY = e.clientY - rect.top;
      const rawFontY = plotYToFontY(relY);
      const modifier = resolveModifier(e.shiftKey, e.altKey);
      const snapped = snapMetricValue(rawFontY, dragGuide, metricsRef.current, modifier);
      setHoverFontY(snapped);
      onFieldChange(dragGuide, snapped);
    };

    const handlePointerUp = () => {
      setDragGuide(null);
      setLockedViewport(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [dragGuide, onFieldChange, plotYToFontY]);

  const handleStartGuideDrag = (
    key: DraggableVerticalMetricKey,
    e: ReactPointerEvent<SVGGElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setLockedViewport(computedViewport);
    setDragGuide(key);
    onHighlightField(key);
    setHoverFontY(metrics[key]);
  };

  const handleGuideKeyDown = (
    key: DraggableVerticalMetricKey,
    e: ReactKeyboardEvent<SVGGElement>,
  ) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const delta = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : e.altKey ? 1 : 5);
    const modifier = resolveModifier(e.shiftKey, e.altKey);
    const next = snapMetricValue(metrics[key] + delta, key, metrics, modifier);
    onFieldChange(key, next);
  };

  const specimenLayout = useMemo(() => {
    if (!specimen.hasRealArtwork || specimen.items.length === 0) return [];
    const gapUnits = Math.round(metrics.unitsPerEm * 0.14);
    const totalAdvance =
      specimen.items.reduce((sum, item) => sum + item.advanceWidth, 0) +
      gapUnits * Math.max(0, specimen.items.length - 1);

    let cursorRight = totalAdvance * 0.5;
    return specimen.items.map((item) => {
      const originFontX = cursorRight - item.advanceWidth;
      cursorRight = originFontX - gapUnits;
      return { item, originFontX };
    });
  }, [metrics.unitsPerEm, specimen.hasRealArtwork, specimen.items]);

  const trackedRulerY = dragGuide !== null ? metrics[dragGuide] : hoverFontY;
  const trackedRulerPx = trackedRulerY !== null ? fontYToPlotY(trackedRulerY) : null;
  const totalEmSpan = metrics.ascender - metrics.descender;
  const bodyRatioPct =
    metrics.ascender > 0 ? Math.round((metrics.arabicBodyHeight / metrics.ascender) * 100) : 0;

  return (
    <div
      data-testid="vertical-metrics-ruler-stage"
      className="h-full flex flex-col gap-2 min-w-0"
    >
      <VerticalMetricsTopControls
        metrics={metrics}
        activePresetId={activePresetId}
        zoomMode={zoomMode}
        showMarkZones={showMarkZones}
        showGrid={showGrid}
        onApplyPreset={onApplyPreset}
        onChangeZoomMode={setZoomMode}
        onToggleMarkZones={() => setShowMarkZones((v) => !v)}
        onToggleGrid={() => setShowGrid((v) => !v)}
      />

      <VerticalMetricsCanvas
        hostRef={hostRef}
        stageSize={stageSize}
        plotW={plotW}
        plotH={plotH}
        pixelsPerUnit={pixelsPerUnit}
        metrics={metrics}
        specimen={specimen}
        specimenLayout={specimenLayout}
        verticalRuler={verticalRuler}
        horizontalRuler={horizontalRuler}
        visibleGuides={visibleGuides}
        relaxedTagYMap={relaxedTagYMap}
        activeGuideKey={activeGuideKey}
        activeSpan={activeSpan}
        dragGuide={dragGuide}
        showMarkZones={showMarkZones}
        showGrid={showGrid}
        trackedRulerY={trackedRulerY}
        trackedRulerPx={trackedRulerPx}
        fontYToPlotY={fontYToPlotY}
        plotYToFontY={plotYToFontY}
        onHoverFontYChange={setHoverFontY}
        onHighlightField={onHighlightField}
        onStartGuideDrag={handleStartGuideDrag}
        onGuideKeyDown={handleGuideKeyDown}
      />

      <VerticalMetricsSummaryBar
        totalEmSpan={totalEmSpan}
        bodyRatioPct={bodyRatioPct}
        specimen={specimen}
      />
    </div>
  );
}
