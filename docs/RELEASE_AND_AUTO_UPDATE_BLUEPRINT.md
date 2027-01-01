# Production Release, Versioning & In-App Self-Update Blueprint (GitHub → Windows Desktop `.exe`)

> **How to use this document with any AI coding assistant:**
> Copy this file into any Web/Desktop repository (React + Vite + TypeScript + Tauri v2), fill in the **Project Configuration Table** below, and instruct the AI:
> *"Implement the complete Release, Single-Source Versioning, In-App Self-Update, Safe Close, and GitHub Actions Windows Release Pipeline described in `RELEASE_AND_AUTO_UPDATE_BLUEPRINT.md`."*

---

## 0. Project Configuration (Fill Before Implementation)

| Placeholder | Example | Your Value |
| :--- | :--- | :--- |
| `<APP_NAME>` | `MAHARIF` | `<!-- e.g. MyStudio -->` |
| `<APP_NAME_AR>` | `محارف` | `<!-- optional localized name -->` |
| `<APP_IDENTIFIER>` | `app.maharif.studio` | `<!-- reverse-DNS Tauri ID -->` |
| `<EXE_BINARY_NAME>` | `maharif-studio` | `<!-- Cargo package & exe name -->` |
| `<GITHUB_OWNER>/<GITHUB_REPO>` | `wittybrandcode/MAHARIF` | `<!-- GitHub repo slug -->` |
| `<PROJECT_FILE_EXT>` | `mft` (optional) | `<!-- optional file association -->` |
| `<PRIMARY_LOCALES>` | `ar`, `en` | `<!-- UI locales -->` |

---

## 1. Architecture Overview

This architecture turns any Git repository into a **zero-friction, automated desktop release machine** with six guarantees:

1. **Single Source of Truth Version:** Updating the version once (`npm run version:sync -- X.Y.Z`) updates `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, UI badges, About screen, and updater comparisons simultaneously.
2. **Zero-Admin Windows Installer (`currentUser` NSIS):** End users install and update without Windows UAC Administrator prompts.
3. **Direct GitHub Releases Self-Updater (No Paid Update Server):** Installed copies query GitHub Releases over HTTPS, stream the new `.exe` inside the app with live MB/`%` progress, verify SHA-256 + Windows PE binary headers, snapshot active user work, upgrade silently (`/S`), and auto-relaunch.
4. **Resilient Edge-Case Handling:** Supports mid-download cancellation, network timeout/disconnect recovery, version skipping (auto-cleared when a newer release arrives), offline silent degradation, and double-click guards.
5. **Safe Native Window Close:** Guarantees clicking the Windows `×` button flushes pending writes within a bounded timeout and **never** hangs or gets blocked by missing Tauri permissions or WebView2 prompts.
6. **Automated Repository-to-Release CI/CD:** Pushing a bumped version in `package.json` to `main` automatically runs TypeScript checks, all unit tests (zero orphaned test folders), frontend production build, Rust `cargo test`, builds the signed/verified Windows `.exe`, and publishes the GitHub Release — skipping automatically if the tag already exists.

---

## 2. Pillar 1 — Single Source of Truth Versioning

### Required Files
1. **`src/domain/appVersion.ts`**
   - Imports `package.json` directly (`import packageJson from '../../package.json'`).
   - Exports `APP_VERSION` (normalized SemVer without leading `v`), `APP_VERSION_TAG` (`v${APP_VERSION}`), and `formatVersionTag()`.
   - Every UI surface (Header, Status Bar, Welcome Screen, About Modal, Updater) MUST read exclusively from `APP_VERSION` / `APP_VERSION_TAG`. Never hardcode version strings elsewhere.

2. **`scripts/sync-version.mjs`**
   - CLI usage: `npm run version:sync -- 1.5.0` (accepts optional leading `v` and prereleases like `1.5.0-beta.1`).
   - Validates strict SemVer regex: `/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/`.
   - Synchronizes `version` in:
     - `package.json`
     - `src-tauri/tauri.conf.json`
     - `src-tauri/Cargo.toml` (only under `[package]` section)

3. **`src/domain/appVersion.test.ts` (Mandatory Parity Guard Test)**
   - Asserts `APP_VERSION` is valid SemVer and matches `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, and `APP_RELEASE_INFO.version` identically. If any file drifts, CI fails immediately.

