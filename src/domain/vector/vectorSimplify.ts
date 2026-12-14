import { isContourEditable } from '../glyphLayers';
import type {
  EditableContour,
  EditableGlyphGraph,
  EditableNode,
  Point2D,
} from '../nodeToolEngine';
import {
  HANDLE_EPSILON,
  cloneGraph,
  cloneNode,
  dist,
  inferNodeType,
  round2,
} from './vectorShapesAndPen';

export interface SimplifyContourOptions {
  /**
   * When true (default), straight segments >= 45u with turns >= 10° are preserved
   * as structural glyph stem endpoints. Set to false when fitting dense sampled
   * offset rings (such as Live Variable Spines or calligraphic strokes) so wide
   * arcs and round caps are never misclassified as polygonal corners.
   */
  preserveLongStems?: boolean;
}

export interface SimplifyGraphOptions {
  /** Maximum allowed geometric deviation in font units (recommended 1u–24u, default 4u). */
  tolerance?: number;
  /** Minimum exterior turn angle in degrees to preserve as a hard corner (default 38°). */
  cornerAngleDeg?: number;
  /** Optional subset of node IDs whose parent contours should be simplified. */
  targetNodeIds?: string[];
}

export interface SimplifyGraphResult {
  graph: EditableGlyphGraph;
  changed: boolean;
  beforeNodeCount: number;
  afterNodeCount: number;
  removedNodeCount: number;
  maxDeviation: number;
}

interface FittedCubic {
  p0: Point2D;
  p1: Point2D | null;
  p2: Point2D | null;
  p3: Point2D;
  maxError: number;
}

function sub(a: Point2D, b: Point2D): Point2D {
  return { x: a.x - b.x, y: a.y - b.y };
}

function add(a: Point2D, b: Point2D): Point2D {
  return { x: a.x + b.x, y: a.y + b.y };
}

function scale(v: Point2D, s: number): Point2D {
  return { x: v.x * s, y: v.y * s };
}

function dot(a: Point2D, b: Point2D): number {
  return a.x * b.x + a.y * b.y;
}

function len(v: Point2D): number {
  return Math.hypot(v.x, v.y);
}

function normalize(v: Point2D): Point2D {
  const l = Math.hypot(v.x, v.y);
  if (l <= 1e-8) return { x: 1, y: 0 };
  return { x: v.x / l, y: v.y / l };
}

function evalCubic(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}

function evalCubicD1(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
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

function evalCubicD2(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
  const mt = 1 - t;
  return {
    x: 6 * mt * (p2.x - 2 * p1.x + p0.x) + 6 * t * (p3.x - 2 * p2.x + p1.x),
    y: 6 * mt * (p2.y - 2 * p1.y + p0.y) + 6 * t * (p3.y - 2 * p2.y + p1.y),
  };
}

function segmentIsCurved(a: EditableNode, b: EditableNode): boolean {
  const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
  const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);
  return hasOut || hasIn;
}

function segmentOutgoingTangent(a: EditableNode, b: EditableNode): Point2D {
  const p0 = { x: a.x, y: a.y };
  const p3 = { x: b.x, y: b.y };
  if (segmentIsCurved(a, b)) {
    const p1 = a.handleOut ?? p0;
    const p2 = b.handleIn ?? p3;
    if (dist(p0, p1) > HANDLE_EPSILON) return normalize(sub(p1, p0));
    if (dist(p0, p2) > HANDLE_EPSILON) return normalize(sub(p2, p0));
  }
  return normalize(sub(p3, p0));
}

function segmentIncomingTangent(a: EditableNode, b: EditableNode): Point2D {
  const p0 = { x: a.x, y: a.y };
  const p3 = { x: b.x, y: b.y };
  if (segmentIsCurved(a, b)) {
    const p1 = a.handleOut ?? p0;
    const p2 = b.handleIn ?? p3;
    if (dist(p2, p3) > HANDLE_EPSILON) return normalize(sub(p3, p2));
    if (dist(p1, p3) > HANDLE_EPSILON) return normalize(sub(p3, p1));
  }
  return normalize(sub(p3, p0));
}

function angleBetweenDeg(u: Point2D, v: Point2D): number {
  const d = Math.max(-1, Math.min(1, dot(u, v)));
  return (Math.acos(d) * 180) / Math.PI;
}

