import { lazy, type LazyExoticComponent } from 'react';

export const CHUNK_RELOAD_STORAGE_KEY = 'maharif:chunk-reload-at';
export const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

const DYNAMIC_IMPORT_ERROR_PATTERNS = [
  'failed to fetch dynamically imported module',
  'importing a module script failed',
  'error loading dynamically imported module',
  'failed to load module script',
  'loading chunk',
  'loading css chunk',
  'chunkloaderror',
];

/**
 * Returns true when an error represents a transient or stale Vite/ESM dynamic
 * import failure (e.g. after a server restart, fresh deploy, or brief network drop).
 */
export function isDynamicImportFetchError(error: unknown): boolean {
  if (!error) return false;
  const message =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? `${error.name} ${error.message}`
        : typeof error === 'object' && 'message' in error
          ? String((error as { message: unknown }).message)
          : '';
  const normalized = message.toLowerCase();
  return DYNAMIC_IMPORT_ERROR_PATTERNS.some((pattern) => normalized.includes(pattern));
}

/**
 * Guards automatic page reload on stale chunks so an offline browser never
 * enters an infinite reload loop.
 */
export function shouldTriggerChunkReload(
  lastReloadAt: number | null,
  nowMs: number,
  cooldownMs = CHUNK_RELOAD_COOLDOWN_MS,
): boolean {
  if (lastReloadAt === null || !Number.isFinite(lastReloadAt)) return true;
  if (!Number.isFinite(nowMs)) return false;
  return nowMs - lastReloadAt >= Math.max(0, cooldownMs);
}

function readLastChunkReloadAt(): number | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeLastChunkReloadAt(timestampMs: number): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(timestampMs));
  } catch {
    // Non-blocking storage write
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export interface ImportWithRetryOptions {
  retries?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  onExhaustedChunkError?: () => boolean;
}

/**
 * Retries transient dynamic module imports with short exponential backoff before
 * escalating to a single guarded reload or surfacing the error.
 */
export async function importWithRetry<T>(
  importer: () => Promise<T>,
  options: ImportWithRetryOptions = {},
): Promise<T> {
  const maxRetries = Math.max(0, Math.floor(options.retries ?? 2));
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? 250);
  const sleep = options.sleep ?? defaultSleep;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await importer();
    } catch (error) {
      lastError = error;
      if (!isDynamicImportFetchError(error)) {
        throw error;
      }
      if (attempt < maxRetries) {
        await sleep(baseDelayMs * (attempt + 1));
      }
    }
  }

  if (options.onExhaustedChunkError?.()) {
    // Keep Suspense pending while the browser performs the one-shot reload.
    return new Promise<T>(() => {});
  }

  throw lastError;
}

function tryOneShotPageReload(): boolean {
  if (typeof window === 'undefined') return false;
  const now = Date.now();
  const lastReloadAt = readLastChunkReloadAt();
  if (!shouldTriggerChunkReload(lastReloadAt, now)) {
    return false;
  }
  writeLastChunkReloadAt(now);
  window.location.reload();
  return true;
}

/**
 * Drop-in replacement for `React.lazy` that survives transient dev-server
 * restarts and stale Vite chunk hashes without crashing the workspace.
 */
type LazyComponent =
  Parameters<typeof lazy>[0] extends () => Promise<{ default: infer C }> ? C : never;

export function lazyWithRetry<T extends LazyComponent>(
  importer: () => Promise<{ default: T }>,
): LazyExoticComponent<T> {
  return lazy(() =>
    importWithRetry(importer, {
      retries: 2,
      baseDelayMs: 250,
      onExhaustedChunkError: tryOneShotPageReload,
    }),
  );
}

/**
 * Listens for Vite's `vite:preloadError` event when a stale chunk fails to
 * preload after a deployment or dev-server restart and performs a guarded reload.
 */
export function installVitePreloadErrorHandler(): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    if (tryOneShotPageReload()) {
      event.preventDefault();
    }
  };
  window.addEventListener('vite:preloadError', handler);
  return () => window.removeEventListener('vite:preloadError', handler);
}
