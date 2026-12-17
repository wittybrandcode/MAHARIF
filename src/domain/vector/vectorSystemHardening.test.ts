import test from 'node:test';
import assert from 'node:assert/strict';
import type { GlyphDefinition, LiveSpineStroke, SpineCapStyle } from '../types';
import type { EditableContour, EditableGlyphGraph, EditableNode, Point2D } from '../nodeTool/nodeGraphCodec';
import type { PenDraftPoint } from '../proVectorTools';
import {
  adjustCubicSegmentCurve,
  deleteSelectedNodesSmart,
  moveNodeHandle,
  moveSelectedNodes,
} from '../nodeTool/nodeEditingOps';
import { applyBooleanOpToGraph } from './vectorBooleanOps';
import {
  buildLiveSpineContours,
  buildLiveSpineFastPreviewPath,
  createLiveSpineFromDraftPoints,
  evaluateSampledSpineAtU,
  sampleLiveSpine,
} from './liveSpineEngine';
import { applyTerminalHandleDrag, computeTerminalHandleForEnd } from './spineTerminals';
import { addExtremaToGraph, transformGraphGeometry } from './vectorGeometryOps';
import { sliceGraphWithLine } from './vectorKnife';
import {
  computeObjectsBoundingBox,
  extractCanvasSelectableObjects,
  makeContourObjectId,
  makeSpineObjectId,
  scaleCanvasObjects,
  translateCanvasObjects,
} from './canvasObjectSelection';
import { computeContourSignedArea } from './vectorShapesAndPen';
import { parseSubpaths } from '../pathGeometry';

function dp(
  x: number,
  y: number,
  handleIn: Point2D | null = null,
  handleOut: Point2D | null = null,
  nodeType: 'corner' | 'smooth' = handleIn || handleOut ? 'smooth' : 'corner',
): PenDraftPoint {
  return { x, y, handleIn, handleOut, nodeType };
}

function assertAllCoordsFinite(contours: readonly EditableContour[], label: string): void {
  for (const c of contours) {
    assert.ok(c.nodes.length >= 2, `${label}: contour ${c.id} has < 2 nodes`);
    for (const n of c.nodes) {
      assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y), `${label}: non-finite node (${n.x}, ${n.y})`);
      if (n.handleIn) {
        assert.ok(
          Number.isFinite(n.handleIn.x) && Number.isFinite(n.handleIn.y),
          `${label}: non-finite handleIn (${n.handleIn.x}, ${n.handleIn.y})`,
        );
      }
      if (n.handleOut) {
        assert.ok(
          Number.isFinite(n.handleOut.x) && Number.isFinite(n.handleOut.y),
          `${label}: non-finite handleOut (${n.handleOut.x}, ${n.handleOut.y})`,
        );
      }
    }
  }
}

function makeRect(
  id: string,
  pathIndex: number,
  x: number,
  y: number,
  w: number,
  h: number,
  ccw = true,
): EditableContour {
  const pts = ccw
    ? [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ]
    : [
        { x, y },
        { x, y: y + h },
        { x: x + w, y: y + h },
        { x: x + w, y },
      ];
  return {
    id,
    pathIndex,
    subpathIndex: 0,
    closed: true,
    nodes: pts.map((p, idx) => ({
      id: `${id}_n${idx}`,
      x: p.x,
      y: p.y,
      handleIn: null,
      handleOut: null,
      nodeType: 'corner' as const,
    })),
  };
}

function makeOval(id: string, pathIndex: number, cx: number, cy: number, rx: number, ry: number): EditableContour {
  const kx = rx * 0.55228475;
  const ky = ry * 0.55228475;
  const nodes: EditableNode[] = [
    {
      id: `${id}_e`,
      x: cx + rx,
      y: cy,
      handleIn: { x: cx + rx, y: cy - ky },
      handleOut: { x: cx + rx, y: cy + ky },
      nodeType: 'smooth',
    },
    {
      id: `${id}_n`,
      x: cx,
      y: cy + ry,
      handleIn: { x: cx + kx, y: cy + ry },
      handleOut: { x: cx - kx, y: cy + ry },
      nodeType: 'smooth',
    },
    {
      id: `${id}_w`,
      x: cx - rx,
      y: cy,
      handleIn: { x: cx - rx, y: cy + ky },
      handleOut: { x: cx - rx, y: cy - ky },
      nodeType: 'smooth',
    },
    {
      id: `${id}_s`,
      x: cx,
      y: cy - ry,
      handleIn: { x: cx - kx, y: cy - ry },
      handleOut: { x: cx + kx, y: cy - ry },
      nodeType: 'smooth',
    },
  ];
  return { id, pathIndex, subpathIndex: 0, closed: true, nodes };
}

