import type * as opentypeNamespace from 'opentype.js';
import { calculateRightSideBearing } from '../fontUnits';
import { computeExactPathDataBounds } from '../nodeToolEngine';
import { canonicalizeBinaryFontGlyphPaths } from '../vector/canonicalOutlinePipeline';
import type { StylisticAlternateFeatureTag } from '../stylisticAlternates';
import type {
  BoundingBox,
  CompositionRule,
  ContextualShapingRule,
  CustomLigatureRule,
  FontMetrics,
  GlyphDefinition,
  LocalizationRule,
} from '../types';
import { LATIN_COMPANION_SPECS } from './latinCompanionMerger';
import type { ExtractedAdvancedGsubBinaryRules } from './gsubLookupExtractor';
import {
  extractGposAnchorsFromSfnt,
  type GposGlyphHint,
} from './gposAnchorExtractor';
import {
  scalePathDataStrings,
  type HarfBuzzImportOracleResult,
} from './harfbuzzImportOracle';
import type {
  FontGlyphMatchMethod,
  ImportedGposSummary,
  ImportedShapingRules,
  MatchedFontGlyph,
} from './fontImportTypes';
import {
  extractGlyphContours,
  LIGATURE_SPEC_PAIRS,
  parseHexUnicode,
} from './fontMappingTables';

export interface DynamicAlternateSpec {
  productionName: string;
  baseSlot: GlyphDefinition;
  sourceIndex: number;
  featureTag: StylisticAlternateFeatureTag;
}

export interface WindingCounters {
  truetypeWindingNormalized: number;
  cffWindingNormalized: number;
}

export function materializeCompositeGlyph(params: {
  slot: GlyphDefinition;
  composite: NonNullable<
    HarfBuzzImportOracleResult['compositeLigatures'] extends Map<string, infer V> ? V : never
  >;
  sourceGlyphs: opentypeNamespace.Glyph[];
  coordScale: number;
  outlineFormat: 'cff' | 'truetype';
  matchedSourceIndices: Set<number>;
  matchedGlyphs: MatchedFontGlyph[];
  positiveAdvanceWidths: number[];
  windingCounters: WindingCounters;
}): boolean {
  const {
    slot,
    composite,
    sourceGlyphs,
    coordScale,
    outlineFormat,
    matchedSourceIndices,
    matchedGlyphs,
    positiveAdvanceWidths,
    windingCounters,
  } = params;
  if (composite.parts.length === 0) return false;
  let combinedPaths = scalePathDataStrings(composite.sourcePaths, coordScale);
  let compositeOpenContours = 0;
  const partNames = [...composite.partNames];

  if (combinedPaths.length === 0) {
    for (const part of composite.parts) {
      const partGlyph = sourceGlyphs[part.glyphId];
      if (!partGlyph) continue;
      matchedSourceIndices.add(part.glyphId);
      partNames.push(partGlyph.name || `#${part.glyphId}`);
      const extracted = extractGlyphContours(partGlyph, coordScale, part.dx, part.dy);
      combinedPaths.push(...extracted.pathData);
      compositeOpenContours += extracted.openContours;
    }
  } else {
    for (const part of composite.parts) {
      matchedSourceIndices.add(part.glyphId);
    }
  }
  if (combinedPaths.length === 0) return false;

  let normalizedPathData = combinedPaths;
  let windingFixedFromTrueType = false;
  const slotWarnings: string[] = [];
  const canonical = canonicalizeBinaryFontGlyphPaths(normalizedPathData);
  if (canonical.stats.fixedWindingCount > 0) {
    normalizedPathData = canonical.paths;
    if (outlineFormat === 'truetype') {
      windingFixedFromTrueType = true;
      windingCounters.truetypeWindingNormalized += 1;
    } else {
      windingCounters.cffWindingNormalized += 1;
    }
  }
  const hasWindingIssues = canonical.report.hasWindingIssues;
  if (hasWindingIssues && canonical.report.issueMessage) {
    slotWarnings.push(canonical.report.issueMessage);
  }

  const boundsInFontUnits: BoundingBox = computeExactPathDataBounds(normalizedPathData);
  const advanceWidth = Math.max(
    0,
    Math.min(10000, Math.round(composite.advanceWidth * coordScale)),
  );
  if (advanceWidth > 0) {
    positiveAdvanceWidths.push(advanceWidth);
  }
  const leftSideBearing = Math.round(boundsInFontUnits.minX);
  const rightSideBearing = calculateRightSideBearing(
    advanceWidth,
    leftSideBearing,
    boundsInFontUnits.width,
  );

  matchedGlyphs.push({
    productionName: slot.productionName,
    baseChar: slot.baseChar,
    category: slot.category,
    form: slot.form,
    unicode: slot.unicode,
    sourceGlyphIndex: composite.parts[0].glyphId,
    sourceGlyphName: partNames.join('+') || `#${composite.parts[0].glyphId}`,
    matchMethod: 'harfbuzz_probe',
    advanceWidth,
    leftSideBearing,
    rightSideBearing,
    normalizedPathData,
    boundsInFontUnits,
    contourCount: normalizedPathData.length,
    isSpace: false,
    hasOpenContours: compositeOpenContours > 0,
    hasWindingIssues,
    windingFixedFromTrueType,
    warnings: slotWarnings,
  });
  return true;
}

