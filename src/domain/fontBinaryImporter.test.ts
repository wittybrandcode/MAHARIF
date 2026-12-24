import assert from 'node:assert/strict';
import test from 'node:test';
import * as opentypeNamespace from 'opentype.js';
import { generateArabicGlyphInventory, getCoveragePresetConfig } from './arabicInventory.ts';
import { shapeArabicTextForPreview } from './arabicShapingEngine.ts';
import {
  buildProjectFromFontInspection,
  inspectFontBinary,
  inspectFontBinaryAsync,
} from './fontBinaryImporter.ts';
import { extractGsubFeatureRules } from './fontImport/gsubLookupExtractor.ts';
import { resolveMissingArabicGlyphsViaHarfBuzz } from './fontImport/harfbuzzImportOracle.ts';
import { createDefaultFontMetrics } from './fontUnits.ts';
import { compileLocalFont } from './localFontCompiler.ts';
import { buildEditableGraphFromGlyph } from './nodeToolEngine.ts';
import { createFontProject } from './projectFactory.ts';
import { FontProjectSchema } from './schemas.ts';
import { validateProject } from './validation.ts';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

function makeSquareGlyphPatch(
  width: number,
  height: number,
  lsb = 60,
  rsb = 60,
  includeInnerHole = false,
) {
  const outer = `M ${lsb} 0 L ${lsb + width} 0 L ${lsb + width} ${height} L ${lsb} ${height} Z`;
  const inner = `M ${lsb + 40} 40 L ${lsb + 40} ${height - 40} L ${lsb + width - 40} ${height - 40} L ${lsb + width - 40} 40 Z`;
  const normalizedPathData = includeInnerHole ? [outer, inner] : [outer];

  return {
    status: 'ready' as const,
    asset: {
      id: `asset_${Math.random().toString(36).slice(2, 8)}`,
      originalFilename: 'fixture.svg',
      importedAt: '2026-06-01T00:00:00.000Z',
      rawSvg: '<svg></svg>',
      normalizedPathData,
      fillRule: 'nonzero' as const,
      viewBox: { x: 0, y: 0, width: lsb + width + rsb, height: 1000 },
      boundsInFontUnits: {
        minX: lsb,
        minY: 0,
        maxX: lsb + width,
        maxY: height,
        width,
        height,
      },
      warnings: [],
    },
    metrics: {
      advanceWidth: lsb + width + rsb,
      leftSideBearing: lsb,
      rightSideBearing: rsb,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio: true,
    },
  };
}

