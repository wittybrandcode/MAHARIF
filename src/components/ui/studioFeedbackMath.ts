export type StudioFeedbackTone = 'neutral' | 'success' | 'info' | 'warning' | 'error';

export const MAX_STUDIO_TOASTS = 3;

/**
 * Clamps a progress value to `[0, 100]` for determinate progress bars.
 * Returns `null` when the value represents an indeterminate task.
 */
export function clampProgressPercent(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Determines whether a deferred loader (skeleton/spinner) should become visible
 * after `elapsedMs` to prevent distracting flicker on fast cached transitions.
 */
export function shouldRevealDeferredLoader(elapsedMs: number, delayMs = 120): boolean {
  if (!Number.isFinite(elapsedMs)) return false;
  const safeDelay = Number.isFinite(delayMs) ? Math.max(0, delayMs) : 0;
  return elapsedMs >= safeDelay;
}

/**
 * Appends a toast notification to the visible stack, deduplicating by `id`
 * and capping the stack to at most `maxCount` (default 3) newest entries.
 */
export function enqueueStudioToast<T extends { id: string }>(
  current: readonly T[],
  incoming: T,
  maxCount: number = MAX_STUDIO_TOASTS,
): T[] {
  const safeMax = Number.isFinite(maxCount) ? Math.max(1, Math.floor(maxCount)) : MAX_STUDIO_TOASTS;
  const deduped = current.filter((item) => item.id !== incoming.id);
  const next = [...deduped, incoming];
  if (next.length <= safeMax) return next;
  return next.slice(next.length - safeMax);
}

/**
 * Removes a toast notification matching `id` from the stack without mutating input.
 */
export function removeStudioToast<T extends { id: string }>(
  current: readonly T[],
  id: string,
): T[] {
  return current.filter((item) => item.id !== id);
}

/**
 * Normalizes any toast/status tone string onto the supported semantic tone set.
 */
export function normalizeStudioToastTone(tone?: string | null): StudioFeedbackTone {
  switch (tone) {
    case 'success':
    case 'info':
    case 'warning':
    case 'error':
      return tone;
    default:
      return 'neutral';
  }
}
