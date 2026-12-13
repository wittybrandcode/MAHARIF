import assert from 'node:assert/strict';
import test from 'node:test';
import type { EditableContour, EditableGlyphGraph } from './nodeToolEngine';
import {
  buildShapeContour,
  computeGraphCurvatureComb,
  detectGraphCurveDiagnostics,
  evaluateCubicDerivatives,
} from './proVectorTools';

test('evaluateCubicDerivatives computes accurate signed curvature for a quarter-circle cubic', () => {
  // Standard kappa = 0.55228475 cubic approximation of quarter circle with R = 100
  const R = 100;
  const k = 0.55228475 * R;
  const p0 = { x: R, y: 0 };
  const p1 = { x: R, y: k };
  const p2 = { x: k, y: R };
  const p3 = { x: 0, y: R };

  const mid = evaluateCubicDerivatives(p0, p1, p2, p3, 0.5);
  // Exact circle curvature is +1/R = +0.01 (curving left / CCW)
  assert.ok(
    Math.abs(mid.curvature - 1 / R) < 0.0004,
    `Expected curvature ~0.01, got ${mid.curvature}`,
  );
  assert.ok(Math.abs(Math.hypot(mid.normal.x, mid.normal.y) - 1) < 1e-6);
});

test('computeGraphCurvatureComb generates teeth for visible curved contours and skips hidden/straight ones', () => {
  const circle = buildShapeContour({
    kind: 'ellipse',
    x1: 0,
    y1: 0,
    x2: 200,
    y2: 200,
    graph: { contours: [], pathEntryCount: 0 },
  });
  const rect = buildShapeContour({
    kind: 'rect',
    x1: 250,
    y1: 0,
    x2: 400,
    y2: 200,
    graph: { contours: [circle], pathEntryCount: 1 },
  });
  const hiddenCircle: EditableContour = {
    ...buildShapeContour({
      kind: 'ellipse',
      x1: 500,
      y1: 0,
      x2: 700,
      y2: 200,
      graph: { contours: [circle, rect], pathEntryCount: 2 },
    }),
    layerMeta: {
      id: 'layer_hidden',
      name: 'Hidden',
      visible: false,
      locked: false,
      exportable: true,
    },
  };

  const graph: EditableGlyphGraph = {
    contours: [circle, rect, hiddenCircle],
    pathEntryCount: 3,
  };

  const comb = computeGraphCurvatureComb(graph, { samplesPerSegment: 16 });
  // Only the 4 curved segments of the visible ellipse should emit comb segments
  assert.equal(comb.length, 4);
  assert.ok(comb.every((seg) => seg.contourId === circle.id));
  assert.ok(comb.every((seg) => seg.teeth.length === 17));
});

test('detectGraphCurveDiagnostics flags smooth-node tangent kinks and cubic S-curve inflections accurately', () => {
  // 1. Clean circle: 0 kinks, 0 inflections
  const cleanEllipse = buildShapeContour({
    kind: 'ellipse',
    x1: 0,
    y1: 0,
    x2: 300,
    y2: 300,
    graph: { contours: [], pathEntryCount: 0 },
  });
  const cleanReport = detectGraphCurveDiagnostics({
    contours: [cleanEllipse],
    pathEntryCount: 1,
  });
  assert.equal(cleanReport.kinks.length, 0);
  assert.equal(cleanReport.inflections.length, 0);

  // 2. S-curve cubic (inflection at t=0.5) + misaligned smooth node (~14° kink)
  const sCurveWithKink: EditableContour = {
    id: 'c_diag_test',
    pathIndex: 0,
    subpathIndex: 0,
    closed: false,
    nodes: [
      {
        id: 'n0',
        x: 0,
        y: 0,
        handleIn: null,
        handleOut: { x: 0, y: 180 },
        nodeType: 'corner',
      },
      {
        id: 'n1',
        x: 300,
        y: 300,
        // Incoming tangent points up-right (1, 0), outgoing handle tilted by ~14° -> smooth kink!
        handleIn: { x: 220, y: 300 },
        handleOut: { x: 380, y: 320 },
        nodeType: 'smooth',
      },
      {
        id: 'n2',
        x: 600,
        y: 300,
        handleIn: { x: 520, y: 120 },
        handleOut: null,
        nodeType: 'corner',
      },
    ],
  };

  // Segment 0->1 has handleOut (0, 180) above baseline and handleIn (220, 300) left of n1 -> wait, let's ensure classic S-curve on n0->n1:
  // p0=(0,0), p1=(100,200), p2=(200,-200), p3=(300,0) has exact inflection at t=0.5!
  const classicS: EditableContour = {
    id: 'c_s_curve',
    pathIndex: 1,
    subpathIndex: 0,
    closed: false,
    nodes: [
      {
        id: 's0',
        x: 0,
        y: 0,
        handleIn: null,
        handleOut: { x: 100, y: 200 },
        nodeType: 'corner',
      },
      {
        id: 's1',
        x: 300,
        y: 0,
        handleIn: { x: 200, y: -200 },
        handleOut: null,
        nodeType: 'corner',
      },
    ],
  };

  const report = detectGraphCurveDiagnostics({
    contours: [sCurveWithKink, classicS],
    pathEntryCount: 2,
  });

  assert.equal(report.kinks.length, 1, 'Should flag the misaligned smooth node n1');
  assert.equal(report.kinks[0].nodeId, 'n1');
  assert.ok(
    report.kinks[0].angleDeg > 10 && report.kinks[0].angleDeg < 18,
    `Expected ~14° kink, got ${report.kinks[0].angleDeg}°`,
  );

  const sInflection = report.inflections.find((inf) => inf.contourId === 'c_s_curve');
  assert.ok(sInflection, 'Classic S-curve must report an inflection point');
  assert.ok(
    Math.abs(sInflection.t - 0.5) < 0.03,
    `Expected inflection near t=0.5, got t=${sInflection.t}`,
  );
  assert.ok(
    Math.hypot(sInflection.point.x - 150, sInflection.point.y - 0) < 2,
    `Expected inflection point near (150, 0), got (${sInflection.point.x}, ${sInflection.point.y})`,
  );
});
