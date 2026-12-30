import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  desktopUpdater,
  shouldAutoPromptDesktopUpdate,
  type DesktopUpdateState,
} from '../services/desktopUpdaterService';
import type { DesktopUpdateChannel } from '../services/platformBridge';

interface UseDesktopUpdaterOptions {
  autoCheckOnStartup: boolean;
  channel: DesktopUpdateChannel;
  onBeforeInstall?: () => void | Promise<void>;
}

/**
 * React binding over `desktopUpdater` with delayed silent startup checks
 * (desktop runtime only), automatic once-per-version consent modal prompting,
 * and full user control (Update / Later / Skip / Disable auto-check).
 */
export function useDesktopUpdater({
  autoCheckOnStartup,
  channel,
  onBeforeInstall,
}: UseDesktopUpdaterOptions) {
  const state: DesktopUpdateState = useSyncExternalStore(
    desktopUpdater.subscribe,
    desktopUpdater.getState,
    desktopUpdater.getState,
  );
  const [modalOpen, setModalOpen] = useState(false);
  const autoPromptedVersionRef = useRef<string | null>(null);

  useEffect(() => {
    if (!autoCheckOnStartup || !state.runtime.supportsDesktopAutoUpdate) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void desktopUpdater.checkForUpdates({ silent: true, channel }).then((next) => {
        if (cancelled) return;
        if (shouldAutoPromptDesktopUpdate(next, autoPromptedVersionRef.current) && next.update) {
          autoPromptedVersionRef.current = next.update.version;
          setModalOpen(true);
        }
      });
    }, 3000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [autoCheckOnStartup, channel, state.runtime.supportsDesktopAutoUpdate]);

  const checkNow = useCallback(async () => {
    const next = await desktopUpdater.checkForUpdates({ silent: false, channel });
    if (next.phase === 'available' && next.update) {
      autoPromptedVersionRef.current = next.update.version;
      setModalOpen(true);
    }
    return next;
  }, [channel]);

  const installNow = useCallback(async () => {
    return desktopUpdater.installAvailableUpdate({
      beforeInstall: onBeforeInstall,
      autoRelaunch: true,
    });
  }, [onBeforeInstall]);

  const dismissBanner = useCallback(() => {
    desktopUpdater.dismissBannerForSession();
    setModalOpen(false);
  }, []);

  const skipVersion = useCallback(() => {
    desktopUpdater.skipCurrentUpdateVersion();
    setModalOpen(false);
  }, []);

  const cancelDownload = useCallback(() => {
    return desktopUpdater.cancelDownload();
  }, []);

  const showStatusBarBadge =
    state.update !== null &&
    !state.dismissedBanner &&
    (state.phase === 'available' ||
      state.phase === 'downloading' ||
      state.phase === 'readyToRestart');

  return {
    state,
    modalOpen,
    setModalOpen,
    showStatusBarBadge,
    checkNow,
    installNow,
    cancelDownload,
    dismissBanner,
    skipVersion,
  };
}
