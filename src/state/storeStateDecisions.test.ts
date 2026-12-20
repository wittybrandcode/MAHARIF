import assert from 'node:assert/strict';
import test from 'node:test';
import { insertTemplatePackIntoProject } from '../domain/arabicOrnamentTemplates';
import {
  getCachedCompiledLocalFormats,
  invalidateCachedCompiledLocalFormats,
  setCachedCompiledLocalFormats,
  type CompiledLocalFormatMatrix,
} from '../domain/compiledMatrixCache';
import { buildGlyphLookupMap } from '../domain/componentResolver';
import { createStarterProject } from '../domain/projectFactory';
import { createProjectSnapshotRecord } from '../domain/projectSnapshots';
import type { FontProject } from '../domain/types';
import type { WorkspaceSnapshot } from '../domain/workspaceEngine';
import {
  applyWorkspaceSnapshotToProject,
  canPersistOrMutateProject,
  clearProjectHistoryForProject,
  clearProjectWorkspaceHistoryMap,
  getModifiedGlyphIdsForProject,
  pushProjectHistoryEntry,
  pushWorkspaceHistoryRecord,
  redoWorkspaceHistoryRecord,
  removeOwnArtworkFromGlyph,
  resolveFallbackActiveProjectAfterDelete,
  resolveNextProjectOnMutation,
  shouldLoadSnapshotsForProject,
  stepRedoProjectHistory,
  stepUndoProjectHistory,
  undoWorkspaceHistoryRecord,
  type ProjectHistoryStack,
} from './storeStateDecisions';

function makeProjectWithTwoGlyphs(idSuffix: string): FontProject {
  const proj = createStarterProject();
  return {
    ...proj,
    id: `proj_${idSuffix}`,
    metadata: { ...proj.metadata, familyName: `Font ${idSuffix}` },
  };
}

function buildSnapshot(project: FontProject, glyph: FontProject['glyphs'][number]): WorkspaceSnapshot {
  return {
    glyphId: glyph.id,
    glyphMetrics: { ...glyph.metrics },
    glyphGuides: glyph.guides.map((g) => ({ ...g })),
    glyphAnchors: glyph.anchors.map((a) => ({ ...a })),
    projectGuides: project.userGuides.map((g) => ({ ...g })),
    normalizedPathData: glyph.asset ? [...glyph.asset.normalizedPathData] : undefined,
    boundsInFontUnits: glyph.asset ? { ...glyph.asset.boundsInFontUnits } : undefined,
  };
}

test('canPersistOrMutateProject blocks tombstoned deleted projects from deferred autosaves or edits', () => {
  const tombstones = new Set<string>(['proj_deleted']);
  assert.equal(canPersistOrMutateProject('proj_deleted', tombstones), false);
  assert.equal(canPersistOrMutateProject(null, tombstones), false);
  assert.equal(canPersistOrMutateProject(undefined, tombstones), false);
  assert.equal(canPersistOrMutateProject('proj_active', tombstones), true);
});

test('resolveFallbackActiveProjectAfterDelete selects non-archived successor only when active project is deleted', () => {
  const archived = { ...makeProjectWithTwoGlyphs('arch'), archived: true };
  const activeOne = makeProjectWithTwoGlyphs('a1');
  const activeTwo = makeProjectWithTwoGlyphs('a2');

  const keepCurrent = resolveFallbackActiveProjectAfterDelete(
    [archived, activeOne, activeTwo],
    activeOne.id,
    activeTwo.id,
  );
  assert.equal(keepCurrent.remaining.length, 2);
  assert.equal(keepCurrent.nextActiveProject?.id, activeTwo.id);

  const switchToUnarchived = resolveFallbackActiveProjectAfterDelete(
    [archived, activeOne, activeTwo],
    activeOne.id,
    activeOne.id,
  );
  assert.equal(switchToUnarchived.nextActiveProject?.id, activeTwo.id);

  const onlyArchivedLeft = resolveFallbackActiveProjectAfterDelete(
    [archived, activeOne],
    activeOne.id,
    activeOne.id,
  );
  assert.equal(onlyArchivedLeft.nextActiveProject?.id, archived.id);
});

