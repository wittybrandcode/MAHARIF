import type { EditableContour, EditableGlyphGraph, EditableNode, Point2D } from '../nodeToolEngine';
import {
  HANDLE_EPSILON,
  cloneGraph,
  cloneNode,
  dist,
  evalCubic,
  inferNodeType,
  reverseEditableContour,
  round2,
  splitCubicAt,
} from './vectorShapesAndPen';

function getTargetContourIds(graph: EditableGlyphGraph, targetNodeIds?: string[]): Set<string> {
  if (!targetNodeIds || targetNodeIds.length === 0) {
    return new Set(graph.contours.map((c) => c.id));
  }
  const nodeSet = new Set(targetNodeIds);
  const matching = new Set<string>();
  for (const c of graph.contours) {
    if (c.nodes.some((n) => nodeSet.has(n.id))) {
      matching.add(c.id);
    }
  }
  return matching.size > 0 ? matching : new Set(graph.contours.map((c) => c.id));
}

function computeContoursPivot(contours: EditableContour[]): Point2D {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of contours) {
    for (const n of c.nodes) {
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.x > maxX) maxX = n.x;
      if (n.y > maxY) maxY = n.y;
    }
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0 };
  return { x: (minX + maxX) * 0.5, y: (minY + maxY) * 0.5 };
}

export type GeometryTransformOptions =
  | { kind: 'flip_h'; targetNodeIds?: string[] }
  | { kind: 'flip_v'; targetNodeIds?: string[] }
  | { kind: 'rotate'; angleDeg: number; targetNodeIds?: string[] }
  | { kind: 'slant'; angleDeg: number; targetNodeIds?: string[] };

/**
 * Applies Flip H, Flip V (preserving contour winding), Rotation (`angleDeg` CCW in font Y-up),
 * or Horizontal Italic Slant (`angleDeg` degrees) around selection or outline bounds center.
 */
export function transformGraphGeometry(
  graph: EditableGlyphGraph,
  options: GeometryTransformOptions,
): EditableGlyphGraph {
  const next = cloneGraph(graph);
  const targetIds = getTargetContourIds(next, options.targetNodeIds);
  const targetContours = next.contours.filter((c) => targetIds.has(c.id));
  if (targetContours.length === 0) return next;

  if (
    (options.kind === 'rotate' || options.kind === 'slant') &&
    !Number.isFinite(options.angleDeg)
  ) {
    return next;
  }

  const pivot = computeContoursPivot(targetContours);

  const mapPoint = (pt: Point2D): Point2D => {
    if (options.kind === 'flip_h') {
      return { x: round2(2 * pivot.x - pt.x), y: round2(pt.y) };
    }
    if (options.kind === 'flip_v') {
      return { x: round2(pt.x), y: round2(2 * pivot.y - pt.y) };
    }
    if (options.kind === 'rotate') {
      const rad = (options.angleDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const dx = pt.x - pivot.x;
      const dy = pt.y - pivot.y;
      return {
        x: round2(pivot.x + dx * cos - dy * sin),
        y: round2(pivot.y + dx * sin + dy * cos),
      };
    }
    // Italic slant (horizontal shear around pivot.y) — clamp to [-75°, 75°] to prevent tan(±90°) explosion
    const clampedSlantDeg = Math.max(-75, Math.min(75, options.angleDeg));
    const tan = Math.tan((clampedSlantDeg * Math.PI) / 180);
    return {
      x: round2(pt.x + (pt.y - pivot.y) * tan),
      y: round2(pt.y),
    };
  };

  next.contours = next.contours.map((c) => {
    if (!targetIds.has(c.id)) return c;
    const mappedNodes = c.nodes.map((n) => {
      const pos = mapPoint(n);
      return {
        ...n,
        x: pos.x,
        y: pos.y,
        handleIn: n.handleIn ? mapPoint(n.handleIn) : null,
        handleOut: n.handleOut ? mapPoint(n.handleOut) : null,
      };
    });
    const updated: EditableContour = { ...c, nodes: mappedNodes };
    if (options.kind === 'flip_h' || options.kind === 'flip_v') {
      // Negative determinant reverses orientation -> reverse nodes to preserve CCW/CW winding
      return reverseEditableContour(updated);
    }
    return updated;
  });

  return next;
}

/**
 * Duplicates selected contours (or all contours if no node is selected) offset slightly
 * so duplicated Arabic dots / components are immediately visible and selected.
 */
export function duplicateContoursInGraph(
  graph: EditableGlyphGraph,
  targetNodeIds?: string[],
  offset: Point2D = { x: 40, y: 0 },
): { graph: EditableGlyphGraph; duplicatedNodeIds: string[] } {
  const next = cloneGraph(graph);
  const targetIds = getTargetContourIds(next, targetNodeIds);
  const duplicatedNodeIds: string[] = [];
  let pathIdx = next.contours.reduce((m, c) => Math.max(m, c.pathIndex), -1) + 1;
  const stamp = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;

  const clones: EditableContour[] = [];
  for (let cIdx = 0; cIdx < next.contours.length; cIdx += 1) {
    const src = next.contours[cIdx];
    if (!targetIds.has(src.id)) continue;
    const pIdx = pathIdx++;
    const clonedNodes = src.nodes.map((n, nIdx) => {
      const id = `dup_${stamp}_${cIdx}_${nIdx}`;
      duplicatedNodeIds.push(id);
      return {
        id,
        x: round2(n.x + offset.x),
        y: round2(n.y + offset.y),
        handleIn: n.handleIn
          ? { x: round2(n.handleIn.x + offset.x), y: round2(n.handleIn.y + offset.y) }
          : null,
        handleOut: n.handleOut
          ? { x: round2(n.handleOut.x + offset.x), y: round2(n.handleOut.y + offset.y) }
          : null,
        nodeType: n.nodeType,
      };
    });
    clones.push({
      id: `contour_dup_${stamp}_${cIdx}`,
      pathIndex: pIdx,
      subpathIndex: 0,
      closed: src.closed,
      nodes: clonedNodes,
    });
  }

  next.contours.push(...clones);
  next.pathEntryCount = Math.max(next.pathEntryCount, pathIdx);
  return { graph: next, duplicatedNodeIds };
}

function cubicExtrema1D(p0: number, p1: number, p2: number, p3: number): number[] {
  const ts: number[] = [];
  const a = 3 * (-p0 + 3 * p1 - 3 * p2 + p3);
  const b = 6 * (p0 - 2 * p1 + p2);
  const c = 3 * (p1 - p0);
  if (Math.abs(a) < 1e-8) {
    if (Math.abs(b) > 1e-8) {
      const t = -c / b;
      if (t > 0.015 && t < 0.985) ts.push(t);
    }
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      const t1 = (-b + sq) / (2 * a);
      const t2 = (-b - sq) / (2 * a);
      if (t1 > 0.015 && t1 < 0.985) ts.push(t1);
      if (t2 > 0.015 && t2 < 0.985) ts.push(t2);
    }
  }
  return ts;
}

