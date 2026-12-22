import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  clearAllCompiledLocalFormatCaches,
  getCompiledMatrixCacheEntryCount,
} from '../domain/compiledMatrixCache';
import {
  loadProjectSessions,
  resolveActiveGlyphForSession,
} from '../domain/projectSession';
import type { FontProject, ProjectSnapshot } from '../domain/types';
import {
  WORKSPACE_BACKUP_FILE_EXTENSION,
  createWorkspaceBackupJson,
  planWorkspaceBackupRestore,
  type WorkspaceBackupEnvelope,
  type WorkspaceRestorePlan,
  type WorkspaceRestoreStrategy,
  type WorkspaceStorageBreakdown,
} from '../domain/workspaceBackup';
import type {
  ProjectRepository,
  SnapshotPruneSummary,
} from '../persistence/projectRepository';
import { useStudioPreferences } from './StudioPreferencesContext';
import { trStore, type StudioToast } from './storeUtils';

interface UseWorkspaceStorageActionsParams {
  repoRef: MutableRefObject<ProjectRepository>;
  activeProjectIdRef: MutableRefObject<string | null>;
  flushPendingAutosave: () => Promise<void>;
  commitProjects: (next: FontProject[]) => void;
  commitActiveProjectId: (nextId: string | null) => void;
  setSelectedGlyphId: (glyphId: string | null) => void;
  setSnapshotsByProject: Dispatch<SetStateAction<Record<string, ProjectSnapshot[]>>>;
  loadSnapshotsForProject: (projectId: string, force?: boolean) => Promise<ProjectSnapshot[]>;
  notify: (tone: StudioToast['tone'], message: string, action?: StudioToast['action']) => void;
}