export function materializeInventorySlots(params: {
  fullMasterInventory: GlyphDefinition[];
  resolvedSource: Map<string, { sourceIndex: number; method: FontGlyphMatchMethod }>;
  sourceGlyphs: opentypeNamespace.Glyph[];
  coordScale: number;
  outlineFormat: 'cff' | 'truetype';
  defaultAdvanceWidth: number;
  extraHarfBuzz?: HarfBuzzImportOracleResult;
  matchedSourceIndices: Set<number>;
  matchedGlyphs: MatchedFontGlyph[];
  positiveAdvanceWidths: number[];
  windingCounters: WindingCounters;
}): void {
  const {
    fullMasterInventory,
    resolvedSource,
    sourceGlyphs,
    coordScale,
    outlineFormat,
    defaultAdvanceWidth,
    extraHarfBuzz,
    matchedSourceIndices,
    matchedGlyphs,
    positiveAdvanceWidths,
    windingCounters,
  } = params;

  for (const slot of fullMasterInventory) {
    const match = resolvedSource.get(slot.productionName);
    if (!match) {
      const composite = extraHarfBuzz?.compositeLigatures.get(slot.productionName);
      if (composite) {
        materializeCompositeGlyph({
          slot,
          composite,
          sourceGlyphs,
          coordScale,
          outlineFormat,
          matchedSourceIndices,
          matchedGlyphs,
          positiveAdvanceWidths,
          windingCounters,
        });
      }
      continue;
    }

    const otGlyph = sourceGlyphs[match.sourceIndex];
    const isSpace = slot.productionName === 'space' || slot.unicode === 'U+0020';
    const { pathData: opentypePaths, openContours } = extractGlyphContours(otGlyph, coordScale);
    let extractedPaths = opentypePaths;
    let recoveredViaHarfBuzz = false;

    if (extractedPaths.length === 0 && !isSpace) {
      const hbDirect = extraHarfBuzz?.directPathsByGid.get(match.sourceIndex);
      if (hbDirect && hbDirect.length > 0) {
        extractedPaths = scalePathDataStrings(hbDirect, coordScale);
        recoveredViaHarfBuzz = true;
      } else {
        const composite = extraHarfBuzz?.compositeLigatures.get(slot.productionName);
        if (
          composite &&
          materializeCompositeGlyph({
            slot,
            composite,
            sourceGlyphs,
            coordScale,
            outlineFormat,
            matchedSourceIndices,
            matchedGlyphs,
            positiveAdvanceWidths,
            windingCounters,
          })
        ) {
          continue;
        }
      }
    }

    matchedSourceIndices.add(match.sourceIndex);

    const rawAdvance =
      typeof otGlyph.advanceWidth === 'number' && Number.isFinite(otGlyph.advanceWidth)
        ? Math.round(otGlyph.advanceWidth * coordScale)
        : slot.category === 'diacritics'
          ? 0
          : defaultAdvanceWidth;
    const advanceWidth = Math.max(0, Math.min(10000, rawAdvance));

    if (!isSpace && slot.category !== 'diacritics' && advanceWidth > 0) {
      positiveAdvanceWidths.push(advanceWidth);
    }

    let normalizedPathData = extractedPaths;
    let windingFixedFromTrueType = false;
    const slotWarnings: string[] = [];

    if (!recoveredViaHarfBuzz && openContours > 0) {
      slotWarnings.push(
        `Detected ${openContours} open contour${openContours === 1 ? '' : 's'} in source glyph "${otGlyph.name || match.sourceIndex}".`,
      );
    }

    let hasWindingIssues = false;
    if (normalizedPathData.length > 0) {
      const canonical = canonicalizeBinaryFontGlyphPaths(normalizedPathData);
      if (canonical.stats.fixedWindingCount > 0) {
        normalizedPathData = canonical.paths;
        if (outlineFormat === 'truetype') {
          windingFixedFromTrueType = true;
          windingCounters.truetypeWindingNormalized += 1;
        } else {
          windingCounters.cffWindingNormalized += 1;
        }
      }
      hasWindingIssues = canonical.report.hasWindingIssues;
      if (canonical.report.hasWindingIssues && canonical.report.issueMessage) {
        slotWarnings.push(canonical.report.issueMessage);
      }
    } else if (!isSpace) {
      slotWarnings.push(
        `Source glyph "${otGlyph.name || match.sourceIndex}" has no vector contours.`,
      );
    }

    const boundsInFontUnits: BoundingBox =
      normalizedPathData.length > 0
        ? computeExactPathDataBounds(normalizedPathData)
        : { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };

    const leftSideBearing =
      normalizedPathData.length > 0
        ? Math.round(boundsInFontUnits.minX)
        : slot.category === 'diacritics'
          ? 0
          : Math.round((otGlyph.leftSideBearing ?? 0) * coordScale);
    const rightSideBearing =
      normalizedPathData.length > 0
        ? calculateRightSideBearing(advanceWidth, leftSideBearing, boundsInFontUnits.width)
        : slot.category === 'diacritics'
          ? 0
          : advanceWidth;

    matchedGlyphs.push({
      productionName: slot.productionName,
      baseChar: slot.baseChar,
      category: slot.category,
      form: slot.form,
      unicode: slot.unicode,
      openTypeFeature: slot.openTypeFeature ?? null,
      arabicName: slot.arabicName,
      transliteration: slot.transliteration,
      referenceDisplay: slot.referenceDisplay,
      baseUnicode: slot.baseUnicode,
      isDynamicAlternate: false,
      sourceGlyphIndex: match.sourceIndex,
      sourceGlyphName: otGlyph.name || `#${match.sourceIndex}`,
      matchMethod: match.method,
      advanceWidth,
      leftSideBearing,
      rightSideBearing,
      normalizedPathData,
      boundsInFontUnits,
      contourCount: normalizedPathData.length,
      isSpace,
      hasOpenContours: openContours > 0,
      hasWindingIssues,
      windingFixedFromTrueType,
      warnings: slotWarnings,
    });
  }
}

