import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampleDemoFontProject } from '../starterSampleProject';
import { compileLocalFont } from '../localFontCompiler';
import { parseSfntContainer } from './sfntContainer';
import {
  buildGposTable,
  GPOS_LOOKUP_FLAG_CURS_RTL,
  inspectGposTableBinary,
} from './gposWriter';
import { extractGposAnchorsFromSfnt } from '../fontImport/gposAnchorExtractor';
import { shapeTextWithLocalHarfBuzz } from '../../services/localHarfBuzzShaper';

test('GPOS curs emits RightToLeft|IgnoreMarks (0x0009) and chains RTL vertically in HarfBuzz without dropping final glyph below baseline', async () => {
  const project = createSampleDemoFontProject();
  project.shapingConfig.enableCursiveAttachment = true;

  const behInit = project.glyphs.find((g) => g.productionName === 'beh.init')!;
  const behMedi = project.glyphs.find((g) => g.productionName === 'beh.medi')!;
  const behFina = project.glyphs.find((g) => g.productionName === 'beh.fina')!;
  assert.ok(behInit && behMedi && behFina);

  // Sloped calligraphic cursive chain: entry at y=120 on right, exit at y=0 on left
  behInit.anchors = [
    ...behInit.anchors.filter((a) => a.anchorClass !== 'entry' && a.anchorClass !== 'exit'),
    { id: 'c_bi_exit', name: 'exit', anchorClass: 'exit', x: 0, y: 0 },
  ];
  behMedi.anchors = [
    ...behMedi.anchors.filter((a) => a.anchorClass !== 'entry' && a.anchorClass !== 'exit'),
    { id: 'c_bm_entry', name: 'entry', anchorClass: 'entry', x: behMedi.metrics.advanceWidth, y: 120 },
    { id: 'c_bm_exit', name: 'exit', anchorClass: 'exit', x: 0, y: 0 },
  ];
  behFina.anchors = [
    ...behFina.anchors.filter((a) => a.anchorClass !== 'entry' && a.anchorClass !== 'exit'),
    { id: 'c_bf_entry', name: 'entry', anchorClass: 'entry', x: behFina.metrics.advanceWidth, y: 120 },
  ];

  const built = compileLocalFont(project, { format: 'otf' });
  const parsed = parseSfntContainer(built.bytes);
  const gposInspect = inspectGposTableBinary(parsed.tables.get('GPOS')!);
  const cursLookup = gposInspect.lookups.find(
    (l) => (l.effectiveLookupType ?? l.lookupType) === 3,
  );
  assert.ok(cursLookup, 'GPOS must contain curs LookupType 3');
  assert.equal(
    cursLookup.lookupFlag,
    GPOS_LOOKUP_FLAG_CURS_RTL,
    'curs lookupFlag must set RightToLeft (0x0001) | IgnoreMarks (0x0008) = 0x0009',
  );

  // Verify live HarfBuzz shaping on "ببب"
  const shaped = await shapeTextWithLocalHarfBuzz(built.arrayBuffer, 'ببب');
  assert.equal(shaped.glyphs.length, 3);

  // In visual left-to-right output order for RTL: [beh.fina, beh.medi, beh.init]
  const fina = shaped.glyphs.find((g) => g.glyphName === 'beh.fina');
  const medi = shaped.glyphs.find((g) => g.glyphName === 'beh.medi');
  const init = shaped.glyphs.find((g) => g.glyphName === 'beh.init');
  assert.ok(fina && medi && init, 'Expected beh.init, beh.medi, beh.fina in shaped output');

  // With RightToLeft flag set, HarfBuzz anchors the LAST cursive glyph (beh.fina) at yOffset=0
  // and steps preceding glyphs UP (+120, +240) instead of crashing beh.fina to -240.
  assert.equal(fina.yOffset, 0, 'Final cursive glyph must remain anchored on baseline (yOffset = 0)');
  assert.equal(medi.yOffset, 120, 'Medial glyph must step up +120u in RTL cursive chain');
  assert.equal(init.yOffset, 240, 'Initial glyph must step up +240u in RTL cursive chain');
});

