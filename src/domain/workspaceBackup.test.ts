import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearAllCompiledLocalFormatCaches,
  getCachedCompiledLocalFormats,
  getCompiledMatrixCacheEntryCount,
  setCachedCompiledLocalFormats,
  type CompiledLocalFormatMatrix,
} from './compiledMatrixCache';
import { createStarterProject } from './projectFactory';
import { createProjectSnapshotRecord } from './projectSnapshots';
import { DEFAULT_STUDIO_PREFERENCES } from './studioPreferences';
import type { FontProject } from './types';
import {
  WORKSPACE_BACKUP_FORMAT,
  computeWorkspaceStorageBreakdown,
  createWorkspaceBackupJson,
  formatBytesCompact,
  parseWorkspaceBackupJson,
  planWorkspaceBackupRestore,
  shouldShowStorageQuotaWarning,
} from './workspaceBackup';
import { MemoryProjectRepository } from '../persistence/projectRepository';

let testProjectSeq = 0;

function makeTestProject(familyName: string, styleName = 'Regular'): FontProject {
  const base = createStarterProject();
  testProjectSeq += 1;
  return {
    ...base,
    id: `test_proj_${testProjectSeq}_${familyName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    metadata: {
      ...base.metadata,
      familyName,
      styleName,
    },
  };
}

test('createWorkspaceBackupJson and parseWorkspaceBackupJson round-trip with SHA-256 verification', async () => {
  const projA = makeTestProject('Noor Studio', 'Regular');
  const snapA = createProjectSnapshotRecord(projA, 'Checkpoint 1', 'manual');

  const built = await createWorkspaceBackupJson({
    projects: [projA],
    snapshots: [snapA],
    preferences: DEFAULT_STUDIO_PREFERENCES,
    exportedAt: '2026-12-21T10:00:00.000Z',
  });

  assert.equal(built.envelope.format, WORKSPACE_BACKUP_FORMAT);
  assert.match(built.envelope.checksumSha256, /^[0-9a-f]{64}$/);
  assert.ok(built.byteLength > 200);

  const parsed = await parseWorkspaceBackupJson(built.json);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.envelope.projects.length, 1);
  assert.equal(parsed.envelope.projects[0].id, projA.id);
  assert.equal(parsed.envelope.snapshots.length, 1);
  assert.equal(parsed.envelope.snapshots[0].id, snapA.id);
  assert.equal(parsed.skippedInvalidProjects, 0);
  assert.equal(parsed.skippedInvalidSnapshots, 0);
});

test('parseWorkspaceBackupJson rejects tampered checksums, prototype pollution, and malformed payloads', async () => {
  const proj = makeTestProject('Tamper Guard', 'Bold');
  const built = await createWorkspaceBackupJson({
    projects: [proj],
    snapshots: [],
    preferences: DEFAULT_STUDIO_PREFERENCES,
  });

  // Tamper with familyName after checksum was computed
  const tampered = built.json.replace('Tamper Guard', 'Tamper Hacked');
  const tamperedRes = await parseWorkspaceBackupJson(tampered);
  assert.equal(tamperedRes.ok, false);

  // Reject prototype-polluting JSON
  const protoRes = await parseWorkspaceBackupJson('{"__proto__":{"polluted":true}}');
  assert.equal(protoRes.ok, false);

  // Reject malformed JSON & empty input
  assert.equal((await parseWorkspaceBackupJson('{bad-json')).ok, false);
  assert.equal((await parseWorkspaceBackupJson('')).ok, false);
});

test('computeWorkspaceStorageBreakdown measures project bytes, snapshots, tracing images, and orphans accurately', () => {
  const projA = makeTestProject('Tracing Heavy', 'Regular');
  const projB = makeTestProject('Light Font', 'Regular');

  // Attach synthetic tracing image dataUrl inside backgroundLayer of one glyph
  const fakeDataUrl = `data:image/png;base64,${'A'.repeat(4096)}`;
  projA.glyphs[0] = {
    ...projA.glyphs[0],
    backgroundLayer: {
      pathData: [],
      visible: true,
      opacity: 0.4,
      tracingImage: {
        dataUrl: fakeDataUrl,
        filename: 'sketch.png',
        naturalWidth: 500,
        naturalHeight: 500,
        x: 0,
        y: 0,
        scale: 1,
        baseWidthUnits: 500,
        opacity: 0.4,
        visible: true,
        locked: false,
        invert: false,
        contrast: 1,
      },
    },
  };

  const snap1 = createProjectSnapshotRecord(projA, 'S1', 'manual');
  const snap2 = createProjectSnapshotRecord(projA, 'S2', 'manual');
  const orphanSnap = {
    ...createProjectSnapshotRecord(projB, 'Orphan', 'manual'),
    projectId: 'deleted_proj_id',
  };

  const breakdown = computeWorkspaceStorageBreakdown([projB, projA], [snap1, snap2, orphanSnap]);
  assert.equal(breakdown.totalProjects, 2);
  assert.equal(breakdown.totalSnapshots, 3);
  assert.equal(breakdown.orphanSnapshotsCount, 1);
  assert.ok(breakdown.orphanSnapshotsBytes > 0);
  // Sorted descending by totalBytes -> projA must appear first
  assert.equal(breakdown.entries[0].projectId, projA.id);
  assert.equal(breakdown.entries[0].snapshotCount, 2);
  assert.equal(breakdown.entries[0].tracingImageCount, 1);
  assert.ok(breakdown.entries[0].tracingImagesBytes >= 4096);
  assert.ok(breakdown.totalEstimatedBytes > breakdown.totalProjectBytes);
});

test('planWorkspaceBackupRestore executes Smart Merge without overwriting colliding IDs and Full Replace cleanly', () => {
  const existing = makeTestProject('Existing Sans', 'Regular');
  const existingSnap = createProjectSnapshotRecord(existing, 'Current Snap', 'manual');

  const collidingBackup = structuredClone(existing);
  const collidingBackupSnap = {
    ...createProjectSnapshotRecord(collidingBackup, 'Backup Snap', 'manual'),
    id: existingSnap.id, // Also force snapshot ID collision
  };
  const brandNewBackup = makeTestProject('Fresh Kufi', 'Bold');

  const mergePlan = planWorkspaceBackupRestore({
    strategy: 'merge',
    existingProjects: [existing],
    existingSnapshots: [existingSnap],
    backupProjects: [collidingBackup, brandNewBackup],
    backupSnapshots: [collidingBackupSnap],
    backupPreferences: DEFAULT_STUDIO_PREFERENCES,
  });

  assert.equal(mergePlan.replaceAllExisting, false);
  assert.equal(mergePlan.summary.addedProjects, 2);
  assert.equal(mergePlan.summary.renamedProjects, 1);
  assert.equal(mergePlan.summary.addedSnapshots, 1);

  const clonedProj = mergePlan.projectsToSave[0];
  assert.notEqual(clonedProj.id, existing.id);
  assert.ok(clonedProj.metadata.familyName.includes('(Backup)'));

  const remappedSnap = mergePlan.snapshotsToSave[0];
  assert.equal(remappedSnap.projectId, clonedProj.id);
  assert.notEqual(remappedSnap.id, existingSnap.id);

  // Full Replace plan
  const replacePlan = planWorkspaceBackupRestore({
    strategy: 'replace',
    existingProjects: [existing],
    existingSnapshots: [existingSnap],
    backupProjects: [brandNewBackup],
    backupSnapshots: [],
    backupPreferences: DEFAULT_STUDIO_PREFERENCES,
    restorePreferences: false,
  });

  assert.equal(replacePlan.replaceAllExisting, true);
  assert.equal(replacePlan.projectsToSave.length, 1);
  assert.equal(replacePlan.summary.replacedProjects, 1);
  assert.equal(replacePlan.preferencesToApply, null);
});

test('ProjectRepository supports listAllSnapshots, getStorageBreakdown, pruneAllSnapshots, and applyWorkspaceRestorePlan', async () => {
  const repo = new MemoryProjectRepository();
  const projA = makeTestProject('Repo Font A', 'Regular');
  const projB = makeTestProject('Repo Font B', 'Bold');

  await repo.saveProject(projA);
  await repo.saveProject(projB);

  const s1 = {
    ...createProjectSnapshotRecord(projA, 'Oldest', 'manual'),
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  const s2 = {
    ...createProjectSnapshotRecord(projA, 'Middle', 'manual'),
    createdAt: '2026-01-02T00:00:00.000Z',
  };
  const s3 = {
    ...createProjectSnapshotRecord(projA, 'Newest', 'manual'),
    createdAt: '2026-01-03T00:00:00.000Z',
  };
  await repo.saveSnapshot(s1, 10);
  await repo.saveSnapshot(s2, 10);
  await repo.saveSnapshot(s3, 10);

  const allBefore = await repo.listAllSnapshots();
  assert.equal(allBefore.length, 3);

  const breakdown = await repo.getStorageBreakdown();
  assert.equal(breakdown.totalProjects, 2);
  assert.equal(breakdown.totalSnapshots, 3);

  // Prune to keep latest 1 per project -> deletes 2 older snapshots
  const pruned = await repo.pruneAllSnapshots(1);
  assert.equal(pruned.deletedCount, 2);
  assert.equal(pruned.remainingCount, 1);

  const remaining = await repo.listAllSnapshots();
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].label, 'Newest');

  // Apply Smart Merge restore plan with colliding projA
  const mergePlan = planWorkspaceBackupRestore({
    strategy: 'merge',
    existingProjects: [projA, projB],
    existingSnapshots: remaining,
    backupProjects: [projA],
    backupSnapshots: [s3],
    backupPreferences: DEFAULT_STUDIO_PREFERENCES,
  });
  await repo.applyWorkspaceRestorePlan(mergePlan);
  const afterMerge = await repo.loadAll();
  assert.equal(afterMerge.projects.length, 3);
  assert.equal((await repo.listAllSnapshots()).length, 2);

  // Apply Full Replace plan with only projB
  const replacePlan = planWorkspaceBackupRestore({
    strategy: 'replace',
    existingProjects: afterMerge.projects,
    existingSnapshots: await repo.listAllSnapshots(),
    backupProjects: [projB],
    backupSnapshots: [],
    backupPreferences: DEFAULT_STUDIO_PREFERENCES,
  });
  await repo.applyWorkspaceRestorePlan(replacePlan);
  const afterReplace = await repo.loadAll();
  assert.equal(afterReplace.projects.length, 1);
  assert.equal(afterReplace.projects[0].id, projB.id);
  assert.equal((await repo.listAllSnapshots()).length, 0);
});

test('Quota warning threshold, byte formatting, and compile matrix cache clear work accurately', () => {
  assert.equal(shouldShowStorageQuotaWarning(null, 1000), false);
  assert.equal(shouldShowStorageQuotaWarning(799, 1000), false);
  assert.equal(shouldShowStorageQuotaWarning(800, 1000), true);
  assert.equal(shouldShowStorageQuotaWarning(950, 1000), true);

  assert.equal(formatBytesCompact(0), '0 B');
  assert.equal(formatBytesCompact(512), '512 B');
  assert.equal(formatBytesCompact(2048), '2.0 KB');
  assert.equal(formatBytesCompact(2 * 1024 * 1024), '2.00 MB');

  clearAllCompiledLocalFormatCaches();
  const proj = makeTestProject('Cache Test', 'Regular');
  const fakeMatrix = {} as CompiledLocalFormatMatrix;
  setCachedCompiledLocalFormats(proj, {}, fakeMatrix);
  assert.equal(getCompiledMatrixCacheEntryCount(), 1);
  assert.equal(getCachedCompiledLocalFormats(proj, {}), fakeMatrix);

  const cleared = clearAllCompiledLocalFormatCaches();
  assert.equal(cleared, 1);
  assert.equal(getCompiledMatrixCacheEntryCount(), 0);
  assert.equal(getCachedCompiledLocalFormats(proj, {}), null);
});
