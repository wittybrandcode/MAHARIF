import assert from 'node:assert/strict';
import test from 'node:test';
import { getCoveragePresetConfig } from './arabicInventory';
import { buildGlyphLookupMap } from './componentResolver';
import {
  buildAllArabicFamiliesLinkPatches,
  buildFamilyMetricLinkPatches,
  buildFamilyMetricUnlinkPatches,
  propagateLinkedMetrics,
  resolveArabicMetricFamilyContext,
} from './metricsLinking';
import { createFontProject } from './projectFactory';
import {
  applySpacingDragDelta,
  buildSpacingContextTokens,
  computeHorizontalSpacingBands,
  SPACING_STRING_PRESETS,
} from './spacingRulerEngine';

function createTestProject() {
  return createFontProject({
    familyName: 'Visual Metrics Test',
    styleName: 'Regular',
    designer: 'MAHARIF QA',
    foundry: 'MAHARIF',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });
}

test('SPACING_STRING_PRESETS exposes both ن ن [الحرف] ن ن (noon_frame) and ا ا [الحرف] ا ا (alef_frame) rhythm presets', () => {
  const project = createTestProject();
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const beh = project.glyphs.find((g) => g.productionName === 'beh');
  assert.ok(beh, 'Expected isolated beh glyph');

  const presetIds = SPACING_STRING_PRESETS.map((p) => p.id);
  assert.ok(presetIds.includes('noon_frame'), 'Expected noon_frame preset');
  assert.ok(presetIds.includes('alef_frame'), 'Expected alef_frame preset');

  const noonTokens = buildSpacingContextTokens({
    activeGlyph: beh,
    allGlyphs: project.glyphs,
    glyphsById,
    fontMetrics: project.metrics,
    preset: 'noon_frame',
  });
  assert.equal(noonTokens.length, 5, 'Expected 2 noon before + active + 2 noon after');
  assert.deepEqual(
    noonTokens.map((t) => (t.isActive ? 'ACTIVE' : t.fallbackChar)),
    ['ن', 'ن', 'ACTIVE', 'ن', 'ن'],
  );

  const alefTokens = buildSpacingContextTokens({
    activeGlyph: beh,
    allGlyphs: project.glyphs,
    glyphsById,
    fontMetrics: project.metrics,
    preset: 'alef_frame',
  });
  assert.equal(alefTokens.length, 5);
  assert.deepEqual(
    alefTokens.map((t) => (t.isActive ? 'ACTIVE' : t.fallbackChar)),
    ['ا', 'ا', 'ACTIVE', 'ا', 'ا'],
  );
});

