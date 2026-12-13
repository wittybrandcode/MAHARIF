import type {
  DragEvent,
  MouseEvent as ReactMouseEvent,
  RefObject,
  WheelEvent as ReactWheelEvent,
} from 'react';
import { StudioContextMenu, type ContextMenuEntry } from '../StudioContextMenu';
import type { MarkAttachmentPreview } from '../../domain/anchorEngine';
import type {
  LiveJoiningDiagnostics,
  MarkCloudResult,
} from '../../domain/arabicSmartTools';
import type {
  EditableGlyphGraph,
  EditableSegmentHit,
  Point2D,
} from '../../domain/nodeToolEngine';
import type {
  BoundingBox,
  FontProject,
  GlyphDefinition,
  Guide,
  PinnedRuler,
} from '../../domain/types';
import {
  screenToFont,
  type CaliperMeasurement,
  type ScaleHandle,
  type SnapResult,
  type TransformedOutlineDetails,
  type WorkspaceSnapshot,
  type WorkspaceViewport,
} from '../../domain/workspaceEngine';
import {
  type ActiveTool,
  type DragInteraction,
  type InspectorTab,
  type MetricReferenceLine,
  type PenDraftPoint,
  type ShapePrimitiveKind,
  type WorkspaceContextTarget,
} from './workspaceTypes';
import { CanvasGridAndMetricsLayer } from './layers/CanvasGridAndMetricsLayer';
import { CanvasGuidesLayer } from './layers/CanvasGuidesLayer';
import { CanvasGlyphOutlineLayer } from './layers/CanvasGlyphOutlineLayer';
import { CanvasCurvatureAndSimplifyLayer } from './layers/CanvasCurvatureAndSimplifyLayer';
import { CanvasNodesAndHandlesLayer } from './layers/CanvasNodesAndHandlesLayer';
import { CanvasAnchorsAndCaliperLayer } from './layers/CanvasAnchorsAndCaliperLayer';
import { CanvasFloatingToolHud } from './layers/CanvasFloatingToolHud';
import type {
  CalligraphicNibSettings,
  CalligraphicPresetId,
  CurvatureCombSegment,
  CurveDiagnosticsReport,
  ExpandGraphStrokesResult,
  SimplifyGraphResult,
} from '../../domain/proVectorTools';

