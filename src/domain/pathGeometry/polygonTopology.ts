import type { BoundingBox } from '../types';
import {
  AREA_EPSILON,
  CURVE_STEPS,
  type ParsedSubpath,
  type WindingDirection,
} from './subpathCodec';

export type Pt2 = { x: number; y: number };

export function flattenSubpathToPolygon(subpath: ParsedSubpath): Pt2[] {
  const pts: Pt2[] = [{ x: subpath.startX, y: subpath.startY }];
  let curX = subpath.startX;
  let curY = subpath.startY;

  for (const seg of subpath.segments) {
    if (seg.type === 'L') {
      pts.push({ x: seg.x, y: seg.y });
      curX = seg.x;
      curY = seg.y;
    } else if (seg.type === 'Q') {
      for (let step = 1; step <= CURVE_STEPS; step += 1) {
        const t = step / CURVE_STEPS;
        const mt = 1 - t;
        pts.push({
          x: mt * mt * curX + 2 * mt * t * seg.cx + t * t * seg.x,
          y: mt * mt * curY + 2 * mt * t * seg.cy + t * t * seg.y,
        });
      }
      curX = seg.x;
      curY = seg.y;
    } else {
      for (let step = 1; step <= CURVE_STEPS; step += 1) {
        const t = step / CURVE_STEPS;
        const mt = 1 - t;
        pts.push({
          x:
            mt * mt * mt * curX +
            3 * mt * mt * t * seg.x1 +
            3 * mt * t * t * seg.x2 +
            t * t * t * seg.x,
          y:
            mt * mt * mt * curY +
            3 * mt * mt * t * seg.y1 +
            3 * mt * t * t * seg.y2 +
            t * t * t * seg.y,
        });
      }
      curX = seg.x;
      curY = seg.y;
    }
  }

  return pts;
}

/**
 * Computes the signed area of a subpath in Y-up font coordinates.
 * Positive (> 0) = Counter-Clockwise (CCW, standard OpenType/CFF outer contour).
 * Negative (< 0) = Clockwise (CW, standard OpenType/CFF inner counter/hole).
 */
export function computeSubpathSignedArea(subpath: ParsedSubpath): number {
  const pts = flattenSubpathToPolygon(subpath);
  if (pts.length < 3) return 0;

  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function classifyWindingDirection(signedArea: number): WindingDirection {
  if (Math.abs(signedArea) <= AREA_EPSILON) return 'degenerate';
  return signedArea > 0 ? 'CCW' : 'CW';
}

export function computePolygonBounds(pts: Pt2[]): BoundingBox | null {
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

export function pointInPolygon(px: number, py: number, polygon: Pt2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersects =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function dedupePolygonPoints(pts: Pt2[], eps = 1e-4): Pt2[] {
  const out: Pt2[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > eps) {
      out.push(p);
    }
  }
  if (out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= eps) {
      out.pop();
    }
  }
  return out;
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
    const ux = px - ax;
    const uy = py - ay;
    return ux * ux + uy * uy;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  const ex = px - projX;
  const ey = py - projY;
  return ex * ex + ey * ey;
}

export function isPointOnPolygonBoundary(px: number, py: number, polygon: Pt2[], tolSq = 0.01): boolean {
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    if (pointToSegmentDistSq(px, py, a.x, a.y, b.x, b.y) <= tolSq) {
      return true;
    }
  }
  return false;
}

export function boundsOverlap(a: BoundingBox, b: BoundingBox, pad = 0.5): boolean {
  return (
    a.minX <= b.maxX + pad &&
    a.maxX >= b.minX - pad &&
    a.minY <= b.maxY + pad &&
    a.maxY >= b.minY - pad
  );
}

function segmentsProperlyIntersect(a1: Pt2, a2: Pt2, b1: Pt2, b2: Pt2, eps = 1e-5): boolean {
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

export function polygonsBoundariesCross(polyA: Pt2[], polyB: Pt2[]): boolean {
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
      if (segmentsProperlyIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }
  return false;
}

export function collectSamplePoints(pts: Pt2[]): Pt2[] {
  const samples: Pt2[] = [];
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    samples.push(a);
    samples.push({ x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 });
  }
  return samples;
}

export function isPolygonStrictlyContained(
  innerPts: Pt2[],
  innerBounds: BoundingBox,
  outerPts: Pt2[],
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

  if (polygonsBoundariesCross(innerPts, outerPts)) {
    return false;
  }

  const samples = collectSamplePoints(innerPts);
  let strictlyInsideCount = 0;
  for (const pt of samples) {
    if (isPointOnPolygonBoundary(pt.x, pt.y, outerPts)) {
      continue;
    }
    if (pointInPolygon(pt.x, pt.y, outerPts)) {
      strictlyInsideCount += 1;
    } else {
      return false;
    }
  }

  return strictlyInsideCount > 0;
}

export function findInteriorPoint(poly: Pt2[], bounds: BoundingBox): Pt2 | null {
  const cx = (bounds.minX + bounds.maxX) * 0.5;
  const cy = (bounds.minY + bounds.maxY) * 0.5;
  if (!isPointOnPolygonBoundary(cx, cy, poly) && pointInPolygon(cx, cy, poly)) {
    return { x: cx, y: cy };
  }
  const scanY = cy;
  const xs: number[] = [];
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if ((a.y > scanY) !== (b.y > scanY)) {
      const ix = a.x + ((scanY - a.y) * (b.x - a.x)) / (b.y - a.y);
      xs.push(ix);
    }
  }
  xs.sort((u, v) => u - v);
  if (xs.length >= 2) {
    const mid = { x: (xs[0] + xs[1]) * 0.5, y: scanY };
    if (pointInPolygon(mid.x, mid.y, poly)) return mid;
  }
  return null;
}

export function detectPolygonSelfIntersection(pts: Pt2[]): boolean {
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
      if (segmentsProperlyIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }
  return false;
}
