import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampleDemoFontProject } from '../starterSampleProject';
import { compileLocalFont } from '../localFontCompiler';
import {
  buildProjectFromFontInspection,
  computeCoverageTemplateAudit,
  inspectFontBinary,
} from '../fontBinaryImporter';
import { shapeArabicTextForPreview } from '../arabicShapingEngine';
import {
  buildAlternateMetadata,
  findAlternatesForBaseGlyph,
  findBaseGlyphForAlternate,
  getActiveDynamicPreviewFeatures,
  getActiveLocalizationLanguages,
  getActiveStylisticSetTags,
  getInventoryCategoryTab,
  getNextUnusedCharacterVariantTag,
  isDeletableCustomGlyphSlot,
  isLatinCompanionGlyph,
  resolveAlternateChoicesForGlyph,
  suggestAlternateProductionName,
} from '../stylisticAlternates';
import { shapeTextWithLocalHarfBuzz } from '../../services/localHarfBuzzShaper';
import type { GlyphDefinition, OpenTypeFeatureTag } from '../types';

function createAlternateGlyphFromBase(
  base: GlyphDefinition,
  productionName: string,
  featureTag: OpenTypeFeatureTag,
  deltaWidth: number,
): GlyphDefinition {
  const now = new Date().toISOString();
  const basePath = base.asset?.normalizedPathData ?? ['M 80 0 L 380 0 L 380 420 L 80 420 Z'];
  const adv = Math.max(250, base.metrics.advanceWidth + deltaWidth);
  return {
    ...base,
    id: `test_alt_${productionName.replace(/[^a-z0-9]+/gi, '_')}`,
    productionName,
    category: 'alternates',
    unicode: null,
    baseUnicode: base.baseUnicode ?? base.unicode ?? null,
    arabicName: `${base.arabicName} (${featureTag})`,
    transliteration: `${base.transliteration} ${featureTag.toUpperCase()}`,
    openTypeFeature: featureTag,
    required: false,
    status: 'ready',
    asset: base.asset
      ? {
          ...base.asset,
          id: `asset_test_${productionName}`,
          importedAt: now,
          normalizedPathData: [...basePath],
          viewBox: { ...base.asset.viewBox },
          boundsInFontUnits: { ...base.asset.boundsInFontUnits },
          warnings: [],
        }
      : null,
    metrics: {
      ...base.metrics,
      advanceWidth: adv,
    },
    updatedAt: now,
  };
}

test('stylisticAlternates helpers resolve naming collisions, linkage, and safe deletion guards', () => {
  const project = createSampleDemoFontProject();
  const behInit = project.glyphs.find((g) => g.productionName === 'beh.init');
  assert.ok(behInit);
  const alef = project.glyphs.find((g) => g.productionName === 'alef');
  assert.ok(alef);

  assert.equal(isDeletableCustomGlyphSlot(alef), false, 'Unicode core glyphs cannot be deleted');
  assert.equal(isDeletableCustomGlyphSlot(behInit), false, 'Arabic positional core glyphs cannot be deleted');

  const existing = new Set(project.glyphs.map((g) => g.productionName));
  const firstAltName = suggestAlternateProductionName(behInit, 'salt', existing);
  assert.equal(firstAltName, 'beh.init.alt');
  existing.add(firstAltName);
  assert.equal(suggestAlternateProductionName(behInit, 'salt', existing), 'beh.init.alt2');

  const firstSs01 = suggestAlternateProductionName(behInit, 'ss01', existing);
  assert.equal(firstSs01, 'beh.init.ss01');
  existing.add(firstSs01);
  assert.equal(suggestAlternateProductionName(behInit, 'ss01', existing), 'beh.init.ss01.2');

  const meta = buildAlternateMetadata(behInit, 'ss02');
  assert.ok(meta.arabicName.includes('SS02'));
  assert.ok(meta.transliteration.includes('SS02'));

  const customAlt = createAlternateGlyphFromBase(behInit, 'beh.init.ss01', 'ss01', 140);
  assert.equal(isDeletableCustomGlyphSlot(customAlt), true, 'Optional stylistic alternate slot is deletable');

  const augmented = { ...project, glyphs: [...project.glyphs, customAlt] };
  assert.equal(findBaseGlyphForAlternate(augmented, customAlt)?.id, behInit.id);
  const linked = findAlternatesForBaseGlyph(augmented, behInit);
  assert.ok(linked.some((g) => g.productionName === 'beh.init.ss01'));

  const latinCompanion: GlyphDefinition = {
    ...alef,
    id: 'glyph_latin_A',
    productionName: 'A',
    category: 'alternates',
    baseChar: 'A',
    referenceDisplay: 'A',
    unicode: 'U+0041',
    baseUnicode: 'U+0041',
    arabicName: 'حرف لاتيني A',
    transliteration: 'Latin A',
    openTypeFeature: null,
  };
  assert.equal(isLatinCompanionGlyph(latinCompanion), true);
  assert.equal(getInventoryCategoryTab(latinCompanion), 'latin_letters');
  assert.equal(isLatinCompanionGlyph(customAlt), false);
  assert.equal(getInventoryCategoryTab(customAlt), 'alternates');
  assert.equal(getInventoryCategoryTab(behInit), 'arabic_letters');
});

