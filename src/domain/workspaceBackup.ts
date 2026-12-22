import { z } from 'zod';
import { validateStoredSnapshot } from './projectSnapshots';
import { validateStoredProject } from './serialization';
import {
  parseStudioPreferences,
  type StudioPreferences,
} from './studioPreferences';
import type { FontProject, ProjectSnapshot } from './types';

export const WORKSPACE_BACKUP_FORMAT = 'maharif-workspace-backup' as const;
export const WORKSPACE_BACKUP_SCHEMA_VERSION = 1 as const;
export const WORKSPACE_BACKUP_FILE_EXTENSION = '.maharif-backup' as const;
export const STORAGE_QUOTA_WARNING_RATIO = 0.8;

export type WorkspaceRestoreStrategy = 'merge' | 'replace';

export interface WorkspaceBackupEnvelope {
  format: typeof WORKSPACE_BACKUP_FORMAT;
  schemaVersion: typeof WORKSPACE_BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  checksumSha256: string;
  preferences: StudioPreferences;
  projects: FontProject[];
  snapshots: ProjectSnapshot[];
}

export interface ProjectStorageBreakdownEntry {
  projectId: string;
  familyName: string;
  styleName: string;
  archived: boolean;
  updatedAt: string;
  projectBytes: number;
  tracingImagesBytes: number;
  tracingImageCount: number;
  snapshotCount: number;
  snapshotsBytes: number;
  totalBytes: number;
}

export interface WorkspaceStorageBreakdown {
  totalProjects: number;
  totalSnapshots: number;
  totalProjectBytes: number;
  totalSnapshotsBytes: number;
  totalTracingImagesBytes: number;
  totalEstimatedBytes: number;
  orphanSnapshotsCount: number;
  orphanSnapshotsBytes: number;
  entries: ProjectStorageBreakdownEntry[];
}

export interface ParsedWorkspaceBackup {
  ok: true;
  envelope: WorkspaceBackupEnvelope;
  skippedInvalidProjects: number;
  skippedInvalidSnapshots: number;
}

export interface ParsedWorkspaceBackupError {
  ok: false;
  errorEn: string;
  errorAr: string;
}

export type ParseWorkspaceBackupResult =
  | ParsedWorkspaceBackup
  | ParsedWorkspaceBackupError;

export interface WorkspaceRestorePlan {
  strategy: WorkspaceRestoreStrategy;
  projectsToSave: FontProject[];
  snapshotsToSave: ProjectSnapshot[];
  replaceAllExisting: boolean;
  preferencesToApply: StudioPreferences | null;
  summary: {
    addedProjects: number;
    renamedProjects: number;
    addedSnapshots: number;
    replacedProjects: number;
  };
}

const WorkspaceBackupRawSchema = z.object({
  format: z.literal(WORKSPACE_BACKUP_FORMAT),
  schemaVersion: z.literal(WORKSPACE_BACKUP_SCHEMA_VERSION),
  exportedAt: z.string().min(1),
  checksumSha256: z.string().regex(/^[0-9a-f]{64}$/i),
  preferences: z.unknown(),
  projects: z.array(z.unknown()),
  snapshots: z.array(z.unknown()),
});

const textEncoder = new TextEncoder();

function estimateUtf8ByteLength(value: unknown): number {
  try {
    return textEncoder.encode(JSON.stringify(value)).byteLength;
  } catch {
    return 0;
  }
}

function hasUnsafePrototypeKey(rawJson: string): boolean {
  return /"(?:__proto__|constructor|prototype)"\s*:/.test(rawJson);
}

export async function computeSha256Hex(text: string): Promise<string> {
  const bytes = textEncoder.encode(text);
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto SHA-256 is unavailable in this environment.');
  }
  const digest = await subtle.digest('SHA-256', bytes);
  const hashArray = Array.from(new Uint8Array(digest));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function buildCanonicalChecksumPayload(payload: {
  format: typeof WORKSPACE_BACKUP_FORMAT;
  schemaVersion: typeof WORKSPACE_BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  preferences: unknown;
  projects: unknown[];
  snapshots: unknown[];
}): string {
  return JSON.stringify({
    format: payload.format,
    schemaVersion: payload.schemaVersion,
    exportedAt: payload.exportedAt,
    preferences: payload.preferences,
    projects: payload.projects,
    snapshots: payload.snapshots,
  });
}

