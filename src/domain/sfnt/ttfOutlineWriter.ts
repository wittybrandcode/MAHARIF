import {
  parseSubpaths,
  prepareNormalizedPathsForFontExport,
  reverseSubpath,
  type ParsedSubpath,
  type PathSegment,
} from '../pathGeometry';
import {
  assembleSfntContainer,
  BinaryWriter,
  parseSfntContainer,
} from './sfntContainer';

// ---------------------------------------------------------------------------
// Cubic-to-Quadratic Curve Conversion & TrueType (.ttf) Binary Writer
// ---------------------------------------------------------------------------

export const GLYPH_FLAG_OVERLAP_SIMPLE = 0x40;

export interface TtfContourPoint {
  x: number;
  y: number;
  onCurve: boolean;
}

export interface CubicCurveSegment {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  x3: number;
  y3: number;
}

export interface QuadraticSegment {
  cx: number;
  cy: number;
  x: number;
  y: number;
}

function evalCubicPoint(c: CubicCurveSegment, t: number): { x: number; y: number } {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * c.x0 + 3 * mt2 * t * c.x1 + 3 * mt * t2 * c.x2 + t2 * t * c.x3,
    y: mt2 * mt * c.y0 + 3 * mt2 * t * c.y1 + 3 * mt * t2 * c.y2 + t2 * t * c.y3,
  };
}

function evalCubicDerivative(c: CubicCurveSegment, t: number): { x: number; y: number } {
  const mt = 1 - t;
  return {
    x: 3 * mt * mt * (c.x1 - c.x0) + 6 * mt * t * (c.x2 - c.x1) + 3 * t * t * (c.x3 - c.x2),
    y: 3 * mt * mt * (c.y1 - c.y0) + 6 * mt * t * (c.y2 - c.y1) + 3 * t * t * (c.y3 - c.y2),
  };
}

function splitCubicAtRange(c: CubicCurveSegment, t0: number, t1: number): CubicCurveSegment {
  const dt = (t1 - t0) / 3;
  const p0 = evalCubicPoint(c, t0);
  const p3 = evalCubicPoint(c, t1);
  const d0 = evalCubicDerivative(c, t0);
  const d1 = evalCubicDerivative(c, t1);
  return {
    x0: p0.x,
    y0: p0.y,
    x1: p0.x + d0.x * dt,
    y1: p0.y + d0.y * dt,
    x2: p3.x - d1.x * dt,
    y2: p3.y - d1.y * dt,
    x3: p3.x,
    y3: p3.y,
  };
}

/**
 * Computes the minimum number of quadratic subdivisions (1..maxSteps) needed to
 * approximate a cubic Bezier segment within `tolerance` font units.
 */
export function computeCubicToQuadraticStepCount(
  seg: CubicCurveSegment,
  tolerance = 1.0,
  maxSteps = 8,
): number {
  const errCoef = Math.sqrt(3) / 36;
  const clampedMax = Math.max(1, Math.min(32, Math.round(maxSteps)));

  for (let n = 1; n <= clampedMax; n += 1) {
    let maxErr = 0;
    for (let i = 0; i < n; i += 1) {
      const sub = splitCubicAtRange(seg, i / n, (i + 1) / n);
      const dx = sub.x3 - 3 * sub.x2 + 3 * sub.x1 - sub.x0;
      const dy = sub.y3 - 3 * sub.y2 + 3 * sub.y1 - sub.y0;
      const err = errCoef * Math.hypot(dx, dy);
      if (err > maxErr) maxErr = err;
    }
    if (maxErr <= tolerance) {
      return n;
    }
  }
  return clampedMax;
}

/**
 * Converts a cubic Bezier segment into an exact, locked number of quadratic segments.
 * Used by synchronized Variable Font master conversion so all masters emit identical
 * point counts and onCurve flags for `gvar`.
 */
export function convertCubicToQuadraticFixedSteps(
  seg: CubicCurveSegment,
  steps: number,
): QuadraticSegment[] {
  const chosenN = Math.max(1, Math.round(steps));
  const out: QuadraticSegment[] = [];
  for (let i = 0; i < chosenN; i += 1) {
    const sub = splitCubicAtRange(seg, i / chosenN, (i + 1) / chosenN);
    const cx = (3 * (sub.x1 + sub.x2) - (sub.x0 + sub.x3)) / 4;
    const cy = (3 * (sub.y1 + sub.y2) - (sub.y0 + sub.y3)) / 4;
    out.push({ cx, cy, x: sub.x3, y: sub.y3 });
  }
  return out;
}