test('dynamic salt and ss01-ss05 alternates round-trip through OTF compile -> import -> audit -> materialize -> HarfBuzz shaping without fake empty slots', async () => {
  const source = createSampleDemoFontProject();
  // Remove any starter alternates (including heh.medi.alt) so we control exact source alternates
  const baseGlyphs = source.glyphs.filter((g) => g.category !== 'alternates');

  const alefFina = baseGlyphs.find((g) => g.productionName === 'alef.fina');
  const seenFina = baseGlyphs.find((g) => g.productionName === 'seen.fina');
  const behInit = baseGlyphs.find((g) => g.productionName === 'beh.init');
  const meemFina = baseGlyphs.find((g) => g.productionName === 'meem.fina');
  assert.ok(alefFina && seenFina && behInit && meemFina);

  const dynamicAlts: GlyphDefinition[] = [
    createAlternateGlyphFromBase(alefFina, 'alef.fina.alt', 'salt', 120),
    createAlternateGlyphFromBase(seenFina, 'seen.fina.alt', 'salt', 160),
    createAlternateGlyphFromBase(behInit, 'beh.init.ss01', 'ss01', 180),
    createAlternateGlyphFromBase(meemFina, 'meem.fina.ss02', 'ss02', 200),
  ];

  const preparedSource = {
    ...source,
    coverage: { ...source.coverage, alternates: true },
    shapingConfig: {
      ...source.shapingConfig,
      enableStylisticAlternates: true,
    },
    glyphs: [...baseGlyphs, ...dynamicAlts],
  };

  // 1) Compile source OTF containing dynamic salt + ss01 + ss02 alternates (and NO heh.medi.alt)
  const compiled = compileLocalFont(preparedSource, { format: 'otf' });
  const inspected = inspectFontBinary(compiled.arrayBuffer, 'DynamicAltTest-Regular.otf');
  assert.equal(inspected.ok, true);

  // 2) Verify all 4 dynamic alternates were discovered with exact OpenType features
  const discoveredAlts = inspected.matchedGlyphs.filter(
    (g) => g.category === 'alternates' && g.unicode === null,
  );
  assert.equal(discoveredAlts.length, 4, `Expected 4 dynamic alternates, got ${discoveredAlts.map((g) => g.productionName).join(', ')}`);

  const byName = new Map(discoveredAlts.map((g) => [g.productionName, g]));
  assert.equal(byName.get('alef.fina.alt')?.openTypeFeature, 'salt');
  assert.equal(byName.get('seen.fina.alt')?.openTypeFeature, 'salt');
  assert.equal(byName.get('beh.init.ss01')?.openTypeFeature, 'ss01');
  assert.equal(byName.get('meem.fina.ss02')?.openTypeFeature, 'ss02');
  assert.equal(inspected.counts.alternates, 4);

  // None of the 4 dynamic alternates should leak into skipped/unmapped glyphs
  assert.equal(
    inspected.unmappedSourceGlyphsCount,
    0,
    `Expected 0 unmapped glyphs, got ${inspected.unmappedSourceGlyphsCount}`,
  );

  // 3) Audit must report 0 false-missing optional alternates (e.g. no heh.medi.alt!)
  const audit = computeCoverageTemplateAudit(inspected, 'full_arabic_editorial');
  assert.equal(audit.reasonCounts.no_salt_alternate, 0);
  assert.equal(
    audit.missingSlots.some((s) => s.productionName === 'heh.medi.alt'),
    false,
    'heh.medi.alt must never be flagged as a missing template slot',
  );
  assert.equal(audit.alternatesImportedCount, 4);
  assert.deepEqual(audit.alternateFeatureTags, ['salt', 'ss01', 'ss02']);

  // 4) Materialize into editable FontProject
  const materialized = buildProjectFromFontInspection(inspected, {
    coverageMode: 'full_arabic_editorial',
    markCleanAsReady: true,
    autoGenerateAnchors: true,
    importKerningPairs: false,
  });

  assert.equal(materialized.coverage.alternates, true);
  assert.equal(materialized.shapingConfig.enableStylisticAlternates, true);
  assert.equal(
    materialized.glyphs.some((g) => g.productionName === 'heh.medi.alt'),
    false,
    'Materialized project must NOT contain empty fake heh.medi.alt slot',
  );

  const matAlts = materialized.glyphs.filter((g) => g.category === 'alternates' && g.unicode === null);
  assert.equal(matAlts.length, 4);
  assert.equal(matAlts.find((g) => g.productionName === 'beh.init.ss01')?.openTypeFeature, 'ss01');
  assert.equal(matAlts.find((g) => g.productionName === 'meem.fina.ss02')?.openTypeFeature, 'ss02');

  // 5) Re-compile materialized project to OTF and verify real HarfBuzz WASM shaping for salt & ss01 & ss02!
  const roundTrip = compileLocalFont(materialized, { format: 'otf' });

  // "بم" -> beh.init + meem.fina
  const baseBehMeem = await shapeTextWithLocalHarfBuzz(roundTrip.bytes, 'بم', {
    preferAlternates: false,
  });
  const ss01BehMeem = await shapeTextWithLocalHarfBuzz(roundTrip.bytes, 'بم', {
    preferAlternates: false,
    features: ['+ss01'],
  });
  const ss02BehMeem = await shapeTextWithLocalHarfBuzz(roundTrip.bytes, 'بم', {
    preferAlternates: false,
    features: ['+ss02'],
  });

  assert.deepEqual(
    baseBehMeem.glyphs.map((g) => g.glyphName),
    ['meem.fina', 'beh.init'],
  );
  assert.deepEqual(
    ss01BehMeem.glyphs.map((g) => g.glyphName),
    ['meem.fina', 'beh.init.ss01'],
    'HarfBuzz WASM must substitute beh.init -> beh.init.ss01 when ss01 is enabled',
  );
  assert.deepEqual(
    ss02BehMeem.glyphs.map((g) => g.glyphName),
    ['meem.fina.ss02', 'beh.init'],
    'HarfBuzz WASM must substitute meem.fina -> meem.fina.ss02 when ss02 is enabled',
  );

  // "با" -> beh.init + alef.fina
  const baseBehAlef = await shapeTextWithLocalHarfBuzz(roundTrip.bytes, 'با', {
    preferAlternates: false,
  });
  const saltBehAlef = await shapeTextWithLocalHarfBuzz(roundTrip.bytes, 'با', {
    preferAlternates: true,
  });
  assert.deepEqual(
    baseBehAlef.glyphs.map((g) => g.glyphName),
    ['alef.fina', 'beh.init'],
  );
  assert.deepEqual(
    saltBehAlef.glyphs.map((g) => g.glyphName),
    ['alef.fina.alt', 'beh.init'],
    'HarfBuzz WASM must substitute alef.fina -> alef.fina.alt when salt is enabled',
  );
});

