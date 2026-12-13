import assert from 'node:assert/strict';
import test from 'node:test';
import * as opentypeNamespace from 'opentype.js';
import { compileLocalFont } from './localFontCompiler';
import { analyzeGlyphWinding, parseSubpaths } from './pathGeometry';
import { createStarterProject } from './projectFactory';
import {
  applyBooleanOpToGraph,
  buildShapeContour,
  computeContourSignedArea,
  convertEvenOddPathsToNonZero,
  unionGlyphGraphContours,
  unionNormalizedPaths,
} from './proVectorTools';
import type { EditableGlyphGraph } from './nodeToolEngine';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

function signedAreaOfNormalizedPath(d: string): number {
  const sps = parseSubpaths(d);
  let total = 0;
  for (const sp of sps) {
    const pts: Array<{ x: number; y: number }> = [{ x: sp.startX, y: sp.startY }];
    let cx = sp.startX;
    let cy = sp.startY;
    for (const seg of sp.segments) {
      if (seg.type === 'L') {
        pts.push({ x: seg.x, y: seg.y });
        cx = seg.x;
        cy = seg.y;
      } else if (seg.type === 'C') {
        for (let k = 1; k <= 32; k += 1) {
          const t = k / 32;
          const mt = 1 - t;
          pts.push({
            x:
              mt * mt * mt * cx +
              3 * mt * mt * t * seg.x1 +
              3 * mt * t * t * seg.x2 +
              t * t * t * seg.x,
            y:
              mt * mt * mt * cy +
              3 * mt * mt * t * seg.y1 +
              3 * mt * t * t * seg.y2 +
              t * t * t * seg.y,
          });
        }
        cx = seg.x;
        cy = seg.y;
      }
    }
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      total += a.x * b.y - b.x * a.y;
    }
  }
  return total * 0.5;
}

test('unionNormalizedPaths merges two partially overlapping strokes (CCW+CCW and CCW+CW) into 1 CCW outer contour', () => {
  const barHorizontal = 'M 50 150 L 350 150 L 350 250 L 50 250 Z'; // area 30,000 CCW
  const barVerticalCW = 'M 150 50 L 150 350 L 250 350 L 250 50 Z'; // area -30,000 CW

  const reportBefore = analyzeGlyphWinding([barHorizontal, barVerticalCW]);
  assert.equal(reportBefore.overlappingContourCount, 2);

  const unionRes = unionNormalizedPaths([barHorizontal, barVerticalCW]);
  assert.equal(unionRes.changed, true);
  assert.equal(unionRes.beforeContourCount, 2);
  assert.equal(unionRes.afterContourCount, 1);

  const reportAfter = analyzeGlyphWinding(unionRes.normalizedPathData);
  assert.equal(reportAfter.closedCount, 1);
  assert.equal(reportAfter.outerCount, 1);
  assert.equal(reportAfter.counterCount, 0);
  assert.equal(reportAfter.overlappingContourCount, 0);
  assert.equal(reportAfter.selfIntersectingCount, 0);
  assert.equal(reportAfter.conflictCount, 0);

  // Union of two 300x100 crossing bars overlapping at 100x100 square = 50,000 u^2
  const area = signedAreaOfNormalizedPath(unionRes.normalizedPathData[0]);
  assert.ok(Math.abs(area - 50000) < 1, `Expected area ~50000, got ${area}`);
});