/**
 * Converts a cubic Bezier segment to one or more quadratic Bezier segments
 * using midpoint-optimal approximation within `tolerance` font units.
 */
export function convertCubicToQuadratic(
  seg: CubicCurveSegment,
  tolerance = 1.0,
): QuadraticSegment[] {
  const chosenN = computeCubicToQuadraticStepCount(seg, tolerance, 8);
  return convertCubicToQuadraticFixedSteps(seg, chosenN);
}

/**
 * Converts normalized CFF-convention glyph paths (Y-up, outer CCW, counter CW)
 * into TrueType-convention quadratic contours (Y-up, outer CW, counter CCW).
 */
export function convertPathDataToTrueTypeContours(
  normalizedPathData: string[],
  transform: { scaleX: number; scaleY: number; offsetX: number; offsetY: number },
  tolerance = 1.0,
): TtfContourPoint[][] {
  if (normalizedPathData.length === 0) return [];

  const prepared = prepareNormalizedPathsForFontExport(normalizedPathData);
  if (prepared.normalizedPathData.length === 0) return [];

  const tx = (x: number) => Math.round(x * transform.scaleX + transform.offsetX);
  const ty = (y: number) => Math.round(y * transform.scaleY + transform.offsetY);

  const contours: TtfContourPoint[][] = [];

  for (let pIdx = 0; pIdx < prepared.normalizedPathData.length; pIdx += 1) {
    const subpaths = parseSubpaths(prepared.normalizedPathData[pIdx]);
    for (let sIdx = 0; sIdx < subpaths.length; sIdx += 1) {
      const sp: ParsedSubpath = subpaths[sIdx];
      const ttfSp = reverseSubpath(sp);

      const pts: TtfContourPoint[] = [];
      let curX = tx(ttfSp.startX);
      let curY = ty(ttfSp.startY);
      pts.push({ x: curX, y: curY, onCurve: true });

      const pushOnCurve = (x: number, y: number) => {
        const last = pts[pts.length - 1];
        if (last && last.onCurve && last.x === x && last.y === y) return;
        pts.push({ x, y, onCurve: true });
      };

      for (const seg of ttfSp.segments as PathSegment[]) {
        const ex = tx(seg.x);
        const ey = ty(seg.y);
        if (seg.type === 'L') {
          pushOnCurve(ex, ey);
        } else if (seg.type === 'Q') {
          pts.push({ x: tx(seg.cx), y: ty(seg.cy), onCurve: false });
          pushOnCurve(ex, ey);
        } else {
          const quads = convertCubicToQuadratic(
            {
              x0: curX,
              y0: curY,
              x1: tx(seg.x1),
              y1: ty(seg.y1),
              x2: tx(seg.x2),
              y2: ty(seg.y2),
              x3: ex,
              y3: ey,
            },
            tolerance,
          );
          for (const q of quads) {
            pts.push({ x: Math.round(q.cx), y: Math.round(q.cy), onCurve: false });
            pushOnCurve(Math.round(q.x), Math.round(q.y));
          }
        }
        curX = ex;
        curY = ey;
      }

      if (
        pts.length > 2 &&
        pts[pts.length - 1].onCurve &&
        pts[pts.length - 1].x === pts[0].x &&
        pts[pts.length - 1].y === pts[0].y
      ) {
        pts.pop();
      }

      if (pts.length >= 3) {
        contours.push(pts);
      }
    }
  }

  return contours;
}

