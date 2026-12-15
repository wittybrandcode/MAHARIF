import {
  buildGlyphLookupMap,
  computeCompositeBounds,
  glyphHasResolvedArtwork,
  resolveCompositeFontUnitPathsNonZero,
} from './componentResolver';
import type { BoundingBox, FontMetrics, GlyphDefinition, UnitsPerEm } from './types';

export type RulerTickTier = 'major' | 'mid' | 'minor';

export interface RulerTick {
  value: number;
  positionPx: number;
  tier: RulerTickTier;
  isZero: boolean;
  label: string | null;
}

export interface AdaptiveRulerOptions {
  /** Minimum desired pixel gap between labeled major ticks. Default: 48 */
  minMajorPx?: number;
  /** True for vertical Y-up rulers (maxUnits at 0px, minUnits at viewportPx). Default: true */
  invertedY?: boolean;
  /** Optional UPM context (1000 or 2048) to prefer power-of-two friendly steps when 2048 */
  unitsPerEm?: UnitsPerEm;
}

export interface AdaptiveRulerResult {
  ticks: RulerTick[];
  majorStep: number;
  minorStep: number;
  pixelsPerUnit: number;
}

export type VerticalMetricGuideId =
  | 'topMarkZoneTop'
  | 'ascender'
  | 'capHeight'
  | 'topMarkZoneBottom'
  | 'arabicBodyHeight'
  | 'xHeight'
  | 'baseline'
  | 'bottomMarkZoneTop'
  | 'descender'
  | 'bottomMarkZoneBottom';

export type DraggableVerticalMetricKey = Exclude<VerticalMetricGuideId, 'baseline'>;

export type MetricSnapModifier = 'default' | 'coarse' | 'fine';

export interface MetricConstraintRange {
  min: number;
  max: number;
}

export type ArabicMetricPresetId =
  | 'naskh_editorial'
  | 'kufi_geometric'
  | 'display_modern'
  | 'ruqah_compact';

export interface ArabicMetricPreset {
  id: ArabicMetricPresetId;
  nameEn: string;
  nameAr: string;
  shortNameEn: string;
  shortNameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  /** Reference values normalized to 1000 UPM */
  base1000: Omit<FontMetrics, 'unitsPerEm'>;
}

export type SpecimenGlyphRole =
  | 'ascender'
  | 'body'
  | 'descender'
  | 'deep_descender'
  | 'top_mark'
  | 'bottom_mark';

export interface VerticalSpecimenEntry {
  glyph: GlyphDefinition;
  role: SpecimenGlyphRole;
  paths: string[];
  bounds: BoundingBox | null;
  advanceWidth: number;
  exceedsAscender: boolean;
  exceedsDescender: boolean;
  exceedsTopMark: boolean;
  exceedsBottomMark: boolean;
}

export interface VerticalSpecimenSelection {
  items: VerticalSpecimenEntry[];
  topMark: VerticalSpecimenEntry | null;
  bottomMark: VerticalSpecimenEntry | null;
  hasRealArtwork: boolean;
  maxInkY: number | null;
  minInkY: number | null;
  overflowCount: number;
}

const DECIMAL_STEP_CANDIDATES = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000];
const BINARY_STEP_CANDIDATES = [8, 16, 32, 64, 128, 256, 512, 1024, 2048];
const MAX_TICKS = 420;

function pickMinorStep(majorStep: number, pixelsPerUnit: number): number {
  const divisors = majorStep % 5 === 0 ? [5, 2] : majorStep % 4 === 0 ? [4, 2] : [2];
  for (const div of divisors) {
    const candidate = majorStep / div;
    if (Number.isInteger(candidate) && candidate >= 1 && candidate * pixelsPerUnit >= 5.5) {
      return candidate;
    }
  }
  return majorStep;
}

/**
 * Computes non-overlapping, viewport-calibrated UPM ruler ticks (`major`, `mid`, `minor`)
 * for vertical (Y-up) or horizontal (X-right) typography rulers.
 */
