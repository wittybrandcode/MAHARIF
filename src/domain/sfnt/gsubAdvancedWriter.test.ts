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
import * as opentypeNamespace from 'opentype.js';
import { shapeTextWithLocalHarfBuzz } from '../../services/localHarfBuzzShaper';
import type { FontProject, GlyphDefinition } from '../types';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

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

test('buildAdvancedGsubTable emits LookupType 3 Format 1 (AlternateSubst) for multi-choice salt and automatic aalt, verified in HarfBuzz WASM', async () => {
  // 1. Direct binary table test for LookupType 3 Format 1
  const gsubBytes = buildAdvancedGsubTable({
    singles: [{ feature: 'init', sub: 1, by: 2 }],
    alternates: [
      { feature: 'salt', sub: 2, by: [10, 11] },
      { feature: 'aalt', sub: 2, by: [10, 11, 12, 13] },
    ],
  });
  assert.ok(gsubBytes);
  const inspected = inspectGsubTableBinary(gsubBytes);
  assert.deepEqual(
    inspected.features.map((f) => f.tag),
    ['aalt', 'init', 'salt'],
  );
  assert.equal(inspected.lookups[0]?.lookupType, 1); // init
  assert.equal(inspected.lookups[1]?.lookupType, 3); // salt (AlternateSubst)
  assert.equal(inspected.lookups[2]?.lookupType, 3); // aalt (AlternateSubst)

  // 2. End-to-end font compilation + HarfBuzz WASM indexed selection (`salt=1`, `salt=2`, `aalt=1..4`, `ss06`, `ss20`)
  const project = buildAdvancedGsubProject();
  addCustomSlot(project, {
    id: 'glyph_custom_beh_salt_1',
    productionName: 'beh.init.alt',
    category: 'alternates',
    form: 'initial',
    openTypeFeature: 'salt',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });
  addCustomSlot(project, {
    id: 'glyph_custom_beh_salt_2',
    productionName: 'beh.init.alt2',
    category: 'alternates',
    form: 'initial',
    openTypeFeature: 'salt',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });
  addCustomSlot(project, {
    id: 'glyph_custom_beh_ss06',
    productionName: 'beh.init.ss06',
    category: 'alternates',
    form: 'initial',
    openTypeFeature: 'ss06',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });
  addCustomSlot(project, {
    id: 'glyph_custom_beh_ss20',
    productionName: 'beh.init.ss20',
    category: 'alternates',
    form: 'initial',
    openTypeFeature: 'ss20',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });
  project.shapingConfig.enableAccessAllAlternates = true;

  const built = compileLocalFont(project, { format: 'otf' });

  // Multi-choice `salt=1` and `salt=2`
  const salt1 = await shapeTextWithLocalHarfBuzz(built.bytes, 'بب', { features: ['salt=1'] });
  const salt2 = await shapeTextWithLocalHarfBuzz(built.bytes, 'بب', { features: ['salt=2'] });
  assert.deepEqual(
    salt1.glyphs.map((g) => g.glyphName),
    ['beh.fina.alt', 'beh.init.alt'],
  );
  assert.deepEqual(
    salt2.glyphs.map((g) => g.glyphName),
    ['beh.fina.alt', 'beh.init.alt2'],
  );

  // High stylistic sets `ss06` and `ss20`
  const ss06 = await shapeTextWithLocalHarfBuzz(built.bytes, 'بب', { features: ['ss06'] });
  const ss20 = await shapeTextWithLocalHarfBuzz(built.bytes, 'بب', { features: ['ss20'] });
  assert.deepEqual(ss06.glyphs.map((g) => g.glyphName), ['beh.fina', 'beh.init.ss06']);
  assert.deepEqual(ss20.glyphs.map((g) => g.glyphName), ['beh.fina', 'beh.init.ss20']);

  // Automatic `aalt` aggregates calt + ss01 + salt#1 + salt#2 + ss06 + ss20 (6 distinct choices for beh.init)
  const aaltChoices = new Set<string>();
  for (let idx = 1; idx <= 6; idx += 1) {
    const res = await shapeTextWithLocalHarfBuzz(built.bytes, 'بب', {
      features: [`aalt=${idx}`],
    });
    const initName = res.glyphs[1]?.glyphName;
    if (initName) aaltChoices.add(initName);
  }
  for (const expectedName of [
    'beh.init.beforeHah',
    'beh.init.ss01',
    'beh.init.alt',
    'beh.init.alt2',
    'beh.init.ss06',
    'beh.init.ss20',
  ]) {
    assert.ok(
      aaltChoices.has(expectedName),
      `Expected automatic aalt to include "${expectedName}", got ${Array.from(aaltChoices).join(', ')}`,
    );
  }
});

