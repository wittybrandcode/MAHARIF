import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  desktopUpdater,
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
 * (desktop runtime only) and modal state management.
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

  useEffect(() => {
    if (!autoCheckOnStartup || !state.runtime.supportsDesktopAutoUpdate) {
      return;
    }
    const timer = window.setTimeout(() => {
      void desktopUpdater.checkForUpdates({ silent: true, channel });
    }, 4000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [autoCheckOnStartup, channel, state.runtime.supportsDesktopAutoUpdate]);

  const checkNow = useCallback(async () => {
    const next = await desktopUpdater.checkForUpdates({ silent: false, channel });
    if (next.phase === 'available') {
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
    dismissBanner,
    skipVersion,
  };
}