export function computeAdaptiveRulerTicks(
  minUnits: number,
  maxUnits: number,
  viewportPx: number,
  options: AdaptiveRulerOptions = {},
): AdaptiveRulerResult {
  const safeMin = Number.isFinite(minUnits) ? minUnits : -300;
  const safeMax = Number.isFinite(maxUnits) ? maxUnits : 900;
  const lo = Math.min(safeMin, safeMax);
  const hi = Math.max(safeMin, safeMax);
  const span = Math.max(1, hi - lo);
  const safePx = Math.max(1, Number.isFinite(viewportPx) ? viewportPx : 300);
  const pixelsPerUnit = safePx / span;

  const minMajorPx = Math.max(24, options.minMajorPx ?? 48);
  const invertedY = options.invertedY ?? true;
  const candidates =
    options.unitsPerEm === 2048 ? BINARY_STEP_CANDIDATES : DECIMAL_STEP_CANDIDATES;

  const rawMajorStep = minMajorPx / Math.max(1e-5, pixelsPerUnit);
  const majorStep =
    candidates.find((step) => step >= rawMajorStep) ?? candidates[candidates.length - 1];
  const minorStep = pickMinorStep(majorStep, pixelsPerUnit);
  const halfStep = majorStep / 2;

  const startTick = Math.ceil(lo / minorStep) * minorStep;
  const endTick = Math.floor(hi / minorStep) * minorStep;

  const toPx = (value: number): number =>
    invertedY ? (hi - value) * pixelsPerUnit : (value - lo) * pixelsPerUnit;

  const ticks: RulerTick[] = [];
  let zeroIncluded = false;

  for (let v = startTick; v <= endTick + 1e-6 && ticks.length < MAX_TICKS; v += minorStep) {
    const rounded = Math.round(v * 1000) / 1000;
    const normalized = Object.is(rounded, -0) ? 0 : rounded;
    const isZero = Math.abs(normalized) < 1e-4;
    const isMajor = isZero || Math.abs(normalized % majorStep) < 1e-4;
    const isMid = !isMajor && Number.isInteger(halfStep) && Math.abs(normalized % halfStep) < 1e-4;
    const tier: RulerTickTier = isMajor ? 'major' : isMid ? 'mid' : 'minor';
    if (isZero) zeroIncluded = true;
    ticks.push({
      value: normalized,
      positionPx: toPx(normalized),
      tier,
      isZero,
      label: isMajor ? String(Math.round(normalized)) : null,
    });
  }

  if (!zeroIncluded && lo <= 0 && hi >= 0) {
    ticks.push({
      value: 0,
      positionPx: toPx(0),
      tier: 'major',
      isZero: true,
      label: '0',
    });
    ticks.sort((a, b) => a.value - b.value);
  }

  return {
    ticks,
    majorStep,
    minorStep,
    pixelsPerUnit,
  };
}

/**
 * Returns geometric safety constraints for a vertical metric field so direct manipulation
 * never produces invalid OpenType metrics or inverted mark bands.
 */