/**
 * Removes degenerate zero-length / duplicate adjacent nodes and strictly collinear
 * redundant straight-line nodes while keeping all curves and corners intact.
 */
export function cleanDegenerateNodes(contour: EditableContour): EditableContour {
  const raw = contour.nodes.map((n) => cloneNode(n));
  if (raw.length < 2) {
    return { ...contour, nodes: raw };
  }

  // 1. Merge duplicate adjacent points (< 0.5u apart)
  const deduped: EditableNode[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const cur = raw[i];
    const prev = deduped[deduped.length - 1];
    if (prev && dist(prev, cur) < 0.5) {
      // Preserve outgoing handle of the later point
      prev.handleOut = cur.handleOut ? { ...cur.handleOut } : null;
      continue;
    }
    deduped.push(cur);
  }
  if (contour.closed && deduped.length > 2 && dist(deduped[0], deduped[deduped.length - 1]) < 0.5) {
    const tail = deduped.pop()!;
    deduped[0].handleIn = tail.handleIn ? { ...tail.handleIn } : deduped[0].handleIn;
  }

  // 2. Remove strictly collinear redundant straight nodes
  const cleaned = [...deduped];
  const hasAnyCurve = cleaned.some((n) => Boolean(n.handleIn || n.handleOut));
  const minNodes = contour.closed ? (hasAnyCurve ? 2 : 3) : 2;
  let removed = true;
  while (removed && cleaned.length > minNodes) {
    removed = false;
    const start = contour.closed ? 0 : 1;
    const end = contour.closed ? cleaned.length : cleaned.length - 1;
    for (let i = start; i < end; i += 1) {
      if (cleaned.length <= minNodes) break;
      const prev = cleaned[(i - 1 + cleaned.length) % cleaned.length];
      const cur = cleaned[i];
      const next = cleaned[(i + 1) % cleaned.length];
      if (segmentIsCurved(prev, cur) || segmentIsCurved(cur, next)) continue;

      const v1 = sub(cur, prev);
      const v2 = sub(next, cur);
      const l1 = len(v1);
      const l2 = len(v2);
      if (l1 < 0.5 || l2 < 0.5) {
        cleaned.splice(i, 1);
        removed = true;
        break;
      }
      if (dot(v1, v2) <= 0) continue;
      const span = dist(prev, next);
      const cross = Math.abs(v1.x * v2.y - v1.y * v2.x);
      const perpDist = span > 1e-6 ? cross / span : 0;
      const sinAng = cross / (l1 * l2);
      if (perpDist < 0.15 && sinAng < 0.004) {
        cleaned.splice(i, 1);
        removed = true;
        break;
      }
    }
  }

  return {
    ...contour,
    nodes: cleaned,
  };
}

function chordLengthParameterize(points: Point2D[]): number[] {
  const u: number[] = [0];
  for (let i = 1; i < points.length; i += 1) {
    u.push(u[i - 1] + dist(points[i], points[i - 1]));
  }
  const total = u[u.length - 1];
  if (total <= 1e-8) {
    return points.map((_, idx) => idx / Math.max(1, points.length - 1));
  }
  return u.map((v) => v / total);
}

function generateCubicBezier(
  points: Point2D[],
  u: number[],
  tHat1: Point2D,
  tHat2: Point2D,
): [Point2D, Point2D, Point2D, Point2D] {
  const first = points[0];
  const last = points[points.length - 1];
  const c: [[number, number], [number, number]] = [
    [0, 0],
    [0, 0],
  ];
  const x: [number, number] = [0, 0];

  for (let i = 0; i < points.length; i += 1) {
    const t = u[i];
    const mt = 1 - t;
    const b0 = mt * mt * mt;
    const b1 = 3 * mt * mt * t;
    const b2 = 3 * mt * t * t;
    const b3 = t * t * t;

    const a1 = scale(tHat1, b1);
    const a2 = scale(tHat2, b2);

    c[0][0] += dot(a1, a1);
    c[0][1] += dot(a1, a2);
    c[1][0] = c[0][1];
    c[1][1] += dot(a2, a2);

    const tmp = {
      x: points[i].x - (first.x * (b0 + b1) + last.x * (b2 + b3)),
      y: points[i].y - (first.y * (b0 + b1) + last.y * (b2 + b3)),
    };
    x[0] += dot(a1, tmp);
    x[1] += dot(a2, tmp);
  }

  const detC0C1 = c[0][0] * c[1][1] - c[1][0] * c[0][1];
  const detC0X = c[0][0] * x[1] - c[1][0] * x[0];
  const detXC1 = x[0] * c[1][1] - x[1] * c[0][1];

  let alphaL = Math.abs(detC0C1) > 1e-8 ? detXC1 / detC0C1 : 0;
  let alphaR = Math.abs(detC0C1) > 1e-8 ? detC0X / detC0C1 : 0;

  const segLength = dist(first, last);
  const eps = 1e-6 * Math.max(1, segLength);
  const maxHandle = Math.max(segLength * 1.45, 4);

  if (alphaL < eps || alphaR < eps || alphaL > maxHandle || alphaR > maxHandle) {
    const fallback = segLength / 3;
    alphaL = fallback;
    alphaR = fallback;
  }

  return [first, add(first, scale(tHat1, alphaL)), add(last, scale(tHat2, alphaR)), last];
}

