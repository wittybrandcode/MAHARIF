import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEditableGraphFromGlyph } from '../nodeTool/nodeGraphCodec';
import { createStarterProject } from '../projectFactory';
import { FontProjectSchema } from '../schemas';
import {
  cloneWorkspaceSnapshot,
  createEmptyHistory,
  pushWorkspaceHistory,
  stepRedoHistory,
  stepUndoHistory,
  type WorkspaceSnapshot,
} from '../workspace/workspaceTransforms';
import { createLiveSpineFromDraftPoints } from './liveSpineEngine';
import {
  bakeLiveSpineToOutline,
  convertOpenContourToLiveSpine,
  getGlyphLiveSpinesInFontSpace,
  removeLiveSpineFromGlyph,
  scaleProjectLiveSpinesWeight,
  syncGlyphAssetLiveSpines,
  updateLiveSpineInGlyph,
} from './liveSpineSync';

test('non-destructive live spine sync preserves manual contours (e.g. nuqta dot) while regenerating spine outline', () => {
  const project = createStarterProject();
  const baseGlyph = {
    ...project.glyphs[0],
    asset: {
      id: 'asset_manual_dot',
      originalFilename: 'beh.svg',
      importedAt: new Date().toISOString(),
      rawSvg: '',
      // One manual closed diamond dot
      normalizedPathData: ['M 240 60 L 280 20 L 320 60 L 280 100 Z'],
      fillRule: 'nonzero' as const,
      viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
      boundsInFontUnits: { minX: 240, minY: 20, maxX: 320, maxY: 100, width: 80, height: 80 },
      warnings: [],
      contourMetadata: [
        { id: 'layer_dot', name: 'Nuqta', visible: true, locked: false, exportable: true },
      ],
    },
    metrics: {
      ...project.glyphs[0].metrics,
      scaleX: 1,
      scaleY: 1,
      offsetX: 0,
      offsetY: 0,
    },
  };

  const spine = createLiveSpineFromDraftPoints(
    [
      { x: 120, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
      { x: 460, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
    { name: 'Beh Body', baseWidth: 64 },
  );

  const patch1 = updateLiveSpineInGlyph(baseGlyph, spine);
  const g1 = { ...baseGlyph, ...patch1 };
  assert.equal(g1.asset?.liveSpines?.length, 1);
  assert.equal(g1.asset?.normalizedPathData.length, 2, 'Manual dot + generated spine contour');
  assert.equal(g1.asset?.contourMetadata?.[0].name, 'Nuqta');
  assert.equal(g1.asset?.contourMetadata?.[0].sourceSpineId, undefined);
  assert.equal(g1.asset?.contourMetadata?.[1].sourceSpineId, spine.id);

  // Update spine width and re-sync: manual dot must stay untouched!
  const widerSpine = {
    ...spine,
    baseWidth: 110,
    widthStops: spine.widthStops.map((s) => ({ ...s, widthLeft: 55, widthRight: 55 })),
  };
  const patch2 = updateLiveSpineInGlyph(g1, widerSpine);
  const g2 = { ...g1, ...patch2 };
  assert.equal(g2.asset?.normalizedPathData.length, 2);
  assert.equal(g2.asset?.normalizedPathData[0], g1.asset?.normalizedPathData[0], 'Manual dot path must be identical');
  assert.ok(
    (g2.asset?.boundsInFontUnits.height ?? 0) > (g1.asset?.boundsInFontUnits.height ?? 0),
    'Wider spine should expand bounding box height',
  );

  // Validate full project with Zod schema (ensuring IndexedDB / .mft round-trip compatibility)
  const updatedProject = {
    ...project,
    glyphs: project.glyphs.map((g, i) => (i === 0 ? g2 : g)),
  };
  const parsed = FontProjectSchema.safeParse(updatedProject);
  assert.equal(parsed.success, true, `Project schema validation failed: ${parsed.success ? '' : parsed.error.message}`);
});

test('convertOpenContourToLiveSpine, bakeLiveSpineToOutline, and removeLiveSpineFromGlyph work end-to-end', () => {
  const project = createStarterProject();
  const glyphWithOpenPath = {
    ...project.glyphs[0],
    asset: {
      id: 'asset_open',
      originalFilename: 'reh.svg',
      importedAt: new Date().toISOString(),
      rawSvg: '',
      normalizedPathData: ['M 380 300 C 360 180 280 80 120 40'],
      fillRule: 'nonzero' as const,
      viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
      boundsInFontUnits: { minX: 120, minY: 40, maxX: 380, maxY: 300, width: 260, height: 260 },
      warnings: [],
    },
    metrics: {
      ...project.glyphs[0].metrics,
      scaleX: 1,
      scaleY: 1,
      offsetX: 0,
      offsetY: 0,
    },
  };

  const graphBefore = buildEditableGraphFromGlyph(glyphWithOpenPath);
  assert.equal(graphBefore.contours.length, 1);
  assert.equal(graphBefore.contours[0].closed, false);

  const converted = convertOpenContourToLiveSpine(glyphWithOpenPath, graphBefore.contours[0].id, {
    presetId: 'tapered_tail',
  });
  assert.ok(converted);
  const gLive = { ...glyphWithOpenPath, ...converted.patch };
  assert.equal(gLive.asset?.liveSpines?.length, 1);
  const graphLive = buildEditableGraphFromGlyph(gLive);
  assert.equal(graphLive.contours.length, 1);
  assert.equal(graphLive.contours[0].closed, true, 'Converted live spine produces a closed outline');
  assert.equal(graphLive.contours[0].layerMeta?.sourceSpineId, converted.createdSpine.id);

  // Bake to permanent outline
  const baked = bakeLiveSpineToOutline(gLive, converted.createdSpine.id);
  assert.equal(baked.bakedContourCount, 1);
  const gBaked = { ...gLive, ...baked.patch };
  assert.equal(gBaked.asset?.liveSpines, undefined);
  const graphBaked = buildEditableGraphFromGlyph(gBaked);
  assert.equal(graphBaked.contours.length, 1);
  assert.equal(graphBaked.contours[0].layerMeta?.sourceSpineId, undefined);

  // Remove spine from gLive leaves empty outline cleanly
  const removed = removeLiveSpineFromGlyph(gLive, converted.createdSpine.id);
  assert.equal(removed.asset?.liveSpines, undefined);
  assert.equal(removed.asset?.normalizedPathData.length, 0);
});

test('non-identity glyph metrics transform live spines accurately between raw and font space', () => {
  const project = createStarterProject();
  const shiftedGlyph = {
    ...project.glyphs[0],
    metrics: {
      ...project.glyphs[0].metrics,
      scaleX: 1.5,
      scaleY: 1.5,
      offsetX: 100,
      offsetY: -50,
    },
  };

  const fontSpine = createLiveSpineFromDraftPoints(
    [
      { x: 250, y: 100, handleIn: null, handleOut: null, nodeType: 'corner' },
      { x: 550, y: 100, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
    { baseWidth: 60 },
  );

  const patch = syncGlyphAssetLiveSpines(shiftedGlyph, [fontSpine]);
  const updated = { ...shiftedGlyph, ...patch };
  const readBack = getGlyphLiveSpinesInFontSpace(updated);
  assert.equal(readBack.length, 1);
  assert.ok(Math.abs(readBack[0].nodes[0].x - 250) < 0.2);
  assert.ok(Math.abs(readBack[0].nodes[0].y - 100) < 0.2);
  assert.ok(Math.abs(readBack[0].baseWidth - 60) < 0.5);
});

test('WorkspaceSnapshot preserves deep-cloned liveSpines across Undo and Redo', () => {
  const project = createStarterProject();
  const glyph = project.glyphs[0];
  const spineA = createLiveSpineFromDraftPoints(
    [
      { x: 100, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
      { x: 400, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
    { baseWidth: 60 },
  );
  const spineB = { ...spineA, baseWidth: 120 };

  const snapA: WorkspaceSnapshot = {
    glyphId: glyph.id,
    glyphMetrics: glyph.metrics,
    glyphGuides: [],
    glyphAnchors: [],
    projectGuides: [],
    liveSpines: [spineA],
  };
  const snapB: WorkspaceSnapshot = {
    ...cloneWorkspaceSnapshot(snapA),
    liveSpines: [spineB],
  };

  let history = pushWorkspaceHistory(createEmptyHistory(), snapA);
  const undo = stepUndoHistory(history, snapB);
  assert.equal(undo.restored?.liveSpines?.[0].baseWidth, 60);

  const redo = stepRedoHistory(undo.nextHistory, undo.restored!);
  assert.equal(redo.restored?.liveSpines?.[0].baseWidth, 120);
});

test('scaleProjectLiveSpinesWeight scales all live spines across glyphs and reports counts', () => {
  let project = createStarterProject();
  const spine1 = createLiveSpineFromDraftPoints(
    [
      { x: 100, y: 150, handleIn: null, handleOut: null, nodeType: 'corner' },
      { x: 420, y: 150, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
    { baseWidth: 60 },
  );
  const spine2 = createLiveSpineFromDraftPoints(
    [
      { x: 120, y: 100, handleIn: null, handleOut: null, nodeType: 'corner' },
      { x: 120, y: 500, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
    { baseWidth: 80 },
  );

  project = {
    ...project,
    glyphs: project.glyphs.map((g, idx) => {
      if (idx === 0) return { ...g, ...updateLiveSpineInGlyph(g, spine1) };
      if (idx === 1) return { ...g, ...updateLiveSpineInGlyph(g, spine2) };
      return g;
    }),
  };

  const scaled = scaleProjectLiveSpinesWeight(project, 1.25);
  assert.equal(scaled.affectedGlyphCount, 2);
  assert.equal(scaled.totalSpineCount, 2);
  assert.ok(Math.abs((scaled.project.glyphs[0].asset?.liveSpines?.[0].baseWidth ?? 0) - 75) < 0.5);
  assert.ok(Math.abs((scaled.project.glyphs[1].asset?.liveSpines?.[0].baseWidth ?? 0) - 100) < 0.5);
});

test('applyWorkspaceSnapshotToProject restores liveSpines and sourceSpineId metadata after Bake + Undo', async () => {
  const { applyWorkspaceSnapshotToProject } = await import('../../state/storeStateDecisions');
  let project = createStarterProject();
  const baseGlyph = project.glyphs[0];
  const spine = createLiveSpineFromDraftPoints(
    [
      { x: 120, y: 180, handleIn: null, handleOut: null, nodeType: 'corner' },
      { x: 460, y: 180, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
    { name: 'Undo Spine', baseWidth: 70 },
  );
  const gLive = { ...baseGlyph, ...updateLiveSpineInGlyph(baseGlyph, spine) };
  const preBakeSnapshot: WorkspaceSnapshot = {
    glyphId: gLive.id,
    glyphMetrics: { ...gLive.metrics },
    glyphGuides: [],
    glyphAnchors: [],
    projectGuides: [],
    normalizedPathData: [...gLive.asset!.normalizedPathData],
    boundsInFontUnits: { ...gLive.asset!.boundsInFontUnits },
    contourMetadata: gLive.asset!.contourMetadata?.map((m) => ({ ...m })),
    liveSpines: gLive.asset!.liveSpines?.map((s) => ({
      ...s,
      nodes: s.nodes.map((n) => ({ ...n })),
      widthStops: s.widthStops.map((w) => ({ ...w })),
    })),
  };

  const baked = bakeLiveSpineToOutline(gLive, spine.id);
  const gBaked = { ...gLive, ...baked.patch };
  assert.equal(gBaked.asset?.liveSpines, undefined);

  project = {
    ...project,
    glyphs: project.glyphs.map((g) => (g.id === gBaked.id ? gBaked : g)),
  };

  const restoredProject = applyWorkspaceSnapshotToProject(project, preBakeSnapshot);
  const restoredGlyph = restoredProject.glyphs.find((g) => g.id === gLive.id)!;
  assert.equal(restoredGlyph.asset?.liveSpines?.length, 1);
  assert.equal(restoredGlyph.asset?.liveSpines?.[0].id, spine.id);
  assert.equal(restoredGlyph.asset?.contourMetadata?.[0].sourceSpineId, spine.id);
});
