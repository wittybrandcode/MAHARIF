import { createRecommendedAnchor } from './anchorEngine';
import {
  buildGlyphLookupMap,
  computeCompositeBounds,
  findTransitiveDependentGlyphIds,
  resolveGlyphComposite,
  syncDependentGlyphMetrics,
} from './componentResolver';
import { createDefaultGlyphMetrics } from './fontUnits';
import { propagateLinkedMetrics } from './metricsLinking';
import {
  parseSubpaths,
  type ParsedSubpath,
} from './pathGeometry';
import type {
  BoundingBox,
  FontMetrics,
  FontProject,
  GlyphComponentRef,
  GlyphDefinition,
  GlyphForm,
} from './types';

// ============================================================================
// Shared Geometry Sampling Helpers (pure, deterministic, 60fps-safe)
// ============================================================================

interface Pt {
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

function samplePathPolygons(pathData: string[], curveSteps = 10): Pt[][] {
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

function pointInPolygon(pt: Pt, poly: Pt[]): boolean {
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

function serializeSubpaths(subs: ParsedSubpath[]): string {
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

function translatePathData(pathData: string[], dx: number, dy: number): string[] {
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
    const serialized = serializeSubpaths(shifted);
    if (serialized) out.push(serialized);
  }
  return out;
}

function computePathsBBox(pathData: string[]): BoundingBox | null {
  return computePolygonBounds(samplePathPolygons(pathData, 12));
}

function computePolygonBounds(polys: Pt[][]): BoundingBox | null {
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

function bboxOverlapDepth(a: BoundingBox, b: BoundingBox): number {
  const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  if (ox <= 0 || oy <= 0) return 0;
  return Math.min(ox, oy);
}

// ============================================================================
// 1. MARK CLOUD OVERLAY ENGINE (معاينة التشكيل الجماعي + كشف التصادم)
// ============================================================================

export type MarkCloudZone = 'top' | 'bottom';

export interface MarkCloudSpec {
  productionName: string;
  labelEn: string;
  labelAr: string;
  unicodeChar: string;
  zone: MarkCloudZone;
}

export const MARK_CLOUD_SPECS: MarkCloudSpec[] = [
  { productionName: 'fatha', labelEn: 'Fatha', labelAr: 'فتحة', unicodeChar: 'َ', zone: 'top' },
  { productionName: 'damma', labelEn: 'Damma', labelAr: 'ضمة', unicodeChar: 'ُ', zone: 'top' },
  { productionName: 'shadda', labelEn: 'Shadda', labelAr: 'شدة', unicodeChar: 'ّ', zone: 'top' },
  { productionName: 'sukun', labelEn: 'Sukun', labelAr: 'سكون', unicodeChar: 'ْ', zone: 'top' },
  { productionName: 'fathatan', labelEn: 'Fathatan', labelAr: 'تنوين فتح', unicodeChar: 'ً', zone: 'top' },
  { productionName: 'dammatan', labelEn: 'Dammatan', labelAr: 'تنوين ضم', unicodeChar: 'ٌ', zone: 'top' },
  { productionName: 'kasra', labelEn: 'Kasra', labelAr: 'كسرة', unicodeChar: 'ِ', zone: 'bottom' },
  { productionName: 'kasratan', labelEn: 'Kasratan', labelAr: 'تنوين كسر', unicodeChar: 'ٍ', zone: 'bottom' },
];

export interface MarkCloudItem {
  key: string;
  productionName: string;
  labelEn: string;
  labelAr: string;
  unicodeChar: string;
  zone: MarkCloudZone;
  pathData: string[];
  bounds: BoundingBox;
  anchorPoint: Pt;
  isFallback: boolean;
  colliding: boolean;
  tight: boolean;
  clearanceUnits: number;
}

export interface MarkCloudResult {
  applicable: boolean;
  topAnchor: { x: number; y: number; estimated: boolean };
  bottomAnchor: { x: number; y: number; estimated: boolean };
  items: MarkCloudItem[];
  collisionCount: number;
  tightCount: number;
  minClearance: number | null;
}

function buildSlantedBarPath(cx: number, cy: number, halfW: number, halfH: number, tiltY: number): string {
  const x1 = cx - halfW;
  const y1 = cy - tiltY;
  const x2 = cx + halfW;
  const y2 = cy + tiltY;
  return `M ${x1.toFixed(1)} ${(y1 - halfH).toFixed(1)} L ${x2.toFixed(1)} ${(y2 - halfH).toFixed(1)} L ${x2.toFixed(1)} ${(y2 + halfH).toFixed(1)} L ${x1.toFixed(1)} ${(y1 + halfH).toFixed(1)} Z`;
}

function buildRingPath(cx: number, cy: number, outerR: number, innerR: number): string {
  const k = 0.55228475;
  const ro = outerR;
  const ri = innerR;
  const ko = ro * k;
  const ki = ri * k;
  const outer = [
    `M ${(cx - ro).toFixed(1)} ${cy.toFixed(1)}`,
    `C ${(cx - ro).toFixed(1)} ${(cy + ko).toFixed(1)} ${(cx - ko).toFixed(1)} ${(cy + ro).toFixed(1)} ${cx.toFixed(1)} ${(cy + ro).toFixed(1)}`,
    `C ${(cx + ko).toFixed(1)} ${(cy + ro).toFixed(1)} ${(cx + ro).toFixed(1)} ${(cy + ko).toFixed(1)} ${(cx + ro).toFixed(1)} ${cy.toFixed(1)}`,
    `C ${(cx + ro).toFixed(1)} ${(cy - ko).toFixed(1)} ${(cx + ko).toFixed(1)} ${(cy - ro).toFixed(1)} ${cx.toFixed(1)} ${(cy - ro).toFixed(1)}`,
    `C ${(cx - ko).toFixed(1)} ${(cy - ro).toFixed(1)} ${(cx - ro).toFixed(1)} ${(cy - ko).toFixed(1)} ${(cx - ro).toFixed(1)} ${cy.toFixed(1)}`,
    'Z',
  ].join(' ');
  // Inner hole clockwise (opposite winding)
  const inner = [
    `M ${(cx - ri).toFixed(1)} ${cy.toFixed(1)}`,
    `C ${(cx - ri).toFixed(1)} ${(cy - ki).toFixed(1)} ${(cx - ki).toFixed(1)} ${(cy - ri).toFixed(1)} ${cx.toFixed(1)} ${(cy - ri).toFixed(1)}`,
    `C ${(cx + ki).toFixed(1)} ${(cy - ri).toFixed(1)} ${(cx + ri).toFixed(1)} ${(cy - ki).toFixed(1)} ${(cx + ri).toFixed(1)} ${cy.toFixed(1)}`,
    `C ${(cx + ri).toFixed(1)} ${(cy + ki).toFixed(1)} ${(cx + ki).toFixed(1)} ${(cy + ri).toFixed(1)} ${cx.toFixed(1)} ${(cy + ri).toFixed(1)}`,
    `C ${(cx - ki).toFixed(1)} ${(cy + ri).toFixed(1)} ${(cx - ri).toFixed(1)} ${(cy + ki).toFixed(1)} ${(cx - ri).toFixed(1)} ${cy.toFixed(1)}`,
    'Z',
  ].join(' ');
  return `${outer} ${inner}`;
}

/**
 * Generates clean, calligraphic fallback diacritic outlines centered horizontally at x=0,
 * with bottom at y=0 for top marks and top at y=0 for bottom marks.
 */
export function buildFallbackDiacriticPaths(
  productionName: string,
  unitsPerEm: number,
): { pathData: string[]; anchorOffset: Pt } {
  const s = unitsPerEm / 1000;

  switch (productionName) {
    case 'fatha':
      return {
        pathData: [buildSlantedBarPath(0, 38 * s, 72 * s, 14 * s, 22 * s)],
        anchorOffset: { x: 0, y: 0 },
      };
    case 'fathatan':
      return {
        pathData: [
          buildSlantedBarPath(0, 34 * s, 72 * s, 12 * s, 20 * s),
          buildSlantedBarPath(0, 82 * s, 72 * s, 12 * s, 20 * s),
        ],
        anchorOffset: { x: 0, y: 0 },
      };
    case 'kasra':
      return {
        pathData: [buildSlantedBarPath(0, -38 * s, 72 * s, 14 * s, 22 * s)],
        anchorOffset: { x: 0, y: 0 },
      };
    case 'kasratan':
      return {
        pathData: [
          buildSlantedBarPath(0, -34 * s, 72 * s, 12 * s, 20 * s),
          buildSlantedBarPath(0, -82 * s, 72 * s, 12 * s, 20 * s),
        ],
        anchorOffset: { x: 0, y: 0 },
      };
    case 'sukun':
      return {
        pathData: [buildRingPath(0, 48 * s, 44 * s, 24 * s)],
        anchorOffset: { x: 0, y: 0 },
      };
    case 'shadda': {
      // Classic 3-tooth Arabic shadda silhouette resting cleanly above y=0
      const d = [
        `M ${(-78 * s).toFixed(1)} ${(92 * s).toFixed(1)}`,
        `L ${(-52 * s).toFixed(1)} ${(92 * s).toFixed(1)}`,
        `L ${(-42 * s).toFixed(1)} ${(36 * s).toFixed(1)}`,
        `L ${(-12 * s).toFixed(1)} ${(36 * s).toFixed(1)}`,
        `L ${(-12 * s).toFixed(1)} ${(96 * s).toFixed(1)}`,
        `L ${(12 * s).toFixed(1)} ${(96 * s).toFixed(1)}`,
        `L ${(12 * s).toFixed(1)} ${(36 * s).toFixed(1)}`,
        `L ${(42 * s).toFixed(1)} ${(36 * s).toFixed(1)}`,
        `L ${(52 * s).toFixed(1)} ${(92 * s).toFixed(1)}`,
        `L ${(78 * s).toFixed(1)} ${(92 * s).toFixed(1)}`,
        `L ${(64 * s).toFixed(1)} ${(10 * s).toFixed(1)}`,
        `L ${(-64 * s).toFixed(1)} ${(10 * s).toFixed(1)}`,
        'Z',
      ].join(' ');
      return {
        pathData: [d],
        anchorOffset: { x: 0, y: 0 },
      };
    }
    case 'damma': {
      // Mini calligraphic waw loop with tail curving down-left
      const head = buildRingPath(12 * s, 82 * s, 38 * s, 16 * s);
      const tail = [
        `M ${(46 * s).toFixed(1)} ${(68 * s).toFixed(1)}`,
        `C ${(48 * s).toFixed(1)} ${(22 * s).toFixed(1)} ${(10 * s).toFixed(1)} ${(4 * s).toFixed(1)} ${(-44 * s).toFixed(1)} ${(4 * s).toFixed(1)}`,
        `L ${(-44 * s).toFixed(1)} ${(28 * s).toFixed(1)}`,
        `C ${(0 * s).toFixed(1)} ${(28 * s).toFixed(1)} ${(22 * s).toFixed(1)} ${(36 * s).toFixed(1)} ${(24 * s).toFixed(1)} ${(68 * s).toFixed(1)}`,
        'Z',
      ].join(' ');
      return {
        pathData: [head, tail],
        anchorOffset: { x: 0, y: 0 },
      };
    }
    case 'dammatan': {
      const single = buildFallbackDiacriticPaths('damma', unitsPerEm).pathData;
      return {
        pathData: [
          ...translatePathData(single, -26 * s, 0),
          ...translatePathData(single, 34 * s, 26 * s),
        ],
        anchorOffset: { x: 0, y: 0 },
      };
    }
    default:
      return {
        pathData: [buildSlantedBarPath(0, 38 * s, 60 * s, 12 * s, 16 * s)],
        anchorOffset: { x: 0, y: 0 },
      };
  }
}

function measureContourClearance(
  basePolys: Pt[][],
  baseBounds: BoundingBox | null,
  markPolys: Pt[][],
  markBounds: BoundingBox,
): { colliding: boolean; tight: boolean; clearanceUnits: number } {
  if (basePolys.length === 0 || !baseBounds) {
    return { colliding: false, tight: false, clearanceUnits: 999 };
  }

  // Fast check: if bboxes overlap, test actual polygon containment & distance
  let minSqDist = Infinity;
  let insideAny = false;

  // Check if any mark vertex is inside any base polygon or vice versa
  const bboxOverlaps = bboxOverlapDepth(baseBounds, markBounds) > 0;
  if (bboxOverlaps) {
    outer1: for (const mp of markPolys) {
      for (let i = 0; i < mp.length; i += 2) {
        const pt = mp[i];
        for (const bp of basePolys) {
          if (pointInPolygon(pt, bp)) {
            insideAny = true;
            break outer1;
          }
        }
      }
    }
    if (!insideAny) {
      outer2: for (const bp of basePolys) {
        for (let i = 0; i < bp.length; i += 2) {
          const pt = bp[i];
          for (const mp of markPolys) {
            if (pointInPolygon(pt, mp)) {
              insideAny = true;
              break outer2;
            }
          }
        }
      }
    }
  }

  // Compute nearest vertex-to-vertex distance (accurate within ~3u at 10 steps/segment)
  for (const mp of markPolys) {
    for (const mpt of mp) {
      for (const bp of basePolys) {
        for (const bpt of bp) {
          const dx = mpt.x - bpt.x;
          const dy = mpt.y - bpt.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < minSqDist) minSqDist = d2;
        }
      }
    }
  }

  const minDist = Math.sqrt(minSqDist);
  if (insideAny) {
    const overlap = Math.max(1, Math.round(bboxOverlapDepth(baseBounds, markBounds)));
    return {
      colliding: true,
      tight: false,
      clearanceUnits: -overlap,
    };
  }

  const clearance = Math.round(minDist);
  if (clearance < 4) {
    return { colliding: true, tight: false, clearanceUnits: -Math.max(1, 4 - clearance) };
  }
  return {
    colliding: false,
    tight: clearance < 22,
    clearanceUnits: clearance,
  };
}

/**
 * Computes simultaneous semi-transparent Mark Cloud diacritics above and below the
 * active Arabic glyph, plus live contour-level collision and clearance diagnostics.
 */
export function computeMarkCloudOverlay(
  glyph: GlyphDefinition,
  project: FontProject,
): MarkCloudResult {
  const isMark = glyph.category === 'diacritics' || glyph.form === 'mark';
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const byName = new Map(project.glyphs.map((g) => [g.productionName, g]));

  const existingTop = glyph.anchors.find(
    (a) => a.anchorClass === 'top' || a.name === 'top',
  );
  const existingBottom = glyph.anchors.find(
    (a) => a.anchorClass === 'bottom' || a.name === 'bottom',
  );
  const recTop = createRecommendedAnchor(glyph, 'top', project.metrics, []);
  const recBottom = createRecommendedAnchor(glyph, 'bottom', project.metrics, []);

  const topAnchor = existingTop
    ? { x: existingTop.x, y: existingTop.y, estimated: false }
    : { x: recTop.x, y: recTop.y, estimated: true };
  const bottomAnchor = existingBottom
    ? { x: existingBottom.x, y: existingBottom.y, estimated: false }
    : { x: recBottom.x, y: recBottom.y, estimated: true };

  if (isMark) {
    return {
      applicable: false,
      topAnchor,
      bottomAnchor,
      items: [],
      collisionCount: 0,
      tightCount: 0,
      minClearance: null,
    };
  }

  const resolvedBase = resolveGlyphComposite(glyph, glyphsById);
  const basePolys = samplePathPolygons(resolvedBase.allFontUnitPaths, 8);
  const baseBounds = computePolygonBounds(basePolys);

  const items: MarkCloudItem[] = [];
  let collisionCount = 0;
  let tightCount = 0;
  let minClearance: number | null = null;

  for (const spec of MARK_CLOUD_SPECS) {
    const targetAnchor = spec.zone === 'top' ? topAnchor : bottomAnchor;
    const markGlyph = byName.get(spec.productionName);
    let placedPaths: string[] = [];
    let isFallback = false;

    if (markGlyph) {
      const resolvedMark = resolveGlyphComposite(markGlyph, glyphsById);
      if (resolvedMark.allFontUnitPaths.length > 0) {
        const markAnchorClass = spec.zone === 'top' ? 'mark_top' : 'mark_bottom';
        const explicitMarkAnchor =
          markGlyph.anchors.find((a) => a.anchorClass === markAnchorClass) ??
          markGlyph.anchors.find((a) => a.name === `_${spec.zone}`);
        const markBoundsRaw = computeCompositeBounds(markGlyph, glyphsById);
        const markOrigin: Pt = explicitMarkAnchor
          ? { x: explicitMarkAnchor.x, y: explicitMarkAnchor.y }
          : markBoundsRaw
            ? {
                x: (markBoundsRaw.minX + markBoundsRaw.maxX) / 2,
                y: spec.zone === 'top' ? markBoundsRaw.minY : markBoundsRaw.maxY,
              }
            : { x: 0, y: 0 };

        const dx = targetAnchor.x - markOrigin.x;
        const dy = targetAnchor.y - markOrigin.y;
        placedPaths = translatePathData(resolvedMark.allFontUnitPaths, dx, dy);
      }
    }

    if (placedPaths.length === 0) {
      isFallback = true;
      const fallback = buildFallbackDiacriticPaths(
        spec.productionName,
        project.metrics.unitsPerEm,
      );
      placedPaths = translatePathData(
        fallback.pathData,
        targetAnchor.x - fallback.anchorOffset.x,
        targetAnchor.y - fallback.anchorOffset.y,
      );
    }

    const markPolys = samplePathPolygons(placedPaths, 8);
    const markBounds = computePolygonBounds(markPolys);
    if (!markBounds) continue;

    const clearance = measureContourClearance(basePolys, baseBounds, markPolys, markBounds);
    if (clearance.colliding) collisionCount++;
    if (clearance.tight) tightCount++;
    if (basePolys.length > 0) {
      minClearance =
        minClearance === null
          ? clearance.clearanceUnits
          : Math.min(minClearance, clearance.clearanceUnits);
    }

    items.push({
      key: spec.productionName,
      productionName: spec.productionName,
      labelEn: spec.labelEn,
      labelAr: spec.labelAr,
      unicodeChar: spec.unicodeChar,
      zone: spec.zone,
      pathData: placedPaths,
      bounds: markBounds,
      anchorPoint: { x: targetAnchor.x, y: targetAnchor.y },
      isFallback,
      colliding: clearance.colliding,
      tight: clearance.tight,
      clearanceUnits: clearance.clearanceUnits,
    });
  }

  return {
    applicable: true,
    topAnchor,
    bottomAnchor,
    items,
    collisionCount,
    tightCount,
    minClearance,
  };
}

// ============================================================================
// 2. LIVE JOINING & OVERLAP DIAGNOSTICS ENGINE (معاينة وصلات الحروف الحية)
// ============================================================================

export type JoinSeamStatus = 'ok' | 'gap' | 'step_mismatch' | 'no_artwork';

export interface JoinSeamBand {
  yMin: number;
  yMax: number;
  thickness: number;
}

export interface JoinSeamReport {
  side: 'right' | 'left';
  seamX: number;
  neighborGlyphId: string | null;
  neighborProductionName: string | null;
  neighborShiftX: number;
  neighborShiftY: number;
  alignedBy: 'cursive_anchor' | 'advance_width';
  status: JoinSeamStatus;
  overlapUnits: number;
  activeBand: JoinSeamBand | null;
  neighborBand: JoinSeamBand | null;
  verticalStepDelta: number;
  thicknessDelta: number;
}

export interface LiveJoiningDiagnostics {
  applicable: boolean;
  rightSeam: JoinSeamReport | null;
  leftSeam: JoinSeamReport | null;
  overallStatus: JoinSeamStatus;
}

function measureSeamEdgeAndBand(
  polys: Pt[][],
  side: 'leftmost' | 'rightmost',
  bandWidth: number,
  fontMetrics: FontMetrics,
): { edgeX: number; band: JoinSeamBand } | null {
  const allPts: Pt[] = [];
  for (const poly of polys) {
    for (const pt of poly) {
      allPts.push(pt);
    }
  }
  if (allPts.length === 0) return null;

  // Prefer points in the Arabic Kashida / baseline joining zone so overhanging ascenders/dots don't fool the seam detector
  const zoneMinY = fontMetrics.descender * 0.45;
  const zoneMaxY = Math.max(fontMetrics.arabicBodyHeight * 0.9, fontMetrics.unitsPerEm * 0.35);
  const zonePts = allPts.filter((p) => p.y >= zoneMinY && p.y <= zoneMaxY);
  const refPts = zonePts.length >= 4 ? zonePts : allPts;

  const edgeX =
    side === 'rightmost'
      ? Math.max(...refPts.map((p) => p.x))
      : Math.min(...refPts.map((p) => p.x));

  const slicePts = refPts.filter((p) => Math.abs(p.x - edgeX) <= bandWidth);
  const bandPts = slicePts.length >= 2 ? slicePts : refPts;

  let yMin = Infinity;
  let yMax = -Infinity;
  for (const pt of bandPts) {
    if (pt.y < yMin) yMin = pt.y;
    if (pt.y > yMax) yMax = pt.y;
  }

  return {
    edgeX,
    band: {
      yMin: Math.round(yMin),
      yMax: Math.round(yMax),
      thickness: Math.round(Math.max(0, yMax - yMin)),
    },
  };
}

function analyzeSingleJoinSeam(params: {
  side: 'right' | 'left';
  activeGlyph: GlyphDefinition;
  activePolys: Pt[][];
  neighborGlyph: GlyphDefinition | null;
  glyphsById: Map<string, GlyphDefinition>;
  fontMetrics: FontMetrics;
}): JoinSeamReport {
  const { side, activeGlyph, activePolys, neighborGlyph, glyphsById, fontMetrics } = params;

  let neighborShiftX = 0;
  let neighborShiftY = 0;
  let alignedBy: 'cursive_anchor' | 'advance_width' = 'advance_width';

  if (neighborGlyph) {
    if (side === 'right') {
      const activeEntry = activeGlyph.anchors.find((a) => a.anchorClass === 'entry');
      const nbExit = neighborGlyph.anchors.find((a) => a.anchorClass === 'exit');
      if (activeEntry && nbExit) {
        neighborShiftX = Math.round(activeEntry.x - nbExit.x);
        neighborShiftY = Math.round(activeEntry.y - nbExit.y);
        alignedBy = 'cursive_anchor';
      } else {
        neighborShiftX = Math.round(activeGlyph.metrics.advanceWidth);
      }
    } else {
      const activeExit = activeGlyph.anchors.find((a) => a.anchorClass === 'exit');
      const nbEntry = neighborGlyph.anchors.find((a) => a.anchorClass === 'entry');
      if (activeExit && nbEntry) {
        neighborShiftX = Math.round(activeExit.x - nbEntry.x);
        neighborShiftY = Math.round(activeExit.y - nbEntry.y);
        alignedBy = 'cursive_anchor';
      } else {
        neighborShiftX = Math.round(-neighborGlyph.metrics.advanceWidth);
      }
    }
  }

  const seamX =
    side === 'right'
      ? Math.round(activeGlyph.metrics.advanceWidth)
      : 0;

  if (activePolys.length === 0) {
    return {
      side,
      seamX,
      neighborGlyphId: neighborGlyph?.id ?? null,
      neighborProductionName: neighborGlyph?.productionName ?? null,
      neighborShiftX,
      neighborShiftY,
      alignedBy,
      status: 'no_artwork',
      overlapUnits: 0,
      activeBand: null,
      neighborBand: null,
      verticalStepDelta: 0,
      thicknessDelta: 0,
    };
  }

  const bandWidth = Math.max(36, fontMetrics.unitsPerEm * 0.048);
  const activeMeasure = measureSeamEdgeAndBand(
    activePolys,
    side === 'right' ? 'rightmost' : 'leftmost',
    bandWidth,
    fontMetrics,
  );

  let neighborMeasure: { edgeX: number; band: JoinSeamBand } | null = null;
  if (neighborGlyph) {
    const resolvedNb = resolveGlyphComposite(neighborGlyph, glyphsById);
    if (resolvedNb.allFontUnitPaths.length > 0) {
      const shiftedNbPaths = translatePathData(
        resolvedNb.allFontUnitPaths,
        neighborShiftX,
        neighborShiftY,
      );
      const nbPolys = samplePathPolygons(shiftedNbPaths, 8);
      neighborMeasure = measureSeamEdgeAndBand(
        nbPolys,
        side === 'right' ? 'leftmost' : 'rightmost',
        bandWidth,
        fontMetrics,
      );
    }
  }

  if (!activeMeasure) {
    return {
      side,
      seamX,
      neighborGlyphId: neighborGlyph?.id ?? null,
      neighborProductionName: neighborGlyph?.productionName ?? null,
      neighborShiftX,
      neighborShiftY,
      alignedBy,
      status: 'no_artwork',
      overlapUnits: 0,
      activeBand: null,
      neighborBand: neighborMeasure?.band ?? null,
      verticalStepDelta: 0,
      thicknessDelta: 0,
    };
  }

  const targetEdgeX = neighborMeasure ? neighborMeasure.edgeX : seamX;
  // Positive overlapUnits => active glyph reaches or overlaps target edge cleanly
  // Negative overlapUnits => visible white gap between active glyph and neighbor/seam
  const overlapUnits = Math.round(
    side === 'right'
      ? activeMeasure.edgeX - targetEdgeX
      : targetEdgeX - activeMeasure.edgeX,
  );

  let verticalStepDelta = 0;
  let thicknessDelta = 0;
  if (neighborMeasure) {
    const dMin = Math.abs(activeMeasure.band.yMin - neighborMeasure.band.yMin);
    const dMax = Math.abs(activeMeasure.band.yMax - neighborMeasure.band.yMax);
    verticalStepDelta = Math.round(Math.max(dMin, dMax));
    thicknessDelta = Math.round(
      Math.abs(activeMeasure.band.thickness - neighborMeasure.band.thickness),
    );
  }

  const GAP_TOLERANCE = -4; // >= -4u counts as touching/connected cleanly
  const STEP_TOLERANCE = Math.max(16, Math.round(fontMetrics.unitsPerEm * 0.018));

  let status: JoinSeamStatus = 'ok';
  if (overlapUnits < GAP_TOLERANCE) {
    status = 'gap';
  } else if (
    neighborMeasure &&
    (verticalStepDelta > STEP_TOLERANCE || thicknessDelta > STEP_TOLERANCE)
  ) {
    status = 'step_mismatch';
  }

  return {
    side,
    seamX,
    neighborGlyphId: neighborGlyph?.id ?? null,
    neighborProductionName: neighborGlyph?.productionName ?? null,
    neighborShiftX,
    neighborShiftY,
    alignedBy,
    status,
    overlapUnits,
    activeBand: activeMeasure.band,
    neighborBand: neighborMeasure?.band ?? null,
    verticalStepDelta,
    thicknessDelta,
  };
}

/**
 * Analyzes Arabic cursive joining seams (right/left) for initial, medial, and final
 * forms against adjacent neighbor glyphs, reporting exact overlap/gap and Kashida step alignment.
 */
export function computeLiveJoiningDiagnostics(
  glyph: GlyphDefinition,
  project: FontProject,
  neighbors: { rightNeighbor: GlyphDefinition | null; leftNeighbor: GlyphDefinition | null },
): LiveJoiningDiagnostics {
  const needsRight = glyph.form === 'medial' || glyph.form === 'final';
  const needsLeft = glyph.form === 'initial' || glyph.form === 'medial';

  if (!needsRight && !needsLeft) {
    return {
      applicable: false,
      rightSeam: null,
      leftSeam: null,
      overallStatus: 'ok',
    };
  }

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const resolvedActive = resolveGlyphComposite(glyph, glyphsById);
  const activePolys = samplePathPolygons(resolvedActive.allFontUnitPaths, 8);

  const rightSeam = needsRight
    ? analyzeSingleJoinSeam({
        side: 'right',
        activeGlyph: glyph,
        activePolys,
        neighborGlyph: neighbors.rightNeighbor,
        glyphsById,
        fontMetrics: project.metrics,
      })
    : null;

  const leftSeam = needsLeft
    ? analyzeSingleJoinSeam({
        side: 'left',
        activeGlyph: glyph,
        activePolys,
        neighborGlyph: neighbors.leftNeighbor,
        glyphsById,
        fontMetrics: project.metrics,
      })
    : null;

  const statuses = [rightSeam?.status, leftSeam?.status].filter(
    (s): s is JoinSeamStatus => Boolean(s),
  );

  let overallStatus: JoinSeamStatus = 'ok';
  if (statuses.includes('no_artwork')) overallStatus = 'no_artwork';
  else if (statuses.includes('gap')) overallStatus = 'gap';
  else if (statuses.includes('step_mismatch')) overallStatus = 'step_mismatch';

  return {
    applicable: true,
    rightSeam,
    leftSeam,
    overallStatus,
  };
}

// ============================================================================
// 3. SMART DOT COMPONENTS ENGINE (نظام مكونات النقاط الذكية لعائلات الرسم)
// ============================================================================

export type MasterDotKind = 'nuqta1' | 'nuqta2' | 'nuqta3';
export type SmartDotStyle = 'diamond' | 'round' | 'square';
export type SmartDotPosition = 'above' | 'below';

export interface SmartDotLetterSpec {
  baseName: string;
  dotKind: MasterDotKind;
  position: SmartDotPosition;
  forms?: GlyphForm[];
}

export interface SmartDotFamilySpec {
  id: string;
  labelEn: string;
  labelAr: string;
  sampleChars: string;
  memberBaseNames: string[];
  dottedLetters: SmartDotLetterSpec[];
}

export const SMART_DOT_FAMILIES: SmartDotFamilySpec[] = [
  {
    id: 'beh_family',
    labelEn: 'Beh / Teh / Theh / Noon / Yeh',
    labelAr: 'عائلة الباء (ب ت ث ن ي)',
    sampleChars: 'ب ت ث ن ي',
    memberBaseNames: ['beh', 'teh', 'theh', 'noon', 'yeh'],
    dottedLetters: [
      { baseName: 'beh', dotKind: 'nuqta1', position: 'below' },
      { baseName: 'teh', dotKind: 'nuqta2', position: 'above' },
      { baseName: 'theh', dotKind: 'nuqta3', position: 'above' },
      { baseName: 'noon', dotKind: 'nuqta1', position: 'above' },
      { baseName: 'yeh', dotKind: 'nuqta2', position: 'below' },
    ],
  },
  {
    id: 'jeem_family',
    labelEn: 'Jeem / Hah / Khah',
    labelAr: 'عائلة الحاء (ج ح خ)',
    sampleChars: 'ج ح خ',
    memberBaseNames: ['jeem', 'hah', 'khah'],
    dottedLetters: [
      { baseName: 'jeem', dotKind: 'nuqta1', position: 'below' },
      { baseName: 'khah', dotKind: 'nuqta1', position: 'above' },
    ],
  },
  {
    id: 'dal_family',
    labelEn: 'Dal / Thal',
    labelAr: 'عائلة الدال (د ذ)',
    sampleChars: 'د ذ',
    memberBaseNames: ['dal', 'thal'],
    dottedLetters: [{ baseName: 'thal', dotKind: 'nuqta1', position: 'above' }],
  },
  {
    id: 'reh_family',
    labelEn: 'Reh / Zain',
    labelAr: 'عائلة الراء (ر ز)',
    sampleChars: 'ر ز',
    memberBaseNames: ['reh', 'zain'],
    dottedLetters: [{ baseName: 'zain', dotKind: 'nuqta1', position: 'above' }],
  },
  {
    id: 'seen_family',
    labelEn: 'Seen / Sheen',
    labelAr: 'عائلة السين (س ش)',
    sampleChars: 'س ش',
    memberBaseNames: ['seen', 'sheen'],
    dottedLetters: [{ baseName: 'sheen', dotKind: 'nuqta3', position: 'above' }],
  },
  {
    id: 'sad_family',
    labelEn: 'Sad / Dad',
    labelAr: 'عائلة الصاد (ص ض)',
    sampleChars: 'ص ض',
    memberBaseNames: ['sad', 'dad'],
    dottedLetters: [{ baseName: 'dad', dotKind: 'nuqta1', position: 'above' }],
  },
  {
    id: 'tah_family',
    labelEn: 'Tah / Zah',
    labelAr: 'عائلة الطاء (ط ظ)',
    sampleChars: 'ط ظ',
    memberBaseNames: ['tah', 'zah'],
    dottedLetters: [{ baseName: 'zah', dotKind: 'nuqta1', position: 'above' }],
  },
  {
    id: 'ain_family',
    labelEn: 'Ain / Ghain',
    labelAr: 'عائلة العين (ع غ)',
    sampleChars: 'ع غ',
    memberBaseNames: ['ain', 'ghain'],
    dottedLetters: [{ baseName: 'ghain', dotKind: 'nuqta1', position: 'above' }],
  },
  {
    id: 'feh_family',
    labelEn: 'Feh / Qaf',
    labelAr: 'عائلة الفاء والقاف (ف ق)',
    sampleChars: 'ف ق',
    memberBaseNames: ['feh', 'qaf'],
    dottedLetters: [
      { baseName: 'feh', dotKind: 'nuqta1', position: 'above' },
      { baseName: 'qaf', dotKind: 'nuqta2', position: 'above' },
    ],
  },
  {
    id: 'heh_family',
    labelEn: 'Heh / Teh Marbuta',
    labelAr: 'عائلة الهاء والتاء المربوطة (ه ة)',
    sampleChars: 'ه ة',
    memberBaseNames: ['heh', 'tehMarbuta'],
    dottedLetters: [{ baseName: 'tehMarbuta', dotKind: 'nuqta2', position: 'above' }],
  },
];

export const SMART_DOT_COMPONENT_PREFIX = 'comp_smartdot_';

export function extractGlyphBaseProductionName(productionName: string): string {
  return productionName.replace(/\.(init|medi|fina|isol)$/, '');
}

export function detectSmartDotFamilyForGlyph(
  glyph: GlyphDefinition,
): SmartDotFamilySpec | null {
  const baseName = extractGlyphBaseProductionName(glyph.productionName);
  return (
    SMART_DOT_FAMILIES.find((fam) => fam.memberBaseNames.includes(baseName)) ?? null
  );
}

export function findSmartDotSpecForGlyph(
  glyph: GlyphDefinition,
): { family: SmartDotFamilySpec; spec: SmartDotLetterSpec } | null {
  const baseName = extractGlyphBaseProductionName(glyph.productionName);
  for (const family of SMART_DOT_FAMILIES) {
    const spec = family.dottedLetters.find(
      (item) =>
        item.baseName === baseName &&
        (!item.forms || item.forms.includes(glyph.form)),
    );
    if (spec) return { family, spec };
  }
  return null;
}

function buildSingleDotContour(
  cx: number,
  cy: number,
  radius: number,
  style: SmartDotStyle,
): string {
  if (style === 'round') {
    const k = radius * 0.55228475;
    return [
      `M ${(cx - radius).toFixed(1)} ${cy.toFixed(1)}`,
      `C ${(cx - radius).toFixed(1)} ${(cy + k).toFixed(1)} ${(cx - k).toFixed(1)} ${(cy + radius).toFixed(1)} ${cx.toFixed(1)} ${(cy + radius).toFixed(1)}`,
      `C ${(cx + k).toFixed(1)} ${(cy + radius).toFixed(1)} ${(cx + radius).toFixed(1)} ${(cy + k).toFixed(1)} ${(cx + radius).toFixed(1)} ${cy.toFixed(1)}`,
      `C ${(cx + radius).toFixed(1)} ${(cy - k).toFixed(1)} ${(cx + k).toFixed(1)} ${(cy - radius).toFixed(1)} ${cx.toFixed(1)} ${(cy - radius).toFixed(1)}`,
      `C ${(cx - k).toFixed(1)} ${(cy - radius).toFixed(1)} ${(cx - radius).toFixed(1)} ${(cy - k).toFixed(1)} ${(cx - radius).toFixed(1)} ${cy.toFixed(1)}`,
      'Z',
    ].join(' ');
  }
  if (style === 'square') {
    const h = radius * 0.86;
    return [
      `M ${(cx - h).toFixed(1)} ${(cy - h).toFixed(1)}`,
      `L ${(cx + h).toFixed(1)} ${(cy - h).toFixed(1)}`,
      `L ${(cx + h).toFixed(1)} ${(cy + h).toFixed(1)}`,
      `L ${(cx - h).toFixed(1)} ${(cy + h).toFixed(1)}`,
      'Z',
    ].join(' ');
  }
  // Traditional calligraphic diamond (nuqta ◇) with CCW winding
  const rx = radius * 1.04;
  const ry = radius * 0.96;
  return [
    `M ${cx.toFixed(1)} ${(cy - ry).toFixed(1)}`,
    `L ${(cx + rx).toFixed(1)} ${cy.toFixed(1)}`,
    `L ${cx.toFixed(1)} ${(cy + ry).toFixed(1)}`,
    `L ${(cx - rx).toFixed(1)} ${cy.toFixed(1)}`,
    'Z',
  ].join(' ');
}

export function buildMasterDotPaths(
  kind: MasterDotKind,
  fontMetrics: FontMetrics,
  style: SmartDotStyle = 'diamond',
  customDotSize?: number,
): string[] {
  const dotSize = Math.max(
    36,
    Math.min(
      Math.round(fontMetrics.unitsPerEm * 0.24),
      Math.round(customDotSize ?? fontMetrics.unitsPerEm * 0.095),
    ),
  );
  const r = dotSize / 2;
  const gap = Math.round(dotSize * 0.24);
  const stepX = dotSize + gap;

  let rawPaths: string[] = [];
  if (kind === 'nuqta1') {
    rawPaths = [buildSingleDotContour(r, r, r, style)];
  } else if (kind === 'nuqta2') {
    rawPaths = [
      buildSingleDotContour(r, r, r, style),
      buildSingleDotContour(r + stepX, r, r, style),
    ];
  } else {
    // 3 dots arranged in classic Arabic pyramid (2 bottom, 1 top centered)
    const rowStepY = Math.round(dotSize * 0.88);
    rawPaths = [
      buildSingleDotContour(r, r, r, style),
      buildSingleDotContour(r + stepX, r, r, style),
      buildSingleDotContour(r + stepX / 2, r + rowStepY, r, style),
    ];
  }

  // Normalize so minX = 0, minY = 0 for clean predictable component placement
  const rawBounds = computePathsBBox(rawPaths);
  if (!rawBounds) return rawPaths;
  return translatePathData(rawPaths, -rawBounds.minX, -rawBounds.minY);
}

const MASTER_DOT_META: Record<
  MasterDotKind,
  { arabicName: string; transliteration: string; display: string }
> = {
  nuqta1: {
    arabicName: 'نقطة مفردة (مكون)',
    transliteration: 'Nuqta Single Master',
    display: '•',
  },
  nuqta2: {
    arabicName: 'نقطتان (مكون)',
    transliteration: 'Nuqta Double Master',
    display: '••',
  },
  nuqta3: {
    arabicName: 'ثلاث نقاط (مكون)',
    transliteration: 'Nuqta Triple Master',
    display: '⁖',
  },
};

export function buildMasterDotGlyph(
  kind: MasterDotKind,
  fontMetrics: FontMetrics,
  style: SmartDotStyle = 'diamond',
  customDotSize?: number,
): GlyphDefinition {
  const now = new Date().toISOString();
  const pathData = buildMasterDotPaths(kind, fontMetrics, style, customDotSize);
  const rawBox = computePathsBBox(pathData) ?? {
    minX: 0,
    minY: 0,
    maxX: 100,
    maxY: 100,
    width: 100,
    height: 100,
  };
  const bounds: BoundingBox = {
    minX: Math.round(rawBox.minX * 100) / 100,
    minY: Math.round(rawBox.minY * 100) / 100,
    maxX: Math.round(rawBox.maxX * 100) / 100,
    maxY: Math.round(rawBox.maxY * 100) / 100,
    width: Math.max(0, Math.round(rawBox.width * 100) / 100),
    height: Math.max(0, Math.round(rawBox.height * 100) / 100),
  };
  const meta = MASTER_DOT_META[kind];
  const baseMetrics = createDefaultGlyphMetrics(fontMetrics, false);
  const adv = Math.max(80, Math.round(bounds.width + fontMetrics.unitsPerEm * 0.08));
  const lsb = Math.round((adv - bounds.width) / 2);

  return {
    id: `glyph_component_${kind}`,
    productionName: kind,
    category: 'alternates',
    baseChar: meta.display,
    referenceDisplay: meta.display,
    unicode: null,
    baseUnicode: null,
    arabicName: meta.arabicName,
    transliteration: meta.transliteration,
    joiningType: 'non_joining',
    form: 'symbol',
    openTypeFeature: null,
    required: false,
    status: 'ready',
    asset: {
      id: `asset_${kind}_${Date.now().toString(36)}`,
      originalFilename: `${kind}.svg`,
      importedAt: now,
      rawSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.ceil(bounds.width)} ${Math.ceil(bounds.height)}">${pathData.map((d) => `<path d="${d}" />`).join('')}</svg>`,
      normalizedPathData: pathData,
      fillRule: 'nonzero',
      viewBox: {
        x: bounds.minX,
        y: bounds.minY,
        width: Math.max(1, bounds.width),
        height: Math.max(1, bounds.height),
      },
      boundsInFontUnits: bounds,
      warnings: [],
    },
    components: [],
    metrics: {
      ...baseMetrics,
      advanceWidth: adv,
      leftSideBearing: lsb,
      rightSideBearing: adv - lsb - Math.round(bounds.width),
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
    },
    anchors: [],
    guides: [],
    validationIssues: [],
    notes: 'Smart Arabic Dot Master Component',
    updatedAt: now,
  };
}

export interface ApplySmartDotsOptions {
  familyId: string;
  scope: 'current_glyph' | 'family_all_forms';
  activeGlyphId?: string;
  style?: SmartDotStyle;
  dotSize?: number;
  regenerateMasters?: boolean;
}

export interface ApplySmartDotsResult {
  nextProject: FontProject;
  createdMasters: MasterDotKind[];
  updatedMasters: MasterDotKind[];
  linkedGlyphIds: string[];
  linkedProductionNames: string[];
}

function getAnatomicalDotXRatio(
  baseName: string,
  form: GlyphForm,
  width: number,
  height: number,
): number {
  const aspect = height > 1e-3 ? width / height : 1;
  if (form === 'isolated' || form === 'final') {
    if (baseName === 'feh' && aspect > 1.05) return 0.68;
    if (baseName === 'qaf' && aspect > 0.95) return 0.56;
    if (baseName === 'sheen' && aspect > 1.05) return 0.62;
    if (baseName === 'dad' && aspect > 1.05) return 0.6;
    if ((baseName === 'jeem' || baseName === 'khah') && aspect > 0.95) return 0.52;
  }
  if (
    form === 'initial' &&
    aspect > 1.1 &&
    (baseName === 'beh' ||
      baseName === 'teh' ||
      baseName === 'theh' ||
      baseName === 'noon' ||
      baseName === 'yeh')
  ) {
    return 0.58;
  }
  return 0.5;
}

export function computeSmartDotPlacement(
  targetGlyph: GlyphDefinition,
  dotMaster: GlyphDefinition,
  position: SmartDotPosition,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  fontMetrics: FontMetrics,
): { offsetX: number; offsetY: number } {
  const dotBounds = computeCompositeBounds(dotMaster, glyphsById) ?? {
    minX: 0,
    minY: 0,
    maxX: 100,
    maxY: 100,
    width: 100,
    height: 100,
  };

  // Measure target glyph body bounds EXCLUDING any existing smart dot components
  const nonDotComponents = (targetGlyph.components ?? []).filter(
    (c) => !c.id.startsWith(SMART_DOT_COMPONENT_PREFIX),
  );
  const bodyOnlyGlyph: GlyphDefinition = {
    ...targetGlyph,
    components: nonDotComponents,
  };
  const bodyBounds = computeCompositeBounds(bodyOnlyGlyph, glyphsById);
  const clearance = Math.max(24, Math.round(fontMetrics.unitsPerEm * 0.055));
  const baseName = extractGlyphBaseProductionName(targetGlyph.productionName);

  const anchor = targetGlyph.anchors.find((a) =>
    position === 'above'
      ? a.anchorClass === 'top' || a.name === 'top'
      : a.anchorClass === 'bottom' || a.name === 'bottom',
  );

  let centerX: number;
  if (bodyBounds) {
    const xRatio = getAnatomicalDotXRatio(
      baseName,
      targetGlyph.form,
      bodyBounds.width,
      bodyBounds.height,
    );
    const rawCenterX = bodyBounds.minX + bodyBounds.width * xRatio;
    const margin = Math.min(bodyBounds.width * 0.25, dotBounds.width * 0.2);
    centerX =
      bodyBounds.width > 0
        ? Math.max(bodyBounds.minX + margin, Math.min(bodyBounds.maxX - margin, rawCenterX))
        : rawCenterX;
  } else if (anchor) {
    centerX = anchor.x;
  } else {
    centerX = targetGlyph.metrics.advanceWidth / 2;
  }

  const offsetX = Math.round(centerX - (dotBounds.minX + dotBounds.width / 2));

  let offsetY: number;
  if (position === 'above') {
    if (bodyBounds) {
      offsetY = Math.round(bodyBounds.maxY + clearance - dotBounds.minY);
    } else if (anchor) {
      offsetY = Math.round(anchor.y - dotBounds.height - clearance * 0.4);
    } else {
      offsetY = Math.round(fontMetrics.arabicBodyHeight + clearance);
    }
  } else if (
    baseName === 'jeem' &&
    (targetGlyph.form === 'isolated' || targetGlyph.form === 'final') &&
    bodyBounds &&
    bodyBounds.height > dotBounds.height * 2.1
  ) {
    // Classic Arabic Jeem (ج): dot sits centered inside the curved lower belly cavity
    const bellyCenterY = bodyBounds.minY + bodyBounds.height * 0.34;
    offsetY = Math.round(bellyCenterY - (dotBounds.minY + dotBounds.height / 2));
  } else {
    if (bodyBounds) {
      offsetY = Math.round(bodyBounds.minY - clearance - dotBounds.maxY);
    } else if (anchor) {
      offsetY = Math.round(anchor.y + clearance * 0.4);
    } else {
      offsetY = Math.round(-clearance - dotBounds.height);
    }
  }

  return { offsetX, offsetY };
}

/**
 * Re-aligns unlocked Smart Dot components (`comp_smartdot_*`) on glyphs whose
 * referenced root body changed (width, height, or Live Spine stroke), keeping dots
 * centered and collision-free while preserving `locked: true` dots and direct manual
 * nudges on the touched glyph itself.
 */
export function realignDependentSmartDots(
  glyphs: GlyphDefinition[],
  touchedGlyphIds: readonly string[] | undefined,
  fontMetrics: FontMetrics,
): GlyphDefinition[] {
  let candidateIds: Set<string>;
  if (touchedGlyphIds && touchedGlyphIds.length > 0) {
    const touchedSet = new Set(touchedGlyphIds);
    const transitive = findTransitiveDependentGlyphIds(glyphs, touchedGlyphIds);
    candidateIds = new Set(transitive.filter((id) => !touchedSet.has(id)));
    if (candidateIds.size === 0) return glyphs;
  } else {
    candidateIds = new Set(
      glyphs
        .filter((g) =>
          (g.components ?? []).some(
            (c) =>
              c.id.startsWith(SMART_DOT_COMPONENT_PREFIX) &&
              !c.locked &&
              c.visible !== false,
          ),
        )
        .map((g) => g.id),
    );
    if (candidateIds.size === 0) return glyphs;
  }

  const glyphsById = buildGlyphLookupMap(glyphs);
  const now = new Date().toISOString();
  let changed = false;

  const nextGlyphs = glyphs.map((glyph) => {
    if (!candidateIds.has(glyph.id)) return glyph;
    const comps = glyph.components ?? [];
    const hasUnlockedSmartDot = comps.some(
      (c) =>
        c.id.startsWith(SMART_DOT_COMPONENT_PREFIX) &&
        !c.locked &&
        c.visible !== false,
    );
    if (!hasUnlockedSmartDot) return glyph;

    const nonDotComps = comps.filter((c) => !c.id.startsWith(SMART_DOT_COMPONENT_PREFIX));
    const bodyOnlyGlyph: GlyphDefinition = { ...glyph, components: nonDotComps };
    const bodyBounds = computeCompositeBounds(bodyOnlyGlyph, glyphsById);
    if (!bodyBounds) return glyph;

    const specMatch = findSmartDotSpecForGlyph(glyph);
    let glyphChanged = false;

    const nextComponents = comps.map((comp) => {
      if (
        !comp.id.startsWith(SMART_DOT_COMPONENT_PREFIX) ||
        comp.locked ||
        comp.visible === false
      ) {
        return comp;
      }
      const dotMaster = glyphsById.get(comp.sourceGlyphId);
      if (!dotMaster) return comp;

      let position: SmartDotPosition;
      if (specMatch) {
        position = specMatch.spec.position;
      } else {
        const dotBounds = computeCompositeBounds(dotMaster, glyphsById);
        const dotMidY = dotBounds
          ? (dotBounds.minY + dotBounds.maxY) / 2 + comp.offsetY
          : comp.offsetY;
        const bodyMidY = (bodyBounds.minY + bodyBounds.maxY) / 2;
        position = dotMidY < bodyMidY ? 'below' : 'above';
      }

      const { offsetX, offsetY } = computeSmartDotPlacement(
        glyph,
        dotMaster,
        position,
        glyphsById,
        fontMetrics,
      );

      if (Math.abs(offsetX - comp.offsetX) < 1 && Math.abs(offsetY - comp.offsetY) < 1) {
        return comp;
      }

      glyphChanged = true;
      return {
        ...comp,
        offsetX,
        offsetY,
      };
    });

    if (!glyphChanged) return glyph;
    changed = true;
    return {
      ...glyph,
      components: nextComponents,
      updatedAt: now,
    };
  });

  return changed ? nextGlyphs : glyphs;
}

/**
 * Ensures reusable Arabic master dot glyphs (`nuqta1`, `nuqta2`, `nuqta3`) exist in the
 * project and links them cleanly onto matching dotted letters (active glyph or full family
 * across all positional forms) without creating duplicates on re-run.
 */
export function applySmartDotComponentsToProject(
  project: FontProject,
  options: ApplySmartDotsOptions,
): ApplySmartDotsResult {
  const family =
    SMART_DOT_FAMILIES.find((f) => f.id === options.familyId) ?? SMART_DOT_FAMILIES[0];
  const style = options.style ?? 'diamond';
  const now = new Date().toISOString();

  // Determine which target glyphs will be linked
  const targetMatches: Array<{ glyph: GlyphDefinition; spec: SmartDotLetterSpec }> = [];
  for (const glyph of project.glyphs) {
    if (options.scope === 'current_glyph' && glyph.id !== options.activeGlyphId) {
      continue;
    }
    const baseName = extractGlyphBaseProductionName(glyph.productionName);
    const spec = family.dottedLetters.find(
      (item) =>
        item.baseName === baseName &&
        (!item.forms || item.forms.includes(glyph.form)),
    );
    if (spec) {
      targetMatches.push({ glyph, spec });
    }
  }

  // Always ensure the needed dot kinds for the family (or matched glyphs) exist
  const requiredDotKinds = new Set<MasterDotKind>(
    targetMatches.length > 0
      ? targetMatches.map((m) => m.spec.dotKind)
      : family.dottedLetters.map((d) => d.dotKind),
  );

  const createdMasters: MasterDotKind[] = [];
  const updatedMasters: MasterDotKind[] = [];
  let nextGlyphs = [...project.glyphs];

  const masterIdByKind = new Map<MasterDotKind, string>();

  for (const kind of requiredDotKinds) {
    const existingIdx = nextGlyphs.findIndex((g) => g.productionName === kind);
    if (existingIdx === -1) {
      const created = buildMasterDotGlyph(kind, project.metrics, style, options.dotSize);
      nextGlyphs.push(created);
      masterIdByKind.set(kind, created.id);
      createdMasters.push(kind);
    } else if (options.regenerateMasters) {
      const existing = nextGlyphs[existingIdx];
      const fresh = buildMasterDotGlyph(kind, project.metrics, style, options.dotSize);
      nextGlyphs[existingIdx] = {
        ...existing,
        asset: fresh.asset,
        metrics: fresh.metrics,
        status: 'ready',
        updatedAt: now,
      };
      masterIdByKind.set(kind, existing.id);
      updatedMasters.push(kind);
    } else {
      masterIdByKind.set(kind, nextGlyphs[existingIdx].id);
    }
  }

  const glyphsById = buildGlyphLookupMap(nextGlyphs);
  const linkedGlyphIds: string[] = [];
  const linkedProductionNames: string[] = [];

  const targetById = new Map(targetMatches.map((m) => [m.glyph.id, m.spec]));

  nextGlyphs = nextGlyphs.map((glyph) => {
    const spec = targetById.get(glyph.id);
    if (!spec) return glyph;
    const masterId = masterIdByKind.get(spec.dotKind);
    if (!masterId) return glyph;
    const dotMaster = glyphsById.get(masterId);
    if (!dotMaster) return glyph;

    const { offsetX, offsetY } = computeSmartDotPlacement(
      glyph,
      dotMaster,
      spec.position,
      glyphsById,
      project.metrics,
    );

    const existingComponents = [...(glyph.components ?? [])];
    const preserved = existingComponents.filter(
      (c) => !c.id.startsWith(SMART_DOT_COMPONENT_PREFIX),
    );
    const smartCompId = `${SMART_DOT_COMPONENT_PREFIX}${spec.dotKind}`;
    const nextSmartRef: GlyphComponentRef = {
      id: smartCompId,
      sourceGlyphId: masterId,
      offsetX,
      offsetY,
      scaleX: 1,
      scaleY: 1,
      rotationDeg: 0,
      order: preserved.length,
      locked: false,
      visible: true,
    };

    const nextComponents = [...preserved, nextSmartRef].map((c, idx) => ({
      ...c,
      order: idx,
    }));

    linkedGlyphIds.push(glyph.id);
    linkedProductionNames.push(glyph.productionName);

    return {
      ...glyph,
      components: nextComponents,
      status: glyph.status === 'empty' ? 'imported' : glyph.status,
      updatedAt: now,
    };
  });

  const changedIds = [
    ...Array.from(masterIdByKind.values()),
    ...linkedGlyphIds,
  ];
  const syncedGlyphs =
    changedIds.length > 0
      ? propagateLinkedMetrics(syncDependentGlyphMetrics(nextGlyphs, changedIds)).glyphs
      : nextGlyphs;

  return {
    nextProject: {
      ...project,
      glyphs: syncedGlyphs,
      updatedAt: now,
    },
    createdMasters,
    updatedMasters,
    linkedGlyphIds,
    linkedProductionNames,
  };
}
