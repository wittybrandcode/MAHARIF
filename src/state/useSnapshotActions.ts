import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import type { ProjectSessionMap } from '../domain/projectSession';
import { resolveActiveGlyphForSession } from '../domain/projectSession';
import {
  buildRestoreProjectFromSnapshot,
  createProjectSnapshotRecord,
  MAX_SNAPSHOTS_PER_PROJECT,
} from '../domain/projectSnapshots';
import type {
  FontProject,
  ProjectSnapshot,
  ProjectSnapshotReason,
} from '../domain/types';
import type { ProjectRepository } from '../persistence/projectRepository';
import type { CommitProjectMutationAsyncFn } from './projectTransaction';
import { shouldLoadSnapshotsForProject } from './storeStateDecisions';
import { getCurrentStudioPreferences } from './StudioPreferencesContext';
import { trStore, type StudioToast } from './storeUtils';

interface UseSnapshotActionsParams {
  repoRef: MutableRefObject<ProjectRepository>;
  projectsRef: MutableRefObject<FontProject[]>;
  activeProjectId: string | null;
  activeProjectIdRef: MutableRefObject<string | null>;
  sessionsByProjectRef: MutableRefObject<ProjectSessionMap>;
  setSessionsByProject: Dispatch<SetStateAction<ProjectSessionMap>>;
  setSelectedGlyphId: Dispatch<SetStateAction<string | null>>;
  commitProjects: (
    updaterOrNext: FontProject[] | ((prev: FontProject[]) => FontProject[]),
  ) => void;
  commitProjectMutationAsync: CommitProjectMutationAsyncFn;
  flushPendingAutosave: (excludeProjectId?: string) => Promise<void>;
  persistProjectImmediate: (project: FontProject) => Promise<void>;
  clearProjectWorkspaceHistory: (projectId: string) => void;
  notify: (tone: StudioToast['tone'], message: string) => void;
}

