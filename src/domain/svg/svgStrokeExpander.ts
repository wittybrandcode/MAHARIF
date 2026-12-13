import { analyzeGlyphWinding } from '../pathGeometry';
import { unionNormalizedPaths, unionTwoNormalizedPathGroups } from '../vector/vectorBooleanOps';
import {
  parseSvgPathToSegments,
  serializeSegments,
  type SvgPathSegment,
} from './svgShapes';

export type StrokeLineCap = 'butt' | 'round' | 'square';
export type StrokeLineJoin = 'miter' | 'round' | 'bevel';

export interface StrokeExpansionStyle {
  strokeWidth: number;
  lineCap: StrokeLineCap;
  lineJoin: StrokeLineJoin;
  miterLimit: number;
}

interface Pt {
  x: number;
  y: number;
}

const EPS = 1e-5;

function ptDist(a: Pt, b: Pt): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function roundCoord(v: number): number {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
}

function pointsToClosedPolygonPath(pts: Pt[]): string {
  if (pts.length < 3) return '';
  const cmds = [`M ${roundCoord(pts[0].x)} ${roundCoord(pts[0].y)}`];
  for (let i = 1; i < pts.length; i += 1) {
    cmds.push(`L ${roundCoord(pts[i].x)} ${roundCoord(pts[i].y)}`);
  }
  cmds.push('Z');
  return cmds.join(' ');
}

function signedArea(pts: Pt[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

function ensureCCW(pts: Pt[]): Pt[] {
  return signedArea(pts) >= 0 ? pts : pts.slice().reverse();
}

function ensureCW(pts: Pt[]): Pt[] {
  return signedArea(pts) <= 0 ? pts : pts.slice().reverse();
}

function flattenCubic(
  p0: Pt,
  p1: Pt,
  p2: Pt,
  p3: Pt,
  tolerance: number,
  depth: number,
  out: Pt[],
): void {
  const chord = ptDist(p0, p3);
  const c1x = p0.x + (p3.x - p0.x) / 3;
  const c1y = p0.y + (p3.y - p0.y) / 3;
  const c2x = p0.x + ((p3.x - p0.x) * 2) / 3;
  const c2y = p0.y + ((p3.y - p0.y) * 2) / 3;
  const err = 0.75 * Math.max(Math.hypot(p1.x - c1x, p1.y - c1y), Math.hypot(p2.x - c2x, p2.y - c2y));

  if (depth >= 8 || (err <= tolerance && chord <= 120)) {
    if (out.length === 0 || ptDist(out[out.length - 1], p3) > 1e-4) {
      out.push(p3);
    }
    return;
  }

  const m01 = { x: (p0.x + p1.x) * 0.5, y: (p0.y + p1.y) * 0.5 };
  const m12 = { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 };
  const m23 = { x: (p2.x + p3.x) * 0.5, y: (p2.y + p3.y) * 0.5 };
  const m012 = { x: (m01.x + m12.x) * 0.5, y: (m01.y + m12.y) * 0.5 };
  const m123 = { x: (m12.x + m23.x) * 0.5, y: (m12.y + m23.y) * 0.5 };
  const mid = { x: (m012.x + m123.x) * 0.5, y: (m012.y + m123.y) * 0.5 };

  flattenCubic(p0, m01, m012, mid, tolerance, depth + 1, out);
  flattenCubic(mid, m123, m23, p3, tolerance, depth + 1, out);
}

interface PolySubpath {
  points: Pt[];
  closed: boolean;
}

function flattenSegmentsToSubpaths(segments: SvgPathSegment[], tolerance: number): PolySubpath[] {
  const result: PolySubpath[] = [];
  let current: Pt[] = [];
  let closed = false;
  let cur: Pt = { x: 0, y: 0 };

  const flush = () => {
    if (current.length === 0) return;
    const deduped: Pt[] = [];
    for (const p of current) {
      if (deduped.length === 0 || ptDist(deduped[deduped.length - 1], p) > 1e-4) {
        deduped.push(p);
      }
    }
    if (closed && deduped.length > 1 && ptDist(deduped[0], deduped[deduped.length - 1]) <= 1e-4) {
      deduped.pop();
    }
    if (deduped.length >= 1) {
      result.push({ points: deduped, closed });
    }
    current = [];
    closed = false;
  };

  for (const seg of segments) {
    if (seg.type === 'M') {
      flush();
      cur = { x: seg.x, y: seg.y };
      current = [cur];
      closed = false;
    } else if (seg.type === 'L') {
      cur = { x: seg.x, y: seg.y };
      current.push(cur);
    } else if (seg.type === 'C') {
      const target = { x: seg.x, y: seg.y };
      flattenCubic(cur, { x: seg.x1, y: seg.y1 }, { x: seg.x2, y: seg.y2 }, target, tolerance, 0, current);
      cur = target;
    } else if (seg.type === 'Z') {
      closed = true;
      flush();
    }
  }
  flush();
  return result;
}

function normalizeVec(dx: number, dy: number): Pt {
  const len = Math.hypot(dx, dy);
  if (len <= EPS) return { x: 1, y: 0 };
  return { x: dx / len, y: dy / len };
}

function buildRoundArcPoints(center: Pt, startAngle: number, endAngle: number, radius: number, ccw: boolean, steps: number): Pt[] {
  let delta = endAngle - startAngle;
  if (ccw && delta < 0) delta += Math.PI * 2;
  if (!ccw && delta > 0) delta -= Math.PI * 2;
  const pts: Pt[] = [];
  for (let i = 1; i < steps; i += 1) {
    const theta = startAngle + (delta * i) / steps;
    pts.push({
      x: center.x + radius * Math.cos(theta),
      y: center.y + radius * Math.sin(theta),
    });
  }
  return pts;
}

function buildCirclePolygon(center: Pt, radius: number, segments = 24): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < segments; i += 1) {
    const theta = (Math.PI * 2 * i) / segments;
    pts.push({
      x: center.x + radius * Math.cos(theta),
      y: center.y + radius * Math.sin(theta),
    });
  }
  return pts;
}

