import type { Point2D } from '../../nodeToolEngine';
import type { LiveSpineStroke, SpineWidthStop } from '../../types';
import { computeNibSupportVector } from '../vectorCalligraphy';
import {
  HANDLE_EPSILON,
  dist,
  evalCubic,
  round2,
  splitCubicAt,
} from '../vectorShapesAndPen';

export interface SampledSpinePoint {
  x: number;
  y: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
  segIndex: number;
  segT: number;
  arcLength: number;
  /** Normalized arc-length position in [0, 1]. */
  u: number;
  isCorner?: boolean;
  tangentIn?: Point2D;
  tangentOut?: Point2D;
}

export interface EvaluatedSpineProfile {
  widthLeft: number;
  widthRight: number;
  totalWidth: number;
  angleDeg: number;
  contrast: number;
}

export interface SpineProjectionResult {
  u: number;
  point: Point2D;
  tangent: Point2D;
  normal: Point2D;
  distance: number;
  segIndex: number;
  arcLength: number;
}

export interface SpineWidthHandleGeometry {
  stop: SpineWidthStop;
  center: Point2D;
  tangent: Point2D;
  normal: Point2D;
  leftPoint: Point2D;
  rightPoint: Point2D;
  angleDeg: number;
  contrast: number;
}

export interface PreparedProfileTables {
  xs: number[];
  leftYs: number[];
  rightYs: number[];
  angleYs: number[];
  contrastYs: number[];
  closed: boolean;
  defaultHalfWidth: number;
  defaultAngleDeg: number;
  defaultContrast: number;
}