test('importing a font with zero alternates disables coverage.alternates and creates zero empty alternate slots', () => {
  const source = createSampleDemoFontProject();
  const withoutAlts = {
    ...source,
    coverage: { ...source.coverage, alternates: false },
    shapingConfig: { ...source.shapingConfig, enableStylisticAlternates: false },
    glyphs: source.glyphs.filter((g) => g.category !== 'alternates'),
  };

  const compiled = compileLocalFont(withoutAlts, { format: 'otf' });
  const inspected = inspectFontBinary(compiled.arrayBuffer, 'NoAlts-Regular.otf');
  assert.equal(inspected.ok, true);
  assert.equal(inspected.counts.alternates, 0);

  const materialized = buildProjectFromFontInspection(inspected, {
    coverageMode: 'full_arabic_editorial',
    markCleanAsReady: true,
    autoGenerateAnchors: true,
    importKerningPairs: false,
  });

  assert.equal(materialized.coverage.alternates, false);
  assert.equal(materialized.shapingConfig.enableStylisticAlternates, false);
  assert.equal(
    materialized.glyphs.filter((g) => g.category === 'alternates').length,
    0,
  );
});

test('multi-alternate salt + ss06 + ss20 + automatic aalt round-trips with zero dropped alternates and zero duplicates, plus per-token Preview swap', async () => {
  const source = createSampleDemoFontProject();
  const baseGlyphs = source.glyphs.filter((g) => g.category !== 'alternates');
  const behInit = baseGlyphs.find((g) => g.productionName === 'beh.init');
  assert.ok(behInit);

  const multiAlts: GlyphDefinition[] = [
    createAlternateGlyphFromBase(behInit, 'beh.init.alt', 'salt', 120),
    createAlternateGlyphFromBase(behInit, 'beh.init.alt2', 'salt', 240),
    createAlternateGlyphFromBase(behInit, 'beh.init.ss06', 'ss06', 310),
    createAlternateGlyphFromBase(behInit, 'beh.init.ss20', 'ss20', 420),
  ];

  const preparedSource = {
    ...source,
    coverage: { ...source.coverage, alternates: true },
    shapingConfig: {
      ...source.shapingConfig,
      enableStylisticAlternates: true,
      enableAccessAllAlternates: true,
    },
    glyphs: [...baseGlyphs, ...multiAlts],
  };

  // 1) Smart empty-set hiding helper returns ONLY populated sets (ss06, ss20)
  assert.deepEqual(getActiveStylisticSetTags(preparedSource), ['ss06', 'ss20']);

  // 2) resolveAlternateChoicesForGlyph returns base + all 4 alternates whether queried via base or an alternate
  const fromBase = resolveAlternateChoicesForGlyph(preparedSource, behInit);
  assert.equal(fromBase.baseGlyph?.id, behInit.id);
  assert.equal(fromBase.alternates.length, 4);
  const fromAlt = resolveAlternateChoicesForGlyph(preparedSource, multiAlts[2]);
  assert.equal(fromAlt.baseGlyph?.id, behInit.id);
  assert.equal(fromAlt.alternates.length, 4);

  // 3) Per-token Preview swap overrides ONLY the clicked occurrence and updates advanceWidth cleanly
  const previewBase = shapeArabicTextForPreview('بب بب', preparedSource);
  const firstBehIdx = previewBase.tokens.find((t) => t.glyph?.productionName === 'beh.init')?.tokenIndex;
  const secondBehIdx = previewBase.tokens.filter((t) => t.glyph?.productionName === 'beh.init')[1]?.tokenIndex;
  assert.ok(firstBehIdx !== undefined && secondBehIdx !== undefined);

  const previewSwapped = shapeArabicTextForPreview('بب بب', preparedSource, {
    tokenAlternateOverrides: { [firstBehIdx]: 'beh.init.ss20' },
  });
  const firstAfter = previewSwapped.tokens.find((t) => t.tokenIndex === firstBehIdx);
  const secondAfter = previewSwapped.tokens.find((t) => t.tokenIndex === secondBehIdx);
  assert.equal(firstAfter?.glyph?.productionName, 'beh.init.ss20');
  assert.equal(firstAfter?.baseGlyph?.productionName, 'beh.init');
  assert.equal(firstAfter?.isAlternateSwapped, true);
  assert.equal(firstAfter?.hasExplicitOverride, true);
  assert.equal(firstAfter?.advanceWidth, behInit.metrics.advanceWidth + 420);
  assert.equal(secondAfter?.glyph?.productionName, 'beh.init');
  assert.equal(secondAfter?.isAlternateSwapped, false);

  // 4) Compile OTF (emits LookupType 3 for salt and aalt, plus ss06 and ss20) -> re-import -> ZERO loss, ZERO duplicates
  const compiled = compileLocalFont(preparedSource, { format: 'otf' });
  const inspected = inspectFontBinary(compiled.arrayBuffer, 'MultiAltRoundTrip-Regular.otf');
  assert.equal(inspected.ok, true);
  assert.ok(inspected.detectedFeatures.includes('aalt'));
  assert.ok(inspected.detectedFeatures.includes('salt'));
  assert.ok(inspected.detectedFeatures.includes('ss06'));
  assert.ok(inspected.detectedFeatures.includes('ss20'));

  const discoveredAlts = inspected.matchedGlyphs.filter(
    (g) => g.category === 'alternates' && g.unicode === null,
  );
  assert.equal(
    discoveredAlts.length,
    4,
    `Expected all 4 alternates recovered with zero duplicates from aalt, got ${discoveredAlts.map((g) => g.productionName).join(', ')}`,
  );
  const names = new Set(discoveredAlts.map((g) => g.productionName));
  assert.ok(names.has('beh.init.alt'));
  assert.ok(names.has('beh.init.alt2'));
  assert.ok(names.has('beh.init.ss06'));
  assert.ok(names.has('beh.init.ss20'));
  assert.equal(inspected.unmappedSourceGlyphsCount, 0);
});

