import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterProject } from './projectFactory';
import { evalCubic } from './nodeTool/nodeGraphCodec';
import {
  adjustCubicSegmentCurve,
  alignSelectedNodes,
  balanceSegmentHandles,
  balanceSelectedNodesHandles,
  buildDrawnGlyphPatch,
  buildEditableGraphFromGlyph,
  computeExactPathDataBounds,
  computeHandleVectorMetrics,
  constrainAngleStep,
  constrainHandleDragTarget,
  convertSelectedNodesType,
  deleteSelectedNodes,
  deleteSelectedNodesSmart,
  distributeSelectedNodes,
  findClosestSegmentHit,
  findIntraContourSmartAlignGuides,
  findNodeHandleAnomalies,
  insertNodeOnSegment,
  moveNodeHandle,
  moveSelectedNodes,
  selectNodesInMarquee,
  serializeGraphToGlyphAssetUpdate,
  snapPointToSiblingNodes,
} from './nodeToolEngine';
import type { GlyphDefinition } from './types';

function makeGlyphWithPath(pathData: string[], advanceWidth = 700): GlyphDefinition {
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
      id: 'test_asset_1',
      originalFilename: 'test.svg',
      rawSvg: '<svg viewBox="0 0 1000 1000"></svg>',
      normalizedPathData: pathData,
      fillRule: 'nonzero',
      viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
      boundsInFontUnits: bounds,
      warnings: [],
      importedAt: new Date().toISOString(),
    },
  };
}

test('buildEditableGraphFromGlyph parses closed polygons, elevates Q to C, and infers smooth nodes', () => {
  // Smooth symmetric horizontal tangent around (300, 500)
  const glyph = makeGlyphWithPath([
    'M 100 200 C 100 400 200 500 300 500 C 400 500 500 400 500 200 Q 300 50 100 200 Z',
  ]);
  const graph = buildEditableGraphFromGlyph(glyph);
  assert.equal(graph.contours.length, 1);
  const contour = graph.contours[0];
  assert.equal(contour.closed, true);
  // 3 distinct on-curve vertices: (100,200), (300,500), (500,200) — closing seam deduplicated
  assert.equal(contour.nodes.length, 3);
  assert.equal(contour.nodes[1].nodeType, 'smooth');
  assert.ok(contour.nodes[2].handleOut !== null, 'Q segment elevated to cubic handleOut');
  assert.ok(contour.nodes[0].handleIn !== null, 'Q closing segment elevated to cubic handleIn');
});

test('moveSelectedNodes translates nodes & handles and recomputes exact bounds and LSB/RSB', () => {
  const glyph = makeGlyphWithPath(['M 100 0 L 400 0 L 400 500 L 100 500 Z'], 700);
  const graph = buildEditableGraphFromGlyph(glyph);
  const rightEdgeIds = new Set([graph.contours[0].nodes[1].id, graph.contours[0].nodes[2].id]);
  const moved = moveSelectedNodes(graph, rightEdgeIds, 100, 0);

  const update = serializeGraphToGlyphAssetUpdate(moved, glyph);
  assert.equal(update.boundsInFontUnits.minX, 100);
  assert.equal(update.boundsInFontUnits.maxX, 500);
  assert.equal(update.boundsInFontUnits.width, 400);
  assert.equal(update.metrics.leftSideBearing, 100);
  assert.equal(update.metrics.rightSideBearing, 200);
});

