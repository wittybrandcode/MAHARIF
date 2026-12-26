#!/usr/bin/env node
/**
 * Synchronizes MAHARIF release version across Web, Tauri v2, Cargo, and Release Metadata.
 *
 * Usage:
 *   npm run version:sync -- 1.0.1
 *   npm run version:sync -- 1.1.0-beta.1
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const rawArg = process.argv[2]?.trim();
if (!rawArg) {
  console.error('Usage: npm run version:sync -- <semver>  (e.g. 1.0.1)');
  process.exit(1);
}

const nextVersion = rawArg.replace(/^v/i, '');
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
if (!SEMVER_RE.test(nextVersion)) {
  console.error(`Invalid semver version: "${rawArg}". Expected format like 1.0.1 or 1.1.0-beta.1`);
  process.exit(1);
}

const root = process.cwd();

function updateJsonVersion(relPath) {
  const fullPath = resolve(root, relPath);
  const parsed = JSON.parse(readFileSync(fullPath, 'utf8'));
  parsed.version = nextVersion;
  writeFileSync(fullPath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
  console.log(`Updated ${relPath} -> ${nextVersion}`);
}

function updateCargoVersion(relPath) {
  const fullPath = resolve(root, relPath);
  const src = readFileSync(fullPath, 'utf8');
  const next = src.replace(
    /^(\[package\][\s\S]*?^version\s*=\s*")[^"]+(")/m,
    `$1${nextVersion}$2`,
  );
  if (next === src && !src.includes(`version = "${nextVersion}"`)) {
    throw new Error(`Could not locate [package] version in ${relPath}`);
  }
  writeFileSync(fullPath, next, 'utf8');
  console.log(`Updated ${relPath} -> ${nextVersion}`);
}

function updateWelcomeModelVersion(relPath) {
  const fullPath = resolve(root, relPath);
  let src = readFileSync(fullPath, 'utf8');
  src = src.replace(/(\bversion:\s*')[^']+(')/, `$1${nextVersion}$2`);
  src = src.replace(/(\breleaseTag:\s*')[^']+(')/, `$1v${nextVersion}$2`);
  writeFileSync(fullPath, src, 'utf8');
  console.log(`Updated ${relPath} -> v${nextVersion}`);
}

updateJsonVersion('package.json');
updateJsonVersion('src-tauri/tauri.conf.json');
updateCargoVersion('src-tauri/Cargo.toml');
updateWelcomeModelVersion('src/domain/welcomeScreenModel.ts');

console.log(`\nVersion synchronized to v${nextVersion} across all targets.`);
