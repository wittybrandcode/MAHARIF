import { buildGlyphLookupMap, glyphHasResolvedArtwork } from './componentResolver';
import { ProjectSnapshotSchema } from './schemas';
import { migrateProjectPayload } from './serialization';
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
  const glyphsById = buildGlyphLookupMap(cloned.glyphs);
  const outlinedCount = cloned.glyphs.filter((g) => glyphHasResolvedArtwork(g, glyphsById)).length;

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
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  let candidate: unknown = raw;
  if (record.project && typeof record.project === 'object') {
    try {
      const { migrated } = migrateProjectPayload(record.project);
      candidate = {
        ...record,
        project: migrated,
      };
    } catch {
      return null;
    }
  }
  const parsed = ProjectSnapshotSchema.safeParse(candidate);
  return parsed.success ? (parsed.data as ProjectSnapshot) : null;
}
