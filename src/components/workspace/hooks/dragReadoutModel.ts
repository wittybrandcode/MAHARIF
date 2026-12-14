import {
  computeHandleVectorMetrics,
  type EditableGlyphGraph,
  type EditableNode,
  type Point2D,
} from '../../../domain/nodeToolEngine';
import { fontToScreen, type WorkspaceViewport } from '../../../domain/workspaceEngine';
import type { DragInteraction, PenDraftPoint } from '../workspaceTypes';

export interface TransientDragBadgeModel {
  kind: 'handle' | 'nodes';
  primaryText: string;
  axisAligned: boolean;
  diagonal45: boolean;
  screenX: number;
  screenY: number;
}

function findNodeInGraph(graph: EditableGlyphGraph | null, nodeId: string): EditableNode | null {
  if (!graph) return null;
  for (const c of graph.contours) {
    const found = c.nodes.find((n) => n.id === nodeId);
    if (found) return found;
  }
  return null;
}

function formatSignedDelta(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const label = Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
  if (rounded > 0) return `+${label}`;
  return label;
}

function clampBadgePosition(
  targetScreen: Point2D,
  canvasSize: { width: number; height: number },
): { screenX: number; screenY: number } {
  const maxX = Math.max(12, canvasSize.width - 138);
  const maxY = Math.max(12, canvasSize.height - 32);
  return {
    screenX: Math.min(maxX, Math.max(8, Math.round(targetScreen.x + 14))),
    screenY: Math.min(maxY, Math.max(8, Math.round(targetScreen.y - 28))),
  };
}

/**
 * Builds the transient pointer-adjacent numeric readout shown strictly during active
 * `move_handle`, `pen_pull_handle`, or `move_nodes` drags (vanishes on `pointerup`).
 */