export function encodeSimpleGlyfEntry(
  contours: TtfContourPoint[][],
  hasOverlap = false,
): {
  bytes: Uint8Array;
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
  totalPoints: number;
  contourCount: number;
} {
  if (contours.length === 0) {
    return {
      bytes: new Uint8Array(0),
      xMin: 0,
      yMin: 0,
      xMax: 0,
      yMax: 0,
      totalPoints: 0,
      contourCount: 0,
    };
  }

  let xMin = Infinity;
  let yMin = Infinity;
  let xMax = -Infinity;
  let yMax = -Infinity;

  const endPtsOfContours: number[] = [];
  const flatPoints: TtfContourPoint[] = [];

  for (const contour of contours) {
    for (const pt of contour) {
      if (pt.x < xMin) xMin = pt.x;
      if (pt.y < yMin) yMin = pt.y;
      if (pt.x > xMax) xMax = pt.x;
      if (pt.y > yMax) yMax = pt.y;
      flatPoints.push(pt);
    }
    endPtsOfContours.push(flatPoints.length - 1);
  }

  const flags: number[] = [];
  const xData = new BinaryWriter(flatPoints.length * 2);
  const yData = new BinaryWriter(flatPoints.length * 2);

  let prevX = 0;
  let prevY = 0;
  for (let i = 0; i < flatPoints.length; i += 1) {
    const pt = flatPoints[i];
    const dx = pt.x - prevX;
    const dy = pt.y - prevY;
    prevX = pt.x;
    prevY = pt.y;

    let flag = pt.onCurve ? 0x01 : 0x00;
    if (i === 0 && hasOverlap) {
      // OpenType glyf OVERLAP_SIMPLE bit (0x40) on first point flag
      flag |= GLYPH_FLAG_OVERLAP_SIMPLE;
    }
    if (dx === 0) {
      flag |= 0x10;
    } else if (dx >= -255 && dx <= 255) {
      flag |= 0x02;
      if (dx > 0) flag |= 0x10;
      xData.writeUint8(Math.abs(dx));
    } else {
      xData.writeInt16(dx);
    }

    if (dy === 0) {
      flag |= 0x20;
    } else if (dy >= -255 && dy <= 255) {
      flag |= 0x04;
      if (dy > 0) flag |= 0x20;
      yData.writeUint8(Math.abs(dy));
    } else {
      yData.writeInt16(dy);
    }

    flags.push(flag);
  }

  const w = new BinaryWriter(12 + endPtsOfContours.length * 2 + flags.length + xData.length + yData.length + 4);
  w.writeInt16(contours.length);
  w.writeInt16(xMin);
  w.writeInt16(yMin);
  w.writeInt16(xMax);
  w.writeInt16(yMax);
  for (const endIdx of endPtsOfContours) {
    w.writeUint16(endIdx);
  }
  w.writeUint16(0); // instructionLength = 0
  for (const f of flags) {
    w.writeUint8(f);
  }
  w.writeBytes(xData.toUint8Array());
  w.writeBytes(yData.toUint8Array());
  w.padTo(4);

  return {
    bytes: w.toUint8Array(),
    xMin,
    yMin,
    xMax,
    yMax,
    totalPoints: flatPoints.length,
    contourCount: contours.length,
  };
}

const STANDARD_POST_MAC_NAMES: Record<string, number> = {
  '.notdef': 0,
  '.null': 1,
  nonmarkingreturn: 2,
  space: 3,
};

function buildPostV2Table(
  basePostBytes: Uint8Array | undefined,
  glyphNames: string[],
): Uint8Array {
  const headerPrefix =
    basePostBytes && basePostBytes.length >= 32
      ? basePostBytes.slice(0, 32)
      : new Uint8Array(32);

  const customNames: string[] = [];
  const glyphNameIndices: number[] = [];
  const customIndexByName = new Map<string, number>();

  for (const name of glyphNames) {
    const std = STANDARD_POST_MAC_NAMES[name];
    if (std !== undefined) {
      glyphNameIndices.push(std);
    } else {
      let idx = customIndexByName.get(name);
      if (idx === undefined) {
        idx = 258 + customNames.length;
        customNames.push(name);
        customIndexByName.set(name, idx);
      }
      glyphNameIndices.push(idx);
    }
  }

  const w = new BinaryWriter(34 + glyphNameIndices.length * 2 + customNames.length * 16);
  w.writeUint32(0x00020000); // version 2.0
  w.writeBytes(headerPrefix.slice(4, 32));
  w.writeUint16(glyphNameIndices.length);
  for (const idx of glyphNameIndices) {
    w.writeUint16(idx);
  }
  for (const name of customNames) {
    const ascii = name.slice(0, 255);
    w.writeUint8(ascii.length);
    w.writeAscii(ascii);
  }
  return w.toUint8Array();
}

export interface TrueTypeGlyphInput {
  name: string;
  advanceWidth: number;
  contours: TtfContourPoint[][];
  hasOverlap?: boolean;
}

