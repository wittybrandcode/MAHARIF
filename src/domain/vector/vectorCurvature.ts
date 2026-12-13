import { isContourVisible } from '../glyphLayers';
import type { EditableGlyphGraph, Point2D } from '../nodeToolEngine';
import { HANDLE_EPSILON, dist, round2 } from './vectorShapesAndPen';

export interface CubicDerivativeSample {
  point: Point2D;
  d1: Point2D;
  d2: Point2D;
  speed: number;
  /** Signed curvature kappa(t) in 1 / font-units. Positive = curves left, negative = curves right. */
  curvature: number;
  /** Unit left-hand normal perpendicular to the tangent. */
  normal: Point2D;
}

export interface CurvatureCombTooth {
  base: Point2D;
  tip: Point2D;
  curvature: number;
  sign: 1 | -1;
}

export interface CurvatureCombSegment {
  contourId: string;
  segmentIndex: number;
  teeth: CurvatureCombTooth[];
}

export interface CurveKinkDiagnostic {
  contourId: string;
  nodeId: string;
  point: Point2D;
  /** Tangent discontinuity angle in degrees (0° = G1 smooth). */
  angleDeg: number;
}

export interface CurveInflectionDiagnostic {
  contourId: string;
  segmentIndex: number;
  t: number;
  point: Point2D;
}

export interface CurveDiagnosticsReport {
  kinks: CurveKinkDiagnostic[];
  inflections: CurveInflectionDiagnostic[];
  totalIssues: number;
}

export interface CurvatureCombOptions {
  /** Number of teeth sampled per cubic segment (default 18). */
  samplesPerSegment?: number;
  /** Maximum comb tooth length in font units (default 68u). */
  maxCombLength?: number;
}

/**
 * Analytically evaluates position, 1st/2nd derivatives, signed curvature κ(t),
 * and unit left normal of a cubic Bézier curve at parameter `t ∈ [0, 1]`.
 */
export function evaluateCubicDerivatives(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  t: number,
): CubicDerivativeSample {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;

  const point: Point2D = {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };

  const d1: Point2D = {
    x:
      3 * mt2 * (p1.x - p0.x) +
      6 * mt * t * (p2.x - p1.x) +
      3 * t2 * (p3.x - p2.x),
    y:
      3 * mt2 * (p1.y - p0.y) +
      6 * mt * t * (p2.y - p1.y) +
      3 * t2 * (p3.y - p2.y),
  };

  const d2: Point2D = {
    x: 6 * mt * (p2.x - 2 * p1.x + p0.x) + 6 * t * (p3.x - 2 * p2.x + p1.x),
    y: 6 * mt * (p2.y - 2 * p1.y + p0.y) + 6 * t * (p3.y - 2 * p2.y + p1.y),
  };

  const speed = Math.hypot(d1.x, d1.y);
  if (speed <= 1e-6) {
    return {
      point,
      d1,
      d2,
      speed: 0,
      curvature: 0,
      normal: { x: 0, y: 0 },
    };
  }

  const cross = d1.x * d2.y - d1.y * d2.x;
  const curvature = cross / (speed * speed * speed);
  const normal: Point2D = {
    x: -d1.y / speed,
    y: d1.x / speed,
  };

  return { point, d1, d2, speed, curvature, normal };
}

/**
 * Computes visual curvature comb hairs and smooth envelope points for every curved
 * segment across visible contours in `graph`.
 */
export function computeGraphCurvatureComb(
  graph: EditableGlyphGraph,
  options?: CurvatureCombOptions,
): CurvatureCombSegment[] {
  const steps = Math.max(6, Math.min(48, options?.samplesPerSegment ?? 18));
  const maxCombLength = Math.max(12, Math.min(180, options?.maxCombLength ?? 68));
  // Smooth Michaelis-Menten saturation curve: radius ~220u renders at 50% of maxCombLength
  const halfSatKappa = 0.0045;

  const segments: CurvatureCombSegment[] = [];

  for (const contour of graph.contours) {
    if (!isContourVisible(contour) || contour.nodes.length < 2) continue;
    const n = contour.nodes.length;
    const segCount = contour.closed ? n : n - 1;

    for (let s = 0; s < segCount; s += 1) {
      const a = contour.nodes[s];
      const b = contour.nodes[(s + 1) % n];
      const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
      const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);
      if (!hasOut && !hasIn) continue;

      const p0 = { x: a.x, y: a.y };
      const p1 = a.handleOut ?? p0;
      const p3 = { x: b.x, y: b.y };
      const p2 = b.handleIn ?? p3;

      const teeth: CurvatureCombTooth[] = [];
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        // Clamp endpoints slightly inward if degenerate handle causes zero velocity at t=0 or t=1
        const evalT = i === 0 ? 0.002 : i === steps ? 0.998 : t;
        const sample = evaluateCubicDerivatives(p0, p1, p2, p3, evalT);
        if (sample.speed <= 1e-5) continue;

        const absK = Math.abs(sample.curvature);
        const visualLen =
          absK <= 1e-7 ? 0 : (maxCombLength * absK) / (absK + halfSatKappa);
        const sign: 1 | -1 = sample.curvature >= 0 ? 1 : -1;

        teeth.push({
          base: sample.point,
          tip: {
            x: sample.point.x + sample.normal.x * sign * visualLen,
            y: sample.point.y + sample.normal.y * sign * visualLen,
          },
          curvature: sample.curvature,
          sign,
        });
      }

      if (teeth.length >= 2) {
        segments.push({
          contourId: contour.id,
          segmentIndex: s,
          teeth,
        });
      }
    }
  }

  return segments;
}

