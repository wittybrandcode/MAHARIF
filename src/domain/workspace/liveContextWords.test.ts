import assert from 'node:assert/strict';
import test from 'node:test';
import { shapeArabicTextForPreview } from '../arabicShapingEngine';
import { createStarterProject } from '../projectFactory';
import {
  buildLiveContextWordPresets,
  describeStripGlyph,
  getPositionalFormMeta,
  getPrimaryContextWordForGlyph,
  shapedPreviewContainsGlyph,
} from './liveContextWords';

test('buildLiveContextWordPresets produces verified Arabic words for all 4 dual-joining positional forms', () => {
  const project = createStarterProject();
  const names = [
    'beh',
    'beh.init',
    'beh.medi',
    'beh.fina',
    'seen',
    'seen.init',
    'seen.medi',
    'seen.fina',
    'ain',
    'ain.init',
    'ain.medi',
    'ain.fina',
    'meem',
    'meem.init',
    'meem.medi',
    'meem.fina',
  ];

  for (const prodName of names) {
    const glyph = project.glyphs.find((g) => g.productionName === prodName);
    assert.ok(glyph, `Expected glyph ${prodName} in starter project`);

    const presets = buildLiveContextWordPresets(glyph, project);
    assert.ok(
      presets.length >= 2,
      `Expected at least 2 context word presets for ${prodName}, got ${presets.length}`,
    );
    assert.equal(presets[0].isPrimary, true);

    for (const preset of presets) {
      assert.equal(
        shapedPreviewContainsGlyph(preset.text, glyph.id, project),
        true,
        `Preset "${preset.text}" must shape to include ${prodName} (${glyph.id})`,
      );
    }
  }
});

test('buildLiveContextWordPresets produces verified Arabic words for right-joining letters (isol & fina)', () => {
  const project = createStarterProject();
  const rightJoinNames = [
    'alef',
    'alef.fina',
    'dal',
    'dal.fina',
    'reh',
    'reh.fina',
    'waw',
    'waw.fina',
    'tehMarbuta',
    'tehMarbuta.fina',
  ];

  for (const prodName of rightJoinNames) {
    const glyph = project.glyphs.find((g) => g.productionName === prodName);
    assert.ok(glyph, `Expected glyph ${prodName} in starter project`);

    const presets = buildLiveContextWordPresets(glyph, project);
    assert.ok(presets.length >= 2, `Expected >= 2 presets for ${prodName}`);

    for (const preset of presets) {
      const shaped = shapeArabicTextForPreview(preset.text, project);
      assert.ok(
        shaped.tokens.some((tok) => tok.glyph?.id === glyph.id),
        `Preset "${preset.text}" must resolve to ${prodName}`,
      );
    }
  }
});

test('buildLiveContextWordPresets handles diacritic marks, ligatures, numerals, and punctuation', () => {
  const project = createStarterProject();

  const marks = project.glyphs.filter((g) => g.category === 'diacritics').slice(0, 6);
  assert.ok(marks.length > 0, 'Expected diacritics in starter project');
  for (const mark of marks) {
    const primary = getPrimaryContextWordForGlyph(mark, project);
    assert.equal(
      shapedPreviewContainsGlyph(primary, mark.id, project),
      true,
      `Primary word "${primary}" must include mark ${mark.productionName}`,
    );
  }

  const ligatures = project.glyphs.filter((g) => g.category === 'ligatures').slice(0, 4);
  for (const lig of ligatures) {
    const primary = getPrimaryContextWordForGlyph(lig, project);
    assert.equal(
      shapedPreviewContainsGlyph(primary, lig.id, project),
      true,
      `Primary word "${primary}" must include ligature ${lig.productionName}`,
    );
  }

  const numeral = project.glyphs.find((g) => g.category === 'numerals');
  if (numeral) {
    const primary = getPrimaryContextWordForGlyph(numeral, project);
    assert.equal(shapedPreviewContainsGlyph(primary, numeral.id, project), true);
  }
});

test('getPositionalFormMeta and describeStripGlyph return accurate bilingual EN/AR labels', () => {
  const project = createStarterProject();
  const behMedi = project.glyphs.find((g) => g.productionName === 'beh.medi')!;
  const behInit = project.glyphs.find((g) => g.productionName === 'beh.init')!;

  const mediMeta = getPositionalFormMeta(behMedi.form);
  assert.equal(mediMeta.code, 'MEDI');
  assert.equal(mediMeta.labelEn, 'Medial');
  assert.equal(mediMeta.labelAr, 'وسط');

  const activeDesc = describeStripGlyph(behMedi, behMedi.id);
  assert.ok(activeDesc.ariaLabelEn.includes('Active glyph'));
  assert.ok(activeDesc.ariaLabelAr.includes('الحرف النشط'));

  const neighborDesc = describeStripGlyph(behInit, behMedi.id);
  assert.ok(neighborDesc.ariaLabelEn.includes('Jump to edit'));
  assert.ok(neighborDesc.ariaLabelAr.includes('تحرير الحرف المجاور'));
});

test('every Arabic letter, hamza form, diacritic, and ligature in starter project resolves to itself in Auto mode', () => {
  const project = createStarterProject();
  const scopedGlyphs = project.glyphs.filter(
    (g) =>
      g.baseChar &&
      g.productionName !== 'space' &&
      (g.category === 'arabic_letters' ||
        g.category === 'hamza_forms' ||
        g.category === 'diacritics' ||
        g.category === 'ligatures'),
  );
  assert.ok(scopedGlyphs.length >= 100, `Expected >= 100 Arabic glyphs, got ${scopedGlyphs.length}`);

  const failures: string[] = [];
  for (const glyph of scopedGlyphs) {
    const primary = getPrimaryContextWordForGlyph(glyph, project);
    if (!shapedPreviewContainsGlyph(primary, glyph.id, project)) {
      failures.push(`${glyph.productionName} (${glyph.form}) -> "${primary}"`);
    }
  }
  assert.deepEqual(
    failures,
    [],
    `Some starter glyphs did not resolve to themselves in Auto context word:\n${failures.join('\n')}`,
  );
});
