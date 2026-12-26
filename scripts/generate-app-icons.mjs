#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const chromeBin = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
if (!fs.existsSync(chromeBin)) {
  throw new Error(`Chromium headless shell not found at ${chromeBin}`);
}

const svgContent = fs.readFileSync(path.join(ROOT, 'public', 'icon.svg'), 'utf8');
const svgDataUri = `data:image/svg+xml;base64,${Buffer.from(svgContent, 'utf8').toString('base64')}`;

const tmpDir = path.join(ROOT, '.tmp-icons');
fs.mkdirSync(tmpDir, { recursive: true });

// Render crisp transparent 512x512 master PNG using Chromium headless with transparent background
function renderPng(name, html, size, outPng, transparent = true) {
  const htmlPath = path.join(tmpDir, `${name}.html`);
  fs.writeFileSync(htmlPath, html, 'utf8');
  const args = [
    '--headless',
    '--no-sandbox',
    '--disable-gpu',
    '--hide-scrollbars',
    `--window-size=${size},${size}`,
    `--screenshot=${outPng}`,
  ];
  if (transparent) {
    args.push('--default-background-color=00000000');
  }
  args.push(`file://${htmlPath}`);
  execFileSync(chromeBin, args, { stdio: 'pipe' });
  execFileSync('convert', [outPng, '-crop', `${size}x${size}+0+0`, '+repage', outPng]);
}

const transparentMasterHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 512px; height: 512px; background: transparent; overflow: hidden; }
  img { width: 512px; height: 512px; display: block; }
</style></head><body><img src="${svgDataUri}" alt="MAHARIF" /></body></html>`;

const maskableMasterHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body {
    width: 512px; height: 512px; background: #0E1116;
    display: flex; align-items: center; justify-content: center; overflow: hidden;
  }
  img { width: 392px; height: 392px; display: block; }
</style></head><body><img src="${svgDataUri}" alt="MAHARIF" /></body></html>`;

const master512 = path.join(tmpDir, 'master-512.png');
const maskable512 = path.join(ROOT, 'public', 'pwa-maskable-512x512.png');

renderPng('master', transparentMasterHtml, 512, master512, true);
renderPng('maskable', maskableMasterHtml, 512, maskable512, false);

// 1. Public Web & PWA icons
fs.copyFileSync(master512, path.join(ROOT, 'public', 'pwa-512x512.png'));
execFileSync('convert', [master512, '-filter', 'Lanczos', '-resize', '192x192', path.join(ROOT, 'public', 'pwa-192x192.png')]);
execFileSync('convert', [master512, '-filter', 'Lanczos', '-resize', '180x180', path.join(ROOT, 'public', 'apple-touch-icon.png')]);

// 2. Tauri Desktop PNG icons (RGBA 32-bit PNG required by Tauri v2)
const tauriIconsDir = path.join(ROOT, 'src-tauri', 'icons');
execFileSync('convert', [master512, '-filter', 'Lanczos', '-resize', '32x32', 'PNG32:' + path.join(tauriIconsDir, '32x32.png')]);
execFileSync('convert', [master512, '-filter', 'Lanczos', '-resize', '128x128', 'PNG32:' + path.join(tauriIconsDir, '128x128.png')]);
execFileSync('convert', [master512, '-filter', 'Lanczos', '-resize', '256x256', 'PNG32:' + path.join(tauriIconsDir, '128x128@2x.png')]);

// 3. Multi-resolution Windows .ico (16, 24, 32, 48, 64, 128, 256px) for EXE, Taskbar, NSIS Installer & .mft files
const icoLayers = [];
for (const sz of [16, 24, 32, 48, 64, 128, 256]) {
  const layerPath = path.join(tmpDir, `ico-${sz}.png`);
  execFileSync('convert', [master512, '-filter', 'Lanczos', '-resize', `${sz}x${sz}`, `PNG32:${layerPath}`]);
  icoLayers.push(layerPath);
}
execFileSync('convert', [...icoLayers, path.join(tauriIconsDir, 'icon.ico')]);

fs.rmSync(tmpDir, { recursive: true, force: true });

console.log('[OK] Generated all MAHARIF desktop, installer, and web icons from public/icon.svg!');
