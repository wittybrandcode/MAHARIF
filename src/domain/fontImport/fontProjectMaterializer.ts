import { buildMissingRecommendedAnchors } from '../anchorEngine';
import { generateArabicGlyphInventory, getCoveragePresetConfig } from '../arabicInventory';
import { createDefaultSnapPreferences } from '../fontUnits';
import { FontProjectSchema } from '../schemas';
import {
  PROJECT_SCHEMA_VERSION,
  type CoverageConfig,
  type FontMetadata,
  type FontProject,
  type GlyphDefinition,
  type GlyphStatus,
  type ValidationIssue,
} from '../types';
import type {
  FontBinaryInspection,
  FontImportProjectOptions,
  MatchedFontGlyph,
} from './fontImportTypes';
import { normalizeOpenTypeVersion } from './fontMappingTables';
import { LATIN_COMPANION_SPECS } from './latinCompanionMerger';

const LATIN_COMPANION_BY_NAME = new Map(
  LATIN_COMPANION_SPECS.map((spec) => [spec.productionName, spec]),
);

export function summarizeFontInspectionCoverageAndCounts(
  matchedGlyphs: MatchedFontGlyph[],
  truetypeWindingNormalized: number,
): {
  detectedCoverage: CoverageConfig;
  counts: FontBinaryInspection['counts'];
} {
  const hasHamza = matchedGlyphs.some((g) => g.category === 'hamza_forms');
  const hasDiacritics = matchedGlyphs.some((g) => g.category === 'diacritics');
  const hasNumerals = matchedGlyphs.some((g) => g.category === 'numerals');
  const hasPunctuation = matchedGlyphs.some((g) => g.category === 'punctuation');
  const hasLigatures = matchedGlyphs.some((g) => g.category === 'ligatures');
  const hasAlternates = matchedGlyphs.some(
    (g) => g.category === 'alternates' && g.unicode === null,
  );

  let preset: CoverageConfig['preset'] = 'custom';
  if (hasHamza && hasDiacritics && hasNumerals && hasPunctuation && hasLigatures && hasAlternates) {
    preset = 'full_arabic_editorial';
  } else if (hasHamza && hasDiacritics && hasNumerals && hasPunctuation && hasLigatures && !hasAlternates) {
    preset = 'arabic_extended';
  } else if (hasHamza && !hasDiacritics && !hasNumerals && hasPunctuation && hasLigatures && !hasAlternates) {
    preset = 'standard_arabic';
  }

  const detectedCoverage: CoverageConfig = {
    preset,
    arabicLetters: true,
    hamzaForms: hasHamza,
    diacritics: hasDiacritics,
    numerals: hasNumerals,
    punctuation: hasPunctuation,
    ligatures: hasLigatures,
    alternates: hasAlternates,
  };

  const counts: FontBinaryInspection['counts'] = {
    totalMatched: matchedGlyphs.length,
    nominal: matchedGlyphs.filter(
      (g) => g.unicode !== null && (g.category === 'arabic_letters' || g.category === 'hamza_forms'),
    ).length,
    positional: matchedGlyphs.filter(
      (g) =>
        (g.category === 'arabic_letters' || g.category === 'hamza_forms') &&
        (g.form === 'initial' || g.form === 'medial' || g.form === 'final'),
    ).length,
    ligatures: matchedGlyphs.filter((g) => g.category === 'ligatures').length,
    diacritics: matchedGlyphs.filter((g) => g.category === 'diacritics').length,
    numerals: matchedGlyphs.filter((g) => g.category === 'numerals').length,
    punctuation: matchedGlyphs.filter((g) => g.category === 'punctuation').length,
    alternates: matchedGlyphs.filter(
      (g) => g.category === 'alternates' && g.unicode === null,
    ).length,
    withOutlines: matchedGlyphs.filter((g) => g.normalizedPathData.length > 0).length,
    withWarnings: matchedGlyphs.filter((g) => g.warnings.length > 0).length,
    truetypeWindingNormalized,
  };

  return { detectedCoverage, counts };
}

