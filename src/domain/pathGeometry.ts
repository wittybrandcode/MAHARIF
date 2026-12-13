import type { BoundingBox, GlyphDefinition } from './types';

export type WindingDirection = 'CCW' | 'CW' | 'degenerate';
export type ContourRole = 'outer' | 'counter' | 'open';

export type PathSegment =
  | { type: 'L'; x: number; y: number }
  | { type: 'Q'; cx: number; cy: number; x: number; y: number }
  | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number };

export interface ParsedSubpath {
  startX: number;
  startY: number;
  segments: PathSegment[];
  closed: boolean;
}

export interface ContourWindingInfo {
  pathIndex: number;
  subpathIndex: number;
  contourIndex: number;
  isClosed: boolean;
  signedArea: number;
  direction: WindingDirection;
  nestingDepth: number;
  role: ContourRole;
  expectedDirection: 'CCW' | 'CW' | null;
  hasWindingConflict: boolean;
  overlapsOtherContour: boolean;
  hasSelfIntersection: boolean;
  bounds: BoundingBox | null;
}

export interface GlyphWindingReport {
  contours: ContourWindingInfo[];
  closedCount: number;
  openCount: number;
  outerCount: number;
  counterCount: number;
  conflictCount: number;
  overlappingContourCount: number;
  selfIntersectingCount: number;
  hasWindingIssues: boolean;
  hasOverlapOrSelfIntersection: boolean;
  issueMessage: string | null;
}

export interface PreparedFontExportPaths {
  normalizedPathData: string[];
  report: GlyphWindingReport;
  fixedWindingCount: number;
  closedOpenCount: number;
  droppedDegenerateCount: number;
}