function makeDummyGlyph(): GlyphDefinition {
  return {
    id: 'glyph_stress',
    productionName: 'glyph_stress',
    category: 'arabic_letters',
    baseChar: 'ب',
    referenceDisplay: 'ب',
    unicode: 'U+0628',
    baseUnicode: 'U+0628',
    arabicName: 'باء',
    transliteration: 'Beh',
    joiningType: 'dual',
    form: 'isolated',
    openTypeFeature: null,
    required: true,
    status: 'empty',
    asset: null,
    metrics: {
      advanceWidth: 600,
      leftSideBearing: 50,
      rightSideBearing: 50,
      scaleX: 1,
      scaleY: 1,
      offsetX: 0,
      offsetY: 0,
      lockAspectRatio: true,
    },
    anchors: [],
    components: [],
    guides: [],
    validationIssues: [],
    notes: '',
    updatedAt: '2026-12-16T00:00:00.000Z',
  };
}

function computeSvgPathBounds(d: string): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const push = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  for (const sp of parseSubpaths(d)) {
    push(sp.startX, sp.startY);
    for (const seg of sp.segments) {
      push(seg.x, seg.y);
      if (seg.type === 'C') {
        push(seg.x1, seg.y1);
        push(seg.x2, seg.y2);
      } else if (seg.type === 'Q') {
        push(seg.cx, seg.cy);
      }
    }
  }
  return { minX, maxX, minY, maxY };
}

// ============================================================================
// 1.1 — Boolean Operations Stress Suite
// ============================================================================

test('1.1.1 Boolean Union merges rectangles sharing a collinear/T-junction edge cleanly', () => {
  const graph: EditableGlyphGraph = {
    contours: [
      makeRect('r1', 0, 0, 0, 100, 100),
      makeRect('r2', 1, 100, 20, 100, 140),
    ],
    pathEntryCount: 2,
  };
  const res = applyBooleanOpToGraph(graph, 'union');
  assertAllCoordsFinite(res.graph.contours, 'collinear union');
  assert.equal(res.graph.contours.length, 1);
  const area = computeContourSignedArea(res.graph.contours[0]);
  assert.ok(area > 0, `Expected positive CCW winding area, got ${area}`);
  assert.ok(Math.abs(area - (100 * 100 + 100 * 140)) < 50, `Expected combined area ~24000, got ${area}`);
});

test('1.1.2 Boolean Subtract with edge-coincident cutter produces clean C-shape with zero spikes', () => {
  const graph: EditableGlyphGraph = {
    contours: [
      makeRect('base', 0, 0, 0, 200, 200),
      makeRect('cut', 1, 100, 50, 100, 100),
    ],
    pathEntryCount: 2,
  };
  const res = applyBooleanOpToGraph(graph, 'subtract');
  assertAllCoordsFinite(res.graph.contours, 'edge-coincident subtract');
  assert.equal(res.graph.contours.length, 1);
  const area = computeContourSignedArea(res.graph.contours[0]);
  assert.ok(Math.abs(area - 30000) < 50, `Expected C-shape area ~30000, got ${area}`);
});

