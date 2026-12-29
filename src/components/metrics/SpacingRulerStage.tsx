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
  buildHorizontalMetricGlyphPatch,
  buildMissingRecommendedAnchors,
} from '../../domain/anchorEngine';
import {
  findMetricLinkDependents,
  formatMetricLinkExpression,
  resolveArabicMetricFamilyContext,
} from '../../domain/metricsLinking';
import { computeAdaptiveRulerTicks } from '../../domain/metricsRulerEngine';
import {
  applySpacingDragDelta,
  buildSpacingContextTokens,
  computeHorizontalSpacingBands,
  getRecommendedSpacingPreset,
  resolvePreviewMarksForGlyph,
  snapAnchorDragCoordinates,
  type PreviewMarkPresetId,
  type SpacingDragHandle,
  type SpacingStringPresetId,
} from '../../domain/spacingRulerEngine';
import type {
  Anchor,
  FontMetrics,
  GlyphDefinition,
  GlyphMetrics,
} from '../../domain/types';
import { SpacingLinkedFamilyBar } from './SpacingLinkedFamilyBar';
import { SpacingRulerCanvas } from './SpacingRulerCanvas';
import { SpacingRulerInspector } from './SpacingRulerInspector';
import {
  computeSpacingViewport,
  getModifierFromEvent,
  type SpacingViewport,
  type StageZoomMode,
} from './spacingRulerStageHelpers';
import { SpacingRulerToolbar } from './SpacingRulerToolbar';

interface SpacingRulerStageProps {
  metrics: FontMetrics;
  activeGlyph: GlyphDefinition | null;
  allGlyphs: readonly GlyphDefinition[];
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  activeIndex: number;
  totalFilteredCount: number;
  onSelectPrevGlyph: () => void;
  onSelectNextGlyph: () => void;
  onSelectGlyph?: (glyphId: string) => void;
  onLinkArabicFamily?: (masterGlyph: GlyphDefinition) => void;
  onUnlinkArabicFamily?: (masterGlyph: GlyphDefinition) => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>) => void;
  onOpenWorkspace: (glyphId: string) => void;
}