test('shouldLoadSnapshotsForProject prevents redundant snapshot fetches on re-open or undo unless forced', () => {
  const proj = makeProjectWithTwoGlyphs('snap');
  const cachedSnap = createProjectSnapshotRecord(proj, 'Baseline', 'manual');

  assert.equal(shouldLoadSnapshotsForProject({}, null), false);
  assert.equal(shouldLoadSnapshotsForProject({}, proj.id), true);
  assert.equal(shouldLoadSnapshotsForProject({ [proj.id]: [cachedSnap] }, proj.id), false);
  assert.equal(shouldLoadSnapshotsForProject({ [proj.id]: [] }, proj.id), false);
  assert.equal(shouldLoadSnapshotsForProject({ [proj.id]: [cachedSnap] }, proj.id, true), true);
});

test('Undo/Redo stacks stay strictly isolated per (projectId, glyphId) and clear cleanly on project delete', () => {
  const projA = makeProjectWithTwoGlyphs('A');
  const projB = makeProjectWithTwoGlyphs('B');
  const glyph1 = projA.glyphs[0];
  const glyph2 = projA.glyphs[1];

  const makeSnap = (p: FontProject, g: typeof glyph1, aw: number): WorkspaceSnapshot => {
    const base = buildSnapshot(p, g);
    return {
      ...base,
      glyphMetrics: { ...base.glyphMetrics, advanceWidth: aw },
    };
  };

  let history: Record<string, ReturnType<typeof import('../domain/workspaceEngine').createEmptyHistory>> = {};

  // Push edit on (projA, glyph1) and (projA, glyph2) and (projB, glyph1)
  history = pushWorkspaceHistoryRecord(history, projA.id, glyph1.id, makeSnap(projA, glyph1, 500));
  history = pushWorkspaceHistoryRecord(history, projA.id, glyph2.id, makeSnap(projA, glyph2, 600));
  history = pushWorkspaceHistoryRecord(history, projB.id, glyph1.id, makeSnap(projB, glyph1, 700));

  assert.deepEqual(
    Array.from(getModifiedGlyphIdsForProject(history, projA.id)).sort(),
    [glyph1.id, glyph2.id].sort(),
  );
  assert.deepEqual(Array.from(getModifiedGlyphIdsForProject(history, projB.id)), [glyph1.id]);

  // Undo only (projA, glyph1) -> leaves (projB, glyph1) and (projA, glyph2) untouched
  const undoRes = undoWorkspaceHistoryRecord(history, projA.id, glyph1.id, makeSnap(projA, glyph1, 550));
  assert.equal(undoRes.restored?.glyphMetrics.advanceWidth, 500);
  history = undoRes.nextHistoryByKey;
  assert.deepEqual(Array.from(getModifiedGlyphIdsForProject(history, projA.id)), [glyph2.id]);
  assert.deepEqual(Array.from(getModifiedGlyphIdsForProject(history, projB.id)), [glyph1.id]);

  // Redo (projA, glyph1)
  const redoRes = redoWorkspaceHistoryRecord(history, projA.id, glyph1.id, undoRes.restored!);
  assert.equal(redoRes.restored?.glyphMetrics.advanceWidth, 550);
  history = redoRes.nextHistoryByKey;

  // Apply snapshot back to project cleanly restores outline/metrics
  const updatedProj = applyWorkspaceSnapshotToProject(projA, {
    ...redoRes.restored!,
    normalizedPathData: ['M 0 0 L 100 0 L 100 100 Z'],
    boundsInFontUnits: { minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100 },
  });
  const restoredGlyph = updatedProj.glyphs.find((g) => g.id === glyph1.id)!;
  assert.equal(restoredGlyph.metrics.advanceWidth, 550);
  assert.equal(restoredGlyph.asset?.normalizedPathData.length, 1);

  // Deleting projA purges all (projA:*) stacks while keeping (projB:*) intact
  history = clearProjectWorkspaceHistoryMap(history, projA.id);
  assert.equal(getModifiedGlyphIdsForProject(history, projA.id).size, 0);
  assert.deepEqual(Array.from(getModifiedGlyphIdsForProject(history, projB.id)), [glyph1.id]);
});