function newtonRaphsonRootFind(
  bez: [Point2D, Point2D, Point2D, Point2D],
  pt: Point2D,
  u: number,
): number {
  const q = evalCubic(bez[0], bez[1], bez[2], bez[3], u);
  const q1 = evalCubicD1(bez[0], bez[1], bez[2], bez[3], u);
  const q2 = evalCubicD2(bez[0], bez[1], bez[2], bez[3], u);
  const diff = sub(q, pt);
  const numerator = diff.x * q1.x + diff.y * q1.y;
  const denominator = q1.x * q1.x + q1.y * q1.y + diff.x * q2.x + diff.y * q2.y;
  if (Math.abs(denominator) < 1e-9) return u;
  return Math.max(0, Math.min(1, u - numerator / denominator));
}

function computeMaxFitError(
  points: Point2D[],
  bez: [Point2D, Point2D, Point2D, Point2D],
  u: number[],
): { maxDist: number; splitPoint: number } {
  let maxDist = 0;
  let splitPoint = Math.floor(points.length / 2);
  for (let i = 1; i < points.length - 1; i += 1) {
    const p = evalCubic(bez[0], bez[1], bez[2], bez[3], u[i]);
    const d = dist(p, points[i]);
    if (d >= maxDist) {
      maxDist = d;
      splitPoint = i;
    }
  }
  return { maxDist, splitPoint };
}

function computeCenterTangent(points: Point2D[], center: number): Point2D {
  const v1 = sub(points[center - 1], points[center]);
  const v2 = sub(points[center], points[center + 1]);
  const l1 = len(v1);
  const l2 = len(v2);
  if (l1 > 1e-8 && l2 > 1e-8) {
    const avg = {
      x: v1.x / l1 + v2.x / l2,
      y: v1.y / l1 + v2.y / l2,
    };
    if (len(avg) > 1e-6) return normalize(avg);
  }
  const fallbackAvg = { x: (v1.x + v2.x) * 0.5, y: (v1.y + v2.y) * 0.5 };
  if (len(fallbackAvg) > 1e-6) return normalize(fallbackAvg);
  return normalize(sub(points[center - 1], points[center + 1]));
}

