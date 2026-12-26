#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const LOGO_WHITE_PATHS = `
  <path d="M61.20 106L12 106L19.20 89.20L61.20 89.20L61.20 106M103.20 106L57.60 106L57.60 89.20L91.20 89.20L91.20 73.84L108 65.20L108 103.24Q108 104.68 106.80 105.28Q105.60 105.88 104.40 105.94Q103.20 106 103.20 106M87.72 85.60Q82.20 85.60 77.52 82.84Q72.84 80.08 70.02 75.40Q67.20 70.72 67.20 65.20Q67.20 59.56 70.02 54.94Q72.84 50.32 77.52 47.56Q82.20 44.80 87.84 44.80Q93.36 44.80 97.92 47.56Q102.48 50.32 105.24 54.94Q108 59.56 108 65.20Q108 70.84 105.24 75.46Q102.48 80.08 97.92 82.84Q93.36 85.60 87.72 85.60M87.72 68.80Q89.28 68.80 90.24 67.78Q91.20 66.76 91.20 65.20Q91.20 63.64 90.24 62.62Q89.28 61.60 87.72 61.60Q86.16 61.60 85.08 62.62Q84 63.64 84 65.20Q84 66.76 85.08 67.78Q86.16 68.80 87.72 68.80" />
  <path d="M100.80 124Q106.08 125.44 109.50 125.08Q112.92 124.72 114.84 123.04Q116.76 121.36 117.48 118.78Q118.20 116.20 118.20 113.20L118.20 68.92L135 65.20L135 113.20Q135 119.56 132.30 123.58Q129.60 127.60 125.28 129.46Q120.96 131.32 116.22 131.20Q111.48 131.08 107.34 129.22Q103.20 127.36 100.80 124" />
  <path d="M167.40 106L145.80 106Q145.80 106 144.60 105.94Q143.40 105.88 142.20 105.28Q141 104.68 141 103.24L141 13.72L157.80 10L157.80 89.20L167.40 89.20" />
  <path d="M217.56 106L162.60 106L162.60 89.20L217.56 89.20L217.56 106M216.72 119.20L205.20 130.12L176.88 79.72L170.40 79.72L162 62.92L185.28 62.92" />
  <path d="M242.40 106L212.76 106L212.76 89.20L236.76 89.20L242.40 106M242.04 106Q236.52 106 231.84 103.24Q227.16 100.48 224.34 95.80Q221.52 91.12 221.52 85.60Q221.52 79.96 224.34 75.34Q227.16 70.72 231.84 67.96Q236.52 65.20 242.16 65.20Q247.68 65.20 252.24 67.96Q256.80 70.72 259.56 75.34Q262.32 79.96 262.32 85.60Q262.32 91.24 259.56 95.86Q256.80 100.48 252.24 103.24Q247.68 106 242.04 106M242.04 89.20Q243.60 89.20 244.56 88.18Q245.52 87.16 245.52 85.60Q245.52 84.04 244.56 83.02Q243.60 82 242.04 82Q240.48 82 239.40 83.02Q238.32 84.04 238.32 85.60Q238.32 87.16 239.40 88.18Q240.48 89.20 242.04 89.20" />
`;

const LOGO_DOT_PATH = `
  <path d="M87.60 40.96Q84.72 40.96 82.68 38.92Q80.64 36.88 80.64 34Q80.64 31.12 82.68 29.08Q84.72 27.04 87.60 27.04Q90.48 27.04 92.52 29.08Q94.56 31.12 94.56 34Q94.56 36.88 92.52 38.92Q90.48 40.96 87.60 40.96" />