test('round-trips a compiled OTF font binary with CFF outlines, Arabic GSUB (init/medi/fina/rlig/salt), and counters', () => {
  const source = createFontProject({
    familyName: 'Qalam Specimen',
    styleName: 'Bold',
    designer: 'Tariq Al-Khatib',
    foundry: 'Cairo Type Works',
    version: '2.150',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('full_arabic_editorial'),
  });

  const patchMap: Record<string, ReturnType<typeof makeSquareGlyphPatch>> = {
    alef: makeSquareGlyphPatch(120, 720, 70, 70),
    'alef.fina': makeSquareGlyphPatch(180, 720, 50, 40),
    beh: makeSquareGlyphPatch(520, 260, 60, 60, true),
    'beh.init': makeSquareGlyphPatch(340, 240, 40, 20),
    'beh.medi': makeSquareGlyphPatch(300, 240, 20, 20),
    'beh.fina': makeSquareGlyphPatch(500, 260, 60, 20),
    lam: makeSquareGlyphPatch(420, 720, 55, 55),
    'lam.init': makeSquareGlyphPatch(280, 700, 30, 20),
    lam_alef: makeSquareGlyphPatch(540, 720, 65, 65),
    kaf: makeSquareGlyphPatch(460, 580, 60, 60),
    'kaf.init': makeSquareGlyphPatch(360, 580, 40, 20),
    'kaf.init.alt': makeSquareGlyphPatch(410, 610, 40, 20),
    fatha: {
      ...makeSquareGlyphPatch(120, 70, -60, 0),
      metrics: {
        advanceWidth: 0,
        leftSideBearing: -60,
        rightSideBearing: 0,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        lockAspectRatio: true,
      },
    },
    space: {
      status: 'ready',
      asset: {
        id: 'asset_space',
        originalFilename: 'space.svg',
        importedAt: '2026-06-01T00:00:00.000Z',
        rawSvg: '<svg></svg>',
        normalizedPathData: [],
        fillRule: 'nonzero',
        viewBox: { x: 0, y: 0, width: 260, height: 1000 },
        boundsInFontUnits: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
        warnings: [],
      },
      metrics: {
        advanceWidth: 260,
        leftSideBearing: 0,
        rightSideBearing: 260,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        lockAspectRatio: true,
      },
    },
  };

  source.glyphs = source.glyphs.map((g) => (patchMap[g.productionName] ? { ...g, ...patchMap[g.productionName] } : g));

  const built = compileLocalFont(source, { format: 'otf' });
  const inspection = inspectFontBinary(built.arrayBuffer, 'qalam-specimen.otf');

  assert.equal(inspection.ok, true);
  assert.equal(inspection.outlineFormat, 'cff');
  assert.equal(inspection.rawUnitsPerEm, 1000);
  assert.equal(inspection.targetUnitsPerEm, 1000);
  assert.equal(inspection.coordScale, 1);
  assert.equal(inspection.metadata.familyName, 'Qalam Specimen');
  assert.equal(inspection.metadata.styleName, 'Bold');
  assert.equal(inspection.metadata.designer, 'Tariq Al-Khatib');
  assert.equal(inspection.metadata.foundry, 'Cairo Type Works');
  assert.equal(inspection.metadata.version, '2.150');

  assert.ok(inspection.detectedFeatures.includes('init'));
  assert.ok(inspection.detectedFeatures.includes('medi'));
  assert.ok(inspection.detectedFeatures.includes('fina'));
  assert.ok(inspection.detectedFeatures.includes('rlig'));
  assert.ok(inspection.detectedFeatures.includes('salt'));

  const byProd = new Map(inspection.matchedGlyphs.map((g) => [g.productionName, g]));
  assert.equal(byProd.get('beh')?.matchMethod, 'cmap');
  assert.equal(byProd.get('beh')?.contourCount, 2);
  assert.equal(byProd.get('beh')?.hasWindingIssues, false);
  assert.equal(byProd.get('beh')?.advanceWidth, 640);

  assert.equal(byProd.get('beh.init')?.matchMethod, 'gsub_single');
  assert.equal(byProd.get('beh.medi')?.matchMethod, 'gsub_single');
  assert.equal(byProd.get('beh.fina')?.matchMethod, 'gsub_single');
  assert.equal(byProd.get('alef.fina')?.matchMethod, 'gsub_single');
  assert.equal(byProd.get('lam_alef')?.matchMethod, 'gsub_ligature');
  assert.equal(byProd.get('kaf.init.alt')?.matchMethod, 'gsub_alternate');
  assert.equal(byProd.get('fatha')?.advanceWidth, 0);
  assert.equal(byProd.get('space')?.advanceWidth, 260);

  // Materialize editable FontProject and verify full schema & workspace node editing compatibility
  const importedProject = buildProjectFromFontInspection(inspection, {
    coverageMode: 'full_arabic_editorial',
    autoGenerateAnchors: true,
    markCleanAsReady: true,
  });

  const schemaCheck = FontProjectSchema.safeParse(importedProject);
  assert.equal(schemaCheck.success, true);

  const importedBeh = importedProject.glyphs.find((g) => g.productionName === 'beh')!;
  assert.equal(importedBeh.status, 'ready');
  assert.ok(importedBeh.anchors.length >= 2);
  const editableGraph = buildEditableGraphFromGlyph(importedBeh);
  assert.equal(editableGraph.contours.length, 2);
  assert.equal(editableGraph.contours[0].nodes.length, 4);

  const importedBehInit = importedProject.glyphs.find((g) => g.productionName === 'beh.init')!;
  assert.equal(importedBehInit.status, 'ready');
  assert.equal(importedBehInit.metrics.advanceWidth, 400);

  // Re-export imported project cleanly
  const rebuilt = compileLocalFont(importedProject, { format: 'otf' });
  assert.ok(rebuilt.bytes.length > 500);
  assert.ok(rebuilt.gsubRulesCount >= 6);
  const issues = validateProject(importedProject);
  assert.equal(
    issues.some((i) => i.code === 'CONTOUR_WINDING_CONFLICT'),
    false,
  );
});