test('applyWorkspaceSnapshotToProject (BF1.2) propagates linked metrics to dependent glyphs on Undo/Redo', () => {
  const base = createStarterProject();
  const beh = base.glyphs.find((g) => g.productionName === 'beh')!;
  const teh = base.glyphs.find((g) => g.productionName === 'teh')!;
  assert.ok(beh && teh);

  const linkedProject: FontProject = {
    ...base,
    glyphs: base.glyphs.map((g) => {
      if (g.id === beh.id) {
        return { ...g, metrics: { ...g.metrics, leftSideBearing: 120, rightSideBearing: 90 } };
      }
      if (g.id === teh.id) {
        return {
          ...g,
          metrics: {
            ...g.metrics,
            leftSideBearing: 120,
            rightSideBearing: 90,
            lsbLink: { sourceGlyphId: beh.id, offset: 0 },
            rsbLink: { sourceGlyphId: beh.id, offset: 5 },
          },
        };
      }
      return g;
    }),
  };

  // Undo beh back to LSB=65, RSB=55
  const undoSnapshot: WorkspaceSnapshot = {
    ...buildSnapshot(linkedProject, beh),
    glyphMetrics: {
      ...beh.metrics,
      leftSideBearing: 65,
      rightSideBearing: 55,
    },
  };

  const afterUndo = applyWorkspaceSnapshotToProject(linkedProject, undoSnapshot);
  const nextTeh = afterUndo.glyphs.find((g) => g.id === teh.id)!;
  assert.equal(nextTeh.metrics.leftSideBearing, 65);
  assert.equal(nextTeh.metrics.rightSideBearing, 60);
});

test('removeOwnArtworkFromGlyph (BF1.6) preserves composite status when linked components provide resolved artwork', () => {
  const base = createStarterProject();
  const alef = base.glyphs.find((g) => g.productionName === 'alef')!;
  const beh = base.glyphs.find((g) => g.productionName === 'beh')!;
  const boxAsset = {
    id: 'box',
    originalFilename: 'box.svg',
    importedAt: new Date().toISOString(),
    rawSvg: '',
    normalizedPathData: ['M 0 0 L 100 0 L 100 100 L 0 100 Z'],
    fillRule: 'nonzero' as const,
    viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
    boundsInFontUnits: { minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100 },
    warnings: [],
  };

  const glyphs = base.glyphs.map((g) => {
    if (g.id === alef.id) return { ...g, asset: boxAsset, status: 'ready' as const };
    if (g.id === beh.id) {
      return {
        ...g,
        asset: boxAsset,
        status: 'ready' as const,
        components: [
          {
            id: 'c1',
            sourceGlyphId: alef.id,
            offsetX: 0,
            offsetY: 0,
            scaleX: 1,
            scaleY: 1,
            rotationDeg: 0,
            order: 0,
            locked: false,
          },
        ],
      };
    }
    return g;
  });
  const byId = buildGlyphLookupMap(glyphs);

  const clearedComposite = removeOwnArtworkFromGlyph(byId.get(beh.id)!, byId);
  assert.equal(clearedComposite.asset, null);
  assert.equal(clearedComposite.status, 'ready');

  const clearedPlain = removeOwnArtworkFromGlyph(byId.get(alef.id)!, byId);
  assert.equal(clearedPlain.asset, null);
  assert.equal(clearedPlain.status, 'empty');
});

test('Wave 2: resolveNextProjectOnMutation short-circuits no-ops and stamps updatedAt on real changes', () => {
  const proj = makeProjectWithTwoGlyphs('noop');
  const noop = resolveNextProjectOnMutation(proj, (p) => p, '2026-12-19T12:00:00.000Z');
  assert.equal(noop, null);

  const changed = resolveNextProjectOnMutation(
    proj,
    (p) => ({ ...p, metadata: { ...p.metadata, styleName: 'Bold' } }),
    '2026-12-19T12:00:00.000Z',
  );
  assert.ok(changed !== null);
  assert.equal(changed.metadata.styleName, 'Bold');
  assert.equal(changed.updatedAt, '2026-12-19T12:00:00.000Z');
  assert.equal(proj.metadata.styleName, 'Regular', 'Original project must remain untouched');
});

