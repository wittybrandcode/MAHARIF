/**
 * Unified File Download & Native Save Adapter for MAHARIF.
 *
 * Centralizes all browser Blob downloads (fonts, .mft archives, UFO v3, SVG,
 * Illustrator Bridge kits, QA reports, specimens, and preferences) behind one
 * memory-safe API with an extensible hook for Tauri desktop native file dialogs.
 */

export interface NativeFileSavePayload {
  filename: string;
  mimeType: string;
  blob: Blob;
}

export type NativeFileSaver = (payload: NativeFileSavePayload) => void | Promise<void>;

let activeNativeFileSaver: NativeFileSaver | null = null;

/**
 * Registers (or clears with null) a native host file saver (e.g. Tauri dialog + fs).
 * When registered, all studio exports route through it automatically.
 */
export function registerNativeFileSaver(saver: NativeFileSaver | null): void {
  activeNativeFileSaver = saver;
}

export function getRegisteredNativeFileSaver(): NativeFileSaver | null {
  return activeNativeFileSaver;
}

/**
 * Sanitizes a download filename so it is safe across Windows, macOS, and Linux.
 */
export function sanitizeDownloadFilename(
  rawFilename: string,
  fallback = 'maharif-export.bin',
): string {
  const cleaned = rawFilename
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Triggers a safe file download in the browser or delegates to the registered
 * native desktop saver (Tauri) when present.
 */
export function downloadBlobFile(
  blob: Blob,
  filename: string,
  options?: { revokeDelayMs?: number },
): void {
  const safeName = sanitizeDownloadFilename(filename);
  const mimeType = blob.type || 'application/octet-stream';

  if (activeNativeFileSaver) {
    void Promise.resolve(activeNativeFileSaver({ filename: safeName, mimeType, blob })).catch(
      () => {
        // Fallback silently if host dialog was cancelled
      },
    );
    return;
  }

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  const revokeDelayMs = options?.revokeDelayMs ?? 1500;
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, revokeDelayMs);
}

/**
 * Copies a Uint8Array slice into an isolated ArrayBuffer and downloads it safely.
 */
export function downloadBytesFile(
  bytes: Uint8Array,
  filename: string,
  mimeType = 'application/octet-stream',
): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType });
  downloadBlobFile(blob, filename);
}

/**
 * Downloads a UTF-8 text document (JSON, Markdown, SVG, HTML, CSS).
 */
export function downloadTextFile(
  content: string,
  filename: string,
  mimeType = 'text/plain;charset=utf-8',
): void {
  const blob = new Blob([content], { type: mimeType });
  downloadBlobFile(blob, filename);
}
