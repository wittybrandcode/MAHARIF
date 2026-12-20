import {
  analyzeGlyphWinding,
  classifyWindingDirection,
  computeSubpathSignedArea,
  parseSubpaths,
  serializeSubpaths,
  type ParsedSubpath,
  type PathSegment,
} from '../pathGeometry';

export interface OutlineTransform {
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
}

export const IDENTITY_OUTLINE_TRANSFORM: OutlineTransform = {
  scaleX: 1,
  scaleY: 1,
  offsetX: 0,
  offsetY: 0,
};

export interface MasterOutlineInput {
  masterId: string;
  normalizedPathData: string[];
  transform?: OutlineTransform;
}

export type MasterCompatibilityIssueCode =
  | 'EMPTY_DEFAULT_MASTER'
  | 'CONTOUR_COUNT_MISMATCH'
  | 'SEGMENT_COUNT_MISMATCH'
  | 'WINDING_MISMATCH'
  | 'SEGMENT_TYPE_MISMATCH'
  | 'START_POINT_MISMATCH';

export interface MasterCompatibilityIssue {
  code: MasterCompatibilityIssueCode;
  masterId: string;
  contourIndex?: number;
  segmentIndex?: number;
  message: string;
}

export interface MasterCompatibilityRepair {
  masterId: string;
  contourIndex: number;
  action: 'reversed_winding' | 'rotated_start_point' | 'elevated_segment_type';
  detail: string;
}

export interface MasterCompatibilityOptions {
  autoRepairWinding?: boolean;
  autoRepairStartPoint?: boolean;
  allowSegmentTypePromotion?: boolean;
  /**
   * When true, also canonicalizes the default master's contour winding to CFF
   * convention (outer CCW / counter CW) via strict topology-preserving reversal
   * before aligning secondary masters (used by the Variable Font compiler).
   */
  canonicalizeDefaultWinding?: boolean;
}

export interface MasterCompatibilityReport {
  compatible: boolean;
  fallbackToStatic: boolean;
  defaultMasterId: string;
  contourCount: number;
  issues: MasterCompatibilityIssue[];
  repairs: MasterCompatibilityRepair[];
  alignedContoursByMaster: Record<string, ParsedSubpath[]>;
}

const CLOSE_EPSILON = 1e-3;

function transformSubpath(sp: ParsedSubpath, t: OutlineTransform): ParsedSubpath {
  const tx = (x: number) => x * t.scaleX + t.offsetX;
  const ty = (y: number) => y * t.scaleY + t.offsetY;
  return {
    startX: tx(sp.startX),
    startY: ty(sp.startY),
    closed: sp.closed,
    segments: sp.segments.map((seg): PathSegment => {
      if (seg.type === 'L') {
        return { type: 'L', x: tx(seg.x), y: ty(seg.y) };
      }
      if (seg.type === 'Q') {
        return { type: 'Q', cx: tx(seg.cx), cy: ty(seg.cy), x: tx(seg.x), y: ty(seg.y) };
      }
      return {
        type: 'C',
        x1: tx(seg.x1),
        y1: ty(seg.y1),
        x2: tx(seg.x2),
        y2: ty(seg.y2),
        x: tx(seg.x),
        y: ty(seg.y),
      };
    }),
  };
}

/**
 * Parses all subpaths from an array of normalized SVG `d` strings and applies
 * the glyph metric transform. Preserves exact subpath order without running
 * destructive overlap removal so Variable Font topology stays intact.
 */
export function parseMasterSubpaths(
  normalizedPathData: string[],
  transform: OutlineTransform = IDENTITY_OUTLINE_TRANSFORM,
): ParsedSubpath[] {
  const out: ParsedSubpath[] = [];
  for (const d of normalizedPathData) {
    if (!d || d.trim().length === 0) continue;
    const parsed = parseSubpaths(d);
    for (const sp of parsed) {
      if (sp.segments.length === 0) continue;
      out.push(transformSubpath(sp, transform));
    }
  }
  return out;
}