test('importing an external aalt-only font automatically discovers all LookupType 3 alternates under salt', () => {
  const source = createSampleDemoFontProject();
  const baseGlyphs = source.glyphs.filter((g) => g.category !== 'alternates');
  const behInit = baseGlyphs.find((g) => g.productionName === 'beh.init');
  assert.ok(behInit);

  // Create 3 contextual-only alternates so ONLY `aalt` (and `calt`, not `salt`/`ssXX`) exposes them in GSUB
  const altA = createAlternateGlyphFromBase(behInit, 'beh.init.ctxA', 'calt', 100);
  const altB = createAlternateGlyphFromBase(behInit, 'beh.init.ctxB', 'calt', 180);
  const altC = createAlternateGlyphFromBase(behInit, 'beh.init.ctxC', 'calt', 260);
  const preparedSource = {
    ...source,
    coverage: { ...source.coverage, alternates: true },
    shapingConfig: {
      ...source.shapingConfig,
      enableStylisticAlternates: false,
      enableAccessAllAlternates: true,
      enableContextualAlternates: true,
      contextualRules: [
        {
          id: 'ctx_a',
          featureTag: 'calt' as const,
          backtrack: [],
          targetGlyphName: 'beh.init',
          lookahead: ['beh.fina'],
          replacementGlyphName: 'beh.init.ctxA',
          enabled: true,
        },
        {
          id: 'ctx_b',
          featureTag: 'calt' as const,
          backtrack: [],
          targetGlyphName: 'beh.init',
          lookahead: ['alef.fina'],
          replacementGlyphName: 'beh.init.ctxB',
          enabled: true,
        },
        {
          id: 'ctx_c',
          featureTag: 'calt' as const,
          backtrack: [],
          targetGlyphName: 'beh.init',
          lookahead: ['meem.fina'],
          replacementGlyphName: 'beh.init.ctxC',
          enabled: true,
        },
      ],
    },
    glyphs: [...baseGlyphs, altA, altB, altC],
  };

  const compiled = compileLocalFont(preparedSource, { format: 'otf' });
  // Neutralize the `calt` feature tag in the fixture's GSUB table so this binary genuinely
  // represents an external `aalt`-only font (since real `calt` rules are now imported losslessly).
  const sfntCopy = new Uint8Array(compiled.arrayBuffer.slice(0));
  for (let i = 0; i + 4 <= sfntCopy.length; i += 1) {
    if (
      sfntCopy[i] === 0x63 && // 'c'
      sfntCopy[i + 1] === 0x61 && // 'a'
      sfntCopy[i + 2] === 0x6c && // 'l'
      sfntCopy[i + 3] === 0x74 // 't'
    ) {
      sfntCopy[i] = 0x78; // 'x' -> 'xalt'
    }
  }
  const inspected = inspectFontBinary(sfntCopy.buffer, 'AaltOnlyFont-Regular.otf');
  assert.equal(inspected.ok, true);
  assert.ok(inspected.detectedFeatures.includes('aalt'));

  const importedAlts = inspected.matchedGlyphs.filter(
    (g) => g.category === 'alternates' && g.unicode === null,
  );
  assert.equal(
    importedAlts.length,
    3,
    `Expected all 3 aalt-only alternates to import automatically, got ${importedAlts.map((g) => g.productionName).join(', ')}`,
  );
  assert.deepEqual(
    importedAlts.map((g) => g.productionName),
    ['beh.init.alt', 'beh.init.alt2', 'beh.init.alt3'],
  );
  assert.ok(importedAlts.every((g) => g.openTypeFeature === 'salt'));
});

