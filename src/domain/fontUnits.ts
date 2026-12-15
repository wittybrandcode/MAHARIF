import type {
  FontMetrics,
  GlyphMetrics,
  ProjectTemplateId,
  SnapPreferences,
  UnitsPerEm,
} from './types';

export interface ProjectMetricTemplate {
  id: ProjectTemplateId;
  unitsPerEm: UnitsPerEm;
  titleEn: string;
  titleAr: string;
  summaryEn: string;
  summaryAr: string;
  metrics: FontMetrics;
}

/**
 * Generates standard Arabic font metrics scaled to the chosen Units Per Em (1000 or 2048).
 * All values are stored in font units (Y-up, baseline = 0).
 */
export function createDefaultFontMetrics(unitsPerEm: UnitsPerEm): FontMetrics {
  const scale = unitsPerEm / 1000;
  const r = (v: number) => Math.round(v * scale);

  return {
    unitsPerEm,
    baseline: 0,
    ascender: r(820),
    descender: r(-260),
    arabicBodyHeight: r(560),
    topMarkZoneBottom: r(620),
    topMarkZoneTop: r(860),
    bottomMarkZoneTop: r(-80),
    bottomMarkZoneBottom: r(-300),
    capHeight: r(700),
    xHeight: r(480),
    defaultAdvanceWidth: r(600),
    defaultSideBearing: r(50),
  };
}

