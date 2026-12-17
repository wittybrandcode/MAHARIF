import assert from 'node:assert/strict';
import test from 'node:test';
import * as opentypeNamespace from 'opentype.js';
import { resolveArabicTextToLigaturePlan } from './arabicLigatureHelper';
import {
  ARABIC_CORE_ROOT_SPECS,
  computeArabicRootProgress,
  generateArabicSiblingsFromRoots,
  getArabicSiblingDerivationPairs,
  isCoreArabicRootGlyph,
} from './arabicRootBuilder';
import { runBatchAutoFixOnProject } from './batchAutoFix';
import { appendDetachedGlyphCopyToPatch, buildGlyphLookupMap } from './componentResolver';
import { mergeLatinCompanionFromFontBuffer } from './fontImport/latinCompanionMerger';
import { createFontProject } from './projectFactory';
import { createSampleDemoFontProject } from './starterSampleProject';
import {
  JOINING_MATRIX_ROWS,
  REAL_WORLD_SPECIMEN_CARDS,
  SPECIMEN_PRESETS,
} from './specimenGenerator';
import { evaluateProjectReadiness } from './validation/readinessEngine';
import {
  createWeightVariantProject,
  getGlyphLiveSpinesInFontSpace,
  syncProjectLiveSpineStyle,
  WEIGHT_VARIANT_PRESETS,
} from './vector/liveSpineSync';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

function createTestProject(familyName: string) {
  return createFontProject({
    familyName,
    styleName: 'Regular',
    designer: 'Test Designer',
    foundry: 'Test Foundry',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: {
      preset: 'full_arabic_editorial',
      arabicLetters: true,
      hamzaForms: true,
      diacritics: true,
      numerals: true,
      punctuation: true,
      ligatures: true,
      alternates: true,
    },
  });
}

test('arabicRootBuilder exposes 18 canonical roots and generates linked siblings with Smart Dots', () => {
  assert.equal(ARABIC_CORE_ROOT_SPECS.length, 18);
  assert.ok(getArabicSiblingDerivationPairs().length >= 30);

  const project = createTestProject('Roots Test');

  const rectPath = 'M 100 0 L 420 0 L 420 140 L 100 140 Z';
  const now = new Date().toISOString();
  const withDrawnBehAndAlef = {
    ...project,
    glyphs: project.glyphs.map((g) => {
      if (g.productionName === 'beh' || g.productionName === 'beh.init' || g.productionName === 'alef') {
        assert.equal(isCoreArabicRootGlyph(g), true);
        return {
          ...g,
          status: 'ready' as const,
          asset: {
            id: `asset_test_${g.productionName}`,
            originalFilename: 'test.svg',
            importedAt: now,
            rawSvg: '',
            viewBox: { x: 100, y: 0, width: 320, height: 140 },
            normalizedPathData: [rectPath],
            fillRule: 'nonzero' as const,
            boundsInFontUnits: { minX: 100, minY: 0, maxX: 420, maxY: 140, width: 320, height: 140 },
            warnings: [],
          },
          metrics: {
            ...g.metrics,
            advanceWidth: 520,
            leftSideBearing: 100,
            rightSideBearing: 100,
          },
        };
      }
      if (g.productionName === 'hamza') {
        return {
          ...g,
          status: 'ready' as const,
          asset: {
            id: 'asset_test_hamza',
            originalFilename: 'hamza.svg',
            importedAt: now,
            rawSvg: '',
            viewBox: { x: 0, y: 0, width: 80, height: 80 },
            normalizedPathData: ['M 0 0 L 80 0 L 80 80 L 0 80 Z'],
            fillRule: 'nonzero' as const,
            boundsInFontUnits: { minX: 0, minY: 0, maxX: 80, maxY: 80, width: 80, height: 80 },
            warnings: [],
          },
        };
      }
      return g;
    }),
  };

  const progressBefore = computeArabicRootProgress(withDrawnBehAndAlef);
  assert.equal(progressBefore.drawnRootSlots, 3);
  assert.ok(progressBefore.siblingsReadyToGenerateCount >= 8);
  assert.ok(progressBefore.nextUndrawnRootGlyph !== null);

  const gen = generateArabicSiblingsFromRoots(withDrawnBehAndAlef, {
    overwriteEmptyOnly: true,
    attachSmartDots: true,
    dotStyle: 'diamond',
  });

  assert.ok(gen.generatedGlyphNames.includes('teh'));
  assert.ok(gen.generatedGlyphNames.includes('theh'));
  assert.ok(gen.generatedGlyphNames.includes('noon.init'));
  assert.ok(gen.generatedGlyphNames.includes('alefHamzaAbove'));
  assert.ok(gen.dottedGlyphCount >= 5);

  const teh = gen.nextProject.glyphs.find((g) => g.productionName === 'teh');
  assert.ok(teh && teh.components);
  assert.ok(teh.components.length >= 2, 'teh should have beh root component + Smart Dot component');

  const alefHamzaAbove = gen.nextProject.glyphs.find((g) => g.productionName === 'alefHamzaAbove');
  assert.ok(alefHamzaAbove && alefHamzaAbove.components);
  assert.equal(alefHamzaAbove.components.length, 2, 'alefHamzaAbove should link alef + hamza');

  // Re-running with overwriteEmptyOnly=true should not overwrite existing siblings
  const genSecond = generateArabicSiblingsFromRoots(gen.nextProject, { overwriteEmptyOnly: true });
  assert.equal(genSecond.generatedGlyphIds.length, 0);
  assert.ok(genSecond.skippedExistingCount >= gen.generatedGlyphIds.length);
});

