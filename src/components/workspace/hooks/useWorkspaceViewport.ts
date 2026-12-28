import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { buildGlyphLookupMap } from '../../../domain/componentResolver';
import {
  computeAdaptiveTickStep,
  resolveZoomAdaptiveGrid,
} from '../../../domain/fontUnits';
import type { BoundingBox, FontProject, GlyphDefinition, Guide } from '../../../domain/types';
import {
  computeFitGlyphViewport,
  computeFitWidthViewport,
  computeHundredPercentViewport,
  fontToScreen,
  getReferencePixelsPerUnit,
  screenToFont,
  zoomViewportAtPoint,
  type ScaleHandle,
  type WorkspaceViewport,
} from '../../../domain/workspaceEngine';
import { computeWheelViewportUpdate } from '../../../domain/workspace/viewportWheelMath';
import { resolveLiveWordNeighbors } from '../../../domain/workspace/workspaceNeighborContext';
import { getCurrentStudioPreferences } from '../../../state/StudioPreferencesContext';
import { buildMetricReferenceLines } from '../workspaceTypes';

interface UseWorkspaceViewportParams {
  project: FontProject;
  rawGlyph: GlyphDefinition | null;
  glyph: GlyphDefinition | null;
  transformedBounds: BoundingBox | null;
  showContextPreview: boolean;
  liveWordText?: string;
  onGlyphContextChanged: (rawGlyph: GlyphDefinition) => void;
  onClearContextMenu: () => void;
}

