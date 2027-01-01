import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareSemver,
  DesktopUpdaterController,
  isNewerVersion,
  shouldAutoPromptDesktopUpdate,
  SKIPPED_DESKTOP_UPDATE_STORAGE_KEY,
} from './desktopUpdaterService';
import { createBrowserPlatformBridge, createTauriPlatformBridge } from './platformBridge';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

test('compareSemver and isNewerVersion handle v-prefixes and beta prereleases accurately', () => {
  assert.equal(compareSemver('1.0.1', '1.0.0') > 0, true);
  assert.equal(compareSemver('v1.2.0', '1.1.9') > 0, true);
  assert.equal(compareSemver('1.0.0', '1.0.0-beta.1') > 0, true);
  assert.equal(compareSemver('1.0.0-beta.2', '1.0.0-beta.1') > 0, true);
  assert.equal(isNewerVersion('1.0.0', '1.0.0'), false);
  assert.equal(isNewerVersion('1.0.1', '1.0.0'), true);
});

test('DesktopUpdaterController handles web runtime silently on startup and clearly on manual check', async () => {
  const controller = new DesktopUpdaterController({
    bridge: () => createBrowserPlatformBridge(),
    storage: createMemoryStorage(),
    now: () => 1700000000000,
  });

  const silentState = await controller.checkForUpdates({ silent: true });
  assert.equal(silentState.phase, 'idle');

  const manualState = await controller.checkForUpdates({ silent: false });
  assert.equal(manualState.phase, 'webRuntime');
  assert.equal(manualState.lastCheckedAt, 1700000000000);
});

test('DesktopUpdaterController discovers update, honors skip-version, runs pre-install hook, and relaunches', async () => {
  const storage = createMemoryStorage();
  const events: string[] = [];

  const mockBridge = createTauriPlatformBridge(async <T>(cmd: string) => {
    events.push(cmd);
    if (cmd === 'maharif_check_update') {
      return {
        version: '99.0.0',
        currentVersion: '1.0.0',
        pubDate: '2026-12-30T00:00:00Z',
        notes: 'Windows file watcher for Illustrator Bridge',
      } as T;
    }
    return undefined as T;
  });

  const controller = new DesktopUpdaterController({
    bridge: () => mockBridge,
    storage,
  });

  const found = await controller.checkForUpdates({ silent: true, channel: 'stable' });
  assert.equal(found.phase, 'available');
  assert.equal(found.update?.version, '99.0.0');
  assert.equal(found.dismissedBanner, false);

  controller.skipCurrentUpdateVersion();
  assert.equal(storage.getItem(SKIPPED_DESKTOP_UPDATE_STORAGE_KEY), '99.0.0');
  assert.equal(controller.getState().dismissedBanner, true);

  // Silent re-check keeps banner dismissed for skipped version
  const recheckedSilent = await controller.checkForUpdates({ silent: true });
  assert.equal(recheckedSilent.dismissedBanner, true);

  // Manual check surfaces update again
  const recheckedManual = await controller.checkForUpdates({ silent: false });
  assert.equal(recheckedManual.dismissedBanner, false);

  let preSaveRan = false;
  const ok = await controller.installAvailableUpdate({
    beforeInstall: async () => {
      preSaveRan = true;
      events.push('beforeInstall:autosave');
    },
  });

  assert.equal(ok, true);
  assert.equal(preSaveRan, true);
  assert.equal(controller.getState().phase, 'readyToRestart');
  const saveIdx = events.indexOf('beforeInstall:autosave');
  const installIdx = events.indexOf('maharif_install_update');
  const relaunchIdx = events.indexOf('maharif_apply_staged_update_and_relaunch');
  assert.ok(saveIdx >= 0 && installIdx > saveIdx && relaunchIdx > installIdx);
});

test('DesktopUpdaterController degrades silently when offline during background check', async () => {
  const offlineBridge = createTauriPlatformBridge(async () => {
    throw new Error('Network unreachable');
  });

  const controller = new DesktopUpdaterController({
    bridge: () => offlineBridge,
    storage: createMemoryStorage(),
  });

  const silentRes = await controller.checkForUpdates({ silent: true });
  assert.equal(silentRes.phase, 'idle');
  assert.equal(silentRes.errorMessage, null);

  const manualRes = await controller.checkForUpdates({ silent: false });
  assert.equal(manualRes.phase, 'error');
  assert.equal(manualRes.errorMessage, 'Network unreachable');
});

