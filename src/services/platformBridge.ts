/**
 * Unified Platform Bridge for MAHARIF (Web Studio + Tauri v2 Windows Desktop).
 *
 * Isolates all host-OS capabilities behind one clean contract so 95%+ of the
 * React/TypeScript application remains identical across browser dev, AI Studio,
 * and compiled Windows desktop installs.
 */

import { APP_RELEASE_INFO } from '../domain/welcomeScreenModel';
import {
  registerNativeFileSaver,
  sanitizeDownloadFilename,
  type NativeFileSavePayload,
} from './fileDownloadService';

export type StudioRuntimeKind = 'tauri-windows' | 'web';
export type DesktopUpdateChannel = 'stable' | 'beta';

export interface PlatformRuntimeInfo {
  runtime: StudioRuntimeKind;
  version: string;
  platform: 'windows' | 'web';
  supportsNativeFileDialog: boolean;
  supportsDesktopAutoUpdate: boolean;
}

export interface DesktopUpdateDescriptor {
  version: string;
  currentVersion: string;
  pubDate: string | null;
  notes: string;
  channel: DesktopUpdateChannel;
  downloadSizeBytes?: number | null;
}

export interface DesktopUpdateProgress {
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
}

export interface NativeSaveResult {
  saved: boolean;
  path?: string;
}

export interface StudioPlatformBridge {
  getRuntimeInfo(): PlatformRuntimeInfo;
  saveFile(payload: NativeFileSavePayload): Promise<NativeSaveResult>;
  revealInExplorer(filePath: string): Promise<boolean>;
  checkForDesktopUpdate(
    channel: DesktopUpdateChannel,
  ): Promise<DesktopUpdateDescriptor | null>;
  downloadAndInstallDesktopUpdate(
    channel: DesktopUpdateChannel,
    onProgress?: (progress: DesktopUpdateProgress) => void,
  ): Promise<void>;
  cancelDesktopUpdateDownload?(): Promise<void>;
  relaunchDesktopApp(): Promise<void>;
}

export const DESKTOP_UPDATE_PROGRESS_EVENT = 'maharif://update-progress';

interface TauriInternalsLike {
  invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

export type TauriEventListenFn = <T = unknown>(
  event: string,
  handler: (event: { payload: T }) => void,
) => Promise<() => void>;

interface WindowWithTauri extends Window {
  __TAURI_INTERNALS__?: TauriInternalsLike;
  __TAURI__?: {
    core?: {
      invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
    };
    event?: {
      listen?: TauriEventListenFn;
    };
  };
}

let customBridgeOverride: StudioPlatformBridge | null = null;
let bridgeInitialized = false;

/**
 * Detects whether MAHARIF is currently running inside a Tauri v2 native desktop shell.
 */
export function isTauriDesktopRuntime(win?: unknown): boolean {
  const target = (win ?? (typeof window !== 'undefined' ? window : undefined)) as
    | WindowWithTauri
    | undefined;
  if (!target || typeof target !== 'object') return false;
  return Boolean(target.__TAURI_INTERNALS__?.invoke || target.__TAURI__?.core?.invoke);
}

function resolveTauriInvoke(win?: unknown): TauriInternalsLike['invoke'] | null {
  const target = (win ?? (typeof window !== 'undefined' ? window : undefined)) as
    | WindowWithTauri
    | undefined;
  if (!target) return null;
  if (typeof target.__TAURI_INTERNALS__?.invoke === 'function') {
    return target.__TAURI_INTERNALS__.invoke.bind(target.__TAURI_INTERNALS__);
  }
  if (typeof target.__TAURI__?.core?.invoke === 'function') {
    return target.__TAURI__.core.invoke.bind(target.__TAURI__.core);
  }
  return null;
}

function resolveTauriEventListen(win?: unknown): TauriEventListenFn | null {
  const target = (win ?? (typeof window !== 'undefined' ? window : undefined)) as
    | WindowWithTauri
    | undefined;
  if (!target || typeof target.__TAURI__?.event?.listen !== 'function') {
    return null;
  }
  return target.__TAURI__.event.listen.bind(target.__TAURI__.event);
}

/**
 * Encodes binary bytes to a Base64 string safely across large font/archive buffers.
 */
export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (bytes.byteLength === 0) return '';
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.byteLength));
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

export function createBrowserPlatformBridge(): StudioPlatformBridge {
  return {
    getRuntimeInfo() {
      return {
        runtime: 'web',
        version: APP_RELEASE_INFO.version,
        platform: 'web',
        supportsNativeFileDialog: false,
        supportsDesktopAutoUpdate: false,
      };
    },
    async saveFile() {
      return { saved: false };
    },
    async revealInExplorer() {
      return false;
    },
    async checkForDesktopUpdate() {
      return null;
    },
    async downloadAndInstallDesktopUpdate() {
      throw new Error('Desktop auto-update is only available in the Windows desktop app.');
    },
    async cancelDesktopUpdateDownload() {
      // No-op in web runtime
    },
    async relaunchDesktopApp() {
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
    },
  };
}

