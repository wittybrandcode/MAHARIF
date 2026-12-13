import assert from 'node:assert/strict';
import test from 'node:test';
import { createStarterProject } from '../projectFactory';
import {
  buildEditableGraphFromGlyph,
  computeExactPathDataBounds,
  serializeGraphToGlyphAssetUpdate,
} from '../nodeToolEngine';
import type { GlyphDefinition } from '../types';
import {
  adjustCubicSegmentCurve,
  balanceSegmentHandles,
  constrainAngleStep,
  cycleNodeSelection,
  deleteSelectedNodes,
  deleteSelectedNodesSmart,
  distributeSelectedNodes,
  findIntraContourSmartAlignGuides,
  getSegmentEndpointNodeIds,
  moveNodeHandle,
  resolvePulledHandleSide,
  retractSingleHandle,
  snapPointToSiblingNodes,
} from './nodeEditingOps';
import { evalCubic } from './nodeGraphCodec';

function makeCurveGlyph(pathData: string[], advanceWidth = 800): GlyphDefinition {
  const project = createStarterProject();
  const base = project.glyphs[0];
  const bounds = computeExactPathDataBounds(pathData);
  return {
    ...base,
    metrics: {
      advanceWidth,
      leftSideBearing: Math.round(bounds.minX),
      rightSideBearing: Math.round(advanceWidth - bounds.maxX),
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio: true,
    },
    asset: {
      id: 'd5_test_asset',
      originalFilename: 'd5_test.svg',
      rawSvg: '<svg viewBox="0 0 1000 1000"></svg>',
      normalizedPathData: pathData,
      fillRule: 'nonzero',
      viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
      boundsInFontUnits: bounds,
      warnings: [],
      importedAt: '2026-01-01T00:00:00Z',
    },
  };
}

test('D5 adjustCubicSegmentCurve maintains <1u precision across t = 0.25, 0.5, 0.75, clamped extremes, and Shift tangent lock', () => {
  const glyph = makeCurveGlyph(['M 0 0 C 40 320 560 320 600 0 L 600 -100 L 0 -100 Z']);
  const graph = buildEditableGraphFromGlyph(glyph);
  const contourId = graph.contours[0].id;

  for (const [tVal, dx, dy] of [
    [0.25, -18, 44],
    [0.5, 12, 60],
    [0.75, 22, -32],
  ] as const) {
    const a0 = graph.contours[0].nodes[0];
    const b0 = graph.contours[0].nodes[1];
    const beforePt = evalCubic(a0, a0.handleOut!, b0.handleIn!, b0, tVal);

    const updated = adjustCubicSegmentCurve(graph, contourId, 0, tVal, dx, dy, false);
    const a1 = updated.contours[0].nodes[0];
    const b1 = updated.contours[0].nodes[1];
    const afterPt = evalCubic(a1, a1.handleOut!, b1.handleIn!, b1, tVal);

    assert.ok(
      Math.hypot(afterPt.x - (beforePt.x + dx), afterPt.y - (beforePt.y + dy)) < 0.75,
      `curve pull at t=${tVal} must track pointer delta within <0.75u`,
    );
  }

  // Clamped t=0.05/0.95 remains finite and smooth
  const extremeLow = adjustCubicSegmentCurve(graph, contourId, 0, 0.01, 0, 20, false);
  assert.ok(Number.isFinite(extremeLow.contours[0].nodes[0].handleOut!.y));
  const extremeHigh = adjustCubicSegmentCurve(graph, contourId, 0, 0.99, 0, 20, false);
  assert.ok(Number.isFinite(extremeHigh.contours[0].nodes[1].handleIn!.y));

  // lockDirections = true locks incoming/outgoing handle tangent rays strictly
  const origA = graph.contours[0].nodes[0];
  const origB = graph.contours[0].nodes[1];
  const origAngA = Math.atan2(origA.handleOut!.y - origA.y, origA.handleOut!.x - origA.x);
  const origAngB = Math.atan2(origB.handleIn!.y - origB.y, origB.handleIn!.x - origB.x);

  const locked = adjustCubicSegmentCurve(graph, contourId, 0, 0.5, 0, 52, true);
  const lockA = locked.contours[0].nodes[0];
  const lockB = locked.contours[0].nodes[1];
  const newAngA = Math.atan2(lockA.handleOut!.y - lockA.y, lockA.handleOut!.x - lockA.x);
  const newAngB = Math.atan2(lockB.handleIn!.y - lockB.y, lockB.handleIn!.x - lockB.x);

  assert.ok(Math.abs(newAngA - origAngA) < 0.01, 'handleOut angle locked');
  assert.ok(Math.abs(newAngB - origAngB) < 0.01, 'handleIn angle locked');
});

