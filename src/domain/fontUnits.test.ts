import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGridSubdivisionPreset,
  calculateAdvanceWidth,
  calculateRightSideBearing,
  computeAdaptiveTickStep,
  createDefaultFontMetrics,
  createDefaultSnapPreferences,
  fontYToSvgY,
  GRID_SUBDIVISION_PRESETS,
  resolveIntegerGridMetrics,
  resolveZoomAdaptiveGrid,
  scaleIntegerGridSpacing,
  snapGridSpacingToIntegerSubdivision,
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

test('quick grid subdivision presets (4, 6, 8, 10) purely divide the major square into strictly finer exact integers', () => {
  assert.deepEqual([...GRID_SUBDIVISION_PRESETS], [4, 6, 8, 10]);

  // 1000 UPM default major = 120u (LCM of 4, 6, 8, 10): 30u -> 20u -> 15u -> 12u
  const cells1000 = GRID_SUBDIVISION_PRESETS.map((p) => buildGridSubdivisionPreset(p, 1000));
  assert.deepEqual(
    cells1000.map((m) => [m.majorStep, m.minorStep, m.centerOffset]),
    [
      [120, 30, 60],
      [120, 20, 60],
      [120, 15, 60],
      [120, 12, 60],
    ],
  );

  // 2048 UPM default major = 240u: 60u -> 40u -> 30u -> 24u
  const cells2048 = GRID_SUBDIVISION_PRESETS.map((p) => buildGridSubdivisionPreset(p, 2048));
  assert.deepEqual(
    cells2048.map((m) => [m.majorStep, m.minorStep, m.centerOffset]),
    [
      [240, 60, 120],
      [240, 40, 120],
      [240, 30, 120],
      [240, 24, 120],
    ],
  );

  // Dividing a custom fine major (e.g. 60u or 24u or 10u) goes below 10u down to 1u exact integers
  assert.deepEqual(
    GRID_SUBDIVISION_PRESETS.map((p) => buildGridSubdivisionPreset(p, 1000, 60).minorStep),
    [15, 10, 8, 6],
  );
  assert.deepEqual(
    GRID_SUBDIVISION_PRESETS.map((p) => buildGridSubdivisionPreset(p, 1000, 24).minorStep),
    [6, 4, 3, 2],
  );
  assert.equal(buildGridSubdivisionPreset(6, 1000, 6).minorStep, 1);
  assert.equal(buildGridSubdivisionPreset(10, 1000, 10).minorStep, 1);

  // Default snap preferences start with 6 subdivisions on the UPM LCM major square
  const def1000 = createDefaultSnapPreferences(1000);
  assert.equal(def1000.gridSubdivisions, 6);
  assert.equal(def1000.gridSpacing, 120);
  assert.equal(def1000.gridSpacing / def1000.gridSubdivisions, 20);

  const def2048 = createDefaultSnapPreferences(2048);
  assert.equal(def2048.gridSubdivisions, 6);
  assert.equal(def2048.gridSpacing, 240);
  assert.equal(def2048.gridSpacing / def2048.gridSubdivisions, 40);
});

test('resolveIntegerGridMetrics and snapGridSpacingToIntegerSubdivision eliminate fractional minor squares', () => {
  // Legacy / non-divisible combinations never yield fractional steps
  const cases: Array<[number, number, number, number]> = [
    [50, 6, 48, 8], // 50/6 = 8.333 -> rounds to 8u cell -> 48u major
    [100, 6, 102, 17], // 100/6 = 16.666 -> rounds to 17u cell -> 102u major
    [128, 5, 130, 26], // 128/5 = 25.6 -> rounds to 26u cell -> 130u major
    [75, 8, 72, 9], // 75/8 = 9.375 -> rounds to 9u cell -> 72u major
    [60, 6, 60, 10], // already exact
    [3, 6, 6, 1], // floor to >= 1u per cell
  ];

  for (const [rawMajor, subs, expectedMajor, expectedMinor] of cases) {
    const resolved = resolveIntegerGridMetrics(rawMajor, subs);
    assert.equal(resolved.majorStep, expectedMajor);
    assert.equal(resolved.minorStep, expectedMinor);
    assert.equal(Number.isInteger(resolved.minorStep), true);
    assert.equal(Number.isInteger(resolved.majorStep), true);
    assert.equal(resolved.majorStep % resolved.subdivisions, 0);
    assert.equal(resolved.hasExactCenter, subs % 2 === 0 && subs >= 2);
    assert.equal(
      snapGridSpacingToIntegerSubdivision(rawMajor, subs),
      expectedMajor,
    );
  }

  // Upper clamp stays an exact multiple of subdivisions
  assert.equal(snapGridSpacingToIntegerSubdivision(600, 6, 512), 510);
  assert.equal(snapGridSpacingToIntegerSubdivision(600, 8, 512), 512);
});