function buildSquareCapRect(tip: Pt, outwardDir: Pt, radius: number): Pt[] {
  const left = { x: -outwardDir.y, y: outwardDir.x };
  return ensureCCW([
    { x: tip.x + left.x * radius, y: tip.y + left.y * radius },
    { x: tip.x - left.x * radius, y: tip.y - left.y * radius },
    { x: tip.x - left.x * radius + outwardDir.x * radius, y: tip.y - left.y * radius + outwardDir.y * radius },
    { x: tip.x + left.x * radius + outwardDir.x * radius, y: tip.y + left.y * radius + outwardDir.y * radius },
  ]);
}

function buildJoinPolygon(
  vertex: Pt,
  dirIn: Pt,
  dirOut: Pt,
  radius: number,
  lineJoin: StrokeLineJoin,
  miterLimit: number,
): Pt[] | null {
  const cross = dirIn.x * dirOut.y - dirIn.y * dirOut.x;
  if (Math.abs(cross) < 1e-4) {
    // Collinear or 180-degree reversal
    if (dirIn.x * dirOut.x + dirIn.y * dirOut.y < -0.999 && lineJoin === 'round') {
      return ensureCCW(buildCirclePolygon(vertex, radius, 16));
    }
    return null;
  }

  // Outer side is +normal when turning right (cross < 0), or -normal when turning left (cross > 0)
  const sign = cross < 0 ? 1 : -1;
  const n1 = { x: -dirIn.y * sign, y: dirIn.x * sign };
  const n2 = { x: -dirOut.y * sign, y: dirOut.x * sign };
  const p1 = { x: vertex.x + n1.x * radius, y: vertex.y + n1.y * radius };
  const p2 = { x: vertex.x + n2.x * radius, y: vertex.y + n2.y * radius };

  if (lineJoin === 'round') {
    const a1 = Math.atan2(n1.y, n1.x);
    const a2 = Math.atan2(n2.y, n2.x);
    const arcPts = buildRoundArcPoints(vertex, a1, a2, radius, sign < 0, 8);
    return ensureCCW([vertex, p1, ...arcPts, p2]);
  }

  if (lineJoin === 'miter') {
    const bisector = { x: n1.x + n2.x, y: n1.y + n2.y };
    const bLen = Math.hypot(bisector.x, bisector.y);
    if (bLen > EPS) {
      const cosHalf = bLen * 0.5;
      const miterRatio = 1 / Math.max(1e-6, cosHalf);
      if (miterRatio <= Math.max(1, miterLimit)) {
        const miterDist = radius * miterRatio;
        const miterPt = {
          x: vertex.x + (bisector.x / bLen) * miterDist,
          y: vertex.y + (bisector.y / bLen) * miterDist,
        };
        return ensureCCW([vertex, p1, miterPt, p2]);
      }
    }
  }

  // Bevel fallback (or bevel join directly)
  return ensureCCW([vertex, p1, p2]);
}