---

## 3. Pillar 2 — Dual-Runtime Platform Bridge (`Web` vs `Tauri v2`)

Create `src/services/platformBridge.ts` isolating all OS capabilities behind one interface (`StudioPlatformBridge`):

```ts
export type DesktopUpdateChannel = 'stable' | 'beta';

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

export interface StudioPlatformBridge {
  getRuntimeInfo(): {
    runtime: 'tauri-windows' | 'web';
    version: string;
    supportsNativeFileDialog: boolean;
    supportsDesktopAutoUpdate: boolean;
  };
  checkForDesktopUpdate(channel: DesktopUpdateChannel): Promise<DesktopUpdateDescriptor | null>;
  downloadAndInstallDesktopUpdate(
    channel: DesktopUpdateChannel,
    onProgress?: (progress: DesktopUpdateProgress) => void,
  ): Promise<void>;
  cancelDesktopUpdateDownload?(): Promise<void>;
  relaunchDesktopApp(): Promise<void>;
}
```

- Detect desktop runtime via `window.__TAURI_INTERNALS__?.invoke || window.__TAURI__?.core?.invoke` (with `"withGlobalTauri": true` in `tauri.conf.json`).
- Provide both `createBrowserPlatformBridge()` (safe no-op for web dev/preview) and `createTauriPlatformBridge()` (injectable invoke function so **100% of updater logic is unit-testable in Node without launching Tauri**).

---

## 4. Pillar 3 — Hardened Rust Self-Updater (`src-tauri/src/lib.rs`)

### Managed States
- `StagedUpdateState(Mutex<Option<PathBuf>>)` — tracks verified staged installer path in `%TEMP%/<APP_NAME>-Update/`.
- `UpdateCancelState(Arc<AtomicBool>)` — atomic cancel flag shared between `install_update` and `cancel_update_download`.

### Required Tauri Commands
1. **`check_update(app, channel)`**:
   - Queries `https://api.github.com/repos/<GITHUB_OWNER>/<GITHUB_REPO>/releases/latest` (for `stable`) or `/releases?per_page=15` (for `beta` or fallback if no latest).
   - Selects the best `.exe` installer asset (preferring `*setup*` + `*x64*`).
   - Compares SemVer (`compare_semver`, handling `v`-prefixes and prereleases: `1.0.0 > 1.0.0-beta.1`).
   - Returns `Option<UpdateCheckPayload>` containing `version`, `currentVersion`, `pubDate`, `notes`, and `downloadSizeBytes` (`asset.size`).

2. **`cancel_update_download(cancel_state, staged)`**:
   - Sets `cancel_state` to `true` (`Ordering::SeqCst`) and deletes any staged partial `.exe`.

