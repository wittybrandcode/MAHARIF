import type { GlyphDefinition } from '../types';
import {
  computeSubpathSignedArea,
  dedupePolygonPoints,
  detectPolygonSelfIntersection,
  flattenSubpathToPolygon,
} from './polygonTopology';
import {
  AREA_EPSILON,
  parseSubpaths,
  serializeSubpaths,
  type GlyphWindingReport,
  type ParsedSubpath,
  type PathSegment,
  type PreparedFontExportPaths,
} from './subpathCodec';
import { analyzeGlyphWinding, reverseSubpath } from './windingAnalyzer';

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
      return `د ${ch} ا`;
  }
}
