import assert from 'node:assert/strict';
import test from 'node:test';
import * as opentypeNamespace from 'opentype.js';
import { createFontCompilerWorkerClient, isAbortError } from '../../services/fontCompilerWorkerClient';
import { shapeTextWithLocalHarfBuzz } from '../../services/localHarfBuzzShaper';
import { createSampleDemoFontProject } from '../starterSampleProject';
import {
  buildAvarTable,
  buildFvarTable,
  inspectAvarTableBinary,
  inspectFvarTableBinary,
} from '../sfnt/fvarWriter';
import {
  buildGvarTable,
  inspectGvarTableBinary,
  packGvarDeltas,
  unpackGvarDeltas,
} from '../sfnt/gvarWriter';
import {
  buildHvarTable,
  buildMvarTable,
  inspectHvarTableBinary,
  inspectMvarTableBinary,
} from '../sfnt/hvarMvarWriter';
import { inspectNameTableBinary, patchNameTableForVariations } from '../sfnt/namePatcher';
import { parseSfntContainer, verifySfntChecksums } from '../sfnt/sfntContainer';
import {
  buildStatTable,
  inspectStatTableBinary,
  STAT_FLAG_ELIDABLE_AXIS_VALUE_NAME,
} from '../sfnt/statWriter';
import { decodeWoff2ToSfnt, isWoff2Magic } from '../sfnt/woff2Codec';
import { generateVariableMastersFromSpines } from './spineMasterGenerator';
import { createDefaultWeightVariableConfig } from './variableDesignSpace';
import {
  compileLocalVariableFont,
  compileLocalVariableFontAsync,
} from './variableFontCompiler';
import { buildMasterVariationRegions } from './variationMath';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

test('V3.1 — Binary round-trip for name patcher, fvar, avar, and STAT v1.2 tables', () => {
  const starter = createSampleDemoFontProject();
  const vfConfig = createDefaultWeightVariableConfig(starter.metrics, true);
  vfConfig.axes[0].axisMap = [
    { userValue: 300, designValue: 300 },
    { userValue: 400, designValue: 400 },
    { userValue: 600, designValue: 550 },
    { userValue: 900, designValue: 900 },
  ];

  // Start from an empty base name table buffer and patch it with Variable Font names
  const patchedName = patchNameTableForVariations(new Uint8Array(0), {
    variationsPostScriptPrefix: 'MaharifStarter',
    axes: vfConfig.axes.map((a) => ({ tag: a.tag, nameEn: a.nameEn, nameAr: a.nameAr })),
    instances: vfConfig.instances.map((i) => ({
      id: i.id,
      nameEn: i.nameEn,
      nameAr: i.nameAr,
      postScriptName: `MaharifStarter-${i.postScriptSuffix}`,
    })),
  });

  const inspectedName = inspectNameTableBinary(patchedName.tableBytes);
  assert.equal(inspectedName.format, 0);
  assert.equal(inspectedName.sortedCorrectly, true);
  assert.equal(inspectedName.entriesById[25]?.en, 'MaharifStarter');
  const wghtNameId = patchedName.axisNameIds['wght'];
  assert.ok(wghtNameId >= 256);
  assert.equal(inspectedName.entriesById[wghtNameId]?.en, 'Weight');
  assert.equal(inspectedName.entriesById[wghtNameId]?.ar, 'الوزن');

  // fvar round-trip
  const fvarBytes = buildFvarTable({
    axes: vfConfig.axes.map((a) => ({
      tag: a.tag,
      minValue: a.minValue,
      defaultValue: a.defaultValue,
      maxValue: a.maxValue,
      axisNameID: patchedName.axisNameIds[a.tag],
    })),
    instances: vfConfig.instances.map((i) => ({
      subfamilyNameID: patchedName.instanceSubfamilyNameIds[i.id],
      coordinates: [i.coordinates['wght']],
      postScriptNameID: patchedName.instancePostScriptNameIds[i.id],
    })),
  });
  const inspectedFvar = inspectFvarTableBinary(fvarBytes);
  assert.equal(inspectedFvar.majorVersion, 1);
  assert.equal(inspectedFvar.minorVersion, 0);
  assert.equal(inspectedFvar.reserved, 2);
  assert.equal(inspectedFvar.axisCount, 1);
  assert.equal(inspectedFvar.axisSize, 20);
  assert.equal(inspectedFvar.instanceCount, vfConfig.instances.length);
  assert.equal(inspectedFvar.axes[0].tag, 'wght');
  assert.equal(inspectedFvar.axes[0].minValue, 300);
  assert.equal(inspectedFvar.axes[0].defaultValue, 400);
  assert.equal(inspectedFvar.axes[0].maxValue, 900);
  assert.equal(inspectedFvar.instances[0].coordinates[0], 300);
  assert.equal(inspectedFvar.instances[inspectedFvar.instances.length - 1].coordinates[0], 900);

  // avar round-trip (mandatory -1, 0, +1 plus custom intermediate mapping 600->550)
  const avarBytes = buildAvarTable(vfConfig.axes);
  const inspectedAvar = inspectAvarTableBinary(avarBytes);
  assert.equal(inspectedAvar.majorVersion, 1);
  assert.equal(inspectedAvar.axisCount, 1);
  const segMap = inspectedAvar.segmentMaps[0];
  assert.equal(segMap.length, 4);
  assert.equal(segMap[0].fromCoordinate, -1);
  assert.equal(segMap[1].fromCoordinate, 0);
  assert.ok(Math.abs(segMap[2].fromCoordinate - 0.4) < 0.001);
  assert.ok(Math.abs(segMap[2].toCoordinate - 0.3) < 0.001);
  assert.equal(segMap[3].fromCoordinate, 1);

  // STAT v1.2 round-trip
  const statBytes = buildStatTable({
    designAxes: [{ tag: 'wght', axisNameID: wghtNameId, axisOrdering: 0 }],
    axisValues: vfConfig.instances.map((i) => ({
      axisIndex: 0,
      flags: i.coordinates['wght'] === 400 ? STAT_FLAG_ELIDABLE_AXIS_VALUE_NAME : 0,
      valueNameID: patchedName.instanceSubfamilyNameIds[i.id],
      value: i.coordinates['wght'],
    })),
    elidedFallbackNameID: patchedName.elidedFallbackNameId,
  });
  const inspectedStat = inspectStatTableBinary(statBytes);
  assert.equal(inspectedStat.majorVersion, 1);
  assert.equal(inspectedStat.minorVersion, 2);
  assert.equal(inspectedStat.designAxisCount, 1);
  assert.equal(inspectedStat.axisValueCount, vfConfig.instances.length);
  const regularAv = inspectedStat.axisValues.find((v) => v.value === 400);
  assert.equal(regularAv?.flags, STAT_FLAG_ELIDABLE_AXIS_VALUE_NAME);
});