/**
 * Serializes all studio projects, snapshots, and preferences into a checksummed
 * `.maharif-backup` JSON archive.
 */
export async function createWorkspaceBackupJson(input: {
  projects: readonly FontProject[];
  snapshots: readonly ProjectSnapshot[];
  preferences: StudioPreferences;
  exportedAt?: string;
}): Promise<{ json: string; envelope: WorkspaceBackupEnvelope; byteLength: number }> {
  const exportedAt = input.exportedAt ?? new Date().toISOString();
  const projects = input.projects.map((p) => structuredClone(p));
  const snapshots = input.snapshots.map((s) => structuredClone(s));
  const preferences = parseStudioPreferences(input.preferences);

  const canonical = buildCanonicalChecksumPayload({
    format: WORKSPACE_BACKUP_FORMAT,
    schemaVersion: WORKSPACE_BACKUP_SCHEMA_VERSION,
    exportedAt,
    preferences,
    projects,
    snapshots,
  });

  const checksumSha256 = await computeSha256Hex(canonical);
  const envelope: WorkspaceBackupEnvelope = {
    format: WORKSPACE_BACKUP_FORMAT,
    schemaVersion: WORKSPACE_BACKUP_SCHEMA_VERSION,
    exportedAt,
    checksumSha256,
    preferences,
    projects,
    snapshots,
  };

  const json = JSON.stringify(envelope, null, 2);
  return {
    json,
    envelope,
    byteLength: textEncoder.encode(json).byteLength,
  };
}

/**
 * Validates, verifies SHA-256 integrity, and parses a `.maharif-backup` JSON file.
 */
export async function parseWorkspaceBackupJson(
  rawText: string,
): Promise<ParseWorkspaceBackupResult> {
  if (!rawText || !rawText.trim()) {
    return {
      ok: false,
      errorEn: 'Backup file is empty.',
      errorAr: 'ملف النسخة الاحتياطية فارغ.',
    };
  }

  if (hasUnsafePrototypeKey(rawText)) {
    return {
      ok: false,
      errorEn: 'Backup file contains forbidden prototype keys and was rejected for safety.',
      errorAr: 'يحتوي ملف النسخة الاحتياطية على مفاتيح غير آمنة وتم رفضه لحماية التطبيق.',
    };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      errorEn: 'Backup file is not valid JSON.',
      errorAr: 'ملف النسخة الاحتياطية ليس بصيغة JSON صالحة.',
    };
  }

  const schemaRes = WorkspaceBackupRawSchema.safeParse(parsedRaw);
  if (!schemaRes.success) {
    return {
      ok: false,
      errorEn: 'Unrecognized or incompatible MAHARIF workspace backup format.',
      errorAr: 'صيغة ملف النسخة الاحتياطية غير معروفة أو غير متوافقة مع محارف.',
    };
  }

  const rawData = schemaRes.data;
  const canonical = buildCanonicalChecksumPayload({
    format: rawData.format,
    schemaVersion: rawData.schemaVersion,
    exportedAt: rawData.exportedAt,
    preferences: rawData.preferences,
    projects: rawData.projects,
    snapshots: rawData.snapshots,
  });

  const computedChecksum = await computeSha256Hex(canonical);
  if (computedChecksum.toLowerCase() !== rawData.checksumSha256.toLowerCase()) {
    return {
      ok: false,
      errorEn: 'Backup integrity check failed (SHA-256 checksum mismatch). The file may be corrupted or modified.',
      errorAr: 'فشل فحص سلامة النسخة الاحتياطية (تطابق SHA-256 غير صحيح). قد يكون الملف تالفاً أو معدّلاً.',
    };
  }

  const validProjects: FontProject[] = [];
  let skippedInvalidProjects = 0;
  for (const rawProj of rawData.projects) {
    const validated = validateStoredProject(rawProj);
    if (validated) {
      validProjects.push(validated);
    } else {
      skippedInvalidProjects += 1;
    }
  }

  const validProjectIds = new Set(validProjects.map((p) => p.id));
  const validSnapshots: ProjectSnapshot[] = [];
  let skippedInvalidSnapshots = 0;
  for (const rawSnap of rawData.snapshots) {
    const validated = validateStoredSnapshot(rawSnap);
    if (validated && validProjectIds.has(validated.projectId)) {
      validSnapshots.push(validated);
    } else {
      skippedInvalidSnapshots += 1;
    }
  }

  const preferences = parseStudioPreferences(rawData.preferences);

  return {
    ok: true,
    envelope: {
      format: WORKSPACE_BACKUP_FORMAT,
      schemaVersion: WORKSPACE_BACKUP_SCHEMA_VERSION,
      exportedAt: rawData.exportedAt,
      checksumSha256: computedChecksum,
      preferences,
      projects: validProjects,
      snapshots: validSnapshots,
    },
    skippedInvalidProjects,
    skippedInvalidSnapshots,
  };
}

