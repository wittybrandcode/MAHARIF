import assert from 'node:assert/strict';
import test from 'node:test';
import { createSampleDemoFontProject } from '../starterSampleProject';
import {
  computeRightSideBearingAdjustment,
  resolveLiveWordNeighbors,
} from './workspaceNeighborContext';

test('resolveLiveWordNeighbors resolves exact RTL right/left neighbors from live Arabic word with kerning shifts', () => {
  const project = createSampleDemoFontProject();
  const seenMedi = project.glyphs.find((g) => g.productionName === 'seen.medi');
  const behInit = project.glyphs.find((g) => g.productionName === 'beh.init');
  const meemFina = project.glyphs.find((g) => g.productionName === 'meem.fina');
  assert.ok(seenMedi && behInit && meemFina);

  const result = resolveLiveWordNeighbors(project, seenMedi, 'بسم');
  assert.equal(result.source, 'live_word');
  assert.equal(result.rightNeighbor?.productionName, 'beh.init');
  assert.equal(result.leftNeighbor?.productionName, 'meem.fina');
  assert.equal(typeof result.rightShiftX, 'number');
  assert.equal(typeof result.leftShiftX, 'number');
  assert.ok((result.rightShiftX ?? 0) > 0, 'right neighbor in RTL sits at positive X');
  assert.ok((result.leftShiftX ?? 0) < 0, 'left neighbor in RTL sits at negative X');
});

test('resolveLiveWordNeighbors falls back cleanly when active glyph is absent from custom word', () => {
  const project = createSampleDemoFontProject();
  const behInit = project.glyphs.find((g) => g.productionName === 'beh.init');
  assert.ok(behInit);

  const result = resolveLiveWordNeighbors(project, behInit, 'سلام');
  assert.equal(result.source, 'auto_fallback');
  assert.equal(result.rightNeighbor, null);
  assert.ok(result.leftNeighbor !== null);
});

test('computeRightSideBearingAdjustment updates AW and RSB while preserving LSB + width + RSB = AW', () => {
  const rawBounds = { minX: 40, minY: 0, maxX: 440, maxY: 260, width: 400, height: 260 };
  const initialMetrics = {
    advanceWidth: 500,
    leftSideBearing: 40,
    rightSideBearing: 60,
    offsetX: 0,
    offsetY: 0,
    scaleX: 1,
    scaleY: 1,
    lockAspectRatio: true,
  };

  const next = computeRightSideBearingAdjustment({
    targetAdvanceEdgeFontX: 540,
    initialMetrics,
    rawBounds,
  });

  assert.equal(next.advanceWidth, 540);
  assert.equal(next.leftSideBearing, 40);
  assert.equal(next.offsetX, 0);
  assert.equal(next.rightSideBearing, 100);
  assert.equal(next.leftSideBearing + rawBounds.width + next.rightSideBearing, next.advanceWidth);
});
