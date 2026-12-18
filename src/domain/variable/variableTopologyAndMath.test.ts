import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GLYPH_FLAG_OVERLAP_SIMPLE,
  computeCubicToQuadraticStepCount,
  convertPathDataToTrueTypeContours,
  encodeSimpleGlyfEntry,
} from '../sfnt/ttfOutlineWriter';
import { checkGlyphMasterCompatibility } from './masterCompatibility';
import {
  convertMasterContoursSynchronized,
  verifyTrueTypeContourTopologyMatch,
} from './synchronizedQuadConverter';
import { DEFAULT_CNTR_AXIS, DEFAULT_WGHT_AXIS } from './variableDesignSpace';
import {
  buildMasterVariationRegions,
  computeAxisRegionScalar,
  interpolateTtfContoursAtLocation,
  interpolateValuesAtLocation,
  normalizeAxisValue,
  resolveGlyphMasterVariations,
  solveMasterDeltas,
} from './variationMath';
import type { VariationAxis } from './variableTypes';

test('V1.1: checkGlyphMasterCompatibility detects mismatches and auto-repairs winding, start-point shift, and mixed segment degrees', () => {
  // Default master: CCW rectangle starting at bottom-left (0, 0)
  const regularPath = ['M 0 0 L 400 0 L 400 300 L 0 300 Z'];

  // Bold master: reversed winding (CW) AND rotated start vertex (+2)
  const boldReversedShifted = ['M 440 340 L 440 -20 L -20 -20 L -20 340 Z'];

  const report = checkGlyphMasterCompatibility(
    [
      { masterId: 'regular', normalizedPathData: regularPath },
      { masterId: 'bold', normalizedPathData: boldReversedShifted },
    ],
    'regular',
  );

  assert.equal(report.compatible, true, report.issues.map((i) => i.message).join('; '));
  assert.equal(report.fallbackToStatic, false);
  assert.ok(report.repairs.some((r) => r.action === 'reversed_winding'));
  assert.ok(report.repairs.some((r) => r.action === 'rotated_start_point'));

  // After repair, bold start vertex must align with bottom-left (-20, -20), not top-right (440, 340)
  const boldAligned = report.alignedContoursByMaster.bold[0];
  assert.equal(boldAligned.startX, -20);
  assert.equal(boldAligned.startY, -20);

  // Mixed segment degree promotion: Light has straight top edge (L), Bold has curved top edge (C)
  const lightFlatTop = ['M 0 0 L 300 0 L 300 200 L 0 200 Z'];
  const boldCurvedTop = ['M 0 0 L 360 0 L 360 240 C 260 280 100 280 0 240 Z'];
  const promoted = checkGlyphMasterCompatibility(
    [
      { masterId: 'light', normalizedPathData: lightFlatTop },
      { masterId: 'bold', normalizedPathData: boldCurvedTop },
    ],
    'light',
  );
  assert.equal(promoted.compatible, true);
  assert.equal(promoted.alignedContoursByMaster.light[0].segments[2].type, 'C');
  assert.equal(promoted.alignedContoursByMaster.bold[0].segments[2].type, 'C');
  // Unchanged straight edges stay compact `L`
  assert.equal(promoted.alignedContoursByMaster.light[0].segments[0].type, 'L');

  // Contour count mismatch must fail cleanly
  const extraContour = ['M 0 0 L 400 0 L 400 300 L 0 300 Z M 100 100 L 100 200 L 200 200 L 200 100 Z'];
  const mismatch = checkGlyphMasterCompatibility(
    [
      { masterId: 'regular', normalizedPathData: regularPath },
      { masterId: 'bold', normalizedPathData: extraContour },
    ],
    'regular',
  );
  assert.equal(mismatch.compatible, false);
  assert.equal(mismatch.fallbackToStatic, true);
  assert.equal(mismatch.issues[0].code, 'CONTOUR_COUNT_MISMATCH');
});