export function materializeDynamicAlternates(params: {
  dynamicAlternateSpecs: DynamicAlternateSpec[];
  sourceGlyphs: opentypeNamespace.Glyph[];
  coordScale: number;
  outlineFormat: 'cff' | 'truetype';
  extraHarfBuzz?: HarfBuzzImportOracleResult;
  matchedSourceIndices: Set<number>;
  matchedGlyphs: MatchedFontGlyph[];
  windingCounters: WindingCounters;
}): void {
  const {
    dynamicAlternateSpecs,
    sourceGlyphs,
    coordScale,
    outlineFormat,
    extraHarfBuzz,
    matchedSourceIndices,
    matchedGlyphs,
    windingCounters,
  } = params;

  for (const dyn of dynamicAlternateSpecs) {
    const otGlyph = sourceGlyphs[dyn.sourceIndex];
    if (!otGlyph) continue;

    const { pathData: opentypePaths, openContours } = extractGlyphContours(otGlyph, coordScale);
    let extractedPaths = opentypePaths;
    let recoveredViaHarfBuzz = false;
    if (extractedPaths.length === 0) {
      const hbDirect = extraHarfBuzz?.directPathsByGid.get(dyn.sourceIndex);
      if (hbDirect && hbDirect.length > 0) {
        extractedPaths = scalePathDataStrings(hbDirect, coordScale);
        recoveredViaHarfBuzz = true;
      }
    }
    if (extractedPaths.length === 0) continue;

    matchedSourceIndices.add(dyn.sourceIndex);

    let normalizedPathData = extractedPaths;
    let windingFixedFromTrueType = false;
    const slotWarnings: string[] = [];

    if (!recoveredViaHarfBuzz && openContours > 0) {
      slotWarnings.push(
        `Detected ${openContours} open contour${openContours === 1 ? '' : 's'} in source glyph "${otGlyph.name || dyn.sourceIndex}".`,
      );
    }

    const canonical = canonicalizeBinaryFontGlyphPaths(normalizedPathData);
    if (canonical.stats.fixedWindingCount > 0) {
      normalizedPathData = canonical.paths;
      if (outlineFormat === 'truetype') {
        windingFixedFromTrueType = true;
        windingCounters.truetypeWindingNormalized += 1;
      } else {
        windingCounters.cffWindingNormalized += 1;
      }
    }
    const hasWindingIssues = canonical.report.hasWindingIssues;
    if (canonical.report.hasWindingIssues && canonical.report.issueMessage) {
      slotWarnings.push(canonical.report.issueMessage);
    }

    const boundsInFontUnits: BoundingBox = computeExactPathDataBounds(normalizedPathData);
    const rawAdvance =
      typeof otGlyph.advanceWidth === 'number' && Number.isFinite(otGlyph.advanceWidth)
        ? Math.round(otGlyph.advanceWidth * coordScale)
        : Math.max(200, Math.round(boundsInFontUnits.maxX + 60));
    const advanceWidth = Math.max(0, Math.min(10000, rawAdvance));
    const leftSideBearing = Math.round(boundsInFontUnits.minX);
    const rightSideBearing = calculateRightSideBearing(
      advanceWidth,
      leftSideBearing,
      boundsInFontUnits.width,
    );

    const tagSuffixAr = dyn.featureTag === 'salt' ? 'بديل' : dyn.featureTag.toUpperCase();
    const tagSuffixEn = dyn.featureTag === 'salt' ? 'Alt' : dyn.featureTag.toUpperCase();

    matchedGlyphs.push({
      productionName: dyn.productionName,
      baseChar: dyn.baseSlot.baseChar,
      category: 'alternates',
      form: dyn.baseSlot.form,
      unicode: null,
      openTypeFeature: dyn.featureTag,
      arabicName: `${dyn.baseSlot.arabicName} (${tagSuffixAr})`,
      transliteration: `${dyn.baseSlot.transliteration} ${tagSuffixEn}`,
      referenceDisplay: dyn.baseSlot.referenceDisplay,
      baseUnicode: dyn.baseSlot.baseUnicode ?? dyn.baseSlot.unicode,
      isDynamicAlternate: true,
      sourceGlyphIndex: dyn.sourceIndex,
      sourceGlyphName: otGlyph.name || `#${dyn.sourceIndex}`,
      matchMethod: 'gsub_alternate',
      advanceWidth,
      leftSideBearing,
      rightSideBearing,
      normalizedPathData,
      boundsInFontUnits,
      contourCount: normalizedPathData.length,
      isSpace: false,
      hasOpenContours: openContours > 0,
      hasWindingIssues,
      windingFixedFromTrueType,
      warnings: slotWarnings,
    });
  }
}

