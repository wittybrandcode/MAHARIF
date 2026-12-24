import test from 'node:test';
import assert from 'node:assert/strict';
import * as opentypeNamespace from 'opentype.js';
import {
  classifyUnmappedSourceGlyph,
  computeCoverageTemplateAudit,
} from './importAudit';
import { inspectFontBinary, inspectFontBinaryAsync } from './inspectFontBinary';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

function makeRectPath(x: number, y: number, w: number, h: number): opentype.Path {
  const p = new opentype.Path();
  p.moveTo(x, y);
  p.lineTo(x + w, y);
  p.lineTo(x + w, y + h);
  p.lineTo(x, y + h);
  p.close();
  return p;
}

test('classifyUnmappedSourceGlyph categorizes Arabic extended, alternates, ligatures, Latin, and helpers accurately', () => {
  assert.equal(
    classifyUnmappedSourceGlyph({ glyphIndex: 10, name: 'peh-ar', unicodes: [0x067e], contourCount: 2 }),
    'arabic_extended',
  );
  assert.equal(
    classifyUnmappedSourceGlyph({ glyphIndex: 11, name: 'gaf-ar.init', unicodes: [], contourCount: 2 }),
    'arabic_extended',
  );
  assert.equal(
    classifyUnmappedSourceGlyph({ glyphIndex: 12, name: 'beh-ar.fina.ss01', unicodes: [], contourCount: 2 }),
    'arabic_alternates',
  );
  assert.equal(
    classifyUnmappedSourceGlyph({ glyphIndex: 13, name: 'seen-ar.medi.kashida', unicodes: [], contourCount: 1 }),
    'arabic_alternates',
  );
  assert.equal(
    classifyUnmappedSourceGlyph({ glyphIndex: 14, name: 'allah-ar', unicodes: [0xfdf2], contourCount: 4 }),
    'arabic_ligatures',
  );
  assert.equal(
    classifyUnmappedSourceGlyph({ glyphIndex: 15, name: 'lam_meem-ar.init', unicodes: [], contourCount: 2 }),
    'arabic_ligatures',
  );
  assert.equal(
    classifyUnmappedSourceGlyph({ glyphIndex: 16, name: 'Aacute', unicodes: [0x00c1], contourCount: 2 }),
    'latin_and_symbols',
  );
  assert.equal(
    classifyUnmappedSourceGlyph({ glyphIndex: 17, name: 'Euro', unicodes: [0x20ac], contourCount: 1 }),
    'latin_and_symbols',
  );
  assert.equal(
    classifyUnmappedSourceGlyph({ glyphIndex: 18, name: 'uni200C', unicodes: [0x200c], contourCount: 0 }),
    'helper_or_empty',
  );
  assert.equal(
    classifyUnmappedSourceGlyph({ glyphIndex: 19, name: '_dot1', unicodes: [], contourCount: 1 }),
    'helper_or_empty',
  );
});

