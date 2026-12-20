import {
  HANDLE_EPSILON,
  cloneGraph,
  dist,
  lerpPt,
  roundCoord,
  type EditableContour,
  type EditableGlyphGraph,
  type EditableNode,
  type Point2D,
} from './nodeGraphCodec';
import { inferHandleTypePreserveZero } from './nodeTopologyOps';

/**
 * Constrains `target` relative to `origin` to multiples of `stepDeg` (default 45°),
 * preserving vector length.
 */
export function constrainAngleStep(
  origin: Point2D,
  target: Point2D,
  stepDeg = 45,
): Point2D {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6 || !Number.isFinite(stepDeg) || stepDeg <= 0) {
    return { x: roundCoord(origin.x), y: roundCoord(origin.y) };
  }
  const stepRad = (stepDeg * Math.PI) / 180;
  const snappedAngle = Math.round(Math.atan2(dy, dx) / stepRad) * stepRad;
  return {
    x: roundCoord(origin.x + Math.cos(snappedAngle) * len),
    y: roundCoord(origin.y + Math.sin(snappedAngle) * len),
  };
}

/**
 * Projects `target` along a tangent vector through `origin` (preserving sign or clamping
 * onto forward direction when `allowReverse = false`).
 */
export function constrainPointToTangent(
  origin: Point2D,
  target: Point2D,
  tangentVec: Point2D,
  allowReverse = false,
): Point2D {
  const tLen = Math.hypot(tangentVec.x, tangentVec.y);
  if (tLen < 1e-6) return { x: roundCoord(target.x), y: roundCoord(target.y) };
  const ux = tangentVec.x / tLen;
  const uy = tangentVec.y / tLen;
  const rawProj = (target.x - origin.x) * ux + (target.y - origin.y) * uy;
  const proj = allowReverse ? rawProj : Math.max(0, rawProj);
  return {
    x: roundCoord(origin.x + ux * proj),
    y: roundCoord(origin.y + uy * proj),
  };
}

/**
 * Finds the unit outgoing tangent direction of an adjacent straight segment for `nodeId`
 * (when dragging handle `'out'` or `'in'`), enabling Tangent Lock onto neighboring straight lines.
 */
export function findAdjacentStraightTangent(
  contour: EditableContour,
  nodeId: string,
  which: 'in' | 'out',
): Point2D | null {
  const n = contour.nodes.length;
  if (n < 2) return null;
  const idx = contour.nodes.findIndex((node) => node.id === nodeId);
  if (idx < 0) return null;
  const node = contour.nodes[idx];

  if (which === 'out') {
    const prevIdx = idx > 0 ? idx - 1 : contour.closed ? n - 1 : -1;
    if (prevIdx < 0) return null;
    const prev = contour.nodes[prevIdx];
    const hasOut = Boolean(prev.handleOut && dist(prev, prev.handleOut) > HANDLE_EPSILON);
    const hasIn = Boolean(node.handleIn && dist(node, node.handleIn) > HANDLE_EPSILON);
    if (hasOut || hasIn) return null;
    const dx = node.x - prev.x;
    const dy = node.y - prev.y;
    const len = Math.hypot(dx, dy);
    return len > 1e-3 ? { x: dx / len, y: dy / len } : null;
  }

  const nextIdx = idx < n - 1 ? idx + 1 : contour.closed ? 0 : -1;
  if (nextIdx < 0) return null;
  const next = contour.nodes[nextIdx];
  const hasOut = Boolean(node.handleOut && dist(node, node.handleOut) > HANDLE_EPSILON);
  const hasIn = Boolean(next.handleIn && dist(next, next.handleIn) > HANDLE_EPSILON);
  if (hasOut || hasIn) return null;
  const dx = node.x - next.x;
  const dy = node.y - next.y;
  const len = Math.hypot(dx, dy);
  return len > 1e-3 ? { x: dx / len, y: dy / len } : null;
}

/**
 * Resolves handle target with `Shift` 45° angle lock OR automatic Tangent Lock onto an adjacent
 * straight segment when within ~8° of its extension.
 */