function getSubpathEndPoint(sp: ParsedSubpath): { x: number; y: number } {
  if (sp.segments.length === 0) {
    return { x: sp.startX, y: sp.startY };
  }
  const last = sp.segments[sp.segments.length - 1];
  return { x: last.x, y: last.y };
}

function needsExplicitClosingLine(sp: ParsedSubpath): boolean {
  if (sp.segments.length === 0) return false;
  const end = getSubpathEndPoint(sp);
  return Math.hypot(end.x - sp.startX, end.y - sp.startY) > CLOSE_EPSILON;
}

function appendClosingLine(sp: ParsedSubpath): ParsedSubpath {
  return {
    startX: sp.startX,
    startY: sp.startY,
    closed: true,
    segments: [...sp.segments, { type: 'L', x: sp.startX, y: sp.startY }],
  };
}

/**
 * Extracts the ordered on-curve vertices of a closed subpath (length === segments.length).
 * Vertex `i` is the start point of segment `i`.
 */
function getClosedOnCurveVertices(sp: ParsedSubpath): Array<{ x: number; y: number }> {
  const n = sp.segments.length;
  if (n === 0) return [];
  const verts: Array<{ x: number; y: number }> = [{ x: sp.startX, y: sp.startY }];
  for (let i = 0; i < n - 1; i += 1) {
    verts.push({ x: sp.segments[i].x, y: sp.segments[i].y });
  }
  return verts;
}

/**
 * Cyclically shifts a closed subpath so that segment `shift` becomes segment 0.
 * The contour geometry is mathematically unchanged; only the starting vertex index moves.
 */
export function rotateClosedSubpath(sp: ParsedSubpath, shift: number): ParsedSubpath {
  const n = sp.segments.length;
  if (n === 0) return sp;
  const k = ((shift % n) + n) % n;
  if (k === 0) return sp;

  const verts = getClosedOnCurveVertices(sp);
  const newStart = verts[k];
  const rotatedSegments: PathSegment[] = [];
  for (let i = 0; i < n; i += 1) {
    rotatedSegments.push(sp.segments[(k + i) % n]);
  }
  return {
    startX: newStart.x,
    startY: newStart.y,
    closed: true,
    segments: rotatedSegments,
  };
}

/**
 * Reverses a closed subpath with explicit closing segment while strictly preserving
 * the exact segment count `N` (never drops or appends closing segments).
 */
export function reverseClosedSubpathStrict(sp: ParsedSubpath): ParsedSubpath {
  const n = sp.segments.length;
  if (n === 0) return { ...sp, segments: [] };

  const directed: Array<{ fromX: number; fromY: number; seg: PathSegment }> = [];
  let cx = sp.startX;
  let cy = sp.startY;
  for (const seg of sp.segments) {
    directed.push({ fromX: cx, fromY: cy, seg });
    cx = seg.x;
    cy = seg.y;
  }

  const reversedSegments: PathSegment[] = [];
  for (let i = directed.length - 1; i >= 0; i -= 1) {
    const { fromX, fromY, seg } = directed[i];
    if (seg.type === 'L') {
      reversedSegments.push({ type: 'L', x: fromX, y: fromY });
    } else if (seg.type === 'Q') {
      reversedSegments.push({ type: 'Q', cx: seg.cx, cy: seg.cy, x: fromX, y: fromY });
    } else {
      reversedSegments.push({
        type: 'C',
        x1: seg.x2,
        y1: seg.y2,
        x2: seg.x1,
        y2: seg.y1,
        x: fromX,
        y: fromY,
      });
    }
  }

  const endPt = directed[directed.length - 1].seg;
  return {
    startX: endPt.x,
    startY: endPt.y,
    closed: true,
    segments: reversedSegments,
  };
}

/**
 * Promotes a line (`L`) or quadratic (`Q`) segment into an exact, geometrically identical
 * cubic Bezier (`C`) segment for degree-matched interpolation across masters.
 */
