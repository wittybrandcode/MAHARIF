#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function loadDataUri(relPath, mimeType) {
  const buf = fs.readFileSync(path.join(ROOT, relPath));
  return `data:${mimeType};base64,${buf.toString('base64')}`;
}

function buildPixelMatrixDots(width, height, cols, rows, seed = 7) {
  const dots = [];
  const stepX = width / cols;
  const stepY = height / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = (c + 0.5) * stepX;
      const cy = (r + 0.5) * stepY;
      const wave = Math.sin(c * 0.45 + seed) * Math.cos(r * 0.32 - 0.5);
      const distTop = 1 - cy / height;
      const alpha = Math.max(0, Math.min(0.42, (wave * 0.22 + 0.18) * (0.35 + distTop * 0.85)));
      if (alpha < 0.06) continue;
      const color = alpha > 0.24 ? '#8CC63F' : alpha > 0.14 ? '#5A9622' : '#223E0E';
      const radius = alpha > 0.22 ? 2.1 : 1.5;
      dots.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${radius}" fill="${color}" fill-opacity="${alpha.toFixed(2)}" />`);
    }
  }
  return dots.join('\n');
}

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const versionTag = `v${(pkg.version || '1.0.0').trim().replace(/^v/i, '')}`;
const cairoFont = loadDataUri(path.join('public', 'fonts', 'cairo-arabic.woff2'), 'font/woff2');
const monoFont = loadDataUri(path.join('public', 'fonts', 'jetbrains-mono-latin.woff2'), 'font/woff2');
const appIconUri = loadDataUri(path.join('public', 'icon.svg'), 'image/svg+xml');
const rawWordmarkSvg = fs.readFileSync(path.join(ROOT, 'public', 'maharif-logo.svg'), 'utf8');
const darkSurfaceWordmarkSvg = rawWordmarkSvg.replace(
  /(<g[^>]*id="maharif-logo-letters"[^>]*fill=")[^"]+(")/,
  '$1#FFFFFF$2',
);
const wordmarkUri = `data:image/svg+xml;base64,${Buffer.from(darkSurfaceWordmarkSvg, 'utf8').toString('base64')}`;

const fontFacesCss = `
  @font-face { font-family: 'Cairo'; src: url('${cairoFont}') format('woff2'); font-weight: 400 800; }
  @font-face { font-family: 'JetBrains Mono'; src: url('${monoFont}') format('woff2'); font-weight: 400 700; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: #090B0E; overflow: hidden; }
`;

// 1. NSIS Sidebar (164 x 314)
const sidebarHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${fontFacesCss}</style></head>
<body style="width:164px;height:314px;">
<svg xmlns="http://www.w3.org/2000/svg" width="164" height="314" viewBox="0 0 164 314">
  <defs>
    <linearGradient id="s-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#142310" />
      <stop offset="38%" stop-color="#10151A" />
      <stop offset="78%" stop-color="#0B0E13" />
      <stop offset="100%" stop-color="#080A0D" />
    </linearGradient>
    <radialGradient id="s-bloom1" cx="25%" cy="18%" r="72%">
      <stop offset="0%" stop-color="#8CC63F" stop-opacity="0.32" />
      <stop offset="45%" stop-color="#4E831D" stop-opacity="0.12" />
      <stop offset="100%" stop-color="#0B0E13" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="s-bloom2" cx="85%" cy="85%" r="65%">
      <stop offset="0%" stop-color="#38BDF8" stop-opacity="0.10" />
      <stop offset="100%" stop-color="#080A0D" stop-opacity="0" />
    </radialGradient>
    <pattern id="s-grid" width="16" height="16" patternUnits="userSpaceOnUse">
      <path d="M 16 0 L 0 0 0 16" fill="none" stroke="#FFFFFF" stroke-opacity="0.045" stroke-width="0.7" />
    </pattern>
    <linearGradient id="s-arc" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#C8F08D" stop-opacity="0.6" />
      <stop offset="55%" stop-color="#8CC63F" stop-opacity="0.28" />
      <stop offset="100%" stop-color="#8CC63F" stop-opacity="0.02" />
    </linearGradient>
  </defs>
  <rect width="164" height="314" fill="url(#s-bg)" />
  <rect width="164" height="314" fill="url(#s-bloom1)" />
  <rect width="164" height="314" fill="url(#s-bloom2)" />
  <rect width="164" height="314" fill="url(#s-grid)" />
  ${buildPixelMatrixDots(164, 314, 18, 32, 3)}
  <g stroke="#8CC63F" stroke-opacity="0.18" stroke-width="0.9" stroke-dasharray="3 5">
    <line x1="0" y1="74" x2="164" y2="74" />
    <line x1="0" y1="158" x2="164" y2="158" />
    <line x1="0" y1="246" x2="164" y2="246" />
  </g>
  <g fill="none">
    <path d="M -12 252 C 32 252, 58 232, 86 218 C 114 204, 140 202, 178 206" stroke="url(#s-arc)" stroke-width="1.35" />
    <line x1="56" y1="234" x2="86" y2="218" stroke="#C8F08D" stroke-opacity="0.34" stroke-width="0.9" />
    <line x1="86" y1="218" x2="118" y2="202" stroke="#C8F08D" stroke-opacity="0.28" stroke-width="0.9" />
    <rect x="82.5" y="214.5" width="7" height="7" fill="#0D120F" stroke="#C8F08D" stroke-width="1.2" />
    <circle cx="56" cy="234" r="2.7" fill="#8CC63F" fill-opacity="0.7" stroke="#E4FCBE" stroke-width="0.8" />
    <circle cx="118" cy="202" r="2.7" fill="#8CC63F" fill-opacity="0.6" stroke="#E4FCBE" stroke-width="0.8" />
  </g>
  <rect x="0" y="0" width="164" height="3" fill="#8CC63F" />
  <rect x="163" y="0" width="1" height="314" fill="#8CC63F" fill-opacity="0.28" />
  <!-- Dynamic App Icon from public/icon.svg -->
  <image href="${appIconUri}" x="61" y="24" width="42" height="42" preserveAspectRatio="xMidYMid meet" />
  <!-- Dynamic Wordmark from public/maharif-logo.svg -->
  <image href="${wordmarkUri}" x="22" y="76" width="120" height="62" preserveAspectRatio="xMidYMid meet" />
  <text x="82" y="150" text-anchor="middle" font-family="JetBrains Mono" font-size="10.5" font-weight="700" letter-spacing="3.5" fill="#C8F08D">MAHARIF</text>
  <rect x="46" y="160" width="72" height="1" fill="#8CC63F" fill-opacity="0.32" />
  <text x="82" y="179" text-anchor="middle" font-family="Cairo" font-size="10.5" font-weight="600" fill="#DCE4EE" direction="rtl">استوديو تصميم</text>
  <text x="82" y="195" text-anchor="middle" font-family="Cairo" font-size="10.5" font-weight="600" fill="#DCE4EE" direction="rtl">الخطوط العربية</text>
  <rect x="18" y="264" width="128" height="30" fill="#11161C" fill-opacity="0.85" stroke="#8CC63F" stroke-opacity="0.35" stroke-width="1" />
  <text x="82" y="283" text-anchor="middle" font-family="JetBrains Mono" font-size="9.5" font-weight="700" letter-spacing="1.4" fill="#A8DC63">${versionTag} · WINDOWS</text>
</svg>
</body></html>`;

// 2. NSIS Header (150 x 57)
const headerHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${fontFacesCss}</style></head>
<body style="width:150px;height:57px;">
<svg xmlns="http://www.w3.org/2000/svg" width="150" height="57" viewBox="0 0 150 57">
  <defs>
    <linearGradient id="h-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#152411" />
      <stop offset="48%" stop-color="#101419" />
      <stop offset="100%" stop-color="#0A0D11" />
    </linearGradient>
    <radialGradient id="h-bloom" cx="18%" cy="22%" r="70%">
      <stop offset="0%" stop-color="#8CC63F" stop-opacity="0.30" />
      <stop offset="100%" stop-color="#0A0D11" stop-opacity="0" />
    </radialGradient>
    <pattern id="h-grid" width="12" height="12" patternUnits="userSpaceOnUse">
      <path d="M 12 0 L 0 0 0 12" fill="none" stroke="#FFFFFF" stroke-opacity="0.045" stroke-width="0.6" />
    </pattern>
  </defs>
  <rect width="150" height="57" fill="url(#h-bg)" />
  <rect width="150" height="57" fill="url(#h-bloom)" />
  <rect width="150" height="57" fill="url(#h-grid)" />
  <line x1="0" y1="55.5" x2="150" y2="55.5" stroke="#8CC63F" stroke-width="2" />
  <image href="${wordmarkUri}" x="30" y="6" width="90" height="44" preserveAspectRatio="xMidYMid meet" />
</svg>
</body></html>`;

// 3. OpenGraph / Social Share Card (1200 x 630)
const ogCardHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${fontFacesCss}</style></head>
<body style="width:1200px;height:630px;">
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="og-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#132110" />
      <stop offset="35%" stop-color="#0E1217" />
      <stop offset="75%" stop-color="#0A0D11" />
      <stop offset="100%" stop-color="#07090C" />
    </linearGradient>
    <radialGradient id="og-bloom-1" cx="76%" cy="22%" r="58%">
      <stop offset="0%" stop-color="#8CC63F" stop-opacity="0.22" />
      <stop offset="48%" stop-color="#4B801B" stop-opacity="0.08" />
      <stop offset="100%" stop-color="#0A0D11" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="og-bloom-2" cx="14%" cy="84%" r="52%">
      <stop offset="0%" stop-color="#38BDF8" stop-opacity="0.09" />
      <stop offset="100%" stop-color="#07090C" stop-opacity="0" />
    </radialGradient>
    <pattern id="og-grid" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#FFFFFF" stroke-opacity="0.04" stroke-width="1" />
    </pattern>
    <linearGradient id="og-curve" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#8CC63F" stop-opacity="0.05" />
      <stop offset="50%" stop-color="#C8F08D" stop-opacity="0.55" />
      <stop offset="100%" stop-color="#8CC63F" stop-opacity="0.08" />
    </linearGradient>
  </defs>

  <!-- Canvas Backdrop -->
  <rect width="1200" height="630" fill="url(#og-bg)" />
  <rect width="1200" height="630" fill="url(#og-bloom-1)" />
  <rect width="1200" height="630" fill="url(#og-bloom-2)" />
  <rect width="1200" height="630" fill="url(#og-grid)" />

  <!-- Architectural Frame Hairline & Top Lime Bar -->
  <rect x="0" y="0" width="1200" height="5" fill="#8CC63F" />
  <rect x="36" y="36" width="1128" height="558" fill="none" stroke="#FFFFFF" stroke-opacity="0.08" stroke-width="1" />

  <!-- Typographic Metric Guidelines (Ascender / Baseline / Descender) -->
  <g stroke="#8CC63F" stroke-opacity="0.16" stroke-width="1" stroke-dasharray="6 8">
    <line x1="36" y1="168" x2="1164" y2="168" />
    <line x1="36" y1="406" x2="1164" y2="406" />
    <line x1="36" y1="482" x2="1164" y2="482" />
  </g>
  <g font-family="JetBrains Mono" font-size="11" fill="#8CC63F" fill-opacity="0.45" letter-spacing="1.4">
    <text x="54" y="160">ASCENDER · 800</text>
    <text x="54" y="398">BASELINE · 0</text>
    <text x="54" y="474">DESCENDER · -200</text>
  </g>

  <!-- Subtle Calligraphic Bezier Construction Geometry on Left -->
  <g fill="none">
    <path d="M 62 430 C 165 430, 224 315, 342 292 C 425 276, 482 325, 558 312" stroke="url(#og-curve)" stroke-width="2" />
    <line x1="224" y1="315" x2="342" y2="292" stroke="#C8F08D" stroke-opacity="0.42" stroke-width="1.2" />
    <line x1="342" y1="292" x2="452" y2="271" stroke="#C8F08D" stroke-opacity="0.34" stroke-width="1.2" />
    <rect x="336" y="286" width="12" height="12" fill="#0B0F0D" stroke="#C8F08D" stroke-width="1.8" />
    <circle cx="224" cy="315" r="4.5" fill="#8CC63F" stroke="#ECFCCB" stroke-width="1.2" />
    <circle cx="452" cy="271" r="4.5" fill="#8CC63F" stroke="#ECFCCB" stroke-width="1.2" />
  </g>

  <!-- Top Brand Header Row -->
  <image href="${appIconUri}" x="68" y="64" width="54" height="54" preserveAspectRatio="xMidYMid meet" />
  <text x="138" y="88" font-family="JetBrains Mono" font-size="22" font-weight="700" letter-spacing="5" fill="#FFFFFF">MAHARIF</text>
  <text x="138" y="110" font-family="JetBrains Mono" font-size="12" font-weight="500" letter-spacing="2" fill="#8CC63F">ARABIC TYPE ENGINEERING STUDIO</text>

  <!-- Version & Platform Architectural Tag (Top Right, 0px corners) -->
  <rect x="892" y="68" width="240" height="44" fill="#12171E" stroke="#8CC63F" stroke-opacity="0.42" stroke-width="1" />
  <text x="1012" y="95" text-anchor="middle" font-family="JetBrains Mono" font-size="14" font-weight="700" letter-spacing="1.8" fill="#C8F08D">${versionTag} · WINDOWS .EXE</text>

  <!-- Main Centerpiece: Dynamic Wordmark + Bilingual Positioning -->
  <image href="${wordmarkUri}" x="664" y="152" width="468" height="232" preserveAspectRatio="xMidYMid meet" />

  <text x="1132" y="446" text-anchor="start" font-family="Cairo" font-size="30" font-weight="800" fill="#F8FAFC" direction="rtl">استوديو تصميم وهندسة الخطوط العربية</text>
  <text x="68" y="446" font-family="JetBrains Mono" font-size="14.5" font-weight="600" fill="#94A3B8" letter-spacing="0.5">Live Spine · HarfBuzz WASM · Illustrator 1:1</text>

  <!-- Bottom Engineering Spec Bar -->
  <rect x="36" y="514" width="1128" height="80" fill="#0D1117" fill-opacity="0.92" />
  <line x1="36" y1="514" x2="1164" y2="514" stroke="#8CC63F" stroke-opacity="0.30" stroke-width="1" />

  <g font-family="JetBrains Mono" font-size="13" font-weight="700" fill="#E2E8F0">
    <text x="72" y="548" fill="#8CC63F">01 / OPENTYPE</text>
    <text x="72" y="572" font-size="14" fill="#DCE4EE">100% Arabic GSUB &amp; GPOS</text>

    <line x1="348" y1="530" x2="348" y2="578" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="1" />
    <text x="376" y="548" fill="#8CC63F">02 / VARIABLE FONTS</text>
    <text x="376" y="572" font-size="14" fill="#DCE4EE">wght · wdth · slnt · KASH</text>

    <line x1="654" y1="530" x2="654" y2="578" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="1" />
    <text x="682" y="548" fill="#8CC63F">03 / PROOFING</text>
    <text x="682" y="572" font-size="14" fill="#DCE4EE">Live HarfBuzz + A4 PDF</text>

    <line x1="930" y1="530" x2="930" y2="578" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="1" />
    <text x="958" y="548" fill="#8CC63F">04 / EXPORT</text>
    <text x="958" y="572" font-size="14" fill="#DCE4EE">OTF · TTF · WOFF2</text>
  </g>
</svg>
</body></html>`;

const tmpDir = path.join(ROOT, '.tmp-installer-art');
fs.mkdirSync(tmpDir, { recursive: true });

const chromeBin = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
if (!fs.existsSync(chromeBin)) {
  throw new Error(`Chromium headless shell not found at ${chromeBin}`);
}

function renderHtmlToPng(name, html, width, height, outPng) {
  const htmlFile = path.join(tmpDir, `${name}.html`);
  fs.writeFileSync(htmlFile, html, 'utf8');
  execFileSync(chromeBin, [
    '--headless',
    '--no-sandbox',
    '--disable-gpu',
    '--hide-scrollbars',
    `--window-size=${width},${height}`,
    `--screenshot=${outPng}`,
    `file://${htmlFile}`,
  ], { stdio: 'pipe' });
}

