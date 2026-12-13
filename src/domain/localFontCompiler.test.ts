import test from 'node:test';
import assert from 'node:assert/strict';
import * as opentypeNamespace from 'opentype.js';
import { inspectFontBinary } from './fontBinaryImporter';
import { compileLocalFont, parseUnicodeCodePoint } from './localFontCompiler';
import { computeSubpathSignedArea, parseSubpaths } from './pathGeometry';
import { createStarterProject } from './projectFactory';
import {
  inspectGposTableBinary,
  inspectGsubTableBinary,
  parseSfntContainer,
  unpackWoff1ToSfnt,
  verifySfntChecksums,
} from './sfntTableWriters';
import { inspectAndNormalizeSvg } from './svgImporter';
import type { FontProject } from './types';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

function createCompiledTestProject(): FontProject {
  const project = createStarterProject();
  project.metadata.familyName = 'Maharif Test';
  project.metadata.styleName = 'Regular';

  const rectSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 120 140 C 120 140 360 140 360 220 L 360 760 L 120 760 Z"/></svg>';
  const markSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 100 620 L 260 700 L 220 760 L 80 680 Z"/></svg>';

  const applySample = (productionName: string, advanceWidth: number, isMark = false) => {
    const slot = project.glyphs.find((g) => g.productionName === productionName);
    assert.ok(slot, `Expected slot "${productionName}" in starter project`);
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

  const alef = applySample('alef', 420);
  applySample('alef.fina', 430);
  const beh = applySample('beh', 680);
  const behInit = applySample('beh.init', 540);
  applySample('lam', 560);
  applySample('lam.init', 520);
  applySample('lam.medi', 500);
  applySample('lam_alef', 760);
  applySample('lam_alef.fina', 780);
  const fatha = applySample('fatha', 0, true);
  const kasra = applySample('kasra', 0, true);
  const shadda = applySample('shadda', 0, true);

  // Base + mark anchors + cursive entry/exit anchors
  alef.anchors = [
    { id: 'anc_alef_top', name: 'top', anchorClass: 'top', x: 210, y: 780 },
    { id: 'anc_alef_bot', name: 'bottom', anchorClass: 'bottom', x: 210, y: -60 },
  ];
  beh.anchors = [
    { id: 'anc_beh_top', name: 'top', anchorClass: 'top', x: 340, y: 540 },
    { id: 'anc_beh_bot', name: 'bottom', anchorClass: 'bottom', x: 340, y: -120 },
  ];
  behInit.anchors = [
    { id: 'anc_behinit_top', name: 'top', anchorClass: 'top', x: 280, y: 540 },
    { id: 'anc_behinit_entry', name: 'entry', anchorClass: 'entry', x: 520, y: 0 },
    { id: 'anc_behinit_exit', name: 'exit', anchorClass: 'exit', x: 20, y: 0 },
  ];
  fatha.anchors = [{ id: 'anc_fatha_mt', name: '_top', anchorClass: 'mark_top', x: 160, y: 600 }];
  kasra.anchors = [{ id: 'anc_kasra_mb', name: '_bottom', anchorClass: 'mark_bottom', x: 160, y: -40 }];
  shadda.anchors = [
    { id: 'anc_shadda_mt', name: '_top', anchorClass: 'mark_top', x: 160, y: 590 },
    { id: 'anc_shadda_top', name: 'top', anchorClass: 'top', x: 160, y: 740 },
  ];

  project.shapingConfig.enableMarkToBase = true;
  project.shapingConfig.enableMarkToMark = true;
  project.shapingConfig.enableCursiveAttachment = true;

  project.kerningClasses = [
    { id: 'kc_alefs', name: '@alefs', members: ['alef', 'alef.fina'] },
  ];
  project.kerningPairs = [
    { id: 'kern_alef__beh', rightGlyph: 'alef', leftGlyph: 'beh', value: -65 },
    { id: 'kern_alefs__lam_init', rightGlyph: '@alefs', leftGlyph: 'lam.init', value: -40 },
  ];

  return project;
}

test('compileLocalFont generates valid .otf with GDEF, GPOS (kern/mark/mkmk/curs), kern, GSUB, and valid checksums', async () => {
  const project = createCompiledTestProject();
  const built = compileLocalFont(project, { format: 'otf' });

  assert.equal(built.format, 'otf');
  assert.ok(built.filename.endsWith('-local.otf'));
  assert.equal(String.fromCharCode(...built.bytes.slice(0, 4)), 'OTTO');
  assert.equal(built.hasGdef, true);
  assert.equal(built.hasGpos, true);
  assert.equal(built.hasLegacyKern, true);
  assert.deepEqual(built.gpos.features, ['curs', 'kern', 'mark', 'mkmk']);
  assert.ok(built.tables.includes('GDEF'));
  assert.ok(built.tables.includes('GPOS'));
  assert.ok(built.tables.includes('GSUB'));
  assert.ok(built.tables.includes('kern'));

  const check = verifySfntChecksums(built.bytes);
  assert.equal(check.valid, true, 'OTF SFNT table checksums and head.checkSumAdjustment must validate');

  const sfntParsed = parseSfntContainer(built.bytes);
  const gposInspect = inspectGposTableBinary(sfntParsed.tables.get('GPOS')!);
  assert.deepEqual(gposInspect.features, ['curs', 'kern', 'mark', 'mkmk']);
  assert.equal(gposInspect.markSubtableSummary?.classCount, 2);
  assert.ok((gposInspect.markSubtableSummary?.baseCount ?? 0) >= 3);
  assert.ok((gposInspect.markSubtableSummary?.markCount ?? 0) >= 3);
  assert.equal(gposInspect.mkmkSubtableSummary?.mark2Count, 1);

  const gsubInspect = inspectGsubTableBinary(sfntParsed.tables.get('GSUB')!);
  for (const tag of ['isol', 'init', 'medi', 'fina', 'rlig']) {
    const feat = gsubInspect.features.find((f) => f.tag === tag);
    assert.ok(feat, `GSUB must contain Arabic feature "${tag}"`);
    assert.ok(feat.lookupIndices.length > 0, `Feature "${tag}" must reference at least one lookup`);
    for (const lkIdx of feat.lookupIndices) {
      assert.equal(
        gsubInspect.lookups[lkIdx]?.lookupFlag & 0x0008,
        0x0008,
        `GSUB lookup ${lkIdx} for "${tag}" must set IgnoreMarks (0x0008)`,
      );
    }
  }

  // Parse with opentype.js and verify GDEF/GPOS/kern/GSUB
  const otFont = opentype.parse(built.arrayBuffer);
  assert.equal(otFont.outlinesFormat, 'cff');
  assert.ok(otFont.tables.gdef, 'opentype.js must parse GDEF table cleanly');
  assert.ok(otFont.tables.gpos, 'opentype.js must parse GPOS table cleanly');

  // Round-trip back into fontBinaryImporter
  const reimported = await inspectFontBinary(built.arrayBuffer, built.filename);
  assert.equal(reimported.ok, true);
  assert.equal(reimported.outlineFormat, 'cff');
  assert.ok(reimported.detectedFeatures.includes('init'));
  assert.ok(reimported.detectedFeatures.includes('rlig'));
  assert.ok(reimported.detectedFeatures.includes('kern'));
  const kernAlefBeh = reimported.kerningPairs.find(
    (p) => p.rightGlyph === 'alef' && p.leftGlyph === 'beh',
  );
  assert.equal(kernAlefBeh?.value, -65);
  const kernAlefFinaLamInit = reimported.kerningPairs.find(
    (p) => p.rightGlyph === 'alef.fina' && p.leftGlyph === 'lam.init',
  );
  assert.equal(kernAlefFinaLamInit?.value, -40);
});

test('compileLocalFont generates valid TrueType .ttf with glyf/loca/maxp/post v2 and round-trips through fontBinaryImporter', async () => {
  const project = createCompiledTestProject();
  const built = compileLocalFont(project, { format: 'ttf' });

  assert.equal(built.format, 'ttf');
  assert.ok(built.filename.endsWith('-local.ttf'));
  assert.deepEqual(Array.from(built.bytes.slice(0, 4)), [0x00, 0x01, 0x00, 0x00]);
  assert.ok(built.tables.includes('glyf'));
  assert.ok(built.tables.includes('loca'));
  assert.ok(built.tables.includes('maxp'));
  assert.ok(built.tables.includes('post'));
  assert.ok(built.tables.includes('GDEF'));
  assert.ok(built.tables.includes('GPOS'));
  assert.equal(built.tables.includes('CFF '), false);

  const check = verifySfntChecksums(built.bytes);
  assert.equal(check.valid, true, 'TTF SFNT table checksums and head.checkSumAdjustment must validate');

  const otFont = opentype.parse(built.arrayBuffer);
  assert.equal(otFont.outlinesFormat, 'truetype');
  assert.equal(otFont.tables.maxp.version, 1);
  assert.equal(otFont.tables.post.version, 2);
  const behIdx = otFont.charToGlyphIndex('\u0628');
  assert.ok(behIdx > 0);
  const behGlyph = otFont.glyphs.get(behIdx);
  assert.ok(behGlyph.path.commands.length >= 4);

  // Round-trip inspectFontBinary on TTF
  const reimported = await inspectFontBinary(built.arrayBuffer, built.filename);
  assert.equal(reimported.ok, true);
  assert.equal(reimported.outlineFormat, 'truetype');
  assert.ok(reimported.matchedGlyphs.some((g) => g.productionName === 'beh.init'));
  assert.ok(reimported.matchedGlyphs.some((g) => g.productionName === 'lam_alef.fina'));
  const kernAlefBeh = reimported.kerningPairs.find(
    (p) => p.rightGlyph === 'alef' && p.leftGlyph === 'beh',
  );
  assert.equal(kernAlefBeh?.value, -65);
});

test('compileLocalFont generates valid compressed .woff container wrapping SFNT with GDEF/GPOS', async () => {
  const project = createCompiledTestProject();
  const built = compileLocalFont(project, { format: 'woff' });

  assert.equal(built.format, 'woff');
  assert.ok(built.filename.endsWith('-local.woff'));
  assert.equal(String.fromCharCode(...built.bytes.slice(0, 4)), 'wOFF');

  const unpackedSfnt = unpackWoff1ToSfnt(built.bytes);
  const check = verifySfntChecksums(unpackedSfnt);
  assert.equal(check.valid, true);

  const otFont = opentype.parse(built.arrayBuffer);
  assert.equal(otFont.outlinesFormat, 'truetype');
  assert.ok(otFont.tables.gdef);
  assert.ok(otFont.tables.gpos);

  const reimported = await inspectFontBinary(built.arrayBuffer, built.filename);
  assert.equal(reimported.ok, true);
  assert.ok(reimported.detectedFeatures.includes('kern'));
});

test('compileLocalFont emits rlig [lam.init, alef] -> lam_alef fallback when alef.fina is missing and preserves IgnoreMarks on TTF GSUB', () => {
  const project = createStarterProject();
  const rectSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 120 140 L 360 140 L 360 760 L 120 760 Z"/></svg>';

  for (const name of ['alef', 'lam', 'lam.init', 'lam_alef']) {
    const slot = project.glyphs.find((g) => g.productionName === name);
    assert.ok(slot, `Expected slot "${name}"`);
    const analysis = inspectAndNormalizeSvg(rectSvg, slot, project.metrics);
    assert.equal(analysis.ok, true);
    slot.asset = {
      id: `asset_${name}`,
      originalFilename: `${name}.svg`,
      importedAt: new Date().toISOString(),
      rawSvg: rectSvg,
      normalizedPathData: analysis.normalizedPathData,
      fillRule: 'nonzero',
      viewBox: analysis.viewBox,
      boundsInFontUnits: analysis.boundsInFontUnits!,
      warnings: [],
    };
    slot.metrics.advanceWidth = 520;
    slot.status = 'ready';
  }

  // Deliberately ensure alef.fina has no artwork
  const alefFina = project.glyphs.find((g) => g.productionName === 'alef.fina');
  if (alefFina) alefFina.asset = null;

  const built = compileLocalFont(project, { format: 'ttf' });
  const sfntParsed = parseSfntContainer(built.bytes);
  const gsubInspect = inspectGsubTableBinary(sfntParsed.tables.get('GSUB')!);

  for (const tag of ['isol', 'init', 'rlig']) {
    const feat = gsubInspect.features.find((f) => f.tag === tag);
    assert.ok(feat, `TTF GSUB must contain feature "${tag}"`);
    for (const lkIdx of feat.lookupIndices) {
      assert.equal(
        gsubInspect.lookups[lkIdx]?.lookupFlag & 0x0008,
        0x0008,
        `TTF GSUB lookup ${lkIdx} for "${tag}" must keep IgnoreMarks (0x0008)`,
      );
    }
  }

  const otFont = opentype.parse(built.arrayBuffer);
  const nameToIndex = new Map<string, number>();
  for (let i = 0; i < otFont.glyphs.length; i += 1) {
    const g = otFont.glyphs.get(i);
    if (g.name) nameToIndex.set(g.name, i);
  }
  const lamInitIdx = nameToIndex.get('lam.init');
  const alefIdx = nameToIndex.get('alef');
  const lamAlefIdx = nameToIndex.get('lam_alef');
  assert.ok(lamInitIdx && alefIdx && lamAlefIdx);

  const substitution = otFont.substitution as unknown as {
    getLigatures: (
      feature: string,
      script: string,
      language: string,
    ) => Array<{ sub: number[]; by: number }>;
  };
  const rligRules = substitution.getLigatures('rlig', 'arab', 'dflt');
  assert.ok(
    rligRules.some(
      (rule) =>
        rule.by === lamAlefIdx &&
        rule.sub.length === 2 &&
        rule.sub[0] === lamInitIdx &&
        rule.sub[1] === alefIdx,
    ),
    'rlig must include [lam.init, alef] -> lam_alef fallback when alef.fina is not outlined',
  );
});

test('compileLocalFont emits both [lam.init, alef.fina] and [lam.init, alef] rlig rules when alef.fina exists', () => {
  const project = createCompiledTestProject();
  const built = compileLocalFont(project, { format: 'otf' });
  const otFont = opentype.parse(built.arrayBuffer);

  const nameToIndex = new Map<string, number>();
  for (let i = 0; i < otFont.glyphs.length; i += 1) {
    const g = otFont.glyphs.get(i);
    if (g.name) nameToIndex.set(g.name, i);
  }
  const lamInitIdx = nameToIndex.get('lam.init');
  const alefIdx = nameToIndex.get('alef');
  const alefFinaIdx = nameToIndex.get('alef.fina');
  const lamAlefIdx = nameToIndex.get('lam_alef');
  assert.ok(lamInitIdx && alefIdx && alefFinaIdx && lamAlefIdx);

  const substitution = otFont.substitution as unknown as {
    getLigatures: (
      feature: string,
      script: string,
      language: string,
    ) => Array<{ sub: number[]; by: number }>;
  };
  const rligRules = substitution.getLigatures('rlig', 'arab', 'dflt');

  assert.ok(
    rligRules.some(
      (rule) =>
        rule.by === lamAlefIdx &&
        rule.sub.length === 2 &&
        rule.sub[0] === lamInitIdx &&
        rule.sub[1] === alefFinaIdx,
    ),
  );
  assert.ok(
    rligRules.some(
      (rule) =>
        rule.by === lamAlefIdx &&
        rule.sub.length === 2 &&
        rule.sub[0] === lamInitIdx &&
        rule.sub[1] === alefIdx,
    ),
  );
});

test('parseUnicodeCodePoint and empty starter OTF compilation handle edge cases cleanly', () => {
  assert.equal(parseUnicodeCodePoint('U+0627'), 0x0627);
  assert.equal(parseUnicodeCodePoint('U+0628'), 0x0628);
  assert.equal(parseUnicodeCodePoint(null), undefined);
  assert.equal(parseUnicodeCodePoint('invalid'), undefined);

  const emptyProject = createStarterProject();
  const built = compileLocalFont(emptyProject, { format: 'otf' });
  assert.equal(String.fromCharCode(...built.bytes.slice(0, 4)), 'OTTO');
  assert.equal(built.outlinedCount, 0);
  const parsed = opentype.parse(built.arrayBuffer);
  assert.ok(parsed.charToGlyphIndex(' ') > 0);
});

test('compileLocalFont .otf writes accurate hmtx leftSideBearing matching CFF outline xMin and .ttf', () => {
  const project = createStarterProject();

  const applyBox = (
    name: string,
    xMin: number,
    width: number,
    advanceWidth: number,
  ) => {
    const slot = project.glyphs.find((g) => g.productionName === name)!;
    const d = `M ${xMin} 0 L ${xMin + width} 0 L ${xMin + width} 600 L ${xMin} 600 Z`;
    slot.asset = {
      id: `asset_${name}`,
      originalFilename: `${name}.svg`,
      importedAt: new Date().toISOString(),
      rawSvg: `<svg viewBox="0 0 1000 1000"><path d="${d}"/></svg>`,
      normalizedPathData: [d],
      fillRule: 'nonzero',
      viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
      boundsInFontUnits: { minX: xMin, minY: 0, maxX: xMin + width, maxY: 600, width, height: 600 },
      warnings: [],
    };
    slot.metrics = {
      ...slot.metrics,
      advanceWidth,
      leftSideBearing: xMin,
      rightSideBearing: advanceWidth - (xMin + width),
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
    };
    slot.status = 'ready';
  };

  applyBox('alef', 85, 110, 280);
  applyBox('beh.init', -25, 290, 270);
  applyBox('fatha', -60, 120, 0);

  const otf = compileLocalFont(project, { format: 'otf' });
  const ttf = compileLocalFont(project, { format: 'ttf' });

  const parsedOtf = opentype.parse(otf.arrayBuffer);
  const parsedTtf = opentype.parse(ttf.arrayBuffer);

  const getGlyphByName = (font: opentypeNamespace.Font, target: string) => {
    for (let i = 0; i < font.glyphs.length; i += 1) {
      const g = font.glyphs.get(i);
      if (g.name === target) return g;
    }
    return undefined;
  };

  for (const [name, expectedLsb] of [
    ['alef', 85],
    ['beh.init', -25],
    ['fatha', -60],
    ['space', 0],
  ] as const) {
    const go = getGlyphByName(parsedOtf, name);
    const gt = getGlyphByName(parsedTtf, name);
    assert.ok(go, `OTF must include ${name}`);
    assert.ok(gt, `TTF must include ${name}`);
    assert.equal(go.leftSideBearing, expectedLsb, `OTF ${name} hmtx.lsb must equal ${expectedLsb}`);
    assert.equal(gt.leftSideBearing, expectedLsb, `TTF ${name} hmtx.lsb must equal ${expectedLsb}`);
  }
});

test('compileLocalFont aligns partially overlapping opposing contours in both OTF and TTF and sets TTF OVERLAP_SIMPLE (0x40)', () => {
  const project = createStarterProject();
  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  // Outer stroke A (CCW) + partially overlapping outer stroke B (CW, starting inside A at 180,120) + degenerate open fragment
  const strokeA_CCW = 'M 60 0 L 280 0 L 280 420 L 60 420 Z';
  const strokeB_CW = 'M 180 120 L 180 280 L 460 280 L 460 120'; // deliberately unclosed AND CW!
  const degenerateLine = 'M 0 0 L 100 0';

  beh.asset = {
    id: 'asset_beh_overlap',
    originalFilename: 'beh-overlap.svg',
    importedAt: new Date().toISOString(),
    rawSvg: '<svg viewBox="0 0 1000 1000"></svg>',
    normalizedPathData: [strokeA_CCW, strokeB_CW, degenerateLine],
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
    boundsInFontUnits: { minX: 60, minY: 0, maxX: 460, maxY: 420, width: 400, height: 420 },
    warnings: [],
  };
  beh.metrics = {
    ...beh.metrics,
    advanceWidth: 520,
    offsetX: 0,
    offsetY: 0,
    scaleX: 1,
    scaleY: 1,
  };
  beh.status = 'ready';

  // 1. OTF (CFF): with removeOverlapsOnExport=false, degenerate open fragment dropped, unclosed strokeB closed & flipped to CCW
  const otf = compileLocalFont(project, { format: 'otf', removeOverlapsOnExport: false });
  assert.equal(verifySfntChecksums(otf.bytes).valid, true);
  const otfFont = opentype.parse(otf.arrayBuffer);
  const otfBeh = otfFont.glyphs.get(otfFont.charToGlyphIndex('\u0628'));
  const otfSubpaths = parseSubpaths(otfBeh.path.toPathData(2));
  assert.equal(otfSubpaths.length, 2, 'OTF must export 2 closed outer contours and drop degenerate fragment');
  for (const sp of otfSubpaths) {
    assert.ok(computeSubpathSignedArea(sp) > 0, 'Both overlapping OTF outer contours must align CCW');
  }

  // 2. TTF: both contours aligned CW, AND glyf first point flag sets OVERLAP_SIMPLE (0x40)
  const ttf = compileLocalFont(project, { format: 'ttf', removeOverlapsOnExport: false });
  assert.equal(verifySfntChecksums(ttf.bytes).valid, true);
  const ttfFont = opentype.parse(ttf.arrayBuffer);
  const behIdx = ttfFont.charToGlyphIndex('\u0628');
  const ttfBeh = ttfFont.glyphs.get(behIdx);
  const ttfSubpaths = parseSubpaths(ttfBeh.path.toPathData(2));
  assert.equal(ttfSubpaths.length, 2, 'TTF must export 2 closed outer contours');
  for (const sp of ttfSubpaths) {
    assert.ok(computeSubpathSignedArea(sp) < 0, 'Both overlapping TTF outer contours must align CW');
  }

  const sfnt = parseSfntContainer(ttf.bytes);
  const head = sfnt.tables.get('head')!;
  const loca = sfnt.tables.get('loca')!;
  const glyf = sfnt.tables.get('glyf')!;
  const longLoca = new DataView(head.buffer, head.byteOffset, head.byteLength).getInt16(50, false) === 1;
  const locaView = new DataView(loca.buffer, loca.byteOffset, loca.byteLength);
  const glyfOff = longLoca ? locaView.getUint32(behIdx * 4, false) : locaView.getUint16(behIdx * 2, false) * 2;
  const glyfView = new DataView(glyf.buffer, glyf.byteOffset + glyfOff);
  const numContours = glyfView.getInt16(0, false);
  assert.equal(numContours, 2);
  const instrLen = glyfView.getUint16(10 + numContours * 2, false);
  const firstFlag = glyfView.getUint8(10 + numContours * 2 + 2 + instrLen);
  assert.equal(
    firstFlag & 0x40,
    0x40,
    'TrueType glyf flags[0] must set OVERLAP_SIMPLE (0x40) when overlapping contours exist',
  );
});

test('compileLocalFont removes overlaps non-destructively across OTF, TTF, and WOFF without mutating glyph.asset', () => {
  const project = createStarterProject();
  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  const strokeA_CCW = 'M 60 0 L 280 0 L 280 420 L 60 420 Z';
  const strokeB_CW = 'M 180 120 L 180 280 L 460 280 L 460 120 Z';
  const degenerateLine = 'M 0 0 L 100 0';
  const originalPaths = [strokeA_CCW, strokeB_CW, degenerateLine];

  beh.asset = {
    id: 'asset_beh_nondestructive',
    originalFilename: 'beh-overlap.svg',
    importedAt: new Date().toISOString(),
    rawSvg: '<svg viewBox="0 0 1000 1000"></svg>',
    normalizedPathData: [...originalPaths],
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
    boundsInFontUnits: { minX: 60, minY: 0, maxX: 460, maxY: 420, width: 400, height: 420 },
    warnings: [],
  };
  beh.metrics = {
    ...beh.metrics,
    advanceWidth: 520,
    offsetX: 0,
    offsetY: 0,
    scaleX: 1,
    scaleY: 1,
  };
  beh.status = 'ready';

  for (const format of ['otf', 'ttf', 'woff'] as const) {
    const compiled = compileLocalFont(project, { format });
    assert.equal(verifySfntChecksums(format === 'woff' ? unpackWoff1ToSfnt(compiled.bytes) : compiled.bytes).valid, true);
    const parsed = opentype.parse(compiled.arrayBuffer);
    const compiledBeh = parsed.glyphs.get(parsed.charToGlyphIndex('\u0628'));
    const contours = parseSubpaths(compiledBeh.path.toPathData(2));
    assert.equal(contours.length, 1, `${format.toUpperCase()} export must unite overlapping strokes into 1 contour`);
  }

  assert.deepEqual(
    beh.asset.normalizedPathData,
    originalPaths,
    'Export overlap removal must NEVER mutate editable glyph.asset.normalizedPathData',
  );
});
