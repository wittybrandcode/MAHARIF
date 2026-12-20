import type {
  EditableContour,
  EditableNode,
  Point2D,
} from '../../nodeToolEngine';
import { dist, inferNodeType, round2 } from '../vectorShapesAndPen';
import { clampSpineNumber as clamp } from './liveSpineSampling';

interface SyncFittedSegment {
  type: 'L' | 'C';
  p0: Point2D;
  p1?: Point2D;
  p2?: Point2D;
  p3: Point2D;
}

export interface SynchronizedFittedRingsResult {
  pathStringsByMaster: Record<string, string[]>;
  contoursByMaster: Record<string, EditableContour[]>;
}

function unitVec2(dx: number, dy: number): Point2D | null {
  const len = Math.hypot(dx, dy);
  if (len <= 1e-7) return null;
  return { x: dx / len, y: dy / len };
}

function evalCubicPt(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}

function findPrevDistinctPoint(ring: readonly Point2D[], idx: number): Point2D {
  const n = ring.length;
  const cur = ring[idx];
  for (let step = 1; step < n; step += 1) {
    const p = ring[(idx - step + n) % n];
    if (dist(p, cur) > 0.25) return p;
  }
  return ring[(idx - 1 + n) % n];
}

function findNextDistinctPoint(ring: readonly Point2D[], idx: number): Point2D {
  const n = ring.length;
  const cur = ring[idx];
  for (let step = 1; step < n; step += 1) {
    const p = ring[(idx + step) % n];
    if (dist(p, cur) > 0.25) return p;
  }
  return ring[(idx + 1) % n];
}

function detectRingCornerIndices(ring: readonly Point2D[], cornerAngleDeg = 36): number[] {
  const n = ring.length;
  if (n < 4) return [0];
  const cosThresh = Math.cos((cornerAngleDeg * Math.PI) / 180);
  const corners: number[] = [];

  for (let i = 0; i < n; i += 1) {
    const prev = findPrevDistinctPoint(ring, i);
    const cur = ring[i];
    const next = findNextDistinctPoint(ring, i);
    const vIn = unitVec2(cur.x - prev.x, cur.y - prev.y);
    const vOut = unitVec2(next.x - cur.x, next.y - cur.y);
    if (!vIn || !vOut) continue;
    const dot = vIn.x * vOut.x + vIn.y * vOut.y;
    if (dot < cosThresh) {
      if (corners.length === 0 || i - corners[corners.length - 1] >= 2) {
        corners.push(i);
      }
    }
  }

  if (corners.length === 0) {
    return [0, Math.floor(n / 2)];
  }
  if (corners.length === 1) {
    const opp = (corners[0] + Math.floor(n / 2)) % n;
    return [corners[0], opp].sort((a, b) => a - b);
  }
  return corners;
}

function chordParameterize(pts: readonly Point2D[]): number[] {
  const n = pts.length;
  if (n <= 1) return [0];
  const u = new Array<number>(n).fill(0);
  let total = 0;
  for (let i = 1; i < n; i += 1) {
    total += dist(pts[i - 1], pts[i]);
    u[i] = total;
  }
  if (total <= 1e-6) {
    for (let i = 0; i < n; i += 1) u[i] = i / (n - 1);
    return u;
  }
  for (let i = 0; i < n; i += 1) u[i] /= total;
  u[n - 1] = 1;
  return u;
}

function computeSpanEndpointTangents(pts: readonly Point2D[]): { tHat1: Point2D; tHat2: Point2D } {
  const n = pts.length;
  const p0 = pts[0];
  const pEnd = pts[n - 1];
  const chordDir = unitVec2(pEnd.x - p0.x, pEnd.y - p0.y) ?? { x: 1, y: 0 };

  let tHat1: Point2D | null = null;
  for (let i = 1; i < n; i += 1) {
    if (dist(p0, pts[i]) > 0.25) {
      tHat1 = unitVec2(pts[i].x - p0.x, pts[i].y - p0.y);
      break;
    }
  }
  let tHat2: Point2D | null = null;
  for (let i = n - 2; i >= 0; i -= 1) {
    if (dist(pEnd, pts[i]) > 0.25) {
      tHat2 = unitVec2(pts[i].x - pEnd.x, pts[i].y - pEnd.y);
      break;
    }
  }

  return {
    tHat1: tHat1 ?? chordDir,
    tHat2: tHat2 ?? { x: -chordDir.x, y: -chordDir.y },
  };
}

