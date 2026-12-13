import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterProject } from './projectFactory';
import {
  groupContoursInGraph,
  moveContourToIndexInGraph,
  renameContourGroupInGraph,
  ungroupContoursInGraph,
} from './glyphLayers';
import {
  buildEditableGraphFromGlyph,
  serializeGraphToGlyphAssetUpdate,
} from './nodeToolEngine';
import { parseProjectArchive, serializeProjectArchive } from './serialization';
import type { Guide, PinnedRuler } from './types';
import {
  CALLIGRAPHY_ANGLE_PRESETS,
  cloneWorkspaceSnapshot,
  collectSnapCandidates,
  computeAngledGuideCanvasSegment,
  convertRulerToGuide,
  normalizeGuideAngle,
  projectPointOntoAngledGuide,
  snapPoint2D,
  snapPointToAngledGuides,
  type WorkspaceSnapshot,
  type WorkspaceViewport,
} from './workspaceEngine';
import { applyWorkspaceSnapshotToProject } from '../state/storeStateDecisions';

test('normalizeGuideAngle wraps arbitrary degrees into [0, 180) cleanly', () => {
  assert.equal(normalizeGuideAngle(78), 78);
  assert.equal(normalizeGuideAngle(180), 0);
  assert.equal(normalizeGuideAngle(258), 78);
  assert.equal(normalizeGuideAngle(-10), 170);
  assert.equal(normalizeGuideAngle(-180), 0);
  assert.equal(normalizeGuideAngle(Number.NaN), 78);
  assert.ok(CALLIGRAPHY_ANGLE_PRESETS.some((p) => p.angleDeg === 78));
});

test('projectPointOntoAngledGuide projects orthogonally onto a 45° guide', () => {
  const guide: Pick<Guide, 'position' | 'originY' | 'angleDeg'> = {
    position: 0,
    originY: 0,
    angleDeg: 45,
  };
  const proj = projectPointOntoAngledGuide({ x: 100, y: 0 }, guide);
  assert.ok(Math.abs(proj.projected.x - 50) < 1e-6);
  assert.ok(Math.abs(proj.projected.y - 50) < 1e-6);
  assert.ok(Math.abs(proj.distance - Math.SQRT2 * 50) < 1e-6);
});

test('snapPointToAngledGuides snaps within tolerance and respects altBypass and visibility', () => {
  const project = createStarterProject();
  const angledGuide: Guide = {
    id: 'g_angled_45',
    orientation: 'angled',
    position: 100,
    originY: 100,
    angleDeg: 45,
    label: 'Diag',
    locked: false,
    visible: true,
    scope: 'project',
  };

  // Point (200, 204) is ~2.83 font units away from the 45° line through (100,100)
  const hit = snapPointToAngledGuides({
    rawX: 200,
    rawY: 204,
    projectGuides: [angledGuide],
    glyphGuides: [],
    snapPreferences: { ...project.snapPreferences, enabled: true, tolerancePx: 10 },
    pixelsPerUnit: 1,
  });
  assert.equal(hit.snapped, true);
  assert.equal(hit.guideId, 'g_angled_45');
  assert.ok(Math.abs(hit.x - 202) < 1e-6);
  assert.ok(Math.abs(hit.y - 202) < 1e-6);

  // Alt bypass disables snap
  const bypassed = snapPointToAngledGuides({
    rawX: 200,
    rawY: 204,
    projectGuides: [angledGuide],
    glyphGuides: [],
    snapPreferences: { ...project.snapPreferences, enabled: true, tolerancePx: 10 },
    pixelsPerUnit: 1,
    altBypass: true,
  });
  assert.equal(bypassed.snapped, false);

  // Hidden guide is ignored
  const hidden = snapPointToAngledGuides({
    rawX: 200,
    rawY: 204,
    projectGuides: [{ ...angledGuide, visible: false }],
    glyphGuides: [],
    snapPreferences: { ...project.snapPreferences, enabled: true, tolerancePx: 10 },
    pixelsPerUnit: 1,
  });
  assert.equal(hidden.snapped, false);
});