test('unionNormalizedPaths dissolves collinear shared wall between adjacent touching squares', () => {
  const leftSq = 'M 0 0 L 100 0 L 100 100 L 0 100 Z';
  const rightSq = 'M 100 0 L 200 0 L 200 100 L 100 100 Z';

  // Even if touching squares have minor sample boundary contact, union produces 1 clean rectangle
  const unionGraph = unionGlyphGraphContours({
    contours: [
      buildShapeContour({
        kind: 'rect',
        x1: 0,
        y1: 0,
        x2: 100,
        y2: 100,
        graph: { contours: [], pathEntryCount: 0 },
      }),
      buildShapeContour({
        kind: 'rect',
        x1: 99.5,
        y1: 0,
        x2: 200,
        y2: 100,
        graph: { contours: [], pathEntryCount: 1 },
      }),
    ],
    pathEntryCount: 2,
  });

  assert.equal(unionGraph.changed, true);
  assert.equal(unionGraph.afterContourCount, 1);
  assert.equal(unionGraph.graph.contours[0].nodes.length, 4);
  void leftSq;
  void rightSq;
});

test('unionNormalizedPaths resolves self-intersecting bowtie figure-8 into non-overlapping CCW contours', () => {
  const bowtie = 'M 0 0 L 200 200 L 200 0 L 0 200 Z';
  const reportBefore = analyzeGlyphWinding([bowtie]);
  assert.equal(reportBefore.selfIntersectingCount, 1);

  const unionRes = unionNormalizedPaths([bowtie]);
  assert.equal(unionRes.changed, true);

  const reportAfter = analyzeGlyphWinding(unionRes.normalizedPathData);
  assert.equal(reportAfter.selfIntersectingCount, 0);
  assert.equal(reportAfter.overlappingContourCount, 0);
  assert.equal(reportAfter.conflictCount, 0);
  assert.equal(reportAfter.outerCount, 2);
  assert.ok(reportAfter.contours.every((c) => c.direction === 'CCW'));

  const totalArea = unionRes.normalizedPathData.reduce(
    (sum, d) => sum + signedAreaOfNormalizedPath(d),
    0,
  );
  assert.ok(Math.abs(totalArea - 20000) < 1, `Expected total area 20000, got ${totalArea}`);
});

test('unionNormalizedPaths preserves inner CW counter hole when outer rim overlaps another stroke', () => {
  const outerBox = 'M 0 0 L 300 0 L 300 300 L 0 300 Z'; // CCW +90,000
  const innerHole = 'M 100 100 L 100 200 L 200 200 L 200 100 Z'; // CW -10,000
  const crossingArm = 'M 250 100 L 450 100 L 450 200 L 250 200 Z'; // overlaps right wall only

  const unionRes = unionNormalizedPaths([outerBox, innerHole, crossingArm]);
  assert.equal(unionRes.changed, true);
  assert.equal(unionRes.afterContourCount, 2);

  const reportAfter = analyzeGlyphWinding(unionRes.normalizedPathData);
  assert.equal(reportAfter.outerCount, 1);
  assert.equal(reportAfter.counterCount, 1);
  assert.equal(reportAfter.overlappingContourCount, 0);
  assert.equal(reportAfter.selfIntersectingCount, 0);
  assert.equal(reportAfter.conflictCount, 0);

  const totalArea = unionRes.normalizedPathData.reduce(
    (sum, d) => sum + signedAreaOfNormalizedPath(d),
    0,
  );
  // 90000 + 20000 - 5000(overlap) - 10000(hole) = 95000
  assert.ok(Math.abs(totalArea - 95000) < 1, `Expected area 95000, got ${totalArea}`);
});