const sidebarPng = path.join(tmpDir, 'installer-sidebar.png');
const headerPng = path.join(tmpDir, 'installer-header.png');
const ogCardDir = path.join(ROOT, 'public', 'assets');
fs.mkdirSync(ogCardDir, { recursive: true });
const ogCardPng = path.join(ogCardDir, 'og-card.png');

renderHtmlToPng('sidebar', sidebarHtml, 164, 314, sidebarPng);
renderHtmlToPng('header', headerHtml, 150, 57, headerPng);
renderHtmlToPng('og-card', ogCardHtml, 1200, 630, ogCardPng);

// Convert NSIS PNGs to strict 24-bit uncompressed Windows BMP3 (required by NSIS Modern UI 2)
const sidebarBmp = path.join(ROOT, 'src-tauri', 'icons', 'installer-sidebar.bmp');
const headerBmp = path.join(ROOT, 'src-tauri', 'icons', 'installer-header.bmp');

execFileSync('convert', [
  sidebarPng,
  '-crop', '164x314+0+0', '+repage',
  '-background', '#090B0E', '-alpha', 'remove', '-alpha', 'off',
  '-depth', '8', '-type', 'TrueColor',
  `BMP3:${sidebarBmp}`,
]);

execFileSync('convert', [
  headerPng,
  '-crop', '150x57+0+0', '+repage',
  '-background', '#0A0D11', '-alpha', 'remove', '-alpha', 'off',
  '-depth', '8', '-type', 'TrueColor',
  `BMP3:${headerBmp}`,
]);

fs.rmSync(tmpDir, { recursive: true, force: true });

console.log('[OK] Generated branded MAHARIF NSIS installer & OpenGraph artwork:');
console.log('  -', path.relative(ROOT, sidebarBmp));
console.log('  -', path.relative(ROOT, headerBmp));
console.log('  -', path.relative(ROOT, ogCardPng));