export function SpacingRulerStage({
  metrics,
  activeGlyph,
  allGlyphs,
  glyphsById,
  activeIndex,
  totalFilteredCount,
  onSelectPrevGlyph,
  onSelectNextGlyph,
  onSelectGlyph,
  onLinkArabicFamily,
  onUnlinkArabicFamily,
  onUpdateGlyph,
  onOpenWorkspace,
}: SpacingRulerStageProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [preset, setPreset] = useState<SpacingStringPresetId>('auto');
  const [customText, setCustomText] = useState('');
  const [showAnchors, setShowAnchors] = useState(true);
  const [showMarkPreview, setShowMarkPreview] = useState(false);
  const [previewMarkId, setPreviewMarkId] = useState<PreviewMarkPresetId>('fatha');
  const [zoomMode, setZoomMode] = useState<StageZoomMode>('fit');

  const [draftMetrics, setDraftMetrics] = useState<GlyphMetrics | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<SpacingDragHandle | null>(null);
  const [draftAnchors, setDraftAnchors] = useState<Anchor[] | null>(null);
  const [draggingAnchorId, setDraggingAnchorId] = useState<string | null>(null);
  const [hoveredAnchorId, setHoveredAnchorId] = useState<string | null>(null);
  const [pointerFontPos, setPointerFontPos] = useState<{ x: number; y: number } | null>(null);

  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [stageWidth, setStageWidth] = useState(860);

  const lockedViewportRef = useRef<SpacingViewport | null>(null);
  const draftMetricsRef = useRef<GlyphMetrics | null>(null);
  const draftAnchorsRef = useRef<Anchor[] | null>(null);

  // Clear local drafts whenever active glyph switches
  useEffect(() => {
    setDraftMetrics(null);
    draftMetricsRef.current = null;
    setDraggingHandle(null);
    setDraftAnchors(null);
    draftAnchorsRef.current = null;
    setDraggingAnchorId(null);
    lockedViewportRef.current = null;
  }, [activeGlyph?.id]);

  // Measure container width for sharp 1:1 CSS pixel SVG coordinates
  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el || collapsed) return;
    const updateWidth = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w >= 320) setStageWidth(w);
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [collapsed]);

  const effectiveGlyph = useMemo(() => {
    if (!activeGlyph) return null;
    if (!draftMetrics && !draftAnchors) return activeGlyph;
    return {
      ...activeGlyph,
      metrics: draftMetrics ?? activeGlyph.metrics,
      anchors: draftAnchors ?? activeGlyph.anchors,
    };
  }, [activeGlyph, draftAnchors, draftMetrics]);

  const bands = useMemo(() => {
    if (!activeGlyph) return null;
    return computeHorizontalSpacingBands(activeGlyph, glyphsById, draftMetrics);
  }, [activeGlyph, draftMetrics, glyphsById]);

  const contextTokens = useMemo(() => {
    if (!activeGlyph) return [];
    return buildSpacingContextTokens({
      activeGlyph,
      allGlyphs,
      glyphsById,
      fontMetrics: metrics,
      preset,
      customText,
      draftMetrics,
    });
  }, [activeGlyph, allGlyphs, customText, draftMetrics, glyphsById, metrics, preset]);

  const lsbLinkExpr = useMemo(
    () =>
      activeGlyph
        ? formatMetricLinkExpression(activeGlyph.metrics.lsbLink, glyphsById)
        : null,
    [activeGlyph, glyphsById],
  );

  const rsbLinkExpr = useMemo(
    () =>
      activeGlyph
        ? formatMetricLinkExpression(activeGlyph.metrics.rsbLink, glyphsById)
        : null,
    [activeGlyph, glyphsById],
  );

  const dependents = useMemo(
    () => (activeGlyph ? findMetricLinkDependents(allGlyphs, activeGlyph.id) : []),
    [activeGlyph, allGlyphs],
  );

  const familyContext = useMemo(
    () => (activeGlyph ? resolveArabicMetricFamilyContext(activeGlyph, allGlyphs) : null),
    [activeGlyph, allGlyphs],
  );

  const recommendedAnchors = useMemo(
    () =>
      activeGlyph
        ? buildMissingRecommendedAnchors(activeGlyph, metrics, glyphsById)
        : [],
    [activeGlyph, glyphsById, metrics],
  );

  const missingRecommendedCount = activeGlyph
    ? Math.max(0, recommendedAnchors.length - activeGlyph.anchors.length)
    : 0;

  const previewMarks = useMemo(() => {
    if (!activeGlyph || !showMarkPreview) return [];
    return resolvePreviewMarksForGlyph(activeGlyph, allGlyphs, glyphsById, draftAnchors);
  }, [activeGlyph, allGlyphs, draftAnchors, glyphsById, showMarkPreview]);

  const activePreviewMark = useMemo(
    () => previewMarks.find((m) => m.id === previewMarkId) ?? previewMarks[0] ?? null,
    [previewMarkId, previewMarks],
  );

  const liveViewport = useMemo<SpacingViewport>(
    () =>
      computeSpacingViewport({
        stageWidth,
        metrics,
        zoomMode,
        activeAdvanceWidth: bands?.advanceWidth ?? metrics.defaultAdvanceWidth,
        contextTokens,
      }),
    [bands?.advanceWidth, contextTokens, metrics, stageWidth, zoomMode],
  );

  const viewport =
    (draggingHandle !== null || draggingAnchorId !== null) && lockedViewportRef.current
      ? lockedViewportRef.current
      : liveViewport;

  const fontToPxX = useCallback(
    (fx: number) => viewport.originPxX + fx * viewport.scale,
    [viewport.originPxX, viewport.scale],
  );
  const fontToPxY = useCallback(
    (fy: number) => viewport.baselinePxY - fy * viewport.scale,
    [viewport.baselinePxY, viewport.scale],
  );

  const clientToFont = useCallback(
    (clientX: number, clientY: number) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const vp = lockedViewportRef.current ?? viewport;
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      return {
        x: (sx - vp.originPxX) / vp.scale,
        y: (vp.baselinePxY - sy) / vp.scale,
      };
    },
    [viewport],
  );

  const horizontalRuler = useMemo(
    () =>
      computeAdaptiveRulerTicks(viewport.xMin, viewport.xMax, viewport.plotW, {
        minMajorPx: 56,
        invertedY: false,
        unitsPerEm: metrics.unitsPerEm,
      }),
    [metrics.unitsPerEm, viewport.plotW, viewport.xMax, viewport.xMin],
  );

  const verticalRuler = useMemo(
    () =>
      computeAdaptiveRulerTicks(viewport.yMin, viewport.yMax, viewport.plotH, {
        minMajorPx: 44,
        invertedY: true,
        unitsPerEm: metrics.unitsPerEm,
      }),
    [metrics.unitsPerEm, viewport.plotH, viewport.yMax, viewport.yMin],
  );

  const handleSpacingPointerDown = (
    handle: SpacingDragHandle,
    e: ReactPointerEvent<SVGGElement>,
  ) => {
    if (!activeGlyph) return;
    if (handle === 'lsb' && lsbLinkExpr) return;
    if (handle === 'rsb' && rsbLinkExpr) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as SVGGElement).setPointerCapture(e.pointerId);
    lockedViewportRef.current = liveViewport;
    setDraggingHandle(handle);
    setDraftMetrics(activeGlyph.metrics);
    draftMetricsRef.current = activeGlyph.metrics;
  };

  const handleSpacingPointerMove = (
    handle: SpacingDragHandle,
    e: ReactPointerEvent<SVGGElement>,
  ) => {
    if (draggingHandle !== handle || !activeGlyph) return;
    const pt = clientToFont(e.clientX, e.clientY);
    if (!pt) return;
    setPointerFontPos({ x: Math.round(pt.x), y: Math.round(pt.y) });
    const next = applySpacingDragDelta({
      glyph: activeGlyph,
      handle,
      targetFontX: pt.x,
      glyphsById,
      modifier: getModifierFromEvent(e),
      maxAdvanceWidth: metrics.unitsPerEm * 3,
    });
    draftMetricsRef.current = next;
    setDraftMetrics(next);
  };

  const commitSpacingDrag = (e: ReactPointerEvent<SVGGElement>) => {
    if (!draggingHandle || !activeGlyph) return;
    if ((e.currentTarget as SVGGElement).hasPointerCapture(e.pointerId)) {
      (e.currentTarget as SVGGElement).releasePointerCapture(e.pointerId);
    }
    const activeHandle = draggingHandle;
    const finalMetrics = draftMetricsRef.current;
    setDraggingHandle(null);
    setDraftMetrics(null);
    draftMetricsRef.current = null;
    lockedViewportRef.current = null;
    if (finalMetrics) {
      if (
        activeHandle === 'lsb' &&
        activeGlyph.components &&
        activeGlyph.components.length > 0
      ) {
        onUpdateGlyph(
          activeGlyph.id,
          buildHorizontalMetricGlyphPatch(
            activeGlyph,
            'leftSideBearing',
            finalMetrics.leftSideBearing,
            glyphsById,
          ),
        );
      } else {
        onUpdateGlyph(activeGlyph.id, { metrics: finalMetrics });
      }
    }
  };

  const handleSpacingKeyDown = (
    handle: SpacingDragHandle,
    e: ReactKeyboardEvent<SVGGElement>,
  ) => {
    if (!activeGlyph || !bands) return;
    if (handle === 'lsb' && lsbLinkExpr) return;
    if (handle === 'rsb' && rsbLinkExpr) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = e.altKey ? 1 : e.shiftKey ? 10 : 5;
    const dir = e.key === 'ArrowRight' ? 1 : -1;
    const currentX = handle === 'lsb' ? bands.inkMinX : bands.advanceWidth;
    const next = applySpacingDragDelta({
      glyph: activeGlyph,
      handle,
      targetFontX: currentX + dir * step,
      glyphsById,
      modifier: e.altKey ? 'fine' : e.shiftKey ? 'coarse' : 'default',
      maxAdvanceWidth: metrics.unitsPerEm * 3,
    });
    if (handle === 'lsb' && activeGlyph.components && activeGlyph.components.length > 0) {
      onUpdateGlyph(
        activeGlyph.id,
        buildHorizontalMetricGlyphPatch(
          activeGlyph,
          'leftSideBearing',
          next.leftSideBearing,
          glyphsById,
        ),
      );
    } else {
      onUpdateGlyph(activeGlyph.id, { metrics: next });
    }
  };

  const handleAnchorPointerDown = (
    anchorId: string,
    e: ReactPointerEvent<SVGGElement>,
  ) => {
    if (!activeGlyph) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as SVGGElement).setPointerCapture(e.pointerId);
    lockedViewportRef.current = liveViewport;
    setDraggingAnchorId(anchorId);
    const cloned = activeGlyph.anchors.map((a) => ({ ...a }));
    draftAnchorsRef.current = cloned;
    setDraftAnchors(cloned);
  };

  const handleAnchorPointerMove = (
    anchorId: string,
    e: ReactPointerEvent<SVGGElement>,
  ) => {
    if (draggingAnchorId !== anchorId || !activeGlyph) return;
    const pt = clientToFont(e.clientX, e.clientY);
    if (!pt) return;
    const snapped = snapAnchorDragCoordinates(pt.x, pt.y, getModifierFromEvent(e));
    setPointerFontPos(snapped);
    const baseList = draftAnchorsRef.current ?? activeGlyph.anchors;
    const nextList = baseList.map((a) =>
      a.id === anchorId ? { ...a, x: snapped.x, y: snapped.y } : a,
    );
    draftAnchorsRef.current = nextList;
    setDraftAnchors(nextList);
  };

  const commitAnchorDrag = (e: ReactPointerEvent<SVGGElement>) => {
    if (!draggingAnchorId || !activeGlyph) return;
    if ((e.currentTarget as SVGGElement).hasPointerCapture(e.pointerId)) {
      (e.currentTarget as SVGGElement).releasePointerCapture(e.pointerId);
    }
    const finalAnchors = draftAnchorsRef.current;
    setDraggingAnchorId(null);
    setDraftAnchors(null);
    draftAnchorsRef.current = null;
    lockedViewportRef.current = null;
    if (finalAnchors) {
      onUpdateGlyph(activeGlyph.id, { anchors: finalAnchors });
    }
  };

  const handleAnchorKeyDown = (
    anchor: Anchor,
    e: ReactKeyboardEvent<SVGGElement>,
  ) => {
    if (!activeGlyph) return;
    if (
      e.key !== 'ArrowLeft' &&
      e.key !== 'ArrowRight' &&
      e.key !== 'ArrowUp' &&
      e.key !== 'ArrowDown'
    ) {
      return;
    }
    e.preventDefault();
    const step = e.altKey ? 1 : e.shiftKey ? 10 : 5;
    const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
    const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
    const nextList = activeGlyph.anchors.map((a) =>
      a.id === anchor.id ? { ...a, x: a.x + dx, y: a.y + dy } : a,
    );
    onUpdateGlyph(activeGlyph.id, { anchors: nextList });
  };

  const handleSvgPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (draggingHandle !== null || draggingAnchorId !== null) return;
    const pt = clientToFont(e.clientX, e.clientY);
    if (!pt) {
      setPointerFontPos(null);
      return;
    }
    setPointerFontPos({ x: Math.round(pt.x), y: Math.round(pt.y) });
  };

  const handleChangeCustomText = useCallback((val: string) => {
    setCustomText(val);
    setPreset(val.trim().length > 0 ? 'custom' : 'auto');
  }, []);

  if (!activeGlyph || !effectiveGlyph || !bands) {
    return null;
  }

  const effectivePresetId =
    preset === 'auto' ? getRecommendedSpacingPreset(activeGlyph) : preset;
  const activeAnchors = effectiveGlyph.anchors;
  const activeFocusedAnchor = activeAnchors.find(
    (a) => a.id === draggingAnchorId || a.id === hoveredAnchorId,
  );
  const preferredAnchor = activePreviewMark
    ? activeAnchors.find((a) => a.anchorClass === activePreviewMark.preferredAnchorClass) ?? null
    : null;
  const fallbackMarkFontX = preferredAnchor
    ? preferredAnchor.x
    : Math.round((bands.inkMinX + bands.inkMaxX) / 2);
  const fallbackMarkFontY = preferredAnchor
    ? preferredAnchor.y
    : activePreviewMark?.preferredAnchorClass === 'bottom'
      ? metrics.bottomMarkZoneTop
      : metrics.topMarkZoneBottom;

  return (
    <div
      data-testid="spacing-ruler-stage"
      data-active-glyph={activeGlyph.productionName}
      data-collapsed={collapsed ? 'true' : 'false'}
      className="bg-surface-panel border border-white/[0.08] rounded-none overflow-hidden"
    >
      <SpacingRulerToolbar
        activeGlyph={activeGlyph}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        bandsSummary={{
          advanceWidth: bands.advanceWidth,
          lsb: bands.lsb,
          rsb: bands.rsb,
        }}
        activeIndex={activeIndex}
        totalFilteredCount={totalFilteredCount}
        onSelectPrevGlyph={onSelectPrevGlyph}
        onSelectNextGlyph={onSelectNextGlyph}
        onOpenWorkspace={onOpenWorkspace}
        preset={preset}
        effectivePresetId={effectivePresetId}
        onSelectPreset={setPreset}
        customText={customText}
        onChangeCustomText={handleChangeCustomText}
        showAnchors={showAnchors}
        anchorCount={activeAnchors.length}
        onToggleAnchors={() => setShowAnchors((v) => !v)}
        showMarkPreview={showMarkPreview}
        previewMarkId={previewMarkId}
        onToggleMarkPreview={() => setShowMarkPreview((v) => !v)}
        onSelectPreviewMark={setPreviewMarkId}
        zoomMode={zoomMode}
        onChangeZoomMode={setZoomMode}
      />

      {!collapsed && (
        <>
          <SpacingRulerCanvas
            stageContainerRef={stageContainerRef}
            svgRef={svgRef}
            stageWidth={stageWidth}
            metrics={metrics}
            viewport={viewport}
            bands={bands}
            contextTokens={contextTokens}
            activeAnchors={activeAnchors}
            activeFocusedAnchor={activeFocusedAnchor}
            showAnchors={showAnchors}
            showMarkPreview={showMarkPreview}
            activePreviewMark={activePreviewMark}
            fallbackMarkFontX={fallbackMarkFontX}
            fallbackMarkFontY={fallbackMarkFontY}
            lsbLinkExpr={lsbLinkExpr}
            rsbLinkExpr={rsbLinkExpr}
            draggingHandle={draggingHandle}
            draggingAnchorId={draggingAnchorId}
            hoveredAnchorId={hoveredAnchorId}
            pointerFontPos={pointerFontPos}
            horizontalRuler={horizontalRuler}
            verticalRuler={verticalRuler}
            fontToPxX={fontToPxX}
            fontToPxY={fontToPxY}
            onSvgPointerMove={handleSvgPointerMove}
            onSvgPointerLeave={() => setPointerFontPos(null)}
            onSpacingPointerDown={handleSpacingPointerDown}
            onSpacingPointerMove={handleSpacingPointerMove}
            onCommitSpacingDrag={commitSpacingDrag}
            onSpacingKeyDown={handleSpacingKeyDown}
            onAnchorPointerDown={handleAnchorPointerDown}
            onAnchorPointerMove={handleAnchorPointerMove}
            onCommitAnchorDrag={commitAnchorDrag}
            onAnchorHoverChange={setHoveredAnchorId}
            onAnchorKeyDown={handleAnchorKeyDown}
          />

          <SpacingLinkedFamilyBar
            familyContext={familyContext}
            onSelectGlyph={onSelectGlyph}
            onLinkArabicFamily={onLinkArabicFamily}
            onUnlinkArabicFamily={onUnlinkArabicFamily}
          />

          <SpacingRulerInspector
            bands={bands}
            lsbLinkExpr={lsbLinkExpr}
            rsbLinkExpr={rsbLinkExpr}
            dependentCount={dependents.length}
            pointerFontPos={pointerFontPos}
            missingRecommendedCount={missingRecommendedCount}
            onAutoPlaceAnchors={() =>
              onUpdateGlyph(activeGlyph.id, { anchors: recommendedAnchors })
            }
          />
        </>
      )}
    </div>
  );
}