test('V1.2: convertMasterContoursSynchronized locks cubic->quadratic subdivision count across masters and sets OVERLAP_SIMPLE flag', () => {
  // Light master: almost-quadratic cubic (needs only 1 step)
  const lightCubic = { x0: 0, y0: 0, x1: 100, y1: 150, x2: 200, y2: 150, x3: 300, y3: 0 };
  // Black master: strong S-curve cubic (needs >= 3 steps at tolerance=1.0)
  const blackCubic = { x0: 0, y0: 0, x1: 40, y1: 420, x2: 260, y2: -340, x3: 300, y3: 0 };

  const nLight = computeCubicToQuadraticStepCount(lightCubic, 1.0);
  const nBlack = computeCubicToQuadraticStepCount(blackCubic, 1.0);
  assert.ok(nBlack > nLight, `Expected Black S-curve steps (${nBlack}) > Light steps (${nLight})`);

  const lightPath = [
    `M 0 0 C ${lightCubic.x1} ${lightCubic.y1} ${lightCubic.x2} ${lightCubic.y2} 300 0 L 300 200 L 0 200 Z`,
  ];
  const blackPath = [
    `M 0 0 C ${blackCubic.x1} ${blackCubic.y1} ${blackCubic.x2} ${blackCubic.y2} 300 0 L 300 260 L 0 260 Z`,
  ];

  // Confirm naive static conversion breaks topology (different point counts)
  const naiveLight = convertPathDataToTrueTypeContours(lightPath, { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 }, 1.0);
  const naiveBlack = convertPathDataToTrueTypeContours(blackPath, { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 }, 1.0);
  assert.notEqual(naiveLight[0].length, naiveBlack[0].length);

  // Synchronized conversion locks chosenN = max(nLight, nBlack) -> 100% identical point count & onCurve flags
  const compat = checkGlyphMasterCompatibility(
    [
      { masterId: 'light', normalizedPathData: lightPath },
      { masterId: 'black', normalizedPathData: blackPath },
    ],
    'light',
  );
  assert.equal(compat.compatible, true);

  const synced = convertMasterContoursSynchronized(compat.alignedContoursByMaster, { tolerance: 1.0 });
  assert.equal(synced.lockedCubicSteps[0], nBlack);
  const topo = verifyTrueTypeContourTopologyMatch(synced.contoursByMaster);
  assert.equal(topo.ok, true, topo.error ?? '');
  assert.equal(synced.contoursByMaster.light[0].length, synced.contoursByMaster.black[0].length);

  // Multi-contour glyph sets hasOverlap=true and OVERLAP_SIMPLE (0x40) on first point flag in glyf binary
  const twoContourPath = [
    'M 0 0 L 200 0 L 200 200 L 0 200 Z',
    'M 100 50 L 320 50 L 320 250 L 100 250 Z',
  ];
  const twoCompat = checkGlyphMasterCompatibility(
    [
      { masterId: 'regular', normalizedPathData: twoContourPath },
      { masterId: 'bold', normalizedPathData: twoContourPath },
    ],
    'regular',
  );
  const twoSynced = convertMasterContoursSynchronized(twoCompat.alignedContoursByMaster);
  assert.equal(twoSynced.hasOverlap, true);

  const glyfOverlap = encodeSimpleGlyfEntry(twoSynced.contoursByMaster.regular, true);
  const glyfNoOverlap = encodeSimpleGlyfEntry(twoSynced.contoursByMaster.regular, false);
  // Simple glyf header: 10 bytes + 2 * contourCount (endPtsOfContours) + 2 bytes (instructionLength=0) -> first flag byte
  const firstFlagOffset = 10 + twoSynced.contourCount * 2 + 2;
  assert.equal((glyfOverlap.bytes[firstFlagOffset] & GLYPH_FLAG_OVERLAP_SIMPLE) !== 0, true);
  assert.equal((glyfNoOverlap.bytes[firstFlagOffset] & GLYPH_FLAG_OVERLAP_SIMPLE) !== 0, false);
});