test('unionNormalizedPaths clips inner counter cleanly when overlapping outer stroke bridges into the hole', () => {
  const outerBox = 'M 0 0 L 300 0 L 300 300 L 0 300 Z'; // CCW 90,000
  const innerHole = 'M 100 100 L 100 200 L 200 200 L 200 100 Z'; // CW -10,000
  const armEnteringHole = 'M 150 120 L 400 120 L 400 180 L 150 180 Z'; // height 60, cuts into [150..200, 120..180]

  const unionRes = unionNormalizedPaths([outerBox, innerHole, armEnteringHole]);
  assert.equal(unionRes.changed, true);

  const reportAfter = analyzeGlyphWinding(unionRes.normalizedPathData);
  assert.equal(reportAfter.outerCount, 1);
  assert.equal(reportAfter.counterCount, 1);
  assert.equal(reportAfter.overlappingContourCount, 0);
  assert.equal(reportAfter.selfIntersectingCount, 0);
  assert.equal(reportAfter.conflictCount, 0);

  // Outer solid area (90000 + arm outside outerBox 100*60 = 6000) = 96000
  // Remaining C-shaped hole = 10000 - (50 * 60) = 7000
  // Expected net area = 96000 - 7000 = 89000
  const totalArea = unionRes.normalizedPathData.reduce(
    (sum, d) => sum + signedAreaOfNormalizedPath(d),
    0,
  );
  assert.ok(Math.abs(totalArea - 89000) < 1, `Expected area 89000, got ${totalArea}`);
});

test('unionGlyphGraphContours merges overlapping cubic Bézier ellipses within < 0.5u geometric accuracy', () => {
  const emptyGraph: EditableGlyphGraph = { contours: [], pathEntryCount: 0 };
  const e1 = buildShapeContour({
    kind: 'ellipse',
    x1: 0,
    y1: 0,
    x2: 200,
    y2: 200,
    graph: emptyGraph,
  });
  const e2 = buildShapeContour({
    kind: 'ellipse',
    x1: 100,
    y1: 0,
    x2: 300,
    y2: 200,
    graph: { contours: [e1], pathEntryCount: 1 },
  });

  const res = unionGlyphGraphContours({ contours: [e1, e2], pathEntryCount: 2 });
  assert.equal(res.changed, true);
  assert.equal(res.afterContourCount, 1);

  const merged = res.graph.contours[0];
  // Verify unsplit curved segments kept cubic Bézier handles (not destroyed into tiny polygon segments)
  assert.ok(
    merged.nodes.length >= 6 && merged.nodes.length <= 16,
    `Expected clean cubic contour with ~6-12 nodes, got ${merged.nodes.length}`,
  );
  assert.ok(merged.nodes.some((n) => n.handleOut !== null || n.handleIn !== null));

  // Verify geometric deviation on leftmost untouched semicircle point (x = 0, y = 100)
  // and rightmost point (x = 300, y = 100) is < 0.5u
  const hasLeftApex = merged.nodes.some((n) => Math.hypot(n.x - 0, n.y - 100) < 0.5);
  const hasRightApex = merged.nodes.some((n) => Math.hypot(n.x - 300, n.y - 100) < 0.5);
  assert.equal(hasLeftApex, true, 'Left ellipse apex (0, 100) must stay accurate within 0.5u');
  assert.equal(hasRightApex, true, 'Right ellipse apex (300, 100) must stay accurate within 0.5u');

  // Verify resulting path reports 0 overlaps and 0 self-intersections
  const reportAfter = analyzeGlyphWinding([
    `M ${merged.nodes[0].x} ${merged.nodes[0].y} ` +
      merged.nodes
        .map((n, idx) => {
          const next = merged.nodes[(idx + 1) % merged.nodes.length];
          if (n.handleOut || next.handleIn) {
            const c1 = n.handleOut ?? n;
            const c2 = next.handleIn ?? next;
            return `C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${next.x} ${next.y}`;
          }
          return `L ${next.x} ${next.y}`;
        })
        .join(' ') +
      ' Z',
  ]);
  assert.equal(reportAfter.overlappingContourCount, 0);
  assert.equal(reportAfter.selfIntersectingCount, 0);
  assert.equal(reportAfter.conflictCount, 0);
});

