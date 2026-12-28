import assert from 'node:assert/strict';
import test from 'node:test';
import { getCoveragePresetConfig } from './arabicInventory';
import { buildGlyphLookupMap } from './componentResolver';
import {
  classifyInventoryCellVisualTier,
  computeInventoryQuickFilterCounts,
  formatProjectUpdatedLabel,
  INVENTORY_QUICK_FILTERS,
  matchesInventoryQuickFilter,
} from './libraryPresentationModel';
import { createFontProject } from './projectFactory';
import type { GlyphDefinition } from './types';

function makeDummyAsset() {
  return {
    id: 'asset_test',
    originalFilename: 'test.svg',
    rawSvg: '<svg viewBox="0 0 100 100"><path d="M0 0 L100 0 L100 100 L0 100 Z"/></svg>',
    normalizedPathData: ['M0 0 L100 0 L100 100 L0 100 Z'],
    fillRule: 'nonzero' as const,
    viewBox: { x: 0, y: 0, width: 100, height: 100 },
    boundsInFontUnits: { minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100 },
    warnings: [],
    importedAt: '2026-12-27T10:00:00.000Z',
  };
}

test('libraryPresentationModel (Chapter 1.3)', async (t) => {
  await t.test('exposes the exact 6 flat Inventory quick filters in logical order', () => {
    assert.deepEqual(
      INVENTORY_QUICK_FILTERS.map((f) => f.id),
      ['all', 'drawn', 'missing', 'joining_forms', 'diacritics', 'alternates'],
    );
  });

  await t.test('classifies glyph cells cleanly across Ready, Composite, Drawn, Review, Invalid, and Empty', () => {
    const project = createFontProject({
      familyName: 'Test Foundry',
      styleName: 'Regular',
      designer: 'Tester',
      foundry: 'MAHARIF',
      version: '1.0',
      templateId: 'naskh_editorial',
      unitsPerEm: 1000,
      coverage: getCoveragePresetConfig('standard_arabic'),
    });
    const base = project.glyphs[0];

    assert.equal(classifyInventoryCellVisualTier(base, false), 'empty');

    const readyGlyph: GlyphDefinition = { ...base, status: 'ready', asset: makeDummyAsset() };
    assert.equal(classifyInventoryCellVisualTier(readyGlyph, true), 'ready');

    const draftGlyph: GlyphDefinition = { ...base, status: 'imported', asset: makeDummyAsset() };
    assert.equal(classifyInventoryCellVisualTier(draftGlyph, true), 'drawn');

    const reviewGlyph: GlyphDefinition = { ...base, status: 'needs_review', asset: makeDummyAsset() };
    assert.equal(classifyInventoryCellVisualTier(reviewGlyph, true), 'review');

    const invalidGlyph: GlyphDefinition = { ...base, status: 'invalid', asset: makeDummyAsset() };
    assert.equal(classifyInventoryCellVisualTier(invalidGlyph, true), 'invalid');

    const compositeGlyph: GlyphDefinition = {
      ...base,
      status: 'imported',
      asset: null,
      components: [
        {
          id: 'c1',
          sourceGlyphId: base.id,
          offsetX: 0,
          offsetY: 0,
          scaleX: 1,
          scaleY: 1,
          rotationDeg: 0,
          order: 0,
        },
      ],
    };
    assert.equal(classifyInventoryCellVisualTier(compositeGlyph, true), 'composite');
  });

  await t.test('computes accurate quick-filter counts and filters Drawn, Missing, Positional Forms, Marks, and Alternates', () => {
    const project = createFontProject({
      familyName: 'Filter Check',
      styleName: 'Regular',
      designer: 'Tester',
      foundry: 'MAHARIF',
      version: '1.0',
      templateId: 'naskh_editorial',
      unitsPerEm: 1000,
      coverage: getCoveragePresetConfig('full_arabic_editorial'),
    });

    // Draw two glyphs: one isolated (alef), one initial (beh.init)
    const updatedGlyphs = project.glyphs.map((g) =>
      g.productionName === 'alef' || g.productionName === 'beh.init'
        ? { ...g, status: 'ready' as const, asset: makeDummyAsset() }
        : g,
    );
    const map = buildGlyphLookupMap(updatedGlyphs);
    const counts = computeInventoryQuickFilterCounts(updatedGlyphs, map);

    assert.equal(counts.all, updatedGlyphs.length);
    assert.equal(counts.drawn, 2);
    assert.equal(counts.missing, updatedGlyphs.length - 2);
    assert.ok(counts.joining_forms > 0, 'Expected Arabic positional joining forms');
    assert.ok(counts.diacritics > 0, 'Expected diacritic marks');

    const drawnMatches = updatedGlyphs.filter((g) => matchesInventoryQuickFilter(g, 'drawn', map));
    assert.equal(drawnMatches.length, 2);

    const joiningMatches = updatedGlyphs.filter((g) =>
      matchesInventoryQuickFilter(g, 'joining_forms', map),
    );
    assert.equal(joiningMatches.length, counts.joining_forms);
    assert.ok(
      joiningMatches.every((g) => g.form === 'initial' || g.form === 'medial' || g.form === 'final'),
    );
  });

  await t.test('formats human-friendly relative timestamps in both EN and AR', () => {
    const now = Date.parse('2026-12-27T12:00:00.000Z');
    assert.equal(formatProjectUpdatedLabel('2026-12-27T11:59:45.000Z', 'en', now), 'Just now');
    assert.equal(formatProjectUpdatedLabel('2026-12-27T11:59:45.000Z', 'ar', now), 'الآن');
    assert.equal(formatProjectUpdatedLabel('2026-12-27T11:45:00.000Z', 'en', now), '15m ago');
    assert.equal(formatProjectUpdatedLabel('2026-12-27T11:45:00.000Z', 'ar', now), 'منذ 15 د');
    assert.equal(formatProjectUpdatedLabel('2026-12-27T09:00:00.000Z', 'en', now), '3h ago');
    assert.equal(formatProjectUpdatedLabel('2026-12-26T10:00:00.000Z', 'en', now), 'Yesterday');
    assert.equal(formatProjectUpdatedLabel('2026-12-26T10:00:00.000Z', 'ar', now), 'أمس');
  });
});