test('shouldAutoPromptDesktopUpdate opens consent modal once per version and respects skip/dismiss', () => {
  const sampleUpdate = {
    version: '1.1.0',
    currentVersion: '1.0.0',
    pubDate: null,
    notes: 'New features',
    channel: 'stable' as const,
  };

  assert.equal(
    shouldAutoPromptDesktopUpdate(
      { phase: 'available', update: sampleUpdate, dismissedBanner: false, skippedVersion: null },
      null,
    ),
    true,
  );

  // Already prompted in this session for 1.1.0 -> do not nag again
  assert.equal(
    shouldAutoPromptDesktopUpdate(
      { phase: 'available', update: sampleUpdate, dismissedBanner: false, skippedVersion: null },
      '1.1.0',
    ),
    false,
  );

  // User skipped 1.1.0 -> never auto-prompt
  assert.equal(
    shouldAutoPromptDesktopUpdate(
      { phase: 'available', update: sampleUpdate, dismissedBanner: false, skippedVersion: '1.1.0' },
      null,
    ),
    false,
  );

  // Banner dismissed -> never auto-prompt
  assert.equal(
    shouldAutoPromptDesktopUpdate(
      { phase: 'available', update: sampleUpdate, dismissedBanner: true, skippedVersion: null },
      null,
    ),
    false,
  );

  // A newer 1.2.0 release arrives later -> prompt again even if 1.1.0 was skipped/prompted
  assert.equal(
    shouldAutoPromptDesktopUpdate(
      {
        phase: 'available',
        update: { ...sampleUpdate, version: '1.2.0' },
        dismissedBanner: false,
        skippedVersion: '1.1.0',
      },
      '1.1.0',
    ),
    true,
  );
});

test('DesktopUpdaterController handles mid-download network disconnect and recovers on retry', async () => {
  const storage = createMemoryStorage();
  let installAttempt = 0;
  let relaunchCalls = 0;

  const mockBridge = createTauriPlatformBridge(async <T>(cmd: string) => {
    if (cmd === 'maharif_check_update') {
      return {
        version: '99.0.1',
        currentVersion: '1.5.0',
        pubDate: '2026-12-30T00:00:00Z',
        notes: 'Hotfix',
      } as T;
    }
    if (cmd === 'maharif_install_update') {
      installAttempt += 1;
      if (installAttempt === 1) {
        throw new Error('Failed while streaming installer download: connection reset by peer');
      }
      return undefined as T;
    }
    if (cmd === 'maharif_apply_staged_update_and_relaunch') {
      relaunchCalls += 1;
      return undefined as T;
    }
    return undefined as T;
  });

  const controller = new DesktopUpdaterController({
    bridge: () => mockBridge,
    storage,
  });

  await controller.checkForUpdates({ silent: false });
  const firstTry = await controller.installAvailableUpdate();
  assert.equal(firstTry, false);
  assert.equal(controller.getState().phase, 'error');
  assert.equal(controller.getState().errorKind, 'network');
  assert.equal(controller.getState().progress, null);
  assert.equal(relaunchCalls, 0);

  // Retry succeeds cleanly and relaunches
  const secondTry = await controller.installAvailableUpdate();
  assert.equal(secondTry, true);
  assert.equal(controller.getState().phase, 'readyToRestart');
  assert.equal(controller.getState().errorKind, null);
  assert.equal(relaunchCalls, 1);
});

test('DesktopUpdaterController rejects SHA-256 / corrupted PE installer with integrity errorKind', async () => {
  const storage = createMemoryStorage();
  let relaunchCalls = 0;

  const mockBridge = createTauriPlatformBridge(async <T>(cmd: string) => {
    if (cmd === 'maharif_check_update') {
      return {
        version: '99.0.1',
        currentVersion: '1.5.0',
        pubDate: null,
        notes: '',
      } as T;
    }
    if (cmd === 'maharif_install_update') {
      throw new Error('Installer SHA-256 mismatch (expected abc, got def)');
    }
    if (cmd === 'maharif_apply_staged_update_and_relaunch') {
      relaunchCalls += 1;
      return undefined as T;
    }
    return undefined as T;
  });

  const controller = new DesktopUpdaterController({
    bridge: () => mockBridge,
    storage,
  });

  await controller.checkForUpdates({ silent: false });
  const ok = await controller.installAvailableUpdate();
  assert.equal(ok, false);
  assert.equal(controller.getState().phase, 'error');
  assert.equal(controller.getState().errorKind, 'integrity');
  assert.equal(relaunchCalls, 0);
});

