import {
  parseSubpaths,
  serializeSubpaths,
  type ParsedSubpath,
  type PathSegment,
} from '../pathGeometry';

export interface GlyphGeometryReport {
  contourCount: number;
  openContourCount: number;
  fractionalCoordCount: number;
  missingExtremaCount: number;
  microContourCount: number;
  duplicatePointCount: number;
  totalNodeCount: number;
}

const FRAC_EPS = 1e-3;
const DUPLICATE_EPS = 0.05;
const EXTREMA_T_MIN = 0.03;
const EXTREMA_T_MAX = 0.97;
const EXTREMA_OVERSHOOT_EPS = 1.5;
const MICRO_AREA_THRESHOLD = 9;
const MICRO_DIM_THRESHOLD = 3;

const geometryReportCache = new WeakMap<string[], GlyphGeometryReport>();

function isFractional(n: number): boolean {
  return Number.isFinite(n) && Math.abs(n - Math.round(n)) > FRAC_EPS;
}

function evalCubic1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const mt = 1 - t;
  return (
    mt * mt * mt * p0 +
    3 * mt * mt * t * p1 +
    3 * mt * t * t * p2 +
    t * t * t * p3
  );
}

function evalQuad1D(p0: number, p1: number, p2: number, t: number): number {
  const mt = 1 - t;
  return mt * mt * p0 + 2 * mt * t * p1 + t * t * p2;
}

/**
 * Finds interior derivative roots t in (EXTREMA_T_MIN, EXTREMA_T_MAX) for a 1D cubic Bezier
 * where the curve genuinely overshoots its endpoint range by more than EXTREMA_OVERSHOOT_EPS.
 */
function findCubicExtremaRoots1D(p0: number, p1: number, p2: number, p3: number): number[] {
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;

  const candidates: number[] = [];
  if (Math.abs(a) < 1e-7) {
    if (Math.abs(b) > 1e-7) {
      candidates.push(-c / b);
    }
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtDisc = Math.sqrt(disc);
      candidates.push((-b + sqrtDisc) / (2 * a));
      candidates.push((-b - sqrtDisc) / (2 * a));
    }
  }

  const minEnd = Math.min(p0, p3);
  const maxEnd = Math.max(p0, p3);
  const roots: number[] = [];
  for (const t of candidates) {
    if (t <= EXTREMA_T_MIN || t >= EXTREMA_T_MAX) continue;
    const val = evalCubic1D(p0, p1, p2, p3, t);
    if (val < minEnd - EXTREMA_OVERSHOOT_EPS || val > maxEnd + EXTREMA_OVERSHOOT_EPS) {
      roots.push(t);
    }
  }
  return roots;
}

function findQuadExtremaRoots1D(p0: number, p1: number, p2: number): number[] {
  const denom = p0 - 2 * p1 + p2;
  if (Math.abs(denom) < 1e-7) return [];
  const t = (p0 - p1) / denom;
  if (t <= EXTREMA_T_MIN || t >= EXTREMA_T_MAX) return [];
  const val = evalQuad1D(p0, p1, p2, t);
  const minEnd = Math.min(p0, p2);
  const maxEnd = Math.max(p0, p2);
  if (val < minEnd - EXTREMA_OVERSHOOT_EPS || val > maxEnd + EXTREMA_OVERSHOOT_EPS) {
    return [t];
  }
  return [];
}

function uniqueSortedRoots(roots: number[]): number[] {
  const sorted = [...roots].sort((a, b) => a - b);
  const merged: number[] = [];
  for (const r of sorted) {
    if (merged.length === 0 || Math.abs(r - merged[merged.length - 1]) > 0.025) {
      merged.push(r);
    }
  }
  return merged;
}