test('V1.3: OpenType axis normalization, avar mapping, 4-master intermediate regions, and exact delta recovery (<= 1u)', () => {
  const wghtLinear: VariationAxis = { ...DEFAULT_WGHT_AXIS };
  assert.equal(normalizeAxisValue(300, wghtLinear), -1);
  assert.equal(normalizeAxisValue(400, wghtLinear), 0);
  assert.ok(Math.abs(normalizeAxisValue(700, wghtLinear) - 0.6) < 1e-6);
  assert.equal(normalizeAxisValue(900, wghtLinear), 1);

  // Non-linear avar axisMap
  const wghtAvar: VariationAxis = {
    ...DEFAULT_WGHT_AXIS,
    axisMap: [
      { userValue: 300, designValue: 300 },
      { userValue: 400, designValue: 400 },
      { userValue: 700, designValue: 750 },
      { userValue: 900, designValue: 900 },
    ],
  };
  assert.ok(Math.abs(normalizeAxisValue(700, wghtAvar) - 0.7) < 1e-6);

  // Verify tent scalar boundaries
  assert.equal(computeAxisRegionScalar(0.6, 0, 0.6, 1.0), 1);
  assert.equal(computeAxisRegionScalar(0.3, 0, 0.6, 1.0), 0.5);
  assert.equal(computeAxisRegionScalar(1.0, 0, 0.6, 1.0), 0);
  assert.ok(Math.abs(computeAxisRegionScalar(0.8, 0, 0.6, 1.0) - 0.5) < 1e-12);

  // 4-master DesignSpace: Light 300, Regular 400 (default), Bold 700, Black 900
  const makeBox = (w: number, h: number) => [`M 0 0 L ${w} 0 L ${w} ${h} L 0 ${h} Z`];
  const resolved = resolveGlyphMasterVariations(
    [wghtLinear],
    [
      { masterId: 'm300', location: { wght: 300 }, isDefault: false, normalizedPathData: makeBox(300, 500), advanceWidth: 400, leftSideBearing: 50 },
      { masterId: 'm400', location: { wght: 400 }, isDefault: true, normalizedPathData: makeBox(400, 520), advanceWidth: 500, leftSideBearing: 50 },
      { masterId: 'm700', location: { wght: 700 }, isDefault: false, normalizedPathData: makeBox(560, 580), advanceWidth: 680, leftSideBearing: 60 },
      { masterId: 'm900', location: { wght: 900 }, isDefault: false, normalizedPathData: makeBox(700, 620), advanceWidth: 820, leftSideBearing: 60 },
    ],
  );

  assert.equal(resolved.fallbackToStatic, false);
  assert.equal(resolved.regions.length, 3);

  // Check exact reproduction (<= 1u) at ALL 4 master weights!
  const expectedByWeight: Array<[number, number, number]> = [
    [300, 300, 500],
    [400, 400, 520],
    [700, 560, 580],
    [900, 700, 620],
  ];
  for (const [wght, expW, expH] of expectedByWeight) {
    const pts = interpolateTtfContoursAtLocation(
      resolved.defaultContours,
      resolved.deltaXByRegion,
      resolved.deltaYByRegion,
      resolved.regions,
      [wghtLinear],
      { wght },
    )[0];
    const maxX = Math.max(...pts.map((p) => p.x));
    const maxY = Math.max(...pts.map((p) => p.y));
    assert.ok(Math.abs(maxX - expW) <= 1, `wght=${wght} maxX=${maxX} expected=${expW}`);
    assert.ok(Math.abs(maxY - expH) <= 1, `wght=${wght} maxY=${maxY} expected=${expH}`);
  }

  // Check intermediate interpolation: wght=550 (exact midpoint of 400..700) and wght=800 (midpoint of 700..900)
  const mid550 = interpolateTtfContoursAtLocation(
    resolved.defaultContours,
    resolved.deltaXByRegion,
    resolved.deltaYByRegion,
    resolved.regions,
    [wghtLinear],
    { wght: 550 },
  )[0];
  assert.ok(Math.abs(Math.max(...mid550.map((p) => p.x)) - 480) <= 1); // (400 + 560) / 2
  assert.ok(Math.abs(Math.max(...mid550.map((p) => p.y)) - 550) <= 1); // (520 + 580) / 2

  const mid800 = interpolateTtfContoursAtLocation(
    resolved.defaultContours,
    resolved.deltaXByRegion,
    resolved.deltaYByRegion,
    resolved.regions,
    [wghtLinear],
    { wght: 800 },
  )[0];
  assert.ok(Math.abs(Math.max(...mid800.map((p) => p.x)) - 630) <= 1); // (560 + 700) / 2
  assert.ok(Math.abs(Math.max(...mid800.map((p) => p.y)) - 600) <= 1); // (580 + 620) / 2
});

