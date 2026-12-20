import type { Point2D } from '../../nodeToolEngine';
import type { LiveSpineStroke, SpineCapStyle, SpineWidthMode } from '../../types';
import {
  buildParametricTerminalPoints,
} from '../spineTerminals';
import { computeNibSupportVector } from '../vectorCalligraphy';
import { dist, round2 } from '../vectorShapesAndPen';
import {
  clampSpineNumber as clamp,
  type EvaluatedSpineProfile,
} from './liveSpineSampling';

export const LOCKED_CORNER_ARC_STEPS = 8;
export const LOCKED_CAP_ARC_STEPS = 12;

export function dedupeRingPoints(pts: Point2D[], minSpacing = 0.6): Point2D[] {
  const out: Point2D[] = [];
  for (const p of pts) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const prev = out[out.length - 1];
    if (!prev || dist(prev, p) >= minSpacing) {
      out.push({ x: round2(p.x), y: round2(p.y) });
    }
  }
  while (out.length > 2 && dist(out[0], out[out.length - 1]) < minSpacing) {
    out.pop();
  }
  return out;
}

export function polygonSignedArea(pts: readonly Point2D[]): number {
  if (pts.length < 3) return 0;
  let s = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s * 0.5;
}

function segmentsIntersectProper(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const cross = (o: Point2D, p: Point2D, q: Point2D) =>
    (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return (
    ((d1 > 1e-4 && d2 < -1e-4) || (d1 < -1e-4 && d2 > 1e-4)) &&
    ((d3 > 1e-4 && d4 < -1e-4) || (d3 < -1e-4 && d4 > 1e-4))
  );
}

export function ringHasSelfIntersection(pts: readonly Point2D[]): boolean {
  const n = pts.length;
  if (n < 4) return false;
  const minX = new Float64Array(n);
  const maxX = new Float64Array(n);
  const minY = new Float64Array(n);
  const maxY = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    minX[i] = a.x < b.x ? a.x : b.x;
    maxX[i] = a.x > b.x ? a.x : b.x;
    minY[i] = a.y < b.y ? a.y : b.y;
    maxY[i] = a.y > b.y ? a.y : b.y;
  }
  for (let i = 0; i < n; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const aMinX = minX[i];
    const aMaxX = maxX[i];
    const aMinY = minY[i];
    const aMaxY = maxY[i];
    for (let j = i + 2; j < n; j += 1) {
      if (i === 0 && j === n - 1) continue;
      if (aMaxX < minX[j] || maxX[j] < aMinX || aMaxY < minY[j] || maxY[j] < aMinY) {
        continue;
      }
      if (segmentsIntersectProper(a, b, pts[j], pts[(j + 1) % n])) {
        return true;
      }
    }
  }
  return false;
}

export function computeAdaptiveArcSteps(
  absDeltaRad: number,
  radius: number,
  fastPreview = false,
): number {
  const safeAngle = Math.max(0.01, Math.abs(absDeltaRad));
  const safeR = Math.max(1, radius);
  const maxSagitta = fastPreview ? 0.65 : 0.16;
  const maxStepAngle = fastPreview ? 0.18 : 0.11;
  const cosArg = clamp(1 - maxSagitta / safeR, -1, 1);
  const angleBySagitta = cosArg < 0.999999 ? 2 * Math.acos(cosArg) : maxStepAngle;
  const stepAngle = Math.min(maxStepAngle, Math.max(0.03, angleBySagitta));
  const minSteps = safeAngle > 0.35 ? (fastPreview ? 6 : 8) : 2;
  const maxSteps = fastPreview ? 28 : 56;
  return clamp(Math.ceil(safeAngle / stepAngle), minSteps, maxSteps);
}

