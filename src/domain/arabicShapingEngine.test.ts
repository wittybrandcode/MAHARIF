import assert from 'node:assert/strict';
import test from 'node:test';
import { getCoveragePresetConfig } from './arabicInventory';
import {
  buildShapingConfigForPreset,
  computeShapingReadinessSummary,
  insertKashidaIntoArabicText,
  KASHIDA_CHAR,
  shapeArabicTextForPreview,
  stripKashidaFromText,
} from './arabicShapingEngine';
import { createFontProject } from './projectFactory';
import type { GlyphDefinition } from './types';

function makeTestProject() {
  return createFontProject({
    familyName: 'Shaping Specimen',
    styleName: 'Regular',
    designer: 'Test',
    foundry: 'Test',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('full_arabic_editorial'),
  });
}

test('shapeArabicTextForPreview resolves dual, right-joining, and transparent marks accurately', () => {
  const project = makeTestProject();
  // "بسم" -> beh.init, seen.medi, meem.fina
  const bsm = shapeArabicTextForPreview('بِسْم', project);
  assert.equal(bsm.verifiedByHarfBuzz, false);
  assert.equal(bsm.tokens.length, 3);
  assert.equal(bsm.tokens[0].expectedProductionName, 'beh.init');
  assert.equal(bsm.tokens[0].attachedMarks.length, 1);
  assert.equal(bsm.tokens[0].attachedMarks[0].glyph?.productionName, 'kasra');

  // Transparent marks must NOT break joining between beh -> seen -> meem
  assert.equal(bsm.tokens[1].expectedProductionName, 'seen.medi');
  assert.equal(bsm.tokens[1].attachedMarks[0].glyph?.productionName, 'sukun');
  assert.equal(bsm.tokens[2].expectedProductionName, 'meem.fina');

  // Right-joining Alef breaks joining on its left
  const arh = shapeArabicTextForPreview('ارح', project);
  assert.equal(arh.tokens[0].expectedProductionName, 'alef');
  assert.equal(arh.tokens[1].expectedProductionName, 'reh');
  assert.equal(arh.tokens[2].expectedProductionName, 'hah');

  // "الرحمن" -> alef, lam.init, reh.fina, hah.init, meem.medi, noon.fina
  const rahman = shapeArabicTextForPreview('الرحمن', project);
  assert.deepEqual(
    rahman.tokens.map((t) => t.expectedProductionName),
    ['alef', 'lam.init', 'reh.fina', 'hah.init', 'meem.medi', 'noon.fina'],
  );
});

test('shapeArabicTextForPreview forms mandatory isolated and final Lam-Alef ligatures', () => {
  const project = makeTestProject();

  const isolatedLamAlef = shapeArabicTextForPreview('لا', project);
  assert.equal(isolatedLamAlef.tokens.length, 1);
  assert.equal(isolatedLamAlef.tokens[0].kind, 'ligature');
  assert.equal(isolatedLamAlef.tokens[0].expectedProductionName, 'lam_alef');

  // Preceded by dual-joining Beh: "بلا" -> beh.init + lam_alef.fina
  const finalLamAlef = shapeArabicTextForPreview('بلا', project);
  assert.equal(finalLamAlef.tokens.length, 2);
  assert.equal(finalLamAlef.tokens[0].expectedProductionName, 'beh.init');
  assert.equal(finalLamAlef.tokens[1].expectedProductionName, 'lam_alef.fina');

  // Turning off mandatory Lam-Alef falls back to contextual Lam + Alef
  project.shapingConfig.enableMandatoryLamAlef = false;
  const unligated = shapeArabicTextForPreview('لا', project);
  assert.deepEqual(
    unligated.tokens.map((t) => t.expectedProductionName),
    ['lam.init', 'alef.fina'],
  );
});

test('shapeArabicTextForPreview computes mark anchor delta when base and mark anchors exist', () => {
  const project = makeTestProject();
  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  const fatha = project.glyphs.find((g) => g.productionName === 'fatha')!;

  beh.anchors = [{ id: 'a1', name: 'top', anchorClass: 'top', x: 300, y: 640 }];
  fatha.anchors = [{ id: 'a2', name: '_top', anchorClass: 'mark_top', x: 60, y: 610 }];

  const result = shapeArabicTextForPreview('بَ', project);
  assert.equal(result.tokens[0].expectedProductionName, 'beh');
  assert.equal(result.tokens[0].attachedMarks[0].anchored, true);
  assert.equal(result.tokens[0].attachedMarks[0].attachmentPreview?.deltaX, 240);
  assert.equal(result.tokens[0].attachedMarks[0].attachmentPreview?.deltaY, 30);
  assert.equal(result.stats.marksAnchored, 1);
});

test('buildShapingConfigForPreset preserves custom rules and computeShapingReadinessSummary counts slots', () => {
  const project = makeTestProject();
  project.shapingConfig.customLigatures = [
    {
      id: 'lig_1',
      featureTag: 'dlig',
      components: ['lam.init', 'lam.medi', 'heh.fina'],
      replacementGlyphName: 'allah',
      enabled: true,
    },
  ];
  const minimal = buildShapingConfigForPreset(
    'minimal_joining',
    project.coverage,
    project.shapingConfig,
  );
  assert.equal(minimal.enablePositionalForms, true);
  assert.equal(minimal.enableMandatoryLamAlef, false);
  assert.equal(minimal.customLigatures?.length, 1);

  const editorial = buildShapingConfigForPreset(
    'editorial_arabic',
    project.coverage,
    project.shapingConfig,
  );
  assert.equal(editorial.enableMandatoryLamAlef, true);
  assert.equal(editorial.enableMarkToBase, true);
  assert.equal(editorial.enableStylisticAlternates, true);
  assert.equal(editorial.customLigatures?.length, 1);

  const summary = computeShapingReadinessSummary(project);
  assert.ok(summary.requiredPositionalTotal > 80);
  assert.equal(summary.features.length, 6);
  assert.equal(summary.ligatureTotal, 8);
});