export function getVerticalMetricConstraints(
  field: DraggableVerticalMetricKey,
  metrics: FontMetrics,
): MetricConstraintRange {
  const upm = metrics.unitsPerEm;
  const minBandGap = Math.max(20, Math.round(upm * 0.02));
  const minPositive = Math.max(20, Math.round(upm * 0.02));

  switch (field) {
    case 'ascender':
      return {
        min: Math.max(minPositive, metrics.arabicBodyHeight + minBandGap),
        max: Math.round(upm * 1.5),
      };
    case 'descender':
      return {
        min: -Math.round(upm * 0.9),
        max: -minPositive,
      };
    case 'arabicBodyHeight':
      return {
        min: minPositive,
        max: Math.max(minPositive, metrics.ascender - minBandGap),
      };
    case 'capHeight':
      return {
        min: Math.max(minPositive, metrics.xHeight + 10),
        max: Math.round(upm * 1.35),
      };
    case 'xHeight':
      return {
        min: minPositive,
        max: Math.max(minPositive, metrics.capHeight - 10),
      };
    case 'topMarkZoneTop':
      return {
        min: metrics.topMarkZoneBottom + minBandGap,
        max: Math.round(upm * 1.8),
      };
    case 'topMarkZoneBottom':
      return {
        min: metrics.baseline + minBandGap,
        max: metrics.topMarkZoneTop - minBandGap,
      };
    case 'bottomMarkZoneTop':
      return {
        min: metrics.bottomMarkZoneBottom + minBandGap,
        max: metrics.baseline - Math.round(minBandGap * 0.5),
      };
    case 'bottomMarkZoneBottom':
      return {
        min: -Math.round(upm * 1.25),
        max: metrics.bottomMarkZoneTop - minBandGap,
      };
  }
}

export function getSnapStepForModifier(modifier: MetricSnapModifier = 'default'): number {
  if (modifier === 'coarse') return 10;
  if (modifier === 'fine') return 1;
  return 5;
}

/**
 * Snaps a raw font-unit value according to the active keyboard modifier
 * (default `5u`, Shift/coarse `10u`, Alt/fine `1u`) and clamps it inside
 * the geometric safety envelope for that metric line.
 */
export function snapMetricValue(
  rawValue: number,
  field: DraggableVerticalMetricKey,
  metrics: FontMetrics,
  modifier: MetricSnapModifier = 'default',
  customConstraints?: Partial<MetricConstraintRange>,
): number {
  const safeRaw = Number.isFinite(rawValue) ? rawValue : metrics[field];
  const step = getSnapStepForModifier(modifier);
  const snapped = Math.round(safeRaw / step) * step;
  const baseBounds = getVerticalMetricConstraints(field, metrics);
  const min = customConstraints?.min ?? baseBounds.min;
  const max = customConstraints?.max ?? baseBounds.max;
  const clamped = Math.min(max, Math.max(min, snapped));
  return Math.round(clamped);
}

/**
 * Standard Arabic vertical proportion presets, dynamically scaled to the active project UPM.
 */
