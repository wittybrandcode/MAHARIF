import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react';
import { invalidateCachedCompiledLocalFormats } from '../domain/compiledMatrixCache';
import {
  evaluateBeforeUnloadGuard,
  hasUnsavedPersistenceWork,
  resolveAutosaveSchedulingAction,
  runSafeDesktopCloseSequence,
} from '../domain/pendingSaveGuard';
import {
  createProjectSnapshotRecord,
  MAX_SNAPSHOTS_PER_PROJECT,
} from '../domain/projectSnapshots';
import type {
  FontProject,
  ProjectSnapshot,
  ProjectSnapshotReason,
  SaveState,
} from '../domain/types';
import type { ProjectRepository } from '../persistence/projectRepository';
import { isTauriDesktopRuntime } from '../services/platformBridge';
import {
  canPersistOrMutateProject,
  clearProjectHistoryForProject,
  DEFAULT_COALESCE_WINDOW_MS,
  pushProjectHistoryEntry,
  resolveNextProjectOnMutation,
  stepRedoProjectHistory,
  stepUndoProjectHistory,
  type ProjectCacheInvalidationScope,
  type ProjectHistoryStack,
} from './storeStateDecisions';
import { getCurrentStudioPreferences } from './StudioPreferencesContext';
import { trStore, type StudioToast } from './storeUtils';

interface TauriCloseRequestedEventLike {
  preventDefault: () => void;
}

interface TauriCurrentWindowLike {
  onCloseRequested?: (
    handler: (event: TauriCloseRequestedEventLike) => void | Promise<void>,
  ) => Promise<() => void>;
  destroy?: () => Promise<void>;
}

interface WindowWithTauriWindowApi extends Window {
  __TAURI_INTERNALS__?: {
    invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  };
  __TAURI__?: {
    core?: {
      invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
    };
    window?: {
      getCurrentWindow?: () => TauriCurrentWindowLike;
    };
  };
}

export interface ProjectMutationOptions {
  /** Target project ID; defaults to the currently active project. */
  projectId?: string;
  /** Human-readable label recorded in the project Undo/Redo stack. */
  label?: string;
  /** Record this mutation on the project-level Undo/Redo stack (default: true). */
  recordHistory?: boolean;
  /** Coalesce rapid successive mutations sharing the same key into one undo step. */
  coalesceKey?: string;
  /** Custom coalescing window in ms (default: 1200ms). */
  coalesceWindowMs?: number;
  /** Persist immediately (true) vs debounced autosave (false). Default: false. */
  immediate?: boolean;
  /** Re-sort the projects list by `updatedAt` descending after committing. */
  sortByUpdatedAt?: boolean;
  /** Cache invalidation scope (default: 'compile'). */
  invalidateCache?: ProjectCacheInvalidationScope;
  /** Optional non-blocking safety snapshot persisted before applying the mutation. */
  safetySnapshot?: {
    label: string;
    reason?: ProjectSnapshotReason;
  };
}

export type CommitProjectMutationFn = (
  recipe: (current: FontProject) => FontProject,
  options?: ProjectMutationOptions,
) => FontProject | null;

export type CommitProjectMutationAsyncFn = (
  recipe: (current: FontProject) => FontProject,
  options?: ProjectMutationOptions,
) => Promise<FontProject | null>;

interface UseProjectTransactionGatewayParams {
  repoRef: MutableRefObject<ProjectRepository>;
  projectsRef: MutableRefObject<FontProject[]>;
  activeProjectId: string | null;
  activeProjectIdRef: MutableRefObject<string | null>;
  commitProjects: (
    updaterOrNext: FontProject[] | ((prev: FontProject[]) => FontProject[]),
  ) => void;
  notify: (
    tone: StudioToast['tone'],
    message: string,
    action?: StudioToast['action'],
  ) => void;
}

const AUTOSAVE_DEBOUNCE_MS = 280;

