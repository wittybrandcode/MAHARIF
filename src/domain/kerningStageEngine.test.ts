import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGlyphLookupMap } from './componentResolver';
import { createDefaultFontMetrics, createDefaultGlyphMetrics } from './fontUnits';
import {
  computeGlyphStageSidebearings,
  computeKerningStageCaliper,
  computeKerningStageViewport,
  resolveKerningStageShortcut,
  selectAdjacentKerningPair,
} from './kerningStageEngine';
import type { GlyphDefinition } from './types';

function makeGlyph(opts: {
  id: string;
  name: string;
  char: string;
  drawn?: boolean;
  minX?: number;
  maxX?: number;
  minY?: number;
  maxY?: number;
  aw?: number;
  lsb?: number;
  rsb?: number;
}): GlyphDefinition {
  const fm = createDefaultFontMetrics(1000);
  const gm = createDefaultGlyphMetrics(fm, false);
  const drawn = opts.drawn ?? true;
  const minX = opts.minX ?? 50;
  const maxX = opts.maxX ?? 550;
  const minY = opts.minY ?? 0;
  const maxY = opts.maxY ?? 560;
  const aw = opts.aw ?? 600;
  const lsb = opts.lsb ?? minX;
  const rsb = opts.rsb ?? aw - maxX;
  return {
    id: opts.id,
    productionName: opts.name,
    arabicName: opts.name,
    transliteration: opts.name,
    unicode: 'U+0627',
    baseUnicode: 'U+0627',
    baseChar: opts.char,
    referenceDisplay: opts.char,
    form: 'isolated',
    joiningType: 'right',
    openTypeFeature: null,
    category: 'arabic_letters',
    required: true,
    status: drawn ? 'imported' : 'empty',
    metrics: {
      ...gm,
      advanceWidth: aw,
      leftSideBearing: lsb,
      rightSideBearing: rsb,
    },
    asset: drawn
      ? {
          id: `asset_${opts.id}`,
          originalFilename: `${opts.name}.svg`,
          importedAt: '2026-01-01T00:00:00.000Z',
          rawSvg: '',
          normalizedPathData: [
            `M ${minX} ${minY} L ${maxX} ${minY} L ${maxX} ${maxY} L ${minX} ${maxY} Z`,
          ],
          fillRule: 'nonzero',
          viewBox: { x: minX, y: 0, width: maxX - minX, height: maxY - minY },
          boundsInFontUnits: {
            minX,
            minY,
            maxX,
            maxY,
            width: maxX - minX,
            height: maxY - minY,
          },
          warnings: [],
        }
      : null,
    components: [],
    anchors: [],
    guides: [],
    validationIssues: [],
    notes: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

test('computeKerningStageViewport locks 0u at the seam and lays out left glyph with signed RTL kerning', () => {
  const fm = createDefaultFontMetrics(1000);
  const vpZero = computeKerningStageViewport({
    stageWidth: 900,
    stageHeight: 320,
    leftRulerW: 48,
    topRulerH: 24,
    metrics: fm,
    rightAw: 500,
    leftAw: 600,
    effectiveKern: 0,
  });

  assert.equal(vpZero.rightOriginX, 0);
  assert.equal(vpZero.leftOriginX, -600);
  assert.ok(vpZero.rulerXMin < -600);
  assert.ok(vpZero.rulerXMax > 500);
  assert.ok(vpZero.rulerYMax > fm.ascender);
  assert.ok(vpZero.rulerYMin < fm.descender);

  // Tightening by -80u moves left glyph right by +80u across the 0u seam
  const vpTight = computeKerningStageViewport({
    stageWidth: 900,
    stageHeight: 320,
    leftRulerW: 48,
    topRulerH: 24,
    metrics: fm,
    rightAw: 500,
    leftAw: 600,
    effectiveKern: -80,
  });
  assert.equal(vpTight.leftOriginX, -520);
  assert.equal(vpTight.leftOriginX + 600, 80);
});

test('computeKerningStageCaliper measures real ink gap, detects collision, and falls back for empty glyphs', () => {
  const fm = createDefaultFontMetrics(1000);
  const dal = makeGlyph({ id: 'dal', name: 'dal', char: 'د', minX: 40, maxX: 460, aw: 500 });
  const alef = makeGlyph({ id: 'alef', name: 'alef', char: 'ا', minX: 60, maxX: 240, aw: 300 });
  const emptyBeh = makeGlyph({ id: 'beh', name: 'beh', char: 'ب', drawn: false, aw: 600, lsb: 50, rsb: 50 });
  const lookup = buildGlyphLookupMap([dal, alef, emptyBeh]);

  // Unkerned gap between dal (lsb=40) and alef (rsb=60): 40 + 60 = 100u (balanced)
  const balanced = computeKerningStageCaliper({
    rightGlyph: dal,
    leftGlyph: alef,
    rightAw: 500,
    leftAw: 300,
    effectiveKern: 0,
    glyphsById: lookup,
    metrics: fm,
  });
  assert.ok(balanced);
  assert.equal(balanced.isEstimated, false);
  assert.equal(balanced.minGapUnits, 100);
  assert.equal(balanced.classification, 'balanced');

  // Tightening by -125u causes -25u ink collision
  const collision = computeKerningStageCaliper({
    rightGlyph: dal,
    leftGlyph: alef,
    rightAw: 500,
    leftAw: 300,
    effectiveKern: -125,
    glyphsById: lookup,
    metrics: fm,
  });
  assert.ok(collision);
  assert.equal(collision.minGapUnits, -25);
  assert.equal(collision.classification, 'collision');

  // Empty glyph falls back to estimated sidebearing distance (40 + 50 - 30 = 60u)
  const estimated = computeKerningStageCaliper({
    rightGlyph: dal,
    leftGlyph: emptyBeh,
    rightAw: 500,
    leftAw: 600,
    effectiveKern: -30,
    glyphsById: lookup,
    metrics: fm,
  });
  assert.ok(estimated);
  assert.equal(estimated.isEstimated, true);
  assert.equal(estimated.minGapUnits, 60);
  assert.equal(estimated.classification, 'balanced');

  // Sidebearing spans resolve cleanly
  const span = computeGlyphStageSidebearings(dal, 0, 500, lookup);
  assert.equal(span.lsb, 40);
  assert.equal(span.rsb, 40);
  assert.equal(span.inkMinX, 40);
  assert.equal(span.inkMaxX, 460);
});

test('resolveKerningStageShortcut and selectAdjacentKerningPair handle arrows, Shift, 0, and Tab wrapping', () => {
  assert.deepEqual(resolveKerningStageShortcut({ key: 'ArrowRight' }), { type: 'adjust', delta: -1 });
  assert.deepEqual(resolveKerningStageShortcut({ key: 'ArrowRight', shiftKey: true }), { type: 'adjust', delta: -10 });
  assert.deepEqual(resolveKerningStageShortcut({ key: 'ArrowLeft' }), { type: 'adjust', delta: 1 });
  assert.deepEqual(resolveKerningStageShortcut({ key: 'ArrowLeft', shiftKey: true }), { type: 'adjust', delta: 10 });
  assert.deepEqual(resolveKerningStageShortcut({ key: '0', code: 'Digit0' }), { type: 'reset_zero' });
  assert.deepEqual(resolveKerningStageShortcut({ key: 'Tab' }), { type: 'step_pair', direction: 1 });
  assert.deepEqual(resolveKerningStageShortcut({ key: 'Tab', shiftKey: true }), { type: 'step_pair', direction: -1 });
  assert.equal(resolveKerningStageShortcut({ key: 'ArrowRight', ctrlKey: true }), null);

  const list = [
    { rightName: 'dal', leftName: 'alef', contextWord: 'دار' },
    { rightName: 'reh', leftName: 'alef', contextWord: 'رأس' },
    { rightName: 'waw', leftName: 'alef', contextWord: 'واو' },
  ];
  assert.deepEqual(selectAdjacentKerningPair(list, 'dal', 'alef', 1), list[1]);
  assert.deepEqual(selectAdjacentKerningPair(list, 'waw', 'alef', 1), list[0]);
  assert.deepEqual(selectAdjacentKerningPair(list, 'dal', 'alef', -1), list[2]);
  assert.deepEqual(selectAdjacentKerningPair(list, 'beh', 'alef', 1), list[0]);
});
