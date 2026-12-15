import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGlyphLookupMap } from './componentResolver';
import {
  applySpacingDragDelta,
  buildSpacingContextTokens,
  computeHorizontalSpacingBands,
  getRecommendedSpacingPreset,
  resolvePreviewMarksForGlyph,
  snapAnchorDragCoordinates,
} from './spacingRulerEngine';
import type { FontMetrics, GlyphDefinition } from './types';

const TEST_METRICS: FontMetrics = {
  unitsPerEm: 1000,
  baseline: 0,
  ascender: 800,
  descender: -250,
  arabicBodyHeight: 560,
  topMarkZoneBottom: 620,
  topMarkZoneTop: 860,
  bottomMarkZoneTop: -80,
  bottomMarkZoneBottom: -280,
  capHeight: 700,
  xHeight: 480,
  defaultAdvanceWidth: 600,
  defaultSideBearing: 50,
};

function makeRectGlyph(overrides: {
  id: string;
  productionName: string;
  baseChar: string;
  form?: GlyphDefinition['form'];
  category?: GlyphDefinition['category'];
  drawn?: boolean;
  minX?: number;
  maxX?: number;
  minY?: number;
  maxY?: number;
  advanceWidth?: number;
  lsb?: number;
  rsb?: number;
  anchors?: GlyphDefinition['anchors'];
}): GlyphDefinition {
  const {
    id,
    productionName,
    baseChar,
    form = 'isolated',
    category = 'arabic_letters',
    drawn = true,
    minX = 50,
    maxX = 550,
    minY = 0,
    maxY = 500,
    advanceWidth = 600,
    lsb = 50,
    rsb = 50,
    anchors = [],
  } = overrides;

  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);

  return {
    id,
    productionName,
    unicode: form === 'isolated' || form === 'mark' ? 'U+0628' : null,
    baseUnicode: 'U+0628',
    baseChar,
    referenceDisplay: baseChar,
    arabicName: productionName,
    transliteration: productionName,
    category,
    form,
    joiningType: category === 'diacritics' ? 'transparent' : 'dual',
    openTypeFeature: null,
    required: true,
    status: drawn ? 'imported' : 'empty',
    metrics: {
      advanceWidth,
      leftSideBearing: lsb,
      rightSideBearing: rsb,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio: true,
      lsbLink: null,
      rsbLink: null,
    },
    asset: drawn
      ? {
          id: `asset_${id}`,
          originalFilename: `${productionName}.svg`,
          importedAt: '2026-01-01T00:00:00.000Z',
          rawSvg: '',
          normalizedPathData: [
            `M ${minX} ${minY} L ${maxX} ${minY} L ${maxX} ${maxY} L ${minX} ${maxY} Z`,
          ],
          fillRule: 'nonzero',
          viewBox: { x: minX, y: 0, width, height },
          boundsInFontUnits: {
            minX,
            minY,
            maxX,
            maxY,
            width,
            height,
          },
          warnings: [],
        }
      : null,
    components: [],
    anchors,
    guides: [],
    validationIssues: [],
    notes: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

test('getRecommendedSpacingPreset adapts automatically to Arabic positional form', () => {
  assert.equal(getRecommendedSpacingPreset({ form: 'isolated', category: 'arabic_letters' }), 'alef_frame');
  assert.equal(getRecommendedSpacingPreset({ form: 'initial', category: 'arabic_letters' }), 'noon_join');
  assert.equal(getRecommendedSpacingPreset({ form: 'medial', category: 'arabic_letters' }), 'noon_join');
  assert.equal(getRecommendedSpacingPreset({ form: 'final', category: 'arabic_letters' }), 'noon_join');
});

test('computeHorizontalSpacingBands accurately resolves drawn, live-draft, negative, and empty sidebearings', () => {
  const beh = makeRectGlyph({
    id: 'beh',
    productionName: 'beh',
    baseChar: 'ب',
    minX: 60,
    maxX: 540,
    advanceWidth: 600,
    lsb: 60,
    rsb: 60,
  });
  const emptyBeh = makeRectGlyph({
    id: 'beh_empty',
    productionName: 'beh_empty',
    baseChar: 'ب',
    drawn: false,
    advanceWidth: 620,
    lsb: 50,
    rsb: 70,
  });

  const lookup = buildGlyphLookupMap([beh, emptyBeh]);

  const drawnBands = computeHorizontalSpacingBands(beh, lookup);
  assert.equal(drawnBands.hasRealInk, true);
  assert.equal(drawnBands.inkMinX, 60);
  assert.equal(drawnBands.inkMaxX, 540);
  assert.equal(drawnBands.inkWidth, 480);
  assert.equal(drawnBands.lsb, 60);
  assert.equal(drawnBands.rsb, 60);
  assert.equal(drawnBands.isLsbNegative, false);

  // Live draft shifting offsetX left into negative LSB overhang
  const draftBands = computeHorizontalSpacingBands(beh, lookup, {
    ...beh.metrics,
    offsetX: beh.metrics.offsetX - 80,
    leftSideBearing: -20,
    advanceWidth: 500,
  });
  assert.equal(draftBands.inkMinX, -20);
  assert.equal(draftBands.inkMaxX, 460);
  assert.equal(draftBands.lsb, -20);
  assert.equal(draftBands.rsb, 40);
  assert.equal(draftBands.isLsbNegative, true);
  assert.equal(draftBands.isRsbNegative, false);

  // Empty glyph synthesizes stable ink span from LSB/RSB/AW
  const emptyBands = computeHorizontalSpacingBands(emptyBeh, lookup);
  assert.equal(emptyBands.hasRealInk, false);
  assert.equal(emptyBands.inkMinX, 50);
  assert.equal(emptyBands.inkMaxX, 550);
  assert.equal(emptyBands.inkWidth, 500);
});

test('applySpacingDragDelta snaps LSB and RSB/AW drags cleanly on both drawn and empty glyphs', () => {
  const beh = makeRectGlyph({
    id: 'beh',
    productionName: 'beh',
    baseChar: 'ب',
    minX: 50,
    maxX: 550,
    advanceWidth: 600,
    lsb: 50,
    rsb: 50,
  });
  const empty = makeRectGlyph({
    id: 'empty',
    productionName: 'teh',
    baseChar: 'ت',
    drawn: false,
    advanceWidth: 600,
    lsb: 50,
    rsb: 50,
  });
  const lookup = buildGlyphLookupMap([beh, empty]);

  // Default 5u snap on drawn LSB drag
  const nextLsb = applySpacingDragDelta({
    glyph: beh,
    handle: 'lsb',
    targetFontX: 83,
    glyphsById: lookup,
    modifier: 'default',
  });
  assert.equal(nextLsb.leftSideBearing, 85);
  assert.equal(nextLsb.offsetX, 35);
  assert.equal(nextLsb.rightSideBearing, 15);
  assert.equal(nextLsb.advanceWidth, 600);

  // Coarse 10u snap on drawn RSB/AW drag
  const nextAw = applySpacingDragDelta({
    glyph: beh,
    handle: 'rsb',
    targetFontX: 676,
    glyphsById: lookup,
    modifier: 'coarse',
  });
  assert.equal(nextAw.advanceWidth, 680);
  assert.equal(nextAw.rightSideBearing, 130);

  // Fine 1u snap on empty RSB/AW drag preserves ghost ink width (500u)
  const nextEmptyAw = applySpacingDragDelta({
    glyph: empty,
    handle: 'rsb',
    targetFontX: 643,
    glyphsById: lookup,
    modifier: 'fine',
  });
  assert.equal(nextEmptyAw.advanceWidth, 643);
  assert.equal(nextEmptyAw.rightSideBearing, 93);
  assert.equal(nextEmptyAw.advanceWidth - nextEmptyAw.leftSideBearing - nextEmptyAw.rightSideBearing, 500);
});

test('buildSpacingContextTokens lays out RTL neighbors accurately around Origin 0u..AW', () => {
  const alef = makeRectGlyph({ id: 'alef', productionName: 'alef', baseChar: 'ا', advanceWidth: 300 });
  const noonInit = makeRectGlyph({ id: 'noon_init', productionName: 'noon.init', baseChar: 'ن', form: 'initial', advanceWidth: 400 });
  const noonFina = makeRectGlyph({ id: 'noon_fina', productionName: 'noon.fina', baseChar: 'ن', form: 'final', advanceWidth: 450 });
  const behMedi = makeRectGlyph({ id: 'beh_medi', productionName: 'beh.medi', baseChar: 'ب', form: 'medial', advanceWidth: 380 });
  const all = [alef, noonInit, noonFina, behMedi];
  const lookup = buildGlyphLookupMap(all);

  // Medial glyph with auto preset -> noon.init on RIGHT (x = 380), noon.fina on LEFT (x = -450)
  const mediTokens = buildSpacingContextTokens({
    activeGlyph: behMedi,
    allGlyphs: all,
    glyphsById: lookup,
    fontMetrics: TEST_METRICS,
    preset: 'auto',
  });
  assert.equal(mediTokens.length, 3);
  assert.equal(mediTokens[0].glyph?.productionName, 'noon.fina');
  assert.equal(mediTokens[0].originX, -450);
  assert.equal(mediTokens[1].isActive, true);
  assert.equal(mediTokens[1].originX, 0);
  assert.equal(mediTokens[1].advanceWidth, 380);
  assert.equal(mediTokens[2].glyph?.productionName, 'noon.init');
  assert.equal(mediTokens[2].originX, 380);

  // Custom Arabic string containing the active glyph baseChar splits cleanly around active slot
  const customTokens = buildSpacingContextTokens({
    activeGlyph: behMedi,
    allGlyphs: all,
    glyphsById: lookup,
    fontMetrics: TEST_METRICS,
    preset: 'custom',
    customText: 'نبن',
  });
  assert.equal(customTokens.length, 3);
  assert.equal(customTokens[1].isActive, true);
  assert.equal(customTokens[2].glyph?.productionName, 'noon.init');
  assert.equal(customTokens[0].glyph?.productionName, 'noon.fina');
});

test('snapAnchorDragCoordinates and resolvePreviewMarksForGlyph compute live mark alignment', () => {
  const snapped = snapAnchorDragCoordinates(312.6, 644.1, 'default');
  assert.deepEqual(snapped, { x: 315, y: 645 });

  const fineSnapped = snapAnchorDragCoordinates(312.6, 644.1, 'fine');
  assert.deepEqual(fineSnapped, { x: 313, y: 644 });

  const beh = makeRectGlyph({
    id: 'beh',
    productionName: 'beh',
    baseChar: 'ب',
    anchors: [
      { id: 'a_top', name: 'top', anchorClass: 'top', x: 300, y: 640 },
      { id: 'a_bot', name: 'bottom', anchorClass: 'bottom', x: 300, y: -90 },
    ],
  });
  const fatha = makeRectGlyph({
    id: 'fatha',
    productionName: 'fatha',
    baseChar: 'َ',
    form: 'mark',
    category: 'diacritics',
    minX: 40,
    maxX: 160,
    minY: 600,
    maxY: 680,
    advanceWidth: 0,
    anchors: [{ id: 'm_top', name: '_top', anchorClass: 'mark_top', x: 100, y: 600 }],
  });

  const all = [beh, fatha];
  const lookup = buildGlyphLookupMap(all);

  const marks = resolvePreviewMarksForGlyph(beh, all, lookup);
  const fathaRes = marks.find((m) => m.id === 'fatha');
  assert.ok(fathaRes);
  assert.equal(fathaRes.hasRealArtwork, true);
  assert.ok(fathaRes.attachment);
  assert.equal(fathaRes.attachment.deltaX, 200);
  assert.equal(fathaRes.attachment.deltaY, 40);

  // Draft anchor move reflects immediately in resolved mark attachment
  const movedMarks = resolvePreviewMarksForGlyph(beh, all, lookup, [
    { id: 'a_top', name: 'top', anchorClass: 'top', x: 350, y: 700 },
  ]);
  const movedFatha = movedMarks.find((m) => m.id === 'fatha');
  assert.equal(movedFatha?.attachment?.deltaX, 250);
  assert.equal(movedFatha?.attachment?.deltaY, 100);
});
