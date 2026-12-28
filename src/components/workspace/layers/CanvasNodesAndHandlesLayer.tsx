import { useMemo, useState, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';
import { findClosestSegmentHit, type EditableGlyphGraph, type EditableNode, type Point2D } from '../../../domain/nodeToolEngine';
import { getCanvasHandleScale } from '../../../domain/studioPreferences';
import type { GlyphDefinition } from '../../../domain/types';
import { cloneWorkspaceSnapshot, fontToScreen, screenToFont, type WorkspaceSnapshot, type WorkspaceViewport } from '../../../domain/workspaceEngine';
import { useStudioPreferences } from '../../../state/StudioPreferencesContext';
import type { ActiveTool, CalligraphicNibSettings, DragInteraction, PenDraftPoint, WorkspaceContextTarget } from '../workspaceTypes';
import { BezierHandlesOverlay } from './nodesLayer/BezierHandlesOverlay';
import { ContourDiagnosticsOverlay } from './nodesLayer/ContourDiagnosticsOverlay';
import { ContourNodeMarkers, SmartAlignGuidesOverlay } from './nodesLayer/ContourNodeMarkers';
import { NodeDragCoordBadge } from './nodesLayer/NodeDragCoordBadge';
import { ToolDrawingPreviewsOverlay } from './nodesLayer/ToolDrawingPreviewsOverlay';
import type { HandleRenderItem, NodeRenderItem } from './nodesLayer/nodesLayerTypes';

interface CanvasNodesAndHandlesLayerProps {
  glyph: GlyphDefinition;
  canvasHostRef: RefObject<HTMLDivElement | null>;
  viewport: WorkspaceViewport;
  effectiveTool: ActiveTool;
  isNodeMode: boolean;
  showNodes: boolean;
  snapEnabled?: boolean;
  altPressed: boolean;
  shiftPressed: boolean;
  dragState: DragInteraction | null;
  currentSnapshot: WorkspaceSnapshot | null;
  editableGraph: EditableGlyphGraph | null;
  selectedNodeIds: string[];
  selectedHandle: { nodeId: string; which: 'in' | 'out' } | null;
  pointerFontPos: { x: number; y: number } | null;
  penDraftPoints: PenDraftPoint[];
  penHoveredStartPoint: boolean;
  penDrawMode?: 'contour' | 'live_spine';
  penSpineBaseWidth?: number;
  calligraphySettings: CalligraphicNibSettings;
  knifePreviewIntersections: Point2D[];
  onSetDragState: (drag: DragInteraction) => void;
  onSelectNodeIds: (ids: string[]) => void;
  onSelectHandle: (handle: { nodeId: string; which: 'in' | 'out' } | null) => void;
  onToggleNodeType: (nodeId: string) => void;
  onRetractSingleHandle: (nodeId: string, which: 'in' | 'out') => void;
  onOpenContextMenu: (e: ReactMouseEvent<Element>, target: WorkspaceContextTarget) => void;
}

export function CanvasNodesAndHandlesLayer({
  glyph,
  canvasHostRef,
  viewport,
  effectiveTool,
  isNodeMode,
  showNodes,
  snapEnabled = true,
  altPressed,
  shiftPressed,
  dragState,
  currentSnapshot,
  editableGraph,
  selectedNodeIds,
  selectedHandle,
  pointerFontPos,
  penDraftPoints,
  penHoveredStartPoint,
  penDrawMode = 'contour',
  penSpineBaseWidth = 72,
  calligraphySettings,
  knifePreviewIntersections,
  onSetDragState,
  onSelectNodeIds,
  onSelectHandle,
  onToggleNodeType,
  onRetractSingleHandle,
  onOpenContextMenu,
}: CanvasNodesAndHandlesLayerProps) {
  const { preferences } = useStudioPreferences();
  const handleScale = getCanvasHandleScale(preferences.canvas.handleSize);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredHandle, setHoveredHandle] = useState<{
    nodeId: string;
    which: 'in' | 'out';
  } | null>(null);

  const selectedNodeSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);

  const hoveredSegmentPreview = useMemo(() => {
    if (
      !isNodeMode ||
      !editableGraph ||
      !pointerFontPos ||
      dragState !== null ||
      hoveredNodeId !== null ||
      hoveredHandle !== null
    ) {
      return null;
    }
    const maxDistFont = 11 / Math.max(0.05, viewport.pixelsPerUnit);
    const manualGraph: EditableGlyphGraph = {
      contours: editableGraph.contours.filter((c) => !c.layerMeta?.sourceSpineId),
      pathEntryCount: editableGraph.pathEntryCount,
    };
    if (manualGraph.contours.length === 0) return null;
    const hit = findClosestSegmentHit(manualGraph, pointerFontPos, maxDistFont);
    if (!hit) return null;
    const contour = manualGraph.contours.find((c) => c.id === hit.contourId);
    if (!contour || contour.nodes.length < 2) return null;
    const n = contour.nodes.length;
    const a = contour.nodes[hit.segmentIndex];
    const b = contour.nodes[(hit.segmentIndex + 1) % n];
    if (!a || !b) return null;

    const p0 = fontToScreen(viewport, a.x, a.y);
    const p3 = fontToScreen(viewport, b.x, b.y);
    const hasCurve = Boolean(a.handleOut || b.handleIn);
    let pathD: string;
    if (hasCurve) {
      const p1 = a.handleOut ? fontToScreen(viewport, a.handleOut.x, a.handleOut.y) : p0;
      const p2 = b.handleIn ? fontToScreen(viewport, b.handleIn.x, b.handleIn.y) : p3;
      pathD = `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y} ${p2.x} ${p2.y} ${p3.x} ${p3.y}`;
    } else {
      pathD = `M ${p0.x} ${p0.y} L ${p3.x} ${p3.y}`;
    }
    const insertPt = fontToScreen(viewport, hit.point.x, hit.point.y);
    return { pathD, insertPt, hit };
  }, [dragState, editableGraph, hoveredHandle, hoveredNodeId, isNodeMode, pointerFontPos, viewport]);

  const handleNodeMouseDown = (
    e: ReactMouseEvent<SVGElement>,
    node: EditableNode,
    isSelected: boolean,
  ) => {
    if (!isNodeMode || e.button !== 0 || !currentSnapshot || !editableGraph) return;
    e.stopPropagation();
    const rect = canvasHostRef.current?.getBoundingClientRect();
    const fp = screenToFont(viewport, rect ? e.clientX - rect.left : 0, rect ? e.clientY - rect.top : 0);

    if (e.altKey) {
      onSelectNodeIds([node.id]);
      onSelectHandle({ nodeId: node.id, which: 'out' });
      onSetDragState({
        kind: 'move_handle',
        nodeId: node.id,
        which: 'out',
        initialGraph: editableGraph,
        initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
        hasMoved: false,
        startFontX: fp.x,
        startFontY: fp.y,
        pullOutAuto: true,
      });
      return;
    }

    onSelectHandle(null);

    if (e.shiftKey) {
      const nextIds = isSelected
        ? selectedNodeIds.filter((id) => id !== node.id)
        : [...selectedNodeIds, node.id];
      onSelectNodeIds(nextIds);
      return;
    }

    const activeIds = isSelected ? selectedNodeIds : [node.id];
    if (!isSelected) onSelectNodeIds(activeIds);
    onSetDragState({
      kind: 'move_nodes',
      startFontX: fp.x,
      startFontY: fp.y,
      initialGraph: editableGraph,
      initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
      selectedNodeIds: activeIds,
      primaryNodeId: node.id,
      hasMoved: false,
      collapseOnClick: isSelected && selectedNodeIds.length > 1,
    });
  };

  const handleControlHandleMouseDown = (
    e: ReactMouseEvent<SVGElement>,
    nodeId: string,
    which: 'in' | 'out',
    handlePt: Point2D,
  ) => {
    if (!isNodeMode || e.button !== 0 || !currentSnapshot || !editableGraph) return;
    e.stopPropagation();
    const rect = canvasHostRef.current?.getBoundingClientRect();
    const fp = screenToFont(viewport, rect ? e.clientX - rect.left : 0, rect ? e.clientY - rect.top : 0);
    onSelectNodeIds([nodeId]);
    onSelectHandle({ nodeId, which });
    onSetDragState({
      kind: 'move_handle',
      nodeId,
      which,
      initialGraph: editableGraph,
      initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
      hasMoved: false,
      startFontX: fp.x,
      startFontY: fp.y,
      initialHandleX: handlePt.x,
      initialHandleY: handlePt.y,
    });
  };

  const layeredElements = useMemo(() => {
    if (!editableGraph) {
      return {
        ambientHandles: [] as HandleRenderItem[],
        activeHandles: [] as HandleRenderItem[],
        unselectedNodes: [] as NodeRenderItem[],
        selectedNodes: [] as NodeRenderItem[],
      };
    }

    const totalNodes = editableGraph.contours.reduce((acc, c) => acc + c.nodes.length, 0);
    const showAmbientHandles = totalNodes <= 140;

    const ambientHandles: HandleRenderItem[] = [];
    const activeHandles: HandleRenderItem[] = [];
    const unselectedNodes: NodeRenderItem[] = [];
    const selectedNodes: NodeRenderItem[] = [];

    const activeDragHandleNodeId =
      dragState?.kind === 'move_handle' ? dragState.nodeId : null;
    const activeDragSegment =
      dragState?.kind === 'drag_segment'
        ? { contourId: dragState.contourId, segmentIndex: dragState.segmentIndex }
        : null;

    for (const contour of editableGraph.contours) {
      if (contour.layerMeta && contour.layerMeta.visible === false) continue;
      if (contour.layerMeta?.sourceSpineId) continue;
      const contourLocked = Boolean(contour.layerMeta?.locked);
      const count = contour.nodes.length;
      for (let nIdx = 0; nIdx < count; nIdx += 1) {
        const node = contour.nodes[nIdx];
        const np = fontToScreen(viewport, node.x, node.y);
        const isSelected = !contourLocked && selectedNodeSet.has(node.id);
        const isNodeHovered = !contourLocked && hoveredNodeId === node.id;

        const isDraggingInSeg = Boolean(
          activeDragSegment &&
            activeDragSegment.contourId === contour.id &&
            (activeDragSegment.segmentIndex + 1) % count === nIdx,
        );
        const isDraggingOutSeg = Boolean(
          activeDragSegment &&
            activeDragSegment.contourId === contour.id &&
            activeDragSegment.segmentIndex === nIdx,
        );

        const pushHandle = (which: 'in' | 'out', pt: Point2D | null) => {
          if (!pt) return;
          const hp = fontToScreen(viewport, pt.x, pt.y);
          const distPx = Math.hypot(hp.x - np.x, hp.y - np.y);
          const isSelectedHandle =
            selectedHandle?.nodeId === node.id && selectedHandle.which === which;
          const isHovered =
            hoveredHandle?.nodeId === node.id && hoveredHandle.which === which;
          const isDraggingAdjacentSeg =
            which === 'in' ? isDraggingInSeg : isDraggingOutSeg;

          const isActive =
            isSelected ||
            isSelectedHandle ||
            isHovered ||
            isDraggingAdjacentSeg ||
            activeDragHandleNodeId === node.id;

          if (!isActive && !showAmbientHandles) return;

          const item: HandleRenderItem = {
            contourId: contour.id,
            node,
            which,
            pt,
            np,
            hp,
            distPx,
            isActive,
            isSelectedHandle,
            isHovered,
          };
          if (isActive) {
            activeHandles.push(item);
          } else {
            ambientHandles.push(item);
          }
        };

        if (!contourLocked) {
          pushHandle('in', node.handleIn);
          pushHandle('out', node.handleOut);
        }

        const nodeItem: NodeRenderItem = {
          contour,
          node,
          nIdx,
          np,
          isSelected,
          isHovered: isNodeHovered,
          isLocked: contourLocked,
        };
        if (isSelected) {
          selectedNodes.push(nodeItem);
        } else {
          unselectedNodes.push(nodeItem);
        }
      }
    }

    return { ambientHandles, activeHandles, unselectedNodes, selectedNodes };
  }, [
    dragState,
    editableGraph,
    hoveredHandle,
    hoveredNodeId,
    selectedHandle,
    selectedNodeSet,
    viewport,
  ]);

  const handleLeaveHandle = (nodeId: string, which: 'in' | 'out') => {
    setHoveredHandle((prev) =>
      prev && prev.nodeId === nodeId && prev.which === which ? null : prev,
    );
  };

  const handleLeaveNode = (nodeId: string) => {
    setHoveredNodeId((prev) => (prev === nodeId ? null : prev));
  };

  return (
    <>
      {glyph.asset && (isNodeMode || showNodes) && editableGraph && (
        <g data-testid="workspace-vector-nodes" pointerEvents={isNodeMode ? 'auto' : 'none'}>
          {hoveredSegmentPreview && (
            <g data-testid="hovered-segment-preview" pointerEvents="none">
              <path
                d={hoveredSegmentPreview.pathD}
                fill="none"
                stroke="#8CC63F"
                strokeWidth={2.4}
                strokeOpacity={0.72}
                strokeLinecap="round"
              />
              {altPressed && (
                <g data-testid="segment-insert-preview-dot">
                  <circle
                    cx={hoveredSegmentPreview.insertPt.x}
                    cy={hoveredSegmentPreview.insertPt.y}
                    r={7}
                    fill="rgba(140, 198, 63, 0.22)"
                    stroke="#8CC63F"
                    strokeWidth={1.25}
                  />
                  <line
                    x1={hoveredSegmentPreview.insertPt.x - 3}
                    y1={hoveredSegmentPreview.insertPt.y}
                    x2={hoveredSegmentPreview.insertPt.x + 3}
                    y2={hoveredSegmentPreview.insertPt.y}
                    stroke="#8CC63F"
                    strokeWidth={1.4}
                  />
                  <line
                    x1={hoveredSegmentPreview.insertPt.x}
                    y1={hoveredSegmentPreview.insertPt.y - 3}
                    x2={hoveredSegmentPreview.insertPt.x}
                    y2={hoveredSegmentPreview.insertPt.y + 3}
                    stroke="#8CC63F"
                    strokeWidth={1.4}
                  />
                </g>
              )}
            </g>
          )}

          <BezierHandlesOverlay
            testId="vector-handles-ambient"
            items={layeredElements.ambientHandles}
            isNodeMode={isNodeMode}
            handleScale={handleScale}
            onHoverHandle={setHoveredHandle}
            onLeaveHandle={handleLeaveHandle}
            onHandleMouseDown={handleControlHandleMouseDown}
            onRetractSingleHandle={onRetractSingleHandle}
          />

          <ContourNodeMarkers
            testId="vector-nodes-unselected"
            items={layeredElements.unselectedNodes}
            isNodeMode={isNodeMode}
            altPressed={altPressed}
            handleScale={handleScale}
            onHoverNode={setHoveredNodeId}
            onLeaveNode={handleLeaveNode}
            onNodeMouseDown={handleNodeMouseDown}
            onSelectNodeIds={onSelectNodeIds}
            onToggleNodeType={onToggleNodeType}
            onOpenContextMenu={onOpenContextMenu}
          />

          <ContourNodeMarkers
            testId="vector-nodes-selected"
            items={layeredElements.selectedNodes}
            isNodeMode={isNodeMode}
            altPressed={altPressed}
            handleScale={handleScale}
            onHoverNode={setHoveredNodeId}
            onLeaveNode={handleLeaveNode}
            onNodeMouseDown={handleNodeMouseDown}
            onSelectNodeIds={onSelectNodeIds}
            onToggleNodeType={onToggleNodeType}
            onOpenContextMenu={onOpenContextMenu}
          />

          <BezierHandlesOverlay
            testId="vector-handles-active"
            items={layeredElements.activeHandles}
            isNodeMode={isNodeMode}
            handleScale={handleScale}
            onHoverHandle={setHoveredHandle}
            onLeaveHandle={handleLeaveHandle}
            onHandleMouseDown={handleControlHandleMouseDown}
            onRetractSingleHandle={onRetractSingleHandle}
          />

          <SmartAlignGuidesOverlay
            dragState={dragState}
            editableGraph={editableGraph}
            viewport={viewport}
            snapEnabled={snapEnabled}
            altPressed={altPressed}
          />

          <ContourDiagnosticsOverlay
            editableGraph={editableGraph}
            viewport={viewport}
            showDirectionArrows={preferences.canvas.defaultShowDirectionArrows}
            showOpenContourWarnings={preferences.canvas.defaultShowOpenContourWarnings}
          />

          <NodeDragCoordBadge
            enabled={preferences.canvas.showNodeCoordinatesOnDrag}
            editableGraph={editableGraph}
            dragState={dragState}
            viewport={viewport}
            altPressed={altPressed}
            shiftPressed={shiftPressed}
          />
        </g>
      )}

      <ToolDrawingPreviewsOverlay
        viewport={viewport}
        effectiveTool={effectiveTool}
        shiftPressed={shiftPressed}
        dragState={dragState}
        pointerFontPos={pointerFontPos}
        penDraftPoints={penDraftPoints}
        penHoveredStartPoint={penHoveredStartPoint}
        penDrawMode={penDrawMode}
        penSpineBaseWidth={penSpineBaseWidth}
        calligraphySettings={calligraphySettings}
        knifePreviewIntersections={knifePreviewIntersections}
      />
    </>
  );
}
