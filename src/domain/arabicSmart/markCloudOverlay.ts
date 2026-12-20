import { createRecommendedAnchor } from '../anchorEngine';
import {
  buildGlyphLookupMap,
  computeCompositeBounds,
  resolveGlyphComposite,
} from '../componentResolver';
import type { BoundingBox, FontProject, GlyphDefinition } from '../types';
import {
  bboxOverlapDepth,
  computePolygonBounds,
  pointInPolygon,
  samplePathPolygons,
  translatePathData,
  type Pt,
} from './smartGeometryHelpers';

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

  let minSqDist = Infinity;
  let insideAny = false;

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
