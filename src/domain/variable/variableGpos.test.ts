import assert from 'node:assert/strict';
import test from 'node:test';
import { shapeTextWithLocalHarfBuzz } from '../../services/localHarfBuzzShaper';
import { createSampleDemoFontProject } from '../starterSampleProject';
import { buildGdefTable, inspectGdefTableBinary } from '../sfnt/gdefWriter';
import {
  buildAnchorTableWithVariation,
  GposVariationStoreCollector,
  inspectAnchorTableBinary,
  VALUE_FORMAT_X_ADVANCE_WITH_DEVICE,
} from '../sfnt/gposVariationTables';
import { inspectGposTableBinary } from '../sfnt/gposWriter';
import { parseSfntContainer, verifySfntChecksums } from '../sfnt/sfntContainer';
import { decodeWoff2ToSfnt, isWoff2Magic } from '../sfnt/woff2Codec';
import { generateVariableMastersFromSpines } from './spineMasterGenerator';
import { createDefaultWeightVariableConfig } from './variableDesignSpace';
import {
  compileLocalVariableFont,
  compileLocalVariableFontAsync,
} from './variableFontCompiler';
import { buildMasterVariationRegions } from './variationMath';

test('V4.1 — GDEF v1.0 (static) vs GDEF v1.3 (embedded ItemVariationStore) binary round-trip', () => {
  const starter = createSampleDemoFontProject();
  const vfConfig = createDefaultWeightVariableConfig(starter.metrics, true);
  const regions = buildMasterVariationRegions(vfConfig.axes, vfConfig.masters);

  const classes = [
    { glyphId: 1, glyphClass: 1 as const },
    { glyphId: 2, glyphClass: 1 as const },
    { glyphId: 10, glyphClass: 3 as const },
    { glyphId: 11, glyphClass: 3 as const },
  ];

  // Static GDEF stays compact v1.0
  const staticBytes = buildGdefTable(classes);
  const staticInspected = inspectGdefTableBinary(staticBytes);
  assert.equal(staticInspected.majorVersion, 1);
  assert.equal(staticInspected.minorVersion, 0);
  assert.equal(staticInspected.itemVarStoreOffset, 0);
  assert.equal(staticInspected.itemVariationStore, null);

  // Variable GDEF upgrades to v1.3 with 4-byte aligned ItemVariationStore
  const collector = new GposVariationStoreCollector(vfConfig.axes.length, regions);
  const idxA = collector.registerDeltaVector([-18, 28, 52]);
  const idxB = collector.registerDeltaVector([12, -20, -40]);
  const idxDup = collector.registerDeltaVector([-18, 28, 52]);
  const idxZero = collector.registerDeltaVector([0, 0, 0]);

  assert.deepEqual(idxA, { outerIndex: 0, innerIndex: 0 });
  assert.deepEqual(idxB, { outerIndex: 0, innerIndex: 1 });
  assert.deepEqual(idxDup, { outerIndex: 0, innerIndex: 0 }, 'Identical delta vectors must deduplicate');
  assert.equal(idxZero, null, 'All-zero delta vectors must not be emitted into VarStore');

  const ivsBytes = collector.buildItemVariationStoreBytes();
  assert.ok(ivsBytes && ivsBytes.length > 0);

  const varGdefBytes = buildGdefTable(classes, { itemVariationStoreBytes: ivsBytes });
  const varInspected = inspectGdefTableBinary(varGdefBytes);

  assert.equal(varInspected.majorVersion, 1);
  assert.equal(varInspected.minorVersion, 3);
  assert.ok(varInspected.itemVarStoreOffset >= 18);
  assert.equal(varInspected.itemVarStoreOffset % 4, 0, 'ItemVariationStore must be 4-byte aligned');
  assert.ok(varInspected.itemVariationStore);
  assert.equal(varInspected.itemVariationStore.regions.length, regions.length);
  assert.equal(varInspected.itemVariationStore.subtables.length, 1);
  assert.equal(varInspected.itemVariationStore.subtables[0].itemCount, 2);
  assert.deepEqual(varInspected.itemVariationStore.subtables[0].deltaSets[0], [-18, 28, 52]);
  assert.deepEqual(varInspected.itemVariationStore.subtables[0].deltaSets[1], [12, -20, -40]);
});