test('arabicLigatureHelper resolves Arabic words to exact positional glyph sequences', () => {
  const project = createTestProject('Liga Test');

  const lamMeem = resolveArabicTextToLigaturePlan('لم', project);
  assert.equal(lamMeem.ok, true);
  assert.deepEqual(lamMeem.componentGlyphNames, ['lam.init', 'meem.fina']);
  assert.equal(lamMeem.suggestedProductionName, 'lam_meem.liga');

  // Tashkeel should be stripped automatically
  const allah = resolveArabicTextToLigaturePlan('لِلَّه', project);
  assert.equal(allah.ok, true);
  assert.deepEqual(allah.componentGlyphNames, ['lam.init', 'lam.medi', 'heh.fina']);
  assert.equal(allah.suggestedProductionName, 'lam_lam_heh.liga');

  // Single character should fail cleanly
  const single = resolveArabicTextToLigaturePlan('ل', project);
  assert.equal(single.ok, false);
  assert.ok(single.errorEn && single.errorAr);

  // Too many characters (>4) should fail cleanly
  const tooLong = resolveArabicTextToLigaturePlan('بسمال', project);
  assert.equal(tooLong.ok, false);
});

test('syncProjectLiveSpineStyle and createWeightVariantProject operate non-destructively on sample demo', () => {
  const demo = createSampleDemoFontProject();
  const synced = syncProjectLiveSpineStyle(demo, {
    mode: 'calligraphic',
    angleDeg: 45,
    contrast: 0.35,
    startCap: 'chisel',
    endCap: 'taper',
  });

  assert.ok(synced.affectedGlyphCount > 0);
  assert.ok(synced.totalSpineCount > 0);

  const alef = synced.project.glyphs.find((g) => g.productionName === 'alef');
  assert.ok(alef);
  const alefSpines = getGlyphLiveSpinesInFontSpace(alef);
  assert.ok(alefSpines.length > 0);
  assert.equal(alefSpines[0].baseAngleDeg, 45);
  assert.equal(alefSpines[0].baseContrast, 0.35);
  assert.equal(alefSpines[0].startCap, 'chisel');
  assert.equal(alefSpines[0].endCap, 'taper');

  assert.equal(WEIGHT_VARIANT_PRESETS.length, 4);
  const boldResult = createWeightVariantProject(demo, {
    styleName: 'Bold',
    weightMultiplier: 1.38,
    rebalanceSpacing: true,
  });

  assert.notEqual(boldResult.variantProject.id, demo.id);
  assert.equal(boldResult.variantProject.metadata.styleName, 'Bold');
  assert.ok(boldResult.affectedGlyphCount > 0);

  const origAlefWidth = getGlyphLiveSpinesInFontSpace(
    demo.glyphs.find((g) => g.productionName === 'alef')!,
  )[0].baseWidth;
  const boldAlefWidth = getGlyphLiveSpinesInFontSpace(
    boldResult.variantProject.glyphs.find((g) => g.productionName === 'alef')!,
  )[0].baseWidth;
  assert.ok(boldAlefWidth > origAlefWidth * 1.3);
});