function splitCubicAt(
  p0x: number,
  p0y: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x: number,
  y: number,
  t: number,
): [
  { x1: number; y1: number; x2: number; y2: number; x: number; y: number },
  { x1: number; y1: number; x2: number; y2: number; x: number; y: number },
] {
  const lerp = (a: number, b: number) => a + (b - a) * t;
  const ax = lerp(p0x, x1);
  const ay = lerp(p0y, y1);
  const bx = lerp(x1, x2);
  const by = lerp(y1, y2);
  const cx = lerp(x2, x);
  const cy = lerp(y2, y);

  const dx = lerp(ax, bx);
  const dy = lerp(ay, by);
  const ex = lerp(bx, cx);
  const ey = lerp(by, cy);

  const fx = lerp(dx, ex);
  const fy = lerp(dy, ey);

  return [
    { x1: ax, y1: ay, x2: dx, y2: dy, x: fx, y: fy },
    { x1: ex, y1: ey, x2: cx, y2: cy, x, y },
  ];
}

function splitQuadAt(
  p0x: number,
  p0y: number,
  cx: number,
  cy: number,
  x: number,
  y: number,
  t: number,
): [{ cx: number; cy: number; x: number; y: number }, { cx: number; cy: number; x: number; y: number }] {
  const lerp = (a: number, b: number) => a + (b - a) * t;
  const ax = lerp(p0x, cx);
  const ay = lerp(p0y, cy);
  const bx = lerp(cx, x);
  const by = lerp(cy, y);
  const mx = lerp(ax, bx);
  const my = lerp(ay, by);
  return [
    { cx: ax, cy: ay, x: mx, y: my },
    { cx: bx, cy: by, x, y },
  ];
}