test('DesktopUpdaterController cancels download cleanly, blocks double-clicks, and ignores late completion', async () => {
  const storage = createMemoryStorage();
  const commands: string[] = [];
  let resolveDownload!: () => void;
  let relaunchCalls = 0;

  const mockBridge = createTauriPlatformBridge(async <T>(cmd: string) => {
    commands.push(cmd);
    if (cmd === 'maharif_check_update') {
      return {
        version: '99.1.0',
        currentVersion: '1.5.0',
        pubDate: null,
        notes: 'Major update',
      } as T;
    }
    if (cmd === 'maharif_install_update') {
      await new Promise<void>((resolve) => {
        resolveDownload = resolve;
      });
      return undefined as T;
    }
    if (cmd === 'maharif_apply_staged_update_and_relaunch') {
      relaunchCalls += 1;
      return undefined as T;
    }
    return undefined as T;
  });

  const controller = new DesktopUpdaterController({
    bridge: () => mockBridge,
    storage,
  });

  await controller.checkForUpdates({ silent: false });

  // Start download
  const installPromise = controller.installAvailableUpdate();
  await Promise.resolve();
  assert.equal(controller.getState().phase, 'downloading');

  // Re-entrant double-click is rejected cleanly
  const duplicateCall = await controller.installAvailableUpdate();
  assert.equal(duplicateCall, false);

  // User cancels mid-download
  const cancelled = await controller.cancelDownload();
  assert.equal(cancelled, true);
  assert.equal(controller.getState().phase, 'available');
  assert.equal(controller.getState().progress, null);
  assert.equal(controller.getState().errorKind, null);
  assert.ok(commands.includes('maharif_cancel_update_download'));

  // Late resolution from the old download must NOT transition to readyToRestart or relaunch
  resolveDownload();
  const installResult = await installPromise;
  assert.equal(installResult, false);
  assert.equal(controller.getState().phase, 'available');
  assert.equal(relaunchCalls, 0);
});

test('DesktopUpdaterController classifies pre-install snapshot failure as precheck and aborts download', async () => {
  const storage = createMemoryStorage();
  const commands: string[] = [];

  const mockBridge = createTauriPlatformBridge(async <T>(cmd: string) => {
    commands.push(cmd);
    if (cmd === 'maharif_check_update') {
      return {
        version: '99.1.0',
        currentVersion: '1.5.0',
        pubDate: null,
        notes: '',
      } as T;
    }
    return undefined as T;
  });

  const controller = new DesktopUpdaterController({
    bridge: () => mockBridge,
    storage,
  });

  await controller.checkForUpdates({ silent: false });
  const ok = await controller.installAvailableUpdate({
    beforeInstall: async () => {
      throw new Error('Disk full while saving project snapshot');
    },
  });

  assert.equal(ok, false);
  assert.equal(controller.getState().phase, 'error');
  assert.equal(controller.getState().errorKind, 'precheck');
  assert.equal(commands.includes('maharif_install_update'), false);
  assert.equal(commands.includes('maharif_apply_staged_update_and_relaunch'), false);
});

test('DesktopUpdaterController clears stale skippedVersion when a newer release supersedes it', async () => {
  const storage = createMemoryStorage();
  let remoteVersion = '99.0.1';

  const mockBridge = createTauriPlatformBridge(async <T>(cmd: string) => {
    if (cmd === 'maharif_check_update') {
      return {
        version: remoteVersion,
        currentVersion: '1.5.0',
        pubDate: null,
        notes: `Release ${remoteVersion}`,
      } as T;
    }
    return undefined as T;
  });

  const controller = new DesktopUpdaterController({
    bridge: () => mockBridge,
    storage,
  });

  await controller.checkForUpdates({ silent: true });
  controller.skipCurrentUpdateVersion();
  assert.equal(storage.getItem(SKIPPED_DESKTOP_UPDATE_STORAGE_KEY), '99.0.1');

  // Newer 99.1.0 arrives -> stale skipped 99.0.1 is cleared and 99.1.0 surfaces immediately
  remoteVersion = '99.1.0';
  const next = await controller.checkForUpdates({ silent: true });
  assert.equal(next.phase, 'available');
  assert.equal(next.update?.version, '99.1.0');
  assert.equal(next.skippedVersion, null);
  assert.equal(next.dismissedBanner, false);
  assert.equal(storage.getItem(SKIPPED_DESKTOP_UPDATE_STORAGE_KEY), null);
});