test('V3.2 — gvar Packed Deltas RLE, 4 phantom points, and intermediate regions round-trip losslessly', () => {
  // Stress-test long zero runs (>64), int8 runs, int16 runs, and mixed signs
  const sampleDeltas: number[] = [
    ...new Array<number>(75).fill(0),
    -128,
    -42,
    1,
    127,
    -512,
    300,
    1024,
    0,
    0,
    -15,
    18,
    -32000,
    32000,
  ];
  const packed = packGvarDeltas(sampleDeltas);
  const unpacked = unpackGvarDeltas(packed, 0, sampleDeltas.length);
  assert.deepEqual(unpacked.deltas, sampleDeltas);
  assert.equal(unpacked.nextOffset, packed.length);

  // Build 4-master regions (300, 400 Default, 700 Intermediate, 900 Extreme)
  const starter = createSampleDemoFontProject();
  const vfConfig = createDefaultWeightVariableConfig(starter.metrics, true);
  const regions = buildMasterVariationRegions(vfConfig.axes, vfConfig.masters);
  assert.equal(regions.length, 3);

  const gvarBytes = buildGvarTable({
    axisCount: 1,
    regions,
    glyphs: [
      // gid 0: static .notdef (all zero deltas -> omitted)
      {
        outlinePointCount: 4,
        deltaXByRegion: regions.map(() => [0, 0, 0, 0]),
        deltaYByRegion: regions.map(() => [0, 0, 0, 0]),
        advanceWidthDeltaByRegion: [0, 0, 0],
      },
      // gid 1: variable glyph with 3 outline points + 4 phantom points
      {
        outlinePointCount: 3,
        deltaXByRegion: [
          [-10, 0, 12],
          [18, 0, -24],
          [240, -180, 42],
        ],
        deltaYByRegion: [
          [-6, 8, -4],
          [14, -12, 9],
          [22, -260, 15],
        ],
        advanceWidthDeltaByRegion: [-35, 62, 145],
      },
    ],
  });

  const inspected = inspectGvarTableBinary(gvarBytes);
  assert.equal(inspected.majorVersion, 1);
  assert.equal(inspected.axisCount, 1);
  assert.equal(inspected.glyphCount, 2);
  assert.equal(inspected.nonEmptyGlyphCount, 1);

  assert.equal(inspected.decodeGlyph(0, 4).length, 0);
  const gid1Tuples = inspected.decodeGlyph(1, 3);
  assert.equal(gid1Tuples.length, 3);

  // Region 0 (Light -1.0): implied start=-1, end=0 -> NO intermediate tuples
  assert.equal(gid1Tuples[0].peakTuple[0], -1);
  assert.equal(gid1Tuples[0].intermediateStartTuple, null);
  assert.deepEqual(gid1Tuples[0].deltasX, [-10, 0, 12, 0, -35, 0, 0]);
  assert.deepEqual(gid1Tuples[0].deltasY, [-6, 8, -4, 0, 0, 0, 0]);

  // Region 1 (Bold 0.6): intermediate start=0, end=1 -> MUST have intermediate tuples
  assert.ok(Math.abs(gid1Tuples[1].peakTuple[0] - 0.6) < 0.001);
  assert.ok(gid1Tuples[1].intermediateStartTuple !== null);
  assert.equal(gid1Tuples[1].intermediateStartTuple![0], 0);
  assert.equal(gid1Tuples[1].intermediateEndTuple![0], 1);
  assert.deepEqual(gid1Tuples[1].deltasX, [18, 0, -24, 0, 62, 0, 0]);

  // Region 2 (Black 1.0): intermediate start=0.6, end=1.0 -> MUST have intermediate tuples
  assert.equal(gid1Tuples[2].peakTuple[0], 1);
  assert.ok(gid1Tuples[2].intermediateStartTuple !== null);
  assert.ok(Math.abs(gid1Tuples[2].intermediateStartTuple![0] - 0.6) < 0.001);
  assert.equal(gid1Tuples[2].intermediateEndTuple![0], 1);
  assert.deepEqual(gid1Tuples[2].deltasX, [240, -180, 42, 0, 145, 0, 0]);
  assert.deepEqual(gid1Tuples[2].deltasY, [22, -260, 15, 0, 0, 0, 0]);
});

