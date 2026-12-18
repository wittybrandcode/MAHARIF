import type { ParsedSubpath } from '../pathGeometry';
import {
  computeCubicToQuadraticStepCount,
  convertCubicToQuadraticFixedSteps,
  type CubicCurveSegment,
  type TtfContourPoint,
} from '../sfnt/ttfOutlineWriter';
import { reverseClosedSubpathStrict } from './masterCompatibility';

export interface SynchronizedQuadOptions {
  /** Approximation tolerance in font units (default 1.0u). */
  tolerance?: number;
  /** Maximum quadratic subdivisions per cubic segment (default 8). */
  maxSteps?: number;
  /**
   * Reverse CFF-convention subpaths (outer CCW / inner CW) into TrueType winding
   * (outer CW / inner CCW) uniformly across all masters (default true).
   */
  reverseToTrueTypeWinding?: boolean;
  /** Round converted TrueType coordinates to integers (default true). */
  roundCoordinates?: boolean;
}

export interface SynchronizedMasterOutlines {
  contoursByMaster: Record<string, TtfContourPoint[][]>;
  contourCount: number;
  totalPoints: number;
  pointsPerContour: number[];
  /**
   * TrueType `OVERLAP_SIMPLE (0x40)` flag recommendation: true whenever a variable
   * glyph has multiple contours (kept un-unioned to preserve master point topology).
   */
  hasOverlap: boolean;
  /** Locked subdivision counts used for each cubic segment across masters. */
  lockedCubicSteps: number[];
}

export interface TrueTypeTopologyCheckResult {
  ok: boolean;
  error: string | null;
}

/**
 * Verifies that every master in a converted TrueType contour set has the exact
 * same contour count, point count per contour, and `onCurve` flag bitmask.
 */
export function verifyTrueTypeContourTopologyMatch(
  contoursByMaster: Record<string, TtfContourPoint[][]>,
): TrueTypeTopologyCheckResult {
  const masterIds = Object.keys(contoursByMaster);
  if (masterIds.length <= 1) return { ok: true, error: null };

  const refId = masterIds[0];
  const refContours = contoursByMaster[refId];

  for (let m = 1; m < masterIds.length; m += 1) {
    const id = masterIds[m];
    const candContours = contoursByMaster[id];
    if (candContours.length !== refContours.length) {
      return {
        ok: false,
        error: `Master "${id}" has ${candContours.length} TrueType contours, expected ${refContours.length}.`,
      };
    }
    for (let ci = 0; ci < refContours.length; ci += 1) {
      const refPts = refContours[ci];
      const candPts = candContours[ci];
      if (candPts.length !== refPts.length) {
        return {
          ok: false,
          error: `Master "${id}" contour #${ci} has ${candPts.length} points, expected ${refPts.length}.`,
        };
      }
      for (let pi = 0; pi < refPts.length; pi += 1) {
        if (candPts[pi].onCurve !== refPts[pi].onCurve) {
          return {
            ok: false,
            error: `Master "${id}" contour #${ci} point #${pi} has onCurve=${candPts[pi].onCurve}, expected ${refPts[pi].onCurve}.`,
          };
        }
      }
    }
  }

  return { ok: true, error: null };
}

/**
 * Converts aligned multi-master cubic/quadratic/line contours into TrueType quadratic
 * contours with synchronized subdivision counts (`chosenN = max(n_m0, ..., n_mk)`).
 *
 * Eliminates the "Adaptive Cubic->Quadratic Trap" by guaranteeing 100% identical
 * contour counts, point counts, and `onCurve` flags across every master.
 */
