import type { BoundingBox } from '../types';
import {
  boundsOverlap,
  classifyWindingDirection,
  collectSamplePoints,
  computePolygonBounds,
  computeSubpathSignedArea,
  dedupePolygonPoints,
  detectPolygonSelfIntersection,
  findInteriorPoint,
  flattenSubpathToPolygon,
  isPointOnPolygonBoundary,
  isPolygonStrictlyContained,
  pointInPolygon,
  polygonsBoundariesCross,
  type Pt2,
} from './polygonTopology';
import {
  AREA_EPSILON,
  CLOSE_EPSILON,
  parseSubpaths,
  serializeSubpaths,
  type ContourRole,
  type ContourWindingInfo,
  type GlyphWindingReport,
  type ParsedSubpath,
  type PathSegment,
  type WindingDirection,
} from './subpathCodec';

/**
 * Reverses a single subpath's traversal order (`M`, `L`, `Q`, `C`, `Z`)
 * while preserving exact geometry and flipping signedArea sign.
 */
export function reverseSubpath(subpath: ParsedSubpath): ParsedSubpath {
  if (subpath.segments.length === 0) {
    return { ...subpath, segments: [] };
  }

  const directed: Array<{ fromX: number; fromY: number; seg: PathSegment }> = [];
  let cx = subpath.startX;
  let cy = subpath.startY;
  for (const seg of subpath.segments) {
    directed.push({ fromX: cx, fromY: cy, seg });
    cx = seg.x;
    cy = seg.y;
  }

  if (subpath.closed) {
    const distToStart = Math.hypot(cx - subpath.startX, cy - subpath.startY);
    if (distToStart > CLOSE_EPSILON) {
      directed.push({
        fromX: cx,
        fromY: cy,
        seg: { type: 'L', x: subpath.startX, y: subpath.startY },
      });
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

    const lastRev = reversedSegments[reversedSegments.length - 1];
    if (
      lastRev &&
      lastRev.type === 'L' &&
      Math.hypot(lastRev.x - subpath.startX, lastRev.y - subpath.startY) <= CLOSE_EPSILON &&
      reversedSegments.length > 1
    ) {
      reversedSegments.pop();
    }

    return {
      startX: subpath.startX,
      startY: subpath.startY,
      segments: reversedSegments,
      closed: true,
    };
  }

  const newStartX = cx;
  const newStartY = cy;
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

  return {
    startX: newStartX,
    startY: newStartY,
    segments: reversedSegments,
    closed: false,
  };
}

/**
 * Analyzes all contours across `normalizedPathData[]` for winding direction (`CCW` vs `CW`),
 * outer vs inner counter containment depth, and OpenType CFF/PostScript winding conflicts.
 */
export function analyzeGlyphWinding(normalizedPathData: string[]): GlyphWindingReport {
  interface RawContourEntry {
    pathIndex: number;
    subpathIndex: number;
    contourIndex: number;
    subpath: ParsedSubpath;
    polygon: Pt2[];
    bounds: BoundingBox | null;
    signedArea: number;
    direction: WindingDirection;
    isClosed: boolean;
    hasSelfIntersection: boolean;
  }

  const entries: RawContourEntry[] = [];
  let contourIndex = 0;

  for (let pIdx = 0; pIdx < normalizedPathData.length; pIdx += 1) {
    const subpaths = parseSubpaths(normalizedPathData[pIdx]);
    for (let sIdx = 0; sIdx < subpaths.length; sIdx += 1) {
      const sp = subpaths[sIdx];
      const polygon = dedupePolygonPoints(flattenSubpathToPolygon(sp));
      const bounds = computePolygonBounds(polygon);
      const signedArea = sp.closed ? computeSubpathSignedArea(sp) : 0;
      const direction = sp.closed ? classifyWindingDirection(signedArea) : 'degenerate';
      const hasSelfIntersection =
        sp.closed && polygon.length >= 4
          ? detectPolygonSelfIntersection(polygon)
          : false;

      entries.push({
        pathIndex: pIdx,
        subpathIndex: sIdx,
        contourIndex,
        subpath: sp,
        polygon,
        bounds,
        signedArea,
        direction,
        isClosed: sp.closed,
        hasSelfIntersection,
      });
      contourIndex += 1;
    }
  }

  const containedIn = entries.map(() => new Set<number>());
  const overlapsFlags = entries.map(() => false);

  for (let i = 0; i < entries.length; i += 1) {
    const a = entries[i];
    if (!a.isClosed || a.polygon.length < 3 || !a.bounds || Math.abs(a.signedArea) <= AREA_EPSILON) {
      continue;
    }
    const absA = Math.abs(a.signedArea);

    for (let j = i + 1; j < entries.length; j += 1) {
      const b = entries[j];
      if (!b.isClosed || b.polygon.length < 3 || !b.bounds || Math.abs(b.signedArea) <= AREA_EPSILON) {
        continue;
      }
      if (!boundsOverlap(a.bounds, b.bounds)) continue;

      const absB = Math.abs(b.signedArea);
      let nested = false;

      if (absB > absA + AREA_EPSILON && isPolygonStrictlyContained(a.polygon, a.bounds, b.polygon, b.bounds)) {
        containedIn[i].add(j);
        nested = true;
      } else if (
        absA > absB + AREA_EPSILON &&
        isPolygonStrictlyContained(b.polygon, b.bounds, a.polygon, a.bounds)
      ) {
        containedIn[j].add(i);
        nested = true;
      }

      if (nested) continue;

      let partiallyOverlaps = polygonsBoundariesCross(a.polygon, b.polygon);
      if (!partiallyOverlaps) {
        const samplesA = collectSamplePoints(a.polygon);
        if (
          samplesA.some(
            (p) => !isPointOnPolygonBoundary(p.x, p.y, b.polygon) && pointInPolygon(p.x, p.y, b.polygon),
          )
        ) {
          partiallyOverlaps = true;
        }
      }
      if (!partiallyOverlaps) {
        const samplesB = collectSamplePoints(b.polygon);
        if (
          samplesB.some(
            (p) => !isPointOnPolygonBoundary(p.x, p.y, a.polygon) && pointInPolygon(p.x, p.y, a.polygon),
          )
        ) {
          partiallyOverlaps = true;
        }
      }
      if (!partiallyOverlaps) {
        const interiorA = findInteriorPoint(a.polygon, a.bounds);
        if (interiorA && pointInPolygon(interiorA.x, interiorA.y, b.polygon)) {
          partiallyOverlaps = true;
        }
      }

      if (partiallyOverlaps) {
        overlapsFlags[i] = true;
        overlapsFlags[j] = true;
      }
    }
  }

  const contours: ContourWindingInfo[] = entries.map((entry, idx) => {
    if (!entry.isClosed || entry.polygon.length < 3 || !entry.bounds) {
      return {
        pathIndex: entry.pathIndex,
        subpathIndex: entry.subpathIndex,
        contourIndex: entry.contourIndex,
        isClosed: entry.isClosed,
        signedArea: entry.signedArea,
        direction: entry.direction,
        nestingDepth: 0,
        role: entry.isClosed ? 'outer' : 'open',
        expectedDirection: entry.isClosed ? 'CCW' : null,
        hasWindingConflict: false,
        overlapsOtherContour: overlapsFlags[idx],
        hasSelfIntersection: entry.hasSelfIntersection,
        bounds: entry.bounds,
      };
    }

    const nestingDepth = containedIn[idx].size;
    const role: ContourRole = nestingDepth % 2 === 1 ? 'counter' : 'outer';
    const expectedDirection: 'CCW' | 'CW' = role === 'counter' ? 'CW' : 'CCW';
    const hasWindingConflict =
      entry.direction !== 'degenerate' && entry.direction !== expectedDirection;

    return {
      pathIndex: entry.pathIndex,
      subpathIndex: entry.subpathIndex,
      contourIndex: entry.contourIndex,
      isClosed: true,
      signedArea: entry.signedArea,
      direction: entry.direction,
      nestingDepth,
      role,
      expectedDirection,
      hasWindingConflict,
      overlapsOtherContour: overlapsFlags[idx],
      hasSelfIntersection: entry.hasSelfIntersection,
      bounds: entry.bounds,
    };
  });

  const closedCount = contours.filter((c) => c.isClosed).length;
  const openCount = contours.filter((c) => !c.isClosed).length;
  const outerCount = contours.filter((c) => c.role === 'outer').length;
  const counterCount = contours.filter((c) => c.role === 'counter').length;
  const conflicts = contours.filter((c) => c.hasWindingConflict);
  const conflictCount = conflicts.length;
  const overlappingContourCount = contours.filter((c) => c.overlapsOtherContour).length;
  const selfIntersectingCount = contours.filter((c) => c.hasSelfIntersection).length;

  let issueMessage: string | null = null;
  if (conflictCount > 0) {
    const hasCounterConflict = conflicts.some((c) => c.role === 'counter');
    const hasOuterConflict = conflicts.some((c) => c.role === 'outer');
    if (hasCounterConflict && hasOuterConflict) {
      issueMessage =
        'Outer contour and inner counter winding directions conflict with OpenType conventions (expected CCW outer, CW counter).';
    } else if (hasCounterConflict) {
      issueMessage =
        'Inner counter contour shares outer CCW direction instead of CW; counter hole may fill solid in exported fonts.';
    } else {
      issueMessage =
        'Outer contour runs CW instead of OpenType CFF standard CCW.';
    }
  }

  return {
    contours,
    closedCount,
    openCount,
    outerCount,
    counterCount,
    conflictCount,
    overlappingContourCount,
    selfIntersectingCount,
    hasWindingIssues: conflictCount > 0,
    hasOverlapOrSelfIntersection: overlappingContourCount > 0 || selfIntersectingCount > 0,
    issueMessage,
  };
}

/**
 * Reverses all subpaths in `normalizedPathData[]`.
 */
export function reverseAllContours(normalizedPathData: string[]): string[] {
  return normalizedPathData.map((d) => {
    const subpaths = parseSubpaths(d);
    if (subpaths.length === 0) return d;
    return serializeSubpaths(subpaths.map(reverseSubpath));
  });
}

/**
 * Reverses a single contour identified by `(pathIndex, subpathIndex)`.
 */
export function reverseSingleContour(
  normalizedPathData: string[],
  pathIndex: number,
  subpathIndex = 0,
): string[] {
  return normalizedPathData.map((d, pIdx) => {
    if (pIdx !== pathIndex) return d;
    const subpaths = parseSubpaths(d);
    if (subpathIndex < 0 || subpathIndex >= subpaths.length) return d;
    return serializeSubpaths(
      subpaths.map((sp, sIdx) => (sIdx === subpathIndex ? reverseSubpath(sp) : sp)),
    );
  });
}