const TOKEN_REGEX = /([a-zA-Z])|([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/g;
const CURVE_STEPS = 24;
const CLOSE_EPSILON = 1e-3;
const AREA_EPSILON = 1e-2;

function fmt(n: number): string {
  const rounded = Math.round(n * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/**
 * Parses an SVG path `d` string supporting M/m, L/l, H/h, V/v, Q/q, T/t, C/c, S/s, and Z/z
 * into normalized absolute subpaths with L, Q, and C segments.
 */
export function parseSubpaths(d: string): ParsedSubpath[] {
  const tokens: string[] = [];
  let match: RegExpExecArray | null;
  TOKEN_REGEX.lastIndex = 0;
  while ((match = TOKEN_REGEX.exec(d)) !== null) {
    tokens.push(match[0]);
  }
  if (tokens.length === 0) return [];

  const subpaths: ParsedSubpath[] = [];
  let current: ParsedSubpath | null = null;
  let curX = 0;
  let curY = 0;
  let startX = 0;
  let startY = 0;
  let lastCmd = '';
  let lastQuadCtrl: { x: number; y: number } | null = null;
  let lastCubicCtrl: { x: number; y: number } | null = null;

  const isCommand = (tok: string | undefined) =>
    Boolean(tok && /^[a-zA-Z]$/.test(tok));

  const readNum = (idx: { i: number }): number => {
    const val = Number(tokens[idx.i]);
    idx.i += 1;
    return Number.isFinite(val) ? val : 0;
  };

  const createSubpath = (x: number, y: number): ParsedSubpath => {
    const sp: ParsedSubpath = { startX: x, startY: y, segments: [], closed: false };
    subpaths.push(sp);
    return sp;
  };

  const idx = { i: 0 };
  while (idx.i < tokens.length) {
    let cmd = tokens[idx.i];
    if (isCommand(cmd)) {
      idx.i += 1;
    } else {
      cmd = lastCmd;
      if (!cmd) {
        idx.i += 1;
        continue;
      }
    }

    const upper = cmd.toUpperCase();
    const isRel = cmd !== upper;

    if (upper === 'M') {
      let firstPair = true;
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        const nx = readNum(idx) + (isRel ? curX : 0);
        const ny = readNum(idx) + (isRel ? curY : 0);
        if (firstPair) {
          startX = nx;
          startY = ny;
          curX = nx;
          curY = ny;
          current = createSubpath(nx, ny);
          firstPair = false;
        } else {
          if (!current) current = createSubpath(curX, curY);
          current.segments.push({ type: 'L', x: nx, y: ny });
          curX = nx;
          curY = ny;
        }
        lastQuadCtrl = null;
        lastCubicCtrl = null;
      }
      lastCmd = isRel ? 'l' : 'L';
      continue;
    }

    if (upper === 'Z') {
      if (current) {
        current.closed = true;
      }
      curX = startX;
      curY = startY;
      lastQuadCtrl = null;
      lastCubicCtrl = null;
      lastCmd = upper;
      continue;
    }

    if (!current) {
      current = createSubpath(curX, curY);
    }

    if (upper === 'L') {
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        const nx = readNum(idx) + (isRel ? curX : 0);
        const ny = readNum(idx) + (isRel ? curY : 0);
        current.segments.push({ type: 'L', x: nx, y: ny });
        curX = nx;
        curY = ny;
      }
      lastQuadCtrl = null;
      lastCubicCtrl = null;
    } else if (upper === 'H') {
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        const nx = readNum(idx) + (isRel ? curX : 0);
        current.segments.push({ type: 'L', x: nx, y: curY });
        curX = nx;
      }
      lastQuadCtrl = null;
      lastCubicCtrl = null;
    } else if (upper === 'V') {
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        const ny = readNum(idx) + (isRel ? curY : 0);
        current.segments.push({ type: 'L', x: curX, y: ny });
        curY = ny;
      }
      lastQuadCtrl = null;
      lastCubicCtrl = null;
    } else if (upper === 'Q') {
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        const cx: number = readNum(idx) + (isRel ? curX : 0);
        const cy: number = readNum(idx) + (isRel ? curY : 0);
        const x: number = readNum(idx) + (isRel ? curX : 0);
        const y: number = readNum(idx) + (isRel ? curY : 0);
        current.segments.push({ type: 'Q', cx, cy, x, y });
        lastQuadCtrl = { x: cx, y: cy };
        lastCubicCtrl = null;
        curX = x;
        curY = y;
      }
    } else if (upper === 'T') {
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        const cx: number = lastQuadCtrl ? 2 * curX - lastQuadCtrl.x : curX;
        const cy: number = lastQuadCtrl ? 2 * curY - lastQuadCtrl.y : curY;
        const x: number = readNum(idx) + (isRel ? curX : 0);
        const y: number = readNum(idx) + (isRel ? curY : 0);
        current.segments.push({ type: 'Q', cx, cy, x, y });
        lastQuadCtrl = { x: cx, y: cy };
        lastCubicCtrl = null;
        curX = x;
        curY = y;
      }
    } else if (upper === 'C') {
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        const x1: number = readNum(idx) + (isRel ? curX : 0);
        const y1: number = readNum(idx) + (isRel ? curY : 0);
        const x2: number = readNum(idx) + (isRel ? curX : 0);
        const y2: number = readNum(idx) + (isRel ? curY : 0);
        const x: number = readNum(idx) + (isRel ? curX : 0);
        const y: number = readNum(idx) + (isRel ? curY : 0);
        current.segments.push({ type: 'C', x1, y1, x2, y2, x, y });
        lastCubicCtrl = { x: x2, y: y2 };
        lastQuadCtrl = null;
        curX = x;
        curY = y;
      }
    } else if (upper === 'S') {
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        const x1: number = lastCubicCtrl ? 2 * curX - lastCubicCtrl.x : curX;
        const y1: number = lastCubicCtrl ? 2 * curY - lastCubicCtrl.y : curY;
        const x2: number = readNum(idx) + (isRel ? curX : 0);
        const y2: number = readNum(idx) + (isRel ? curY : 0);
        const x: number = readNum(idx) + (isRel ? curX : 0);
        const y: number = readNum(idx) + (isRel ? curY : 0);
        current.segments.push({ type: 'C', x1, y1, x2, y2, x, y });
        lastCubicCtrl = { x: x2, y: y2 };
        lastQuadCtrl = null;
        curX = x;
        curY = y;
      }
    } else {
      // Skip unknown tokens safely
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        idx.i += 1;
      }
    }

    lastCmd = cmd;
  }

  return subpaths;
}

