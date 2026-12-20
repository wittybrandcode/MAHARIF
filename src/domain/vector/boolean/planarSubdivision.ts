import type { EditableContour, Point2D } from '../../nodeToolEngine';
import type { BoundingBox } from '../../types';
import { HANDLE_EPSILON, dist } from '../vectorShapesAndPen';
import {
  WELD_TOLERANCE,
  type ElemSegment,
  type FlatSubSeg,
  type OrigSegmentSpec,
} from './booleanTypes';
import {
  computePolygonBounds,
  flattenCubicSubSegments,
  pointToSegmentDistSq,
} from './polygonPredicates';

export interface HighResContourPoly {
  poly: Point2D[];
  bounds: BoundingBox;
  role: 'outer' | 'counter';
}

export class VertexWelder {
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

export function recordUniqueSplit(splits: number[], t: number, segLen: number): boolean {
  const edgeEps = Math.min(0.15, Math.max(1e-5, 1e-3 / Math.max(1e-3, segLen)));
  if (t <= edgeEps || t >= 1 - edgeEps) return false;
  for (const prev of splits) {
    if (Math.abs(prev - t) <= edgeEps) return false;
  }
  splits.push(t);
  return true;
}

export function checkPointNearSegment(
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

export function flattenContoursToSegments(
  workingRaw: EditableContour[],
  roles: Array<'outer' | 'counter'>,
): {
  origSpecs: OrigSegmentSpec[];
  flatSegs: FlatSubSeg[];
  contourPolysHighRes: HighResContourPoly[];
} {
  const origSpecs: OrigSegmentSpec[] = [];
  const flatSegs: FlatSubSeg[] = [];
  const contourPolysHighRes: HighResContourPoly[] = [];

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

  return { origSpecs, flatSegs, contourPolysHighRes };
}

export function computePairwiseSegmentSplits(flatSegs: FlatSubSeg[]): {
  segSplits: number[][];
  intersectionCount: number;
} {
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

  return { segSplits, intersectionCount: splitPointKeys.size };
}

export function buildDedupedElementaryEdges(
  flatSegs: FlatSubSeg[],
  segSplits: number[][],
): {
  vertices: Point2D[];
  dedupedEdges: ElemSegment[];
} {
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

  const dedupedEdges: ElemSegment[] = [];
  const seenEdgeKeys = new Set<string>();
  for (const e of elemCandidates) {
    const key = e.fromV < e.toV ? `${e.fromV}:${e.toV}` : `${e.toV}:${e.fromV}`;
    if (seenEdgeKeys.has(key)) continue;
    seenEdgeKeys.add(key);
    dedupedEdges.push(e);
  }

  return { vertices: welder.vertices, dedupedEdges };
}

export function findSafeNormalProbeDist(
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

    const dSq = pointToSegmentDistSq(midX, midY, u.x, u.y, v.x, v.y);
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