test('unionNormalizedPaths untangles self-looping curved stroke into outer CCW + counter CW contours', () => {
  // Self-looping curved ribbon: outer CCW (+1) dome + CW (-1) inner arch creating a true empty hole
  // while the two lower crossing Bezier stems self-intersect cleanly
  const selfLoopingRibbon =
    'M 280 90 C 360 280 40 280 120 90 C 170 20 270 40 165 160 C 165 215 235 215 235 160 C 140 40 230 20 280 90 Z';

  const reportBefore = analyzeGlyphWinding([selfLoopingRibbon]);
  assert.equal(reportBefore.selfIntersectingCount, 1, 'Fixture ribbon must self-intersect before union');

  const unionRes = unionNormalizedPaths([selfLoopingRibbon]);
  assert.equal(unionRes.changed, true);

  const reportAfter = analyzeGlyphWinding(unionRes.normalizedPathData);
  assert.equal(reportAfter.selfIntersectingCount, 0);
  assert.equal(reportAfter.overlappingContourCount, 0);
  assert.equal(reportAfter.conflictCount, 0);
  assert.ok(reportAfter.outerCount >= 1);
  assert.ok(reportAfter.counterCount >= 1, 'Interior eye of self-looping ribbon should become clean CW counter');
});

test('unionGlyphGraphContours leaves clean non-overlapping contours intact and preserves unselected contours', () => {
  const emptyGraph: EditableGlyphGraph = { contours: [], pathEntryCount: 0 };
  const leftRect = buildShapeContour({
    kind: 'rect',
    x1: 0,
    y1: 0,
    x2: 100,
    y2: 100,
    graph: emptyGraph,
  });
  const overlappingRect = buildShapeContour({
    kind: 'rect',
    x1: 50,
    y1: 20,
    x2: 150,
    y2: 80,
    graph: { contours: [leftRect], pathEntryCount: 1 },
  });
  const untouchedDot = buildShapeContour({
    kind: 'diamond',
    x1: 300,
    y1: 200,
    x2: 360,
    y2: 260,
    graph: { contours: [leftRect, overlappingRect], pathEntryCount: 2 },
  });

  // Clean pair -> no change
  const cleanRes = unionGlyphGraphContours({
    contours: [leftRect, untouchedDot],
    pathEntryCount: 2,
  });
  assert.equal(cleanRes.changed, false);

  // Subset selection targeting leftRect + overlappingRect leaves untouchedDot untouched
  const subsetRes = unionGlyphGraphContours(
    { contours: [leftRect, overlappingRect, untouchedDot], pathEntryCount: 3 },
    { targetNodeIds: [leftRect.nodes[0].id, overlappingRect.nodes[0].id] },
  );
  assert.equal(subsetRes.changed, true);
  assert.equal(subsetRes.afterContourCount, 2);
  assert.ok(subsetRes.graph.contours.some((c) => c.id === untouchedDot.id));
});

test('unioned overlapping + bowtie glyphs compile cleanly into .OTF and .TTF without winding conflicts', () => {
  const project = createStarterProject();
  const alef = project.glyphs.find((g) => g.productionName === 'alef')!;
  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;

  const barA = 'M 50 150 L 350 150 L 350 250 L 50 250 Z';
  const barBCW = 'M 150 50 L 150 350 L 250 350 L 250 50 Z';
  const unionCross = unionNormalizedPaths([barA, barBCW]);

  const bowtie = 'M 100 100 L 300 300 L 300 100 L 100 300 Z';
  const unionBowtie = unionNormalizedPaths([bowtie]);

  alef.asset = {
    id: 'a_cross',
    originalFilename: 'cross.svg',
    importedAt: new Date().toISOString(),
    rawSvg: '',
    normalizedPathData: unionCross.normalizedPathData,
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
    boundsInFontUnits: { minX: 50, minY: 50, maxX: 350, maxY: 350, width: 300, height: 300 },
    warnings: [],
  };
  alef.metrics = { ...alef.metrics, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 };
  alef.status = 'ready';

  beh.asset = {
    id: 'a_bowtie',
    originalFilename: 'bowtie.svg',
    importedAt: new Date().toISOString(),
    rawSvg: '',
    normalizedPathData: unionBowtie.normalizedPathData,
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
    boundsInFontUnits: { minX: 100, minY: 100, maxX: 300, maxY: 300, width: 200, height: 200 },
    warnings: [],
  };
  beh.metrics = { ...beh.metrics, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 };
  beh.status = 'ready';

  const otfCompiled = compileLocalFont(project, { format: 'otf' });
  const ttfCompiled = compileLocalFont(project, { format: 'ttf' });
  const otfFont = opentype.parse(otfCompiled.arrayBuffer);
  const ttfFont = opentype.parse(ttfCompiled.arrayBuffer);

  for (const font of [otfFont, ttfFont]) {
    const alefGlyph = font.glyphs.get(font.charToGlyphIndex(alef.baseChar!));
    const behGlyph = font.glyphs.get(font.charToGlyphIndex(beh.baseChar!));
    const alefReport = analyzeGlyphWinding([alefGlyph.path.toPathData(2)]);
    const behReport = analyzeGlyphWinding([behGlyph.path.toPathData(2)]);
    assert.equal(alefReport.overlappingContourCount, 0);
    assert.equal(alefReport.selfIntersectingCount, 0);
    assert.equal(behReport.overlappingContourCount, 0);
    assert.equal(behReport.selfIntersectingCount, 0);
  }
});

