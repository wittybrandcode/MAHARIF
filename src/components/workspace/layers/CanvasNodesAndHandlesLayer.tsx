import { useMemo, useState, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';
import {
  constrainAngleStep,
  findClosestSegmentHit,
  findIntraContourSmartAlignGuides,
  type EditableContour,
  type EditableGlyphGraph,
  type EditableNode,
  type Point2D,
} from '../../../domain/nodeToolEngine';
import {
  buildCalligraphicPreviewSvgPath,
  normalizeNibSettings,
} from '../../../domain/proVectorTools';
import type { GlyphDefinition } from '../../../domain/types';
import {
  cloneWorkspaceSnapshot,
  fontToScreen,
  screenToFont,
  type WorkspaceSnapshot,
  type WorkspaceViewport,
} from '../../../domain/workspaceEngine';
import type {
  ActiveTool,
  CalligraphicNibSettings,
  DragInteraction,
  PenDraftPoint,
  WorkspaceContextTarget,
} from '../workspaceTypes';

interface CanvasNodesAndHandlesLayerProps {
  glyph: GlyphDefinition;
  canvasHostRef: RefObject<HTMLDivElement | null>;
  viewport: WorkspaceViewport;
  effectiveTool: ActiveTool;
  isNodeMode: boolean;
  showNodes: boolean;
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
  calligraphySettings: CalligraphicNibSettings;
  knifePreviewIntersections: Point2D[];
  onSetDragState: (drag: DragInteraction) => void;
  onSelectNodeIds: (ids: string[]) => void;
  onSelectHandle: (handle: { nodeId: string; which: 'in' | 'out' } | null) => void;
  onToggleNodeType: (nodeId: string) => void;
  onRetractSingleHandle: (nodeId: string, which: 'in' | 'out') => void;
  onOpenContextMenu: (e: ReactMouseEvent<Element>, target: WorkspaceContextTarget) => void;
}

interface HandleRenderItem {
  contourId: string;
  node: EditableNode;
  which: 'in' | 'out';
  pt: Point2D;
  np: { x: number; y: number };
  hp: { x: number; y: number };
  distPx: number;
  isActive: boolean;
  isSelectedHandle: boolean;
  isHovered: boolean;
}

interface NodeRenderItem {
  contour: EditableContour;
  node: EditableNode;
  nIdx: number;
  np: { x: number; y: number };
  isSelected: boolean;
  isHovered: boolean;
  isLocked: boolean;
}

const NODE_HIT_RADIUS_PX = 11;
const HANDLE_HIT_RADIUS_PX = 12;

export function CanvasNodesAndHandlesLayer({
  glyph,
  canvasHostRef,
  viewport,
  effectiveTool,
  isNodeMode,
  showNodes,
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
  calligraphySettings,
  knifePreviewIntersections,
  onSetDragState,
  onSelectNodeIds,
  onSelectHandle,
  onToggleNodeType,
  onRetractSingleHandle,
  onOpenContextMenu,
}: CanvasNodesAndHandlesLayerProps) {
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
    const hit = findClosestSegmentHit(editableGraph, pointerFontPos, maxDistFont);
    if (!hit) return null;
    const contour = editableGraph.contours.find((c) => c.id === hit.contourId);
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

    // Alt + Drag directly from an on-curve node pulls out a fresh Bézier handle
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
            ((activeDragSegment.segmentIndex + 1) % count === nIdx),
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

          // Colored active handles belong STRICTLY to the selected node(s)
          // (or a handle directly hovered/selected/dragged, or during direct curve-segment push).
          // Unselected neighbor nodes' handles remain neutral ambient gray.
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

  const renderHandleElement = (item: HandleRenderItem) => {
    const { node, which, pt, np, hp, isActive, isSelectedHandle, isHovered } = item;
    const emphasized = isSelectedHandle || isHovered;
    // Distinctive palette: selected node's own handles use vivid Sky Cyan (#38BDF8),
    // shifting to vibrant Warm Gold (#FBBF24) when actively hovered or grabbed —
    // clearly separating off-curve Bézier handles from emerald (#8CC63F) on-curve nodes.
    const accentColor = emphasized ? '#FBBF24' : '#38BDF8';
    const armStroke = isActive ? accentColor : '#6E7685';
    const armOpacity = emphasized ? 1 : isActive ? 0.96 : 0.34;
    const dotRadius = emphasized ? 6.5 : isActive ? 5.6 : 3.2;
    const dotStroke = isActive ? '#111419' : '#7B8394';
    const dotFill = isActive ? accentColor : '#1A1E26';
    const haloRadius = emphasized ? 10 : 8.2;
    const haloFill = emphasized
      ? 'rgba(251, 191, 36, 0.22)'
      : 'rgba(56, 189, 248, 0.16)';

    return (
      <g
        key={`${node.id}_${which}`}
        opacity={isActive ? 1 : 0.48}
      >
        {/* Subtle dark casing behind active handle arm so cyan/gold arm pops on light glyph fill */}
        {isActive && (
          <line
            x1={np.x}
            y1={np.y}
            x2={hp.x}
            y2={hp.y}
            stroke="#111419"
            strokeWidth={emphasized ? 3.8 : 3.2}
            strokeOpacity={0.62}
            strokeLinecap="round"
            pointerEvents="none"
          />
        )}
        <line
          x1={np.x}
          y1={np.y}
          x2={hp.x}
          y2={hp.y}
          stroke={armStroke}
          strokeWidth={emphasized ? 2.1 : isActive ? 1.75 : 0.95}
          strokeOpacity={armOpacity}
          strokeLinecap="round"
          pointerEvents="none"
        />
        {isActive && (
          <circle
            cx={hp.x}
            cy={hp.y}
            r={haloRadius}
            fill={haloFill}
            stroke={accentColor}
            strokeWidth={emphasized ? 1.35 : 1}
            strokeOpacity={emphasized ? 0.9 : 0.65}
            pointerEvents="none"
          />
        )}
        <circle
          cx={hp.x}
          cy={hp.y}
          r={dotRadius}
          fill={dotFill}
          stroke={dotStroke}
          strokeWidth={isActive ? 1.8 : 1.1}
          pointerEvents="none"
        />
        {/* Generous invisible 24px hit target (clamped near parent node so short handles never steal anchor clicks) */}
        <circle
          cx={hp.x}
          cy={hp.y}
          r={item.distPx >= 16 ? HANDLE_HIT_RADIUS_PX : Math.max(4.5, item.distPx - 4.5)}
          data-testid={`vector-handle-${node.id}-${which}`}
          data-active={isActive ? 'true' : 'false'}
          fill="transparent"
          className={isNodeMode ? 'cursor-pointer' : undefined}
          onMouseEnter={() => {
            if (isNodeMode) setHoveredHandle({ nodeId: node.id, which });
          }}
          onMouseLeave={() => {
            setHoveredHandle((prev) =>
              prev && prev.nodeId === node.id && prev.which === which ? null : prev,
            );
          }}
          onMouseDown={(e) => handleControlHandleMouseDown(e, node.id, which, pt)}
          onDoubleClick={(e) => {
            if (!isNodeMode) return;
            e.stopPropagation();
            onRetractSingleHandle(node.id, which);
          }}
        />
      </g>
    );
  };

  const renderNodeElement = (item: NodeRenderItem) => {
    const { contour, node, nIdx, np, isSelected, isHovered, isLocked } = item;
    if (isLocked) {
      return (
        <g key={node.id} opacity={0.38} pointerEvents="none" data-testid={`vector-node-locked-${node.id}`}>
          <rect
            x={np.x - 2.6}
            y={np.y - 2.6}
            width={5.2}
            height={5.2}
            fill="#494F5C"
            stroke="#8E95A2"
            strokeWidth={1}
          />
        </g>
      );
    }

    const commonFill = isSelected
      ? '#8CC63F'
      : isHovered
        ? '#FFFFFF'
        : nIdx === 0
          ? '#B8BEC9'
          : '#DCE0E8';
    const commonStroke = isSelected ? '#14171C' : isHovered ? '#8CC63F' : '#494F5C';

    const handleContextMenu = (e: ReactMouseEvent<SVGElement>) => {
      if (!isNodeMode) return;
      if (!isSelected) onSelectNodeIds([node.id]);
      onOpenContextMenu(e, { kind: 'node', nodeId: node.id, contourId: contour.id });
    };

    const visualRadius = isSelected ? 4.8 : isHovered ? 4.6 : 3.9;
    const visualSquareHalf = isSelected ? 4.3 : isHovered ? 4.1 : 3.4;

    return (
      <g key={node.id}>
        {(isSelected || isHovered) && (
          <circle
            cx={np.x}
            cy={np.y}
            r={isSelected ? 7.8 : 7.2}
            fill={isHovered && !isSelected ? 'rgba(140, 198, 63, 0.12)' : 'none'}
            stroke="#8CC63F"
            strokeWidth={isSelected ? 1.25 : 1}
            strokeOpacity={isSelected ? 0.9 : 0.7}
            pointerEvents="none"
          />
        )}
        {node.nodeType === 'smooth' ? (
          <circle
            cx={np.x}
            cy={np.y}
            r={visualRadius}
            fill={commonFill}
            stroke={commonStroke}
            strokeWidth={1.35}
            pointerEvents="none"
          />
        ) : (
          <rect
            x={np.x - visualSquareHalf}
            y={np.y - visualSquareHalf}
            width={visualSquareHalf * 2}
            height={visualSquareHalf * 2}
            fill={commonFill}
            stroke={commonStroke}
            strokeWidth={1.35}
            pointerEvents="none"
          />
        )}
        {/* Generous invisible 22px hit target for crisp node selection & dragging */}
        <circle
          cx={np.x}
          cy={np.y}
          r={NODE_HIT_RADIUS_PX}
          data-testid={`vector-node-${node.id}`}
          data-selected={isSelected ? 'true' : 'false'}
          data-node-type={node.nodeType}
          fill="transparent"
          className={isNodeMode ? (altPressed ? 'cursor-crosshair' : 'cursor-move') : undefined}
          onMouseEnter={() => {
            if (isNodeMode) setHoveredNodeId(node.id);
          }}
          onMouseLeave={() => {
            setHoveredNodeId((prev) => (prev === node.id ? null : prev));
          }}
          onMouseDown={(e) => handleNodeMouseDown(e, node, isSelected)}
          onDoubleClick={(e) => {
            if (!isNodeMode) return;
            e.stopPropagation();
            onToggleNodeType(node.id);
          }}
          onContextMenu={handleContextMenu}
        />
      </g>
    );
  };

  return (
    <>
      {/* Direct Vector Nodes & Cubic Bezier Handles Layer (N) */}
      {glyph.asset && (isNodeMode || showNodes) && editableGraph && (
        <g data-testid="workspace-vector-nodes" pointerEvents={isNodeMode ? 'auto' : 'none'}>
          {/* Z-Layer 1: Hovered Segment Highlight & Alt-Click Insertion Preview */}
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

          {/* Z-Layer 2: Ambient Unselected Handles (low visual noise, still directly grabbable) */}
          <g data-testid="vector-handles-ambient">
            {layeredElements.ambientHandles.map(renderHandleElement)}
          </g>

          {/* Z-Layer 3: Unselected On-Curve Nodes */}
          <g data-testid="vector-nodes-unselected">
            {layeredElements.unselectedNodes.map(renderNodeElement)}
          </g>

          {/* Z-Layer 4a: Selected On-Curve Nodes */}
          <g data-testid="vector-nodes-selected">
            {layeredElements.selectedNodes.map(renderNodeElement)}
          </g>

          {/* Z-Layer 4b: Active / Selected Handles (always on top of unselected nodes for effortless grabbing) */}
          <g data-testid="vector-handles-active">
            {layeredElements.activeHandles.map(renderHandleElement)}
          </g>

          {/* Smart Intra-Contour X/Y Align Guides during node or handle drags */}
          {(dragState?.kind === 'move_nodes' || dragState?.kind === 'move_handle') &&
            dragState.hasMoved &&
            (() => {
              let activePt: Point2D | null = null;
              let activeNodeId = '';
              let excludeSet = new Set<string>();
              let includeSelf = false;
              if (dragState.kind === 'move_nodes') {
                activeNodeId = dragState.primaryNodeId;
                excludeSet = new Set(dragState.selectedNodeIds);
                for (const c of editableGraph.contours) {
                  const found = c.nodes.find((n) => n.id === activeNodeId);
                  if (found) {
                    activePt = { x: found.x, y: found.y };
                    break;
                  }
                }
              } else {
                activeNodeId = dragState.nodeId;
                excludeSet = new Set<string>();
                includeSelf = true;
                for (const c of editableGraph.contours) {
                  const found = c.nodes.find((n) => n.id === activeNodeId);
                  if (found) {
                    const h = dragState.which === 'in' ? found.handleIn : found.handleOut;
                    if (h) activePt = h;
                    break;
                  }
                }
              }
              if (!activePt) return null;
              const guides = findIntraContourSmartAlignGuides(
                editableGraph,
                activePt,
                activeNodeId,
                excludeSet,
                1.5,
                includeSelf,
              );
              if (guides.length === 0) return null;
              return (
                <g data-testid="smart-align-guides" pointerEvents="none">
                  {guides.map((g) => {
                    const fromS = fontToScreen(viewport, g.from.x, g.from.y);
                    const toS = fontToScreen(viewport, g.to.x, g.to.y);
                    return (
                      <g key={`${g.axis}_${g.targetNodeId}`}>
                        <line
                          data-testid={`smart-align-guide-${g.axis}`}
                          x1={fromS.x}
                          y1={fromS.y}
                          x2={toS.x}
                          y2={toS.y}
                          stroke="#8CC63F"
                          strokeWidth={1.15}
                          strokeDasharray="3 3"
                          strokeOpacity={0.92}
                        />
                        <circle
                          cx={toS.x}
                          cy={toS.y}
                          r={6}
                          fill="none"
                          stroke="#8CC63F"
                          strokeWidth={1}
                          strokeOpacity={0.8}
                        />
                      </g>
                    );
                  })}
                </g>
              );
            })()}
        </g>
      )}

      {/* Marquee Selection Box in Nodes Mode */}
      {dragState?.kind === 'marquee_nodes' &&
        (() => {
          const p1 = fontToScreen(viewport, dragState.startFontX, dragState.startFontY);
          const p2 = fontToScreen(viewport, dragState.currentFontX, dragState.currentFontY);
          const width = Math.abs(p2.x - p1.x);
          const height = Math.abs(p2.y - p1.y);
          if (width < 2 && height < 2) return null;
          return (
            <rect
              data-testid="node-marquee-box"
              x={Math.min(p1.x, p2.x)}
              y={Math.min(p1.y, p2.y)}
              width={width}
              height={height}
              fill="rgba(140, 198, 63, 0.12)"
              stroke="#8CC63F"
              strokeWidth={1}
              strokeDasharray="4 2"
              pointerEvents="none"
            />
          );
        })()}

      {/* Live Pen Bezier Drawing Preview (P) */}
      {effectiveTool === 'pen' && penDraftPoints.length > 0 && (
        <g data-testid="workspace-pen-overlay" pointerEvents="none">
          {(() => {
            const screenPts = penDraftPoints.map((p) => ({
              pt: fontToScreen(viewport, p.x, p.y),
              hIn: p.handleIn ? fontToScreen(viewport, p.handleIn.x, p.handleIn.y) : null,
              hOut: p.handleOut ? fontToScreen(viewport, p.handleOut.x, p.handleOut.y) : null,
              nodeType: p.nodeType,
            }));
            let d = `M ${screenPts[0].pt.x} ${screenPts[0].pt.y}`;
            for (let i = 0; i < screenPts.length - 1; i += 1) {
              const a = screenPts[i];
              const b = screenPts[i + 1];
              if (a.hOut || b.hIn) {
                const c1 = a.hOut ?? a.pt;
                const c2 = b.hIn ?? b.pt;
                d += ` C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.pt.x} ${b.pt.y}`;
              } else {
                d += ` L ${b.pt.x} ${b.pt.y}`;
              }
            }
            const last = screenPts[screenPts.length - 1];
            const lastFont = penDraftPoints[penDraftPoints.length - 1];
            const constrainedHoverFont =
              pointerFontPos && shiftPressed && !penHoveredStartPoint
                ? constrainAngleStep(lastFont, pointerFontPos, 45)
                : pointerFontPos;
            const hoverScreen = constrainedHoverFont
              ? fontToScreen(viewport, constrainedHoverFont.x, constrainedHoverFont.y)
              : null;
            const rubberTarget = penHoveredStartPoint && screenPts.length >= 3 ? screenPts[0].pt : hoverScreen;
            return (
              <>
                <path d={d} fill="none" stroke="#8CC63F" strokeWidth={1.75} strokeLinecap="square" />
                {rubberTarget && !dragState && (
                  <path
                    d={
                      last.hOut
                        ? `M ${last.pt.x} ${last.pt.y} C ${last.hOut.x} ${last.hOut.y} ${rubberTarget.x} ${rubberTarget.y} ${rubberTarget.x} ${rubberTarget.y}`
                        : `M ${last.pt.x} ${last.pt.y} L ${rubberTarget.x} ${rubberTarget.y}`
                    }
                    fill="none"
                    stroke="#8CC63F"
                    strokeOpacity={0.6}
                    strokeWidth={1.25}
                    strokeDasharray="4 3"
                  />
                )}
                {screenPts.map((sp, idx) => (
                  <g key={idx}>
                    {sp.hIn && (
                      <>
                        <line x1={sp.pt.x} y1={sp.pt.y} x2={sp.hIn.x} y2={sp.hIn.y} stroke="#B8BEC9" strokeWidth={1} strokeOpacity={0.75} />
                        <circle cx={sp.hIn.x} cy={sp.hIn.y} r={3} fill="#14171C" stroke="#8CC63F" strokeWidth={1.25} />
                      </>
                    )}
                    {sp.hOut && (
                      <>
                        <line x1={sp.pt.x} y1={sp.pt.y} x2={sp.hOut.x} y2={sp.hOut.y} stroke="#B8BEC9" strokeWidth={1} strokeOpacity={0.75} />
                        <circle cx={sp.hOut.x} cy={sp.hOut.y} r={3} fill="#14171C" stroke="#8CC63F" strokeWidth={1.25} />
                      </>
                    )}
                    {idx === 0 && penHoveredStartPoint && (
                      <circle cx={sp.pt.x} cy={sp.pt.y} r={8.5} fill="rgba(140, 198, 63, 0.2)" stroke="#8CC63F" strokeWidth={1.5} />
                    )}
                    {sp.nodeType === 'smooth' ? (
                      <circle cx={sp.pt.x} cy={sp.pt.y} r={idx === 0 ? 4.5 : 3.5} fill={idx === 0 ? '#8CC63F' : '#14171C'} stroke="#8CC63F" strokeWidth={1.5} />
                    ) : (
                      <rect
                        x={sp.pt.x - (idx === 0 ? 4 : 3.2)}
                        y={sp.pt.y - (idx === 0 ? 4 : 3.2)}
                        width={idx === 0 ? 8 : 6.4}
                        height={idx === 0 ? 8 : 6.4}
                        fill={idx === 0 ? '#8CC63F' : '#14171C'}
                        stroke="#8CC63F"
                        strokeWidth={1.5}
                      />
                    )}
                  </g>
                ))}
              </>
            );
          })()}
        </g>
      )}

      {/* Live Calligraphic Nib (Qalam) Broad-Nib Ribbon Preview & Reticle (Q) */}
      {effectiveTool === 'calligraphy' && (
        <g data-testid="workspace-calligraphy-overlay" pointerEvents="none">
          {(() => {
            const norm = normalizeNibSettings(calligraphySettings);
            const originScreen = fontToScreen(viewport, 0, 0);
            const lastFont =
              penDraftPoints.length > 0 ? penDraftPoints[penDraftPoints.length - 1] : null;
            const constrainedHoverFont =
              pointerFontPos && shiftPressed && lastFont
                ? constrainAngleStep(lastFont, pointerFontPos, 45)
                : pointerFontPos;
            const liveRibbonD =
              penDraftPoints.length >= 1
                ? buildCalligraphicPreviewSvgPath(
                    penDraftPoints,
                    dragState ? null : constrainedHoverFont,
                    norm,
                  )
                : '';

            const screenPts = penDraftPoints.map((p) => ({
              pt: fontToScreen(viewport, p.x, p.y),
              hIn: p.handleIn ? fontToScreen(viewport, p.handleIn.x, p.handleIn.y) : null,
              hOut: p.handleOut ? fontToScreen(viewport, p.handleOut.x, p.handleOut.y) : null,
              nodeType: p.nodeType,
            }));

            let spineD = '';
            if (screenPts.length > 0) {
              spineD = `M ${screenPts[0].pt.x} ${screenPts[0].pt.y}`;
              for (let i = 0; i < screenPts.length - 1; i += 1) {
                const a = screenPts[i];
                const b = screenPts[i + 1];
                if (a.hOut || b.hIn) {
                  const c1 = a.hOut ?? a.pt;
                  const c2 = b.hIn ?? b.pt;
                  spineD += ` C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.pt.x} ${b.pt.y}`;
                } else {
                  spineD += ` L ${b.pt.x} ${b.pt.y}`;
                }
              }
            }

            const last = screenPts.length > 0 ? screenPts[screenPts.length - 1] : null;
            const hoverScreen = constrainedHoverFont
              ? fontToScreen(viewport, constrainedHoverFont.x, constrainedHoverFont.y)
              : null;

            const nibRx = Math.max(2.5, (norm.width * 0.5) * viewport.pixelsPerUnit);
            const nibRy = Math.max(1.2, (norm.width * 0.5 * norm.contrast) * viewport.pixelsPerUnit);
            // Screen Y is inverted relative to font Y, so +angleDeg rotates CCW in font space => -angleDeg in SVG screen space
            const nibScreenRot = -norm.angleDeg;

            return (
              <>
                {liveRibbonD && (
                  <g
                    transform={`translate(${originScreen.x}, ${originScreen.y}) scale(${viewport.pixelsPerUnit}, ${-viewport.pixelsPerUnit})`}
                  >
                    <path
                      data-testid="workspace-calligraphy-preview"
                      d={liveRibbonD}
                      fill="rgba(251, 191, 36, 0.28)"
                      fillRule="evenodd"
                      stroke="#FBBF24"
                      strokeWidth={1.6 / Math.max(0.05, viewport.pixelsPerUnit)}
                      strokeLinejoin="round"
                    />
                  </g>
                )}

                {spineD && (
                  <path
                    d={spineD}
                    fill="none"
                    stroke="#8CC63F"
                    strokeWidth={1.35}
                    strokeDasharray="4 2"
                  />
                )}

                {last && hoverScreen && !dragState && (
                  <path
                    d={
                      last.hOut
                        ? `M ${last.pt.x} ${last.pt.y} C ${last.hOut.x} ${last.hOut.y} ${hoverScreen.x} ${hoverScreen.y} ${hoverScreen.x} ${hoverScreen.y}`
                        : `M ${last.pt.x} ${last.pt.y} L ${hoverScreen.x} ${hoverScreen.y}`
                    }
                    fill="none"
                    stroke="#8CC63F"
                    strokeOpacity={0.6}
                    strokeWidth={1.15}
                    strokeDasharray="3 3"
                  />
                )}

                {screenPts.map((sp, idx) => (
                  <g key={idx}>
                    {sp.hIn && (
                      <>
                        <line x1={sp.pt.x} y1={sp.pt.y} x2={sp.hIn.x} y2={sp.hIn.y} stroke="#B8BEC9" strokeWidth={1} strokeOpacity={0.75} />
                        <circle cx={sp.hIn.x} cy={sp.hIn.y} r={3} fill="#14171C" stroke="#38BDF8" strokeWidth={1.25} />
                      </>
                    )}
                    {sp.hOut && (
                      <>
                        <line x1={sp.pt.x} y1={sp.pt.y} x2={sp.hOut.x} y2={sp.hOut.y} stroke="#B8BEC9" strokeWidth={1} strokeOpacity={0.75} />
                        <circle cx={sp.hOut.x} cy={sp.hOut.y} r={3} fill="#14171C" stroke="#38BDF8" strokeWidth={1.25} />
                      </>
                    )}
                    {sp.nodeType === 'smooth' ? (
                      <circle cx={sp.pt.x} cy={sp.pt.y} r={idx === 0 ? 4.5 : 3.5} fill={idx === 0 ? '#FBBF24' : '#14171C'} stroke="#FBBF24" strokeWidth={1.5} />
                    ) : (
                      <rect
                        x={sp.pt.x - (idx === 0 ? 4 : 3.2)}
                        y={sp.pt.y - (idx === 0 ? 4 : 3.2)}
                        width={idx === 0 ? 8 : 6.4}
                        height={idx === 0 ? 8 : 6.4}
                        fill={idx === 0 ? '#FBBF24' : '#14171C'}
                        stroke="#FBBF24"
                        strokeWidth={1.5}
                      />
                    )}
                  </g>
                ))}

                {hoverScreen && (
                  <g
                    data-testid="workspace-calligraphy-nib-cursor"
                    transform={`translate(${hoverScreen.x}, ${hoverScreen.y}) rotate(${nibScreenRot})`}
                  >
                    <ellipse
                      cx={0}
                      cy={0}
                      rx={nibRx}
                      ry={nibRy}
                      fill="rgba(251, 191, 36, 0.22)"
                      stroke="#FBBF24"
                      strokeWidth={1.35}
                    />
                    <line
                      x1={-nibRx}
                      y1={0}
                      x2={nibRx}
                      y2={0}
                      stroke="#FBBF24"
                      strokeWidth={1.25}
                      strokeOpacity={0.9}
                    />
                    <circle cx={0} cy={0} r={1.8} fill="#FBBF24" />
                  </g>
                )}
              </>
            );
          })()}
        </g>
      )}

      {/* Live Shape Primitive Preview (R) */}
      {dragState?.kind === 'draw_shape' &&
        (() => {
          let x2 = dragState.currentFontX;
          let y2 = dragState.currentFontY;
          if (dragState.constrainSquare) {
            const dx = x2 - dragState.startFontX;
            const dy = y2 - dragState.startFontY;
            const side = Math.max(Math.abs(dx), Math.abs(dy));
            x2 = dragState.startFontX + (dx >= 0 ? side : -side);
            y2 = dragState.startFontY + (dy >= 0 ? side : -side);
          }
          const s1 = fontToScreen(viewport, Math.min(dragState.startFontX, x2), Math.max(dragState.startFontY, y2));
          const s2 = fontToScreen(viewport, Math.max(dragState.startFontX, x2), Math.min(dragState.startFontY, y2));
          const wPx = Math.max(1, s2.x - s1.x);
          const hPx = Math.max(1, s2.y - s1.y);
          const cx = (s1.x + s2.x) / 2;
          const cy = (s1.y + s2.y) / 2;
          return (
            <g data-testid="workspace-shape-preview" pointerEvents="none">
              {dragState.shapeKind === 'rect' && (
                <rect x={s1.x} y={s1.y} width={wPx} height={hPx} fill="rgba(140, 198, 63, 0.14)" stroke="#8CC63F" strokeWidth={1.5} strokeDasharray="4 2" />
              )}
              {dragState.shapeKind === 'ellipse' && (
                <ellipse cx={cx} cy={cy} rx={wPx / 2} ry={hPx / 2} fill="rgba(140, 198, 63, 0.14)" stroke="#8CC63F" strokeWidth={1.5} strokeDasharray="4 2" />
              )}
              {dragState.shapeKind === 'diamond' && (
                <polygon points={`${cx},${s1.y} ${s2.x},${cy} ${cx},${s2.y} ${s1.x},${cy}`} fill="rgba(140, 198, 63, 0.14)" stroke="#8CC63F" strokeWidth={1.5} strokeDasharray="4 2" />
              )}
              <rect x={s2.x + 8} y={s2.y - 18} width={84} height={18} rx={0} fill="#16181D" stroke="#8CC63F" strokeOpacity={0.85} />
              <text x={s2.x + 50} y={s2.y - 6} textAnchor="middle" fill="#DCE0E8" fontSize={10} fontFamily="IBM Plex Mono, monospace">
                {Math.round(Math.abs(x2 - dragState.startFontX))} × {Math.round(Math.abs(y2 - dragState.startFontY))}u
              </text>
            </g>
          );
        })()}

      {/* Live Knife Cut Line Overlay (K) */}
      {dragState?.kind === 'knife_cut' &&
        (() => {
          const s1 = fontToScreen(viewport, dragState.p1.x, dragState.p1.y);
          const s2 = fontToScreen(viewport, dragState.p2.x, dragState.p2.y);
          return (
            <g data-testid="workspace-knife-overlay" pointerEvents="none">
              <line x1={s1.x} y1={s1.y} x2={s2.x} y2={s2.y} stroke="#E06C75" strokeWidth={2} strokeDasharray="5 3" />
              <circle cx={s1.x} cy={s1.y} r={3.5} fill="#14171C" stroke="#E06C75" strokeWidth={1.5} />
              <circle cx={s2.x} cy={s2.y} r={3.5} fill="#14171C" stroke="#E06C75" strokeWidth={1.5} />
              {knifePreviewIntersections.map((hit, i) => {
                const hs = fontToScreen(viewport, hit.x, hit.y);
                return (
                  <g key={i} data-testid="knife-intersection-dot">
                    <circle
                      cx={hs.x}
                      cy={hs.y}
                      r={8.5}
                      fill="rgba(140, 198, 63, 0.24)"
                      stroke="#8CC63F"
                      strokeWidth={1.15}
                      strokeOpacity={0.85}
                    />
                    <circle
                      cx={hs.x}
                      cy={hs.y}
                      r={4}
                      fill="#8CC63F"
                      stroke="#14171C"
                      strokeWidth={1.25}
                    />
                  </g>
                );
              })}
            </g>
          );
        })()}
    </>
  );
}
