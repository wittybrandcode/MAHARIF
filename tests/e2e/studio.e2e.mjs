import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';

const require = createRequire(import.meta.url);

function loadPlaywright() {
  const candidates = [
    'playwright',
    'playwright-core',
    '/usr/local/share/bun-global/node_modules/playwright',
    '/usr/local/share/bun-global/node_modules/playwright/node_modules/playwright-core',
  ];
  for (const id of candidates) {
    try {
      return require(id);
    } catch {
      // Try next path
    }
  }
  throw new Error('Could not resolve playwright or playwright-core.');
}

const { chromium } = loadPlaywright();
const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';

async function assertNoHorizontalOverflow(page, label) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.ok(
    dims.scrollWidth <= dims.innerWidth,
    `${label}: horizontal overflow detected (${dims.scrollWidth} > ${dims.innerWidth})`,
  );
}

test('MAHARIF end-to-end user workflow across 1440x900, 1024x768, and <1024px drawers', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'afstudio-e2e-'));
  const svgBody =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 220 140 L 380 140 L 380 800 L 220 800 Z"/></svg>';
  const svgFiles = ['alef.svg', 'beh.svg', 'beh.init.svg', 'lam.svg', 'lam_alef.svg'].map((name) => {
    const filePath = path.join(tmpDir, name);
    fs.writeFileSync(filePath, svgBody, 'utf8');
    return filePath;
  });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  try {
    // 1. Load studio, verify MAHARIF brand identity, & create a fresh font project
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.getByTestId('studio-brand-monogram').waitFor({ state: 'visible', timeout: 5000 });
    const brandBreadcrumbEn = await page.getByTestId('studio-brand-breadcrumb').textContent();
    assert.equal(brandBreadcrumbEn?.trim(), 'MAHARIF');
    const titleEn = await page.title();
    assert.ok(titleEn.includes('MAHARIF'), `Expected MAHARIF in title, got: ${titleEn}`);

    await page.getByRole('button', { name: 'New Project' }).click();
    await page.getByTestId('template-card-kufi_geometric').click();
    await page.getByPlaceholder('e.g. Qalam Display').fill('E2E Qalam');
    await page.getByRole('button', { name: 'Create Project' }).click();

    await page.getByTestId('inventory-batch-import-btn').waitFor({ state: 'visible', timeout: 10000 });
    await assertNoHorizontalOverflow(page, 'Glyph Inventory 1440x900');

    // 2. Batch SVG auto-match import (5 files)
    await page.getByTestId('inventory-batch-import-btn').click();
    await page.getByTestId('batch-import-file-input').setInputFiles(svgFiles);
    const acceptBatch = page.getByTestId('batch-import-accept');
    await acceptBatch.waitFor({ state: 'visible', timeout: 10000 });
    await acceptBatch.click();
    await acceptBatch.waitFor({ state: 'hidden', timeout: 10000 });

    // 3. Responsive <1024px Inspector Drawer in Glyph Inventory
    await page.setViewportSize({ width: 900, height: 768 });
    const invDrawerToggle = page.getByTestId('inventory-inspector-drawer-toggle');
    await invDrawerToggle.waitFor({ state: 'visible', timeout: 5000 });
    await invDrawerToggle.click();
    await page.getByTestId('inventory-inspector-drawer').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('inventory-inspector-drawer-close').click();
    await page.getByTestId('inventory-inspector-drawer').waitFor({ state: 'hidden', timeout: 5000 });

    // 4. Open Alef in Glyph Workspace + test Workspace Drawer at <1024px
    await page.getByRole('button', { name: /alef — Alef Isolated/i }).first().dblclick();
    await page.getByTestId('workspace-toggle-nodes').waitFor({ state: 'visible', timeout: 10000 });
    const wsDrawerToggle = page.getByTestId('workspace-inspector-drawer-toggle');
    await wsDrawerToggle.waitFor({ state: 'visible', timeout: 5000 });
    await wsDrawerToggle.click();
    await page.getByTestId('workspace-inspector-drawer').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('workspace-inspector-drawer-close').click();
    await page.getByTestId('workspace-inspector-drawer').waitFor({ state: 'hidden', timeout: 5000 });

    // Check 1024x768 layout (docked inspector visible, zero overflow)
    await page.setViewportSize({ width: 1024, height: 768 });
    await assertNoHorizontalOverflow(page, 'Glyph Workspace 1024x768');

    // Return to 1440x900 for desktop editing & verification
    await page.setViewportSize({ width: 1440, height: 900 });
    await assertNoHorizontalOverflow(page, 'Glyph Workspace 1440x900');

    // 5. 3-Bar Layout Check + Tabs + Glyph Picker Modal (via Bar 2 badge & + button)
    const threeBarHeights = await page.evaluate(() => {
      const header = document.querySelector('header')?.getBoundingClientRect();
      const tabBar = document.querySelector('[data-testid="glyph-tab-bar"]')?.getBoundingClientRect();
      const toolBar = document.querySelector('[data-testid="workspace-tool-bar"]')?.getBoundingClientRect();
      const topNav = document.querySelector('[data-testid="studio-top-nav"]')?.getBoundingClientRect();
      return { header, tabBar, toolBar, topNav };
    });
    assert.ok(threeBarHeights.header && threeBarHeights.tabBar && threeBarHeights.toolBar && threeBarHeights.topNav);
    assert.ok(
      threeBarHeights.topNav.top >= threeBarHeights.header.top - 1 &&
        threeBarHeights.topNav.bottom <= threeBarHeights.header.bottom + 1,
      'Primary nav tabs must sit inline inside Bar 1 (<header>)',
    );
    assert.ok(threeBarHeights.header.height <= 48, `Bar 1 header height must stay single-line (<=48px), got ${threeBarHeights.header.height}`);
    assert.ok(threeBarHeights.tabBar.height <= 40, `Bar 2 tab bar height must stay single-line (<=40px), got ${threeBarHeights.tabBar.height}`);
    assert.ok(threeBarHeights.toolBar.height <= 42, `Bar 3 tool bar height must stay single-line (<=42px), got ${threeBarHeights.toolBar.height}`);

    await page.getByTestId('workspace-next-glyph').click();
    await page.getByTestId('workspace-prev-glyph').click();
    await page.getByTestId('glyph-tab-add').click();
    await page.getByTestId('glyph-tab-launcher').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('glyph-picker-search').fill('beh.init');
    await page.getByTestId('glyph-picker-item-beh.init').click();
    await page.getByTestId('glyph-tab-beh.init').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('glyph-tab-alef').click();

    // 6. Rulers, Snapping, Contextual Inspector & Direct Vector Node Editing (Nodes N) + Undo
    await page.getByTestId('workspace-ruler-horizontal').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('workspace-ruler-vertical').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('workspace-inspector-summary').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('workspace-toggle-nodes').click();
    await page.getByTestId('workspace-vector-nodes').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('workspace-node-inspector').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(
      await page.getByTestId('workspace-align-strip').isVisible(),
      false,
      'Transform alignment controls must collapse automatically in Direct Node mode',
    );
    assert.equal(
      await page.getByTestId('inspector-accordion-geometry').getAttribute('open'),
      null,
      'Geometry accordion must be closed by default',
    );

    const firstOutlinePath = page.locator('[data-testid="workspace-imported-outline"] path').first();
    const initialPathD = await firstOutlinePath.getAttribute('d');
    const firstNode = page.locator('[data-testid^="vector-node-"]').first();
    const nodeBox = await firstNode.boundingBox();
    assert.ok(nodeBox, 'Vector node boundingBox must exist');

    await page.mouse.move(nodeBox.x + nodeBox.width / 2, nodeBox.y + nodeBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(nodeBox.x + nodeBox.width / 2 + 28, nodeBox.y + nodeBox.height / 2 - 20, { steps: 4 });
    await page.mouse.up();

    const editedPathD = await firstOutlinePath.getAttribute('d');
    assert.notEqual(editedPathD, initialPathD, 'Dragging a Bezier node must update SVG outline path');

    // Undo via Ctrl+Z restores original contour
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(150);
    const undonePathD = await firstOutlinePath.getAttribute('d');
    assert.equal(undonePathD, initialPathD, 'Ctrl+Z must restore node geometry');

    // 7. AR / EN Language Toggle (via top header only) + Metrics & Kerning consolidated tab + MAHARIF branding
    await page.getByTestId('ui-locale-ar').click();
    const brandBreadcrumbAr = await page.getByTestId('studio-brand-breadcrumb').textContent();
    assert.equal(brandBreadcrumbAr?.trim(), 'محارف');
    const titleAr = await page.title();
    assert.ok(titleAr.includes('محارف'), `Expected محارف in title, got: ${titleAr}`);

    await page.getByTestId('nav-settings').click();
    await page.getByTestId('settings-open-metrics-btn').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(
      await page.getByTestId('settings-language-card').count(),
      0,
      'Duplicate Language card must be removed from Project Settings',
    );
    const arHeading = await page.locator('h1').first().textContent();
    assert.ok(arHeading?.includes('إعدادات المشروع'), `Expected Arabic heading, got: ${arHeading}`);
    await page.getByTestId('ui-locale-en').click();
    const enHeading = await page.locator('h1').first().textContent();
    assert.ok(enHeading?.includes('Project Settings'), `Expected English heading, got: ${enHeading}`);

    // Navigate from Project Settings quick link -> Metrics & Kerning and verify Kufi Geometric metrics
    await page.getByTestId('settings-open-metrics-btn').click();
    await page.locator('#ma-global-arabicBodyHeight').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await page.locator('#ma-global-arabicBodyHeight').inputValue(), '620');
    assert.equal(await page.locator('#ma-global-defaultAdvanceWidth').inputValue(), '680');
    await page.getByTestId('metrics-tab-kerning').click();
    await page.getByTestId('metrics-tab-anchors').click();
    await page.getByTestId('nav-settings').click();

    // 7b. M3 Project Snapshots: Save restore point, clear Alef artwork, then restore snapshot
    await page.getByTestId('settings-manage-snapshots-btn').click();
    await page.getByTestId('project-snapshots-modal').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('snapshot-label-input').fill('E2E Safe Alef');
    await page.getByTestId('snapshot-create-btn').click();
    await page.locator('[data-testid^="snapshot-row-"]', { hasText: 'E2E Safe Alef' }).waitFor({ state: 'visible', timeout: 5000 });
    await page.getByRole('button', { name: 'Close snapshots modal' }).click();

    // Open Alef in inventory & remove artwork, then restore snapshot
    await page.getByTestId('nav-inventory').click();
    await page.getByRole('button', { name: /alef — Alef Isolated/i }).first().click();
    await page.getByRole('button', { name: 'Remove artwork' }).click();
    await page.getByRole('button', { name: 'Confirm Remove' }).click();

    await page.getByTestId('nav-settings').click();
    await page.getByTestId('settings-manage-snapshots-btn').click();
    const safeSnapRow = page.locator('[data-testid^="snapshot-row-"]', { hasText: 'E2E Safe Alef' });
    await safeSnapRow.waitFor({ state: 'visible', timeout: 5000 });
    await safeSnapRow.getByRole('button', { name: /Restore snapshot E2E Safe Alef/i }).click();
    await page.getByTestId('project-snapshots-modal').waitFor({ state: 'hidden', timeout: 5000 });

    // Confirm Alef artwork was restored in Workspace & keep beh.init active for session test
    await page.getByTestId('nav-workspace').click();
    await page.getByTestId('glyph-tab-alef').click();
    await page.locator('[data-testid="workspace-imported-outline"] path').first().waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('glyph-tab-beh.init').click();

    // 8. Unified Quick Export Modal (reachable from Workspace) + Integrated Validation + Local OTF/TTF/WOFF + Live Proof + Shaping Panel
    await page.getByTestId('header-export-font-btn').click();
    await page.getByTestId('export-font-modal').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('export-modal-download-woff2').waitFor({ state: 'visible', timeout: 10000 });
    const modalTtfDlPromise = page.waitForEvent('download');
    await page.getByTestId('export-modal-download-ttf').click();
    const modalTtfDl = await modalTtfDlPromise;
    assert.ok(
      modalTtfDl.suggestedFilename().endsWith('.ttf'),
      `Expected .ttf from Quick Export modal, got ${modalTtfDl.suggestedFilename()}`,
    );
    const modalTtfPath = path.join(tmpDir, `modal-${modalTtfDl.suggestedFilename()}`);
    await modalTtfDl.saveAs(modalTtfPath);
    assert.deepEqual(
      Array.from(fs.readFileSync(modalTtfPath).subarray(0, 4)),
      [0x00, 0x01, 0x00, 0x00],
      'Quick Export modal TTF must have 0x00010000 sfnt header',
    );
    await page.getByTestId('export-modal-open-build-btn').click();
    await page.getByTestId('export-font-modal').waitFor({ state: 'hidden', timeout: 5000 });

    await page.getByTestId('build-validation-card').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('local-otf-export-card').waitFor({ state: 'visible', timeout: 10000 });
    await page.getByTestId('build-format-card-woff2').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('local-format-matrix').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('format-matrix-row-otf').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('format-matrix-row-ttf').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('format-matrix-row-woff').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('format-matrix-row-woff2').waitFor({ state: 'visible', timeout: 10000 });
    const matrixWoff2DlPromise = page.waitForEvent('download');
    await page.getByTestId('format-matrix-download-woff2').click();
    const matrixWoff2Dl = await matrixWoff2DlPromise;
    assert.ok(
      matrixWoff2Dl.suggestedFilename().endsWith('.woff2'),
      `Expected .woff2 from format matrix row button, got ${matrixWoff2Dl.suggestedFilename()}`,
    );
    const woff2SavedPath = path.join(tmpDir, matrixWoff2Dl.suggestedFilename());
    await matrixWoff2Dl.saveAs(woff2SavedPath);
    assert.equal(
      fs.readFileSync(woff2SavedPath).subarray(0, 4).toString('ascii'),
      'wOF2',
      'Downloaded WOFF2 must have wOF2 magic header',
    );
    await page.getByTestId('build-validation-filter-error').click();
    await page.getByTestId('build-validation-filter-all').click();
    await assertNoHorizontalOverflow(page, 'Build & Export 1440x900');

    // External Font Engine stays hidden when unconfigured until Advanced Server Mode is clicked
    const advServerToggle = page.getByTestId('toggle-advanced-server-mode');
    if ((await advServerToggle.count()) > 0) {
      assert.equal(
        await page.getByTestId('external-font-engine-section').count(),
        0,
        'Unconfigured External Font Engine must stay hidden until Advanced Server Mode is enabled',
      );
      await advServerToggle.click();
      await page.getByTestId('external-font-engine-section').waitFor({ state: 'visible', timeout: 5000 });
    }

    const kitDlPromise = page.waitForEvent('download');
    await page.getByTestId('local-webfont-kit-btn').click();
    const kitDl = await kitDlPromise;
    assert.ok(
      kitDl.suggestedFilename().endsWith('-webfont-kit.zip'),
      `Expected Webfont Kit ZIP, got ${kitDl.suggestedFilename()}`,
    );
    const kitPath = path.join(tmpDir, kitDl.suggestedFilename());
    await kitDl.saveAs(kitPath);
    const kitFiles = unzipSync(fs.readFileSync(kitPath));
    const kitNames = Object.keys(kitFiles);
    assert.ok(kitNames.includes('stylesheet.css'), 'Webfont Kit ZIP must contain stylesheet.css');
    assert.ok(kitNames.includes('specimen.html'), 'Webfont Kit ZIP must contain specimen.html');
    assert.ok(kitNames.some((n) => n.endsWith('.woff2')), 'Webfont Kit ZIP must contain .woff2');
    assert.ok(kitNames.some((n) => n.endsWith('.woff')), 'Webfont Kit ZIP must contain .woff');
    assert.ok(kitNames.some((n) => n.endsWith('.ttf')), 'Webfont Kit ZIP must contain .ttf');
    assert.ok(kitNames.some((n) => n.endsWith('.otf')), 'Webfont Kit ZIP must contain .otf');
    const kitCss = strFromU8(kitFiles['stylesheet.css']);
    assert.ok(kitCss.includes('@font-face'));
    assert.ok(
      kitCss.includes("format('woff2')") &&
        kitCss.indexOf("format('woff2')") < kitCss.indexOf("format('woff')"),
      'Webfont Kit stylesheet.css must list format("woff2") before format("woff")',
    );

    const mftDlPromise = page.waitForEvent('download');
    await page.getByTestId('header-export-mft-btn').click();
    const mftDl = await mftDlPromise;
    assert.ok(
      mftDl.suggestedFilename().endsWith('.mft'),
      `Expected .mft package, got ${mftDl.suggestedFilename()}`,
    );
    const mftSavedPath = path.join(tmpDir, mftDl.suggestedFilename());
    await mftDl.saveAs(mftSavedPath);
    const mftBytes = fs.readFileSync(mftSavedPath);
    assert.equal(mftBytes[0], 0x50, 'Downloaded .mft must start with ZIP signature P');
    assert.equal(mftBytes[1], 0x4b, 'Downloaded .mft must start with ZIP signature K');

    const otfDlPromise = page.waitForEvent('download');
    await page.getByTestId('local-otf-download-btn').click();
    const otfDl = await otfDlPromise;
    assert.ok(
      otfDl.suggestedFilename().endsWith('.otf'),
      `Expected .otf export, got ${otfDl.suggestedFilename()}`,
    );
    const otfSavedPath = path.join(tmpDir, otfDl.suggestedFilename());
    await otfDl.saveAs(otfSavedPath);
    const otfBytes = fs.readFileSync(otfSavedPath);
    assert.equal(otfBytes.subarray(0, 4).toString('ascii'), 'OTTO', 'Downloaded OTF must have OTTO magic header');

    // Return briefly to check inline @font-face specimen & AR layout on Build & Export at 1024x768 & 900x768
    await page.getByTestId('build-inline-fontface-specimen').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('ui-locale-ar').click();
    await page.setViewportSize({ width: 1024, height: 768 });
    await assertNoHorizontalOverflow(page, 'Build & Export AR 1024x768');
    await page.setViewportSize({ width: 900, height: 768 });
    await assertNoHorizontalOverflow(page, 'Build & Export AR 900x768');
    await page.getByTestId('ui-locale-en').click();
    await page.setViewportSize({ width: 1440, height: 900 });

    // Confirm local HarfBuzz WASM shaper inspects compiled format matrix in Build & Export
    await page.getByTestId('build-shaper-engine-indicator').waitFor({ state: 'visible', timeout: 10000 });
    await page.getByTestId('build-harfbuzz-run').waitFor({ state: 'visible', timeout: 10000 });
    const buildShaperBadge = await page.getByTestId('build-shaper-engine-indicator').textContent();
    assert.ok(
      buildShaperBadge?.includes('HarfBuzz WASM'),
      `Expected HarfBuzz WASM badge in Build & Export, got: ${buildShaperBadge}`,
    );

    await page.getByTestId('local-otf-preview-btn').click();
    await page.getByTestId('text-preview-fontface-specimen').waitFor({ state: 'visible', timeout: 10000 });
    await page.getByTestId('preview-harfbuzz-run').waitFor({ state: 'visible', timeout: 10000 });
    const previewShaperBadge = await page.getByTestId('preview-shaper-engine-indicator').textContent();
    assert.ok(
      previewShaperBadge?.includes('HarfBuzz WASM'),
      `Expected HarfBuzz WASM badge in TextPreviewView, got: ${previewShaperBadge}`,
    );
    await page.getByTestId('preview-toggle-shaping').click();
    await page.getByTestId('preview-shaping-panel').waitFor({ state: 'visible', timeout: 5000 });
    await assertNoHorizontalOverflow(page, 'Shaping & Preview 1440x900');

    const fontLoaded = await page.evaluate(async () => {
      await document.fonts.ready;
      for (const f of document.fonts) {
        if (f.family.includes('maharif-proof') && f.status === 'loaded') {
          return document.fonts.check(`16px "${f.family}"`);
        }
      }
      return false;
    });
    assert.equal(fontLoaded, true, 'Generated local .otf must load cleanly into document.fonts');

    await page.getByTestId('preview-proof-format-ttf').click();
    const ttfDlPromise = page.waitForEvent('download');
    await page.getByTestId('text-preview-download-otf-btn').click();
    const ttfDl = await ttfDlPromise;
    assert.ok(ttfDl.suggestedFilename().endsWith('.ttf'), `Expected .ttf download, got ${ttfDl.suggestedFilename()}`);
    const ttfPath = path.join(tmpDir, ttfDl.suggestedFilename());
    await ttfDl.saveAs(ttfPath);
    const ttfMagic = fs.readFileSync(ttfPath).subarray(0, 4);
    assert.deepEqual(Array.from(ttfMagic), [0x00, 0x01, 0x00, 0x00], 'Downloaded TTF must have 0x00010000 sfnt header');

    await page.getByTestId('preview-proof-format-woff2').click();
    await page.getByTestId('text-preview-load-otf-btn').click();
    await page.waitForFunction(
      () =>
        document
          .querySelector('[data-testid="text-preview-fontface-status"]')
          ?.textContent?.includes('WOFF2'),
      { timeout: 10000 },
    );
    const woff2DlPromise = page.waitForEvent('download');
    await page.getByTestId('text-preview-download-otf-btn').click();
    const woff2Dl = await woff2DlPromise;
    assert.ok(woff2Dl.suggestedFilename().endsWith('.woff2'), `Expected .woff2 download, got ${woff2Dl.suggestedFilename()}`);
    const woff2Path = path.join(tmpDir, woff2Dl.suggestedFilename());
    await woff2Dl.saveAs(woff2Path);
    assert.equal(fs.readFileSync(woff2Path).subarray(0, 4).toString('ascii'), 'wOF2', 'Downloaded WOFF2 must have wOF2 magic header');

    await page.setViewportSize({ width: 1024, height: 768 });
    await assertNoHorizontalOverflow(page, 'Shaping & Preview 1024x768');
    await page.setViewportSize({ width: 900, height: 768 });
    await assertNoHorizontalOverflow(page, 'Shaping & Preview 900x768');

    // 9. Re-import the exported .mft package from Projects Dashboard
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByTestId('nav-projects').click();
    await page.getByTestId('dashboard-import-mft-input').setInputFiles(mftSavedPath);
    await page.getByTestId('inventory-batch-import-btn').waitFor({ state: 'visible', timeout: 10000 });
    const mftBreadcrumbText = await page.getByRole('navigation', { name: 'Breadcrumb' }).textContent();
    assert.ok(
      mftBreadcrumbText?.includes('Imported'),
      `Expected re-imported .mft project breadcrumb, got: ${mftBreadcrumbText}`,
    );

    // 10. Import the compiled .woff2 binary back into a new editable project (Brotli round-trip)
    await page.getByTestId('nav-projects').click();
    await page.getByTestId('dashboard-import-font-btn').click();
    await page.getByTestId('font-import-modal').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('font-import-file-input').setInputFiles(woff2SavedPath);
    await page.getByTestId('font-import-preview-grid').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('#font-import-family').fill('E2E Imported WOFF2');
    await page.getByTestId('font-import-accept').click();
    await page.getByTestId('font-import-modal').waitFor({ state: 'hidden', timeout: 10000 });

    // Confirm imported project opened directly in Inventory & Bezier nodes are editable in Workspace
    await page.getByTestId('inventory-batch-import-btn').waitFor({ state: 'visible', timeout: 10000 });
    await page.getByRole('button', { name: /alef — Alef Isolated/i }).first().dblclick();
    await page.getByTestId('workspace-toggle-nodes').waitFor({ state: 'visible', timeout: 10000 });
    await page.getByTestId('workspace-toggle-nodes').click();
    await page.getByTestId('workspace-vector-nodes').waitFor({ state: 'visible', timeout: 5000 });
    const importedNodeCount = await page.locator('[data-testid^="vector-node-"]').count();
    assert.ok(importedNodeCount >= 4, `Expected >=4 editable vector nodes in imported OTF glyph, got ${importedNodeCount}`);
    await assertNoHorizontalOverflow(page, 'Imported Font Workspace 1440x900');

    // 11. M3 Dashboard Live Glyph Preview Strip & Per-Project Session Restoration
    await page.getByTestId('nav-projects').click();
    const stripSvgs = await page.locator('[data-testid^="project-glyph-strip-"] svg').count();
    assert.ok(stripSvgs >= 5, `Expected live glyph preview strip SVGs on Projects Dashboard, got ${stripSvgs}`);
    await assertNoHorizontalOverflow(page, 'Projects Dashboard 1440x900');

    // Switch back to E2E Qalam -> confirm last active glyph tab (beh.init) is preserved
    await page.getByRole('button', { name: 'Open E2E Qalam Regular' }).first().click();
    await page.getByTestId('nav-workspace').click();
    const activeTabAttr = await page.getByTestId('glyph-tab-beh.init').getAttribute('aria-selected');
    assert.equal(activeTabAttr, 'true', 'Switching back to E2E Qalam must restore last active glyph tab beh.init');

    // 12. Gate R4: Comprehensive Arabic Localization & RTL/LTR Direction Boundaries
    await page.getByTestId('ui-locale-ar').click();
    const htmlDir = await page.evaluate(() => document.documentElement.dir);
    assert.equal(htmlDir, 'rtl', 'Switching to Arabic UI must set documentElement.dir = rtl');

    const navWorkspaceAr = await page.getByTestId('nav-workspace').textContent();
    assert.ok(navWorkspaceAr?.includes('الرسم'), `Expected Arabic workspace nav label, got: ${navWorkspaceAr}`);

    const toolBarDir = await page.getByTestId('workspace-tool-bar').getAttribute('dir');
    assert.equal(toolBarDir, 'rtl', 'Workspace tool bar must respect RTL in Arabic mode');

    // CAD ruler & canvas geometry must remain strictly LTR even when UI chrome is RTL
    const rulerComputedDir = await page
      .getByTestId('workspace-ruler-horizontal')
      .evaluate((el) => getComputedStyle(el).direction);
    assert.equal(rulerComputedDir, 'ltr', 'Horizontal CAD ruler must compute direction: ltr in Arabic UI');
    const canvasComputedDir = await page
      .getByTestId('workspace-metric-preview')
      .evaluate((el) => getComputedStyle(el).direction);
    assert.equal(canvasComputedDir, 'ltr', 'CAD canvas surface must compute direction: ltr in Arabic UI');
    const stripSvgDir = await page
      .getByTestId('live-word-strip-svg')
      .evaluate((el) => getComputedStyle(el).direction);
    assert.equal(stripSvgDir, 'ltr', 'Live word strip SVG wrapper must compute direction: ltr');

    // GlyphPickerModal opens RTL with Arabic copy
    await page.getByTestId('glyph-tab-add').click();
    const pickerModal = page.getByTestId('glyph-tab-launcher');
    await pickerModal.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await pickerModal.getAttribute('dir'), 'rtl', 'GlyphPickerModal must use dir="rtl" in Arabic UI');
    const pickerText = await pickerModal.textContent();
    assert.ok(pickerText?.includes('فتح لسان حرف'), `Expected Arabic heading in GlyphPickerModal, got: ${pickerText}`);
    await page.keyboard.press('Escape');
    await pickerModal.waitFor({ state: 'hidden', timeout: 5000 });

    // Workspace context menu opens RTL with Arabic menu items
    const canvasBox = await page.getByTestId('workspace-metric-preview').boundingBox();
    assert.ok(canvasBox, 'Workspace metric preview canvas must have bounding box');
    await page.mouse.click(canvasBox.x + canvasBox.width * 0.5, canvasBox.y + canvasBox.height * 0.5, {
      button: 'right',
    });
    const ctxMenu = page.getByTestId('workspace-context-menu');
    await ctxMenu.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await ctxMenu.getAttribute('dir'), 'rtl', 'Context menu must use dir="rtl" in Arabic UI');
    const ctxMenuText = await ctxMenu.textContent();
    assert.ok(
      ctxMenuText?.includes('إضافة دليل') || ctxMenuText?.includes('لوحة الرسم'),
      `Expected Arabic labels in context menu, got: ${ctxMenuText}`,
    );
    await page.keyboard.press('Escape');
    await ctxMenu.waitFor({ state: 'hidden', timeout: 5000 });
    await assertNoHorizontalOverflow(page, 'Workspace AR 1440x900');

    // Check Build & Validation Arabic rendering & 1024x768 overflow
    await page.getByTestId('nav-build').click();
    const buildValText = await page.getByTestId('build-validation-card').textContent();
    assert.ok(/[\u0600-\u06FF]/.test(buildValText ?? ''), 'Build validation card must render Arabic text in AR mode');
    await assertNoHorizontalOverflow(page, 'Build & Export AR 1440x900');
    await page.setViewportSize({ width: 1024, height: 768 });
    await assertNoHorizontalOverflow(page, 'Build & Export AR 1024x768');

    // Check Shaping & Preview Arabic rendering & 900x768 drawer overflow
    await page.getByTestId('nav-preview').click();
    await page.getByTestId('preview-toggle-shaping').click();
    const shapingText = await page.getByTestId('preview-shaping-panel').textContent();
    assert.ok(/[\u0600-\u06FF]/.test(shapingText ?? ''), 'Shaping inspector panel must render Arabic text in AR mode');
    await page.setViewportSize({ width: 900, height: 768 });
    await assertNoHorizontalOverflow(page, 'Shaping & Preview AR 900x768');

    // 13. Gate R9: Draw Shape + Ctrl+Z Undo, /api/* 404 JSON check, and Delete Project persistence across reload
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByTestId('ui-locale-en').click();

    await page.getByTestId('nav-workspace').click();
    const outlinePath = page.locator('[data-testid="workspace-imported-outline"] path').first();
    const pathsBeforeDraw = Number(await outlinePath.getAttribute('data-contour-count'));
    await page.getByTestId('workspace-tool-shapes').click();
    const drawBox = await page.getByTestId('workspace-metric-preview').boundingBox();
    assert.ok(drawBox, 'Workspace canvas boundingBox must exist for shape draw test');
    await page.mouse.move(drawBox.x + drawBox.width * 0.35, drawBox.y + drawBox.height * 0.35);
    await page.mouse.down();
    await page.mouse.move(drawBox.x + drawBox.width * 0.55, drawBox.y + drawBox.height * 0.55, { steps: 5 });
    await page.mouse.up();
    const pathsAfterDraw = Number(await outlinePath.getAttribute('data-contour-count'));
    assert.equal(pathsAfterDraw, pathsBeforeDraw + 1, 'Drawing a shape must append a new contour path');

    await page.keyboard.press('Control+z');
    await page.waitForTimeout(200);
    const pathsAfterUndo = Number(await outlinePath.getAttribute('data-contour-count'));
    assert.equal(pathsAfterUndo, pathsBeforeDraw, 'Ctrl+Z must undo drawn shape contour cleanly');

    // Phase P2 Gate: Draw two overlapping rectangles, click Union Contours / Remove Overlap -> merges into 1 contour + Undo works
    await page.getByTestId('workspace-tool-shapes').click();
    await page.mouse.move(drawBox.x + drawBox.width * 0.30, drawBox.y + drawBox.height * 0.30);
    await page.mouse.down();
    await page.mouse.move(drawBox.x + drawBox.width * 0.55, drawBox.y + drawBox.height * 0.55, { steps: 5 });
    await page.mouse.up();
    await page.mouse.move(drawBox.x + drawBox.width * 0.42, drawBox.y + drawBox.height * 0.38);
    await page.mouse.down();
    await page.mouse.move(drawBox.x + drawBox.width * 0.68, drawBox.y + drawBox.height * 0.62, { steps: 5 });
    await page.mouse.up();

    const pathsWithOverlap = Number(await outlinePath.getAttribute('data-contour-count'));
    assert.equal(
      pathsWithOverlap,
      pathsBeforeDraw + 2,
      'Drawing two shapes must increase contour count by 2 before union',
    );

    const windingAccordion = page.getByTestId('inspector-accordion-winding');
    await windingAccordion.locator('summary').click();
    await page.getByTestId('workspace-overlap-warning').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('workspace-union-contours').click();
    await page.waitForTimeout(200);

    const pathsAfterUnion = Number(await outlinePath.getAttribute('data-contour-count'));
    assert.ok(
      pathsAfterUnion < pathsWithOverlap,
      `Union Contours must merge overlapping shapes (expected < ${pathsWithOverlap}, got ${pathsAfterUnion})`,
    );

    await page.keyboard.press('Control+z');
    await page.waitForTimeout(200);
    const pathsAfterUnionUndo = Number(await outlinePath.getAttribute('data-contour-count'));
    assert.equal(pathsAfterUnionUndo, pathsWithOverlap, 'Ctrl+Z must undo contour union cleanly');

    // Phase P3 Gate:
    // 1) Import an SVG with fill-rule="evenodd" -> verify auto-conversion toggle + nonzero donut outline
    const evenOddSvgPath = path.join(tmpDir, 'evenodd-donut.svg');
    fs.writeFileSync(
      evenOddSvgPath,
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path fill-rule="evenodd" d="M 100 100 L 700 100 L 700 700 L 100 700 Z M 250 250 L 550 250 L 550 550 L 250 550 Z"/></svg>',
      'utf8',
    );
    await page.getByTestId('glyph-tab-add').click();
    await page.getByTestId('glyph-tab-launcher').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('glyph-picker-search').fill('teh');
    await page.getByTestId('glyph-picker-item-teh').click();
    await page.getByTestId('glyph-tab-teh').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByRole('button', { name: /Import SVG|Replace SVG/i }).click();
    await page.getByTestId('svg-import-file-input').setInputFiles(evenOddSvgPath);
    const fillRuleEl = page.getByTestId('svg-import-fill-rule-value');
    await fillRuleEl.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal((await fillRuleEl.textContent())?.trim(), 'evenodd → nonzero');

    const convertEvenOddCb = page.getByTestId('svg-import-convert-evenodd-checkbox');
    assert.equal(await convertEvenOddCb.isChecked(), true);
    await convertEvenOddCb.uncheck();
    assert.equal((await fillRuleEl.textContent())?.trim(), 'evenodd → nonzero (OpenType)');
    await convertEvenOddCb.check();
    assert.equal((await fillRuleEl.textContent())?.trim(), 'evenodd → nonzero');
    await page.getByRole('button', { name: /Import Outline|Replace Outline/i }).click();
    await page.locator('[data-testid="workspace-imported-outline"] path').first().waitFor({ state: 'visible', timeout: 5000 });
    const tehPathD = await page
      .locator('[data-testid="workspace-imported-outline"] path')
      .first()
      .getAttribute('d');
    const tehSubpathCount = (tehPathD?.match(/(?:^|\s)M\s/g) ?? []).length;
    assert.equal(
      tehSubpathCount,
      2,
      `Auto-converted evenodd donut must render 2 nonzero subpaths (outer + counter), got d=${tehPathD}`,
    );

    // Phase P4 Gate:
    // Import a stroke-only SVG (fill="none" stroke="#000" stroke-width="60") -> verify Expand Stroke toggle + closed outline import
    const strokeElbowSvgPath = path.join(tmpDir, 'stroke-elbow.svg');
    fs.writeFileSync(
      strokeElbowSvgPath,
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 200 200 L 200 720 L 680 720" fill="none" stroke="#000" stroke-width="60" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      'utf8',
    );
    await page.getByTestId('glyph-tab-add').click();
    await page.getByTestId('glyph-tab-launcher').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('glyph-picker-search').fill('theh');
    await page.getByTestId('glyph-picker-item-theh').click();
    await page.getByTestId('glyph-tab-theh').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByRole('button', { name: /Import SVG|Replace SVG/i }).click();
    await page.getByTestId('svg-import-file-input').setInputFiles(strokeElbowSvgPath);

    const expandStrokesCb = page.getByTestId('svg-import-expand-strokes-checkbox');
    await expandStrokesCb.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await expandStrokesCb.isChecked(), true, 'Expand strokes option must default to checked');
    await expandStrokesCb.uncheck();
    assert.equal(await expandStrokesCb.isChecked(), false);
    await expandStrokesCb.check();
    assert.equal(await expandStrokesCb.isChecked(), true);

    await page.getByRole('button', { name: /Import Outline|Replace Outline/i }).click();
    await page.locator('[data-testid="workspace-imported-outline"] path').first().waitFor({ state: 'visible', timeout: 5000 });
    const thehPathD = await page
      .locator('[data-testid="workspace-imported-outline"] path')
      .first()
      .getAttribute('d');
    assert.ok(
      thehPathD && /\bZ\b/i.test(thehPathD) && thehPathD.length > 30,
      `Expanded stroked SVG must render as a closed outline, got d=${thehPathD}`,
    );

    // 2) Verify ProjectSettings <-> BuildExport remove-overlaps toggle sync, reload persistence, and non-destructive Workspace contours
    await page.getByTestId('nav-settings').click();
    await page.getByTestId('settings-export-overlap-card').waitFor({ state: 'visible', timeout: 5000 });
    const settingsRemoveCb = page.getByTestId('settings-remove-overlaps-checkbox');
    assert.equal(await settingsRemoveCb.isChecked(), true, 'Export overlap cleanup must default to enabled');
    await settingsRemoveCb.uncheck();
    assert.equal(await settingsRemoveCb.isChecked(), false);

    await page.getByTestId('nav-build').click();
    const buildRemoveCb = page.getByTestId('build-remove-overlaps-checkbox');
    await buildRemoveCb.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await buildRemoveCb.isChecked(), false, 'Build & Export toggle must sync with Project Settings');
    await buildRemoveCb.check();
    assert.equal(await buildRemoveCb.isChecked(), true);

    await page.getByTestId('nav-workspace').click();
    await page.getByTestId('glyph-tab-beh.init').click();
    const behContourAfterBuildToggle = Number(
      await page.locator('[data-testid="workspace-imported-outline"] path').first().getAttribute('data-contour-count'),
    );
    assert.equal(
      behContourAfterBuildToggle,
      pathsWithOverlap,
      'Non-destructive export overlap cleanup must leave editable Workspace overlapping contours intact',
    );

    // Phase V6-P2 Gate: Linked & Smart Glyph Components (live propagation, cycle guard, Inventory/Preview, Decompose + Undo, Compile)
    await page.getByTestId('glyph-tab-add').click();
    await page.getByTestId('glyph-tab-launcher').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('glyph-picker-search').fill('teh.init');
    await page.getByTestId('glyph-picker-item-teh.init').click();
    await page.getByTestId('glyph-tab-teh.init').waitFor({ state: 'visible', timeout: 5000 });

    await page.getByTestId('inspector-components-section').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('add-component-button').click();
    await page.getByTestId('component-picker-search').fill('beh.init');
    await page.getByTestId('component-candidate-beh.init').click();

    await page.getByTestId('add-component-button').click();
    await page.getByTestId('component-picker-search').fill('alef');
    await page.getByTestId('component-candidate-alef').click();

    await page.getByTestId('workspace-composite-components').waitFor({ state: 'visible', timeout: 5000 });
    const compositeLayerCount = await page.locator('[data-testid^="workspace-component-layer-"]').count();
    assert.equal(compositeLayerCount, 2, 'teh.init must render 2 linked component layers on canvas');
    const tehInitBeforePropPath = await page
      .locator('[data-testid^="workspace-component-layer-"] path')
      .first()
      .getAttribute('d');

    // Jump to source beh.init -> verify "Used in" back-link & cycle guard blocking teh.init
    await page.getByTestId('component-jump-beh.init').click();
    await page.getByTestId('component-used-in').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('component-dependent-teh.init').waitFor({ state: 'visible', timeout: 5000 });

    await page.getByTestId('add-component-button').click();
    await page.getByTestId('component-picker-search').fill('teh.init');
    const cycleCandidate = page.getByTestId('component-candidate-teh.init');
    await cycleCandidate.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await cycleCandidate.isDisabled(), true, 'Cycle guard must disable teh.init candidate inside beh.init');
    await page.getByTestId('add-component-button').click();

    // Edit beh.init outline -> switch back to teh.init -> verify live propagation updated component contour
    await page.locator('#ws-offsetX').fill('45');
    await page.waitForTimeout(150);
    await page.getByTestId('glyph-tab-teh.init').click();
    await page.getByTestId('workspace-composite-components').waitFor({ state: 'visible', timeout: 5000 });
    const tehInitAfterPropPath = await page
      .locator('[data-testid^="workspace-component-layer-"] path')
      .first()
      .getAttribute('d');
    assert.notEqual(
      tehInitAfterPropPath,
      tehInitBeforePropPath,
      'Modifying beh.init must propagate live to teh.init component canvas',
    );

    // Verify Inventory Grid & Shaping Preview render composite teh.init
    await page.getByTestId('nav-inventory').click();
    const tehInitCard = page.getByRole('button', { name: /teh\.init —/i }).first();
    await tehInitCard.waitFor({ state: 'visible', timeout: 5000 });
    assert.ok(
      (await tehInitCard.locator('svg').count()) >= 1,
      'Inventory Grid card for composite teh.init must render live SVG thumbnail',
    );

    await page.getByTestId('nav-preview').click();
    await page.getByLabel('Arabic test string input').fill('تب');
    await page.getByTestId('preview-svg-token-teh.init').waitFor({ state: 'visible', timeout: 5000 });
    const previewCompositePaths = await page.getByTestId('preview-svg-token-teh.init').locator('path').count();
    assert.ok(previewCompositePaths >= 2, 'Shaping & Preview must render linked component paths for teh.init');

    // Return to Workspace teh.init -> Decompose to Outlines -> Ctrl+Z Undo restores component links
    await page.getByTestId('nav-workspace').click();
    await page.getByTestId('glyph-tab-teh.init').click();
    await page.getByTestId('decompose-components-button').click();
    await page.locator('[data-testid="workspace-imported-outline"] path').first().waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(
      await page.locator('[data-testid="workspace-composite-components"]').count(),
      0,
      'Decompose to Outlines must flatten linked components into standalone outline contours',
    );

    await page.keyboard.press('Control+z');
    await page.getByTestId('workspace-composite-components').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(
      await page.locator('[data-testid^="workspace-component-layer-"]').count(),
      2,
      'Ctrl+Z must restore linked component layers after decompose',
    );

    // Phase V6-P3 Gate: Advanced OpenType Rules (ss01/calt/dlig), Live HarfBuzz Feature Toggles, & Kashida
    await page.getByTestId('nav-preview').click();
    await page.getByTestId('preview-toggle-shaping').click();
    await page.getByTestId('shaping-tab-advanced').click();
    await page.getByTestId('advanced-opentype-panel').waitFor({ state: 'visible', timeout: 5000 });

    // Create custom ss01 alternate slot linked from teh.init and add contextual rule
    await page.getByTestId('ctx-rule-feature-select').selectOption('ss01');
    await page.getByTestId('ctx-rule-backtrack-input').fill('');
    await page.getByTestId('ctx-rule-target-input').fill('teh.init');
    await page.getByTestId('ctx-rule-lookahead-input').fill('');
    await page.getByTestId('ctx-rule-replacement-input').fill('teh.init.ss01');
    await page.getByTestId('ctx-create-alternate-btn').click();
    await page.getByTestId('ctx-add-rule-btn').click();
    await page.locator('[data-testid^="ctx-rule-item-"]').first().waitFor({ state: 'visible', timeout: 5000 });

    // Close panel, set sampleText to "تب", compile live .OTF Proof, and toggle ss01 OFF -> ON -> verify HarfBuzz output changes
    await page.getByTestId('preview-toggle-shaping').click();
    await page.getByLabel('Arabic test string input').fill('تب');

    const ss01Toggle = page.getByTestId('preview-feature-toggle-ss01');
    // EnablePreviewFeature auto-activated ss01 when rule was added; toggle it OFF first to verify baseline
    if ((await ss01Toggle.getAttribute('aria-pressed')) === 'true') {
      await ss01Toggle.click();
    }
    await page.getByTestId('text-preview-load-otf-btn').click();
    await page.waitForFunction(
      () => {
        const status =
          document.querySelector('[data-testid="text-preview-fontface-status"]')?.textContent ?? '';
        const run =
          document.querySelector('[data-testid="preview-harfbuzz-run"]')?.textContent ?? '';
        return !status.includes('Stale') && !status.includes('قديم') && run.includes('teh.init');
      },
      undefined,
      { timeout: 10000 },
    );
    const hbRunBefore = await page.getByTestId('preview-harfbuzz-run').textContent();
    assert.ok(
      hbRunBefore?.includes('teh.init') && !hbRunBefore?.includes('teh.init.ss01'),
      `Expected HarfBuzz baseline before ss01 to contain teh.init, got: ${hbRunBefore}`,
    );

    await ss01Toggle.click();
    await page.getByTestId('preview-svg-token-teh.init.ss01').waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForFunction(
      () =>
        document
          .querySelector('[data-testid="preview-harfbuzz-run"]')
          ?.textContent?.includes('teh.init.ss01') ?? false,
      undefined,
      { timeout: 5000 },
    );
    await ss01Toggle.click();

    // Test Kashida elongation button inserts U+0640 tatweel token cleanly
    await page.getByTestId('preview-insert-kashida-btn').click();
    await page.getByTestId('preview-token-card-tatweel').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('preview-strip-kashida-btn').click();

    // Compile OTF in Build & Export with composite glyph active
    await page.getByTestId('nav-build').click();
    await page.getByTestId('local-otf-download-btn').waitFor({ state: 'visible', timeout: 10000 });
    const compOtfDlPromise = page.waitForEvent('download');
    await page.getByTestId('local-otf-download-btn').click();
    const compOtfDl = await compOtfDlPromise;
    assert.ok(compOtfDl.suggestedFilename().endsWith('.otf'), 'Composite project must compile .otf cleanly');

    const api404 = await page.request.get(`${BASE_URL}/api/v1/unknown-r9-route`);
    assert.equal(api404.status(), 404, 'Unknown /api/* routes must return 404');
    const api404Type = api404.headers()['content-type'] ?? '';
    assert.ok(api404Type.includes('application/json'), `Expected JSON content-type for 404, got: ${api404Type}`);
    const api404Body = await api404.json();
    assert.ok(typeof api404Body?.error === 'string' && api404Body.error.length > 0, '404 payload must include error message');

    await page.getByTestId('nav-projects').click();
    const deleteImportedBtn = page.getByRole('button', { name: 'Delete E2E Imported WOFF2' }).first();
    await deleteImportedBtn.waitFor({ state: 'visible', timeout: 5000 });
    await deleteImportedBtn.click();
    const deleteDialog = page.getByRole('dialog');
    await deleteDialog.waitFor({ state: 'visible', timeout: 5000 });
    await deleteDialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await deleteDialog.waitFor({ state: 'hidden', timeout: 5000 });
    assert.equal(
      await page.getByRole('button', { name: 'Delete E2E Imported WOFF2' }).count(),
      0,
      'Deleted project must disappear immediately from Projects Dashboard',
    );

    // Reload browser and confirm deleted project stays removed (no tombstone resurrection)
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByTestId('dashboard-import-font-btn').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(
      await page.getByRole('button', { name: 'Delete E2E Imported WOFF2' }).count(),
      0,
      'Deleted project must remain deleted after page reload',
    );

    assert.deepEqual(pageErrors, [], `Uncaught page errors: ${pageErrors.join(' | ')}`);
    assert.deepEqual(consoleErrors, [], `Browser console errors: ${consoleErrors.join(' | ')}`);
  } finally {
    await browser.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase V6-P4 Gate: PWA manifest, icons, Service Worker precache, & full Offline Mode (.OTF/.WOFF2/HarfBuzz WASM)', async () => {
  const distDir = path.resolve(process.cwd(), 'dist');
  assert.ok(fs.existsSync(path.join(distDir, 'sw.js')), 'Production dist/sw.js must exist before Offline PWA test');
  assert.ok(
    fs.existsSync(path.join(distDir, 'manifest.webmanifest')),
    'Production dist/manifest.webmanifest must exist',
  );

  const mimeTypes = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.wasm': 'application/wasm',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
  };

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    if (reqUrl.pathname.startsWith('/api/')) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ available: false, mode: 'unconfigured', code: 'OFFLINE_TEST' }));
      return;
    }
    let filePath = path.join(distDir, reqUrl.pathname === '/' ? 'index.html' : reqUrl.pathname);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(distDir, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const offlineBaseUrl = `http://127.0.0.1:${address.port}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'maharif-pwa-e2e-'));
  const browser = await chromium.launch({ headless: true });

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(offlineBaseUrl, { waitUntil: 'networkidle' });

    // 1. Validate Web App Manifest & Icons
    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
    assert.equal(manifestHref, '/manifest.webmanifest');
    const manifestRes = await page.request.get(`${offlineBaseUrl}/manifest.webmanifest`);
    assert.equal(manifestRes.status(), 200);
    const manifestJson = await manifestRes.json();
    assert.equal(manifestJson.short_name, 'MAHARIF');
    assert.equal(manifestJson.display, 'standalone');
    assert.ok(manifestJson.icons.some((i) => i.sizes === '192x192'));
    assert.ok(manifestJson.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
    assert.ok(manifestJson.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
    assert.ok(Array.isArray(manifestJson.file_handlers) && manifestJson.file_handlers.length > 0);

    for (const iconPath of [
      '/pwa-192x192.png',
      '/pwa-512x512.png',
      '/pwa-maskable-512x512.png',
      '/apple-touch-icon.png',
      '/icon.svg',
    ]) {
      const iconRes = await page.request.get(`${offlineBaseUrl}${iconPath}`);
      assert.equal(iconRes.status(), 200, `PWA icon ${iconPath} must return 200 OK`);
    }

    // 2. Verify beforeinstallprompt surfaces in-app Install button
    await page.evaluate(() => {
      const evt = new Event('beforeinstallprompt', { cancelable: true });
      Object.assign(evt, {
        prompt: async () => {},
        userChoice: Promise.resolve({ outcome: 'dismissed', platform: 'web' }),
      });
      window.dispatchEvent(evt);
    });
    await page.getByTestId('pwa-install-btn').waitFor({ state: 'visible', timeout: 5000 });

    // 3. Wait for Service Worker registration & reload once so SW controls page
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload({ waitUntil: 'networkidle' });
    const hasController = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
    assert.equal(hasController, true, 'Service Worker must control the app after activation');

    // 4. Create & outline a glyph online so IndexedDB has a saved project
    await page.getByRole('button', { name: 'New Project' }).click();
    await page.getByPlaceholder('e.g. Qalam Display').fill('Offline Qalam');
    await page.getByRole('button', { name: 'Create Project' }).click();
    await page.getByTestId('inventory-batch-import-btn').waitFor({ state: 'visible', timeout: 10000 });

    const svgPath = path.join(tmpDir, 'alef.svg');
    fs.writeFileSync(
      svgPath,
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 100 100 L 180 100 L 180 720 L 100 720 Z"/></svg>',
      'utf8',
    );
    await page.getByTestId('inventory-batch-import-btn').click();
    await page.getByTestId('batch-import-file-input').setInputFiles([svgPath]);
    const acceptBatch = page.getByTestId('batch-import-accept');
    await acceptBatch.waitFor({ state: 'visible', timeout: 10000 });
    await acceptBatch.click();
    await acceptBatch.waitFor({ state: 'hidden', timeout: 10000 });
    await page.waitForTimeout(400);

    // 5. Switch browser completely OFFLINE and reload page!
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.getByTestId('pwa-offline-indicator').waitFor({ state: 'visible', timeout: 5000 });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('pwa-offline-indicator').waitFor({ state: 'visible', timeout: 10000 });

    // Confirm /api/* stays NetworkOnly even offline (never serves cached index.html!)
    const offlineApiFailed = await page.evaluate(async () => {
      try {
        const res = await fetch('/api/v1/status');
        return !res.ok;
      } catch {
        return true;
      }
    });
    assert.equal(offlineApiFailed, true, '/api/* must fail honestly offline (NetworkOnly)');

    // 6. Open saved project offline, draw another glyph, run HarfBuzz WASM, & export .OTF + .WOFF2!
    await page.getByRole('button', { name: 'Open Offline Qalam Regular' }).first().click();
    await page.getByTestId('inventory-batch-import-btn').waitFor({ state: 'visible', timeout: 10000 });

    await page.getByTestId('nav-preview').click();
    await page.getByLabel('Arabic test string input').fill('ا');
    await page.getByTestId('text-preview-load-otf-btn').click();
    await page.getByTestId('preview-harfbuzz-run').waitFor({ state: 'visible', timeout: 15000 });
    const hbOfflineBadge = await page.getByTestId('preview-shaper-engine-indicator').textContent();
    assert.ok(
      hbOfflineBadge?.includes('HarfBuzz WASM'),
      `Expected HarfBuzz WASM offline, got: ${hbOfflineBadge}`,
    );

    // Export .OTF and .WOFF2 offline
    await page.getByTestId('header-export-font-btn').click();
    await page.getByTestId('export-font-modal').waitFor({ state: 'visible', timeout: 5000 });

    const otfDlPromise = page.waitForEvent('download');
    await page.getByTestId('export-modal-download-otf').click();
    const otfDl = await otfDlPromise;
    const otfSaved = path.join(tmpDir, otfDl.suggestedFilename());
    await otfDl.saveAs(otfSaved);
    assert.equal(fs.readFileSync(otfSaved).subarray(0, 4).toString('ascii'), 'OTTO');

    const woff2DlPromise = page.waitForEvent('download');
    await page.getByTestId('export-modal-download-woff2').click();
    const woff2Dl = await woff2DlPromise;
    const woff2Saved = path.join(tmpDir, woff2Dl.suggestedFilename());
    await woff2Dl.saveAs(woff2Saved);
    assert.equal(fs.readFileSync(woff2Saved).subarray(0, 4).toString('ascii'), 'wOF2');

    // Close modal & restore online connectivity
    await page.keyboard.press('Escape');
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.getByTestId('pwa-offline-indicator').waitFor({ state: 'hidden', timeout: 5000 });

    assert.deepEqual(pageErrors, [], `Uncaught offline PWA page errors: ${pageErrors.join(' | ')}`);
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