function fitCubicRecursive(
  points: Point2D[],
  tHat1: Point2D,
  tHat2: Point2D,
  tolerance: number,
  depth: number,
  out: FittedCubic[],
  straightLineRatio = 0.35,
): void {
  if (points.length <= 2) {
    const p0 = points[0];
    const p3 = points[points.length - 1];
    const d = dist(p0, p3) / 3;
    if (d <= HANDLE_EPSILON) {
      out.push({ p0, p1: null, p2: null, p3, maxError: 0 });
    } else {
      out.push({
        p0,
        p1: add(p0, scale(tHat1, d)),
        p2: add(p3, scale(tHat2, d)),
        p3,
        maxError: 0,
      });
    }
    return;
  }

  // Check if points are collinear within 35% of tolerance -> emit clean straight line
  const first = points[0];
  const last = points[points.length - 1];
  const chord = sub(last, first);
  const chordLen = len(chord);
  if (chordLen > 1e-4) {
    let maxLineDev = 0;
    let monotonic = true;
    let prevProj = 0;
    for (let i = 1; i < points.length - 1; i += 1) {
      const rel = sub(points[i], first);
      const proj = dot(rel, chord) / chordLen;
      if (proj < prevProj - 0.25 || proj > chordLen + 0.25) {
        monotonic = false;
        break;
      }
      prevProj = proj;
      const perp = Math.abs(rel.x * chord.y - rel.y * chord.x) / chordLen;
      if (perp > maxLineDev) maxLineDev = perp;
    }
    const minStraightFloor = straightLineRatio < 0.3 ? 0.12 : 0.25;
    if (monotonic && maxLineDev <= Math.max(minStraightFloor, tolerance * straightLineRatio)) {
      out.push({ p0: first, p1: null, p2: null, p3: last, maxError: maxLineDev });
      return;
    }
  }

  let u = chordLengthParameterize(points);
  let bez = generateCubicBezier(points, u, tHat1, tHat2);
  let { maxDist, splitPoint } = computeMaxFitError(points, bez, u);

  if (maxDist <= tolerance) {
    out.push({ p0: bez[0], p1: bez[1], p2: bez[2], p3: bez[3], maxError: maxDist });
    return;
  }

  // Try Newton-Raphson reparameterization when error is within 4x tolerance
  if (maxDist < tolerance * 4) {
    for (let iter = 0; iter < 4; iter += 1) {
      u = u.map((ui, idx) =>
        idx === 0 || idx === points.length - 1 ? ui : newtonRaphsonRootFind(bez, points[idx], ui),
      );
      bez = generateCubicBezier(points, u, tHat1, tHat2);
      const nextErr = computeMaxFitError(points, bez, u);
      maxDist = nextErr.maxDist;
      splitPoint = nextErr.splitPoint;
      if (maxDist <= tolerance) {
        out.push({ p0: bez[0], p1: bez[1], p2: bez[2], p3: bez[3], maxError: maxDist });
        return;
      }
    }
  }

  if (depth >= 8 || points.length <= 3) {
    out.push({ p0: bez[0], p1: bez[1], p2: bez[2], p3: bez[3], maxError: maxDist });
    return;
  }

  const safeSplit = Math.max(1, Math.min(points.length - 2, splitPoint));
  const tHatCenter = computeCenterTangent(points, safeSplit);
  fitCubicRecursive(
    points.slice(0, safeSplit + 1),
    tHat1,
    tHatCenter,
    tolerance,
    depth + 1,
    out,
    straightLineRatio,
  );
  fitCubicRecursive(
    points.slice(safeSplit),
    { x: -tHatCenter.x, y: -tHatCenter.y },
    tHat2,
    tolerance,
    depth + 1,
    out,
    straightLineRatio,
  );
}

function computeSmoothVertexForwardTangent(nodes: EditableNode[], idx: number): Point2D {
  const n = nodes.length;
  const prev = nodes[(idx - 1 + n) % n];
  const cur = nodes[idx];
  const next = nodes[(idx + 1) % n];
  const tIn = segmentIncomingTangent(prev, cur);
  const tOut = segmentOutgoingTangent(cur, next);
  const sum = add(tIn, tOut);
  return len(sum) > 1e-6 ? normalize(sum) : tOut;
}

