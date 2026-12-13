import assert from 'node:assert/strict';
import test from 'node:test';
import { getCoveragePresetConfig } from '../arabicInventory';
import { compileLocalFont } from '../localFontCompiler';
import { createFontProject } from '../projectFactory';
import { inspectAndNormalizeSvg } from '../svgImporter';
import {
  buildAdvancedGsubTable,
  GSUB_IGNORE_MARKS_FLAG,
} from './gsubAdvancedWriter';
import { inspectGsubTableBinary } from './gsubFlagPatcher';
import { shapeTextWithLocalHarfBuzz } from '../../services/localHarfBuzzShaper';
import type { FontProject, GlyphDefinition } from '../types';

function addCustomSlot(
  project: FontProject,
  params: {
    id: string;
    productionName: string;
    category: GlyphDefinition['category'];
    form: GlyphDefinition['form'];
    openTypeFeature: GlyphDefinition['openTypeFeature'];
    baseChar?: string;
    baseUnicode?: string | null;
    joiningType?: GlyphDefinition['joiningType'];
    advanceWidth?: number;
  },
): GlyphDefinition {
  const slot: GlyphDefinition = {
    id: params.id,
    arabicName: params.productionName,
    transliteration: params.productionName,
    productionName: params.productionName,
    referenceDisplay: params.productionName,
    unicode: null,
    baseChar: params.baseChar ?? '',
    baseUnicode: params.baseUnicode ?? null,
    category: params.category,
    joiningType: params.joiningType ?? (params.category === 'ligatures' ? 'ligature' : 'dual'),
    form: params.form,
    openTypeFeature: params.openTypeFeature,
    required: false,
    status: 'ready',
    asset: {
      id: `asset_${params.id}`,
      originalFilename: `${params.productionName}.svg`,
      importedAt: new Date().toISOString(),
      rawSvg: '<svg viewBox="0 0 1000 1000"><path d="M 100 120 L 420 120 L 420 680 L 100 680 Z"/></svg>',
      normalizedPathData: ['M 100 120 L 420 120 L 420 680 L 100 680 Z'],
      fillRule: 'nonzero',
      viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
      boundsInFontUnits: { minX: 100, minY: 120, maxX: 420, maxY: 680, width: 320, height: 560 },
      warnings: [],
    },
    metrics: {
      advanceWidth: params.advanceWidth ?? 650,
      leftSideBearing: 50,
      rightSideBearing: 50,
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
  };
  project.glyphs.push(slot);
  return slot;
}

function buildAdvancedGsubProject(): FontProject {
  const project = createFontProject({
    familyName: 'Maharif Advanced GSUB',
    styleName: 'Regular',
    designer: 'Test',
    foundry: 'MAHARIF',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('full_arabic_editorial'),
  });

  const rectSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 100 140 L 380 140 L 380 720 L 100 720 Z"/></svg>';
  const markSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 120 620 L 240 690 L 200 750 L 80 680 Z"/></svg>';

  const fillSlot = (productionName: string, advanceWidth: number, isMark = false) => {
    const slot = project.glyphs.find((g) => g.productionName === productionName);
    assert.ok(slot, `Expected slot "${productionName}"`);
    const svg = isMark ? markSvg : rectSvg;
    const analysis = inspectAndNormalizeSvg(svg, slot, project.metrics);
    assert.equal(analysis.ok, true);
    slot.asset = {
      id: `asset_${productionName}`,
      originalFilename: `${productionName}.svg`,
      importedAt: new Date().toISOString(),
      rawSvg: svg,
      normalizedPathData: analysis.normalizedPathData,
      fillRule: 'nonzero',
      viewBox: analysis.viewBox,
      boundsInFontUnits: analysis.boundsInFontUnits!,
      warnings: [],
    };
    slot.metrics.advanceWidth = advanceWidth;
    slot.status = 'ready';
    return slot;
  };

  for (const name of [
    'alef',
    'alef.fina',
    'beh',
    'beh.init',
    'beh.medi',
    'beh.fina',
    'beh.fina.alt',
    'hah',
    'hah.medi',
    'hah.fina',
    'lam',
    'lam.init',
    'lam.medi',
    'heh',
    'heh.fina',
  ]) {
    fillSlot(name, 520);
  }
  fillSlot('fatha', 0, true);
  fillSlot('shadda', 0, true);

  // Custom alternates for calt and ss01 testing
  addCustomSlot(project, {
    id: 'glyph_custom_beh_init_ctx',
    productionName: 'beh.init.beforeHah',
    category: 'alternates',
    form: 'initial',
    openTypeFeature: 'calt',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });
  addCustomSlot(project, {
    id: 'glyph_custom_hah_medi_ctx2',
    productionName: 'hah.medi.afterBehInit',
    category: 'alternates',
    form: 'medial',
    openTypeFeature: 'calt',
    baseChar: 'ح',
    baseUnicode: 'U+062D',
  });
  addCustomSlot(project, {
    id: 'glyph_custom_beh_ss01',
    productionName: 'beh.init.ss01',
    category: 'alternates',
    form: 'initial',
    openTypeFeature: 'ss01',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });

  // 2-glyph and 3-glyph custom ligatures (longest match must win: lam.init + lam.medi + heh.fina -> allah)
  addCustomSlot(project, {
    id: 'glyph_custom_lam_lam',
    productionName: 'lam_lam',
    category: 'ligatures',
    form: 'ligature',
    openTypeFeature: 'dlig',
    advanceWidth: 720,
  });
  addCustomSlot(project, {
    id: 'glyph_custom_allah',
    productionName: 'allah',
    category: 'ligatures',
    form: 'ligature',
    openTypeFeature: 'dlig',
    advanceWidth: 940,
  });

  project.shapingConfig.enablePositionalForms = true;
  project.shapingConfig.enableContextualAlternates = true;
  project.shapingConfig.enableDiscretionaryLigatures = true;
  project.shapingConfig.enableStylisticAlternates = true;

  project.shapingConfig.customLigatures = [
    {
      id: 'lig_lam_lam',
      featureTag: 'dlig',
      components: ['lam.init', 'lam.medi'],
      replacementGlyphName: 'lam_lam',
      enabled: true,
      label: 'Double Lam',
    },
    {
      id: 'lig_allah',
      featureTag: 'dlig',
      components: ['lam.init', 'lam.medi', 'heh.fina'],
      replacementGlyphName: 'allah',
      enabled: true,
      label: 'Allah',
    },
  ];

  project.shapingConfig.contextualRules = [
    // Lookahead rule: beh.init followed by hah.medi -> beh.init.beforeHah
    {
      id: 'ctx_beh_before_hah',
      featureTag: 'calt',
      backtrack: [],
      targetGlyphName: 'beh.init',
      lookahead: ['hah.medi'],
      replacementGlyphName: 'beh.init.beforeHah',
      enabled: true,
    },
    // Multi-glyph backtrack rule (reversed backtrack coverage test): [beh.init.beforeHah, hah.medi] before beh.fina -> or [alef, beh.init.beforeHah] before hah.medi
    {
      id: 'ctx_hah_after_beh_before_heh',
      featureTag: 'calt',
      backtrack: ['alef', 'beh.init.beforeHah'],
      targetGlyphName: 'hah.medi',
      lookahead: ['heh.fina'],
      replacementGlyphName: 'hah.medi.afterBehInit',
      enabled: true,
    },
  ];

  return project;
}

test('buildAdvancedGsubTable emits LookupType 6 Format 3, LookupType 4 Format 1, LookupType 1 Format 2, and DFLT+arab scripts', () => {
  const bytes = buildAdvancedGsubTable({
    singles: [
      { feature: 'init', sub: 1, by: 2 },
      { feature: 'medi', sub: 1, by: 3 },
    ],
    ligatures: [
      { feature: 'dlig', sub: [4, 5], by: 10 },
      { feature: 'dlig', sub: [4, 5, 6], by: 11 },
    ],
    contextual: [
      {
        feature: 'calt',
        backtrack: [7, 8],
        target: 2,
        lookahead: [3],
        replacement: 12,
      },
    ],
  });

  assert.ok(bytes, 'GSUB binary must be built');
  const inspect = inspectGsubTableBinary(bytes);
  assert.equal(inspect.versionMajor, 1);
  assert.equal(inspect.versionMinor, 0);
  assert.deepEqual(
    inspect.features.map((f) => f.tag),
    ['calt', 'dlig', 'init', 'medi'],
  );

  // Verify ScriptList tags DFLT + arab cleanly
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const scriptListOff = view.getUint16(4, false);
  const scriptCount = view.getUint16(scriptListOff, false);
  assert.equal(scriptCount, 2);
  const scriptTags = [0, 1].map((idx) => {
    const off = scriptListOff + 2 + idx * 6;
    return String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
  });
  assert.deepEqual(scriptTags, ['DFLT', 'arab']);

  // Verify Lookup execution order (init/medi -> calt (Type 6) -> dlig (Type 4) -> helper (Type 1))
  assert.equal(inspect.lookups[0]?.lookupType, 1); // init
  assert.equal(inspect.lookups[1]?.lookupType, 1); // medi
  assert.equal(inspect.lookups[2]?.lookupType, 6); // calt
  assert.equal(inspect.lookups[3]?.lookupType, 4); // dlig
  assert.equal(inspect.lookups[4]?.lookupType, 1); // helper lookup for LookupType 6
  for (const lk of inspect.lookups) {
    assert.equal(lk.lookupFlag & GSUB_IGNORE_MARKS_FLAG, GSUB_IGNORE_MARKS_FLAG);
  }
});

test('HarfBuzz WASM executes calt (LookupType 6), IgnoreMarks over Tashkeel, 3-glyph dlig longest-first, and ss01 toggles', async () => {
  const project = buildAdvancedGsubProject();
  const built = compileLocalFont(project, { format: 'otf' });

  // 1. Contextual alternate `calt` with lookahead (`بحب`) + intervening Fatha/Shadda (`IgnoreMarks`)
  const caltWithMarks = await shapeTextWithLocalHarfBuzz(built.bytes, 'بَّحْب');
  assert.ok(
    caltWithMarks.glyphs.some((g) => g.glyphName === 'beh.init.beforeHah'),
    `Expected calt lookahead to substitute beh.init -> beh.init.beforeHah across Tashkeel marks, got ${caltWithMarks.glyphs.map((g) => g.glyphName).join(', ')}`,
  );

  // Disabling `calt` prevents contextual substitution
  const caltDisabled = await shapeTextWithLocalHarfBuzz(built.bytes, 'بحب', {
    disabledFeatures: ['calt'],
  });
  assert.deepEqual(
    caltDisabled.glyphs.map((g) => g.glyphName),
    ['beh.fina', 'hah.medi', 'beh.init'],
  );

  // 2. Multi-glyph backtrack LookupType 6 rule (`ابحه`) verifying reversed backtrack coverage order
  const multiBacktrack = await shapeTextWithLocalHarfBuzz(built.bytes, 'ابحه');
  assert.ok(
    multiBacktrack.glyphs.some((g) => g.glyphName === 'hah.medi.afterBehInit'),
    `Expected 2-glyph backtrack [alef, beh.init.beforeHah] before hah.medi -> hah.medi.afterBehInit, got ${multiBacktrack.glyphs.map((g) => g.glyphName).join(', ')}`,
  );

  // 3. 3-glyph `dlig` (`للّه`) matches 3-glyph `allah` before 2-glyph `lam_lam`, ignoring Shadda/Fatha marks
  const threeCharLigOff = await shapeTextWithLocalHarfBuzz(built.bytes, 'للَّه');
  assert.equal(
    threeCharLigOff.glyphs.some((g) => g.glyphName === 'allah'),
    false,
    'Discretionary ligature dlig must remain inactive until requested',
  );

  const threeCharLigOn = await shapeTextWithLocalHarfBuzz(built.bytes, 'للَّه', {
    features: ['dlig'],
  });
  assert.ok(
    threeCharLigOn.glyphs.some((g) => g.glyphName === 'allah'),
    `Expected 3-glyph dlig + IgnoreMarks on 'للَّه' to emit 'allah', got ${threeCharLigOn.glyphs.map((g) => g.glyphName).join(', ')}`,
  );

  // 4. Stylistic Set `ss01` substitutes `beh.init` -> `beh.init.ss01` when `ss01` is enabled
  const ss01On = await shapeTextWithLocalHarfBuzz(built.bytes, 'بب', {
    features: ['ss01'],
  });
  assert.deepEqual(
    ss01On.glyphs.map((g) => g.glyphName),
    ['beh.fina', 'beh.init.ss01'],
  );
});
