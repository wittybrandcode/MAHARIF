import { isContourEditable } from '../glyphLayers';
import { buildEditableGraphFromGlyph } from '../nodeTool/nodeGraphCodec';
import type {
  EditableContour,
  EditableGlyphGraph,
  EditableNode,
  Point2D,
} from '../nodeToolEngine';
import {
  analyzeGlyphWinding,
  autoFixGlyphWinding,
  serializeSubpaths,
  type ParsedSubpath,
  type PathSegment,
} from '../pathGeometry';
import type { BoundingBox, GlyphDefinition } from '../types';
import {
  HANDLE_EPSILON,
  cloneGraph,
  cloneNode,
  dist,
  inferNodeType,
  reverseEditableContour,
  round2,
  splitCubicAt,
} from './vectorShapesAndPen';

export type BooleanOperationKind = 'union' | 'subtract' | 'intersect' | 'exclude';

export interface UnionPathsResult {
  normalizedPathData: string[];
  changed: boolean;
  beforeContourCount: number;
  afterContourCount: number;
  beforeNodeCount: number;
  afterNodeCount: number;
  intersectionCount: number;
}

export interface UnionGraphResult {
  graph: EditableGlyphGraph;
  changed: boolean;
  beforeContourCount: number;
  afterContourCount: number;
  beforeNodeCount: number;
  afterNodeCount: number;
  intersectionCount: number;
  operation?: BooleanOperationKind;
}

export type BooleanGraphResult = UnionGraphResult;

const FLATNESS_TOLERANCE = 0.05;
const MAX_SUBDIV_DEPTH = 9;
const WELD_TOLERANCE = 2e-3;
const AREA_EPSILON = 0.1;

interface OrigSegmentSpec {
  origSegId: number;
  contourIdx: number;
  isCurve: boolean;
  p0: Point2D;
  p1: Point2D;
  p2: Point2D;
  p3: Point2D;
}

interface FlatSubSeg {
  id: number;
  contourIdx: number;
  a: Point2D;
  b: Point2D;
  origSegId: number;
  t0: number;
  t1: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface ElemSegment {
  fromV: number;
  toV: number;
  origSegId: number;
  t0: number;
  t1: number;
  contourIdx: number;
}

interface DirectedBoundaryEdge {
  id: number;
  fromV: number;
  toV: number;
  origSegId: number;
  t0: number;
  t1: number;
  reversed: boolean;
  used: boolean;
}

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

function cubicFlatnessError(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D): number {
  const c1x = p0.x + (p3.x - p0.x) / 3;
  const c1y = p0.y + (p3.y - p0.y) / 3;
  const c2x = p0.x + ((p3.x - p0.x) * 2) / 3;
  const c2y = p0.y + ((p3.y - p0.y) * 2) / 3;
  const d1 = Math.hypot(p1.x - c1x, p1.y - c1y);
  const d2 = Math.hypot(p2.x - c2x, p2.y - c2y);
  return 0.75 * Math.max(d1, d2);
}

function flattenCubicSubSegments(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  tStart: number,
  tEnd: number,
  depth: number,
  out: Array<{ a: Point2D; b: Point2D; t0: number; t1: number }>,
): void {
  const chordLen = dist(p0, p3);
  const err = cubicFlatnessError(p0, p1, p2, p3);
  if (depth >= MAX_SUBDIV_DEPTH || (err <= FLATNESS_TOLERANCE && chordLen < 400)) {
    if (chordLen > 1e-6) {
      out.push({ a: p0, b: p3, t0: tStart, t1: tEnd });
    }
    return;
  }
  const { left, right } = splitCubicAt(p0, p1, p2, p3, 0.5);
  const tMid = (tStart + tEnd) * 0.5;
  flattenCubicSubSegments(
    left[0],
    left[1],
    left[2],
    left[3],
    tStart,
    tMid,
    depth + 1,
    out,
  );
  flattenCubicSubSegments(
    right[0],
    right[1],
    right[2],
    right[3],
    tMid,
    tEnd,
    depth + 1,
    out,
  );
}

function splitCubicAtRange(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  t0: number,
  t1: number,
): [Point2D, Point2D, Point2D, Point2D] {
  const raw0 = Number.isFinite(t0) ? t0 : 0;
  const raw1 = Number.isFinite(t1) ? t1 : 1;
  const clamped0 = Math.max(0, Math.min(1, Math.min(raw0, raw1)));
  const clamped1 = Math.max(0, Math.min(1, Math.max(raw0, raw1)));
  if (clamped0 <= 1e-4 && clamped1 >= 1 - 1e-4) {
    return [p0, p1, p2, p3];
  }
  const seg1 = clamped1 >= 1 - 1e-5 ? ([p0, p1, p2, p3] as [Point2D, Point2D, Point2D, Point2D]) : splitCubicAt(p0, p1, p2, p3, clamped1).left;
  if (clamped0 <= 1e-5) {
    return seg1;
  }
  const rel0 = Math.max(0, Math.min(1, clamped0 / Math.max(1e-6, clamped1)));
  return splitCubicAt(seg1[0], seg1[1], seg1[2], seg1[3], rel0).right;
}

function sampleContourPolyline(contour: EditableContour, tolerance = 0.25): Point2D[] {
  const pts: Point2D[] = [];
  const n = contour.nodes.length;
  if (n < 2) return pts;
  const segCount = contour.closed ? n : n - 1;
  for (let i = 0; i < segCount; i += 1) {
    const a = contour.nodes[i];
    const b = contour.nodes[(i + 1) % n];
    const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
    const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);
    if (!hasOut && !hasIn) {
      if (pts.length === 0 || dist(pts[pts.length - 1], a) > 1e-4) {
        pts.push({ x: a.x, y: a.y });
      }
      continue;
    }
    const p0 = { x: a.x, y: a.y };
    const p1 = a.handleOut ?? p0;
    const p3 = { x: b.x, y: b.y };
    const p2 = b.handleIn ?? p3;
    const pieces: Array<{ a: Point2D; b: Point2D; t0: number; t1: number }> = [];
    const stack: Array<{ q0: Point2D; q1: Point2D; q2: Point2D; q3: Point2D; d: number }> = [
      { q0: p0, q1: p1, q2: p2, q3: p3, d: 0 },
    ];
    while (stack.length > 0) {
      const top = stack.pop()!;
      if (top.d >= 7 || cubicFlatnessError(top.q0, top.q1, top.q2, top.q3) <= tolerance) {
        pieces.push({ a: top.q0, b: top.q3, t0: 0, t1: 1 });
      } else {
        const { left, right } = splitCubicAt(top.q0, top.q1, top.q2, top.q3, 0.5);
        stack.push({ q0: right[0], q1: right[1], q2: right[2], q3: right[3], d: top.d + 1 });
        stack.push({ q0: left[0], q1: left[1], q2: left[2], q3: left[3], d: top.d + 1 });
      }
    }
    for (const pc of pieces) {
      if (pts.length === 0 || dist(pts[pts.length - 1], pc.a) > 1e-4) {
        pts.push(pc.a);
      }
    }
  }
  if (pts.length > 1 && dist(pts[0], pts[pts.length - 1]) <= 1e-4) {
    pts.pop();
  }
  return pts;
}

function computePolygonBounds(pts: Point2D[]): BoundingBox | null {
  if (pts.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

function pointWindingNumber(px: number, py: number, polygon: Point2D[]): number {
  let wn = 0;
  const n = polygon.length;
  for (let i = 0; i < n; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % n];
    if (a.y <= py) {
      if (b.y > py) {
        const cross = (b.x - a.x) * (py - a.y) - (px - a.x) * (b.y - a.y);
        if (cross > 0) wn += 1;
      }
    } else if (b.y <= py) {
      const cross = (b.x - a.x) * (py - a.y) - (px - a.x) * (b.y - a.y);
      if (cross < 0) wn -= 1;
    }
  }
  return wn;
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    return (px - ax) * (px - ax) + (py - ay) * (py - ay);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return (px - projX) * (px - projX) + (py - projY) * (py - projY);
}

function isPointOnPolygonBoundary(px: number, py: number, polygon: Point2D[], tolSq = 0.01): boolean {
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    if (pointToSegmentDistSq(px, py, a.x, a.y, b.x, b.y) <= tolSq) {
      return true;
    }
  }
  return false;
}

