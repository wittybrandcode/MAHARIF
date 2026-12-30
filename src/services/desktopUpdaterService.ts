/**
 * Desktop Auto-Update Controller for MAHARIF (Tauri v2 Windows).
 *
 * Provides a resilient, offline-safe update state machine:
 * - Silent background checks on startup (desktop runtime only)
 * - Manual checks from About & Release Notes modal
 * - Mandatory pre-install auto-save hook before restarting
 * - Skip-version persistence so designers are never nagged mid-session
 */

import { APP_RELEASE_INFO } from '../domain/welcomeScreenModel';
import {
  getPlatformBridge,
  type DesktopUpdateChannel,
  type DesktopUpdateDescriptor,
  type DesktopUpdateProgress,
  type PlatformRuntimeInfo,
  type StudioPlatformBridge,
} from './platformBridge';

export const SKIPPED_DESKTOP_UPDATE_STORAGE_KEY = 'maharif_skipped_desktop_update_v1';

export type DesktopUpdatePhase =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'readyToRestart'
  | 'upToDate'
  | 'webRuntime'
  | 'error';

export type DesktopUpdateErrorKind = 'network' | 'integrity' | 'precheck' | 'unknown';

export interface DesktopUpdateState {
  phase: DesktopUpdatePhase;
  runtime: PlatformRuntimeInfo;
  update: DesktopUpdateDescriptor | null;
  progress: DesktopUpdateProgress | null;
  errorMessage: string | null;
  errorKind: DesktopUpdateErrorKind | null;
  lastCheckedAt: number | null;
  skippedVersion: string | null;
  dismissedBanner: boolean;
}

export function isDesktopUpdateCancelledError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  return /UPDATE_CANCELLED|cancelled by user/i.test(msg);
}

export function classifyDesktopUpdateError(message: string): DesktopUpdateErrorKind {
  const lower = message.toLowerCase();
  if (
    lower.includes('sha-256') ||
    lower.includes('sha256') ||
    lower.includes('integrity') ||
    lower.includes('not a valid windows executable') ||
    lower.includes('incomplete') ||
    lower.includes('trusted github') ||
    lower.includes('corrupt')
  ) {
    return 'integrity';
  }
  if (
    lower.includes('network') ||
    lower.includes('connect') ||
    lower.includes('interrupted') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('http ') ||
    lower.includes('offline') ||
    lower.includes('dns') ||
    lower.includes('socket')
  ) {
    return 'network';
  }
  if (lower.includes('snapshot') || lower.includes('backup') || lower.includes('pending save')) {
    return 'precheck';
  }
  return 'unknown';
}

interface SemverParts {
  major: number;
  minor: number;
  patch: number;
  prerelease: string;
}

function parseSemver(raw: string): SemverParts | null {
  const cleaned = raw.trim().replace(/^v/i, '');
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(cleaned);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? '',
  };
}

/**
 * Compares two semantic version strings (returns >0 if `a > b`, <0 if `a < b`, 0 if equal).
 * Stable releases sort higher than prereleases of the same major.minor.patch (1.0.0 > 1.0.0-beta.1).
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return a.localeCompare(b);

  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;

  if (!pa.prerelease && pb.prerelease) return 1;
  if (pa.prerelease && !pb.prerelease) return -1;
  return pa.prerelease.localeCompare(pb.prerelease);
}

export function isNewerVersion(candidate: string, current: string = APP_RELEASE_INFO.version): boolean {
  return compareSemver(candidate, current) > 0;
}

/**
 * Pure policy deciding whether a newly discovered update should open the
 * interactive consent modal automatically on startup.
 * Never prompts for skipped versions, dismissed banners, or a version already prompted this session.
 */
export function shouldAutoPromptDesktopUpdate(
  state: Pick<DesktopUpdateState, 'phase' | 'update' | 'dismissedBanner' | 'skippedVersion'>,
  lastPromptedVersion: string | null,
): boolean {
  if (state.phase !== 'available' || !state.update) return false;
  if (state.dismissedBanner) return false;
  if (state.skippedVersion === state.update.version) return false;
  if (lastPromptedVersion === state.update.version) return false;
  return true;
}

function readSkippedVersion(storage?: Pick<Storage, 'getItem'> | null): string | null {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return null;
  try {
    const val = target.getItem(SKIPPED_DESKTOP_UPDATE_STORAGE_KEY);
    return val && val.trim().length > 0 ? val.trim() : null;
  } catch {
    return null;
  }
}

