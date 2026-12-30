import {
  useCallback,
  useMemo,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { StudioContextMenu, type ContextMenuEntry } from '../StudioContextMenu';
import type { MarkAttachmentPreview } from '../../domain/anchorEngine';
import type {
  LiveJoiningDiagnostics,
  MarkCloudResult,
} from '../../domain/arabicSmartTools';
import type { StackedDiacriticPreviewResult } from '../../domain/stackedDiacriticPreview';
import type {
  EditableGlyphGraph,
  EditableSegmentHit,
  Point2D,
} from '../../domain/nodeToolEngine';
import type { GlyphWindingReport } from '../../domain/pathGeometry';
import type {
  BoundingBox,
  FontProject,
  GlyphDefinition,
  Guide,
  LiveSpineStroke,
  PinnedRuler,
  SpineWidthStop,
} from '../../domain/types';
import type { CanvasSelectableObject } from '../../domain/vector/canvasObjectSelection';
import {
  screenToFont,
  type CaliperMeasurement,
  type ScaleHandle,
  type SnapResult,
  type TransformedOutlineDetails,
  type WorkspaceSnapshot,
  type WorkspaceViewport,
} from '../../domain/workspaceEngine';
import { resolveCanvasCursor } from '../../domain/workspace/viewportWheelMath';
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
import {
  CanvasLiveSpineOverlay,
  SpineWidthStopPopover,
} from './layers/CanvasLiveSpineOverlay';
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

import type { ActiveMasterCanvasPreview } from './MasterSwitcherStrip';

interface WorkspaceCanvasProps {
  project: FontProject;
  glyph: GlyphDefinition;
  activeMasterOverlay?: ActiveMasterCanvasPreview | null;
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
    x: Array<{ pos: number; screen: number; major: boolean; tier: 'major' | 'mid' | 'minor' | 'micro' }>;
    y: Array<{ pos: number; screen: number; major: boolean; tier: 'major' | 'mid' | 'minor' | 'micro' }>;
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
    rightShiftX?: number | null;
    leftShiftX?: number | null;
  };
  joiningDiagnostics?: LiveJoiningDiagnostics | null;
  onSelectGlyph?: (glyphId: string) => void;
  isMarkGlyph: boolean;
  previewPartnerGlyph: GlyphDefinition | null;
  markAttachmentPreview: MarkAttachmentPreview | null;
  markCloudOverlay?: MarkCloudResult | null;
  stackedDiacriticPreview?: StackedDiacriticPreviewResult | null;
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
  fontLiveSpines: LiveSpineStroke[];
  fastPreviewSpineId: string | null;
  fastPreviewPath: string | null;
  selectedSpineId: string | null;
  selectedWidthStopId: string | null;
  selectedSpineNodeId?: string | null;
  penDrawMode?: 'contour' | 'live_spine';
  onSetPenDrawMode?: (mode: 'contour' | 'live_spine') => void;
  penSpineBaseWidth?: number;
  onSetPenSpineBaseWidth?: (width: number) => void;
  continuingSpineId?: string | null;
  stopPopover: {
    spineId: string;
    stopId: string;
    screenX: number;
    screenY: number;
  } | null;
  onSelectSpineId: (id: string | null) => void;
  onSelectWidthStopId: (id: string | null) => void;
  onSelectSpineNode?: (spineId: string, nodeId: string | null) => void;
  onToggleSpineNodeType?: (spineId: string, nodeId: string) => void;
  onInsertSpineNode?: (spineId: string, fontPoint: { x: number; y: number }) => void;
  onActivateWidthTool?: (spineId: string) => void;
  onStartDrawLiveSpine?: () => void;
  onContinueLiveSpine?: (spineId: string) => void;
  onConvertOpenContourToLiveSpine?: (contourId: string) => void;
  onSetStopPopover: (
    next: { spineId: string; stopId: string; screenX: number; screenY: number } | null,
  ) => void;
  onCommitPenAsLiveSpine: (closed?: boolean) => void;
  onCommitCalligraphyAsLiveSpine?: () => void;
  onUpdateLiveSpineStop: (
    spineId: string,
    stopId: string,
    patch: Partial<SpineWidthStop>,
  ) => void;
  onDeleteLiveSpineStop: (spineId: string, stopId: string) => void;
  canvasObjects?: CanvasSelectableObject[];
  selectedObjectIds?: string[];
  hoveredObjectId?: string | null;
  onHoverObjectId?: (id: string | null) => void;
  onSelectObjectIds?: (ids: string[]) => void;
  onDoubleClickObject?: (obj: CanvasSelectableObject) => void;
  onDuplicateSelectedObjects?: () => void;
  windingReport?: GlyphWindingReport | null;
  onFixPathHygiene?: () => void;
  onDeleteSelectedObjects?: () => void;
  onFlipSelectedObjects?: (axis: 'horizontal' | 'vertical') => void;
  onAlignSelectedObjects?: (
    alignment: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom',
  ) => void;
  onEditSelectedObjectNodes?: () => void;
  inspectorDockedOpen?: boolean;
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
    onSelectGlyph,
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
    fontLiveSpines,
    fastPreviewSpineId,
    fastPreviewPath,
    selectedSpineId,
    selectedWidthStopId,
    selectedSpineNodeId = null,
    penDrawMode = 'contour',
    onSetPenDrawMode,
    penSpineBaseWidth = 72,
    onSetPenSpineBaseWidth,
    continuingSpineId = null,
    stopPopover,
    onSelectSpineId,
    onSelectWidthStopId,
    onSelectSpineNode,
    onToggleSpineNodeType,
    onInsertSpineNode,
    onActivateWidthTool,
    onStartDrawLiveSpine,
    onContinueLiveSpine,
    onConvertOpenContourToLiveSpine,
    onSetStopPopover,
    onCommitPenAsLiveSpine,
    onCommitCalligraphyAsLiveSpine,
    onUpdateLiveSpineStop,
    onDeleteLiveSpineStop,
    canvasObjects = [],
    selectedObjectIds = [],
    hoveredObjectId = null,
    onHoverObjectId,
    onSelectObjectIds,
    onDoubleClickObject,
    onDuplicateSelectedObjects,
    onDeleteSelectedObjects,
    onFlipSelectedObjects,
    onAlignSelectedObjects,
    onEditSelectedObjectNodes,
  } = props;

  const selectionHasLiveSpine = selectedObjectIds.some((id) => id.startsWith('spine:'));
  const firstSelectedSpineId =
    selectedObjectIds.find((id) => id.startsWith('spine:'))?.slice('spine:'.length) ?? null;

  const isNodeMode = effectiveTool === 'nodes';
  const activeSpineForHud = useMemo(
    () => fontLiveSpines.find((s) => s.id === selectedSpineId) ?? fontLiveSpines[0] ?? null,
    [fontLiveSpines, selectedSpineId],
  );
  const firstOpenContourId = useMemo(
    () =>
      editableGraph?.contours.find(
        (c) => !c.closed && !c.layerMeta?.sourceSpineId && c.nodes.length >= 2,
      )?.id ?? null,
    [editableGraph],
  );
  const manualContoursGraph = useMemo(
    () =>
      editableGraph
        ? {
            ...editableGraph,
            contours: editableGraph.contours.filter((c) => !c.layerMeta?.sourceSpineId),
          }
        : null,
    [editableGraph],
  );
  const popoverSpine = useMemo(
    () => (stopPopover ? fontLiveSpines.find((s) => s.id === stopPopover.spineId) ?? null : null),
    [fontLiveSpines, stopPopover],
  );
  const popoverStop = useMemo(
    () =>
      popoverSpine && stopPopover
        ? popoverSpine.widthStops.find((st) => st.id === stopPopover.stopId) ?? null
        : null,
    [popoverSpine, stopPopover],
  );
  const handleOpenStopPopover = useCallback(
    (spineId: string, stopId: string, screenX: number, screenY: number) =>
      onSetStopPopover({ spineId, stopId, screenX, screenY }),
    [onSetStopPopover],
  );
  const handleCloseStopPopover = useCallback(() => onSetStopPopover(null), [onSetStopPopover]);
  const handleContinueSelectedSpine = useMemo(
    () =>
      activeSpineForHud && !activeSpineForHud.closed && onContinueLiveSpine
        ? () => onContinueLiveSpine(activeSpineForHud.id)
        : undefined,
    [activeSpineForHud, onContinueLiveSpine],
  );
  const handleActivateWidthToolFromSelection = useMemo(
    () =>
      firstSelectedSpineId && onActivateWidthTool
        ? () => onActivateWidthTool(firstSelectedSpineId)
        : undefined,
    [firstSelectedSpineId, onActivateWidthTool],
  );

  const cursorClass = resolveCanvasCursor(effectiveTool, dragState?.kind);

  return (
    <div
      ref={canvasHostRef}
      dir="ltr"
      data-canvas-cursor={cursorClass}
      onWheel={onWheelZoom}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`flex-1 min-w-0 min-h-0 relative overflow-hidden ${cursorClass} ${
        isDraggingSvg ? 'ring-2 ring-inset ring-accent-primary bg-[#162112]' : 'bg-surface-canvas'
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
          if (!isNodeMode || !manualContoursGraph || manualContoursGraph.contours.length === 0) {
            return;
          }
          const rect = canvasHostRef.current?.getBoundingClientRect();
          const fp = screenToFont(
            viewport,
            rect ? e.clientX - rect.left : 0,
            rect ? e.clientY - rect.top : 0,
          );
          const hit = onFindClosestSegmentHit(
            manualContoursGraph,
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
          if (isNodeMode && manualContoursGraph && manualContoursGraph.contours.length > 0) {
            const hit = onFindClosestSegmentHit(
              manualContoursGraph,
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
          onSelectGlyph={onSelectGlyph}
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
          snapEnabled={project.snapPreferences.enabled}
          altPressed={altPressed}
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
          fastPreviewSpineId={fastPreviewSpineId}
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
          dragState={dragState}
          fontLiveSpines={fontLiveSpines}
          canvasObjects={canvasObjects}
          selectedObjectIds={selectedObjectIds}
          hoveredObjectId={hoveredObjectId}
          onHoverObjectId={onHoverObjectId}
          onSelectObjectIds={onSelectObjectIds}
          onSelectSpineId={onSelectSpineId}
          onDoubleClickObject={onDoubleClickObject}
          onSelectComponentId={onSelectComponentId}
          onSetDragState={onSetDragState}
          onOpenContextMenu={onOpenContextMenu}
          onFindClosestSegmentHit={onFindClosestSegmentHit}
        />

        {props.activeMasterOverlay && !props.activeMasterOverlay.isDefault && (
          <g data-testid="workspace-master-canvas-overlay" pointerEvents="none">
            <g
              transform={`translate(${viewport.originScreenX}, ${viewport.originScreenY}) scale(${viewport.pixelsPerUnit}, ${-viewport.pixelsPerUnit})`}
            >
              {props.activeMasterOverlay.normalizedPathData.map((d, idx) => (
                <path
                  key={`master-ov-${idx}`}
                  d={d}
                  fill="#8CC63F"
                  fillOpacity={props.activeMasterOverlay?.showDefaultGhost ? 0.2 : 0.34}
                  stroke="#8CC63F"
                  strokeWidth={Math.max(1.2, 1.5 / Math.max(0.05, viewport.pixelsPerUnit))}
                  strokeDasharray={
                    props.activeMasterOverlay?.showDefaultGhost
                      ? `${6 / Math.max(0.05, viewport.pixelsPerUnit)} ${4 / Math.max(0.05, viewport.pixelsPerUnit)}`
                      : undefined
                  }
                />
              ))}
              {props.activeMasterOverlay.anchors.map((anc) => {
                const r = 4.5 / Math.max(0.05, viewport.pixelsPerUnit);
                return (
                  <g key={`m-anc-${anc.id}`} transform={`translate(${anc.x}, ${anc.y})`}>
                    <circle
                      r={r}
                      fill="none"
                      stroke="#E6C47A"
                      strokeWidth={1.4 / Math.max(0.05, viewport.pixelsPerUnit)}
                    />
                  </g>
                );
              })}
            </g>
            {/* Active master advance width guide */}
            <line
              x1={viewport.originScreenX + props.activeMasterOverlay.advanceWidth * viewport.pixelsPerUnit}
              y1={0}
              x2={viewport.originScreenX + props.activeMasterOverlay.advanceWidth * viewport.pixelsPerUnit}
              y2={canvasSize.height}
              stroke="#8CC63F"
              strokeWidth={1}
              strokeOpacity={0.75}
              strokeDasharray="4 3"
            />
          </g>
        )}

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
          snapEnabled={project.snapPreferences.enabled}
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
          penDrawMode={penDrawMode}
          penSpineBaseWidth={penSpineBaseWidth}
          calligraphySettings={calligraphySettings}
          knifePreviewIntersections={knifePreviewIntersections}
          onSetDragState={onSetDragState}
          onSelectNodeIds={onSelectNodeIds}
          onSelectHandle={onSelectHandle}
          onToggleNodeType={onToggleNodeType}
          onRetractSingleHandle={onRetractSingleHandle}
          onOpenContextMenu={onOpenContextMenu}
        />

        <CanvasLiveSpineOverlay
          fontLiveSpines={fontLiveSpines}
          fastPreviewPath={fastPreviewPath}
          viewport={viewport}
          effectiveTool={effectiveTool}
          wireframeMode={wireframeMode}
          dragState={dragState}
          currentSnapshot={currentSnapshot}
          pointerFontPos={pointerFontPos}
          selectedSpineId={selectedSpineId}
          selectedWidthStopId={selectedWidthStopId}
          selectedSpineNodeId={selectedSpineNodeId}
          onSelectSpineId={onSelectSpineId}
          onSelectWidthStopId={onSelectWidthStopId}
          onSelectSpineNode={onSelectSpineNode}
          onToggleSpineNodeType={onToggleSpineNodeType}
          onInsertSpineNode={onInsertSpineNode}
          onActivateWidthTool={onActivateWidthTool}
          onOpenStopPopover={handleOpenStopPopover}
          onSetDragState={onSetDragState}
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
          stackedDiacriticPreview={props.stackedDiacriticPreview}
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
        penDrawMode={penDrawMode}
        onSetPenDrawMode={onSetPenDrawMode}
        penSpineBaseWidth={penSpineBaseWidth}
        onSetPenSpineBaseWidth={onSetPenSpineBaseWidth}
        continuingSpineId={continuingSpineId}
        onCommitPenAsLiveSpine={onCommitPenAsLiveSpine}
        onCommitCalligraphyAsLiveSpine={onCommitCalligraphyAsLiveSpine}
        liveSpinesCount={fontLiveSpines.length}
        selectedSpineMode={activeSpineForHud?.mode ?? null}
        selectedSpineClosed={Boolean(activeSpineForHud?.closed)}
        onStartDrawLiveSpine={onStartDrawLiveSpine}
        onContinueSelectedSpine={handleContinueSelectedSpine}
        firstOpenContourId={firstOpenContourId}
        onConvertOpenContourToLiveSpine={onConvertOpenContourToLiveSpine}
        selectedObjectIdsCount={selectedObjectIds.length}
        selectionHasLiveSpine={selectionHasLiveSpine}
        onDuplicateSelectedObjects={onDuplicateSelectedObjects}
        onDeleteSelectedObjects={onDeleteSelectedObjects}
        onFlipSelectedObjects={onFlipSelectedObjects}
        onAlignSelectedObjects={onAlignSelectedObjects}
        onEditSelectedObjectNodes={onEditSelectedObjectNodes}
        onActivateWidthToolFromSelection={handleActivateWidthToolFromSelection}
        inspectorDockedOpen={props.inspectorDockedOpen}
        windingReport={props.windingReport}
        onFixPathHygiene={props.onFixPathHygiene}
      />

      {stopPopover && popoverSpine && popoverStop && (
        <SpineWidthStopPopover
          spine={popoverSpine}
          stop={popoverStop}
          screenX={stopPopover.screenX}
          screenY={stopPopover.screenY}
          canvasSize={canvasSize}
          onUpdateStop={onUpdateLiveSpineStop}
          onDeleteStop={onDeleteLiveSpineStop}
          onClose={handleCloseStopPopover}
        />
      )}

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
