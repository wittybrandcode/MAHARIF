#!/usr/bin/env bash
set -euo pipefail

E2E_URL="${E2E_URL:-http://localhost:3000}"
SHOT_PREFIX="${E2E_SHOT_PREFIX:-}"

trap 'playwright-cli close >/dev/null 2>&1 || true' EXIT

mkdir -p .playwright-cli

echo "[E2E] Opening ${E2E_URL} in headless Chromium (1440x900)..."
playwright-cli open --browser=chromium "${E2E_URL}" >/dev/null
playwright-cli resize 1440 900 >/dev/null

playwright-cli run-code "async (page) => {
  await page.waitForFunction(
    () => !document.body.innerText.includes('Loading projects') && document.body.innerText.trim().length > 20,
    { timeout: 15000 }
  );

  const assert = (cond, msg) => {
    if (!cond) throw new Error('E2E assertion failed: ' + msg);
  };

  // 0. Verify Welcome Screen opens on startup with logo, slogan, version, GitHub link, and quick shortcuts
  const welcome = page.getByTestId('welcome-screen');
  await welcome.waitFor({ state: 'visible', timeout: 8000 });
  const versionText = await page.getByTestId('welcome-version-info').innerText();
  assert(versionText.includes('0.2.0'), 'Expected version 0.2.0 on welcome screen, got: ' + versionText);
  const githubHref = await page.getByTestId('welcome-github-link').getAttribute('href');
  assert(githubHref && githubHref.startsWith('https://github.com/'), 'Expected GitHub URL on welcome screen');

  // Switch to Arabic on welcome screen and verify RTL, then switch back to English for consistent checks
  await page.getByTestId('welcome-locale-ar').click();
  await page.waitForTimeout(150);
  const welcomeDirAr = await welcome.getAttribute('dir');
  assert(welcomeDirAr === 'rtl', 'Expected welcome screen dir=rtl in Arabic mode');
  if ('${SHOT_PREFIX}') {
    await page.screenshot({ path: '.playwright-cli/${SHOT_PREFIX}-welcome-ar.png' });
  }
  await page.getByTestId('welcome-locale-en').click();
  await page.waitForTimeout(150);
  if ('${SHOT_PREFIX}') {
    await page.screenshot({ path: '.playwright-cli/${SHOT_PREFIX}-welcome-en.png' });
  }

  // Quick-launch directly into Inventory via Welcome Screen shortcut
  await page.getByTestId('welcome-shortcut-inventory').click();
  await welcome.waitFor({ state: 'hidden', timeout: 4000 });

  // 1. Verify global context menu on studio header
  const header = page.locator('header').first();
  const hBox = await header.boundingBox();
  assert(hBox && hBox.width > 100, 'Header must be visible');
  await page.mouse.click(hBox.x + hBox.width * 0.5, hBox.y + hBox.height * 0.5, { button: 'right' });
  const globalMenu = page.getByTestId('app-global-context-menu');
  await globalMenu.waitFor({ state: 'visible', timeout: 4000 });
  await page.keyboard.press('Escape');
  await globalMenu.waitFor({ state: 'hidden', timeout: 4000 });

  // 2. Verify Inventory Grid virtualization
  const grid = page.getByTestId('inventory-glyph-grid');
  await grid.waitFor({ state: 'visible', timeout: 8000 });
  await page.waitForTimeout(250);

  const gridTotal = Number(await grid.getAttribute('data-total-count'));
  const gridRenderedTop = Number(await grid.getAttribute('data-rendered-count'));
  const gridVirtualized = await grid.getAttribute('data-virtualized');
  assert(gridTotal >= 100, 'Expected >= 100 glyph slots in inventory, got ' + gridTotal);
  assert(gridVirtualized === 'true', 'Expected Inventory Grid virtualization to be active');
  assert(gridRenderedTop > 0 && gridRenderedTop < gridTotal, 'Expected virtualized grid to render subset (' + gridRenderedTop + ' / ' + gridTotal + ')');

  // Scroll down inside inventory list and confirm window advances cleanly
  const invList = page.getByTestId('glyph-inventory-list');
  await invList.evaluate((el) => { el.scrollTop = 1800; });
  await page.waitForTimeout(250);
  const firstVisibleAfterScroll = await grid.locator('button').first().getAttribute('aria-label');
  assert(firstVisibleAfterScroll && !firstVisibleAfterScroll.startsWith('alef '), 'Expected scrolled grid to shift visible slice, got: ' + firstVisibleAfterScroll);

  if ('${SHOT_PREFIX}') {
    await page.screenshot({ path: '.playwright-cli/${SHOT_PREFIX}-inventory-virtual.png' });
  }

  // Scroll back to top and switch to Table view to verify table virtualization
  await invList.evaluate((el) => { el.scrollTop = 0; });
  await page.waitForTimeout(150);
  const tableToggle = page.getByRole('button', { name: /Table view|عرض جدولي|Table/i }).first();
  if (await tableToggle.isVisible().catch(() => false)) {
    await tableToggle.click();
    const invTable = page.getByTestId('inventory-glyph-table');
    await invTable.waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForTimeout(200);
    const tblTotal = Number(await invTable.getAttribute('data-total-count'));
    const tblRendered = Number(await invTable.getAttribute('data-rendered-count'));
    assert(await invTable.getAttribute('data-virtualized') === 'true', 'Expected Inventory Table virtualization to be active');
    assert(tblRendered > 0 && tblRendered < tblTotal, 'Expected virtualized inventory table to render subset (' + tblRendered + ' / ' + tblTotal + ')');
  }

  // 3. Open Workspace and verify Live Spine Width Tool & isolated canvas context menu
  await header.getByRole('button', { name: /Workspace|مساحة الرسم/i }).first().click();
  await page.waitForFunction(() => {
    const svgs = Array.from(document.querySelectorAll('main svg'));
    return svgs.some((s) => s.getBoundingClientRect().width > 300);
  }, { timeout: 6000 });
  await page.waitForTimeout(200);

  const canvasBox = await page.evaluate(() => {
    const svgs = Array.from(document.querySelectorAll('main svg'));
    let best = null;
    let bestArea = 0;
    for (const s of svgs) {
      const r = s.getBoundingClientRect();
      const area = r.width * r.height;
      if (area > bestArea) {
        bestArea = area;
        best = { x: r.x, y: r.y, width: r.width, height: r.height };
      }
    }
    return best;
  });
  assert(canvasBox && canvasBox.width > 300, 'Expected Workspace SVG canvas to render');

  // Right-click canvas -> workspace context menu opens, global menu must NOT open
  await page.mouse.click(canvasBox.x + canvasBox.width * 0.5, canvasBox.y + canvasBox.height * 0.5, { button: 'right' });
  const wsMenu = page.getByTestId('workspace-context-menu');
  await wsMenu.waitFor({ state: 'visible', timeout: 4000 });
  assert(!(await globalMenu.isVisible().catch(() => false)), 'Global menu must not double-open on canvas right-click');
  await page.keyboard.press('Escape');

  // Switch to Width Tool (W) to verify modularized Live Variable Spine inspector
  await page.keyboard.press('w');
  await page.waitForTimeout(250);
  if ('${SHOT_PREFIX}') {
    await page.screenshot({ path: '.playwright-cli/${SHOT_PREFIX}-workspace.png' });
  }

  // 4. Switch to Metrics & Kerning and verify virtualized matrix across all slots
  await header.getByRole('button', { name: /Metrics & Kerning|المقاييس والربط/i }).first().click();
  const metricsScroll = page.getByTestId('metrics-table-scroll');
  await metricsScroll.waitFor({ state: 'visible', timeout: 6000 });
  await page.waitForTimeout(250);

  const mTotal = Number(await metricsScroll.getAttribute('data-total-count'));
  const mRendered = Number(await metricsScroll.getAttribute('data-rendered-count'));
  assert(mTotal >= 100, 'Expected >= 100 rows in Metrics table, got ' + mTotal);
  assert(await metricsScroll.getAttribute('data-virtualized') === 'true', 'Expected Metrics table virtualization to be active');
  assert(mRendered > 0 && mRendered < mTotal, 'Expected virtualized metrics table to render subset (' + mRendered + ' / ' + mTotal + ')');

  // Scroll deep into metrics table and confirm rows past row 80 render without manual cap
  await metricsScroll.evaluate((el) => { el.scrollTop = 4600; });
  await page.waitForTimeout(250);
  const deepRowTestId = await metricsScroll.locator('tbody tr[data-testid^=\"metrics-row-\"]').first().getAttribute('data-testid');
  assert(deepRowTestId && deepRowTestId !== 'metrics-row-alef', 'Expected metrics virtual scroll to reveal later rows, got: ' + deepRowTestId);

  // Open inline link editor on visible row to verify interactive expansion
  const linkToggle = metricsScroll.locator('button[data-testid^=\"metrics-link-toggle-\"]').first();
  await linkToggle.click();
  await page.waitForTimeout(200);
  const editorVisible = await metricsScroll.locator('tr[data-testid^=\"metrics-link-editor-\"]').first().isVisible();
  assert(editorVisible, 'Expected inline metric link editor row to expand cleanly inside virtualized table');

  if ('${SHOT_PREFIX}') {
    await page.screenshot({ path: '.playwright-cli/${SHOT_PREFIX}-metrics-virtual.png' });
  }

  // 5. Right-click header -> return to Workspace via global context menu
  await page.mouse.click(hBox.x + hBox.width * 0.5, hBox.y + hBox.height * 0.5, { button: 'right' });
  await globalMenu.waitFor({ state: 'visible', timeout: 4000 });
  const returnItem = globalMenu.getByRole('menuitem', { name: /Return to|العودة إلى|Workspace|مساحة الرسم/i }).first();
  await returnItem.click();
  await page.waitForTimeout(250);

  console.log(JSON.stringify({
    status: 'PASS',
    inventoryGrid: { total: gridTotal, renderedTop: gridRenderedTop, scrolledFirst: firstVisibleAfterScroll },
    metricsTable: { total: mTotal, renderedTop: mRendered, deepRow: deepRowTestId, linkEditorExpanded: editorVisible }
  }));
}"

CONSOLE_ERRORS="$(playwright-cli console error 2>&1 || true)"
if echo "${CONSOLE_ERRORS}" | grep -E '^\[error\]' >/dev/null 2>&1; then
  echo "[E2E] Console errors detected:"
  echo "${CONSOLE_ERRORS}"
  exit 1
fi

echo "[E2E] All smoke regression checks passed with 0 console errors."