export function samplePerpArc(
  center: Point2D,
  fromDir: Point2D,
  toDir: Point2D,
  radius: number,
  ccw: boolean,
  steps?: number,
  fastPreview = false,
  topologyLock = false,
): Point2D[] {
  if (radius < (topologyLock ? 1e-4 : 0.75)) return [];
  const a0 = Math.atan2(fromDir.y, fromDir.x);
  const a1 = Math.atan2(toDir.y, toDir.x);
  let delta = a1 - a0;
  if (ccw) {
    while (delta <= 1e-6) delta += Math.PI * 2;
    if (delta > Math.PI * 2 - 1e-4) delta = Math.PI;
  } else {
    while (delta >= -1e-6) delta -= Math.PI * 2;
    if (delta < -Math.PI * 2 + 1e-4) delta = -Math.PI;
  }
  const resolvedSteps =
    steps ?? computeAdaptiveArcSteps(Math.abs(delta), radius, fastPreview);
  const pts: Point2D[] = [];
  for (let i = 1; i < resolvedSteps; i += 1) {
    const theta = a0 + (delta * i) / resolvedSteps;
    pts.push({
      x: center.x + Math.cos(theta) * radius,
      y: center.y + Math.sin(theta) * radius,
    });
  }
  return pts;
}

export function sampleEllipticalArc(
  center: Point2D,
  fromDir: Point2D,
  toDir: Point2D,
  ccw: boolean,
  width: number,
  angleDeg: number,
  contrast: number,
  steps?: number,
  fastPreview = false,
): Point2D[] {
  const a0 = Math.atan2(fromDir.y, fromDir.x);
  const a1 = Math.atan2(toDir.y, toDir.x);
  let delta = a1 - a0;
  if (ccw) {
    while (delta <= 1e-6) delta += Math.PI * 2;
    if (delta > Math.PI * 2 - 1e-4) delta = Math.PI;
  } else {
    while (delta >= -1e-6) delta -= Math.PI * 2;
    if (delta < -Math.PI * 2 + 1e-4) delta = -Math.PI;
  }
  const safeW = Math.max(6, width);
  const widthScale = width < 6 ? Math.max(0.5, width) / 6 : 1;
  const resolvedSteps =
    steps ?? computeAdaptiveArcSteps(Math.abs(delta), Math.max(1, width * 0.5), fastPreview);
  const pts: Point2D[] = [];
  for (let i = 1; i < resolvedSteps; i += 1) {
    const theta = a0 + (delta * i) / resolvedSteps;
    const off = computeNibSupportVector(
      { x: Math.cos(theta), y: Math.sin(theta) },
      { width: safeW, angleDeg, contrast },
    );
    pts.push({ x: center.x + off.x * widthScale, y: center.y + off.y * widthScale });
  }
  return pts;
}

export function computeOffsetPoint(
  center: Point2D,
  dir: Point2D,
  halfWidth: number,
  mode: SpineWidthMode,
  angleDeg: number,
  contrast: number,
): Point2D {
  if (mode === 'calligraphic') {
    const off = computeNibSupportVector(dir, {
      width: Math.max(6, halfWidth * 2),
      angleDeg,
      contrast,
    });
    const scale = halfWidth < 3 ? halfWidth / 3 : 1;
    return {
      x: center.x + off.x * scale,
      y: center.y + off.y * scale,
    };
  }
  return {
    x: center.x + dir.x * halfWidth,
    y: center.y + dir.y * halfWidth,
  };
}

export function buildCapPoints(params: {
  style: SpineCapStyle;
  config?: LiveSpineStroke['startCapConfig'];
  center: Point2D;
  outwardTangent: Point2D;
  fromPt: Point2D;
  toPt: Point2D;
  fromNormal: Point2D;
  toNormal: Point2D;
  profile: EvaluatedSpineProfile;
  mode: SpineWidthMode;
  fastPreview?: boolean;
  topologyLock?: boolean;
}): Point2D[] {
  const locked = Boolean(params.topologyLock);
  return buildParametricTerminalPoints({
    ...params,
    topologyLock: locked,
    sampleCalligraphicArc: (
      center,
      startNormal,
      endNormal,
      ccw,
      totalWidth,
      angleDeg,
      contrast,
      fastPreview,
    ) =>
      sampleEllipticalArc(
        center,
        startNormal,
        endNormal,
        ccw,
        totalWidth,
        angleDeg,
        contrast,
        locked ? LOCKED_CAP_ARC_STEPS : undefined,
        fastPreview,
      ),
  });
}