export function createTauriPlatformBridge(
  invokeFn?: TauriInternalsLike['invoke'],
  listenFn?: TauriEventListenFn,
): StudioPlatformBridge {
  const invoke = invokeFn ?? resolveTauriInvoke();
  if (!invoke) {
    return createBrowserPlatformBridge();
  }
  const listen = listenFn ?? resolveTauriEventListen();

  return {
    getRuntimeInfo() {
      return {
        runtime: 'tauri-windows',
        version: APP_RELEASE_INFO.version,
        platform: 'windows',
        supportsNativeFileDialog: true,
        supportsDesktopAutoUpdate: true,
      };
    },
    async saveFile(payload: NativeFileSavePayload): Promise<NativeSaveResult> {
      const safeFilename = sanitizeDownloadFilename(payload.filename);
      const buffer = await payload.blob.arrayBuffer();
      const base64Data = uint8ArrayToBase64(new Uint8Array(buffer));
      const savedPath = await invoke<string | null>('maharif_save_file', {
        filename: safeFilename,
        mimeType: payload.mimeType,
        base64Data,
      });
      return savedPath ? { saved: true, path: savedPath } : { saved: false };
    },
    async revealInExplorer(filePath: string): Promise<boolean> {
      if (!filePath.trim()) return false;
      try {
        await invoke('maharif_reveal_in_explorer', { path: filePath });
        return true;
      } catch {
        return false;
      }
    },
    async checkForDesktopUpdate(
      channel: DesktopUpdateChannel,
    ): Promise<DesktopUpdateDescriptor | null> {
      const result = await invoke<{
        version: string;
        currentVersion?: string;
        pubDate?: string | null;
        notes?: string;
        downloadSizeBytes?: number | null;
      } | null>('maharif_check_update', { channel });

      if (!result || !result.version) {
        return null;
      }

      return {
        version: result.version,
        currentVersion: result.currentVersion ?? APP_RELEASE_INFO.version,
        pubDate: result.pubDate ?? null,
        notes: result.notes ?? '',
        channel,
        downloadSizeBytes:
          typeof result.downloadSizeBytes === 'number' && result.downloadSizeBytes > 0
            ? result.downloadSizeBytes
            : null,
      };
    },
    async downloadAndInstallDesktopUpdate(
      channel: DesktopUpdateChannel,
      onProgress?: (progress: DesktopUpdateProgress) => void,
    ): Promise<void> {
      onProgress?.({ downloadedBytes: 0, totalBytes: null, percent: 2 });
      let unlisten: (() => void) | null = null;
      if (listen && onProgress) {
        try {
          unlisten = await listen<DesktopUpdateProgress>(
            DESKTOP_UPDATE_PROGRESS_EVENT,
            (event) => {
              const payload = event?.payload;
              if (!payload || typeof payload.downloadedBytes !== 'number') return;
              onProgress({
                downloadedBytes: Math.max(0, payload.downloadedBytes),
                totalBytes:
                  typeof payload.totalBytes === 'number' && payload.totalBytes > 0
                    ? payload.totalBytes
                    : null,
                percent:
                  typeof payload.percent === 'number'
                    ? Math.max(0, Math.min(100, Math.round(payload.percent)))
                    : null,
              });
            },
          );
        } catch {
          unlisten = null;
        }
      }
      try {
        await invoke('maharif_install_update', { channel });
        onProgress?.({ downloadedBytes: 1, totalBytes: 1, percent: 100 });
      } finally {
        try {
          unlisten?.();
        } catch {
          // Ignore unlisten errors on teardown
        }
      }
    },
    async cancelDesktopUpdateDownload(): Promise<void> {
      try {
        await invoke('maharif_cancel_update_download');
      } catch {
        // Ignore if native command is unavailable or no download is in flight
      }
    },
    async relaunchDesktopApp(): Promise<void> {
      await invoke('maharif_apply_staged_update_and_relaunch');
    },
  };
}

/**
 * Overrides the active platform bridge (used by unit tests or custom host shells).
 */
export function registerPlatformBridge(bridge: StudioPlatformBridge | null): void {
  customBridgeOverride = bridge;
  if (bridge && bridge.getRuntimeInfo().supportsNativeFileDialog) {
    registerNativeFileSaver(async (payload) => {
      await bridge.saveFile(payload);
    });
  } else if (bridge === null && !isTauriDesktopRuntime()) {
    registerNativeFileSaver(null);
  }
}

export function getPlatformBridge(): StudioPlatformBridge {
  if (customBridgeOverride) {
    return customBridgeOverride;
  }
  if (isTauriDesktopRuntime()) {
    return createTauriPlatformBridge();
  }
  return createBrowserPlatformBridge();
}

export function getPlatformRuntimeInfo(): PlatformRuntimeInfo {
  return getPlatformBridge().getRuntimeInfo();
}

/**
 * Bootstraps host desktop integrations once at startup.
 * In Tauri desktop builds, registers the native Windows Save dialog automatically
 * into `fileDownloadService` while keeping browser builds 100% untouched.
 */
export function initPlatformBridge(): PlatformRuntimeInfo {
  const bridge = getPlatformBridge();
  const info = bridge.getRuntimeInfo();
  if (!bridgeInitialized && info.supportsNativeFileDialog) {
    registerNativeFileSaver(async (payload) => {
      await bridge.saveFile(payload);
    });
    bridgeInitialized = true;
  }
  return info;
}

export function resetPlatformBridgeForTests(): void {
  customBridgeOverride = null;
  bridgeInitialized = false;
  registerNativeFileSaver(null);
}