test('100% Arabic OpenType features (swsh, jalt, titl, ornm, rand, cv01, cv99) round-trip through compile -> import with zero loss and smart auto-hiding', () => {
  const source = createSampleDemoFontProject();
  const baseGlyphs = source.glyphs.filter((g) => g.category !== 'alternates');
  const behInit = baseGlyphs.find((g) => g.productionName === 'beh.init');
  assert.ok(behInit);

  // Empty project suggests cv01 first and reports no dynamic preview buttons
  const emptyProject = { ...source, glyphs: baseGlyphs };
  assert.equal(getNextUnusedCharacterVariantTag(emptyProject), 'cv01');
  assert.deepEqual(getActiveDynamicPreviewFeatures(emptyProject), []);

  const fullAlts: GlyphDefinition[] = [
    createAlternateGlyphFromBase(behInit, 'beh.init.swsh', 'swsh', 100),
    createAlternateGlyphFromBase(behInit, 'beh.init.jalt', 'jalt', 180),
    createAlternateGlyphFromBase(behInit, 'beh.init.titl', 'titl', 220),
    createAlternateGlyphFromBase(behInit, 'beh.init.ornm', 'ornm', 260),
    createAlternateGlyphFromBase(behInit, 'beh.init.rand', 'rand', 300),
    createAlternateGlyphFromBase(behInit, 'beh.init.rand2', 'rand', 340),
    createAlternateGlyphFromBase(behInit, 'beh.init.cv01', 'cv01', 380),
    createAlternateGlyphFromBase(behInit, 'beh.init.cv99', 'cv99', 420),
  ];

  const preparedSource = {
    ...source,
    coverage: { ...source.coverage, alternates: true },
    shapingConfig: {
      ...source.shapingConfig,
      enableStylisticAlternates: true,
      enableAccessAllAlternates: true,
    },
    glyphs: [...baseGlyphs, ...fullAlts],
  };

  // Next unused cv tag skips cv01 and suggests cv02
  assert.equal(getNextUnusedCharacterVariantTag(preparedSource), 'cv02');

  // Smart auto-hiding surfaces ONLY populated features (no empty cswh/clig/ss01..ss20/cv02..cv98)
  assert.deepEqual(getActiveDynamicPreviewFeatures(preparedSource), [
    'swsh',
    'jalt',
    'titl',
    'ornm',
    'rand',
    'cv01',
    'cv99',
  ]);

  // Compile -> binary import -> zero loss & zero duplicates across all 8 alternates
  const compiled = compileLocalFont(preparedSource, { format: 'otf' });
  const inspected = inspectFontBinary(compiled.arrayBuffer, 'FullArabicOT-Regular.otf');
  assert.equal(inspected.ok, true);
  for (const tag of ['swsh', 'jalt', 'titl', 'ornm', 'rand', 'cv01', 'cv99', 'aalt']) {
    assert.ok(
      inspected.detectedFeatures.includes(tag),
      `Expected compiled/imported font to detect feature "${tag}"`,
    );
  }

  const importedAlts = inspected.matchedGlyphs.filter(
    (g) => g.category === 'alternates' && g.unicode === null,
  );
  assert.equal(
    importedAlts.length,
    8,
    `Expected all 8 alternates recovered with zero duplicates, got ${importedAlts.map((g) => g.productionName).join(', ')}`,
  );
  assert.equal(inspected.unmappedSourceGlyphsCount, 0);
});