3. **`install_update(app, channel, staged, cancel_state)`**:
   - Resets `cancel_state` to `false`.
   - **Strict Transport & Redirect Security:**
     - HTTPS only, port 443 only.
     - Allowlisted hosts only: `api.github.com`, `github.com`, `objects.githubusercontent.com`, `release-assets.githubusercontent.com`, `github-releases.githubusercontent.com`.
     - Custom `reqwest::redirect::Policy` blocking any redirect outside the allowlist or >8 hops.
     - Timeouts: `connect_timeout(15s)`, `read_timeout(30s)`, overall request timeout (`300s`).
   - **Streaming Download with Live Progress & Cancel:**
     - Streams response chunks to a sanitized temp path (`sanitize_version_for_filename` strips path traversal `..`, `/`, `\`).
     - Checks `cancel_state` before fetch, on every chunk, and before staging; on cancel, deletes the partial file and returns `Err("UPDATE_CANCELLED")`.
     - Emits throttled progress events (`<app>://update-progress`) on each whole percentage point (or every 128 KB when `Content-Length` is unknown).
   - **Multi-Layer Binary Verification (Abort & Delete File on Any Failure):**
     1. Minimum file size check (`>= 100 KB`).
     2. Exact `downloaded_bytes == expected_len` check when `Content-Length` is present.
     3. Windows PE executable header validation: checks `MZ` magic at bytes `0..2` AND `PE\0\0` at `e_lfanew` (`u32::from_le_bytes` at bytes `60..64` using overflow-safe `checked_add(4)`).
     4. SHA-256 verification against GitHub's `asset.digest` (`sha256:<64-hex>`) OR fallback companion checksum asset (`<installer>.sha256`, `SHA256SUMS.txt`, `checksums.txt`).
     - *(Rust tip: When writing `select_checksum_asset`, always annotate explicit lifetime `'a` on `assets: &'a [GithubAsset] -> Option<&'a GithubAsset>` to avoid `E0106`.)*

4. **`apply_staged_update_and_relaunch(app, staged)`**:
   - On Windows, spawns a hidden PowerShell handoff script (`CREATE_NO_WINDOW = 0x0800_0000`, passing PID/paths via environment variables — **never** string-interpolated shell commands!):
     1. Polls until current app PID exits (up to 15s).
     2. Executes `Start-Process -FilePath $setup -ArgumentList '/S' -Wait` (silent NSIS upgrade).
     3. Relaunches the upgraded executable (`$env:UPD_EXE`, with fallback to `%LOCALAPPDATA%\<APP_NAME>\<EXE_BINARY_NAME>.exe`).
     4. Cleans up the temporary setup `.exe`.
   - Calls `app.exit(0)` after a short `180ms` grace window.

5. **`close_main_window(app)`**:
   - Calls `window.destroy()` on the `"main"` webview window, falling back to `app.exit(0)` so the app can never get trapped open.

### Rust Unit Tests (`#[cfg(test)]` in `src-tauri/src/lib.rs`)
Must unit-test:
- SemVer comparison (`v`-prefixes, prereleases, equal/older versions).
- GitHub URL allowlist (blocks `http://`, foreign domains, non-443 ports).
- Filename version sanitizer (blocks `../` traversal).
- SHA-256 digest & `SHA256SUMS.txt` parser.
- Windows PE header validator (accepts valid `MZ` + `PE\0\0`, rejects HTML error pages / corrupted headers).

---

## 5. Pillar 4 — Frontend Update State Machine & Hook

### `src/services/desktopUpdaterService.ts`
- Pure external store (`useSyncExternalStore`-compatible) with phases:
  `idle | checking | available | downloading | readyToRestart | upToDate | webRuntime | error`.
- Error classification (`classifyDesktopUpdateError(message)`):
  - `'network'` (offline, connection reset, timeout, HTTP errors)
  - `'integrity'` (SHA-256 mismatch, invalid PE executable, untrusted host, incomplete download)
  - `'precheck'` (pre-install project backup/snapshot failed)
  - `'unknown'`
- **Critical Guarantees:**
  1. **Silent Startup Check:** Triggered once after a `3000ms` delay (desktop runtime only). Offline/network errors during silent checks return silently to `'idle'` without disturbing the user.
  2. **Skip Version + Auto-Reset:** Skipping `1.4.0` persists in `localStorage` and suppresses auto-prompts for `1.4.0`; when `1.5.0` is later discovered, stale `skippedVersion` is automatically cleared so the newer release surfaces.
  3. **Mandatory Pre-Install Safety Hook:** `installAvailableUpdate({ beforeInstall })` awaits autosave/snapshot backup **before** starting download; if `beforeInstall` throws, aborts immediately with `errorKind: 'precheck'` and never downloads or relaunches.
  4. **Re-Entrancy & Cancellation Safety:** Uses a monotonic `activeInstallId` counter. Double-clicking Update returns `false`. Calling `cancelDownload()` increments `activeInstallId`, invokes `cancelDesktopUpdateDownload()`, immediately restores phase `'available'`, and discards any late progress/completion/error callbacks from the cancelled run.

---

## 6. Pillar 5 — Clean, High-Signal Update Modal UX

### `src/services/desktopUpdateNotes.ts` (Pure, Unit-Tested)
- Strips raw Markdown syntax (`##`, `**`, `` ` ``, markdown links, leading `-`/`*`).
- Filters out redundant installer boilerplate (`Windows Installer`, `NSIS`, `x64-setup.exe`, `Direct Self-Update`, duplicate version headings) so installed users never see raw setup instructions inside the app.
- For bilingual release bodies, automatically selects bullets matching the user's active UI locale (`ar` vs `en`).
- Falls back cleanly to curated local release notes or a concise single-line stability note.
- Formats `pubDate` (localized short date) and `downloadSizeBytes` (`X.X MB` / `X KB`).

### `DesktopUpdateModal` Design Rules
- **Header:** App icon + concise title (`Update Available` / `تحديث جديد متاح`).
- **Single Compact Transition Row:** `v1.4.0 → v1.5.0` (flip arrow to `←` in RTL!) alongside quiet unboxed metadata (`Dec 30, 2026 · 9.0 MB`). No static pills, no nested boxes.
- **Scannable Highlights (`What's New` / `ما الجديد`):** Max 4–5 clean bullet items with `dir="auto"` per line.
- **Quiet Reassurance + Short Toggle:** One calm line (`Your active project is saved automatically before restarting.`) + concise startup check checkbox (`Check for updates automatically on startup`).
- **Contextual Footer:** `Skip version` on the secondary side; `Later` (switches to `Cancel Download` while downloading) + primary `Update & Restart` (switches to `Retry` on error) on the primary side.
- **Error Recovery Hint:** Shows tailored 1-line guidance matching `errorKind` (`network` / `integrity` / `precheck`).

---

## 7. Pillar 6 — Safe Desktop Window Close & Tauri v2 Configuration (Critical Gotchas)

### Mandatory `src-tauri/capabilities/default.json`
```json
{
  "$schema": "../gen/schemas/desktop-schema.json",
  "identifier": "default",
  "windows": ["main"],
  "permissions": [
    "core:default",
    "core:window:allow-close",
    "core:window:allow-destroy",
    "dialog:default",
    "fs:default",
    "process:default",
    "window-state:default"
  ]
}
```

> **CRITICAL TAURI v2 TRAP:** If your frontend registers `getCurrentWindow().onCloseRequested(...)`, Tauri v2 intercepts the native OS `×` button and internally calls `window.destroy()` even when your handler does NOT call `event.preventDefault()`. Without `"core:window:allow-destroy"` in `capabilities/default.json`, **the Windows `×` button will silently fail to close the app forever!**
> Always add an automated unit test asserting `"core:window:allow-destroy"` and `"core:window:allow-close"` exist in `src-tauri/capabilities/default.json`.

### Safe Close Sequence Rules
1. On desktop (`isTauriDesktopRuntime()`), **never** call `e.preventDefault()` inside browser `beforeunload` (WebView2 unload prompts can stall native window close). Own close protection exclusively in `onCloseRequested`.
2. If no unsaved writes are pending, return immediately from `onCloseRequested` so closing is instantaneous.
3. If writes are pending: `event.preventDefault()` → flush pending writes with a strict timeout (`2500ms`) → `window.destroy()` with `try/catch` fallback to `invoke('close_main_window')` → always release any in-flight close lock in `finally`.

### Recommended `src-tauri/tauri.conf.json` Desktop Settings
- `"withGlobalTauri": true`
- `"bundle": { "active": true, "targets": ["nsis"], "createUpdaterArtifacts": false }`
- `"windows": { "nsis": { "installMode": "currentUser", "languages": ["Arabic", "English"], "displayLanguageSelector": true } }`
- Plugins: `tauri-plugin-single-instance` (focus existing window on second launch), `tauri-plugin-window-state` (remember size/maximized state), `tauri-plugin-dialog`, `tauri-plugin-fs`, `tauri-plugin-process`.

---

## 8. Pillar 7 — Unified Quality Gate & GitHub Actions Release Automation

### 1. Recursive Unit Test Runner (`scripts/run-unit-tests.mjs`)
- Recursively discovers **every** `*.test.ts` file under `src/` (sorted alphabetically) and runs `tsx --test`.
- Prevents newly created test folders from ever being silently skipped by CI!
- Wire in `package.json`:
  ```json
  "scripts": {
    "lint": "tsc --noEmit",
    "test:unit": "node scripts/run-unit-tests.mjs",
    "ci:check": "npm run lint && npm run test:unit && npm run build",
    "version:sync": "node scripts/sync-version.mjs"
  }
  ```

### 2. Continuous Integration (`.github/workflows/ci.yml`)
- Runs on every `push` and `pull_request` to `main` (`ubuntu-latest`, Node 22):
  1. `npm install`
  2. `npm run lint`
  3. `npm run test:unit`
  4. `npm run build`

### 3. Automated Windows Release Pipeline (`.github/workflows/release-windows.yml`)
Triggers on `push` to `main`, tags `v*.*.*`, or manual `workflow_dispatch`. Uses 3 gated jobs:

1. **`check-release` (`ubuntu-latest`)**:
   - Resolves target tag from manual input → git tag → `v${package.json.version}`.
   - On normal pushes to `main`, runs `git ls-remote --tags origin "refs/tags/${TAG}"`.
   - If the tag **already exists**, sets `should_release=false` and exits cleanly (regular commits to `main` do NOT trigger unnecessary `.exe` builds!).
   - If the version in `package.json` is **new**, sets `should_release=true` to automatically build and publish!

2. **`quality-gate` (`ubuntu-latest`, `needs: check-release`)**:
   - Runs `npm run lint`, `npm run test:unit`, and `npm run build`. Blocks release if anything fails.

3. **`build-windows` (`windows-latest`, `needs: [check-release, quality-gate]`)**:
   - Sets up Node 22 + Rust stable + `swatinem/rust-cache@v2`.
   - Runs `node scripts/sync-version.mjs "${TAG}"`.
   - Runs **`cargo test --manifest-path src-tauri/Cargo.toml`** (blocks release if any Rust updater/security test fails!).
   - Runs `tauri-apps/tauri-action@v0` with `args: --bundles nsis`, `includeUpdaterJson: false`, `releaseDraft: false`, and clean, human-readable bilingual release highlights (NO raw NSIS boilerplate!).

---

## 9. Pillar 8 — Standard Release Workflow (How You Ship Any New Version)

Once implemented, shipping any new release takes **3 steps**:

1. Add the new version entry to your in-app `APP_RELEASE_NOTES` (and update `releaseBody` or GitHub Release notes with concise user-facing highlights).
2. Run locally:
   ```bash
   npm run version:sync -- 1.5.0
   npm run ci:check
   ```
3. Commit and push to `main`:
   - GitHub Actions detects that tag `v1.5.0` does not yet exist.
   - Runs full TypeScript + Unit Tests + Vite Build + Rust `cargo test`.
   - Builds `APP_1.5.0_x64-setup.exe` (`currentUser` NSIS) and publishes GitHub Release `v1.5.0`.
   - Every installed copy of the app automatically detects `v1.5.0` on next startup, shows the clean update modal, downloads with live progress, verifies SHA-256 + PE header, backs up user work, silently upgrades, and restarts directly into `v1.5.0`.

---

## 10. Mandatory Verification Checklist (For Any AI Implementing This Blueprint)

Before marking implementation complete, verify every item:

- [ ] `appVersion.test.ts` passes: `package.json`, `tauri.conf.json`, `Cargo.toml`, and `APP_VERSION` are 100% synced.
- [ ] `desktopUpdaterService.test.ts` passes: web fallback, silent offline check, skip-version + newer override, pre-install snapshot failure (`precheck`), mid-download disconnect + retry (`network`), SHA-256/PE rejection (`integrity`), user cancel + double-click guard.
- [ ] `desktopUpdateNotes.test.ts` passes: Markdown stripped, NSIS boilerplate filtered, bilingual locale selection works, date & size formatting valid.
- [ ] `pendingSaveGuard.test.ts` passes: `core:window:allow-close` and `core:window:allow-destroy` exist in `src-tauri/capabilities/default.json`, and `fallbackClose` executes if `destroyWindow` rejects.
- [ ] `npm run ci:check` passes with 0 errors (`tsc --noEmit` + all recursive unit tests + `vite build`).
- [ ] `cargo test --manifest-path src-tauri/Cargo.toml` passes on Windows CI.
- [ ] Real Windows `.exe` smoke test: clean install (no admin prompt), close via `×` works immediately, and self-update from an older version upgrades silently and restarts into the new version.
