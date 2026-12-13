import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAdvanceWidth,
  calculateRightSideBearing,
  computeAdaptiveTickStep,
  createDefaultFontMetrics,
  fontYToSvgY,
  svgYToFontY,
} from './fontUnits';

test('fontYToSvgY and svgYToFontY are exact inverses across baseline, ascender, and descender', () => {
  const topFontY = 1000;
  for (const y of [-300, -260, 0, 560, 820, 1000]) {
    const svgY = fontYToSvgY(y, topFontY);
    assert.equal(svgYToFontY(svgY, topFontY), y);
  }
  assert.equal(fontYToSvgY(0, 1000), 1000);
  assert.equal(fontYToSvgY(820, 1000), 180);
});

test('side-bearing and advance-width calculations remain consistent', () => {
  const rsb = calculateRightSideBearing(620, 55, 490);
  assert.equal(rsb, 75);
  assert.equal(calculateAdvanceWidth(55, 490, rsb), 620);
});

test('adaptive ruler tick spacing scales smoothly with zoom', () => {
  const zoomedOut = computeAdaptiveTickStep(0.15);
  const medium = computeAdaptiveTickStep(0.8);
  const zoomedIn = computeAdaptiveTickStep(6.0);

  assert.ok(zoomedOut.majorStep > medium.majorStep);
  assert.ok(medium.majorStep > zoomedIn.majorStep);
  assert.ok(zoomedIn.minorStep > 0);
});

test('createDefaultFontMetrics produces valid proportional metrics for 1000 and 2048 UPM', () => {
  const m1000 = createDefaultFontMetrics(1000);
  const m2048 = createDefaultFontMetrics(2048);

  assert.equal(m1000.baseline, 0);
  assert.equal(m2048.baseline, 0);
  assert.ok(m2048.topMarkZoneTop > m2048.topMarkZoneBottom);
  assert.ok(m2048.bottomMarkZoneTop > m2048.bottomMarkZoneBottom);
});