test('snapPoint2D snaps onto angled guide when no orthogonal guide/metric overrides it', () => {
  const project = createStarterProject();
  const glyph = project.glyphs.find((g) => g.asset) ?? project.glyphs[0];
  const angledGuide: Guide = {
    id: 'g_naskh_78',
    orientation: 'angled',
    position: 333,
    originY: 123,
    angleDeg: 78,
    label: 'Naskh',
    locked: false,
    visible: true,
    scope: 'glyph',
  };

  const snapPrefs = {
    ...project.snapPreferences,
    enabled: true,
    tolerancePx: 10,
    targets: {
      ...project.snapPreferences.targets,
      grid: false,
      metrics: false,
      sidebearings: false,
      anchors: false,
      nodes: false,
      guides: true,
    },
  };

  const candidates = collectSnapCandidates({
    fontMetrics: project.metrics,
    glyph: { ...glyph, guides: [angledGuide] },
    projectGuides: [],
    snapPreferences: snapPrefs,
  });

  // Pick a point 2u off the 78° line
  const res = snapPoint2D({
    rawX: 335,
    rawY: 123,
    candidates,
    projectGuides: [],
    glyphGuides: [angledGuide],
    snapPreferences: snapPrefs,
    pixelsPerUnit: 1,
  });

  assert.ok(res.angledSnap);
  assert.equal(res.angledSnap.snapped, true);
  assert.equal(res.angledSnap.guideId, 'g_naskh_78');
  assert.ok(Math.hypot(res.x - 335, res.y - 123) > 0.5);
});

test('computeAngledGuideCanvasSegment clips infinite line across viewport bounds', () => {
  const viewport: WorkspaceViewport = {
    originScreenX: 300,
    originScreenY: 500,
    pixelsPerUnit: 0.5,
  };
  const seg = computeAngledGuideCanvasSegment(
    { position: 200, originY: 100, angleDeg: 78 },
    viewport,
    1000,
    700,
  );
  assert.ok(seg);
  assert.ok(seg.x1 >= -1e-6 && seg.x1 <= 1000 + 1e-6);
  assert.ok(seg.y1 >= -1e-6 && seg.y1 <= 700 + 1e-6);
  assert.ok(seg.x2 >= -1e-6 && seg.x2 <= 1000 + 1e-6);
  assert.ok(seg.y2 >= -1e-6 && seg.y2 <= 700 + 1e-6);
  assert.ok(Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1) > 100);
  assert.equal(seg.labelAnchor, 'start');

  // Guide exiting near top-right edge should flip labelAnchor to 'end' so text never clips
  const rightSeg = computeAngledGuideCanvasSegment(
    { position: 1350, originY: 1000, angleDeg: 35 },
    viewport,
    1000,
    700,
  );
  assert.ok(rightSeg);
  assert.equal(rightSeg.labelAnchor, 'end');
});

test('convertRulerToGuide auto-detects horizontal, vertical, and angled guides', () => {
  const horiz = convertRulerToGuide({ p1: { x: 10, y: 200 }, p2: { x: 400, y: 200 } }, 'glyph', 'auto');
  assert.equal(horiz.orientation, 'horizontal');
  assert.equal(horiz.position, 200);

  const vert = convertRulerToGuide({ p1: { x: 350, y: 0 }, p2: { x: 350, y: 600 } }, 'project', 'auto');
  assert.equal(vert.orientation, 'vertical');
  assert.equal(vert.position, 350);
  assert.equal(vert.scope, 'project');

  const diag = convertRulerToGuide({ p1: { x: 100, y: 100 }, p2: { x: 200, y: 200 } }, 'glyph', 'auto');
  assert.equal(diag.orientation, 'angled');
  assert.equal(diag.angleDeg, 45);
  assert.equal(diag.position, 100);
  assert.equal(diag.originY, 100);
});

