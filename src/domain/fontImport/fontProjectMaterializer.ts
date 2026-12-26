import { buildMissingRecommendedAnchors } from '../anchorEngine';
import { generateArabicGlyphInventory, getCoveragePresetConfig } from '../arabicInventory';
import { createDefaultSnapPreferences } from '../fontUnits';
import { FontProjectSchema } from '../schemas';
import {
  PROJECT_SCHEMA_VERSION,
  type Anchor,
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
import type { ImportedGlyphAnchor } from './gposAnchorExtractor';
import { normalizeOpenTypeVersion } from './fontMappingTables';
import { LATIN_COMPANION_SPECS } from './latinCompanionMerger';

function materializeImportedAnchors(
  glyphKey: string,
  importedAnchors: ImportedGlyphAnchor[] | undefined,
): Anchor[] {
  if (!importedAnchors || importedAnchors.length === 0) return [];
  const seenKeys = new Set<string>();
  const out: Anchor[] = [];
  for (let i = 0; i < importedAnchors.length; i += 1) {
    const a = importedAnchors[i];
    const dedupeKey = `${a.anchorClass}:${a.ligatureComponent ?? 0}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);
    out.push({
      id: `anc_imp_${glyphKey}_${a.anchorClass}_${a.ligatureComponent ?? 0}_${i}`,
      name: a.name,
      anchorClass: a.anchorClass,
      x: Math.round(a.x),
      y: Math.round(a.y),
      ...(a.ligatureComponent !== undefined ? { ligatureComponent: a.ligatureComponent } : {}),
    });
  }
  return out;
}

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

  const latinMatched = matchedGlyphs.filter((g) => LATIN_COMPANION_BY_NAME.has(g.productionName)).length;
  const arabicMatched = Math.max(0, matchedGlyphs.length - latinMatched);

  const counts: FontBinaryInspection['counts'] = {
    totalMatched: matchedGlyphs.length,
    arabicMatched,
    latinMatched,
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

  const inventory = generateArabicGlyphInventory(
    { ...coverage, alternates: false },
    inspection.metrics,
    now,
  );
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

    const authenticAnchors = materializeImportedAnchors(
      slot.id,
      imported.importedAnchors,
    );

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
      anchors: authenticAnchors,
      validationIssues,
      notes: `Imported from ${inspection.filename} (${imported.sourceGlyphName}, ${imported.matchMethod}).`,
      updatedAt: now,
    };

    if (autoGenerateAnchors && populatedSlot.asset) {
      // Preserves every authentic binary GPOS anchor above and fills ONLY missing anchor classes
      populatedSlot.anchors = buildMissingRecommendedAnchors(populatedSlot, inspection.metrics);
    }

    return populatedSlot;
  });

  // Collect glyph names referenced by imported GSUB shaping rules so those target glyphs
  // are always materialized even when `coverage.alternates` is disabled.
  const importedRules = inspection.importedShapingRules ?? {
    hasCursiveAttachment: false,
    localizationRules: [],
    compositionRules: [],
    customLigatures: [],
    contextualRules: [],
  };
  const ruleReferencedGlyphNames = new Set<string>();
  for (const r of importedRules.localizationRules) {
    ruleReferencedGlyphNames.add(r.targetGlyphName);
    ruleReferencedGlyphNames.add(r.replacementGlyphName);
  }
  for (const r of importedRules.compositionRules) {
    for (const n of r.inputGlyphNames) ruleReferencedGlyphNames.add(n);
    for (const n of r.outputGlyphNames) ruleReferencedGlyphNames.add(n);
  }
  for (const r of importedRules.customLigatures) {
    for (const n of r.components) ruleReferencedGlyphNames.add(n);
    ruleReferencedGlyphNames.add(r.replacementGlyphName);
  }
  for (const r of importedRules.contextualRules) {
    for (const n of r.backtrack) ruleReferencedGlyphNames.add(n);
    ruleReferencedGlyphNames.add(r.targetGlyphName);
    for (const n of r.lookahead) ruleReferencedGlyphNames.add(n);
    ruleReferencedGlyphNames.add(r.replacementGlyphName);
  }

  // Materialize discovered Arabic stylistic alternates (`salt`, `ss01`..`ss20`, `cv01`..`cv99`,
  // `swsh`/`jalt`/`titl`/`ornm`/`rand`, `aalt`) AND any dynamic rule target/custom ligature glyphs.
  const existingProductionNames = new Set(glyphs.map((g) => g.productionName));
  let materializedAlternatesCount = 0;

  const baseByCharAndForm = new Map<string, GlyphDefinition>();
  for (const g of glyphs) {
    if (g.category !== 'alternates') {
      baseByCharAndForm.set(`${g.baseChar}|${g.form}`, g);
    }
  }

  for (const imported of inspection.matchedGlyphs) {
    if (existingProductionNames.has(imported.productionName)) continue;
    const isDynamicLig = Boolean(imported.isDynamicLigature);
    const isDynamicAlt = imported.category === 'alternates' && imported.unicode === null;
    if (!isDynamicLig && !isDynamicAlt) continue;
    if (isDynamicAlt && !coverage.alternates && !ruleReferencedGlyphNames.has(imported.productionName)) {
      continue;
    }
    if (imported.normalizedPathData.length === 0) continue;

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

      const slug = imported.productionName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const glyphId = isDynamicLig
        ? `glyph_lig_${slug}_${imported.sourceGlyphIndex}`
        : `glyph_alt_${slug}_${imported.sourceGlyphIndex}`;
      const baseGlyph = baseByCharAndForm.get(`${imported.baseChar}|${imported.form}`);
      const featureTag = imported.openTypeFeature ?? (isDynamicLig ? 'liga' : 'salt');
      const validationIssues: ValidationIssue[] = imported.warnings.map((msg, idx) => ({
        id: `font_warn_${glyphId}_${idx}`,
        severity: 'warning',
        category: 'outline',
        code: 'FONT_BINARY_IMPORT_WARNING',
        message: msg,
        remediation: 'Inspect the imported outline in Glyph Workspace and verify contour closure/winding.',
        glyphId,
        productionName: imported.productionName,
      }));

      const altSlot: GlyphDefinition = {
        id: glyphId,
        productionName: imported.productionName,
        category: isDynamicLig ? 'ligatures' : 'alternates',
        baseChar: imported.baseChar,
        referenceDisplay: imported.referenceDisplay ?? baseGlyph?.referenceDisplay ?? imported.baseChar,
        unicode: null,
        baseUnicode: imported.baseUnicode ?? baseGlyph?.baseUnicode ?? baseGlyph?.unicode ?? null,
        ligatureComponents: imported.ligatureComponents,
        arabicName:
          imported.arabicName ??
          (isDynamicLig ? `تركيب ${imported.productionName}` : `بديل ${imported.productionName}`),
        transliteration: imported.transliteration ?? imported.productionName,
        joiningType: isDynamicLig ? 'ligature' : baseGlyph?.joiningType ?? 'dual',
        form: isDynamicLig ? 'ligature' : imported.form,
        openTypeFeature: featureTag,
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
        anchors: materializeImportedAnchors(glyphId, imported.importedAnchors),
        guides: [],
        validationIssues,
        notes: `Imported ${featureTag} ${isDynamicLig ? 'ligature' : 'alternate'} from ${inspection.filename} (${imported.sourceGlyphName}, ${imported.matchMethod}).`,
        updatedAt: now,
      };

      if (autoGenerateAnchors && altSlot.asset) {
        altSlot.anchors = buildMissingRecommendedAnchors(altSlot, inspection.metrics);
      }

      glyphs.push(altSlot);
      existingProductionNames.add(imported.productionName);
      if (!isDynamicLig) {
        materializedAlternatesCount += 1;
      }
  }

  // Preserve merged Latin companion glyphs (A-Z, a-z, 0-9, ASCII punctuation) on round-trip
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

  // Filter imported rules so every referenced glyph name exists in the materialized project
  const validLocalizationRules = importedRules.localizationRules.filter(
    (r) =>
      existingProductionNames.has(r.targetGlyphName) &&
      existingProductionNames.has(r.replacementGlyphName),
  );
  const validCompositionRules = importedRules.compositionRules.filter(
    (r) =>
      r.inputGlyphNames.every((n) => existingProductionNames.has(n)) &&
      r.outputGlyphNames.every((n) => existingProductionNames.has(n)),
  );
  const validCustomLigatures = importedRules.customLigatures.filter(
    (r) =>
      r.components.every((n) => existingProductionNames.has(n)) &&
      existingProductionNames.has(r.replacementGlyphName),
  );
  const validContextualRules = importedRules.contextualRules.filter(
    (r) =>
      r.backtrack.every((n) => existingProductionNames.has(n)) &&
      existingProductionNames.has(r.targetGlyphName) &&
      r.lookahead.every((n) => existingProductionNames.has(n)) &&
      existingProductionNames.has(r.replacementGlyphName),
  );

  const hasAlternatesInInventory = materializedAlternatesCount > 0;
  const finalCoverage: CoverageConfig = {
    ...coverage,
    alternates: hasAlternatesInInventory,
  };
  const project: FontProject = {
    id: generateProjectId(),
    schemaVersion: PROJECT_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    archived: false,
    metadata,
    metrics: inspection.metrics,
    coverage: finalCoverage,
    glyphs,
    userGuides: [],
    snapPreferences: createDefaultSnapPreferences(inspection.metrics.unitsPerEm),
    shapingConfig: {
      preset:
        finalCoverage.diacritics && finalCoverage.ligatures
          ? 'editorial_arabic'
          : 'standard_arabic',
      enablePositionalForms: true,
      enableMandatoryLamAlef: finalCoverage.ligatures,
      enableMarkToBase: finalCoverage.diacritics,
      enableMarkToMark: finalCoverage.diacritics,
      enableCursiveAttachment: importedRules.hasCursiveAttachment,
      enableStylisticAlternates: hasAlternatesInInventory,
      enableAccessAllAlternates: true,
      enableContextualAlternates: validContextualRules.length > 0,
      enableDiscretionaryLigatures: validCustomLigatures.some((r) => r.featureTag === 'dlig'),
      enableLocalization: validLocalizationRules.length > 0,
      enableGlyphComposition: validCompositionRules.length > 0,
      customLigatures: validCustomLigatures,
      contextualRules: validContextualRules,
      localizationRules: validLocalizationRules,
      compositionRules: validCompositionRules,
    },
    kerningPairs: importKerningPairs ? inspection.kerningPairs : [],
    kerningClasses: importKerningPairs ? inspection.kerningClasses : [],
    buildJobs: [],
  };

  return FontProjectSchema.parse(project);
}