export function promoteSegmentToCubic(
  startX: number,
  startY: number,
  seg: PathSegment,
): Extract<PathSegment, { type: 'C' }> {
  if (seg.type === 'C') return seg;
  if (seg.type === 'L') {
    return {
      type: 'C',
      x1: startX + (seg.x - startX) / 3,
      y1: startY + (seg.y - startY) / 3,
      x2: startX + (2 * (seg.x - startX)) / 3,
      y2: startY + (2 * (seg.y - startY)) / 3,
      x: seg.x,
      y: seg.y,
    };
  }
  // Exact quadratic-to-cubic degree elevation
  return {
    type: 'C',
    x1: startX + (2 / 3) * (seg.cx - startX),
    y1: startY + (2 / 3) * (seg.cy - startY),
    x2: seg.x + (2 / 3) * (seg.cx - seg.x),
    y2: seg.y + (2 / 3) * (seg.cy - seg.y),
    x: seg.x,
    y: seg.y,
  };
}

function computeCyclicVertexDistanceSq(
  refVerts: Array<{ x: number; y: number }>,
  candVerts: Array<{ x: number; y: number }>,
  shift: number,
): number {
  const n = refVerts.length;
  let sum = 0;
  for (let i = 0; i < n; i += 1) {
    const a = refVerts[i];
    const b = candVerts[(i + shift) % n];
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    sum += dx * dx + dy * dy;
  }
  return sum;
}

function countSegmentTypeMismatches(
  refSegs: PathSegment[],
  candSegs: PathSegment[],
  shift: number,
): number {
  const n = refSegs.length;
  let mismatches = 0;
  for (let i = 0; i < n; i += 1) {
    if (refSegs[i].type !== candSegs[(i + shift) % n].type) {
      mismatches += 1;
    }
  }
  return mismatches;
}

/**
 * Checks topological compatibility across all masters for a single glyph, and optionally
 * auto-repairs winding mismatches, cyclic start-point phase shifts, and mixed segment degrees.
 *
 * Guarantees that if `report.compatible === true`, every master in `alignedContoursByMaster`
 * has identical contour count, identical segment count per contour, identical winding sign,
 * and identical segment command type (`L` / `Q` / `C`) at every `(contourIndex, segmentIndex)`.
 */
