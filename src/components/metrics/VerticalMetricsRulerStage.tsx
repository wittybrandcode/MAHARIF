import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Eye, EyeSlash, GridFour, MagnifyingGlassMinus, MagnifyingGlassPlus } from '@phosphor-icons/react';
import {
  ARABIC_METRIC_PRESETS,
  buildArabicMetricPreset,
  computeAdaptiveRulerTicks,
  detectMatchingArabicPreset,
  getVerticalMetricConstraints,
  selectVerticalSpecimenGlyphs,
  snapMetricValue,
  type ArabicMetricPresetId,
  type DraggableVerticalMetricKey,
  type MetricSnapModifier,
} from '../../domain/metricsRulerEngine';
import type { FontMetrics, GlyphDefinition } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';

type StageZoomMode = 'fit' | '100' | '150';

interface GuideDefinition {
  key: DraggableVerticalMetricKey;
  shortLabel: string;
  labelEn: string;
  labelAr: string;
  color: string;
  dashed: boolean;
  handleSide: 'left' | 'right';
  isMarkZone: boolean;
}

const VERTICAL_GUIDES: readonly GuideDefinition[] = [
  {
    key: 'topMarkZoneTop',
    shortLabel: 'TM+',
    labelEn: 'Top Mark Top',
    labelAr: 'أعلى التشكيل العلوي',
    color: '#A3D95B',
    dashed: true,
    handleSide: 'left',
    isMarkZone: true,
  },
  {
    key: 'ascender',
    shortLabel: 'Asc',
    labelEn: 'Ascender',
    labelAr: 'الصاعد',
    color: '#E2E8F0',
    dashed: false,
    handleSide: 'right',
    isMarkZone: false,
  },
  {
    key: 'capHeight',
    shortLabel: 'Cap',
    labelEn: 'Cap Height',
    labelAr: 'ارتفاع الكبيرة',
    color: '#94A3B8',
    dashed: true,
    handleSide: 'left',
    isMarkZone: false,
  },
  {
    key: 'topMarkZoneBottom',
    shortLabel: 'TM−',
    labelEn: 'Top Mark Bottom',
    labelAr: 'أدنى التشكيل العلوي',
    color: '#A3D95B',
    dashed: true,
    handleSide: 'left',
    isMarkZone: true,
  },
  {
    key: 'arabicBodyHeight',
    shortLabel: 'Body',
    labelEn: 'Arabic Body',
    labelAr: 'جسم الحرف',
    color: '#8CC63F',
    dashed: false,
    handleSide: 'right',
    isMarkZone: false,
  },
  {
    key: 'xHeight',
    shortLabel: 'x-H',
    labelEn: 'x-Height',
    labelAr: 'ارتفاع x',
    color: '#7D8596',
    dashed: true,
    handleSide: 'left',
    isMarkZone: false,
  },
  {
    key: 'bottomMarkZoneTop',
    shortLabel: 'BM+',
    labelEn: 'Bottom Mark Top',
    labelAr: 'أعلى التشكيل السفلي',
    color: '#38BDF8',
    dashed: true,
    handleSide: 'left',
    isMarkZone: true,
  },
  {
    key: 'descender',
    shortLabel: 'Desc',
    labelEn: 'Descender',
    labelAr: 'النازل',
    color: '#CBD5E1',
    dashed: false,
    handleSide: 'right',
    isMarkZone: false,
  },
  {
    key: 'bottomMarkZoneBottom',
    shortLabel: 'BM−',
    labelEn: 'Bottom Mark Bottom',
    labelAr: 'أدنى التشكيل السفلي',
    color: '#38BDF8',
    dashed: true,
    handleSide: 'left',
    isMarkZone: true,
  },
];

const RULER_GUTTER_W = 50;
const BOTTOM_RULER_H = 22;
const PLOT_PAD_TOP = 14;
const PLOT_PAD_BOTTOM = 12;