export function serializeSubpaths(subpaths: ParsedSubpath[]): string {
  return subpaths
    .map((sp) => {
      const parts: string[] = [`M ${fmt(sp.startX)} ${fmt(sp.startY)}`];
      for (const seg of sp.segments) {
        if (seg.type === 'L') {
          parts.push(`L ${fmt(seg.x)} ${fmt(seg.y)}`);
        } else if (seg.type === 'Q') {
          parts.push(`Q ${fmt(seg.cx)} ${fmt(seg.cy)} ${fmt(seg.x)} ${fmt(seg.y)}`);
        } else {
          parts.push(
            `C ${fmt(seg.x1)} ${fmt(seg.y1)} ${fmt(seg.x2)} ${fmt(seg.y2)} ${fmt(seg.x)} ${fmt(seg.y)}`,
          );
        }
      }
      if (sp.closed) {
        parts.push('Z');
      }
      return parts.join(' ');
    })
    .join(' ');
}

function flattenSubpathToPolygon(subpath: ParsedSubpath): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [{ x: subpath.startX, y: subpath.startY }];
  let curX = subpath.startX;
  let curY = subpath.startY;

  for (const seg of subpath.segments) {
    if (seg.type === 'L') {
      pts.push({ x: seg.x, y: seg.y });
      curX = seg.x;
      curY = seg.y;
    } else if (seg.type === 'Q') {
      for (let step = 1; step <= CURVE_STEPS; step += 1) {
        const t = step / CURVE_STEPS;
        const mt = 1 - t;
        pts.push({
          x: mt * mt * curX + 2 * mt * t * seg.cx + t * t * seg.x,
          y: mt * mt * curY + 2 * mt * t * seg.cy + t * t * seg.y,
        });
      }
      curX = seg.x;
      curY = seg.y;
    } else {
      for (let step = 1; step <= CURVE_STEPS; step += 1) {
        const t = step / CURVE_STEPS;
        const mt = 1 - t;
        pts.push({
          x:
            mt * mt * mt * curX +
            3 * mt * mt * t * seg.x1 +
            3 * mt * t * t * seg.x2 +
            t * t * t * seg.x,
          y:
            mt * mt * mt * curY +
            3 * mt * mt * t * seg.y1 +
            3 * mt * t * t * seg.y2 +
            t * t * t * seg.y,
        });
      }
      curX = seg.x;
      curY = seg.y;
    }
  }

  return pts;
}

/**
 * Computes the signed area of a subpath in Y-up font coordinates.
 * Positive (> 0) = Counter-Clockwise (CCW, standard OpenType/CFF outer contour).
 * Negative (< 0) = Clockwise (CW, standard OpenType/CFF inner counter/hole).
 */
export function computeSubpathSignedArea(subpath: ParsedSubpath): number {
  const pts = flattenSubpathToPolygon(subpath);
  if (pts.length < 3) return 0;

  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function classifyWindingDirection(signedArea: number): WindingDirection {
  if (Math.abs(signedArea) <= AREA_EPSILON) return 'degenerate';
  return signedArea > 0 ? 'CCW' : 'CW';
}

function computePolygonBounds(pts: Array<{ x: number; y: number }>): BoundingBox | null {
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

function pointInPolygon(px: number, py: number, polygon: Array<{ x: number; y: number }>): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersects =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

type Pt2 = { x: number; y: number };

function dedupePolygonPoints(pts: Pt2[], eps = 1e-4): Pt2[] {
  const out: Pt2[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > eps) {
      out.push(p);
    }
  }
  if (out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= eps) {
      out.pop();
    }
  }
  return out;
}

function pointToSegmentDistSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    const ux = px - ax;
    const uy = py - ay;
    return ux * ux + uy * uy;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  const ex = px - projX;
  const ey = py - projY;
  return ex * ex + ey * ey;
}