test('1.1.3 Boolean Intersect & Exclude on identical coincident rectangles', () => {
  const graph: EditableGlyphGraph = {
    contours: [
      makeRect('a', 0, 50, 50, 120, 80),
      makeRect('b', 1, 50, 50, 120, 80),
    ],
    pathEntryCount: 2,
  };
  const inter = applyBooleanOpToGraph(graph, 'intersect');
  assertAllCoordsFinite(inter.graph.contours, 'coincident intersect');
  assert.equal(inter.graph.contours.length, 1);
  assert.ok(Math.abs(computeContourSignedArea(inter.graph.contours[0]) - 9600) < 50);

  const excl = applyBooleanOpToGraph(graph, 'exclude');
  // Empty-result safeguard preserves working contours with changed: false instead of wiping artwork
  assert.equal(excl.changed, false);
  assertAllCoordsFinite(excl.graph.contours, 'coincident exclude safeguard');
});

test('1.1.4 Boolean Union heals self-intersecting bowtie contour into clean non-overlapping loops', () => {
  const bowtie: EditableContour = {
    id: 'bowtie',
    pathIndex: 0,
    subpathIndex: 0,
    closed: true,
    nodes: [
      { id: 'b0', x: 0, y: 0, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: 'b1', x: 200, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: 'b2', x: 200, y: 0, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: 'b3', x: 0, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
  };
  const res = applyBooleanOpToGraph({ contours: [bowtie], pathEntryCount: 1 }, 'union');
  assertAllCoordsFinite(res.graph.contours, 'bowtie union');
  assert.equal(res.graph.contours.length, 2);
  const totalArea = res.graph.contours.reduce((sum, c) => sum + Math.abs(computeContourSignedArea(c)), 0);
  assert.ok(Math.abs(totalArea - 20000) < 100, `Expected total triangle area ~20000, got ${totalArea}`);
});

test('1.1.5 Boolean Union strips zero-area slivers & NaN contours while preserving open & valid contours', () => {
  const sliver: EditableContour = {
    id: 'sliver',
    pathIndex: 0,
    subpathIndex: 0,
    closed: true,
    nodes: [
      { id: 's0', x: 0, y: 0, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: 's1', x: 100, y: 0, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: 's2', x: 50, y: 0, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
  };
  const corrupt: EditableContour = {
    id: 'corrupt',
    pathIndex: 1,
    subpathIndex: 0,
    closed: true,
    nodes: [
      { id: 'c0', x: Number.NaN, y: 0, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: 'c1', x: 100, y: 0, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: 'c2', x: 100, y: 100, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
  };
  const openPath: EditableContour = {
    id: 'open',
    pathIndex: 2,
    subpathIndex: 0,
    closed: false,
    nodes: [
      { id: 'o0', x: 300, y: 0, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: 'o1', x: 400, y: 100, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
  };
  const graph: EditableGlyphGraph = {
    contours: [sliver, corrupt, openPath, makeRect('v1', 3, 0, 0, 120, 120), makeRect('v2', 4, 60, 0, 120, 120)],
    pathEntryCount: 5,
  };
  const res = applyBooleanOpToGraph(graph, 'union');
  assertAllCoordsFinite(res.graph.contours, 'sliver+corrupt+open union');
  const closedOut = res.graph.contours.filter((c) => c.closed);
  const openOut = res.graph.contours.filter((c) => !c.closed);
  assert.equal(closedOut.length, 1);
  assert.equal(openOut.length, 1);
  assert.ok(Math.abs(computeContourSignedArea(closedOut[0]) - 180 * 120) < 100);
});

test('1.1.6 Boolean Subtract preserves outer CCW and inner CW counter winding', () => {
  const graph: EditableGlyphGraph = {
    contours: [
      makeRect('outer', 0, 0, 0, 200, 200),
      makeRect('hole', 1, 50, 50, 100, 100),
    ],
    pathEntryCount: 2,
  };
  const res = applyBooleanOpToGraph(graph, 'subtract');
  assertAllCoordsFinite(res.graph.contours, 'outer-hole subtract');
  assert.equal(res.graph.contours.length, 2);
  const areas = res.graph.contours.map((c) => computeContourSignedArea(c)).sort((a: number, b: number) => b - a);
  assert.ok(areas[0] > 39000, `Expected CCW outer ~40000, got ${areas[0]}`);
  assert.ok(areas[1] < -9500, `Expected CW hole ~-10000, got ${areas[1]}`);
});

// ============================================================================
// 1.2 — Live Spine & Terminals Stress Suite
// ============================================================================

test('1.2.1 Live Spine handles sharp < 15 degree needle corner without NaN or miter explosion', () => {
  const spine = createLiveSpineFromDraftPoints(
    [dp(0, 0), dp(300, 0), dp(0, 40)],
    { baseWidth: 48, mode: 'calligraphic', baseAngleDeg: 35, baseContrast: 0.25 },
  );
  const contours = buildLiveSpineContours(spine, 0);
  assertAllCoordsFinite(contours, 'sharp <15deg corner');
  assert.ok(contours.length >= 1);
  const area = Math.abs(computeContourSignedArea(contours[0]));
  assert.ok(area > 500, `Expected positive contour area, got ${area}`);
  for (const n of contours[0].nodes) {
    assert.ok(n.x > -200 && n.x < 500 && n.y > -200 && n.y < 250, `Miter spike detected at (${n.x}, ${n.y})`);
  }
});

test('1.2.2 Live Spine handles 180-degree hairpin reversal without NaN or bowtie collapse', () => {
  const spine = createLiveSpineFromDraftPoints(
    [dp(0, 0), dp(200, 0), dp(0, 0)],
    { baseWidth: 40, mode: 'perpendicular' },
  );
  const contours = buildLiveSpineContours(spine, 0);
  assertAllCoordsFinite(contours, '180deg hairpin');
  assert.ok(contours.length >= 1);
  assert.ok(Math.abs(computeContourSignedArea(contours[0])) > 1000);
});

test('1.2.3 Live Spine handles ultra-short segments (< 10u) cleanly', () => {
  const spine = createLiveSpineFromDraftPoints(
    [dp(100, 100), dp(103, 100.5), dp(104.5, 103), dp(106, 107)],
    { baseWidth: 32, mode: 'calligraphic', baseAngleDeg: 30, baseContrast: 0.2 },
  );
  const contours = buildLiveSpineContours(spine, 0);
  assertAllCoordsFinite(contours, 'ultra-short segments');
  assert.ok(contours.length >= 1);
  assert.ok(Math.abs(computeContourSignedArea(contours[0])) > 50);
});

test('1.2.4 Live Spine handles extreme calligraphic contrast (0.05 and 1.0) across steep nib angles', () => {
  for (const contrast of [0.05, 1.0]) {
    for (const angleDeg of [-60, 35, 75]) {
      const spine = createLiveSpineFromDraftPoints(
        [
          dp(50, 400, null, { x: 80, y: 200 }),
          dp(250, 80, { x: 120, y: 50 }, { x: 380, y: 110 }),
          dp(480, 260, { x: 450, y: 160 }, null),
        ],
        { baseWidth: 64, mode: 'calligraphic', baseAngleDeg: angleDeg, baseContrast: contrast },
      );
      const contours = buildLiveSpineContours(spine, 0);
      assertAllCoordsFinite(contours, `contrast=${contrast} angle=${angleDeg}`);
      assert.ok(contours.length >= 1);
      assert.ok(Math.abs(computeContourSignedArea(contours[0])) > 200);
    }
  }
});

test('1.2.5 Live Spine razor taper (width < 6u) avoids 3x arc bulge discontinuity', () => {
  const spine = createLiveSpineFromDraftPoints(
    [dp(0, 0), dp(150, 0), dp(150, 150)],
    { baseWidth: 2, mode: 'perpendicular', startCap: 'round', endCap: 'round' },
  );
  spine.widthStops = [
    { id: 'st_0', position: 0, widthLeft: 1, widthRight: 1 },
    { id: 'st_1', position: 1, widthLeft: 1, widthRight: 1 },
  ];
  const contours = buildLiveSpineContours(spine, 0);
  assertAllCoordsFinite(contours, 'razor taper');
  assert.ok(contours.length >= 1);
  // All points must stay within a tight envelope around the L-spine (no 6u/12u bulge)
  for (const n of contours[0].nodes) {
    assert.ok(n.x >= -6 && n.x <= 156 && n.y >= -6 && n.y <= 156, `Razor bulge at (${n.x}, ${n.y})`);
  }
});

test('1.2.6 All 6 terminal caps hold stability under extreme contrast (0.05 & 1.0) and calligraphic angle', () => {
  const caps: SpineCapStyle[] = ['flat', 'round', 'chisel', 'taper', 'tarwis', 'teardrop'];
  for (const cap of caps) {
    for (const contrast of [0.05, 1.0]) {
      const spine = createLiveSpineFromDraftPoints(
        [
          dp(100, 400, null, { x: 110, y: 260 }),
          dp(240, 100, { x: 160, y: 120 }, null),
        ],
        {
          baseWidth: 58,
          mode: 'calligraphic',
          baseAngleDeg: 38,
          baseContrast: contrast,
          startCap: cap,
          endCap: cap,
        },
      );
      const contours = buildLiveSpineContours(spine, 0);
      assertAllCoordsFinite(contours, `cap=${cap} contrast=${contrast}`);
      assert.ok(contours.length >= 1);
      const area = Math.abs(computeContourSignedArea(contours[0]));
      assert.ok(area > 300, `cap=${cap} contrast=${contrast} produced tiny area ${area}`);
    }
  }
});

test('1.2.7 Tight closed spine cleans up inner counter self-intersection cleanly', () => {
  const spine = createLiveSpineFromDraftPoints(
    [
      dp(240, 200, { x: 240, y: 165 }, { x: 240, y: 235 }),
      dp(200, 260, { x: 222, y: 260 }, { x: 178, y: 260 }),
      dp(160, 200, { x: 160, y: 235 }, { x: 160, y: 165 }),
      dp(200, 140, { x: 178, y: 140 }, { x: 222, y: 140 }),
    ],
    { baseWidth: 96, mode: 'calligraphic', baseAngleDeg: 32, baseContrast: 0.35, closed: true },
  );
  const contours = buildLiveSpineContours(spine, 0);
  assertAllCoordsFinite(contours, 'tight closed spine');
  assert.ok(contours.length >= 1);
  // Outer contour must be CCW (positive area) and any surviving inner counter CW (negative area)
  assert.ok(computeContourSignedArea(contours[0]) > 5000);
  for (let i = 1; i < contours.length; i += 1) {
    assert.ok(
      computeContourSignedArea(contours[i]) < 0,
      `Expected CW inner counter, got ${computeContourSignedArea(contours[i])}`,
    );
  }
});

test('1.2.8 Live Spine with NaN node and NaN handle sanitizes cleanly without throwing', () => {
  const spine = createLiveSpineFromDraftPoints(
    [
      dp(0, 0, null, { x: Number.NaN, y: 50 }),
      dp(Number.NaN, 100),
      dp(200, 100),
    ],
    { baseWidth: 40, mode: 'perpendicular' },
  );
  const contours = buildLiveSpineContours(spine, 0);
  assertAllCoordsFinite(contours, 'sanitized NaN spine');
  assert.ok(contours.length >= 1);
});

test('1.2.9 Live Spine fast-preview SVG path and committed outline match bounds closely', () => {
  const spine = createLiveSpineFromDraftPoints(
    [
      dp(80, 380, null, { x: 100, y: 220 }),
      dp(240, 90, { x: 140, y: 80 }, { x: 350, y: 100 }),
      dp(460, 240, { x: 430, y: 150 }, null),
    ],
    { baseWidth: 52, mode: 'calligraphic', baseAngleDeg: 34, baseContrast: 0.28, startCap: 'tarwis', endCap: 'taper' },
  );
  const previewD = buildLiveSpineFastPreviewPath(spine);
  const contours = buildLiveSpineContours(spine, 0);
  assertAllCoordsFinite(contours, 'preview vs commit parity');
  assert.ok(previewD.length > 20);
  const previewBox = computeSvgPathBounds(previewD);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const c of contours) {
    for (const n of c.nodes) {
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    }
  }
  assert.ok(Math.abs(previewBox.minX - minX) < 35, `minX mismatch: preview=${previewBox.minX}, commit=${minX}`);
  assert.ok(Math.abs(previewBox.maxX - maxX) < 35, `maxX mismatch: preview=${previewBox.maxX}, commit=${maxX}`);
  assert.ok(Math.abs(previewBox.minY - minY) < 35, `minY mismatch: preview=${previewBox.minY}, commit=${minY}`);
  assert.ok(Math.abs(previewBox.maxY - maxY) < 35, `maxY mismatch: preview=${previewBox.maxY}, commit=${maxY}`);
});

test('1.2.10 applyTerminalHandleDrag ignores NaN/Infinity pointer coordinates safely', () => {
  const spine = createLiveSpineFromDraftPoints(
    [dp(100, 100), dp(100, 350)],
    { baseWidth: 50, mode: 'calligraphic', baseAngleDeg: 35, startCap: 'tarwis', endCap: 'taper' },
  );
  spine.startCapConfig = { length: 0.9, bias: -0.5, tipWidth: 0.14 };
  const handle = computeTerminalHandleForEnd({
    end: 'start',
    style: 'tarwis',
    config: spine.startCapConfig,
    center: { x: 100, y: 100 },
    outwardTangent: { x: 0, y: -1 },
    leftPt: { x: 75, y: 100 },
    rightPt: { x: 125, y: 100 },
    fallbackAngleDeg: 35,
  });
  const res = applyTerminalHandleDrag({
    spine,
    handle,
    pointerFont: { x: Number.NaN, y: Number.POSITIVE_INFINITY },
    shiftKey: false,
  });
  assert.deepEqual(res.nextConfig, spine.startCapConfig);
});

// ============================================================================
// 1.3 — Node Editing, Geometry Transforms & Knife Stress Suite
// ============================================================================

test('1.3.1 moveSelectedNodes and moveNodeHandle ignore NaN/Infinity inputs without corrupting graph', () => {
  const graph: EditableGlyphGraph = { contours: [makeOval('ov', 0, 200, 200, 100, 80)], pathEntryCount: 1 };
  const moved = moveSelectedNodes(graph, new Set(['ov_e']), Number.NaN, 10);
  assert.deepEqual(moved, graph);
  const hMoved = moveNodeHandle(graph, 'ov_e', 'out', { x: Number.POSITIVE_INFINITY, y: 250 });
  assert.deepEqual(hMoved, graph);
});

test('1.3.2 adjustCubicSegmentCurve with Shift tangent-lock clamps near-singular cross products', () => {
  const contour: EditableContour = {
    id: 'c_tan',
    pathIndex: 0,
    subpathIndex: 0,
    closed: false,
    nodes: [
      {
        id: 'n0',
        x: 0,
        y: 0,
        handleIn: null,
        handleOut: { x: 100, y: 0 },
        nodeType: 'corner',
      },
      {
        id: 'n1',
        x: 300,
        y: 0,
        handleIn: { x: 200, y: 6 }, // nearly collinear (cross ~ 0.06)
        handleOut: null,
        nodeType: 'corner',
      },
    ],
  };
  const graph: EditableGlyphGraph = { contours: [contour], pathEntryCount: 1 };
  const pulled = adjustCubicSegmentCurve(graph, 'c_tan', 0, 0.05, 0, 300, true);
  assertAllCoordsFinite(pulled.contours, 'shift tangent-lock');
  const hOut = pulled.contours[0].nodes[0].handleOut!;
  const hIn = pulled.contours[0].nodes[1].handleIn!;
  assert.ok(Math.hypot(hOut.x, hOut.y) <= 2005, `HandleOut exploded to ${Math.hypot(hOut.x, hOut.y)}`);
  assert.ok(Math.hypot(hIn.x - 300, hIn.y) <= 2005, `HandleIn exploded to ${Math.hypot(hIn.x - 300, hIn.y)}`);

  const nanPulled = adjustCubicSegmentCurve(graph, 'c_tan', 0, Number.NaN, 50, 50, true);
  assert.deepEqual(nanPulled, graph);
});

test('1.3.3 deleteSelectedNodesSmart preserves inner counter and refreshes nodeType on neighbors', () => {
  const outer = makeOval('outer', 0, 250, 250, 180, 140);
  const hole = makeRect('hole', 1, 200, 200, 100, 100, false);
  const graph: EditableGlyphGraph = { contours: [outer, hole], pathEntryCount: 2 };

  const res = deleteSelectedNodesSmart(graph, new Set(['outer_n']));
  assertAllCoordsFinite(res.graph.contours, 'smart delete compound');
  assert.equal(res.deletedCount, 1);
  assert.equal(res.graph.contours.length, 2);
  assert.equal(res.graph.contours[0].nodes.length, 3);
  assert.equal(res.graph.contours[1].nodes.length, 4);
  for (const nd of res.graph.contours[0].nodes) {
    assert.ok(nd.nodeType === 'smooth' || nd.nodeType === 'corner');
  }
});

test('1.3.4 transformGraphGeometry clamps extreme italic slant (±90 deg) and ignores NaN angles', () => {
  const graph: EditableGlyphGraph = { contours: [makeRect('r', 0, 100, 100, 120, 200)], pathEntryCount: 1 };
  const extremeSlant = transformGraphGeometry(graph, { kind: 'slant', angleDeg: 90 });
  assertAllCoordsFinite(extremeSlant.contours, 'extreme 90deg slant');
  for (const n of extremeSlant.contours[0].nodes) {
    assert.ok(Math.abs(n.x) < 2000, `Slant exploded to x=${n.x}`);
  }
  const nanRotate = transformGraphGeometry(graph, { kind: 'rotate', angleDeg: Number.NaN });
  assert.deepEqual(nanRotate, graph);
});

test('1.3.5 addExtremaToGraph respects locked and hidden layers and guards non-finite coordinates', () => {
  const unlockedOval = makeOval('ov_open', 0, 200, 200, 100, 80);
  const rotated = transformGraphGeometry(
    { contours: [unlockedOval], pathEntryCount: 1 },
    { kind: 'rotate', angleDeg: 30 },
  ).contours[0];
  const lockedOval: EditableContour = {
    ...rotated,
    id: 'ov_locked',
    pathIndex: 1,
    layerMeta: { id: 'm_lock', name: 'Locked', visible: true, locked: true, exportable: true },
  };
  const hiddenOval: EditableContour = {
    ...rotated,
    id: 'ov_hidden',
    pathIndex: 2,
    layerMeta: { id: 'm_hide', name: 'Hidden', visible: false, locked: false, exportable: true },
  };
  const graph: EditableGlyphGraph = { contours: [rotated, lockedOval, hiddenOval], pathEntryCount: 3 };
  const res = addExtremaToGraph(graph);
  assert.ok(res.addedCount > 0);
  assert.ok(res.graph.contours[0].nodes.length > 4, 'Unlocked contour should receive extrema nodes');
  assert.equal(res.graph.contours[1].nodes.length, 4, 'Locked contour must remain untouched');
  assert.equal(res.graph.contours[2].nodes.length, 4, 'Hidden contour must remain untouched');
});

test('1.3.6 sliceGraphWithLine slices a curved oval across a single span into a valid 2-node curved D-shape', () => {
  const oval = makeOval('ov', 0, 200, 200, 120, 120);
  const graph: EditableGlyphGraph = { contours: [oval], pathEntryCount: 1 };
  const res = sliceGraphWithLine(graph, { x: 220, y: 340 }, { x: 340, y: 220 });
  assertAllCoordsFinite(res.graph.contours, 'knife 2-node curved slice');
  assert.equal(res.splitContourCount, 1);
  assert.equal(res.graph.contours.length, 2);
  const nodeCounts = res.graph.contours.map((c) => c.nodes.length).sort((a: number, b: number) => a - b);
  assert.equal(nodeCounts[0], 2, `Expected 2-node curved cap, got counts ${nodeCounts}`);
  for (const c of res.graph.contours) {
    assert.ok(computeContourSignedArea(c) > 0, 'Expected positive CCW area after slice');
  }
  const nanSlice = sliceGraphWithLine(graph, { x: Number.NaN, y: 0 }, { x: 100, y: 100 });
  assert.equal(nanSlice.splitContourCount, 0);
});

// ============================================================================
// 1.4 — Drag, Selection & Transform Stress Suite
// ============================================================================

test('1.4.1 translateCanvasObjects and scaleCanvasObjects reject NaN/Infinity safely', () => {
  const rawGlyph = makeDummyGlyph();
  const graph: EditableGlyphGraph = { contours: [makeRect('c1', 0, 100, 100, 120, 120)], pathEntryCount: 1 };
  const selected = new Set([makeContourObjectId('c1')]);

  const badMove = translateCanvasObjects({
    rawGlyph,
    baseGraph: graph,
    baseSpines: [],
    selectedObjectIds: selected,
    dx: Number.NaN,
    dy: 20,
  });
  assert.equal(badMove.changed, false);
  assertAllCoordsFinite(badMove.nextGraph.contours, 'bad translate');

  const objects = extractCanvasSelectableObjects(graph, []);
  const bounds = computeObjectsBoundingBox(objects, selected)!;
  const badScale = scaleCanvasObjects({
    rawGlyph,
    baseGraph: graph,
    baseSpines: [],
    selectedObjectIds: selected,
    handle: 'ne',
    initialBounds: bounds,
    pointerFontX: Number.POSITIVE_INFINITY,
    pointerFontY: 300,
    aspectLocked: true,
  });
  assert.equal(badScale.changed, false);
  assertAllCoordsFinite(badScale.nextGraph.contours, 'bad scale');
});

test('1.4.2 Zero-width vertical Live Spine scaling & closed-spine seam evaluation stay strictly finite', () => {
  const rawGlyph = makeDummyGlyph();
  const verticalSpine: LiveSpineStroke = createLiveSpineFromDraftPoints(
    [dp(200, 0), dp(200, 300)],
    { baseWidth: 40, mode: 'perpendicular' },
  );
  const contours = buildLiveSpineContours(verticalSpine, 0);
  const graph: EditableGlyphGraph = { contours, pathEntryCount: contours.length };
  const selected = new Set([makeSpineObjectId(verticalSpine.id)]);
  const objects = extractCanvasSelectableObjects(graph, [verticalSpine]);
  const bounds = computeObjectsBoundingBox(objects, selected)!;

  const scaled = scaleCanvasObjects({
    rawGlyph,
    baseGraph: graph,
    baseSpines: [verticalSpine],
    selectedObjectIds: selected,
    handle: 'e',
    initialBounds: bounds,
    pointerFontX: bounds.maxX + 80,
    pointerFontY: bounds.maxY,
    aspectLocked: false,
    resyncLiveSpines: true,
  });
  assert.equal(scaled.changed, true);
  assertAllCoordsFinite(scaled.nextGraph.contours, 'vertical spine scale');

  // Closed spine seam wrap evaluation near u = 0.999 and u = 1.0
  const closedSpine = createLiveSpineFromDraftPoints(
    [
      dp(260, 200, { x: 260, y: 150 }, { x: 260, y: 250 }),
      dp(200, 260, { x: 235, y: 260 }, { x: 165, y: 260 }),
      dp(140, 200, { x: 140, y: 250 }, { x: 140, y: 150 }),
      dp(200, 140, { x: 165, y: 140 }, { x: 235, y: 140 }),
    ],
    { baseWidth: 36, mode: 'perpendicular', closed: true },
  );
  const sampled = sampleLiveSpine(closedSpine);
  const atSeamNearEnd = evaluateSampledSpineAtU(sampled, 0.999, true);
  const atSeamStart = evaluateSampledSpineAtU(sampled, 0.0, true);
  assert.ok(atSeamNearEnd && atSeamStart);
  assert.ok(Number.isFinite(atSeamNearEnd.point.x) && Number.isFinite(atSeamNearEnd.normal.x));
  assert.ok(
    Math.hypot(atSeamNearEnd.point.x - atSeamStart.point.x, atSeamNearEnd.point.y - atSeamStart.point.y) < 10,
    'Closed spine seam u=0.999 should wrap smoothly toward u=0.0',
  );
});
