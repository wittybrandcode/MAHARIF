import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import type { ArabicShapingPreviewResult } from '../../domain/arabicShapingEngine';
import { buildGlyphLookupMap } from '../../domain/componentResolver';
import {
  computeGlyphStageSidebearings,
  computeKerningStageCaliper,
  computeKerningStageViewport,
  resolveKerningStageShortcut,
  type KerningStageViewport,
} from '../../domain/kerningStageEngine';
import type { FontProject, GlyphDefinition, KerningClass, KerningPair } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { KerningContextStrip, type ContextSvgGeometry } from './KerningContextStrip';
import { KerningPairSelectorBar } from './stage/KerningPairSelectorBar';
import { KerningPairSvgStage } from './stage/KerningPairSvgStage';
import { KerningStageHeaderBar } from './stage/KerningStageHeaderBar';
import { KerningValueControlsBar } from './stage/KerningValueControlsBar';

const TOP_RULER_H = 24;
const LEFT_RULER_W = 48;
const STAGE_HEIGHT_PX = 348;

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
  const { tr } = useUiLocale();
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

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-y-auto p-4 gap-3.5 bg-surface-base">
      <KerningPairSelectorBar
        classes={classes}
        importedGlyphs={importedGlyphs}
        emptyGlyphs={emptyGlyphs}
        rightName={rightName}
        leftName={leftName}
        onSelectLeftName={onSelectLeftName}
        onSelectRightName={onSelectRightName}
        onSwapPair={onSwapPair}
      />

      <div
        ref={stageFocusRef}
        dir="ltr"
        tabIndex={0}
        data-testid="kerning-stage-interactive"
        data-pair-key={`${rightName}::${leftName}`}
        aria-label={tr(
          'Interactive Arabic kerning stage. Use Left/Right arrows (1u), Shift+Arrows (10u), 0 to reset, and Tab for next pair.',
          'منصة التقارب العربية التفاعلية. استخدم الأسهم (1u)، و \u2066Shift\u2069 + الأسهم (10u)، و 0 لإعادة الضبط، و \u2066Tab\u2069 للزوج التالي.',
        )}
        onKeyDown={(e) => {
          if (e.altKey) return;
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
        className={`bg-surface-canvas border focus:outline-none rounded-none overflow-hidden flex flex-col transition-colors ${
          isDragging
            ? 'border-accent-primary/85'
            : 'border-white/[0.08] focus:border-accent-primary/65'
        }`}
      >
        <KerningStageHeaderBar
          rightName={rightName}
          leftName={leftName}
          rightAw={rightAw}
          leftAw={leftAw}
          exactPair={exactPair}
          effectiveKern={effectiveKern}
          isDragging={isDragging}
          showCaliper={showCaliper}
          showSidebearings={showSidebearings}
          caliper={caliper}
          onToggleCaliper={() => setShowCaliper((v) => !v)}
          onToggleSidebearings={() => setShowSidebearings((v) => !v)}
        />

        <KerningPairSvgStage
          stageSvgRef={stageSvgRef}
          stagePlotContainerRef={stagePlotContainerRef}
          stageWidth={stageWidth}
          stageHeightPx={STAGE_HEIGHT_PX}
          viewport={viewport}
          metrics={m}
          glyphsById={glyphsById}
          rightName={rightName}
          leftName={leftName}
          rightGlyph={rightGlyph}
          leftGlyph={leftGlyph}
          rightAw={rightAw}
          leftAw={leftAw}
          rightSpan={rightSpan}
          leftSpan={leftSpan}
          caliper={caliper}
          effectiveKern={effectiveKern}
          isDragging={isDragging}
          dragDelta={dragDelta}
          dragSource={dragSource}
          showCaliper={showCaliper}
          showSidebearings={showSidebearings}
          pointerFontX={pointerFontX}
          onPointerMove={handleStagePointerMove}
          onPointerLeave={() => setPointerFontX(null)}
          onStartDragRight={(e) => startDragWithLockedViewport(e, onStartDragRightGlyph)}
          onStartDragLeft={(e) => startDragWithLockedViewport(e, onStartDragLeftGlyph)}
          onStartDragBridge={(e) =>
            startDragWithLockedViewport(e, onStartDragBridge ?? onStartDragLeftGlyph)
          }
          onOpenGlyph={onOpenGlyph}
        />

        <KerningValueControlsBar
          effectiveKern={effectiveKern}
          draftValueText={draftValueText}
          exactPair={exactPair}
          onSetDraftValueText={onSetDraftValueText}
          onCommitKernValue={onCommitKernValue}
          onRemovePair={onRemovePair}
        />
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