interface VerticalMetricsRulerStageProps {
  metrics: FontMetrics;
  glyphs: readonly GlyphDefinition[];
  highlightedField: keyof Omit<FontMetrics, 'unitsPerEm'> | null;
  onHighlightField: (field: keyof Omit<FontMetrics, 'unitsPerEm'> | null) => void;
  onFieldChange: (field: DraggableVerticalMetricKey, nextValue: number) => void;
  onApplyPreset: (nextMetrics: FontMetrics, presetId: ArabicMetricPresetId) => void;
}

interface ActiveSpanInfo {
  fromY: number;
  toY: number;
  shortCode: string;
  deltaText: string;
  color: string;
}

function resolveModifier(shiftKey: boolean, altKey: boolean): MetricSnapModifier {
  if (altKey) return 'fine';
  if (shiftKey) return 'coarse';
  return 'default';
}

function computeGuideSpanInfo(
  key: DraggableVerticalMetricKey,
  m: FontMetrics,
): ActiveSpanInfo {
  switch (key) {
    case 'ascender': {
      const diff = m.ascender - m.arabicBodyHeight;
      return {
        fromY: m.arabicBodyHeight,
        toY: m.ascender,
        shortCode: 'Asc−Body',
        deltaText: `${diff >= 0 ? '+' : ''}${diff}u`,
        color: '#E2E8F0',
      };
    }
    case 'arabicBodyHeight':
      return {
        fromY: m.baseline,
        toY: m.arabicBodyHeight,
        shortCode: 'Body',
        deltaText: `${m.arabicBodyHeight - m.baseline}u`,
        color: '#8CC63F',
      };
    case 'descender':
      return {
        fromY: m.descender,
        toY: m.baseline,
        shortCode: 'Desc',
        deltaText: `${m.descender - m.baseline}u`,
        color: '#CBD5E1',
      };
    case 'capHeight':
      return {
        fromY: m.baseline,
        toY: m.capHeight,
        shortCode: 'Cap',
        deltaText: `${m.capHeight}u`,
        color: '#94A3B8',
      };
    case 'xHeight':
      return {
        fromY: m.baseline,
        toY: m.xHeight,
        shortCode: 'x-H',
        deltaText: `${m.xHeight}u`,
        color: '#94A3B8',
      };
    case 'topMarkZoneTop':
    case 'topMarkZoneBottom': {
      const band = m.topMarkZoneTop - m.topMarkZoneBottom;
      return {
        fromY: m.topMarkZoneBottom,
        toY: m.topMarkZoneTop,
        shortCode: 'TM Band',
        deltaText: `${band}u`,
        color: '#A3D95B',
      };
    }
    case 'bottomMarkZoneTop':
    case 'bottomMarkZoneBottom': {
      const band = m.bottomMarkZoneTop - m.bottomMarkZoneBottom;
      return {
        fromY: m.bottomMarkZoneBottom,
        toY: m.bottomMarkZoneTop,
        shortCode: 'BM Band',
        deltaText: `${band}u`,
        color: '#38BDF8',
      };
    }
  }
}

/**
 * Relaxes vertical tag center-Y coordinates per side so adjacent guide labels never overlap,
 * while each guide's hairline remains pinned at its exact true UPM Y coordinate.
 */