export function checkGlyphMasterCompatibility(
  masters: MasterOutlineInput[],
  defaultMasterId: string,
  options: MasterCompatibilityOptions = {},
): MasterCompatibilityReport {
  const autoRepairWinding = options.autoRepairWinding ?? true;
  const autoRepairStartPoint = options.autoRepairStartPoint ?? true;
  const allowSegmentTypePromotion = options.allowSegmentTypePromotion ?? true;

  const issues: MasterCompatibilityIssue[] = [];
  const repairs: MasterCompatibilityRepair[] = [];
  const rawByMaster: Record<string, ParsedSubpath[]> = {};

  for (const m of masters) {
    rawByMaster[m.masterId] = parseMasterSubpaths(
      m.normalizedPathData,
      m.transform ?? IDENTITY_OUTLINE_TRANSFORM,
    );
  }

  const defaultContours = rawByMaster[defaultMasterId];
  if (!defaultContours || defaultContours.length === 0) {
    return {
      compatible: false,
      fallbackToStatic: true,
      defaultMasterId,
      contourCount: 0,
      issues: [
        {
          code: 'EMPTY_DEFAULT_MASTER',
          masterId: defaultMasterId,
          message: `Default master "${defaultMasterId}" has no contours to interpolate.`,
        },
      ],
      repairs: [],
      alignedContoursByMaster: {},
    };
  }

  const contourCount = defaultContours.length;
  const masterIds = masters.map((m) => m.masterId);

  // 1. Verify contour count across all masters
  for (const masterId of masterIds) {
    if (masterId === defaultMasterId) continue;
    const contours = rawByMaster[masterId] ?? [];
    if (contours.length !== contourCount) {
      issues.push({
        code: 'CONTOUR_COUNT_MISMATCH',
        masterId,
        message: `Master "${masterId}" has ${contours.length} contour(s), expected ${contourCount} (default master).`,
      });
    }
  }

  if (issues.length > 0) {
    return {
      compatible: false,
      fallbackToStatic: true,
      defaultMasterId,
      contourCount,
      issues,
      repairs,
      alignedContoursByMaster: {},
    };
  }

  // 2. Normalize explicit closing segment uniformly per contour index
  const normalizedByMaster: Record<string, ParsedSubpath[]> = {};
  for (const masterId of masterIds) {
    normalizedByMaster[masterId] = [];
  }

  for (let ci = 0; ci < contourCount; ci += 1) {
    // Only add an explicit closing segment if the subpath needs one,
    // keeping segment counts identical if all masters agree on explicit vs implicit close.
    const anyNeedsClose = masterIds.some((id) => needsExplicitClosingLine(rawByMaster[id][ci]));
    const allNeedClose = masterIds.every((id) => needsExplicitClosingLine(rawByMaster[id][ci]));

    for (const id of masterIds) {
      const sp = rawByMaster[id][ci];
      if (allNeedClose) {
        normalizedByMaster[id].push(appendClosingLine(sp));
      } else if (anyNeedsClose && needsExplicitClosingLine(sp)) {
        normalizedByMaster[id].push(appendClosingLine(sp));
      } else {
        normalizedByMaster[id].push({
          ...sp,
          closed: true,
          segments: [...sp.segments],
        });
      }
    }
  }

  // 2b. Optional topology-preserving canonical CFF winding normalization on the default master:
  //     guarantees outer contours run CCW and inner counters run CW before secondary master
  //     alignment and TrueType reversal, without ever altering contour or segment counts.
  const canonicalizeDefaultWinding = options.canonicalizeDefaultWinding ?? false;
  if (autoRepairWinding && canonicalizeDefaultWinding && contourCount > 0) {
    const defaultSerialized = normalizedByMaster[defaultMasterId].map((sp) =>
      serializeSubpaths([sp]),
    );
    const defaultWindingReport = analyzeGlyphWinding(defaultSerialized);
    for (const cInfo of defaultWindingReport.contours) {
      if (!cInfo.hasWindingConflict || !cInfo.expectedDirection) continue;
      const ci = cInfo.pathIndex;
      if (ci < 0 || ci >= contourCount) continue;
      normalizedByMaster[defaultMasterId][ci] = reverseClosedSubpathStrict(
        normalizedByMaster[defaultMasterId][ci],
      );
      repairs.push({
        masterId: defaultMasterId,
        contourIndex: ci,
        action: 'reversed_winding',
        detail: `Canonicalized default master contour #${ci} (${cInfo.role}: ${cInfo.direction} -> ${cInfo.expectedDirection}) while preserving topology.`,
      });
    }
  }

  // 3. Per-contour segment count, winding direction & start-point alignment
  for (let ci = 0; ci < contourCount; ci += 1) {
    const refContour = normalizedByMaster[defaultMasterId][ci];
    const refSegCount = refContour.segments.length;
    const refWinding = classifyWindingDirection(computeSubpathSignedArea(refContour));
    const refVerts = getClosedOnCurveVertices(refContour);

    for (const masterId of masterIds) {
      if (masterId === defaultMasterId) continue;
      let cand = normalizedByMaster[masterId][ci];

      if (cand.segments.length !== refSegCount) {
        issues.push({
          code: 'SEGMENT_COUNT_MISMATCH',
          masterId,
          contourIndex: ci,
          message: `Master "${masterId}" contour #${ci} has ${cand.segments.length} segment(s), expected ${refSegCount}.`,
        });
        continue;
      }

      // Check winding direction
      const candWinding = classifyWindingDirection(computeSubpathSignedArea(cand));
      if (
        refWinding !== 'degenerate' &&
        candWinding !== 'degenerate' &&
        candWinding !== refWinding
      ) {
        if (autoRepairWinding) {
          cand = reverseClosedSubpathStrict(cand);
          repairs.push({
            masterId,
            contourIndex: ci,
            action: 'reversed_winding',
            detail: `Reversed contour #${ci} winding (${candWinding} -> ${refWinding}) to match default master.`,
          });
        } else {
          issues.push({
            code: 'WINDING_MISMATCH',
            masterId,
            contourIndex: ci,
            message: `Master "${masterId}" contour #${ci} has winding ${candWinding}, expected ${refWinding}.`,
          });
        }
      }

      // Check cyclic start-point phase shift
      const candVerts = getClosedOnCurveVertices(cand);
      const baseMismatches = countSegmentTypeMismatches(refContour.segments, cand.segments, 0);
      const baseDistSq = computeCyclicVertexDistanceSq(refVerts, candVerts, 0);

      let bestShift = 0;
      let bestMismatches = baseMismatches;
      let bestDistSq = baseDistSq;

      for (let shift = 1; shift < refSegCount; shift += 1) {
        const mismatches = countSegmentTypeMismatches(refContour.segments, cand.segments, shift);
        const distSq = computeCyclicVertexDistanceSq(refVerts, candVerts, shift);
        const betterTypes = mismatches < bestMismatches;
        const sameTypesBetterDist =
          mismatches === bestMismatches && distSq < bestDistSq * 0.999;
        if (betterTypes || sameTypesBetterDist) {
          bestShift = shift;
          bestMismatches = mismatches;
          bestDistSq = distSq;
        }
      }

      if (bestShift !== 0) {
        if (autoRepairStartPoint) {
          cand = rotateClosedSubpath(cand, bestShift);
          repairs.push({
            masterId,
            contourIndex: ci,
            action: 'rotated_start_point',
            detail: `Rotated contour #${ci} start vertex by +${bestShift} to align with default master.`,
          });
        } else if (baseMismatches > 0) {
          issues.push({
            code: 'START_POINT_MISMATCH',
            masterId,
            contourIndex: ci,
            message: `Master "${masterId}" contour #${ci} start point is phase-shifted by ${bestShift} segment(s).`,
          });
        }
      }

      normalizedByMaster[masterId][ci] = cand;
    }
  }

  if (issues.length > 0) {
    return {
      compatible: false,
      fallbackToStatic: true,
      defaultMasterId,
      contourCount,
      issues,
      repairs,
      alignedContoursByMaster: {},
    };
  }

  // 4. Synchronize segment types across all masters per (contourIndex, segmentIndex)
  for (let ci = 0; ci < contourCount; ci += 1) {
    const segCount = normalizedByMaster[defaultMasterId][ci].segments.length;
    for (let si = 0; si < segCount; si += 1) {
      const types = new Set(masterIds.map((id) => normalizedByMaster[id][ci].segments[si].type));
      if (types.size === 1) continue;

      if (!allowSegmentTypePromotion) {
        for (const id of masterIds) {
          if (id === defaultMasterId) continue;
          const refType = normalizedByMaster[defaultMasterId][ci].segments[si].type;
          const curType = normalizedByMaster[id][ci].segments[si].type;
          if (curType !== refType) {
            issues.push({
              code: 'SEGMENT_TYPE_MISMATCH',
              masterId: id,
              contourIndex: ci,
              segmentIndex: si,
              message: `Master "${id}" contour #${ci} segment #${si} is "${curType}", expected "${refType}".`,
            });
          }
        }
        continue;
      }

      // Degree-elevate every non-cubic master at (ci, si) to an exact cubic `C`
      for (const id of masterIds) {
        const sp = normalizedByMaster[id][ci];
        const seg = sp.segments[si];
        if (seg.type !== 'C') {
          const prevX = si === 0 ? sp.startX : sp.segments[si - 1].x;
          const prevY = si === 0 ? sp.startY : sp.segments[si - 1].y;
          sp.segments[si] = promoteSegmentToCubic(prevX, prevY, seg);
          repairs.push({
            masterId: id,
            contourIndex: ci,
            action: 'elevated_segment_type',
            detail: `Promoted contour #${ci} segment #${si} (${seg.type} -> C) for synchronized interpolation.`,
          });
        }
      }
    }
  }

  if (issues.length > 0) {
    return {
      compatible: false,
      fallbackToStatic: true,
      defaultMasterId,
      contourCount,
      issues,
      repairs,
      alignedContoursByMaster: {},
    };
  }

  return {
    compatible: true,
    fallbackToStatic: false,
    defaultMasterId,
    contourCount,
    issues: [],
    repairs,
    alignedContoursByMaster: normalizedByMaster,
  };
}