test('D5 deleteSelectedNodesSmart approximates multi-point semicircular curve cleanly vs raw chord delete', () => {
  const k = 165.6854;
  const glyph = makeCurveGlyph([
    `M 0 0 C 0 ${k} ${300 - k} 300 300 300 C ${300 + k} 300 600 ${k} 600 0 L 600 -100 L 0 -100 Z`,
  ]);
  const graph = buildEditableGraphFromGlyph(glyph);
  const n0 = graph.contours[0].nodes[0];
  const n1 = graph.contours[0].nodes[1];

  const { graph: smartGraph, deletedCount } = deleteSelectedNodesSmart(graph, new Set([n1.id]));
  assert.equal(deletedCount, 1);

  const s0 = smartGraph.contours[0].nodes[0];
  const s1 = smartGraph.contours[0].nodes[1];
  assert.ok(s0.handleOut && s1.handleIn);

  // Sample points across the fitted arc and measure geometric closeness to original circle arc (R=300)
  for (const u of [0.2, 0.35, 0.5, 0.65, 0.8]) {
    const fitted = evalCubic(s0, s0.handleOut!, s1.handleIn!, s1, u);
    const distFromCircle = Math.abs(Math.hypot(fitted.x - 300, fitted.y) - 300);
    assert.ok(
      distFromCircle < 4.5,
      `u=${u}: geometric deviation ${distFromCircle.toFixed(2)}u must remain < 4.5u`,
    );
  }

  // Raw delete (Alt+Delete behavior) strips apex without refitting bridging handles
  const { graph: rawGraph } = deleteSelectedNodes(graph, new Set([n1.id]));
  assert.equal(rawGraph.contours[0].nodes.length, 4);
  assert.deepEqual(rawGraph.contours[0].nodes[0].handleOut, n0.handleOut);
});

test('D5 constrainAngleStep snaps cleanly at 0°, 45°, 90°, 135°, and 180° preserving radius', () => {
  const origin = { x: 200, y: 200 };
  const radius = 100;
  const cases = [
    { deg: 3, expectedX: 300, expectedY: 200 }, // 0°
    { deg: 42, expectedX: 200 + radius / Math.SQRT2, expectedY: 200 + radius / Math.SQRT2 }, // 45°
    { deg: 94, expectedX: 200, expectedY: 300 }, // 90°
    { deg: 132, expectedX: 200 - radius / Math.SQRT2, expectedY: 200 + radius / Math.SQRT2 }, // 135°
    { deg: 177, expectedX: 100, expectedY: 200 }, // 180°
  ];

  for (const c of cases) {
    const rad = (c.deg * Math.PI) / 180;
    const raw = {
      x: origin.x + Math.cos(rad) * radius,
      y: origin.y + Math.sin(rad) * radius,
    };
    const snapped = constrainAngleStep(origin, raw, 45);
    assert.ok(Math.abs(snapped.x - c.expectedX) < 0.05, `angle ${c.deg}° X mismatch`);
    assert.ok(Math.abs(snapped.y - c.expectedY) < 0.05, `angle ${c.deg}° Y mismatch`);
    assert.ok(Math.abs(Math.hypot(snapped.x - origin.x, snapped.y - origin.y) - radius) < 0.05);
  }

  // Zero-distance input safely resolves to origin
  assert.deepEqual(constrainAngleStep(origin, origin, 45), origin);
});

test('D5 balanceSegmentHandles, distributeSelectedNodes (X/Y), and Alt symmetry breaking serialize cleanly', () => {
  // 1. Balance non-parallel handles via Tunni proportions & parallel S-curve fallback
  const arcGlyph = makeCurveGlyph(['M 0 0 C 0 290 250 300 300 300 L 300 0 Z']);
  const arcGraph = buildEditableGraphFromGlyph(arcGlyph);
  const balancedArc = balanceSegmentHandles(arcGraph, arcGraph.contours[0].id, 0);
  const b0 = balancedArc.contours[0].nodes[0];
  const b1 = balancedArc.contours[0].nodes[1];
  assert.ok(Math.abs(b0.handleOut!.y - (300 - b1.handleIn!.x)) < 1);

  const sGlyph = makeCurveGlyph(['M 0 0 C 0 80 300 220 300 300 L 300 0 Z']);
  const sGraph = buildEditableGraphFromGlyph(sGlyph);
  const balancedS = balanceSegmentHandles(sGraph, sGraph.contours[0].id, 0);
  const sA = balancedS.contours[0].nodes[0];
  const sB = balancedS.contours[0].nodes[1];
  assert.equal(sA.handleOut!.y, 80);
  assert.equal(300 - sB.handleIn!.y, 80);

  // 2. Distribute evenly along Y axis preserving attached handle offsets
  const verticalGlyph = makeCurveGlyph([
    'M 50 0 L 90 140 L 120 260 L 50 600 Z',
  ]);
  const vGraph = buildEditableGraphFromGlyph(verticalGlyph);
  vGraph.contours[0].nodes[1].handleOut = { x: 110, y: 180 };
  const allIds = new Set(vGraph.contours[0].nodes.map((n) => n.id));
  const distributedY = distributeSelectedNodes(vGraph, allIds, 'y');
  assert.deepEqual(
    distributedY.contours[0].nodes.map((n) => n.y),
    [0, 200, 400, 600],
  );
  // Node 1 shifted +60 on Y, so handleOut must also shift +60 -> 240
  assert.equal(distributedY.contours[0].nodes[1].handleOut!.y, 240);

  // 3. Alt symmetry breaking turns smooth node to corner, preserves opposite handle, and round-trips as corner
  const smoothGlyph = makeCurveGlyph([
    'M 0 0 C 0 150 150 300 300 300 C 450 300 600 150 600 0 Z',
  ]);
  const smoothGraph = buildEditableGraphFromGlyph(smoothGlyph);
  const apex = smoothGraph.contours[0].nodes[1];
  const broken = moveNodeHandle(smoothGraph, apex.id, 'out', { x: 420, y: 420 }, true);
  assert.equal(broken.contours[0].nodes[1].nodeType, 'corner');
  assert.deepEqual(broken.contours[0].nodes[1].handleIn, apex.handleIn);

  const assetUpdate = serializeGraphToGlyphAssetUpdate(broken, smoothGlyph);
  const roundTripped = buildEditableGraphFromGlyph({
    ...smoothGlyph,
    asset: {
      ...smoothGlyph.asset!,
      normalizedPathData: assetUpdate.normalizedPathData,
      boundsInFontUnits: assetUpdate.boundsInFontUnits,
      cornerNodeKeys: assetUpdate.cornerNodeKeys.length ? assetUpdate.cornerNodeKeys : undefined,
    },
    metrics: assetUpdate.metrics,
  });
  assert.equal(roundTripped.contours[0].nodes[1].nodeType, 'corner');
});