test('V4.2 — Anchor Format 1 (static) vs Format 3 (VariationIndex 0x8000 for X, Y, and X+Y)', () => {
  // Static -> Format 1 (6 bytes)
  const staticAnchor = buildAnchorTableWithVariation(240, 620, null);
  assert.equal(staticAnchor.length, 6);
  const sInfo = inspectAnchorTableBinary(staticAnchor, 0);
  assert.equal(sInfo.format, 1);
  assert.equal(sInfo.x, 240);
  assert.equal(sInfo.y, 620);
  assert.equal(sInfo.xVarIndex, null);
  assert.equal(sInfo.yVarIndex, null);

  // X-only varying -> Format 3 (16 bytes)
  const xOnly = buildAnchorTableWithVariation(240, 620, {
    xVarIndex: { outerIndex: 0, innerIndex: 4 },
    yVarIndex: null,
  });
  assert.equal(xOnly.length, 16);
  const xInfo = inspectAnchorTableBinary(xOnly, 0);
  assert.equal(xInfo.format, 3);
  assert.deepEqual(xInfo.xVarIndex, { outerIndex: 0, innerIndex: 4 });
  assert.equal(xInfo.yVarIndex, null);

  // Y-only varying -> Format 3 (16 bytes)
  const yOnly = buildAnchorTableWithVariation(240, 620, {
    xVarIndex: null,
    yVarIndex: { outerIndex: 0, innerIndex: 9 },
  });
  assert.equal(yOnly.length, 16);
  const yInfo = inspectAnchorTableBinary(yOnly, 0);
  assert.equal(yInfo.format, 3);
  assert.equal(yInfo.xVarIndex, null);
  assert.deepEqual(yInfo.yVarIndex, { outerIndex: 0, innerIndex: 9 });

  // X + Y varying -> Format 3 (22 bytes)
  const xyBoth = buildAnchorTableWithVariation(-15, -140, {
    xVarIndex: { outerIndex: 0, innerIndex: 2 },
    yVarIndex: { outerIndex: 0, innerIndex: 7 },
  });
  assert.equal(xyBoth.length, 22);
  const xyInfo = inspectAnchorTableBinary(xyBoth, 0);
  assert.equal(xyInfo.format, 3);
  assert.equal(xyInfo.x, -15);
  assert.equal(xyInfo.y, -140);
  assert.deepEqual(xyInfo.xVarIndex, { outerIndex: 0, innerIndex: 2 });
  assert.deepEqual(xyInfo.yVarIndex, { outerIndex: 0, innerIndex: 7 });
});