function writeSkippedVersion(
  version: string | null,
  storage?: Pick<Storage, 'setItem' | 'removeItem'> | null,
): void {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return;
  try {
    if (version) {
      target.setItem(SKIPPED_DESKTOP_UPDATE_STORAGE_KEY, version);
    } else {
      target.removeItem(SKIPPED_DESKTOP_UPDATE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restriction in private windows
  }
}

export interface DesktopUpdaterControllerOptions {
  bridge?: () => StudioPlatformBridge;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  now?: () => number;
}

export class DesktopUpdaterController {
  private readonly getBridge: () => StudioPlatformBridge;
  private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null | undefined;
  private readonly now: () => number;
  private listeners = new Set<() => void>();
  private activeInstallId = 0;
  private state: DesktopUpdateState;

  constructor(options: DesktopUpdaterControllerOptions = {}) {
    this.getBridge = options.bridge ?? getPlatformBridge;
    this.storage = options.storage;
    this.now = options.now ?? (() => Date.now());
    const runtime = this.getBridge().getRuntimeInfo();
    this.state = {
      phase: 'idle',
      runtime,
      update: null,
      progress: null,
      errorMessage: null,
      errorKind: null,
      lastCheckedAt: null,
      skippedVersion: readSkippedVersion(this.storage),
      dismissedBanner: false,
    };
  }

  getState = (): DesktopUpdateState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private setState(patch: Partial<DesktopUpdateState>): void {
    this.state = {
      ...this.state,
      ...patch,
    };
    for (const listener of this.listeners) {
      listener();
    }
  }

  async checkForUpdates(options?: {
    silent?: boolean;
    channel?: DesktopUpdateChannel;
  }): Promise<DesktopUpdateState> {
    const silent = options?.silent ?? false;
    const channel: DesktopUpdateChannel = options?.channel ?? 'stable';
    const bridge = this.getBridge();
    const runtime = bridge.getRuntimeInfo();

    if (!runtime.supportsDesktopAutoUpdate) {
      this.setState({
        runtime,
        phase: silent ? 'idle' : 'webRuntime',
        errorMessage: null,
        errorKind: null,
        lastCheckedAt: this.now(),
      });
      return this.state;
    }

    if (this.state.phase === 'checking' || this.state.phase === 'downloading') {
      return this.state;
    }

    this.setState({
      runtime,
      phase: 'checking',
      errorMessage: null,
      errorKind: null,
    });

    try {
      const candidate = await bridge.checkForDesktopUpdate(channel);
      const checkedAt = this.now();

      if (!candidate || !isNewerVersion(candidate.version, runtime.version)) {
        this.setState({
          phase: silent ? 'idle' : 'upToDate',
          update: null,
          progress: null,
          errorMessage: null,
          errorKind: null,
          lastCheckedAt: checkedAt,
        });
        return this.state;
      }

      // If a newer release superseded an older skipped version, automatically clear stale skip
      let nextSkipped = this.state.skippedVersion;
      if (nextSkipped && isNewerVersion(candidate.version, nextSkipped)) {
        writeSkippedVersion(null, this.storage);
        nextSkipped = null;
      }

      const isSkipped = silent && nextSkipped === candidate.version;
      this.setState({
        phase: 'available',
        update: candidate,
        progress: null,
        errorMessage: null,
        errorKind: null,
        lastCheckedAt: checkedAt,
        skippedVersion: nextSkipped,
        dismissedBanner: isSkipped,
      });
      return this.state;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Update check failed';
      this.setState({
        phase: silent ? 'idle' : 'error',
        errorMessage: silent ? null : message,
        errorKind: silent ? null : classifyDesktopUpdateError(message),
        lastCheckedAt: this.now(),
      });
      return this.state;
    }
  }

  async installAvailableUpdate(options?: {
    beforeInstall?: () => void | Promise<void>;
    autoRelaunch?: boolean;
  }): Promise<boolean> {
    const update = this.state.update;
    const bridge = this.getBridge();
    if (
      !update ||
      !bridge.getRuntimeInfo().supportsDesktopAutoUpdate ||
      this.state.phase === 'downloading' ||
      this.state.phase === 'readyToRestart'
    ) {
      return false;
    }

    const installId = this.activeInstallId + 1;
    this.activeInstallId = installId;

    this.setState({
      phase: 'downloading',
      progress: { downloadedBytes: 0, totalBytes: null, percent: 5 },
      errorMessage: null,
      errorKind: null,
    });

    try {
      if (options?.beforeInstall) {
        try {
          await options.beforeInstall();
        } catch (preErr) {
          if (this.activeInstallId !== installId) return false;
          const preMsg =
            preErr instanceof Error
              ? `Pre-update backup failed: ${preErr.message}`
              : 'Pre-update backup snapshot failed.';
          this.setState({
            phase: 'error',
            progress: null,
            errorMessage: preMsg,
            errorKind: 'precheck',
          });
          return false;
        }
      }

      if (this.activeInstallId !== installId) return false;

      await bridge.downloadAndInstallDesktopUpdate(update.channel, (progress) => {
        if (this.activeInstallId !== installId) return;
        this.setState({ progress });
      });

      if (this.activeInstallId !== installId) return false;

      this.setState({
        phase: 'readyToRestart',
        progress: { downloadedBytes: 1, totalBytes: 1, percent: 100 },
        errorMessage: null,
        errorKind: null,
      });

      if (options?.autoRelaunch !== false) {
        await bridge.relaunchDesktopApp();
      }
      return true;
    } catch (err) {
      if (this.activeInstallId !== installId || isDesktopUpdateCancelledError(err)) {
        if (this.getState().phase === 'downloading') {
          this.setState({
            phase: 'available',
            progress: null,
            errorMessage: null,
            errorKind: null,
          });
        }
        return false;
      }
      const message = err instanceof Error ? err.message : 'Failed to install update';
      this.setState({
        phase: 'error',
        progress: null,
        errorMessage: message,
        errorKind: classifyDesktopUpdateError(message),
      });
      return false;
    }
  }

  async cancelDownload(): Promise<boolean> {
    if (this.state.phase !== 'downloading') {
      return false;
    }
    this.activeInstallId += 1;
    this.setState({
      phase: 'available',
      progress: null,
      errorMessage: null,
      errorKind: null,
    });
    const bridge = this.getBridge();
    if (bridge.cancelDesktopUpdateDownload) {
      await bridge.cancelDesktopUpdateDownload();
    }
    return true;
  }

  dismissBannerForSession(): void {
    this.setState({ dismissedBanner: true });
  }

  skipCurrentUpdateVersion(): void {
    const version = this.state.update?.version ?? null;
    if (!version) return;
    writeSkippedVersion(version, this.storage);
    this.setState({
      skippedVersion: version,
      dismissedBanner: true,
    });
  }

  clearSkippedVersion(): void {
    writeSkippedVersion(null, this.storage);
    this.setState({ skippedVersion: null });
  }
}

export const desktopUpdater = new DesktopUpdaterController();