function buildDirectOffsetLoopsForSubpath(
  subpath: PolySubpath,
  style: StrokeExpansionStyle,
): string[] | null {
  const { points, closed } = subpath;
  const r = style.strokeWidth * 0.5;
  if (r <= EPS || points.length < 2) return null;

  const segDirs: Pt[] = [];
  const segCount = closed ? points.length : points.length - 1;
  for (let i = 0; i < segCount; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    segDirs.push(normalizeVec(b.x - a.x, b.y - a.y));
  }

  const pushSideJoin = (
    poly: Pt[],
    vertex: Pt,
    dIn: Pt,
    dOut: Pt,
    sideSign: 1 | -1,
  ) => {
    const n1 = { x: -dIn.y * sideSign, y: dIn.x * sideSign };
    const n2 = { x: -dOut.y * sideSign, y: dOut.x * sideSign };
    const p1 = { x: vertex.x + n1.x * r, y: vertex.y + n1.y * r };
    const p2 = { x: vertex.x + n2.x * r, y: vertex.y + n2.y * r };

    const cross = dIn.x * dOut.y - dIn.y * dOut.x;
    const isOuterCorner = cross * sideSign < -1e-4;
    const dot = dIn.x * dOut.x + dIn.y * dOut.y;

    if (!isOuterCorner) {
      // Inner side (or near-collinear): check simple miter or bevel intersection
      const denom = 1 + dot;
      if (denom > 0.05) {
        const bx = n1.x + n2.x;
        const by = n1.y + n2.y;
        const bLenSq = bx * bx + by * by;
        if (bLenSq > EPS) {
          const k = (2 * r) / bLenSq;
          poly.push({ x: vertex.x + bx * k, y: vertex.y + by * k });
          return;
        }
      }
      poly.push(p1, p2);
      return;
    }

    if (style.lineJoin === 'round') {
      poly.push(p1);
      const arc = buildRoundArcPoints(
        vertex,
        Math.atan2(n1.y, n1.x),
        Math.atan2(n2.y, n2.x),
        r,
        sideSign < 0,
        8,
      );
      poly.push(...arc, p2);
      return;
    }

    if (style.lineJoin === 'miter') {
      const bx = n1.x + n2.x;
      const by = n1.y + n2.y;
      const bLen = Math.hypot(bx, by);
      if (bLen > EPS) {
        const miterRatio = 1 / Math.max(1e-6, bLen * 0.5);
        if (miterRatio <= Math.max(1, style.miterLimit)) {
          poly.push({
            x: vertex.x + (bx / bLen) * (r * miterRatio),
            y: vertex.y + (by / bLen) * (r * miterRatio),
          });
          return;
        }
      }
    }

    // Bevel
    poly.push(p1, p2);
  };

  if (closed) {
    const leftLoop: Pt[] = [];
    const rightLoop: Pt[] = [];
    for (let i = 0; i < points.length; i += 1) {
      const prevDir = segDirs[(i - 1 + segDirs.length) % segDirs.length];
      const nextDir = segDirs[i];
      pushSideJoin(leftLoop, points[i], prevDir, nextDir, 1);
      pushSideJoin(rightLoop, points[i], prevDir, nextDir, -1);
    }
    const areaL = Math.abs(signedArea(leftLoop));
    const areaR = Math.abs(signedArea(rightLoop));
    const outerPts = areaL >= areaR ? leftLoop : rightLoop;
    const innerPts = areaL >= areaR ? rightLoop : leftLoop;
    const candidates: string[] = [];
    if (outerPts.length >= 3 && Math.max(areaL, areaR) > 1e-2) {
      candidates.push(pointsToClosedPolygonPath(ensureCCW(outerPts)));
    }
    if (innerPts.length >= 3 && Math.min(areaL, areaR) > 1e-2) {
      candidates.push(pointsToClosedPolygonPath(ensureCW(innerPts)));
    }
    if (candidates.length === 0) return null;
    const winding = analyzeGlyphWinding(candidates);
    if (winding.selfIntersectingCount === 0 && winding.overlappingContourCount === 0) {
      return candidates;
    }
    return null;
  }

  // Open subpath direct ribbon loop: left side forward + end cap + right side backward + start cap
  const loop: Pt[] = [];
  const d0 = segDirs[0];
  const dEnd = segDirs[segDirs.length - 1];
  const n0Left = { x: -d0.y, y: d0.x };
  const nEndLeft = { x: -dEnd.y, y: dEnd.x };

  // Start point left offset
  if (style.lineCap === 'square') {
    loop.push({
      x: points[0].x + n0Left.x * r - d0.x * r,
      y: points[0].y + n0Left.y * r - d0.y * r,
    });
  } else {
    loop.push({
      x: points[0].x + n0Left.x * r,
      y: points[0].y + n0Left.y * r,
    });
  }

  // Interior vertices left side
  for (let i = 1; i < points.length - 1; i += 1) {
    pushSideJoin(loop, points[i], segDirs[i - 1], segDirs[i], 1);
  }

  // End point + end cap
  const pEnd = points[points.length - 1];
  const pEndLeft = { x: pEnd.x + nEndLeft.x * r, y: pEnd.y + nEndLeft.y * r };
  const pEndRight = { x: pEnd.x - nEndLeft.x * r, y: pEnd.y - nEndLeft.y * r };
  if (style.lineCap === 'square') {
    loop.push(
      { x: pEndLeft.x + dEnd.x * r, y: pEndLeft.y + dEnd.y * r },
      { x: pEndRight.x + dEnd.x * r, y: pEndRight.y + dEnd.y * r },
    );
  } else if (style.lineCap === 'round') {
    loop.push(pEndLeft);
    const arc = buildRoundArcPoints(
      pEnd,
      Math.atan2(nEndLeft.y, nEndLeft.x),
      Math.atan2(-nEndLeft.y, -nEndLeft.x),
      r,
      false,
      10,
    );
    loop.push(...arc, pEndRight);
  } else {
    loop.push(pEndLeft, pEndRight);
  }

  // Interior vertices right side (walking backward)
  for (let i = points.length - 2; i >= 1; i -= 1) {
    const revIn = { x: -segDirs[i].x, y: -segDirs[i].y };
    const revOut = { x: -segDirs[i - 1].x, y: -segDirs[i - 1].y };
    pushSideJoin(loop, points[i], revIn, revOut, 1);
  }

  // Start point right offset + start cap
  const pStartRight = { x: points[0].x - n0Left.x * r, y: points[0].y - n0Left.y * r };
  if (style.lineCap === 'square') {
    loop.push({
      x: pStartRight.x - d0.x * r,
      y: pStartRight.y - d0.y * r,
    });
  } else if (style.lineCap === 'round') {
    loop.push(pStartRight);
    const arc = buildRoundArcPoints(
      points[0],
      Math.atan2(-n0Left.y, -n0Left.x),
      Math.atan2(n0Left.y, n0Left.x),
      r,
      false,
      10,
    );
    loop.push(...arc);
  } else {
    loop.push(pStartRight);
  }

  const dStr = pointsToClosedPolygonPath(loop);
  if (!dStr) return null;
  const winding = analyzeGlyphWinding([dStr]);
  if (winding.selfIntersectingCount === 0 && winding.overlappingContourCount === 0) {
    return [dStr];
  }
  return null;
}

