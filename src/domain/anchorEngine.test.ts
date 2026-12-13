import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMissingRecommendedAnchors,
  computeMarkAttachmentPreview,
  createRecommendedAnchor,
  ensureUniqueAnchorName,
  snapAnchorPosition,
  updateGlyphHorizontalMetric,
} from './anchorEngine';
import {
  createDefaultFontMetrics,
  createDefaultGlyphMetrics,
  createDefaultSnapPreferences,
} from './fontUnits';
import type { GlyphDefinition } from './types';

function makeBaseGlyph(): GlyphDefinition {
  const fm = createDefaultFontMetrics(1000);
  return {
    id: 'g_beh',
    productionName: 'beh',
    category: 'arabic_letters',
    baseChar: 'ب',
    referenceDisplay: 'ب',
    unicode: 'U+0628',
    baseUnicode: 'U+0628',
    arabicName: 'باء',
    transliteration: 'Beh',
    joiningType: 'dual',
    form: 'isolated',
    openTypeFeature: null,
    required: true,
    status: 'imported',
    asset: {
      id: 'asset_beh',
      originalFilename: 'beh.svg',
      importedAt: '2026-11-27T00:00:00.000Z',
      rawSvg: '<svg viewBox="0 0 500 300"><path d="M 0 0 L 500 0 L 500 300 L 0 300 Z"/></svg>',
      normalizedPathData: ['M 50 0 L 550 0 L 550 300 L 50 300 Z'],
      fillRule: 'nonzero',
      viewBox: { x: 0, y: 0, width: 500, height: 300 },
      boundsInFontUnits: { minX: 50, minY: 0, maxX: 550, maxY: 300, width: 500, height: 300 },
      warnings: [],
    },
    metrics: {
      ...createDefaultGlyphMetrics(fm),
      advanceWidth: 600,
      leftSideBearing: 50,
      rightSideBearing: 50,
    },
    anchors: [],
    guides: [],
    validationIssues: [],
    notes: '',
    updatedAt: '2026-11-27T00:00:00.000Z',
  };
}

function makeFathaGlyph(): GlyphDefinition {
  const fm = createDefaultFontMetrics(1000);
  return {
    id: 'g_fatha',
    productionName: 'fatha',
    category: 'diacritics',
    baseChar: '\u064E',
    referenceDisplay: 'ـَ',
    unicode: 'U+064E',
    baseUnicode: 'U+064E',
    arabicName: 'فتحة',
    transliteration: 'Fatha',
    joiningType: 'transparent',
    form: 'mark',
    openTypeFeature: 'mark',
    required: true,
    status: 'imported',
    asset: {
      id: 'asset_fatha',
      originalFilename: 'fatha.svg',
      importedAt: '2026-11-27T00:00:00.000Z',
      rawSvg: '<svg viewBox="0 0 120 80"><path d="M 0 0 L 120 0 L 120 80 L 0 80 Z"/></svg>',
      normalizedPathData: ['M 40 650 L 160 650 L 160 730 L 40 730 Z'],
      fillRule: 'nonzero',
      viewBox: { x: 0, y: 0, width: 120, height: 80 },
      boundsInFontUnits: { minX: 40, minY: 650, maxX: 160, maxY: 730, width: 120, height: 80 },
      warnings: [],
    },
    metrics: createDefaultGlyphMetrics(fm, true),
    anchors: [],
    guides: [],
    validationIssues: [],
    notes: '',
    updatedAt: '2026-11-27T00:00:00.000Z',
  };
}

test('createRecommendedAnchor & buildMissingRecommendedAnchors respect Arabic glyph bounds and zones', () => {
  const fm = createDefaultFontMetrics(1000);
  const beh = makeBaseGlyph();
  const anchors = buildMissingRecommendedAnchors(beh, fm);

  assert.equal(anchors.length, 2);
  const top = anchors.find((a) => a.anchorClass === 'top')!;
  const bottom = anchors.find((a) => a.anchorClass === 'bottom')!;

  assert.equal(top.x, 300); // center of [50..550]
  assert.ok(top.y >= fm.topMarkZoneBottom);
  assert.equal(bottom.x, 300);
  assert.ok(bottom.y <= fm.bottomMarkZoneTop);

  const unique = ensureUniqueAnchorName('top', anchors);
  assert.equal(unique, 'top_2');
});

test('snapAnchorPosition snaps anchor to glyph center & metric lines without snapping to itself', () => {
  const fm = createDefaultFontMetrics(1000);
  const prefs = createDefaultSnapPreferences(1000);
  const beh = makeBaseGlyph();
  const ownAnchor = createRecommendedAnchor(beh, 'top', fm, []);
  beh.anchors = [ownAnchor];

  // Probe near outline center X (300) and Arabic Body Height (560)
  const snapped = snapAnchorPosition({
    rawX: 304,
    rawY: 556,
    glyph: beh,
    fontMetrics: fm,
    projectGuides: [],
    snapPreferences: prefs,
    pixelsPerUnit: 0.8,
    excludeAnchorId: ownAnchor.id,
  });

  assert.equal(snapped.x, 300);
  assert.equal(snapped.snapX?.target, 'glyph_bounds');
  assert.equal(snapped.y, 560);
  assert.equal(snapped.snapY?.target, 'metrics');
});

test('computeMarkAttachmentPreview aligns Fatha _top anchor onto Beh top anchor', () => {
  const fm = createDefaultFontMetrics(1000);
  const beh = makeBaseGlyph();
  beh.anchors = buildMissingRecommendedAnchors(beh, fm);

  const fatha = makeFathaGlyph();
  fatha.anchors = buildMissingRecommendedAnchors(fatha, fm);

  const preview = computeMarkAttachmentPreview(beh, fatha);
  assert.ok(preview);
  assert.equal(preview.baseAnchor.anchorClass, 'top');
  assert.equal(preview.markAnchor.anchorClass, 'mark_top');

  // Shifting mark anchor by delta must land exactly on base top anchor
  assert.equal(preview.markAnchor.x + preview.deltaX, preview.baseAnchor.x);
  assert.equal(preview.markAnchor.y + preview.deltaY, preview.baseAnchor.y);
});

test('updateGlyphHorizontalMetric preserves linked side-bearing invariant with outline bounds', () => {
  const beh = makeBaseGlyph();
  const afterLsb = updateGlyphHorizontalMetric(beh, 'leftSideBearing', 80);
  assert.equal(afterLsb.leftSideBearing, 80);
  assert.equal(afterLsb.offsetX, 30);
  assert.equal(afterLsb.rightSideBearing, 20); // 600 - (80 + 500)

  const afterRsb = updateGlyphHorizontalMetric({ ...beh, metrics: afterLsb }, 'rightSideBearing', 100);
  assert.equal(afterRsb.advanceWidth, 80 + 500 + 100);
});