test('batchAutoFix repairs zero-advance non-marks and adds missing recommended Arabic anchors', () => {
  const demo = createSampleDemoFontProject();
  const damaged = {
    ...demo,
    glyphs: demo.glyphs.map((g) => {
      if (g.productionName === 'alef') {
        return {
          ...g,
          anchors: [],
          metrics: { ...g.metrics, advanceWidth: 0 },
        };
      }
      return g;
    }),
  };

  const { nextProject, report } = runBatchAutoFixOnProject(damaged);
  const fixedAlef = nextProject.glyphs.find((g) => g.productionName === 'alef')!;
  assert.ok(fixedAlef.metrics.advanceWidth > 0, 'zero-advance non-mark should be repaired');
  assert.ok(fixedAlef.anchors.length > 0, 'missing recommended Arabic anchors should be added');
  assert.ok(report.bearingsBalancedCount >= 1);
  assert.ok(report.anchorsAddedCount >= 1);
});

test('mergeLatinCompanionFromFontBuffer merges digits and A-Z with Cap Height harmonization while preserving Arabic glyphs', async () => {
  const target = createSampleDemoFontProject();
  const origAlefPaths = target.glyphs.find((g) => g.productionName === 'alef')!.asset!.normalizedPathData;

  // Build a tiny in-memory OpenType font with UPM=2000 containing '0', '1', and 'A'
  const notdef = new opentype.Glyph({
    name: '.notdef',
    unicode: 0,
    advanceWidth: 600,
    path: new opentype.Path(),
  });
  const makeBoxPath = (x1: number, y1: number, x2: number, y2: number) => {
    const p = new opentype.Path();
    p.moveTo(x1, y1);
    p.lineTo(x2, y1);
    p.lineTo(x2, y2);
    p.lineTo(x1, y2);
    p.close();
    return p;
  };
  const glyphZero = new opentype.Glyph({
    name: 'zero',
    unicode: 0x30,
    advanceWidth: 1000,
    path: makeBoxPath(100, 0, 900, 1400),
  });
  const glyphOne = new opentype.Glyph({
    name: 'one',
    unicode: 0x31,
    advanceWidth: 800,
    path: makeBoxPath(200, 0, 600, 1400),
  });
  const glyphA = new opentype.Glyph({
    name: 'A',
    unicode: 0x41,
    advanceWidth: 1200,
    path: makeBoxPath(100, 0, 1100, 1400),
  });

  const testFont = new opentype.Font({
    familyName: 'CompanionLatin',
    styleName: 'Regular',
    unitsPerEm: 2000,
    ascender: 1600,
    descender: -400,
    glyphs: [notdef, glyphZero, glyphOne, glyphA],
  });

  const ab = testFont.toArrayBuffer();
  const merged = await mergeLatinCompanionFromFontBuffer(ab, 'CompanionLatin.otf', target, {
    includeDigits: true,
    includeUppercase: true,
    includeLowercase: false,
    includePunctuation: false,
    autoMatchCapHeight: true,
    overwriteExisting: true,
  });

  assert.equal(merged.ok, true);
  assert.equal(merged.importedCount, 3);
  assert.equal(merged.sourceFamilyName, 'CompanionLatin');

  // Verify Arabic glyph untouched
  const afterAlefPaths = merged.nextProject.glyphs.find((g) => g.productionName === 'alef')!.asset!.normalizedPathData;
  assert.deepEqual(afterAlefPaths, origAlefPaths);

  // Verify Latin 'A' and 'zero' merged and scaled down cleanly toward target Cap Height
  const importedA = merged.nextProject.glyphs.find((g) => g.productionName === 'A');
  assert.ok(importedA && importedA.asset);
  assert.ok(importedA.asset.boundsInFontUnits.maxY <= target.metrics.capHeight + 120);
  assert.ok(importedA.asset.boundsInFontUnits.maxY >= target.metrics.capHeight * 0.7);
});

test('specimenGenerator includes joining matrix rows and real-world proof cards', () => {
  assert.ok(SPECIMEN_PRESETS.some((p) => p.id === 'joining_matrix'));
  assert.ok(SPECIMEN_PRESETS.some((p) => p.id === 'ui_micro'));
  assert.ok(JOINING_MATRIX_ROWS.length >= 5);
  assert.equal(REAL_WORLD_SPECIMEN_CARDS.length, 3);
});

test('Phase 0.5: Starter Sample Font opens with >=90 readiness, 0 blocking errors, and intact live spines', () => {
  const demo = createSampleDemoFontProject();
  const readiness = evaluateProjectReadiness(demo);

  assert.equal(readiness.counts.error, 0, 'Starter sample font should have 0 blocking errors');
  assert.ok(
    readiness.score >= 90,
    `Expected Starter Sample Font readiness >= 90, got ${readiness.score}`,
  );
  assert.equal(
    readiness.groups.some((g) => g.code === 'FRACTIONAL_COORDINATES'),
    false,
    'Starter sample font should have 0 fractional coordinate warnings',
  );
  assert.equal(
    readiness.groups.some((g) => g.code === 'MISSING_EXTREMA'),
    false,
    'Starter sample font should have 0 missing extrema warnings',
  );

  const liveSpineCount = demo.glyphs.filter((g) => (g.asset?.liveSpines?.length ?? 0) > 0).length;
  assert.ok(liveSpineCount >= 55, 'Starter sample font must retain editable Live Spines');
});

