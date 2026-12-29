import {
  checkCompoundMarkCollision,
  computeCompoundMarkAttachments,
  createRecommendedAnchor,
  type CompoundMarkCollisionReport,
} from './anchorEngine';
import { buildFallbackDiacriticPaths } from './arabicSmart/markCloudOverlay';
import {
  bboxOverlapDepth,
  computePolygonBounds,
  samplePathPolygons,
  translatePathData,
} from './arabicSmart/smartGeometryHelpers';
import {
  buildGlyphLookupMap,
  computeCompositeBounds,
  resolveGlyphComposite,
} from './componentResolver';
import type {
  Anchor,
  AnchorClass,
  BoundingBox,
  FontMetrics,
  FontProject,
  GlyphDefinition,
} from './types';

export type StackedDiacriticPresetId =
  | 'off'
  | 'shadda_fatha'
  | 'shadda_damma'
  | 'shadda_kasra'
  | 'tanween_fath'
  | 'tanween_damm'
  | 'tanween_kasr'
  | 'hamza_fatha'
  | 'hamza_below_kasra';

export interface StackedDiacriticPreset {
  id: Exclude<StackedDiacriticPresetId, 'off'>;
  labelEn: string;
  labelAr: string;
  sampleMarks: string;
  zone: 'top' | 'bottom' | 'both';
  /** Ordered sequence of mark production names to attach via OpenType mark + mkmk. */
  markProductionNames: readonly string[];
}

export const STACKED_DIACRITIC_PRESETS: readonly StackedDiacriticPreset[] = [
  {
    id: 'shadda_fatha',
    labelEn: 'Shadda + Fatha',
    labelAr: 'شدّة + فتحة',
    sampleMarks: 'ـَّ',
    zone: 'top',
    markProductionNames: ['shadda', 'fatha'],
  },
  {
    id: 'shadda_damma',
    labelEn: 'Shadda + Damma',
    labelAr: 'شدّة + ضمة',
    sampleMarks: 'ـُّ',
    zone: 'top',
    markProductionNames: ['shadda', 'damma'],
  },
  {
    id: 'shadda_kasra',
    labelEn: 'Shadda + Kasra',
    labelAr: 'شدّة + كسرة',
    sampleMarks: 'ـِّ',
    zone: 'both',
    markProductionNames: ['shadda', 'kasra'],
  },
  {
    id: 'tanween_fath',
    labelEn: 'Fathatan',
    labelAr: 'تنوين فتح',
    sampleMarks: 'ـً',
    zone: 'top',
    markProductionNames: ['fathatan'],
  },
  {
    id: 'tanween_damm',
    labelEn: 'Dammatan',
    labelAr: 'تنوين ضم',
    sampleMarks: 'ـٌ',
    zone: 'top',
    markProductionNames: ['dammatan'],
  },
  {
    id: 'tanween_kasr',
    labelEn: 'Kasratan',
    labelAr: 'تنوين كسر',
    sampleMarks: 'ـٍ',
    zone: 'bottom',
    markProductionNames: ['kasratan'],
  },
  {
    id: 'hamza_fatha',
    labelEn: 'Hamza + Fatha',
    labelAr: 'همزة + فتحة',
    sampleMarks: 'ـَٔ',
    zone: 'top',
    markProductionNames: ['hamzaAbove', 'fatha'],
  },
  {
    id: 'hamza_below_kasra',
    labelEn: 'Lower Hamza + Kasra',
    labelAr: 'همزة سفلية + كسرة',
    sampleMarks: 'ـِٕ',
    zone: 'bottom',
    markProductionNames: ['hamzaBelow', 'kasra'],
  },
];

export interface StackedDiacriticLayer {
  key: string;
  productionName: string;
  labelEn: string;
  labelAr: string;
  gposLookup: 'mark' | 'mkmk';
  pathData: string[];
  deltaX: number;
  deltaY: number;
  baseAnchorName: string;
  markAnchorName: string;
  anchorPoint: { x: number; y: number };
  anchored: boolean;
  isFallback: boolean;
  bounds: BoundingBox | null;
  collidesWithBase: boolean;
  baseClearanceUnits: number | null;
}

export interface StackedDiacriticPreviewResult {
  preset: StackedDiacriticPreset;
  applicable: boolean;
  layers: StackedDiacriticLayer[];
  markToMarkCollision: CompoundMarkCollisionReport | null;
  anyBaseCollision: boolean;
  minBaseClearance: number | null;
  usedEstimatedBaseAnchor: boolean;
}

