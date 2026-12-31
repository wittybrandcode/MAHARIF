/**
 * Pure domain decisions for autosave flush safety, multi-project pending queue
 * integrity, and Web / Tauri Desktop window-close protection.
 *
 * Domain-pure: zero React or DOM imports so all edge cases can be verified
 * deterministically via `node:test`.
 */

import type { SaveState } from './types';

export interface PersistenceFlushStatus {
  hasPendingAutosave: boolean;
  inFlightSaveCount: number;
  saveStatus: SaveState['status'];
}

export interface BeforeUnloadGuardDecision {
  /** Whether an immediate async flush should be triggered on unload. */
  shouldFlush: boolean;
  /** Whether browser/WebView2 close should be guarded until writes finish. */
  shouldBlockUnload: boolean;
}

export type AutosaveSchedulingAction =
  | 'schedule_fresh'
  | 'replace_same_project_timer'
  | 'flush_previous_then_schedule';

/**
 * Returns true whenever there is an unpersisted debounced edit, an active
 * repository write in flight, or an unresolved save error awaiting retry.
 */
export function hasUnsavedPersistenceWork(status: PersistenceFlushStatus): boolean {
  return (
    status.hasPendingAutosave ||
    status.inFlightSaveCount > 0 ||
    status.saveStatus === 'saving' ||
    status.saveStatus === 'error'
  );
}

/**
 * Determines how the browser `beforeunload` listener should respond so no
 * pending debounced edit or active IndexedDB transaction is silently dropped.
 */
export function evaluateBeforeUnloadGuard(
  status: PersistenceFlushStatus,
): BeforeUnloadGuardDecision {
  const shouldFlush = status.hasPendingAutosave || status.saveStatus === 'error';
  const shouldBlockUnload =
    status.hasPendingAutosave ||
    status.inFlightSaveCount > 0 ||
    status.saveStatus === 'saving' ||
    status.saveStatus === 'error';
  return { shouldFlush, shouldBlockUnload };
}

/**
 * Decides what to do when scheduling a debounced autosave for `nextProjectId`
 * while `existingPendingProjectId` may already be waiting on a debounce timer.
 *
 * Prevents silent data loss when mutations target Project B before Project A's
 * debounce timer has fired.
 */
export function resolveAutosaveSchedulingAction(
  existingPendingProjectId: string | null,
  nextProjectId: string,
): AutosaveSchedulingAction {
  if (!existingPendingProjectId) return 'schedule_fresh';
  if (existingPendingProjectId === nextProjectId) return 'replace_same_project_timer';
  return 'flush_previous_then_schedule';
}

/**
 * Coordinates a safe Tauri desktop window close:
 * - If no unsaved work exists, returns `{ prevented: false, flushed: false }` immediately.
 * - Otherwise prevents the raw window close, awaits `flushPending()` (bounded by
 *   `timeoutMs` so a hung storage driver can never deadlock exit), and invokes
 *   `destroyWindow()` so the final edit is safely written before exit.
 */
export async function runSafeDesktopCloseSequence(params: {
  hasUnsavedWork: boolean;
  preventClose: () => void;
  flushPending: () => Promise<void>;
  destroyWindow: () => Promise<void> | void;
  fallbackClose?: () => Promise<void> | void;
  timeoutMs?: number;
}): Promise<{ prevented: boolean; flushed: boolean; timedOut: boolean }> {
  const {
    hasUnsavedWork,
    preventClose,
    flushPending,
    destroyWindow,
    fallbackClose,
    timeoutMs = 2500,
  } = params;

  if (!hasUnsavedWork) {
    return { prevented: false, flushed: false, timedOut: false };
  }

  preventClose();

  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    await Promise.race([
      flushPending(),
      new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          timedOut = true;
          resolve();
        }, timeoutMs);
      }),
    ]);
  } catch {
    // Still allow window destruction after a flush failure so the app never hangs
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }

  try {
    await destroyWindow();
  } catch {
    await fallbackClose?.();
  }
  return { prevented: true, flushed: !timedOut, timedOut };
}
