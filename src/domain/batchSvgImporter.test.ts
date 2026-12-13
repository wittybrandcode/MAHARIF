import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeBatchSvgItem,
  findDuplicateTargetGlyphIds,
  isBatchItemReadyToImport,
  matchFilenameToGlyphSlot,
} from './batchSvgImporter';
import { createStarterProject } from './projectFactory';
import { buildGlyphImportPatch, inspectAndNormalizeSvg } from './svgImporter';

const VALID_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><path d="M 20 20 L 180 20 L 180 180 L 20 180 Z"/></svg>';
const INVALID_SCRIPT_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><script>alert(1)</script><path d="M 0 0 L 50 50 Z"/></svg>';
const OPEN_CONTOUR_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><path d="M 20 20 L 180 20 L 180 180"/></svg>';

test('matches production names directly, case-insensitively, and with .isol aliases', () => {
  const project = createStarterProject();

  const behMedi = matchFilenameToGlyphSlot('beh.medi.svg', project.glyphs);
  assert.equal(behMedi.matchKind, 'production_name');
  assert.equal(behMedi.glyph?.productionName, 'beh.medi');

  const alefFina = matchFilenameToGlyphSlot('/exports/ALEF.FINA.SVG', project.glyphs);
  assert.equal(alefFina.matchKind, 'production_name');
  assert.equal(alefFina.glyph?.productionName, 'alef.fina');

  const lamAlefIsol = matchFilenameToGlyphSlot('lam_alef.isol.svg', project.glyphs);
  assert.equal(lamAlefIsol.matchKind, 'production_name');
  assert.equal(lamAlefIsol.glyph?.productionName, 'lam_alef');

  const lamAlefFina = matchFilenameToGlyphSlot('lam-alef.fina.svg', project.glyphs);
  assert.equal(lamAlefFina.matchKind, 'production_name');
  assert.equal(lamAlefFina.glyph?.productionName, 'lam_alef.fina');
});

test('matches Unicode filename patterns including positional suffixes', () => {
  const project = createStarterProject();

  for (const filename of ['U+0628.svg', '0628.svg', 'uni0628.svg', 'u0628.svg']) {
    const matched = matchFilenameToGlyphSlot(filename, project.glyphs);
    assert.equal(matched.matchKind, 'unicode', `Expected unicode match for ${filename}`);
    assert.equal(matched.glyph?.productionName, 'beh', `Expected beh for ${filename}`);
  }

  const positionalUnicode = matchFilenameToGlyphSlot('uni0628.medi.svg', project.glyphs);
  assert.equal(positionalUnicode.matchKind, 'unicode');
  assert.equal(positionalUnicode.glyph?.productionName, 'beh.medi');

  const alefFinalUnicode = matchFilenameToGlyphSlot('U+0627.fina.svg', project.glyphs);
  assert.equal(alefFinalUnicode.matchKind, 'unicode');
  assert.equal(alefFinalUnicode.glyph?.productionName, 'alef.fina');
});

test('matches Arabic character filenames and prefers nominal isolated slot', () => {
  const project = createStarterProject();

  const behChar = matchFilenameToGlyphSlot('ب.svg', project.glyphs);
  assert.equal(behChar.matchKind, 'arabic_char');
  assert.equal(behChar.glyph?.productionName, 'beh');

  const lamAlefChar = matchFilenameToGlyphSlot('لا.svg', project.glyphs);
  assert.equal(lamAlefChar.matchKind, 'arabic_char');
  assert.equal(lamAlefChar.glyph?.productionName, 'lam_alef');

  const unknown = matchFilenameToGlyphSlot('custom_ornament_01.svg', project.glyphs);
  assert.equal(unknown.matchKind, 'unmatched');
  assert.equal(unknown.glyph, null);
});

