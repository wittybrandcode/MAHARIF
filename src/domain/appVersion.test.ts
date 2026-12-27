import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP_VERSION, APP_VERSION_TAG, formatVersionTag } from './appVersion';
import { APP_RELEASE_INFO } from './welcomeScreenModel';

const ROOT = path.resolve(process.cwd());

test('Single-source-of-truth SemVer matches package.json, Tauri config, Cargo.toml, and APP_RELEASE_INFO', () => {
  assert.match(
    APP_VERSION,
    /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/,
    `APP_VERSION must be valid SemVer, got "${APP_VERSION}"`,
  );
  assert.equal(APP_VERSION_TAG, `v${APP_VERSION}`);
  assert.equal(formatVersionTag(`v${APP_VERSION}`), APP_VERSION_TAG);
  assert.equal(formatVersionTag(APP_VERSION), APP_VERSION_TAG);

  // 1. package.json
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    version: string;
  };
  assert.equal(APP_VERSION, pkg.version, 'APP_VERSION must match package.json version');

  // 2. src-tauri/tauri.conf.json
  const tauriConf = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'src-tauri', 'tauri.conf.json'), 'utf8'),
  ) as { version: string };
  assert.equal(
    tauriConf.version,
    APP_VERSION,
    'src-tauri/tauri.conf.json version must stay synced with package.json (run npm run version:sync)',
  );

  // 3. src-tauri/Cargo.toml
  const cargoToml = fs.readFileSync(path.join(ROOT, 'src-tauri', 'Cargo.toml'), 'utf8');
  const cargoMatch = cargoToml.match(/^version\s*=\s*"([^"]+)"/m);
  assert.ok(cargoMatch, 'src-tauri/Cargo.toml must contain a package version');
  assert.equal(
    cargoMatch[1],
    APP_VERSION,
    'src-tauri/Cargo.toml version must stay synced with package.json (run npm run version:sync)',
  );

  // 4. Welcome / About / Header / StatusBar release metadata
  assert.equal(APP_RELEASE_INFO.version, APP_VERSION);
  assert.equal(APP_RELEASE_INFO.releaseTag, APP_VERSION_TAG);
});