export function constrainHandleDragTarget(
  graph: EditableGlyphGraph,
  nodeId: string,
  which: 'in' | 'out',
  targetPos: Point2D,
): Point2D {
  for (const contour of graph.contours) {
    const node = contour.nodes.find((n) => n.id === nodeId);
    if (!node) continue;
    const adjTangent = findAdjacentStraightTangent(contour, nodeId, which);
    if (adjTangent) {
      const dx = targetPos.x - node.x;
      const dy = targetPos.y - node.y;
      const len = Math.hypot(dx, dy);
      if (len > 1e-3) {
        const dot = (dx * adjTangent.x + dy * adjTangent.y) / len;
        if (dot >= 0.99) {
          return constrainPointToTangent(node, targetPos, adjTangent, false);
        }
      }
    }
    return constrainAngleStep(node, targetPos, 45);
  }
  return targetPos;
}

/**
 * Directly pulls cubic segment `(contourId, segmentIndex)` at curve parameter `t in [0.05..0.95]`
 * by `(deltaX, deltaY)` using Bernstein basis weighting. Straight line segments automatically
 * promote to balanced cubic handles when pulled. Setting `lockDirections = true` (`Shift`)
 * preserves current handle tangent angles and scales lengths along their tangents only.
 */
export function adjustCubicSegmentCurve(
  graph: EditableGlyphGraph,
  contourId: string,
  segmentIndex: number,
  t: number,
  deltaX: number,
  deltaY: number,
  lockDirections = false,
): EditableGlyphGraph {
  if (
    !Number.isFinite(t) ||
    !Number.isFinite(deltaX) ||
    !Number.isFinite(deltaY) ||
    (deltaX === 0 && deltaY === 0)
  ) {
    return graph;
  }
  const next = cloneGraph(graph);
  const contour = next.contours.find((c) => c.id === contourId);
  if (!contour || contour.nodes.length < 2) return graph;

  const n = contour.nodes.length;
  const maxSeg = contour.closed ? n - 1 : n - 2;
  if (segmentIndex < 0 || segmentIndex > maxSeg) return graph;

  const a = contour.nodes[segmentIndex];
  const b = contour.nodes[(segmentIndex + 1) % n];
  const clampedT = Math.max(0.05, Math.min(0.95, t));
  const mt = 1 - clampedT;

  const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
  const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);

  let p1: Point2D = hasOut && a.handleOut ? { ...a.handleOut } : lerpPt(a, b, 1 / 3);
  let p2: Point2D = hasIn && b.handleIn ? { ...b.handleIn } : lerpPt(a, b, 2 / 3);

  const b1 = 3 * mt * mt * clampedT;
  const b2 = 3 * mt * clampedT * clampedT;

  if (lockDirections && (hasOut || hasIn)) {
    const v1x = p1.x - a.x;
    const v1y = p1.y - a.y;
    const l1 = Math.hypot(v1x, v1y);
    const v2x = p2.x - b.x;
    const v2y = p2.y - b.y;
    const l2 = Math.hypot(v2x, v2y);

    if (l1 > HANDLE_EPSILON && l2 > HANDLE_EPSILON) {
      const u1x = v1x / l1;
      const u1y = v1y / l1;
      const u2x = v2x / l2;
      const u2y = v2y / l2;

      const cross = u1x * u2y - u1y * u2x;
      let s1 = 0;
      let s2 = 0;

      if (Math.abs(cross) > 0.05) {
        s1 = (deltaX * u2y - deltaY * u2x) / (b1 * cross);
        s2 = (u1x * deltaY - u1y * deltaX) / (b2 * cross);
      } else {
        const denom = b1 * mt + b2 * clampedT;
        const proj1 = deltaX * u1x + deltaY * u1y;
        const proj2 = deltaX * u2x + deltaY * u2y;
        s1 = (proj1 * mt) / denom;
        s2 = (proj2 * clampedT) / denom;
      }

      const maxHandleLen = Math.max(l1, l2, dist(a, b) * 4, 2000);
      const safeS1 = Number.isFinite(s1) ? s1 : 0;
      const safeS2 = Number.isFinite(s2) ? s2 : 0;
      const nextLen1 = Math.max(HANDLE_EPSILON * 2, Math.min(maxHandleLen, l1 + safeS1));
      const nextLen2 = Math.max(HANDLE_EPSILON * 2, Math.min(maxHandleLen, l2 + safeS2));
      p1 = { x: a.x + u1x * nextLen1, y: a.y + u1y * nextLen1 };
      p2 = { x: b.x + u2x * nextLen2, y: b.y + u2y * nextLen2 };

      a.handleOut = { x: roundCoord(p1.x), y: roundCoord(p1.y) };
      b.handleIn = { x: roundCoord(p2.x), y: roundCoord(p2.y) };
      a.nodeType = inferHandleTypePreserveZero(a);
      b.nodeType = inferHandleTypePreserveZero(b);
      return next;
    }
  }

  const denom = Math.max(1e-6, b1 * mt + b2 * clampedT);
  const k1 = mt / denom;
  const k2 = clampedT / denom;

  a.handleOut = {
    x: roundCoord(p1.x + k1 * deltaX),
    y: roundCoord(p1.y + k1 * deltaY),
  };
  b.handleIn = {
    x: roundCoord(p2.x + k2 * deltaX),
    y: roundCoord(p2.y + k2 * deltaY),
  };
  a.nodeType = inferHandleTypePreserveZero(a);
  b.nodeType = inferHandleTypePreserveZero(b);

  return next;
}