/**
 * Unified Mutation, Undo/Redo, Autosave & Cache-Invalidation Gateway (Wave 2 + Chapter 4.2).
 *
 * Every mutation to `FontProject` data across the studio routes through
 * `commitProjectMutation` / `commitProjectMutationAsync`, guaranteeing:
 *   1. Immutable update + `updatedAt` stamping + no-op short-circuiting.
 *   2. Named project-level Undo/Redo tracking with `coalesceKey` deduplication.
 *   3. Optional pre-mutation safety snapshot persistence.
 *   4. Automatic compiled-font cache invalidation (`compiledMatrixCache`).
 *   5. Serialized FIFO persistence queue, multi-project pending flush, deletion
 *      tombstoning, and Web/Tauri close-window protection for pending writes.
 */
export function useProjectTransactionGateway({
  repoRef,
  projectsRef,
  activeProjectId,
  activeProjectIdRef,
  commitProjects,
  notify,
}: UseProjectTransactionGatewayParams) {
  const [saveState, setSaveState] = useState<SaveState>({ status: 'idle', lastSavedAt: null });
  const saveStateRef = useRef<SaveState>(saveState);
  saveStateRef.current = saveState;

  const [projectHistoryByProject, setProjectHistoryByProject] = useState<
    Record<string, ProjectHistoryStack>
  >({});
  const projectHistoryRef = useRef<Record<string, ProjectHistoryStack>>(projectHistoryByProject);
  projectHistoryRef.current = projectHistoryByProject;

  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingAutosaveProjectRef = useRef<FontProject | null>(null);
  const lastFailedProjectRef = useRef<FontProject | null>(null);
  const inFlightSaveCountRef = useRef(0);
  const writeChainRef = useRef<Promise<void>>(Promise.resolve());
  const deletedProjectIdsRef = useRef<Set<string>>(new Set());
  const onSafetySnapshotSavedRef = useRef<
    ((projectId: string, snapshots: ProjectSnapshot[]) => void) | null
  >(null);
  const onProjectHistoryRestoredRef = useRef<((projectId: string) => void) | null>(null);

  const registerSafetySnapshotListener = useCallback(
    (listener: ((projectId: string, snapshots: ProjectSnapshot[]) => void) | null) => {
      onSafetySnapshotSavedRef.current = listener;
    },
    [],
  );

  const registerProjectHistoryRestoredListener = useCallback(
    (listener: ((projectId: string) => void) | null) => {
      onProjectHistoryRestoredRef.current = listener;
    },
    [],
  );

  const cancelAutosave = useCallback(() => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    pendingAutosaveProjectRef.current = null;
  }, []);

  const persistProjectImmediate = useCallback(
    async (project: FontProject) => {
      if (!canPersistOrMutateProject(project.id, deletedProjectIdsRef.current)) return;
      inFlightSaveCountRef.current += 1;
      setSaveState((prev) => ({ status: 'saving', lastSavedAt: prev.lastSavedAt }));

      const runWrite = async () => {
        try {
          if (!canPersistOrMutateProject(project.id, deletedProjectIdsRef.current)) return;
          await repoRef.current.saveProject(project);
          if (!canPersistOrMutateProject(project.id, deletedProjectIdsRef.current)) return;
          if (lastFailedProjectRef.current?.id === project.id) {
            lastFailedProjectRef.current = null;
          }
        } catch (err) {
          lastFailedProjectRef.current = project;
          setSaveState((prev) => ({
            status: 'error',
            message:
              err instanceof Error
                ? err.message
                : trStore('Unable to save project locally.', 'تعذر حفظ المشروع محلياً.'),
            lastSavedAt: prev.lastSavedAt,
          }));
          throw err;
        } finally {
          inFlightSaveCountRef.current = Math.max(0, inFlightSaveCountRef.current - 1);
          if (
            inFlightSaveCountRef.current === 0 &&
            pendingAutosaveProjectRef.current === null &&
            lastFailedProjectRef.current === null
          ) {
            setSaveState({ status: 'saved', lastSavedAt: new Date().toISOString() });
          }
        }
      };

      const chained = writeChainRef.current.then(runWrite, runWrite);
      writeChainRef.current = chained.catch(() => {
        // Keep queue alive for subsequent writes after a transient failure
      });
      try {
        await chained;
      } catch {
        // Error state already surfaced via setSaveState
      }
    },
    [repoRef],
  );

  const scheduleAutosave = useCallback(
    (project: FontProject) => {
      const existingPending = pendingAutosaveProjectRef.current;
      const action = resolveAutosaveSchedulingAction(existingPending?.id ?? null, project.id);

      cancelAutosave();
      if (action === 'flush_previous_then_schedule' && existingPending) {
        void persistProjectImmediate(existingPending);
      }

      pendingAutosaveProjectRef.current = project;
      setSaveState((prev) => ({ status: 'saving', lastSavedAt: prev.lastSavedAt }));
      const debounceMs =
        getCurrentStudioPreferences().persistence.autosaveDebounceMs || AUTOSAVE_DEBOUNCE_MS;
      autosaveTimerRef.current = setTimeout(() => {
        autosaveTimerRef.current = null;
        pendingAutosaveProjectRef.current = null;
        void persistProjectImmediate(project);
      }, debounceMs);
    },
    [cancelAutosave, persistProjectImmediate],
  );

  const flushPendingAutosave = useCallback(
    async (excludeProjectId?: string): Promise<void> => {
      const pending = pendingAutosaveProjectRef.current;
      if (pending) {
        cancelAutosave();
        if (!excludeProjectId || pending.id !== excludeProjectId) {
          await persistProjectImmediate(pending);
        }
      }
      // Also await any repository write already in flight so callers see committed data
      await writeChainRef.current;
    },
    [cancelAutosave, persistProjectImmediate],
  );

  const retryPendingSave = useCallback(async (): Promise<void> => {
    const failed = lastFailedProjectRef.current;
    if (failed && canPersistOrMutateProject(failed.id, deletedProjectIdsRef.current)) {
      lastFailedProjectRef.current = null;
      await persistProjectImmediate(failed);
    }
    await flushPendingAutosave();
  }, [flushPendingAutosave, persistProjectImmediate]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const getCurrentFlushStatus = () => ({
      hasPendingAutosave: pendingAutosaveProjectRef.current !== null,
      inFlightSaveCount: inFlightSaveCountRef.current,
      saveStatus: saveStateRef.current.status,
    });

    const triggerFlush = () => {
      void flushPendingAutosave();
    };

    const isDesktop = isTauriDesktopRuntime();

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const decision = evaluateBeforeUnloadGuard(getCurrentFlushStatus());
      if (decision.shouldFlush) {
        void retryPendingSave();
      }
      // On Tauri Windows desktop, closing is managed cleanly by `onCloseRequested`
      // so WebView2 never stalls the native X button behind a browser unload prompt.
      if (!isDesktop && decision.shouldBlockUnload) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        triggerFlush();
      }
    };

    window.addEventListener('pagehide', triggerFlush);
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibilityChange);

    // Tauri v2 desktop close-request hook: await pending IndexedDB flush before closing window
    let unlistenDesktopClose: (() => void) | null = null;
    let isHandlingDesktopClose = false;
    if (isDesktop) {
      const winApi = window as WindowWithTauriWindowApi;
      const tauriWindow = winApi.__TAURI__?.window?.getCurrentWindow?.();
      const invokeNativeClose = async () => {
        const invokeFn =
          winApi.__TAURI_INTERNALS__?.invoke ?? winApi.__TAURI__?.core?.invoke;
        if (invokeFn) {
          await invokeFn('maharif_close_main_window');
        }
      };

      if (tauriWindow?.onCloseRequested && tauriWindow?.destroy) {
        const destroyFn = tauriWindow.destroy.bind(tauriWindow);
        void tauriWindow
          .onCloseRequested(async (event) => {
            if (isHandlingDesktopClose) {
              event.preventDefault();
              return;
            }
            const hasUnsaved = hasUnsavedPersistenceWork(getCurrentFlushStatus());
            if (!hasUnsaved) return;
            isHandlingDesktopClose = true;
            try {
              await runSafeDesktopCloseSequence({
                hasUnsavedWork: true,
                preventClose: () => event.preventDefault(),
                flushPending: () => retryPendingSave(),
                destroyWindow: destroyFn,
                fallbackClose: invokeNativeClose,
                timeoutMs: 2500,
              });
            } finally {
              isHandlingDesktopClose = false;
            }
          })
          .then((unlisten) => {
            unlistenDesktopClose = unlisten;
          })
          .catch(() => {
            // Non-fatal: native window close proceeds directly
          });
      }
    }

    return () => {
      window.removeEventListener('pagehide', triggerFlush);
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      try {
        unlistenDesktopClose?.();
      } catch {
        // Ignore teardown unlisten error
      }
      triggerFlush();
    };
  }, [flushPendingAutosave, retryPendingSave]);

  const applyMutationCore = useCallback(
    (
      recipe: (current: FontProject) => FontProject,
      options: ProjectMutationOptions = {},
    ): { updated: FontProject; targetId: string } | null => {
      const targetId = options.projectId ?? activeProjectIdRef.current;
      if (!canPersistOrMutateProject(targetId, deletedProjectIdsRef.current)) return null;

      const prev = projectsRef.current;
      const idx = prev.findIndex((p) => p.id === targetId);
      if (idx === -1) return null;

      const current = prev[idx];
      const nowIso = new Date().toISOString();
      const updated = resolveNextProjectOnMutation(current, recipe, nowIso);
      if (!updated) return null;

      // 1. Optional pre-mutation safety snapshot (non-blocking)
      if (options.safetySnapshot) {
        const safetySnap = createProjectSnapshotRecord(
          current,
          options.safetySnapshot.label,
          options.safetySnapshot.reason ?? 'auto_before_batch',
        );
        const maxSnapshots =
          getCurrentStudioPreferences().persistence.maxSnapshotsPerProject ||
          MAX_SNAPSHOTS_PER_PROJECT;
        void repoRef.current
          .saveSnapshot(safetySnap, maxSnapshots)
          .then((kept) => {
            onSafetySnapshotSavedRef.current?.(current.id, kept);
          })
          .catch(() => {
            // Non-blocking safety snapshot
          });
      }

      // 2. Record Undo/Redo transaction step (default: true)
      if (options.recordHistory !== false) {
        const nextHistory = pushProjectHistoryEntry(
          projectHistoryRef.current,
          targetId,
          {
            label: options.label ?? trStore('Project edit', 'تعديل المشروع'),
            beforeProject: current,
            coalesceKey: options.coalesceKey,
            timestamp: Date.now(),
          },
          undefined,
          options.coalesceWindowMs ?? DEFAULT_COALESCE_WINDOW_MS,
        );
        projectHistoryRef.current = nextHistory;
        setProjectHistoryByProject(nextHistory);
      }

      // 3. Invalidate compiled matrix cache for prior project snapshot
      if (options.invalidateCache !== 'none') {
        invalidateCachedCompiledLocalFormats(current);
      }

      // 4. Commit immutable project list update
      const next = [...prev];
      next[idx] = updated;
      if (options.sortByUpdatedAt) {
        next.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      }
      commitProjects(next);

      return { updated, targetId };
    },
    [activeProjectIdRef, commitProjects, projectsRef, repoRef],
  );

  const commitProjectMutation: CommitProjectMutationFn = useCallback(
    (recipe, options = {}) => {
      const committed = applyMutationCore(recipe, options);
      if (!committed) return null;

      const { updated, targetId } = committed;
      if (options.immediate) {
        if (pendingAutosaveProjectRef.current && pendingAutosaveProjectRef.current.id !== targetId) {
          void flushPendingAutosave(targetId);
        } else {
          cancelAutosave();
        }
        void persistProjectImmediate(updated);
      } else {
        scheduleAutosave(updated);
      }
      return updated;
    },
    [
      applyMutationCore,
      cancelAutosave,
      flushPendingAutosave,
      persistProjectImmediate,
      scheduleAutosave,
    ],
  );

  const commitProjectMutationAsync: CommitProjectMutationAsyncFn = useCallback(
    async (recipe, options = {}) => {
      const targetId = options.projectId ?? activeProjectIdRef.current;
      if (!canPersistOrMutateProject(targetId, deletedProjectIdsRef.current)) return null;

      await flushPendingAutosave(targetId);
      const committed = applyMutationCore(recipe, { ...options, immediate: true });
      if (!committed) return null;

      cancelAutosave();
      await persistProjectImmediate(committed.updated);
      return committed.updated;
    },
    [
      activeProjectIdRef,
      applyMutationCore,
      cancelAutosave,
      flushPendingAutosave,
      persistProjectImmediate,
    ],
  );

  const undoProjectMutation = useCallback((): boolean => {
    const targetId = activeProjectIdRef.current;
    if (!canPersistOrMutateProject(targetId, deletedProjectIdsRef.current)) return false;

    const prev = projectsRef.current;
    const idx = prev.findIndex((p) => p.id === targetId);
    if (idx === -1) return false;
    const current = prev[idx];

    const { nextHistoryByProject, restoredProject, undoneLabel } = stepUndoProjectHistory(
      projectHistoryRef.current,
      targetId,
      current,
    );
    if (!restoredProject) return false;

    projectHistoryRef.current = nextHistoryByProject;
    setProjectHistoryByProject(nextHistoryByProject);
    invalidateCachedCompiledLocalFormats(current);

    const stamped: FontProject = {
      ...restoredProject,
      updatedAt: new Date().toISOString(),
    };
    const next = [...prev];
    next[idx] = stamped;
    commitProjects(next);
    onProjectHistoryRestoredRef.current?.(targetId);

    cancelAutosave();
    void persistProjectImmediate(stamped);

    if (undoneLabel) {
      notify(
        'neutral',
        trStore(`Undid: ${undoneLabel}`, `تم التراجع عن: ${undoneLabel}`),
      );
    }
    return true;
  }, [
    activeProjectIdRef,
    cancelAutosave,
    commitProjects,
    notify,
    persistProjectImmediate,
    projectsRef,
  ]);

  const redoProjectMutation = useCallback((): boolean => {
    const targetId = activeProjectIdRef.current;
    if (!canPersistOrMutateProject(targetId, deletedProjectIdsRef.current)) return false;

    const prev = projectsRef.current;
    const idx = prev.findIndex((p) => p.id === targetId);
    if (idx === -1) return false;
    const current = prev[idx];

    const { nextHistoryByProject, restoredProject, redoneLabel } = stepRedoProjectHistory(
      projectHistoryRef.current,
      targetId,
      current,
    );
    if (!restoredProject) return false;

    projectHistoryRef.current = nextHistoryByProject;
    setProjectHistoryByProject(nextHistoryByProject);
    invalidateCachedCompiledLocalFormats(current);

    const stamped: FontProject = {
      ...restoredProject,
      updatedAt: new Date().toISOString(),
    };
    const next = [...prev];
    next[idx] = stamped;
    commitProjects(next);
    onProjectHistoryRestoredRef.current?.(targetId);

    cancelAutosave();
    void persistProjectImmediate(stamped);

    if (redoneLabel) {
      notify(
        'neutral',
        trStore(`Redid: ${redoneLabel}`, `تمت إعادة: ${redoneLabel}`),
      );
    }
    return true;
  }, [
    activeProjectIdRef,
    cancelAutosave,
    commitProjects,
    notify,
    persistProjectImmediate,
    projectsRef,
  ]);

  const clearProjectTransactionHistory = useCallback((projectId: string) => {
    const next = clearProjectHistoryForProject(projectHistoryRef.current, projectId);
    projectHistoryRef.current = next;
    setProjectHistoryByProject(next);
  }, []);

  const clearAllProjectTransactionHistory = useCallback(() => {
    projectHistoryRef.current = {};
    setProjectHistoryByProject({});
  }, []);

  const activeHistory = useMemo(() => {
    if (!activeProjectId) return null;
    return projectHistoryByProject[activeProjectId] ?? null;
  }, [activeProjectId, projectHistoryByProject]);

  const canUndoProject = (activeHistory?.past.length ?? 0) > 0;
  const canRedoProject = (activeHistory?.future.length ?? 0) > 0;
  const lastUndoLabel =
    activeHistory && activeHistory.past.length > 0
      ? activeHistory.past[activeHistory.past.length - 1].label
      : null;
  const lastRedoLabel =
    activeHistory && activeHistory.future.length > 0
      ? activeHistory.future[activeHistory.future.length - 1].label
      : null;
  const hasUnsavedChanges =
    saveState.status === 'saving' || saveState.status === 'error';

  return {
    saveState,
    setSaveState,
    hasUnsavedChanges,
    deletedProjectIdsRef,
    registerSafetySnapshotListener,
    registerProjectHistoryRestoredListener,
    cancelAutosave,
    persistProjectImmediate,
    scheduleAutosave,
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
  };
}
