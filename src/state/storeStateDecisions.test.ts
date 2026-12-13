import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGlyphLookupMap } from '../domain/componentResolver';
import { createStarterProject } from '../domain/projectFactory';
import { createProjectSnapshotRecord } from '../domain/projectSnapshots';
import type { FontProject } from '../domain/types';
import type { WorkspaceSnapshot } from '../domain/workspaceEngine';
import {
  applyWorkspaceSnapshotToProject,
  canPersistOrMutateProject,
  clearProjectWorkspaceHistoryMap,
  getModifiedGlyphIdsForProject,
  pushWorkspaceHistoryRecord,
  redoWorkspaceHistoryRecord,
  removeOwnArtworkFromGlyph,
  resolveFallbackActiveProjectAfterDelete,
  shouldLoadSnapshotsForProject,
  undoWorkspaceHistoryRecord,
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
