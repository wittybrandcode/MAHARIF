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
  CaretDown,
  CaretLeft,
  CaretRight,
  Crosshair,
  LinkSimple,
  LockSimple,
  PenNib,
  Sparkle,
  X,
} from '@phosphor-icons/react';
import {
  ANCHOR_CLASS_META,
  buildHorizontalMetricGlyphPatch,
  buildMissingRecommendedAnchors,
} from '../../domain/anchorEngine';
import {
  findMetricLinkDependents,
  formatMetricLinkExpression,
} from '../../domain/metricsLinking';
import {
  computeAdaptiveRulerTicks,
  type MetricSnapModifier,
} from '../../domain/metricsRulerEngine';
import {
  applySpacingDragDelta,
  buildSpacingContextTokens,
  computeHorizontalSpacingBands,
  getRecommendedSpacingPreset,
  resolvePreviewMarksForGlyph,
  snapAnchorDragCoordinates,
  SPACING_STRING_PRESETS,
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
import { localizeGlyphForm, useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';

type StageZoomMode = 'fit' | '100' | '150';

const TOP_RULER_H = 24;
const LEFT_RULER_W = 48;
const STAGE_HEIGHT_PX = 288;

interface SpacingViewport {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  plotW: number;
  plotH: number;
  scale: number;
  originPxX: number;
  baselinePxY: number;
}

interface SpacingRulerStageProps {
  metrics: FontMetrics;
  activeGlyph: GlyphDefinition | null;
  allGlyphs: readonly GlyphDefinition[];
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  activeIndex: number;
  totalFilteredCount: number;
  onSelectPrevGlyph: () => void;
  onSelectNextGlyph: () => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>) => void;
  onOpenWorkspace: (glyphId: string) => void;
}

const PREVIEW_MARK_BUTTONS: readonly {
  id: PreviewMarkPresetId;
  sample: string;
  labelEn: string;
  labelAr: string;
}[] = [
  { id: 'fatha', sample: 'بَ', labelEn: 'Fatha', labelAr: 'فتحة' },
  { id: 'kasra', sample: 'بِ', labelEn: 'Kasra', labelAr: 'كسرة' },
  { id: 'damma', sample: 'بُ', labelEn: 'Damma', labelAr: 'ضمة' },
  { id: 'shadda', sample: 'بّ', labelEn: 'Shadda', labelAr: 'شدة' },
];

function getModifierFromEvent(e: { shiftKey?: boolean; altKey?: boolean }): MetricSnapModifier {
  if (e.altKey) return 'fine';
  if (e.shiftKey) return 'coarse';
  return 'default';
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
  onUpdateGlyph,
  onOpenWorkspace,
}: SpacingRulerStageProps) {
  const { locale, tr } = useUiLocale();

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

  // Compute calibrated isotropic viewport (equal X and Y pixels-per-UPM so outlines never distort)
  const liveViewport = useMemo<SpacingViewport>(() => {
    const plotW = Math.max(240, stageWidth - LEFT_RULER_W);
    const plotH = Math.max(160, STAGE_HEIGHT_PX - TOP_RULER_H);

    const topBound = Math.max(metrics.ascender, metrics.topMarkZoneTop) + metrics.unitsPerEm * 0.12;
    const bottomBound =
      Math.min(metrics.descender, metrics.bottomMarkZoneBottom) - metrics.unitsPerEm * 0.1;
    const baseVerticalSpan = Math.max(metrics.unitsPerEm * 1.1, topBound - bottomBound);

    const zoomFactor = zoomMode === '150' ? 1.55 : zoomMode === '100' ? 1.25 : 1.05;

    // Fit total spacing string width horizontally if needed while staying centered on active glyph
    let minTokenX = -metrics.defaultAdvanceWidth * 1.3;
    let maxTokenX = (bands?.advanceWidth ?? metrics.defaultAdvanceWidth) + metrics.defaultAdvanceWidth * 1.3;
    for (const tok of contextTokens) {
      minTokenX = Math.min(minTokenX, tok.originX);
      maxTokenX = Math.max(maxTokenX, tok.originX + tok.advanceWidth);
    }
    const contentSpanX = Math.max(metrics.unitsPerEm * 1.6, maxTokenX - minTokenX + 200);

    const fitScaleY = plotH / baseVerticalSpan;
    const fitScaleX = plotW / contentSpanX;
    const baseScale = Math.min(fitScaleY, Math.max(fitScaleX, fitScaleY * 0.72));
    const scale = Math.max(0.06, baseScale * zoomFactor);

    const activeCenterFontX = (bands?.advanceWidth ?? metrics.defaultAdvanceWidth) / 2;
    const centerFontY = (topBound + bottomBound) / 2;

    const originPxX = LEFT_RULER_W + plotW / 2 - activeCenterFontX * scale;
    const baselinePxY = TOP_RULER_H + plotH / 2 + centerFontY * scale;

    const xMin = (LEFT_RULER_W - originPxX) / scale;
    const xMax = (LEFT_RULER_W + plotW - originPxX) / scale;
    const yMax = (baselinePxY - TOP_RULER_H) / scale;
    const yMin = (baselinePxY - (TOP_RULER_H + plotH)) / scale;

    return {
      xMin,
      xMax,
      yMin,
      yMax,
      plotW,
      plotH,
      scale,
      originPxX,
      baselinePxY,
    };
  }, [bands?.advanceWidth, contextTokens, metrics, stageWidth, zoomMode]);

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

  // Pointer drag for LSB / RSB handles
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

  // Pointer drag for 2D Anchors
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

  if (!activeGlyph || !effectiveGlyph || !bands) {
    return null;
  }

  const effectivePresetId =
    preset === 'auto' ? getRecommendedSpacingPreset(activeGlyph) : preset;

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

  const activeAnchors = effectiveGlyph.anchors;
  const activeFocusedAnchor = activeAnchors.find(
    (a) => a.id === draggingAnchorId || a.id === hoveredAnchorId,
  );

  // Resolve anchor point for ghost mark fallback when project mark outline is empty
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
      className="bg-[#1A1E26] border border-white/[0.08] rounded-[8px] overflow-hidden"
    >
      {/* Top Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#181C24] border-b border-white/[0.06]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            data-testid="spacing-stage-collapse-toggle"
            aria-expanded={!collapsed}
            onClick={() => setCollapsed((c) => !c)}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#F5F7FA] hover:text-[#A8DC63] cursor-pointer transition-colors"
          >
            {collapsed ? (
              locale === 'ar' ? (
                <CaretLeft weight="bold" className="w-3.5 h-3.5 text-[#A8B0BE]" />
              ) : (
                <CaretRight weight="bold" className="w-3.5 h-3.5 text-[#A8B0BE]" />
              )
            ) : (
              <CaretDown weight="bold" className="w-3.5 h-3.5 text-[#A8B0BE]" />
            )}
            <span>
              {tr('Horizontal Spacing & Anchor Lab', 'مخبر الهوامش والمسطرة الأفقية')}
            </span>
          </button>

          <span className="text-white/[0.14]" aria-hidden="true">|</span>

          <div className="flex items-center gap-2 min-w-0">
            <span
              dir="ltr"
              data-testid="spacing-active-glyph-name"
              className="font-mono text-xs font-semibold text-[#A8DC63] truncate"
            >
              {activeGlyph.productionName}
            </span>
            <span className="text-[11px] text-[#A8B0BE] truncate hidden sm:inline">
              {locale === 'ar' ? activeGlyph.arabicName : activeGlyph.transliteration}
            </span>
            <span className="text-[11px] text-[#7D8594] whitespace-nowrap">
              · {localizeGlyphForm(activeGlyph.form, locale)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {collapsed && (
            <div
              dir="ltr"
              className="hidden md:flex items-center gap-2 text-[11px] font-mono tabular-nums text-[#A8B0BE] me-2"
            >
              <span>AW {bands.advanceWidth}u</span>
              <span>·</span>
              <span>LSB {bands.lsb}u</span>
              <span>·</span>
              <span>RSB {bands.rsb}u</span>
            </div>
          )}

          <div className="inline-flex items-center rounded-[5px] border border-white/[0.08] bg-[#111419] overflow-hidden">
            <StudioTooltip
              label={tr('Previous glyph (Alt+[)', 'الحرف السابق (Alt+[)')}
              side="bottom"
            >
              <button
                type="button"
                data-testid="spacing-prev-glyph"
                aria-label={tr('Select previous glyph', 'اختيار الحرف السابق')}
                disabled={totalFilteredCount <= 1}
                onClick={onSelectPrevGlyph}
                className="p-1 text-[#A8B0BE] hover:text-white hover:bg-[#232833] disabled:opacity-35 cursor-pointer transition-colors"
              >
                {locale === 'ar' ? (
                  <CaretRight weight="bold" className="w-3.5 h-3.5" />
                ) : (
                  <CaretLeft weight="bold" className="w-3.5 h-3.5" />
                )}
              </button>
            </StudioTooltip>
            <span
              dir="ltr"
              className="px-2 text-[10px] font-mono tabular-nums text-[#7D8594] border-x border-white/[0.06]"
            >
              {activeIndex + 1}/{totalFilteredCount}
            </span>
            <StudioTooltip
              label={tr('Next glyph (Alt+])', 'الحرف التالي (Alt+])')}
              side="bottom"
            >
              <button
                type="button"
                data-testid="spacing-next-glyph"
                aria-label={tr('Select next glyph', 'اختيار الحرف التالي')}
                disabled={totalFilteredCount <= 1}
                onClick={onSelectNextGlyph}
                className="p-1 text-[#A8B0BE] hover:text-white hover:bg-[#232833] disabled:opacity-35 cursor-pointer transition-colors"
              >
                {locale === 'ar' ? (
                  <CaretLeft weight="bold" className="w-3.5 h-3.5" />
                ) : (
                  <CaretRight weight="bold" className="w-3.5 h-3.5" />
                )}
              </button>
            </StudioTooltip>
          </div>

          <StudioTooltip
            label={tr('Open active glyph in Vector Workspace', 'فتح الحرف الحالي في مساحة الرسم')}
            side="bottom"
          >
            <button
              type="button"
              aria-label={tr(
                `Open ${activeGlyph.productionName} in Workspace`,
                `فتح ${activeGlyph.productionName} في مساحة الرسم`,
              )}
              onClick={() => onOpenWorkspace(activeGlyph.id)}
              className="studio-btn p-1.5 text-[#A8B0BE] hover:text-[#F5F7FA] rounded-[5px] cursor-pointer"
            >
              <PenNib weight="bold" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>
        </div>
      </div>

      {!collapsed && (
        <>
          {/* Controls Strip: Arabic Spacing Strings + Custom Word + Anchors/Mark Preview + Zoom */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-[#15181F] border-b border-white/[0.06]">
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Auto / Preset Arabic Spacing Strings */}
              <div
                className="inline-flex items-center rounded-[5px] border border-white/[0.07] bg-[#111419] overflow-hidden"
                role="group"
                aria-label={tr('Arabic spacing strings', 'سلاسل الموازنة العربية')}
              >
                <button
                  type="button"
                  data-testid="spacing-preset-auto"
                  aria-pressed={preset === 'auto'}
                  onClick={() => setPreset('auto')}
                  className={`px-2.5 py-1 text-[11px] font-medium cursor-pointer border-e border-white/[0.06] transition-colors ${
                    preset === 'auto'
                      ? 'bg-[#232833] text-[#F5F7FA]'
                      : 'text-[#A8B0BE] hover:text-[#F5F7FA]'
                  }`}
                >
                  {tr('Auto', 'تلقائي')}
                </button>
                {SPACING_STRING_PRESETS.map((opt) => {
                  const isSelected = preset === opt.id;
                  const isAutoMatch = preset === 'auto' && effectivePresetId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`spacing-preset-${opt.id}`}
                      aria-pressed={isSelected}
                      title={locale === 'ar' ? opt.labelAr : opt.labelEn}
                      onClick={() => setPreset(opt.id)}
                      className={`px-2 py-1 text-[11px] font-arabic-specimen cursor-pointer border-e last:border-e-0 border-white/[0.06] transition-colors ${
                        isSelected
                          ? 'bg-[#8CC63F]/[0.14] text-[#A8DC63] font-semibold'
                          : isAutoMatch
                            ? 'text-[#F5F7FA] bg-white/[0.05]'
                            : 'text-[#7D8594] hover:text-[#F5F7FA]'
                      }`}
                    >
                      {opt.sampleAr}
                    </button>
                  );
                })}
              </div>

              {/* Quick Custom Context Input */}
              <div className="relative flex items-center">
                <input
                  type="text"
                  dir="rtl"
                  data-testid="spacing-custom-context-input"
                  aria-label={tr(
                    'Custom Arabic spacing word around active glyph',
                    'كلمة عربية مخصصة لاختبار الهوامش حول الحرف',
                  )}
                  value={customText}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomText(val);
                    setPreset(val.trim().length > 0 ? 'custom' : 'auto');
                  }}
                  placeholder={tr('Custom word (e.g. نبن)…', 'كلمة مخصصة (مثل: نبن)…')}
                  className="w-36 sm:w-44 bg-[#111419] border border-white/[0.08] focus:border-[#8CC63F]/60 focus:outline-none px-2.5 py-1 pe-6 text-[11px] font-arabic-specimen text-[#F5F7FA] placeholder:text-[#68707D] rounded-[5px]"
                />
                {customText.length > 0 && (
                  <button
                    type="button"
                    aria-label={tr('Clear custom word', 'مسح الكلمة المخصصة')}
                    onClick={() => {
                      setCustomText('');
                      setPreset('auto');
                    }}
                    className="absolute inset-y-0 end-1.5 flex items-center text-[#7D8594] hover:text-white cursor-pointer"
                  >
                    <X weight="bold" className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* Anchors Layer Toggle */}
              <button
                type="button"
                data-testid="spacing-toggle-anchors"
                aria-pressed={showAnchors}
                onClick={() => setShowAnchors((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] border rounded-[5px] cursor-pointer transition-colors ${
                  showAnchors
                    ? 'bg-[#232833] border-white/[0.16] text-[#F5F7FA]'
                    : 'bg-[#111419] border-white/[0.07] text-[#7D8594] hover:text-[#E6E9EF]'
                }`}
              >
                <Crosshair weight="bold" className="w-3 h-3" />
                <span>{tr('Anchors', 'المراسي')}</span>
                <span dir="ltr" className="font-mono text-[10px] opacity-80">
                  ({activeAnchors.length})
                </span>
              </button>

              {/* Mark Preview Toggle + Quick Diacritic Switcher */}
              <div className="inline-flex items-center rounded-[5px] border border-white/[0.07] bg-[#111419] overflow-hidden">
                <button
                  type="button"
                  data-testid="spacing-toggle-mark-preview"
                  aria-pressed={showMarkPreview}
                  onClick={() => setShowMarkPreview((v) => !v)}
                  className={`px-2.5 py-1 text-[11px] cursor-pointer transition-colors ${
                    showMarkPreview
                      ? 'bg-[#232833] text-[#F5F7FA] font-medium'
                      : 'text-[#A8B0BE] hover:text-[#F5F7FA]'
                  }`}
                >
                  {tr('Mark Preview', 'معاينة التشكيل')}
                </button>
                {showMarkPreview &&
                  PREVIEW_MARK_BUTTONS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      data-testid={`spacing-mark-preset-${m.id}`}
                      aria-pressed={previewMarkId === m.id}
                      title={locale === 'ar' ? m.labelAr : m.labelEn}
                      onClick={() => setPreviewMarkId(m.id)}
                      className={`px-2 py-1 text-xs font-arabic-specimen border-s border-white/[0.06] cursor-pointer transition-colors ${
                        previewMarkId === m.id
                          ? 'bg-[#8CC63F]/[0.14] text-[#A8DC63]'
                          : 'text-[#A8B0BE] hover:text-white'
                      }`}
                    >
                      {m.sample}
                    </button>
                  ))}
              </div>

              {/* Zoom Selector */}
              <div
                className="inline-flex items-center p-0.5 rounded-[5px] border border-white/[0.07] bg-[#111419]"
                role="group"
                aria-label={tr('Stage zoom level', 'مستوى تكبير المسرح')}
              >
                {(['fit', '100', '150'] as const).map((z) => (
                  <button
                    key={z}
                    type="button"
                    aria-pressed={zoomMode === z}
                    onClick={() => setZoomMode(z)}
                    dir="ltr"
                    className={`px-2 py-0.5 rounded-[3px] text-[10px] font-mono cursor-pointer transition-colors ${
                      zoomMode === z
                        ? 'bg-[#232833] text-[#F5F7FA] font-semibold'
                        : 'text-[#7D8594] hover:text-[#E6E9EF]'
                    }`}
                  >
                    {z === 'fit' ? 'Fit' : `${z}%`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Calibrated Interactive SVG Ruler Stage */}
          <div
            ref={stageContainerRef}
            dir="ltr"
            className="relative w-full h-[288px] bg-[#0F1115] select-none overflow-hidden"
          >
            <svg
              ref={svgRef}
              direction="ltr"
              width={stageWidth}
              height={STAGE_HEIGHT_PX}
              viewBox={`0 0 ${stageWidth} ${STAGE_HEIGHT_PX}`}
              className="block w-full h-full touch-none [direction:ltr]"
              onPointerMove={handleSvgPointerMove}
              onPointerLeave={() => setPointerFontPos(null)}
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
                        fontToPxY(metrics.bottomMarkZoneBottom) -
                          fontToPxY(metrics.bottomMarkZoneTop),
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

                {/* Subtle Ink Width Tint & Caliper Bar below Baseline */}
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
                          <g
                            transform={`translate(${fontToPxX(bands.liveOutlineShiftX)}, ${viewport.baselinePxY}) scale(${viewport.scale}, ${-viewport.scale})`}
                          >
                            {tok.paths.map((d, idx) => (
                              <path
                                key={idx}
                                d={d}
                                fill="#EEF2F8"
                                fillRule="nonzero"
                              />
                            ))}
                          </g>
                        ) : (
                          <>
                            {/* Ghost outline frame for empty glyph so LSB/Ink/RSB remain visually crisp */}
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

                  // Neighbor glyphs in Arabic spacing string
                  if (tok.fallbackChar === ' ') {
                    return null;
                  }

                  return (
                    <g key={tok.key} className="pointer-events-none">
                      {tok.hasRealArtwork && tok.paths.length > 0 ? (
                        <g
                          transform={`translate(${tokenOriginPxX}, ${viewport.baselinePxY}) scale(${viewport.scale}, ${-viewport.scale})`}
                        >
                          {tok.paths.map((d, idx) => (
                            <path
                              key={idx}
                              d={d}
                              fill="#9AA3B2"
                              fillOpacity={0.3}
                              fillRule="nonzero"
                            />
                          ))}
                        </g>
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
                      <g
                        transform={`translate(${fontToPxX(activePreviewMark.attachment.deltaX)}, ${fontToPxY(activePreviewMark.attachment.deltaY)}) scale(${viewport.scale}, ${-viewport.scale})`}
                      >
                        {activePreviewMark.paths.map((d, idx) => (
                          <path
                            key={idx}
                            d={d}
                            fill="#A3D95B"
                            fillOpacity={0.9}
                            fillRule="nonzero"
                          />
                        ))}
                      </g>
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

                {/* Inline Sidebearing & Ink Dimension Labels at Bottom of Plot */}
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

                {/* Direct-Drag LSB Handle (Left Ink Edge) */}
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
                  onPointerDown={(e) => handleSpacingPointerDown('lsb', e)}
                  onPointerMove={(e) => handleSpacingPointerMove('lsb', e)}
                  onPointerUp={commitSpacingDrag}
                  onPointerCancel={commitSpacingDrag}
                  onKeyDown={(e) => handleSpacingKeyDown('lsb', e)}
                  className={lsbLinkExpr ? 'cursor-not-allowed' : 'cursor-ew-resize outline-none'}
                >
                  {/* Generous vertical drag hit rail */}
                  <rect
                    x={inkMinXPx - 7}
                    y={TOP_RULER_H}
                    width={14}
                    height={viewport.plotH}
                    fill="transparent"
                  />
                  {/* Top Grip Tab */}
                  <rect
                    x={inkMinXPx - (lsbLinkExpr ? 34 : 24)}
                    y={TOP_RULER_H + 5}
                    width={lsbLinkExpr ? 68 : 48}
                    height={18}
                    fill={
                      lsbLinkExpr
                        ? '#152431'
                        : draggingHandle === 'lsb'
                          ? '#2E3B20'
                          : '#1E232B'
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

                {/* Direct-Drag RSB / Advance Width Handle (Right Edge) */}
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
                  onPointerDown={(e) => handleSpacingPointerDown('rsb', e)}
                  onPointerMove={(e) => handleSpacingPointerMove('rsb', e)}
                  onPointerUp={commitSpacingDrag}
                  onPointerCancel={commitSpacingDrag}
                  onKeyDown={(e) => handleSpacingKeyDown('rsb', e)}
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
                    x={awPx - (rsbLinkExpr ? 34 : 26)}
                    y={TOP_RULER_H + 5}
                    width={rsbLinkExpr ? 68 : 52}
                    height={18}
                    fill={
                      rsbLinkExpr
                        ? '#152431'
                        : draggingHandle === 'rsb'
                          ? '#163042'
                          : '#1E232B'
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
                    {rsbLinkExpr ? rsbLinkExpr.slice(0, 10) : `AW ${bands.advanceWidth}`}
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
                          `سحب المرساة ${anc.name} عند (${anc.x}, ${anc.y})`,
                        )}
                        aria-valuenow={anc.x}
                        onPointerDown={(e) => handleAnchorPointerDown(anc.id, e)}
                        onPointerMove={(e) => handleAnchorPointerMove(anc.id, e)}
                        onPointerUp={commitAnchorDrag}
                        onPointerCancel={commitAnchorDrag}
                        onPointerEnter={() => setHoveredAnchorId(anc.id)}
                        onPointerLeave={() =>
                          setHoveredAnchorId((prev) => (prev === anc.id ? null : prev))
                        }
                        onKeyDown={(e) => handleAnchorKeyDown(anc, e)}
                        className="cursor-move outline-none"
                      >
                        {/* Hit area */}
                        <circle cx={ax} cy={ay} r={11} fill="transparent" />
                        {/* Precision crosshair */}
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
                        {/* Sharp diamond anchor point */}
                        <polygon
                          points={`${ax},${ay - 5} ${ax + 5},${ay} ${ax},${ay + 5} ${ax - 5},${ay}`}
                          fill={isActive ? '#FFFFFF' : meta.color}
                          stroke="#101318"
                          strokeWidth={1.2}
                        />
                        {/* Compact anchor name tag with crisp backing halo */}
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
                {(draggingHandle || activeFocusedAnchor) && (
                  <g className="pointer-events-none">
                    <rect
                      x={LEFT_RULER_W + 10}
                      y={STAGE_HEIGHT_PX - 30}
                      width={draggingHandle ? 176 : 164}
                      height={20}
                      fill="#101318"
                      stroke={draggingHandle ? '#8CC63F' : '#F472B6'}
                      strokeWidth={1}
                    />
                    <text
                      x={LEFT_RULER_W + 18}
                      y={STAGE_HEIGHT_PX - 16.5}
                      textAnchor="start"
                      fill="#EEF2F8"
                      fontSize={10}
                      className="font-mono"
                    >
                      {draggingHandle === 'lsb'
                        ? `LSB ${bands.lsb}u · RSB ${bands.rsb}u`
                        : draggingHandle === 'rsb'
                          ? `AW ${bands.advanceWidth}u · RSB ${bands.rsb}u`
                          : activeFocusedAnchor
                            ? `${activeFocusedAnchor.name}: (${activeFocusedAnchor.x}, ${activeFocusedAnchor.y})`
                            : ''}
                    </text>
                  </g>
                )}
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
                const clampedLabelX = Math.max(
                  LEFT_RULER_W + 16,
                  Math.min(stageWidth - 18, px),
                );
                return (
                  <g key={`h_${tick.value}`}>
                    <line
                      x1={px}
                      x2={px}
                      y1={TOP_RULER_H - tickLen}
                      y2={TOP_RULER_H}
                      stroke={tick.isZero ? '#8CC63F' : tick.tier === 'major' ? '#8E95A2' : '#4E5563'}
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
                      stroke={tick.isZero ? '#8CC63F' : tick.tier === 'major' ? '#8E95A2' : '#4E5563'}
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
              <rect
                x={0}
                y={0}
                width={LEFT_RULER_W}
                height={TOP_RULER_H}
                fill="#22262E"
              />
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

          {/* Quiet Unboxed Bottom Telemetry Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-[#171A20] border-t border-[#323741] text-[11px]">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <div
                dir="ltr"
                data-testid="spacing-telemetry-readout"
                className="inline-flex items-center gap-2 font-mono tabular-nums text-[#DCE0E8]"
              >
                <span>
                  <span className="text-[#7D8596]">AW</span>{' '}
                  <strong className="text-[#7DD3FC]">{bands.advanceWidth}u</strong>
                </span>
                <span className="text-[#434853]">·</span>
                <span>
                  <span className="text-[#7D8596]">LSB</span>{' '}
                  <strong className={bands.isLsbNegative ? 'text-[#FCA5A5]' : 'text-[#A3D95B]'}>
                    {bands.lsb}u
                  </strong>
                </span>
                <span className="text-[#434853]">·</span>
                <span>
                  <span className="text-[#7D8596]">Ink</span>{' '}
                  <span>{bands.inkWidth}u</span>
                </span>
                <span className="text-[#434853]">·</span>
                <span>
                  <span className="text-[#7D8596]">RSB</span>{' '}
                  <strong className={bands.isRsbNegative ? 'text-[#FCA5A5]' : 'text-[#7DD3FC]'}>
                    {bands.rsb}u
                  </strong>
                </span>
              </div>

              {!bands.hasRealInk && (
                <span className="text-[#7D8596]">
                  · {tr('Ghost reference (slot empty)', 'مرجع إرشادي (الخانة غير مرسومة بعد)')}
                </span>
              )}

              {(lsbLinkExpr || rsbLinkExpr) && (
                <span className="inline-flex items-center gap-1 text-[#38BDF8]">
                  <LockSimple weight="bold" className="w-3 h-3" />
                  <span dir="ltr" className="font-mono">
                    {[lsbLinkExpr && `LSB ${lsbLinkExpr}`, rsbLinkExpr && `RSB ${rsbLinkExpr}`]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              )}

              {dependents.length > 0 && (
                <span
                  data-testid="spacing-dependents-notice"
                  className="inline-flex items-center gap-1 text-[#38BDF8]"
                >
                  <LinkSimple weight="bold" className="w-3 h-3" />
                  <span>
                    {tr(
                      `Updates ${dependents.length} linked glyphs`,
                      `يحدّث ${dependents.length} محرفاً تابعاً تلقائياً`,
                    )}
                  </span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {pointerFontPos && (
                <span dir="ltr" className="hidden lg:inline font-mono tabular-nums text-[#7D8596]">
                  X {pointerFontPos.x}u · Y {pointerFontPos.y}u
                </span>
              )}
              <span dir="ltr" className="hidden sm:inline font-mono text-[10px] text-[#6E7582]">
                5u · Shift 10u · Alt 1u
              </span>
              {missingRecommendedCount > 0 && (
                <button
                  type="button"
                  data-testid="spacing-stage-auto-anchors"
                  onClick={() => onUpdateGlyph(activeGlyph.id, { anchors: recommendedAnchors })}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-[#253118] border border-[#8CC63F]/60 text-[#A3D95B] hover:bg-[#2F3F1F] rounded-none cursor-pointer"
                >
                  <Sparkle weight="fill" className="w-3 h-3" />
                  <span>
                    {tr(
                      `Auto-Place Anchors (+${missingRecommendedCount})`,
                      `وضع المراسي تلقائياً (+${missingRecommendedCount})`,
                    )}
                  </span>
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