function sampleSegmentChain(
  nodes: EditableNode[],
  startIdx: number,
  segCount: number,
  closed: boolean,
  smoothStart = false,
  smoothEnd = false,
): { points: Point2D[]; startTangent: Point2D; endTangentReversed: Point2D; isPureStraight: boolean } {
  const n = nodes.length;
  const pts: Point2D[] = [];
  let isPureStraight = true;

  for (let s = 0; s < segCount; s += 1) {
    const idxA = closed ? (startIdx + s) % n : startIdx + s;
    const idxB = closed ? (startIdx + s + 1) % n : startIdx + s + 1;
    const a = nodes[idxA];
    const b = nodes[idxB];
    const curved = segmentIsCurved(a, b);
    if (curved) isPureStraight = false;

    if (s === 0) {
      pts.push({ x: a.x, y: a.y });
    }

    if (!curved) {
      const segLen = dist(a, b);
      const subSteps = Math.max(1, Math.min(12, Math.ceil(segLen / 18)));
      for (let k = 1; k <= subSteps; k += 1) {
        const t = k / subSteps;
        const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        if (dist(pts[pts.length - 1], p) > 0.25 || (s === segCount - 1 && k === subSteps)) {
          pts.push(p);
        }
      }
    } else {
      const p0 = { x: a.x, y: a.y };
      const p1 = a.handleOut ?? p0;
      const p3 = { x: b.x, y: b.y };
      const p2 = b.handleIn ?? p3;
      const approxLen = dist(p0, p1) + dist(p1, p2) + dist(p2, p3);
      const steps = Math.max(8, Math.min(28, Math.ceil(approxLen / 12)));
      for (let k = 1; k <= steps; k += 1) {
        const p = evalCubic(p0, p1, p2, p3, k / steps);
        if (dist(pts[pts.length - 1], p) > 0.25 || (s === segCount - 1 && k === steps)) {
          pts.push(p);
        }
      }
    }
  }

  const firstA = nodes[startIdx];
  const firstB = nodes[closed ? (startIdx + 1) % n : startIdx + 1];
  const lastA = nodes[closed ? (startIdx + segCount - 1) % n : startIdx + segCount - 1];
  const endIdx = closed ? (startIdx + segCount) % n : startIdx + segCount;
  const lastB = nodes[endIdx];

  const startTangent =
    closed && smoothStart
      ? computeSmoothVertexForwardTangent(nodes, startIdx)
      : segmentOutgoingTangent(firstA, firstB);
  const incomingEnd =
    closed && smoothEnd
      ? computeSmoothVertexForwardTangent(nodes, endIdx)
      : segmentIncomingTangent(lastA, lastB);
  const endTangentReversed = { x: -incomingEnd.x, y: -incomingEnd.y };

  return { points: pts, startTangent, endTangentReversed, isPureStraight };
}

function detectCornerIndices(
  contour: EditableContour,
  cornerAngleDeg: number,
  preserveLongStems = true,
): number[] {
  const nodes = contour.nodes;
  const n = nodes.length;
  const corners: number[] = [];

  if (!contour.closed) {
    corners.push(0);
  }

  const start = contour.closed ? 0 : 1;
  const end = contour.closed ? n : n - 1;

  for (let i = start; i < end; i += 1) {
    const prev = nodes[(i - 1 + n) % n];
    const cur = nodes[i];
    const next = nodes[(i + 1) % n];

    const prevCurved = segmentIsCurved(prev, cur);
    const nextCurved = segmentIsCurved(cur, next);
    const prevLen = dist(prev, cur);
    const nextLen = dist(cur, next);

    const tIn = segmentIncomingTangent(prev, cur);
    const tOut = segmentOutgoingTangent(cur, next);
    const turnDeg = angleBetweenDeg(tIn, tOut);

    // Hard corner angle threshold
    if (turnDeg >= cornerAngleDeg) {
      corners.push(i);
      continue;
    }

    if (preserveLongStems) {
      // Preserve transition endpoints of long straight structural stems (>= 45u)
      const prevIsLongStem = !prevCurved && prevLen >= 45;
      const nextIsLongStem = !nextCurved && nextLen >= 45;
      if ((prevIsLongStem || nextIsLongStem) && (prevIsLongStem !== nextIsLongStem || turnDeg >= 10)) {
        corners.push(i);
        continue;
      }
    }
  }

  if (!contour.closed) {
    corners.push(n - 1);
  }

  return corners;
}

/**
 * Simplifies a single contour by removing redundant nodes and fitting minimal
 * smooth cubic Bézier curves within `tolerance` font units while preserving corners.
 */