function fitSingleCubicLeastSquares(
  pts: readonly Point2D[],
  us: readonly number[],
): { p0: Point2D; p1: Point2D; p2: Point2D; p3: Point2D; maxErr: number; worstIdx: number } {
  const n = pts.length;
  const p0 = pts[0];
  const p3 = pts[n - 1];
  const chord = dist(p0, p3);
  const { tHat1, tHat2 } = computeSpanEndpointTangents(pts);

  let c00 = 0;
  let c01 = 0;
  let c11 = 0;
  let x0 = 0;
  let x1 = 0;

  for (let i = 0; i < n; i += 1) {
    const t = us[i];
    const mt = 1 - t;
    const b0 = mt * mt * mt;
    const b1 = 3 * mt * mt * t;
    const b2 = 3 * mt * t * t;
    const b3 = t * t * t;

    const a1x = tHat1.x * b1;
    const a1y = tHat1.y * b1;
    const a2x = tHat2.x * b2;
    const a2y = tHat2.y * b2;

    c00 += a1x * a1x + a1y * a1y;
    c01 += a1x * a2x + a1y * a2y;
    c11 += a2x * a2x + a2y * a2y;

    const baseX = p0.x * (b0 + b1) + p3.x * (b2 + b3);
    const baseY = p0.y * (b0 + b1) + p3.y * (b2 + b3);
    const rx = pts[i].x - baseX;
    const ry = pts[i].y - baseY;

    x0 += a1x * rx + a1y * ry;
    x1 += a2x * rx + a2y * ry;
  }

  const det = c00 * c11 - c01 * c01;
  let alpha1 = Math.abs(det) > 1e-8 ? (c11 * x0 - c01 * x1) / det : -1;
  let alpha2 = Math.abs(det) > 1e-8 ? (c00 * x1 - c01 * x0) / det : -1;

  const minAlpha = 1e-4 * chord;
  const maxAlpha = Math.max(4, chord * 1.45);
  if (
    !Number.isFinite(alpha1) ||
    !Number.isFinite(alpha2) ||
    alpha1 < minAlpha ||
    alpha2 < minAlpha ||
    alpha1 > maxAlpha ||
    alpha2 > maxAlpha
  ) {
    const safeAlpha = chord / 3;
    alpha1 = safeAlpha;
    alpha2 = safeAlpha;
  }

  const p1: Point2D = { x: p0.x + tHat1.x * alpha1, y: p0.y + tHat1.y * alpha1 };
  const p2: Point2D = { x: p3.x + tHat2.x * alpha2, y: p3.y + tHat2.y * alpha2 };

  let maxErr = 0;
  let worstIdx = Math.floor(n / 2);
  for (let i = 1; i < n - 1; i += 1) {
    const q = evalCubicPt(p0, p1, p2, p3, us[i]);
    const err = dist(pts[i], q);
    if (err > maxErr) {
      maxErr = err;
      worstIdx = i;
    }
  }

  return { p0, p1, p2, p3, maxErr, worstIdx };
}

function maxLineDeviation(pts: readonly Point2D[]): number {
  const n = pts.length;
  if (n <= 2) return 0;
  const a = pts[0];
  const b = pts[n - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  let worst = 0;
  for (let i = 1; i < n - 1; i += 1) {
    const p = pts[i];
    const t = lenSq > 1e-9 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1) : 0;
    const d = Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
    if (d > worst) worst = d;
  }
  return worst;
}

function fitSpanSynchronizedRecursive(
  slicesByMaster: Record<string, readonly Point2D[]>,
  masterIds: readonly string[],
  refMasterId: string,
  fitTolerance: number,
  depth: number,
  outByMaster: Record<string, SyncFittedSegment[]>,
): void {
  const refPts = slicesByMaster[refMasterId];
  const n = refPts.length;
  if (n < 2) return;

  if (masterIds.every((id) => maxLineDeviation(slicesByMaster[id]) <= 0.15)) {
    for (const id of masterIds) {
      const s = slicesByMaster[id];
      outByMaster[id].push({ type: 'L', p0: s[0], p3: s[s.length - 1] });
    }
    return;
  }

  const us = chordParameterize(refPts);
  let worstErr = 0;
  let worstIdx = Math.floor(n / 2);
  const fitsByMaster: Record<string, ReturnType<typeof fitSingleCubicLeastSquares>> = {};

  for (const id of masterIds) {
    const fit = fitSingleCubicLeastSquares(slicesByMaster[id], us);
    fitsByMaster[id] = fit;
    if (fit.maxErr > worstErr) {
      worstErr = fit.maxErr;
      worstIdx = fit.worstIdx;
    }
  }

  if (worstErr <= fitTolerance || n <= 3 || depth >= 8) {
    for (const id of masterIds) {
      const f = fitsByMaster[id];
      outByMaster[id].push({
        type: 'C',
        p0: f.p0,
        p1: f.p1,
        p2: f.p2,
        p3: f.p3,
      });
    }
    return;
  }

  const split = clamp(worstIdx, 1, n - 2);
  const leftSlices: Record<string, readonly Point2D[]> = {};
  const rightSlices: Record<string, readonly Point2D[]> = {};
  for (const id of masterIds) {
    const s = slicesByMaster[id];
    leftSlices[id] = s.slice(0, split + 1);
    rightSlices[id] = s.slice(split);
  }

  fitSpanSynchronizedRecursive(leftSlices, masterIds, refMasterId, fitTolerance, depth + 1, outByMaster);
  fitSpanSynchronizedRecursive(rightSlices, masterIds, refMasterId, fitTolerance, depth + 1, outByMaster);
}

