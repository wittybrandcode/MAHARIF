import assert from 'node:assert/strict';
import test from 'node:test';
import type { EditableContour, EditableGlyphGraph, EditableNode } from './nodeToolEngine';
import {
  buildShapeContour,
  cleanDegenerateNodes,
  simplifyContour,
  simplifyGraphContours,
} from './proVectorTools';

function makeDenseCircleContour(
  cx: number,
  cy: number,
  radius: number,
  nodeCount: number,
): EditableContour {
  const nodes: EditableNode[] = [];
  for (let i = 0; i < nodeCount; i += 1) {
    const theta = (2 * Math.PI * i) / nodeCount;
    nodes.push({
      id: `circ_n${i}`,
      x: Number((cx + radius * Math.cos(theta)).toFixed(2)),
      y: Number((cy + radius * Math.sin(theta)).toFixed(2)),
      handleIn: null,
      handleOut: null,
      nodeType: 'corner',
    });
  }
  return {
    id: 'c_dense_circle',
    pathIndex: 0,
    subpathIndex: 0,
    closed: true,
    nodes,
  };
}

function makeBehLikeContour(): EditableContour {
  // Flat horizontal bottom stem + vertical right stem + dense 16-node curved left bowl
  const nodes: EditableNode[] = [
    { id: 'b0', x: 500, y: 0, handleIn: null, handleOut: null, nodeType: 'corner' },
    { id: 'b1', x: 500, y: 300, handleIn: null, handleOut: null, nodeType: 'corner' },
    { id: 'b2', x: 420, y: 300, handleIn: null, handleOut: null, nodeType: 'corner' },
    { id: 'b3', x: 420, y: 80, handleIn: null, handleOut: null, nodeType: 'corner' },
    { id: 'b4', x: 200, y: 80, handleIn: null, handleOut: null, nodeType: 'corner' },
  ];
  // Inner curved arc going up-left from (200, 80) to (120, 260)
  for (let i = 1; i <= 8; i += 1) {
    const a = (-Math.PI / 2) - (i / 8) * (Math.PI / 2);
    nodes.push({
      id: `bi_${i}`,
      x: Number((200 + 80 * Math.cos(a)).toFixed(2)),
      y: Number((160 + 80 * Math.sin(a)).toFixed(2)),
      handleIn: null,
      handleOut: null,
      nodeType: 'corner',
    });
  }
  nodes.push({ id: 'b_top', x: 40, y: 160, handleIn: null, handleOut: null, nodeType: 'corner' });
  // Outer curved arc going down-right from (40, 160) to (200, 0)
  for (let i = 1; i <= 8; i += 1) {
    const a = Math.PI + (i / 8) * (Math.PI / 2);
    nodes.push({
      id: `bo_${i}`,
      x: Number((200 + 160 * Math.cos(a)).toFixed(2)),
      y: Number((160 + 160 * Math.sin(a)).toFixed(2)),
      handleIn: null,
      handleOut: null,
      nodeType: 'corner',
    });
  }
  return {
    id: 'c_beh_bowl',
    pathIndex: 0,
    subpathIndex: 0,
    closed: true,
    nodes,
  };
}

test('simplifyContour reduces a dense 32-node circle into minimal smooth cubic Béziers within tolerance', () => {
  const denseCircle = makeDenseCircleContour(200, 200, 150, 32);
  const { contour: simplified, maxDeviation } = simplifyContour(denseCircle, 4);

  assert.ok(
    simplified.nodes.length <= 10,
    `Expected <= 10 nodes after simplifying 32-node circle, got ${simplified.nodes.length}`,
  );
  assert.ok(
    simplified.nodes.some((n) => n.handleIn !== null || n.handleOut !== null),
    'Simplified circle must produce cubic Bézier handles',
  );
  assert.ok(maxDeviation <= 4.5, `Expected deviation <= 4.5u, got ${maxDeviation}`);
});

test('simplifyContour preserves sharp 90° rectangle corners and straight edges intact', () => {
  const rect = buildShapeContour({
    kind: 'rect',
    x1: 50,
    y1: 50,
    x2: 350,
    y2: 250,
    graph: { contours: [], pathEntryCount: 0 },
  });
  const { contour: simplified } = simplifyContour(rect, 6);
  assert.equal(simplified.nodes.length, 4);
  assert.ok(
    simplified.nodes.every((n) => n.handleIn === null && n.handleOut === null),
    'Sharp rectangle must stay straight without spurious curve handles',
  );
});

test('simplifyContour simplifies dense curved Arabic bowl while keeping structural 90° stem corners exact', () => {
  const beh = makeBehLikeContour();
  const beforeCount = beh.nodes.length;
  const { contour: simplified } = simplifyContour(beh, 5);

  assert.ok(
    simplified.nodes.length < beforeCount * 0.6,
    `Expected >=40% node reduction from ${beforeCount}, got ${simplified.nodes.length}`,
  );
  // Check that the 90° stem corners (500, 0) and (500, 300) were preserved exactly
  assert.ok(
    simplified.nodes.some((n) => Math.hypot(n.x - 500, n.y - 0) < 0.5),
    'Bottom-right corner (500, 0) must be preserved',
  );
  assert.ok(
    simplified.nodes.some((n) => Math.hypot(n.x - 500, n.y - 300) < 0.5),
    'Top-right corner (500, 300) must be preserved',
  );
});

test('cleanDegenerateNodes removes duplicate adjacent points and redundant collinear straight nodes', () => {
  const messy: EditableContour = {
    id: 'c_messy',
    pathIndex: 0,
    subpathIndex: 0,
    closed: true,
    nodes: [
      { id: 'n0', x: 0, y: 0, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: 'n1', x: 0.1, y: 0.1, handleIn: null, handleOut: null, nodeType: 'corner' }, // duplicate
      { id: 'n2', x: 100, y: 0, handleIn: null, handleOut: null, nodeType: 'corner' }, // collinear midpoint
      { id: 'n3', x: 200, y: 0, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: 'n4', x: 200, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: 'n5', x: 0, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
  };

  const cleaned = cleanDegenerateNodes(messy);
  assert.equal(cleaned.nodes.length, 4);
});

test('simplifyGraphContours skips locked and hidden contours while simplifying editable ones', () => {
  const editableCircle = makeDenseCircleContour(200, 200, 120, 28);
  const lockedCircle: EditableContour = {
    ...makeDenseCircleContour(500, 200, 80, 24),
    id: 'c_locked_circle',
    pathIndex: 1,
    layerMeta: {
      id: 'layer_locked',
      name: 'Locked',
      visible: true,
      locked: true,
      exportable: true,
    },
  };

  const graph: EditableGlyphGraph = {
    contours: [editableCircle, lockedCircle],
    pathEntryCount: 2,
  };

  const res = simplifyGraphContours(graph, { tolerance: 5 });
  assert.equal(res.changed, true);
  assert.ok(res.removedNodeCount >= 14);
  const afterLocked = res.graph.contours.find((c) => c.id === 'c_locked_circle')!;
  assert.equal(afterLocked.nodes.length, 24, 'Locked contour must remain completely untouched');
});
