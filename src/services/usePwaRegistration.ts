import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildWaitingWorkerKey,
  readDismissedPwaUpdateKey,
  shouldShowPwaUpdatePrompt,
  writeDismissedPwaUpdateKey,
} from './pwaUpdatePolicy';

const UPDATE_CHECK_MIN_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes on tab focus
const UPDATE_CHECK_PERIODIC_MS = 60 * 60 * 1000; // 1 hour background check

export function usePwaRegistration() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const waitingKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    const isDev = Boolean(import.meta.env?.DEV);
    if (isDev) {
      void navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {
          // Ignore restricted iframe contexts
        });
      return;
    }
    let cancelled = false;
    let lastUpdateCheckAt = Date.now();
    let periodicTimer: ReturnType<typeof setInterval> | null = null;

    const checkForUpdates = () => {
      if (isDev || cancelled) return;
      const reg = registrationRef.current;
      if (!reg) return;
      const now = Date.now();
      if (now - lastUpdateCheckAt < UPDATE_CHECK_MIN_INTERVAL_MS) return;
      lastUpdateCheckAt = now;
      void reg.update().catch(() => {
        // Offline or transient network error — ignore silently
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates();
      }
    };

    const evaluateWaitingUpdate = async () => {
      if (cancelled) return;
      const reg =
        registrationRef.current ??
        (await navigator.serviceWorker.getRegistration().catch(() => undefined)) ??
        null;
      registrationRef.current = reg;

      // In development mode, silently advance any waiting dev-sw without nagging the user.
      if (isDev) {
        if (reg?.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
        setUpdateAvailable(false);
        return;
      }

      const waitingKey = buildWaitingWorkerKey(reg);
      waitingKeyRef.current = waitingKey;

      const shouldPrompt = shouldShowPwaUpdatePrompt({
        isDev,
        hasActiveController: Boolean(navigator.serviceWorker.controller),
        waitingWorkerKey: waitingKey,
        dismissedWorkerKey: readDismissedPwaUpdateKey(),
      });

      if (!cancelled && shouldPrompt) {
        setUpdateAvailable(true);
      }
    };

    void import('virtual:pwa-register')
      .then(({ registerSW }) => {
        if (cancelled) return;
        updateSwRef.current = registerSW({
          immediate: true,
          onRegisteredSW(_swUrl, registration) {
            if (cancelled) return;
            registrationRef.current = registration ?? null;

            if (isDev) {
              // Ensure stale dev service workers do not stay pinned in waiting state.
              if (registration?.waiting) {
                registration.waiting.postMessage({ type: 'SKIP_WAITING' });
              }
              return;
            }

            if (registration) {
              document.addEventListener('visibilitychange', handleVisibilityChange);
              periodicTimer = setInterval(() => {
                void registration.update().catch(() => {
                  // Offline — ignore
                });
              }, UPDATE_CHECK_PERIODIC_MS);
            }
          },
          onNeedRefresh() {
            void evaluateWaitingUpdate();
          },
          onOfflineReady() {
            if (!cancelled) setOfflineReady(true);
          },
          onRegisterError(err: unknown) {
            console.warn('[PWA] Service Worker registration skipped:', err);
          },
        });
      })
      .catch(() => {
        // Ignore in non-Vite test runners
      });

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (periodicTimer !== null) {
        clearInterval(periodicTimer);
      }
    };
  }, []);

  const applyUpdate = useCallback(() => {
    setUpdateAvailable(false);
    writeDismissedPwaUpdateKey(null);

    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    let reloaded = false;
    const triggerReload = () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', triggerReload, { once: true });

    const waiting = registrationRef.current?.waiting;
    if (updateSwRef.current) {
      void updateSwRef.current(true).catch(() => {
        waiting?.postMessage({ type: 'SKIP_WAITING' });
        triggerReload();
      });
    } else if (waiting) {
      waiting.postMessage({ type: 'SKIP_WAITING' });
    } else {
      triggerReload();
    }
  }, []);

  const dismissUpdate = useCallback(() => {
    setUpdateAvailable(false);
    const key =
      waitingKeyRef.current ?? buildWaitingWorkerKey(registrationRef.current) ?? 'dismissed';
    writeDismissedPwaUpdateKey(key);
  }, []);

  return {
    updateAvailable,
    offlineReady,
    applyUpdate,
    dismissUpdate,
  };
}
