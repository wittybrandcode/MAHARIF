import type {
  LiveJoiningDiagnostics,
  MarkCloudResult,
} from '../../../domain/arabicSmartTools';
import type { EditableGlyphGraph } from '../../../domain/nodeToolEngine';
import type { GlyphWindingReport } from '../../../domain/pathGeometry';
import type {
  CalligraphicNibSettings,
  CalligraphicPresetId,
  ExpandGraphStrokesResult,
  SimplifyGraphResult,
} from '../../../domain/proVectorTools';
import type { GlyphDefinition } from '../../../domain/types';
import type {
  CaliperMeasurement,
  SnapResult,
  WorkspaceViewport,
} from '../../../domain/workspaceEngine';
import { useUiLocale } from '../../../i18n/uiLocale';
import { computeTransientDragBadgeModel } from '../hooks/dragReadoutModel';
import type {
  ActiveTool,
  DragInteraction,
  PenDraftPoint,
  ShapePrimitiveKind,
} from '../workspaceTypes';
import {
  CalligraphyHudBar,
  KnifeHudBar,
  WidthHudBar,
} from './hud/CalligraphyAndWidthHudBar';
import { CanvasStatusBadgesHud } from './hud/CanvasStatusBadgesHud';
import {
  ExpandStrokeFloatingBar,
  NodesHudBar,
  SimplifyFloatingBar,
} from './hud/NodesAndModalHudBars';
import { PenHudBar, ShapesHudBar } from './hud/PenAndShapesHudBar';
import { SelectObjectsHudBar } from './hud/SelectObjectsHudBar';

interface CanvasFloatingToolHudProps {
  glyph: GlyphDefinition;
  viewport: WorkspaceViewport;
  canvasSize: { width: number; height: number };
  editableGraph: EditableGlyphGraph | null;
  effectiveTool: ActiveTool;
  dragState: DragInteraction | null;
  isDraggingSvg: boolean;
  shapePrimitiveKind: ShapePrimitiveKind;
  penDraftPoints: PenDraftPoint[];
  selectedNodeIdsCount: number;
  knifeIntersectionsCount: number;
  activeSnapX: SnapResult | null;
  activeSnapY: SnapResult | null;
  pointerFontPos: { x: number; y: number } | null;
  activeCaliper: CaliperMeasurement | null;
  altPressed: boolean;
  shiftPressed: boolean;
  onSelectShapePrimitiveKind: (kind: ShapePrimitiveKind) => void;
  onCommitPenDraft: (closed: boolean) => void;
  onPopPenPoint: () => void;
  onCancelPenDraft: () => void;
  onAddExtrema: () => void;
  onRoundCoordinates: () => void;
  onRetractHandles: () => void;
  onToggleSelectedNodesType: () => void;
  onBalanceHandles: () => void;
  onAlignSelectedNodes: (axis: 'x' | 'y') => void;
  onDistributeSelectedNodes: () => void;
  simplifyActive?: boolean;
  simplifyTolerance?: number;
  simplifyPreview?: SimplifyGraphResult | null;
  onToggleSimplify?: () => void;
  onSetSimplifyTolerance?: (tol: number) => void;
  onApplySimplify?: () => void;
  onCancelSimplify?: () => void;
  calligraphySettings: CalligraphicNibSettings;
  onSetCalligraphySettings: (patch: Partial<CalligraphicNibSettings>) => void;
  onApplyCalligraphyPreset: (presetId: CalligraphicPresetId) => void;
  onCommitCalligraphyDraft: (expand: boolean) => void;
  expandStrokeActive?: boolean;
  expandStrokePreview?: ExpandGraphStrokesResult | null;
  onToggleExpandStroke?: () => void;
  onApplyExpandStroke?: () => void;
  onCancelExpandStroke?: () => void;
  showMarkCloud?: boolean;
  markCloudOverlay?: MarkCloudResult | null;
  showContextPreview?: boolean;
  joiningDiagnostics?: LiveJoiningDiagnostics | null;
  penDrawMode?: 'contour' | 'live_spine';
  onSetPenDrawMode?: (mode: 'contour' | 'live_spine') => void;
  penSpineBaseWidth?: number;
  onSetPenSpineBaseWidth?: (width: number) => void;
  continuingSpineId?: string | null;
  onCommitPenAsLiveSpine?: (closed?: boolean) => void;
  onCommitCalligraphyAsLiveSpine?: () => void;
  liveSpinesCount?: number;
  selectedSpineMode?: 'perpendicular' | 'calligraphic' | null;
  selectedSpineClosed?: boolean;
  onStartDrawLiveSpine?: () => void;
  onContinueSelectedSpine?: () => void;
  firstOpenContourId?: string | null;
  onConvertOpenContourToLiveSpine?: (contourId: string) => void;
  selectedObjectIdsCount?: number;
  selectionHasLiveSpine?: boolean;
  onDuplicateSelectedObjects?: () => void;
  onDeleteSelectedObjects?: () => void;
  onFlipSelectedObjects?: (axis: 'horizontal' | 'vertical') => void;
  onAlignSelectedObjects?: (
    alignment: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom',
  ) => void;
  onEditSelectedObjectNodes?: () => void;
  onActivateWidthToolFromSelection?: () => void;
  inspectorDockedOpen?: boolean;
  windingReport?: GlyphWindingReport | null;
  onFixPathHygiene?: () => void;
}