export function clampSpineNumber(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export function normalizeSpineAngle180(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return ((deg % 180) + 180) % 180;
}

export function normalizeSpineVec(v: Point2D): Point2D | null {
  const l = Math.hypot(v.x, v.y);
  if (l <= 1e-7) return null;
  return { x: v.x / l, y: v.y / l };
}

/**
 * Normalizes and sorts `widthStops` strictly within [0, 1] with finite bounds.
 */
export function normalizeWidthStops(
  stops: readonly SpineWidthStop[],
): SpineWidthStop[] {
  const cleaned = stops.map((s, idx) => ({
    id: s.id || `wstop_${idx}`,
    position: round2(clampSpineNumber(s.position, 0, 1) * 100) / 100, // keep 4 decimal precision
    widthLeft: round2(clampSpineNumber(s.widthLeft, 0.5, 500)),
    widthRight: round2(clampSpineNumber(s.widthRight, 0.5, 500)),
    angleDeg: s.angleDeg !== undefined ? round2(normalizeSpineAngle180(s.angleDeg)) : undefined,
    contrast: s.contrast !== undefined ? round2(clampSpineNumber(s.contrast, 0.05, 1.0)) : undefined,
  }));
  cleaned.sort((a, b) => a.position - b.position);
  // Deduplicate coinciding positions (< 0.002 apart) keeping the later edited entry
  const out: SpineWidthStop[] = [];
  for (const s of cleaned) {
    const prev = out[out.length - 1];
    if (prev && Math.abs(prev.position - s.position) < 0.002) {
      out[out.length - 1] = s;
    } else {
      out.push(s);
    }
  }
  return out;
}

function evalCubicDeriv(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
  const mt = 1 - t;
  return {
    x:
      3 * mt * mt * (p1.x - p0.x) +
      6 * mt * t * (p2.x - p1.x) +
      3 * t * t * (p3.x - p2.x),
    y:
      3 * mt * mt * (p1.y - p0.y) +
      6 * mt * t * (p2.y - p1.y) +
      3 * t * t * (p3.y - p2.y),
  };
}

function sampleSegmentTangent(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  t: number,
  fallback: Point2D,
): Point2D {
  const d = normalizeSpineVec(evalCubicDeriv(p0, p1, p2, p3, t));
  if (d) return d;
  const eps = t < 0.5 ? Math.min(1, t + 0.02) : Math.max(0, t - 0.02);
  const d2 = normalizeSpineVec(evalCubicDeriv(p0, p1, p2, p3, eps));
  if (d2) return d2;
  return normalizeSpineVec({ x: p3.x - p0.x, y: p3.y - p0.y }) ?? fallback;
}

function cubicFlatnessError(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D): number {
  const c1x = p0.x + (p3.x - p0.x) / 3;
  const c1y = p0.y + (p3.y - p0.y) / 3;
  const c2x = p0.x + ((p3.x - p0.x) * 2) / 3;
  const c2y = p0.y + ((p3.y - p0.y) * 2) / 3;
  return 0.75 * Math.max(Math.hypot(p1.x - c1x, p1.y - c1y), Math.hypot(p2.x - c2x, p2.y - c2y));
}

interface AdaptiveCubicLimits {
  maxFlatness: number;
  maxSegmentLen: number;
  maxTurnRad: number;
  maxOffsetSagitta: number;
  maxOuterChord: number;
  maxHalfWidth: number;
  maxDepth: number;
}

export function angleBetweenUnitVecs(a: Point2D, b: Point2D): number {
  return Math.acos(clampSpineNumber(a.x * b.x + a.y * b.y, -1, 1));
}

function collectAdaptiveCubicParams(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  t0: number,
  t1: number,
  depth: number,
  limits: AdaptiveCubicLimits,
  fallback: Point2D,
  outParams: number[],
): void {
  const chord = dist(p0, p3);
  const err = cubicFlatnessError(p0, p1, p2, p3);
  const tStart = sampleSegmentTangent(p0, p1, p2, p3, 0, fallback);
  const tMid = sampleSegmentTangent(p0, p1, p2, p3, 0.5, tStart);
  const tEnd = sampleSegmentTangent(p0, p1, p2, p3, 1, tMid);
  const totalTurn = Math.max(
    angleBetweenUnitVecs(tStart, tEnd),
    angleBetweenUnitVecs(tStart, tMid) + angleBetweenUnitVecs(tMid, tEnd),
  );
  const outerOffsetSagitta =
    limits.maxHalfWidth * (1 - Math.cos(Math.min(Math.PI, totalTurn) * 0.5));
  const outerArcChord = limits.maxHalfWidth * totalTurn;

  const isDegenerate = chord < 0.05 && totalTurn < 0.02;
  const meetsCriteria =
    err <= limits.maxFlatness &&
    chord <= limits.maxSegmentLen &&
    totalTurn <= limits.maxTurnRad &&
    outerOffsetSagitta <= limits.maxOffsetSagitta &&
    outerArcChord <= limits.maxOuterChord;

  if (depth >= limits.maxDepth || isDegenerate || meetsCriteria) {
    outParams.push(t1);
    return;
  }
  const { left, right } = splitCubicAt(p0, p1, p2, p3, 0.5);
  const tMidParam = (t0 + t1) * 0.5;
  collectAdaptiveCubicParams(
    left[0],
    left[1],
    left[2],
    left[3],
    t0,
    tMidParam,
    depth + 1,
    limits,
    tStart,
    outParams,
  );
  collectAdaptiveCubicParams(
    right[0],
    right[1],
    right[2],
    right[3],
    tMidParam,
    t1,
    depth + 1,
    limits,
    tMid,
    outParams,
  );
}

export function computeSpineMaxHalfWidth(
  spine: Partial<Pick<LiveSpineStroke, 'baseWidth' | 'widthStops'>>,
): number {
  let maxHalf = Math.max(4, (spine.baseWidth ?? 72) * 0.5);
  if (spine.widthStops && spine.widthStops.length > 0) {
    for (const s of spine.widthStops) {
      if (s.widthLeft > maxHalf) maxHalf = s.widthLeft;
      if (s.widthRight > maxHalf) maxHalf = s.widthRight;
    }
  }
  return maxHalf;
}

/**
 * Curvature-adaptive arc-length sampling of a `LiveSpineStroke`.
 * Produces exact unit tangents, unit left normals, corner markers, and normalized `u ∈ [0, 1]`.
 */
export function sampleLiveSpine(
  spine: Pick<LiveSpineStroke, 'nodes' | 'closed'> &
    Partial<Pick<LiveSpineStroke, 'baseWidth' | 'widthStops'>>,
  options?: {
    maxFlatness?: number;
    maxSegmentLen?: number;
    maxTurnRad?: number;
    maxOffsetSagitta?: number;
    maxOuterChord?: number;
    maxHalfWidth?: number;
    maxDepth?: number;
  },
): SampledSpinePoint[] {
  const nodes = spine.nodes
    .filter((n) => Number.isFinite(n.x) && Number.isFinite(n.y))
    .map((n) => ({
      ...n,
      handleIn:
        n.handleIn && Number.isFinite(n.handleIn.x) && Number.isFinite(n.handleIn.y)
          ? n.handleIn
          : null,
      handleOut:
        n.handleOut && Number.isFinite(n.handleOut.x) && Number.isFinite(n.handleOut.y)
          ? n.handleOut
          : null,
    }));
  if (nodes.length < 2) return [];

  const maxFlatness = options?.maxFlatness ?? 0.35;
  const maxSegmentLen = options?.maxSegmentLen ?? 20;
  const maxHalfWidth = options?.maxHalfWidth ?? computeSpineMaxHalfWidth(spine);
  const cubicLimits: AdaptiveCubicLimits = {
    maxFlatness,
    maxSegmentLen,
    maxTurnRad: options?.maxTurnRad ?? 0.085,
    maxOffsetSagitta: options?.maxOffsetSagitta ?? 0.2,
    maxOuterChord: options?.maxOuterChord ?? 14,
    maxHalfWidth,
    maxDepth: options?.maxDepth ?? 9,
  };
  const segCount = spine.closed ? nodes.length : nodes.length - 1;
  const rawSamples: Array<{
    x: number;
    y: number;
    tx: number;
    ty: number;
    segIndex: number;
    segT: number;
    isCorner?: boolean;
    tangentIn?: Point2D;
    tangentOut?: Point2D;
  }> = [];

  for (let s = 0; s < segCount; s += 1) {
    const a = nodes[s];
    const b = nodes[(s + 1) % nodes.length];
    const p0: Point2D = { x: a.x, y: a.y };
    const p3: Point2D = { x: b.x, y: b.y };
    const chordLen = dist(p0, p3);
    const hasOut = Boolean(a.handleOut && dist(p0, a.handleOut) > HANDLE_EPSILON);
    const hasIn = Boolean(b.handleIn && dist(p3, b.handleIn) > HANDLE_EPSILON);
    const isCurve = hasOut || hasIn;

    if (!isCurve && chordLen < 0.25) continue;

    const p1 = hasOut ? a.handleOut! : p0;
    const p2 = hasIn ? b.handleIn! : p3;
    const fallback = normalizeSpineVec({ x: p3.x - p0.x, y: p3.y - p0.y }) ?? { x: 1, y: 0 };
    const startTangent = isCurve ? sampleSegmentTangent(p0, p1, p2, p3, 0, fallback) : fallback;

    if (rawSamples.length === 0) {
      rawSamples.push({
        x: p0.x,
        y: p0.y,
        tx: startTangent.x,
        ty: startTangent.y,
        segIndex: s,
        segT: 0,
      });
    } else {
      const prev = rawSamples[rawSamples.length - 1];
      const dot = prev.tx * startTangent.x + prev.ty * startTangent.y;
      if (dot < 0.97) {
        prev.isCorner = true;
        prev.tangentIn = { x: prev.tx, y: prev.ty };
        prev.tangentOut = startTangent;
      }
    }

    if (isCurve) {
      const ts: number[] = [];
      collectAdaptiveCubicParams(p0, p1, p2, p3, 0, 1, 0, cubicLimits, fallback, ts);
      const params =
        ts.length < 6
          ? Array.from({ length: 8 }, (_, idx) => (idx + 1) / 8)
          : ts;
      for (const t of params) {
        const pt = evalCubic(p0, p1, p2, p3, t);
        const tan = sampleSegmentTangent(p0, p1, p2, p3, t, fallback);
        rawSamples.push({
          x: pt.x,
          y: pt.y,
          tx: tan.x,
          ty: tan.y,
          segIndex: s,
          segT: t,
        });
      }
    } else {
      const steps = Math.max(4, Math.min(32, Math.ceil(chordLen / maxSegmentLen)));
      for (let k = 1; k <= steps; k += 1) {
        const t = k / steps;
        rawSamples.push({
          x: p0.x + (p3.x - p0.x) * t,
          y: p0.y + (p3.y - p0.y) * t,
          tx: fallback.x,
          ty: fallback.y,
          segIndex: s,
          segT: t,
        });
      }
    }
  }

  if (rawSamples.length < 2) return [];

  if (spine.closed && rawSamples.length >= 3) {
    const first = rawSamples[0];
    const last = rawSamples[rawSamples.length - 1];
    if (Math.hypot(last.x - first.x, last.y - first.y) < 0.5) {
      const dot = last.tx * first.tx + last.ty * first.ty;
      if (dot < 0.97) {
        first.isCorner = true;
        first.tangentIn = { x: last.tx, y: last.ty };
        first.tangentOut = { x: first.tx, y: first.ty };
      }
      rawSamples.pop();
    }
  }

  const lengths: number[] = [0];
  let totalLength = 0;
  for (let i = 1; i < rawSamples.length; i += 1) {
    const prev = rawSamples[i - 1];
    const cur = rawSamples[i];
    totalLength += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    lengths.push(totalLength);
  }
  if (spine.closed && rawSamples.length >= 2) {
    const first = rawSamples[0];
    const last = rawSamples[rawSamples.length - 1];
    totalLength += Math.hypot(first.x - last.x, first.y - last.y);
  }

  const safeTotal = totalLength > 1e-6 ? totalLength : 1;
  return rawSamples.map((s, idx) => ({
    ...s,
    nx: -s.ty,
    ny: s.tx,
    arcLength: lengths[idx],
    u: clampSpineNumber(lengths[idx] / safeTotal, 0, 1),
  }));
}

/**
 * Evaluates a sampled spine at any normalized arc-length `u ∈ [0, 1]`.
 */
export function evaluateSampledSpineAtU(
  samples: readonly SampledSpinePoint[],
  u: number,
  closed = false,
): { point: Point2D; tangent: Point2D; normal: Point2D; u: number } {
  if (samples.length === 0) {
    return {
      point: { x: 0, y: 0 },
      tangent: { x: 1, y: 0 },
      normal: { x: 0, y: 1 },
      u: 0,
    };
  }
  const targetU = closed ? ((u % 1) + 1) % 1 : clampSpineNumber(u, 0, 1);
  if (samples.length === 1 || targetU <= samples[0].u) {
    const s = samples[0];
    return {
      point: { x: s.x, y: s.y },
      tangent: { x: s.tx, y: s.ty },
      normal: { x: s.nx, y: s.ny },
      u: targetU,
    };
  }
  const last = samples[samples.length - 1];
  if (!closed && targetU >= last.u) {
    return {
      point: { x: last.x, y: last.y },
      tangent: { x: last.tx, y: last.ty },
      normal: { x: last.nx, y: last.ny },
      u: targetU,
    };
  }

  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].u <= targetU) lo = mid;
    else hi = mid;
  }

  let a = samples[lo];
  let b = samples[hi];
  let span = b.u - a.u;
  if (closed && targetU > last.u) {
    a = last;
    b = samples[0];
    span = 1 - last.u;
  }
  const alpha = span > 1e-7 ? clampSpineNumber((targetU - a.u) / span, 0, 1) : 0;
  const pt = {
    x: a.x + (b.x - a.x) * alpha,
    y: a.y + (b.y - a.y) * alpha,
  };
  const tan =
    normalizeSpineVec({
      x: a.tx + (b.tx - a.tx) * alpha,
      y: a.ty + (b.ty - a.ty) * alpha,
    }) ?? { x: a.tx, y: a.ty };
  return {
    point: pt,
    tangent: tan,
    normal: { x: -tan.y, y: tan.x },
    u: targetU,
  };
}