export function useWorkspaceViewport({
  project,
  rawGlyph,
  glyph,
  transformedBounds,
  showContextPreview,
  liveWordText,
  onGlyphContextChanged,
  onClearContextMenu,
}: UseWorkspaceViewportParams) {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 880, height: 620 });
  const [viewport, setViewport] = useState<WorkspaceViewport>(() => ({
    originScreenX: 280,
    originScreenY: 430,
    pixelsPerUnit: getReferencePixelsPerUnit(project.metrics.unitsPerEm),
  }));
  const viewportInitKeyRef = useRef<string | null>(null);
  const onGlyphContextChangedRef = useRef(onGlyphContextChanged);
  onGlyphContextChangedRef.current = onGlyphContextChanged;

  // Measure canvas container cleanly via ResizeObserver
  useEffect(() => {
    const el = canvasHostRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 60 && rect.height > 60) {
        setCanvasSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();

    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );

  // Auto-fit viewport on first mount or when switching glyph slots / UPM
  useEffect(() => {
    if (!rawGlyph) return;
    const initKey = `${project.id}:${rawGlyph.id}:${project.metrics.unitsPerEm}`;
    if (viewportInitKeyRef.current !== initKey) {
      viewportInitKeyRef.current = initKey;
      setViewport(
        computeFitGlyphViewport(
          canvasSize.width,
          canvasSize.height,
          project.metrics,
          rawGlyph,
          glyphsById,
        ),
      );
      onGlyphContextChangedRef.current(rawGlyph);
    }
  }, [rawGlyph, project.id, project.metrics, glyphsById, canvasSize.width, canvasSize.height]);

  const m = project.metrics;

  const zoomPercent = Math.round(
    (viewport.pixelsPerUnit / getReferencePixelsPerUnit(m.unitsPerEm)) * 100,
  );

  const handleZoomByFactor = useCallback(
    (factor: number) => {
      setViewport((prev) =>
        zoomViewportAtPoint(
          prev,
          prev.pixelsPerUnit * factor,
          canvasSize.width / 2,
          canvasSize.height / 2,
          m.unitsPerEm,
        ),
      );
    },
    [canvasSize.height, canvasSize.width, m.unitsPerEm],
  );

  const handleFitGlyph = useCallback(() => {
    if (!glyph) return;
    setViewport(computeFitGlyphViewport(canvasSize.width, canvasSize.height, m, glyph, glyphsById));
  }, [canvasSize.height, canvasSize.width, glyph, glyphsById, m]);

  const handleFitWidth = useCallback(() => {
    if (!glyph) return;
    setViewport(computeFitWidthViewport(canvasSize.width, canvasSize.height, m, glyph, glyphsById));
  }, [canvasSize.height, canvasSize.width, glyph, glyphsById, m]);

  const handleZoomHundredPercent = useCallback(() => {
    if (!glyph) return;
    setViewport(computeHundredPercentViewport(canvasSize.width, canvasSize.height, m, glyph));
  }, [canvasSize.height, canvasSize.width, glyph, m]);

  const handleWheelZoom = (e: ReactWheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    onClearContextMenu();
    const rect = canvasHostRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const invertWheelZoom = getCurrentStudioPreferences().canvas.invertWheelZoom;
    setViewport((prev) =>
      computeWheelViewportUpdate({
        viewport: prev,
        deltaX: e.deltaX,
        deltaY: e.deltaY,
        deltaMode: e.deltaMode,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        pointerScreenX: sx,
        pointerScreenY: sy,
        unitsPerEm: m.unitsPerEm,
        invertWheelZoom,
      }).viewport,
    );
  };

  // Adaptive ruler & grid calculations
  const { majorStep, minorStep } = computeAdaptiveTickStep(viewport.pixelsPerUnit);
  const topLeftFont = screenToFont(viewport, 0, 0);
  const bottomRightFont = screenToFont(viewport, canvasSize.width, canvasSize.height);
  const visMinX = Math.min(topLeftFont.x, bottomRightFont.x);
  const visMaxX = Math.max(topLeftFont.x, bottomRightFont.x);
  const visMinY = Math.min(topLeftFont.y, bottomRightFont.y);
  const visMaxY = Math.max(topLeftFont.y, bottomRightFont.y);

  const horizontalTicks = useMemo(
    () => computeRulerTicks(viewport, visMinX, visMaxX, majorStep, minorStep, 'x'),
    [majorStep, minorStep, viewport, visMaxX, visMinX],
  );

  const verticalTicks = useMemo(
    () => computeRulerTicks(viewport, visMinY, visMaxY, majorStep, minorStep, 'y'),
    [majorStep, minorStep, viewport, visMaxY, visMinY],
  );

  const gridLines = useMemo(() => {
    if (!project.snapPreferences.showGrid) return { x: [], y: [] };
    const { majorStep: major, minorStep: minor, centerOffset, microStep } =
      resolveZoomAdaptiveGrid(
        project.snapPreferences.gridSpacing,
        project.snapPreferences.gridSubdivisions,
        viewport.pixelsPerUnit,
      );
    const microPx = microStep !== null ? microStep * viewport.pixelsPerUnit : 0;
    const minorPx = minor * viewport.pixelsPerUnit;
    const midPx = centerOffset !== null ? centerOffset * viewport.pixelsPerUnit : 0;
    const step =
      microStep !== null && microPx >= 10
        ? microStep
        : minorPx >= 7
          ? minor
          : centerOffset !== null && midPx >= 7
            ? centerOffset
            : major;

    const classifyTier = (pos: number): 'major' | 'mid' | 'minor' | 'micro' => {
      const modMajor = ((pos % major) + major) % major;
      if (modMajor === 0) return 'major';
      if (centerOffset !== null && modMajor === centerOffset) return 'mid';
      const modMinor = ((pos % minor) + minor) % minor;
      if (modMinor === 0) return 'minor';
      return 'micro';
    };

    const xLines: Array<{
      pos: number;
      screen: number;
      major: boolean;
      tier: 'major' | 'mid' | 'minor' | 'micro';
    }> = [];
    const yLines: Array<{
      pos: number;
      screen: number;
      major: boolean;
      tier: 'major' | 'mid' | 'minor' | 'micro';
    }> = [];

    const sx = Math.floor(visMinX / step) * step;
    const ex = Math.ceil(visMaxX / step) * step;
    for (let v = sx; v <= ex && xLines.length < 320; v += step) {
      const tier = classifyTier(v);
      xLines.push({
        pos: v,
        screen: fontToScreen(viewport, v, 0).x,
        major: tier === 'major',
        tier,
      });
    }

    const sy = Math.floor(visMinY / step) * step;
    const ey = Math.ceil(visMaxY / step) * step;
    for (let v = sy; v <= ey && yLines.length < 320; v += step) {
      const tier = classifyTier(v);
      yLines.push({
        pos: v,
        screen: fontToScreen(viewport, 0, v).y,
        major: tier === 'major',
        tier,
      });
    }

    return { x: xLines, y: yLines };
  }, [
    project.snapPreferences.gridSpacing,
    project.snapPreferences.gridSubdivisions,
    project.snapPreferences.showGrid,
    viewport,
    visMaxX,
    visMaxY,
    visMinX,
    visMinY,
  ]);

  const contextualNeighbors = useMemo(() => {
    if (!glyph || !showContextPreview) {
      return {
        rightNeighbor: null,
        leftNeighbor: null,
        rightShiftX: null,
        leftShiftX: null,
        source: 'auto_fallback' as const,
      };
    }
    return resolveLiveWordNeighbors(project, glyph, liveWordText);
  }, [glyph, liveWordText, project, showContextPreview]);

  const metricLines = useMemo(() => buildMetricReferenceLines(m), [m]);

  const originScreen = fontToScreen(viewport, 0, 0);
  const awScreenX = glyph ? fontToScreen(viewport, glyph.metrics.advanceWidth, 0).x : originScreen.x;
  const lsbScreenX = glyph
    ? fontToScreen(viewport, glyph.metrics.leftSideBearing, 0).x
    : originScreen.x;
  const rsbScreenX = glyph
    ? fontToScreen(
        viewport,
        glyph.metrics.advanceWidth - glyph.metrics.rightSideBearing,
        0,
      ).x
    : originScreen.x;
  const ascenderY = fontToScreen(viewport, 0, m.ascender).y;
  const descenderY = fontToScreen(viewport, 0, m.descender).y;
  const topMarkTopY = fontToScreen(viewport, 0, m.topMarkZoneTop).y;
  const topMarkBottomY = fontToScreen(viewport, 0, m.topMarkZoneBottom).y;
  const bottomMarkTopY = fontToScreen(viewport, 0, m.bottomMarkZoneTop).y;
  const bottomMarkBottomY = fontToScreen(viewport, 0, m.bottomMarkZoneBottom).y;

  const { outlineScreenBox, handlePositions } = computeOutlineScreenBoxAndHandles(
    viewport,
    transformedBounds,
  );

  return {
    canvasHostRef,
    canvasSize,
    viewport,
    setViewport: setViewport as Dispatch<SetStateAction<WorkspaceViewport>>,
    zoomPercent,
    handleZoomByFactor,
    handleFitGlyph,
    handleFitWidth,
    handleZoomHundredPercent,
    handleWheelZoom,
    horizontalTicks,
    verticalTicks,
    gridLines,
    contextualNeighbors,
    metricLines,
    originScreen,
    awScreenX,
    lsbScreenX,
    rsbScreenX,
    ascenderY,
    descenderY,
    topMarkTopY,
    topMarkBottomY,
    bottomMarkTopY,
    bottomMarkBottomY,
    outlineScreenBox,
    handlePositions,
  };
}