function estimateSubpathMetrics(sp: ParsedSubpath): {
  area: number;
  width: number;
  height: number;
} {
  const pts: Array<{ x: number; y: number }> = [{ x: sp.startX, y: sp.startY }];
  let cx = sp.startX;
  let cy = sp.startY;
  for (const seg of sp.segments) {
    if (seg.type === 'L') {
      pts.push({ x: seg.x, y: seg.y });
      cx = seg.x;
      cy = seg.y;
    } else if (seg.type === 'Q') {
      for (let i = 1; i <= 8; i += 1) {
        const t = i / 8;
        pts.push({
          x: evalQuad1D(cx, seg.cx, seg.x, t),
          y: evalQuad1D(cy, seg.cy, seg.y, t),
        });
      }
      cx = seg.x;
      cy = seg.y;
    } else {
      for (let i = 1; i <= 8; i += 1) {
        const t = i / 8;
        pts.push({
          x: evalCubic1D(cx, seg.x1, seg.x2, seg.x, t),
          y: evalCubic1D(cy, seg.y1, seg.y2, seg.y, t),
        });
      }
      cx = seg.x;
      cy = seg.y;
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let area2 = 0;

  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (a.x < minX) minX = a.x;
    if (a.y < minY) minY = a.y;
    if (a.x > maxX) maxX = a.x;
    if (a.y > maxY) maxY = a.y;
    area2 += a.x * b.y - b.x * a.y;
  }

  if (!Number.isFinite(minX)) {
    return { area: 0, width: 0, height: 0 };
  }

  return {
    area: Math.abs(area2 * 0.5),
    width: maxX - minX,
    height: maxY - minY,
  };
}

function isMicroSubpath(sp: ParsedSubpath): boolean {
  if (sp.segments.length === 0) return true;
  const { area, width, height } = estimateSubpathMetrics(sp);
  return area < MICRO_AREA_THRESHOLD || (width < MICRO_DIM_THRESHOLD && height < MICRO_DIM_THRESHOLD);
}

/**
 * Pure, WeakMap-cached geometric quality inspection for a glyph's normalized SVG paths.
 */
export function analyzeGlyphGeometry(pathData: string[]): GlyphGeometryReport {
  const cached = geometryReportCache.get(pathData);
  if (cached) return cached;

  let contourCount = 0;
  let openContourCount = 0;
  let fractionalCoordCount = 0;
  let missingExtremaCount = 0;
  let microContourCount = 0;
  let duplicatePointCount = 0;
  let totalNodeCount = 0;

  for (const d of pathData) {
    const subpaths = parseSubpaths(d);
    for (const sp of subpaths) {
      contourCount += 1;
      totalNodeCount += 1;
      if (isFractional(sp.startX)) fractionalCoordCount += 1;
      if (isFractional(sp.startY)) fractionalCoordCount += 1;

      if (!sp.closed) {
        openContourCount += 1;
      }

      if (sp.closed && isMicroSubpath(sp)) {
        microContourCount += 1;
      }

      let curX = sp.startX;
      let curY = sp.startY;
      for (const seg of sp.segments) {
        totalNodeCount += 1;
        if (seg.type === 'L') {
          if (isFractional(seg.x)) fractionalCoordCount += 1;
          if (isFractional(seg.y)) fractionalCoordCount += 1;
          if (Math.hypot(seg.x - curX, seg.y - curY) < DUPLICATE_EPS) {
            duplicatePointCount += 1;
          }
          curX = seg.x;
          curY = seg.y;
        } else if (seg.type === 'Q') {
          if (isFractional(seg.cx)) fractionalCoordCount += 1;
          if (isFractional(seg.cy)) fractionalCoordCount += 1;
          if (isFractional(seg.x)) fractionalCoordCount += 1;
          if (isFractional(seg.y)) fractionalCoordCount += 1;
          const roots = uniqueSortedRoots([
            ...findQuadExtremaRoots1D(curX, seg.cx, seg.x),
            ...findQuadExtremaRoots1D(curY, seg.cy, seg.y),
          ]);
          missingExtremaCount += roots.length;
          curX = seg.x;
          curY = seg.y;
        } else {
          if (isFractional(seg.x1)) fractionalCoordCount += 1;
          if (isFractional(seg.y1)) fractionalCoordCount += 1;
          if (isFractional(seg.x2)) fractionalCoordCount += 1;
          if (isFractional(seg.y2)) fractionalCoordCount += 1;
          if (isFractional(seg.x)) fractionalCoordCount += 1;
          if (isFractional(seg.y)) fractionalCoordCount += 1;
          const roots = uniqueSortedRoots([
            ...findCubicExtremaRoots1D(curX, seg.x1, seg.x2, seg.x),
            ...findCubicExtremaRoots1D(curY, seg.y1, seg.y2, seg.y),
          ]);
          missingExtremaCount += roots.length;
          curX = seg.x;
          curY = seg.y;
        }
      }
    }
  }

  const report: GlyphGeometryReport = {
    contourCount,
    openContourCount,
    fractionalCoordCount,
    missingExtremaCount,
    microContourCount,
    duplicatePointCount,
    totalNodeCount,
  };
  geometryReportCache.set(pathData, report);
  return report;
}

/**
 * Inserts exact on-curve nodes at all missing horizontal/vertical Bezier extrema using
 * exact de Casteljau subdivision. Preserves shape geometry identically.
 */
export function insertMissingExtremaOnPaths(pathData: string[]): {
  normalizedPathData: string[];
  addedExtremaCount: number;
} {
  let addedExtremaCount = 0;

  const normalizedPathData = pathData.map((d) => {
    const subpaths = parseSubpaths(d);
    if (subpaths.length === 0) return d;

    let pathChanged = false;
    const nextSubpaths = subpaths.map((sp) => {
      const nextSegments: PathSegment[] = [];
      let curX = sp.startX;
      let curY = sp.startY;

      for (const seg of sp.segments) {
        if (seg.type === 'L') {
          nextSegments.push(seg);
          curX = seg.x;
          curY = seg.y;
        } else if (seg.type === 'Q') {
          const roots = uniqueSortedRoots([
            ...findQuadExtremaRoots1D(curX, seg.cx, seg.x),
            ...findQuadExtremaRoots1D(curY, seg.cy, seg.y),
          ]);
          if (roots.length === 0) {
            nextSegments.push(seg);
          } else {
            let p0x = curX;
            let p0y = curY;
            let rem = { cx: seg.cx, cy: seg.cy, x: seg.x, y: seg.y };
            let prevT = 0;
            for (const r of roots) {
              const localT = (r - prevT) / (1 - prevT);
              if (localT <= 0.01 || localT >= 0.99) continue;
              const [left, right] = splitQuadAt(p0x, p0y, rem.cx, rem.cy, rem.x, rem.y, localT);
              nextSegments.push({
                type: 'Q',
                cx: Math.round(left.cx),
                cy: Math.round(left.cy),
                x: Math.round(left.x),
                y: Math.round(left.y),
              });
              p0x = left.x;
              p0y = left.y;
              rem = right;
              prevT = r;
              addedExtremaCount += 1;
              pathChanged = true;
            }
            nextSegments.push({
              type: 'Q',
              cx: Math.round(rem.cx),
              cy: Math.round(rem.cy),
              x: Math.round(rem.x),
              y: Math.round(rem.y),
            });
          }
          curX = seg.x;
          curY = seg.y;
        } else {
          const roots = uniqueSortedRoots([
            ...findCubicExtremaRoots1D(curX, seg.x1, seg.x2, seg.x),
            ...findCubicExtremaRoots1D(curY, seg.y1, seg.y2, seg.y),
          ]);
          if (roots.length === 0) {
            nextSegments.push(seg);
          } else {
            let p0x = curX;
            let p0y = curY;
            let rem = {
              x1: seg.x1,
              y1: seg.y1,
              x2: seg.x2,
              y2: seg.y2,
              x: seg.x,
              y: seg.y,
            };
            let prevT = 0;
            for (const r of roots) {
              const localT = (r - prevT) / (1 - prevT);
              if (localT <= 0.01 || localT >= 0.99) continue;
              const [left, right] = splitCubicAt(
                p0x,
                p0y,
                rem.x1,
                rem.y1,
                rem.x2,
                rem.y2,
                rem.x,
                rem.y,
                localT,
              );
              nextSegments.push({
                type: 'C',
                x1: Math.round(left.x1),
                y1: Math.round(left.y1),
                x2: Math.round(left.x2),
                y2: Math.round(left.y2),
                x: Math.round(left.x),
                y: Math.round(left.y),
              });
              p0x = left.x;
              p0y = left.y;
              rem = right;
              prevT = r;
              addedExtremaCount += 1;
              pathChanged = true;
            }
            nextSegments.push({
              type: 'C',
              x1: Math.round(rem.x1),
              y1: Math.round(rem.y1),
              x2: Math.round(rem.x2),
              y2: Math.round(rem.y2),
              x: Math.round(rem.x),
              y: Math.round(rem.y),
            });
          }
          curX = seg.x;
          curY = seg.y;
        }
      }

      return { ...sp, segments: nextSegments };
    });

    return pathChanged ? serializeSubpaths(nextSubpaths) : d;
  });

  return { normalizedPathData, addedExtremaCount };
}

/**
 * Strips stray degenerate/micro closed contours (< 9 u² or < 3×3u) while never
 * deleting the last surviving contour of a glyph.
 */
export function removeMicroContoursFromPaths(pathData: string[]): {
  normalizedPathData: string[];
  removedCount: number;
} {
  const parsedPerPath = pathData.map((d) => parseSubpaths(d));
  const totalContours = parsedPerPath.reduce((sum, list) => sum + list.length, 0);
  if (totalContours <= 1) {
    return { normalizedPathData: pathData, removedCount: 0 };
  }

  let removedCount = 0;
  let survivingCount = 0;
  const filteredPerPath = parsedPerPath.map((list) => {
    const kept = list.filter((sp) => {
      if (sp.closed && isMicroSubpath(sp)) {
        removedCount += 1;
        return false;
      }
      return true;
    });
    survivingCount += kept.length;
    return kept;
  });

  if (removedCount === 0 || survivingCount === 0) {
    return { normalizedPathData: pathData, removedCount: 0 };
  }

  const normalizedPathData = filteredPerPath
    .filter((list) => list.length > 0)
    .map((list) => serializeSubpaths(list));

  return { normalizedPathData, removedCount };
}