test('moveNodeHandle keeps smooth opposite handle collinear unless Alt breakSymmetry is set', () => {
  const glyph = makeGlyphWithPath([
    'M 100 200 C 100 400 200 500 300 500 C 400 500 500 400 500 200 L 100 200 Z',
  ]);
  const graph = buildEditableGraphFromGlyph(glyph);
  const topNode = graph.contours[0].nodes[1];
  assert.equal(topNode.nodeType, 'smooth');
  const origInLen = Math.hypot(
    topNode.handleIn!.x - topNode.x,
    topNode.handleIn!.y - topNode.y,
  );

  // Move handleOut up/right diagonally without breaking symmetry
  const tilted = moveNodeHandle(graph, topNode.id, 'out', { x: 400, y: 600 }, false);
  const nTilted = tilted.contours[0].nodes[1];
  assert.equal(nTilted.nodeType, 'smooth');
  const newInLen = Math.hypot(nTilted.handleIn!.x - nTilted.x, nTilted.handleIn!.y - nTilted.y);
  assert.ok(Math.abs(newInLen - origInLen) < 0.2, 'opposite handle length preserved');
  // Opposite handle rotated to opposite quadrant (below/left of 300,500)
  assert.ok(nTilted.handleIn!.x < 300 && nTilted.handleIn!.y < 500);

  // Move handleOut with Alt breakSymmetry = true -> switches to corner & freezes handleIn
  const broken = moveNodeHandle(tilted, topNode.id, 'out', { x: 450, y: 400 }, true);
  const nBroken = broken.contours[0].nodes[1];
  assert.equal(nBroken.nodeType, 'corner');
  assert.deepEqual(nBroken.handleIn, nTilted.handleIn);
});

test('insertNodeOnSegment splits cubic curve via De Casteljau without changing curve geometry', () => {
  const glyph = makeGlyphWithPath(['M 0 0 C 0 400 600 400 600 0 L 0 0 Z'], 800);
  const graph = buildEditableGraphFromGlyph(glyph);
  const contour = graph.contours[0];
  const { graph: splitGraph, insertedNodeId } = insertNodeOnSegment(graph, contour.id, 0, 0.5);
  assert.ok(insertedNodeId);
  assert.equal(splitGraph.contours[0].nodes.length, 3);

  const inserted = splitGraph.contours[0].nodes[1];
  // Symmetric cubic B(0.5) = (300, 300)
  assert.equal(inserted.x, 300);
  assert.equal(inserted.y, 300);
  assert.equal(inserted.nodeType, 'smooth');

  const boundsAfter = serializeGraphToGlyphAssetUpdate(splitGraph, glyph).boundsInFontUnits;
  assert.equal(boundsAfter.maxY, 300);
  assert.equal(boundsAfter.maxX, 600);
});

test('convertSelectedNodesType, alignSelectedNodes, deleteSelectedNodes, marquee, and hit-test work accurately', () => {
  const glyph = makeGlyphWithPath(['M 100 100 L 400 120 L 420 500 L 100 500 Z'], 700);
  const graph = buildEditableGraphFromGlyph(glyph);
  const c = graph.contours[0];

  // Align bottom two nodes along Y
  const bottomIds = new Set([c.nodes[0].id, c.nodes[1].id]);
  const aligned = alignSelectedNodes(graph, bottomIds, 'y');
  assert.equal(aligned.contours[0].nodes[0].y, 110);
  assert.equal(aligned.contours[0].nodes[1].y, 110);

  // Convert corner node to smooth -> synthesizes handles
  const smoothed = convertSelectedNodesType(aligned, new Set([c.nodes[1].id]), 'smooth');
  assert.equal(smoothed.contours[0].nodes[1].nodeType, 'smooth');
  assert.ok(smoothed.contours[0].nodes[1].handleIn !== null);
  assert.ok(smoothed.contours[0].nodes[1].handleOut !== null);

  // Convert back to corner
  const cornered = convertSelectedNodesType(smoothed, new Set([c.nodes[1].id]), 'corner');
  assert.equal(cornered.contours[0].nodes[1].nodeType, 'corner');

  // Delete one node of a 4-node rectangle -> 3-node triangle
  const { graph: deleted, deletedCount } = deleteSelectedNodes(
    cornered,
    new Set([c.nodes[2].id]),
  );
  assert.equal(deletedCount, 1);
  assert.equal(deleted.contours[0].nodes.length, 3);

  // Marquee selects right nodes
  const boxed = selectNodesInMarquee(graph, 350, 0, 500, 600);
  assert.equal(boxed.length, 2);

  // Segment hit-test finds bottom segment
  const hit = findClosestSegmentHit(graph, { x: 250, y: 112 }, 20);
  assert.ok(hit !== null);
  assert.equal(hit.segmentIndex, 0);
});