test('preview shaping pipeline executes locl, ccmp (decompose & compose), clig, cswh, swsh, cv01, and deterministic alternating rand', () => {
  const source = createSampleDemoFontProject();
  const baseGlyphs = source.glyphs.filter((g) => g.category !== 'alternates');
  const beh = baseGlyphs.find((g) => g.productionName === 'beh');
  const behInit = baseGlyphs.find((g) => g.productionName === 'beh.init');
  const hahFina = baseGlyphs.find((g) => g.productionName === 'hah.fina');
  assert.ok(beh && behInit && hahFina);

  const behLoclFar = createAlternateGlyphFromBase(beh, 'beh.locl_far', 'locl', 90);
  const behSwsh = createAlternateGlyphFromBase(behInit, 'beh.init.swsh', 'swsh', 110);
  const behCswh = createAlternateGlyphFromBase(behInit, 'beh.init.cswh', 'cswh', 130);
  const behRand1 = createAlternateGlyphFromBase(behInit, 'beh.init.rand', 'rand', 150);
  const behRand2 = createAlternateGlyphFromBase(behInit, 'beh.init.rand2', 'rand', 190);
  const behCv01 = createAlternateGlyphFromBase(behInit, 'beh.init.cv01', 'cv01', 210);
  const behFathaCcmp: GlyphDefinition = {
    ...createAlternateGlyphFromBase(beh, 'beh_fatha.ccmp', 'ccmp', 75),
    category: 'ligatures',
    form: 'isolated',
  };
  const behHahClig: GlyphDefinition = {
    ...createAlternateGlyphFromBase(behInit, 'beh_hah.clig', 'clig', 260),
    category: 'ligatures',
    form: 'ligature',
  };

  const project = {
    ...source,
    shapingConfig: {
      ...source.shapingConfig,
      enableLocalization: true,
      enableGlyphComposition: true,
      enableStylisticAlternates: true,
      enableContextualAlternates: true,
      localizationRules: [
        {
          id: 'locl_far_beh',
          languageTag: 'FAR ' as const,
          targetGlyphName: 'beh',
          replacementGlyphName: 'beh.locl_far',
          enabled: true,
        },
      ],
      compositionRules: [
        {
          id: 'ccmp_comp_beh_fatha',
          mode: 'compose' as const,
          inputGlyphNames: ['beh', 'fatha'],
          outputGlyphNames: ['beh_fatha.ccmp'],
          enabled: true,
        },
        {
          id: 'ccmp_decomp_hah',
          mode: 'decompose' as const,
          inputGlyphNames: ['hah'],
          outputGlyphNames: ['alef', 'fatha'],
          enabled: true,
        },
      ],
      contextualRules: [
        {
          id: 'cswh_rule',
          featureTag: 'cswh' as const,
          backtrack: [],
          targetGlyphName: 'beh.init',
          lookahead: ['beh.fina'],
          replacementGlyphName: 'beh.init.cswh',
          enabled: true,
        },
      ],
      customLigatures: [
        {
          id: 'clig_rule',
          featureTag: 'clig' as const,
          components: ['beh.init', 'hah.fina'],
          replacementGlyphName: 'beh_hah.clig',
          enabled: true,
        },
      ],
    },
    glyphs: [
      ...baseGlyphs,
      behLoclFar,
      behSwsh,
      behCswh,
      behRand1,
      behRand2,
      behCv01,
      behFathaCcmp,
      behHahClig,
    ],
  };

  // Active localization languages includes only languages with active rules (FAR )
  assert.deepEqual(getActiveLocalizationLanguages(project), ['FAR ']);

  // locl preview: dflt keeps beh, FAR swaps to beh.locl_far
  const loclDflt = shapeArabicTextForPreview('ب', project, { languageTag: 'dflt' });
  const loclFar = shapeArabicTextForPreview('ب', project, { languageTag: 'FAR ' });
  assert.equal(loclDflt.tokens[0]?.glyph?.productionName, 'beh');
  assert.equal(loclFar.tokens[0]?.glyph?.productionName, 'beh.locl_far');

  // ccmp compose preview (base + combining mark -> beh_fatha.ccmp with mark absorbed)
  const ccmpCompose = shapeArabicTextForPreview('بَ', project);
  assert.equal(ccmpCompose.tokens[0]?.glyph?.productionName, 'beh_fatha.ccmp');
  assert.equal(ccmpCompose.tokens[0]?.attachedMarks.length, 0);

  // ccmp decompose preview (hah -> alef + attached fatha mark)
  const ccmpDecomp = shapeArabicTextForPreview('ح', project);
  assert.equal(ccmpDecomp.tokens.length, 1);
  assert.equal(ccmpDecomp.tokens[0]?.glyph?.productionName, 'alef');
  assert.equal(ccmpDecomp.tokens[0]?.attachedMarks[0]?.glyph?.productionName, 'fatha');

  // clig preview ('بح' -> beh_hah.clig)
  const cligPreview = shapeArabicTextForPreview('بح', project, { activeFeatures: ['clig'] });
  assert.equal(cligPreview.tokens[0]?.glyph?.productionName, 'beh_hah.clig');

  // cswh, swsh, cv01 preview toggles
  assert.equal(
    shapeArabicTextForPreview('بب', project, { activeFeatures: ['cswh'] }).tokens[0]?.glyph?.productionName,
    'beh.init.cswh',
  );
  assert.equal(
    shapeArabicTextForPreview('بب', project, { activeFeatures: ['swsh'] }).tokens[0]?.glyph?.productionName,
    'beh.init.swsh',
  );
  assert.equal(
    shapeArabicTextForPreview('بب', project, { activeFeatures: ['cv01'] }).tokens[0]?.glyph?.productionName,
    'beh.init.cv01',
  );

  // Deterministic alternating rand cycles across 3 occurrences: base -> rand1 -> rand2 (or rand1 -> rand2 -> base)
  const randPreview = shapeArabicTextForPreview('بب بب بب', project, { activeFeatures: ['rand'] });
  const initNames = randPreview.tokens
    .filter((t) => t.baseGlyph?.productionName === 'beh.init' || t.glyph?.productionName === 'beh.init')
    .map((t) => t.glyph?.productionName);
  assert.equal(initNames.length, 3);
  assert.equal(
    new Set(initNames).size,
    3,
    `Expected deterministic rand cycling across 3 distinct forms, got ${initNames.join(', ')}`,
  );
});

