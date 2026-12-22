import {
  MAX_SNAPSHOTS_PER_PROJECT,
  pruneSnapshotsForProject,
  validateStoredSnapshot,
} from '../domain/projectSnapshots';
import { validateStoredProject } from '../domain/serialization';
import type { FontProject, ProjectSnapshot } from '../domain/types';
import {
  computeWorkspaceStorageBreakdown,
  type WorkspaceRestorePlan,
  type WorkspaceStorageBreakdown,
} from '../domain/workspaceBackup';

const DB_NAME = 'arabic_font_studio_db';
const DB_VERSION = 2;
const STORE_PROJECTS = 'projects';
const STORE_META = 'meta';
const STORE_SNAPSHOTS = 'maharif_snapshots';
const LOCAL_FALLBACK_KEY = 'arabic_font_studio_projects_v1';
const LOCAL_META_KEY = 'arabic_font_studio_meta_v1';
const LOCAL_SNAPSHOTS_KEY = 'maharif_project_snapshots_v1';

export interface RepositoryMeta {
  lastOpenedProjectId: string | null;
  initialized: boolean;
}

export interface ProjectLoadResult {
  projects: FontProject[];
  meta: RepositoryMeta;
  recoveredCorruptedCount: number;
  storageBackend: 'indexeddb' | 'localstorage' | 'memory';
}

export interface SnapshotPruneSummary {
  deletedCount: number;
  remainingCount: number;
}

export interface ProjectRepository {
  loadAll(): Promise<ProjectLoadResult>;
  saveProject(project: FontProject): Promise<void>;
  deleteProject(projectId: string): Promise<void>;
  saveMeta(meta: RepositoryMeta): Promise<void>;
  listSnapshots(projectId: string): Promise<ProjectSnapshot[]>;
  listAllSnapshots(): Promise<ProjectSnapshot[]>;
  saveSnapshot(snapshot: ProjectSnapshot, maxPerProject?: number): Promise<ProjectSnapshot[]>;
  deleteSnapshot(snapshotId: string): Promise<void>;
  deleteSnapshotsForProject(projectId: string): Promise<void>;
  getStorageBreakdown(): Promise<WorkspaceStorageBreakdown>;
  pruneAllSnapshots(keepLatestPerProject: number): Promise<SnapshotPruneSummary>;
  applyWorkspaceRestorePlan(plan: WorkspaceRestorePlan): Promise<void>;
}

function selectSnapshotsToPrune(
  allSnapshots: readonly ProjectSnapshot[],
  keepLatestPerProject: number,
): { kept: ProjectSnapshot[]; deletedIds: string[] } {
  const limit = Math.max(0, Math.floor(keepLatestPerProject));
  const grouped = new Map<string, ProjectSnapshot[]>();
  for (const snap of allSnapshots) {
    const bucket = grouped.get(snap.projectId) ?? [];
    bucket.push(snap);
    grouped.set(snap.projectId, bucket);
  }
  const kept: ProjectSnapshot[] = [];
  const deletedIds: string[] = [];
  for (const list of grouped.values()) {
    const pruned = limit === 0 ? [] : pruneSnapshotsForProject(list, limit);
    const keptSet = new Set(pruned.map((s) => s.id));
    kept.push(...pruned);
    for (const snap of list) {
      if (!keptSet.has(snap.id)) {
        deletedIds.push(snap.id);
      }
    }
  }
  return { kept, deletedIds };
}

function hasIndexedDB(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

let sharedDbPromise: Promise<IDBDatabase> | null = null;

export function resetIndexedDbConnectionCache(): void {
  sharedDbPromise = null;
}

function openDatabase(): Promise<IDBDatabase> {
  if (sharedDbPromise) {
    return sharedDbPromise;
  }

  sharedDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
        const snapshotStore = db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'id' });
        snapshotStore.createIndex('by_projectId', 'projectId', { unique: false });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        sharedDbPromise = null;
        db.close();
      };
      db.onclose = () => {
        sharedDbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      sharedDbPromise = null;
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    };
    request.onblocked = () => {
      sharedDbPromise = null;
      reject(new Error('IndexedDB connection is blocked by another open window'));
    };
  });

  return sharedDbPromise;
}

export const QUOTA_EXCEEDED_USER_MESSAGE =
  'Browser storage quota exceeded (QuotaExceededError). Export your project as .mft or remove unused projects/snapshots to free space.';

