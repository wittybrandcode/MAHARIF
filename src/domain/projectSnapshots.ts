import { ProjectSnapshotSchema } from './schemas';
import type { FontProject, ProjectSnapshot, ProjectSnapshotReason } from './types';

export const MAX_SNAPSHOTS_PER_PROJECT = 10;

function generateSnapshotId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `snap_${crypto.randomUUID()}`;
  }
  return `snap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createProjectSnapshotRecord(
  project: FontProject,
  label: string,
  reason: ProjectSnapshotReason = 'manual',
): ProjectSnapshot {
  const trimmed = label.trim() || 'Manual Restore Point';
  const cloned = structuredClone(project);
  for (const glyph of cloned.glyphs) {
    if (glyph.asset && glyph.asset.rawSvg.length > 0) {
      glyph.asset.rawSvg = '';
    }
  }
  const outlinedCount = cloned.glyphs.filter(
    (g) => g.asset !== null && g.asset.normalizedPathData.length > 0,
  ).length;

  return {
    id: generateSnapshotId(),
    projectId: cloned.id,
    createdAt: new Date().toISOString(),
    label: trimmed.slice(0, 120),
    reason,
    glyphCount: cloned.glyphs.length,
    outlinedCount,
    kerningPairCount: cloned.kerningPairs.length,
    project: cloned,
  };
}

export function pruneSnapshotsForProject(
  snapshots: ProjectSnapshot[],
  maxSnapshots = MAX_SNAPSHOTS_PER_PROJECT,
): ProjectSnapshot[] {
  const limit = Math.max(1, Math.floor(maxSnapshots));
  return [...snapshots]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export function buildRestoreProjectFromSnapshot(snapshot: ProjectSnapshot): FontProject {
  const cloned = structuredClone(snapshot.project);
  cloned.id = snapshot.projectId;
  cloned.updatedAt = new Date().toISOString();
  return cloned;
}

export function validateStoredSnapshot(raw: unknown): ProjectSnapshot | null {
  const parsed = ProjectSnapshotSchema.safeParse(raw);
  return parsed.success ? (parsed.data as ProjectSnapshot) : null;
}
