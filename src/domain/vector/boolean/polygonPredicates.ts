import type { EditableContour, Point2D } from '../../nodeToolEngine';
import type { BoundingBox } from '../../types';
import { reverseEditableContour } from '../vectorShapesAndPen';
import { AREA_EPSILON } from './booleanTypes';
import {
  cloneNodeContour,
  computePolygonBounds,
  computePolygonSignedArea,
  countGraphNodes,
  cubicFlatnessError,
  flattenCubicSubSegments,
  sampleContourPolyline,
  splitCubicAtRange,
  type SampledContourEntry,
} from './polygonSampling';

export {
  cloneNodeContour,
  computePolygonBounds,
  computePolygonSignedArea,
  countGraphNodes,
  cubicFlatnessError,
  flattenCubicSubSegments,
  sampleContourPolyline,
  splitCubicAtRange,
  type SampledContourEntry,
};

export function pointWindingNumber(px: number, py: number, polygon: Point2D[]): number {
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

export function pointToSegmentDistSq(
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

export function isPointOnPolygonBoundary(
  px: number,
  py: number,
  polygon: Point2D[],
  tolSq = 0.01,
): boolean {
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    if (pointToSegmentDistSq(px, py, a.x, a.y, b.x, b.y) <= tolSq) {
      return true;
    }
  }
  return false;
}

export function segmentsProperlyIntersect(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D,
  eps = 1e-5,
): boolean {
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

export function polygonsBoundariesCross(polyA: Point2D[], polyB: Point2D[]): boolean {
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

export function isPolygonStrictlyContained(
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

export function detectPolygonSelfIntersection(pts: Point2D[]): boolean {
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

export function hasAnyContourOverlapOrSelfIntersection(
  polyEntries: SampledContourEntry[],
  groupRules?: Array<'nonzero' | 'evenodd'>,
): boolean {
  if (polyEntries.some((e) => e.hasSelfIntersection)) {
    return true;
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

  for (let i = 0; i < polyEntries.length; i += 1) {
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
      } else if (
        isPolygonStrictlyContained(a.poly, a.bounds, b.poly, b.bounds) ||
        isPolygonStrictlyContained(b.poly, b.bounds, a.poly, a.bounds)
      ) {
        return true;
      }

      if (
        polygonsBoundariesCross(a.poly, b.poly) ||
        checkSampleOverlap(a.poly, b.poly) ||
        checkSampleOverlap(b.poly, a.poly) ||
        checkCollinearTouch(a.poly, b.poly)
      ) {
        return true;
      }
    }
  }
  return false;
}

export function alignContoursWindingByStrictNesting(contours: EditableContour[]): {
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