test('moveContourToIndexInGraph and flat contour group/ungroup round-trip through glyph asset codec', () => {
  const project = createStarterProject();
  const baseGlyph = project.glyphs[0];
  const multiContourGlyph = {
    ...baseGlyph,
    status: 'imported' as const,
    asset: {
      id: 'asset_test_2c',
      originalFilename: 'test.svg',
      importedAt: '2026-01-01T00:00:00.000Z',
      rawSvg: '<svg viewBox="0 0 600 600"></svg>',
      viewBox: { x: 0, y: 0, width: 600, height: 600 },
      normalizedPathData: [
        'M 100 100 L 300 100 L 300 300 L 100 300 Z',
        'M 400 120 L 480 120 L 480 200 L 400 200 Z',
      ],
      boundsInFontUnits: { minX: 100, minY: 100, maxX: 480, maxY: 300, width: 380, height: 200 },
      fillRule: 'nonzero' as const,
      warnings: [],
      cornerNodeKeys: [],
    },
  };

  const graph = buildEditableGraphFromGlyph(multiContourGlyph);
  const originalFirstX = graph.contours[0].nodes[0].x;
  const originalSecondX = graph.contours[1].nodes[0].x;

  // Move contour 0 to index 1
  const reordered = moveContourToIndexInGraph(graph, graph.contours[0].id, 1);
  assert.equal(reordered.contours[0].nodes[0].x, originalSecondX);
  assert.equal(reordered.contours[1].nodes[0].x, originalFirstX);

  // Group both contours and rename the group
  const { graph: grouped, groupId } = groupContoursInGraph(
    reordered,
    [reordered.contours[0].id, reordered.contours[1].id],
    'Stem & Dots',
  );
  assert.ok(groupId);
  const renamed = renameContourGroupInGraph(grouped, groupId, 'Primary Group');
  assert.equal(renamed.contours[0].layerMeta?.groupName, 'Primary Group');

  // Round-trip serialize -> rebuild
  const serialized = serializeGraphToGlyphAssetUpdate(renamed, multiContourGlyph);
  const rebuilt = buildEditableGraphFromGlyph({
    ...multiContourGlyph,
    asset: {
      ...multiContourGlyph.asset,
      normalizedPathData: serialized.normalizedPathData,
      boundsInFontUnits: serialized.boundsInFontUnits,
      cornerNodeKeys: serialized.cornerNodeKeys,
      contourMetadata: serialized.contourMetadata,
    },
    metrics: serialized.metrics,
  });
  assert.equal(rebuilt.contours[0].layerMeta?.groupId, groupId);
  assert.equal(rebuilt.contours[0].layerMeta?.groupName, 'Primary Group');
  assert.equal(rebuilt.contours[1].layerMeta?.groupId, groupId);

  // Ungroup cleanly
  const ungrouped = ungroupContoursInGraph(rebuilt, groupId);
  assert.equal(ungrouped.contours[0].layerMeta?.groupId, undefined);
  assert.equal(ungrouped.contours[1].layerMeta?.groupId, undefined);
});

test('project archive serialization and Undo/Redo snapshots preserve angled guides and multiple pinned rulers', () => {
  const project = createStarterProject();
  const targetGlyph = project.glyphs[0];
  const angledProjectGuide: Guide = {
    id: 'g_proj_78',
    orientation: 'angled',
    position: 240,
    originY: 0,
    angleDeg: 78,
    label: 'Naskh Slant',
    locked: false,
    visible: true,
    scope: 'project',
  };
  const rulers: PinnedRuler[] = [
    { id: 'r1', p1: { x: 0, y: 0 }, p2: { x: 200, y: 0 }, visible: true, label: 'Stem' },
    { id: 'r2', p1: { x: 50, y: 100 }, p2: { x: 150, y: 570 }, visible: false },
  ];

  const modifiedProject = {
    ...project,
    userGuides: [angledProjectGuide],
    glyphs: project.glyphs.map((g) =>
      g.id === targetGlyph.id ? { ...g, pinnedRulers: rulers } : g,
    ),
  };

  // Archive round-trip
  const archiveText = serializeProjectArchive(modifiedProject);
  const parsed = parseProjectArchive(archiveText);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.project.userGuides[0].orientation, 'angled');
  assert.equal(parsed.project.userGuides[0].angleDeg, 78);
  const restoredGlyph = parsed.project.glyphs.find((g) => g.id === targetGlyph.id);
  assert.equal(restoredGlyph?.pinnedRulers?.length, 2);
  assert.equal(restoredGlyph?.pinnedRulers?.[0].label, 'Stem');
  assert.equal(restoredGlyph?.pinnedRulers?.[1].visible, false);

  // Undo/Redo snapshot restore
  const snapshotBefore: WorkspaceSnapshot = cloneWorkspaceSnapshot({
    glyphId: targetGlyph.id,
    glyphMetrics: targetGlyph.metrics,
    glyphAnchors: targetGlyph.anchors,
    glyphGuides: [],
    glyphPinnedRulers: [rulers[0]],
    projectGuides: [],
    glyphComponents: targetGlyph.components ?? [],
    normalizedPathData: targetGlyph.asset?.normalizedPathData,
    boundsInFontUnits: targetGlyph.asset?.boundsInFontUnits,
    cornerNodeKeys: targetGlyph.asset?.cornerNodeKeys,
    contourMetadata: targetGlyph.asset?.contourMetadata,
    backgroundLayer: targetGlyph.backgroundLayer,
  });

  const restoredByUndo = applyWorkspaceSnapshotToProject(modifiedProject, snapshotBefore);
  assert.equal(restoredByUndo.userGuides.length, 0);
  const undoneGlyph = restoredByUndo.glyphs.find((g) => g.id === targetGlyph.id);
  assert.equal(undoneGlyph?.pinnedRulers?.length, 1);
  assert.equal(undoneGlyph?.pinnedRulers?.[0].id, 'r1');
});
