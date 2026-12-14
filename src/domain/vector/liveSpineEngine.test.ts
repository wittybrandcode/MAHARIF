import test from 'node:test';
import assert from 'node:assert/strict';
import type * as opentypeNamespace from 'opentype.js';
import { parseSubpaths } from '../pathGeometry';
import { rasterizeOpenTypeCommands } from '../rasterOverlapProof';
import {
  SPINE_WIDTH_PROFILE_PRESETS,
  applyPresetToLiveSpine,
  buildLiveSpineCenterlinePath,
  buildLiveSpineContours,
  buildLiveSpineFastPreviewPath,
  computeSpineWidthHandles,
  createLiveSpineFromDraftPoints,
  evaluateMonotoneCubic1D,
  evaluateSampledSpineAtU,
  evaluateSpineProfileAt,
  expandLiveSpineToRings,
  flipLiveSpineWidthProfile,
  projectPointOntoSpine,
  sampleLiveSpine,
  scaleLiveSpineWidth,
} from './liveSpineEngine';
import { computeContourSignedArea } from './vectorShapesAndPen';

function contourPathsToOpenTypeCommands(paths: string[]): opentypeNamespace.PathCommand[] {
  const cmds: opentypeNamespace.PathCommand[] = [];
  for (const d of paths) {
    for (const sp of parseSubpaths(d)) {
      cmds.push({ type: 'M', x: sp.startX, y: sp.startY });
      for (const seg of sp.segments) {
        if (seg.type === 'L') {
          cmds.push({ type: 'L', x: seg.x, y: seg.y });
        } else if (seg.type === 'Q') {
          cmds.push({ type: 'Q', x1: seg.cx, y1: seg.cy, x: seg.x, y: seg.y });
        } else {
          cmds.push({
            type: 'C',
            x1: seg.x1,
            y1: seg.y1,
            x2: seg.x2,
            y2: seg.y2,
            x: seg.x,
            y: seg.y,
          });
        }
      }
      if (sp.closed) cmds.push({ type: 'Z' });
    }
  }
  return cmds;
}

function editableContoursToSvgPaths(contours: ReturnType<typeof buildLiveSpineContours>): string[] {
  return contours.map((c) => {
    const parts: string[] = [`M ${c.nodes[0].x} ${c.nodes[0].y}`];
    for (let i = 0; i < c.nodes.length; i += 1) {
      const a = c.nodes[i];
      const b = c.nodes[(i + 1) % c.nodes.length];
      if (!a.handleOut && !b.handleIn) {
        if (i < c.nodes.length - 1) parts.push(`L ${b.x} ${b.y}`);
      } else {
        const p1 = a.handleOut ?? { x: a.x, y: a.y };
        const p2 = b.handleIn ?? { x: b.x, y: b.y };
        parts.push(`C ${p1.x} ${p1.y} ${p2.x} ${p2.y} ${b.x} ${b.y}`);
      }
    }
    parts.push('Z');
    return parts.join(' ');
  });
}

test('Fritsch-Carlson monotone cubic interpolation never overshoots or produces negative widths', () => {
  const xs = [0, 0.25, 0.5, 0.75, 1];
  const ys = [40, 40, 4, 4, 80];
  for (let i = 0; i <= 100; i += 1) {
    const x = i / 100;
    const v = evaluateMonotoneCubic1D(xs, ys, x);
    assert.ok(v >= 4 - 1e-6 && v <= 80 + 1e-6, `Expected no overshoot at x=${x}, got ${v}`);
    if (x <= 0.25) assert.ok(Math.abs(v - 40) < 1e-4, `Flat segment should stay flat at x=${x}`);
    if (x >= 0.5 && x <= 0.75) assert.ok(Math.abs(v - 4) < 1e-4, `Valley flat segment should stay flat at x=${x}`);
  }
});