function unitVec(ax: number, ay: number, bx: number, by: number): Point2D | null {
  const dx = bx - ax;
  const dy = by - ay;
  const l = Math.hypot(dx, dy);
  if (l <= HANDLE_EPSILON) return null;
  return { x: dx / l, y: dy / l };
}

/**
 * Analyzes visible contours for two primary typographic curve defects:
 * 1. Smooth-node kinks (G1 tangent breaks > 2.5° on smooth/symmetric nodes or nearly-tangent curved joins).
 * 2. Cubic inflection points (exact curvature sign reversals κ(t) = 0 inside a single Bézier segment).
 */
export function detectGraphCurveDiagnostics(
  graph: EditableGlyphGraph,
): CurveDiagnosticsReport {
  const kinks: CurveKinkDiagnostic[] = [];
  const inflections: CurveInflectionDiagnostic[] = [];

  for (const contour of graph.contours) {
    if (!isContourVisible(contour) || contour.nodes.length < 2) continue;
    const nodes = contour.nodes;
    const n = nodes.length;

    // 1. Detect tangent kinks at nodes
    const startIdx = contour.closed ? 0 : 1;
    const endIdx = contour.closed ? n : n - 1;

    for (let i = startIdx; i < endIdx; i += 1) {
      const prev = nodes[(i - 1 + n) % n];
      const cur = nodes[i];
      const next = nodes[(i + 1) % n];

      const hasIn = Boolean(cur.handleIn && dist(cur, cur.handleIn) > HANDLE_EPSILON);
      const hasOut = Boolean(cur.handleOut && dist(cur, cur.handleOut) > HANDLE_EPSILON);
      if (!hasIn && !hasOut) continue;

      const tIn = hasIn
        ? unitVec(cur.handleIn!.x, cur.handleIn!.y, cur.x, cur.y)
        : unitVec(prev.x, prev.y, cur.x, cur.y);
      const tOut = hasOut
        ? unitVec(cur.x, cur.y, cur.handleOut!.x, cur.handleOut!.y)
        : unitVec(cur.x, cur.y, next.x, next.y);

      if (!tIn || !tOut) continue;

      const d = Math.max(-1, Math.min(1, tIn.x * tOut.x + tIn.y * tOut.y));
      const angleDeg = (Math.acos(d) * 180) / Math.PI;

      const isSmoothTyped = cur.nodeType === 'smooth';
      const isAccidentalNearlySmoothKink =
        hasIn && hasOut && angleDeg >= 3 && angleDeg <= 22;

      if ((isSmoothTyped && angleDeg >= 2.5) || isAccidentalNearlySmoothKink) {
        kinks.push({
          contourId: contour.id,
          nodeId: cur.id,
          point: { x: cur.x, y: cur.y },
          angleDeg: round2(angleDeg),
        });
      }
    }

    // 2. Detect cubic inflection points via curvature sign-change bisection
    const segCount = contour.closed ? n : n - 1;
    const probeSteps = 24;
    const kappaNoiseFloor = 1.5e-5;

    for (let s = 0; s < segCount; s += 1) {
      const a = nodes[s];
      const b = nodes[(s + 1) % n];
      const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
      const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);
      if (!hasOut || !hasIn) continue;

      const p0 = { x: a.x, y: a.y };
      const p1 = a.handleOut!;
      const p2 = b.handleIn!;
      const p3 = { x: b.x, y: b.y };

      let prevT = 0.02;
      let prevK = evaluateCubicDerivatives(p0, p1, p2, p3, prevT).curvature;

      for (let step = 1; step <= probeSteps; step += 1) {
        const curT = 0.02 + (0.96 * step) / probeSteps;
        const curK = evaluateCubicDerivatives(p0, p1, p2, p3, curT).curvature;

        if (
          Math.abs(prevK) > kappaNoiseFloor &&
          Math.abs(curK) > kappaNoiseFloor &&
          prevK * curK < 0
        ) {
          let lo = prevT;
          let hi = curT;
          let kLo = prevK;
          for (let iter = 0; iter < 12; iter += 1) {
            const mid = (lo + hi) * 0.5;
            const kMid = evaluateCubicDerivatives(p0, p1, p2, p3, mid).curvature;
            if (kLo * kMid <= 0) {
              hi = mid;
            } else {
              lo = mid;
              kLo = kMid;
            }
          }
          const tStar = (lo + hi) * 0.5;
          const pt = evaluateCubicDerivatives(p0, p1, p2, p3, tStar).point;
          inflections.push({
            contourId: contour.id,
            segmentIndex: s,
            t: round2(tStar),
            point: { x: round2(pt.x), y: round2(pt.y) },
          });
        }

        if (Math.abs(curK) > kappaNoiseFloor) {
          prevT = curT;
          prevK = curK;
        }
      }
    }
  }

  return {
    kinks,
    inflections,
    totalIssues: kinks.length + inflections.length,
  };
}