test('Wave 2: pushProjectHistoryEntry coalesces consecutive rapid edits with the same coalesceKey into one undo step', () => {
  const proj0 = makeProjectWithTwoGlyphs('coal');
  const proj1 = { ...proj0, kerningPairs: [{ id: 'k1', rightGlyph: 'alef', leftGlyph: 'beh', value: -10 }] };
  const proj2 = { ...proj0, kerningPairs: [{ id: 'k1', rightGlyph: 'alef', leftGlyph: 'beh', value: -25 }] };
  const proj3 = { ...proj0, kerningPairs: [{ id: 'k1', rightGlyph: 'alef', leftGlyph: 'beh', value: -40 }] };

  let history: Record<string, ProjectHistoryStack> = {};
  const t0 = 10_000;

  // Three slider ticks within 1200ms sharing coalesceKey 'kerning:pairs'
  history = pushProjectHistoryEntry(history, proj0.id, {
    label: 'Kerning -10',
    beforeProject: proj0,
    coalesceKey: 'kerning:pairs',
    timestamp: t0,
  });
  history = pushProjectHistoryEntry(history, proj0.id, {
    label: 'Kerning -25',
    beforeProject: proj1,
    coalesceKey: 'kerning:pairs',
    timestamp: t0 + 300,
  });
  history = pushProjectHistoryEntry(history, proj0.id, {
    label: 'Kerning -40',
    beforeProject: proj2,
    coalesceKey: 'kerning:pairs',
    timestamp: t0 + 700,
  });

  // Must collapse to 1 undo entry whose beforeProject is proj0 (before the drag started)
  assert.equal(history[proj0.id].past.length, 1);
  assert.equal(history[proj0.id].past[0].beforeProject, proj0);
  assert.equal(history[proj0.id].past[0].label, 'Kerning -40');

  // After the coalesce window expires (> 1200ms), a new edit starts a distinct undo step
  history = pushProjectHistoryEntry(history, proj0.id, {
    label: 'Kerning -55',
    beforeProject: proj3,
    coalesceKey: 'kerning:pairs',
    timestamp: t0 + 2500,
  });
  assert.equal(history[proj0.id].past.length, 2);
  assert.equal(history[proj0.id].past[1].beforeProject, proj3);

  // Different coalesceKey starts a distinct undo step immediately
  const proj4 = { ...proj3, metrics: { ...proj3.metrics, ascender: 900 } };
  history = pushProjectHistoryEntry(history, proj0.id, {
    label: 'Metrics ascender',
    beforeProject: proj4,
    coalesceKey: 'project:metrics',
    timestamp: t0 + 2600,
  });
  assert.equal(history[proj0.id].past.length, 3);
});

