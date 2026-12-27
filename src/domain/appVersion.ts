import packageJson from '../../package.json';

function normalizeAppVersion(raw: unknown): string {
  const cleaned = typeof raw === 'string' ? raw.trim().replace(/^v/i, '') : '';
  return cleaned.length > 0 ? cleaned : '1.0.0';
}

/**
 * Single Source of Truth for the MAHARIF application version across
 * boot screen, Welcome Studio, top header, status bar, About modal,
 * and the Windows desktop self-updater.
 *
 * Driven directly from `package.json` and synchronized with
 * `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml` via `npm run version:sync`.
 */
export const APP_VERSION: string = normalizeAppVersion(packageJson.version);

export const APP_VERSION_TAG: string = `v${APP_VERSION}`;

export function formatVersionTag(version: string = APP_VERSION): string {
  const cleaned = version.trim().replace(/^v/i, '');
  return cleaned ? `v${cleaned}` : APP_VERSION_TAG;
}