test('V4.3 — Variable GPOS PairPos Format 1 & Format 2 (ValueFormat1=0x0044) and Cursive Attachment in HarfBuzz WASM', async () => {
  const starter = createSampleDemoFontProject();
  const generated = generateVariableMastersFromSpines(starter);
  const project = generated.project;
  assert.ok(project.variableFont);

  // 1) Add an exact-pair default kerning rule (Format 1) + a master-only kerning delta (default 0)
  //    AND a @class/@class rule (Format 2) with per-master kerning deltas.
  //    In "أب": alef-ar (or alefHamzaAbove) + beh; let's use exact isolated pairs on "ا د" / "اد" (alef.isol + dal.isol)
  //    and "د ا" / "دا" (dal.isol + alef.isol) which never ligate or join!
  const alef = project.glyphs.find((g) => g.unicode === 'U+0627' && g.form === 'isolated');
  const dal = project.glyphs.find((g) => g.unicode === 'U+062F' && g.form === 'isolated');
  const reh = project.glyphs.find((g) => g.unicode === 'U+0631' && g.form === 'isolated');
  assert.ok(alef && dal && reh, 'Starter project must include alef, dal, and reh isolated glyphs');

  project.kerningClasses = [
    { id: 'kc_test_r', name: '@test_r', members: [reh.productionName] },
    { id: 'kc_test_l', name: '@test_l', members: [alef.productionName] },
  ];

  project.kerningPairs = [
    {
      id: 'kp_exact_alef_dal',
      rightGlyph: alef.productionName,
      leftGlyph: dal.productionName,
      value: -20,
    },
    {
      id: 'kp_class_reh_alef',
      rightGlyph: '@test_r',
      leftGlyph: '@test_l',
      value: -10,
    },
  ];

  const lightMaster = project.variableFont.masters.find((m) => m.location['wght'] === 300)!;
  const boldMaster = project.variableFont.masters.find((m) => m.location['wght'] === 700)!;
  const blackMaster = project.variableFont.masters.find((m) => m.location['wght'] === 900)!;
  assert.ok(lightMaster && boldMaster && blackMaster);

  // Format 1 exact pair: default -20; Light -> -10 (delta +10); Bold -> -60 (delta -40); Black -> -100 (delta -80)
  // Format 1 master-only pair (dal|alef): default 0; Bold -> -50; Black -> -90
  // Format 2 class pair (@test_r|@test_l): default -10; Bold -> -45 (delta -35); Black -> -85 (delta -75)
  const exactKey = `${alef.productionName}|${dal.productionName}`;
  const masterOnlyKey = `${dal.productionName}|${alef.productionName}`;
  const classKey = '@test_r|@test_l';

  lightMaster.kerningDeltas = {
    ...(lightMaster.kerningDeltas ?? {}),
    [exactKey]: 10,
  };
  boldMaster.kerningDeltas = {
    ...(boldMaster.kerningDeltas ?? {}),
    [exactKey]: -40,
    [masterOnlyKey]: -50,
    [classKey]: -35,
  };
  blackMaster.kerningDeltas = {
    ...(blackMaster.kerningDeltas ?? {}),
    [exactKey]: -80,
    [masterOnlyKey]: -90,
    [classKey]: -75,
  };

  // Also add cursive entry/exit anchors with variable Y deltas on beh.init + beh.fina to test `curs` Anchor Format 3
  project.shapingConfig = {
    ...project.shapingConfig,
    enableCursiveAttachment: true,
  };
  const behInit = project.glyphs.find((g) => g.unicode === 'U+0628' && g.form === 'initial');
  const behFina = project.glyphs.find((g) => g.unicode === 'U+0628' && g.form === 'final');
  if (behInit && behFina) {
    behInit.anchors = [
      ...behInit.anchors.filter((a) => a.anchorClass !== 'exit'),
      { id: 'anc_curs_exit', name: 'exit', x: 0, y: 20, anchorClass: 'exit' },
    ];
    behFina.anchors = [
      ...behFina.anchors.filter((a) => a.anchorClass !== 'entry'),
      { id: 'anc_curs_entry', name: 'entry', x: behFina.metrics.advanceWidth, y: 0, anchorClass: 'entry' },
    ];
    // Give Black master a strong cursive exit Y shift (+60u) so HarfBuzz moves the cursive vertical offset!
    const initBlackLayer = blackMaster.glyphLayers[behInit.id];
    if (initBlackLayer) {
      initBlackLayer.anchors = [
        ...initBlackLayer.anchors.filter((a) => a.anchorClass !== 'exit'),
        { id: 'anc_curs_exit', name: 'exit', x: 0, y: 80, anchorClass: 'exit' },
      ];
    }
    const finaBlackLayer = blackMaster.glyphLayers[behFina.id];
    if (finaBlackLayer) {
      finaBlackLayer.anchors = [
        ...finaBlackLayer.anchors.filter((a) => a.anchorClass !== 'entry'),
        { id: 'anc_curs_entry', name: 'entry', x: finaBlackLayer.advanceWidth, y: 0, anchorClass: 'entry' },
      ];
    }
  }

  const vf = compileLocalVariableFont(project, { format: 'vf-ttf' });
  assert.equal(verifySfntChecksums(vf.bytes).valid, true);
  assert.equal(vf.hasVariableGpos, true);
  assert.ok(vf.variableKernCount >= 3, `Expected >= 3 variable kern rules, got ${vf.variableKernCount}`);
  assert.ok(vf.gpos.features.includes('kern'));

  // Inspect raw GPOS PairPos subtables to verify ValueFormat1 === 0x0044 (XAdvance | XAdvDevice)
  const parsed = parseSfntContainer(vf.bytes);
  const gposBytes = parsed.tables.get('GPOS');
  assert.ok(gposBytes);
  const gposInfo = inspectGposTableBinary(gposBytes);
  assert.ok(gposInfo.features.includes('kern'));

  const gposView = new DataView(gposBytes.buffer, gposBytes.byteOffset, gposBytes.byteLength);
  const lookupListOffset = gposView.getUint16(8, false);
  const lookupCount = gposView.getUint16(lookupListOffset, false);
  let foundVarPairPosFormat1 = false;
  let foundVarPairPosFormat2 = false;
  for (let i = 0; i < lookupCount; i += 1) {
    const lOff = lookupListOffset + gposView.getUint16(lookupListOffset + 2 + i * 2, false);
    const lType = gposView.getUint16(lOff, false);
    if (lType !== 2) continue; // LookupType 2 = PairPos
    const subCount = gposView.getUint16(lOff + 4, false);
    for (let s = 0; s < subCount; s += 1) {
      const subOff = lOff + gposView.getUint16(lOff + 6 + s * 2, false);
      const posFormat = gposView.getUint16(subOff, false);
      const valFmt1 = gposView.getUint16(subOff + 4, false);
      if (posFormat === 1 && valFmt1 === VALUE_FORMAT_X_ADVANCE_WITH_DEVICE) {
        foundVarPairPosFormat1 = true;
      }
      if (posFormat === 2 && valFmt1 === VALUE_FORMAT_X_ADVANCE_WITH_DEVICE) {
        foundVarPairPosFormat2 = true;
      }
    }
  }
  assert.equal(foundVarPairPosFormat1, true, 'GPOS must contain Variable PairPos Format 1 (ValueFormat1=0x0044)');
  assert.equal(foundVarPairPosFormat2, true, 'GPOS must contain Variable PairPos Format 2 (ValueFormat1=0x0044)');

  // Verify real HarfBuzz WASM variable kerning on all 3 pairs (Format 1 exact, Format 1 master-only, Format 2 class)
  const measurePairKern = async (pairStr: string, firstChar: string, wght: number): Promise<number> => {
    const solo = await shapeTextWithLocalHarfBuzz(vf.arrayBuffer, firstChar, {
      variations: { wght },
    });
    const paired = await shapeTextWithLocalHarfBuzz(vf.arrayBuffer, pairStr, {
      variations: { wght },
    });
    // In RTL HarfBuzz visual output, the logical first glyph (cluster 0) is the LAST item in glyphs[]
    const firstGlyphSolo = solo.glyphs[0];
    const firstGlyphPaired = paired.glyphs.find((g) => g.cluster === 0);
    assert.ok(firstGlyphSolo && firstGlyphPaired);
    return firstGlyphPaired.xAdvance - firstGlyphSolo.xAdvance;
  };

  // Format 1 exact pair ("اد"): default -20, Light -10, Bold -60, Black -100
  const kExact300 = await measurePairKern('اد', 'ا', 300);
  const kExact400 = await measurePairKern('اد', 'ا', 400);
  const kExact700 = await measurePairKern('اد', 'ا', 700);
  const kExact900 = await measurePairKern('اد', 'ا', 900);
  assert.equal(kExact400, -20, `Exact pair at wght=400 should be -20, got ${kExact400}`);
  assert.ok(Math.abs(kExact300 - -10) <= 1, `Exact pair at wght=300 should be ~-10, got ${kExact300}`);
  assert.ok(Math.abs(kExact700 - -60) <= 1, `Exact pair at wght=700 should be ~-60, got ${kExact700}`);
  assert.ok(Math.abs(kExact900 - -100) <= 1, `Exact pair at wght=900 should be ~-100, got ${kExact900}`);

  // Format 1 master-only pair ("دا"): default 0, Bold -50, Black -90
  const kMasterOnly400 = await measurePairKern('دا', 'د', 400);
  const kMasterOnly700 = await measurePairKern('دا', 'د', 700);
  const kMasterOnly900 = await measurePairKern('دا', 'د', 900);
  assert.equal(kMasterOnly400, 0, `Master-only pair at wght=400 should be 0, got ${kMasterOnly400}`);
  assert.ok(Math.abs(kMasterOnly700 - -50) <= 1, `Master-only pair at wght=700 should be ~-50, got ${kMasterOnly700}`);
  assert.ok(Math.abs(kMasterOnly900 - -90) <= 1, `Master-only pair at wght=900 should be ~-90, got ${kMasterOnly900}`);

  // Format 2 class pair ("را"): default -10, Bold -45, Black -85
  const kClass400 = await measurePairKern('را', 'ر', 400);
  const kClass700 = await measurePairKern('را', 'ر', 700);
  const kClass900 = await measurePairKern('را', 'ر', 900);
  assert.equal(kClass400, -10, `Class pair at wght=400 should be -10, got ${kClass400}`);
  assert.ok(Math.abs(kClass700 - -45) <= 1, `Class pair at wght=700 should be ~-45, got ${kClass700}`);
  assert.ok(Math.abs(kClass900 - -85) <= 1, `Class pair at wght=900 should be ~-85, got ${kClass900}`);

  // Cursive attachment (`curs`) Anchor Format 3 verification on "بب" at wght=400 vs 900
  if (behInit && behFina) {
    assert.ok(vf.gpos.features.includes('curs'));
    const curs400 = await shapeTextWithLocalHarfBuzz(vf.arrayBuffer, 'بب', {
      variations: { wght: 400 },
    });
    const curs900 = await shapeTextWithLocalHarfBuzz(vf.arrayBuffer, 'بب', {
      variations: { wght: 900 },
    });
    const ySpan400 = Math.abs((curs400.glyphs[0]?.yOffset ?? 0) - (curs400.glyphs[1]?.yOffset ?? 0));
    const ySpan900 = Math.abs((curs900.glyphs[0]?.yOffset ?? 0) - (curs900.glyphs[1]?.yOffset ?? 0));
    assert.ok(
      ySpan900 > ySpan400 + 30,
      `Cursive vertical attachment offset must grow at wght=900 (${ySpan900} vs ${ySpan400})`,
    );
  }
});