function applyTunniBalanceOnSegment(a: EditableNode, b: EditableNode): boolean {
  const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
  const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);
  if (!hasOut || !hasIn || !a.handleOut || !b.handleIn) return false;

  const dx1 = a.handleOut.x - a.x;
  const dy1 = a.handleOut.y - a.y;
  const len1 = Math.hypot(dx1, dy1);
  const dx2 = b.handleIn.x - b.x;
  const dy2 = b.handleIn.y - b.y;
  const len2 = Math.hypot(dx2, dy2);
  if (len1 < HANDLE_EPSILON || len2 < HANDLE_EPSILON) return false;

  const u1x = dx1 / len1;
  const u1y = dy1 / len1;
  const u2x = dx2 / len2;
  const u2y = dy2 / len2;

  const denom = u1x * u2y - u1y * u2x;
  if (Math.abs(denom) > 0.08) {
    const dbx = b.x - a.x;
    const dby = b.y - a.y;
    const s = (dbx * u2y - dby * u2x) / denom;
    const r = (dbx * u1y - dby * u1x) / denom;
    if (s > HANDLE_EPSILON && r > HANDLE_EPSILON && s < len1 * 20 && r < len2 * 20) {
      const ratio1 = Math.max(0.1, Math.min(0.95, len1 / s));
      const ratio2 = Math.max(0.1, Math.min(0.95, len2 / r));
      const avgRatio = (ratio1 + ratio2) / 2;
      a.handleOut = {
        x: roundCoord(a.x + u1x * s * avgRatio),
        y: roundCoord(a.y + u1y * s * avgRatio),
      };
      b.handleIn = {
        x: roundCoord(b.x + u2x * r * avgRatio),
        y: roundCoord(b.y + u2y * r * avgRatio),
      };
      return true;
    }
  }

  const avgLen = (len1 + len2) / 2;
  a.handleOut = {
    x: roundCoord(a.x + u1x * avgLen),
    y: roundCoord(a.y + u1y * avgLen),
  };
  b.handleIn = {
    x: roundCoord(b.x + u2x * avgLen),
    y: roundCoord(b.y + u2y * avgLen),
  };
  return true;
}

/**
 * Balances both cubic handles on segment `(contourId, segmentIndex)` using Tunni intersection
 * proportions (or symmetric handle length averaging when tangents are nearly parallel),
 * preserving all handle tangent angles.
 */
export function balanceSegmentHandles(
  graph: EditableGlyphGraph,
  contourId: string,
  segmentIndex: number,
): EditableGlyphGraph {
  const next = cloneGraph(graph);
  const contour = next.contours.find((c) => c.id === contourId);
  if (!contour || contour.nodes.length < 2) return graph;
  const n = contour.nodes.length;
  const maxSeg = contour.closed ? n - 1 : n - 2;
  if (segmentIndex < 0 || segmentIndex > maxSeg) return graph;

  const a = contour.nodes[segmentIndex];
  const b = contour.nodes[(segmentIndex + 1) % n];
  const changed = applyTunniBalanceOnSegment(a, b);
  return changed ? next : graph;
}