test('computeExactPathDataBounds captures cubic extrema beyond endpoints', () => {
  // Endpoints at y=0, handles pull curve peak to y=300
  const bounds = computeExactPathDataBounds(['M 0 0 C 0 400 600 400 600 0 Z']);
  assert.equal(bounds.minX, 0);
  assert.equal(bounds.maxX, 600);
  assert.equal(bounds.minY, 0);
  assert.equal(bounds.maxY, 300);
});

test('buildDrawnGlyphPatch promotes empty slot with fallback asset and preserves existing asset metadata', () => {
  const project = createStarterProject();
  const emptySlot = { ...project.glyphs[0], asset: null, status: 'empty' as const };
  const drawnGraph = buildEditableGraphFromGlyph(
    makeGlyphWithPath(['M 80 0 L 380 0 L 380 500 L 80 500 Z'], 700),
  );

  const patchEmpty = buildDrawnGlyphPatch(drawnGraph, emptySlot);
  assert.equal(patchEmpty.status, 'imported');
  assert.ok(patchEmpty.asset);
  assert.equal(patchEmpty.asset.originalFilename, `${emptySlot.productionName}.svg`);
  assert.equal(patchEmpty.asset.boundsInFontUnits.width, 300);
  assert.equal(patchEmpty.metrics.leftSideBearing, 80);

  const readySlot = makeGlyphWithPath(['M 80 0 L 380 0 L 380 500 L 80 500 Z'], 700);
  readySlot.status = 'ready';
  const patchReady = buildDrawnGlyphPatch(drawnGraph, readySlot);
  assert.equal(patchReady.status, 'ready');
  assert.equal(patchReady.asset?.id, 'test_asset_1');
  assert.equal(patchReady.asset?.originalFilename, 'test.svg');
});

test('constrainAngleStep & constrainHandleDragTarget enforce 45deg increments and straight-line Tangent Lock', () => {
  const origin = { x: 100, y: 100 };

  // Nearly horizontal -> snaps to 0° preserving radius
  const snapped0 = constrainAngleStep(origin, { x: 200, y: 108 }, 45);
  assert.equal(snapped0.y, 100);
  assert.ok(Math.abs(snapped0.x - (100 + Math.hypot(100, 8))) < 0.05);

  // Diagonal near 45° -> exact dx === dy
  const snapped45 = constrainAngleStep(origin, { x: 195, y: 202 }, 45);
  assert.ok(Math.abs(snapped45.x - snapped45.y) < 0.05);

  // Vertical near 90°
  const snapped90 = constrainAngleStep(origin, { x: 96, y: 200 }, 45);
  assert.equal(snapped90.x, 100);

  // Tangent lock onto arbitrary-angle incoming straight segment (0,0 -> 100,200)
  const glyph = makeGlyphWithPath(['M 0 0 L 100 200 L 300 200 Z']);
  const graph = buildEditableGraphFromGlyph(glyph);
  const topCornerId = graph.contours[0].nodes[1].id;
  // Dragging handleOut slightly past straight line extension along (1, 2)/sqrt(5)
  const extensionApprox = { x: 151, y: 300 };
  const locked = constrainHandleDragTarget(graph, topCornerId, 'out', extensionApprox);
  const dx = locked.x - 100;
  const dy = locked.y - 200;
  assert.ok(Math.abs(dy - 2 * dx) < 0.1, `expected extension along incoming slope 2:1, got dx=${dx}, dy=${dy}`);
});