interface WorkspaceCanvasProps {
  project: FontProject;
  glyph: GlyphDefinition;
  canvasHostRef: RefObject<HTMLDivElement | null>;
  canvasSize: { width: number; height: number };
  viewport: WorkspaceViewport;
  effectiveTool: ActiveTool;
  dragState: DragInteraction | null;
  isDraggingSvg: boolean;
  showNodes: boolean;
  showDimensions: boolean;
  wireframeMode: boolean;
  showCrosshair: boolean;
  showCurvatureComb: boolean;
  showReferenceGhost: boolean;
  showContextPreview: boolean;
  showMarkCloud?: boolean;
  hoveredGuideId: string | null;
  selectedGuideId: string | null;
  selectedAnchorId: string | null;
  selectedComponentId: string | null;
  selectedNodeIds: string[];
  selectedHandle: { nodeId: string; which: 'in' | 'out' } | null;
  pointerFontPos: { x: number; y: number } | null;
  activeSnapX: SnapResult | null;
  activeSnapY: SnapResult | null;
  activeAngledSnapGuideId?: string | null;
  altPressed: boolean;
  shiftPressed: boolean;
  currentSnapshot: WorkspaceSnapshot | null;
  transformedBounds: BoundingBox | null;
  outlineScreenBox: { x: number; y: number; width: number; height: number } | null;
  handlePositions: Array<{ handle: ScaleHandle; cx: number; cy: number }>;
  gridLines: {
    x: Array<{ pos: number; screen: number; major: boolean }>;
    y: Array<{ pos: number; screen: number; major: boolean }>;
  };
  metricLines: MetricReferenceLine[];
  allGuides: Guide[];
  originScreen: { x: number; y: number };
  awScreenX: number;
  lsbScreenX: number;
  rsbScreenX: number;
  ascenderY: number;
  descenderY: number;
  topMarkTopY: number;
  topMarkBottomY: number;
  bottomMarkTopY: number;
  bottomMarkBottomY: number;
  outlineDetails: TransformedOutlineDetails | null;
  editableGraph: EditableGlyphGraph | null;
  contextualNeighbors: {
    rightNeighbor: GlyphDefinition | null;
    leftNeighbor: GlyphDefinition | null;
  };
  joiningDiagnostics?: LiveJoiningDiagnostics | null;
  isMarkGlyph: boolean;
  previewPartnerGlyph: GlyphDefinition | null;
  markAttachmentPreview: MarkAttachmentPreview | null;
  markCloudOverlay?: MarkCloudResult | null;
  activeCaliper: CaliperMeasurement | null;
  pinnedRulers?: PinnedRuler[];
  onClearCaliper?: () => void;
  onConvertRulerToGuide?: (
    ruler: Pick<PinnedRuler, 'p1' | 'p2' | 'label'>,
    mode?: 'auto' | 'horizontal' | 'vertical' | 'angled',
    scope?: 'project' | 'glyph',
  ) => void;
  onDeletePinnedRuler?: (rulerId: string) => void;
  contextMenu: {
    clientX: number;
    clientY: number;
    target: WorkspaceContextTarget;
  } | null;
  contextMenuEntries: ContextMenuEntry[];
  onWheelZoom: (e: ReactWheelEvent<HTMLDivElement>) => void;
  onDragOver: (e: DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (e: DragEvent<HTMLDivElement>) => void;
  onMouseDown: (e: ReactMouseEvent<SVGSVGElement>) => void;
  onMouseMove: (e: ReactMouseEvent<SVGSVGElement>) => void;
  onMouseLeaveCanvas: () => void;
  onOpenContextMenu: (e: ReactMouseEvent<Element>, target: WorkspaceContextTarget) => void;
  onCloseContextMenu: () => void;
  onSetDragState: (drag: DragInteraction) => void;
  onSetHoveredGuideId: (updater: (prev: string | null) => string | null) => void;
  onSelectGuideId: (id: string) => void;
  onSelectAnchorId: (id: string) => void;
  onSelectComponentId: (id: string | null) => void;
  onSelectNodeIds: (ids: string[]) => void;
  onSelectHandle: (handle: { nodeId: string; which: 'in' | 'out' } | null) => void;
  onToggleNodeType: (nodeId: string) => void;
  onInsertNodeAtSegment: (contourId: string, segmentIndex: number, t: number) => void;
  onFindClosestSegmentHit: (
    graph: EditableGlyphGraph,
    pt: Point2D,
    maxDist: number,
  ) => EditableSegmentHit | null;
  onSetInspectorTab: (tab: InspectorTab) => void;
  shapePrimitiveKind: ShapePrimitiveKind;
  onSelectShapePrimitiveKind: (kind: ShapePrimitiveKind) => void;
  penDraftPoints: PenDraftPoint[];
  penHoveredStartPoint: boolean;
  knifePreviewIntersections: Point2D[];
  onCommitPenDraft: (closed: boolean) => void;
  onPopPenPoint: () => void;
  onCancelPenDraft: () => void;
  onDoubleClickPen: () => void;
  onAddExtrema: () => void;
  onRoundCoordinates: () => void;
  onRetractHandles: () => void;
  onRetractSingleHandle: (nodeId: string, which: 'in' | 'out') => void;
  onToggleSelectedNodesType: () => void;
  onBalanceHandles: () => void;
  onAlignSelectedNodes: (axis: 'x' | 'y') => void;
  onDistributeSelectedNodes: () => void;
  curvatureCombSegments: CurvatureCombSegment[];
  curveDiagnostics: CurveDiagnosticsReport | null;
  simplifyActive: boolean;
  simplifyTolerance: number;
  simplifyPreview: SimplifyGraphResult | null;
  onToggleSimplify: () => void;
  onSetSimplifyTolerance: (tol: number) => void;
  onApplySimplify: () => void;
  onCancelSimplify: () => void;
  calligraphySettings: CalligraphicNibSettings;
  onSetCalligraphySettings: (patch: Partial<CalligraphicNibSettings>) => void;
  onApplyCalligraphyPreset: (presetId: CalligraphicPresetId) => void;
  onCommitCalligraphyDraft: (expand: boolean) => void;
  expandStrokeActive: boolean;
  expandStrokePreview: ExpandGraphStrokesResult | null;
  onToggleExpandStroke: () => void;
  onApplyExpandStroke: () => void;
  onCancelExpandStroke: () => void;
}

export function WorkspaceCanvas(props: WorkspaceCanvasProps) {
  const {
    project,
    glyph,
    canvasHostRef,
    canvasSize,
    viewport,
    effectiveTool,
    dragState,
    isDraggingSvg,
    showNodes,
    showDimensions,
    wireframeMode,
    showCrosshair,
    showCurvatureComb,
    showReferenceGhost,
    showContextPreview,
    showMarkCloud = false,
    hoveredGuideId,
    selectedGuideId,
    selectedAnchorId,
    selectedComponentId,
    selectedNodeIds,
    selectedHandle,
    pointerFontPos,
    activeSnapX,
    activeSnapY,
    altPressed,
    shiftPressed,
    currentSnapshot,
    transformedBounds,
    outlineScreenBox,
    handlePositions,
    gridLines,
    metricLines,
    allGuides,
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
    editableGraph,
    contextualNeighbors,
    joiningDiagnostics = null,
    isMarkGlyph,
    previewPartnerGlyph,
    markAttachmentPreview,
    markCloudOverlay = null,
    activeCaliper,
    contextMenu,
    contextMenuEntries,
    onWheelZoom,
    onDragOver,
    onDragLeave,
    onDrop,
    onMouseDown,
    onMouseMove,
    onMouseLeaveCanvas,
    onOpenContextMenu,
    onCloseContextMenu,
    onSetDragState,
    onSetHoveredGuideId,
    onSelectGuideId,
    onSelectAnchorId,
    onSelectComponentId,
    onSelectNodeIds,
    onSelectHandle,
    onToggleNodeType,
    onInsertNodeAtSegment,
    onFindClosestSegmentHit,
    onSetInspectorTab,
    shapePrimitiveKind,
    onSelectShapePrimitiveKind,
    penDraftPoints,
    penHoveredStartPoint,
    knifePreviewIntersections,
    onCommitPenDraft,
    onPopPenPoint,
    onCancelPenDraft,
    onDoubleClickPen,
    onAddExtrema,
    onRoundCoordinates,
    onRetractHandles,
    onRetractSingleHandle,
    onToggleSelectedNodesType,
    onBalanceHandles,
    onAlignSelectedNodes,
    onDistributeSelectedNodes,
    curvatureCombSegments,
    curveDiagnostics,
    simplifyActive,
    simplifyTolerance,
    simplifyPreview,
    onToggleSimplify,
    onSetSimplifyTolerance,
    onApplySimplify,
    onCancelSimplify,
    calligraphySettings,
    onSetCalligraphySettings,
    onApplyCalligraphyPreset,
    onCommitCalligraphyDraft,
    expandStrokeActive,
    expandStrokePreview,
    onToggleExpandStroke,
    onApplyExpandStroke,
    onCancelExpandStroke,
  } = props;

  const isNodeMode = effectiveTool === 'nodes';

  const cursorClass =
    effectiveTool === 'pan'
      ? dragState?.kind === 'pan'
        ? 'cursor-grabbing'
        : 'cursor-grab'
      : effectiveTool === 'anchor' ||
          effectiveTool === 'measure' ||
          effectiveTool === 'pen' ||
          effectiveTool === 'calligraphy' ||
          effectiveTool === 'shapes' ||
          effectiveTool === 'knife'
        ? 'cursor-crosshair'
        : 'cursor-default';

  return (
    <div
      ref={canvasHostRef}
      dir="ltr"
      onWheel={onWheelZoom}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`flex-1 min-w-0 min-h-0 relative overflow-hidden ${cursorClass} ${
        isDraggingSvg ? 'ring-2 ring-inset ring-[#8CC63F] bg-[#1D2817]' : ''
      }`}
    >
      <svg
        data-testid="workspace-metric-preview"
        width="100%"
        height="100%"
        className="block"
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseLeave={onMouseLeaveCanvas}
        onDoubleClick={(e) => {
          if (effectiveTool === 'pen' || effectiveTool === 'calligraphy') {
            onDoubleClickPen();
            return;
          }
          if (!isNodeMode || !editableGraph) return;
          const rect = canvasHostRef.current?.getBoundingClientRect();
          const fp = screenToFont(
            viewport,
            rect ? e.clientX - rect.left : 0,
            rect ? e.clientY - rect.top : 0,
          );
          const hit = onFindClosestSegmentHit(
            editableGraph,
            fp,
            14 / Math.max(0.05, viewport.pixelsPerUnit),
          );
          if (hit) {
            onInsertNodeAtSegment(hit.contourId, hit.segmentIndex, hit.t);
          }
        }}
        onContextMenu={(e) => {
          const rect = canvasHostRef.current?.getBoundingClientRect();
          const fp = screenToFont(
            viewport,
            rect ? e.clientX - rect.left : 0,
            rect ? e.clientY - rect.top : 0,
          );
          if (isNodeMode && editableGraph) {
            const hit = onFindClosestSegmentHit(
              editableGraph,
              fp,
              14 / Math.max(0.05, viewport.pixelsPerUnit),
            );
            if (hit) {
              onOpenContextMenu(e, {
                kind: 'segment',
                contourId: hit.contourId,
                segmentIndex: hit.segmentIndex,
                t: hit.t,
                point: hit.point,
              });
              return;
            }
          }
          onOpenContextMenu(e, { kind: 'canvas', fontPos: fp });
        }}
        role="img"
        aria-label={`Interactive font-unit workspace for ${glyph.productionName}`}
      >
        <CanvasGridAndMetricsLayer
          project={project}
          glyph={glyph}
          canvasSize={canvasSize}
          viewport={viewport}
          effectiveTool={effectiveTool}
          dragState={dragState}
          currentSnapshot={currentSnapshot}
          showReferenceGhost={showReferenceGhost}
          showContextPreview={showContextPreview}
          gridLines={gridLines}
          metricLines={metricLines}
          originScreen={originScreen}
          awScreenX={awScreenX}
          lsbScreenX={lsbScreenX}
          rsbScreenX={rsbScreenX}
          ascenderY={ascenderY}
          descenderY={descenderY}
          topMarkTopY={topMarkTopY}
          topMarkBottomY={topMarkBottomY}
          bottomMarkTopY={bottomMarkTopY}
          bottomMarkBottomY={bottomMarkBottomY}
          contextualNeighbors={contextualNeighbors}
          joiningDiagnostics={joiningDiagnostics}
          onSetDragState={onSetDragState}
          onOpenContextMenu={onOpenContextMenu}
        />

        <CanvasGuidesLayer
          canvasHostRef={canvasHostRef}
          canvasSize={canvasSize}
          viewport={viewport}
          effectiveTool={effectiveTool}
          dragState={dragState}
          currentSnapshot={currentSnapshot}
          allGuides={allGuides}
          hoveredGuideId={hoveredGuideId}
          selectedGuideId={selectedGuideId}
          activeSnapX={activeSnapX}
          activeSnapY={activeSnapY}
          activeAngledSnapGuideId={props.activeAngledSnapGuideId}
          onSetDragState={onSetDragState}
          onSetHoveredGuideId={onSetHoveredGuideId}
          onSelectGuideId={onSelectGuideId}
          onOpenContextMenu={onOpenContextMenu}
        />

        <CanvasGlyphOutlineLayer
          glyph={glyph}
          projectGlyphs={project.glyphs}
          selectedComponentId={selectedComponentId}
          canvasHostRef={canvasHostRef}
          canvasSize={canvasSize}
          viewport={viewport}
          effectiveTool={effectiveTool}
          isNodeMode={isNodeMode}
          wireframeMode={wireframeMode}
          showDimensions={showDimensions}
          currentSnapshot={currentSnapshot}
          transformedBounds={transformedBounds}
          outlineScreenBox={outlineScreenBox}
          handlePositions={handlePositions}
          originScreen={originScreen}
          awScreenX={awScreenX}
          lsbScreenX={lsbScreenX}
          rsbScreenX={rsbScreenX}
          descenderY={descenderY}
          editableGraph={editableGraph}
          onSelectComponentId={onSelectComponentId}
          onSetDragState={onSetDragState}
          onOpenContextMenu={onOpenContextMenu}
          onFindClosestSegmentHit={onFindClosestSegmentHit}
        />

        <CanvasCurvatureAndSimplifyLayer
          viewport={viewport}
          showCurvatureComb={showCurvatureComb}
          curvatureCombSegments={curvatureCombSegments}
          curveDiagnostics={curveDiagnostics}
          simplifyPreviewGraph={simplifyActive ? (simplifyPreview?.graph ?? null) : null}
          expandStrokePreviewGraph={expandStrokeActive ? (expandStrokePreview?.graph ?? null) : null}
        />

        <CanvasNodesAndHandlesLayer
          glyph={glyph}
          canvasHostRef={canvasHostRef}
          viewport={viewport}
          effectiveTool={effectiveTool}
          isNodeMode={isNodeMode}
          showNodes={showNodes}
          altPressed={altPressed}
          shiftPressed={shiftPressed}
          dragState={dragState}
          currentSnapshot={currentSnapshot}
          editableGraph={editableGraph}
          selectedNodeIds={selectedNodeIds}
          selectedHandle={selectedHandle}
          pointerFontPos={pointerFontPos}
          penDraftPoints={penDraftPoints}
          penHoveredStartPoint={penHoveredStartPoint}
          calligraphySettings={calligraphySettings}
          knifePreviewIntersections={knifePreviewIntersections}
          onSetDragState={onSetDragState}
          onSelectNodeIds={onSelectNodeIds}
          onSelectHandle={onSelectHandle}
          onToggleNodeType={onToggleNodeType}
          onRetractSingleHandle={onRetractSingleHandle}
          onOpenContextMenu={onOpenContextMenu}
        />

        <CanvasAnchorsAndCaliperLayer
          glyph={glyph}
          canvasSize={canvasSize}
          viewport={viewport}
          effectiveTool={effectiveTool}
          currentSnapshot={currentSnapshot}
          selectedAnchorId={selectedAnchorId}
          isMarkGlyph={isMarkGlyph}
          previewPartnerGlyph={previewPartnerGlyph}
          markAttachmentPreview={markAttachmentPreview}
          showMarkCloud={showMarkCloud}
          markCloudOverlay={markCloudOverlay}
          activeCaliper={activeCaliper}
          pinnedRulers={props.pinnedRulers}
          showCrosshair={showCrosshair}
          pointerFontPos={pointerFontPos}
          onSelectAnchorId={onSelectAnchorId}
          onSetInspectorTab={onSetInspectorTab}
          onSetDragState={onSetDragState}
          onClearCaliper={props.onClearCaliper}
          onConvertRulerToGuide={props.onConvertRulerToGuide}
          onDeletePinnedRuler={props.onDeletePinnedRuler}
          onOpenContextMenu={onOpenContextMenu}
        />
      </svg>

      <CanvasFloatingToolHud
        glyph={glyph}
        viewport={viewport}
        canvasSize={canvasSize}
        editableGraph={editableGraph}
        effectiveTool={effectiveTool}
        dragState={dragState}
        isDraggingSvg={isDraggingSvg}
        shapePrimitiveKind={shapePrimitiveKind}
        penDraftPoints={penDraftPoints}
        selectedNodeIdsCount={selectedNodeIds.length}
        knifeIntersectionsCount={knifePreviewIntersections.length}
        activeSnapX={activeSnapX}
        activeSnapY={activeSnapY}
        pointerFontPos={pointerFontPos}
        activeCaliper={activeCaliper}
        altPressed={altPressed}
        shiftPressed={shiftPressed}
        onSelectShapePrimitiveKind={onSelectShapePrimitiveKind}
        onCommitPenDraft={onCommitPenDraft}
        onPopPenPoint={onPopPenPoint}
        onCancelPenDraft={onCancelPenDraft}
        onAddExtrema={onAddExtrema}
        onRoundCoordinates={onRoundCoordinates}
        onRetractHandles={onRetractHandles}
        onToggleSelectedNodesType={onToggleSelectedNodesType}
        onBalanceHandles={onBalanceHandles}
        onAlignSelectedNodes={onAlignSelectedNodes}
        onDistributeSelectedNodes={onDistributeSelectedNodes}
        simplifyActive={simplifyActive}
        simplifyTolerance={simplifyTolerance}
        simplifyPreview={simplifyPreview}
        onToggleSimplify={onToggleSimplify}
        onSetSimplifyTolerance={onSetSimplifyTolerance}
        onApplySimplify={onApplySimplify}
        onCancelSimplify={onCancelSimplify}
        calligraphySettings={calligraphySettings}
        onSetCalligraphySettings={onSetCalligraphySettings}
        onApplyCalligraphyPreset={onApplyCalligraphyPreset}
        onCommitCalligraphyDraft={onCommitCalligraphyDraft}
        expandStrokeActive={expandStrokeActive}
        expandStrokePreview={expandStrokePreview}
        onToggleExpandStroke={onToggleExpandStroke}
        onApplyExpandStroke={onApplyExpandStroke}
        onCancelExpandStroke={onCancelExpandStroke}
        showMarkCloud={showMarkCloud}
        markCloudOverlay={markCloudOverlay}
        showContextPreview={showContextPreview}
        joiningDiagnostics={joiningDiagnostics}
      />

      <StudioContextMenu
        open={Boolean(contextMenu)}
        clientX={contextMenu?.clientX ?? 0}
        clientY={contextMenu?.clientY ?? 0}
        entries={contextMenuEntries}
        onClose={onCloseContextMenu}
      />
    </div>
  );
}