`;

function loadFontDataUri(filename) {
  const buf = fs.readFileSync(path.join(ROOT, 'public', 'fonts', filename));
  return `data:font/woff2;base64,${buf.toString('base64')}`;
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
const shortVer = `V${(pkg.version || '1.0.0').split('.').slice(0, 2).join('.')}`;
const cairoFont = loadFontDataUri('cairo-arabic.woff2');
const monoFont = loadFontDataUri('jetbrains-mono-latin.woff2');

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
      <stop offset="0%" stop-color="#8CC63F" stop-opacity="0.34" />
      <stop offset="45%" stop-color="#4E831D" stop-opacity="0.12" />
      <stop offset="100%" stop-color="#0B0E13" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="s-bloom2" cx="85%" cy="85%" r="65%">
      <stop offset="0%" stop-color="#38BDF8" stop-opacity="0.12" />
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
  <!-- Dashed CAD metric guidelines -->
  <g stroke="#8CC63F" stroke-opacity="0.18" stroke-width="0.9" stroke-dasharray="3 5">
    <line x1="0" y1="74" x2="164" y2="74" />
    <line x1="0" y1="158" x2="164" y2="158" />
    <line x1="0" y1="246" x2="164" y2="246" />
  </g>
  <!-- Sculptural calligraphic Bezier guide with anchor & tangent handles (cleanly in lower breathing zone) -->
  <g fill="none">
    <path d="M -12 252 C 32 252, 58 232, 86 218 C 114 204, 140 202, 178 206" stroke="url(#s-arc)" stroke-width="1.35" />
    <line x1="56" y1="234" x2="86" y2="218" stroke="#C8F08D" stroke-opacity="0.34" stroke-width="0.9" />
    <line x1="86" y1="218" x2="118" y2="202" stroke="#C8F08D" stroke-opacity="0.28" stroke-width="0.9" />
    <rect x="82.5" y="214.5" width="7" height="7" fill="#0D120F" stroke="#C8F08D" stroke-width="1.2" />
    <circle cx="56" cy="234" r="2.7" fill="#8CC63F" fill-opacity="0.7" stroke="#E4FCBE" stroke-width="0.8" />
    <circle cx="118" cy="202" r="2.7" fill="#8CC63F" fill-opacity="0.6" stroke="#E4FCBE" stroke-width="0.8" />
  </g>
  <!-- Top lime architectural bar -->
  <rect x="0" y="0" width="164" height="3" fill="#8CC63F" />
  <!-- Right subtle border -->
  <rect x="163" y="0" width="1" height="314" fill="#8CC63F" fill-opacity="0.28" />
  <!-- Main MAHARIF Vector Wordmark -->
  <g transform="translate(17, 62) scale(0.47)">
    <g fill="#FFFFFF">${LOGO_WHITE_PATHS}</g>
    <g fill="#8CC63F">${LOGO_DOT_PATH}</g>
  </g>
  <!-- Brand Subtitle -->
  <text x="82" y="141" text-anchor="middle" font-family="JetBrains Mono" font-size="10.5" font-weight="700" letter-spacing="3.5" fill="#C8F08D">MAHARIF</text>
  <rect x="46" y="151" width="72" height="1" fill="#8CC63F" fill-opacity="0.32" />
  <text x="82" y="171" text-anchor="middle" font-family="Cairo" font-size="10.5" font-weight="600" fill="#DCE4EE" direction="rtl">استوديو تصميم</text>
  <text x="82" y="187" text-anchor="middle" font-family="Cairo" font-size="10.5" font-weight="600" fill="#DCE4EE" direction="rtl">الخطوط العربية</text>
  <!-- Bottom version & desktop badge -->
  <rect x="18" y="264" width="128" height="30" fill="#11161C" fill-opacity="0.85" stroke="#8CC63F" stroke-opacity="0.35" stroke-width="1" />
  <text x="82" y="283" text-anchor="middle" font-family="JetBrains Mono" font-size="9.5" font-weight="700" letter-spacing="1.4" fill="#A8DC63">${shortVer} · WINDOWS</text>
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
      <stop offset="0%" stop-color="#8CC63F" stop-opacity="0.32" />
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
  <g transform="translate(29, 7) scale(0.325)">
    <g fill="#FFFFFF">${LOGO_WHITE_PATHS}</g>
    <g fill="#8CC63F">${LOGO_DOT_PATH}</g>
  </g>
</svg>
</body></html>`;

