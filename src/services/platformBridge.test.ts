import assert from 'node:assert/strict';
import test from 'node:test';
import {
  downloadTextFile,
  getRegisteredNativeFileSaver,
} from './fileDownloadService';
import {
  createBrowserPlatformBridge,
  createTauriPlatformBridge,
  DESKTOP_UPDATE_PROGRESS_EVENT,
  getPlatformBridge,
  initPlatformBridge,
  isTauriDesktopRuntime,
  registerPlatformBridge,
  resetPlatformBridgeForTests,
  uint8ArrayToBase64,
} from './platformBridge';

test('isTauriDesktopRuntime detects Tauri v2 window internals cleanly', () => {
  assert.equal(isTauriDesktopRuntime({}), false);
  assert.equal(
    isTauriDesktopRuntime({
      __TAURI_INTERNALS__: {
        invoke: async () => null,
      },
    }),
    true,
  );
  assert.equal(
    isTauriDesktopRuntime({
      __TAURI__: {
        core: {
          invoke: async () => null,
        },
      },
    }),
    true,
  );
});

test('createBrowserPlatformBridge reports web runtime without native desktop capabilities', () => {
  const bridge = createBrowserPlatformBridge();
  const info = bridge.getRuntimeInfo();
  assert.equal(info.runtime, 'web');
  assert.equal(info.supportsNativeFileDialog, false);
  assert.equal(info.supportsDesktopAutoUpdate, false);
});

test('createTauriPlatformBridge delegates file saves and updater IPC commands cleanly', async () => {
  const calls: Array<{ cmd: string; args?: Record<string, unknown> }> = [];
  const bridge = createTauriPlatformBridge(async <T>(cmd: string, args?: Record<string, unknown>) => {
    calls.push({ cmd, args });
    if (cmd === 'maharif_save_file') {
      return 'C:\\Users\\Designer\\Desktop\\Noor.otf' as T;
    }
    if (cmd === 'maharif_check_update') {
      return {
        version: '1.0.1',
        currentVersion: '1.0.0',
        pubDate: '2026-12-28T10:00:00Z',
        notes: 'Improved Arabic ligature hinting.',
      } as T;
    }
    return undefined as T;
  });

  const info = bridge.getRuntimeInfo();
  assert.equal(info.runtime, 'tauri-windows');
  assert.equal(info.supportsNativeFileDialog, true);
  assert.equal(info.supportsDesktopAutoUpdate, true);

  const bytes = new Uint8Array([79, 84, 84, 79]); // OTTO
  const saveResult = await bridge.saveFile({
    filename: 'Noor:Font?.otf',
    mimeType: 'font/otf',
    blob: new Blob([bytes], { type: 'font/otf' }),
  });

  assert.equal(saveResult.saved, true);
  assert.equal(saveResult.path, 'C:\\Users\\Designer\\Desktop\\Noor.otf');
  assert.equal(calls[0].cmd, 'maharif_save_file');
  assert.equal(calls[0].args?.filename, 'Noor-Font-.otf');
  assert.equal(calls[0].args?.base64Data, uint8ArrayToBase64(bytes));

  const update = await bridge.checkForDesktopUpdate('stable');
  assert.ok(update);
  assert.equal(update.version, '1.0.1');
  assert.equal(update.channel, 'stable');

  await bridge.downloadAndInstallDesktopUpdate('stable');
  await bridge.relaunchDesktopApp();
  assert.equal(calls[2].cmd, 'maharif_install_update');
  assert.equal(calls[3].cmd, 'maharif_apply_staged_update_and_relaunch');
});

test('initPlatformBridge routes fileDownloadService through registered desktop saver', async () => {
  resetPlatformBridgeForTests();
  const savedFiles: string[] = [];

  const mockDesktopBridge = createTauriPlatformBridge(async <T>(cmd: string, args?: Record<string, unknown>) => {
    if (cmd === 'maharif_save_file') {
      savedFiles.push(String(args?.filename ?? ''));
      return `C:\\Exports\\${String(args?.filename ?? '')}` as T;
    }
    return undefined as T;
  });

  try {
    registerPlatformBridge(mockDesktopBridge);
    const info = initPlatformBridge();
    assert.equal(info.runtime, 'tauri-windows');
    assert.ok(getRegisteredNativeFileSaver() !== null);
    assert.equal(getPlatformBridge(), mockDesktopBridge);

    downloadTextFile('{"ok":true}', 'maharif-backup.json', 'application/json');
    await new Promise((resolve) => setTimeout(resolve, 15));
    assert.deepEqual(savedFiles, ['maharif-backup.json']);
  } finally {
    resetPlatformBridgeForTests();
  }
});

test('createTauriPlatformBridge streams real download progress events and unlistens cleanly', async () => {
  const received: Array<{ downloadedBytes: number; totalBytes: number | null; percent: number | null }> = [];
  let registeredHandler: ((event: { payload: unknown }) => void) | null = null;
  let unlistenCount = 0;

  const bridge = createTauriPlatformBridge(
    async <T>(cmd: string) => {
      if (cmd === 'maharif_install_update') {
        registeredHandler?.({
          payload: { downloadedBytes: 8_388_608, totalBytes: 16_777_216, percent: 50 },
        });
        registeredHandler?.({
          payload: { downloadedBytes: 16_777_216, totalBytes: 16_777_216, percent: 100 },
        });
      }
      return undefined as T;
    },
    async <T>(event: string, handler: (evt: { payload: T }) => void) => {
      assert.equal(event, DESKTOP_UPDATE_PROGRESS_EVENT);
      registeredHandler = handler as (evt: { payload: unknown }) => void;
      return () => {
        unlistenCount += 1;
      };
    },
  );

  await bridge.downloadAndInstallDesktopUpdate('stable', (progress) => {
    received.push(progress);
  });

  assert.equal(unlistenCount, 1);
  assert.ok(received.some((p) => p.percent === 50 && p.totalBytes === 16_777_216));
  assert.equal(received[received.length - 1]?.percent, 100);
});
