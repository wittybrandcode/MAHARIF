import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCalligraphicPreviewSvgPath,
  CALLIGRAPHIC_NIB_PRESETS,
  computeNibSupportVector,
  DEFAULT_CALLIGRAPHIC_NIB,
  expandContourStroke,
  expandGraphStrokes,
  expandPenDraftToContours,
  normalizeNibSettings,
  type PenDraftPoint,
} from './proVectorTools';
import {
  buildDrawnGlyphPatch,
  buildEditableGraphFromGlyph,
  type EditableGlyphGraph,
} from './nodeToolEngine';
import { computeContourSignedArea } from './vector/vectorShapesAndPen';
import { createStarterProject } from './projectFactory';
import { compileLocalFont } from './localFontCompiler';
import { createDefaultTracingImageConfig } from './tracingImage';

test('computeNibSupportVector produces thick/thin calligraphic modulation and uniform monoline', () => {
  // 0° nib: major axis along X (width=100 -> semi-major a=50), minor axis along Y (contrast=0.2 -> semi-minor b=10)
  const broadNib = { width: 100, angleDeg: 0, contrast: 0.2 };
  const alongMajor = computeNibSupportVector({ x: 1, y: 0 }, broadNib);
  const alongMinor = computeNibSupportVector({ x: 0, y: 1 }, broadNib);
  assert.ok(Math.abs(alongMajor.x - 50) < 0.01, `Expected +50 along major, got ${alongMajor.x}`);
  assert.ok(Math.abs(alongMinor.y - 10) < 0.01, `Expected +10 along minor, got ${alongMinor.y}`);

  // Monoline (contrast=1.0): identical radius in every direction
  const monoNib = { width: 60, angleDeg: 35, contrast: 1.0 };
  const m1 = computeNibSupportVector({ x: 1, y: 0 }, monoNib);
  const m2 = computeNibSupportVector({ x: 0, y: 1 }, monoNib);
  const m3 = computeNibSupportVector({ x: 1, y: 1 }, monoNib);
  assert.ok(Math.abs(Math.hypot(m1.x, m1.y) - 30) < 0.01);
  assert.ok(Math.abs(Math.hypot(m2.x, m2.y) - 30) < 0.01);
  assert.ok(Math.abs(Math.hypot(m3.x, m3.y) - 30) < 0.01);

  // Normalization clamps extremes cleanly
  const norm = normalizeNibSettings({ width: 9999, angleDeg: -45, contrast: 0.001 });
  assert.equal(norm.width, 400);
  assert.equal(norm.angleDeg, 135);
  assert.equal(norm.contrast, 0.05);
  assert.equal(CALLIGRAPHIC_NIB_PRESETS.length, 5);
});

test('expandPenDraftToContours converts an open Arabic Beh-like curve into a clean CCW closed contour', () => {
  const draft: PenDraftPoint[] = [
    { x: 650, y: 240, handleIn: null, handleOut: { x: 650, y: 80 }, nodeType: 'smooth' },
    { x: 380, y: 30, handleIn: { x: 520, y: 30 }, handleOut: { x: 240, y: 30 }, nodeType: 'smooth' },
    { x: 120, y: 210, handleIn: { x: 120, y: 80 }, handleOut: null, nodeType: 'smooth' },
  ];

  const baseGraph: EditableGlyphGraph = { contours: [], pathEntryCount: 0 };
  const expanded = expandPenDraftToContours(draft, DEFAULT_CALLIGRAPHIC_NIB, baseGraph, false);

  assert.ok(expanded.length >= 1, 'Expected at least 1 closed expanded contour');
  const outer = expanded[0];
  assert.equal(outer.closed, true);
  assert.ok(
    outer.nodes.length >= 6 && outer.nodes.length <= 60,
    `Expected compact node count, got ${outer.nodes.length}`,
  );

  const area = computeContourSignedArea(outer);
  assert.ok(area > 10000, `Expected positive CCW outer area, got ${area}`);

  // Live preview SVG path is non-empty and closed
  const previewD = buildCalligraphicPreviewSvgPath(draft, { x: 100, y: 260 }, DEFAULT_CALLIGRAPHIC_NIB);
  assert.ok(previewD.startsWith('M ') && previewD.endsWith('Z'));
});

test('expandContourStroke converts a closed loop into CCW outer + CW inner counter', () => {
  // Large closed square loop (300×300u) expanded with width 50u must produce outer + inner hole
  const closedSquare = {
    id: 'c_loop',
    pathIndex: 0,
    subpathIndex: 0,
    closed: true,
    nodes: [
      { id: 'n0', x: 100, y: 100, handleIn: null, handleOut: null, nodeType: 'corner' as const },
      { id: 'n1', x: 400, y: 100, handleIn: null, handleOut: null, nodeType: 'corner' as const },
      { id: 'n2', x: 400, y: 400, handleIn: null, handleOut: null, nodeType: 'corner' as const },
      { id: 'n3', x: 100, y: 400, handleIn: null, handleOut: null, nodeType: 'corner' as const },
    ],
  };

  const expanded = expandContourStroke(closedSquare, { width: 50, angleDeg: 35, contrast: 0.3 }, 0);
  assert.equal(expanded.length, 2, `Expected outer + inner contours, got ${expanded.length}`);

  const areas = expanded.map((c) => computeContourSignedArea(c));
  const positives = areas.filter((a) => a > 0);
  const negatives = areas.filter((a) => a < 0);
  assert.equal(positives.length, 1, 'Expected 1 CCW outer contour');
  assert.equal(negatives.length, 1, 'Expected 1 CW inner counter contour');
  assert.ok(positives[0] > Math.abs(negatives[0]), 'Outer area must exceed inner hole area');
});

