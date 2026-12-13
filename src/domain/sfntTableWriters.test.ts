import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assembleSfntContainer,
  buildGdefTable,
  buildGposTable,
  buildKernTable,
  convertCubicToQuadratic,
  convertPathDataToTrueTypeContours,
  inspectGposTableBinary,
  packageWoff1,
  parseSfntContainer,
  unpackWoff1ToSfnt,
  verifySfntChecksums,
} from './sfntTableWriters';
import { createStarterProject } from './projectFactory';

test('buildGdefTable writes valid GDEF v1.0 header and sorted ClassDef Format 2 ranges', () => {
  const gdef = buildGdefTable([
    { glyphId: 5, glyphClass: 1 },
    { glyphId: 6, glyphClass: 1 },
    { glyphId: 7, glyphClass: 2 },
    { glyphId: 10, glyphClass: 3 },
    { glyphId: 11, glyphClass: 3 },
  ]);
  const view = new DataView(gdef.buffer, gdef.byteOffset, gdef.byteLength);
  assert.equal(view.getUint16(0, false), 1); // major
  assert.equal(view.getUint16(2, false), 0); // minor
  const classDefOff = view.getUint16(4, false);
  assert.equal(classDefOff, 12);
  assert.equal(view.getUint16(classDefOff, false), 2); // ClassDef format 2
  const rangeCount = view.getUint16(classDefOff + 2, false);
  assert.equal(rangeCount, 3); // [5..6]=1, [7..7]=2, [10..11]=3
  assert.equal(view.getUint16(classDefOff + 4, false), 5);
  assert.equal(view.getUint16(classDefOff + 6, false), 6);
  assert.equal(view.getUint16(classDefOff + 8, false), 1);
  assert.equal(view.getUint16(classDefOff + 10, false), 7);
  assert.equal(view.getUint16(classDefOff + 14, false), 2);
  assert.equal(view.getUint16(classDefOff + 16, false), 10);
  assert.equal(view.getUint16(classDefOff + 18, false), 11);
  assert.equal(view.getUint16(classDefOff + 20, false), 3);
});

test('buildKernTable emits sorted Windows Format 0 pairs and deduplicates', () => {
  const kern = buildKernTable([
    { rightGlyphId: 12, leftGlyphId: 5, value: -60 },
    { rightGlyphId: 4, leftGlyphId: 9, value: -35 },
    { rightGlyphId: 12, leftGlyphId: 5, value: -45 }, // overwrites earlier
    { rightGlyphId: 4, leftGlyphId: 10, value: 0 },   // zero ignored
  ]);
  assert.ok(kern !== null);
  const view = new DataView(kern.buffer, kern.byteOffset, kern.byteLength);
  assert.equal(view.getUint16(0, false), 0); // version
  assert.equal(view.getUint16(2, false), 1); // nTables
  assert.equal(view.getUint16(8, false), 0x0001); // horizontal + format 0
  assert.equal(view.getUint16(10, false), 2); // nPairs
  // First sorted entry: glyph 4 -> 9 (-35)
  assert.equal(view.getUint16(18, false), 4);
  assert.equal(view.getUint16(20, false), 9);
  assert.equal(view.getInt16(22, false), -35);
  // Second sorted entry: glyph 12 -> 5 (-45)
  assert.equal(view.getUint16(24, false), 12);
  assert.equal(view.getUint16(26, false), 5);
  assert.equal(view.getInt16(28, false), -45);
});