test('falls back cleanly to Arabic Presentation Forms-B (U+FE80..U+FEFC) when font lacks GSUB rules', () => {
  const rect = (x: number, w: number, h: number) => {
    const p = new opentype.Path();
    p.moveTo(x, 0);
    p.lineTo(x + w, 0);
    p.lineTo(x + w, h);
    p.lineTo(x, h);
    p.close();
    return p;
  };

  const glyphs = [
    new opentype.Glyph({ name: '.notdef', advanceWidth: 500, path: new opentype.Path() }),
    new opentype.Glyph({ name: 'alef', unicode: 0x0627, advanceWidth: 240, path: rect(60, 120, 700) }),
    new opentype.Glyph({ name: 'beh', unicode: 0x0628, advanceWidth: 620, path: rect(60, 500, 260) }),
    new opentype.Glyph({ name: 'lam', unicode: 0x0644, advanceWidth: 480, path: rect(50, 380, 700) }),
    // Legacy presentation forms without any GSUB lookups
    new opentype.Glyph({ name: 'uniFE8E', unicode: 0xfe8e, advanceWidth: 260, path: rect(40, 160, 700) }),
    new opentype.Glyph({ name: 'uniFE91', unicode: 0xfe91, advanceWidth: 380, path: rect(30, 320, 240) }),
    new opentype.Glyph({ name: 'uniFE92', unicode: 0xfe92, advanceWidth: 340, path: rect(20, 300, 240) }),
    new opentype.Glyph({ name: 'uniFE90', unicode: 0xfe90, advanceWidth: 560, path: rect(50, 470, 260) }),
    new opentype.Glyph({ name: 'uniFEFB', unicode: 0xfefb, advanceWidth: 600, path: rect(50, 500, 700) }),
    new opentype.Glyph({ name: 'uniFEFC', unicode: 0xfefc, advanceWidth: 620, path: rect(50, 520, 700) }),
  ];

  const font = new opentype.Font({
    familyName: 'Legacy Pres',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs,
  });

  const inspection = inspectFontBinary(font.toArrayBuffer(), 'legacy-pres.otf');
  assert.equal(inspection.ok, true);

  const byProd = new Map(inspection.matchedGlyphs.map((g) => [g.productionName, g]));
  assert.equal(byProd.get('alef.fina')?.matchMethod, 'presentation_form');
  assert.equal(byProd.get('beh.init')?.matchMethod, 'presentation_form');
  assert.equal(byProd.get('beh.medi')?.matchMethod, 'presentation_form');
  assert.equal(byProd.get('beh.fina')?.matchMethod, 'presentation_form');
  assert.equal(byProd.get('lam_alef')?.matchMethod, 'presentation_form');
  assert.equal(byProd.get('lam_alef.fina')?.matchMethod, 'presentation_form');
  assert.equal(byProd.get('beh.init')?.advanceWidth, 380);
});