test('buildAdvancedGsubTable emits LookupType 2 (ccmp decompose), LookupType 4 (ccmp compose with marks), and multi-LangSys locl (ARA vs FAR) verified in HarfBuzz WASM', async () => {
  // 1. Direct binary table check for LookupType 2 Format 1 + multi-LangSys ScriptList
  const gsubBytes = buildAdvancedGsubTable({
    localizedSingles: [
      { languageTag: 'dflt', sub: 5, by: 20 },
      { languageTag: 'FAR ', sub: 5, by: 21 },
      { languageTag: 'URD ', sub: 5, by: 22 },
    ],
    multiples: [{ feature: 'ccmp', sub: 3, by: [4, 6] }],
    ligatures: [{ feature: 'ccmp', sub: [7, 8], by: 9 }],
    singles: [{ feature: 'init', sub: 1, by: 2 }],
  });
  assert.ok(gsubBytes);
  const inspected = inspectGsubTableBinary(gsubBytes);
  const ccmpLookups = inspected.lookups.filter((l) => l.lookupType === 2 || l.lookupType === 4);
  assert.ok(
    ccmpLookups.some((l) => l.lookupType === 2),
    'GSUB must emit LookupType 2 (MultipleSubstFormat1) for ccmp decomposition',
  );
  // ccmp and locl lookups must have lookupFlag === 0 (NOT IgnoreMarks) so marks participate in composition/localization
  for (const lk of inspected.lookups) {
    if (lk.lookupType === 2 || lk.lookupType === 4) {
      assert.equal(lk.lookupFlag, 0, 'ccmp lookups must not set IgnoreMarks flag');
    }
  }

  // Inspect arab ScriptTable LangSysRecord tags (must include FAR  and URD  sorted ASCII)
  const view = new DataView(gsubBytes.buffer, gsubBytes.byteOffset, gsubBytes.byteLength);
  const scriptListOff = view.getUint16(4, false);
  const scriptCount = view.getUint16(scriptListOff, false);
  let arabScriptOff = -1;
  for (let i = 0; i < scriptCount; i += 1) {
    const recOff = scriptListOff + 2 + i * 6;
    const tag = String.fromCharCode(
      gsubBytes[recOff],
      gsubBytes[recOff + 1],
      gsubBytes[recOff + 2],
      gsubBytes[recOff + 3],
    );
    if (tag === 'arab') {
      arabScriptOff = scriptListOff + view.getUint16(recOff + 4, false);
    }
  }
  assert.ok(arabScriptOff > 0, 'Expected arab ScriptTable');
  const langSysCount = view.getUint16(arabScriptOff + 2, false);
  const langTags: string[] = [];
  for (let i = 0; i < langSysCount; i += 1) {
    const off = arabScriptOff + 4 + i * 6;
    langTags.push(
      String.fromCharCode(
        gsubBytes[off],
        gsubBytes[off + 1],
        gsubBytes[off + 2],
        gsubBytes[off + 3],
      ),
    );
  }
  assert.deepEqual(langTags, ['FAR ', 'URD ']);

  // 2. End-to-end font compilation + HarfBuzz WASM for locl (fa vs ar) and ccmp (decompose 1->2 & compose base+mark 2->1)
  const project = buildAdvancedGsubProject();

  // Add localized glyph for beh isolated in FAR (Persian) vs dflt/ARA
  addCustomSlot(project, {
    id: 'glyph_beh_locl_far',
    productionName: 'beh.locl_far',
    category: 'alternates',
    form: 'isolated',
    openTypeFeature: 'locl',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });

  // Add ccmp composed glyph for beh + fatha (base + mark -> single composed glyph)
  addCustomSlot(project, {
    id: 'glyph_beh_fatha_ccmp',
    productionName: 'beh_fatha.ccmp',
    category: 'ligatures',
    form: 'isolated',
    openTypeFeature: 'ccmp',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });

  // Add ccmp decomposition rule: hah -> alef + fatha (1 -> 2, LookupType 2)
  project.shapingConfig.enableLocalization = true;
  project.shapingConfig.enableGlyphComposition = true;
  project.shapingConfig.localizationRules = [
    {
      id: 'locl_far_beh',
      languageTag: 'FAR ',
      targetGlyphName: 'beh',
      replacementGlyphName: 'beh.locl_far',
      enabled: true,
    },
  ];
  project.shapingConfig.compositionRules = [
    {
      id: 'ccmp_decomp_hah',
      mode: 'decompose',
      inputGlyphNames: ['hah'],
      outputGlyphNames: ['alef', 'fatha'],
      enabled: true,
    },
    {
      id: 'ccmp_comp_beh_fatha',
      mode: 'compose',
      inputGlyphNames: ['beh', 'fatha'],
      outputGlyphNames: ['beh_fatha.ccmp'],
      enabled: true,
    },
  ];

  const built = compileLocalFont(project, { format: 'otf' });

  // locl: language='fa' activates FAR  -> beh.locl_far; language='ar' keeps standard beh
  const shapedAr = await shapeTextWithLocalHarfBuzz(built.bytes, 'ب', { language: 'ar' });
  const shapedFa = await shapeTextWithLocalHarfBuzz(built.bytes, 'ب', { language: 'fa' });
  assert.deepEqual(
    shapedAr.glyphs.map((g) => g.glyphName),
    ['beh'],
  );
  assert.deepEqual(
    shapedFa.glyphs.map((g) => g.glyphName),
    ['beh.locl_far'],
    'HarfBuzz WASM with language="fa" must trigger arab/FAR  locl substitution',
  );

  // ccmp decompose (LookupType 2): 'ح' -> alef + fatha (RTL visual order: [fatha, alef])
  const shapedDecomp = await shapeTextWithLocalHarfBuzz(built.bytes, 'ح', { language: 'ar' });
  const decompNames = new Set(shapedDecomp.glyphs.map((g) => g.glyphName));
  assert.equal(shapedDecomp.glyphs.length, 2, `Expected 1->2 ccmp decomposition, got ${shapedDecomp.glyphs.map((g) => g.glyphName).join(', ')}`);
  assert.ok(decompNames.has('alef') && decompNames.has('fatha'));

  // ccmp compose (LookupType 4 with lookupFlag=0): 'بَ' (beh + fatha) -> beh_fatha.ccmp
  const shapedComp = await shapeTextWithLocalHarfBuzz(built.bytes, 'بَ', { language: 'ar' });
  assert.deepEqual(
    shapedComp.glyphs.map((g) => g.glyphName),
    ['beh_fatha.ccmp'],
    `Expected ccmp base+mark composition beh+fatha -> beh_fatha.ccmp, got ${shapedComp.glyphs.map((g) => g.glyphName).join(', ')}`,
  );
});

