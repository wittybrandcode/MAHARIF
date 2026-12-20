import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceTransitionPhase,
  computeAnimatedAxisCoords,
  deriveInitialPhaseFromAxis,
  evaluateTransitionWave,
  findNearestNamedInstance,
  formatVariationSettingsCss,
  interpolateAxisValue,
} from './variableTransitionMath';
import type { NamedVariationInstance, VariationAxis } from './variableTypes';

const WGHT_AXIS: VariationAxis = {
  tag: 'wght',
  nameEn: 'Weight',
  nameAr: 'الوزن',
  minValue: 300,
  defaultValue: 400,
  maxValue: 900,
};

const CNTR_AXIS: VariationAxis = {
  tag: 'CNTR',
  nameEn: 'Contrast',
  nameAr: 'التباين',
  minValue: 0,
  defaultValue: 50,
  maxValue: 100,
};

const INSTANCES: NamedVariationInstance[] = [
  { id: 'light', nameEn: 'Light', nameAr: 'خفيف', postScriptSuffix: 'Light', coordinates: { wght: 300, CNTR: 50 }, weightClass: 300 },
  { id: 'regular', nameEn: 'Regular', nameAr: 'عادي', postScriptSuffix: 'Regular', coordinates: { wght: 400, CNTR: 50 }, weightClass: 400, isDefault: true },
  { id: 'bold', nameEn: 'Bold', nameAr: 'عريض', postScriptSuffix: 'Bold', coordinates: { wght: 700, CNTR: 50 }, weightClass: 700 },
  { id: 'black-hc', nameEn: 'Black HC', nameAr: 'سميك متباين', postScriptSuffix: 'BlackHC', coordinates: { wght: 900, CNTR: 100 }, weightClass: 900 },
];

test('evaluateTransitionWave produces smooth ping-pong and linear loop waves', () => {
  assert.equal(Math.round(evaluateTransitionWave(0, 'ping_pong') * 1000), 0);
  assert.equal(Math.round(evaluateTransitionWave(0.5, 'ping_pong') * 1000), 1000);
  assert.equal(Math.round(evaluateTransitionWave(1, 'ping_pong') * 1000), 0);
  assert.equal(Math.round(evaluateTransitionWave(0.25, 'ping_pong') * 1000), 500);

  assert.equal(Math.round(evaluateTransitionWave(0, 'loop') * 1000), 0);
  assert.equal(Math.round(evaluateTransitionWave(0.5, 'loop') * 1000), 500);
  assert.equal(Math.round(evaluateTransitionWave(1.25, 'loop') * 1000), 250);
});

test('advanceTransitionPhase respects speed multipliers and wraps inside [0, 1)', () => {
  assert.equal(advanceTransitionPhase(0, 1200, 1, 4800), 0.25);
  assert.equal(advanceTransitionPhase(0, 1200, 2, 4800), 0.5);
  assert.equal(advanceTransitionPhase(0, 1200, 0.5, 4800), 0.125);
  assert.equal(advanceTransitionPhase(0.75, 2400, 1, 4800), 0.25);
});

test('interpolateAxisValue clamps and rounds axis values', () => {
  assert.equal(interpolateAxisValue(WGHT_AXIS, -0.5), 300);
  assert.equal(interpolateAxisValue(WGHT_AXIS, 0.5), 600);
  assert.equal(interpolateAxisValue(WGHT_AXIS, 1.5), 900);
});

test('computeAnimatedAxisCoords animates selected axes with phase offset', () => {
  const single = computeAnimatedAxisCoords([WGHT_AXIS, CNTR_AXIS], ['wght'], 0.5, 'ping_pong');
  assert.deepEqual(single, { wght: 900 });

  const both = computeAnimatedAxisCoords([WGHT_AXIS, CNTR_AXIS], ['wght', 'CNTR'], 0.5, 'ping_pong');
  assert.equal(both.wght, 900);
  assert.equal(both.CNTR, 50); // phase shifted by 0.25 -> cosine wave = 0.5
});

test('deriveInitialPhaseFromAxis round-trips accurately for ping_pong and loop', () => {
  for (const val of [300, 450, 600, 750, 900]) {
    const pPing = deriveInitialPhaseFromAxis(WGHT_AXIS, val, 'ping_pong');
    assert.equal(interpolateAxisValue(WGHT_AXIS, evaluateTransitionWave(pPing, 'ping_pong')), val);
  }
  for (const val of [300, 450, 600, 750]) {
    const pLoop = deriveInitialPhaseFromAxis(WGHT_AXIS, val, 'loop');
    assert.equal(interpolateAxisValue(WGHT_AXIS, evaluateTransitionWave(pLoop, 'loop')), val);
  }
  // At max (900), loop wraps smoothly back to 0 (300)
  const pLoopMax = deriveInitialPhaseFromAxis(WGHT_AXIS, 900, 'loop');
  assert.equal(pLoopMax, 1);
  assert.equal(interpolateAxisValue(WGHT_AXIS, evaluateTransitionWave(pLoopMax, 'loop')), 300);
});

test('findNearestNamedInstance and formatVariationSettingsCss match multi-axis coordinates', () => {
  const nearBold = findNearestNamedInstance([WGHT_AXIS, CNTR_AXIS], INSTANCES, {
    wght: 680,
    CNTR: 45,
  });
  assert.equal(nearBold?.id, 'bold');

  const nearBlackHc = findNearestNamedInstance([WGHT_AXIS, CNTR_AXIS], INSTANCES, {
    wght: 880,
    CNTR: 95,
  });
  assert.equal(nearBlackHc?.id, 'black-hc');

  assert.equal(
    formatVariationSettingsCss([WGHT_AXIS, CNTR_AXIS], { wght: 525.6, CNTR: 80 }),
    '"wght" 526, "CNTR" 80',
  );
});