function appendSfntTable(
  sfntBuffer: ArrayBuffer,
  tag: string,
  tableData: Uint8Array,
): ArrayBuffer {
  const src = new Uint8Array(sfntBuffer);
  const srcView = new DataView(sfntBuffer);
  const numTables = srcView.getUint16(4, false);
  const headerSize = 12 + numTables * 16;
  const newHeaderSize = 12 + (numTables + 1) * 16;
  const shift = 16;

  const paddedLen = (tableData.length + 3) & ~3;
  const newTableOffset = src.length + shift;
  const out = new Uint8Array(newTableOffset + paddedLen);
  const outView = new DataView(out.buffer);

  // Copy SFNT offset table & shift existing directory entries' offsets by +16
  out.set(src.slice(0, 12), 0);
  outView.setUint16(4, numTables + 1, false);

  const records: Array<{ tag: string; raw: Uint8Array }> = [];
  for (let i = 0; i < numTables; i += 1) {
    const off = 12 + i * 16;
    const recTag = String.fromCharCode(src[off], src[off + 1], src[off + 2], src[off + 3]);
    const rec = src.slice(off, off + 16);
    const dv = new DataView(rec.buffer);
    dv.setUint32(8, dv.getUint32(8, false) + shift, false);
    records.push({ tag: recTag, raw: rec });
  }

  // New directory record
  const newRec = new Uint8Array(16);
  const newRecView = new DataView(newRec.buffer);
  for (let i = 0; i < 4; i += 1) newRec[i] = tag.charCodeAt(i);
  newRecView.setUint32(4, 0, false); // checksum (optional for opentype.js parser)
  newRecView.setUint32(8, newTableOffset, false);
  newRecView.setUint32(12, tableData.length, false);
  records.push({ tag, raw: newRec });
  records.sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));

  for (let i = 0; i < records.length; i += 1) {
    out.set(records[i].raw, 12 + i * 16);
  }
  out.set(src.slice(headerSize), newHeaderSize);
  out.set(tableData, newTableOffset);
  return out.buffer;
}

function buildKernFormat0Table(pairs: Array<{ left: number; right: number; value: number }>): Uint8Array {
  const subtableLen = 14 + pairs.length * 6;
  const totalLen = 4 + subtableLen;
  const bytes = new Uint8Array(totalLen);
  const dv = new DataView(bytes.buffer);
  dv.setUint16(0, 0, false); // version 0
  dv.setUint16(2, 1, false); // nTables = 1
  dv.setUint16(4, 0, false); // subtable version = 0
  dv.setUint16(6, subtableLen, false); // length
  dv.setUint16(8, 1, false); // coverage: horizontal (bit 0) + format 0
  dv.setUint16(10, pairs.length, false); // nPairs
  dv.setUint16(12, 6, false); // searchRange
  dv.setUint16(14, 0, false); // entrySelector
  dv.setUint16(16, 0, false); // rangeShift
  let off = 18;
  for (const p of pairs) {
    dv.setUint16(off, p.left, false);
    dv.setUint16(off + 2, p.right, false);
    dv.setInt16(off + 4, p.value, false);
    off += 6;
  }
  return bytes;
}