function isPointOnPolygonBoundary(px: number, py: number, polygon: Pt2[], tolSq = 0.01): boolean {
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    if (pointToSegmentDistSq(px, py, a.x, a.y, b.x, b.y) <= tolSq) {
      return true;
    }
  }
  return false;
}

function boundsOverlap(a: BoundingBox, b: BoundingBox, pad = 0.5): boolean {
  return (
    a.minX <= b.maxX + pad &&
    a.maxX >= b.minX - pad &&
    a.minY <= b.maxY + pad &&
    a.maxY >= b.minY - pad
  );
}

function segmentsProperlyIntersect(a1: Pt2, a2: Pt2, b1: Pt2, b2: Pt2, eps = 1e-5): boolean {
  if (
    Math.max(a1.x, a2.x) < Math.min(b1.x, b2.x) - eps ||
    Math.max(b1.x, b2.x) < Math.min(a1.x, a2.x) - eps ||
    Math.max(a1.y, a2.y) < Math.min(b1.y, b2.y) - eps ||
    Math.max(b1.y, b2.y) < Math.min(a1.y, a2.y) - eps
  ) {
    return false;
  }

  const cross = (ox: number, oy: number, ax: number, ay: number, bx: number, by: number) =>
    (ax - ox) * (by - oy) - (ay - oy) * (bx - ox);

  const o1 = cross(a1.x, a1.y, a2.x, a2.y, b1.x, b1.y);
  const o2 = cross(a1.x, a1.y, a2.x, a2.y, b2.x, b2.y);
  const o3 = cross(b1.x, b1.y, b2.x, b2.y, a1.x, a1.y);
  const o4 = cross(b1.x, b1.y, b2.x, b2.y, a2.x, a2.y);

  return (
    ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
    ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))
  );
}

function polygonsBoundariesCross(polyA: Pt2[], polyB: Pt2[]): boolean {
  for (let i = 0; i < polyA.length; i += 1) {
    const a1 = polyA[i];
    const a2 = polyA[(i + 1) % polyA.length];
    const minAx = Math.min(a1.x, a2.x);
    const maxAx = Math.max(a1.x, a2.x);
    const minAy = Math.min(a1.y, a2.y);
    const maxAy = Math.max(a1.y, a2.y);

    for (let j = 0; j < polyB.length; j += 1) {
      const b1 = polyB[j];
      const b2 = polyB[(j + 1) % polyB.length];
      if (
        maxAx < Math.min(b1.x, b2.x) - 1e-4 ||
        Math.max(b1.x, b2.x) < minAx - 1e-4 ||
        maxAy < Math.min(b1.y, b2.y) - 1e-4 ||
        Math.max(b1.y, b2.y) < minAy - 1e-4
      ) {
        continue;
      }
      if (segmentsProperlyIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }
  return false;
}

function collectSamplePoints(pts: Pt2[]): Pt2[] {
  const samples: Pt2[] = [];
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    samples.push(a);
    samples.push({ x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 });
  }
  return samples;
}

function isPolygonStrictlyContained(
  innerPts: Pt2[],
  innerBounds: BoundingBox,
  outerPts: Pt2[],
  outerBounds: BoundingBox,
): boolean {
  if (
    innerBounds.minX < outerBounds.minX - 0.5 ||
    innerBounds.maxX > outerBounds.maxX + 0.5 ||
    innerBounds.minY < outerBounds.minY - 0.5 ||
    innerBounds.maxY > outerBounds.maxY + 0.5
  ) {
    return false;
  }

  if (polygonsBoundariesCross(innerPts, outerPts)) {
    return false;
  }

  const samples = collectSamplePoints(innerPts);
  let strictlyInsideCount = 0;
  for (const pt of samples) {
    if (isPointOnPolygonBoundary(pt.x, pt.y, outerPts)) {
      continue;
    }
    if (pointInPolygon(pt.x, pt.y, outerPts)) {
      strictlyInsideCount += 1;
    } else {
      return false;
    }
  }

  return strictlyInsideCount > 0;
}

function findInteriorPoint(poly: Pt2[], bounds: BoundingBox): Pt2 | null {
  const cx = (bounds.minX + bounds.maxX) * 0.5;
  const cy = (bounds.minY + bounds.maxY) * 0.5;
  if (!isPointOnPolygonBoundary(cx, cy, poly) && pointInPolygon(cx, cy, poly)) {
    return { x: cx, y: cy };
  }
  const scanY = cy;
  const xs: number[] = [];
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if ((a.y > scanY) !== (b.y > scanY)) {
      const ix = a.x + ((scanY - a.y) * (b.x - a.x)) / (b.y - a.y);
      xs.push(ix);
    }
  }
  xs.sort((u, v) => u - v);
  if (xs.length >= 2) {
    const mid = { x: (xs[0] + xs[1]) * 0.5, y: scanY };
    if (pointInPolygon(mid.x, mid.y, poly)) return mid;
  }
  return null;
}