function resolveNonOverlappingTagY(
  items: Array<{ key: DraggableVerticalMetricKey; trueY: number }>,
  minGapPx: number,
  minBoundY: number,
  maxBoundY: number,
): Map<DraggableVerticalMetricKey, number> {
  const sorted = [...items].sort((a, b) => a.trueY - b.trueY);
  const ys = sorted.map((it) => Math.min(maxBoundY, Math.max(minBoundY, it.trueY)));

  // Forward pass: push overlapping lower tags downward
  for (let i = 1; i < ys.length; i += 1) {
    if (ys[i] - ys[i - 1] < minGapPx) {
      ys[i] = ys[i - 1] + minGapPx;
    }
  }
  // Clamp bottom and push upward if bottom overflowed
  if (ys.length > 0 && ys[ys.length - 1] > maxBoundY) {
    ys[ys.length - 1] = maxBoundY;
    for (let i = ys.length - 2; i >= 0; i -= 1) {
      if (ys[i + 1] - ys[i] < minGapPx) {
        ys[i] = Math.max(minBoundY, ys[i + 1] - minGapPx);
      }
    }
  }

  const out = new Map<DraggableVerticalMetricKey, number>();
  sorted.forEach((it, idx) => out.set(it.key, ys[idx]));
  return out;
}