const MARK_LABELS: Record<string, { en: string; ar: string; char: string; isLower: boolean }> = {
  shadda: { en: 'Shadda', ar: 'شدّة', char: '\u0651', isLower: false },
  fatha: { en: 'Fatha', ar: 'فتحة', char: '\u064E', isLower: false },
  damma: { en: 'Damma', ar: 'ضمة', char: '\u064F', isLower: false },
  kasra: { en: 'Kasra', ar: 'كسرة', char: '\u0650', isLower: true },
  fathatan: { en: 'Fathatan', ar: 'تنوين فتح', char: '\u064B', isLower: false },
  dammatan: { en: 'Dammatan', ar: 'تنوين ضم', char: '\u064C', isLower: false },
  kasratan: { en: 'Kasratan', ar: 'تنوين كسر', char: '\u064D', isLower: true },
  sukun: { en: 'Sukun', ar: 'سكون', char: '\u0652', isLower: false },
  hamzaAbove: { en: 'Hamza Above', ar: 'همزة فوقية', char: '\u0654', isLower: false },
  hamzaBelow: { en: 'Hamza Below', ar: 'همزة سفلية', char: '\u0655', isLower: true },
};

/**
 * Generates a crisp calligraphic Hamza outline centered at x=0 with baseline at y=0 (top)
 * or top edge at y=0 (bottom).
 */
export function buildFallbackHamzaPath(unitsPerEm: number, lower: boolean): string[] {
  const s = unitsPerEm / 1000;
  const baseY = lower ? -105 * s : 12 * s;
  const d = [
    `M ${(42 * s).toFixed(1)} ${(baseY + 84 * s).toFixed(1)}`,
    `C ${(22 * s).toFixed(1)} ${(baseY + 102 * s).toFixed(1)} ${(-18 * s).toFixed(1)} ${(baseY + 100 * s).toFixed(1)} ${(-32 * s).toFixed(1)} ${(baseY + 74 * s).toFixed(1)}`,
    `C ${(-44 * s).toFixed(1)} ${(baseY + 52 * s).toFixed(1)} ${(-22 * s).toFixed(1)} ${(baseY + 34 * s).toFixed(1)} ${(16 * s).toFixed(1)} ${(baseY + 34 * s).toFixed(1)}`,
    `L ${(56 * s).toFixed(1)} ${(baseY + 38 * s).toFixed(1)}`,
    `L ${(56 * s).toFixed(1)} ${(baseY + 16 * s).toFixed(1)}`,
    `L ${(-58 * s).toFixed(1)} ${(baseY + 4 * s).toFixed(1)}`,
    `L ${(-58 * s).toFixed(1)} ${(baseY + 26 * s).toFixed(1)}`,
    `L ${(-16 * s).toFixed(1)} ${(baseY + 30 * s).toFixed(1)}`,
    `C ${(-46 * s).toFixed(1)} ${(baseY + 42 * s).toFixed(1)} ${(-56 * s).toFixed(1)} ${(baseY + 64 * s).toFixed(1)} ${(-44 * s).toFixed(1)} ${(baseY + 86 * s).toFixed(1)}`,
    `C ${(-30 * s).toFixed(1)} ${(baseY + 112 * s).toFixed(1)} ${(22 * s).toFixed(1)} ${(baseY + 116 * s).toFixed(1)} ${(50 * s).toFixed(1)} ${(baseY + 96 * s).toFixed(1)}`,
    'Z',
  ].join(' ');
  return [d];
}

