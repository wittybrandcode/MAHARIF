import { useCallback, useEffect, useRef, useState } from 'react';

export function usePwaRegistration() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    let cancelled = false;
    void import('virtual:pwa-register')
      .then(({ registerSW }) => {
        if (cancelled) return;
        updateSwRef.current = registerSW({
          immediate: true,
          onNeedRefresh() {
            if (!cancelled) setUpdateAvailable(true);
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
    };
  }, []);

  const applyUpdate = useCallback(() => {
    setUpdateAvailable(false);
    void updateSwRef.current?.(true);
  }, []);

  const dismissUpdate = useCallback(() => {
    setUpdateAvailable(false);
  }, []);

  return {
    updateAvailable,
    offlineReady,
    applyUpdate,
    dismissUpdate,
  };
}