/**
 * Estimates local storage usage per project, including snapshots and embedded glyph tracing images.
 */
export function computeWorkspaceStorageBreakdown(
  projects: readonly FontProject[],
  snapshots: readonly ProjectSnapshot[],
): WorkspaceStorageBreakdown {
  const snapshotsByProject = new Map<string, ProjectSnapshot[]>();
  const projectIds = new Set(projects.map((p) => p.id));
  let orphanSnapshotsCount = 0;
  let orphanSnapshotsBytes = 0;

  for (const snap of snapshots) {
    if (!projectIds.has(snap.projectId)) {
      orphanSnapshotsCount += 1;
      orphanSnapshotsBytes += estimateUtf8ByteLength(snap);
      continue;
    }
    const list = snapshotsByProject.get(snap.projectId) ?? [];
    list.push(snap);
    snapshotsByProject.set(snap.projectId, list);
  }

  let totalProjectBytes = 0;
  let totalSnapshotsBytes = orphanSnapshotsBytes;
  let totalTracingImagesBytes = 0;

  const entries: ProjectStorageBreakdownEntry[] = projects.map((project) => {
    const projectBytes = estimateUtf8ByteLength(project);
    let tracingImagesBytes = 0;
    let tracingImageCount = 0;

    for (const glyph of project.glyphs) {
      const dataUrl = glyph.backgroundLayer?.tracingImage?.dataUrl;
      if (dataUrl && dataUrl.length > 0) {
        tracingImageCount += 1;
        tracingImagesBytes += textEncoder.encode(dataUrl).byteLength;
      }
    }

    const projectSnaps = snapshotsByProject.get(project.id) ?? [];
    let snapshotsBytes = 0;
    for (const snap of projectSnaps) {
      snapshotsBytes += estimateUtf8ByteLength(snap);
    }

    totalProjectBytes += projectBytes;
    totalSnapshotsBytes += snapshotsBytes;
    totalTracingImagesBytes += tracingImagesBytes;

    return {
      projectId: project.id,
      familyName: project.metadata.familyName,
      styleName: project.metadata.styleName,
      archived: Boolean(project.archived),
      updatedAt: project.updatedAt,
      projectBytes,
      tracingImagesBytes,
      tracingImageCount,
      snapshotCount: projectSnaps.length,
      snapshotsBytes,
      totalBytes: projectBytes + snapshotsBytes,
    };
  });

  entries.sort((a, b) => b.totalBytes - a.totalBytes);

  return {
    totalProjects: projects.length,
    totalSnapshots: snapshots.length,
    totalProjectBytes,
    totalSnapshotsBytes,
    totalTracingImagesBytes,
    totalEstimatedBytes: totalProjectBytes + totalSnapshotsBytes,
    orphanSnapshotsCount,
    orphanSnapshotsBytes,
    entries,
  };
}