export function computeRulerTicks(
  viewport: WorkspaceViewport,
  visMin: number,
  visMax: number,
  majorStep: number,
  minorStep: number,
  axis: 'x',
): Array<{ fontX: number; screenX: number; tier: 'major' | 'mid' | 'minor' }>;
export function computeRulerTicks(
  viewport: WorkspaceViewport,
  visMin: number,
  visMax: number,
  majorStep: number,
  minorStep: number,
  axis: 'y',
): Array<{ fontY: number; screenY: number; tier: 'major' | 'mid' | 'minor' }>;
export function computeRulerTicks(
  viewport: WorkspaceViewport,
  visMin: number,
  visMax: number,
  majorStep: number,
  minorStep: number,
  axis: 'x' | 'y',
) {
  const start = Math.floor(visMin / minorStep) * minorStep;
  const end = Math.ceil(visMax / minorStep) * minorStep;
  const halfStep = majorStep / 2;
  if (axis === 'x') {
    const ticks: Array<{ fontX: number; screenX: number; tier: 'major' | 'mid' | 'minor' }> = [];
    for (let v = start; v <= end && ticks.length < 400; v += minorStep) {
      const rounded = Math.round(v * 1000) / 1000;
      const major = Math.abs(rounded % majorStep) < 1e-4;
      const mid = !major && Math.abs(rounded % halfStep) < 1e-4;
      ticks.push({
        fontX: rounded,
        screenX: fontToScreen(viewport, rounded, 0).x,
        tier: major ? 'major' : mid ? 'mid' : 'minor',
      });
    }
    return ticks;
  }
  const ticks: Array<{ fontY: number; screenY: number; tier: 'major' | 'mid' | 'minor' }> = [];
  for (let v = start; v <= end && ticks.length < 400; v += minorStep) {
    const rounded = Math.round(v * 1000) / 1000;
    const major = Math.abs(rounded % majorStep) < 1e-4;
    const mid = !major && Math.abs(rounded % halfStep) < 1e-4;
    ticks.push({
      fontY: rounded,
      screenY: fontToScreen(viewport, 0, rounded).y,
      tier: major ? 'major' : mid ? 'mid' : 'minor',
    });
  }
  return ticks;
}