export function convertCffSfntToTrueTypeSfnt(
  cffSfntBytes: Uint8Array,
  glyphInputs: TrueTypeGlyphInput[],
): Uint8Array {
  const parsed = parseSfntContainer(cffSfntBytes);
  const nextTables = new Map(parsed.tables);
  nextTables.delete('CFF ');

  const glyfWriter = new BinaryWriter(4096);
  const locaOffsets: number[] = [0];

  let maxPoints = 0;
  let maxContours = 0;
  let fontXMin = 0;
  let fontYMin = 0;
  let fontXMax = 0;
  let fontYMax = 0;
  let hasAnyContour = false;

  let minLeftSideBearing = 0;
  let minRightSideBearing = 0;
  let xMaxExtent = 0;
  let firstMetricWithGlyph = true;

  const hmtxW = new BinaryWriter(glyphInputs.length * 4);

  for (const g of glyphInputs) {
    const encoded = encodeSimpleGlyfEntry(g.contours, Boolean(g.hasOverlap));
    glyfWriter.writeBytes(encoded.bytes);
    locaOffsets.push(glyfWriter.length);

    if (encoded.totalPoints > maxPoints) maxPoints = encoded.totalPoints;
    if (encoded.contourCount > maxContours) maxContours = encoded.contourCount;

    const lsb = encoded.contourCount > 0 ? encoded.xMin : 0;
    hmtxW.writeUint16(Math.max(0, Math.round(g.advanceWidth)));
    hmtxW.writeInt16(lsb);

    if (encoded.contourCount > 0) {
      if (!hasAnyContour) {
        fontXMin = encoded.xMin;
        fontYMin = encoded.yMin;
        fontXMax = encoded.xMax;
        fontYMax = encoded.yMax;
        hasAnyContour = true;
      } else {
        if (encoded.xMin < fontXMin) fontXMin = encoded.xMin;
        if (encoded.yMin < fontYMin) fontYMin = encoded.yMin;
        if (encoded.xMax > fontXMax) fontXMax = encoded.xMax;
        if (encoded.yMax > fontYMax) fontYMax = encoded.yMax;
      }

      const rsb = Math.round(g.advanceWidth) - encoded.xMax;
      const extent = encoded.xMax;
      if (firstMetricWithGlyph) {
        minLeftSideBearing = lsb;
        minRightSideBearing = rsb;
        xMaxExtent = extent;
        firstMetricWithGlyph = false;
      } else {
        if (lsb < minLeftSideBearing) minLeftSideBearing = lsb;
        if (rsb < minRightSideBearing) minRightSideBearing = rsb;
        if (extent > xMaxExtent) xMaxExtent = extent;
      }
    }
  }

  if (glyfWriter.length === 0) {
    glyfWriter.writeUint32(0);
  }
  const glyfBytes = glyfWriter.toUint8Array();

  const useLongLoca = glyfBytes.length > 0x1fffe;
  const locaW = new BinaryWriter(locaOffsets.length * (useLongLoca ? 4 : 2));
  for (const off of locaOffsets) {
    if (useLongLoca) {
      locaW.writeUint32(off);
    } else {
      locaW.writeUint16(off >>> 1);
    }
  }
  const locaBytes = locaW.toUint8Array();

  // maxp v1.0 (32 bytes)
  const maxpW = new BinaryWriter(32);
  maxpW.writeUint32(0x00010000);
  maxpW.writeUint16(glyphInputs.length);
  maxpW.writeUint16(maxPoints);
  maxpW.writeUint16(maxContours);
  maxpW.writeUint16(0);
  maxpW.writeUint16(0);
  maxpW.writeUint16(2);
  maxpW.writeUint16(0);
  maxpW.writeUint16(0);
  maxpW.writeUint16(0);
  maxpW.writeUint16(0);
  maxpW.writeUint16(0);
  maxpW.writeUint16(0);
  maxpW.writeUint16(0);
  maxpW.writeUint16(0);

  const headBytes = nextTables.get('head')?.slice();
  if (headBytes && headBytes.length >= 54) {
    const hv = new DataView(headBytes.buffer, headBytes.byteOffset, headBytes.byteLength);
    hv.setUint16(16, hv.getUint16(16, false) | 0x0003, false);
    hv.setInt16(36, fontXMin, false);
    hv.setInt16(38, fontYMin, false);
    hv.setInt16(40, fontXMax, false);
    hv.setInt16(42, fontYMax, false);
    hv.setInt16(50, useLongLoca ? 1 : 0, false);
    nextTables.set('head', headBytes);
  }

  const hheaBytes = nextTables.get('hhea')?.slice();
  if (hheaBytes && hheaBytes.length >= 36) {
    const hv = new DataView(hheaBytes.buffer, hheaBytes.byteOffset, hheaBytes.byteLength);
    hv.setInt16(12, minLeftSideBearing, false);
    hv.setInt16(14, minRightSideBearing, false);
    hv.setInt16(16, xMaxExtent, false);
    hv.setUint16(34, glyphInputs.length, false);
    nextTables.set('hhea', hheaBytes);
  }

  const postBytes = buildPostV2Table(
    nextTables.get('post'),
    glyphInputs.map((g) => g.name),
  );

  nextTables.set('glyf', glyfBytes);
  nextTables.set('loca', locaBytes);
  nextTables.set('maxp', maxpW.toUint8Array());
  nextTables.set('hmtx', hmtxW.toUint8Array());
  nextTables.set('post', postBytes);

  return assembleSfntContainer(0x00010000, nextTables);
}