/**
 * Inserts explicit smooth on-curve nodes at every missing X and Y tangent extremum
 * (`B'(t) = 0`) across curved Bézier segments — essential for clean font hinting & interpolation.
 */
export function addExtremaToGraph(
  graph: EditableGlyphGraph,
  targetNodeIds?: string[],
): { graph: EditableGlyphGraph; addedCount: number; addedNodeIds: string[] } {
  const next = cloneGraph(graph);
  const targetIds =
    targetNodeIds && targetNodeIds.length > 0
      ? getTargetContourIds(next, targetNodeIds)
      : new Set(
          next.contours
            .filter((c) => !c.layerMeta || (c.layerMeta.visible !== false && !c.layerMeta.locked))
            .map((c) => c.id),
        );

  let addedCount = 0;
  const addedNodeIds: string[] = [];
  let extStamp = 0;

  next.contours = next.contours.map((contour) => {
    if (!targetIds.has(contour.id) || contour.nodes.length < 2) return contour;
    if (contour.nodes.some((nd) => !Number.isFinite(nd.x) || !Number.isFinite(nd.y))) {
      return contour;
    }

    const origNodes = contour.nodes.map((n) => cloneNode(n));
    const n = origNodes.length;
    const segCount = contour.closed ? n : n - 1;
    const resultNodes: EditableNode[] = [];

    for (let i = 0; i < segCount; i += 1) {
      const startNode = i === 0 ? origNodes[0] : resultNodes[resultNodes.length - 1];
      const endNode = origNodes[(i + 1) % n];

      if (i === 0) {
        resultNodes.push(startNode);
      }

      const hasOut = Boolean(startNode.handleOut && dist(startNode, startNode.handleOut) > HANDLE_EPSILON);
      const hasIn = Boolean(endNode.handleIn && dist(endNode, endNode.handleIn) > HANDLE_EPSILON);

      if (hasOut || hasIn) {
        const p0 = { x: startNode.x, y: startNode.y };
        const c1 = startNode.handleOut ?? p0;
        const p3 = { x: endNode.x, y: endNode.y };
        const c2 = endNode.handleIn ?? p3;

        const rawTs = [
          ...cubicExtrema1D(p0.x, c1.x, c2.x, p3.x),
          ...cubicExtrema1D(p0.y, c1.y, c2.y, p3.y),
        ].sort((u, v) => u - v);

        const validTs: number[] = [];
        for (const t of rawTs) {
          const pt = evalCubic(p0, c1, c2, p3, t);
          if (dist(pt, p0) < 1.5 || dist(pt, p3) < 1.5) continue;
          if (validTs.some((prev) => Math.abs(prev - t) < 0.015)) continue;
          validTs.push(t);
        }

        if (validTs.length > 0) {
          let curStart = startNode;
          let segA = cloneNode(startNode);
          let segB = cloneNode(endNode);
          let prevT = 0;

          for (const t of validTs) {
            const remT = (t - prevT) / Math.max(1e-6, 1 - prevT);
            const sp0 = { x: segA.x, y: segA.y };
            const sc1 = segA.handleOut ?? sp0;
            const sp3 = { x: segB.x, y: segB.y };
            const sc2 = segB.handleIn ?? sp3;
            const { left, right } = splitCubicAt(sp0, sc1, sc2, sp3, remT);

            curStart.handleOut = { x: round2(left[1].x), y: round2(left[1].y) };
            const extNode: EditableNode = {
              id: `${contour.id}_ext_${extStamp++}`,
              x: round2(left[3].x),
              y: round2(left[3].y),
              handleIn: { x: round2(left[2].x), y: round2(left[2].y) },
              handleOut: { x: round2(right[1].x), y: round2(right[1].y) },
              nodeType: 'smooth',
            };
            extNode.nodeType = inferNodeType(extNode);
            endNode.handleIn = { x: round2(right[2].x), y: round2(right[2].y) };

            resultNodes.push(extNode);
            addedNodeIds.push(extNode.id);
            addedCount += 1;
            curStart = extNode;
            segA = { ...extNode, handleOut: { x: round2(right[1].x), y: round2(right[1].y) } };
            segB = { ...endNode, handleIn: { x: round2(right[2].x), y: round2(right[2].y) } };
            prevT = t;
          }
        }
      }

      if (i < segCount - 1 || !contour.closed) {
        resultNodes.push(endNode);
      }
    }

    return {
      ...contour,
      nodes: resultNodes,
    };
  });

  return { graph: next, addedCount, addedNodeIds };
}