test('adjustCubicSegmentCurve pulls cubic points accurately, promotes straight lines, and honors Shift tangent lock', () => {
  // 1. Pulling a straight segment promotes it to balanced handles and tracks midpoint delta < 1u
  const lineGlyph = makeGlyphWithPath(['M 0 0 L 400 0 L 400 400 L 0 400 Z']);
  const lineGraph = buildEditableGraphFromGlyph(lineGlyph);
  const pulledLine = adjustCubicSegmentCurve(lineGraph, lineGraph.contours[0].id, 0, 0.5, 0, -120, false);
  const segA = pulledLine.contours[0].nodes[0];
  const segB = pulledLine.contours[0].nodes[1];
  assert.ok(segA.handleOut && segB.handleIn, 'straight segment promoted to cubic handles');
  const midAfterLine = evalCubic(segA, segA.handleOut!, segB.handleIn!, segB, 0.5);
  assert.ok(Math.abs(midAfterLine.x - 200) < 1, `expected x near 200, got ${midAfterLine.x}`);
  assert.ok(Math.abs(midAfterLine.y - -120) < 1, `expected y near -120, got ${midAfterLine.y}`);

  // 2. Pulling a curved segment at asymmetric t = 0.25 moves B(0.25) accurately
  const curveGlyph = makeGlyphWithPath(['M 0 0 C 0 300 600 300 600 0 L 0 0 Z']);
  const curveGraph = buildEditableGraphFromGlyph(curveGlyph);
  const origA = curveGraph.contours[0].nodes[0];
  const origB = curveGraph.contours[0].nodes[1];
  const origPt25 = evalCubic(origA, origA.handleOut!, origB.handleIn!, origB, 0.25);

  const pulledCurve = adjustCubicSegmentCurve(curveGraph, curveGraph.contours[0].id, 0, 0.25, 24, 60, false);
  const pA = pulledCurve.contours[0].nodes[0];
  const pB = pulledCurve.contours[0].nodes[1];
  const newPt25 = evalCubic(pA, pA.handleOut!, pB.handleIn!, pB, 0.25);
  assert.ok(Math.hypot(newPt25.x - (origPt25.x + 24), newPt25.y - (origPt25.y + 60)) < 0.5);

  // 3. Tangent-locking pull (lockDirections = true) preserves original handle angles
  const archGlyph = makeGlyphWithPath(['M 0 0 C 80 300 520 300 600 0 L 0 0 Z']);
  const archGraph = buildEditableGraphFromGlyph(archGlyph);
  const archA0 = archGraph.contours[0].nodes[0];
  const archB0 = archGraph.contours[0].nodes[1];
  const origAngle1 = Math.atan2(archA0.handleOut!.y - archA0.y, archA0.handleOut!.x - archA0.x);
  const origAngle2 = Math.atan2(archB0.handleIn!.y - archB0.y, archB0.handleIn!.x - archB0.x);

  const tangentLocked = adjustCubicSegmentCurve(archGraph, archGraph.contours[0].id, 0, 0.5, 0, 48, true);
  const tA = tangentLocked.contours[0].nodes[0];
  const tB = tangentLocked.contours[0].nodes[1];
  const newAngle1 = Math.atan2(tA.handleOut!.y - tA.y, tA.handleOut!.x - tA.x);
  const newAngle2 = Math.atan2(tB.handleIn!.y - tB.y, tB.handleIn!.x - tB.x);
  assert.ok(Math.abs(newAngle1 - origAngle1) < 0.01, 'handleOut tangent angle preserved');
  assert.ok(Math.abs(newAngle2 - origAngle2) < 0.01, 'handleIn tangent angle preserved');
});