export function computeTransientDragBadgeModel(params: {
  dragState: DragInteraction | null;
  editableGraph: EditableGlyphGraph | null;
  penDraftPoints: PenDraftPoint[];
  viewport: WorkspaceViewport;
  canvasSize: { width: number; height: number };
}): TransientDragBadgeModel | null {
  const { dragState, editableGraph, penDraftPoints, viewport, canvasSize } = params;
  if (!dragState) return null;

  if (dragState.kind === 'move_handle' && dragState.hasMoved) {
    const node =
      findNodeInGraph(editableGraph, dragState.nodeId) ??
      findNodeInGraph(dragState.initialGraph, dragState.nodeId);
    const handle = node ? (dragState.which === 'in' ? node.handleIn : node.handleOut) : null;
    if (!node || !handle) return null;
    const metrics = computeHandleVectorMetrics(node, handle);
    const pos = clampBadgePosition(fontToScreen(viewport, handle.x, handle.y), canvasSize);
    return {
      kind: 'handle',
      primaryText: `L ${metrics.lengthUnits}u · ${metrics.angleDeg}°`,
      axisAligned: metrics.isAxisAligned,
      diagonal45: metrics.isDiagonal45,
      ...pos,
    };
  }

  if (dragState.kind === 'pen_pull_handle' && dragState.dragged) {
    const pt = penDraftPoints[dragState.pointIndex];
    if (!pt || !pt.handleOut) return null;
    const metrics = computeHandleVectorMetrics(pt, pt.handleOut);
    const pos = clampBadgePosition(
      fontToScreen(viewport, pt.handleOut.x, pt.handleOut.y),
      canvasSize,
    );
    return {
      kind: 'handle',
      primaryText: `L ${metrics.lengthUnits}u · ${metrics.angleDeg}°`,
      axisAligned: metrics.isAxisAligned,
      diagonal45: metrics.isDiagonal45,
      ...pos,
    };
  }

  if (dragState.kind === 'move_nodes' && dragState.hasMoved) {
    const initNode = findNodeInGraph(dragState.initialGraph, dragState.primaryNodeId);
    const liveNode = findNodeInGraph(editableGraph, dragState.primaryNodeId) ?? initNode;
    if (!initNode || !liveNode) return null;
    const dx = liveNode.x - initNode.x;
    const dy = liveNode.y - initNode.y;
    const pos = clampBadgePosition(
      fontToScreen(viewport, liveNode.x, liveNode.y),
      canvasSize,
    );
    return {
      kind: 'nodes',
      primaryText: `ΔX ${formatSignedDelta(dx)} · ΔY ${formatSignedDelta(dy)}`,
      axisAligned: dx === 0 || dy === 0,
      diagonal45: false,
      ...pos,
    };
  }

  const clampedPos = clampBadgePosition;
  if (dragState.kind === 'drag_segment' && dragState.hasMoved) {
    const liveContour = editableGraph?.contours.find((c) => c.id === dragState.contourId);
    const initContour = dragState.initialGraph.contours.find((c) => c.id === dragState.contourId);
    if (!liveContour || !initContour || liveContour.nodes.length < 2 || initContour.nodes.length < 2) {
      return null;
    }
    const nLive = liveContour.nodes.length;
    const nInit = initContour.nodes.length;
    const a = liveContour.nodes[dragState.segmentIndex];
    const b = liveContour.nodes[(dragState.segmentIndex + 1) % nLive];
    const ia = initContour.nodes[dragState.segmentIndex];
    const ib = initContour.nodes[(dragState.segmentIndex + 1) % nInit];
    if (!a || !b || !ia || !ib) return null;

    const lerp = (p: Point2D, q: Point2D, u: number): Point2D => ({
      x: p.x + (q.x - p.x) * u,
      y: p.y + (q.y - p.y) * u,
    });
    const evalSeg = (s: EditableNode, e: EditableNode, t: number): Point2D => {
      const p0 = { x: s.x, y: s.y };
      const p1 = s.handleOut ?? lerp(s, e, 1 / 3);
      const p2 = e.handleIn ?? lerp(s, e, 2 / 3);
      const p3 = { x: e.x, y: e.y };
      const mt = 1 - t;
      return {
        x: mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x,
        y: mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y,
      };
    };

    const livePt = evalSeg(a, b, dragState.t);
    const initPt = evalSeg(ia, ib, dragState.t);
    const dx = livePt.x - initPt.x;
    const dy = livePt.y - initPt.y;
    const pos = clampedPos(fontToScreen(viewport, livePt.x, livePt.y), canvasSize);
    return {
      kind: 'nodes',
      primaryText: `ΔX ${formatSignedDelta(dx)} · ΔY ${formatSignedDelta(dy)}`,
      axisAligned: Math.abs(dx) < 0.5 || Math.abs(dy) < 0.5,
      diagonal45: false,
      ...pos,
    };
  }

  if (dragState.kind === 'move_objects' && dragState.hasMoved) {
    const cx = (dragState.initialBounds.minX + dragState.initialBounds.maxX) * 0.5 + dragState.lastDx;
    const cy = dragState.initialBounds.maxY + dragState.lastDy;
    const pos = clampBadgePosition(fontToScreen(viewport, cx, cy), canvasSize);
    const deltaText = `ΔX ${formatSignedDelta(dragState.lastDx)} · ΔY ${formatSignedDelta(dragState.lastDy)}`;
    return {
      kind: 'nodes',
      primaryText: dragState.isCloning ? `+ Clone · ${deltaText}` : deltaText,
      axisAligned:
        dragState.isCloning ||
        Math.abs(dragState.lastDx) < 0.5 ||
        Math.abs(dragState.lastDy) < 0.5,
      diagonal45: false,
      ...pos,
    };
  }

  if (dragState.kind === 'scale_objects' && dragState.hasMoved) {
    const pos = clampBadgePosition(
      fontToScreen(viewport, dragState.lastPointerFontX, dragState.lastPointerFontY),
      canvasSize,
    );
    return {
      kind: 'nodes',
      primaryText: `W ${dragState.liveWidth}u × H ${dragState.liveHeight}u`,
      axisAligned: dragState.lastAspectLocked,
      diagonal45: false,
      ...pos,
    };
  }

  if (dragState.kind === 'drag_spine_terminal' && dragState.hasMoved && dragState.readoutLabel) {
    const pos = clampBadgePosition(
      fontToScreen(viewport, dragState.lastPointerFontX, dragState.lastPointerFontY),
      canvasSize,
    );
    return {
      kind: 'handle',
      primaryText: dragState.readoutLabel,
      axisAligned: true,
      diagonal45: false,
      ...pos,
    };
  }

  return null;
}