export function VerticalMetricsRulerStage({
  metrics,
  glyphs,
  highlightedField,
  onHighlightField,
  onFieldChange,
  onApplyPreset,
}: VerticalMetricsRulerStageProps) {
  const { locale, tr } = useUiLocale();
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
    const ppu = innerPlotH / Math.max(1, maxY - minY);
    return { visMinY: minY, visMaxY: maxY, pixelsPerUnit: ppu };
  }, [innerPlotH, metrics, specimen.maxInkY, specimen.minInkY, zoomMode]);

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

  // Horizontal UPM ruler across plot area centered around 0u or specimen span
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
    if (
      highlightedField &&
      VERTICAL_GUIDES.some((g) => g.key === highlightedField)
    ) {
      return highlightedField as DraggableVerticalMetricKey;
    }
    return null;
  }, [dragGuide, highlightedField]);

  const activeSpan = useMemo(
    () => (activeGuideKey ? computeGuideSpanInfo(activeGuideKey, metrics) : null),
    [activeGuideKey, metrics],
  );

  // Relax vertical tag positions per side so close guides never overlap label boxes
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
    resolveNonOverlappingTagY(leftItems, 19, minY, maxY).forEach((y, k) => merged.set(k, y));
    resolveNonOverlappingTagY(rightItems, 19, minY, maxY).forEach((y, k) => merged.set(k, y));
    return merged;
  }, [fontYToPlotY, metrics, plotH, visibleGuides]);

  // Direct vertical drag on metric guide lines (60fps local state update)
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

  // Layout real specimen glyphs from right to left in the center of the plot
  const specimenLayout = useMemo(() => {
    if (!specimen.hasRealArtwork || specimen.items.length === 0) return [];
    const gapUnits = Math.round(metrics.unitsPerEm * 0.14);
    const totalAdvance =
      specimen.items.reduce((sum, item) => sum + item.advanceWidth, 0) +
      gapUnits * Math.max(0, specimen.items.length - 1);

    // Arrange RTL: first item (e.g., Alef) placed rightmost, next to its left
    let cursorRight = totalAdvance * 0.5;
    return specimen.items.map((item) => {
      const originFontX = cursorRight - item.advanceWidth;
      cursorRight = originFontX - gapUnits;
      return { item, originFontX };
    });
  }, [metrics.unitsPerEm, specimen.hasRealArtwork, specimen.items]);

  const baselineY = fontYToPlotY(metrics.baseline);
  const topMarkTopY = fontYToPlotY(metrics.topMarkZoneTop);
  const topMarkBotY = fontYToPlotY(metrics.topMarkZoneBottom);
  const botMarkTopY = fontYToPlotY(metrics.bottomMarkZoneTop);
  const botMarkBotY = fontYToPlotY(metrics.bottomMarkZoneBottom);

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
      {/* Top Instrument Control Strip: Presets + Zoom + Layer Toggles */}
      <div
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        className="flex flex-wrap items-center justify-between gap-2 bg-[#14171D] border border-white/[0.07] rounded-[6px] px-2.5 py-1.5"
      >
        {/* Arabic Proportions Presets */}
        <div
          role="group"
          aria-label={tr('Arabic metric presets', 'قوالب النسب العربية')}
          className="flex flex-wrap items-center gap-1"
        >
          {ARABIC_METRIC_PRESETS.map((preset) => {
            const isActive = activePresetId === preset.id;
            return (
              <StudioTooltip
                key={preset.id}
                label={locale === 'ar' ? preset.descriptionAr : preset.descriptionEn}
                side="top"
              >
                <button
                  type="button"
                  data-testid={`metric-preset-${preset.id}`}
                  aria-pressed={isActive}
                  onClick={() => {
                    const next = buildArabicMetricPreset(preset.id, metrics.unitsPerEm);
                    onApplyPreset(next, preset.id);
                  }}
                  className={`px-2 py-1 text-[11px] font-medium rounded-[5px] transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    isActive
                      ? 'bg-[#8CC63F]/[0.12] border-[#8CC63F]/45 text-[#F5F7FA]'
                      : 'bg-[#1A1E26] border-white/[0.07] text-[#A8B0BE] hover:text-[#F5F7FA] hover:border-white/[0.16]'
                  }`}
                >
                  {locale === 'ar' ? preset.shortNameAr : preset.shortNameEn}
                </button>
              </StudioTooltip>
            );
          })}
        </div>

        {/* Zoom & Visual Layer Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div
            dir="ltr"
            role="group"
            aria-label={tr('Ruler zoom', 'تكبير المسطرة')}
            className="flex items-center p-0.5 rounded-[5px] bg-[#111419] border border-white/[0.07]"
          >
            {(
              [
                { id: 'fit', labelEn: 'Fit', labelAr: 'ملاءمة' },
                { id: '100', labelEn: '100%', labelAr: '100%' },
                { id: '150', labelEn: '150%', labelAr: '150%' },
              ] as const
            ).map((z) => (
              <button
                key={z.id}
                type="button"
                data-testid={`metrics-stage-zoom-${z.id}`}
                aria-pressed={zoomMode === z.id}
                onClick={() => setZoomMode(z.id)}
                className={`px-2 py-0.5 rounded-[3px] text-[10px] font-mono tabular-nums cursor-pointer whitespace-nowrap transition-colors ${
                  zoomMode === z.id
                    ? 'bg-[#232833] text-[#F5F7FA] font-semibold'
                    : 'text-[#7D8594] hover:text-[#E6E9EF]'
                }`}
              >
                {z.id === 'fit' ? tr(z.labelEn, z.labelAr) : z.labelEn}
              </button>
            ))}
          </div>

          <StudioTooltip
            label={tr('Toggle Tashkeel mark zones', 'إظهار/إخفاء نطاقات التشكيل')}
            side="top"
          >
            <button
              type="button"
              data-testid="metrics-stage-toggle-marks"
              aria-pressed={showMarkZones}
              aria-label={tr('Toggle mark zones', 'إظهار أو إخفاء نطاقات التشكيل')}
              onClick={() => setShowMarkZones((v) => !v)}
              className={`p-1 border rounded-[5px] cursor-pointer transition-colors ${
                showMarkZones
                  ? 'bg-[#232833] border-white/[0.16] text-[#F5F7FA]'
                  : 'bg-[#111419] border-white/[0.07] text-[#7D8594] hover:text-[#E6E9EF]'
              }`}
            >
              {showMarkZones ? (
                <Eye weight="bold" className="w-3.5 h-3.5" />
              ) : (
                <EyeSlash weight="bold" className="w-3.5 h-3.5" />
              )}
            </button>
          </StudioTooltip>

          <StudioTooltip label={tr('Toggle fine UPM grid', 'إظهار/إخفاء الشبكة الدقيقة')} side="top">
            <button
              type="button"
              data-testid="metrics-stage-toggle-grid"
              aria-pressed={showGrid}
              aria-label={tr('Toggle fine grid', 'إظهار أو إخفاء الشبكة')}
              onClick={() => setShowGrid((v) => !v)}
              className={`p-1 border rounded-[5px] cursor-pointer transition-colors ${
                showGrid
                  ? 'bg-[#232833] border-white/[0.16] text-[#F5F7FA]'
                  : 'bg-[#111419] border-white/[0.07] text-[#7D8594] hover:text-[#E6E9EF]'
              }`}
            >
              <GridFour weight="bold" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>

          <div className="hidden sm:flex items-center gap-0.5">
            <StudioTooltip label={tr('Zoom out', 'تصغير')} side="top">
              <button
                type="button"
                aria-label={tr('Zoom out ruler', 'تصغير المسطرة')}
                onClick={() =>
                  setZoomMode((cur) => (cur === '150' ? '100' : 'fit'))
                }
                className="p-1 bg-[#111419] border border-white/[0.07] text-[#7D8594] hover:text-[#E6E9EF] rounded-[5px] cursor-pointer"
              >
                <MagnifyingGlassMinus className="w-3 h-3" />
              </button>
            </StudioTooltip>
            <StudioTooltip label={tr('Zoom in', 'تكبير')} side="top">
              <button
                type="button"
                aria-label={tr('Zoom in ruler', 'تكبير المسطرة')}
                onClick={() =>
                  setZoomMode((cur) => (cur === 'fit' ? '100' : '150'))
                }
                className="p-1 bg-[#111419] border border-white/[0.07] text-[#7D8594] hover:text-[#E6E9EF] rounded-[5px] cursor-pointer"
              >
                <MagnifyingGlassPlus className="w-3 h-3" />
              </button>
            </StudioTooltip>
          </div>
        </div>
      </div>

      {/* Main Calibrated Ruler Stage */}
      <div
        ref={hostRef}
        dir="ltr"
        className={`relative flex-1 min-h-[290px] xl:min-h-[330px] rounded-[8px] bg-[#0F1115] border select-none overflow-hidden transition-colors ${
          dragGuide ? 'border-[#8CC63F]/70' : 'border-white/[0.08]'
        }`}
        onPointerMove={(e) => {
          if (dragGuide) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const relY = e.clientY - rect.top;
          if (relY >= 0 && relY <= plotH) {
            setHoverFontY(Math.round(plotYToFontY(relY)));
          } else {
            setHoverFontY(null);
          }
        }}
        onPointerLeave={() => {
          if (!dragGuide) setHoverFontY(null);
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
                      {/* Actual Vector Outlines in Exact Ruler UPM Scale */}
                      <g
                        transform={`translate(${stageOriginX}, ${baselineY}) scale(${pixelsPerUnit}, ${-pixelsPerUnit})`}
                      >
                        {item.paths.map((d, idx) => (
                          <path
                            key={idx}
                            d={d}
                            fill={fillColor}
                            fillOpacity={0.34}
                            stroke={fillColor}
                            strokeOpacity={0.62}
                            strokeWidth={1 / Math.max(0.05, pixelsPerUnit)}
                            fillRule="nonzero"
                          />
                        ))}
                      </g>

                      {/* Optional Top/Bottom Mark Preview Over Body Specimen */}
                      {item.role === 'body' && specimen.topMark && (
                        <g
                          transform={`translate(${stageOriginX + item.advanceWidth * 0.25 * pixelsPerUnit}, ${baselineY}) scale(${pixelsPerUnit}, ${-pixelsPerUnit})`}
                        >
                          {specimen.topMark.paths.map((d, idx) => (
                            <path
                              key={`tm-${idx}`}
                              d={d}
                              fill="#8CC63F"
                              fillOpacity={0.5}
                              fillRule="nonzero"
                            />
                          ))}
                        </g>
                      )}
                      {item.role === 'body' && specimen.bottomMark && (
                        <g
                          transform={`translate(${stageOriginX + item.advanceWidth * 0.25 * pixelsPerUnit}, ${baselineY}) scale(${pixelsPerUnit}, ${-pixelsPerUnit})`}
                        >
                          {specimen.bottomMark.paths.map((d, idx) => (
                            <path
                              key={`bm-${idx}`}
                              d={d}
                              fill="#38BDF8"
                              fillOpacity={0.5}
                              fillRule="nonzero"
                            />
                          ))}
                        </g>
                      )}

                      {/* Actual Ink Bound Caps + Overflow Alerts */}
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
              /* Ghost Reference Specimen when project has no drawn glyphs yet */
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
                  onPointerDown={(e) => handleStartGuideDrag(guide.key, e)}
                  onPointerEnter={() => {
                    if (!dragGuide) onHighlightField(guide.key);
                  }}
                  onPointerLeave={() => {
                    if (!dragGuide) onHighlightField(null);
                  }}
                  onKeyDown={(e) => handleGuideKeyDown(guide.key, e)}
                >
                  {/* Generous 12px invisible hit strip for effortless grabbing */}
                  <rect
                    x={RULER_GUTTER_W}
                    y={py - 6}
                    width={plotW}
                    height={12}
                    fill="transparent"
                  />

                  {/* Crisp Metric Guide Hairline */}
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

                  {/* Subtle connector tick when tag was nudged to avoid collision */}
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

                  {/* Direct-Drag Handle Tag */}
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
                    stroke={tick.isZero ? '#8CC63F' : tick.tier === 'major' ? '#7D8594' : '#3C4250'}
                    strokeWidth={tick.isZero ? 1.5 : 1}
                    shapeRendering="crispEdges"
                  />
                  {tick.label !== null && (
                    <text
                      x={RULER_GUTTER_W - 13}
                      y={py + 3}
                      textAnchor="end"
                      fill={tick.isZero ? '#A8DC63' : '#7D8594'}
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

            {/* Live Crosshair Readout Pill on Vertical Ruler */}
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
                    rx={3}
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
          className="pointer-events-none absolute top-1.5 left-[56px] right-2 flex items-center justify-between gap-2 text-[10px] text-[#7D8596]"
        >
          <span className="bg-[#16181D]/85 px-1.5 py-0.5 truncate">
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
              className="bg-[#16181D]/90 px-1.5 py-0.5 font-mono tabular-nums text-[#8CC63F] shrink-0"
            >
              Y: {trackedRulerY > 0 ? `+${trackedRulerY}` : trackedRulerY}u
            </span>
          )}
        </div>
      </div>

      {/* Quiet Unboxed Typography Metrics Summary Row */}
      <div
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-[#8E95A2] px-0.5"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span>
            {tr('Vertical Span', 'المدى الرأسي')}{' '}
            <strong dir="ltr" className="font-mono tabular-nums text-[#DCE0E8] font-medium">
              {totalEmSpan}u
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {tr('Body / Asc', 'الجسم / الصاعد')}{' '}
            <strong dir="ltr" className="font-mono tabular-nums text-[#8CC63F] font-medium">
              {bodyRatioPct}%
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {tr('Drag guides', 'اسحب الخطوط')}{' '}
            <span dir="ltr" className="font-mono text-[10px] text-[#7D8596]">
              (Shift 10u · Alt 1u)
            </span>
          </span>
        </div>

        {specimen.hasRealArtwork && specimen.maxInkY !== null && specimen.minInkY !== null && (
          <div className="flex items-center gap-2">
            <span dir="ltr" className="font-mono tabular-nums text-[#B8BEC9]">
              Ink {specimen.minInkY}..{specimen.maxInkY}u
            </span>
            {specimen.overflowCount > 0 && (
              <span className="text-[#F87171] font-medium">
                {tr(
                  `${specimen.overflowCount} glyph(s) exceed bounds`,
                  `${specimen.overflowCount} محرف يتجاوز الحدود`,
                )}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
