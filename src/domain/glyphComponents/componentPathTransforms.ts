import { getExportableGlyphPathData } from '../glyphLayers';
import {
  parseSubpaths,
  reverseSubpath,
  serializeSubpaths,
  type ParsedSubpath,
  type PathSegment,
} from '../pathGeometry';
import type { BoundingBox, GlyphDefinition } from '../types';

function evalSubpathPoints(subpath: ParsedSubpath): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [{ x: subpath.startX, y: subpath.startY }];
  let curX = subpath.startX;
  let curY = subpath.startY;
  const steps = 16;

  for (const seg of subpath.segments) {
    if (seg.type === 'L') {
      pts.push({ x: seg.x, y: seg.y });
      curX = seg.x;
      curY = seg.y;
    } else if (seg.type === 'Q') {
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        const mt = 1 - t;
        pts.push({
          x: mt * mt * curX + 2 * mt * t * seg.cx + t * t * seg.x,
          y: mt * mt * curY + 2 * mt * t * seg.cy + t * t * seg.y,
        });
      }
      curX = seg.x;
      curY = seg.y;
    } else {
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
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

export function computePathDataBounds(normalizedPathData: readonly string[]): BoundingBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let hasAny = false;

  for (const d of normalizedPathData) {
    const subpaths = parseSubpaths(d);
    for (const sp of subpaths) {
      const pts = evalSubpathPoints(sp);
      for (const p of pts) {
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
        hasAny = true;
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
    }
  }

  if (!hasAny) return null;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

export function mergeBoundingBoxes(
  boxes: readonly (BoundingBox | null | undefined)[],
): BoundingBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let hasAny = false;

  for (const b of boxes) {
    if (!b) continue;
    hasAny = true;
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }

  if (!hasAny) return null;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

export interface PathAffineTransformOptions {
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  rotationDeg?: number;
  pivotX?: number;
  pivotY?: number;
  /** Flip subpath orientation automatically when determinant is negative (`scaleX * scaleY < 0`). Default: true. */
  preserveWindingOnNegativeDet?: boolean;
}

/**
 * Applies an exact affine transformation (`translate(-pivot) -> scale -> rotate -> translate(+pivot + offset)`)
 * to SVG `M/L/Q/C/Z` path strings in Y-up font coordinates.
 */
export function transformPathDataAffine(
  pathData: readonly string[],
  options: PathAffineTransformOptions,
): string[] {
  if (pathData.length === 0) return [];
  const offsetX = Number.isFinite(options.offsetX) ? options.offsetX : 0;
  const offsetY = Number.isFinite(options.offsetY) ? options.offsetY : 0;
  const scaleX =
    Number.isFinite(options.scaleX) && Math.abs(options.scaleX) >= 1e-6 ? options.scaleX : 1;
  const scaleY =
    Number.isFinite(options.scaleY) && Math.abs(options.scaleY) >= 1e-6 ? options.scaleY : 1;
  const rotationDeg =
    options.rotationDeg !== undefined && Number.isFinite(options.rotationDeg)
      ? options.rotationDeg
      : 0;
  const pivotX =
    options.pivotX !== undefined && Number.isFinite(options.pivotX) ? options.pivotX : 0;
  const pivotY =
    options.pivotY !== undefined && Number.isFinite(options.pivotY) ? options.pivotY : 0;
  const preserveWindingOnNegativeDet = options.preserveWindingOnNegativeDet ?? true;

  const isIdentity =
    offsetX === 0 &&
    offsetY === 0 &&
    scaleX === 1 &&
    scaleY === 1 &&
    rotationDeg === 0;
  if (isIdentity) return [...pathData];

  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.abs(rotationDeg) < 1e-6 ? 1 : Math.cos(rad);
  const sin = Math.abs(rotationDeg) < 1e-6 ? 0 : Math.sin(rad);
  const reverseNeeded = preserveWindingOnNegativeDet && scaleX * scaleY < 0;

  const mapPt = (x: number, y: number): { x: number; y: number } => {
    const sx = (x - pivotX) * scaleX;
    const sy = (y - pivotY) * scaleY;
    const rx = sx * cos - sy * sin;
    const ry = sx * sin + sy * cos;
    return {
      x: pivotX + rx + offsetX,
      y: pivotY + ry + offsetY,
    };
  };

  return pathData
    .map((d) => {
      const subpaths = parseSubpaths(d);
      if (subpaths.length === 0) return '';
      const transformed = subpaths.map((sp) => {
        const start = mapPt(sp.startX, sp.startY);
        const segments: PathSegment[] = sp.segments.map((seg) => {
          if (seg.type === 'L') {
            const p = mapPt(seg.x, seg.y);
            return { type: 'L', x: p.x, y: p.y };
          }
          if (seg.type === 'Q') {
            const c = mapPt(seg.cx, seg.cy);
            const p = mapPt(seg.x, seg.y);
            return { type: 'Q', cx: c.x, cy: c.y, x: p.x, y: p.y };
          }
          const c1 = mapPt(seg.x1, seg.y1);
          const c2 = mapPt(seg.x2, seg.y2);
          const p = mapPt(seg.x, seg.y);
          return { type: 'C', x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y, x: p.x, y: p.y };
        });
        const nextSp: ParsedSubpath = {
          startX: start.x,
          startY: start.y,
          segments,
          closed: sp.closed,
        };
        return reverseNeeded ? reverseSubpath(nextSp) : nextSp;
      });
      return serializeSubpaths(transformed);
    })
    .filter((d) => d.length > 0);
}

/**
 * Applies `glyph.metrics` (`scaleX/Y`, `offsetX/Y`) to the glyph's own raw SVG paths
 * to obtain Y-up font-unit paths.
 */
export function resolveGlyphOwnFontUnitPaths(glyph: GlyphDefinition): string[] {
  const exportable = getExportableGlyphPathData(glyph);
  if (exportable.length === 0) return [];
  const { scaleX, scaleY, offsetX, offsetY } = glyph.metrics;
  return transformPathDataAffine(exportable, {
    offsetX,
    offsetY,
    scaleX,
    scaleY,
    rotationDeg: 0,
    pivotX: 0,
    pivotY: 0,
    preserveWindingOnNegativeDet: false,
  });
}