test('V3.3 — ItemVariationStore, HVAR, and MVAR binary writers round-trip wide/narrow columns & sorted tags', () => {
  const starter = createSampleDemoFontProject();
  const vfConfig = createDefaultWeightVariableConfig(starter.metrics, true);
  const regions = buildMasterVariationRegions(vfConfig.axes, vfConfig.masters);

  const hvarBytes = buildHvarTable({
    axisCount: 1,
    regions,
    advanceWidthDeltasByGlyph: [
      [0, 0, 0],
      [-28, 44, 195], // column 2 requires int16 (>127), cols 0 & 1 fit in int8
    ],
    lsbDeltasByGlyph: [
      [0, 0, 0],
      [4, -8, -14],
    ],
  });
  const inspectedHvar = inspectHvarTableBinary(hvarBytes);
  assert.equal(inspectedHvar.majorVersion, 1);
  assert.equal(inspectedHvar.advanceWidthMappingOffset, 0);
  assert.ok(inspectedHvar.lsbMappingOffset > 0);
  assert.equal(inspectedHvar.itemVariationStore.regionCount, 3);
  assert.equal(inspectedHvar.itemVariationStore.subtables.length, 2);

  // Verify wide column (region 2) was promoted to wordDeltaCount=1 and values match
  const advSub = inspectedHvar.itemVariationStore.subtables[0];
  assert.equal(advSub.wordDeltaCount, 1);
  const colByRegion = new Map(advSub.regionIndexes.map((r, idx) => [r, idx]));
  assert.equal(advSub.deltaSets[1][colByRegion.get(0)!], -28);
  assert.equal(advSub.deltaSets[1][colByRegion.get(1)!], 44);
  assert.equal(advSub.deltaSets[1][colByRegion.get(2)!], 195);

  const mvarBytes = buildMvarTable({
    axisCount: 1,
    regions,
    records: [
      { tag: 'xhgt', deltasByRegion: [-8, 12, 22] },
      { tag: 'hasc', deltasByRegion: [-10, 15, 25] },
      { tag: 'cpht', deltasByRegion: [-6, 10, 18] },
      { tag: 'hdsc', deltasByRegion: [6, -12, -20] },
    ],
  });
  const inspectedMvar = inspectMvarTableBinary(mvarBytes);
  assert.equal(inspectedMvar.majorVersion, 1);
  assert.deepEqual(
    inspectedMvar.records.map((r) => r.tag),
    ['cpht', 'hasc', 'hdsc', 'xhgt'],
  );
});