function buildUnionPiecesForSubpath(subpath: PolySubpath, style: StrokeExpansionStyle): string[] {
  const r = style.strokeWidth * 0.5;
  if (r <= EPS || subpath.points.length === 0) return [];

  if (subpath.points.length === 1) {
    if (style.lineCap === 'round') {
      return [pointsToClosedPolygonPath(ensureCCW(buildCirclePolygon(subpath.points[0], r, 24)))];
    }
    if (style.lineCap === 'square') {
      const p = subpath.points[0];
      return [
        pointsToClosedPolygonPath([
          { x: p.x - r, y: p.y - r },
          { x: p.x + r, y: p.y - r },
          { x: p.x + r, y: p.y + r },
          { x: p.x - r, y: p.y + r },
        ]),
      ];
    }
    return [];
  }

  // Fast exact clean-path path when no self-overlap or foldover exists
  const direct = buildDirectOffsetLoopsForSubpath(subpath, style);
  if (direct) {
    return direct;
  }

  // Fallback for tight bends or self-intersecting strokes: build convex CCW segment quads + joins + caps, then Boolean Union
  const pieces: string[] = [];
  const { points, closed } = subpath;
  const segCount = closed ? points.length : points.length - 1;
  const dirs: Pt[] = [];

  for (let i = 0; i < segCount; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const d = normalizeVec(b.x - a.x, b.y - a.y);
    dirs.push(d);
    const left = { x: -d.y * r, y: d.x * r };
    const quad = ensureCCW([
      { x: a.x - left.x, y: a.y - left.y },
      { x: b.x - left.x, y: b.y - left.y },
      { x: b.x + left.x, y: b.y + left.y },
      { x: a.x + left.x, y: a.y + left.y },
    ]);
    pieces.push(pointsToClosedPolygonPath(quad));
  }

  const joinStart = closed ? 0 : 1;
  const joinEnd = closed ? points.length : points.length - 1;
  for (let i = joinStart; i < joinEnd; i += 1) {
    const prevDir = dirs[(i - 1 + dirs.length) % dirs.length];
    const nextDir = dirs[i];
    const join = buildJoinPolygon(points[i], prevDir, nextDir, r, style.lineJoin, style.miterLimit);
    if (join) {
      pieces.push(pointsToClosedPolygonPath(join));
    }
  }

  if (!closed && dirs.length > 0) {
    const first = points[0];
    const last = points[points.length - 1];
    const d0 = dirs[0];
    const dLast = dirs[dirs.length - 1];
    if (style.lineCap === 'round') {
      pieces.push(pointsToClosedPolygonPath(ensureCCW(buildCirclePolygon(first, r, 16))));
      pieces.push(pointsToClosedPolygonPath(ensureCCW(buildCirclePolygon(last, r, 16))));
    } else if (style.lineCap === 'square') {
      pieces.push(pointsToClosedPolygonPath(buildSquareCapRect(first, { x: -d0.x, y: -d0.y }, r)));
      pieces.push(pointsToClosedPolygonPath(buildSquareCapRect(last, dLast, r)));
    }
  }

  const validPieces = pieces.filter(Boolean);
  if (validPieces.length <= 1) return validPieces;
  return unionNormalizedPaths(validPieces).normalizedPathData;
}