export function isQuotaExceededError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { name?: string; code?: number };
  return (
    candidate.name === 'QuotaExceededError' ||
    candidate.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    candidate.code === 22 ||
    candidate.code === 1014
  );
}

export class IndexedDbProjectRepository implements ProjectRepository {
  async loadAll(): Promise<ProjectLoadResult> {
    const db = await openDatabase();
    const rawProjects = await new Promise<unknown[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => resolve(req.result ?? []);
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });

    const metaRecord = await new Promise<{ key: string; value: RepositoryMeta } | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_META, 'readonly');
        const req = tx.objectStore(STORE_META).get('studio_meta');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
      },
    );

    const projects: FontProject[] = [];
    let recoveredCorruptedCount = 0;

    for (const raw of rawProjects) {
      const validated = validateStoredProject(raw);
      if (validated) {
        projects.push(validated);
      } else {
        recoveredCorruptedCount += 1;
      }
    }

    projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return {
      projects,
      meta: metaRecord?.value ?? { lastOpenedProjectId: null, initialized: false },
      recoveredCorruptedCount,
      storageBackend: 'indexeddb',
    };
  }

  async saveProject(project: FontProject): Promise<void> {
    const db = await openDatabase();
    const writeProject = async (): Promise<void> => {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_PROJECTS, 'readwrite');
        tx.objectStore(STORE_PROJECTS).put(project);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
      });
    };

    try {
      await writeProject();
    } catch (error) {
      if (!isQuotaExceededError(error)) {
        throw error;
      }

      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
          tx.objectStore(STORE_SNAPSHOTS).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
        });
        await writeProject();
        return;
      } catch (retryError) {
        if (!isQuotaExceededError(retryError)) {
          throw retryError;
        }
      }

      throw new Error(QUOTA_EXCEEDED_USER_MESSAGE);
    }
  }

  async deleteProject(projectId: string): Promise<void> {
    const db = await openDatabase();
    const snapshotIds = await this.listSnapshotsWithDb(db, projectId);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_PROJECTS, STORE_SNAPSHOTS], 'readwrite');
      tx.objectStore(STORE_PROJECTS).delete(projectId);
      const snapStore = tx.objectStore(STORE_SNAPSHOTS);
      for (const snap of snapshotIds) {
        snapStore.delete(snap.id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
  }

  async saveMeta(meta: RepositoryMeta): Promise<void> {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key: 'studio_meta', value: meta });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
  }

  private async listSnapshotsWithDb(
    db: IDBDatabase,
    projectId: string,
  ): Promise<ProjectSnapshot[]> {
    const rawSnapshots = await new Promise<unknown[]>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
      const store = tx.objectStore(STORE_SNAPSHOTS);
      const req = store.indexNames.contains('by_projectId')
        ? store.index('by_projectId').getAll(projectId)
        : store.getAll();
      req.onsuccess = () => resolve(req.result ?? []);
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });

    const valid: ProjectSnapshot[] = [];
    for (const raw of rawSnapshots) {
      const snap = validateStoredSnapshot(raw);
      if (snap && snap.projectId === projectId) {
        valid.push(snap);
      }
    }
    return valid.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listSnapshots(projectId: string): Promise<ProjectSnapshot[]> {
    const db = await openDatabase();
    return this.listSnapshotsWithDb(db, projectId);
  }

  async saveSnapshot(
    snapshot: ProjectSnapshot,
    maxPerProject = MAX_SNAPSHOTS_PER_PROJECT,
  ): Promise<ProjectSnapshot[]> {
    const db = await openDatabase();
    const existing = await this.listSnapshotsWithDb(db, snapshot.projectId);
    const merged = [snapshot, ...existing.filter((s) => s.id !== snapshot.id)];
    const kept = pruneSnapshotsForProject(merged, maxPerProject);
    const keptIds = new Set(kept.map((s) => s.id));
    const toDelete = merged.filter((s) => !keptIds.has(s.id));

    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
        const store = tx.objectStore(STORE_SNAPSHOTS);
        store.put(snapshot);
        for (const stale of toDelete) {
          store.delete(stale.id);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
      });
    } catch (error) {
      if (isQuotaExceededError(error)) {
        throw new Error(QUOTA_EXCEEDED_USER_MESSAGE);
      }
      throw error;
    }

    return kept;
  }

  async deleteSnapshot(snapshotId: string): Promise<void> {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
      tx.objectStore(STORE_SNAPSHOTS).delete(snapshotId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
  }

  async deleteSnapshotsForProject(projectId: string): Promise<void> {
    const db = await openDatabase();
    const existing = await this.listSnapshotsWithDb(db, projectId);
    if (existing.length === 0) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
      const store = tx.objectStore(STORE_SNAPSHOTS);
      for (const snap of existing) {
        store.delete(snap.id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
  }

  async listAllSnapshots(): Promise<ProjectSnapshot[]> {
    const db = await openDatabase();
    const rawSnapshots = await new Promise<unknown[]>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
      const req = tx.objectStore(STORE_SNAPSHOTS).getAll();
      req.onsuccess = () => resolve(req.result ?? []);
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });

    const valid: ProjectSnapshot[] = [];
    for (const raw of rawSnapshots) {
      const snap = validateStoredSnapshot(raw);
      if (snap) valid.push(snap);
    }
    return valid.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getStorageBreakdown(): Promise<WorkspaceStorageBreakdown> {
    const [{ projects }, snapshots] = await Promise.all([
      this.loadAll(),
      this.listAllSnapshots(),
    ]);
    return computeWorkspaceStorageBreakdown(projects, snapshots);
  }

  async pruneAllSnapshots(keepLatestPerProject: number): Promise<SnapshotPruneSummary> {
    const db = await openDatabase();
    const all = await this.listAllSnapshots();
    const { kept, deletedIds } = selectSnapshotsToPrune(all, keepLatestPerProject);
    if (deletedIds.length > 0) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
        const store = tx.objectStore(STORE_SNAPSHOTS);
        for (const id of deletedIds) {
          store.delete(id);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
      });
    }
    return { deletedCount: deletedIds.length, remainingCount: kept.length };
  }

  async applyWorkspaceRestorePlan(plan: WorkspaceRestorePlan): Promise<void> {
    const db = await openDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_PROJECTS, STORE_SNAPSHOTS], 'readwrite');
        const projStore = tx.objectStore(STORE_PROJECTS);
        const snapStore = tx.objectStore(STORE_SNAPSHOTS);
        if (plan.replaceAllExisting) {
          projStore.clear();
          snapStore.clear();
        }
        for (const project of plan.projectsToSave) {
          projStore.put(project);
        }
        for (const snap of plan.snapshotsToSave) {
          snapStore.put(snap);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
      });
    } catch (error) {
      if (isQuotaExceededError(error)) {
        throw new Error(QUOTA_EXCEEDED_USER_MESSAGE);
      }
      throw error;
    }
  }
}