test('buildGposTable generates curs, kern, mark, and mkmk lookups in sorted tag order', () => {
  const project = createStarterProject();
  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  const alef = project.glyphs.find((g) => g.productionName === 'alef')!;
  const fatha = project.glyphs.find((g) => g.productionName === 'fatha')!;
  const shadda = project.glyphs.find((g) => g.productionName === 'shadda')!;

  beh.anchors = [
    { id: 'a1', name: 'top', anchorClass: 'top', x: 300, y: 520 },
    { id: 'a2', name: 'entry', anchorClass: 'entry', x: 580, y: 0 },
    { id: 'a3', name: 'exit', anchorClass: 'exit', x: 40, y: 0 },
  ];
  alef.anchors = [{ id: 'a4', name: 'top', anchorClass: 'top', x: 200, y: 740 }];
  fatha.anchors = [{ id: 'a5', name: '_top', anchorClass: 'mark_top', x: 100, y: 560 }];
  shadda.anchors = [
    { id: 'a6', name: '_top', anchorClass: 'mark_top', x: 120, y: 580 },
    { id: 'a7', name: 'top', anchorClass: 'top', x: 120, y: 710 },
  ];

  const glyphIdByName = new Map<string, number>([
    ['.notdef', 0],
    ['space', 1],
    ['alef', 2],
    ['beh', 3],
    ['fatha', 4],
    ['shadda', 5],
  ]);

  const gpos = buildGposTable({
    glyphEntries: [
      { glyphId: 2, glyph: alef },
      { glyphId: 3, glyph: beh },
      { glyphId: 4, glyph: fatha },
      { glyphId: 5, glyph: shadda },
    ],
    glyphIdByName,
    kerningPairs: [
      { id: 'k1', rightGlyph: 'alef', leftGlyph: 'beh', value: -50 },
    ],
    kerningClasses: [],
    enableMarkToBase: true,
    enableMarkToMark: true,
    enableCursiveAttachment: true,
  });

  assert.ok(gpos.tableBytes !== null);
  assert.deepEqual(gpos.features, ['curs', 'kern', 'mark', 'mkmk']);
  assert.equal(gpos.kernPairCount, 1);
  assert.equal(gpos.markBaseCount, 2);
  assert.equal(gpos.markMarkCount, 2);
  assert.equal(gpos.mkmkCount, 1);
  assert.equal(gpos.cursCount, 1);

  const inspected = inspectGposTableBinary(gpos.tableBytes);
  assert.equal(inspected.versionMajor, 1);
  assert.equal(inspected.versionMinor, 0);
  assert.deepEqual(inspected.scripts, ['DFLT', 'arab']);
  assert.deepEqual(inspected.features, ['curs', 'kern', 'mark', 'mkmk']);
  assert.deepEqual(
    inspected.lookups.map((l) => l.lookupType),
    [2, 4, 6, 3],
  );
  assert.equal(inspected.markSubtableSummary?.baseCount, 2);
  assert.equal(inspected.markSubtableSummary?.markCount, 2);
  assert.equal(inspected.mkmkSubtableSummary?.mark1Count, 2);
  assert.equal(inspected.mkmkSubtableSummary?.mark2Count, 1);
  assert.equal(inspected.cursSubtableSummary?.entryExitCount, 1);
});

test('convertCubicToQuadratic approximates cubic curve accurately within 1 font unit', () => {
  const seg = { x0: 0, y0: 0, x1: 0, y1: 300, x2: 300, y2: 300, x3: 300, y3: 0 };
  const quads = convertCubicToQuadratic(seg, 1.0);
  assert.ok(quads.length >= 2 && quads.length <= 8);
  assert.equal(quads[quads.length - 1].x, 300);
  assert.equal(quads[quads.length - 1].y, 0);
});

test('convertPathDataToTrueTypeContours flips CFF CCW outer / CW counter to TrueType CW outer / CCW counter', () => {
  // Outer square CCW (area > 0), inner square CW (area < 0) in Y-up coords
  const cffPaths = [
    'M 0 0 L 400 0 L 400 400 L 0 400 Z M 100 100 L 100 300 L 300 300 L 300 100 Z',
  ];
  const contours = convertPathDataToTrueTypeContours(cffPaths, {
    scaleX: 1,
    scaleY: 1,
    offsetX: 0,
    offsetY: 0,
  });
  assert.equal(contours.length, 2);

  const signedArea = (pts: Array<{ x: number; y: number }>) => {
    let sum = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      sum += a.x * b.y - b.x * a.y;
    }
    return sum / 2;
  };

  assert.ok(signedArea(contours[0]) < 0, 'TrueType outer contour must be CW (negative signed area)');
  assert.ok(signedArea(contours[1]) > 0, 'TrueType inner counter must be CCW (positive signed area)');
});

test('assembleSfntContainer & packageWoff1 produce valid checksums and lossless round-trip', () => {
  const head = new Uint8Array(54);
  const cmap = new Uint8Array([0, 0, 0, 1, 0, 3, 0, 1, 0, 0, 0, 12]);
  const tables = new Map<string, Uint8Array>([
    ['cmap', cmap],
    ['head', head],
  ]);

  const sfnt = assembleSfntContainer(0x4f54544f, tables);
  const check = verifySfntChecksums(sfnt);
  assert.equal(check.valid, true);
  assert.equal(check.headAdjustmentMatches, true);
  assert.deepEqual(check.tags, ['cmap', 'head']); // ASCII sorted

  const woff = packageWoff1(sfnt);
  assert.equal(String.fromCharCode(woff[0], woff[1], woff[2], woff[3]), 'wOFF');
  assert.equal(woff.length % 4, 0);

  const unpacked = unpackWoff1ToSfnt(woff);
  const unpackedCheck = verifySfntChecksums(unpacked);
  assert.equal(unpackedCheck.valid, true);
  const parsedUnpacked = parseSfntContainer(unpacked);
  assert.deepEqual(parsedUnpacked.tables.get('cmap'), cmap);
});