export const ARABIC_METRIC_PRESETS: readonly ArabicMetricPreset[] = [
  {
    id: 'naskh_editorial',
    nameEn: 'Naskh Editorial',
    nameAr: 'نسخ تحريري',
    shortNameEn: 'Naskh',
    shortNameAr: 'نسخ',
    descriptionEn: 'Balanced editorial proportions with generous upper & lower Tashkeel bands.',
    descriptionAr: 'نسب تحريرية متوازنة للكتب والنصوص مع نطاقات مريحة للتشكيل العلوي والسفلي.',
    base1000: {
      baseline: 0,
      ascender: 820,
      descender: -260,
      arabicBodyHeight: 560,
      topMarkZoneBottom: 620,
      topMarkZoneTop: 860,
      bottomMarkZoneTop: -80,
      bottomMarkZoneBottom: -300,
      capHeight: 700,
      xHeight: 480,
      defaultAdvanceWidth: 600,
      defaultSideBearing: 50,
    },
  },
  {
    id: 'kufi_geometric',
    nameEn: 'Geometric Kufi',
    nameAr: 'كوفي هندسي',
    shortNameEn: 'Kufi',
    shortNameAr: 'كوفي',
    descriptionEn: 'Taller Arabic body (620u), shallower descender (-220u), and tight mark zones.',
    descriptionAr: 'جسم حرف أعلى وأكثر هندسية (620u) مع هابط مضغوط ونطاقات تشكيل محكمة.',
    base1000: {
      baseline: 0,
      ascender: 800,
      descender: -220,
      arabicBodyHeight: 620,
      topMarkZoneBottom: 660,
      topMarkZoneTop: 840,
      bottomMarkZoneTop: -60,
      bottomMarkZoneBottom: -240,
      capHeight: 720,
      xHeight: 540,
      defaultAdvanceWidth: 680,
      defaultSideBearing: 60,
    },
  },
  {
    id: 'display_modern',
    nameEn: 'Modern Display',
    nameAr: 'حديث للعناوين',
    shortNameEn: 'Display',
    shortNameAr: 'عناوين',
    descriptionEn: 'High-impact headline proportions with tall ascenders and compact descenders.',
    descriptionAr: 'نسب بارزة للعناوين والشعارات بصواعد واضحة وهابط متماسك.',
    base1000: {
      baseline: 0,
      ascender: 840,
      descender: -230,
      arabicBodyHeight: 590,
      topMarkZoneBottom: 640,
      topMarkZoneTop: 890,
      bottomMarkZoneTop: -65,
      bottomMarkZoneBottom: -270,
      capHeight: 740,
      xHeight: 510,
      defaultAdvanceWidth: 620,
      defaultSideBearing: 45,
    },
  },
  {
    id: 'ruqah_compact',
    nameEn: 'Compact Ruqah',
    nameAr: 'رقعة مضغوطة',
    shortNameEn: 'Ruqah',
    shortNameAr: 'رقعة',
    descriptionEn: 'Compact vertical rhythm with lower tooth body and deeper sweeping descenders.',
    descriptionAr: 'إيقاع رأسي مضغوط بجسم منخفض ومساحة أعمق للنزول والكاسات.',
    base1000: {
      baseline: 0,
      ascender: 760,
      descender: -300,
      arabicBodyHeight: 490,
      topMarkZoneBottom: 550,
      topMarkZoneTop: 800,
      bottomMarkZoneTop: -95,
      bottomMarkZoneBottom: -340,
      capHeight: 660,
      xHeight: 440,
      defaultAdvanceWidth: 560,
      defaultSideBearing: 40,
    },
  },
];

/**
 * Scales an Arabic proportion preset cleanly to the project's `unitsPerEm` (1000 or 2048),
 * preserving `defaultAdvanceWidth` and `defaultSideBearing` if requested.
 */
export function buildArabicMetricPreset(
  presetId: ArabicMetricPresetId,
  unitsPerEm: UnitsPerEm,
  preserveHorizontalDefaults?: Pick<FontMetrics, 'defaultAdvanceWidth' | 'defaultSideBearing'>,
): FontMetrics {
  const preset =
    ARABIC_METRIC_PRESETS.find((p) => p.id === presetId) ?? ARABIC_METRIC_PRESETS[0];
  const scale = unitsPerEm / 1000;
  const r = (v: number) => Math.round(v * scale);
  const b = preset.base1000;

  return {
    unitsPerEm,
    baseline: 0,
    ascender: r(b.ascender),
    descender: r(b.descender),
    arabicBodyHeight: r(b.arabicBodyHeight),
    topMarkZoneBottom: r(b.topMarkZoneBottom),
    topMarkZoneTop: r(b.topMarkZoneTop),
    bottomMarkZoneTop: r(b.bottomMarkZoneTop),
    bottomMarkZoneBottom: r(b.bottomMarkZoneBottom),
    capHeight: r(b.capHeight),
    xHeight: r(b.xHeight),
    defaultAdvanceWidth: preserveHorizontalDefaults?.defaultAdvanceWidth ?? r(b.defaultAdvanceWidth),
    defaultSideBearing: preserveHorizontalDefaults?.defaultSideBearing ?? r(b.defaultSideBearing),
  };
}

/**
 * Detects whether the active vertical metrics match one of the standard Arabic presets.
 */