test('resolveZoomAdaptiveGrid refines minor squares by exact integer divisors down to 1u at deep zoom', () => {
  // Default 120u / 6 = 20u minor cell
  const macro = resolveZoomAdaptiveGrid(120, 6, 0.6);
  assert.equal(macro.microStep, null);
  assert.equal(macro.effectiveSnapStep, 20);
  assert.equal(macro.isUnitGridActive, false);

  const midZoom = resolveZoomAdaptiveGrid(120, 6, 2.0);
  assert.equal(midZoom.microStep, 10);
  assert.equal(midZoom.minorStep % midZoom.microStep!, 0);
  assert.equal(midZoom.effectiveSnapStep, 10);

  const fineZoom = resolveZoomAdaptiveGrid(120, 6, 4.0);
  assert.equal(fineZoom.microStep, 5);
  assert.equal(fineZoom.minorStep % fineZoom.microStep!, 0);

  const veryFineZoom = resolveZoomAdaptiveGrid(120, 6, 9.5);
  assert.equal(veryFineZoom.microStep, 2);
  assert.equal(veryFineZoom.minorStep % veryFineZoom.microStep!, 0);

  const unitZoom = resolveZoomAdaptiveGrid(120, 6, 12.0);
  assert.equal(unitZoom.microStep, 1);
  assert.equal(unitZoom.effectiveSnapStep, 1);
  assert.equal(unitZoom.isUnitGridActive, true);

  // Every preset (4, 6, 8, 10) at both 1000 & 2048 UPM yields exact divisors across zoom levels
  for (const upm of [1000, 2048] as const) {
    for (const preset of GRID_SUBDIVISION_PRESETS) {
      const base = buildGridSubdivisionPreset(preset, upm);
      for (const ppu of [0.5, 1.5, 3.0, 6.0, 12.0]) {
        const g = resolveZoomAdaptiveGrid(base.majorStep, base.subdivisions, ppu);
        assert.equal(Number.isInteger(g.effectiveSnapStep), true);
        assert.ok(g.effectiveSnapStep >= 1);
        if (g.microStep !== null) {
          assert.equal(g.minorStep % g.microStep, 0);
        }
      }
    }
  }
});

test('scaleIntegerGridSpacing (halve, double, unit, reset) keeps exact integer cells down to 1u', () => {
  const h1 = scaleIntegerGridSpacing(120, 6, 'halve', 1000);
  assert.equal(h1.majorStep, 60);
  assert.equal(h1.minorStep, 10);

  const h2 = scaleIntegerGridSpacing(h1.majorStep, 6, 'halve', 1000);
  assert.equal(h2.majorStep, 30);
  assert.equal(h2.minorStep, 5);

  const unit = scaleIntegerGridSpacing(120, 6, 'unit', 1000);
  assert.equal(unit.majorStep, 6);
  assert.equal(unit.minorStep, 1);

  // Halving at 1u floors safely at 1u
  const floorCheck = scaleIntegerGridSpacing(6, 6, 'halve', 1000);
  assert.equal(floorCheck.minorStep, 1);
  assert.equal(floorCheck.majorStep, 6);

  const doubled = scaleIntegerGridSpacing(6, 6, 'double', 1000);
  assert.equal(doubled.minorStep, 2);
  assert.equal(doubled.majorStep, 12);

  const reset1000 = scaleIntegerGridSpacing(6, 6, 'reset', 1000);
  assert.equal(reset1000.majorStep, 120);
  assert.equal(reset1000.minorStep, 20);

  const reset2048 = scaleIntegerGridSpacing(6, 6, 'reset', 2048);
  assert.equal(reset2048.majorStep, 240);
  assert.equal(reset2048.minorStep, 40);
});