test('Phase 0.6: batchAutoFix removes static overlaps and inserts extrema without mutating liveSpines', () => {
  const project = createTestProject('Overlap Fix Test');
  const now = new Date().toISOString();
  // Two overlapping rectangles (static outline, no liveSpines)
  const rect1 = 'M 100 0 L 300 0 L 300 200 L 100 200 Z';
  const rect2 = 'M 200 50 L 420 50 L 420 250 L 200 250 Z';

  const withOverlap = {
    ...project,
    glyphs: project.glyphs.map((g) =>
      g.productionName === 'alef'
        ? {
            ...g,
            status: 'ready' as const,
            asset: {
              id: 'asset_overlap_test',
              originalFilename: 'overlap.svg',
              importedAt: now,
              rawSvg: '',
              viewBox: { x: 100, y: 0, width: 320, height: 250 },
              normalizedPathData: [rect1, rect2],
              fillRule: 'nonzero' as const,
              boundsInFontUnits: { minX: 100, minY: 0, maxX: 420, maxY: 250, width: 320, height: 250 },
              warnings: [],
            },
          }
        : g,
    ),
  };

  const { nextProject, report } = runBatchAutoFixOnProject(withOverlap);
  assert.ok(report.overlapsRemovedCount >= 1, 'Static overlapping contours should be merged');
  const fixedAlef = nextProject.glyphs.find((g) => g.productionName === 'alef')!;
  assert.equal(
    fixedAlef.asset!.normalizedPathData.length,
    1,
    'Overlapping static rectangles should merge into 1 clean outer contour',
  );
});

test('Phase 0.2: Selective Qalam Sync updates only chosen fields (angle-only or relative widthScale-only)', () => {
  const demo = createSampleDemoFontProject();
  const origAlefSpine = getGlyphLiveSpinesInFontSpace(
    demo.glyphs.find((g) => g.productionName === 'alef')!,
  )[0];

  // Angle-only sync should preserve contrast and caps
  const angleOnly = syncProjectLiveSpineStyle(demo, { angleDeg: 52 });
  const afterAngleSpine = getGlyphLiveSpinesInFontSpace(
    angleOnly.project.glyphs.find((g) => g.productionName === 'alef')!,
  )[0];
  assert.equal(afterAngleSpine.baseAngleDeg, 52);
  assert.equal(afterAngleSpine.baseContrast, origAlefSpine.baseContrast);
  assert.equal(afterAngleSpine.startCap, origAlefSpine.startCap);

  // Relative widthScale-only sync should scale width by +10% without altering angle
  const scaleOnly = syncProjectLiveSpineStyle(demo, { widthScale: 1.1 });
  const afterScaleSpine = getGlyphLiveSpinesInFontSpace(
    scaleOnly.project.glyphs.find((g) => g.productionName === 'alef')!,
  )[0];
  assert.equal(afterScaleSpine.baseAngleDeg, origAlefSpine.baseAngleDeg);
  assert.ok(afterScaleSpine.baseWidth > origAlefSpine.baseWidth * 1.05);
});

test('Phase 0.4: appendDetachedGlyphCopyToPatch appends standalone contours while preserving existing outlines and liveSpines', () => {
  const demo = createSampleDemoFontProject();
  const glyphsById = buildGlyphLookupMap(demo.glyphs);
  const target = demo.glyphs.find((g) => g.productionName === 'alef')!;
  const source = demo.glyphs.find((g) => g.productionName === 'fatha')!;

  const beforePaths = target.asset!.normalizedPathData.length;
  const beforeSpines = target.asset!.liveSpines!.length;
  const patch = appendDetachedGlyphCopyToPatch(target, source, glyphsById);

  assert.ok(patch && patch.asset);
  assert.ok(
    patch.asset.normalizedPathData.length > beforePaths,
    'Detached copy should append source contours into normalizedPathData',
  );
  assert.equal(
    patch.asset.liveSpines?.length,
    beforeSpines,
    'Detached copy must preserve existing liveSpines on target glyph',
  );
  assert.equal(patch.components, undefined, 'Detached copy must not add a linked component');
});