/**
 * Projects any font-space point onto the closest location along the spine,
 * returning arc-length `u ∈ [0, 1]`, point, unit tangent, unit left normal, and distance.
 */
export function projectPointOntoSpine(
  spine: Pick<LiveSpineStroke, 'nodes' | 'closed'>,
  fontPoint: Point2D,
  precomputedSamples?: readonly SampledSpinePoint[],
): SpineProjectionResult | null {
  const samples = precomputedSamples ?? sampleLiveSpine(spine);
  if (samples.length < 2) return null;

  const segCount = spine.closed ? samples.length : samples.length - 1;
  let bestDistSq = Infinity;
  let best: SpineProjectionResult | null = null;

  for (let i = 0; i < segCount; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    const t =
      lenSq > 1e-9
        ? clampSpineNumber(((fontPoint.x - a.x) * dx + (fontPoint.y - a.y) * dy) / lenSq, 0, 1)
        : 0;
    const px = a.x + dx * t;
    const py = a.y + dy * t;
    const dSq = (fontPoint.x - px) * (fontPoint.x - px) + (fontPoint.y - py) * (fontPoint.y - py);

    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      const uEnd = spine.closed && i === samples.length - 1 ? 1 : b.u;
      const u = clampSpineNumber(a.u + (uEnd - a.u) * t, 0, 1);
      const tan =
        normalizeSpineVec({
          x: a.tx + (b.tx - a.tx) * t,
          y: a.ty + (b.ty - a.ty) * t,
        }) ?? { x: a.tx, y: a.ty };
      const segLen = Math.sqrt(lenSq);
      best = {
        u,
        point: { x: px, y: py },
        tangent: tan,
        normal: { x: -tan.y, y: tan.x },
        distance: Math.sqrt(dSq),
        segIndex: a.segIndex,
        arcLength: a.arcLength + segLen * t,
      };
    }
  }

  return best;
}

