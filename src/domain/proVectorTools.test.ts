import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEditableGraphFromGlyph,
  computeExactPathDataBounds,
  serializeGraphToGlyphAssetUpdate,
  type EditableGlyphGraph,
} from './nodeToolEngine';
import {
  addExtremaToGraph,
  appendContourToGraph,
  buildShapeContour,
  computeContourSignedArea,
  createContourFromPenPoints,
  duplicateContoursInGraph,
  findLineGraphIntersections,
  retractHandlesOnNodes,
  roundGraphCoordinates,
  sliceGraphWithLine,
  toggleSegmentCurveType,
  transformGraphGeometry,
} from './proVectorTools';
import type { GlyphDefinition } from './types';

function makeEmptyGraph(): EditableGlyphGraph {
  return { contours: [], pathEntryCount: 0 };
}

function makeDummyGlyph(pathData: string[] = []): GlyphDefinition {
  return {
    id: 'glyph_test',
    baseChar: 'ت',
    productionName: 'teh',
    unicode: 'U+062A',
    baseUnicode: 'U+062A',
    arabicName: 'تاء',
    form: 'isolated',
    category: 'arabic_letters',
    joiningType: 'dual',
    openTypeFeature: 'isol',
    required: true,
    transliteration: 'Teh',
    referenceDisplay: 'ت',
    status: pathData.length ? 'imported' : 'empty',
    metrics: {
      advanceWidth: 800,
      leftSideBearing: 50,
      rightSideBearing: 50,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio: true,
    },
    anchors: [],
    guides: [],
    validationIssues: [],
    notes: '',
    asset: pathData.length
      ? {
          id: 'asset_test',
          originalFilename: 'test.svg',
          importedAt: '2026-01-01T00:00:00Z',
          rawSvg: '',
          normalizedPathData: pathData,
          fillRule: 'nonzero',
          viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
          boundsInFontUnits: computeExactPathDataBounds(pathData),
          warnings: [],
        }
      : null,
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

test('buildShapeContour generates valid CCW rect, ellipse, and Arabic Nuqta diamond', () => {
  const g = makeEmptyGraph();

  const rect = buildShapeContour({ kind: 'rect', x1: 100, y1: 100, x2: 300, y2: 200, graph: g });
  assert.equal(rect.closed, true);
  assert.equal(rect.nodes.length, 4);
  assert.ok(computeContourSignedArea(rect) > 0, 'Rectangle contour should be CCW');

  const ellipse = buildShapeContour({
    kind: 'ellipse',
    x1: 0,
    y1: 0,
    x2: 200,
    y2: 200,
    constrainSquare: true,
    graph: g,
  });
  assert.equal(ellipse.nodes.length, 4);
  assert.ok(ellipse.nodes.every((n) => n.nodeType === 'smooth'));
  assert.ok(computeContourSignedArea(ellipse) > 0, 'Ellipse contour should be CCW');

  const nuqta = buildShapeContour({
    kind: 'diamond',
    x1: 350,
    y1: 500,
    x2: 430,
    y2: 580,
    constrainSquare: true,
    graph: g,
  });
  assert.equal(nuqta.nodes.length, 4);
  assert.ok(computeContourSignedArea(nuqta) > 0, 'Nuqta diamond should be CCW');
  // Bottom vertex at (390, 500), right at (430, 540), top at (390, 580), left at (350, 540)
  assert.deepEqual(
    nuqta.nodes.map((n) => [n.x, n.y]),
    [
      [390, 500],
      [430, 540],
      [390, 580],
      [350, 540],
    ],
  );
});

test('createContourFromPenPoints creates open and closed contours cleanly', () => {
  const g = makeEmptyGraph();
  const closed = createContourFromPenPoints(
    [
      { x: 100, y: 0, handleIn: null, handleOut: null, nodeType: 'corner' },
      { x: 200, y: 0, handleIn: null, handleOut: { x: 220, y: 40 }, nodeType: 'smooth' },
      { x: 150, y: 120, handleIn: { x: 180, y: 120 }, handleOut: null, nodeType: 'corner' },
    ],
    true,
    g,
  );
  assert.ok(closed);
  assert.equal(closed.closed, true);
  assert.equal(closed.nodes.length, 3);

  const appended = appendContourToGraph(g, closed);
  const serialized = serializeGraphToGlyphAssetUpdate(appended, makeDummyGlyph());
  assert.equal(serialized.normalizedPathData.length, 1);
  assert.equal(serialized.boundsInFontUnits.minX, 100);
  assert.equal(serialized.boundsInFontUnits.maxY, 120);
});

test('sliceGraphWithLine cleanly splits a rectangle into two valid CCW halves', () => {
  const rect = buildShapeContour({
    kind: 'rect',
    x1: 100,
    y1: 100,
    x2: 300,
    y2: 300,
    graph: makeEmptyGraph(),
  });
  const graph = appendContourToGraph(makeEmptyGraph(), rect);

  const intersections = findLineGraphIntersections(graph, { x: 50, y: 200 }, { x: 350, y: 200 });
  assert.equal(intersections.length, 2);

  const res = sliceGraphWithLine(graph, { x: 50, y: 200 }, { x: 350, y: 200 });
  assert.equal(res.splitContourCount, 1);
  assert.equal(res.graph.contours.length, 2);

  for (const c of res.graph.contours) {
    assert.equal(c.closed, true);
    assert.ok(computeContourSignedArea(c) > 0, 'Each sliced half must remain CCW');
    const ys = c.nodes.map((n) => n.y);
    assert.equal(Math.max(...ys) - Math.min(...ys), 100);
  }
});

test('sliceGraphWithLine splits a curved ellipse and a U-shape across multiple interior chords', () => {
  const ellipse = buildShapeContour({
    kind: 'ellipse',
    x1: 100,
    y1: 100,
    x2: 300,
    y2: 300,
    graph: makeEmptyGraph(),
  });
  const gEllipse = appendContourToGraph(makeEmptyGraph(), ellipse);
  const slicedEllipse = sliceGraphWithLine(gEllipse, { x: 200, y: 50 }, { x: 200, y: 350 });
  assert.equal(slicedEllipse.splitContourCount, 1);
  assert.equal(slicedEllipse.graph.contours.length, 2);
  assert.ok(slicedEllipse.graph.contours.every((c) => computeContourSignedArea(c) > 0));

  // U-shaped Arabic bowl sliced horizontally across both vertical stems (4 intersections -> 3 pieces)
  const uPath = 'M 100 0 L 400 0 L 400 300 L 320 300 L 320 80 L 180 80 L 180 300 L 100 300 Z';
  const gU = buildEditableGraphFromGlyph(makeDummyGlyph([uPath]));
  const slicedU = sliceGraphWithLine(gU, { x: 50, y: 200 }, { x: 450, y: 200 });
  assert.equal(slicedU.splitContourCount, 1);
  assert.equal(slicedU.graph.contours.length, 3);
  assert.ok(slicedU.graph.contours.every((c) => computeContourSignedArea(c) > 0));
});

test('transformGraphGeometry preserves CCW winding on flip and accurately rotates & slants', () => {
  const rect = buildShapeContour({
    kind: 'rect',
    x1: 100,
    y1: 0,
    x2: 200,
    y2: 200,
    graph: makeEmptyGraph(),
  });
  const g = appendContourToGraph(makeEmptyGraph(), rect);

  const flippedH = transformGraphGeometry(g, { kind: 'flip_h' });
  assert.ok(computeContourSignedArea(flippedH.contours[0]) > 0, 'Flip H must preserve CCW winding');

  const flippedV = transformGraphGeometry(g, { kind: 'flip_v' });
  assert.ok(computeContourSignedArea(flippedV.contours[0]) > 0, 'Flip V must preserve CCW winding');

  // Rotate 100x200 rect by 90 degrees around center (150, 100) -> 200x100 rect
  const rotated = transformGraphGeometry(g, { kind: 'rotate', angleDeg: 90 });
  const xs = rotated.contours[0].nodes.map((n) => n.x);
  const ys = rotated.contours[0].nodes.map((n) => n.y);
  assert.equal(Math.round(Math.max(...xs) - Math.min(...xs)), 200);
  assert.equal(Math.round(Math.max(...ys) - Math.min(...ys)), 100);

  // Slant 45 deg -> top corners shift right relative to bottom corners
  const slanted = transformGraphGeometry(g, { kind: 'slant', angleDeg: 45 });
  const topNodes = slanted.contours[0].nodes.filter((n) => n.y === 200);
  const botNodes = slanted.contours[0].nodes.filter((n) => n.y === 0);
  assert.ok(Math.max(...topNodes.map((n) => n.x)) > Math.max(...botNodes.map((n) => n.x)) + 150);
});

test('addExtremaToGraph ignores already cardinal circle nodes and inserts extrema on rotated ellipse', () => {
  const ellipse = buildShapeContour({
    kind: 'ellipse',
    x1: 0,
    y1: 0,
    x2: 200,
    y2: 200,
    graph: makeEmptyGraph(),
  });
  const gAxisAligned = appendContourToGraph(makeEmptyGraph(), ellipse);
  const res0 = addExtremaToGraph(gAxisAligned);
  assert.equal(res0.addedCount, 0, 'Axis-aligned ellipse already has cardinal extrema');

  const gTilted = transformGraphGeometry(gAxisAligned, { kind: 'rotate', angleDeg: 35 });
  const resTilted = addExtremaToGraph(gTilted);
  assert.ok(resTilted.addedCount >= 4, 'Rotated ellipse should gain X and Y extrema nodes');
});

test('duplicateContoursInGraph, roundGraphCoordinates, retractHandlesOnNodes, and toggleSegmentCurveType', () => {
  const ellipse = buildShapeContour({
    kind: 'ellipse',
    x1: 10.4,
    y1: 20.6,
    x2: 110.7,
    y2: 120.2,
    graph: makeEmptyGraph(),
  });
  const g = appendContourToGraph(makeEmptyGraph(), ellipse);

  const dup = duplicateContoursInGraph(g, [ellipse.nodes[0].id], { x: 50, y: 0 });
  assert.equal(dup.graph.contours.length, 2);
  assert.equal(dup.duplicatedNodeIds.length, 4);

  const rounded = roundGraphCoordinates(g);
  for (const n of rounded.contours[0].nodes) {
    assert.equal(n.x, Math.round(n.x));
    assert.equal(n.y, Math.round(n.y));
    if (n.handleIn) {
      assert.equal(n.handleIn.x, Math.round(n.handleIn.x));
      assert.equal(n.handleIn.y, Math.round(n.handleIn.y));
    }
  }

  // Toggle segment 0 of a straight rect -> curve, then retract handles -> straight again
  const rect = buildShapeContour({ kind: 'rect', x1: 0, y1: 0, x2: 100, y2: 100, graph: makeEmptyGraph() });
  const gRect = appendContourToGraph(makeEmptyGraph(), rect);
  const curved = toggleSegmentCurveType(gRect, rect.id, 0);
  assert.ok(curved.contours[0].nodes[0].handleOut);
  assert.ok(curved.contours[0].nodes[1].handleIn);

  const retracted = retractHandlesOnNodes(curved, [rect.nodes[0].id, rect.nodes[1].id]);
  assert.equal(retracted.contours[0].nodes[0].handleOut, null);
  assert.equal(retracted.contours[0].nodes[1].handleIn, null);
});