function generateProjectId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `proj_${crypto.randomUUID()}`;
  }
  return `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Materializes a schema-validated, editable `FontProject` from a successful
 * `FontBinaryInspection`.
 */
export function buildProjectFromFontInspection(
  inspection: FontBinaryInspection,
  options: FontImportProjectOptions = {},
): FontProject {
  if (!inspection.ok) {
    throw new Error(inspection.errors[0] || 'Cannot build project from a failed font inspection.');
  }

  const now = new Date().toISOString();
  const markCleanAsReady = options.markCleanAsReady ?? true;
  const autoGenerateAnchors = options.autoGenerateAnchors ?? true;
  const importKerningPairs = options.importKerningPairs ?? true;
  const coverageMode = options.coverageMode ?? 'arabic_extended';

  const coverage: CoverageConfig =
    coverageMode === 'detected'
      ? inspection.detectedCoverage
      : getCoveragePresetConfig(coverageMode);

  const inventory = generateArabicGlyphInventory(coverage, inspection.metrics, now);
  const matchedByName = new Map(
    inspection.matchedGlyphs.map((item) => [item.productionName, item]),
  );

  const upm = inspection.metrics.unitsPerEm;
  const glyphs: GlyphDefinition[] = inventory.map((slot) => {
    const imported = matchedByName.get(slot.productionName);
    if (!imported) return slot;

    const hasGeometryOrSpace = imported.normalizedPathData.length > 0 || imported.isSpace;
    const status: GlyphStatus = !hasGeometryOrSpace
      ? 'empty'
      : imported.warnings.length > 0
        ? 'needs_review'
        : markCleanAsReady
          ? 'ready'
          : 'imported';

    const viewBoxWidth = Math.max(100, imported.advanceWidth, Math.round(imported.boundsInFontUnits.maxX));
    const rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBoxWidth} ${upm}">${imported.normalizedPathData
      .map((d) => `<path d="${d}" fill-rule="nonzero" />`)
      .join('')}</svg>`;

    const validationIssues: ValidationIssue[] = imported.warnings.map((msg, idx) => ({
      id: `font_warn_${slot.id}_${idx}`,
      severity: 'warning',
      category: 'outline',
      code: 'FONT_BINARY_IMPORT_WARNING',
      message: msg,
      remediation: 'Inspect the imported outline in Glyph Workspace and verify contour closure/winding.',
      glyphId: slot.id,
      productionName: slot.productionName,
    }));

    const populatedSlot: GlyphDefinition = {
      ...slot,
      status,
      asset: hasGeometryOrSpace
        ? {
            id: `asset_${Date.now().toString(36)}_${imported.sourceGlyphIndex}_${Math.random()
              .toString(36)
              .slice(2, 6)}`,
            originalFilename: `${inspection.filename}#${imported.sourceGlyphName}`,
            importedAt: now,
            rawSvg,
            normalizedPathData: imported.normalizedPathData,
            fillRule: 'nonzero',
            viewBox: {
              x: 0,
              y: 0,
              width: viewBoxWidth,
              height: upm,
            },
            boundsInFontUnits: imported.boundsInFontUnits,
            warnings: imported.warnings,
          }
        : null,
      metrics: {
        ...slot.metrics,
        advanceWidth: imported.advanceWidth,
        leftSideBearing: imported.leftSideBearing,
        rightSideBearing: imported.rightSideBearing,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
      },
      validationIssues,
      notes: `Imported from ${inspection.filename} (${imported.sourceGlyphName}, ${imported.matchMethod}).`,
      updatedAt: now,
    };

    if (autoGenerateAnchors && populatedSlot.asset) {
      populatedSlot.anchors = buildMissingRecommendedAnchors(populatedSlot, inspection.metrics);
    }

    return populatedSlot;
  });

  // Preserve merged Latin companion glyphs (A-Z, a-z, 0-9, ASCII punctuation) on round-trip
  const existingProductionNames = new Set(glyphs.map((g) => g.productionName));
  for (const imported of inspection.matchedGlyphs) {
    if (existingProductionNames.has(imported.productionName)) continue;
    const latinSpec = LATIN_COMPANION_BY_NAME.get(imported.productionName);
    if (!latinSpec || imported.normalizedPathData.length === 0) continue;

    const status: GlyphStatus =
      imported.warnings.length > 0
        ? 'needs_review'
        : markCleanAsReady
          ? 'ready'
          : 'imported';
    const viewBoxWidth = Math.max(
      100,
      imported.advanceWidth,
      Math.round(imported.boundsInFontUnits.maxX),
    );
    const rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBoxWidth} ${upm}">${imported.normalizedPathData
      .map((d) => `<path d="${d}" fill-rule="nonzero" />`)
      .join('')}</svg>`;

    const glyphId = `glyph_latin_${latinSpec.productionName}_${latinSpec.codePoint.toString(16)}`;
    const validationIssues: ValidationIssue[] = imported.warnings.map((msg, idx) => ({
      id: `font_warn_${glyphId}_${idx}`,
      severity: 'warning',
      category: 'outline',
      code: 'FONT_BINARY_IMPORT_WARNING',
      message: msg,
      remediation: 'Inspect the imported outline in Glyph Workspace and verify contour closure/winding.',
      glyphId,
      productionName: latinSpec.productionName,
    }));

    glyphs.push({
      id: glyphId,
      productionName: latinSpec.productionName,
      category: latinSpec.category,
      baseChar: latinSpec.char,
      referenceDisplay: latinSpec.char,
      unicode: latinSpec.unicode,
      baseUnicode: latinSpec.unicode,
      arabicName: latinSpec.arabicName,
      transliteration: latinSpec.transliteration,
      joiningType: 'non_joining',
      form: 'isolated',
      openTypeFeature: null,
      required: false,
      status,
      asset: {
        id: `asset_${Date.now().toString(36)}_${imported.sourceGlyphIndex}_${Math.random()
          .toString(36)
          .slice(2, 6)}`,
        originalFilename: `${inspection.filename}#${imported.sourceGlyphName}`,
        importedAt: now,
        rawSvg,
        normalizedPathData: imported.normalizedPathData,
        fillRule: 'nonzero',
        viewBox: {
          x: 0,
          y: 0,
          width: viewBoxWidth,
          height: upm,
        },
        boundsInFontUnits: imported.boundsInFontUnits,
        warnings: imported.warnings,
      },
      components: [],
      metrics: {
        advanceWidth: imported.advanceWidth,
        leftSideBearing: imported.leftSideBearing,
        rightSideBearing: imported.rightSideBearing,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        lockAspectRatio: true,
      },
      anchors: [],
      guides: [],
      validationIssues,
      notes: `Imported Latin companion from ${inspection.filename} (${imported.sourceGlyphName}, ${imported.matchMethod}).`,
      updatedAt: now,
    });
    existingProductionNames.add(latinSpec.productionName);
  }

  const metadata: FontMetadata = {
    familyName: (options.familyName?.trim() || inspection.metadata.familyName || 'Imported Font').slice(
      0,
      64,
    ),
    styleName: (options.styleName?.trim() || inspection.metadata.styleName || 'Regular').slice(0, 32),
    designer: (options.designer ?? inspection.metadata.designer).trim().slice(0, 80),
    foundry: (options.foundry ?? inspection.metadata.foundry).trim().slice(0, 80),
    version: normalizeOpenTypeVersion(options.version || inspection.metadata.version),
    copyright: inspection.metadata.copyright,
    license: inspection.metadata.license,
    description:
      inspection.metadata.description ||
      `Imported from ${inspection.filename} (${inspection.outlineFormat.toUpperCase()}, ${inspection.rawUnitsPerEm} UPM, ${inspection.counts.totalMatched} mapped Arabic slots).`,
  };

  const hasAlternatesInInventory = coverage.alternates;
  const project: FontProject = {
    id: generateProjectId(),
    schemaVersion: PROJECT_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    archived: false,
    metadata,
    metrics: inspection.metrics,
    coverage,
    glyphs,
    userGuides: [],
    snapPreferences: createDefaultSnapPreferences(inspection.metrics.unitsPerEm),
    shapingConfig: {
      preset:
        coverage.diacritics && coverage.ligatures
          ? 'editorial_arabic'
          : 'standard_arabic',
      enablePositionalForms: true,
      enableMandatoryLamAlef: coverage.ligatures,
      enableMarkToBase: coverage.diacritics,
      enableMarkToMark: coverage.diacritics,
      enableCursiveAttachment: false,
      enableStylisticAlternates: hasAlternatesInInventory,
    },
    kerningPairs: importKerningPairs ? inspection.kerningPairs : [],
    kerningClasses: [],
    buildJobs: [],
  };

  return FontProjectSchema.parse(project);
}