export function simplifyContour(
  contour: EditableContour,
  tolerance = 4,
  cornerAngleDeg = 38,
  options?: SimplifyContourOptions,
): { contour: EditableContour; maxDeviation: number } {
  const cleaned = cleanDegenerateNodes(contour);
  const nodes = cleaned.nodes;
  const n = nodes.length;
  if (n <= (cleaned.closed ? 3 : 2)) {
    return { contour: cleaned, maxDeviation: 0 };
  }

  const preserveLongStems = options?.preserveLongStems ?? true;
  const safeTol = Math.max(0.35, Math.min(40, tolerance));
  let corners = detectCornerIndices(cleaned, cornerAngleDeg, preserveLongStems);
  const smoothSplitIndices = new Set<number>();

  // If a closed contour has 0 corners (e.g., dense circle/oval), split at 2 opposite X extremes
  if (cleaned.closed && corners.length === 0) {
    let minIdx = 0;
    let maxIdx = 0;
    for (let i = 1; i < n; i += 1) {
      if (nodes[i].x < nodes[minIdx].x) minIdx = i;
      if (nodes[i].x > nodes[maxIdx].x) maxIdx = i;
    }
    if (minIdx === maxIdx) {
      maxIdx = Math.floor(n / 2);
    }
    smoothSplitIndices.add(minIdx);
    smoothSplitIndices.add(maxIdx);
    corners = minIdx < maxIdx ? [minIdx, maxIdx] : [maxIdx, minIdx];
  } else if (cleaned.closed && corners.length === 1) {
    // Single-corner closed teardrop: split once more at farthest node to avoid zero-length chord
    const c0 = corners[0];
    let farIdx = (c0 + Math.floor(n / 2)) % n;
    let maxD = -1;
    for (let i = 0; i < n; i += 1) {
      if (i === c0) continue;
      const d = dist(nodes[c0], nodes[i]);
      if (d > maxD) {
        maxD = d;
        farIdx = i;
      }
    }
    smoothSplitIndices.add(farIdx);
    corners = c0 < farIdx ? [c0, farIdx] : [farIdx, c0];
  }

  const fittedSegs: FittedCubic[] = [];
  const chainCount = cleaned.closed ? corners.length : corners.length - 1;
  const straightLineRatio = preserveLongStems ? 0.35 : 0.2;

  for (let c = 0; c < chainCount; c += 1) {
    const startIdx = corners[c];
    const endIdx = cleaned.closed ? corners[(c + 1) % corners.length] : corners[c + 1];
    const segCount = cleaned.closed
      ? (endIdx - startIdx + n) % n || n
      : endIdx - startIdx;

    if (segCount <= 0) continue;

    // Single original segment between two corners: keep exact original geometry (zero degradation!)
    if (segCount === 1) {
      const a = nodes[startIdx];
      const b = nodes[endIdx];
      const curved = segmentIsCurved(a, b);
      fittedSegs.push({
        p0: { x: a.x, y: a.y },
        p1: curved ? (a.handleOut ? { ...a.handleOut } : { x: a.x, y: a.y }) : null,
        p2: curved ? (b.handleIn ? { ...b.handleIn } : { x: b.x, y: b.y }) : null,
        p3: { x: b.x, y: b.y },
        maxError: 0,
      });
      continue;
    }

    const sampled = sampleSegmentChain(
      nodes,
      startIdx,
      segCount,
      cleaned.closed,
      smoothSplitIndices.has(startIdx),
      smoothSplitIndices.has(endIdx),
    );
    if (sampled.points.length < 2) continue;

    const chainOut: FittedCubic[] = [];
    fitCubicRecursive(
      sampled.points,
      sampled.startTangent,
      sampled.endTangentReversed,
      safeTol,
      0,
      chainOut,
      straightLineRatio,
    );

    // Only accept fitted chain if it actually reduces segment count or simplifies pure straight chain
    if (chainOut.length > 0 && chainOut.length <= segCount) {
      fittedSegs.push(...chainOut);
    } else {
      for (let s = 0; s < segCount; s += 1) {
        const a = nodes[cleaned.closed ? (startIdx + s) % n : startIdx + s];
        const b = nodes[cleaned.closed ? (startIdx + s + 1) % n : startIdx + s + 1];
        const curved = segmentIsCurved(a, b);
        fittedSegs.push({
          p0: { x: a.x, y: a.y },
          p1: curved ? (a.handleOut ? { ...a.handleOut } : { x: a.x, y: a.y }) : null,
          p2: curved ? (b.handleIn ? { ...b.handleIn } : { x: b.x, y: b.y }) : null,
          p3: { x: b.x, y: b.y },
          maxError: 0,
        });
      }
    }
  }

  if (fittedSegs.length === 0) {
    return { contour: cleaned, maxDeviation: 0 };
  }

  let maxDeviation = 0;
  for (const s of fittedSegs) {
    if (s.maxError > maxDeviation) maxDeviation = s.maxError;
  }

  const outNodes: EditableNode[] = [];
  if (cleaned.closed) {
    for (let i = 0; i < fittedSegs.length; i += 1) {
      const prevSeg = fittedSegs[(i - 1 + fittedSegs.length) % fittedSegs.length];
      const curSeg = fittedSegs[i];
      const node: EditableNode = {
        id: `${cleaned.id}_s${i}`,
        x: round2(curSeg.p0.x),
        y: round2(curSeg.p0.y),
        handleIn: prevSeg.p2 ? { x: round2(prevSeg.p2.x), y: round2(prevSeg.p2.y) } : null,
        handleOut: curSeg.p1 ? { x: round2(curSeg.p1.x), y: round2(curSeg.p1.y) } : null,
        nodeType: 'corner',
      };
      node.nodeType = inferNodeType(node);
      outNodes.push(node);
    }
  } else {
    for (let i = 0; i < fittedSegs.length; i += 1) {
      const prevSeg = i > 0 ? fittedSegs[i - 1] : null;
      const curSeg = fittedSegs[i];
      const node: EditableNode = {
        id: `${cleaned.id}_s${i}`,
        x: round2(curSeg.p0.x),
        y: round2(curSeg.p0.y),
        handleIn: prevSeg?.p2 ? { x: round2(prevSeg.p2.x), y: round2(prevSeg.p2.y) } : null,
        handleOut: curSeg.p1 ? { x: round2(curSeg.p1.x), y: round2(curSeg.p1.y) } : null,
        nodeType: 'corner',
      };
      node.nodeType = inferNodeType(node);
      outNodes.push(node);
    }
    const lastSeg = fittedSegs[fittedSegs.length - 1];
    const endNode: EditableNode = {
      id: `${cleaned.id}_s${fittedSegs.length}`,
      x: round2(lastSeg.p3.x),
      y: round2(lastSeg.p3.y),
      handleIn: lastSeg.p2 ? { x: round2(lastSeg.p2.x), y: round2(lastSeg.p2.y) } : null,
      handleOut: null,
      nodeType: 'corner',
    };
    endNode.nodeType = inferNodeType(endNode);
    outNodes.push(endNode);
  }

  // Never output a worse (more complex) contour than cleaned input
  if (outNodes.length > nodes.length) {
    return { contour: cleaned, maxDeviation: 0 };
  }

  return {
    contour: {
      ...cleaned,
      nodes: outNodes,
    },
    maxDeviation: round2(maxDeviation),
  };
}