test('deleteSelectedNodesSmart preserves curved geometry instead of collapsing into flat chord', () => {
  // Semicircle R=300 subdivided into 2 cubic arcs (node 1 is apex (300, 300)), closed via baseline
  const k = 165.68;
  const glyph = makeGlyphWithPath([
    `M 0 0 C 0 ${k} ${300 - k} 300 300 300 C ${300 + k} 300 600 ${k} 600 0 L 600 -100 L 0 -100 Z`,
  ]);
  const graph = buildEditableGraphFromGlyph(glyph);
  const apexId = graph.contours[0].nodes[1].id;

  const { graph: smartGraph, deletedCount } = deleteSelectedNodesSmart(graph, new Set([apexId]));
  assert.equal(deletedCount, 1);
  assert.equal(smartGraph.contours[0].nodes.length, 4);

  const a = smartGraph.contours[0].nodes[0];
  const b = smartGraph.contours[0].nodes[1];
  assert.ok(a.handleOut && b.handleIn, 'surviving curve handles synthesized across removed node');
  const mid = evalCubic(a, a.handleOut!, b.handleIn!, b, 0.5);
  // True semicircular arc peak at y=300; fitted cubic midpoint should stay close to 300 (< 4u drift)
  assert.ok(Math.abs(mid.x - 300) < 2, `expected x≈300, got ${mid.x}`);
  assert.ok(Math.abs(mid.y - 300) < 4, `expected y≈300 preserved, got ${mid.y}`);
});

test('balanceSegmentHandles, balanceSelectedNodesHandles, and findNodeHandleAnomalies behave cleanly', () => {
  // Imbalanced handles on a quadrant curve: (0,0) handleOut very long, (300,300) handleIn very short
  const glyph = makeGlyphWithPath([
    'M 0 0 C 0 280 260 300 300 300 L 300 0 Z',
  ]);
  const graph = buildEditableGraphFromGlyph(glyph);
  const balanced = balanceSegmentHandles(graph, graph.contours[0].id, 0);
  const n0 = balanced.contours[0].nodes[0];
  const n1 = balanced.contours[0].nodes[1];
  // Tangents remain orthogonal (x=0 on n0.handleOut, y=300 on n1.handleIn) while Tunni ratios equalize (~186.67 each)
  assert.equal(n0.handleOut!.x, 0);
  assert.equal(n1.handleIn!.y, 300);
  const len0 = n0.handleOut!.y;
  const len1 = 300 - n1.handleIn!.x;
  assert.ok(Math.abs(len0 - len1) < 1, `expected balanced equal handle projections, got ${len0} vs ${len1}`);

  // Also test balanceSelectedNodesHandles with empty set (balances entire graph)
  const balancedAll = balanceSelectedNodesHandles(graph, new Set());
  assert.equal(balancedAll.contours[0].nodes[0].handleOut!.y, len0);

  // Detect micro-handles (<3u) and near-collinear smooth kinks (<4deg)
  const defectGlyph = makeGlyphWithPath([
    'M 0 0 C 0 100 198 199 200 200 C 202 200.9 400 100 400 0 Z',
  ]);
  const defectGraph = buildEditableGraphFromGlyph(defectGlyph);
  // Inject explicit micro handle on node 0
  defectGraph.contours[0].nodes[0].handleIn = { x: 1.5, y: 0 };
  const anomalies = findNodeHandleAnomalies(defectGraph);
  assert.ok(anomalies.some((a) => a.kind === 'micro_handle'));
});