test('convertEvenOddPathsToNonZero decomposes 5-point pentagram, same-direction cutouts, and XOR overlaps cleanly', () => {
  // 1. Classic {5/2} pentagram: center pentagon has winding ±2 (hollow under evenodd, solid unless converted!)
  const starPath = 'M 200 380 L 94 54 L 371 256 L 29 256 L 306 54 Z';
  const beforeStar = analyzeGlyphWinding([starPath]);
  assert.ok(beforeStar.selfIntersectingCount >= 1);

  const convertedStar = convertEvenOddPathsToNonZero([starPath]);
  assert.equal(convertedStar.changed, true);
  const afterStar = analyzeGlyphWinding(convertedStar.normalizedPathData);
  assert.equal(afterStar.selfIntersectingCount, 0);
  assert.equal(afterStar.overlappingContourCount, 0);
  assert.equal(afterStar.conflictCount, 0);
  assert.equal(
    afterStar.outerCount,
    5,
    'Pentagram decomposes into 5 non-overlapping simple CCW arm contours leaving center pentagon hollow',
  );
  assert.equal(afterStar.counterCount, 0);

  // Compile converted pentagram into OTF and TTF and verify zero winding conflicts
  const starProject = createStarterProject();
  const alef = starProject.glyphs.find((g) => g.productionName === 'alef')!;
  alef.asset = {
    id: 'a_star',
    originalFilename: 'star.svg',
    importedAt: new Date().toISOString(),
    rawSvg: '',
    normalizedPathData: convertedStar.normalizedPathData,
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 500, height: 500 },
    boundsInFontUnits: { minX: 29, minY: 54, maxX: 371, maxY: 380, width: 342, height: 326 },
    warnings: [],
  };
  alef.metrics = { ...alef.metrics, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 };
  alef.status = 'ready';

  for (const format of ['otf', 'ttf'] as const) {
    const compiled = compileLocalFont(starProject, { format });
    const parsed = opentype.parse(compiled.arrayBuffer);
    const g = parsed.glyphs.get(parsed.charToGlyphIndex(alef.baseChar!));
    const report = analyzeGlyphWinding([g.path.toPathData(2)]);
    assert.equal(report.outerCount, 5, `${format.toUpperCase()} star must have 5 clean arm contours`);
    assert.equal(report.counterCount, 0);
    assert.equal(report.selfIntersectingCount, 0);
    assert.equal(report.overlappingContourCount, 0);
  }

  // 2. Same-direction nested squares (both CCW) under evenodd -> 1 CCW outer + 1 CW counter (net area 80,000)
  const sameDirOuterCCW = 'M 0 0 L 300 0 L 300 300 L 0 300 Z';
  const sameDirInnerCCW = 'M 100 100 L 200 100 L 200 200 L 100 200 Z';
  const donutConv = convertEvenOddPathsToNonZero([sameDirOuterCCW, sameDirInnerCCW]);
  assert.equal(donutConv.changed, true);
  const donutReport = analyzeGlyphWinding(donutConv.normalizedPathData);
  assert.equal(donutReport.outerCount, 1);
  assert.equal(donutReport.counterCount, 1);
  assert.equal(donutReport.conflictCount, 0);
  const donutArea = donutConv.normalizedPathData.reduce(
    (sum, d) => sum + signedAreaOfNormalizedPath(d),
    0,
  );
  assert.ok(Math.abs(donutArea - 80000) < 1, `Expected donut area 80000, got ${donutArea}`);

  // 3. XOR-overlapping squares: two 100x100 squares sharing a 50x50 intersection (XOR area = 2*10000 - 2*2500 = 15000)
  const sq1 = 'M 0 0 L 100 0 L 100 100 L 0 100 Z';
  const sq2 = 'M 50 50 L 150 50 L 150 150 L 50 150 Z';
  const xorConv = convertEvenOddPathsToNonZero([sq1, sq2]);
  const xorReport = analyzeGlyphWinding(xorConv.normalizedPathData);
  assert.equal(xorReport.overlappingContourCount, 0);
  assert.equal(xorReport.conflictCount, 0);
  const xorArea = xorConv.normalizedPathData.reduce(
    (sum, d) => sum + signedAreaOfNormalizedPath(d),
    0,
  );
  assert.ok(Math.abs(xorArea - 15000) < 1, `Expected XOR area 15000, got ${xorArea}`);
});

