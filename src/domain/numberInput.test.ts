import test from 'node:test';
import assert from 'node:assert/strict';
import { canStepNumericValue, stepNumericValue } from './numberInput';

test('stepNumericValue handles integer and coarse 10x stepping cleanly', () => {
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

test('canStepNumericValue disables buttons cleanly at exact min/max boundaries', () => {
  assert.equal(canStepNumericValue(0, -1, 0, 100), false);
  assert.equal(canStepNumericValue(0, 1, 0, 100), true);
  assert.equal(canStepNumericValue(100, 1, 0, 100), false);
  assert.equal(canStepNumericValue(100, -1, 0, 100), true);
  assert.equal(canStepNumericValue(-50, -1), true);
});