export function detectMatchingArabicPreset(metrics: FontMetrics): ArabicMetricPresetId | null {
  const keys: Array<keyof Omit<FontMetrics, 'unitsPerEm' | 'defaultAdvanceWidth' | 'defaultSideBearing'>> = [
    'ascender',
    'descender',
    'arabicBodyHeight',
    'topMarkZoneBottom',
    'topMarkZoneTop',
    'bottomMarkZoneTop',
    'bottomMarkZoneBottom',
    'capHeight',
    'xHeight',
  ];

  for (const preset of ARABIC_METRIC_PRESETS) {
    const built = buildArabicMetricPreset(preset.id, metrics.unitsPerEm);
    if (keys.every((k) => Math.abs(built[k] - metrics[k]) <= 2)) {
      return preset.id;
    }
  }
  return null;
}

const SPECIMEN_CANDIDATES: Array<{
  role: SpecimenGlyphRole;
  productionNames: readonly string[];
  baseChars: readonly string[];
}> = [
  { role: 'ascender', productionNames: ['alef', 'lam', 'kaf', 'tah'], baseChars: ['ا', 'ل', 'ك', 'ط'] },
  { role: 'body', productionNames: ['beh', 'teh', 'feh', 'meem', 'sad'], baseChars: ['ب', 'ت', 'ف', 'م', 'ص'] },
  { role: 'descender', productionNames: ['reh', 'waw', 'noon', 'zain'], baseChars: ['ر', 'و', 'ن', 'ز'] },
  { role: 'deep_descender', productionNames: ['ain', 'jeem', 'hah', 'yeh', 'qaf'], baseChars: ['ع', 'ج', 'ح', 'ي', 'ق'] },
];

const TOP_MARK_CANDIDATES = {
  productionNames: ['fatha', 'damma', 'shadda', 'sukun'] as const,
  baseChars: ['َ', 'ُ', 'ّ', 'ْ'] as const,
};

const BOTTOM_MARK_CANDIDATES = {
  productionNames: ['kasra', 'kasratan'] as const,
  baseChars: ['ِ', 'ٍ'] as const,
};

function buildSpecimenEntry(
  glyph: GlyphDefinition,
  role: SpecimenGlyphRole,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  metrics: FontMetrics,
): VerticalSpecimenEntry {
  const paths = resolveCompositeFontUnitPathsNonZero(glyph, glyphsById);
  const bounds = computeCompositeBounds(glyph, glyphsById);
  const tol = 2;
  const isMark = role === 'top_mark' || role === 'bottom_mark';

  return {
    glyph,
    role,
    paths,
    bounds,
    advanceWidth: Math.max(120, glyph.metrics.advanceWidth || metrics.defaultAdvanceWidth),
    exceedsAscender: Boolean(!isMark && bounds && bounds.maxY > metrics.ascender + tol),
    exceedsDescender: Boolean(!isMark && bounds && bounds.minY < metrics.descender - tol),
    exceedsTopMark: Boolean(bounds && bounds.maxY > metrics.topMarkZoneTop + tol),
    exceedsBottomMark: Boolean(bounds && bounds.minY < metrics.bottomMarkZoneBottom - tol),
  };
}

function findDrawnCandidate(
  drawnGlyphs: readonly GlyphDefinition[],
  usedIds: Set<string>,
  productionNames: readonly string[],
  baseChars: readonly string[],
): GlyphDefinition | null {
  for (const name of productionNames) {
    const exact = drawnGlyphs.find((g) => !usedIds.has(g.id) && g.productionName === name);
    if (exact) return exact;
  }
  for (const ch of baseChars) {
    const iso = drawnGlyphs.find(
      (g) => !usedIds.has(g.id) && g.baseChar === ch && (g.form === 'isolated' || g.form === 'mark'),
    );
    if (iso) return iso;
  }
  for (const ch of baseChars) {
    const any = drawnGlyphs.find((g) => !usedIds.has(g.id) && g.baseChar === ch);
    if (any) return any;
  }
  return null;
}

/**
 * Selects real drawn glyphs from the project (`alef`, `beh`, `reh`, `ain`, plus marks)
 * to render inside the Vertical Metrics Ruler Stage alongside actual ink bounds & overflow flags.
 */