test('Wave 2: Project-level Undo/Redo restores exact state across kerning, anchors, variable config, and ornament templates', () => {
  const base = makeProjectWithTwoGlyphs('undo_flow');
  const other = makeProjectWithTwoGlyphs('other_isolated');
  let history: Record<string, ProjectHistoryStack> = {};
  let current = base;

  const commit = (
    label: string,
    recipe: (p: FontProject) => FontProject,
    ts: number,
  ) => {
    const next = resolveNextProjectOnMutation(current, recipe, new Date(ts).toISOString());
    assert.ok(next);
    history = pushProjectHistoryEntry(history, current.id, {
      label,
      beforeProject: current,
      timestamp: ts,
    });
    current = next;
  };

  // Step 1: Kerning edit
  commit(
    'Add kerning pair',
    (p) => ({
      ...p,
      kerningPairs: [{ id: 'kp_1', rightGlyph: 'alef', leftGlyph: 'beh', value: -35 }],
    }),
    1000,
  );

  // Step 2: Anchor edit
  const targetGlyphId = current.glyphs[0].id;
  commit(
    'Add top anchor',
    (p) => ({
      ...p,
      glyphs: p.glyphs.map((g) =>
        g.id === targetGlyphId
          ? {
              ...g,
              anchors: [{ id: 'a1', name: 'top', anchorClass: 'top', x: 250, y: 650 }],
            }
          : g,
      ),
    }),
    2000,
  );

  // Step 3: Variable Font config edit
  commit(
    'Enable VF config',
    (p) => ({
      ...p,
      variableFont: {
        enabled: true,
        axes: [
          {
            tag: 'wght',
            nameEn: 'Weight',
            nameAr: 'الوزن',
            minValue: 100,
            defaultValue: 400,
            maxValue: 900,
          },
        ],
        masters: [],
        instances: [],
        activeMasterId: null,
        previewCoordinates: { wght: 400 },
      },
    }),
    3000,
  );

  // Step 4: Insert ornament template pack
  const countBeforeTemplates = current.glyphs.length;
  commit(
    'Insert ornament template',
    (p) => insertTemplatePackIntoProject(p, ['tpl_end_of_ayah'], 'starter_vector').project,
    4000,
  );
  assert.equal(current.glyphs.length, countBeforeTemplates + 1);

  // Also record an isolated edit on another project
  history = pushProjectHistoryEntry(history, other.id, {
    label: 'Other edit',
    beforeProject: other,
    timestamp: 4500,
  });

  // Undo step 4 (template pack) -> glyph count reverts cleanly
  let u = stepUndoProjectHistory(history, current.id, current, 5000);
  assert.equal(u.undoneLabel, 'Insert ornament template');
  assert.ok(u.restoredProject);
  history = u.nextHistoryByProject;
  current = u.restoredProject;
  assert.equal(current.glyphs.length, countBeforeTemplates);
  assert.equal(current.variableFont?.enabled, true);

  // Undo step 3 (VF config)
  u = stepUndoProjectHistory(history, current.id, current, 5100);
  assert.equal(u.undoneLabel, 'Enable VF config');
  history = u.nextHistoryByProject;
  current = u.restoredProject!;
  assert.equal(current.variableFont, undefined);

  // Undo step 2 (Anchor)
  u = stepUndoProjectHistory(history, current.id, current, 5200);
  assert.equal(u.undoneLabel, 'Add top anchor');
  history = u.nextHistoryByProject;
  current = u.restoredProject!;
  assert.equal(current.glyphs.find((g) => g.id === targetGlyphId)?.anchors.length, 0);

  // Undo step 1 (Kerning)
  u = stepUndoProjectHistory(history, current.id, current, 5300);
  assert.equal(u.undoneLabel, 'Add kerning pair');
  history = u.nextHistoryByProject;
  current = u.restoredProject!;
  assert.equal(current.kerningPairs.length, 0);

  // Redo all 4 steps back to exact template state
  for (const expectedLabel of [
    'Add kerning pair',
    'Add top anchor',
    'Enable VF config',
    'Insert ornament template',
  ]) {
    const r = stepRedoProjectHistory(history, current.id, current, 6000);
    assert.equal(r.redoneLabel, expectedLabel);
    assert.ok(r.restoredProject);
    history = r.nextHistoryByProject;
    current = r.restoredProject;
  }
  assert.equal(current.glyphs.length, countBeforeTemplates + 1);
  assert.equal(current.kerningPairs.length, 1);
  assert.equal(current.variableFont?.enabled, true);

  // Clearing current project history leaves other project's history intact
  history = clearProjectHistoryForProject(history, current.id);
  assert.equal(history[current.id], undefined);
  assert.equal(history[other.id].past.length, 1);
});

test('Wave 2: invalidateCachedCompiledLocalFormats evicts cached compilation matrix on mutation', () => {
  const proj = makeProjectWithTwoGlyphs('cache_inv');
  const fakeMatrix = {
    otf: {},
    ttf: {},
    woff: {},
    woff2: {},
  } as unknown as CompiledLocalFormatMatrix;

  setCachedCompiledLocalFormats(proj, {}, fakeMatrix);
  assert.equal(getCachedCompiledLocalFormats(proj, {}), fakeMatrix);

  invalidateCachedCompiledLocalFormats(proj);
  assert.equal(getCachedCompiledLocalFormats(proj, {}), null);
});

