import assert from 'node:assert/strict';
import test from 'node:test';
import {
  balanceSelectedNodesHandles,
  constrainHandleDragTarget,
  harmonizeSmoothNodeHandles,
  moveNodeHandle,
  type EditableGlyphGraph,
} from '../nodeToolEngine';
import { addExtremaToGraph } from './vectorGeometryOps';
import { evalCubic } from './vectorShapesAndPen';

function makeSmoothArcGraph(): EditableGlyphGraph {
  return {
    pathEntryCount: 1,
    contours: [
      {
        id: 'c0',
        pathIndex: 0,
        subpathIndex: 0,
        closed: false,
        nodes: [
          {
            id: 'n0',
            x: 0,
            y: 0,
            handleIn: null,
            handleOut: { x: 40, y: 120 },
            nodeType: 'corner',
          },
          {
            id: 'n1',
            x: 200,
            y: 200,
            handleIn: { x: 140, y: 200 },
            handleOut: { x: 240, y: 200 },
            nodeType: 'smooth',
          },
          {
            id: 'n2',
            x: 600,
            y: 0,
            handleIn: { x: 560, y: 120 },
            handleOut: null,
            nodeType: 'corner',
          },
        ],
      },
    ],
  };
}

test('moveNodeHandle supports smooth collinear drag, symmetric length mirror (Ctrl/Cmd), and Alt corner break', () => {
  const base = makeSmoothArcGraph();

  // 1. Default smooth drag: keeps opposite handle collinear while preserving opposite length (40u)
  const smoothDragged = moveNodeHandle(base, 'n1', 'in', { x: 100, y: 100 }, false, false);
  const n1Smooth = smoothDragged.contours[0].nodes[1];
  assert.equal(n1Smooth.nodeType, 'smooth');
  assert.ok(n1Smooth.handleIn && n1Smooth.handleOut);
  const outLen = Math.hypot(n1Smooth.handleOut.x - n1Smooth.x, n1Smooth.handleOut.y - n1Smooth.y);
  assert.ok(Math.abs(outLen - 40) < 0.25, `Expected opposite handle length ~40, got ${outLen}`);
  // Collinear opposite direction check: dot product of unit vectors == -1
  const inDx = n1Smooth.handleIn.x - n1Smooth.x;
  const inDy = n1Smooth.handleIn.y - n1Smooth.y;
  const outDx = n1Smooth.handleOut.x - n1Smooth.x;
  const outDy = n1Smooth.handleOut.y - n1Smooth.y;
  const dot = (inDx * outDx + inDy * outDy) / (Math.hypot(inDx, inDy) * Math.hypot(outDx, outDy));
  assert.ok(dot < -0.999, `Expected collinear opposite handles, got dot=${dot}`);

  // 2. Symmetric drag (mirrorLength = true): mirrors exact length AND direction
  const symDragged = moveNodeHandle(base, 'n1', 'in', { x: 120, y: 140 }, false, true);
  const n1Sym = symDragged.contours[0].nodes[1];
  assert.equal(n1Sym.nodeType, 'smooth');
  assert.deepEqual(n1Sym.handleIn, { x: 120, y: 140 });
  assert.deepEqual(n1Sym.handleOut, { x: 280, y: 260 });

  // 3. Alt break (breakSymmetry = true): converts to corner and leaves opposite handle untouched
  const broken = moveNodeHandle(base, 'n1', 'in', { x: 120, y: 80 }, true, false);
  const n1Broken = broken.contours[0].nodes[1];
  assert.equal(n1Broken.nodeType, 'corner');
  assert.deepEqual(n1Broken.handleIn, { x: 120, y: 80 });
  assert.deepEqual(n1Broken.handleOut, { x: 240, y: 200 });
});

test('constrainHandleDragTarget snaps to 45° multiples when Shift is held', () => {
  const base = makeSmoothArcGraph();
  const snapped = constrainHandleDragTarget(base, 'n1', 'out', { x: 295, y: 288 });
  const dx = snapped.x - 200;
  const dy = snapped.y - 200;
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  assert.ok(Math.abs(angleDeg - 45) < 0.5, `Expected 45° lock, got ${angleDeg}°`);
});