/**
 * Simplifies editable contours in an `EditableGlyphGraph` (or the subset matching
 * `targetNodeIds`), leaving locked/hidden contours untouched.
 */
export function simplifyGraphContours(
  graph: EditableGlyphGraph,
  options?: SimplifyGraphOptions,
): SimplifyGraphResult {
  const tolerance = options?.tolerance ?? 4;
  const cornerAngleDeg = options?.cornerAngleDeg ?? 38;
  const beforeNodeCount = graph.contours.reduce((sum, c) => sum + c.nodes.length, 0);

  let targetContourIds: Set<string> | null = null;
  if (options?.targetNodeIds && options.targetNodeIds.length > 0) {
    const idSet = new Set(options.targetNodeIds);
    const matched = new Set<string>();
    for (const c of graph.contours) {
      if (c.nodes.some((n) => idSet.has(n.id))) {
        matched.add(c.id);
      }
    }
    if (matched.size > 0) targetContourIds = matched;
  }

  let maxDeviation = 0;
  let anyChanged = false;
  const nextContours = graph.contours.map((contour) => {
    if (!isContourEditable(contour)) {
      return { ...contour, nodes: contour.nodes.map((n) => cloneNode(n)) };
    }
    if (targetContourIds && !targetContourIds.has(contour.id)) {
      return { ...contour, nodes: contour.nodes.map((n) => cloneNode(n)) };
    }
    const { contour: simplified, maxDeviation: dev } = simplifyContour(
      contour,
      tolerance,
      cornerAngleDeg,
    );
    if (dev > maxDeviation) maxDeviation = dev;
    if (simplified.nodes.length !== contour.nodes.length) {
      anyChanged = true;
    }
    return simplified;
  });

  const afterNodeCount = nextContours.reduce((sum, c) => sum + c.nodes.length, 0);
  if (!anyChanged && afterNodeCount === beforeNodeCount) {
    return {
      graph: cloneGraph(graph),
      changed: false,
      beforeNodeCount,
      afterNodeCount,
      removedNodeCount: 0,
      maxDeviation: 0,
    };
  }

  return {
    graph: {
      contours: nextContours,
      pathEntryCount: graph.pathEntryCount,
    },
    changed: true,
    beforeNodeCount,
    afterNodeCount,
    removedNodeCount: Math.max(0, beforeNodeCount - afterNodeCount),
    maxDeviation: round2(maxDeviation),
  };
}