export function selectVerticalSpecimenGlyphs(
  glyphs: readonly GlyphDefinition[],
  metrics: FontMetrics,
): VerticalSpecimenSelection {
  const glyphsById = buildGlyphLookupMap(glyphs);
  const drawnGlyphs = glyphs.filter((g) => glyphHasResolvedArtwork(g, glyphsById));

  if (drawnGlyphs.length === 0) {
    return {
      items: [],
      topMark: null,
      bottomMark: null,
      hasRealArtwork: false,
      maxInkY: null,
      minInkY: null,
      overflowCount: 0,
    };
  }

  const usedIds = new Set<string>();
  const items: VerticalSpecimenEntry[] = [];

  for (const spec of SPECIMEN_CANDIDATES) {
    const found = findDrawnCandidate(drawnGlyphs, usedIds, spec.productionNames, spec.baseChars);
    if (found) {
      usedIds.add(found.id);
      items.push(buildSpecimenEntry(found, spec.role, glyphsById, metrics));
    }
  }

  // Fallback: if fewer than 3 canonical Arabic glyphs exist, pick remaining drawn non-mark glyphs
  // prioritized by vertical spread (tallest, deepest, median) so any partial project shows real ink.
  if (items.length < 4) {
    const remaining = drawnGlyphs
      .filter((g) => !usedIds.has(g.id) && g.category !== 'diacritics' && g.form !== 'mark')
      .map((g) => ({ glyph: g, bounds: computeCompositeBounds(g, glyphsById) }))
      .filter((entry) => entry.bounds !== null);

    remaining.sort((a, b) => (b.bounds!.maxY - b.bounds!.minY) - (a.bounds!.maxY - a.bounds!.minY));

    for (const entry of remaining) {
      if (items.length >= 4) break;
      usedIds.add(entry.glyph.id);
      const inferredRole: SpecimenGlyphRole =
        entry.bounds!.minY < -40
          ? 'descender'
          : entry.bounds!.maxY > metrics.arabicBodyHeight + 40
            ? 'ascender'
            : 'body';
      items.push(buildSpecimenEntry(entry.glyph, inferredRole, glyphsById, metrics));
    }
  }

  const topMarkGlyph = findDrawnCandidate(
    drawnGlyphs,
    usedIds,
    TOP_MARK_CANDIDATES.productionNames,
    TOP_MARK_CANDIDATES.baseChars,
  );
  const bottomMarkGlyph = findDrawnCandidate(
    drawnGlyphs,
    usedIds,
    BOTTOM_MARK_CANDIDATES.productionNames,
    BOTTOM_MARK_CANDIDATES.baseChars,
  );

  const topMark = topMarkGlyph
    ? buildSpecimenEntry(topMarkGlyph, 'top_mark', glyphsById, metrics)
    : null;
  const bottomMark = bottomMarkGlyph
    ? buildSpecimenEntry(bottomMarkGlyph, 'bottom_mark', glyphsById, metrics)
    : null;

  let maxInkY: number | null = null;
  let minInkY: number | null = null;
  let overflowCount = 0;

  for (const item of items) {
    if (item.bounds) {
      maxInkY = maxInkY === null ? item.bounds.maxY : Math.max(maxInkY, item.bounds.maxY);
      minInkY = minInkY === null ? item.bounds.minY : Math.min(minInkY, item.bounds.minY);
    }
    if (item.exceedsAscender || item.exceedsDescender) {
      overflowCount += 1;
    }
  }

  return {
    items,
    topMark,
    bottomMark,
    hasRealArtwork: items.length > 0 || topMark !== null || bottomMark !== null,
    maxInkY: maxInkY !== null ? Math.round(maxInkY) : null,
    minInkY: minInkY !== null ? Math.round(minInkY) : null,
    overflowCount,
  };
}