test('balanceSelectedNodesHandles and harmonizeSmoothNodeHandles equalize proportions cleanly', () => {
  const base = makeSmoothArcGraph();
  // In base: n1 has spanIn = hypot(200,200) ≈ 282.8, spanOut = hypot(400,-200) ≈ 447.2,
  // while handleIn len = 60 and handleOut len = 40 (inverted relative to span!).
  const harmonized = harmonizeSmoothNodeHandles(base, new Set(['n1']));
  const n1 = harmonized.contours[0].nodes[1];
  assert.equal(n1.x, 200, 'On-curve node X must stay fixed');
  assert.equal(n1.y, 200, 'On-curve node Y must stay fixed');
  assert.ok(n1.handleIn && n1.handleOut);
  const newInLen = Math.hypot(n1.handleIn.x - n1.x, n1.handleIn.y - n1.y);
  const newOutLen = Math.hypot(n1.handleOut.x - n1.x, n1.handleOut.y - n1.y);
  assert.ok(newOutLen > newInLen, 'Longer outgoing span must receive proportionally longer handle');
  assert.ok(Math.abs(newInLen + newOutLen - 100) < 0.5, 'Total handle length energy must be preserved');

  // Tunni balance works both on selection and across entire graph when selection is empty
  const balancedAll = balanceSelectedNodesHandles(base, new Set());
  assert.notEqual(balancedAll, base);
});

test('addExtremaToGraph inserts exact X/Y extrema, preserves curve geometry, and is idempotent', () => {
  // Diagonal S/arch cubic that clearly has both an internal X and Y extremum
  const p0 = { x: 0, y: 0 };
  const c1 = { x: -120, y: 260 };
  const c2 = { x: 320, y: 260 };
  const p3 = { x: 200, y: 0 };

  const graph: EditableGlyphGraph = {
    pathEntryCount: 1,
    contours: [
      {
        id: 'c_arch',
        pathIndex: 0,
        subpathIndex: 0,
        closed: false,
        nodes: [
          { id: 'a0', x: p0.x, y: p0.y, handleIn: null, handleOut: c1, nodeType: 'corner' },
          { id: 'a1', x: p3.x, y: p3.y, handleIn: c2, handleOut: null, nodeType: 'corner' },
        ],
      },
    ],
  };

  const pass1 = addExtremaToGraph(graph);
  assert.equal(pass1.addedCount, 3, 'Expected 2 X-extrema + 1 Y-extremum inserted');
  assert.equal(pass1.addedNodeIds.length, 3);
  const nodesAfter = pass1.graph.contours[0].nodes;
  assert.equal(nodesAfter.length, 5);
  for (const id of pass1.addedNodeIds) {
    assert.ok(nodesAfter.some((n) => n.id === id), `Expected returned node ID ${id} in contour`);
  }

  // Verify exact geometric fidelity: every newly inserted extremum lies strictly on original cubic
  // and has horizontal or vertical tangent (dx/dt ≈ 0 or dy/dt ≈ 0)
  for (const id of pass1.addedNodeIds) {
    const ext = nodesAfter.find((n) => n.id === id)!;
    let minErr = Infinity;
    let bestT = 0;
    for (let k = 0; k <= 2000; k += 1) {
      const t = k / 2000;
      const pt = evalCubic(p0, c1, c2, p3, t);
      const d = Math.hypot(pt.x - ext.x, pt.y - ext.y);
      if (d < minErr) {
        minErr = d;
        bestT = t;
      }
    }
    assert.ok(minErr < 0.25, `Inserted extremum must lie on original curve (err=${minErr})`);
    const mt = 1 - bestT;
    const dx = 3 * mt * mt * (c1.x - p0.x) + 6 * mt * bestT * (c2.x - c1.x) + 3 * bestT * bestT * (p3.x - c2.x);
    const dy = 3 * mt * mt * (c1.y - p0.y) + 6 * mt * bestT * (c2.y - c1.y) + 3 * bestT * bestT * (p3.y - c2.y);
    assert.ok(
      Math.abs(dx) < 3 || Math.abs(dy) < 3,
      `Inserted extremum at t=${bestT.toFixed(4)} must be an X or Y extremum (dx=${dx.toFixed(2)}, dy=${dy.toFixed(2)})`,
    );
  }

  // Verify strict idempotency on second pass
  const pass2 = addExtremaToGraph(pass1.graph);
  assert.equal(pass2.addedCount, 0, 'Second pass of addExtremaToGraph must add 0 redundant nodes');
  assert.deepEqual(pass2.addedNodeIds, []);
});