/**
 * Fritsch–Carlson Monotone Cubic Hermite 1D interpolator.
 * Guarantees C1 smoothness with ZERO overshoot or undershoot between stops.
 */
export function evaluateMonotoneCubic1D(
  xs: readonly number[],
  ys: readonly number[],
  x: number,
): number {
  const n = xs.length;
  if (n === 0) return 0;
  if (n === 1) return ys[0];
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];

  const h: number[] = new Array(n - 1);
  const d: number[] = new Array(n - 1);
  for (let i = 0; i < n - 1; i += 1) {
    h[i] = Math.max(1e-7, xs[i + 1] - xs[i]);
    d[i] = (ys[i + 1] - ys[i]) / h[i];
  }

  const m: number[] = new Array(n);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i += 1) {
    if (d[i - 1] * d[i] <= 0) {
      m[i] = 0;
    } else {
      m[i] = (d[i - 1] + d[i]) * 0.5;
    }
  }

  for (let i = 0; i < n - 1; i += 1) {
    if (Math.abs(d[i]) < 1e-9) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const alpha = m[i] / d[i];
      const beta = m[i + 1] / d[i];
      const magSq = alpha * alpha + beta * beta;
      if (magSq > 9) {
        const tau = 3 / Math.sqrt(magSq);
        m[i] = tau * alpha * d[i];
        m[i + 1] = tau * beta * d[i];
      }
    }
  }

  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid;
  }

  const dx = h[lo];
  const t = clampSpineNumber((x - xs[lo]) / dx, 0, 1);
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  return h00 * ys[lo] + h10 * dx * m[lo] + h01 * ys[lo + 1] + h11 * dx * m[lo + 1];
}

