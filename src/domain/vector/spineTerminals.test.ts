import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSpineTerminalHandles,
  createLiveSpineFromDraftPoints,
  buildLiveSpineContours,
  expandLiveSpineToRings,
  flipLiveSpineWidthProfile,
} from './liveSpineEngine';
import {
  ARABIC_TERMINAL_PRESETS,
  applyTerminalHandleDrag,
  resolveTerminalConfig,
} from './spineTerminals';
import {
  buildFreehandQalamFastPreviewPath,
  createLiveSpineFromFreehandSamples,
  fitFreehandStrokeToSpineNodes,
  type FreehandRawSample,
} from './freehandSpineFitter';

function signedArea(ring: Array<{ x: number; y: number }>): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

function makeStraightTestSpine() {
  return createLiveSpineFromDraftPoints(
    [
      { x: 100, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
      { x: 420, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
    {
      id: 'sp_term_test',
      name: 'Spine Test',
      mode: 'perpendicular',
      baseWidth: 72,
      baseAngleDeg: 38,
      baseContrast: 0.2,
      startCap: 'chisel',
      endCap: 'taper',
    },
  );
}

test('True plane-sliced Chisel respects absolute/relative angles and ink softness without negative area', () => {
  const spine = makeStraightTestSpine();
  spine.startCap = 'chisel';
  spine.endCap = 'chisel';
  spine.startCapConfig = { angleMode: 'absolute', angleDeg: 40, cornerSoftness: 0.25 };
  spine.endCapConfig = { angleMode: 'relative', angleDeg: 25, cornerSoftness: 0.15 };

  const rings = expandLiveSpineToRings(spine);
  assert.equal(rings.length, 1);
  assert.ok(rings[0].length >= 12, 'filleted chisel cap should emit smooth corner points');
  assert.ok(signedArea(rings[0]) > 15000, 'ring should be valid positive CCW outline');

  // Verify asymmetric widths still produce a valid, non-bowtied ring
  spine.widthStops = [
    { id: 's0', position: 0, widthLeft: 56, widthRight: 18 },
    { id: 's1', position: 1, widthLeft: 18, widthRight: 56 },
  ];
  const asymRings = expandLiveSpineToRings(spine);
  assert.equal(asymRings.length, 1);
  assert.ok(signedArea(asymRings[0]) > 10000);
});

test('Parametric Curved Taper responds to length, tipWidth, curve, and lateral bias', () => {
  const shortSpine = makeStraightTestSpine();
  shortSpine.startCap = 'flat';
  shortSpine.endCap = 'taper';
  shortSpine.endCapConfig = { length: 0.7, tipWidth: 0.05, curve: 0, bias: 0 };

  const longBiasedSpine = makeStraightTestSpine();
  longBiasedSpine.startCap = 'flat';
  longBiasedSpine.endCap = 'taper';
  longBiasedSpine.endCapConfig = { length: 2.2, tipWidth: 0.1, curve: -0.35, bias: 0.8 };

  const shortRing = expandLiveSpineToRings(shortSpine)[0];
  const longRing = expandLiveSpineToRings(longBiasedSpine)[0];

  const shortMaxX = Math.max(...shortRing.map((p) => p.x));
  const longMaxX = Math.max(...longRing.map((p) => p.x));
  assert.ok(longMaxX > shortMaxX + 45, `long taper maxX (${longMaxX}) should extend significantly past short (${shortMaxX})`);

  // Biased tip (bias = +0.8 towards left rail at +Y) should shift the rightmost tip point upward in Y
  const tipLong = longRing.reduce((best, p) => (p.x > best.x ? p : best), longRing[0]);
  assert.ok(tipLong.y > 215, `expected positive bias tip Y > 215, got ${tipLong.y}`);
});

test('Arabic Tarwis entry hook and Teardrop finial expand cleanly to fitted Bezier contours', () => {
  const spine = makeStraightTestSpine();
  spine.startCap = 'tarwis';
  spine.endCap = 'teardrop';
  spine.startCapConfig = { angleDeg: 38, angleMode: 'absolute', length: 1.0, bias: -0.75 };
  spine.endCapConfig = { length: 1.2, curve: 0.35, bias: 0 };

  const rings = expandLiveSpineToRings(spine);
  assert.equal(rings.length, 1);
  assert.ok(signedArea(rings[0]) > 20000);

  // Teardrop should swell wider than the 72u baseWidth at the end (y > 236 or y < 164)
  const endPts = rings[0].filter((p) => p.x > 420);
  const endMaxY = Math.max(...endPts.map((p) => p.y));
  const endMinY = Math.min(...endPts.map((p) => p.y));
  assert.ok(endMaxY - endMinY > 74, `teardrop height (${endMaxY - endMinY}) should swell wider than baseWidth 72`);

  const contours = buildLiveSpineContours(spine);
  assert.equal(contours.length, 1);
  assert.ok(contours[0].closed);
  assert.ok(contours[0].nodes.length >= 4);
});

test('flipLiveSpineWidthProfile swaps both startCap/endCap and their parametric configs', () => {
  const spine = makeStraightTestSpine();
  const naskh = ARABIC_TERMINAL_PRESETS.find((p) => p.id === 'naskh_authentic')!;
  spine.startCap = naskh.startCap;
  spine.endCap = naskh.endCap;
  spine.startCapConfig = { ...naskh.startCapConfig };
  spine.endCapConfig = { ...naskh.endCapConfig };

  const flipped = flipLiveSpineWidthProfile(spine);
  assert.equal(flipped.startCap, 'taper');
  assert.equal(flipped.endCap, 'tarwis');
  assert.equal(flipped.startCapConfig?.length, naskh.endCapConfig.length);
  assert.equal(flipped.endCapConfig?.bias, naskh.startCapConfig.bias);
});

test('On-canvas terminal handles compute geometry and drag updates angle/length/bias with Shift snapping', () => {
  const spine = makeStraightTestSpine();
  spine.startCap = 'chisel';
  spine.endCap = 'taper';
  spine.startCapConfig = { angleMode: 'absolute', angleDeg: 40 };
  spine.endCapConfig = { length: 1.4, bias: 0 };

  const handles = computeSpineTerminalHandles(spine);
  assert.equal(handles.length, 2);
  const startH = handles.find((h) => h.end === 'start')!;
  const endH = handles.find((h) => h.end === 'end')!;
  assert.ok(startH.cutLine, 'chisel handle should expose a cutLine');
  assert.equal(endH.cutLine, undefined);

  // Drag chisel handle to ~48° with Shift -> snaps to 45°
  const draggedAngle = applyTerminalHandleDrag({
    spine,
    handle: startH,
    pointerFont: { x: startH.anchor.x + 50, y: startH.anchor.y + 56 },
    shiftKey: true,
  });
  assert.equal(draggedAngle.nextConfig.angleMode, 'absolute');
  assert.equal(draggedAngle.nextConfig.angleDeg, 45);

  // Drag taper handle forward + laterally without Shift -> updates length & bias
  const draggedTaper = applyTerminalHandleDrag({
    spine,
    handle: endH,
    pointerFont: { x: endH.anchor.x + 120, y: endH.anchor.y + 24 },
    shiftKey: false,
  });
  assert.ok((draggedTaper.nextConfig.length ?? 0) > 1.8);
  assert.ok(Math.abs(draggedTaper.nextConfig.bias ?? 0) > 0.4);

  // Drag taper handle with Shift -> centers bias to 0
  const centeredTaper = applyTerminalHandleDrag({
    spine,
    handle: endH,
    pointerFont: { x: endH.anchor.x + 100, y: endH.anchor.y + 30 },
    shiftKey: true,
  });
  assert.equal(centeredTaper.nextConfig.bias, 0);
});

test('resolveTerminalConfig clamps out-of-range values gracefully', () => {
  const cfg = resolveTerminalConfig('taper', { length: 99, bias: -9, cornerSoftness: 4 }, 42);
  assert.equal(cfg.length, 3.8);
  assert.equal(cfg.bias, -1);
  assert.equal(cfg.cornerSoftness, 0.6);
});

test('Freehand Qalam fitter smooths dense curve into minimal cubic Bezier LiveSpineStroke in Qalam mode', () => {
  // Generate 50 noisy samples along an Arabic bowl curve (like ب / ن)
  const samples: FreehandRawSample[] = [];
  for (let i = 0; i < 50; i += 1) {
    const u = i / 49;
    const x = 480 - u * 360;
    const y = 180 - Math.sin(u * Math.PI) * 140 + Math.sin(i * 1.9) * 1.4;
    samples.push({ x, y, t: i * 16 });
  }

  const nodes = fitFreehandStrokeToSpineNodes(samples, 0.65);
  assert.ok(nodes.length >= 2 && nodes.length <= 10, `expected clean compact node count, got ${nodes.length}`);
  assert.ok(nodes.some((n) => n.handleIn || n.handleOut), 'fitted curve should have cubic Bezier handles');

  const spine = createLiveSpineFromFreehandSamples(samples, {
    width: 68,
    angleDeg: 38,
    contrast: 0.18,
    smoothness: 0.65,
    startCap: 'chisel',
    endCap: 'taper',
    startCapConfig: { angleDeg: 38, angleMode: 'absolute', cornerSoftness: 0.08 },
    endCapConfig: { length: 1.5, tipWidth: 0.08, curve: -0.15, bias: 0.2 },
    velocityTaper: true,
    name: 'Qalam 1',
  });
  assert.ok(spine);
  assert.equal(spine.mode, 'calligraphic');
  assert.equal(spine.startCap, 'chisel');
  assert.equal(spine.endCap, 'taper');
  assert.equal(spine.closed, false);

  const previewD = buildFreehandQalamFastPreviewPath(samples, {
    width: 68,
    angleDeg: 38,
    contrast: 0.18,
    smoothness: 0.65,
    startCap: 'chisel',
    endCap: 'taper',
  });
  assert.ok(previewD.startsWith('M ') && previewD.endsWith('Z'));

  const contours = buildLiveSpineContours(spine);
  assert.equal(contours.length, 1);
  assert.ok(contours[0].closed);
});

test('Freehand Qalam short flick creates clean 2-node calligraphic dot LiveSpineStroke', () => {
  const dotSamples: FreehandRawSample[] = [
    { x: 250, y: 310, t: 0 },
    { x: 258, y: 302, t: 18 },
    { x: 266, y: 294, t: 36 },
  ];
  const spine = createLiveSpineFromFreehandSamples(dotSamples, {
    width: 52,
    angleDeg: 42,
    contrast: 0.25,
    smoothness: 0.55,
    startCap: 'chisel',
    endCap: 'chisel',
  });
  assert.ok(spine);
  assert.equal(spine.nodes.length, 2);
  const rings = expandLiveSpineToRings(spine);
  assert.equal(rings.length, 1);
  assert.ok(signedArea(rings[0]) > 200);
});
