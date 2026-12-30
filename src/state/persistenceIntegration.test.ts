import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeMftPackage, parseAnyProjectFile } from '../domain/mftPackage';
import { resolveAutosaveSchedulingAction } from '../domain/pendingSaveGuard';
import { createStarterProject, duplicateFontProject } from '../domain/projectFactory';
import {
  buildRestoreProjectFromSnapshot,
  createProjectSnapshotRecord,
} from '../domain/projectSnapshots';
import { createSampleDemoFontProject } from '../domain/starterSampleProject';
import type { FontProject } from '../domain/types';
import { generateVariableMastersFromSpines } from '../domain/variable/spineMasterGenerator';
import type { WorkspaceHistoryState, WorkspaceSnapshot } from '../domain/workspaceEngine';
import { MemoryProjectRepository } from '../persistence/projectRepository';
import {
  applyWorkspaceSnapshotToProject,
  canPersistOrMutateProject,
  clearProjectHistoryForProject,
  clearProjectWorkspaceHistoryMap,
  pushProjectHistoryEntry,
  pushWorkspaceHistoryRecord,
  redoWorkspaceHistoryRecord,
  resolveFallbackActiveProjectAfterDelete,
  stepRedoProjectHistory,
  stepUndoProjectHistory,
  undoWorkspaceHistoryRecord,
  type ProjectHistoryStack,
} from './storeStateDecisions';