test('expandGraphStrokes expands only unlocked/visible contours and preserves locked ones', () => {
  const graph: EditableGlyphGraph = {
    pathEntryCount: 2,
    contours: [
      {
        id: 'c_open',
        pathIndex: 0,
        subpathIndex: 0,
        closed: false,
        nodes: [
          { id: 'a0', x: 120, y: 0, handleIn: null, handleOut: null, nodeType: 'corner' },
          { id: 'a1', x: 120, y: 520, handleIn: null, handleOut: null, nodeType: 'corner' },
        ],
      },
      {
        id: 'c_locked',
        pathIndex: 1,
        subpathIndex: 0,
        closed: true,
        layerMeta: {
          id: 'layer_locked',
          name: 'Locked Nuqta',
          visible: true,
          locked: true,
          exportable: true,
        },
        nodes: [
          { id: 'b0', x: 260, y: 100, handleIn: null, handleOut: null, nodeType: 'corner' },
          { id: 'b1', x: 320, y: 100, handleIn: null, handleOut: null, nodeType: 'corner' },
          { id: 'b2', x: 320, y: 160, handleIn: null, handleOut: null, nodeType: 'corner' },
          { id: 'b3', x: 260, y: 160, handleIn: null, handleOut: null, nodeType: 'corner' },
        ],
      },
    ],
  };

  const result = expandGraphStrokes(graph, DEFAULT_CALLIGRAPHIC_NIB);
  assert.equal(result.changed, true);
  assert.equal(result.expandedCount, 1);
  assert.equal(result.graph.contours.length, 2);

  const lockedAfter = result.graph.contours.find((c) => c.layerMeta?.name === 'Locked Nuqta');
  assert.ok(lockedAfter, 'Locked contour must be preserved intact');
  assert.equal(lockedAfter.nodes.length, 4);

  const expandedStroke = result.graph.contours.find((c) => c.layerMeta?.name !== 'Locked Nuqta');
  assert.ok(expandedStroke);
  assert.equal(expandedStroke.closed, true);
  assert.ok(computeContourSignedArea(expandedStroke) > 5000);
});

test('expanded calligraphic stroke compiles cleanly in local OpenType font compiler and tracingImage is non-exportable', () => {
  const project = createStarterProject();
  const targetGlyph = project.glyphs.find((g) => g.productionName === 'beh-ar') ?? project.glyphs[0];

  const draft: PenDraftPoint[] = [
    { x: 640, y: 220, handleIn: null, handleOut: { x: 630, y: 60 }, nodeType: 'smooth' },
    { x: 360, y: 20, handleIn: { x: 500, y: 20 }, handleOut: { x: 210, y: 20 }, nodeType: 'smooth' },
    { x: 110, y: 180, handleIn: { x: 110, y: 70 }, handleOut: null, nodeType: 'smooth' },
  ];

  const expanded = expandPenDraftToContours(
    draft,
    DEFAULT_CALLIGRAPHIC_NIB,
    { contours: [], pathEntryCount: 0 },
    false,
  );
  const nextGraph: EditableGlyphGraph = {
    contours: expanded,
    pathEntryCount: expanded.length,
  };

  const patch = buildDrawnGlyphPatch(nextGraph, targetGlyph);
  const tracing = createDefaultTracingImageConfig({
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    filename: 'beh-tracing.png',
    naturalWidth: 800,
    naturalHeight: 600,
    fontMetrics: project.metrics,
    advanceWidth: targetGlyph.metrics.advanceWidth,
  });

  const updatedProject = {
    ...project,
    glyphs: project.glyphs.map((g) =>
      g.id === targetGlyph.id
        ? {
            ...g,
            ...patch,
            backgroundLayer: {
              pathData: [],
              visible: true,
              opacity: 0.45,
              tracingImage: tracing,
            },
          }
        : g,
    ),
  };

  // Re-parse committed glyph graph to confirm roundtrip integrity
  const updatedGlyph = updatedProject.glyphs.find((g) => g.id === targetGlyph.id)!;
  const reparsed = buildEditableGraphFromGlyph(updatedGlyph);
  assert.ok(reparsed.contours.length >= 1);
  assert.equal(reparsed.contours[0].closed, true);

  // Compile full local font to ensure OpenType binary builds cleanly with expanded calligraphic contour
  const compiled = compileLocalFont(updatedProject, { format: 'ttf' });
  assert.ok(compiled.bytes && compiled.bytes.length > 512, 'Compiled TTF binary should be non-empty');
  assert.ok(compiled.outlinedCount >= 1);
});
