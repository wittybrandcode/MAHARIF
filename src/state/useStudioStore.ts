import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createStarterProject } from '../domain/projectFactory';
import {
  loadProjectSessions,
  resolveActiveGlyphForSession,
  saveProjectSessions,
  type ProjectSessionMap,
} from '../domain/projectSession';
import type { FontProject, NavigationSection, SaveState } from '../domain/types';
import {
  createProjectRepository,
  type ProjectRepository,
} from '../persistence/projectRepository';
import {
  canPersistOrMutateProject,
} from './storeStateDecisions';
import { trStore, type StudioToast } from './storeUtils';
import { useGlyphSlotActions } from './useGlyphSlotActions';
import { useGlyphTabActions } from './useGlyphTabActions';
import { useProjectCrudActions } from './useProjectCrudActions';
import { useSnapshotActions } from './useSnapshotActions';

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
  const [saveState, setSaveState] = useState<SaveState>({ status: 'idle', lastSavedAt: null });
  const [toast, setToast] = useState<StudioToast | null>(null);

  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingAutosaveProjectRef = useRef<FontProject | null>(null);
  const deletedProjectIdsRef = useRef<Set<string>>(new Set());

  const cancelAutosave = useCallback(() => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    pendingAutosaveProjectRef.current = null;
  }, []);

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

  const notify = useCallback(
    (tone: StudioToast['tone'], message: string, action?: StudioToast['action']) => {
      const id = `toast_${Date.now()}`;
      setToast({ id, tone, message, action });
    },
    [],
  );

  const dismissToast = useCallback(() => {
    setToast(null);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const durationMs = toast.action ? 6800 : 4200;
    const timer = setTimeout(() => setToast(null), durationMs);
    return () => clearTimeout(timer);
  }, [toast]);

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

  const persistProjectImmediate = useCallback(async (project: FontProject) => {
    if (!canPersistOrMutateProject(project.id, deletedProjectIdsRef.current)) return;
    setSaveState((prev) => ({ status: 'saving', lastSavedAt: prev.lastSavedAt }));
    try {
      await repoRef.current.saveProject(project);
      if (!canPersistOrMutateProject(project.id, deletedProjectIdsRef.current)) return;
      setSaveState({ status: 'saved', lastSavedAt: new Date().toISOString() });
    } catch (err) {
      setSaveState((prev) => ({
        status: 'error',
        message:
          err instanceof Error
            ? err.message
            : trStore('Unable to save project locally.', 'تعذر حفظ المشروع محلياً.'),
        lastSavedAt: prev.lastSavedAt,
      }));
    }
  }, []);

  const scheduleAutosave = useCallback(
    (project: FontProject) => {
      cancelAutosave();
      pendingAutosaveProjectRef.current = project;
      setSaveState((prev) => ({ status: 'saving', lastSavedAt: prev.lastSavedAt }));
      autosaveTimerRef.current = setTimeout(() => {
        autosaveTimerRef.current = null;
        pendingAutosaveProjectRef.current = null;
        void persistProjectImmediate(project);
      }, 280);
    },
    [cancelAutosave, persistProjectImmediate],
  );

  const flushPendingAutosave = useCallback(
    async (excludeProjectId?: string): Promise<void> => {
      const pending = pendingAutosaveProjectRef.current;
      if (!pending) return;
      cancelAutosave();
      if (excludeProjectId && pending.id === excludeProjectId) {
        return;
      }
      await persistProjectImmediate(pending);
    },
    [cancelAutosave, persistProjectImmediate],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const triggerFlush = () => {
      void flushPendingAutosave();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        triggerFlush();
      }
    };
    window.addEventListener('pagehide', triggerFlush);
    window.addEventListener('beforeunload', triggerFlush);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', triggerFlush);
      window.removeEventListener('beforeunload', triggerFlush);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      triggerFlush();
    };
  }, [flushPendingAutosave]);

  const updateActiveProject = useCallback(
    (updater: (current: FontProject) => FontProject, immediate = false) => {
      const targetId = activeProjectIdRef.current;
      if (!canPersistOrMutateProject(targetId, deletedProjectIdsRef.current)) return;
      const prev = projectsRef.current;
      const idx = prev.findIndex((p) => p.id === targetId);
      if (idx === -1) return;

      const current = prev[idx];
      const updated: FontProject = {
        ...updater(current),
        updatedAt: new Date().toISOString(),
      };
      const next = [...prev];
      next[idx] = updated;
      commitProjects(next);

      if (immediate) {
        if (pendingAutosaveProjectRef.current && pendingAutosaveProjectRef.current.id !== targetId) {
          void flushPendingAutosave(targetId ?? undefined);
        } else {
          cancelAutosave();
        }
        void persistProjectImmediate(updated);
      } else {
        scheduleAutosave(updated);
      }
    },
    [cancelAutosave, commitProjects, flushPendingAutosave, persistProjectImmediate, scheduleAutosave],
  );

  const snapshotActions = useSnapshotActions({
    repoRef,
    projectsRef,
    activeProjectId,
    activeProjectIdRef,
    sessionsByProjectRef,
    setSessionsByProject,
    setSelectedGlyphId,
    commitProjects,
    flushPendingAutosave,
    persistProjectImmediate,
    notify,
  });

  const { setSnapshotsByProject, loadSnapshotsForProject } = snapshotActions;

  const slotActions = useGlyphSlotActions({
    repoRef,
    projectsRef,
    activeProjectIdRef,
    activeProject,
    setSnapshotsByProject,
    updateActiveProject,
    notify,
  });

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
    updateActiveProject,
    loadSnapshotsForProject,
    clearProjectWorkspaceHistory: slotActions.clearProjectWorkspaceHistory,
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
    toast,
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
    applyTargetedValidationFix: slotActions.applyTargetedValidationFix,
    scaleProjectLiveSpinesWeight: slotActions.scaleProjectLiveSpinesWeight,
    syncProjectQalamStyle: slotActions.syncProjectQalamStyle,
    generateArabicSiblings: slotActions.generateArabicSiblings,
    mergeLatinCompanionIntoActiveProject: slotActions.mergeLatinCompanionIntoActiveProject,
    createWeightVariant: crudActions.createWeightVariant,
    importGlyphSvg: slotActions.importGlyphSvg,
    batchImportGlyphSvgs: slotActions.batchImportGlyphSvgs,
    removeGlyphArtwork: slotActions.removeGlyphArtwork,
    setGlyphStatus: slotActions.setGlyphStatus,
    upsertBuildJob: crudActions.upsertBuildJob,
    exportProjectArchive: crudActions.exportProjectArchive,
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
  };
}
