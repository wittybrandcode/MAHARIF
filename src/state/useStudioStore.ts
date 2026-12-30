import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  enqueueStudioToast,
  removeStudioToast,
} from '../components/ui/studioFeedbackMath';
import { createStarterProject } from '../domain/projectFactory';
import {
  loadProjectSessions,
  resolveActiveGlyphForSession,
  saveProjectSessions,
  type ProjectSessionMap,
} from '../domain/projectSession';
import type { BridgeSyncApplySummary } from '../domain/bridge/bridgeTypes';
import type { FontProject, NavigationSection } from '../domain/types';
import {
  createProjectRepository,
  type ProjectRepository,
} from '../persistence/projectRepository';
import { useProjectTransactionGateway } from './projectTransaction';
import { trStore, type StudioToast } from './storeUtils';
import { useGlyphSlotActions } from './useGlyphSlotActions';
import { useGlyphTabActions } from './useGlyphTabActions';
import { useProjectCrudActions } from './useProjectCrudActions';
import { useSnapshotActions } from './useSnapshotActions';
import { useStudioPreferences } from './StudioPreferencesContext';
import { useWorkspaceStorageActions } from './useWorkspaceStorageActions';

export type { StudioToast } from './storeUtils';

export function useStudioStore(customRepo?: ProjectRepository) {
  const repoRef = useRef<ProjectRepository>(customRepo ?? createProjectRepository());

  const [projects, setProjects] = useState<FontProject[]>([]);
  const projectsRef = useRef<FontProject[]>(projects);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const activeProjectIdRef = useRef<string | null>(activeProjectId);

  const commitProjects = useCallback(
    (updaterOrNext: FontProject[] | ((prev: FontProject[]) => FontProject[])) => {
      const next =
        typeof updaterOrNext === 'function' ? updaterOrNext(projectsRef.current) : updaterOrNext;
      projectsRef.current = next;
      setProjects(next);
    },
    [],
  );

  const commitActiveProjectId = useCallback((nextId: string | null) => {
    activeProjectIdRef.current = nextId;
    setActiveProjectId(nextId);
  }, []);

  const [selectedGlyphId, setSelectedGlyphId] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<NavigationSection>('projects');
  const [sessionsByProject, setSessionsByProject] = useState<ProjectSessionMap>(() =>
    loadProjectSessions(),
  );
  const sessionsByProjectRef = useRef<ProjectSessionMap>(sessionsByProject);
  sessionsByProjectRef.current = sessionsByProject;

  const [isLoading, setIsLoading] = useState(true);
  const [storageBackend, setStorageBackend] = useState<'indexeddb' | 'localstorage' | 'memory'>(
    'indexeddb',
  );
  const [recoveredCorruptedCount, setRecoveredCorruptedCount] = useState(0);
  const [toasts, setToasts] = useState<StudioToast[]>([]);
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const toastSeqRef = useRef(0);
  const toast = toasts[toasts.length - 1] ?? null;

  const openTabsByProject = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const [projId, session] of Object.entries(sessionsByProject)) {
      out[projId] = session.openTabGlyphIds;
    }
    return out;
  }, [sessionsByProject]);

  const setOpenTabsByProject = useCallback(
    (updater: (prev: Record<string, string[]>) => Record<string, string[]>) => {
      setSessionsByProject((prev) => {
        const currentTabsMap: Record<string, string[]> = {};
        for (const [k, v] of Object.entries(prev)) {
          currentTabsMap[k] = v.openTabGlyphIds;
        }
        const nextTabsMap = updater(currentTabsMap);
        const nextSessions: ProjectSessionMap = { ...prev };
        for (const [k, tabs] of Object.entries(nextTabsMap)) {
          nextSessions[k] = {
            ...(nextSessions[k] ?? { lastActiveGlyphId: null }),
            openTabGlyphIds: tabs,
          };
        }
        return nextSessions;
      });
    },
    [],
  );

  useEffect(() => {
    saveProjectSessions(sessionsByProject);
  }, [sessionsByProject]);

  useEffect(() => {
    if (!activeProjectId || !selectedGlyphId) return;
    setSessionsByProject((prev) => {
      const existing = prev[activeProjectId];
      if (existing?.lastActiveGlyphId === selectedGlyphId) return prev;
      return {
        ...prev,
        [activeProjectId]: {
          openTabGlyphIds: existing?.openTabGlyphIds ?? [selectedGlyphId],
          lastActiveGlyphId: selectedGlyphId,
          activeSection: existing?.activeSection,
          zoomPercent: existing?.zoomPercent,
        },
      };
    });
  }, [activeProjectId, selectedGlyphId]);

  const dismissToast = useCallback((id?: string) => {
    if (!id) {
      for (const timer of toastTimersRef.current.values()) clearTimeout(timer);
      toastTimersRef.current.clear();
      setToasts([]);
      return;
    }
    const existing = toastTimersRef.current.get(id);
    if (existing) {
      clearTimeout(existing);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => removeStudioToast(prev, id));
  }, []);

  const notify = useCallback(
    (tone: StudioToast['tone'], message: string, action?: StudioToast['action']) => {
      toastSeqRef.current += 1;
      const id = `toast_${Date.now()}_${toastSeqRef.current}`;
      setToasts((prev) => enqueueStudioToast(prev, { id, tone, message, action }));
      const durationMs = action ? 6800 : 4200;
      const timer = setTimeout(() => dismissToast(id), durationMs);
      toastTimersRef.current.set(id, timer);
    },
    [dismissToast],
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? null,
    [projects, activeProjectId],
  );

  const selectedGlyph = useMemo(() => {
    if (!activeProject) return null;
    return (
      activeProject.glyphs.find((g) => g.id === selectedGlyphId) ??
      activeProject.glyphs[0] ??
      null
    );
  }, [activeProject, selectedGlyphId]);

  const tx = useProjectTransactionGateway({
    repoRef,
    projectsRef,
    activeProjectId,
    activeProjectIdRef,
    commitProjects,
    notify,
  });

  const {
    saveState,
    setSaveState,
    hasUnsavedChanges,
    deletedProjectIdsRef,
    registerSafetySnapshotListener,
    registerProjectHistoryRestoredListener,
    persistProjectImmediate,
    flushPendingAutosave,
    retryPendingSave,
    commitProjectMutation,
    commitProjectMutationAsync,
    undoProjectMutation,
    redoProjectMutation,
    clearProjectTransactionHistory,
    clearAllProjectTransactionHistory,
    canUndoProject,
    canRedoProject,
    lastUndoLabel,
    lastRedoLabel,
  } = tx;

  const slotActions = useGlyphSlotActions({
    projectsRef,
    activeProjectIdRef,
    activeProject,
    commitProjectMutation,
    notify,
  });

  useEffect(() => {
    registerProjectHistoryRestoredListener((projectId) => {
      slotActions.clearProjectWorkspaceHistory(projectId);
    });
    return () => registerProjectHistoryRestoredListener(null);
  }, [registerProjectHistoryRestoredListener, slotActions]);

  const snapshotActions = useSnapshotActions({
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
    clearProjectWorkspaceHistory: slotActions.clearProjectWorkspaceHistory,
    notify,
  });

  const { setSnapshotsByProject, loadSnapshotsForProject } = snapshotActions;

  useEffect(() => {
    registerSafetySnapshotListener((projectId, kept) => {
      setSnapshotsByProject((prev) => ({ ...prev, [projectId]: kept }));
    });
    return () => registerSafetySnapshotListener(null);
  }, [registerSafetySnapshotListener, setSnapshotsByProject]);

  const { preferences } = useStudioPreferences();
  const lastAutoCheckpointRef = useRef<{ projectId: string; updatedAt: string } | null>(null);

  useEffect(() => {
    const minutes = preferences.persistence.autoSnapshotIntervalMinutes;
    if (!minutes || minutes <= 0 || !activeProjectId) return;

    const intervalMs = minutes * 60_000;
    const timer = setInterval(() => {
      const current = projectsRef.current.find((p) => p.id === activeProjectIdRef.current);
      if (!current) return;
      const last = lastAutoCheckpointRef.current;
      if (last && last.projectId === current.id && last.updatedAt === current.updatedAt) {
        return;
      }
      lastAutoCheckpointRef.current = { projectId: current.id, updatedAt: current.updatedAt };
      const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      void snapshotActions.createSnapshot(
        trStore(`Auto Checkpoint · ${stamp}`, `حفظ تلقائي · ${stamp}`),
        current.id,
        'auto_before_batch',
      );
    }, intervalMs);

    return () => clearInterval(timer);
  }, [
    activeProjectId,
    preferences.persistence.autoSnapshotIntervalMinutes,
    snapshotActions,
  ]);

  const clearAllProjectHistory = useCallback(
    (projectId: string) => {
      slotActions.clearProjectWorkspaceHistory(projectId);
      clearProjectTransactionHistory(projectId);
    },
    [clearProjectTransactionHistory, slotActions],
  );

  const clearAllStudioHistories = useCallback(() => {
    slotActions.clearAllWorkspaceHistory();
    clearAllProjectTransactionHistory();
  }, [clearAllProjectTransactionHistory, slotActions]);

  const crudActions = useProjectCrudActions({
    repoRef,
    projectsRef,
    activeProjectIdRef,
    sessionsByProjectRef,
    deletedProjectIdsRef,
    setSessionsByProject,
    setOpenTabsByProject,
    setSelectedGlyphId,
    setActiveSection,
    commitProjects,
    commitActiveProjectId,
    flushPendingAutosave,
    persistProjectImmediate,
    commitProjectMutation,
    commitProjectMutationAsync,
    loadSnapshotsForProject,
    clearProjectWorkspaceHistory: clearAllProjectHistory,
    setSnapshotsByProject,
    notify,
  });

  const tabActions = useGlyphTabActions({
    activeProject,
    selectedGlyph,
    openTabsByProject,
    setOpenTabsByProject,
    setSelectedGlyphId,
    setActiveSection,
  });

  const storageActions = useWorkspaceStorageActions({
    repoRef,
    activeProjectIdRef,
    flushPendingAutosave,
    commitProjects,
    commitActiveProjectId,
    setSelectedGlyphId,
    setSnapshotsByProject,
    loadSnapshotsForProject,
    clearAllHistory: clearAllStudioHistories,
    notify,
  });

  const applyBridgeSync = useCallback(
    async (nextProject: FontProject, summary: BridgeSyncApplySummary) => {
      const current = activeProject;
      if (!current) return;
      try {
        await snapshotActions.createSnapshot(
          trStore('Before Illustrator Bridge Sync', 'قبل مزامنة جسر Illustrator'),
          current.id,
          'auto_before_batch',
        );
      } catch {
        // Continue applying sync even if snapshot storage quota is constrained
      }
      commitProjectMutation(() => nextProject, {
        label: trStore(
          `Illustrator Bridge Sync (${summary.appliedCount} glyph${summary.appliedCount === 1 ? '' : 's'})`,
          `مزامنة جسر Illustrator (${summary.appliedCount} محرفاً)`,
        ),
        immediate: true,
        invalidateCache: 'all',
      });
      const siblingPartEn =
        summary.siblingsGeneratedCount > 0
          ? `, +${summary.siblingsGeneratedCount} derived siblings`
          : '';
      const siblingPartAr =
        summary.siblingsGeneratedCount > 0
          ? `، +${summary.siblingsGeneratedCount} حرفاً منقوطاً مشتقاً`
          : '';
      notify(
        'success',
        trStore(
          `Synced ${summary.appliedCount} glyph(s) to ${summary.targetMasterLabel}${siblingPartEn} (Snapshot saved).`,
          `تمت مزامنة ${summary.appliedCount} محرفاً إلى ${summary.targetMasterLabel}${siblingPartAr} (تم حفظ نسخة احتياطية).`,
        ),
      );
    },
    [activeProject, commitProjectMutation, notify, snapshotActions],
  );

  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      try {
        const result = await repoRef.current.loadAll();
        if (cancelled) return;

        setStorageBackend(result.storageBackend);
        setRecoveredCorruptedCount(result.recoveredCorruptedCount);

        let loadedProjects = result.projects;
        let activeId = result.meta.lastOpenedProjectId;

        if (!result.meta.initialized && loadedProjects.length === 0) {
          const starter = createStarterProject();
          await repoRef.current.saveProject(starter);
          await repoRef.current.saveMeta({
            initialized: true,
            lastOpenedProjectId: starter.id,
          });
          loadedProjects = [starter];
          activeId = starter.id;
        }

        const resolvedActive =
          loadedProjects.find((p) => p.id === activeId && !p.archived) ??
          loadedProjects.find((p) => !p.archived) ??
          loadedProjects[0] ??
          null;

        commitProjects(loadedProjects);
        commitActiveProjectId(resolvedActive?.id ?? null);
        if (resolvedActive) {
          const validIds = new Set(resolvedActive.glyphs.map((g) => g.id));
          const initialSessions = loadProjectSessions();
          const { activeGlyphId } = resolveActiveGlyphForSession(
            initialSessions[resolvedActive.id],
            validIds,
            resolvedActive.glyphs[0]?.id ?? null,
          );
          setSelectedGlyphId(activeGlyphId);
        } else {
          setSelectedGlyphId(null);
        }
        setSaveState({
          status: 'saved',
          lastSavedAt: resolvedActive?.updatedAt ?? new Date().toISOString(),
        });
      } catch (err) {
        if (!cancelled) {
          setSaveState({
            status: 'error',
            message:
              err instanceof Error
                ? err.message
                : trStore('Failed to load local project storage.', 'تعذر تحميل تخزين المشاريع المحلي.'),
            lastSavedAt: null,
          });
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    hydrate();
    return () => {
      cancelled = true;
    };
  }, [commitActiveProjectId, commitProjects]);

  return {
    projects,
    activeProject,
    selectedGlyph,
    openGlyphIds: tabActions.openGlyphIds,
    modifiedGlyphIds: slotActions.modifiedGlyphIds,
    activeSection,
    setActiveSection,
    setSelectedGlyphId,
    snapshotsByProject: snapshotActions.snapshotsByProject,
    snapshotsLoading: snapshotActions.snapshotsLoading,
    loadSnapshotsForProject: snapshotActions.loadSnapshotsForProject,
    createSnapshot: snapshotActions.createSnapshot,
    restoreSnapshot: snapshotActions.restoreSnapshot,
    deleteSnapshot: snapshotActions.deleteSnapshot,
    isLoading,
    storageBackend,
    recoveredCorruptedCount,
    saveState,
    hasUnsavedChanges,
    retryPendingSave,
    flushPendingAutosave,
    commitProjectMutation,
    undoProjectMutation,
    redoProjectMutation,
    canUndoProject,
    canRedoProject,
    lastUndoLabel,
    lastRedoLabel,
    toast,
    toasts,
    dismissToast,
    notify,
    openProject: crudActions.openProject,
    createProject: crudActions.createProject,
    openSampleDemoProject: crudActions.openSampleDemoProject,
    renameProject: crudActions.renameProject,
    duplicateProject: crudActions.duplicateProject,
    toggleArchiveProject: crudActions.toggleArchiveProject,
    deleteProject: crudActions.deleteProject,
    updateProjectMetadata: slotActions.updateProjectMetadata,
    updateProjectMetrics: slotActions.updateProjectMetrics,
    updateProjectCoverage: slotActions.updateProjectCoverage,
    updateShapingConfig: slotActions.updateShapingConfig,
    updateExportConfig: slotActions.updateExportConfig,
    updateValidationConfig: slotActions.updateValidationConfig,
    updateVariableFontConfig: slotActions.updateVariableFontConfig,
    syncVariableFontMasters: slotActions.syncVariableFontMasters,
    setActiveVariableMaster: slotActions.setActiveVariableMaster,
    setVariablePreviewCoordinates: slotActions.setVariablePreviewCoordinates,
    updateKerningPairs: slotActions.updateKerningPairs,
    updateKerningClasses: slotActions.updateKerningClasses,
    updateGlyphSlot: slotActions.updateGlyphSlot,
    addCustomGlyphSlot: slotActions.addCustomGlyphSlot,
    removeCustomGlyphSlot: (glyphId: string) => {
      const current = projectsRef.current.find((p) => p.id === activeProjectIdRef.current) ?? null;
      const target = current?.glyphs.find((g) => g.id === glyphId) ?? null;
      const removed = slotActions.removeCustomGlyphSlot(glyphId);
      if (removed && current) {
        const projId = current.id;
        setOpenTabsByProject((prev) => ({
          ...prev,
          [projId]: (prev[projId] ?? []).filter((id) => id !== glyphId),
        }));
        if (selectedGlyphId === glyphId) {
          const fallback =
            (target
              ? current.glyphs.find(
                  (g) =>
                    g.id !== glyphId &&
                    g.category !== 'alternates' &&
                    g.baseChar === target.baseChar &&
                    g.form === target.form,
                )
              : null) ??
            current.glyphs.find((g) => g.id !== glyphId) ??
            null;
          setSelectedGlyphId(fallback?.id ?? null);
        }
      }
      return removed;
    },
    insertOrnamentTemplates: slotActions.insertOrnamentTemplates,
    applySmartDotComponents: slotActions.applySmartDotComponents,
    updateUserGuides: slotActions.updateUserGuides,
    updateSnapPreferences: slotActions.updateSnapPreferences,
    applyWorkspaceSnapshot: slotActions.applyWorkspaceSnapshot,
    getGlyphWorkspaceHistory: slotActions.getGlyphWorkspaceHistory,
    pushGlyphWorkspaceHistory: slotActions.pushGlyphWorkspaceHistory,
    undoGlyphWorkspace: slotActions.undoGlyphWorkspace,
    redoGlyphWorkspace: slotActions.redoGlyphWorkspace,
    batchUpdateGlyphAnchors: slotActions.batchUpdateGlyphAnchors,
    batchUpdateGlyphMetrics: slotActions.batchUpdateGlyphMetrics,
    batchAutoFixProject: slotActions.batchAutoFixProject,
    canUndoBatchAutoFix: Boolean(
      activeProjectId && slotActions.lastAutoFixSnapshotProjectId === activeProjectId,
    ),
    undoLastBatchAutoFix: slotActions.undoLastBatchAutoFix,
    applyTargetedValidationFix: slotActions.applyTargetedValidationFix,
    scaleProjectLiveSpinesWeight: slotActions.scaleProjectLiveSpinesWeight,
    syncProjectQalamStyle: slotActions.syncProjectQalamStyle,
    generateArabicSiblings: slotActions.generateArabicSiblings,
    mergeLatinCompanionIntoActiveProject: slotActions.mergeLatinCompanionIntoActiveProject,
    createWeightVariant: crudActions.createWeightVariant,
    importGlyphSvg: slotActions.importGlyphSvg,
    batchImportGlyphSvgs: slotActions.batchImportGlyphSvgs,
    applyBridgeSync,
    removeGlyphArtwork: slotActions.removeGlyphArtwork,
    setGlyphStatus: slotActions.setGlyphStatus,
    upsertBuildJob: crudActions.upsertBuildJob,
    exportProjectArchive: crudActions.exportProjectArchive,
    exportProjectUfo: crudActions.exportProjectUfo,
    importProjectArchive: crudActions.importProjectArchive,
    importCompiledFontProject: crudActions.importCompiledFontProject,
    openGlyphInSection: tabActions.openGlyphInSection,
    openGlyphTab: tabActions.openGlyphTab,
    closeGlyphTab: tabActions.closeGlyphTab,
    closeOtherGlyphTabs: tabActions.closeOtherGlyphTabs,
    closeTabsToRight: tabActions.closeTabsToRight,
    closeAllGlyphTabs: tabActions.closeAllGlyphTabs,
    cycleOpenGlyphTab: tabActions.cycleOpenGlyphTab,
    hasClosedTabs: tabActions.hasClosedTabs,
    reopenLastClosedTab: tabActions.reopenLastClosedTab,
    reorderGlyphTabs: tabActions.reorderGlyphTabs,
    moveGlyphTab: tabActions.moveGlyphTab,
    storageActions,
  };
}