test('normalizes non-standard UPM (500 -> 1000), preserves curved outlines, and extracts kerning pairs', () => {
  const curve = new opentype.Path();
  curve.moveTo(50, 0);
  curve.lineTo(250, 0);
  curve.curveTo(250, 150, 150, 200, 50, 200);
  curve.close();

  const rect = new opentype.Path();
  rect.moveTo(40, 0);
  rect.lineTo(140, 0);
  rect.lineTo(140, 300);
  rect.lineTo(40, 300);
  rect.close();

  const glyphs = [
    new opentype.Glyph({ name: '.notdef', advanceWidth: 250, path: new opentype.Path() }),
    new opentype.Glyph({ name: 'alef', unicode: 0x0627, advanceWidth: 180, path: rect }),
    new opentype.Glyph({ name: 'dal', unicode: 0x062f, advanceWidth: 300, path: curve }),
  ];

  const font = new opentype.Font({
    familyName: 'HalfScale Type',
    styleName: 'Light',
    unitsPerEm: 500,
    ascender: 400,
    descender: -120,
    glyphs,
  });

  const binaryWithKern = appendSfntTable(
    font.toArrayBuffer(),
    'kern',
    buildKernFormat0Table([{ left: 1, right: 2, value: -22 }]),
  );

  const inspection = inspectFontBinary(binaryWithKern, 'half-scale.otf');
  assert.equal(inspection.ok, true);
  assert.equal(inspection.rawUnitsPerEm, 500);
  assert.equal(inspection.targetUnitsPerEm, 1000);
  assert.equal(inspection.coordScale, 2);
  assert.ok(inspection.warnings.some((w) => w.includes('Normalized non-standard UPM (500) to 1000')));

  const dal = inspection.matchedGlyphs.find((g) => g.productionName === 'dal')!;
  assert.equal(dal.advanceWidth, 600);
  assert.equal(dal.boundsInFontUnits.minX, 100);
  assert.equal(dal.boundsInFontUnits.maxX, 500);
  assert.equal(dal.boundsInFontUnits.maxY, 400);

  assert.equal(inspection.kerningPairs.length, 1);
  assert.deepEqual(
    {
      rightGlyph: inspection.kerningPairs[0].rightGlyph,
      leftGlyph: inspection.kerningPairs[0].leftGlyph,
      value: inspection.kerningPairs[0].value,
    },
    { rightGlyph: 'alef', leftGlyph: 'dal', value: -44 },
  );
});

test('rejects empty, WOFF2, corrupted, and non-Arabic font binaries cleanly', () => {
  const emptyRes = inspectFontBinary(new ArrayBuffer(0), 'empty.otf');
  assert.equal(emptyRes.ok, false);
  assert.match(emptyRes.errors[0], /empty/i);

  const woff2Bytes = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0x00, 0x01, 0x00, 0x00]).buffer;
  const woff2Res = inspectFontBinary(woff2Bytes, 'font.woff2');
  assert.equal(woff2Res.ok, false);
  assert.match(woff2Res.errors[0], /WOFF2/i);

  const garbage = new Uint8Array([0xde, 0xad, 0xbe, 0xef, 1, 2, 3, 4]).buffer;
  const corruptRes = inspectFontBinary(garbage, 'broken.ttf');
  assert.equal(corruptRes.ok, false);

  const latinPath = new opentype.Path();
  latinPath.moveTo(50, 0);
  latinPath.lineTo(150, 0);
  latinPath.lineTo(150, 700);
  latinPath.close();

  const latinFont = new opentype.Font({
    familyName: 'Latin Only',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs: [
      new opentype.Glyph({ name: '.notdef', advanceWidth: 500, path: new opentype.Path() }),
      new opentype.Glyph({ name: 'A', unicode: 0x0041, advanceWidth: 600, path: latinPath }),
    ],
  });
  const latinRes = inspectFontBinary(latinFont.toArrayBuffer(), 'latin-only.otf');
  assert.equal(latinRes.ok, false);
  assert.match(latinRes.errors[0], /No Arabic Unicode/i);
});

