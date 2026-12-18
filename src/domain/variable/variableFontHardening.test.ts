import assert from 'node:assert/strict';
import test from 'node:test';
import * as opentypeNamespace from 'opentype.js';
import { createSampleDemoFontProject as createSampleDemoProject } from '../starterSampleProject';
import { inspectAvarTableBinary, inspectFvarTableBinary } from '../sfnt/fvarWriter';
import { inspectGdefTableBinary } from '../sfnt/gdefWriter';
import { inspectHvarTableBinary, inspectMvarTableBinary } from '../sfnt/hvarMvarWriter';
import { inspectNameTableBinary } from '../sfnt/namePatcher';
import { parseSfntContainer, verifySfntChecksums } from '../sfnt/sfntContainer';
import { inspectStatTableBinary, STAT_FLAG_ELIDABLE_AXIS_VALUE_NAME } from '../sfnt/statWriter';
import { decodeWoff2ToSfnt, isWoff2Magic } from '../sfnt/woff2Codec';
import type { FontProject, GlyphDefinition } from '../types';
import { runVariableFontSmokeAudit } from '../validation/binarySmokeAudit';
import { buildWebfontKitAsync } from '../webfontKit';
import { shapeTextWithLocalHarfBuzz } from '../../services/localHarfBuzzShaper';
import { generateVariableMastersFromSpines } from './spineMasterGenerator';
import {
  CONTRAST_MASTER_IDS,
  hasContrastAxis,
  validateVariableFontConfig,
} from './variableDesignSpace';
import {
  compileLocalVariableFont,
  compileLocalVariableFontAsync,
} from './variableFontCompiler';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