// 3. MAHARIF Windows Builder Studio Hero Banner (860 x 116)
const bannerHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  ${fontFacesCss}
  .banner {
    position: relative;
    width: 860px;
    height: 116px;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 22px;
  }
  .bg-svg {
    position: absolute;
    inset: 0;
    width: 860px;
    height: 116px;
    z-index: 0;
  }
  .left-badge {
    position: relative;
    z-index: 2;
    width: 128px;
    height: 66px;
    background: rgba(11, 15, 20, 0.84);
    border: 1px solid rgba(140, 198, 63, 0.42);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
  }
  .ver-num {
    font-family: 'JetBrains Mono', monospace;
    font-size: 16px;
    font-weight: 700;
    color: #C8F08D;
    line-height: 1;
  }
  .ver-plat {
    font-family: 'JetBrains Mono', monospace;
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 1.5px;
    color: #8A9AAC;
  }
  .rtl-brand {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: row-reverse;
    align-items: center;
    gap: 18px;
  }
  .copy-block {
    direction: rtl;
    text-align: right;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .title-ar {
    font-family: 'Cairo', sans-serif;
    font-size: 21px;
    font-weight: 800;
    color: #F4F7FA;
    line-height: 1.2;
  }
  .sub-ar {
    font-family: 'Cairo', sans-serif;
    font-size: 12px;
    font-weight: 500;
    color: #A6B4C4;
    line-height: 1.3;
  }
  .meta-en {
    direction: ltr;
    text-align: right;
    font-family: 'JetBrains Mono', monospace;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 2.2px;
    color: #8CC63F;
    margin-top: 2px;
  }
</style></head>
<body>
<div class="banner">
  <svg class="bg-svg" xmlns="http://www.w3.org/2000/svg" width="860" height="116" viewBox="0 0 860 116">
    <defs>
      <linearGradient id="b-bg" x1="100%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#162612" />
        <stop offset="38%" stop-color="#11171C" />
        <stop offset="76%" stop-color="#0D1116" />
        <stop offset="100%" stop-color="#090C10" />
      </linearGradient>
      <radialGradient id="b-bloom-r" cx="88%" cy="22%" r="48%">
        <stop offset="0%" stop-color="#8CC63F" stop-opacity="0.34" />
        <stop offset="45%" stop-color="#5A9622" stop-opacity="0.14" />
        <stop offset="100%" stop-color="#0D1116" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="b-bloom-l" cx="12%" cy="88%" r="44%">
        <stop offset="0%" stop-color="#38BDF8" stop-opacity="0.12" />
        <stop offset="100%" stop-color="#090C10" stop-opacity="0" />
      </radialGradient>
      <pattern id="b-grid" width="24" height="24" patternUnits="userSpaceOnUse">
        <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#FFFFFF" stroke-opacity="0.036" stroke-width="0.75" />
      </pattern>
      <linearGradient id="b-arc" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#C8F08D" stop-opacity="0.05" />
        <stop offset="50%" stop-color="#8CC63F" stop-opacity="0.38" />
        <stop offset="100%" stop-color="#C8F08D" stop-opacity="0.58" />
      </linearGradient>
    </defs>
    <rect width="860" height="116" fill="url(#b-bg)" />
    <rect width="860" height="116" fill="url(#b-bloom-r)" />
    <rect width="860" height="116" fill="url(#b-bloom-l)" />
    <rect width="860" height="116" fill="url(#b-grid)" />
    ${buildPixelMatrixDots(860, 116, 62, 10, 5)}
    <g stroke="#8CC63F" stroke-opacity="0.15" stroke-width="0.9" stroke-dasharray="4 7">
      <line x1="0" y1="22" x2="860" y2="22" />
      <line x1="0" y1="94" x2="860" y2="94" />
    </g>
    <g fill="none">
      <path d="M 150 108 C 210 104, 245 48, 315 40 C 375 34, 415 78, 470 86" stroke="url(#b-arc)" stroke-width="1.35" />
      <line x1="245" y1="48" x2="315" y2="40" stroke="#C8F08D" stroke-opacity="0.32" stroke-width="0.9" />
      <line x1="315" y1="40" x2="380" y2="33" stroke="#C8F08D" stroke-opacity="0.26" stroke-width="0.9" />
      <rect x="311" y="36" width="8" height="8" fill="#0E1310" stroke="#C8F08D" stroke-width="1.2" />
      <circle cx="245" cy="48" r="2.8" fill="#8CC63F" fill-opacity="0.65" stroke="#E4FCBE" stroke-width="0.8" />
      <circle cx="380" cy="33" r="2.8" fill="#8CC63F" fill-opacity="0.55" stroke="#E4FCBE" stroke-width="0.8" />
    </g>
    <rect x="0" y="0" width="860" height="2" fill="#8CC63F" />
    <rect x="0" y="115" width="860" height="1" fill="#8CC63F" fill-opacity="0.34" />
  </svg>

  <div class="left-badge">
    <div class="ver-num">v${pkg.version || '1.0.0'}</div>
    <div class="ver-plat">WINDOWS x64</div>
  </div>

  <div class="rtl-brand">
    <svg xmlns="http://www.w3.org/2000/svg" width="142" height="74" viewBox="0 0 275 142">
      <g fill="#FFFFFF">${LOGO_WHITE_PATHS}</g>
      <g fill="#8CC63F">${LOGO_DOT_PATH}</g>
    </svg>
    <div class="copy-block">
      <div class="title-ar">استوديو البناء والتنصيب الذكي</div>
      <div class="sub-ar">بناء مثبّت ويندوز · فحص تلقائي · كشف وإصلاح الأخطاء · تقارير تشخيصية</div>
      <div class="meta-en">MAHARIF DESKTOP SUITE · TAURI V2 · ${shortVer}</div>
    </div>
  </div>
</div>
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
const bannerPng = path.join(ROOT, 'windows-build', 'maharif-builder-hero.png');

renderHtmlToPng('sidebar', sidebarHtml, 164, 314, sidebarPng);
renderHtmlToPng('header', headerHtml, 150, 57, headerPng);
renderHtmlToPng('banner', bannerHtml, 860, 116, bannerPng);

// Convert PNGs to strict 24-bit uncompressed Windows BMP3 (required by NSIS Modern UI 2)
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

// Crop banner cleanly to 860x116
execFileSync('convert', [bannerPng, '-crop', '860x116+0+0', '+repage', bannerPng]);

fs.rmSync(tmpDir, { recursive: true, force: true });

console.log('[OK] Generated branded MAHARIF installer artwork:');
console.log('  -', path.relative(ROOT, sidebarBmp));
console.log('  -', path.relative(ROOT, headerBmp));
console.log('  -', path.relative(ROOT, bannerPng));