export function convertMasterContoursSynchronized(
  alignedContoursByMaster: Record<string, ParsedSubpath[]>,
  options: SynchronizedQuadOptions = {},
): SynchronizedMasterOutlines {
  const tolerance = options.tolerance ?? 1.0;
  const maxSteps = options.maxSteps ?? 8;
  const reverseToTrueTypeWinding = options.reverseToTrueTypeWinding ?? true;
  const roundCoordinates = options.roundCoordinates ?? true;

  const masterIds = Object.keys(alignedContoursByMaster);
  if (masterIds.length === 0) {
    return {
      contoursByMaster: {},
      contourCount: 0,
      totalPoints: 0,
      pointsPerContour: [],
      hasOverlap: false,
      lockedCubicSteps: [],
    };
  }

  const fmtCoord = (v: number) => (roundCoordinates ? Math.round(v) : v);

  // Reverse uniformly across all masters when converting CFF -> TrueType winding
  const workingByMaster: Record<string, ParsedSubpath[]> = {};
  for (const id of masterIds) {
    workingByMaster[id] = alignedContoursByMaster[id].map((sp) =>
      reverseToTrueTypeWinding ? reverseClosedSubpathStrict(sp) : sp,
    );
  }

  const refContours = workingByMaster[masterIds[0]];
  const contourCount = refContours.length;
  const contoursByMaster: Record<string, TtfContourPoint[][]> = {};
  for (const id of masterIds) {
    contoursByMaster[id] = [];
  }

  const lockedCubicSteps: number[] = [];
  const pointsPerContour: number[] = [];
  let totalPoints = 0;

  for (let ci = 0; ci < contourCount; ci += 1) {
    const segCount = refContours[ci].segments.length;
    if (segCount === 0) continue;

    // Emit points for every segment without conditional deduplication across masters.
    // Because closed contours finish back at (startX, startY), rotating the final on-curve
    // point to index 0 produces the exact canonical TrueType closed point sequence.
    const emittedByMaster: Record<string, TtfContourPoint[]> = {};
    const curPosByMaster: Record<string, { x: number; y: number }> = {};

    for (const id of masterIds) {
      const sp = workingByMaster[id][ci];
      emittedByMaster[id] = [];
      curPosByMaster[id] = { x: sp.startX, y: sp.startY };
    }

    for (let si = 0; si < segCount; si += 1) {
      const refSeg = refContours[ci].segments[si];

      if (refSeg.type === 'L') {
        for (const id of masterIds) {
          const seg = workingByMaster[id][ci].segments[si];
          emittedByMaster[id].push({
            x: fmtCoord(seg.x),
            y: fmtCoord(seg.y),
            onCurve: true,
          });
          curPosByMaster[id] = { x: seg.x, y: seg.y };
        }
      } else if (refSeg.type === 'Q') {
        for (const id of masterIds) {
          const seg = workingByMaster[id][ci].segments[si];
          if (seg.type !== 'Q') {
            throw new Error(`Expected synchronized Q segment on master "${id}" contour #${ci} seg #${si}.`);
          }
          emittedByMaster[id].push({
            x: fmtCoord(seg.cx),
            y: fmtCoord(seg.cy),
            onCurve: false,
          });
          emittedByMaster[id].push({
            x: fmtCoord(seg.x),
            y: fmtCoord(seg.y),
            onCurve: true,
          });
          curPosByMaster[id] = { x: seg.x, y: seg.y };
        }
      } else {
        // Synchronized cubic -> quadratic: compute max required step count across ALL masters
        let chosenN = 1;
        const cubicsByMaster: Record<string, CubicCurveSegment> = {};

        for (const id of masterIds) {
          const seg = workingByMaster[id][ci].segments[si];
          if (seg.type !== 'C') {
            throw new Error(`Expected synchronized C segment on master "${id}" contour #${ci} seg #${si}.`);
          }
          const cur = curPosByMaster[id];
          const cubic: CubicCurveSegment = {
            x0: cur.x,
            y0: cur.y,
            x1: seg.x1,
            y1: seg.y1,
            x2: seg.x2,
            y2: seg.y2,
            x3: seg.x,
            y3: seg.y,
          };
          cubicsByMaster[id] = cubic;
          const needed = computeCubicToQuadraticStepCount(cubic, tolerance, maxSteps);
          if (needed > chosenN) chosenN = needed;
        }

        lockedCubicSteps.push(chosenN);

        for (const id of masterIds) {
          const cubic = cubicsByMaster[id];
          const quads = convertCubicToQuadraticFixedSteps(cubic, chosenN);
          for (const q of quads) {
            emittedByMaster[id].push({
              x: fmtCoord(q.cx),
              y: fmtCoord(q.cy),
              onCurve: false,
            });
            emittedByMaster[id].push({
              x: fmtCoord(q.x),
              y: fmtCoord(q.y),
              onCurve: true,
            });
          }
          curPosByMaster[id] = { x: cubic.x3, y: cubic.y3 };
        }
      }
    }

    // Rotate the closing on-curve point (which equals startX, startY) to index 0 uniformly
    let contourLen = 0;
    for (const id of masterIds) {
      const pts = emittedByMaster[id];
      if (pts.length > 0) {
        const last = pts.pop()!;
        pts.unshift(last);
      }
      contoursByMaster[id].push(pts);
      contourLen = pts.length;
    }
    pointsPerContour.push(contourLen);
    totalPoints += contourLen;
  }

  const check = verifyTrueTypeContourTopologyMatch(contoursByMaster);
  if (!check.ok) {
    throw new Error(`Internal synchronized quadratic converter invariant failed: ${check.error}`);
  }

  return {
    contoursByMaster,
    contourCount: pointsPerContour.length,
    totalPoints,
    pointsPerContour,
    hasOverlap: pointsPerContour.length > 1,
    lockedCubicSteps,
  };
}