/**
 * Balances handles on all curved segments touching `selectedNodeIds` (or all curved segments
 * across the graph when `selectedNodeIds` is empty).
 */
export function balanceSelectedNodesHandles(
  graph: EditableGlyphGraph,
  selectedNodeIds: Set<string>,
): EditableGlyphGraph {
  const next = cloneGraph(graph);
  let changed = false;
  const applyAll = selectedNodeIds.size === 0;

  for (const contour of next.contours) {
    const n = contour.nodes.length;
    if (n < 2) continue;
    const segCount = contour.closed ? n : n - 1;
    for (let i = 0; i < segCount; i += 1) {
      const a = contour.nodes[i];
      const b = contour.nodes[(i + 1) % n];
      if (!applyAll && !selectedNodeIds.has(a.id) && !selectedNodeIds.has(b.id)) continue;
      if (applyTunniBalanceOnSegment(a, b)) {
        changed = true;
      }
    }
  }

  return changed ? next : graph;
}

/**
 * Retracts a single Bézier handle (`'in'` or `'out'`) on `nodeId` back into the anchor node,
 * converting the node to `'corner'` so the adjacent side becomes a crisp straight transition.
 */
export function retractSingleHandle(
  graph: EditableGlyphGraph,
  nodeId: string,
  which: 'in' | 'out',
): EditableGlyphGraph {
  const targetContour = graph.contours.find((c) => c.nodes.some((n) => n.id === nodeId));
  const existing = targetContour?.nodes.find((n) => n.id === nodeId);
  if (!existing) return graph;
  const currentHandle = which === 'in' ? existing.handleIn : existing.handleOut;
  if (!currentHandle) return graph;

  const next = cloneGraph(graph);
  for (const contour of next.contours) {
    const node = contour.nodes.find((n) => n.id === nodeId);
    if (!node) continue;
    if (which === 'in') {
      node.handleIn = null;
    } else {
      node.handleOut = null;
    }
    node.nodeType = 'corner';
    return next;
  }
  return next;
}

/**
 * Resolves which Bézier handle side (`'in'` or `'out'`) should be pulled out when the
 * designer Alt-drags directly from an on-curve node. Prefers a missing handle side;
 * if both are missing (or both exist), picks the side whose neighbor direction aligns
 * best with the drag vector.
 */
export function resolvePulledHandleSide(
  graph: EditableGlyphGraph,
  nodeId: string,
  dragTarget: Point2D,
): 'in' | 'out' {
  for (const contour of graph.contours) {
    const idx = contour.nodes.findIndex((n) => n.id === nodeId);
    if (idx < 0) continue;
    const node = contour.nodes[idx];
    const hasIn = Boolean(node.handleIn && dist(node, node.handleIn) > HANDLE_EPSILON);
    const hasOut = Boolean(node.handleOut && dist(node, node.handleOut) > HANDLE_EPSILON);
    if (!hasOut && hasIn) return 'out';
    if (!hasIn && hasOut) return 'in';

    const n = contour.nodes.length;
    const prev = idx > 0 ? contour.nodes[idx - 1] : contour.closed ? contour.nodes[n - 1] : null;
    const nextNode =
      idx < n - 1 ? contour.nodes[idx + 1] : contour.closed ? contour.nodes[0] : null;

    const dvx = dragTarget.x - node.x;
    const dvy = dragTarget.y - node.y;
    const dLen = Math.hypot(dvx, dvy);
    if (dLen > 1e-3 && prev && nextNode) {
      const pvx = prev.x - node.x;
      const pvy = prev.y - node.y;
      const pLen = Math.hypot(pvx, pvy) || 1;
      const nvx = nextNode.x - node.x;
      const nvy = nextNode.y - node.y;
      const nLen = Math.hypot(nvx, nvy) || 1;
      const dotIn = (dvx * pvx + dvy * pvy) / (dLen * pLen);
      const dotOut = (dvx * nvx + dvy * nvy) / (dLen * nLen);
      return dotIn > dotOut ? 'in' : 'out';
    }
    return 'out';
  }
  return 'out';
}
