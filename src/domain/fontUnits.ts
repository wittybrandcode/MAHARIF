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

export function createDefaultSnapPreferences(unitsPerEm: UnitsPerEm): SnapPreferences {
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
    gridSpacing: unitsPerEm === 2048 ? 128 : 50,
    gridSubdivisions: 5,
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
