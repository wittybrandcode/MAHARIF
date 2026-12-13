import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateArabicGlyphInventory,
  getCoveragePresetConfig,
  reconcileGlyphInventory,
} from './arabicInventory';
import { createDefaultFontMetrics } from './fontUnits';

test('joining-aware Arabic rules assign exact positional forms for dual, right, and non-joining letters', () => {
  const metrics = createDefaultFontMetrics(1000);
  const coverage = getCoveragePresetConfig('full_arabic_editorial');
  const glyphs = generateArabicGlyphInventory(coverage, metrics, '2026-11-23T00:00:00.000Z');

  // Dual-joining letter Beh (U+0628) must have all 4 forms
  const behSlots = glyphs.filter((g) => g.baseUnicode === 'U+0628' && g.category === 'arabic_letters');
  assert.deepEqual(
    behSlots.map((g) => g.productionName),
    ['beh', 'beh.init', 'beh.medi', 'beh.fina'],
  );

  // Right-joining letters (Alef, Dal, Thal, Reh, Zain, Waw) must ONLY have isolated and final forms
  const rightJoiningKeys = ['alef', 'dal', 'thal', 'reh', 'zain', 'waw'];
  for (const key of rightJoiningKeys) {
    const matches = glyphs.filter(
      (g) => g.category === 'arabic_letters' && (g.productionName === key || g.productionName.startsWith(`${key}.`)),
    );
    assert.deepEqual(
      matches.map((g) => g.productionName),
      [key, `${key}.fina`],
      `Right-joining letter ${key} must never generate initial or medial forms`,
    );
  }

  // Non-joining Hamza (U+0621) must only have isolated form
  const hamzaSlots = glyphs.filter((g) => g.baseUnicode === 'U+0621');
  assert.deepEqual(
    hamzaSlots.map((g) => g.productionName),
    ['hamza'],
  );
});

test('contextual forms never receive independent Unicode cmap assignments', () => {
  const metrics = createDefaultFontMetrics(1000);
  const glyphs = generateArabicGlyphInventory(
    getCoveragePresetConfig('full_arabic_editorial'),
    metrics,
  );

  const contextualGlyphs = glyphs.filter(
    (g) => g.form === 'initial' || g.form === 'medial' || g.form === 'final' || g.form === 'ligature',
  );
  assert.ok(contextualGlyphs.length > 50);

  for (const glyph of contextualGlyphs) {
    assert.equal(
      glyph.unicode,
      null,
      `Contextual/ligature glyph ${glyph.productionName} must have unicode === null (mapped via OpenType GSUB)`,
    );
    assert.ok(
      glyph.openTypeFeature !== null,
      `Contextual/ligature glyph ${glyph.productionName} must specify an OpenType feature tag`,
    );
  }

  // Nominal isolated forms carry Unicode cmap
  const behIsol = glyphs.find((g) => g.productionName === 'beh');
  assert.equal(behIsol?.unicode, 'U+0628');
  assert.equal(behIsol?.openTypeFeature, null);

  const behMedi = glyphs.find((g) => g.productionName === 'beh.medi');
  assert.equal(behMedi?.unicode, null);
  assert.equal(behMedi?.baseUnicode, 'U+0628');
  assert.equal(behMedi?.openTypeFeature, 'medi');
});

test('reconcileGlyphInventory preserves existing slot data when coverage groups change', () => {
  const metrics = createDefaultFontMetrics(1000);
  const initialCoverage = getCoveragePresetConfig('standard_arabic');
  const initialGlyphs = generateArabicGlyphInventory(initialCoverage, metrics);

  const modifiedGlyphs = initialGlyphs.map((g) =>
    g.productionName === 'beh.medi'
      ? {
          ...g,
          notes: 'Keep sharp tooth curve',
          metrics: { ...g.metrics, advanceWidth: 420 },
        }
      : g,
  );

  const expandedCoverage = getCoveragePresetConfig('arabic_extended');
  const reconciled = reconcileGlyphInventory(modifiedGlyphs, expandedCoverage, metrics);

  assert.ok(reconciled.length > initialGlyphs.length, 'Adding diacritics & numerals increases slot count');

  const preservedBehMedi = reconciled.find((g) => g.productionName === 'beh.medi');
  assert.equal(preservedBehMedi?.notes, 'Keep sharp tooth curve');
  assert.equal(preservedBehMedi?.metrics.advanceWidth, 420);

  const fatha = reconciled.find((g) => g.productionName === 'fatha');
  assert.ok(fatha, 'Diacritic fatha should be added');
  assert.equal(fatha?.metrics.advanceWidth, 0, 'Combining marks default to 0 advance width');

  const emDash = reconciled.find((g) => g.productionName === 'emDash');
  assert.ok(emDash, 'Optional emDash punctuation slot should be present');
  assert.equal(emDash?.unicode, 'U+2014');
  assert.equal(emDash?.required, false);
});