/**
 * Rounds all node coordinates and Bézier control handles to crisp integer font units.
 */
export function roundGraphCoordinates(graph: EditableGlyphGraph): EditableGlyphGraph {
  const next = cloneGraph(graph);
  for (const contour of next.contours) {
    for (const node of contour.nodes) {
      node.x = Math.round(node.x);
      node.y = Math.round(node.y);
      if (node.handleIn) {
        node.handleIn.x = Math.round(node.handleIn.x);
        node.handleIn.y = Math.round(node.handleIn.y);
      }
      if (node.handleOut) {
        node.handleOut.x = Math.round(node.handleOut.x);
        node.handleOut.y = Math.round(node.handleOut.y);
      }
    }
  }
  return next;
}

/**
 * Retracts `handleIn` and `handleOut` on selected nodes, turning adjoining segments straight.
 */
export function retractHandlesOnNodes(
  graph: EditableGlyphGraph,
  targetNodeIds: string[],
): EditableGlyphGraph {
  if (targetNodeIds.length === 0) return graph;
  const targetSet = new Set(targetNodeIds);
  const next = cloneGraph(graph);
  for (const contour of next.contours) {
    for (const node of contour.nodes) {
      if (targetSet.has(node.id)) {
        node.handleIn = null;
        node.handleOut = null;
        node.nodeType = 'corner';
      }
    }
  }
  return next;
}

/**
 * Toggles a segment between straight Line (`L`) and cubic Bézier Curve (`C`).
 */
export function toggleSegmentCurveType(
  graph: EditableGlyphGraph,
  contourId: string,
  segmentIndex: number,
): EditableGlyphGraph {
  const next = cloneGraph(graph);
  const contour = next.contours.find((c) => c.id === contourId);
  if (!contour || contour.nodes.length < 2) return next;

  const n = contour.nodes.length;
  const maxSeg = contour.closed ? n : n - 1;
  if (segmentIndex < 0 || segmentIndex >= maxSeg) return next;

  const a = contour.nodes[segmentIndex];
  const b = contour.nodes[(segmentIndex + 1) % n];
  const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
  const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);

  if (hasOut || hasIn) {
    a.handleOut = null;
    b.handleIn = null;
  } else {
    a.handleOut = {
      x: round2(a.x + (b.x - a.x) / 3),
      y: round2(a.y + (b.y - a.y) / 3),
    };
    b.handleIn = {
      x: round2(a.x + ((b.x - a.x) * 2) / 3),
      y: round2(a.y + ((b.y - a.y) * 2) / 3),
    };
  }

  a.nodeType = inferNodeType(a);
  b.nodeType = inferNodeType(b);
  return next;
}