function captureWorkspaceSnapshot(project: FontProject, glyphId: string): WorkspaceSnapshot {
  const glyph = project.glyphs.find((g) => g.id === glyphId);
  assert.ok(glyph, `Expected glyph ${glyphId} to exist`);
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

test('Undo/Redo isolation: Workspace canvas edits never pollute Project Undo stack (Metrics, Kerning, Anchors, Variable Font)', () => {
  let project = createSampleDemoFontProject();
  const targetGlyph = project.glyphs.find((g) => g.asset !== null);
  assert.ok(targetGlyph, 'Sample project should have outlined glyphs');

  let projectHistory: Record<string, ProjectHistoryStack> = {};
  let workspaceHistory: Record<string, WorkspaceHistoryState> = {};

  // 1. Project-level edit #1: Vertical Metrics (ascender 800 -> 880)
  const beforeMetrics = project;
  projectHistory = pushProjectHistoryEntry(projectHistory, project.id, {
    label: 'Update global metrics',
    beforeProject: beforeMetrics,
    timestamp: 1000,
  });
  project = {
    ...project,
    metrics: { ...project.metrics, ascender: 880 },
  };

  // 2. Project-level edit #2: Kerning pair
  const beforeKerning = project;
  projectHistory = pushProjectHistoryEntry(projectHistory, project.id, {
    label: 'Update kerning pairs',
    beforeProject: beforeKerning,
    timestamp: 2500,
  });
  project = {
    ...project,
    kerningPairs: [
      ...project.kerningPairs,
      {
        id: 'kp_test',
        rightGlyph: targetGlyph.productionName,
        leftGlyph: targetGlyph.productionName,
        value: -45,
      },
    ],
  };

  // 3. Project-level edit #3: Variable Font master sync
  const beforeVariable = project;
  const syncedVar = generateVariableMastersFromSpines(project);
  projectHistory = pushProjectHistoryEntry(projectHistory, project.id, {
    label: 'Sync Variable Font masters',
    beforeProject: beforeVariable,
    timestamp: 4000,
  });
  project = {
    ...project,
    variableFont: syncedVar.variableFont,
  };

  // 4. Workspace-only canvas edit (isolated from projectHistory!)
  const wsBefore = captureWorkspaceSnapshot(project, targetGlyph.id);
  workspaceHistory = pushWorkspaceHistoryRecord(
    workspaceHistory,
    project.id,
    targetGlyph.id,
    wsBefore,
  );
  const originalAdvance = targetGlyph.metrics.advanceWidth;
  project = {
    ...project,
    glyphs: project.glyphs.map((g) =>
      g.id === targetGlyph.id
        ? { ...g, metrics: { ...g.metrics, advanceWidth: originalAdvance + 120 } }
        : g,
    ),
  };

  // Assert Project stack has exactly 3 entries and NONE of them is the workspace edit
  assert.equal(projectHistory[project.id].past.length, 3);
  assert.equal(projectHistory[project.id].past[2].label, 'Sync Variable Font masters');

  // 5. Workspace Undo reverts ONLY the glyph canvas edit, preserving Metrics, Kerning, and Variable Font
  const wsUndo = undoWorkspaceHistoryRecord(
    workspaceHistory,
    project.id,
    targetGlyph.id,
    captureWorkspaceSnapshot(project, targetGlyph.id),
  );
  assert.ok(wsUndo.restored);
  workspaceHistory = wsUndo.nextHistoryByKey;
  project = applyWorkspaceSnapshotToProject(project, wsUndo.restored);

  const restoredGlyphAfterWsUndo = project.glyphs.find((g) => g.id === targetGlyph.id)!;
  assert.equal(restoredGlyphAfterWsUndo.metrics.advanceWidth, originalAdvance);
  assert.equal(project.metrics.ascender, 880);
  assert.ok(project.kerningPairs.some((p) => p.id === 'kp_test'));
  assert.ok(project.variableFont);

  // 6. Project Undo reverts Variable Font, then Kerning, then Metrics in order,
  //    and clearing stale workspace history on project undo prevents stale canvas resurrection.
  const undoVar = stepUndoProjectHistory(projectHistory, project.id, project);
  assert.ok(undoVar.restoredProject);
  projectHistory = undoVar.nextHistoryByProject;
  project = undoVar.restoredProject;
  workspaceHistory = clearProjectWorkspaceHistoryMap(workspaceHistory, project.id);
  assert.equal(Object.keys(workspaceHistory).length, 0);

  const undoKern = stepUndoProjectHistory(projectHistory, project.id, project);
  assert.ok(undoKern.restoredProject);
  projectHistory = undoKern.nextHistoryByProject;
  project = undoKern.restoredProject;
  assert.equal(project.kerningPairs.some((p) => p.id === 'kp_test'), false);

  const undoMetrics = stepUndoProjectHistory(projectHistory, project.id, project);
  assert.ok(undoMetrics.restoredProject);
  projectHistory = undoMetrics.nextHistoryByProject;
  project = undoMetrics.restoredProject;
  assert.equal(project.metrics.ascender, beforeMetrics.metrics.ascender);

  // 7. Project Redo replays Metrics cleanly
  const redoMetrics = stepRedoProjectHistory(projectHistory, project.id, project);
  assert.ok(redoMetrics.restoredProject);
  assert.equal(redoMetrics.restoredProject.metrics.ascender, 880);
});

test('Rapid consecutive Workspace Undo/Redo maintains strict history fidelity without losing steps', () => {
  let project = createSampleDemoFontProject();
  const glyph = project.glyphs.find((g) => g.asset !== null)!;
  const baseWidth = glyph.metrics.advanceWidth;

  let history: Record<string, WorkspaceHistoryState> = {};

  for (const delta of [20, 40, 60]) {
    history = pushWorkspaceHistoryRecord(
      history,
      project.id,
      glyph.id,
      captureWorkspaceSnapshot(project, glyph.id),
    );
    project = {
      ...project,
      glyphs: project.glyphs.map((g) =>
        g.id === glyph.id ? { ...g, metrics: { ...g.metrics, advanceWidth: baseWidth + delta } } : g,
      ),
    };
  }

  assert.equal(project.glyphs.find((g) => g.id === glyph.id)!.metrics.advanceWidth, baseWidth + 60);

  // 3 rapid back-to-back undos
  for (const expectedWidth of [baseWidth + 40, baseWidth + 20, baseWidth]) {
    const res = undoWorkspaceHistoryRecord(
      history,
      project.id,
      glyph.id,
      captureWorkspaceSnapshot(project, glyph.id),
    );
    assert.ok(res.restored);
    history = res.nextHistoryByKey;
    project = applyWorkspaceSnapshotToProject(project, res.restored);
    assert.equal(project.glyphs.find((g) => g.id === glyph.id)!.metrics.advanceWidth, expectedWidth);
  }

  // 2 rapid back-to-back redos
  for (const expectedWidth of [baseWidth + 20, baseWidth + 40]) {
    const res = redoWorkspaceHistoryRecord(
      history,
      project.id,
      glyph.id,
      captureWorkspaceSnapshot(project, glyph.id),
    );
    assert.ok(res.restored);
    history = res.nextHistoryByKey;
    project = applyWorkspaceSnapshotToProject(project, res.restored);
    assert.equal(project.glyphs.find((g) => g.id === glyph.id)!.metrics.advanceWidth, expectedWidth);
  }
});

test('Snapshot create -> mutate -> restore with auto safety backup recovers data and clears stale workspace history', async () => {
  const repo = new MemoryProjectRepository();
  const initialProject = createSampleDemoFontProject();
  await repo.saveProject(initialProject);

  // Create manual baseline snapshot
  const baselineSnap = createProjectSnapshotRecord(initialProject, 'Baseline v1', 'manual');
  await repo.saveSnapshot(baselineSnap);

  // Mutate metrics, kerning, and glyph advanceWidth + push workspace history
  const glyph = initialProject.glyphs.find((g) => g.asset !== null)!;
  let workspaceHistory = pushWorkspaceHistoryRecord(
    {},
    initialProject.id,
    glyph.id,
    captureWorkspaceSnapshot(initialProject, glyph.id),
  );
  const mutatedProject: FontProject = {
    ...initialProject,
    metrics: { ...initialProject.metrics, ascender: 940, descender: -310 },
    kerningPairs: [
      {
        id: 'kp_mutated',
        rightGlyph: glyph.productionName,
        leftGlyph: glyph.productionName,
        value: -80,
      },
    ],
    glyphs: initialProject.glyphs.map((g) =>
      g.id === glyph.id ? { ...g, metrics: { ...g.metrics, advanceWidth: 999 } } : g,
    ),
  };
  await repo.saveProject(mutatedProject);

  // Save auto safety backup before restore (exact flow of useSnapshotActions.restoreSnapshot)
  const safetyBackup = createProjectSnapshotRecord(
    mutatedProject,
    'Auto backup before restoring "Baseline v1"',
    'auto_before_restore',
  );
  const keptSnapshots = await repo.saveSnapshot(safetyBackup);
  assert.equal(keptSnapshots.length, 2);

  // Restore baseline snapshot and persist
  const restored = buildRestoreProjectFromSnapshot(baselineSnap);
  await repo.saveProject(restored);
  workspaceHistory = clearProjectWorkspaceHistoryMap(workspaceHistory, restored.id);

  // Verify repository state and cleared workspace history
  const reloaded = await repo.loadAll();
  const persisted = reloaded.projects.find((p) => p.id === initialProject.id);
  assert.ok(persisted);
  assert.equal(persisted.metrics.ascender, initialProject.metrics.ascender);
  assert.equal(persisted.metrics.descender, initialProject.metrics.descender);
  assert.equal(persisted.kerningPairs.some((p) => p.id === 'kp_mutated'), false);
  assert.equal(
    persisted.glyphs.find((g) => g.id === glyph.id)!.metrics.advanceWidth,
    glyph.metrics.advanceWidth,
  );
  assert.equal(Object.keys(workspaceHistory).length, 0);

  // Verify auto safety backup can restore the mutated state back cleanly
  const restoredFromSafety = buildRestoreProjectFromSnapshot(safetyBackup);
  assert.equal(restoredFromSafety.metrics.ascender, 940);
  assert.equal(restoredFromSafety.glyphs.find((g) => g.id === glyph.id)!.metrics.advanceWidth, 999);
});

test('Project deletion purges repository snapshots, tombstones deferred writes, clears histories, and falls back safely', async () => {
  const repo = new MemoryProjectRepository();
  const projectA = createStarterProject();
  const projectB = duplicateFontProject(projectA, 'Project Beta');
  await repo.saveProject(projectA);
  await repo.saveProject(projectB);
  await repo.saveSnapshot(createProjectSnapshotRecord(projectA, 'A Snap', 'manual'));
  await repo.saveSnapshot(createProjectSnapshotRecord(projectB, 'B Snap', 'manual'));

  const tombstones = new Set<string>();
  let projectHistory = pushProjectHistoryEntry({}, projectA.id, {
    label: 'Edit A',
    beforeProject: projectA,
    timestamp: 1000,
  });
  let workspaceHistory = pushWorkspaceHistoryRecord(
    {},
    projectA.id,
    projectA.glyphs[0].id,
    captureWorkspaceSnapshot(projectA, projectA.glyphs[0].id),
  );

  // Delete active project A
  tombstones.add(projectA.id);
  await repo.deleteProject(projectA.id);
  projectHistory = clearProjectHistoryForProject(projectHistory, projectA.id);
  workspaceHistory = clearProjectWorkspaceHistoryMap(workspaceHistory, projectA.id);

  assert.equal(canPersistOrMutateProject(projectA.id, tombstones), false);
  assert.equal(canPersistOrMutateProject(projectB.id, tombstones), true);
  assert.equal(projectHistory[projectA.id], undefined);
  assert.equal(Object.keys(workspaceHistory).length, 0);

  const snapshotsA = await repo.listSnapshots(projectA.id);
  const snapshotsB = await repo.listSnapshots(projectB.id);
  assert.equal(snapshotsA.length, 0);
  assert.equal(snapshotsB.length, 1);

  const fallback = resolveFallbackActiveProjectAfterDelete(
    [projectA, projectB],
    projectA.id,
    projectA.id,
  );
  assert.equal(fallback.remaining.length, 1);
  assert.equal(fallback.nextActiveProject?.id, projectB.id);
});

test('.mft archive export and re-import round-trip preserves glyphs, metrics, kerning, anchors, guides, and variable font settings', async () => {
  const repo = new MemoryProjectRepository();
  let source = createSampleDemoFontProject();
  const sampleGlyph = source.glyphs.find((g) => g.asset !== null)!;
  const generatedVar = generateVariableMastersFromSpines(source);

  source = {
    ...source,
    metrics: { ...source.metrics, ascender: 865, descender: -245, xHeight: 510 },
    kerningPairs: [
      {
        id: 'kp_mft_1',
        rightGlyph: sampleGlyph.productionName,
        leftGlyph: sampleGlyph.productionName,
        value: -35,
      },
    ],
    userGuides: [
      {
        id: 'g_mft_1',
        orientation: 'horizontal',
        position: 420,
        label: 'Tooth Height',
        locked: false,
        visible: true,
        scope: 'project',
      },
    ],
    glyphs: source.glyphs.map((g) =>
      g.id === sampleGlyph.id
        ? {
            ...g,
            anchors: [
              ...g.anchors,
              { id: 'anc_mft_top', name: 'top', x: 250, y: 740, anchorClass: 'top' },
            ],
          }
        : g,
    ),
    variableFont: generatedVar.variableFont,
  };

  const encoded = encodeMftPackage(source);
  assert.ok(encoded.bytes.byteLength > 200);
  assert.ok(encoded.filename.endsWith('.mft'));

  const parsed = parseAnyProjectFile(encoded.bytes);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.sourceFormat, 'mft');
  await repo.saveProject(parsed.project);
  const loaded = (await repo.loadAll()).projects[0];

  assert.equal(loaded.metadata.familyName, source.metadata.familyName);
  assert.equal(loaded.metrics.ascender, 865);
  assert.equal(loaded.metrics.descender, -245);
  assert.equal(loaded.kerningPairs.length, 1);
  assert.equal(loaded.kerningPairs[0].value, -35);
  assert.equal(loaded.userGuides.length, 1);
  assert.equal(loaded.userGuides[0].position, 420);

  const reimportedGlyph = loaded.glyphs.find((g) => g.id === sampleGlyph.id);
  assert.ok(reimportedGlyph);
  assert.ok(reimportedGlyph.anchors.some((a) => a.id === 'anc_mft_top' && a.y === 740));
  assert.equal(
    reimportedGlyph.asset?.normalizedPathData.length,
    sampleGlyph.asset?.normalizedPathData.length,
  );
  assert.equal(loaded.variableFont?.masters.length, source.variableFont?.masters.length);
});

test('Rapid multi-project switching flushes prior project pending edits in order with zero data loss', async () => {
  const repo = new MemoryProjectRepository();
  const projA = createStarterProject();
  const projB = duplicateFontProject(projA, 'Rapid Switch B');
  await repo.saveProject(projA);
  await repo.saveProject(projB);

  // Simulate debounced pending edit on Project A, then immediate edit on Project B
  let pendingProject: FontProject | null = {
    ...projA,
    metrics: { ...projA.metrics, ascender: 895 },
  };
  const editedB: FontProject = {
    ...projB,
    metrics: { ...projB.metrics, ascender: 915 },
  };

  const action = resolveAutosaveSchedulingAction(pendingProject.id, editedB.id);
  assert.equal(action, 'flush_previous_then_schedule');

  // Flush A before scheduling B
  const prevToFlush = pendingProject;
  pendingProject = editedB;
  await repo.saveProject(prevToFlush);
  await repo.saveProject(pendingProject);

  const { projects } = await repo.loadAll();
  const savedA = projects.find((p) => p.id === projA.id);
  const savedB = projects.find((p) => p.id === projB.id);
  assert.equal(savedA?.metrics.ascender, 895);
  assert.equal(savedB?.metrics.ascender, 915);
});