export function computeOutlineScreenBoxAndHandles(
  viewport: WorkspaceViewport,
  transformedBounds: BoundingBox | null,
): {
  outlineScreenBox: { x: number; y: number; width: number; height: number } | null;
  handlePositions: Array<{ handle: ScaleHandle; cx: number; cy: number }>;
} {
  if (!transformedBounds) {
    return { outlineScreenBox: null, handlePositions: [] };
  }
  const tl = fontToScreen(viewport, transformedBounds.minX, transformedBounds.maxY);
  const br = fontToScreen(viewport, transformedBounds.maxX, transformedBounds.minY);
  const outlineScreenBox = {
    x: tl.x,
    y: tl.y,
    width: Math.max(4, br.x - tl.x),
    height: Math.max(4, br.y - tl.y),
  };
  const handlePositions: Array<{ handle: ScaleHandle; cx: number; cy: number }> = [
    { handle: 'nw', cx: outlineScreenBox.x, cy: outlineScreenBox.y },
    { handle: 'n', cx: outlineScreenBox.x + outlineScreenBox.width / 2, cy: outlineScreenBox.y },
    { handle: 'ne', cx: outlineScreenBox.x + outlineScreenBox.width, cy: outlineScreenBox.y },
    {
      handle: 'e',
      cx: outlineScreenBox.x + outlineScreenBox.width,
      cy: outlineScreenBox.y + outlineScreenBox.height / 2,
    },
    {
      handle: 'se',
      cx: outlineScreenBox.x + outlineScreenBox.width,
      cy: outlineScreenBox.y + outlineScreenBox.height,
    },
    {
      handle: 's',
      cx: outlineScreenBox.x + outlineScreenBox.width / 2,
      cy: outlineScreenBox.y + outlineScreenBox.height,
    },
    { handle: 'sw', cx: outlineScreenBox.x, cy: outlineScreenBox.y + outlineScreenBox.height },
    { handle: 'w', cx: outlineScreenBox.x, cy: outlineScreenBox.y + outlineScreenBox.height / 2 },
  ];
  return { outlineScreenBox, handlePositions };
}

export function getTrackedAxisFontValues(
  dragState: import('../workspaceTypes').DragInteraction | null,
  allGuides: Guide[],
  glyph: GlyphDefinition | null,
  pointerFontPos: { x: number; y: number } | null,
) {
  const draggedGuide =
    dragState?.kind === 'move_guide'
      ? allGuides.find((g) => g.id === dragState.guideId) ?? null
      : null;

  const trackedFontX =
    dragState?.kind === 'move_guide' &&
    (dragState.orientation === 'vertical' || dragState.orientation === 'angled')
      ? draggedGuide?.position ?? pointerFontPos?.x ?? null
      : dragState?.kind === 'drag_new_guide' && dragState.orientation === 'vertical'
        ? dragState.currentPosition
        : dragState?.kind === 'move_advance_width' && glyph
          ? glyph.metrics.advanceWidth
          : dragState?.kind === 'move_rsb' && glyph
            ? glyph.metrics.advanceWidth
            : dragState?.kind === 'move_lsb' && glyph
              ? glyph.metrics.leftSideBearing
              : pointerFontPos?.x ?? null;

  const trackedFontY =
    dragState?.kind === 'move_guide' && dragState.orientation === 'horizontal'
      ? draggedGuide?.position ?? pointerFontPos?.y ?? null
      : dragState?.kind === 'move_guide' && dragState.orientation === 'angled'
        ? draggedGuide?.originY ?? pointerFontPos?.y ?? null
        : dragState?.kind === 'drag_new_guide' && dragState.orientation === 'horizontal'
          ? dragState.currentPosition
          : pointerFontPos?.y ?? null;

  return { trackedFontX, trackedFontY };
}