export function useSnapshotActions({
  repoRef,
  projectsRef,
  activeProjectId,
  activeProjectIdRef,
  sessionsByProjectRef,
  setSessionsByProject,
  setSelectedGlyphId,
  commitProjects,
  commitProjectMutationAsync,
  flushPendingAutosave,
  persistProjectImmediate,
  clearProjectWorkspaceHistory,
  notify,
}: UseSnapshotActionsParams) {
  const [snapshotsByProject, setSnapshotsByProject] = useState<Record<string, ProjectSnapshot[]>>(
    {},
  );
  const snapshotsByProjectRef = useRef<Record<string, ProjectSnapshot[]>>(snapshotsByProject);
  snapshotsByProjectRef.current = snapshotsByProject;

  const [snapshotsLoading, setSnapshotsLoading] = useState(false);
  const inFlightLoadsRef = useRef<Map<string, Promise<ProjectSnapshot[]>>>(new Map());

  const loadSnapshotsForProject = useCallback(
    async (projectId: string, forceRefresh = false): Promise<ProjectSnapshot[]> => {
      if (!shouldLoadSnapshotsForProject(snapshotsByProjectRef.current, projectId, forceRefresh)) {
        return snapshotsByProjectRef.current[projectId] ?? [];
      }
      const inFlight = inFlightLoadsRef.current.get(projectId);
      if (inFlight) {
        return inFlight;
      }

      setSnapshotsLoading(true);
      const task = (async () => {
        try {
          const list = await repoRef.current.listSnapshots(projectId);
          setSnapshotsByProject((prev) => ({ ...prev, [projectId]: list }));
          return list;
        } catch {
          return [];
        } finally {
          inFlightLoadsRef.current.delete(projectId);
          if (inFlightLoadsRef.current.size === 0) {
            setSnapshotsLoading(false);
          }
        }
      })();
      inFlightLoadsRef.current.set(projectId, task);
      return task;
    },
    [repoRef],
  );

  useEffect(() => {
    if (!shouldLoadSnapshotsForProject(snapshotsByProjectRef.current, activeProjectId)) return;
    void loadSnapshotsForProject(activeProjectId!);
  }, [activeProjectId, loadSnapshotsForProject]);

  const createSnapshot = useCallback(
    async (
      label: string,
      projectIdOverride?: string,
      reason: ProjectSnapshotReason = 'manual',
    ): Promise<ProjectSnapshot | null> => {
      await flushPendingAutosave();
      const targetId = projectIdOverride ?? activeProjectIdRef.current;
      const target = projectsRef.current.find((p) => p.id === targetId);
      if (!target) return null;
      const record = createProjectSnapshotRecord(target, label, reason);
      try {
        const maxSnapshots =
          getCurrentStudioPreferences().persistence.maxSnapshotsPerProject ||
          MAX_SNAPSHOTS_PER_PROJECT;
        const kept = await repoRef.current.saveSnapshot(record, maxSnapshots);
        setSnapshotsByProject((prev) => ({ ...prev, [target.id]: kept }));
        if (reason === 'manual') {
          notify(
            'success',
            trStore(
              `Saved restore point "${record.label}".`,
              `تم حفظ نقطة الاسترجاع "${record.label}".`,
            ),
          );
        }
        return record;
      } catch (err) {
        notify(
          'error',
          err instanceof Error
            ? err.message
            : trStore('Unable to save local restore point.', 'تعذر حفظ نقطة الاسترجاع المحلية.'),
        );
        return null;
      }
    },
    [activeProjectIdRef, flushPendingAutosave, notify, projectsRef, repoRef],
  );

  const restoreSnapshot = useCallback(
    async (snapshotId: string, createSafetyBackup = true): Promise<boolean> => {
      let targetSnapshot: ProjectSnapshot | undefined;
      for (const list of Object.values(snapshotsByProjectRef.current)) {
        const found = list.find((s) => s.id === snapshotId);
        if (found) {
          targetSnapshot = found;
          break;
        }
      }
      if (!targetSnapshot) return false;

      await flushPendingAutosave(targetSnapshot.projectId);

      const currentProject = projectsRef.current.find((p) => p.id === targetSnapshot.projectId);
      if (createSafetyBackup && currentProject) {
        const backup = createProjectSnapshotRecord(
          currentProject,
          trStore(
            `Auto backup before restoring "${targetSnapshot.label}"`,
            `نسخة احتياطية تلقائية قبل استرجاع "${targetSnapshot.label}"`,
          ),
          'auto_before_restore',
        );
        const maxSnapshots =
          getCurrentStudioPreferences().persistence.maxSnapshotsPerProject ||
          MAX_SNAPSHOTS_PER_PROJECT;
        const kept = await repoRef.current.saveSnapshot(backup, maxSnapshots);
        setSnapshotsByProject((prev) => ({ ...prev, [currentProject.id]: kept }));
      }

      const restored = buildRestoreProjectFromSnapshot(targetSnapshot);
      const existsInMemory = projectsRef.current.some((p) => p.id === restored.id);
      if (existsInMemory) {
        await commitProjectMutationAsync(() => restored, {
          projectId: restored.id,
          label: trStore(
            `Restore snapshot "${targetSnapshot.label}"`,
            `استرجاع لقطة "${targetSnapshot.label}"`,
          ),
          immediate: true,
          sortByUpdatedAt: true,
          invalidateCache: 'all',
        });
      } else {
        await persistProjectImmediate(restored);
        commitProjects((prev) =>
          [restored, ...prev].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
        );
      }

      clearProjectWorkspaceHistory(restored.id);

      if (activeProjectIdRef.current === restored.id) {
        const validIds = new Set(restored.glyphs.map((g) => g.id));
        const { openTabs, activeGlyphId } = resolveActiveGlyphForSession(
          sessionsByProjectRef.current[restored.id],
          validIds,
          restored.glyphs[0]?.id ?? null,
        );
        setSessionsByProject((prev) => ({
          ...prev,
          [restored.id]: {
            ...(prev[restored.id] ?? {}),
            openTabGlyphIds: openTabs,
            lastActiveGlyphId: activeGlyphId,
          },
        }));
        setSelectedGlyphId(activeGlyphId);
      }

      notify(
        'success',
        trStore(
          `Restored "${restored.metadata.familyName}" to snapshot "${targetSnapshot.label}".`,
          `تم استرجاع "${restored.metadata.familyName}" إلى نقطة "${targetSnapshot.label}".`,
        ),
      );
      return true;
    },
    [
      activeProjectIdRef,
      clearProjectWorkspaceHistory,
      commitProjectMutationAsync,
      commitProjects,
      flushPendingAutosave,
      notify,
      persistProjectImmediate,
      projectsRef,
      repoRef,
      sessionsByProjectRef,
      setSelectedGlyphId,
      setSessionsByProject,
    ],
  );

  const deleteSnapshot = useCallback(
    async (snapshotId: string, projectIdOverride?: string) => {
      await repoRef.current.deleteSnapshot(snapshotId);
      const targetProjectId = projectIdOverride ?? activeProjectIdRef.current;
      if (targetProjectId) {
        const list = await repoRef.current.listSnapshots(targetProjectId);
        setSnapshotsByProject((prev) => ({ ...prev, [targetProjectId]: list }));
      } else {
        setSnapshotsByProject((prev) => {
          const next: Record<string, ProjectSnapshot[]> = {};
          for (const [k, list] of Object.entries(prev)) {
            next[k] = list.filter((s) => s.id !== snapshotId);
          }
          return next;
        });
      }
      notify('neutral', trStore('Removed restore point.', 'تم حذف نقطة الاسترجاع.'));
    },
    [activeProjectIdRef, notify, repoRef],
  );

  return {
    snapshotsByProject,
    setSnapshotsByProject,
    snapshotsLoading,
    loadSnapshotsForProject,
    createSnapshot,
    restoreSnapshot,
    deleteSnapshot,
  };
}