test('shapeArabicTextForPreview executes calt, longest-first dlig ligatures, and ss01 in sync with GSUB', () => {
  const project = makeTestProject();

  const makeCustom = (
    id: string,
    productionName: string,
    category: GlyphDefinition['category'],
    form: GlyphDefinition['form'],
    openTypeFeature: GlyphDefinition['openTypeFeature'],
    baseChar = '',
  ): GlyphDefinition => ({
    id,
    arabicName: productionName,
    transliteration: productionName,
    productionName,
    referenceDisplay: productionName,
    unicode: null,
    baseChar,
    baseUnicode: null,
    category,
    joiningType: category === 'ligatures' ? 'ligature' : 'dual',
    form,
    openTypeFeature,
    required: false,
    status: 'ready',
    asset: null,
    metrics: {
      advanceWidth: 640,
      leftSideBearing: 40,
      rightSideBearing: 40,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio: true,
    },
    anchors: [],
    guides: [],
    validationIssues: [],
    notes: '',
    updatedAt: new Date().toISOString(),
  });

  project.glyphs.push(
    makeCustom('g_ctx', 'beh.init.beforeHah', 'alternates', 'initial', 'calt', 'ب'),
    makeCustom('g_ss01', 'beh.init.ss01', 'alternates', 'initial', 'ss01', 'ب'),
    makeCustom('g_lam_lam', 'lam_lam', 'ligatures', 'ligature', 'dlig'),
    makeCustom('g_allah', 'allah', 'ligatures', 'ligature', 'dlig'),
  );

  project.shapingConfig.enableContextualAlternates = true;
  project.shapingConfig.enableDiscretionaryLigatures = true;
  project.shapingConfig.customLigatures = [
    {
      id: 'lig2',
      featureTag: 'dlig',
      components: ['lam.init', 'lam.medi'],
      replacementGlyphName: 'lam_lam',
      enabled: true,
    },
    {
      id: 'lig3',
      featureTag: 'dlig',
      components: ['lam.init', 'lam.medi', 'heh.fina'],
      replacementGlyphName: 'allah',
      enabled: true,
    },
  ];
  project.shapingConfig.contextualRules = [
    {
      id: 'ctx1',
      featureTag: 'calt',
      backtrack: [],
      targetGlyphName: 'beh.init',
      lookahead: ['hah.medi'],
      replacementGlyphName: 'beh.init.beforeHah',
      enabled: true,
    },
  ];

  // 1. calt active by default; marks don't break lookahead
  const caltOn = shapeArabicTextForPreview('بَحْب', project);
  assert.deepEqual(
    caltOn.tokens.map((t) => t.expectedProductionName),
    ['beh.init.beforeHah', 'hah.medi', 'beh.fina'],
  );

  // Turning off calt via activeFeatures disables contextual replacement
  const caltOff = shapeArabicTextForPreview('بحب', project, { activeFeatures: ['liga'] });
  assert.deepEqual(
    caltOff.tokens.map((t) => t.expectedProductionName),
    ['beh.init', 'hah.medi', 'beh.fina'],
  );

  // 2. dlig 3-glyph ligature wins over 2-glyph lam_lam and merges marks
  const dligOn = shapeArabicTextForPreview('لِلَّه', project, { activeFeatures: ['calt', 'dlig'] });
  assert.deepEqual(
    dligOn.tokens.map((t) => t.expectedProductionName),
    ['allah'],
  );
  assert.equal(dligOn.tokens[0].attachedMarks.length, 3);

  // 3. ss01 active applies beh.init.ss01
  const ss01On = shapeArabicTextForPreview('بب', project, { activeFeatures: ['ss01'] });
  assert.deepEqual(
    ss01On.tokens.map((t) => t.expectedProductionName),
    ['beh.init.ss01', 'beh.fina'],
  );
});

test('insertKashidaIntoArabicText inserts U+0640 after dual-joining letters cleanly and preserves Arabic joining', () => {
  const project = makeTestProject();
  const stretched = insertKashidaIntoArabicText('بسم الرحمن', 2, project);
  assert.ok(stretched.includes(KASHIDA_CHAR.repeat(2)));
  assert.equal(stripKashidaFromText(stretched), 'بسم الرحمن');

  // Verify tatweel tokenizes cleanly in shapeArabicTextForPreview without breaking adjacent letters
  const shaped = shapeArabicTextForPreview(insertKashidaIntoArabicText('بسم', 1, project), project);
  assert.ok(shaped.tokens.some((t) => t.expectedProductionName === 'tatweel'));
  assert.equal(shaped.tokens[0].expectedProductionName, 'beh.init');
  assert.equal(shaped.tokens[shaped.tokens.length - 1].expectedProductionName, 'meem.fina');
});