export function preserveLatinCompanionGlyphs(params: {
  sourceGlyphs: opentypeNamespace.Glyph[];
  unicodeToGlyphIndex: Map<number, number>;
  resolvedSource: Map<string, unknown>;
  coordScale: number;
  outlineFormat: 'cff' | 'truetype';
  matchedSourceIndices: Set<number>;
  matchedGlyphs: MatchedFontGlyph[];
  windingCounters: WindingCounters;
}): void {
  const {
    sourceGlyphs,
    unicodeToGlyphIndex,
    resolvedSource,
    coordScale,
    outlineFormat,
    matchedSourceIndices,
    matchedGlyphs,
    windingCounters,
  } = params;

  const matchedUnicodes = new Set<number>();
  for (const matched of matchedGlyphs) {
    if (matched.unicode) {
      const cp = parseHexUnicode(matched.unicode);
      if (cp !== null) matchedUnicodes.add(cp);
    }
  }

  for (const spec of LATIN_COMPANION_SPECS) {
    if (resolvedSource.has(spec.productionName) || matchedUnicodes.has(spec.codePoint)) {
      continue;
    }
    const srcIdx = unicodeToGlyphIndex.get(spec.codePoint);
    if (srcIdx === undefined || srcIdx <= 0 || matchedSourceIndices.has(srcIdx)) {
      continue;
    }

    const otGlyph = sourceGlyphs[srcIdx];
    const { pathData: extractedPaths, openContours } = extractGlyphContours(otGlyph, coordScale);
    if (extractedPaths.length === 0) continue;

    matchedSourceIndices.add(srcIdx);
    matchedUnicodes.add(spec.codePoint);

    let normalizedPathData = extractedPaths;
    let windingFixedFromTrueType = false;
    const slotWarnings: string[] = [];

    if (openContours > 0) {
      slotWarnings.push(
        `Detected ${openContours} open contour${openContours === 1 ? '' : 's'} in source glyph "${otGlyph.name || srcIdx}".`,
      );
    }

    const canonical = canonicalizeBinaryFontGlyphPaths(normalizedPathData);
    if (canonical.stats.fixedWindingCount > 0) {
      normalizedPathData = canonical.paths;
      if (outlineFormat === 'truetype') {
        windingFixedFromTrueType = true;
        windingCounters.truetypeWindingNormalized += 1;
      } else {
        windingCounters.cffWindingNormalized += 1;
      }
    }
    const hasWindingIssues = canonical.report.hasWindingIssues;
    if (canonical.report.hasWindingIssues && canonical.report.issueMessage) {
      slotWarnings.push(canonical.report.issueMessage);
    }

    const boundsInFontUnits: BoundingBox = computeExactPathDataBounds(normalizedPathData);
    const rawAdvance =
      typeof otGlyph.advanceWidth === 'number' && Number.isFinite(otGlyph.advanceWidth)
        ? Math.round(otGlyph.advanceWidth * coordScale)
        : Math.max(200, Math.round(boundsInFontUnits.maxX + 60));
    const advanceWidth = Math.max(0, Math.min(10000, rawAdvance));
    const leftSideBearing = Math.round(boundsInFontUnits.minX);
    const rightSideBearing = calculateRightSideBearing(
      advanceWidth,
      leftSideBearing,
      boundsInFontUnits.width,
    );

    matchedGlyphs.push({
      productionName: spec.productionName,
      baseChar: spec.char,
      category: spec.category,
      form: 'isolated',
      unicode: spec.unicode,
      sourceGlyphIndex: srcIdx,
      sourceGlyphName: otGlyph.name || `#${srcIdx}`,
      matchMethod: 'cmap',
      advanceWidth,
      leftSideBearing,
      rightSideBearing,
      normalizedPathData,
      boundsInFontUnits,
      contourCount: normalizedPathData.length,
      isSpace: false,
      hasOpenContours: openContours > 0,
      hasWindingIssues,
      windingFixedFromTrueType,
      warnings: slotWarnings,
    });
  }
}

