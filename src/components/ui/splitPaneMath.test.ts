import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampSplitSize,
  computeKeyboardSplitDelta,
  computePointerSplitSize,
} from './splitPaneMath';

test('clampSplitSize constrains values inside [min, max] and handles invalid numbers', () => {
  assert.equal(clampSplitSize(300, 200, 440), 300);
  assert.equal(clampSplitSize(120, 200, 440), 200);
  assert.equal(clampSplitSize(620, 200, 440), 440);
  assert.equal(clampSplitSize(Number.NaN, 200, 440), 200);
});

test('computePointerSplitSize respects primarySide and RTL/LTR orientation', () => {
  // LTR end pane (right side): dragging left (-40px) expands pane
  assert.deepEqual(
    computePointerSplitSize({
      startSize: 300,
      deltaPx: -40,
      direction: 'horizontal',
      primarySide: 'end',
      dir: 'ltr',
      min: 240,
      max: 440,
    }),
    { size: 340, shouldCollapse: false },
  );

  // RTL end pane (left side): dragging right (+40px) expands pane
  assert.deepEqual(
    computePointerSplitSize({
      startSize: 300,
      deltaPx: 40,
      direction: 'horizontal',
      primarySide: 'end',
      dir: 'rtl',
      min: 240,
      max: 440,
    }),
    { size: 340, shouldCollapse: false },
  );

  // Vertical bottom pane (end): dragging up (-30px) expands height
  assert.deepEqual(
    computePointerSplitSize({
      startSize: 100,
      deltaPx: -30,
      direction: 'vertical',
      primarySide: 'end',
      dir: 'rtl',
      min: 64,
      max: 240,
    }),
    { size: 130, shouldCollapse: false },
  );
});

test('computePointerSplitSize signals collapse past threshold when collapsible is enabled', () => {
  const collapsed = computePointerSplitSize({
    startSize: 220,
    deltaPx: 80, // shrinks LTR end pane by 80 -> 140 <= 200 - 48
    direction: 'horizontal',
    primarySide: 'end',
    dir: 'ltr',
    min: 200,
    max: 440,
    collapsible: true,
    collapseThresholdPx: 48,
  });
  assert.equal(collapsed.shouldCollapse, true);
  assert.equal(collapsed.size, 200);
});

test('computeKeyboardSplitDelta supports Shift modifier and directional axes', () => {
  assert.equal(
    computeKeyboardSplitDelta('ArrowLeft', false, 'horizontal', 'end', 'ltr'),
    8,
  );
  assert.equal(
    computeKeyboardSplitDelta('ArrowLeft', true, 'horizontal', 'end', 'ltr'),
    32,
  );
  assert.equal(
    computeKeyboardSplitDelta('ArrowRight', false, 'horizontal', 'end', 'rtl'),
    8,
  );
  assert.equal(
    computeKeyboardSplitDelta('ArrowUp', true, 'vertical', 'end', 'ltr'),
    32,
  );
  assert.equal(
    computeKeyboardSplitDelta('ArrowUp', false, 'horizontal', 'end', 'ltr'),
    0,
  );
});