function allocateUniqueId(base: string, taken: Set<string>, suffixPrefix: string): string {
  if (!taken.has(base)) {
    taken.add(base);
    return base;
  }
  let counter = 1;
  let candidate = `${base}_${suffixPrefix}${counter}`;
  while (taken.has(candidate)) {
    counter += 1;
    candidate = `${base}_${suffixPrefix}${counter}`;
  }
  taken.add(candidate);
  return candidate;
}

/**
 * Plans a safe workspace restore using either:
 * - `merge` (Smart Merge): keeps all existing projects untouched and renames colliding IDs
 * - `replace` (Full Replace): replaces all workspace projects & snapshots with backup contents
 */
export function planWorkspaceBackupRestore(params: {
  strategy: WorkspaceRestoreStrategy;
  existingProjects: readonly FontProject[];
  existingSnapshots: readonly ProjectSnapshot[];
  backupProjects: readonly FontProject[];
  backupSnapshots: readonly ProjectSnapshot[];
  backupPreferences: StudioPreferences;
  restorePreferences?: boolean;
}): WorkspaceRestorePlan {
  const {
    strategy,
    existingProjects,
    existingSnapshots,
    backupProjects,
    backupSnapshots,
    backupPreferences,
    restorePreferences = true,
  } = params;

  const preferencesToApply = restorePreferences ? parseStudioPreferences(backupPreferences) : null;

  if (strategy === 'replace') {
    return {
      strategy: 'replace',
      projectsToSave: backupProjects.map((p) => structuredClone(p)),
      snapshotsToSave: backupSnapshots.map((s) => structuredClone(s)),
      replaceAllExisting: true,
      preferencesToApply,
      summary: {
        addedProjects: backupProjects.length,
        renamedProjects: 0,
        addedSnapshots: backupSnapshots.length,
        replacedProjects: existingProjects.length,
      },
    };
  }

  // Smart Merge: never overwrite an existing project ID
  const takenProjectIds = new Set(existingProjects.map((p) => p.id));
  const takenSnapshotIds = new Set(existingSnapshots.map((s) => s.id));
  const remappedProjectIds = new Map<string, string>();

  const projectsToSave: FontProject[] = [];
  let renamedProjects = 0;

  for (const srcProject of backupProjects) {
    const cloned = structuredClone(srcProject);
    const hadCollision = takenProjectIds.has(cloned.id);
    const finalId = allocateUniqueId(cloned.id, takenProjectIds, 'bk');
    remappedProjectIds.set(srcProject.id, finalId);

    if (hadCollision) {
      renamedProjects += 1;
      cloned.id = finalId;
      if (!cloned.metadata.familyName.includes('(Backup)')) {
        cloned.metadata.familyName = `${cloned.metadata.familyName} (Backup)`.slice(0, 64);
      }
    }
    projectsToSave.push(cloned);
  }

  const snapshotsToSave: ProjectSnapshot[] = [];
  for (const srcSnap of backupSnapshots) {
    const targetProjectId = remappedProjectIds.get(srcSnap.projectId);
    if (!targetProjectId) continue;
    const clonedSnap = structuredClone(srcSnap);
    clonedSnap.id = allocateUniqueId(clonedSnap.id, takenSnapshotIds, 'bk');
    clonedSnap.projectId = targetProjectId;
    if (clonedSnap.project) {
      clonedSnap.project.id = targetProjectId;
    }
    snapshotsToSave.push(clonedSnap);
  }

  return {
    strategy: 'merge',
    projectsToSave,
    snapshotsToSave,
    replaceAllExisting: false,
    preferencesToApply,
    summary: {
      addedProjects: projectsToSave.length,
      renamedProjects,
      addedSnapshots: snapshotsToSave.length,
      replacedProjects: 0,
    },
  };
}

export function shouldShowStorageQuotaWarning(
  usageBytes: number | null,
  quotaBytes: number | null,
): boolean {
  if (usageBytes === null || quotaBytes === null || quotaBytes <= 0) {
    return false;
  }
  return usageBytes / quotaBytes >= STORAGE_QUOTA_WARNING_RATIO;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb < 10 ? 2 : 1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}