test('isolates invalid or unmatched files while keeping valid items ready in the same batch', () => {
  const project = createStarterProject();
  const emptyGlyph = project.glyphs.find((g) => g.productionName === 'jeem')!;
  const alefSlot = project.glyphs.find((g) => g.productionName === 'alef')!;
  const seedAnalysis = inspectAndNormalizeSvg(VALID_SVG, alefSlot, project.metrics, {
    autoFitToMetrics: true,
    preserveExistingMetrics: false,
  });
  const seededGlyph = {
    ...alefSlot,
    ...buildGlyphImportPatch(seedAnalysis, 'seed.svg', alefSlot, project.metrics, false),
  };
  assert.ok(seededGlyph.asset !== null);

  const validNewItem = analyzeBatchSvgItem({
    id: 'row-1',
    filename: `${emptyGlyph.productionName}.svg`,
    rawSvgText: VALID_SVG,
    targetGlyph: emptyGlyph,
    matchKind: 'production_name',
    fontMetrics: project.metrics,
    autoFitToMetrics: true,
    preserveExistingMetrics: true,
  });
  assert.equal(validNewItem.status, 'new');
  assert.equal(isBatchItemReadyToImport(validNewItem), true);
  assert.ok((validNewItem.analysis?.normalizedPathData.length ?? 0) > 0);

  const replaceItem = analyzeBatchSvgItem({
    id: 'row-2',
    filename: `${seededGlyph.productionName}.svg`,
    rawSvgText: VALID_SVG,
    targetGlyph: seededGlyph,
    matchKind: 'production_name',
    fontMetrics: project.metrics,
    autoFitToMetrics: true,
    preserveExistingMetrics: true,
  });
  assert.equal(replaceItem.status, 'replace');
  assert.equal(isBatchItemReadyToImport(replaceItem), true);

  const emptySibling = project.glyphs.find((g) => g.asset === null && g.id !== emptyGlyph.id)!;
  const warningItem = analyzeBatchSvgItem({
    id: 'row-3',
    filename: `${emptySibling.productionName}.svg`,
    rawSvgText: OPEN_CONTOUR_SVG,
    targetGlyph: emptySibling,
    matchKind: 'production_name',
    fontMetrics: project.metrics,
    autoFitToMetrics: true,
    preserveExistingMetrics: true,
  });
  assert.equal(warningItem.status, 'warning');
  assert.equal(isBatchItemReadyToImport(warningItem), true);

  const failedItem = analyzeBatchSvgItem({
    id: 'row-4',
    filename: 'teh.svg',
    rawSvgText: INVALID_SCRIPT_SVG,
    targetGlyph: project.glyphs.find((g) => g.productionName === 'teh')!,
    matchKind: 'production_name',
    fontMetrics: project.metrics,
    autoFitToMetrics: true,
    preserveExistingMetrics: true,
  });
  assert.equal(failedItem.status, 'error');
  assert.equal(isBatchItemReadyToImport(failedItem), false);
  assert.ok((failedItem.analysis?.errors.length ?? 0) > 0);

  const unmatchedItem = analyzeBatchSvgItem({
    id: 'row-5',
    filename: 'mystery.svg',
    rawSvgText: VALID_SVG,
    targetGlyph: null,
    matchKind: 'unmatched',
    fontMetrics: project.metrics,
    autoFitToMetrics: true,
    preserveExistingMetrics: true,
  });
  assert.equal(unmatchedItem.status, 'unmatched');
  assert.equal(isBatchItemReadyToImport(unmatchedItem), false);
});

test('detects duplicate target glyph slots across valid batch rows', () => {
  const project = createStarterProject();
  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  const teh = project.glyphs.find((g) => g.productionName === 'teh')!;

  const items = [
    analyzeBatchSvgItem({
      id: 'a',
      filename: 'beh.svg',
      rawSvgText: VALID_SVG,
      targetGlyph: beh,
      matchKind: 'production_name',
      fontMetrics: project.metrics,
      autoFitToMetrics: true,
      preserveExistingMetrics: true,
    }),
    analyzeBatchSvgItem({
      id: 'b',
      filename: 'U+0628.svg',
      rawSvgText: VALID_SVG,
      targetGlyph: beh,
      matchKind: 'unicode',
      fontMetrics: project.metrics,
      autoFitToMetrics: true,
      preserveExistingMetrics: true,
    }),
    analyzeBatchSvgItem({
      id: 'c',
      filename: 'teh.svg',
      rawSvgText: VALID_SVG,
      targetGlyph: teh,
      matchKind: 'production_name',
      fontMetrics: project.metrics,
      autoFitToMetrics: true,
      preserveExistingMetrics: true,
    }),
  ];

  const duplicates = findDuplicateTargetGlyphIds(items);
  assert.equal(duplicates.has(beh.id), true);
  assert.equal(duplicates.has(teh.id), false);
});
