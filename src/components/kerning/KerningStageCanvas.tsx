import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import {
  ArrowCounterClockwise,
  ArrowsLeftRight,
  Columns,
  Ruler,
  Trash,
} from '@phosphor-icons/react';
import type { ArabicShapingPreviewResult } from '../../domain/arabicShapingEngine';
import {
  buildGlyphLookupMap,
  glyphHasResolvedArtwork,
  resolveGlyphComposite,
} from '../../domain/componentResolver';
import {
  computeGlyphStageSidebearings,
  computeKerningStageCaliper,
  computeKerningStageViewport,
  resolveKerningStageShortcut,
  type KerningStageViewport,
} from '../../domain/kerningStageEngine';
import {
  resolvePreviewDisplayPaths,
  resolvePreviewDisplayPathsForGlyph,
} from '../../domain/previewPathResolver';
import type { FontProject, GlyphDefinition, KerningClass, KerningPair } from '../../domain/types';
import { localizeGlyphForm, useUiLocale, type UiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';
import { StudioNumberInput } from '../ui/StudioNumberInput';
import { StudioSelect } from '../ui/StudioSelect';
import { KerningContextStrip, type ContextSvgGeometry } from './KerningContextStrip';
import {
  KerningOpticalCaliperLayer,
  KerningRulerOverlay,
  KerningSidebearingGuidesLayer,
} from './KerningRulerOverlay';

const TOP_RULER_H = 24;
const LEFT_RULER_W = 48;
const STAGE_HEIGHT_PX = 348;

function getGlyphLabel(glyph: GlyphDefinition, locale: UiLocale): string {
  const form = localizeGlyphForm(glyph.form, locale);
  const name = locale === 'ar' ? glyph.arabicName : glyph.transliteration;
  return `${glyph.productionName} · ${glyph.referenceDisplay} (${name} - ${form})`;
}

interface StageGeometry {
  viewMinX: number;
  viewWidth: number;
  viewHeight: number;
  topFontY: number;
  rightOriginX: number;
  leftOriginX: number;
  baselineSvgY: number;
  ascenderSvgY: number;
  bodySvgY: number;
  descenderSvgY: number;
}

interface KerningStageCanvasProps {
  project: FontProject;
  classes: KerningClass[];
  importedGlyphs: GlyphDefinition[];
  emptyGlyphs: GlyphDefinition[];
  rightName: string;
  leftName: string;
  rightGlyph: GlyphDefinition | null;
  leftGlyph: GlyphDefinition | null;
  rightAw: number;
  leftAw: number;
  exactPair: KerningPair | null;
  effectiveKern: number;
  isDragging?: boolean;
  dragDelta?: number;
  dragSource?: 'left' | 'right' | 'bridge' | null;
  draftValueText: string;
  contextWord: string;
  stageSvgRef: RefObject<SVGSVGElement | null>;
  stageGeometry: StageGeometry;
  contextShaped: ArabicShapingPreviewResult;
  contextSvgGeometry: ContextSvgGeometry;
  onSelectLeftName: (nextLeft: string) => void;
  onSelectRightName: (nextRight: string) => void;
  onSwapPair: () => void;
  onSetDraftValueText: (raw: string) => void;
  onCommitKernValue: (nextVal: number, immediate?: boolean) => void;
  onRemovePair: (pairId: string) => void;
  onSetContextWord: (word: string) => void;
  onStartDragLeftGlyph: (e: ReactMouseEvent, fontUnitsPerPx?: number) => void;
  onStartDragRightGlyph?: (e: ReactMouseEvent, fontUnitsPerPx?: number) => void;
  onStartDragBridge?: (e: ReactMouseEvent, fontUnitsPerPx?: number) => void;
  onStepPair?: (direction: 1 | -1) => void;
  onOpenGlyph: (glyphId: string) => void;
  hideContextStrip?: boolean;
}

export function KerningStageCanvas({
  project,
  classes,
  importedGlyphs,
  emptyGlyphs,
  rightName,
  leftName,
  rightGlyph,
  leftGlyph,
  rightAw,
  leftAw,
  exactPair,
  effectiveKern,
  isDragging = false,
  dragDelta = 0,
  dragSource = null,
  draftValueText,
  contextWord,
  stageSvgRef,
  contextShaped,
  contextSvgGeometry,
  onSelectLeftName,
  onSelectRightName,
  onSwapPair,
  onSetDraftValueText,
  onCommitKernValue,
  onRemovePair,
  onSetContextWord,
  onStartDragLeftGlyph,
  onStartDragRightGlyph,
  onStartDragBridge,
  onStepPair,
  onOpenGlyph,
  hideContextStrip = false,
}: KerningStageCanvasProps) {
  const { locale, tr } = useUiLocale();
  const m = project.metrics;
  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );

  const [showCaliper, setShowCaliper] = useState(true);
  const [showSidebearings, setShowSidebearings] = useState(true);
  const [stageWidth, setStageWidth] = useState(820);
  const [pointerFontX, setPointerFontX] = useState<number | null>(null);

  const stageFocusRef = useRef<HTMLDivElement | null>(null);
  const stagePlotContainerRef = useRef<HTMLDivElement | null>(null);
  const lockedViewportRef = useRef<KerningStageViewport | null>(null);

  useEffect(() => {
    const el = stagePlotContainerRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w >= 300) setStageWidth(w);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const liveViewport = useMemo(
    () =>
      computeKerningStageViewport({
        stageWidth,
        stageHeight: STAGE_HEIGHT_PX,
        leftRulerW: LEFT_RULER_W,
        topRulerH: TOP_RULER_H,
        metrics: m,
        rightAw,
        leftAw,
        effectiveKern,
      }),
    [effectiveKern, leftAw, m, rightAw, stageWidth],
  );

  useEffect(() => {
    if (!isDragging) {
      lockedViewportRef.current = null;
    }
  }, [isDragging]);

  const viewport: KerningStageViewport =
    isDragging && lockedViewportRef.current
      ? {
          ...lockedViewportRef.current,
          leftOriginX: -effectiveKern - leftAw,
        }
      : liveViewport;

  const fontToPxX = (fx: number) => viewport.seamOriginPxX + fx * viewport.scale;
  const fontToPxY = (fy: number) => viewport.baselinePxY - fy * viewport.scale;

  const rightSpan = useMemo(
    () => computeGlyphStageSidebearings(rightGlyph, viewport.rightOriginX, rightAw, glyphsById),
    [glyphsById, rightAw, rightGlyph, viewport.rightOriginX],
  );

  const leftSpan = useMemo(
    () => computeGlyphStageSidebearings(leftGlyph, viewport.leftOriginX, leftAw, glyphsById),
    [glyphsById, leftAw, leftGlyph, viewport.leftOriginX],
  );

  const caliper = useMemo(
    () =>
      computeKerningStageCaliper({
        rightGlyph,
        leftGlyph,
        rightAw,
        leftAw,
        effectiveKern,
        glyphsById,
        metrics: m,
      }),
    [effectiveKern, glyphsById, leftAw, leftGlyph, m, rightAw, rightGlyph],
  );

  const startDragWithLockedViewport = (
    e: ReactMouseEvent,
    cb?: (ev: ReactMouseEvent, fontUnitsPerPx?: number) => void,
  ) => {
    stageFocusRef.current?.focus({ preventScroll: true });
    lockedViewportRef.current = liveViewport;
    const fupp = liveViewport.scale > 0 ? 1 / liveViewport.scale : 1;
    cb?.(e, fupp);
  };

  const handleStagePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = stageSvgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    if (sx < viewport.leftRulerW) {
      setPointerFontX(null);
      return;
    }
    setPointerFontX(Math.round((sx - viewport.seamOriginPxX) / viewport.scale));
  };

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
      const composite = resolveGlyphComposite(glyph, glyphsById);
      const own = resolvePreviewDisplayPathsForGlyph(glyph);
      return (
        <g>
          {own.d && (
            <g
              transform={`translate(${originPxX + glyph.metrics.offsetX * s}, ${baselinePxY - glyph.metrics.offsetY * s}) scale(${glyph.metrics.scaleX * s}, ${-glyph.metrics.scaleY * s})`}
            >
              <path
                d={own.d}
                fill={fill}
                fillRule={own.fillRule}
              />
            </g>
          )}
          {composite.layers.map((layer) => {
            if (layer.cycleBlocked || layer.pathData.length === 0) return null;
            const resolved = resolvePreviewDisplayPaths(layer.pathData, layer.fillRule);
            if (!resolved.d) return null;
            return (
              <g
                key={layer.componentId}
                transform={`translate(${originPxX}, ${baselinePxY}) scale(${s}, ${-s})`}
              >
                <path
                  d={resolved.d}
                  fill={fill}
                  fillRule={resolved.fillRule}
                />
              </g>
            );
          })}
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
        fontSize={Math.max(24, m.unitsPerEm * 0.56 * s)}
        className="font-arabic-specimen"
      >
        {glyph?.referenceDisplay ?? '?'}
      </text>
    );
  };

  const renderSelectOptions = () => (
    <>
      {classes.length > 0 && (
        <optgroup label={tr('Kerning Classes', 'فئات التقارب')}>
          {classes.map((cls) => (
            <option key={cls.id} value={cls.name}>
              {cls.name} ({cls.members.length} {tr('glyphs', 'حرف')})
            </option>
          ))}
        </optgroup>
      )}
      {importedGlyphs.length > 0 && (
        <optgroup label={tr('Imported Outlines', 'المسارات المستوردة')}>
          {importedGlyphs.map((g) => (
            <option key={g.id} value={g.productionName}>
              {getGlyphLabel(g, locale)}
            </option>
          ))}
        </optgroup>
      )}
      <optgroup
        label={
          importedGlyphs.length > 0
            ? tr('Other Inventory Slots', 'بقية خانات المخزون')
            : tr('All Glyph Slots', 'جميع خانات الحروف')
        }
      >
        {emptyGlyphs.map((g) => (
          <option key={g.id} value={g.productionName}>
            {getGlyphLabel(g, locale)}
          </option>
        ))}
      </optgroup>
    </>
  );

  const ascPxY = fontToPxY(m.ascender);
  const bodyPxY = fontToPxY(m.arabicBodyHeight);
  const basePxY = fontToPxY(m.baseline);
  const descPxY = fontToPxY(m.descender);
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
    <div className="flex-1 min-h-0 flex flex-col overflow-y-auto p-4 gap-3.5 bg-[#14171D]">
      <div
        dir="ltr"
        data-testid="kerning-pair-selector-bar"
        className="w-full max-w-4xl mx-auto bg-[#1A1E26] border border-white/[0.08] rounded-[8px] p-3 flex flex-wrap items-center gap-3"
      >
        <div className="flex-1 min-w-[200px]">
          <label
            htmlFor="kern-left-select"
            dir={locale === 'ar' ? 'rtl' : 'ltr'}
            className="block text-[10px] font-semibold uppercase tracking-wider text-[#A8DC63] mb-1"
          >
            {tr('Left (2nd RTL)', 'اليسار (الثاني RTL)')}
          </label>
          <StudioSelect
            id="kern-left-select"
            dir="ltr"
            wrapperClassName="w-full"
            data-testid="kern-left-select"
            value={leftName}
            onChange={(e) => onSelectLeftName(e.target.value)}
            className="font-mono"
          >
            {renderSelectOptions()}
          </StudioSelect>
        </div>

        <div className="pt-4">
          <StudioTooltip label={tr('Swap Right and Left glyphs', 'تبديل الحرفين اليميني واليساري')} side="top">
            <button
              type="button"
              data-testid="kern-swap-pair"
              aria-label={tr('Swap pair order', 'تبديل ترتيب الزوج')}
              onClick={onSwapPair}
              className="studio-btn p-2 rounded-[5px] cursor-pointer"
            >
              <ArrowsLeftRight weight="fill" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>
        </div>

        <div className="flex-1 min-w-[200px]">
          <label
            htmlFor="kern-right-select"
            dir={locale === 'ar' ? 'rtl' : 'ltr'}
            className="block text-[10px] font-semibold uppercase tracking-wider text-[#9AA2B1] mb-1"
          >
            {tr('Right (1st RTL)', 'اليمين (الأول RTL)')}
          </label>
          <StudioSelect
            id="kern-right-select"
            dir="ltr"
            wrapperClassName="w-full"
            data-testid="kern-right-select"
            value={rightName}
            onChange={(e) => onSelectRightName(e.target.value)}
            className="font-mono"
          >
            {renderSelectOptions()}
          </StudioSelect>
        </div>
      </div>

      <div
        ref={stageFocusRef}
        dir="ltr"
        tabIndex={0}
        data-testid="kerning-stage-interactive"
        data-pair-key={`${rightName}::${leftName}`}
        aria-label={tr(
          'Interactive Arabic kerning stage. Use Left/Right arrows (1u), Shift+Arrows (10u), 0 to reset, and Tab for next pair.',
          'منصة التقارب العربية التفاعلية. استخدم الأسهم (1u) وShift+الأسهم (10u) و0 لإعادة الضبط وTab للزوج التالي.',
        )}
        onKeyDown={(e) => {
          const target = e.target as HTMLElement | null;
          if (
            target &&
            (target.tagName === 'INPUT' ||
              target.tagName === 'TEXTAREA' ||
              target.tagName === 'SELECT')
          ) {
            return;
          }
          const action = resolveKerningStageShortcut(e);
          if (!action) return;
          e.preventDefault();
          if (action.type === 'adjust') {
            onCommitKernValue(effectiveKern + action.delta, true);
          } else if (action.type === 'reset_zero') {
            onCommitKernValue(0, true);
          } else if (action.type === 'step_pair') {
            onStepPair?.(action.direction);
          }
        }}
        className={`bg-[#0F1115] border focus:outline-none rounded-[8px] overflow-hidden flex flex-col transition-colors ${
          isDragging
            ? 'border-[#8CC63F]/85'
            : 'border-white/[0.08] focus:border-[#8CC63F]/65'
        }`}
      >
        <div
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          className="px-3.5 py-2 border-b border-white/[0.07] bg-[#181C24] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9AA2B1]"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span>{tr('RTL Pair:', 'زوج RTL:')}</span>
            <span dir="ltr" className="inline-flex items-center gap-1.5 font-mono">
              <span className="text-[#E6E9EF]">{rightName}</span>
              <span className="text-[#6E7582]">←</span>
              <span className="text-[#A8DC63] font-semibold">{leftName}</span>
            </span>
            {!exactPair && !isDragging && effectiveKern !== 0 && (
              <span className="text-[#A8B0BE]">
                {tr('· inherited from class', '· موروث من الفئة')}
              </span>
            )}
            <span className="hidden xl:inline text-[10px] text-[#7D8594]">
              · {tr('←/→ 1u · Shift 10u · 0 reset · Tab next', '←/→ 1u · Shift 10u · 0 تصفير · Tab التالي')}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Optical Ink Caliper & Sidebearing Guides Toggles */}
            <div className="inline-flex items-center rounded-[5px] overflow-hidden border border-white/[0.08] bg-[#111419]">
              <button
                type="button"
                data-testid="kern-toggle-caliper"
                aria-pressed={showCaliper}
                onClick={() => setShowCaliper((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] transition-colors cursor-pointer border-e border-white/[0.07] ${
                  showCaliper
                    ? caliper?.classification === 'collision'
                      ? 'bg-[#F87171]/[0.15] text-[#FCA5A5] font-semibold'
                      : 'bg-[#8CC63F]/[0.14] text-[#A8DC63] font-semibold'
                    : 'text-[#8F98A8] hover:text-[#E6E9EF]'
                }`}
              >
                <Ruler weight="bold" className="w-3 h-3" />
                <span>{tr('Caliper', 'مقياس الحبر')}</span>
              </button>
              <button
                type="button"
                data-testid="kern-toggle-sidebearings"
                aria-pressed={showSidebearings}
                onClick={() => setShowSidebearings((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] transition-colors cursor-pointer ${
                  showSidebearings
                    ? 'bg-[#38BDF8]/[0.14] text-[#7DD3FC] font-semibold'
                    : 'text-[#8F98A8] hover:text-[#E6E9EF]'
                }`}
              >
                <Columns weight="bold" className="w-3 h-3" />
                <span>{tr('LSB/RSB', 'الهوامش')}</span>
              </button>
            </div>

            <span aria-hidden="true" className="hidden sm:inline-block h-3.5 w-px bg-white/[0.08]" />

            {caliper && (
              <span
                data-testid="kern-caliper-header-readout"
                className={`inline-flex items-center gap-1 font-semibold ${
                  caliper.classification === 'collision'
                    ? 'text-[#F87171]'
                    : caliper.classification === 'tight'
                      ? 'text-[#FBBF24]'
                      : caliper.classification === 'loose'
                        ? 'text-[#38BDF8]'
                        : 'text-[#8CC63F]'
                }`}
              >
                <span>
                  {caliper.classification === 'collision'
                    ? tr('Collision', 'تصادم')
                    : tr('Gap', 'الفجوة')}
                </span>
                <span dir="ltr" className="font-mono tabular-nums">
                  {caliper.minGapUnits}u
                </span>
              </span>
            )}

            <span dir="ltr" className="hidden md:inline font-mono tabular-nums text-[#7D8596]">
              R {rightAw}u · L {leftAw}u
            </span>

            <span
              data-testid="kern-stage-readout"
              className={`inline-flex items-center gap-1 ${
                effectiveKern !== 0 || isDragging
                  ? 'text-[#8CC63F] font-bold'
                  : 'text-[#8E95A2]'
              }`}
            >
              <span>{tr('Kern', 'التقارب')}</span>
              <span dir="ltr" className="font-mono tabular-nums">
                {effectiveKern > 0 ? `+${effectiveKern}` : effectiveKern}u
              </span>
            </span>
          </div>
        </div>

        <div
          ref={stagePlotContainerRef}
          dir="ltr"
          className="relative w-full h-[348px] bg-[#0F1115] overflow-hidden select-none"
        >
          <svg
            ref={stageSvgRef}
            direction="ltr"
            data-testid="kerning-stage-svg"
            width={stageWidth}
            height={STAGE_HEIGHT_PX}
            viewBox={`0 0 ${stageWidth} ${STAGE_HEIGHT_PX}`}
            className="w-full h-full block select-none [direction:ltr]"
            role="img"
            aria-label={tr(
              `Kerning pair preview ${rightName} and ${leftName}`,
              `معاينة تقارب الزوج ${rightName} و ${leftName}`,
            )}
            onPointerMove={handleStagePointerMove}
            onPointerLeave={() => setPointerFontX(null)}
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

            {/* Plot Background */}
            <rect
              x={viewport.leftRulerW}
              y={viewport.topRulerH}
              width={viewport.plotW}
              height={viewport.plotH}
              fill="#0F1115"
            />

            {/* Clipped Interactive Plot Area */}
            <g clipPath="url(#kerning-stage-plot-clip)">
              {/* Vertical Metric Guide Lines */}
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

              {/* Seam Origin 0u Reference Axis */}
              <line
                x1={seamRightPx}
                y1={viewport.topRulerH}
                x2={seamRightPx}
                y2={STAGE_HEIGHT_PX}
                stroke="#8CC63F"
                strokeOpacity={0.35}
                strokeWidth={1}
                strokeDasharray="3 3"
                shapeRendering="crispEdges"
              />

              {/* Optional LSB/RSB Sidebearing Bands */}
              {showSidebearings && (
                <KerningSidebearingGuidesLayer
                  viewport={viewport}
                  metrics={m}
                  rightSpan={rightSpan}
                  leftSpan={leftSpan}
                />
              )}

              {/* Active Kerning Shift Band */}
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

              {/* Right Glyph (1st RTL) Interactive Group */}
              <g
                data-testid="kerning-right-drag-handle"
                onMouseDown={(e) => startDragWithLockedViewport(e, onStartDragRightGlyph)}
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
                  y={Math.min(STAGE_HEIGHT_PX - 8, descPxY + 16)}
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

              {/* Left Glyph (2nd RTL) Interactive Group */}
              <g
                data-testid="kerning-left-drag-handle"
                onMouseDown={(e) => startDragWithLockedViewport(e, onStartDragLeftGlyph)}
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
                  y={Math.min(STAGE_HEIGHT_PX - 8, descPxY + 16)}
                  textAnchor="middle"
                  fill="#8CC63F"
                  fontSize={10.5}
                  className="font-mono"
                >
                  {leftName}
                </text>
              </g>

              {/* Central Interactive Kerning Seam / Bridge Drag Handle */}
              <g
                data-testid="kerning-bridge-drag-handle"
                onMouseDown={(e) =>
                  startDragWithLockedViewport(e, onStartDragBridge ?? onStartDragLeftGlyph)
                }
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

              {/* Live Optical Ink Caliper Overlay */}
              {showCaliper && caliper && (
                <KerningOpticalCaliperLayer viewport={viewport} caliper={caliper} />
              )}

              {/* Live Floating Kerning Readout Badge during Active Visual Drag */}
              {isDragging && (
                <g data-testid="kerning-drag-badge" pointerEvents="none">
                  <rect
                    x={viewport.leftRulerW + 10}
                    y={STAGE_HEIGHT_PX - 30}
                    width={dragDelta !== 0 ? 156 : 92}
                    height={20}
                    fill="#101318"
                    fillOpacity={0.96}
                    stroke="#8CC63F"
                    strokeWidth={1}
                  />
                  <text
                    x={viewport.leftRulerW + 18}
                    y={STAGE_HEIGHT_PX - 16.5}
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

            {/* Synchronized Horizontal (0u Seam) & Vertical UPM Rulers */}
            <KerningRulerOverlay
              viewport={viewport}
              metrics={m}
              effectiveKern={effectiveKern}
              isDragging={isDragging}
              pointerFontX={pointerFontX}
            />
          </svg>
        </div>

        <div
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          className="px-3.5 py-2.5 border-t border-white/[0.07] bg-[#181C24] flex flex-wrap items-center justify-between gap-2.5"
        >
          <div dir="ltr" className="flex flex-wrap items-center gap-1">
            {[-20, -5, -1].map((delta) => (
              <button
                key={delta}
                type="button"
                data-testid={`kern-step-${delta}`}
                onClick={() => onCommitKernValue(effectiveKern + delta, true)}
                className="studio-btn px-2 py-1 text-xs font-mono tabular-nums rounded-[5px] cursor-pointer"
              >
                {delta}
              </button>
            ))}

            <StudioNumberInput
              size="sm"
              step={1}
              data-testid="kern-value-input"
              aria-label={tr('Kerning value in font units', 'قيمة التقارب بوحدات الخط')}
              value={draftValueText}
              className="w-24 mx-1"
              inputClassName="text-center"
              onChange={(e) => {
                const raw = e.target.value;
                onSetDraftValueText(raw);
                if (raw === '' || raw === '-') return;
                const parsed = Number(raw);
                if (Number.isFinite(parsed)) {
                  onCommitKernValue(parsed, true);
                }
              }}
              onBlur={() => {
                const parsed = Number(draftValueText);
                if (Number.isFinite(parsed)) {
                  onCommitKernValue(parsed, true);
                } else {
                  onSetDraftValueText(String(effectiveKern));
                }
              }}
            />

            {[1, 5, 20].map((delta) => (
              <button
                key={delta}
                type="button"
                data-testid={`kern-step-+${delta}`}
                onClick={() => onCommitKernValue(effectiveKern + delta, true)}
                className="studio-btn px-2 py-1 text-xs font-mono tabular-nums rounded-[5px] cursor-pointer"
              >
                +{delta}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="kern-reset-zero"
              onClick={() => onCommitKernValue(0, true)}
              className="studio-btn inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-[5px] cursor-pointer"
            >
              <ArrowCounterClockwise weight="fill" className="w-3 h-3" />
              <span>0u</span>
            </button>
            {exactPair && (
              <button
                type="button"
                onClick={() => onRemovePair(exactPair.id)}
                className="studio-btn-danger inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-[5px] cursor-pointer"
              >
                <Trash weight="fill" className="w-3 h-3" />
                <span>{tr('Remove', 'حذف')}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {!hideContextStrip && (
        <KerningContextStrip
          metrics={m}
          glyphsById={glyphsById}
          rightName={rightName}
          leftName={leftName}
          contextWord={contextWord}
          contextShaped={contextShaped}
          contextSvgGeometry={contextSvgGeometry}
          onSetContextWord={onSetContextWord}
        />
      )}
    </div>
  );
}