export function CanvasFloatingToolHud(props: CanvasFloatingToolHudProps) {
  const {
    glyph,
    viewport,
    canvasSize,
    editableGraph,
    effectiveTool,
    dragState,
    isDraggingSvg,
    shapePrimitiveKind,
    penDraftPoints,
    selectedNodeIdsCount,
    knifeIntersectionsCount,
    activeSnapX,
    activeSnapY,
    activeCaliper,
    altPressed,
    shiftPressed,
    simplifyActive = false,
    simplifyTolerance = 4,
    simplifyPreview = null,
    expandStrokeActive = false,
    expandStrokePreview = null,
    showMarkCloud = false,
    markCloudOverlay = null,
    showContextPreview = false,
    joiningDiagnostics = null,
    penDrawMode = 'contour',
    penSpineBaseWidth = 72,
    continuingSpineId = null,
    liveSpinesCount = 0,
    selectedSpineMode = null,
    selectedSpineClosed = false,
    firstOpenContourId = null,
    selectedObjectIdsCount = 0,
    selectionHasLiveSpine = false,
    inspectorDockedOpen = false,
  } = props;

  const { locale } = useUiLocale();
  const showFloatingCalligraphyBar =
    effectiveTool === 'calligraphy' &&
    !inspectorDockedOpen &&
    (!expandStrokeActive || penDraftPoints.length > 0);
  const hasContextToolbar =
    (effectiveTool === 'select' && selectedObjectIdsCount > 0) ||
    effectiveTool === 'shapes' ||
    effectiveTool === 'pen' ||
    effectiveTool === 'width' ||
    showFloatingCalligraphyBar ||
    effectiveTool === 'knife' ||
    (effectiveTool === 'nodes' &&
      Boolean(glyph.asset) &&
      (selectedNodeIdsCount >= 1 || liveSpinesCount > 0));

  const transientBadge = computeTransientDragBadgeModel({
    dragState,
    editableGraph,
    penDraftPoints,
    viewport,
    canvasSize,
  });

  return (
    <>
      {hasContextToolbar && (
        <div
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          data-testid="workspace-context-toolbar"
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 px-2 py-1 rounded-none bg-[#22262E]/95 border border-line-default shadow-lg text-[11px] text-ink-primary whitespace-nowrap max-w-[96%] overflow-x-auto"
        >
          {effectiveTool === 'select' && selectedObjectIdsCount > 0 && (
            <SelectObjectsHudBar
              selectedObjectIdsCount={selectedObjectIdsCount}
              selectionHasLiveSpine={selectionHasLiveSpine}
              onDuplicateSelectedObjects={props.onDuplicateSelectedObjects}
              onDeleteSelectedObjects={props.onDeleteSelectedObjects}
              onFlipSelectedObjects={props.onFlipSelectedObjects}
              onAlignSelectedObjects={props.onAlignSelectedObjects}
              onEditSelectedObjectNodes={props.onEditSelectedObjectNodes}
              onActivateWidthToolFromSelection={props.onActivateWidthToolFromSelection}
            />
          )}

          {effectiveTool === 'shapes' && (
            <ShapesHudBar
              shapePrimitiveKind={shapePrimitiveKind}
              onSelectShapePrimitiveKind={props.onSelectShapePrimitiveKind}
            />
          )}

          {effectiveTool === 'pen' && (
            <PenHudBar
              penDraftPoints={penDraftPoints}
              penDrawMode={penDrawMode}
              onSetPenDrawMode={props.onSetPenDrawMode}
              penSpineBaseWidth={penSpineBaseWidth}
              onSetPenSpineBaseWidth={props.onSetPenSpineBaseWidth}
              continuingSpineId={continuingSpineId}
              onCommitPenDraft={props.onCommitPenDraft}
              onCommitPenAsLiveSpine={props.onCommitPenAsLiveSpine}
              onPopPenPoint={props.onPopPenPoint}
              onCancelPenDraft={props.onCancelPenDraft}
            />
          )}

          {showFloatingCalligraphyBar && (
            <CalligraphyHudBar
              calligraphySettings={props.calligraphySettings}
              onSetCalligraphySettings={props.onSetCalligraphySettings}
              onApplyCalligraphyPreset={props.onApplyCalligraphyPreset}
            />
          )}

          {effectiveTool === 'width' && (
            <WidthHudBar
              liveSpinesCount={liveSpinesCount}
              selectedSpineMode={selectedSpineMode}
              selectedSpineClosed={selectedSpineClosed}
              onStartDrawLiveSpine={props.onStartDrawLiveSpine}
              onContinueSelectedSpine={props.onContinueSelectedSpine}
              firstOpenContourId={firstOpenContourId}
              onConvertOpenContourToLiveSpine={props.onConvertOpenContourToLiveSpine}
            />
          )}

          {effectiveTool === 'knife' && (
            <KnifeHudBar dragState={dragState} knifeIntersectionsCount={knifeIntersectionsCount} />
          )}

          {effectiveTool === 'nodes' && glyph.asset && (
            <NodesHudBar
              selectedNodeIdsCount={selectedNodeIdsCount}
              liveSpinesCount={liveSpinesCount}
              onToggleSelectedNodesType={props.onToggleSelectedNodesType}
              onBalanceHandles={props.onBalanceHandles}
              onRetractHandles={props.onRetractHandles}
              onAlignSelectedNodes={props.onAlignSelectedNodes}
              onDistributeSelectedNodes={props.onDistributeSelectedNodes}
            />
          )}
        </div>
      )}

      {simplifyActive && glyph.asset && (
        <SimplifyFloatingBar
          hasContextToolbar={hasContextToolbar}
          simplifyTolerance={simplifyTolerance}
          simplifyPreview={simplifyPreview}
          onSetSimplifyTolerance={props.onSetSimplifyTolerance}
          onApplySimplify={props.onApplySimplify}
          onCancelSimplify={props.onCancelSimplify}
        />
      )}

      {expandStrokeActive && glyph.asset && (
        <ExpandStrokeFloatingBar
          hasContextToolbar={hasContextToolbar}
          calligraphySettings={props.calligraphySettings}
          expandStrokePreview={expandStrokePreview}
          onSetCalligraphySettings={props.onSetCalligraphySettings}
          onApplyCalligraphyPreset={props.onApplyCalligraphyPreset}
          onApplyExpandStroke={props.onApplyExpandStroke}
          onCancelExpandStroke={props.onCancelExpandStroke}
        />
      )}

      <CanvasStatusBadgesHud
        glyph={glyph}
        isDraggingSvg={isDraggingSvg}
        hasContextToolbar={hasContextToolbar}
        transientBadge={transientBadge}
        activeSnapX={activeSnapX}
        activeSnapY={activeSnapY}
        activeCaliper={activeCaliper}
        altPressed={altPressed}
        shiftPressed={shiftPressed}
        dragState={dragState}
        showMarkCloud={showMarkCloud}
        markCloudOverlay={markCloudOverlay}
        showContextPreview={showContextPreview}
        joiningDiagnostics={joiningDiagnostics}
        windingReport={props.windingReport}
        onFixPathHygiene={props.onFixPathHygiene}
      />
    </>
  );
}