test('V4.4 — HarfBuzz WASM verifies dynamic Arabic diacritic shifting (mark + mkmk) across wght = 300, 400, 700, 900 in vf-ttf & vf-woff2', async () => {
  const starter = createSampleDemoFontProject();
  // Populate the starter project's template `shadda` slot with artwork + `mark_top` (for `mark`)
  // and `top` (for `mkmk` stacking of fatha above shadda) so we test full `mark` + `mkmk` shaping.
  const fathaSlot = starter.glyphs.find((g) => g.productionName === 'fatha');
  const shaddaSlot = starter.glyphs.find((g) => g.productionName === 'shadda');
  assert.ok(fathaSlot && shaddaSlot);
  shaddaSlot.asset = fathaSlot.asset ? JSON.parse(JSON.stringify(fathaSlot.asset)) : null;
  shaddaSlot.status = fathaSlot.status;
  shaddaSlot.anchors = [
    { id: 'shadda_mark_top', name: '_top', anchorClass: 'mark_top', x: 0, y: 540 },
    { id: 'shadda_top', name: 'top', anchorClass: 'top', x: 0, y: 680 },
  ];

  const vfTtf = compileLocalVariableFont(starter, { format: 'vf-ttf' });
  const vfWoff2 = await compileLocalVariableFontAsync(starter, { format: 'vf-woff2' });

  assert.equal(verifySfntChecksums(vfTtf.bytes).valid, true);
  assert.equal(isWoff2Magic(vfWoff2.bytes), true);
  assert.equal(vfTtf.hasGdef, true);
  assert.equal(vfTtf.hasGpos, true);
  assert.equal(vfTtf.hasVariableGpos, true);
  assert.ok(vfTtf.gpos.features.includes('mark'));
  assert.ok(vfTtf.gpos.features.includes('mkmk'));
  assert.ok(vfTtf.gposVariationItemCount > 0, 'GDEF v1.3 ItemVariationStore must contain GPOS delta rows');
  assert.ok(vfTtf.variableAnchorCount > 0, 'GPOS must emit Format 3 variable anchors');

  // Inspect GDEF binary table directly inside the compiled Variable Font
  const parsed = parseSfntContainer(vfTtf.bytes);
  const gdefBytes = parsed.tables.get('GDEF');
  assert.ok(gdefBytes);
  const gdefInfo = inspectGdefTableBinary(gdefBytes);
  assert.equal(gdefInfo.majorVersion, 1);
  assert.equal(gdefInfo.minorVersion, 3, 'Variable Font GDEF must be version 1.3');
  assert.ok(gdefInfo.itemVariationStore);
  assert.ok(gdefInfo.itemVariationStore.subtables[0].itemCount > 0);

  // 1) Test stacked top diacritics (`mark` + `mkmk`) on "بَّ" (beh + shadda + fatha)
  const weights = [300, 400, 700, 900] as const;
  const shaddaYByWeight: Record<number, number> = {};
  const fathaYByWeight: Record<number, number> = {};

  for (const wght of weights) {
    const shaped = await shapeTextWithLocalHarfBuzz(vfTtf.arrayBuffer, 'بَّ', {
      variations: { wght },
    });
    assert.equal(shaped.glyphs.length, 3, `"بَّ" at wght=${wght} must shape to 3 glyphs (beh, shadda, fatha)`);
    assert.equal(shaped.glyphs.every((g) => g.glyphId > 0), true);

    // Visual RTL order for "بَّ" (beh cluster 0, shadda cluster 0, fatha cluster 0):
    // HarfBuzz emits glyphs in visual order: [fatha, shadda, beh] (or marks attached to base)
    const shadda = shaped.glyphs.find((g) => g.glyphName.includes('shadda'));
    const fatha = shaped.glyphs.find((g) => g.glyphName.includes('fatha'));
    assert.ok(shadda && fatha, `Expected shadda and fatha in shaped output: ${shaped.glyphs.map((g) => g.glyphName).join(', ')}`);

    shaddaYByWeight[wght] = shadda.yOffset;
    fathaYByWeight[wght] = fatha.yOffset;
    assert.ok(
      fatha.yOffset > shadda.yOffset,
      `mkmk stacking must keep fatha (${fatha.yOffset}) strictly above shadda (${shadda.yOffset}) at wght=${wght}`,
    );
  }

  assert.ok(
    shaddaYByWeight[300] < shaddaYByWeight[400] &&
      shaddaYByWeight[400] < shaddaYByWeight[700] &&
      shaddaYByWeight[700] < shaddaYByWeight[900],
    `Expected shadda yOffset to rise monotonically with weight: ${JSON.stringify(shaddaYByWeight)}`,
  );
  assert.ok(
    fathaYByWeight[300] < fathaYByWeight[400] &&
      fathaYByWeight[400] < fathaYByWeight[700] &&
      fathaYByWeight[700] < fathaYByWeight[900],
    `Expected mkmk-stacked fatha yOffset to rise monotonically with weight: ${JSON.stringify(fathaYByWeight)}`,
  );

  // 2) Test bottom diacritic (`kasra`) clearance on "بِ" (beh + kasra)
  const kasraYByWeight: Record<number, number> = {};
  for (const wght of weights) {
    const shaped = await shapeTextWithLocalHarfBuzz(vfTtf.arrayBuffer, 'بِ', {
      variations: { wght },
    });
    const kasra = shaped.glyphs.find((g) => g.glyphName.includes('kasra'));
    assert.ok(kasra);
    kasraYByWeight[wght] = kasra.yOffset;
  }

  assert.ok(
    kasraYByWeight[300] > kasraYByWeight[400] &&
      kasraYByWeight[400] > kasraYByWeight[700] &&
      kasraYByWeight[700] > kasraYByWeight[900],
    `Expected kasra yOffset to move downward monotonically as stroke thickens: ${JSON.stringify(kasraYByWeight)}`,
  );

  // 3) Full vocalized Arabic sentence: "بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ"
  const sentence = 'بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ';
  const bis300 = await shapeTextWithLocalHarfBuzz(vfTtf.arrayBuffer, sentence, {
    variations: { wght: 300 },
  });
  const bis400 = await shapeTextWithLocalHarfBuzz(vfTtf.arrayBuffer, sentence, {
    variations: { wght: 400 },
  });
  const bis700 = await shapeTextWithLocalHarfBuzz(vfTtf.arrayBuffer, sentence, {
    variations: { wght: 700 },
  });
  const bis900 = await shapeTextWithLocalHarfBuzz(vfTtf.arrayBuffer, sentence, {
    variations: { wght: 900 },
  });

  for (const [label, run] of [
    ['300', bis300],
    ['400', bis400],
    ['700', bis700],
    ['900', bis900],
  ] as const) {
    assert.ok(run.glyphs.length > 20, `Bismillah at wght=${label} should produce >20 glyphs`);
    assert.equal(
      run.glyphs.filter((g) => g.glyphId === 0).length,
      0,
      `Bismillah at wght=${label} must have zero .notdef glyphs`,
    );
  }

  // Count marks whose (xOffset, yOffset) shifted between wght=300 and wght=900
  let shiftedMarkCount = 0;
  for (let i = 0; i < bis300.glyphs.length; i += 1) {
    const g300 = bis300.glyphs[i];
    const g900 = bis900.glyphs[i];
    if (g300 && g900 && g300.glyphId === g900.glyphId) {
      if (g300.xOffset !== g900.xOffset || g300.yOffset !== g900.yOffset) {
        shiftedMarkCount += 1;
      }
    }
  }
  assert.ok(
    shiftedMarkCount >= 10,
    `Expected >= 10 vocalized marks in Bismillah to dynamically shift between wght=300 and wght=900, got ${shiftedMarkCount}`,
  );

  // 4) Decode vf-woff2 and prove HarfBuzz shaping at wght=900 is byte-for-byte identical to vf-ttf
  const unpackedWoff2 = await decodeWoff2ToSfnt(vfWoff2.bytes);
  const unpackedBuf = unpackedWoff2.buffer.slice(
    unpackedWoff2.byteOffset,
    unpackedWoff2.byteOffset + unpackedWoff2.byteLength,
  ) as ArrayBuffer;
  const bis900Woff2 = await shapeTextWithLocalHarfBuzz(unpackedBuf, sentence, {
    variations: { wght: 900 },
  });
  assert.deepEqual(
    bis900Woff2.glyphs.map((g) => ({
      gid: g.glyphId,
      xAdv: g.xAdvance,
      xOff: g.xOffset,
      yOff: g.yOffset,
    })),
    bis900.glyphs.map((g) => ({
      gid: g.glyphId,
      xAdv: g.xAdvance,
      xOff: g.xOffset,
      yOff: g.yOffset,
    })),
    'vf-woff2 decoded shaping must match vf-ttf shaping identically at wght=900',
  );
});