test('convertSelectedNodesType smooth <-> corner persists through buildDrawnGlyphPatch even with collinear handles', () => {
  const glyph = makeGlyphWithPath([
    'M 0 0 C 0 150 150 300 300 300 C 450 300 600 150 600 0 Z',
  ]);
  const initialGraph = buildEditableGraphFromGlyph(glyph);
  const apexNode = initialGraph.contours[0].nodes[1];
  assert.equal(apexNode.nodeType, 'smooth');

  // Toggle collinear smooth node -> corner and round-trip through GlyphAsset
  const asCornerGraph = convertSelectedNodesType(initialGraph, new Set([apexNode.id]), 'corner');
  const patch1 = buildDrawnGlyphPatch(asCornerGraph, glyph);
  const glyphWithCorner = { ...glyph, ...patch1 };
  const reloadedAsCorner = buildEditableGraphFromGlyph(glyphWithCorner);
  assert.equal(reloadedAsCorner.contours[0].nodes[1].nodeType, 'corner');

  // Toggle back corner -> smooth and confirm cornerNodeKeys override clears cleanly
  const backToSmoothGraph = convertSelectedNodesType(
    reloadedAsCorner,
    new Set([reloadedAsCorner.contours[0].nodes[1].id]),
    'smooth',
  );
  const patch2 = buildDrawnGlyphPatch(backToSmoothGraph, glyphWithCorner);
  const glyphBackToSmooth = { ...glyphWithCorner, ...patch2 };
  const reloadedAsSmooth = buildEditableGraphFromGlyph(glyphBackToSmooth);
  assert.equal(reloadedAsSmooth.contours[0].nodes[1].nodeType, 'smooth');
  assert.equal(glyphBackToSmooth.asset?.cornerNodeKeys, undefined);
});

test('distributeSelectedNodes spaces >=3 nodes evenly along X or Y and shifts handles', () => {
  const glyph = makeGlyphWithPath([
    'M 0 0 L 80 120 L 220 200 L 600 0 Z',
  ]);
  const graph = buildEditableGraphFromGlyph(glyph);
  const c = graph.contours[0];
  // Auto axis picks X because spanX (600) > spanY (200)
  const targetIds = new Set([c.nodes[0].id, c.nodes[1].id, c.nodes[2].id, c.nodes[3].id]);
  const distributed = distributeSelectedNodes(graph, targetIds, 'auto');
  const xs = distributed.contours[0].nodes.map((n) => n.x);
  assert.deepEqual(xs, [0, 200, 400, 600]);
  // Endpoints stay anchored; Y unchanged during X distribution
  assert.deepEqual(
    distributed.contours[0].nodes.map((n) => n.y),
    [0, 120, 200, 0],
  );
  // Fewer than 3 nodes -> returns graph unchanged
  const twoOnly = distributeSelectedNodes(graph, new Set([c.nodes[0].id, c.nodes[1].id]));
  assert.equal(twoOnly, graph);
});

test('computeHandleVectorMetrics, findIntraContourSmartAlignGuides, and snapPointToSiblingNodes work accurately', () => {
  const mOrtho = computeHandleVectorMetrics({ x: 100, y: 100 }, { x: 100, y: 218 });
  assert.equal(mOrtho.lengthUnits, 118);
  assert.equal(mOrtho.angleDeg, 90);
  assert.equal(mOrtho.isAxisAligned, true);
  assert.equal(mOrtho.isDiagonal45, false);

  const mDiag = computeHandleVectorMetrics({ x: 0, y: 0 }, { x: -100, y: 100 });
  assert.equal(mDiag.angleDeg, 135);
  assert.equal(mDiag.isAxisAligned, false);
  assert.equal(mDiag.isDiagonal45, true);

  const glyph = makeGlyphWithPath([
    'M 100 100 L 400 100 L 400 400 L 100 400 Z',
  ]);
  const graph = buildEditableGraphFromGlyph(glyph);
  const c = graph.contours[0];
  const activeId = c.nodes[2].id; // (400, 400)
  const snap = snapPointToSiblingNodes(
    graph,
    { x: 403, y: 102 },
    activeId,
    new Set([activeId]),
    5,
  );
  assert.equal(snap.snappedX, 400);
  assert.equal(snap.snappedY, 100);

  const guides = findIntraContourSmartAlignGuides(
    graph,
    { x: 400, y: 100 },
    activeId,
    new Set([activeId]),
    1.5,
  );
  assert.equal(guides.length, 2);
  assert.ok(guides.some((g) => g.axis === 'x' && g.coord === 400));
  assert.ok(guides.some((g) => g.axis === 'y' && g.coord === 100));
});