test('HarfBuzz WASM executes full 100% Arabic OpenType feature suite: swsh, cswh, jalt, titl, ornm, clig, rand, cv01, and cv99', async () => {
  const project = buildAdvancedGsubProject();

  addCustomSlot(project, {
    id: 'glyph_beh_init_swsh',
    productionName: 'beh.init.swsh',
    category: 'alternates',
    form: 'initial',
    openTypeFeature: 'swsh',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });
  addCustomSlot(project, {
    id: 'glyph_beh_init_cswh',
    productionName: 'beh.init.cswh',
    category: 'alternates',
    form: 'initial',
    openTypeFeature: 'cswh',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });
  addCustomSlot(project, {
    id: 'glyph_beh_init_jalt',
    productionName: 'beh.init.jalt',
    category: 'alternates',
    form: 'initial',
    openTypeFeature: 'jalt',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });
  addCustomSlot(project, {
    id: 'glyph_beh_init_titl',
    productionName: 'beh.init.titl',
    category: 'alternates',
    form: 'initial',
    openTypeFeature: 'titl',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });
  addCustomSlot(project, {
    id: 'glyph_beh_init_ornm',
    productionName: 'beh.init.ornm',
    category: 'alternates',
    form: 'initial',
    openTypeFeature: 'ornm',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });
  addCustomSlot(project, {
    id: 'glyph_beh_init_rand1',
    productionName: 'beh.init.rand',
    category: 'alternates',
    form: 'initial',
    openTypeFeature: 'rand',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });
  addCustomSlot(project, {
    id: 'glyph_beh_init_rand2',
    productionName: 'beh.init.rand2',
    category: 'alternates',
    form: 'initial',
    openTypeFeature: 'rand',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });
  addCustomSlot(project, {
    id: 'glyph_beh_init_cv01',
    productionName: 'beh.init.cv01',
    category: 'alternates',
    form: 'initial',
    openTypeFeature: 'cv01',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });
  addCustomSlot(project, {
    id: 'glyph_beh_init_cv99',
    productionName: 'beh.init.cv99',
    category: 'alternates',
    form: 'initial',
    openTypeFeature: 'cv99',
    baseChar: 'ب',
    baseUnicode: 'U+0628',
  });
  addCustomSlot(project, {
    id: 'glyph_beh_hah_clig',
    productionName: 'beh_hah.clig',
    category: 'ligatures',
    form: 'ligature',
    openTypeFeature: 'clig',
    advanceWidth: 840,
  });

  project.shapingConfig.contextualRules = [
    ...(project.shapingConfig.contextualRules ?? []),
    {
      id: 'cswh_beh_before_beh_fina',
      featureTag: 'cswh',
      backtrack: [],
      targetGlyphName: 'beh.init',
      lookahead: ['beh.fina'],
      replacementGlyphName: 'beh.init.cswh',
      enabled: true,
    },
  ];
  project.shapingConfig.customLigatures = [
    ...(project.shapingConfig.customLigatures ?? []),
    {
      id: 'clig_beh_hah',
      featureTag: 'clig',
      components: ['beh.init', 'hah.fina'],
      replacementGlyphName: 'beh_hah.clig',
      enabled: true,
    },
  ];
  project.shapingConfig.enableAccessAllAlternates = true;

  const built = compileLocalFont(project, { format: 'otf' });

  for (const [feature, expectedGlyph] of [
    ['swsh', 'beh.init.swsh'],
    ['cswh', 'beh.init.cswh'],
    ['jalt', 'beh.init.jalt'],
    ['titl', 'beh.init.titl'],
    ['ornm', 'beh.init.ornm'],
    ['cv01', 'beh.init.cv01'],
    ['cv99', 'beh.init.cv99'],
  ] as const) {
    const shaped = await shapeTextWithLocalHarfBuzz(built.bytes, 'بب', {
      features: [feature],
    });
    assert.deepEqual(
      shaped.glyphs.map((g) => g.glyphName),
      ['beh.fina', expectedGlyph],
      `Expected HarfBuzz feature "${feature}" to emit ${expectedGlyph}`,
    );
  }

  // rand LookupType 3 Format 1 binary verification (harfbuzzjs WASM omits HB_RANDOM, so verify exact SFNT GSUB LookupType 3 + aalt exposure)
  const parsedFont = opentype.parse(built.arrayBuffer);
  const gsubTable = parsedFont.tables.gsub as unknown as {
    features: Array<{ tag: string; feature: { lookupListIndexes: number[] } }>;
    lookups: Array<{
      lookupType: number;
      subtables: Array<{
        substFormat: number;
        coverage: { glyphs?: number[]; ranges?: Array<{ start: number; end: number }> };
        alternateSets: number[][];
      }>;
    }>;
  };
  const randFeat = gsubTable.features.find((f) => f.tag === 'rand');
  assert.ok(randFeat, 'Compiled GSUB must contain a `rand` FeatureRecord');
  const randLookup = gsubTable.lookups[randFeat.feature.lookupListIndexes[0]];
  assert.equal(randLookup?.lookupType, 3, '`rand` must use GSUB LookupType 3 (AlternateSubst)');
  const randSub = randLookup.subtables[0];
  assert.equal(randSub?.substFormat, 1);
  const randAltNames = (randSub.alternateSets[0] ?? []).map((gid) => parsedFont.glyphs.get(gid)?.name);
  assert.deepEqual(randAltNames, ['beh.init.rand', 'beh.init.rand2']);

  // clig contextual ligature ('بح' -> beh_hah.clig)
  const cligOn = await shapeTextWithLocalHarfBuzz(built.bytes, 'بح', {
    features: ['clig'],
    disabledFeatures: ['calt'],
  });
  assert.deepEqual(cligOn.glyphs.map((g) => g.glyphName), ['beh_hah.clig']);

  const cligOff = await shapeTextWithLocalHarfBuzz(built.bytes, 'بح', {
    disabledFeatures: ['clig', 'calt'],
  });
  assert.deepEqual(cligOff.glyphs.map((g) => g.glyphName), ['hah.fina', 'beh.init']);
});