function buildSyntheticMarkGlyph(
  productionName: string,
  fontMetrics: FontMetrics,
): { glyph: GlyphDefinition; pathData: string[] } {
  const meta = MARK_LABELS[productionName] ?? {
    en: productionName,
    ar: productionName,
    char: '\u064E',
    isLower: false,
  };
  const s = fontMetrics.unitsPerEm / 1000;
  const pathData =
    productionName === 'hamzaAbove'
      ? buildFallbackHamzaPath(fontMetrics.unitsPerEm, false)
      : productionName === 'hamzaBelow'
        ? buildFallbackHamzaPath(fontMetrics.unitsPerEm, true)
        : buildFallbackDiacriticPaths(productionName, fontMetrics.unitsPerEm).pathData;

  const polys = samplePathPolygons(pathData, 8);
  const rawBounds = computePolygonBounds(polys) ?? {
    minX: -60 * s,
    maxX: 60 * s,
    minY: meta.isLower ? -90 * s : 0,
    maxY: meta.isLower ? 0 : 90 * s,
    width: 120 * s,
    height: 90 * s,
  };

  const stackGap = Math.round(fontMetrics.unitsPerEm * 0.038);
  const anchors: Anchor[] = meta.isLower
    ? [
        { id: `syn_${productionName}_mb`, name: '_bottom', anchorClass: 'mark_bottom', x: 0, y: 0 },
        {
          id: `syn_${productionName}_b`,
          name: 'bottom',
          anchorClass: 'bottom',
          x: 0,
          y: Math.round(rawBounds.minY - stackGap),
        },
      ]
    : [
        { id: `syn_${productionName}_mt`, name: '_top', anchorClass: 'mark_top', x: 0, y: 0 },
        {
          id: `syn_${productionName}_t`,
          name: 'top',
          anchorClass: 'top',
          x: 0,
          y: Math.round(rawBounds.maxY + stackGap),
        },
      ];

  const glyph: GlyphDefinition = {
    id: `synthetic_mark_${productionName}`,
    productionName,
    category: 'diacritics',
    baseChar: meta.char,
    referenceDisplay: meta.char,
    unicode: null,
    baseUnicode: null,
    arabicName: meta.ar,
    transliteration: meta.en,
    joiningType: 'transparent',
    form: 'mark',
    openTypeFeature: 'mark',
    required: false,
    status: 'imported',
    asset: {
      id: `syn_asset_${productionName}`,
      originalFilename: `${productionName}.svg`,
      importedAt: '2026-01-01T00:00:00.000Z',
      rawSvg: '',
      normalizedPathData: pathData,
      fillRule: 'nonzero',
      viewBox: {
        x: rawBounds.minX,
        y: rawBounds.minY,
        width: Math.max(1, rawBounds.width),
        height: Math.max(1, rawBounds.height),
      },
      boundsInFontUnits: rawBounds,
      warnings: [],
    },
    metrics: {
      advanceWidth: 0,
      leftSideBearing: 0,
      rightSideBearing: 0,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio: true,
    },
    components: [],
    anchors,
    guides: [],
    validationIssues: [],
    notes: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  return { glyph, pathData };
}

/**
 * Picks the most helpful automatic compound diacritic preview while dragging an anchor on canvas.
 */
export function resolveAutoDragDiacriticPreset(
  anchorClass: AnchorClass | null | undefined,
): Exclude<StackedDiacriticPresetId, 'off'> {
  if (anchorClass === 'bottom' || anchorClass === 'mark_bottom') {
    return 'shadda_kasra';
  }
  return 'shadda_fatha';
}

/**
 * Computes a HarfBuzz-GPOS-faithful (`mark` + `mkmk`) live preview of stacked Arabic diacritics
 * (e.g., Shadda + Fatha, Tanween, Hamza + Fatha) directly over the active glyph.
 */
export function computeStackedDiacriticPreview(
  baseGlyph: GlyphDefinition,
  project: FontProject,
  presetId: StackedDiacriticPresetId,
): StackedDiacriticPreviewResult | null {
  if (presetId === 'off') return null;
  const preset = STACKED_DIACRITIC_PRESETS.find((p) => p.id === presetId);
  if (!preset) return null;

  const isMarkGlyph = baseGlyph.category === 'diacritics' || baseGlyph.form === 'mark';
  if (isMarkGlyph) {
    return {
      preset,
      applicable: false,
      layers: [],
      markToMarkCollision: null,
      anyBaseCollision: false,
      minBaseClearance: null,
      usedEstimatedBaseAnchor: false,
    };
  }

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const byName = new Map(project.glyphs.map((g) => [g.productionName, g]));

  // Ensure base glyph has effective top/bottom anchors (real when placed, estimated fallback when absent)
  let usedEstimatedBaseAnchor = false;
  const effectiveBaseAnchors = [...baseGlyph.anchors];
  if (!effectiveBaseAnchors.some((a) => a.anchorClass === 'top')) {
    effectiveBaseAnchors.push(
      createRecommendedAnchor(baseGlyph, 'top', project.metrics, effectiveBaseAnchors, undefined, glyphsById),
    );
    usedEstimatedBaseAnchor = true;
  }
  if (!effectiveBaseAnchors.some((a) => a.anchorClass === 'bottom')) {
    effectiveBaseAnchors.push(
      createRecommendedAnchor(baseGlyph, 'bottom', project.metrics, effectiveBaseAnchors, undefined, glyphsById),
    );
    usedEstimatedBaseAnchor = true;
  }

  const effectiveBaseGlyph: GlyphDefinition = {
    ...baseGlyph,
    anchors: effectiveBaseAnchors,
  };

  // Resolve real project mark glyphs (or clean calligraphic fallback marks if undrawn)
  const resolvedMarkEntries = preset.markProductionNames.map((prodName) => {
    const projectMark = byName.get(prodName);
    if (projectMark) {
      const composite = resolveGlyphComposite(projectMark, glyphsById);
      if (composite.allFontUnitPaths.length > 0) {
        const meta = MARK_LABELS[prodName];
        const primaryCls: AnchorClass = meta?.isLower ? 'mark_bottom' : 'mark_top';
        const carrierCls: AnchorClass = meta?.isLower ? 'bottom' : 'top';
        const anchors = [...projectMark.anchors];
        if (!anchors.some((a) => a.anchorClass === primaryCls)) {
          anchors.push(
            createRecommendedAnchor(projectMark, primaryCls, project.metrics, anchors, undefined, glyphsById),
          );
        }
        if (!anchors.some((a) => a.anchorClass === carrierCls)) {
          anchors.push(
            createRecommendedAnchor(projectMark, carrierCls, project.metrics, anchors, undefined, glyphsById),
          );
        }
        return {
          productionName: prodName,
          glyph: { ...projectMark, anchors },
          rawPaths: composite.allFontUnitPaths,
          isFallback: false,
        };
      }
    }

    const synthetic = buildSyntheticMarkGlyph(prodName, project.metrics);
    return {
      productionName: prodName,
      glyph: synthetic.glyph,
      rawPaths: synthetic.pathData,
      isFallback: true,
    };
  });

  // Compute exact OpenType `mark` + `mkmk` attachments using the canonical anchor engine
  const attachments = computeCompoundMarkAttachments(
    effectiveBaseGlyph,
    resolvedMarkEntries.map((entry) => entry.glyph),
    { enableMarkToBase: true, enableMarkToMark: true },
  );

  // Measure clearance against base glyph ink
  const baseBounds = computeCompositeBounds(baseGlyph, glyphsById);

  const layers: StackedDiacriticLayer[] = [];
  let anyBaseCollision = false;
  let minBaseClearance: number | null = null;

  for (let i = 0; i < resolvedMarkEntries.length; i++) {
    const entry = resolvedMarkEntries[i];
    const att = attachments[i];
    const meta = MARK_LABELS[entry.productionName] ?? {
      en: entry.productionName,
      ar: entry.productionName,
      char: '',
      isLower: false,
    };

    const deltaX = att ? Math.round(att.deltaX) : 0;
    const deltaY = att ? Math.round(att.deltaY) : 0;
    const placedPaths = translatePathData(entry.rawPaths, deltaX, deltaY);
    const placedPolys = samplePathPolygons(placedPaths, 8);
    const placedBounds = computePolygonBounds(placedPolys);

    // Determine whether this mark stacked onto a carrier mark (`mkmk`) or directly on base (`mark`)
    const isMkmk =
      Boolean(att) &&
      i > 0 &&
      resolvedMarkEntries[i - 1].glyph.anchors.some((a) => a.id === att?.baseAnchor.id);

    let collidesWithBase = false;
    let baseClearanceUnits: number | null = null;

    if (baseBounds && placedBounds) {
      const overlap = bboxOverlapDepth(baseBounds, placedBounds);
      if (overlap > 1) {
        collidesWithBase = true;
        baseClearanceUnits = -Math.round(overlap);
      } else {
        const verticalClear = Math.max(
          placedBounds.minY - baseBounds.maxY,
          baseBounds.minY - placedBounds.maxY,
        );
        const horizontalClear = Math.max(
          placedBounds.minX - baseBounds.maxX,
          baseBounds.minX - placedBounds.maxX,
        );
        baseClearanceUnits = Math.round(Math.max(verticalClear, horizontalClear));
      }
      if (collidesWithBase) anyBaseCollision = true;
      minBaseClearance =
        minBaseClearance === null
          ? baseClearanceUnits
          : Math.min(minBaseClearance, baseClearanceUnits);
    }

    layers.push({
      key: `${preset.id}_${entry.productionName}_${i}`,
      productionName: entry.productionName,
      labelEn: meta.en,
      labelAr: meta.ar,
      gposLookup: isMkmk ? 'mkmk' : 'mark',
      pathData: placedPaths,
      deltaX,
      deltaY,
      baseAnchorName: att?.baseAnchor.name ?? 'top',
      markAnchorName: att?.markAnchor.name ?? '_top',
      anchorPoint: att
        ? {
            x: Math.round(att.markAnchor.x + att.deltaX),
            y: Math.round(att.markAnchor.y + att.deltaY),
          }
        : { x: 0, y: 0 },
      anchored: Boolean(att),
      isFallback: entry.isFallback,
      bounds: placedBounds,
      collidesWithBase,
      baseClearanceUnits,
    });
  }

  // Check mkmk mark-to-mark collision when 2 marks are stacked on the same glyph
  let markToMarkCollision: CompoundMarkCollisionReport | null = null;
  if (resolvedMarkEntries.length >= 2 && attachments[0] && attachments[1]) {
    const extLookup = new Map(glyphsById);
    for (const entry of resolvedMarkEntries) {
      extLookup.set(entry.glyph.id, entry.glyph);
    }
    markToMarkCollision = checkCompoundMarkCollision(
      resolvedMarkEntries[0].glyph,
      attachments[0],
      resolvedMarkEntries[1].glyph,
      attachments[1],
      extLookup,
    );
  }

  return {
    preset,
    applicable: true,
    layers,
    markToMarkCollision,
    anyBaseCollision,
    minBaseClearance,
    usedEstimatedBaseAnchor,
  };
}