function build150PlusGlyphStressProject(): FontProject {
  const base = createSampleDemoProject();
  const spineDonors = base.glyphs.filter(
    (g) => (g.asset?.liveSpines?.length ?? 0) > 0 && g.category === 'arabic_letters',
  );
  assert.ok(spineDonors.length >= 10, 'Starter demo should have live-spine Arabic donor glyphs');

  const extraGlyphs: GlyphDefinition[] = [];
  let donorIdx = 0;
  let nextUnicode = 0xe100; // Private Use Area slots so cmap is unique & clean

  // First fill any empty slots in base project with live-spine artwork from donors
  const filledBaseGlyphs = base.glyphs.map((g) => {
    if (
      g.productionName === 'space' ||
      (g.asset?.normalizedPathData?.length ?? 0) > 0 ||
      (g.components?.length ?? 0) > 0
    ) {
      return g;
    }
    const donor = spineDonors[donorIdx % spineDonors.length];
    donorIdx += 1;
    return {
      ...g,
      status: 'ready' as const,
      asset: donor.asset ? structuredClone(donor.asset) : null,
      metrics: { ...donor.metrics },
      anchors: donor.anchors.map((a) => ({ ...a })),
    };
  });

  // Ensure total outlined live-spine glyph count >= 156
  const currentOutlined = filledBaseGlyphs.filter(
    (g) =>
      g.productionName !== 'space' &&
      ((g.asset?.normalizedPathData?.length ?? 0) > 0 || (g.components?.length ?? 0) > 0),
  ).length;
  const needed = Math.max(0, 156 - currentOutlined);
  for (let i = 0; i < needed; i += 1) {
    const donor = spineDonors[i % spineDonors.length];
    const cp = nextUnicode + i;
    const unicodeStr = `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
    extraGlyphs.push({
      ...structuredClone(donor),
      id: `stress_glyph_${i}`,
      productionName: `stress_arab_${i}`,
      baseChar: String.fromCodePoint(cp),
      referenceDisplay: String.fromCodePoint(cp),
      unicode: unicodeStr,
      baseUnicode: unicodeStr,
      arabicName: `اختبار ${i}`,
      transliteration: `stress_${i}`,
      form: 'isolated',
      category: 'arabic_letters',
      status: 'ready',
    });
  }

  return {
    ...base,
    glyphs: [...filledBaseGlyphs, ...extraGlyphs],
  };
}

test('V6.1: enabling CNTR (Nib Contrast 0–100) generates 10 topologically compatible masters with measurable calligraphic contrast deltas and preserves manual overrides', () => {
  const base = createSampleDemoProject();
  const res = generateVariableMastersFromSpines(base, { enableContrastAxis: true });

  assert.equal(hasContrastAxis(res.variableFont), true);
  assert.equal(res.variableFont.axes.length, 2);
  assert.deepEqual(
    res.variableFont.axes.map((a) => a.tag),
    ['wght', 'CNTR'],
  );
  assert.equal(res.variableFont.masters.length, 10);
  assert.equal(res.variableFont.instances.length, 10);

  const validation = validateVariableFontConfig(res.variableFont);
  assert.equal(validation.ok, true, `Validation errors: ${validation.errors.join(', ')}`);

  assert.ok(res.summary.compatibleGlyphCount >= 20);
  assert.equal(
    res.summary.incompatibleGlyphIds.length,
    0,
    `Expected 0 incompatible glyphs across 10 masters, got: ${res.summary.incompatibleGlyphIds.join(', ')}`,
  );

  // Verify Monoline (CNTR=0) vs High Contrast (CNTR=100) produce genuinely distinct outlines on a live-spine glyph
  const sampleGlyph = res.project.glyphs.find(
    (g) => g.productionName === 'beh' && (g.asset?.liveSpines?.length ?? 0) > 0,
  );
  assert.ok(sampleGlyph, 'Expected live-spine beh glyph');

  const monoMaster = res.variableFont.masters.find((m) => m.id === CONTRAST_MASTER_IDS.monoline);
  const highMaster = res.variableFont.masters.find((m) => m.id === CONTRAST_MASTER_IDS.highContrast);
  assert.ok(monoMaster && highMaster);

  const monoLayer = monoMaster.glyphLayers[sampleGlyph.id];
  const highLayer = highMaster.glyphLayers[sampleGlyph.id];
  assert.ok(monoLayer?.normalizedPathData && highLayer?.normalizedPathData);
  assert.equal(
    monoLayer.normalizedPathData.length,
    highLayer.normalizedPathData.length,
    'Monoline and High Contrast layers must have identical contour counts',
  );
  assert.notEqual(
    monoLayer.normalizedPathData.join('|'),
    highLayer.normalizedPathData.join('|'),
    'CNTR=0 (Monoline) and CNTR=100 (High Contrast) must produce distinct calligraphic outlines',
  );

  // Toggling CNTR off preserves manual overrides on shared weight masters
  const boldMaster = res.variableFont.masters.find((m) => m.id === 'master_wght_700');
  assert.ok(boldMaster);
  const boldLayer = boldMaster.glyphLayers[sampleGlyph.id];
  assert.ok(boldLayer);
  boldLayer.source = 'manual_override';
  boldLayer.advanceWidth = 987;

  const toggledOff = generateVariableMastersFromSpines(res.project, {
    enableContrastAxis: false,
    preserveManualGlyphLayers: true,
  });
  assert.equal(hasContrastAxis(toggledOff.variableFont), false);
  assert.equal(toggledOff.variableFont.masters.length, 4);
  const keptBold = toggledOff.variableFont.masters.find((m) => m.id === 'master_wght_700');
  assert.equal(keptBold?.glyphLayers[sampleGlyph.id]?.advanceWidth, 987);
  assert.equal(keptBold?.glyphLayers[sampleGlyph.id]?.source, 'manual_override');
});

test('V6.2: 2-axis (wght + CNTR) Variable Font compiles valid OpenType 1.9 binary, clean STAT names, passes HarfBuzz WASM corner proofs, Smoke Gate, and multi-axis Webfont Kit', async () => {
  const base = createSampleDemoProject();
  const { project: twoAxisProject } = generateVariableMastersFromSpines(base, {
    enableContrastAxis: true,
  });

  const vfTtf = compileLocalVariableFont(twoAxisProject, { format: 'vf-ttf' });
  assert.equal(vfTtf.axisCount, 2);
  assert.equal(vfTtf.masterCount, 10);
  assert.equal(vfTtf.instanceCount, 10);
  assert.equal(vfTtf.staticFallbackGlyphCount, 0);
  assert.ok(vfTtf.variableGlyphCount >= 20);

  // SFNT checksums + opentype.js round-trip
  const checksums = verifySfntChecksums(vfTtf.bytes);
  assert.equal(checksums.valid, true, '2-axis VF-TTF SFNT checksums must be valid');
  const parsedOt = opentype.parse(vfTtf.arrayBuffer);
  assert.equal(parsedOt.glyphs.length, vfTtf.glyphCount);

  // Inspect fvar / avar / STAT / name / HVAR / MVAR / GDEF
  const sfnt = parseSfntContainer(vfTtf.bytes);
  const fvar = inspectFvarTableBinary(sfnt.tables.get('fvar')!);
  assert.equal(fvar.axisCount, 2);
  assert.deepEqual(
    fvar.axes.map((a) => a.tag),
    ['wght', 'CNTR'],
  );
  assert.equal(fvar.axes[1].minValue, 0);
  assert.equal(fvar.axes[1].defaultValue, 50);
  assert.equal(fvar.axes[1].maxValue, 100);
  assert.equal(fvar.instanceCount, 10);

  const avar = inspectAvarTableBinary(sfnt.tables.get('avar')!);
  assert.equal(avar.axisCount, 2);

  const nameTable = inspectNameTableBinary(sfnt.tables.get('name')!);
  const stat = inspectStatTableBinary(sfnt.tables.get('STAT')!);
  assert.equal(stat.designAxisCount, 2);
  assert.deepEqual(
    stat.designAxes.map((a) => a.tag),
    ['wght', 'CNTR'],
  );
  const cntrStatValues = stat.axisValues.filter((v) => v.axisIndex === 1);
  assert.equal(cntrStatValues.length, 3, 'CNTR axis should have 3 STAT values (0, 50, 100)');
  const cntrLabels = Object.fromEntries(
    cntrStatValues.map((v) => [Math.round(v.value), nameTable.entriesById[v.valueNameID]?.en]),
  );
  assert.deepEqual(cntrLabels, {
    0: 'Monoline',
    50: 'Normal',
    100: 'High Contrast',
  });
  const cntrDefaultStat = cntrStatValues.find((v) => Math.round(v.value) === 50);
  assert.ok(
    cntrDefaultStat && (cntrDefaultStat.flags & STAT_FLAG_ELIDABLE_AXIS_VALUE_NAME) !== 0,
    'CNTR=50 STAT value must carry ELIDABLE_AXIS_VALUE_NAME flag',
  );

  const hvar = inspectHvarTableBinary(sfnt.tables.get('HVAR')!);
  assert.equal(hvar.itemVariationStore.axisCount, 2);
  assert.equal(
    hvar.itemVariationStore.regionCount,
    9,
    '10 masters (1 default + 9 non-default) must produce 9 variation regions',
  );

  const mvar = inspectMvarTableBinary(sfnt.tables.get('MVAR')!);
  assert.equal(mvar.itemVariationStore.axisCount, 2);
  assert.equal(mvar.itemVariationStore.regionCount, 9);

  const gdef = inspectGdefTableBinary(sfnt.tables.get('GDEF')!);
  assert.equal(gdef.majorVersion, 1);
  assert.equal(gdef.minorVersion, 3);
  assert.ok((gdef.itemVariationStore?.subtables[0]?.itemCount ?? 0) > 0);

  // VF-WOFF2 round-trip
  const vfWoff2 = await compileLocalVariableFontAsync(twoAxisProject, { format: 'vf-woff2' });
  assert.equal(isWoff2Magic(vfWoff2.bytes), true);
  assert.ok(vfWoff2.bytes.byteLength < vfTtf.bytes.byteLength);
  const unpacked = await decodeWoff2ToSfnt(vfWoff2.bytes);
  assert.equal(parseSfntContainer(unpacked).tables.has('fvar'), true);

  // HarfBuzz WASM real shaping across all 2D corners
  const corners: Array<Record<string, number>> = [
    { wght: 300, CNTR: 50 },
    { wght: 400, CNTR: 50 },
    { wght: 900, CNTR: 50 },
    { wght: 400, CNTR: 0 },
    { wght: 400, CNTR: 100 },
    { wght: 900, CNTR: 100 },
  ];
  const shapedCorners = [];
  for (const coords of corners) {
    const res = await shapeTextWithLocalHarfBuzz(vfTtf.bytes, 'بسم', { variations: coords });
    assert.ok(res.glyphs.length >= 3);
    assert.equal(
      res.glyphs.some((g) => g.glyphId === 0 || g.glyphName === '.notdef'),
      false,
      `Corner ${JSON.stringify(coords)} must not produce .notdef`,
    );
    assert.ok(res.totalAdvanceWidth > 0);
    shapedCorners.push(res);
  }
  assert.ok(
    shapedCorners[2].totalAdvanceWidth > shapedCorners[0].totalAdvanceWidth,
    `Black (900) advance ${shapedCorners[2].totalAdvanceWidth} must exceed Light (300) advance ${shapedCorners[0].totalAdvanceWidth}`,
  );

  // Post-build Variable Font Smoke Gate on 2-axis binary
  const smoke = await runVariableFontSmokeAudit(
    vfTtf.bytes,
    twoAxisProject,
    (bytes, text, opts) => shapeTextWithLocalHarfBuzz(bytes, text, opts),
    { locale: 'en', formatLabel: 'VF-TTF' },
  );
  assert.equal(smoke.failCount, 0, `2-axis smoke gate failed: ${JSON.stringify(smoke.checks)}`);
  assert.equal(smoke.passCount, smoke.checks.length);
  const hbCheck = smoke.checks.find((c) => c.id === 'vf_hb_variations');
  assert.ok(hbCheck?.titleEn.includes('wght + CNTR'), 'Smoke gate must report both wght + CNTR');
  assert.ok(hbCheck?.detailEn.includes('CNTR'), 'Smoke gate detail must confirm CNTR corner proofs');

  // Multi-axis Webfont Kit
  const kit = await buildWebfontKitAsync(twoAxisProject, { includeVariableFont: true });
  assert.ok(kit.vfTtfResult && kit.vfWoff2Result);
  assert.match(kit.stylesheetCss, /wght 300–900, CNTR 0–100/);
  assert.match(kit.specimenHtml, /data-axis="wght"/);
  assert.match(kit.specimenHtml, /data-axis="CNTR"/);
  assert.match(kit.specimenHtml, /"wght" 400, "CNTR" 50/);
});

test('V6.3: 150+ glyph × 4 masters stress benchmark compiles under 2.5s with valid checksums and zero .notdef', async () => {
  const stressBase = build150PlusGlyphStressProject();
  const genStart = performance.now();
  const { project: stressProject, summary } = generateVariableMastersFromSpines(stressBase);
  const genMs = Math.round(performance.now() - genStart);

  assert.ok(summary.compatibleGlyphCount >= 150, `Expected >=150 compatible glyphs, got ${summary.compatibleGlyphCount}`);
  assert.equal(summary.incompatibleGlyphIds.length, 0);

  const ttfStart = performance.now();
  const vfTtf = compileLocalVariableFont(stressProject, { format: 'vf-ttf' });
  const ttfMs = Math.round(performance.now() - ttfStart);

  const woff2Start = performance.now();
  const vfWoff2 = await compileLocalVariableFontAsync(stressProject, { format: 'vf-woff2' });
  const woff2Ms = Math.round(performance.now() - woff2Start);

  assert.ok(vfTtf.outlinedCount >= 150, `Expected >=150 outlined glyphs, got ${vfTtf.outlinedCount}`);
  assert.ok(vfTtf.variableGlyphCount >= 150, `Expected >=150 variable glyphs, got ${vfTtf.variableGlyphCount}`);
  assert.equal(vfTtf.staticFallbackGlyphCount, 0);
  assert.ok(
    ttfMs < 2500,
    `150+ glyph VF-TTF compilation took ${ttfMs}ms, exceeding the 2500ms V6.3 performance target`,
  );

  assert.equal(verifySfntChecksums(vfTtf.bytes).valid, true);
  assert.equal(isWoff2Magic(vfWoff2.bytes), true);
  assert.ok(vfWoff2.bytes.byteLength < vfTtf.bytes.byteLength);

  const parsed = opentype.parse(vfTtf.arrayBuffer);
  assert.equal(parsed.glyphs.length, vfTtf.glyphCount);

  // Verify HarfBuzz WASM shaping on stress binary at Light 300 & Black 900
  for (const w of [300, 900]) {
    const shaped = await shapeTextWithLocalHarfBuzz(vfTtf.bytes, 'بسم', {
      variations: { wght: w },
    });
    assert.equal(
      shaped.glyphs.some((g) => g.glyphId === 0 || g.glyphName === '.notdef'),
      false,
      `150+ glyph stress binary must not emit .notdef at wght=${w}`,
    );
    assert.ok(shaped.totalAdvanceWidth > 0);
  }

  console.log(
    `[V6.3 Stress Benchmark] ${vfTtf.variableGlyphCount} variable glyphs × ${vfTtf.masterCount} masters: gen=${genMs}ms, vf-ttf=${ttfMs}ms (${(vfTtf.bytes.byteLength / 1024).toFixed(1)} KB), vf-woff2=${woff2Ms}ms (${(vfWoff2.bytes.byteLength / 1024).toFixed(1)} KB)`,
  );
});