test('GPOS MarkToLigature (LookupType 5) distinguishes marks on Lam vs Alef components of lam_alef in HarfBuzz and round-trips anchors', async () => {
  const project = createSampleDemoFontProject();
  project.shapingConfig.enableMarkToBase = true;
  project.shapingConfig.enableMandatoryLamAlef = true;

  const lamAlef = project.glyphs.find((g) => g.productionName === 'lam_alef')!;
  const fatha = project.glyphs.find((g) => g.productionName === 'fatha')!;
  assert.ok(lamAlef && fatha);

  // Place explicit component anchors: component 1 (Lam / right) at x=460, component 2 (Alef / left) at x=140
  lamAlef.anchors = [
    { id: 'la_top_1', name: 'top_1', anchorClass: 'top', x: 460, y: 760, ligatureComponent: 1 },
    { id: 'la_top_2', name: 'top_2', anchorClass: 'top', x: 140, y: 780, ligatureComponent: 2 },
    { id: 'la_bot_1', name: 'bottom_1', anchorClass: 'bottom', x: 450, y: -120, ligatureComponent: 1 },
    { id: 'la_bot_2', name: 'bottom_2', anchorClass: 'bottom', x: 150, y: -120, ligatureComponent: 2 },
  ];

  const built = compileLocalFont(project, { format: 'otf' });
  const parsed = parseSfntContainer(built.bytes);
  const gposInspect = inspectGposTableBinary(parsed.tables.get('GPOS')!);
  assert.ok(
    gposInspect.markLigSubtableSummary && gposInspect.markLigSubtableSummary.ligatureCount >= 1,
    'GPOS must emit MarkToLigature (LookupType 5) subtable for GDEF Class 2 ligatures',
  );

  // Shape "لَا" (fatha on component 0 = Lam) vs "لاَ" (fatha on component 1 = Alef)
  const fathaOnLam = await shapeTextWithLocalHarfBuzz(built.arrayBuffer, 'ل\u064Eا');
  const fathaOnAlef = await shapeTextWithLocalHarfBuzz(built.arrayBuffer, 'لا\u064E');

  const markLam = fathaOnLam.glyphs.find((g) => g.glyphName === 'fatha');
  const markAlef = fathaOnAlef.glyphs.find((g) => g.glyphName === 'fatha');
  assert.ok(markLam && markAlef, 'Both shaped sequences must contain fatha');

  // Component 1 (Lam, x=460) must be positioned 320u to the RIGHT of Component 2 (Alef, x=140)
  assert.equal(
    markLam.xOffset - markAlef.xOffset,
    320,
    'HarfBuzz MarkToLigature must separate fatha on Lam vs Alef by exact anchor delta (460 - 140 = 320)',
  );
  assert.equal(
    markLam.yOffset - markAlef.yOffset,
    -20,
    'HarfBuzz MarkToLigature must preserve Y difference (760 - 780 = -20)',
  );

  // Verify binary anchor extractor preserves both component anchors on round-trip
  const extracted = extractGposAnchorsFromSfnt(built.bytes);
  let foundComp1 = false;
  let foundComp2 = false;
  for (const list of extracted.anchorsByGlyphIndex.values()) {
    const c1 = list.find((a) => a.anchorClass === 'top' && a.ligatureComponent === 1 && a.x === 460);
    const c2 = list.find((a) => a.anchorClass === 'top' && a.ligatureComponent === 2 && a.x === 140);
    if (c1 && c2) {
      foundComp1 = true;
      foundComp2 = true;
    }
  }
  assert.equal(foundComp1 && foundComp2, true, 'gposAnchorExtractor must preserve both ligature component anchors');
});

test('GPOS automatically chunks oversized PairPosFormat1 and wraps LookupList in ExtensionPos (LookupType 9) beyond 64KB without Uint16 overflow', () => {
  const project = createSampleDemoFontProject();
  const glyphIdByName = new Map<string, number>();
  const glyphEntries = project.glyphs.map((glyph, idx) => {
    const gid = idx + 1;
    glyphIdByName.set(glyph.productionName, gid);
    return { glyphId: gid, glyph };
  });

  // Synthesize 20,000 exact kerning pairs (~82 KB total > 65,535 bytes Uint16 ceiling)
  const names = project.glyphs
    .filter((g) => g.productionName !== 'space')
    .map((g) => g.productionName);
  const massivePairs: Array<{ id: string; rightGlyph: string; leftGlyph: string; value: number }> = [];
  let idx = 0;
  for (let i = 0; i < names.length && massivePairs.length < 20000; i += 1) {
    for (let j = 0; j < names.length && massivePairs.length < 20000; j += 1) {
      massivePairs.push({
        id: `kp_${idx++}`,
        rightGlyph: names[i],
        leftGlyph: names[j],
        value: -10 - ((i + j) % 45),
      });
    }
  }

  const stats = buildGposTable({
    glyphEntries,
    glyphIdByName,
    kerningPairs: massivePairs,
    kerningClasses: [],
    enableMarkToBase: true,
    enableMarkToMark: true,
    enableCursiveAttachment: false,
  });

  assert.ok(stats.tableBytes !== null, 'Oversized GPOS table must compile cleanly');
  assert.ok(stats.tableBytes.length > 65535, 'Test fixture must exceed 64KB to exercise ExtensionPos');
  assert.equal(stats.usedExtensionPos, true, 'GPOS writer must auto-wrap in ExtensionPos (LookupType 9)');
  assert.equal(stats.kernPairCount, massivePairs.length);

  const inspected = inspectGposTableBinary(stats.tableBytes);
  assert.equal(inspected.usedExtensionPos, true);
  const kernLookup = inspected.lookups.find((l) => l.effectiveLookupType === 2);
  assert.ok(kernLookup && kernLookup.lookupType === 9, 'kern lookup must be wrapped in LookupType 9');
  assert.ok(kernLookup.subtableCount >= 2, '20,000 exact pairs must be chunked into >= 2 safe PairPosFormat1 subtables');
});
