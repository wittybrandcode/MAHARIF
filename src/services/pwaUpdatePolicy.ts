export const DISMISSED_PWA_UPDATE_KEY = 'maharif_dismissed_pwa_update_v1';

export interface PwaUpdatePromptDecisionInput {
  isDev: boolean;
  hasActiveController: boolean;
  waitingWorkerKey: string | null;
  dismissedWorkerKey: string | null;
}

/**
 * Decides whether the in-app "A studio update is ready" prompt should be displayed.
 * - Suppressed in Vite dev mode (`dev-sw.js` regenerates on every dev restart).
 * - Suppressed on first-time Service Worker install (no active controller to replace).
 * - Suppressed if the user already dismissed this exact waiting update in the current session.
 */
export function shouldShowPwaUpdatePrompt(input: PwaUpdatePromptDecisionInput): boolean {
  if (input.isDev) return false;
  if (!input.hasActiveController) return false;
  if (
    input.waitingWorkerKey &&
    input.dismissedWorkerKey &&
    input.waitingWorkerKey === input.dismissedWorkerKey
  ) {
    return false;
  }
  return true;
}

export function buildWaitingWorkerKey(registration: ServiceWorkerRegistration | null | undefined): string | null {
  const waiting = registration?.waiting;
  if (!waiting) return null;
  return `${waiting.scriptURL}::${waiting.state}`;
}

export function readDismissedPwaUpdateKey(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(DISMISSED_PWA_UPDATE_KEY);
  } catch {
    return null;
  }
}

export function writeDismissedPwaUpdateKey(key: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (key) {
      window.sessionStorage.setItem(DISMISSED_PWA_UPDATE_KEY, key);
    } else {
      window.sessionStorage.removeItem(DISMISSED_PWA_UPDATE_KEY);
    }
  } catch {
    // Ignore storage restrictions in private browsing
  }
}