/**
 * Expands SVG stroked subpaths into closed `nonzero` vector contour segments matching
 * SVG `stroke-width`, `stroke-linecap`, `stroke-linejoin`, and `stroke-miterlimit`.
 */
export function expandStrokeSegments(
  segments: SvgPathSegment[],
  style: StrokeExpansionStyle,
): SvgPathSegment[] {
  if (!Number.isFinite(style.strokeWidth) || style.strokeWidth <= EPS || segments.length === 0) {
    return [];
  }

  const flatnessTol = Math.max(0.08, Math.min(0.35, style.strokeWidth * 0.02));
  const subpaths = flattenSegmentsToSubpaths(segments, flatnessTol);
  if (subpaths.length === 0) return [];

  const allExpandedPaths: string[] = [];
  for (const sp of subpaths) {
    const paths = buildUnionPiecesForSubpath(sp, style);
    allExpandedPaths.push(...paths);
  }

  if (allExpandedPaths.length === 0) return [];
  const merged =
    subpaths.length > 1 && allExpandedPaths.length > 1
      ? unionNormalizedPaths(allExpandedPaths).normalizedPathData
      : allExpandedPaths;

  const combinedSegments: SvgPathSegment[] = [];
  for (const d of merged) {
    const parsed = parseSvgPathToSegments(d);
    combinedSegments.push(...parsed.segments);
  }
  return combinedSegments;
}

/**
 * Combines a filled outline (`fillSegments`, if filled) and an expanded stroke outline
 * (`expandedStrokeSegments`) into a unified closed contour path sequence.
 */
export function mergeFillAndExpandedStroke(
  fillSegments: SvgPathSegment[] | null,
  expandedStrokeSegments: SvgPathSegment[],
  fillRule: 'nonzero' | 'evenodd' = 'nonzero',
): SvgPathSegment[] {
  if (!fillSegments || fillSegments.length === 0) {
    return expandedStrokeSegments;
  }
  if (expandedStrokeSegments.length === 0) {
    return fillSegments;
  }
  const fillD = serializeSegments(fillSegments);
  const strokeD = serializeSegments(expandedStrokeSegments);
  const united = unionTwoNormalizedPathGroups(fillD, strokeD, fillRule, 'nonzero').normalizedPathData;
  const out: SvgPathSegment[] = [];
  for (const d of united) {
    out.push(...parseSvgPathToSegments(d).segments);
  }
  return out;
}