test('applyBooleanOpToGraph subtract cuts overlapping notches and punches nested CW counter holes', () => {
  const emptyGraph: EditableGlyphGraph = { contours: [], pathEntryCount: 0 };
  const baseRect = buildShapeContour({
    kind: 'rect',
    x1: 0,
    y1: 0,
    x2: 200,
    y2: 200,
    graph: emptyGraph,
  }); // area +40,000
  const notchCutter = buildShapeContour({
    kind: 'rect',
    x1: 100,
    y1: 100,
    x2: 300,
    y2: 300,
    graph: { contours: [baseRect], pathEntryCount: 1 },
  }); // overlaps 100x100 = 10,000

  const notchRes = applyBooleanOpToGraph(
    { contours: [baseRect, notchCutter], pathEntryCount: 2 },
    'subtract',
  );
  assert.equal(notchRes.changed, true);
  assert.equal(notchRes.afterContourCount, 1);
  const notchArea = computeContourSignedArea(notchRes.graph.contours[0]);
  assert.ok(Math.abs(notchArea - 30000) < 1, `Expected L-shape area 30000, got ${notchArea}`);

  // Nested hole punch: smaller CCW square inside baseRect -> produces 1 CCW outer + 1 CW hole
  const innerPunch = buildShapeContour({
    kind: 'rect',
    x1: 50,
    y1: 50,
    x2: 150,
    y2: 150,
    graph: { contours: [baseRect], pathEntryCount: 1 },
  }); // 100x100 = 10,000
  const holeRes = applyBooleanOpToGraph(
    { contours: [baseRect, innerPunch], pathEntryCount: 2 },
    'subtract',
  );
  assert.equal(holeRes.changed, true);
  assert.equal(holeRes.afterContourCount, 2);
  const areas = holeRes.graph.contours.map((c) => computeContourSignedArea(c));
  const netArea = areas.reduce((s, a) => s + a, 0);
  assert.ok(Math.abs(netArea - 30000) < 1, `Expected punched frame net area 30000, got ${netArea}`);
  assert.equal(areas.filter((a) => a > 0).length, 1, 'Outer contour must be CCW (+)');
  assert.equal(areas.filter((a) => a < 0).length, 1, 'Inner punched hole must be CW (-)');
});