function segmentsProperlyIntersect(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D, eps = 1e-5): boolean {
  if (
    Math.max(a1.x, a2.x) < Math.min(b1.x, b2.x) - eps ||
    Math.max(b1.x, b2.x) < Math.min(a1.x, a2.x) - eps ||
    Math.max(a1.y, a2.y) < Math.min(b1.y, b2.y) - eps ||
    Math.max(b1.y, b2.y) < Math.min(a1.y, a2.y) - eps
  ) {
    return false;
  }
  const cross = (ox: number, oy: number, ax: number, ay: number, bx: number, by: number) =>
    (ax - ox) * (by - oy) - (ay - oy) * (bx - ox);
  const o1 = cross(a1.x, a1.y, a2.x, a2.y, b1.x, b1.y);
  const o2 = cross(a1.x, a1.y, a2.x, a2.y, b2.x, b2.y);
  const o3 = cross(b1.x, b1.y, b2.x, b2.y, a1.x, a1.y);
  const o4 = cross(b1.x, b1.y, b2.x, b2.y, a2.x, a2.y);
  return (
    ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
    ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))
  );
}

function polygonsBoundariesCross(polyA: Point2D[], polyB: Point2D[]): boolean {
  for (let i = 0; i < polyA.length; i += 1) {
    const a1 = polyA[i];
    const a2 = polyA[(i + 1) % polyA.length];
    const minAx = Math.min(a1.x, a2.x);
    const maxAx = Math.max(a1.x, a2.x);
    const minAy = Math.min(a1.y, a2.y);
    const maxAy = Math.max(a1.y, a2.y);
    for (let j = 0; j < polyB.length; j += 1) {
      const b1 = polyB[j];
      const b2 = polyB[(j + 1) % polyB.length];
      if (
        maxAx < Math.min(b1.x, b2.x) - 1e-4 ||
        Math.max(b1.x, b2.x) < minAx - 1e-4 ||
        maxAy < Math.min(b1.y, b2.y) - 1e-4 ||
        Math.max(b1.y, b2.y) < minAy - 1e-4
      ) {
        continue;
      }
      if (segmentsProperlyIntersect(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

function isPolygonStrictlyContained(
  innerPts: Point2D[],
  innerBounds: BoundingBox,
  outerPts: Point2D[],
  outerBounds: BoundingBox,
): boolean {
  if (
    innerBounds.minX < outerBounds.minX - 0.5 ||
    innerBounds.maxX > outerBounds.maxX + 0.5 ||
    innerBounds.minY < outerBounds.minY - 0.5 ||
    innerBounds.maxY > outerBounds.maxY + 0.5
  ) {
    return false;
  }
  if (polygonsBoundariesCross(innerPts, outerPts)) return false;

  let strictlyInside = 0;
  for (let i = 0; i < innerPts.length; i += 1) {
    const a = innerPts[i];
    const b = innerPts[(i + 1) % innerPts.length];
    const ptsToCheck = [a, { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 }];
    for (const pt of ptsToCheck) {
      if (isPointOnPolygonBoundary(pt.x, pt.y, outerPts)) continue;
      if (pointWindingNumber(pt.x, pt.y, outerPts) !== 0) {
        strictlyInside += 1;
      } else {
        return false;
      }
    }
  }
  return strictlyInside > 0;
}

function detectPolygonSelfIntersection(pts: Point2D[]): boolean {
  const n = pts.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i += 1) {
    const a1 = pts[i];
    const a2 = pts[(i + 1) % n];
    const minAx = Math.min(a1.x, a2.x);
    const maxAx = Math.max(a1.x, a2.x);
    const minAy = Math.min(a1.y, a2.y);
    const maxAy = Math.max(a1.y, a2.y);
    for (let j = i + 2; j < n; j += 1) {
      if (i === 0 && j === n - 1) continue;
      const b1 = pts[j];
      const b2 = pts[(j + 1) % n];
      if (
        maxAx < Math.min(b1.x, b2.x) - 1e-4 ||
        Math.max(b1.x, b2.x) < minAx - 1e-4 ||
        maxAy < Math.min(b1.y, b2.y) - 1e-4 ||
        Math.max(b1.y, b2.y) < minAy - 1e-4
      ) {
        continue;
      }
      if (segmentsProperlyIntersect(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

function recordUniqueSplit(splits: number[], t: number, segLen: number): boolean {
  const edgeEps = Math.min(0.15, Math.max(1e-5, 1e-3 / Math.max(1e-3, segLen)));
  if (t <= edgeEps || t >= 1 - edgeEps) return false;
  for (const prev of splits) {
    if (Math.abs(prev - t) <= edgeEps) return false;
  }
  splits.push(t);
  return true;
}

function checkPointNearSegment(
  pt: Point2D,
  a: Point2D,
  b: Point2D,
  segLen: number,
  tol = 1e-3,
): number | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) return null;
  const t = ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq;
  const edgeEps = Math.min(0.15, Math.max(1e-5, 1e-3 / Math.max(1e-3, segLen)));
  if (t <= edgeEps || t >= 1 - edgeEps) return null;
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  if (Math.hypot(pt.x - projX, pt.y - projY) <= tol) {
    return t;
  }
  return null;
}

class VertexWelder {
  private readonly cellSize = 0.02;
  private readonly tolSq = WELD_TOLERANCE * WELD_TOLERANCE;
  private readonly buckets = new Map<string, number[]>();
  readonly vertices: Point2D[] = [];

  addPoint(pt: Point2D): number {
    const cx = Math.floor(pt.x / this.cellSize);
    const cy = Math.floor(pt.y / this.cellSize);

    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const key = `${cx + dx}:${cy + dy}`;
        const list = this.buckets.get(key);
        if (!list) continue;
        for (const vId of list) {
          const v = this.vertices[vId];
          const ex = pt.x - v.x;
          const ey = pt.y - v.y;
          if (ex * ex + ey * ey <= this.tolSq) {
            return vId;
          }
        }
      }
    }

    const id = this.vertices.length;
    this.vertices.push({ x: pt.x, y: pt.y });
    const homeKey = `${cx}:${cy}`;
    const homeList = this.buckets.get(homeKey) ?? [];
    homeList.push(id);
    this.buckets.set(homeKey, homeList);
    return id;
  }
}

function computePolygonSignedArea(pts: Point2D[]): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

function findSafeNormalProbeDist(
  midX: number,
  midY: number,
  len: number,
  edges: ElemSegment[],
  selfEdgeIdx: number,
  vertices: Point2D[],
): number {
  const selfEdge = edges[selfEdgeIdx];
  let minOtherDistSq = Infinity;
  const searchPad = 0.12;

  for (let i = 0; i < edges.length; i += 1) {
    if (i === selfEdgeIdx) continue;
    const other = edges[i];
    const u = vertices[other.fromV];
    const v = vertices[other.toV];
    const minX = Math.min(u.x, v.x) - searchPad;
    const maxX = Math.max(u.x, v.x) + searchPad;
    const minY = Math.min(u.y, v.y) - searchPad;
    const maxY = Math.max(u.y, v.y) + searchPad;
    if (midX < minX || midX > maxX || midY < minY || midY > maxY) continue;

    // If edge shares an endpoint with selfEdge, evaluate distance to midpoint vs full segment
    const dSq = pointToSegmentDistSq(midX, midY, u.x, u.y, v.x, v.y);
    // Avoid zero distance right at non-collinear shared vertex? At midpoint of selfEdge,
    // distance to a non-collinear neighbor edge is > 0 unless angle == 0!
    if (
      (other.fromV === selfEdge.fromV ||
        other.fromV === selfEdge.toV ||
        other.toV === selfEdge.fromV ||
        other.toV === selfEdge.toV) &&
      dSq < 1e-10
    ) {
      continue;
    }
    if (dSq < minOtherDistSq) minOtherDistSq = dSq;
  }

  const maxAllowed = Number.isFinite(minOtherDistSq)
    ? Math.sqrt(minOtherDistSq) * 0.35
    : 0.05;
  return Math.max(1e-5, Math.min(0.05, len * 0.2, maxAllowed));
}

function normalizeCwTurn(inAngle: number, outAngle: number): number {
  let diff = inAngle - outAngle;
  while (diff <= 1e-9) diff += 2 * Math.PI;
  while (diff > 2 * Math.PI + 1e-9) diff -= 2 * Math.PI;
  return diff;
}

function extractSimpleClosedCycles(
  boundaryEdges: DirectedBoundaryEdge[],
  vertices: Point2D[],
): DirectedBoundaryEdge[][] {
  const outMap = new Map<number, DirectedBoundaryEdge[]>();
  for (const edge of boundaryEdges) {
    const list = outMap.get(edge.fromV) ?? [];
    list.push(edge);
    outMap.set(edge.fromV, list);
  }

  const sortedStarts = [...boundaryEdges].sort((a, b) => {
    const va = vertices[a.fromV];
    const vb = vertices[b.fromV];
    if (Math.abs(va.y - vb.y) > 1e-6) return va.y - vb.y;
    return va.x - vb.x;
  });

  const cycles: DirectedBoundaryEdge[][] = [];
  const maxStepBudget = Math.max(128, boundaryEdges.length * 4);

  for (const startEdge of sortedStarts) {
    if (startEdge.used) continue;

    startEdge.used = true;
    const walkEdges: DirectedBoundaryEdge[] = [startEdge];
    const vertexFirstIdx = new Map<number, number>([[startEdge.fromV, 0]]);
    let currV = startEdge.toV;
    let steps = 0;

    while (walkEdges.length > 0 && steps < maxStepBudget) {
      steps += 1;

      if (vertexFirstIdx.has(currV)) {
        const loopStart = vertexFirstIdx.get(currV)!;
        const loop = walkEdges.slice(loopStart);
        cycles.push(loop);

        // Trim extracted loop from walk
        for (let k = loopStart; k < walkEdges.length; k += 1) {
          vertexFirstIdx.delete(walkEdges[k].fromV);
        }
        walkEdges.length = loopStart;
        if (walkEdges.length === 0) break;

        // Re-anchor vertex map & currV
        vertexFirstIdx.set(walkEdges[walkEdges.length - 1].fromV, walkEdges.length - 1);
      }

      const prevEdge = walkEdges[walkEdges.length - 1];
      const prevFrom = vertices[prevEdge.fromV];
      const currPt = vertices[currV];
      const inAngle = Math.atan2(prevFrom.y - currPt.y, prevFrom.x - currPt.x);

      const candidates = outMap.get(currV);
      if (!candidates || candidates.length === 0) break;

      let bestEdge: DirectedBoundaryEdge | null = null;
      let bestTurn = Infinity;
      for (const cand of candidates) {
        if (cand.used) continue;
        const toPt = vertices[cand.toV];
        const outAngle = Math.atan2(toPt.y - currPt.y, toPt.x - currPt.x);
        const turn = normalizeCwTurn(inAngle, outAngle);
        if (turn < bestTurn) {
          bestTurn = turn;
          bestEdge = cand;
        }
      }

      if (!bestEdge) {
        const popped = walkEdges.pop();
        if (popped) {
          vertexFirstIdx.delete(popped.fromV);
        }
        if (walkEdges.length === 0) break;
        currV = walkEdges[walkEdges.length - 1].toV;
        continue;
      }

      bestEdge.used = true;
      vertexFirstIdx.set(bestEdge.fromV, walkEdges.length);
      walkEdges.push(bestEdge);
      currV = bestEdge.toV;
    }
  }

  return cycles;
}

function reconstructContourFromCycle(
  cycleEdges: DirectedBoundaryEdge[],
  vertices: Point2D[],
  origSpecs: OrigSegmentSpec[],
  contourId: string,
  pathIndex: number,
  subpathIndex: number,
): EditableContour | null {
  if (cycleEdges.length < 3) return null;

  // Rotate cycle so index 0 aligns with an original segment boundary when possible
  const isContiguousCurveLink = (prev: DirectedBoundaryEdge, curr: DirectedBoundaryEdge): boolean => {
    if (prev.origSegId !== curr.origSegId) return false;
    const spec = origSpecs[curr.origSegId];
    if (!spec?.isCurve || prev.reversed !== curr.reversed) return false;
    return prev.reversed
      ? Math.abs(prev.t0 - curr.t1) <= 1e-4
      : Math.abs(prev.t1 - curr.t0) <= 1e-4;
  };

  let rotateIdx = 0;
  for (let i = 0; i < cycleEdges.length; i += 1) {
    const prev = cycleEdges[(i - 1 + cycleEdges.length) % cycleEdges.length];
    const curr = cycleEdges[i];
    if (!isContiguousCurveLink(prev, curr)) {
      rotateIdx = i;
      break;
    }
  }

  const ordered =
    rotateIdx === 0
      ? cycleEdges
      : [...cycleEdges.slice(rotateIdx), ...cycleEdges.slice(0, rotateIdx)];

  interface ReconstructedSeg {
    startPt: Point2D;
    endPt: Point2D;
    handleOut: Point2D | null;
    handleIn: Point2D | null;
  }

  const segs: ReconstructedSeg[] = [];
  let i = 0;
  while (i < ordered.length) {
    const first = ordered[i];
    const spec = origSpecs[first.origSegId];
    if (spec?.isCurve) {
      let endIdx = i;
      let minT = Math.min(first.t0, first.t1);
      let maxT = Math.max(first.t0, first.t1);

      while (
        endIdx + 1 < ordered.length &&
        isContiguousCurveLink(ordered[endIdx], ordered[endIdx + 1])
      ) {
        endIdx += 1;
        const nxt = ordered[endIdx];
        minT = Math.min(minT, nxt.t0, nxt.t1);
        maxT = Math.max(maxT, nxt.t0, nxt.t1);
      }

      const last = ordered[endIdx];
      const startPt = vertices[first.fromV];
      const endPt = vertices[last.toV];

      if (maxT - minT > 1e-4 && dist(startPt, endPt) > 1e-4) {
        let [c0, c1, c2, c3] = splitCubicAtRange(
          spec.p0,
          spec.p1,
          spec.p2,
          spec.p3,
          minT,
          maxT,
        );
        if (first.reversed) {
          [c0, c1, c2, c3] = [c3, c2, c1, c0];
        }
        // Keep exact startPt/endPt anchored while preserving analytical control points
        const dStartX = startPt.x - c0.x;
        const dStartY = startPt.y - c0.y;
        const dEndX = endPt.x - c3.x;
        const dEndY = endPt.y - c3.y;
        segs.push({
          startPt,
          endPt,
          handleOut: { x: round2(c1.x + dStartX), y: round2(c1.y + dStartY) },
          handleIn: { x: round2(c2.x + dEndX), y: round2(c2.y + dEndY) },
        });
      }
      i = endIdx + 1;
      continue;
    }

    // Straight segment
    const startPt = vertices[first.fromV];
    const endPt = vertices[first.toV];
    if (dist(startPt, endPt) > 1e-4) {
      segs.push({
        startPt,
        endPt,
        handleOut: null,
        handleIn: null,
      });
    }
    i += 1;
  }

  if (segs.length < 2) return null;

  // Build EditableNode[]
  const nodes: EditableNode[] = segs.map((seg, idx) => {
    const prevSeg = segs[(idx - 1 + segs.length) % segs.length];
    return {
      id: `${contourId}_n${idx}`,
      x: round2(seg.startPt.x),
      y: round2(seg.startPt.y),
      handleIn: prevSeg.handleIn,
      handleOut: seg.handleOut,
      nodeType: 'corner',
    };
  });

  // Simplify strictly collinear redundant corner nodes on straight edges
  let simplified = [...nodes];
  const minNodesAllowed = simplified.some((n) => n.handleIn || n.handleOut) ? 2 : 3;
  let changed = true;
  while (changed && simplified.length > minNodesAllowed) {
    changed = false;
    for (let idx = 0; idx < simplified.length; idx += 1) {
      if (simplified.length <= minNodesAllowed) break;
      const cur = simplified[idx];
      if (cur.handleIn || cur.handleOut) continue;
      const prev = simplified[(idx - 1 + simplified.length) % simplified.length];
      const next = simplified[(idx + 1) % simplified.length];
      if (prev.handleOut || next.handleIn) continue;

      const v1x = cur.x - prev.x;
      const v1y = cur.y - prev.y;
      const v2x = next.x - cur.x;
      const v2y = next.y - cur.y;
      const len1 = Math.hypot(v1x, v1y);
      const len2 = Math.hypot(v2x, v2y);
      if (len1 < 1e-4 || len2 < 1e-4) {
        simplified.splice(idx, 1);
        changed = true;
        break;
      }
      const dot = v1x * v2x + v1y * v2y;
      if (dot <= 0) continue;
      const cross = Math.abs(v1x * v2y - v1y * v2x);
      const span = Math.hypot(next.x - prev.x, next.y - prev.y);
      const perpDist = span > 1e-6 ? cross / span : 0;
      const sinAngle = cross / (len1 * len2);
      if (perpDist < 0.02 && sinAngle < 1e-3) {
        simplified.splice(idx, 1);
        changed = true;
        break;
      }
    }
  }

  const hasCurve = simplified.some((n) => n.handleIn || n.handleOut);
  if (simplified.length < (hasCurve ? 2 : 3)) return null;

  for (let idx = 0; idx < simplified.length; idx += 1) {
    const nd = simplified[idx];
    if (!Number.isFinite(nd.x) || !Number.isFinite(nd.y)) return null;
    if (nd.handleIn && (!Number.isFinite(nd.handleIn.x) || !Number.isFinite(nd.handleIn.y))) {
      nd.handleIn = null;
    }
    if (nd.handleOut && (!Number.isFinite(nd.handleOut.x) || !Number.isFinite(nd.handleOut.y))) {
      nd.handleOut = null;
    }
    nd.id = `${contourId}_n${idx}`;
    nd.nodeType = inferNodeType(nd);
  }

  const contour: EditableContour = {
    id: contourId,
    pathIndex,
    subpathIndex,
    closed: true,
    nodes: simplified,
  };

  const area = computePolygonSignedArea(sampleContourPolyline(contour, 0.25));
  return !Number.isFinite(area) || Math.abs(area) <= AREA_EPSILON ? null : contour;
}

function alignContoursWindingByStrictNesting(contours: EditableContour[]): {
  contours: EditableContour[];
  reversedCount: number;
} {
  if (contours.length === 0) return { contours: [], reversedCount: 0 };

  const entries = contours.map((c) => {
    const poly = sampleContourPolyline(c, 0.25);
    return {
      contour: c,
      poly,
      bounds: computePolygonBounds(poly),
      area: computePolygonSignedArea(poly),
    };
  });

  const depths = entries.map(() => 0);
  for (let i = 0; i < entries.length; i += 1) {
    const a = entries[i];
    if (!a.bounds || a.poly.length < 3 || Math.abs(a.area) <= AREA_EPSILON) continue;
    for (let j = 0; j < entries.length; j += 1) {
      if (i === j) continue;
      const b = entries[j];
      if (!b.bounds || b.poly.length < 3) continue;
      if (Math.abs(b.area) <= Math.abs(a.area) + AREA_EPSILON) continue;
      if (isPolygonStrictlyContained(a.poly, a.bounds, b.poly, b.bounds)) {
        depths[i] += 1;
      }
    }
  }

  let reversedCount = 0;
  const aligned = entries.map((e, idx) => {
    const expectedPositive = depths[idx] % 2 === 0;
    const shouldReverse =
      (expectedPositive && e.area < -AREA_EPSILON) ||
      (!expectedPositive && e.area > AREA_EPSILON);
    if (shouldReverse) {
      reversedCount += 1;
      return reverseEditableContour(e.contour);
    }
    return cloneNodeContour(e.contour);
  });

  return { contours: aligned, reversedCount };
}

function cloneNodeContour(c: EditableContour): EditableContour {
  return {
    ...c,
    nodes: c.nodes.map((n) => cloneNode(n)),
  };
}

function countGraphNodes(contours: EditableContour[]): number {
  return contours.reduce((acc, c) => acc + c.nodes.length, 0);
}

/**
 * Resolves all self-intersections (figure-8 / bowties, overlapping loops) and
 * pairwise contour overlaps via planar subdivision and non-zero winding union,
 * returning clean CCW outer contours and CW counter holes while preserving cubic Bézier curves.
 */
export function unionGlyphGraphContours(
  graph: EditableGlyphGraph,
  options?: { targetNodeIds?: string[] },
): UnionGraphResult {
  return booleanOpGlyphGraphContours(graph, { ...options, rule: 'union' });
}

/**
 * Applies a planar Bézier Boolean operation (`union`, `subtract`, `intersect`, or `exclude`)
 * across editable contours in `graph` (or the subset matching `targetNodeIds`), preserving
 * locked/hidden contours untouched and outputting CFF-valid CCW outer / CW hole contours.
 */
export function applyBooleanOpToGraph(
  graph: EditableGlyphGraph,
  operation: BooleanOperationKind,
  options?: { targetNodeIds?: string[] },
): BooleanGraphResult {
  return booleanOpGlyphGraphContours(graph, { ...options, rule: operation });
}

function booleanOpGlyphGraphContours(
  graph: EditableGlyphGraph,
  options?: {
    targetNodeIds?: string[];
    rule?: BooleanOperationKind | 'evenodd';
    groupRules?: Array<'nonzero' | 'evenodd'>;
  },
): UnionGraphResult {
  const rule = options?.rule ?? 'union';
  const operationLabel: BooleanOperationKind =
    rule === 'evenodd' ? 'exclude' : rule;
  const groupRules = options?.groupRules;
  const beforeContourCount = graph.contours.length;
  const beforeNodeCount = countGraphNodes(graph.contours);
  const targetIds = getTargetContourIds(graph, options?.targetNodeIds);

  const untouchedContours: EditableContour[] = [];
  const workingRaw: EditableContour[] = [];

  for (const contour of graph.contours) {
    const cloned = cloneNodeContour(contour);
    let hasNonFiniteAnchor = false;
    for (const nd of cloned.nodes) {
      if (!Number.isFinite(nd.x) || !Number.isFinite(nd.y)) {
        hasNonFiniteAnchor = true;
        break;
      }
      if (nd.handleIn && (!Number.isFinite(nd.handleIn.x) || !Number.isFinite(nd.handleIn.y))) {
        nd.handleIn = null;
      }
      if (nd.handleOut && (!Number.isFinite(nd.handleOut.x) || !Number.isFinite(nd.handleOut.y))) {
        nd.handleOut = null;
      }
    }
    if (hasNonFiniteAnchor) {
      continue;
    }
    const hasCurve = cloned.nodes.some((n) => Boolean(n.handleIn || n.handleOut));
    const minNodes = hasCurve ? 2 : 3;
    if (
      !targetIds.has(cloned.id) ||
      !isContourEditable(cloned) ||
      !cloned.closed ||
      cloned.nodes.length < minNodes
    ) {
      untouchedContours.push(cloned);
    } else {
      workingRaw.push(cloned);
    }
  }

  const requiresPair = rule === 'subtract' || rule === 'intersect';
  if (workingRaw.length === 0 || (requiresPair && workingRaw.length < 2)) {
    return {
      graph: cloneGraph(graph),
      changed: false,
      beforeContourCount,
      afterContourCount: beforeContourCount,
      beforeNodeCount,
      afterNodeCount: beforeNodeCount,
      intersectionCount: 0,
      operation: operationLabel,
    };
  }

  // Classify roles using strict geometric containment (never misclassifying partial overlaps as counters)
  const rawPolyEntries = workingRaw.map((c) => {
    const poly = sampleContourPolyline(c, 0.25);
    return {
      contour: c,
      poly,
      bounds: computePolygonBounds(poly),
      area: computePolygonSignedArea(poly),
      hasSelfIntersection: detectPolygonSelfIntersection(poly),
    };
  });

  // Drop degenerate zero-area non-self-intersecting slivers so they cannot poison planar subdivision
  const validIndices: number[] = [];
  for (let i = 0; i < rawPolyEntries.length; i += 1) {
    const e = rawPolyEntries[i];
    if (e.poly.length >= 3 && (Math.abs(e.area) > AREA_EPSILON || e.hasSelfIntersection)) {
      validIndices.push(i);
    }
  }
  const droppedDegenerateCount = workingRaw.length - validIndices.length;
  const polyEntries = validIndices.map((idx) => rawPolyEntries[idx]);
  const activeWorking = validIndices.map((idx) => workingRaw[idx]);
  workingRaw.length = 0;
  workingRaw.push(...activeWorking);

  if (workingRaw.length === 0 || (requiresPair && workingRaw.length < 2)) {
    if (droppedDegenerateCount > 0 && !requiresPair && untouchedContours.length > 0) {
      return {
        graph: {
          contours: untouchedContours,
          pathEntryCount: Math.max(graph.pathEntryCount, untouchedContours.length),
        },
        changed: true,
        beforeContourCount,
        afterContourCount: untouchedContours.length,
        beforeNodeCount,
        afterNodeCount: countGraphNodes(untouchedContours),
        intersectionCount: 0,
        operation: operationLabel,
      };
    }
    return {
      graph: cloneGraph(graph),
      changed: false,
      beforeContourCount,
      afterContourCount: beforeContourCount,
      beforeNodeCount,
      afterNodeCount: beforeNodeCount,
      intersectionCount: 0,
      operation: operationLabel,
    };
  }

  const depths = polyEntries.map(() => 0);
  for (let i = 0; i < polyEntries.length; i += 1) {
    const a = polyEntries[i];
    if (!a.bounds || a.poly.length < 3 || Math.abs(a.area) <= AREA_EPSILON) continue;
    for (let j = 0; j < polyEntries.length; j += 1) {
      if (i === j) continue;
      const b = polyEntries[j];
      if (!b.bounds || b.poly.length < 3 || Math.abs(b.area) <= Math.abs(a.area) + AREA_EPSILON) {
        continue;
      }
      if (isPolygonStrictlyContained(a.poly, a.bounds, b.poly, b.bounds)) {
        depths[i] += 1;
      }
    }
  }

  const roles: Array<'outer' | 'counter'> = depths.map((d) => (d % 2 === 1 ? 'counter' : 'outer'));

  // Detect whether any contour actually self-intersects or overlaps another contour
  let hasAnyOverlapOrSelf = polyEntries.some((e) => e.hasSelfIntersection);
  if (!hasAnyOverlapOrSelf) {
    for (let i = 0; i < polyEntries.length && !hasAnyOverlapOrSelf; i += 1) {
      const a = polyEntries[i];
      if (!a.bounds || a.poly.length < 3) continue;
      for (let j = i + 1; j < polyEntries.length; j += 1) {
        const b = polyEntries[j];
        if (!b.bounds || b.poly.length < 3) continue;
        if (
          a.bounds.maxX < b.bounds.minX - 0.5 ||
          b.bounds.maxX < a.bounds.minX - 0.5 ||
          a.bounds.maxY < b.bounds.minY - 0.5 ||
          b.bounds.maxY < a.bounds.minY - 0.5
        ) {
          continue;
        }
        const sameGroup = !groupRules || a.contour.pathIndex === b.contour.pathIndex;
        if (sameGroup) {
          if (isPolygonStrictlyContained(a.poly, a.bounds, b.poly, b.bounds)) continue;
          if (isPolygonStrictlyContained(b.poly, b.bounds, a.poly, a.bounds)) continue;
        } else {
          if (
            isPolygonStrictlyContained(a.poly, a.bounds, b.poly, b.bounds) ||
            isPolygonStrictlyContained(b.poly, b.bounds, a.poly, a.bounds)
          ) {
            hasAnyOverlapOrSelf = true;
            break;
          }
        }

        if (polygonsBoundariesCross(a.poly, b.poly)) {
          hasAnyOverlapOrSelf = true;
          break;
        }
        const checkSampleOverlap = (inner: Point2D[], outer: Point2D[]) => {
          for (let k = 0; k < inner.length; k += 1) {
            const p1 = inner[k];
            const p2 = inner[(k + 1) % inner.length];
            const mid = { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 };
            for (const pt of [p1, mid]) {
              if (!isPointOnPolygonBoundary(pt.x, pt.y, outer) && pointWindingNumber(pt.x, pt.y, outer) !== 0) {
                return true;
              }
            }
          }
          return false;
        };
        const checkCollinearTouch = (pA: Point2D[], pB: Point2D[]) => {
          for (let ia = 0; ia < pA.length; ia += 1) {
            const a1 = pA[ia];
            const a2 = pA[(ia + 1) % pA.length];
            const dxa = a2.x - a1.x;
            const dya = a2.y - a1.y;
            const la = Math.hypot(dxa, dya);
            if (la < 1e-4) continue;
            for (let ib = 0; ib < pB.length; ib += 1) {
              const b1 = pB[ib];
              const b2 = pB[(ib + 1) % pB.length];
              const dxb = b2.x - b1.x;
              const dyb = b2.y - b1.y;
              const lb = Math.hypot(dxb, dyb);
              if (lb < 1e-4) continue;
              if (Math.abs(dxa * dyb - dya * dxb) > 1e-4 * la * lb) continue;
              const perp = Math.abs((b1.x - a1.x) * dya - (b1.y - a1.y) * dxa) / la;
              if (perp > 1e-2) continue;
              const t1 = ((b1.x - a1.x) * dxa + (b1.y - a1.y) * dya) / (la * la);
              const t2 = ((b2.x - a1.x) * dxa + (b2.y - a1.y) * dya) / (la * la);
              const ovMin = Math.max(0, Math.min(t1, t2));
              const ovMax = Math.min(1, Math.max(t1, t2));
              if ((ovMax - ovMin) * la > 0.5) return true;
            }
          }
          return false;
        };
        if (
          checkSampleOverlap(a.poly, b.poly) ||
          checkSampleOverlap(b.poly, a.poly) ||
          checkCollinearTouch(a.poly, b.poly)
        ) {
          hasAnyOverlapOrSelf = true;
          break;
        }
      }
    }
  }

  // Fast non-destructive path: only for union/evenodd when nothing overlaps or self-intersects
  const canUseNonOverlapFastPath = rule === 'union' || rule === 'evenodd';
  if (canUseNonOverlapFastPath && !hasAnyOverlapOrSelf) {
    const { contours: aligned, reversedCount } = alignContoursWindingByStrictNesting(workingRaw);
    if (reversedCount === 0 && droppedDegenerateCount === 0) {
      return {
        graph: cloneGraph(graph),
        changed: false,
        beforeContourCount,
        afterContourCount: beforeContourCount,
        beforeNodeCount,
        afterNodeCount: beforeNodeCount,
        intersectionCount: 0,
        operation: operationLabel,
      };
    }
    const merged = [...untouchedContours, ...aligned];
    return {
      graph: {
        contours: merged,
        pathEntryCount: Math.max(graph.pathEntryCount, merged.length),
      },
      changed: true,
      beforeContourCount,
      afterContourCount: merged.length,
      beforeNodeCount,
      afterNodeCount: countGraphNodes(merged),
      intersectionCount: 0,
      operation: operationLabel,
    };
  }

  // Step 1: Adaptive curve flattening with exact Bézier provenance
  const origSpecs: OrigSegmentSpec[] = [];
  const flatSegs: FlatSubSeg[] = [];
  const contourPolysHighRes: Array<{ poly: Point2D[]; bounds: BoundingBox; role: 'outer' | 'counter' }> = [];

  for (let cIdx = 0; cIdx < workingRaw.length; cIdx += 1) {
    const contour = workingRaw[cIdx];
    const n = contour.nodes.length;
    const highResPoly: Point2D[] = [];

    for (let segIdx = 0; segIdx < n; segIdx += 1) {
      const a = contour.nodes[segIdx];
      const b = contour.nodes[(segIdx + 1) % n];
      const p0: Point2D = { x: a.x, y: a.y };
      const p3: Point2D = { x: b.x, y: b.y };
      const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
      const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);

      if (!hasOut && !hasIn) {
        if (dist(p0, p3) <= 1e-6) continue;
        const origSegId = origSpecs.length;
        origSpecs.push({ origSegId, contourIdx: cIdx, isCurve: false, p0, p1: p0, p2: p3, p3 });
        flatSegs.push({
          id: flatSegs.length,
          contourIdx: cIdx,
          a: p0,
          b: p3,
          origSegId,
          t0: 0,
          t1: 1,
          minX: Math.min(p0.x, p3.x),
          minY: Math.min(p0.y, p3.y),
          maxX: Math.max(p0.x, p3.x),
          maxY: Math.max(p0.y, p3.y),
        });
        if (highResPoly.length === 0 || dist(highResPoly[highResPoly.length - 1], p0) > 1e-6) {
          highResPoly.push(p0);
        }
      } else {
        const p1 = a.handleOut ? { ...a.handleOut } : { ...p0 };
        const p2 = b.handleIn ? { ...b.handleIn } : { ...p3 };
        const origSegId = origSpecs.length;
        origSpecs.push({ origSegId, contourIdx: cIdx, isCurve: true, p0, p1, p2, p3 });
        const pieces: Array<{ a: Point2D; b: Point2D; t0: number; t1: number }> = [];
        flattenCubicSubSegments(p0, p1, p2, p3, 0, 1, 0, pieces);
        for (const pc of pieces) {
          flatSegs.push({
            id: flatSegs.length,
            contourIdx: cIdx,
            a: pc.a,
            b: pc.b,
            origSegId,
            t0: pc.t0,
            t1: pc.t1,
            minX: Math.min(pc.a.x, pc.b.x),
            minY: Math.min(pc.a.y, pc.b.y),
            maxX: Math.max(pc.a.x, pc.b.x),
            maxY: Math.max(pc.a.y, pc.b.y),
          });
          if (highResPoly.length === 0 || dist(highResPoly[highResPoly.length - 1], pc.a) > 1e-6) {
            highResPoly.push(pc.a);
          }
        }
      }
    }

    if (highResPoly.length > 1 && dist(highResPoly[0], highResPoly[highResPoly.length - 1]) <= 1e-6) {
      highResPoly.pop();
    }
    const bnd = computePolygonBounds(highResPoly) ?? {
      minX: 0,
      minY: 0,
      maxX: 0,
      maxY: 0,
      width: 0,
      height: 0,
    };
    contourPolysHighRes.push({ poly: highResPoly, bounds: bnd, role: roles[cIdx] });
  }

  // Step 2: Pairwise segment intersection splitting (crossings, T-junctions & collinear overlaps)
  const segSplits: number[][] = flatSegs.map(() => []);
  const splitPointKeys = new Set<string>();

  const recordIntersectionCoord = (pt: Point2D) => {
    splitPointKeys.add(`${Math.round(pt.x * 10)}:${Math.round(pt.y * 10)}`);
  };

  for (let i = 0; i < flatSegs.length; i += 1) {
    const s1 = flatSegs[i];
    const dx1 = s1.b.x - s1.a.x;
    const dy1 = s1.b.y - s1.a.y;
    const len1 = Math.hypot(dx1, dy1);
    if (len1 < 1e-6) continue;

    for (let j = i + 1; j < flatSegs.length; j += 1) {
      const s2 = flatSegs[j];
      if (
        s1.maxX < s2.minX - 1e-2 ||
        s2.maxX < s1.minX - 1e-2 ||
        s1.maxY < s2.minY - 1e-2 ||
        s2.maxY < s1.minY - 1e-2
      ) {
        continue;
      }

      const dx2 = s2.b.x - s2.a.x;
      const dy2 = s2.b.y - s2.a.y;
      const len2 = Math.hypot(dx2, dy2);
      if (len2 < 1e-6) continue;

      const denom = dx1 * dy2 - dy1 * dx2;
      const parallelTol = 1e-7 * len1 * len2;

      if (Math.abs(denom) > parallelTol) {
        const qpx = s2.a.x - s1.a.x;
        const qpy = s2.a.y - s1.a.y;
        const t = (qpx * dy2 - qpy * dx2) / denom;
        const u = (qpx * dy1 - qpy * dx1) / denom;
        const endEps1 = Math.min(0.25, 1e-3 / len1);
        const endEps2 = Math.min(0.25, 1e-3 / len2);

        if (
          t >= -endEps1 &&
          t <= 1 + endEps1 &&
          u >= -endEps2 &&
          u <= 1 + endEps2
        ) {
          const tc = Math.max(0, Math.min(1, t));
          const uc = Math.max(0, Math.min(1, u));
          const px = s1.a.x + tc * dx1;
          const py = s1.a.y + tc * dy1;
          const qx = s2.a.x + uc * dx2;
          const qy = s2.a.y + uc * dy2;
          if (Math.hypot(px - qx, py - qy) <= 0.05) {
            const added1 = recordUniqueSplit(segSplits[i], tc, len1);
            const added2 = recordUniqueSplit(segSplits[j], uc, len2);
            if (added1 || added2) {
              recordIntersectionCoord({ x: px, y: py });
            }
          }
        }
      } else {
        // Collinear or overlapping parallel segments (aligned with WELD_TOLERANCE)
        const perpDist = Math.abs((s2.a.x - s1.a.x) * dy1 - (s2.a.y - s1.a.y) * dx1) / len1;
        if (perpDist <= WELD_TOLERANCE) {
          const tA = checkPointNearSegment(s2.a, s1.a, s1.b, len1, WELD_TOLERANCE);
          const tB = checkPointNearSegment(s2.b, s1.a, s1.b, len1, WELD_TOLERANCE);
          const uA = checkPointNearSegment(s1.a, s2.a, s2.b, len2, WELD_TOLERANCE);
          const uB = checkPointNearSegment(s1.b, s2.a, s2.b, len2, WELD_TOLERANCE);
          if (tA !== null && recordUniqueSplit(segSplits[i], tA, len1)) {
            recordIntersectionCoord(s2.a);
          }
          if (tB !== null && recordUniqueSplit(segSplits[i], tB, len1)) {
            recordIntersectionCoord(s2.b);
          }
          if (uA !== null && recordUniqueSplit(segSplits[j], uA, len2)) {
            recordIntersectionCoord(s1.a);
          }
          if (uB !== null && recordUniqueSplit(segSplits[j], uB, len2)) {
            recordIntersectionCoord(s1.b);
          }
        }
      }

      // Endpoint T-junction safety check (aligned with WELD_TOLERANCE)
      if (s1.contourIdx !== s2.contourIdx) {
        const t1 = checkPointNearSegment(s2.a, s1.a, s1.b, len1, WELD_TOLERANCE);
        if (t1 !== null && recordUniqueSplit(segSplits[i], t1, len1)) {
          recordIntersectionCoord(s2.a);
        }
        const t2 = checkPointNearSegment(s2.b, s1.a, s1.b, len1, WELD_TOLERANCE);
        if (t2 !== null && recordUniqueSplit(segSplits[i], t2, len1)) {
          recordIntersectionCoord(s2.b);
        }
        const u1 = checkPointNearSegment(s1.a, s2.a, s2.b, len2, WELD_TOLERANCE);
        if (u1 !== null && recordUniqueSplit(segSplits[j], u1, len2)) {
          recordIntersectionCoord(s1.a);
        }
        const u2 = checkPointNearSegment(s1.b, s2.a, s2.b, len2, WELD_TOLERANCE);
        if (u2 !== null && recordUniqueSplit(segSplits[j], u2, len2)) {
          recordIntersectionCoord(s1.b);
        }
      }
    }
  }

  // Step 3: Build elementary split edges & weld intersection vertices
  const welder = new VertexWelder();
  const elemCandidates: ElemSegment[] = [];

  for (let i = 0; i < flatSegs.length; i += 1) {
    const seg = flatSegs[i];
    const params = [0, ...segSplits[i].sort((a, b) => a - b), 1];
    for (let k = 0; k < params.length - 1; k += 1) {
      const u0 = params[k];
      const u1 = params[k + 1];
      if (u1 - u0 <= 1e-6) continue;
      const pA = {
        x: seg.a.x + (seg.b.x - seg.a.x) * u0,
        y: seg.a.y + (seg.b.y - seg.a.y) * u0,
      };
      const pB = {
        x: seg.a.x + (seg.b.x - seg.a.x) * u1,
        y: seg.a.y + (seg.b.y - seg.a.y) * u1,
      };
      const fromV = welder.addPoint(pA);
      const toV = welder.addPoint(pB);
      if (fromV === toV) continue;

      elemCandidates.push({
        fromV,
        toV,
        origSegId: seg.origSegId,
        t0: seg.t0 + (seg.t1 - seg.t0) * u0,
        t1: seg.t0 + (seg.t1 - seg.t0) * u1,
        contourIdx: seg.contourIdx,
      });
    }
  }

  // Deduplicate coinciding undirected segments
  const dedupedEdges: ElemSegment[] = [];
  const seenEdgeKeys = new Set<string>();
  for (const e of elemCandidates) {
    const key = e.fromV < e.toV ? `${e.fromV}:${e.toV}` : `${e.toV}:${e.fromV}`;
    if (seenEdgeKeys.has(key)) continue;
    seenEdgeKeys.add(key);
    dedupedEdges.push(e);
  }

  // Build logical shape operand groups for binary/multi-shape operations (subtract, intersect, exclude):
  // - With exactly 2 contours: contour 0 is Subject A, contour 1 is Cutter B (works for overlaps AND nested hole punches).
  // - With 3+ contours: attach strictly-contained opposite-winding counter holes to their immediate enclosing outer contour,
  //   so existing donut holes stay attached to their parent shape while top-drawn shapes act as independent operands.
  const operandGroups: Array<{ outerIdx: number; holeIndices: number[] }> = [];
  if (rule === 'subtract' || rule === 'intersect' || rule === 'exclude') {
    if (workingRaw.length === 2) {
      operandGroups.push({ outerIdx: 0, holeIndices: [] });
      operandGroups.push({ outerIdx: 1, holeIndices: [] });
    } else {
      const assignedAsHole = new Set<number>();
      const holesByParent = new Map<number, number[]>();
      for (let i = 0; i < polyEntries.length; i += 1) {
        const a = polyEntries[i];
        if (!a.bounds || a.poly.length < 3 || Math.abs(a.area) <= AREA_EPSILON) continue;
        // Look for smallest strictly enclosing parent with opposite winding
        let bestParent = -1;
        let bestParentAbsArea = Infinity;
        for (let j = 0; j < polyEntries.length; j += 1) {
          if (i === j) continue;
          const b = polyEntries[j];
          if (!b.bounds || b.poly.length < 3) continue;
          if (Math.abs(b.area) <= Math.abs(a.area) + AREA_EPSILON) continue;
          if (a.area * b.area >= 0) continue; // Same winding => distinct shape, not an existing counter hole
          if (
            Math.abs(b.area) < bestParentAbsArea &&
            isPolygonStrictlyContained(a.poly, a.bounds, b.poly, b.bounds)
          ) {
            bestParent = j;
            bestParentAbsArea = Math.abs(b.area);
          }
        }
        if (bestParent >= 0) {
          assignedAsHole.add(i);
          const list = holesByParent.get(bestParent) ?? [];
          list.push(i);
          holesByParent.set(bestParent, list);
        }
      }
      for (let i = 0; i < workingRaw.length; i += 1) {
        if (assignedAsHole.has(i)) continue;
        operandGroups.push({
          outerIdx: i,
          holeIndices: holesByParent.get(i) ?? [],
        });
      }
    }
  }

  const isPointInContour = (pt: Point2D, k: number): boolean => {
    const c = contourPolysHighRes[k];
    if (
      pt.x < c.bounds.minX - 0.1 ||
      pt.x > c.bounds.maxX + 0.1 ||
      pt.y < c.bounds.minY - 0.1 ||
      pt.y > c.bounds.maxY + 0.1
    ) {
      return false;
    }
    return pointWindingNumber(pt.x, pt.y, c.poly) !== 0;
  };

  const isPointInOperandGroup = (
    pt: Point2D,
    grp: { outerIdx: number; holeIndices: number[] },
  ): boolean => {
    if (!isPointInContour(pt, grp.outerIdx)) return false;
    for (const hIdx of grp.holeIndices) {
      if (isPointInContour(pt, hIdx)) return false;
    }
    return true;
  };

  // Step 4: Planar solid membership classification
  const isPointFilled = (pt: Point2D): boolean => {
    if (groupRules) {
      for (let gIdx = 0; gIdx < groupRules.length; gIdx += 1) {
        let wnSum = 0;
        for (let k = 0; k < contourPolysHighRes.length; k += 1) {
          if (workingRaw[k].pathIndex !== gIdx) continue;
          const c = contourPolysHighRes[k];
          if (
            pt.x < c.bounds.minX - 0.1 ||
            pt.x > c.bounds.maxX + 0.1 ||
            pt.y < c.bounds.minY - 0.1 ||
            pt.y > c.bounds.maxY + 0.1
          ) {
            continue;
          }
          wnSum += pointWindingNumber(pt.x, pt.y, c.poly);
        }
        const gRule = groupRules[gIdx] ?? 'nonzero';
        if (gRule === 'evenodd' ? (Math.abs(wnSum) & 1) === 1 : wnSum !== 0) {
          return true;
        }
      }
      return false;
    }

    if (rule === 'subtract') {
      if (operandGroups.length < 2) return false;
      if (!isPointInOperandGroup(pt, operandGroups[0])) return false;
      for (let g = 1; g < operandGroups.length; g += 1) {
        if (isPointInOperandGroup(pt, operandGroups[g])) return false;
      }
      return true;
    }

    if (rule === 'intersect') {
      if (operandGroups.length < 2) return false;
      for (let g = 0; g < operandGroups.length; g += 1) {
        if (!isPointInOperandGroup(pt, operandGroups[g])) return false;
      }
      return true;
    }

    if (rule === 'exclude') {
      if (operandGroups.length >= 2) {
        let hitCount = 0;
        for (let g = 0; g < operandGroups.length; g += 1) {
          if (isPointInOperandGroup(pt, operandGroups[g])) hitCount += 1;
        }
        return (hitCount & 1) === 1;
      }
      // Fall through to evenodd parity for single self-intersecting contour
      let paritySum = 0;
      for (let k = 0; k < contourPolysHighRes.length; k += 1) {
        const c = contourPolysHighRes[k];
        if (
          pt.x < c.bounds.minX - 0.1 ||
          pt.x > c.bounds.maxX + 0.1 ||
          pt.y < c.bounds.minY - 0.1 ||
          pt.y > c.bounds.maxY + 0.1
        ) {
          continue;
        }
        paritySum += Math.abs(pointWindingNumber(pt.x, pt.y, c.poly));
      }
      return (paritySum & 1) === 1;
    }

    if (rule === 'evenodd') {
      let paritySum = 0;
      for (let k = 0; k < contourPolysHighRes.length; k += 1) {
        const c = contourPolysHighRes[k];
        if (
          pt.x < c.bounds.minX - 0.1 ||
          pt.x > c.bounds.maxX + 0.1 ||
          pt.y < c.bounds.minY - 0.1 ||
          pt.y > c.bounds.maxY + 0.1
        ) {
          continue;
        }
        // windingNumber(pt, poly) === crossingNumber(pt, poly) (mod 2)
        paritySum += Math.abs(pointWindingNumber(pt.x, pt.y, c.poly));
      }
      return (paritySum & 1) === 1;
    }

    let score = 0;
    for (let k = 0; k < contourPolysHighRes.length; k += 1) {
      const c = contourPolysHighRes[k];
      if (
        pt.x < c.bounds.minX - 0.1 ||
        pt.x > c.bounds.maxX + 0.1 ||
        pt.y < c.bounds.minY - 0.1 ||
        pt.y > c.bounds.maxY + 0.1
      ) {
        continue;
      }
      if (pointWindingNumber(pt.x, pt.y, c.poly) !== 0) {
        score += c.role === 'counter' ? -1 : 1;
      }
    }
    return score > 0;
  };

  const boundaryEdges: DirectedBoundaryEdge[] = [];
  for (let i = 0; i < dedupedEdges.length; i += 1) {
    const e = dedupedEdges[i];
    const u = welder.vertices[e.fromV];
    const v = welder.vertices[e.toV];
    const dx = v.x - u.x;
    const dy = v.y - u.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;

    const midX = (u.x + v.x) * 0.5;
    const midY = (u.y + v.y) * 0.5;
    const nx = -dy / len;
    const ny = dx / len;
    const probeDist = findSafeNormalProbeDist(midX, midY, len, dedupedEdges, i, welder.vertices);

    const leftFilled = isPointFilled({ x: midX + nx * probeDist, y: midY + ny * probeDist });
    const rightFilled = isPointFilled({ x: midX - nx * probeDist, y: midY - ny * probeDist });

    if (leftFilled && !rightFilled) {
      boundaryEdges.push({
        id: boundaryEdges.length,
        fromV: e.fromV,
        toV: e.toV,
        origSegId: e.origSegId,
        t0: e.t0,
        t1: e.t1,
        reversed: false,
        used: false,
      });
    } else if (!leftFilled && rightFilled) {
      boundaryEdges.push({
        id: boundaryEdges.length,
        fromV: e.toV,
        toV: e.fromV,
        origSegId: e.origSegId,
        t0: e.t0,
        t1: e.t1,
        reversed: true,
        used: false,
      });
    }
  }

  // Step 5: Trace non-crossing simple boundary cycles & reconstruct Bézier curves
  const cycles = extractSimpleClosedCycles(boundaryEdges, welder.vertices);
  const stamp = Date.now().toString(36);
  let nextPathIdx = untouchedContours.reduce((m, c) => Math.max(m, c.pathIndex), -1) + 1;
  const reconstructed: EditableContour[] = [];

  for (let idx = 0; idx < cycles.length; idx += 1) {
    const cId = `${rule}_${stamp}_${idx}`;
    const contour = reconstructContourFromCycle(
      cycles[idx],
      welder.vertices,
      origSpecs,
      cId,
      nextPathIdx,
      0,
    );
    if (contour) {
      reconstructed.push(contour);
      nextPathIdx += 1;
    }
  }

  // Step 6: Align final contours via strict nesting depth (CCW outer / CW counter)
  const { contours: alignedResult } = alignContoursWindingByStrictNesting(reconstructed);
  if (alignedResult.length === 0) {
    // Fallback safeguard: preserve working contours rather than wiping artwork
    return {
      graph: cloneGraph(graph),
      changed: false,
      beforeContourCount,
      afterContourCount: beforeContourCount,
      beforeNodeCount,
      afterNodeCount: beforeNodeCount,
      intersectionCount: splitPointKeys.size,
      operation: operationLabel,
    };
  }

  const allWorkingNonExportable = workingRaw.every((c) => c.layerMeta?.exportable === false);
  const decoratedResult = allWorkingNonExportable
    ? alignedResult.map((c, idx) => ({
        ...c,
        layerMeta: {
          id: `layer_${rule}_${stamp}_${idx}`,
          name: `Contour ${untouchedContours.length + idx + 1}`,
          visible: true,
          locked: false,
          exportable: false,
        },
      }))
    : alignedResult;

  const finalContours = [...untouchedContours, ...decoratedResult];
  const afterContourCount = finalContours.length;
  const afterNodeCount = countGraphNodes(finalContours);

  return {
    graph: {
      contours: finalContours,
      pathEntryCount: Math.max(graph.pathEntryCount, nextPathIdx),
    },
    changed: true,
    beforeContourCount,
    afterContourCount,
    beforeNodeCount,
    afterNodeCount,
    intersectionCount: splitPointKeys.size,
    operation: operationLabel,
  };
}

function editableContourToSubpath(contour: EditableContour): ParsedSubpath {
  const nodes = contour.nodes;
  if (nodes.length === 0) {
    return { startX: 0, startY: 0, segments: [], closed: false };
  }
  const segCount = contour.closed ? nodes.length : nodes.length - 1;
  const segments: PathSegment[] = [];
  for (let i = 0; i < segCount; i += 1) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    const isClosing = contour.closed && i === nodes.length - 1;
    const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
    const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);

    if (!hasOut && !hasIn) {
      if (!isClosing) {
        segments.push({ type: 'L', x: round2(b.x), y: round2(b.y) });
      }
    } else {
      const cp1 = a.handleOut ?? { x: a.x, y: a.y };
      const cp2 = b.handleIn ?? { x: b.x, y: b.y };
      segments.push({
        type: 'C',
        x1: round2(cp1.x),
        y1: round2(cp1.y),
        x2: round2(cp2.x),
        y2: round2(cp2.y),
        x: round2(b.x),
        y: round2(b.y),
      });
    }
  }
  return {
    startX: round2(nodes[0].x),
    startY: round2(nodes[0].y),
    segments,
    closed: contour.closed,
  };
}

function runNormalizedPathBoolean(
  normalizedPathData: string[],
  rule: 'union' | 'evenodd',
  groupRules?: Array<'nonzero' | 'evenodd'>,
): UnionPathsResult {
  if (normalizedPathData.length === 0) {
    return {
      normalizedPathData: [],
      changed: false,
      beforeContourCount: 0,
      afterContourCount: 0,
      beforeNodeCount: 0,
      afterNodeCount: 0,
      intersectionCount: 0,
    };
  }

  const syntheticGlyph: GlyphDefinition = {
    id: '__boolean_tmp__',
    productionName: '__boolean_tmp__',
    category: 'arabic_letters',
    baseChar: '',
    referenceDisplay: '',
    unicode: null,
    baseUnicode: null,
    arabicName: '',
    transliteration: '',
    joiningType: 'non_joining',
    form: 'isolated',
    openTypeFeature: null,
    required: false,
    status: 'imported',
    asset: {
      id: '__boolean_asset__',
      originalFilename: 'boolean.svg',
      importedAt: '',
      rawSvg: '',
      normalizedPathData: [...normalizedPathData],
      fillRule: rule === 'evenodd' ? 'evenodd' : 'nonzero',
      viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
      boundsInFontUnits: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      warnings: [],
    },
    metrics: {
      advanceWidth: 600,
      leftSideBearing: 0,
      rightSideBearing: 0,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio: true,
    },
    anchors: [],
    guides: [],
    validationIssues: [],
    notes: '',
    updatedAt: '',
  };

  const graph = buildEditableGraphFromGlyph(syntheticGlyph);
  const res = booleanOpGlyphGraphContours(graph, { rule, groupRules });

  if (!res.changed) {
    const reportBefore = analyzeGlyphWinding(normalizedPathData);
    if (reportBefore.hasWindingIssues) {
      const fixed = autoFixGlyphWinding(normalizedPathData);
      const countNodes = res.beforeNodeCount;
      return {
        normalizedPathData: fixed.fixedPathData,
        changed: fixed.changedCount > 0,
        beforeContourCount: fixed.reportBefore.closedCount,
        afterContourCount: fixed.reportAfter.closedCount,
        beforeNodeCount: countNodes,
        afterNodeCount: countNodes,
        intersectionCount: 0,
      };
    }
    return {
      normalizedPathData: [...normalizedPathData],
      changed: false,
      beforeContourCount: res.beforeContourCount,
      afterContourCount: res.afterContourCount,
      beforeNodeCount: res.beforeNodeCount,
      afterNodeCount: res.afterNodeCount,
      intersectionCount: 0,
    };
  }

  // Group back by pathIndex if untouched paths stayed separate, otherwise serialize cleanly
  const grouped = new Map<number, ParsedSubpath[]>();
  for (const c of res.graph.contours) {
    const sp = editableContourToSubpath(c);
    if (sp.segments.length === 0) continue;
    const list = grouped.get(c.pathIndex) ?? [];
    list.push(sp);
    grouped.set(c.pathIndex, list);
  }
  const indices = [...grouped.keys()].sort((a, b) => a - b);
  const outPaths = indices
    .map((pIdx) => serializeSubpaths(grouped.get(pIdx)!).trim())
    .filter(Boolean);

  return {
    normalizedPathData: outPaths,
    changed: true,
    beforeContourCount: res.beforeContourCount,
    afterContourCount: res.afterContourCount,
    beforeNodeCount: res.beforeNodeCount,
    afterNodeCount: res.afterNodeCount,
    intersectionCount: res.intersectionCount,
  };
}

/**
 * Convenience wrapper performing planar Boolean Union / Remove Overlap directly on
 * normalized CFF `normalizedPathData: string[]` arrays without mutating open paths.
 */
export function unionNormalizedPaths(normalizedPathData: string[]): UnionPathsResult {
  return runNormalizedPathBoolean(normalizedPathData, 'union');
}

/**
 * Converts SVG paths authored with `fill-rule="evenodd"` into geometrically equivalent
 * OpenType `nonzero` contours (CCW outer solids, CW counter holes, with self-intersections
 * and parity holes split into clean simple cycles).
 */
export function convertEvenOddPathsToNonZero(normalizedPathData: string[]): UnionPathsResult {
  return runNormalizedPathBoolean(normalizedPathData, 'evenodd');
}

/**
 * Computes the planar union of two independent SVG paint layers (`pathGroupA` with `ruleA`
 * and `pathGroupB` with `ruleB`), preserving solid overlap when one shape encloses another.
 */
export function unionTwoNormalizedPathGroups(
  pathGroupA: string,
  pathGroupB: string,
  ruleA: 'nonzero' | 'evenodd' = 'nonzero',
  ruleB: 'nonzero' | 'evenodd' = 'nonzero',
): UnionPathsResult {
  return runNormalizedPathBoolean([pathGroupA, pathGroupB], 'union', [ruleA, ruleB]);
}