function triggerJsonFileDownload(filename: string, content: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export interface WorkspaceBackupExportSummary {
  filename: string;
  byteLength: number;
  projectCount: number;
  snapshotCount: number;
}

export interface WorkspaceStorageActions {
  getStorageBreakdown: () => Promise<WorkspaceStorageBreakdown>;
  pruneAllSnapshots: (keepLatestPerProject: number) => Promise<SnapshotPruneSummary>;
  exportFullWorkspaceBackup: () => Promise<WorkspaceBackupExportSummary>;
  restoreFullWorkspaceBackup: (
    envelope: WorkspaceBackupEnvelope,
    strategy: WorkspaceRestoreStrategy,
    restorePreferences?: boolean,
  ) => Promise<WorkspaceRestorePlan['summary']>;
  clearCompileCache: () => number;
  getCompileCacheEntryCount: () => number;
}

export function useWorkspaceStorageActions({
  repoRef,
  activeProjectIdRef,
  flushPendingAutosave,
  commitProjects,
  commitActiveProjectId,
  setSelectedGlyphId,
  setSnapshotsByProject,
  loadSnapshotsForProject,
  notify,
}: UseWorkspaceStorageActionsParams): WorkspaceStorageActions {
  const { preferences, updatePreferences } = useStudioPreferences();

  const getStorageBreakdown = useCallback(async () => {
    await flushPendingAutosave();
    return repoRef.current.getStorageBreakdown();
  }, [flushPendingAutosave, repoRef]);

  const pruneAllSnapshots = useCallback(
    async (keepLatestPerProject: number): Promise<SnapshotPruneSummary> => {
      await flushPendingAutosave();
      const summary = await repoRef.current.pruneAllSnapshots(keepLatestPerProject);
      setSnapshotsByProject({});
      if (activeProjectIdRef.current) {
        void loadSnapshotsForProject(activeProjectIdRef.current, true);
      }
      notify(
        summary.deletedCount > 0 ? 'success' : 'neutral',
        summary.deletedCount > 0
          ? trStore(
              `Pruned ${summary.deletedCount} older snapshot(s). ${summary.remainingCount} retained.`,
              `تم حذف ${summary.deletedCount} لقطة قديمة والإبقاء على ${summary.remainingCount} لقطة.`,
            )
          : trStore(
              'No older snapshots exceeded the retention limit.',
              'لا توجد لقطات قديمة تتجاوز حد الاحتفاظ المحدد.',
            ),
      );
      return summary;
    },
    [
      activeProjectIdRef,
      flushPendingAutosave,
      loadSnapshotsForProject,
      notify,
      repoRef,
      setSnapshotsByProject,
    ],
  );

  const exportFullWorkspaceBackup = useCallback(async (): Promise<WorkspaceBackupExportSummary> => {
    await flushPendingAutosave();
    const [{ projects }, snapshots] = await Promise.all([
      repoRef.current.loadAll(),
      repoRef.current.listAllSnapshots(),
    ]);
    const built = await createWorkspaceBackupJson({
      projects,
      snapshots,
      preferences,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `maharif-workspace-backup-${stamp}${WORKSPACE_BACKUP_FILE_EXTENSION}`;
    triggerJsonFileDownload(filename, built.json);
    notify(
      'success',
      trStore(
        `Exported full workspace backup (${projects.length} project(s), ${snapshots.length} snapshot(s)).`,
        `تم تصدير النسخة الاحتياطية الشاملة (${projects.length} مشروعاً، ${snapshots.length} لقطة).`,
      ),
    );
    return {
      filename,
      byteLength: built.byteLength,
      projectCount: projects.length,
      snapshotCount: snapshots.length,
    };
  }, [flushPendingAutosave, notify, preferences, repoRef]);

  const restoreFullWorkspaceBackup = useCallback(
    async (
      envelope: WorkspaceBackupEnvelope,
      strategy: WorkspaceRestoreStrategy,
      restorePreferences = true,
    ): Promise<WorkspaceRestorePlan['summary']> => {
      await flushPendingAutosave();
      const [{ projects: existingProjects }, existingSnapshots] = await Promise.all([
        repoRef.current.loadAll(),
        repoRef.current.listAllSnapshots(),
      ]);

      // Safety net: automatically download an emergency backup before a Full Replace
      if (strategy === 'replace' && existingProjects.length > 0) {
        try {
          const safety = await createWorkspaceBackupJson({
            projects: existingProjects,
            snapshots: existingSnapshots,
            preferences,
          });
          const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
          triggerJsonFileDownload(
            `maharif-emergency-pre-replace-${stamp}${WORKSPACE_BACKUP_FILE_EXTENSION}`,
            safety.json,
          );
        } catch {
          // Proceed even if browser blocks secondary download
        }
      }

      const plan = planWorkspaceBackupRestore({
        strategy,
        existingProjects,
        existingSnapshots,
        backupProjects: envelope.projects,
        backupSnapshots: envelope.snapshots,
        backupPreferences: envelope.preferences,
        restorePreferences,
      });

      await repoRef.current.applyWorkspaceRestorePlan(plan);
      clearAllCompiledLocalFormatCaches();

      if (plan.preferencesToApply) {
        updatePreferences({
          general: plan.preferencesToApply.general,
          canvas: plan.preferencesToApply.canvas,
          persistence: plan.preferencesToApply.persistence,
          advanced: plan.preferencesToApply.advanced,
        });
      }

      const reloaded = await repoRef.current.loadAll();
      commitProjects(reloaded.projects);
      setSnapshotsByProject({});

      const currentActiveId = activeProjectIdRef.current;
      const nextActive =
        reloaded.projects.find((p) => p.id === currentActiveId && !p.archived) ??
        reloaded.projects.find((p) => !p.archived) ??
        reloaded.projects[0] ??
        null;

      commitActiveProjectId(nextActive?.id ?? null);
      if (nextActive) {
        await repoRef.current.saveMeta({
          initialized: true,
          lastOpenedProjectId: nextActive.id,
        });
        const validIds = new Set(nextActive.glyphs.map((g) => g.id));
        const { activeGlyphId } = resolveActiveGlyphForSession(
          loadProjectSessions()[nextActive.id],
          validIds,
          nextActive.glyphs[0]?.id ?? null,
        );
        setSelectedGlyphId(activeGlyphId);
        void loadSnapshotsForProject(nextActive.id, true);
      } else {
        setSelectedGlyphId(null);
      }

      notify(
        'success',
        strategy === 'merge'
          ? trStore(
              `Smart Merge complete: added ${plan.summary.addedProjects} project(s) and ${plan.summary.addedSnapshots} snapshot(s).`,
              `اكتمل الدمج الذكي: تمت إضافة ${plan.summary.addedProjects} مشروعاً و${plan.summary.addedSnapshots} لقطة.`,
            )
          : trStore(
              `Workspace replaced with ${plan.summary.addedProjects} project(s) and ${plan.summary.addedSnapshots} snapshot(s).`,
              `تم استبدال مساحة العمل بالكامل بـ ${plan.summary.addedProjects} مشروعاً و${plan.summary.addedSnapshots} لقطة.`,
            ),
      );

      return plan.summary;
    },
    [
      activeProjectIdRef,
      commitActiveProjectId,
      commitProjects,
      flushPendingAutosave,
      loadSnapshotsForProject,
      notify,
      preferences,
      repoRef,
      setSelectedGlyphId,
      setSnapshotsByProject,
      updatePreferences,
    ],
  );

  const clearCompileCache = useCallback(() => {
    const cleared = clearAllCompiledLocalFormatCaches();
    notify(
      'neutral',
      cleared > 0
        ? trStore(
            `Cleared ${cleared} cached compiled font build(s) from memory.`,
            `تم تفريغ ${cleared} نسخة مجمّعة من الذاكرة المؤقتة.`,
          )
        : trStore(
            'Compile cache is already empty.',
            'الذاكرة المؤقتة للتجميع فارغة بالفعل.',
          ),
    );
    return cleared;
  }, [notify]);

  const getCompileCacheEntryCount = useCallback(
    () => getCompiledMatrixCacheEntryCount(),
    [],
  );

  return {
    getStorageBreakdown,
    pruneAllSnapshots,
    exportFullWorkspaceBackup,
    restoreFullWorkspaceBackup,
    clearCompileCache,
    getCompileCacheEntryCount,
  };
}