test('arc-length sampling and point projection accurately locate visual midpoint u=0.5', () => {
  const spine = createLiveSpineFromDraftPoints([
    { x: 0, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
    { x: 100, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
    { x: 400, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
  ]);

  const samples = sampleLiveSpine(spine);
  const mid = evaluateSampledSpineAtU(samples, 0.5, false);
  // Total length = 400 -> visual midpoint is at x=200 (not node 1 at x=100!)
  assert.ok(Math.abs(mid.point.x - 200) < 2, `Expected x≈200 at u=0.5, got ${mid.point.x}`);
  assert.ok(Math.abs(mid.point.y - 200) < 1);

  const proj = projectPointOntoSpine(spine, { x: 200, y: 235 }, samples);
  assert.ok(proj);
  assert.ok(Math.abs(proj.u - 0.5) < 0.02, `Expected projected u≈0.5, got ${proj.u}`);
  assert.ok(Math.abs(proj.distance - 35) < 1);
});

test('asymmetric variable width stops produce exact left and right extents in perpendicular mode', () => {
  const spine = createLiveSpineFromDraftPoints(
    [
      { x: 100, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
      { x: 500, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
    {
      mode: 'perpendicular',
      startCap: 'flat',
      endCap: 'flat',
      baseWidth: 40,
    },
  );
  spine.widthStops = [
    { id: 's0', position: 0, widthLeft: 10, widthRight: 10 },
    { id: 's1', position: 0.5, widthLeft: 80, widthRight: 20 },
    { id: 's2', position: 1, widthLeft: 12, widthRight: 12 },
  ];

  // Moving +X, left normal is +Y, right normal is -Y
  const handles = computeSpineWidthHandles(spine);
  assert.equal(handles.length, 3);
  assert.ok(Math.abs(handles[1].leftPoint.y - 280) < 1.5, `Expected left handle at y=280, got ${handles[1].leftPoint.y}`);
  assert.ok(Math.abs(handles[1].rightPoint.y - 180) < 1.5, `Expected right handle at y=180, got ${handles[1].rightPoint.y}`);

  const contours = buildLiveSpineContours(spine, 0);
  assert.equal(contours.length, 1);
  assert.ok(computeContourSignedArea(contours[0]) > 0, 'Outer contour must be CCW (positive area)');

  const raster = rasterizeOpenTypeCommands(
    contourPathsToOpenTypeCommands(editableContoursToSvgPaths(contours)),
    { width: 200, height: 200 },
  );
  // At x=300 (u=0.5), y=260 (+60 left) is inside (since widthLeft=80), while y=160 (-40 right) is outside (since widthRight=20)
  assert.ok(raster.opacityAtFontPoint(300, 260) > 200, 'Left bulge at y=260 should be solid');
  assert.equal(raster.opacityAtFontPoint(300, 160), 0, 'Right side at y=160 should be outside');
  assert.ok(raster.opacityAtFontPoint(300, 190) > 200, 'Right side at y=190 should be solid');
});

test('calligraphic mode smoothly interpolates angleDeg across shortest arc mod 180 and builds clean contours', () => {
  const spine = createLiveSpineFromDraftPoints(
    [
      { x: 100, y: 120, handleIn: null, handleOut: { x: 200, y: 240 }, nodeType: 'smooth' },
      { x: 460, y: 180, handleIn: { x: 340, y: 60 }, handleOut: null, nodeType: 'smooth' },
    ],
    {
      mode: 'calligraphic',
      startCap: 'chisel',
      endCap: 'taper',
      baseWidth: 80,
      baseAngleDeg: 170,
      baseContrast: 0.18,
    },
  );
  // 170° -> 10° should traverse 170 -> 180(0) -> 10 (shortest arc of +20°), NOT backwards through 90°!
  spine.widthStops = [
    { id: 'a0', position: 0, widthLeft: 40, widthRight: 40, angleDeg: 170, contrast: 0.18 },
    { id: 'a1', position: 1, widthLeft: 20, widthRight: 20, angleDeg: 10, contrast: 0.18 },
  ];

  const midProfile = evaluateSpineProfileAt(spine, 0.5);
  const distFromZero = Math.min(midProfile.angleDeg, 180 - midProfile.angleDeg);
  assert.ok(distFromZero < 5, `Expected shortest-arc midpoint near 0°/180°, got ${midProfile.angleDeg}°`);

  const contours = buildLiveSpineContours(spine, 0);
  assert.ok(contours.length >= 1);
  assert.equal(contours[0].layerMeta?.sourceSpineId, spine.id);
  assert.ok(computeContourSignedArea(contours[0]) > 0, 'Calligraphic outer contour must be CCW');
});

test('tight hairpin bend resolves self-intersection cleanly with zero raster cutout voids', () => {
  const hairpin = createLiveSpineFromDraftPoints(
    [
      { x: 100, y: 100, handleIn: null, handleOut: null, nodeType: 'corner' },
      { x: 320, y: 100, handleIn: null, handleOut: null, nodeType: 'corner' },
      { x: 160, y: 155, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
    {
      mode: 'perpendicular',
      baseWidth: 96,
      startCap: 'round',
      endCap: 'round',
    },
  );

  const contours = buildLiveSpineContours(hairpin, 0);
  assert.ok(contours.length >= 1);

  const raster = rasterizeOpenTypeCommands(
    contourPathsToOpenTypeCommands(editableContoursToSvgPaths(contours)),
    { width: 220, height: 220 },
  );
  // Check the corner interior around (275, 118) where inner edges would overlap if not unioned
  const stats = raster.sampleBoxOpacityStats({ minX: 255, minY: 98, maxX: 295, maxY: 125 });
  assert.ok(
    stats.minOpacity >= 200,
    `Hairpin corner interior must remain solid with zero cutout voids (minOpacity=${stats.minOpacity})`,
  );
});

test('closed spine generates CCW outer contour and CW inner counter contour', () => {
  const closedRing = createLiveSpineFromDraftPoints(
    [
      { x: 250, y: 400, handleIn: { x: 150, y: 400 }, handleOut: { x: 350, y: 400 }, nodeType: 'smooth' },
      { x: 400, y: 250, handleIn: { x: 400, y: 350 }, handleOut: { x: 400, y: 150 }, nodeType: 'smooth' },
      { x: 250, y: 100, handleIn: { x: 350, y: 100 }, handleOut: { x: 150, y: 100 }, nodeType: 'smooth' },
      { x: 100, y: 250, handleIn: { x: 100, y: 150 }, handleOut: { x: 100, y: 350 }, nodeType: 'smooth' },
    ],
    {
      closed: true,
      mode: 'perpendicular',
      baseWidth: 64,
    },
  );

  const contours = buildLiveSpineContours(closedRing, 0);
  assert.equal(contours.length, 2, 'Closed ring spine should produce outer + inner hole contours');
  const outerArea = computeContourSignedArea(contours[0]);
  const innerArea = computeContourSignedArea(contours[1]);
  assert.ok(outerArea > 0, `Outer ring must be CCW (area=${outerArea})`);
  assert.ok(innerArea < 0, `Inner counter must be CW (area=${innerArea})`);

  const raster = rasterizeOpenTypeCommands(
    contourPathsToOpenTypeCommands(editableContoursToSvgPaths(contours)),
    { width: 200, height: 200 },
  );
  assert.equal(raster.opacityAtFontPoint(250, 250), 0, 'Center counter hole must be hollow');
  assert.ok(raster.opacityAtFontPoint(400, 250) > 200, 'Ring stroke body must be solid');
});

test('all built-in presets, caps, flip, scale, and fast preview helpers produce valid geometry', () => {
  const base = createLiveSpineFromDraftPoints([
    { x: 80, y: 100, handleIn: null, handleOut: { x: 180, y: 260 }, nodeType: 'smooth' },
    { x: 440, y: 120, handleIn: { x: 320, y: 260 }, handleOut: null, nodeType: 'smooth' },
  ]);

  assert.ok(buildLiveSpineCenterlinePath(base).startsWith('M '));

  for (const preset of SPINE_WIDTH_PROFILE_PRESETS) {
    const applied = applyPresetToLiveSpine(base, preset.id);
    const fastPath = buildLiveSpineFastPreviewPath(applied);
    assert.ok(fastPath.startsWith('M ') && fastPath.endsWith('Z'), `Fast preview failed for ${preset.id}`);
    const rings = expandLiveSpineToRings(applied);
    assert.equal(rings.length, 1);
    assert.ok(rings[0].length >= 6);
  }

  const tapered = applyPresetToLiveSpine(base, 'tapered_tail');
  const flipped = flipLiveSpineWidthProfile(tapered);
  assert.equal(flipped.startCap, 'taper');
  assert.equal(flipped.endCap, 'round');
  assert.ok(flipped.widthStops[0].widthLeft < flipped.widthStops[flipped.widthStops.length - 1].widthLeft);

  const bold = scaleLiveSpineWidth(tapered, 1.5);
  assert.ok(Math.abs(bold.baseWidth - tapered.baseWidth * 1.5) < 0.5);
});

test('non-destructive spline editing: insertNodeOnLiveSpine, toggleLiveSpineNodeType, deleteNodeFromLiveSpine, and updateLiveSpineGeometryFromDraftPoints preserve width stops', async () => {
  const {
    insertNodeOnLiveSpine,
    toggleLiveSpineNodeType,
    deleteNodeFromLiveSpine,
    updateLiveSpineGeometryFromDraftPoints,
  } = await import('./liveSpineEngine');

  const spine = createLiveSpineFromDraftPoints(
    [
      { x: 100, y: 100, handleIn: null, handleOut: { x: 200, y: 260 }, nodeType: 'smooth' },
      { x: 500, y: 100, handleIn: { x: 400, y: 260 }, handleOut: null, nodeType: 'smooth' },
    ],
    {
      baseWidth: 80,
      presetId: 'tapered_tail',
    },
  );
  const origStopCount = spine.widthStops.length;

  // 1. Insert a node near the apex of the cubic curve -> de Casteljau keeps curve smooth & preserves stops
  const inserted = insertNodeOnLiveSpine(spine, { x: 300, y: 220 }, 40);
  assert.ok(inserted);
  assert.equal(inserted.spine.nodes.length, 3);
  assert.equal(inserted.spine.nodes[1].id, inserted.insertedNodeId);
  assert.equal(inserted.spine.nodes[1].nodeType, 'smooth');
  assert.ok(inserted.spine.nodes[1].handleIn && inserted.spine.nodes[1].handleOut);
  assert.equal(inserted.spine.widthStops.length, origStopCount);

  // Far click outside maxDistance returns null
  assert.equal(insertNodeOnLiveSpine(spine, { x: 300, y: 600 }, 25), null);

  // 2. Toggle middle node smooth -> corner -> smooth
  const cornered = toggleLiveSpineNodeType(inserted.spine, inserted.insertedNodeId);
  assert.equal(cornered.nodes[1].nodeType, 'corner');
  assert.equal(cornered.nodes[1].handleIn, null);
  assert.equal(cornered.nodes[1].handleOut, null);

  const reSmoothed = toggleLiveSpineNodeType(cornered, inserted.insertedNodeId);
  assert.equal(reSmoothed.nodes[1].nodeType, 'smooth');
  assert.ok(reSmoothed.nodes[1].handleIn && reSmoothed.nodes[1].handleOut);

  // 3. Delete middle node returns to 2 nodes; attempting to delete below 2 nodes returns null
  const deleted = deleteNodeFromLiveSpine(reSmoothed, inserted.insertedNodeId);
  assert.ok(deleted);
  assert.equal(deleted.nodes.length, 2);
  assert.equal(deleteNodeFromLiveSpine(deleted, deleted.nodes[0].id), null);

  // 4. Extend/continue open spine preserves ID, mode, caps, and widthStops
  const extended = updateLiveSpineGeometryFromDraftPoints(
    spine,
    [
      ...spine.nodes.map((n) => ({
        x: n.x,
        y: n.y,
        handleIn: n.handleIn,
        handleOut: n.handleOut,
        nodeType: (n.nodeType === 'corner' ? 'corner' : 'smooth') as 'corner' | 'smooth',
      })),
      { x: 680, y: 180, handleIn: null, handleOut: null, nodeType: 'corner' as const },
    ],
    false,
  );
  assert.ok(extended);
  assert.equal(extended.id, spine.id);
  assert.equal(extended.nodes.length, 3);
  assert.equal(extended.widthStops.length, origStopCount);
  assert.equal(extended.closed, false);
});

test('thick 338u cubic hairpin bend fits smooth cubic Béziers without polygonal facets or inner voids', () => {
  // Exact geometry matching a thick Arabic hairpin hook with round caps
  const spine = createLiveSpineFromDraftPoints(
    [
      {
        x: -270,
        y: 435,
        handleIn: { x: -205, y: 65 },
        handleOut: { x: -335, y: 805 },
        nodeType: 'smooth',
      },
      {
        x: 195,
        y: 320,
        handleIn: { x: -135, y: 345 },
        handleOut: { x: 525, y: 295 },
        nodeType: 'smooth',
      },
    ],
    {
      mode: 'perpendicular',
      baseWidth: 338,
      startCap: 'round',
      endCap: 'round',
      fitTolerance: 1.5, // Even legacy saved spines with fitTolerance=1.5 must stay silky smooth
    },
  );
  spine.widthStops = [
    { id: 'ws0', position: 0, widthLeft: 169, widthRight: 169 },
    { id: 'ws1', position: 1, widthLeft: 169, widthRight: 169 },
  ];

  const contours = buildLiveSpineContours(spine, 0);
  assert.equal(contours.length, 1, 'Expected single clean unioned outer contour');
  const outer = contours[0];

  // Compact cubic Bézier representation (not raw 100-node polygon)
  assert.ok(
    outer.nodes.length >= 6 && outer.nodes.length <= 28,
    `Expected compact cubic contour (6..28 nodes), got ${outer.nodes.length}`,
  );

  let curvedSegCount = 0;
  let longStraightSegCount = 0;
  for (let i = 0; i < outer.nodes.length; i += 1) {
    const a = outer.nodes[i];
    const b = outer.nodes[(i + 1) % outer.nodes.length];
    const isCurved = Boolean(a.handleOut || b.handleIn);
    if (isCurved) {
      curvedSegCount += 1;
    } else {
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      if (segLen > 35) longStraightSegCount += 1;
    }
  }
  assert.ok(
    curvedSegCount >= outer.nodes.length * 0.85,
    `Expected >=85% smooth cubic segments, got ${curvedSegCount}/${outer.nodes.length}`,
  );
  assert.equal(
    longStraightSegCount,
    0,
    `Expected zero long straight polygonal facets (>35u), found ${longStraightSegCount}`,
  );

  // Confirm self-intersection inner hairpin overlap is cleanly unioned (no cutout voids)
  const raster = rasterizeOpenTypeCommands(
    contourPathsToOpenTypeCommands(editableContoursToSvgPaths(contours)),
    { width: 240, height: 240 },
  );
  const stats = raster.sampleBoxOpacityStats({ minX: -320, minY: 420, maxX: -180, maxY: 560 });
  assert.ok(
    stats.minOpacity >= 200,
    `Thick hairpin interior must be solid without cutout voids (minOpacity=${stats.minOpacity})`,
  );

  // Fast preview during interactive dragging must also be finely tessellated around the thick curve/caps
  const fastRings = expandLiveSpineToRings(spine, { fastPreview: true });
  assert.equal(fastRings.length, 1);
  assert.ok(
    fastRings[0].length >= 50,
    `Expected smooth fastPreview ring (>=50 pts for thick 338u hairpin), got ${fastRings[0].length}`,
  );
});

test('thick 300u round cap fits true circular cubic Béziers within 1u radial accuracy', () => {
  const spine = createLiveSpineFromDraftPoints(
    [
      { x: 100, y: 300, handleIn: null, handleOut: null, nodeType: 'corner' },
      { x: 500, y: 300, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
    {
      mode: 'perpendicular',
      baseWidth: 300,
      startCap: 'round',
      endCap: 'round',
    },
  );

  const contours = buildLiveSpineContours(spine, 0);
  assert.equal(contours.length, 1);
  const c = contours[0];

  // Sample all segments and measure radial error on the left semicircle cap (x < 95, center = (100, 300), r = 150)
  let capSamples = 0;
  let maxRadialErr = 0;
  for (let i = 0; i < c.nodes.length; i += 1) {
    const a = c.nodes[i];
    const b = c.nodes[(i + 1) % c.nodes.length];
    const p0 = { x: a.x, y: a.y };
    const p1 = a.handleOut ?? p0;
    const p3 = { x: b.x, y: b.y };
    const p2 = b.handleIn ?? p3;
    for (let k = 0; k <= 24; k += 1) {
      const t = k / 24;
      const mt = 1 - t;
      const x =
        mt * mt * mt * p0.x +
        3 * mt * mt * t * p1.x +
        3 * mt * t * t * p2.x +
        t * t * t * p3.x;
      const y =
        mt * mt * mt * p0.y +
        3 * mt * mt * t * p1.y +
        3 * mt * t * t * p2.y +
        t * t * t * p3.y;
      if (x < 95) {
        capSamples += 1;
        const radialErr = Math.abs(Math.hypot(x - 100, y - 300) - 150);
        if (radialErr > maxRadialErr) maxRadialErr = radialErr;
      }
    }
  }
  assert.ok(capSamples >= 20, `Expected cap samples, got ${capSamples}`);
  assert.ok(
    maxRadialErr <= 1.0,
    `Expected round cap cubic fit within <=1.0u of analytical circle r=150u, got ${maxRadialErr.toFixed(3)}u`,
  );
});

test('extreme near-cusp cubic bend never produces large flat outer-rail chords', () => {
  const spine = createLiveSpineFromDraftPoints(
    [
      { x: 100, y: 100, handleIn: null, handleOut: { x: 100, y: 520 }, nodeType: 'smooth' },
      { x: 130, y: 100, handleIn: { x: 130, y: 520 }, handleOut: null, nodeType: 'smooth' },
    ],
    {
      mode: 'perpendicular',
      baseWidth: 260,
      startCap: 'round',
      endCap: 'round',
    },
  );

  const rings = expandLiveSpineToRings(spine, { fastPreview: false });
  assert.equal(rings.length, 1);
  const ring = rings[0];

  // Check outer top rim (y > 410): consecutive vertices must stay finely spaced (< 24u)
  let maxOuterStep = 0;
  let outerEdgeCount = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if (a.y > 410 && b.y > 410) {
      outerEdgeCount += 1;
      const step = Math.hypot(b.x - a.x, b.y - a.y);
      if (step > maxOuterStep) maxOuterStep = step;
    }
  }
  assert.ok(outerEdgeCount >= 12, `Expected finely sampled outer rim, got ${outerEdgeCount} edges`);
  assert.ok(
    maxOuterStep <= 24,
    `Expected outer near-cusp chords <= 24u, got ${maxOuterStep.toFixed(2)}u`,
  );
});


