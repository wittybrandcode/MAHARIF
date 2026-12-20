import type { EditableContour, Point2D } from '../../nodeToolEngine';
import type { BoundingBox } from '../../types';
import {
  HANDLE_EPSILON,
  cloneNode,
  dist,
  splitCubicAt,
} from '../vectorShapesAndPen';
import { FLATNESS_TOLERANCE, MAX_SUBDIV_DEPTH } from './booleanTypes';

export interface SampledContourEntry {
  contour: EditableContour;
  poly: Point2D[];
  bounds: BoundingBox | null;
  area: number;
  hasSelfIntersection: boolean;
}

export function cubicFlatnessError(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D): number {
  const c1x = p0.x + (p3.x - p0.x) / 3;
  const c1y = p0.y + (p3.y - p0.y) / 3;
  const c2x = p0.x + ((p3.x - p0.x) * 2) / 3;
  const c2y = p0.y + ((p3.y - p0.y) * 2) / 3;
  const d1 = Math.hypot(p1.x - c1x, p1.y - c1y);
  const d2 = Math.hypot(p2.x - c2x, p2.y - c2y);
  return 0.75 * Math.max(d1, d2);
}

export function flattenCubicSubSegments(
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

export function splitCubicAtRange(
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
  const seg1 =
    clamped1 >= 1 - 1e-5
      ? ([p0, p1, p2, p3] as [Point2D, Point2D, Point2D, Point2D])
      : splitCubicAt(p0, p1, p2, p3, clamped1).left;
  if (clamped0 <= 1e-5) {
    return seg1;
  }
  const rel0 = Math.max(0, Math.min(1, clamped0 / Math.max(1e-6, clamped1)));
  return splitCubicAt(seg1[0], seg1[1], seg1[2], seg1[3], rel0).right;
}

export function sampleContourPolyline(contour: EditableContour, tolerance = 0.25): Point2D[] {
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

export function computePolygonBounds(pts: Point2D[]): BoundingBox | null {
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

export function computePolygonSignedArea(pts: Point2D[]): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

export function cloneNodeContour(c: EditableContour): EditableContour {
  return {
    ...c,
    nodes: c.nodes.map((n) => cloneNode(n)),
  };
}

export function countGraphNodes(contours: EditableContour[]): number {
  return contours.reduce((acc, c) => acc + c.nodes.length, 0);
}
