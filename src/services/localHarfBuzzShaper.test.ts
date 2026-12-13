import assert from 'node:assert/strict';
import test from 'node:test';
import { getCoveragePresetConfig } from '../domain/arabicInventory';
import { compileLocalFont, compileLocalFontAsync } from '../domain/localFontCompiler';
import { createFontProject } from '../domain/projectFactory';
import { inspectAndNormalizeSvg } from '../domain/svgImporter';
import type { FontProject } from '../domain/types';
import { shapeTextWithLocalHarfBuzz } from './localHarfBuzzShaper';

function createHarfBuzzTestProject(): FontProject {
  const project = createFontProject({
    familyName: 'Maharif HB',
    styleName: 'Regular',
    designer: 'Test',
    foundry: 'MAHARIF',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('full_arabic_editorial'),
  });

  const baseSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 100 140 L 380 140 L 380 720 L 100 720 Z"/></svg>';
  const markSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 100 620 L 240 700 L 200 760 L 60 680 Z"/></svg>';

  const addOutlinedSlot = (productionName: string, advanceWidth: number, isMark = false) => {
    const slot = project.glyphs.find((g) => g.productionName === productionName);
    assert.ok(slot, `Expected slot "${productionName}" in starter project`);
    const svg = isMark ? markSvg : baseSvg;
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

  const alef = addOutlinedSlot('alef', 420);
  addOutlinedSlot('alef.fina', 430);
  const beh = addOutlinedSlot('beh', 680);
  const behInit = addOutlinedSlot('beh.init', 540);
  const behMedi = addOutlinedSlot('beh.medi', 520);
  const behFina = addOutlinedSlot('beh.fina', 640);
  addOutlinedSlot('beh.fina.alt', 760);
  addOutlinedSlot('hah', 620);
  addOutlinedSlot('hah.medi', 560);
  addOutlinedSlot('lam', 560);
  addOutlinedSlot('lam.init', 500);
  addOutlinedSlot('lam.medi', 490);
  addOutlinedSlot('lam_alef', 760);
  addOutlinedSlot('lam_alef.fina', 780);
  const fatha = addOutlinedSlot('fatha', 0, true);
  const shadda = addOutlinedSlot('shadda', 0, true);

  alef.anchors = [{ id: 'anc_alef_top', name: 'top', anchorClass: 'top', x: 210, y: 780 }];
  beh.anchors = [{ id: 'anc_beh_top', name: 'top', anchorClass: 'top', x: 340, y: 540 }];
  behInit.anchors = [
    { id: 'anc_behinit_top', name: 'top', anchorClass: 'top', x: 270, y: 540 },
    { id: 'anc_behinit_exit', name: 'exit', anchorClass: 'exit', x: 30, y: 80 },
  ];
  behMedi.anchors = [
    { id: 'anc_behmedi_entry', name: 'entry', anchorClass: 'entry', x: 490, y: 20 },
    { id: 'anc_behmedi_exit', name: 'exit', anchorClass: 'exit', x: 20, y: 20 },
  ];
  behFina.anchors = [
    { id: 'anc_behfina_entry', name: 'entry', anchorClass: 'entry', x: 610, y: 20 },
  ];
  fatha.anchors = [{ id: 'anc_fatha_mt', name: '_top', anchorClass: 'mark_top', x: 140, y: 590 }];
  shadda.anchors = [
    { id: 'anc_shadda_mt', name: '_top', anchorClass: 'mark_top', x: 140, y: 580 },
    { id: 'anc_shadda_top', name: 'top', anchorClass: 'top', x: 140, y: 720 },
  ];

  project.shapingConfig.enablePositionalForms = true;
  project.shapingConfig.enableMandatoryLamAlef = true;
  project.shapingConfig.enableMarkToBase = true;
  project.shapingConfig.enableMarkToMark = true;
  project.shapingConfig.enableCursiveAttachment = true;
  project.shapingConfig.enableStylisticAlternates = true;

  project.kerningPairs = [
    { id: 'kp_alef_beh', rightGlyph: 'alef', leftGlyph: 'beh', value: -80 },
  ];

  return project;
}

test('shapeTextWithLocalHarfBuzz applies init/medi/fina/rlig/curs/mark/mkmk/kern/salt on compiled OTF', async () => {
  const project = createHarfBuzzTestProject();
  const builtOtf = compileLocalFont(project, { format: 'otf' });

  // 1. Positional Arabic joining: "بحب" -> RTL visual order [beh.fina, hah.medi, beh.init]
  const joining = await shapeTextWithLocalHarfBuzz(builtOtf.bytes, 'بحب');
  assert.equal(joining.verifiedByHarfBuzz, true);
  assert.match(joining.shaperVersion, /^HarfBuzz WASM \d+\.\d+\.\d+/);
  assert.equal(joining.unitsPerEm, project.metrics.unitsPerEm);
  assert.deepEqual(
    joining.glyphs.map((g) => g.glyphName),
    ['beh.fina', 'hah.medi', 'beh.init'],
  );

  // 2. Mandatory Lam-Alef rlig + cursive joining: "لا بلا"
  const lamAlefIso = await shapeTextWithLocalHarfBuzz(builtOtf.bytes, 'لا');
  assert.deepEqual(
    lamAlefIso.glyphs.map((g) => g.glyphName),
    ['lam_alef'],
  );

  const lamAlefFina = await shapeTextWithLocalHarfBuzz(builtOtf.bytes, 'بلا');
  assert.deepEqual(
    lamAlefFina.glyphs.map((g) => g.glyphName),
    ['lam_alef.fina', 'beh.init'],
  );

  // 3. Mark-to-base (`mark`) + mark-to-mark (`mkmk`) + IgnoreMarks GSUB joining: "بَّب"
  const withMarks = await shapeTextWithLocalHarfBuzz(builtOtf.bytes, 'بَّب');
  assert.ok(withMarks.glyphs.some((g) => g.glyphName === 'beh.init'));
  assert.ok(withMarks.glyphs.some((g) => g.glyphName === 'beh.fina'));
  const shapedShadda = withMarks.glyphs.find((g) => g.glyphName === 'shadda');
  const shapedFatha = withMarks.glyphs.find((g) => g.glyphName === 'fatha');
  assert.ok(shapedShadda && shapedFatha);
  assert.ok(
    shapedShadda.xOffset !== 0 || shapedShadda.yOffset !== 0,
    'GPOS mark lookup must position shadda relative to beh.init anchor',
  );
  assert.ok(
    shapedFatha.xOffset !== 0 || shapedFatha.yOffset !== 0,
    'GPOS mkmk lookup must position fatha relative to shadda top anchor',
  );

  // 4. Cursive attachment (`curs`): "ببب" with beh.init exit <-> beh.medi entry/exit <-> beh.fina entry
  const cursive = await shapeTextWithLocalHarfBuzz(builtOtf.bytes, 'ببب');
  assert.deepEqual(
    cursive.glyphs.map((g) => g.glyphName),
    ['beh.fina', 'beh.medi', 'beh.init'],
  );
  const behInitRun = cursive.glyphs.find((g) => g.glyphName === 'beh.init')!;
  const behMediRun = cursive.glyphs.find((g) => g.glyphName === 'beh.medi')!;
  assert.ok(
    behInitRun.yOffset !== 0 || behInitRun.xAdvance !== 540 || behMediRun.xAdvance !== 520,
    'GPOS curs lookup must adjust cursive offsets/advances between adjacent connected forms',
  );

  // 5. GPOS kerning pair ("اب" -> rightGlyph 'alef' followed logically by leftGlyph 'beh')
  const kerned = await shapeTextWithLocalHarfBuzz(builtOtf.bytes, 'اب');
  const alefRun = kerned.glyphs.find((g) => g.glyphName === 'alef');
  assert.ok(alefRun);
  assert.equal(alefRun.xAdvance, 420 - 80, 'GPOS kern must reduce alef xAdvance by -80u before beh');

  // 6. Stylistic alternates (`salt`): beh.fina -> beh.fina.alt when preferAlternates = true
  const altRes = await shapeTextWithLocalHarfBuzz(builtOtf.bytes, 'بب', {
    preferAlternates: true,
  });
  assert.deepEqual(
    altRes.glyphs.map((g) => g.glyphName),
    ['beh.fina.alt', 'beh.init'],
  );
});

test('shapeTextWithLocalHarfBuzz supports compiled TrueType (.ttf) and compressed Webfont (.woff) binaries', async () => {
  const project = createHarfBuzzTestProject();
  const builtTtf = compileLocalFont(project, { format: 'ttf' });
  const builtWoff = compileLocalFont(project, { format: 'woff' });

  const ttfShaped = await shapeTextWithLocalHarfBuzz(builtTtf.bytes, 'بحب بلا');
  assert.deepEqual(
    ttfShaped.glyphs.map((g) => g.glyphName),
    ['lam_alef.fina', 'beh.init', 'space', 'beh.fina', 'hah.medi', 'beh.init'],
  );

  const woffShaped = await shapeTextWithLocalHarfBuzz(builtWoff.arrayBuffer, 'لا بحب');
  assert.deepEqual(
    woffShaped.glyphs.map((g) => g.glyphName),
    ['beh.fina', 'hah.medi', 'beh.init', 'space', 'lam_alef'],
  );

  const builtWoff2 = await compileLocalFontAsync(project, { format: 'woff2' });
  const woff2Shaped = await shapeTextWithLocalHarfBuzz(builtWoff2.bytes, 'لا بحب');
  assert.deepEqual(
    woff2Shaped.glyphs.map((g) => g.glyphName),
    ['beh.fina', 'hah.medi', 'beh.init', 'space', 'lam_alef'],
  );
});