test('extractGsubFeatureRules unwraps LookupType 7 (Extension) and follows LookupType 6 (Chaining Contextual) lookups', () => {
  const syntheticFont = {
    tables: {
      gsub: {
        scripts: [
          {
            tag: 'arab',
            script: {
              defaultLangSys: {
                reqFeatureIndex: 0xffff,
                featureIndexes: [0, 1],
              },
              langSysRecords: [],
            },
          },
        ],
        features: [
          { tag: 'medi', feature: { lookupListIndexes: [0] } },
          { tag: 'rlig', feature: { lookupListIndexes: [1] } },
        ],
        lookups: [
          // Lookup 0: LookupType 7 Extension wrapping LookupType 1 Single (lam -> lam.medi)
          {
            lookupType: 7,
            subtables: [
              {
                substFormat: 1,
                lookupType: 1,
                extension: {
                  substFormat: 2,
                  coverage: { format: 1, glyphs: [10] },
                  substitute: [11],
                },
              },
            ],
          },
          // Lookup 1: LookupType 6 Chaining Contextual referencing Lookup 2 (Extension -> Ligature)
          {
            lookupType: 6,
            subtables: [
              {
                substFormat: 3,
                lookupRecords: [{ sequenceIndex: 0, lookupListIndex: 2 }],
              },
            ],
          },
          // Lookup 2: LookupType 7 Extension wrapping LookupType 4 Ligature ([lam.medi, alef.fina] -> lam_alef.fina)
          {
            lookupType: 7,
            subtables: [
              {
                substFormat: 1,
                lookupType: 4,
                extension: {
                  substFormat: 1,
                  coverage: { format: 1, glyphs: [11] },
                  ligatureSets: [[{ ligGlyph: 99, components: [22] }]],
                },
              },
            ],
          },
        ],
      },
    },
  } as unknown as opentypeNamespace.Font;

  const medi = extractGsubFeatureRules(syntheticFont, 'medi', [{ script: 'arab', language: 'dflt' }]);
  assert.equal(medi.hasLookups, true);
  assert.deepEqual(medi.singles, [{ sub: 10, by: 11 }]);

  const rlig = extractGsubFeatureRules(syntheticFont, 'rlig', [{ script: 'arab', language: 'dflt' }]);
  assert.equal(rlig.hasLookups, true);
  assert.deepEqual(rlig.ligatures, [{ sub: [11, 22], by: 99 }]);
});

test('matches professional Arabic glyph names (uniFEFC, Glyphs lam-ar_alef-ar.fina, lam.medi_alef.fina) even when U+FE80..U+FEFC are omitted from cmap', () => {
  const rect = (x: number, w: number, h: number) => {
    const p = new opentype.Path();
    p.moveTo(x, 0);
    p.lineTo(x + w, 0);
    p.lineTo(x + w, h);
    p.lineTo(x, h);
    p.close();
    return p;
  };

  const glyphs = [
    new opentype.Glyph({ name: '.notdef', advanceWidth: 500, path: new opentype.Path() }),
    new opentype.Glyph({ name: 'alef-ar', unicode: 0x0627, advanceWidth: 240, path: rect(50, 120, 700) }),
    new opentype.Glyph({ name: 'alefHamzaAbove-ar', unicode: 0x0623, advanceWidth: 240, path: rect(50, 120, 740) }),
    new opentype.Glyph({ name: 'beh-ar', unicode: 0x0628, advanceWidth: 620, path: rect(50, 500, 260) }),
    new opentype.Glyph({ name: 'lam-ar', unicode: 0x0644, advanceWidth: 480, path: rect(50, 380, 700) }),
    // No Presentation Form unicodes in cmap; pure modern professional glyph names
    new opentype.Glyph({ name: 'uniFE91', advanceWidth: 360, path: rect(30, 300, 240) }),
    new opentype.Glyph({ name: 'uniFEFC', advanceWidth: 640, path: rect(40, 540, 700) }),
    new opentype.Glyph({ name: 'lam-ar_alef-ar', advanceWidth: 610, path: rect(40, 520, 700) }),
    new opentype.Glyph({ name: 'lam.medi_alefHamzaAbove.fina', advanceWidth: 650, path: rect(40, 550, 740) }),
  ];

  const font = new opentype.Font({
    familyName: 'Modern Foundry Arabic',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs,
  });

  const inspection = inspectFontBinary(font.toArrayBuffer(), 'modern-foundry.otf');
  assert.equal(inspection.ok, true);
  const byProd = new Map(inspection.matchedGlyphs.map((g) => [g.productionName, g]));
  assert.equal(byProd.get('beh.init')?.matchMethod, 'glyph_name');
  assert.equal(byProd.get('lam_alef')?.matchMethod, 'glyph_name');
  assert.equal(byProd.get('lam_alef.fina')?.matchMethod, 'glyph_name');
  assert.equal(byProd.get('lam_alef.fina')?.advanceWidth, 640);
  assert.equal(byProd.get('lam_alefHamzaAbove.fina')?.matchMethod, 'glyph_name');
});