export const ARABIC_PROJECT_TEMPLATES: ProjectMetricTemplate[] = [
  {
    id: 'naskh_editorial',
    unitsPerEm: 1000,
    titleEn: 'Naskh Editorial · 1000 UPM',
    titleAr: 'نسخ تحريري قياسي · 1000 UPM',
    summaryEn: 'Balanced book & editorial proportions with generous top/bottom Tashkeel zones.',
    summaryAr: 'نسب تحريرية متوازنة للكتب والنصوص الطويلة مع مساحات مريحة للتشكيل.',
    metrics: createDefaultFontMetrics(1000),
  },
  {
    id: 'kufi_geometric',
    unitsPerEm: 1000,
    titleEn: 'Kufi Geometric · 1000 UPM',
    titleAr: 'كوفي هندسي · 1000 UPM',
    summaryEn: 'Taller geometric Arabic body (620), wider advance (680), and compact mark bands.',
    summaryAr: 'ارتفاع جسم عربي أعرض وأعلى (620) وعرض خطوة أوسع (680) لتناسب الكوفي الهندسي.',
    metrics: {
      unitsPerEm: 1000,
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
    unitsPerEm: 2048,
    titleEn: 'Display Modern · 2048 UPM',
    titleAr: 'حديث / عرض عالي الدقة · 2048 UPM',
    summaryEn: 'High-precision 2048 UPM display grid tuned for headlines and TrueType curves.',
    summaryAr: 'شبكة عالية الدقة 2048 UPM لعناوين العرض والمنحنيات الدقيقة.',
    metrics: {
      unitsPerEm: 2048,
      baseline: 0,
      ascender: 1680,
      descender: -480,
      arabicBodyHeight: 1180,
      topMarkZoneBottom: 1280,
      topMarkZoneTop: 1760,
      bottomMarkZoneTop: -140,
      bottomMarkZoneBottom: -560,
      capHeight: 1460,
      xHeight: 1020,
      defaultAdvanceWidth: 1240,
      defaultSideBearing: 96,
    },
  },
  {
    id: 'custom',
    unitsPerEm: 1000,
    titleEn: 'Custom Metrics',
    titleAr: 'مقاييس مخصصة',
    summaryEn: 'Define custom Ascender, Descender, Arabic Body Height, and UPM directly.',
    summaryAr: 'تخصيص الصاعد والهابط وارتفاع الحرف العربي ووحدة UPM يدوياً.',
    metrics: createDefaultFontMetrics(1000),
  },
];

export function createMetricsForTemplate(
  templateId: ProjectTemplateId = 'naskh_editorial',
  customMetrics?: FontMetrics,
  fallbackUnitsPerEm: UnitsPerEm = 1000,
): FontMetrics {
  if (templateId === 'custom' && customMetrics) {
    return { ...customMetrics };
  }
  const found = ARABIC_PROJECT_TEMPLATES.find((t) => t.id === templateId);
  if (found && templateId !== 'custom') {
    return { ...found.metrics };
  }
  return createDefaultFontMetrics(customMetrics?.unitsPerEm ?? fallbackUnitsPerEm);
}

export function createDefaultGlyphMetrics(
  fontMetrics: FontMetrics,
  isMark = false,
): GlyphMetrics {
  if (isMark) {
    return {
      advanceWidth: 0,
      leftSideBearing: 0,
      rightSideBearing: 0,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio: true,
    };
  }

  const advanceWidth = fontMetrics.defaultAdvanceWidth;
  const sideBearing = fontMetrics.defaultSideBearing;
  return {
    advanceWidth,
    leftSideBearing: sideBearing,
    rightSideBearing: sideBearing,
    offsetX: 0,
    offsetY: 0,
    scaleX: 1,
    scaleY: 1,
    lockAspectRatio: true,
  };
}

export const GRID_SUBDIVISION_PRESETS = [4, 6, 8, 10] as const;
export type GridSubdivisionPreset = (typeof GRID_SUBDIVISION_PRESETS)[number];

export interface IntegerGridMetrics {
  /** Exact integer font units per major square (always an exact multiple of subdivisions). */
  majorStep: number;
  /** Exact integer font units per single small square (always >= 1). */
  minorStep: number;
  /** Number of subdivisions per major square (integer in 1..16). */
  subdivisions: number;
  /** True when subdivisions is an even number >= 2, giving an exact center line inside each major square. */
  hasExactCenter: boolean;
  /** Exact integer offset of the center line from a major grid line, or null when subdivisions is odd. */
  centerOffset: number | null;
}

export function clampGridSubdivisions(rawSubdivisions: number): number {
  if (!Number.isFinite(rawSubdivisions)) return 6;
  return Math.min(16, Math.max(1, Math.round(rawSubdivisions)));
}

/**
 * Snaps a requested major grid spacing to the nearest exact integer multiple of `subdivisions`
 * so every single minor cell has an exact integer size in font units (>= 1u, zero fractions).
 */
export function snapGridSpacingToIntegerSubdivision(
  rawMajor: number,
  rawSubdivisions: number,
  maxMajor = 512,
): number {
  const subdivisions = clampGridSubdivisions(rawSubdivisions);
  const safeRaw = Number.isFinite(rawMajor) ? Math.max(subdivisions, rawMajor) : subdivisions * 10;
  const maxCellSize = Math.max(1, Math.floor(maxMajor / subdivisions));
  const cellSize = Math.min(maxCellSize, Math.max(1, Math.round(safeRaw / subdivisions)));
  return cellSize * subdivisions;
}

/**
 * Resolves exact integer grid metrics (majorStep, minorStep, centerOffset) from any saved or edited
 * spacing/subdivision pair so neither rendering nor snapping ever produces fractional font units.
 */
export function resolveIntegerGridMetrics(
  rawMajor: number,
  rawSubdivisions: number,
): IntegerGridMetrics {
  const subdivisions = clampGridSubdivisions(rawSubdivisions);
  const safeRaw = Number.isFinite(rawMajor) ? Math.max(1, rawMajor) : subdivisions * 10;
  const minorStep = Math.max(1, Math.round(safeRaw / subdivisions));
  const majorStep = minorStep * subdivisions;
  const hasExactCenter = subdivisions >= 2 && subdivisions % 2 === 0;
  const centerOffset = hasExactCenter ? (subdivisions / 2) * minorStep : null;
  return {
    majorStep,
    minorStep,
    subdivisions,
    hasExactCenter,
    centerOffset,
  };
}

export interface ZoomAdaptiveGridMetrics extends IntegerGridMetrics {
  /**
   * Zoom-adaptive exact integer divisor of `minorStep` (down to 1u) when zoomed in deeply,
   * or `null` when zoomed out enough that `minorStep` is already the finest crisp grid.
   */
  microStep: number | null;
  /** Active finest integer grid step used for precision snapping (`microStep ?? minorStep`, always >= 1u). */
  effectiveSnapStep: number;
  /** True when the effective grid resolution has reached exact 1-unit (1u) OpenType integer precision. */
  isUnitGridActive: boolean;
}

export type GridScaleAction = 'halve' | 'double' | 'unit' | 'reset';

/**
 * Selects the finest exact integer divisor of `minorStep` suitable for the current zoom scale
 * (`pixelsPerUnit`), progressing seamlessly down to exact `1u` at deep zoom so every micro line
 * aligns perfectly inside its parent minor square without ever creating fractions or magnetic lockup.
 */
export function computeAdaptiveMicroGridStep(
  minorStep: number,
  pixelsPerUnit: number,
): number | null {
  const safeMinor = Math.max(1, Math.round(minorStep));
  if (safeMinor <= 1) return null;
  const ppu = Math.max(0.01, pixelsPerUnit);

  // At deep zoom (>= 10px per font unit), expose the true 1u OpenType integer unit grid directly.
  if (ppu >= 10) return 1;

  // Only subdivide a minor cell once it has comfortable visual room on screen (>= 36px wide).
  if (safeMinor * ppu < 36) return null;

  // Keep micro lines >= 18px apart (> 2× default 8px snap tolerance) so snapping stays smooth.
  const minMicroPx = 18;
  const preferredRatios = new Set([2, 3, 4, 5, 6, 8, 10]);

  let bestPreferred: number | null = null;
  let bestAny: number | null = null;

  for (let d = 1; d < safeMinor; d += 1) {
    if (safeMinor % d !== 0) continue;
    if (d * ppu < minMicroPx) continue;
    if (bestAny === null || d < bestAny) {
      bestAny = d;
    }
    const ratio = safeMinor / d;
    if (preferredRatios.has(ratio) && (bestPreferred === null || d < bestPreferred)) {
      bestPreferred = d;
    }
  }

  return bestPreferred ?? bestAny;
}

/**
 * Resolves the full 4-tier (major / mid / minor / zoom-adaptive micro) exact integer grid metrics
 * for rendering and snapping at a given viewport zoom scale.
 */
export function resolveZoomAdaptiveGrid(
  rawMajor: number,
  rawSubdivisions: number,
  pixelsPerUnit: number,
): ZoomAdaptiveGridMetrics {
  const base = resolveIntegerGridMetrics(rawMajor, rawSubdivisions);
  const microStep = computeAdaptiveMicroGridStep(base.minorStep, pixelsPerUnit);
  const effectiveSnapStep = microStep ?? base.minorStep;
  return {
    ...base,
    microStep,
    effectiveSnapStep,
    isUnitGridActive: effectiveSnapStep === 1,
  };
}

/**
 * Scales the grid density (`halve`, `double`, `unit` = 1u, or `reset` to UPM LCM default)
 * while preserving the chosen subdivision count and guaranteeing exact integer cells (>= 1u).
 */
export function scaleIntegerGridSpacing(
  currentMajor: number,
  rawSubdivisions: number,
  action: GridScaleAction,
  unitsPerEm: UnitsPerEm,
  maxMajor = 512,
): IntegerGridMetrics {
  const resolved = resolveIntegerGridMetrics(currentMajor, rawSubdivisions);
  const subs = resolved.subdivisions;
  const maxCell = Math.max(1, Math.floor(maxMajor / subs));

  if (action === 'unit') {
    return resolveIntegerGridMetrics(subs, subs);
  }
  if (action === 'reset') {
    const defMajor = getDefaultGridMajorSpacing(unitsPerEm);
    const exact = snapGridSpacingToIntegerSubdivision(defMajor, subs, maxMajor);
    return resolveIntegerGridMetrics(exact, subs);
  }
  if (action === 'halve') {
    const nextCell = Math.max(1, Math.floor(resolved.minorStep / 2));
    return resolveIntegerGridMetrics(nextCell * subs, subs);
  }
  const nextCell = Math.min(maxCell, Math.max(resolved.minorStep + 1, resolved.minorStep * 2));
  return resolveIntegerGridMetrics(nextCell * subs, subs);
}

/**
 * Default major grid spacing chosen as an exact multiple of LCM(4, 6, 8, 10) = 120
 * (120u for 1000 UPM, 240u for 2048 UPM) so switching between 4 / 6 / 8 / 10 purely divides
 * the same major square into strictly finer exact-integer cells without resizing the major grid.
 */
export function getDefaultGridMajorSpacing(unitsPerEm: UnitsPerEm): number {
  return unitsPerEm === 2048 ? 240 : 120;
}

/**
 * Computes exact integer grid metrics by dividing the current major square (or UPM LCM default)
 * by one of the quick even presets (4, 6, 8, 10). Never forces an artificial floor above 1u per cell.
 */
export function buildGridSubdivisionPreset(
  subdivisions: GridSubdivisionPreset,
  unitsPerEm: UnitsPerEm,
  currentMajor?: number,
): IntegerGridMetrics {
  const baseMajor =
    typeof currentMajor === 'number' && Number.isFinite(currentMajor) && currentMajor > 0
      ? currentMajor
      : getDefaultGridMajorSpacing(unitsPerEm);
  const exactMajor = snapGridSpacingToIntegerSubdivision(baseMajor, subdivisions, 512);
  return resolveIntegerGridMetrics(exactMajor, subdivisions);
}

export function createDefaultSnapPreferences(unitsPerEm: UnitsPerEm): SnapPreferences {
  const defaultGrid = buildGridSubdivisionPreset(6, unitsPerEm);
  return {
    enabled: true,
    tolerancePx: 8,
    targets: {
      grid: true,
      guides: true,
      metrics: true,
      advance_width: true,
      side_bearings: true,
      glyph_bounds: true,
      anchors: true,
      nodes: false,
      smart_alignment: true,
    },
    priorityOrder: [
      'anchors',
      'metrics',
      'guides',
      'advance_width',
      'side_bearings',
      'glyph_bounds',
      'smart_alignment',
      'grid',
      'nodes',
    ],
    gridSpacing: defaultGrid.majorStep,
    gridSubdivisions: defaultGrid.subdivisions,
    showGrid: true,
  };
}

/**
 * Converts a font-unit Y coordinate (Y-up, baseline = 0) into SVG viewport Y (Y-down),
 * given the viewport's top-most font-unit value (typically ascender + padding).
 */
export function fontYToSvgY(fontY: number, topFontY: number): number {
  return topFontY - fontY;
}

/**
 * Converts an SVG viewport Y coordinate (Y-down) back into font-unit Y (Y-up).
 */
export function svgYToFontY(svgY: number, topFontY: number): number {
  return topFontY - svgY;
}

/**
 * Derives Right Side Bearing (RSB) from advance width, left side bearing, and outline width.
 */
export function calculateRightSideBearing(
  advanceWidth: number,
  leftSideBearing: number,
  outlineWidth: number,
): number {
  return Math.round(advanceWidth - (leftSideBearing + outlineWidth));
}

/**
 * Derives Advance Width from left side bearing, outline width, and right side bearing.
 */
export function calculateAdvanceWidth(
  leftSideBearing: number,
  outlineWidth: number,
  rightSideBearing: number,
): number {
  return Math.max(0, Math.round(leftSideBearing + outlineWidth + rightSideBearing));
}

/**
 * Selects an adaptive major/minor tick interval in font units for rulers based on pixels-per-font-unit.
 */
export function computeAdaptiveTickStep(pixelsPerFontUnit: number): {
  majorStep: number;
  minorStep: number;
} {
  const safeScale = Math.max(0.01, pixelsPerFontUnit);
  const targetMajorPx = 72;
  const rawStep = targetMajorPx / safeScale;
  const candidates = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
  const majorStep =
    candidates.find((step) => step >= rawStep) ?? candidates[candidates.length - 1];
  const minorStep =
    majorStep >= 100 ? majorStep / 5 : majorStep >= 20 ? majorStep / 4 : majorStep / 5;
  return { majorStep, minorStep };
}