function detectPolygonSelfIntersection(pts: Pt2[]): boolean {
  const n = pts.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i += 1) {
    const a1 = pts[i];
    const a2 = pts[(i + 1) % n];
    const minAx = Math.min(a1.x, a2.x);
    const maxAx = Math.max(a1.x, a2.x);
    const minAy = Math.min(a1.y, a2.y);
    const maxAy = Math.max(a1.y, a2.y);

    for (let j = i + 2; j < n; j += 1) {
      if (i === 0 && j === n - 1) continue;
      const b1 = pts[j];
      const b2 = pts[(j + 1) % n];
      if (
        maxAx < Math.min(b1.x, b2.x) - 1e-4 ||
        Math.max(b1.x, b2.x) < minAx - 1e-4 ||
        maxAy < Math.min(b1.y, b2.y) - 1e-4 ||
        Math.max(b1.y, b2.y) < minAy - 1e-4
      ) {
        continue;
      }
      if (segmentsProperlyIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Reverses a single subpath's traversal order (`M`, `L`, `Q`, `C`, `Z`)
 * while preserving exact geometry and flipping signedArea sign.
 */
export function reverseSubpath(subpath: ParsedSubpath): ParsedSubpath {
  if (subpath.segments.length === 0) {
    return { ...subpath, segments: [] };
  }

  // Gather segments with explicit start/end endpoints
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

    // Drop redundant final zero-length line to startX/startY before Z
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

  // Open subpath: start from the end point and reverse back to original start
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
 *
 * Expected Y-up OpenType CFF convention:
 * - Outer contours (even nesting depth): CCW (`signedArea > 0`)
 * - Inner counters / holes (odd nesting depth): CW (`signedArea < 0`)
 */
export function analyzeGlyphWinding(normalizedPathData: string[]): GlyphWindingReport {
  interface RawContourEntry {
    pathIndex: number;
    subpathIndex: number;
    contourIndex: number;
    subpath: ParsedSubpath;
    polygon: Array<{ x: number; y: number }>;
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

  // Pairwise strict containment & partial-overlap checks across closed non-degenerate contours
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

      // Check whether boundaries cross or any sample/interior point lies strictly inside the other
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

/**
 * Automatically reverses any closed contour whose winding conflicts with its
 * geometric nesting role (outer -> CCW, counter -> CW in Y-up font coordinates).
 */
export function autoFixGlyphWinding(normalizedPathData: string[]): {
  fixedPathData: string[];
  changedCount: number;
  reportBefore: GlyphWindingReport;
  reportAfter: GlyphWindingReport;
} {
  const reportBefore = analyzeGlyphWinding(normalizedPathData);
  const conflictMap = new Set(
    reportBefore.contours
      .filter((c) => c.hasWindingConflict)
      .map((c) => `${c.pathIndex}:${c.subpathIndex}`),
  );

  let changedCount = 0;
  const fixedPathData = normalizedPathData.map((d, pIdx) => {
    const subpaths = parseSubpaths(d);
    if (subpaths.length === 0) return d;
    const next = subpaths.map((sp, sIdx) => {
      if (conflictMap.has(`${pIdx}:${sIdx}`)) {
        changedCount += 1;
        return reverseSubpath(sp);
      }
      return sp;
    });
    return serializeSubpaths(next);
  });

  const reportAfter = analyzeGlyphWinding(fixedPathData);
  return {
    fixedPathData,
    changedCount,
    reportBefore,
    reportAfter,
  };
}

/**
 * Sanitizes and aligns normalized CFF-space path data prior to OpenType/TrueType font compilation:
 * - Removes redundant zero-length line segments
 * - Drops degenerate <2-segment open fragments and zero-area closed contours
 * - Closes open subpaths with >= 2 segments so CFF and TrueType behave identically
 * - Auto-fixes outer (CCW) and true counter (CW) winding without misclassifying partial overlaps
 */
export function prepareNormalizedPathsForFontExport(
  normalizedPathData: string[],
): PreparedFontExportPaths {
  let closedOpenCount = 0;
  let droppedDegenerateCount = 0;
  const sanitized: string[] = [];

  for (const d of normalizedPathData) {
    const subpaths = parseSubpaths(d);
    const cleaned: ParsedSubpath[] = [];

    for (const sp of subpaths) {
      let curX = sp.startX;
      let curY = sp.startY;
      const segs: PathSegment[] = [];
      for (const seg of sp.segments) {
        if (seg.type === 'L' && Math.hypot(seg.x - curX, seg.y - curY) <= 1e-4) {
          continue;
        }
        segs.push(seg);
        curX = seg.x;
        curY = seg.y;
      }

      if (segs.length === 0) {
        droppedDegenerateCount += 1;
        continue;
      }

      let closed = sp.closed;
      if (!closed) {
        if (segs.length < 2) {
          droppedDegenerateCount += 1;
          continue;
        }
        closed = true;
        closedOpenCount += 1;
      }

      const candidate: ParsedSubpath = {
        startX: sp.startX,
        startY: sp.startY,
        segments: segs,
        closed,
      };
      const area = Math.abs(computeSubpathSignedArea(candidate));
      if (area <= AREA_EPSILON) {
        const poly = dedupePolygonPoints(flattenSubpathToPolygon(candidate));
        if (poly.length < 4 || !detectPolygonSelfIntersection(poly)) {
          droppedDegenerateCount += 1;
          continue;
        }
      }

      cleaned.push(candidate);
    }

    if (cleaned.length > 0) {
      sanitized.push(serializeSubpaths(cleaned));
    }
  }

  const fixed = autoFixGlyphWinding(sanitized);
  return {
    normalizedPathData: fixed.fixedPathData,
    report: fixed.reportAfter,
    fixedWindingCount: fixed.changedCount,
    closedOpenCount,
    droppedDegenerateCount,
  };
}

/**
 * Builds a compact natural Arabic context test word tailored to the active glyph's
 * script category and contextual positional form (isolated / initial / medial / final / ligature / mark).
 */
export function suggestContextWordForGlyph(glyph: GlyphDefinition): string {
  const ch = glyph.baseChar || 'ب';
  if (glyph.category === 'diacritics' || glyph.form === 'mark') {
    return `ب${ch}سمِ`;
  }
  if (glyph.category === 'numerals') {
    return `١٢${ch}٤٥`;
  }
  if (glyph.category === 'punctuation') {
    return `قلم${ch} نور`;
  }
  if (glyph.category === 'ligatures') {
    return glyph.form === 'final' ? `س${ch}م` : `${ch}م`;
  }

  switch (glyph.form) {
    case 'initial':
      return `${ch}سم`;
    case 'medial':
      return `س${ch}م`;
    case 'final':
      return `س${ch}`;
    case 'isolated':
    default:
      // Frame with non-left-joining `د` / `ا` when needed so `shapeArabicTextForPreview`
      // renders the active character cleanly in its isolated form.
      return `د ${ch} ا`;
  }
}
