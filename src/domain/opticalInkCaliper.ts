import { parseSubpaths, type ParsedSubpath } from './pathGeometry';

export type InkGapClassification = 'collision' | 'tight' | 'balanced' | 'loose';

export interface GlyphHorizontalEnvelope {
  stepY: number;
  minBandIndex: number;
  maxBandIndex: number;
  /** Leftmost ink X per scanline band (`Infinity` when band has no ink) */
  minXByBand: Float64Array;
  /** Rightmost ink X per scanline band (`-Infinity` when band has no ink) */
  maxXByBand: Float64Array;
  overallMinX: number;
  overallMaxX: number;
  overallMinY: number;
  overallMaxY: number;
}

export interface OpticalInkGapOptions {
  /** Vertical scanline sampling resolution in font units. Default: 10 */
  stepY?: number;
  /** Gap below this positive threshold is classified as `tight`. Default: 30 */
  tightThreshold?: number;
  /** Gap above this threshold is classified as `loose`. Default: 140 */
  looseThreshold?: number;
}

export interface OpticalInkGapResult {
  /** Minimum horizontal ink-to-ink distance in font units (`< 0` = actual ink collision/overlap) */
  minGapUnits: number;
  /** Font Y coordinate where the closest approach occurs */
  contactY: number;
  /** Leftmost X of the right glyph's ink at `contactY` (stage coordinates) */
  rightInkX: number;
  /** Rightmost X of the left glyph's ink at `contactY` (stage coordinates) */
  leftInkX: number;
  /** Semantic classification of the optical ink gap */
  classification: InkGapClassification;
  /** Number of shared horizontal scanline bands where both glyphs have ink */
  overlappingBandCount: number;
  /** True when the two glyphs do not share any vertical Y span (e.g. a high mark and low tail) */
  usedFallbackBounds: boolean;
}

const CURVE_SAMPLE_STEPS = 24;
const envelopeCache = new WeakMap<readonly string[], Map<number, GlyphHorizontalEnvelope | null>>();

interface Pt2 {
  x: number;
  y: number;
}