test('inspectFontBinary produces exact missing template reasons and categorized skipped source glyphs', () => {
  const glyphs: opentype.Glyph[] = [
    new opentype.Glyph({ name: '.notdef', unicode: 0, advanceWidth: 500, path: new opentype.Path() }),
    new opentype.Glyph({ name: 'space', unicode: 0x0020, advanceWidth: 250, path: new opentype.Path() }),
    // Valid Arabic letters + one empty outline matched slot (beh)
    new opentype.Glyph({ name: 'alef', unicode: 0x0627, advanceWidth: 300, path: makeRectPath(60, 0, 120, 620) }),
    new opentype.Glyph({ name: 'beh', unicode: 0x0628, advanceWidth: 500, path: new opentype.Path() }), // 0 contours -> empty_outline!
    new opentype.Glyph({ name: 'A', unicode: 0x0041, advanceWidth: 600, path: makeRectPath(40, 0, 480, 650) }),
    // Unmapped glyphs across every category
    new opentype.Glyph({ name: 'peh-ar', unicode: 0x067e, advanceWidth: 520, path: makeRectPath(40, 0, 400, 300) }),
    new opentype.Glyph({ name: 'alef-ar.ss01', advanceWidth: 320, path: makeRectPath(60, 0, 120, 640) }),
    new opentype.Glyph({ name: 'allah', unicode: 0xfdf2, advanceWidth: 900, path: makeRectPath(40, 0, 800, 620) }),
    new opentype.Glyph({ name: 'Euro', unicode: 0x20ac, advanceWidth: 600, path: makeRectPath(40, 0, 500, 650) }),
    new opentype.Glyph({ name: 'uni200D', unicode: 0x200d, advanceWidth: 0, path: new opentype.Path() }),
  ];

  const font = new opentype.Font({
    familyName: 'AuditTest',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs,
  });

  const buffer = font.toArrayBuffer();
  const inspection = inspectFontBinary(buffer, 'AuditTest-Regular.otf');

  assert.equal(inspection.ok, true);
  assert.equal(inspection.counts.latinMatched, 1);
  assert.equal(inspection.counts.arabicMatched + inspection.counts.latinMatched, inspection.counts.totalMatched);

  // Every unmapped source glyph must be accounted for across skippedSourceCategories
  const sumCategorized = inspection.importAudit.skippedSourceCategories.reduce(
    (acc, g) => acc + g.count,
    0,
  );
  assert.equal(sumCategorized, inspection.unmappedSourceGlyphsCount);
  assert.equal(inspection.unmappedSourceGlyphsCount, 5);

  const byCat = new Map(
    inspection.importAudit.skippedSourceCategories.map((g) => [g.category, g.count]),
  );
  assert.equal(byCat.get('arabic_extended'), 1);
  assert.equal(byCat.get('arabic_alternates'), 1);
  assert.equal(byCat.get('arabic_ligatures'), 1);
  assert.equal(byCat.get('latin_and_symbols'), 1);
  assert.equal(byCat.get('helper_or_empty'), 1);

  // Check missing studio slot reasons
  const behMissing = inspection.importAudit.missingStudioSlots.find((s) => s.productionName === 'beh');
  assert.ok(behMissing, 'zero-contour matched beh should be reported in missingStudioSlots');
  assert.equal(behMissing?.reason, 'empty_outline');
  assert.equal(behMissing?.sourceGlyphName, 'beh');

  const behInitMissing = inspection.importAudit.missingStudioSlots.find((s) => s.productionName === 'beh.init');
  assert.equal(behInitMissing?.reason, 'no_gsub_positional');

  const lamAlefMissing = inspection.importAudit.missingStudioSlots.find((s) => s.productionName === 'lam_alef');
  assert.equal(lamAlefMissing?.reason, 'no_ligature_rule');

  // Optional stylistic alternates are dynamic per-font additions and must never be flagged as missing template slots
  const hehAltMissing = inspection.importAudit.missingStudioSlots.find((s) => s.productionName === 'heh.medi.alt');
  assert.equal(hehAltMissing, undefined);

  // Coverage mode filtering: optional alternates are dynamic additions, so full_arabic_editorial and arabic_extended share core template slots without false missing alternates
  const extendedAudit = computeCoverageTemplateAudit(inspection, 'arabic_extended');
  const fullAudit = computeCoverageTemplateAudit(inspection, 'full_arabic_editorial');
  assert.equal(fullAudit.templateSlotCount, extendedAudit.templateSlotCount);
  assert.equal(extendedAudit.reasonCounts.no_salt_alternate, 0);
  assert.equal(fullAudit.reasonCounts.no_salt_alternate, 0);
  assert.equal(fullAudit.alternatesImportedCount, 0);
  assert.deepEqual(fullAudit.alternateFeatureTags, []);
  assert.equal(extendedAudit.latinImportedCount, 1);
  assert.equal(
    extendedAudit.importedTemplateCount + extendedAudit.remainingTemplateCount,
    extendedAudit.templateSlotCount,
  );
});

test('inspectFontBinaryAsync keeps audit totals consistent after HarfBuzz pass', async () => {
  const glyphs: opentype.Glyph[] = [
    new opentype.Glyph({ name: '.notdef', unicode: 0, advanceWidth: 500, path: new opentype.Path() }),
    new opentype.Glyph({ name: 'space', unicode: 0x0020, advanceWidth: 250, path: new opentype.Path() }),
    new opentype.Glyph({ name: 'alef', unicode: 0x0627, advanceWidth: 300, path: makeRectPath(60, 0, 120, 620) }),
    new opentype.Glyph({ name: 'lam', unicode: 0x0644, advanceWidth: 420, path: makeRectPath(50, 0, 300, 620) }),
    new opentype.Glyph({ name: 'gaf-ar', unicode: 0x06af, advanceWidth: 500, path: makeRectPath(40, 0, 400, 500) }),
  ];
  const font = new opentype.Font({
    familyName: 'AuditAsync',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs,
  });

  const inspection = await inspectFontBinaryAsync(font.toArrayBuffer(), 'AuditAsync.otf');
  assert.equal(inspection.ok, true);
  const sumCategorized = inspection.importAudit.skippedSourceCategories.reduce(
    (acc, g) => acc + g.count,
    0,
  );
  assert.equal(sumCategorized, inspection.unmappedSourceGlyphsCount);
  assert.ok(
    inspection.importAudit.skippedSourceCategories.some((g) => g.category === 'arabic_extended'),
  );
});
