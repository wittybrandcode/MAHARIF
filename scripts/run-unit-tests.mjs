#!/usr/bin/env node
/**
 * Recursively discovers and runs every `*.test.ts` file under `src/` with `tsx --test`.
 * Prevents test files in new subdirectories from ever being silently skipped by CI.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(rootDir, 'src');

function collectTestFiles(dir, out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      collectTestFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.test.ts')) {
      out.push(path.relative(rootDir, full).replace(/\\/g, '/'));
    }
  }
  return out;
}

const extraArgs = process.argv.slice(2);
const testFiles = extraArgs.length > 0 ? extraArgs : collectTestFiles(srcDir).sort();

if (testFiles.length === 0) {
  console.error('No unit test files found under src/');
  process.exit(1);
}

console.log(`Running ${testFiles.length} unit test files via tsx --test...`);

const isWin = process.platform === 'win32';
const localTsx = path.join(rootDir, 'node_modules', '.bin', isWin ? 'tsx.cmd' : 'tsx');
const command = fs.existsSync(localTsx) ? localTsx : isWin ? 'npx.cmd' : 'npx';
const args = fs.existsSync(localTsx)
  ? ['--test', ...testFiles]
  : ['--yes', 'tsx', '--test', ...testFiles];

const res = spawnSync(command, args, {
  cwd: rootDir,
  stdio: 'inherit',
  shell: isWin && command.endsWith('.cmd'),
});

if (res.error) {
  console.error(res.error);
  process.exit(1);
}
process.exit(res.status ?? 1);