test('HarfBuzz WASM import oracle resolves lam_alef, lam_alef.fina, and positional forms directly from compiled SFNT shaping', async () => {
  const source = createFontProject({
    familyName: 'Oracle Specimen',
    styleName: 'Regular',
    designer: 'MAHARIF QA',
    foundry: 'MAHARIF',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('full_arabic_editorial'),
  });

  const patchMap: Record<string, ReturnType<typeof makeSquareGlyphPatch>> = {
    alef: makeSquareGlyphPatch(120, 720, 60, 60),
    'alef.fina': makeSquareGlyphPatch(160, 720, 40, 40),
    beh: makeSquareGlyphPatch(500, 260, 60, 60),
    'beh.init': makeSquareGlyphPatch(340, 240, 40, 20),
    'beh.medi': makeSquareGlyphPatch(300, 240, 20, 20),
    'beh.fina': makeSquareGlyphPatch(480, 260, 50, 20),
    seen: makeSquareGlyphPatch(640, 260, 50, 50),
    'seen.init': makeSquareGlyphPatch(520, 260, 30, 20),
    meem: makeSquareGlyphPatch(420, 320, 50, 50),
    lam: makeSquareGlyphPatch(420, 720, 50, 50),
    'lam.init': makeSquareGlyphPatch(280, 700, 30, 20),
    'lam.medi': makeSquareGlyphPatch(280, 700, 20, 20),
    lam_alef: makeSquareGlyphPatch(540, 720, 60, 60),
    'lam_alef.fina': makeSquareGlyphPatch(580, 720, 50, 30),
  };

  source.glyphs = source.glyphs.map((g) => (patchMap[g.productionName] ? { ...g, ...patchMap[g.productionName] } : g));

  const built = compileLocalFont(source, { format: 'otf' });
  const parsed = opentype.parse(built.arrayBuffer);
  const unicodeToGid = new Map<number, number>();
  const nameToGid = new Map<string, number>();
  for (let i = 0; i < parsed.glyphs.length; i += 1) {
    const g = parsed.glyphs.get(i);
    if (g.name) nameToGid.set(g.name, i);
    if (typeof g.unicode === 'number' && g.unicode > 0) {
      unicodeToGid.set(g.unicode, i);
    }
  }

  const inventory = generateArabicGlyphInventory(
    getCoveragePresetConfig('full_arabic_editorial'),
    createDefaultFontMetrics(1000),
  );
  const probeTargets = inventory.filter((slot) =>
    ['lam_alef', 'lam_alef.fina', 'beh.init', 'beh.medi', 'beh.fina', 'seen.init', 'alef.fina'].includes(
      slot.productionName,
    ),
  );

  const hbResolved = await resolveMissingArabicGlyphsViaHarfBuzz(
    built.bytes,
    probeTargets,
    unicodeToGid,
    parsed.glyphs.length,
  );

  assert.equal(hbResolved.singleMatches.get('lam_alef'), nameToGid.get('lam_alef'));
  assert.equal(hbResolved.singleMatches.get('lam_alef.fina'), nameToGid.get('lam_alef.fina'));
  assert.equal(hbResolved.singleMatches.get('beh.init'), nameToGid.get('beh.init'));
  assert.equal(hbResolved.singleMatches.get('beh.medi'), nameToGid.get('beh.medi'));
  assert.equal(hbResolved.singleMatches.get('beh.fina'), nameToGid.get('beh.fina'));
  assert.equal(hbResolved.singleMatches.get('seen.init'), nameToGid.get('seen.init'));
  assert.equal(hbResolved.singleMatches.get('alef.fina'), nameToGid.get('alef.fina'));

  // End-to-end async import + live specimen shaping of "سلام" renders `lam_alef.fina` with artwork
  const asyncInspection = await inspectFontBinaryAsync(built.arrayBuffer, 'oracle-specimen.otf');
  assert.equal(asyncInspection.ok, true);
  const importedProject = buildProjectFromFontInspection(asyncInspection, {
    coverageMode: 'full_arabic_editorial',
  });
  const shapedSalam = shapeArabicTextForPreview('سلام', importedProject);
  const lamAlefFinaToken = shapedSalam.tokens.find(
    (t) => t.expectedProductionName === 'lam_alef.fina',
  );
  assert.ok(lamAlefFinaToken, 'Expected lam_alef.fina token in shaped "سلام"');
  assert.equal(lamAlefFinaToken.hasArtwork, true);
});