function syncSegmentsToEditableContour(
  segs: readonly SyncFittedSegment[],
  contourId: string,
  pathIndex: number,
): EditableContour {
  const nodes: EditableNode[] = segs.map((seg, i) => {
    const prevSeg = segs[(i - 1 + segs.length) % segs.length];
    const node: EditableNode = {
      id: `${contourId}_n${i}`,
      x: round2(seg.p0.x),
      y: round2(seg.p0.y),
      handleIn:
        prevSeg.type === 'C' && prevSeg.p2
          ? { x: round2(prevSeg.p2.x), y: round2(prevSeg.p2.y) }
          : null,
      handleOut:
        seg.type === 'C' && seg.p1
          ? { x: round2(seg.p1.x), y: round2(seg.p1.y) }
          : null,
      nodeType: 'corner',
    };
    node.nodeType = inferNodeType(node);
    return node;
  });

  return {
    id: contourId,
    pathIndex,
    subpathIndex: 0,
    closed: true,
    nodes,
  };
}

function syncSegmentsToSvgPath(segs: readonly SyncFittedSegment[]): string {
  if (segs.length === 0) return '';
  const parts: string[] = [`M ${round2(segs[0].p0.x)} ${round2(segs[0].p0.y)}`];
  for (const seg of segs) {
    if (seg.type === 'L') {
      parts.push(`L ${round2(seg.p3.x)} ${round2(seg.p3.y)}`);
    } else {
      const p1 = seg.p1 ?? seg.p0;
      const p2 = seg.p2 ?? seg.p3;
      parts.push(
        `C ${round2(p1.x)} ${round2(p1.y)} ${round2(p2.x)} ${round2(p2.y)} ${round2(seg.p3.x)} ${round2(seg.p3.y)}`,
      );
    }
  }
  parts.push('Z');
  return parts.join(' ');
}

/**
 * Fits synchronized cubic Bézier contours across multiple masters whose rings have
 * identical 1-to-1 point correspondence (`ringsByMaster[m][r].length === ref[r].length`).
 * Guarantees 100% identical contour count, segment count, and `L`/`C` types across all masters.
 */
export function fitSynchronizedRingsToPathStrings(
  ringsByMaster: Record<string, Point2D[][]>,
  refMasterId: string,
  options?: { fitTolerance?: number; cornerAngleDeg?: number; closedSpine?: boolean },
): SynchronizedFittedRingsResult {
  const masterIds = Object.keys(ringsByMaster);
  const refRings = ringsByMaster[refMasterId] ?? [];
  const fitTol = clamp(options?.fitTolerance ?? 1.1, 0.35, 12);
  const cornerAngleDeg = options?.cornerAngleDeg ?? 36;

  const pathStringsByMaster: Record<string, string[]> = {};
  const contoursByMaster: Record<string, EditableContour[]> = {};
  for (const id of masterIds) {
    pathStringsByMaster[id] = [];
    contoursByMaster[id] = [];
  }

  for (let rIdx = 0; rIdx < refRings.length; rIdx += 1) {
    const refRing = refRings[rIdx];
    const n = refRing.length;
    if (n < 3) continue;

    if (masterIds.some((id) => (ringsByMaster[id]?.[rIdx]?.length ?? 0) !== n)) {
      throw new Error(
        `Ring #${rIdx} point count mismatch across masters during synchronized spine fitting.`,
      );
    }

    const corners = detectRingCornerIndices(refRing, cornerAngleDeg);
    const outSegsByMaster: Record<string, SyncFittedSegment[]> = {};
    for (const id of masterIds) {
      outSegsByMaster[id] = [];
    }

    for (let c = 0; c < corners.length; c += 1) {
      const startIdx = corners[c];
      const endIdx = corners[(c + 1) % corners.length];
      const spanLen = endIdx > startIdx ? endIdx - startIdx : n - startIdx + endIdx;
      const slicesByMaster: Record<string, Point2D[]> = {};

      for (const id of masterIds) {
        const ring = ringsByMaster[id][rIdx];
        const slice: Point2D[] = [];
        for (let k = 0; k <= spanLen; k += 1) {
          slice.push(ring[(startIdx + k) % n]);
        }
        slicesByMaster[id] = slice;
      }

      fitSpanSynchronizedRecursive(
        slicesByMaster,
        masterIds,
        refMasterId,
        fitTol,
        0,
        outSegsByMaster,
      );
    }

    for (const id of masterIds) {
      const segs = outSegsByMaster[id];
      if (segs.length === 0) continue;
      pathStringsByMaster[id].push(syncSegmentsToSvgPath(segs));
      contoursByMaster[id].push(
        syncSegmentsToEditableContour(segs, `contour_sync_${id}_${rIdx}`, rIdx),
      );
    }
  }

  return { pathStringsByMaster, contoursByMaster };
}