test('V3.4 — Compiles Maharif Starter into valid VF .ttf & VF .woff2 verified by checksums, opentype.js, and HarfBuzz WASM at wght 300/400/550/700/900', async () => {
  const starter = createSampleDemoFontProject();
  const { project: withMasters } = generateVariableMastersFromSpines(starter);

  const vfTtf = compileLocalVariableFont(withMasters, { format: 'vf-ttf' });
  const vfWoff2 = await compileLocalVariableFontAsync(withMasters, { format: 'vf-woff2' });

  // 1. Verify ALL required SFNT + Variable Font tables exist and checksums pass 100%
  const requiredTables = [
    'glyf',
    'loca',
    'cmap',
    'GDEF',
    'GSUB',
    'GPOS',
    'fvar',
    'avar',
    'STAT',
    'gvar',
    'HVAR',
    'MVAR',
    'name',
    'head',
    'hhea',
    'hmtx',
    'maxp',
    'OS/2',
    'post',
  ];
  for (const tag of requiredTables) {
    assert.ok(vfTtf.tables.includes(tag), `Compiled VF .ttf is missing required table "${tag}"`);
  }
  const checksumCheck = verifySfntChecksums(vfTtf.bytes);
  assert.equal(checksumCheck.valid, true, 'VF .ttf SFNT checksums and head adjustment must be valid');
  assert.equal(vfTtf.staticFallbackGlyphCount, 0);
  assert.ok(vfTtf.variableGlyphCount >= 55);
  assert.equal(vfTtf.axisCount, 1);
  assert.equal(vfTtf.masterCount, 4);
  assert.equal(vfTtf.instanceCount, 6);

  // 2. Verify opentype.js parses VF .ttf & its fvar table cleanly
  const parsedOt = opentype.parse(vfTtf.arrayBuffer);
  assert.equal(parsedOt.glyphs.length, vfTtf.glyphCount);
  const otFvar = (parsedOt.tables as unknown as {
    fvar?: { axes?: Array<{ tag: string; minValue: number; defaultValue: number; maxValue: number }>; instances?: unknown[] };
  }).fvar;
  assert.ok(otFvar && Array.isArray(otFvar.axes), 'opentype.js must parse fvar table');
  assert.equal(otFvar.axes.length, 1);
  assert.equal(otFvar.axes[0].tag, 'wght');
  assert.equal(otFvar.axes[0].minValue, 300);
  assert.equal(otFvar.axes[0].defaultValue, 400);
  assert.equal(otFvar.axes[0].maxValue, 900);
  assert.equal(otFvar.instances?.length, 6);

  // 3. Verify REAL HarfBuzz WASM shaping at wght = 300, 400, 550, 700, 900
  const arabicSample = 'مرحبا محارف';
  const shape300 = await shapeTextWithLocalHarfBuzz(vfTtf.bytes, arabicSample, {
    variations: { wght: 300 },
    includeGlyphExtents: true,
  });
  const shape400 = await shapeTextWithLocalHarfBuzz(vfTtf.bytes, arabicSample, {
    variations: { wght: 400 },
    includeGlyphExtents: true,
  });
  const shape550 = await shapeTextWithLocalHarfBuzz(vfTtf.bytes, arabicSample, {
    variations: { wght: 550 },
    includeGlyphExtents: true,
  });
  const shape700 = await shapeTextWithLocalHarfBuzz(vfTtf.bytes, arabicSample, {
    variations: { wght: 700 },
    includeGlyphExtents: true,
  });
  const shape900 = await shapeTextWithLocalHarfBuzz(vfTtf.bytes, arabicSample, {
    variations: { wght: 900 },
    includeGlyphExtents: true,
  });

  // No .notdef glyphs anywhere
  for (const shaped of [shape300, shape400, shape550, shape700, shape900]) {
    assert.ok(shaped.glyphs.length >= 6);
    assert.equal(
      shaped.glyphs.some((g) => g.glyphId === 0),
      false,
      'HarfBuzz shaping of Arabic sample should contain zero .notdef glyphs',
    );
  }

  // Real HVAR + gvar phantom-point advanceWidth scaling across all weights!
  assert.ok(
    shape300.totalAdvanceWidth < shape400.totalAdvanceWidth &&
      shape400.totalAdvanceWidth < shape550.totalAdvanceWidth &&
      shape550.totalAdvanceWidth < shape700.totalAdvanceWidth &&
      shape700.totalAdvanceWidth < shape900.totalAdvanceWidth,
    `Expected monotonic totalAdvanceWidth across wght 300..900, got: 300=${shape300.totalAdvanceWidth}, 400=${shape400.totalAdvanceWidth}, 550=${shape550.totalAdvanceWidth}, 700=${shape700.totalAdvanceWidth}, 900=${shape900.totalAdvanceWidth}`,
  );

  // Real gvar outline geometry growth evaluated by HarfBuzz WASM (sum of glyph bbox widths)
  const sumExtentWidth = (res: typeof shape400) =>
    res.glyphs.reduce((acc, g) => acc + Math.abs(g.extents?.width ?? 0), 0);
  const w300 = sumExtentWidth(shape300);
  const w400 = sumExtentWidth(shape400);
  const w700 = sumExtentWidth(shape700);
  const w900 = sumExtentWidth(shape900);
  assert.ok(
    w300 < w400 && w400 < w700 && w700 < w900,
    `Expected monotonic HarfBuzz gvar glyph extent widths across 300..900, got: 300=${w300}, 400=${w400}, 700=${w700}, 900=${w900}`,
  );

  // 4. Verify WOFF2 Brotli compression preserves ALL Variable Font tables & identical HarfBuzz shaping
  assert.equal(isWoff2Magic(vfWoff2.bytes), true);
  assert.ok(
    vfWoff2.bytes.byteLength < vfTtf.bytes.byteLength,
    `Expected VF WOFF2 (${vfWoff2.bytes.byteLength}B) smaller than VF TTF (${vfTtf.bytes.byteLength}B)`,
  );
  const decompressedSfnt = await decodeWoff2ToSfnt(vfWoff2.bytes);
  const parsedWoff2Sfnt = parseSfntContainer(decompressedSfnt);
  for (const tag of ['fvar', 'avar', 'STAT', 'gvar', 'HVAR', 'MVAR', 'GSUB', 'GPOS', 'GDEF']) {
    assert.ok(parsedWoff2Sfnt.tables.has(tag), `WOFF2 round-trip lost table "${tag}"`);
  }

  const woff2Shape900 = await shapeTextWithLocalHarfBuzz(vfWoff2.bytes, arabicSample, {
    variations: { wght: 900 },
    includeGlyphExtents: true,
  });
  assert.equal(woff2Shape900.totalAdvanceWidth, shape900.totalAdvanceWidth);
  assert.deepEqual(
    woff2Shape900.glyphs.map((g) => g.glyphId),
    shape900.glyphs.map((g) => g.glyphId),
  );
  assert.equal(sumExtentWidth(woff2Shape900), w900);
});

test('V3.4 — Font compiler worker client compiles Variable Font in fallback mode and honors AbortSignal', async () => {
  const starter = createSampleDemoFontProject();
  const client = createFontCompilerWorkerClient({ createWorker: null });

  const aborted = new AbortController();
  aborted.abort();
  await assert.rejects(
    () => client.compileVariableFont(starter, { format: 'vf-ttf' }, aborted.signal),
    (err: unknown) => isAbortError(err),
  );

  const compiled = await client.compileVariableFont(starter, { format: 'vf-ttf' });
  assert.equal(compiled.format, 'vf-ttf');
  assert.ok(compiled.tables.includes('fvar'));
  assert.ok(compiled.tables.includes('gvar'));
  assert.ok(compiled.tables.includes('HVAR'));
  assert.ok(compiled.tables.includes('STAT'));
});