export class LocalStorageFallbackRepository implements ProjectRepository {
  private writeItem(key: string, value: string, allowSnapshotEviction = false): void {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      if (!isQuotaExceededError(error)) {
        throw error;
      }

      if (allowSnapshotEviction && key !== LOCAL_SNAPSHOTS_KEY && localStorage.getItem(LOCAL_SNAPSHOTS_KEY)) {
        try {
          localStorage.removeItem(LOCAL_SNAPSHOTS_KEY);
          localStorage.setItem(key, value);
          return;
        } catch (retryError) {
          if (!isQuotaExceededError(retryError)) {
            throw retryError;
          }
        }
      }

      throw new Error(QUOTA_EXCEEDED_USER_MESSAGE);
    }
  }

  private loadAllRawSnapshots(): ProjectSnapshot[] {
    try {
      const saved = localStorage.getItem(LOCAL_SNAPSHOTS_KEY);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      const valid: ProjectSnapshot[] = [];
      for (const raw of parsed) {
        const snap = validateStoredSnapshot(raw);
        if (snap) valid.push(snap);
      }
      return valid;
    } catch {
      return [];
    }
  }

  private saveAllRawSnapshots(snapshots: ProjectSnapshot[]): void {
    this.writeItem(LOCAL_SNAPSHOTS_KEY, JSON.stringify(snapshots), false);
  }

  async loadAll(): Promise<ProjectLoadResult> {
    let rawList: unknown[] = [];
    let meta: RepositoryMeta = { lastOpenedProjectId: null, initialized: false };

    try {
      const saved = localStorage.getItem(LOCAL_FALLBACK_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) rawList = parsed;
      }
      const savedMeta = localStorage.getItem(LOCAL_META_KEY);
      if (savedMeta) {
        meta = JSON.parse(savedMeta) as RepositoryMeta;
      }
    } catch {
      rawList = [];
    }

    const projects: FontProject[] = [];
    let recoveredCorruptedCount = 0;

    for (const raw of rawList) {
      const validated = validateStoredProject(raw);
      if (validated) {
        projects.push(validated);
      } else {
        recoveredCorruptedCount += 1;
      }
    }

    projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return {
      projects,
      meta,
      recoveredCorruptedCount,
      storageBackend: 'localstorage',
    };
  }

  private readRawProjectEntries(): Array<{ id?: unknown }> {
    try {
      const saved = localStorage.getItem(LOCAL_FALLBACK_KEY);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is { id?: unknown } => Boolean(item && typeof item === 'object'))
        : [];
    } catch {
      return [];
    }
  }

  async saveProject(project: FontProject): Promise<void> {
    const entries = this.readRawProjectEntries();
    const next = entries.filter((p) => p.id !== project.id);
    next.unshift(project);
    this.writeItem(LOCAL_FALLBACK_KEY, JSON.stringify(next), true);
  }

  async deleteProject(projectId: string): Promise<void> {
    const entries = this.readRawProjectEntries();
    const next = entries.filter((p) => p.id !== projectId);
    this.writeItem(LOCAL_FALLBACK_KEY, JSON.stringify(next), false);
    await this.deleteSnapshotsForProject(projectId);
  }

  async saveMeta(meta: RepositoryMeta): Promise<void> {
    this.writeItem(LOCAL_META_KEY, JSON.stringify(meta), true);
  }

  async listSnapshots(projectId: string): Promise<ProjectSnapshot[]> {
    return this.loadAllRawSnapshots()
      .filter((s) => s.projectId === projectId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async saveSnapshot(
    snapshot: ProjectSnapshot,
    maxPerProject = MAX_SNAPSHOTS_PER_PROJECT,
  ): Promise<ProjectSnapshot[]> {
    const all = this.loadAllRawSnapshots();
    const others = all.filter((s) => s.projectId !== snapshot.projectId);
    const forProject = [
      snapshot,
      ...all.filter((s) => s.projectId === snapshot.projectId && s.id !== snapshot.id),
    ];
    const kept = pruneSnapshotsForProject(forProject, maxPerProject);
    this.saveAllRawSnapshots([...kept, ...others]);
    return kept;
  }

  async deleteSnapshot(snapshotId: string): Promise<void> {
    const next = this.loadAllRawSnapshots().filter((s) => s.id !== snapshotId);
    this.saveAllRawSnapshots(next);
  }

  async deleteSnapshotsForProject(projectId: string): Promise<void> {
    const next = this.loadAllRawSnapshots().filter((s) => s.projectId !== projectId);
    this.saveAllRawSnapshots(next);
  }

  async listAllSnapshots(): Promise<ProjectSnapshot[]> {
    return this.loadAllRawSnapshots().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getStorageBreakdown(): Promise<WorkspaceStorageBreakdown> {
    const [{ projects }, snapshots] = await Promise.all([
      this.loadAll(),
      this.listAllSnapshots(),
    ]);
    return computeWorkspaceStorageBreakdown(projects, snapshots);
  }

  async pruneAllSnapshots(keepLatestPerProject: number): Promise<SnapshotPruneSummary> {
    const all = await this.listAllSnapshots();
    const { kept, deletedIds } = selectSnapshotsToPrune(all, keepLatestPerProject);
    if (deletedIds.length > 0) {
      this.saveAllRawSnapshots(kept);
    }
    return { deletedCount: deletedIds.length, remainingCount: kept.length };
  }

  async applyWorkspaceRestorePlan(plan: WorkspaceRestorePlan): Promise<void> {
    if (plan.replaceAllExisting) {
      this.writeItem(LOCAL_FALLBACK_KEY, JSON.stringify(plan.projectsToSave), false);
      this.saveAllRawSnapshots(plan.snapshotsToSave);
      return;
    }
    const existingProjects = this.readRawProjectEntries();
    const incomingIds = new Set(plan.projectsToSave.map((p) => p.id));
    const mergedProjects = [
      ...plan.projectsToSave,
      ...existingProjects.filter((p) => !incomingIds.has(String(p.id ?? ''))),
    ];
    this.writeItem(LOCAL_FALLBACK_KEY, JSON.stringify(mergedProjects), true);

    const existingSnaps = this.loadAllRawSnapshots();
    const incomingSnapIds = new Set(plan.snapshotsToSave.map((s) => s.id));
    const mergedSnaps = [
      ...plan.snapshotsToSave,
      ...existingSnaps.filter((s) => !incomingSnapIds.has(s.id)),
    ];
    this.saveAllRawSnapshots(mergedSnaps);
  }
}

export class MemoryProjectRepository implements ProjectRepository {
  private projects = new Map<string, FontProject>();
  private snapshots = new Map<string, ProjectSnapshot>();
  private meta: RepositoryMeta = { lastOpenedProjectId: null, initialized: false };

  async loadAll(): Promise<ProjectLoadResult> {
    const list = Array.from(this.projects.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
    return {
      projects: list,
      meta: this.meta,
      recoveredCorruptedCount: 0,
      storageBackend: 'memory',
    };
  }

  async saveProject(project: FontProject): Promise<void> {
    this.projects.set(project.id, structuredClone(project));
  }

  async deleteProject(projectId: string): Promise<void> {
    this.projects.delete(projectId);
    await this.deleteSnapshotsForProject(projectId);
  }

  async saveMeta(meta: RepositoryMeta): Promise<void> {
    this.meta = { ...meta };
  }

  async listSnapshots(projectId: string): Promise<ProjectSnapshot[]> {
    return Array.from(this.snapshots.values())
      .filter((s) => s.projectId === projectId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((s) => structuredClone(s));
  }

  async saveSnapshot(
    snapshot: ProjectSnapshot,
    maxPerProject = MAX_SNAPSHOTS_PER_PROJECT,
  ): Promise<ProjectSnapshot[]> {
    const cloned = structuredClone(snapshot);
    this.snapshots.set(cloned.id, cloned);
    const existing = await this.listSnapshots(cloned.projectId);
    const kept = pruneSnapshotsForProject(existing, maxPerProject);
    const keptIds = new Set(kept.map((s) => s.id));
    for (const snap of existing) {
      if (!keptIds.has(snap.id)) {
        this.snapshots.delete(snap.id);
      }
    }
    return kept;
  }

  async deleteSnapshot(snapshotId: string): Promise<void> {
    this.snapshots.delete(snapshotId);
  }

  async deleteSnapshotsForProject(projectId: string): Promise<void> {
    for (const [id, snap] of this.snapshots.entries()) {
      if (snap.projectId === projectId) {
        this.snapshots.delete(id);
      }
    }
  }

  async listAllSnapshots(): Promise<ProjectSnapshot[]> {
    return Array.from(this.snapshots.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((s) => structuredClone(s));
  }

  async getStorageBreakdown(): Promise<WorkspaceStorageBreakdown> {
    const [{ projects }, snapshots] = await Promise.all([
      this.loadAll(),
      this.listAllSnapshots(),
    ]);
    return computeWorkspaceStorageBreakdown(projects, snapshots);
  }

  async pruneAllSnapshots(keepLatestPerProject: number): Promise<SnapshotPruneSummary> {
    const all = await this.listAllSnapshots();
    const { kept, deletedIds } = selectSnapshotsToPrune(all, keepLatestPerProject);
    for (const id of deletedIds) {
      this.snapshots.delete(id);
    }
    return { deletedCount: deletedIds.length, remainingCount: kept.length };
  }

  async applyWorkspaceRestorePlan(plan: WorkspaceRestorePlan): Promise<void> {
    if (plan.replaceAllExisting) {
      this.projects.clear();
      this.snapshots.clear();
    }
    for (const project of plan.projectsToSave) {
      this.projects.set(project.id, structuredClone(project));
    }
    for (const snap of plan.snapshotsToSave) {
      this.snapshots.set(snap.id, structuredClone(snap));
    }
  }
}

export function createProjectRepository(): ProjectRepository {
  if (hasIndexedDB()) {
    return new IndexedDbProjectRepository();
  }
  if (typeof localStorage !== 'undefined') {
    return new LocalStorageFallbackRepository();
  }
  return new MemoryProjectRepository();
}

export {
  LocalOnlySyncAdapter,
  getProjectSyncAdapter,
  resolveProjectSyncConflict,
  setProjectSyncAdapter,
  type ProjectSyncAdapter,
  type ProjectSyncMode,
  type SyncAdapterStatus,
  type SyncConflictResolution,
  type SyncConflictWinner,
} from './syncAdapter';