test('Pro Bézier ergonomics: retractSingleHandle, resolvePulledHandleSide, parent-node axis snap, segment endpoints, and Tab cycling', () => {
  const glyph = makeCurveGlyph([
    'M 0 0 C 0 150 150 300 300 300 C 450 300 600 150 600 0 L 600 -100 L 0 -100 Z',
  ]);
  const graph = buildEditableGraphFromGlyph(glyph);
  const c = graph.contours[0];
  const apex = c.nodes[1]; // (300, 300), smooth, handleIn=(150,300), handleOut=(450,300)

  // 1. retractSingleHandle clears ONLY the target handle and sets corner type
  const retractedOut = retractSingleHandle(graph, apex.id, 'out');
  assert.equal(retractedOut.contours[0].nodes[1].handleOut, null);
  assert.deepEqual(retractedOut.contours[0].nodes[1].handleIn, apex.handleIn);
  assert.equal(retractedOut.contours[0].nodes[1].nodeType, 'corner');
  // Calling again when already retracted is a referential no-op
  assert.equal(retractSingleHandle(retractedOut, apex.id, 'out'), retractedOut);

  // 2. resolvePulledHandleSide prefers the missing handle side, or aligns with neighbor direction when both missing
  assert.equal(resolvePulledHandleSide(retractedOut, apex.id, { x: 100, y: 300 }), 'out');
  const cornerNode = c.nodes[3]; // (600, -100), prev=(600,0), next=(0,-100)
  assert.equal(resolvePulledHandleSide(graph, cornerNode.id, { x: 600, y: -20 }), 'in');
  assert.equal(resolvePulledHandleSide(graph, cornerNode.id, { x: 500, y: -100 }), 'out');

  // 3. Parent-node axis snapping & smart align guides for Bézier handles (includeSelfNode = true)
  const snapRes = snapPointToSiblingNodes(
    graph,
    { x: 452, y: 303 },
    apex.id,
    new Set<string>(),
    5,
    true,
  );
  assert.equal(snapRes.snappedY, 300, 'handle snaps to parent node horizontal axis Y=300');
  const guides = findIntraContourSmartAlignGuides(
    graph,
    { x: 452, y: 300 },
    apex.id,
    new Set<string>(),
    1.5,
    true,
  );
  assert.ok(
    guides.some((g) => g.axis === 'y' && g.targetNodeId === apex.id),
    'smart align guide connects horizontal handle back to parent node',
  );

  // 4. getSegmentEndpointNodeIds returns exact [start, end] IDs including wrap-around
  assert.deepEqual(getSegmentEndpointNodeIds(graph, c.id, 0), [c.nodes[0].id, c.nodes[1].id]);
  assert.deepEqual(getSegmentEndpointNodeIds(graph, c.id, c.nodes.length - 1), [
    c.nodes[c.nodes.length - 1].id,
    c.nodes[0].id,
  ]);

  // 5. cycleNodeSelection wraps cleanly forward (+1) and backward (-1)
  assert.equal(cycleNodeSelection(graph, [], 1), c.nodes[0].id);
  assert.equal(cycleNodeSelection(graph, [], -1), c.nodes[c.nodes.length - 1].id);
  assert.equal(cycleNodeSelection(graph, [c.nodes[0].id], 1), c.nodes[1].id);
  assert.equal(cycleNodeSelection(graph, [c.nodes[0].id], -1), c.nodes[c.nodes.length - 1].id);
});

