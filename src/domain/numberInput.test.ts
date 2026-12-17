import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canStepNumericValue,
  getWheelStepDirection,
  scrubNumericValue,
  stepNumericValue,
} from './numberInput';

test('stepNumericValue handles integer, coarse 10x, and fine 0.1x stepping cleanly', () => {
  assert.equal(stepNumericValue({ currentValue: 600, direction: 1, step: 1 }), 601);
  assert.equal(stepNumericValue({ currentValue: 600, direction: -1, step: 1 }), 599);
  assert.equal(
    stepNumericValue({ currentValue: 600, direction: 1, step: 1, coarse: true }),
    610,
  );
  assert.equal(
    stepNumericValue({ currentValue: 50, direction: -1, step: 5, coarse: true }),
    0,
  );
  assert.equal(
    stepNumericValue({ currentValue: 10, direction: 1, step: 1, fine: true }),
    10.1,
  );
  assert.equal(
    stepNumericValue({ currentValue: 10.1, direction: -1, step: 1, fine: true }),
    10,
  );
});

test('stepNumericValue avoids floating point drift on fractional scale steps', () => {
  assert.equal(stepNumericValue({ currentValue: 1.0, direction: 1, step: 0.05 }), 1.05);
  assert.equal(stepNumericValue({ currentValue: 1.05, direction: 1, step: 0.05 }), 1.1);
  assert.equal(stepNumericValue({ currentValue: 1.1, direction: -1, step: 0.05 }), 1.05);
  assert.equal(
    stepNumericValue({ currentValue: 1, direction: 1, step: 0.05, coarse: true }),
    1.5,
  );
});

test('stepNumericValue clamps to min and max and handles invalid/empty text', () => {
  assert.equal(
    stepNumericValue({ currentValue: 0, direction: -1, step: 10, min: 0 }),
    0,
  );
  assert.equal(
    stepNumericValue({ currentValue: 38, direction: 1, step: 5, max: 40 }),
    40,
  );
  assert.equal(
    stepNumericValue({ currentValue: '', direction: 1, step: 1, min: 5 }),
    6,
  );
  assert.equal(stepNumericValue({ currentValue: '-', direction: -1, step: 1 }), -1);
});

test('scrubNumericValue converts horizontal drag pixels with modifiers and clamping', () => {
  assert.equal(scrubNumericValue({ startValue: 100, deltaPx: 9, pixelsPerStep: 3, step: 1 }), 103);
  assert.equal(scrubNumericValue({ startValue: 100, deltaPx: -12, pixelsPerStep: 3, step: 5 }), 80);
  assert.equal(
    scrubNumericValue({ startValue: 100, deltaPx: 6, pixelsPerStep: 3, step: 1, coarse: true }),
    120,
  );
  assert.equal(
    scrubNumericValue({ startValue: 10, deltaPx: 6, pixelsPerStep: 3, step: 1, fine: true }),
    10.2,
  );
  assert.equal(
    scrubNumericValue({ startValue: 95, deltaPx: 30, pixelsPerStep: 3, step: 2, max: 100 }),
    100,
  );
  assert.equal(
    scrubNumericValue({ startValue: 2, deltaPx: -30, pixelsPerStep: 3, step: 2, min: 0 }),
    0,
  );
});

test('getWheelStepDirection maps wheel deltaY cleanly', () => {
  assert.equal(getWheelStepDirection(-100), 1);
  assert.equal(getWheelStepDirection(100), -1);
  assert.equal(getWheelStepDirection(0), 0);
  assert.equal(getWheelStepDirection(Number.NaN), 0);
});

test('canStepNumericValue disables buttons cleanly at exact min/max boundaries', () => {
  assert.equal(canStepNumericValue(0, -1, 0, 100), false);
  assert.equal(canStepNumericValue(0, 1, 0, 100), true);
  assert.equal(canStepNumericValue(100, 1, 0, 100), false);
  assert.equal(canStepNumericValue(100, -1, 0, 100), true);
  assert.equal(canStepNumericValue(-50, -1), true);
});