export function mapImportedGsubAndGposRules(params: {
  sfntBytes: Uint8Array;
  advancedGsub: ExtractedAdvancedGsubBinaryRules;
  sourceGlyphs: opentypeNamespace.Glyph[];
  totalSourceGlyphs: number;
  unicodeToGlyphIndex: Map<number, number>;
  coordScale: number;
  outlineFormat: 'cff' | 'truetype';
  metrics: FontMetrics;
  extraHarfBuzz?: HarfBuzzImportOracleResult;
  matchedSourceIndices: Set<number>;
  matchedGlyphs: MatchedFontGlyph[];
  detectedFeaturesSet: Set<string>;
  windingCounters: WindingCounters;
}): {
  importedGposSummary: ImportedGposSummary;
  importedShapingRules: ImportedShapingRules;
} {
  const {
    sfntBytes,
    advancedGsub,
    sourceGlyphs,
    totalSourceGlyphs,
    unicodeToGlyphIndex,
    coordScale,
    outlineFormat,
    metrics,
    extraHarfBuzz,
    matchedSourceIndices,
    matchedGlyphs,
    detectedFeaturesSet,
    windingCounters,
  } = params;

  const productionNameBySourceIndex = new Map<number, string>();
  const matchedGlyphByName = new Map<string, MatchedFontGlyph>();
  for (const mg of matchedGlyphs) {
    matchedGlyphByName.set(mg.productionName, mg);
    if (!productionNameBySourceIndex.has(mg.sourceGlyphIndex)) {
      productionNameBySourceIndex.set(mg.sourceGlyphIndex, mg.productionName);
    }
  }

  const sanitizeDynamicGlyphName = (raw: string, fallback: string): string => {
    const cleaned = raw.trim().replace(/[^a-zA-Z0-9._-]+/g, '_');
    const base = cleaned.length > 0 ? cleaned.slice(0, 48) : fallback;
    if (!matchedGlyphByName.has(base)) return base;
    for (let i = 2; i < 100; i += 1) {
      const candidate = `${base}_${i}`;
      if (!matchedGlyphByName.has(candidate)) return candidate;
    }
    return `${base}_${Math.random().toString(36).slice(2, 6)}`;
  };

  const materializeExtraRuleGlyph = (spec: {
    sourceIndex: number;
    kind: 'ligature' | 'alternate';
    featureTag: MatchedFontGlyph['openTypeFeature'];
    baseGlyph?: MatchedFontGlyph;
    ligatureComponentNames?: string[];
  }): string | null => {
    const existingName = productionNameBySourceIndex.get(spec.sourceIndex);
    if (existingName) return existingName;
    if (spec.sourceIndex <= 0 || spec.sourceIndex >= totalSourceGlyphs) return null;

    const otGlyph = sourceGlyphs[spec.sourceIndex];
    if (!otGlyph) return null;
    const { pathData: opentypePaths, openContours } = extractGlyphContours(otGlyph, coordScale);
    let extractedPaths = opentypePaths;
    if (extractedPaths.length === 0) {
      const hbDirect = extraHarfBuzz?.directPathsByGid.get(spec.sourceIndex);
      if (hbDirect && hbDirect.length > 0) {
        extractedPaths = scalePathDataStrings(hbDirect, coordScale);
      }
    }
    if (extractedPaths.length === 0) return null;

    let normalizedPathData = extractedPaths;
    let windingFixedFromTrueType = false;
    const slotWarnings: string[] = [];
    const canonical = canonicalizeBinaryFontGlyphPaths(normalizedPathData);
    if (canonical.stats.fixedWindingCount > 0) {
      normalizedPathData = canonical.paths;
      if (outlineFormat === 'truetype') {
        windingFixedFromTrueType = true;
        windingCounters.truetypeWindingNormalized += 1;
      } else {
        windingCounters.cffWindingNormalized += 1;
      }
    }
    const hasWindingIssues = canonical.report.hasWindingIssues;
    if (hasWindingIssues && canonical.report.issueMessage) {
      slotWarnings.push(canonical.report.issueMessage);
    }

    const boundsInFontUnits: BoundingBox = computeExactPathDataBounds(normalizedPathData);
    const rawAdvance =
      typeof otGlyph.advanceWidth === 'number' && Number.isFinite(otGlyph.advanceWidth)
        ? Math.round(otGlyph.advanceWidth * coordScale)
        : Math.max(200, Math.round(boundsInFontUnits.maxX + 60));
    const advanceWidth = Math.max(0, Math.min(10000, rawAdvance));
    const leftSideBearing = Math.round(boundsInFontUnits.minX);
    const rightSideBearing = calculateRightSideBearing(
      advanceWidth,
      leftSideBearing,
      boundsInFontUnits.width,
    );

    const fallbackName =
      spec.kind === 'ligature'
        ? `lig_${(spec.ligatureComponentNames ?? []).join('_').slice(0, 32) || spec.sourceIndex}`
        : `${spec.baseGlyph?.productionName ?? 'glyph'}.${spec.featureTag ?? 'alt'}`;
    const productionName = sanitizeDynamicGlyphName(otGlyph.name || fallbackName, fallbackName);

    const isLig = spec.kind === 'ligature';
    const baseChar = isLig
      ? (spec.ligatureComponentNames ?? [])
          .map((n) => matchedGlyphByName.get(n)?.baseChar ?? '')
          .join('') || 'لا'
      : spec.baseGlyph?.baseChar ?? 'ب';

    const extraMatched: MatchedFontGlyph = {
      productionName,
      baseChar,
      category: isLig ? 'ligatures' : 'alternates',
      form: isLig ? 'ligature' : spec.baseGlyph?.form ?? 'isolated',
      unicode: null,
      openTypeFeature: spec.featureTag ?? (isLig ? 'liga' : 'salt'),
      arabicName: isLig
        ? `تركيب ${productionName}`
        : `${spec.baseGlyph?.arabicName ?? productionName} (${String(spec.featureTag ?? 'alt').toUpperCase()})`,
      transliteration: isLig
        ? productionName
        : `${spec.baseGlyph?.transliteration ?? productionName} ${String(spec.featureTag ?? 'alt').toUpperCase()}`,
      referenceDisplay: baseChar,
      baseUnicode: spec.baseGlyph?.baseUnicode ?? spec.baseGlyph?.unicode ?? null,
      isDynamicAlternate: !isLig,
      isDynamicLigature: isLig,
      ligatureComponents: spec.ligatureComponentNames,
      sourceGlyphIndex: spec.sourceIndex,
      sourceGlyphName: otGlyph.name || `#${spec.sourceIndex}`,
      matchMethod: isLig ? 'gsub_ligature' : 'gsub_alternate',
      advanceWidth,
      leftSideBearing,
      rightSideBearing,
      normalizedPathData,
      boundsInFontUnits,
      contourCount: normalizedPathData.length,
      isSpace: false,
      hasOpenContours: openContours > 0,
      hasWindingIssues,
      windingFixedFromTrueType,
      warnings: slotWarnings,
    };

    matchedSourceIndices.add(spec.sourceIndex);
    matchedGlyphs.push(extraMatched);
    matchedGlyphByName.set(productionName, extraMatched);
    productionNameBySourceIndex.set(spec.sourceIndex, productionName);
    return productionName;
  };

  const STANDARD_LAM_ALEF_NAMES = new Set<string>(
    LIGATURE_SPEC_PAIRS.flatMap((pair) => [pair.isolatedName, pair.finalName]),
  );

  // 1) Map `locl` rules across `dflt`, `ARA `, `FAR `, `URD `, `SND `, `KSH `
  const localizationRules: LocalizationRule[] = [];
  const seenLoclRuleKeys = new Set<string>();
  for (const r of advancedGsub.localizedSingles) {
    const targetName = productionNameBySourceIndex.get(r.sub);
    if (!targetName) continue;
    const baseGlyph = matchedGlyphByName.get(targetName);
    const replacementName =
      productionNameBySourceIndex.get(r.by) ??
      materializeExtraRuleGlyph({
        sourceIndex: r.by,
        kind: 'alternate',
        featureTag: 'locl',
        baseGlyph,
      });
    if (!replacementName || replacementName === targetName) continue;
    const key = `${r.languageTag}|${targetName}|${replacementName}`;
    if (seenLoclRuleKeys.has(key)) continue;
    seenLoclRuleKeys.add(key);
    localizationRules.push({
      id: `imp_locl_${localizationRules.length + 1}`,
      languageTag: r.languageTag,
      targetGlyphName: targetName,
      replacementGlyphName: replacementName,
      enabled: true,
    });
  }

  // 2) Map `ccmp` rules
  const compositionRules: CompositionRule[] = [];
  const seenCcmpRuleKeys = new Set<string>();
  for (const dec of advancedGsub.ccmpDecompositions) {
    if (dec.by.length < 2 || dec.by.length > 4) continue;
    const inputName = productionNameBySourceIndex.get(dec.sub);
    if (!inputName) continue;
    const outputNames = dec.by
      .map((gid) => productionNameBySourceIndex.get(gid))
      .filter((n): n is string => Boolean(n));
    if (outputNames.length !== dec.by.length) continue;
    const key = `dec|${inputName}|${outputNames.join(',')}`;
    if (seenCcmpRuleKeys.has(key)) continue;
    seenCcmpRuleKeys.add(key);
    compositionRules.push({
      id: `imp_ccmp_dec_${compositionRules.length + 1}`,
      mode: 'decompose',
      inputGlyphNames: [inputName],
      outputGlyphNames: outputNames,
      enabled: true,
    });
  }
  for (const comp of advancedGsub.ccmpCompositions) {
    if (comp.sub.length < 2 || comp.sub.length > 4) continue;
    const inputNames = comp.sub
      .map((gid) => productionNameBySourceIndex.get(gid))
      .filter((n): n is string => Boolean(n));
    if (inputNames.length !== comp.sub.length) continue;
    const outputName =
      productionNameBySourceIndex.get(comp.by) ??
      materializeExtraRuleGlyph({
        sourceIndex: comp.by,
        kind: 'ligature',
        featureTag: 'ccmp',
        ligatureComponentNames: inputNames,
      });
    if (!outputName) continue;
    const key = `comp|${inputNames.join(',')}|${outputName}`;
    if (seenCcmpRuleKeys.has(key)) continue;
    seenCcmpRuleKeys.add(key);
    compositionRules.push({
      id: `imp_ccmp_comp_${compositionRules.length + 1}`,
      mode: 'compose',
      inputGlyphNames: inputNames,
      outputGlyphNames: [outputName],
      enabled: true,
    });
  }
  for (const single of advancedGsub.ccmpSingles) {
    const inputName = productionNameBySourceIndex.get(single.sub);
    if (!inputName) continue;
    const baseGlyph = matchedGlyphByName.get(inputName);
    const outputName =
      productionNameBySourceIndex.get(single.by) ??
      materializeExtraRuleGlyph({
        sourceIndex: single.by,
        kind: 'alternate',
        featureTag: 'ccmp',
        baseGlyph,
      });
    if (!outputName || outputName === inputName) continue;
    const key = `comp1|${inputName}|${outputName}`;
    if (seenCcmpRuleKeys.has(key)) continue;
    seenCcmpRuleKeys.add(key);
    compositionRules.push({
      id: `imp_ccmp_s_${compositionRules.length + 1}`,
      mode: 'compose',
      inputGlyphNames: [inputName],
      outputGlyphNames: [outputName],
      enabled: true,
    });
  }

  // 3) Map custom ligature rules (`rlig`, `liga`, `dlig`, `clig`) excluding built-in Lam-Alef
  const customLigatures: CustomLigatureRule[] = [];
  const seenCustomLigKeys = new Set<string>();
  for (const lig of advancedGsub.ligaturesByFeature) {
    if (lig.sub.length < 2 || lig.sub.length > 4) continue;
    const compNames = lig.sub
      .map((gid) => productionNameBySourceIndex.get(gid))
      .filter((n): n is string => Boolean(n));
    if (compNames.length !== lig.sub.length) continue;

    const existingTarget = productionNameBySourceIndex.get(lig.by);
    if (lig.featureTag === 'rlig' && existingTarget && STANDARD_LAM_ALEF_NAMES.has(existingTarget)) {
      continue;
    }

    const replacementName =
      existingTarget ??
      materializeExtraRuleGlyph({
        sourceIndex: lig.by,
        kind: 'ligature',
        featureTag: lig.featureTag,
        ligatureComponentNames: compNames,
      });
    if (!replacementName) continue;
    const key = `${lig.featureTag}|${compNames.join(',')}|${replacementName}`;
    if (seenCustomLigKeys.has(key)) continue;
    seenCustomLigKeys.add(key);
    customLigatures.push({
      id: `imp_lig_${customLigatures.length + 1}`,
      featureTag: lig.featureTag,
      components: compNames,
      replacementGlyphName: replacementName,
      enabled: true,
    });
  }

  // 4) Map chaining contextual rules (`calt`, `cswh`, `ss01`–`ss20`, `cv01`–`cv99`)
  const contextualRules: ContextualShapingRule[] = [];
  const seenCtxRuleKeys = new Set<string>();
  for (const ctx of advancedGsub.contextualRules) {
    if (ctx.backtrack.length > 4 || ctx.lookahead.length > 4) continue;
    const targetName = productionNameBySourceIndex.get(ctx.target);
    if (!targetName) continue;
    const backtrackNames = ctx.backtrack
      .map((gid) => productionNameBySourceIndex.get(gid))
      .filter((n): n is string => Boolean(n));
    const lookaheadNames = ctx.lookahead
      .map((gid) => productionNameBySourceIndex.get(gid))
      .filter((n): n is string => Boolean(n));
    if (
      backtrackNames.length !== ctx.backtrack.length ||
      lookaheadNames.length !== ctx.lookahead.length
    ) {
      continue;
    }
    const baseGlyph = matchedGlyphByName.get(targetName);
    const replacementName =
      productionNameBySourceIndex.get(ctx.replacement) ??
      materializeExtraRuleGlyph({
        sourceIndex: ctx.replacement,
        kind: 'alternate',
        featureTag: ctx.featureTag as ContextualShapingRule['featureTag'],
        baseGlyph,
      });
    if (!replacementName || replacementName === targetName) continue;
    const key = `${ctx.featureTag}|${backtrackNames.join(',')}|${targetName}|${lookaheadNames.join(',')}|${replacementName}`;
    if (seenCtxRuleKeys.has(key)) continue;
    seenCtxRuleKeys.add(key);
    contextualRules.push({
      id: `imp_ctx_${contextualRules.length + 1}`,
      featureTag: ctx.featureTag as ContextualShapingRule['featureTag'],
      backtrack: backtrackNames,
      targetGlyphName: targetName,
      lookahead: lookaheadNames,
      replacementGlyphName: replacementName,
      enabled: true,
    });
  }

  // 5) Extract authentic binary GPOS anchor coordinates (`mark`, `mkmk`, `curs`, + Extension T9)
  const gposGlyphHints = new Map<number, GposGlyphHint>();
  for (const [cp, gid] of unicodeToGlyphIndex.entries()) {
    gposGlyphHints.set(gid, { unicode: cp });
  }
  for (const mg of matchedGlyphs) {
    const prev = gposGlyphHints.get(mg.sourceGlyphIndex);
    gposGlyphHints.set(mg.sourceGlyphIndex, {
      unicode: prev?.unicode ?? (mg.unicode ? parseHexUnicode(mg.unicode) : null),
      productionName: mg.productionName,
    });
  }

  const gposExtraction = extractGposAnchorsFromSfnt(sfntBytes, {
    coordScale,
    baselineSplitY: Math.round(metrics.arabicBodyHeight * 0.3),
    glyphHintsByIndex: gposGlyphHints,
  });
  for (const tag of gposExtraction.summary.detectedFeatures) {
    detectedFeaturesSet.add(tag);
  }
  for (const mg of matchedGlyphs) {
    const importedAnchors = gposExtraction.anchorsByGlyphIndex.get(mg.sourceGlyphIndex);
    if (importedAnchors && importedAnchors.length > 0) {
      mg.importedAnchors = importedAnchors;
    }
  }

  return {
    importedGposSummary: gposExtraction.summary,
    importedShapingRules: {
      hasCursiveAttachment: gposExtraction.summary.hasCursiveAttachment,
      localizationRules,
      compositionRules,
      customLigatures,
      contextualRules,
    },
  };
}