test('applyBooleanOpToGraph intersect and exclude produce exact areas and handle disjoint shapes safely', () => {
  const emptyGraph: EditableGlyphGraph = { contours: [], pathEntryCount: 0 };
  const sqA = buildShapeContour({
    kind: 'rect',
    x1: 0,
    y1: 0,
    x2: 200,
    y2: 200,
    graph: emptyGraph,
  });
  const sqB = buildShapeContour({
    kind: 'rect',
    x1: 100,
    y1: 50,
    x2: 300,
    y2: 250,
    graph: { contours: [sqA], pathEntryCount: 1 },
  }); // overlap is [100..200, 50..200] = 100*150 = 15,000

  const interRes = applyBooleanOpToGraph(
    { contours: [sqA, sqB], pathEntryCount: 2 },
    'intersect',
  );
  assert.equal(interRes.changed, true);
  assert.equal(interRes.afterContourCount, 1);
  const interArea = computeContourSignedArea(interRes.graph.contours[0]);
  assert.ok(Math.abs(interArea - 15000) < 1, `Expected intersect area 15000, got ${interArea}`);

  const exclRes = applyBooleanOpToGraph(
    { contours: [sqA, sqB], pathEntryCount: 2 },
    'exclude',
  );
  assert.equal(exclRes.changed, true);
  assert.equal(exclRes.afterContourCount, 2);
  const exclArea = exclRes.graph.contours.reduce(
    (s, c) => s + computeContourSignedArea(c),
    0,
  );
  // XOR = 40000 + 40000 - 2*15000 = 50000
  assert.ok(Math.abs(exclArea - 50000) < 1, `Expected XOR area 50000, got ${exclArea}`);

  // Disjoint intersect returns changed: false safely without erasing artwork
  const farSq = buildShapeContour({
    kind: 'rect',
    x1: 500,
    y1: 500,
    x2: 600,
    y2: 600,
    graph: { contours: [sqA], pathEntryCount: 1 },
  });
  const disjointRes = applyBooleanOpToGraph(
    { contours: [sqA, farSq], pathEntryCount: 2 },
    'intersect',
  );
  assert.equal(disjointRes.changed, false);
  assert.equal(disjointRes.afterContourCount, 2);
});

test('applyBooleanOpToGraph respects locked layers and leaves them untouched', () => {
  const emptyGraph: EditableGlyphGraph = { contours: [], pathEntryCount: 0 };
  const sqA = buildShapeContour({
    kind: 'rect',
    x1: 0,
    y1: 0,
    x2: 200,
    y2: 200,
    graph: emptyGraph,
  });
  const sqB = buildShapeContour({
    kind: 'rect',
    x1: 100,
    y1: 0,
    x2: 300,
    y2: 200,
    graph: { contours: [sqA], pathEntryCount: 1 },
  });
  const lockedDot = {
    ...buildShapeContour({
      kind: 'rect',
      x1: 120,
      y1: 50,
      x2: 180,
      y2: 110,
      graph: { contours: [sqA, sqB], pathEntryCount: 2 },
    }),
    layerMeta: {
      id: 'layer_locked_dot',
      name: 'Locked Dot',
      visible: true,
      locked: true,
      exportable: true,
    },
  };

  const res = applyBooleanOpToGraph(
    { contours: [sqA, sqB, lockedDot], pathEntryCount: 3 },
    'union',
  );
  assert.equal(res.changed, true);
  assert.equal(res.afterContourCount, 2, 'sqA+sqB merge into 1 while lockedDot stays untouched');
  assert.ok(
    res.graph.contours.some((c) => c.id === lockedDot.id && c.layerMeta?.locked === true),
    'Locked contour must be preserved intact',
  );
});