export function prepareProfileTables(spine: LiveSpineStroke): PreparedProfileTables {
  const defaultHalfWidth = clampSpineNumber(spine.baseWidth * 0.5, 1, 300);
  const defaultAngleDeg = normalizeSpineAngle180(spine.baseAngleDeg);
  const defaultContrast = clampSpineNumber(spine.baseContrast, 0.05, 1);
  const sorted = normalizeWidthStops(spine.widthStops);

  if (sorted.length === 0) {
    return {
      xs: [],
      leftYs: [],
      rightYs: [],
      angleYs: [],
      contrastYs: [],
      closed: spine.closed,
      defaultHalfWidth,
      defaultAngleDeg,
      defaultContrast,
    };
  }

  const stops = [...sorted];
  if (spine.closed && stops.length >= 2) {
    const first = stops[0];
    const last = stops[stops.length - 1];
    stops.unshift({ ...last, position: last.position - 1 });
    stops.push({ ...first, position: first.position + 1 });
  }

  const xs = stops.map((s) => s.position);
  const leftYs = stops.map((s) => s.widthLeft);
  const rightYs = stops.map((s) => s.widthRight);
  const contrastYs = stops.map((s) => s.contrast ?? defaultContrast);

  const rawAngles = stops.map((s) => normalizeSpineAngle180(s.angleDeg ?? defaultAngleDeg));
  const angleYs: number[] = [rawAngles[0]];
  for (let i = 1; i < rawAngles.length; i += 1) {
    const prev = angleYs[i - 1];
    let diff = rawAngles[i] - normalizeSpineAngle180(prev);
    if (diff > 90) diff -= 180;
    if (diff < -90) diff += 180;
    angleYs.push(prev + diff);
  }

  return {
    xs,
    leftYs,
    rightYs,
    angleYs,
    contrastYs,
    closed: spine.closed,
    defaultHalfWidth,
    defaultAngleDeg,
    defaultContrast,
  };
}

