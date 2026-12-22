import type { FontProject } from '../domain/types';

export type ProjectSyncMode = 'local_only' | 'cloud';

export interface SyncAdapterStatus {
  mode: ProjectSyncMode;
  connected: boolean;
  lastSyncedAt: string | null;
  accountLabel: string | null;
}

export type SyncConflictWinner = 'keep_local' | 'accept_remote' | 'identical';

export interface SyncConflictResolution {
  winner: SyncConflictWinner;
  resolvedProject: FontProject;
  /**
   * True whenever a remote update supersedes a divergent local project, signaling
   * the caller to archive a local snapshot/backup before overwriting local state.
   */
  shouldCreateLocalBackup: boolean;
  reason: string;
}

/**
 * Pure deterministic conflict resolver comparing `updatedAt` ISO timestamps.
 * Guarantees local safety by requesting a local backup whenever remote wins.
 */
export function resolveProjectSyncConflict(
  local: FontProject,
  remote: FontProject,
): SyncConflictResolution {
  const localTs = Date.parse(local.updatedAt);
  const remoteTs = Date.parse(remote.updatedAt);

  if (Number.isFinite(localTs) && Number.isFinite(remoteTs)) {
    if (localTs === remoteTs) {
      return {
        winner: 'identical',
        resolvedProject: local,
        shouldCreateLocalBackup: false,
        reason: 'Local and remote projects share the same updatedAt timestamp.',
      };
    }
    if (remoteTs > localTs) {
      return {
        winner: 'accept_remote',
        resolvedProject: remote,
        shouldCreateLocalBackup: true,
        reason: 'Remote project is newer; create a local safety backup before applying remote state.',
      };
    }
    return {
      winner: 'keep_local',
      resolvedProject: local,
      shouldCreateLocalBackup: false,
      reason: 'Local project is newer than remote copy.',
    };
  }

  // Fallback lexical ISO comparison when one timestamp cannot be parsed
  if (remote.updatedAt === local.updatedAt) {
    return {
      winner: 'identical',
      resolvedProject: local,
      shouldCreateLocalBackup: false,
      reason: 'Local and remote timestamps match.',
    };
  }
  if (Number.isFinite(remoteTs) && !Number.isFinite(localTs)) {
    return {
      winner: 'accept_remote',
      resolvedProject: remote,
      shouldCreateLocalBackup: true,
      reason: 'Remote timestamp is valid while local timestamp is unreadable.',
    };
  }
  return {
    winner: 'keep_local',
    resolvedProject: local,
    shouldCreateLocalBackup: false,
    reason: 'Preserving local-first project copy.',
  };
}

/**
 * Optional, decoupled Cloud Sync adapter contract sitting behind ProjectRepository.
 * Local-First Offline mode (`LocalOnlySyncAdapter`) is always the default so users
 * are never forced to sign in or leave offline storage.
 */
export interface ProjectSyncAdapter {
  readonly mode: ProjectSyncMode;
  getStatus(): SyncAdapterStatus;
  pushProject(project: FontProject): Promise<{ synced: boolean; syncedAt: string | null }>;
  pullProjects(): Promise<FontProject[]>;
  deleteRemoteProject(projectId: string): Promise<void>;
  resolveConflict(local: FontProject, remote: FontProject): SyncConflictResolution;
}

/**
 * Default zero-network, Local-First Offline adapter.
 */
export class LocalOnlySyncAdapter implements ProjectSyncAdapter {
  readonly mode: ProjectSyncMode = 'local_only';

  getStatus(): SyncAdapterStatus {
    return {
      mode: 'local_only',
      connected: false,
      lastSyncedAt: null,
      accountLabel: null,
    };
  }

  async pushProject(_project: FontProject): Promise<{ synced: boolean; syncedAt: string | null }> {
    return { synced: false, syncedAt: null };
  }

  async pullProjects(): Promise<FontProject[]> {
    return [];
  }

  async deleteRemoteProject(_projectId: string): Promise<void> {
    // Local-only mode: no remote side effects.
  }

  resolveConflict(local: FontProject, remote: FontProject): SyncConflictResolution {
    return resolveProjectSyncConflict(local, remote);
  }
}

let activeSyncAdapter: ProjectSyncAdapter = new LocalOnlySyncAdapter();

export function getProjectSyncAdapter(): ProjectSyncAdapter {
  return activeSyncAdapter;
}

export function setProjectSyncAdapter(adapter: ProjectSyncAdapter | null): ProjectSyncAdapter {
  activeSyncAdapter = adapter ?? new LocalOnlySyncAdapter();
  return activeSyncAdapter;
}
