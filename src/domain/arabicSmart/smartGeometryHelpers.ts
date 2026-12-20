import { parseSubpaths, type ParsedSubpath } from '../pathGeometry';
import type { BoundingBox } from '../types';

export interface Pt {
  x: number;
  y: number;
}

function evalCubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}

function evalQuad(p0: Pt, p1: Pt, p2: Pt, t: number): Pt {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

function sampleSubpathPolygon(sub: ParsedSubpath, curveSteps = 10): Pt[] {
  const pts: Pt[] = [];
  if (sub.segments.length === 0) return pts;
  pts.push({ x: sub.startX, y: sub.startY });
  let cur: Pt = { x: sub.startX, y: sub.startY };

  for (const seg of sub.segments) {
    if (seg.type === 'L') {
      const steps = 3;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        pts.push({
          x: cur.x + (seg.x - cur.x) * t,
          y: cur.y + (seg.y - cur.y) * t,
        });
      }
      cur = { x: seg.x, y: seg.y };
    } else if (seg.type === 'Q') {
      for (let i = 1; i <= curveSteps; i++) {
        pts.push(evalQuad(cur, { x: seg.cx, y: seg.cy }, { x: seg.x, y: seg.y }, i / curveSteps));
      }
      cur = { x: seg.x, y: seg.y };
    } else {
      for (let i = 1; i <= curveSteps; i++) {
        pts.push(
          evalCubic(
            cur,
            { x: seg.x1, y: seg.y1 },
            { x: seg.x2, y: seg.y2 },
            { x: seg.x, y: seg.y },
            i / curveSteps,
          ),
        );
      }
      cur = { x: seg.x, y: seg.y };
    }
  }
  return pts;
}

export function samplePathPolygons(pathData: string[], curveSteps = 10): Pt[][] {
  const polys: Pt[][] = [];
  for (const d of pathData) {
    const subs = parseSubpaths(d);
    for (const sub of subs) {
      const poly = sampleSubpathPolygon(sub, curveSteps);
      if (poly.length >= 2) polys.push(poly);
    }
  }
  return polys;
}

export function pointInPolygon(pt: Pt, poly: Pt[]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function fmtCoord(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function serializeSubpathsLocal(subs: ParsedSubpath[]): string {
  return subs
    .map((sub) => {
      const parts: string[] = [`M ${fmtCoord(sub.startX)} ${fmtCoord(sub.startY)}`];
      for (const seg of sub.segments) {
        if (seg.type === 'L') {
          parts.push(`L ${fmtCoord(seg.x)} ${fmtCoord(seg.y)}`);
        } else if (seg.type === 'Q') {
          parts.push(`Q ${fmtCoord(seg.cx)} ${fmtCoord(seg.cy)} ${fmtCoord(seg.x)} ${fmtCoord(seg.y)}`);
        } else {
          parts.push(
            `C ${fmtCoord(seg.x1)} ${fmtCoord(seg.y1)} ${fmtCoord(seg.x2)} ${fmtCoord(seg.y2)} ${fmtCoord(seg.x)} ${fmtCoord(seg.y)}`,
          );
        }
      }
      if (sub.closed) parts.push('Z');
      return parts.join(' ');
    })
    .join(' ');
}

export function translatePathData(pathData: string[], dx: number, dy: number): string[] {
  if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) return pathData;
  const out: string[] = [];
  for (const d of pathData) {
    const subs = parseSubpaths(d);
    const shifted: ParsedSubpath[] = subs.map((sub) => ({
      startX: sub.startX + dx,
      startY: sub.startY + dy,
      closed: sub.closed,
      segments: sub.segments.map((seg) =>
        seg.type === 'L'
          ? { type: 'L', x: seg.x + dx, y: seg.y + dy }
          : seg.type === 'Q'
            ? { type: 'Q', cx: seg.cx + dx, cy: seg.cy + dy, x: seg.x + dx, y: seg.y + dy }
            : {
                type: 'C',
                x1: seg.x1 + dx,
                y1: seg.y1 + dy,
                x2: seg.x2 + dx,
                y2: seg.y2 + dy,
                x: seg.x + dx,
                y: seg.y + dy,
              },
      ),
    }));
    const serialized = serializeSubpathsLocal(shifted);
    if (serialized) out.push(serialized);
  }
  return out;
}

export function computePathsBBox(pathData: string[]): BoundingBox | null {
  return computePolygonBounds(samplePathPolygons(pathData, 12));
}

export function computePolygonBounds(polys: Pt[][]): BoundingBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let count = 0;
  for (const poly of polys) {
    for (const pt of poly) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
      count++;
    }
  }
  if (count === 0) return null;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function bboxOverlapDepth(a: BoundingBox, b: BoundingBox): number {
  const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  if (ox <= 0 || oy <= 0) return 0;
  return Math.min(ox, oy);
}