export function evalPreparedProfile(
  tables: PreparedProfileTables,
  u: number,
): EvaluatedSpineProfile {
  const clampedU = tables.closed ? ((u % 1) + 1) % 1 : clampSpineNumber(u, 0, 1);
  if (tables.xs.length === 0) {
    return {
      widthLeft: tables.defaultHalfWidth,
      widthRight: tables.defaultHalfWidth,
      totalWidth: tables.defaultHalfWidth * 2,
      angleDeg: tables.defaultAngleDeg,
      contrast: tables.defaultContrast,
    };
  }
  const widthLeft = Math.max(0.5, evaluateMonotoneCubic1D(tables.xs, tables.leftYs, clampedU));
  const widthRight = Math.max(0.5, evaluateMonotoneCubic1D(tables.xs, tables.rightYs, clampedU));
  const angleDeg = normalizeSpineAngle180(evaluateMonotoneCubic1D(tables.xs, tables.angleYs, clampedU));
  const contrast = clampSpineNumber(
    evaluateMonotoneCubic1D(tables.xs, tables.contrastYs, clampedU),
    0.05,
    1.0,
  );
  return {
    widthLeft,
    widthRight,
    totalWidth: widthLeft + widthRight,
    angleDeg,
    contrast,
  };
}

/**
 * Evaluates interpolated `(widthLeft, widthRight, angleDeg, contrast)` at any `u ∈ [0, 1]`.
 */
export function evaluateSpineProfileAt(
  spine: LiveSpineStroke,
  u: number,
): EvaluatedSpineProfile {
  return evalPreparedProfile(prepareProfileTables(spine), u);
}

/**
 * Computes exact font-space left/right handle coordinates for every `SpineWidthStop`
 * so the interactive Width Tool overlay can render and hit-test handles accurately.
 */
export function computeSpineWidthHandles(
  spine: LiveSpineStroke,
  precomputedSamples?: readonly SampledSpinePoint[],
): SpineWidthHandleGeometry[] {
  const samples = precomputedSamples ?? sampleLiveSpine(spine);
  if (samples.length < 2) return [];
  const tables = prepareProfileTables(spine);
  const stops = normalizeWidthStops(spine.widthStops);

  return stops.map((stop) => {
    const loc = evaluateSampledSpineAtU(samples, stop.position, spine.closed);
    const prof = evalPreparedProfile(tables, stop.position);
    let leftOff: Point2D;
    let rightOff: Point2D;
    if (spine.mode === 'calligraphic') {
      leftOff = computeNibSupportVector(loc.normal, {
        width: Math.max(6, stop.widthLeft * 2),
        angleDeg: prof.angleDeg,
        contrast: prof.contrast,
      });
      rightOff = computeNibSupportVector(
        { x: -loc.normal.x, y: -loc.normal.y },
        {
          width: Math.max(6, stop.widthRight * 2),
          angleDeg: prof.angleDeg,
          contrast: prof.contrast,
        },
      );
    } else {
      leftOff = { x: loc.normal.x * stop.widthLeft, y: loc.normal.y * stop.widthLeft };
      rightOff = { x: -loc.normal.x * stop.widthRight, y: -loc.normal.y * stop.widthRight };
    }
    return {
      stop,
      center: loc.point,
      tangent: loc.tangent,
      normal: loc.normal,
      leftPoint: { x: loc.point.x + leftOff.x, y: loc.point.y + leftOff.y },
      rightPoint: { x: loc.point.x + rightOff.x, y: loc.point.y + rightOff.y },
      angleDeg: prof.angleDeg,
      contrast: prof.contrast,
    };
  });
}