test('upgrades zero-contour placeholder Lam-Alef matches (e.g. empty U+FEFB/U+FEFC) to outlined glyphs via HarfBuzz/later tiers', async () => {
  const rect = (x: number, w: number, h: number) => {
    const p = new opentype.Path();
    p.moveTo(x, 0);
    p.lineTo(x + w, 0);
    p.lineTo(x + w, h);
    p.lineTo(x, h);
    p.close();
    return p;
  };

  const glyphs = [
    new opentype.Glyph({ name: '.notdef', advanceWidth: 500, path: new opentype.Path() }),
    new opentype.Glyph({ name: 'alef', unicode: 0x0627, advanceWidth: 240, path: rect(50, 120, 700) }),
    new opentype.Glyph({ name: 'seen', unicode: 0x0633, advanceWidth: 620, path: rect(50, 520, 260) }),
    new opentype.Glyph({ name: 'lam', unicode: 0x0644, advanceWidth: 480, path: rect(50, 380, 700) }),
    new opentype.Glyph({ name: 'meem', unicode: 0x0645, advanceWidth: 460, path: rect(50, 360, 320) }),
    // Empty zero-contour placeholder glyphs at Presentation Forms U+FEFB / U+FEFC (matching thmanyahsans-Bold.otf pattern)
    new opentype.Glyph({ name: 'empty_fefb', unicode: 0xfefb, advanceWidth: 586, path: new opentype.Path() }),
    new opentype.Glyph({ name: 'empty_fefc', unicode: 0xfefc, advanceWidth: 736, path: new opentype.Path() }),
    // Real outlined glyphs later in the font named with modern Glyphs/AGL names
    new opentype.Glyph({ name: 'lam_alef-ar', advanceWidth: 590, path: rect(40, 500, 700) }),
    new opentype.Glyph({ name: 'lam_alef-ar.fina', advanceWidth: 740, path: rect(40, 620, 700) }),
  ];

  const font = new opentype.Font({
    familyName: 'Empty Placeholder OTF',
    styleName: 'Bold',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs,
  });

  const inspection = await inspectFontBinaryAsync(font.toArrayBuffer(), 'empty-placeholder.otf');
  assert.equal(inspection.ok, true);
  const byProd = new Map(inspection.matchedGlyphs.map((g) => [g.productionName, g]));
  assert.equal(byProd.get('lam_alef')?.contourCount, 1);
  assert.equal(byProd.get('lam_alef.fina')?.contourCount, 1);
  assert.equal(byProd.get('lam_alef.fina')?.advanceWidth, 740);

  const project = buildProjectFromFontInspection(inspection, {
    coverageMode: 'full_arabic_editorial',
  });
  const shaped = shapeArabicTextForPreview('سلام', project);
  const lamAlefFina = shaped.tokens.find((t) => t.expectedProductionName === 'lam_alef.fina');
  assert.equal(lamAlefFina?.hasArtwork, true);
});