test('V1.3: 2-axis DesignSpace (wght + CNTR) solves bilinear corner interaction deltas accurately', () => {
  const axes: VariationAxis[] = [{ ...DEFAULT_WGHT_AXIS }, { ...DEFAULT_CNTR_AXIS }];
  const masters = [
    { id: 'def', location: { wght: 400, CNTR: 50 }, isDefault: true },
    { id: 'heavy', location: { wght: 900, CNTR: 50 }, isDefault: false },
    { id: 'highContrast', location: { wght: 400, CNTR: 100 }, isDefault: false },
    { id: 'heavyHighContrast', location: { wght: 900, CNTR: 100 }, isDefault: false },
  ];

  const regions = buildMasterVariationRegions(axes, masters);
  assert.equal(regions.length, 3);
  // Corner master region must appear after the two on-axis regions
  assert.equal(regions[2].masterId, 'heavyHighContrast');

  const locationsById = Object.fromEntries(masters.map((m) => [m.id, m.location]));
  // Suppose corner value has a +40 non-linear interaction on top of additive deltas (100 + 60 + 20 + 40 = 220)
  const deltas = solveMasterDeltas(
    [100],
    {
      heavy: [160],
      highContrast: [120],
      heavyHighContrast: [220],
    },
    regions,
    axes,
    locationsById,
  );

  // Verify exact recovery at all 4 masters
  assert.ok(Math.abs(interpolateValuesAtLocation([100], deltas, regions, axes, { wght: 400, CNTR: 50 })[0] - 100) < 1e-6);
  assert.ok(Math.abs(interpolateValuesAtLocation([100], deltas, regions, axes, { wght: 900, CNTR: 50 })[0] - 160) < 1e-6);
  assert.ok(Math.abs(interpolateValuesAtLocation([100], deltas, regions, axes, { wght: 400, CNTR: 100 })[0] - 120) < 1e-6);
  assert.ok(Math.abs(interpolateValuesAtLocation([100], deltas, regions, axes, { wght: 900, CNTR: 100 })[0] - 220) < 1e-6);

  // Center of quadrant (wght=650 -> u=0.5, CNTR=75 -> v=0.5): 100 + 0.5*60 + 0.5*20 + 0.25*40 = 150
  const center = interpolateValuesAtLocation([100], deltas, regions, axes, { wght: 650, CNTR: 75 })[0];
  assert.ok(Math.abs(center - 150) < 1e-6, `Expected 150, got ${center}`);
});

test('V1.4: resolveGlyphMasterVariations falls back gracefully to static zero deltas for missing or incompatible masters', () => {
  const axes: VariationAxis[] = [{ ...DEFAULT_WGHT_AXIS }];

  // Incompatible topology (triangle vs square)
  const incompatible = resolveGlyphMasterVariations(axes, [
    { masterId: 'reg', location: { wght: 400 }, isDefault: true, normalizedPathData: ['M 0 0 L 400 0 L 400 400 L 0 400 Z'], advanceWidth: 500, leftSideBearing: 50 },
    { masterId: 'bold', location: { wght: 700 }, isDefault: false, normalizedPathData: ['M 0 0 L 400 0 L 200 400 Z'], advanceWidth: 600, leftSideBearing: 50 },
  ]);

  assert.equal(incompatible.fallbackToStatic, true);
  assert.ok(incompatible.fallbackReason && incompatible.fallbackReason.length > 0);
  assert.equal(incompatible.defaultContours.length, 1);
  assert.ok(incompatible.deltaXByRegion[0].every((d) => d === 0));
  assert.ok(incompatible.deltaYByRegion[0].every((d) => d === 0));
  assert.deepEqual(incompatible.advanceWidthDeltaByRegion, [0]);

  // Missing secondary master outline
  const missingLayer = resolveGlyphMasterVariations(axes, [
    { masterId: 'reg', location: { wght: 400 }, isDefault: true, normalizedPathData: ['M 0 0 L 400 0 L 400 400 L 0 400 Z'], advanceWidth: 500, leftSideBearing: 50 },
    { masterId: 'bold', location: { wght: 700 }, isDefault: false, normalizedPathData: [], advanceWidth: 500, leftSideBearing: 50 },
  ]);

  assert.equal(missingLayer.fallbackToStatic, true);
  assert.equal(missingLayer.defaultContours.length, 1);
  assert.ok(missingLayer.deltaXByRegion[0].every((d) => d === 0));
});