test('resolveArabicMetricFamilyContext resolves family from both master (beh) and sibling (teh.medi) and supports 1-click link/unlink', () => {
  const project = createTestProject();
  const beh = project.glyphs.find((g) => g.productionName === 'beh');
  const teh = project.glyphs.find((g) => g.productionName === 'teh');
  const theh = project.glyphs.find((g) => g.productionName === 'theh');
  const tehMedi = project.glyphs.find((g) => g.productionName === 'teh.medi');
  const alef = project.glyphs.find((g) => g.productionName === 'alef');
  assert.ok(beh && teh && theh && tehMedi && alef);

  // Non-family glyph returns null
  assert.equal(resolveArabicMetricFamilyContext(alef, project.glyphs), null);

  // Resolving from master beh
  const fromMaster = resolveArabicMetricFamilyContext(beh, project.glyphs);
  assert.ok(fromMaster);
  assert.equal(fromMaster.family.id, 'beh_family');
  assert.equal(fromMaster.isActiveMaster, true);
  assert.equal(fromMaster.masterGlyph.productionName, 'beh');
  assert.deepEqual(
    fromMaster.siblings.map((s) => s.productionName),
    ['teh', 'theh'],
  );
  assert.equal(fromMaster.unlinkedCount, 2);

  // Resolving from medial sibling teh.medi still resolves beh.medi as master!
  const fromSibling = resolveArabicMetricFamilyContext(tehMedi, project.glyphs);
  assert.ok(fromSibling);
  assert.equal(fromSibling.family.id, 'beh_family');
  assert.equal(fromSibling.suffix, '.medi');
  assert.equal(fromSibling.isActiveMaster, false);
  assert.equal(fromSibling.masterGlyph.productionName, 'beh.medi');
  assert.deepEqual(
    fromSibling.siblings.map((s) => s.productionName),
    ['teh.medi', 'theh.medi'],
  );

  // 1-click Link Family links teh & theh to beh, then dragging beh propagates to siblings
  const linkPatches = buildFamilyMetricLinkPatches(beh, project.glyphs, { lsb: true, rsb: true });
  assert.equal(linkPatches.length, 2);
  const patchMap = new Map(linkPatches.map((p) => [p.glyphId, p.metrics]));
  let workingGlyphs = project.glyphs.map((g) =>
    patchMap.has(g.id) ? { ...g, metrics: patchMap.get(g.id)! } : g,
  );

  const afterLinkCtx = resolveArabicMetricFamilyContext(
    workingGlyphs.find((g) => g.id === teh.id)!,
    workingGlyphs,
  );
  assert.ok(afterLinkCtx);
  assert.equal(afterLinkCtx.linkedCount, 2);
  assert.equal(afterLinkCtx.unlinkedCount, 0);

  // Drag beh's RSB/AW handle from 600u -> 680u and verify propagation to teh & theh
  const lookup = buildGlyphLookupMap(workingGlyphs);
  const currentBeh = workingGlyphs.find((g) => g.id === beh.id)!;
  const draggedMetrics = applySpacingDragDelta({
    glyph: currentBeh,
    handle: 'rsb',
    targetFontX: 680,
    glyphsById: lookup,
    modifier: 'default',
  });
  assert.equal(draggedMetrics.advanceWidth, 680);

  workingGlyphs = workingGlyphs.map((g) =>
    g.id === beh.id ? { ...g, metrics: draggedMetrics } : g,
  );
  const propagated = propagateLinkedMetrics(workingGlyphs);
  const updatedTeh = propagated.glyphs.find((g) => g.id === teh.id)!;
  const updatedTheh = propagated.glyphs.find((g) => g.id === theh.id)!;
  assert.equal(updatedTeh.metrics.rightSideBearing, draggedMetrics.rightSideBearing);
  assert.equal(updatedTheh.metrics.rightSideBearing, draggedMetrics.rightSideBearing);

  const bands = computeHorizontalSpacingBands(updatedTeh, buildGlyphLookupMap(propagated.glyphs));
  assert.equal(bands.rsb, draggedMetrics.rightSideBearing);

  // 1-click Unlink Family clears both siblings cleanly
  const unlinkPatches = buildFamilyMetricUnlinkPatches(
    propagated.glyphs.find((g) => g.id === beh.id)!,
    propagated.glyphs,
  );
  assert.equal(unlinkPatches.length, 2);
  assert.equal(unlinkPatches[0].metrics.lsbLink, null);
  assert.equal(unlinkPatches[0].metrics.rsbLink, null);
});

test('buildAllArabicFamiliesLinkPatches links all unlinked Arabic rasm families in one pass and is idempotent', () => {
  const project = createTestProject();
  const patches = buildAllArabicFamiliesLinkPatches(project.glyphs);
  assert.ok(patches.length >= 24, `Expected >=24 Arabic sibling links, got ${patches.length}`);

  const patchMap = new Map(patches.map((p) => [p.glyphId, p.metrics]));
  const linkedGlyphs = project.glyphs.map((g) =>
    patchMap.has(g.id) ? { ...g, metrics: patchMap.get(g.id)! } : g,
  );

  // Running a second time produces 0 remaining patches (idempotent)
  const secondPass = buildAllArabicFamiliesLinkPatches(linkedGlyphs);
  assert.equal(secondPass.length, 0);
});