function flattenSubpathEdges(subpath: ParsedSubpath): Array<[Pt2, Pt2]> {
  const pts: Pt2[] = [{ x: subpath.startX, y: subpath.startY }];
  let curX = subpath.startX;
  let curY = subpath.startY;

  for (const seg of subpath.segments) {
    if (seg.type === 'L') {
      pts.push({ x: seg.x, y: seg.y });
      curX = seg.x;
      curY = seg.y;
    } else if (seg.type === 'Q') {
      for (let i = 1; i <= CURVE_SAMPLE_STEPS; i += 1) {
        const t = i / CURVE_SAMPLE_STEPS;
        const mt = 1 - t;
        pts.push({
          x: mt * mt * curX + 2 * mt * t * seg.cx + t * t * seg.x,
          y: mt * mt * curY + 2 * mt * t * seg.cy + t * t * seg.y,
        });
      }
      curX = seg.x;
      curY = seg.y;
    } else {
      for (let i = 1; i <= CURVE_SAMPLE_STEPS; i += 1) {
        const t = i / CURVE_SAMPLE_STEPS;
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

  const edges: Array<[Pt2, Pt2]> = [];
  for (let i = 0; i < pts.length - 1; i += 1) {
    edges.push([pts[i], pts[i + 1]]);
  }
  if (subpath.closed && pts.length > 2) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (Math.hypot(last.x - first.x, last.y - first.y) > 1e-4) {
      edges.push([last, first]);
    }
  }
  return edges;
}

/**
 * Builds and caches a horizontal scanline envelope (`minX(y)` / `maxX(y)`) for Y-up font paths.
 * Uses exact segment-to-scanline intersections so vertical/diagonal contours achieve `< 0.5u` precision.
 */
export function buildGlyphHorizontalEnvelope(
  fontUnitPaths: readonly string[],
  stepY = 10,
): GlyphHorizontalEnvelope | null {
  if (fontUnitPaths.length === 0) return null;
  const safeStep = Math.max(2, Math.round(stepY));

  let stepMap = envelopeCache.get(fontUnitPaths);
  if (stepMap?.has(safeStep)) {
    return stepMap.get(safeStep) ?? null;
  }

  const allEdges: Array<[Pt2, Pt2]> = [];
  let overallMinX = Infinity;
  let overallMaxX = -Infinity;
  let overallMinY = Infinity;
  let overallMaxY = -Infinity;

  for (const d of fontUnitPaths) {
    if (!d) continue;
    const subpaths = parseSubpaths(d);
    for (const sp of subpaths) {
      const edges = flattenSubpathEdges(sp);
      for (const [a, b] of edges) {
        allEdges.push([a, b]);
        if (a.x < overallMinX) overallMinX = a.x;
        if (a.x > overallMaxX) overallMaxX = a.x;
        if (a.y < overallMinY) overallMinY = a.y;
        if (a.y > overallMaxY) overallMaxY = a.y;
        if (b.x < overallMinX) overallMinX = b.x;
        if (b.x > overallMaxX) overallMaxX = b.x;
        if (b.y < overallMinY) overallMinY = b.y;
        if (b.y > overallMaxY) overallMaxY = b.y;
      }
    }
  }

  if (allEdges.length === 0 || !Number.isFinite(overallMinY) || !Number.isFinite(overallMaxY)) {
    if (!stepMap) {
      stepMap = new Map();
      envelopeCache.set(fontUnitPaths, stepMap);
    }
    stepMap.set(safeStep, null);
    return null;
  }

  const minBandIndex = Math.floor(overallMinY / safeStep);
  const maxBandIndex = Math.ceil(overallMaxY / safeStep);
  const count = Math.max(1, maxBandIndex - minBandIndex + 1);
  const minXByBand = new Float64Array(count);
  const maxXByBand = new Float64Array(count);
  minXByBand.fill(Infinity);
  maxXByBand.fill(-Infinity);

  const recordSample = (bandIdx: number, x: number) => {
    const slot = bandIdx - minBandIndex;
    if (slot < 0 || slot >= count) return;
    if (x < minXByBand[slot]) minXByBand[slot] = x;
    if (x > maxXByBand[slot]) maxXByBand[slot] = x;
  };

  for (const [a, b] of allEdges) {
    const bA = Math.round(a.y / safeStep);
    const bB = Math.round(b.y / safeStep);
    recordSample(bA, a.x);
    recordSample(bB, b.x);

    const lowY = Math.min(a.y, b.y);
    const highY = Math.max(a.y, b.y);
    const dy = b.y - a.y;

    if (Math.abs(dy) <= 1e-6) {
      // Horizontal edge: record both endpoints on its nearest band
      const band = Math.round(a.y / safeStep);
      recordSample(band, a.x);
      recordSample(band, b.x);
      continue;
    }

    const startBand = Math.ceil(lowY / safeStep);
    const endBand = Math.floor(highY / safeStep);
    for (let band = startBand; band <= endBand; band += 1) {
      const scanY = band * safeStep;
      const t = (scanY - a.y) / dy;
      if (t >= -1e-6 && t <= 1 + 1e-6) {
        const clampedT = Math.min(1, Math.max(0, t));
        const ix = a.x + clampedT * (b.x - a.x);
        recordSample(band, ix);
      }
    }
  }

  const envelope: GlyphHorizontalEnvelope = {
    stepY: safeStep,
    minBandIndex,
    maxBandIndex,
    minXByBand,
    maxXByBand,
    overallMinX,
    overallMaxX,
    overallMinY,
    overallMaxY,
  };

  if (!stepMap) {
    stepMap = new Map();
    envelopeCache.set(fontUnitPaths, stepMap);
  }
  stepMap.set(safeStep, envelope);
  return envelope;
}

export function classifyInkGap(
  minGapUnits: number,
  tightThreshold = 30,
  looseThreshold = 140,
): InkGapClassification {
  if (minGapUnits < 0) return 'collision';
  if (minGapUnits < tightThreshold) return 'tight';
  if (minGapUnits > looseThreshold) return 'loose';
  return 'balanced';
}

/**
 * Computes the true minimum horizontal ink-to-ink distance between a right glyph (1st in RTL)
 * and a left glyph (2nd in RTL) positioned on the stage.
 *
 * RTL Kerning Sign Convention (matches `KerningEditorView.tsx`):
 * - `rightOriginX` is the stage X origin of the right glyph.
 * - `leftOriginX` is the unkerned (or pre-kerned) stage X origin of the left glyph.
 * - Positive `kerningValue` widens the gap by shifting the left glyph further left (`-kerningValue`).
 * - Negative `kerningValue` tightens the pair by moving the left glyph closer right (`+abs(kerningValue)`).
 * - When `leftOriginX` already includes kerning, pass `kerningValue = 0`.
 */
export function computeMinimumInkGap(
  rightPaths: readonly string[],
  rightOriginX: number,
  leftPaths: readonly string[],
  leftOriginX: number,
  kerningValue = 0,
  options: OpticalInkGapOptions = {},
): OpticalInkGapResult | null {
  const stepY = options.stepY ?? 10;
  const tightThreshold = options.tightThreshold ?? 30;
  const looseThreshold = options.looseThreshold ?? 140;

  const rightEnv = buildGlyphHorizontalEnvelope(rightPaths, stepY);
  const leftEnv = buildGlyphHorizontalEnvelope(leftPaths, stepY);
  if (!rightEnv || !leftEnv) return null;

  const effectiveLeftOriginX = leftOriginX - kerningValue;
  const overlapStart = Math.max(rightEnv.minBandIndex, leftEnv.minBandIndex);
  const overlapEnd = Math.min(rightEnv.maxBandIndex, leftEnv.maxBandIndex);

  let bestGap = Infinity;
  let bestY = 0;
  let bestRightX = 0;
  let bestLeftX = 0;
  let overlappingBandCount = 0;

  for (let band = overlapStart; band <= overlapEnd; band += 1) {
    const rSlot = band - rightEnv.minBandIndex;
    const lSlot = band - leftEnv.minBandIndex;
    const rMinX = rightEnv.minXByBand[rSlot];
    const lMaxX = leftEnv.maxXByBand[lSlot];
    if (!Number.isFinite(rMinX) || !Number.isFinite(lMaxX)) continue;

    overlappingBandCount += 1;
    const stageRightInkX = rightOriginX + rMinX;
    const stageLeftInkX = effectiveLeftOriginX + lMaxX;
    const gap = stageRightInkX - stageLeftInkX;

    if (gap < bestGap) {
      bestGap = gap;
      bestY = band * rightEnv.stepY;
      bestRightX = stageRightInkX;
      bestLeftX = stageLeftInkX;
    }
  }

  if (overlappingBandCount > 0 && Number.isFinite(bestGap)) {
    const roundedGap = Math.round(bestGap * 10) / 10;
    return {
      minGapUnits: roundedGap,
      contactY: bestY,
      rightInkX: Math.round(bestRightX * 10) / 10,
      leftInkX: Math.round(bestLeftX * 10) / 10,
      classification: classifyInkGap(roundedGap, tightThreshold, looseThreshold),
      overlappingBandCount,
      usedFallbackBounds: false,
    };
  }

  // Fallback when glyphs sit in completely disjoint Y bands (e.g. a floating mark vs deep tail):
  const fallbackRightX = rightOriginX + rightEnv.overallMinX;
  const fallbackLeftX = effectiveLeftOriginX + leftEnv.overallMaxX;
  const fallbackGap = Math.round((fallbackRightX - fallbackLeftX) * 10) / 10;
  const midY = Math.round(
    ((rightEnv.overallMinY + rightEnv.overallMaxY) * 0.5 +
      (leftEnv.overallMinY + leftEnv.overallMaxY) * 0.5) *
      0.5,
  );

  return {
    minGapUnits: fallbackGap,
    contactY: midY,
    rightInkX: Math.round(fallbackRightX * 10) / 10,
    leftInkX: Math.round(fallbackLeftX * 10) / 10,
    classification: classifyInkGap(fallbackGap, tightThreshold, looseThreshold),
    overlappingBandCount: 0,
    usedFallbackBounds: true,
  };
}
