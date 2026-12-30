import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  computeClampedPopoverPosition,
  computeClampedTooltipPosition,
} from './floatingViewportClamp';
import { computeContextMenuPosition } from './workspace/workspaceTransforms';

const WINDOWS_VIEWPORTS = [
  { name: '1280x720 (1080p@150%)', width: 1280, height: 720 },
  { name: '1366x768 (Laptop)', width: 1366, height: 768 },
  { name: '1440x900 (WXGA+)', width: 1440, height: 900 },
  { name: '1536x864 (1080p@125%)', width: 1536, height: 864 },
  { name: '1920x1080 (FHD@100%)', width: 1920, height: 1080 },
] as const;

test('computeClampedTooltipPosition prevents left/right clipping on edge header buttons in LTR & RTL across all Windows resolutions', () => {
  const tooltipSize = { width: 224, height: 30 };

  for (const vp of WINDOWS_VIEWPORTS) {
    // LTR brand button near left edge (x = 12..100)
    const ltrLeftEdge = computeClampedTooltipPosition({
      triggerRect: { left: 12, right: 100, top: 8, bottom: 40 },
      tooltipSize,
      preferredSide: 'bottom',
      viewport: vp,
    });
    assert.ok(
      ltrLeftEdge.left >= 8,
      `${vp.name} LTR left-edge tooltip must stay >= 8px (got ${ltrLeftEdge.left})`,
    );
    assert.ok(
      ltrLeftEdge.left + tooltipSize.width <= vp.width - 8,
      `${vp.name} LTR left-edge tooltip right must stay within viewport`,
    );

    // RTL brand button near right edge (x = vw-100..vw-12)
    const rtlRightEdge = computeClampedTooltipPosition({
      triggerRect: { left: vp.width - 100, right: vp.width - 12, top: 8, bottom: 40 },
      tooltipSize,
      preferredSide: 'bottom',
      viewport: vp,
    });
    assert.ok(
      rtlRightEdge.left + tooltipSize.width <= vp.width - 8,
      `${vp.name} RTL right-edge tooltip must stay <= ${vp.width - 8} (got ${rtlRightEdge.left + tooltipSize.width})`,
    );
    assert.ok(rtlRightEdge.left >= 8);
  }
});

test('computeClampedTooltipPosition auto-flips opposite side when near top, bottom, left, or right edges', () => {
  const vp = { width: 1280, height: 720 };
  const tip = { width: 160, height: 30 };

  // Bottom bar button requesting bottom -> flips to top
  const flippedToTop = computeClampedTooltipPosition({
    triggerRect: { left: 600, right: 640, top: 694, bottom: 716 },
    tooltipSize: tip,
    preferredSide: 'bottom',
    viewport: vp,
  });
  assert.equal(flippedToTop.resolvedSide, 'top');
  assert.ok(flippedToTop.top + tip.height <= 694);

  // Top header button requesting top -> flips to bottom
  const flippedToBottom = computeClampedTooltipPosition({
    triggerRect: { left: 600, right: 640, top: 4, bottom: 32 },
    tooltipSize: tip,
    preferredSide: 'top',
    viewport: vp,
  });
  assert.equal(flippedToBottom.resolvedSide, 'bottom');
  assert.ok(flippedToBottom.top >= 32);

  // Right-edge dock button requesting right -> flips to left
  const flippedToLeft = computeClampedTooltipPosition({
    triggerRect: { left: 1244, right: 1276, top: 300, bottom: 330 },
    tooltipSize: tip,
    preferredSide: 'right',
    viewport: vp,
  });
  assert.equal(flippedToLeft.resolvedSide, 'left');
  assert.ok(flippedToLeft.left + tip.width <= 1244);

  // Left-edge dock button requesting left -> flips to right
  const flippedToRight = computeClampedTooltipPosition({
    triggerRect: { left: 4, right: 36, top: 300, bottom: 330 },
    tooltipSize: tip,
    preferredSide: 'left',
    viewport: vp,
  });
  assert.equal(flippedToRight.resolvedSide, 'right');
  assert.ok(flippedToRight.left >= 36);
});

test('computeClampedPopoverPosition mirrors logical end alignment in RTL and flips upward on bottom rows', () => {
  const vp = { width: 1280, height: 720 };
  const menuSize = { width: 196, height: 220 };

  // LTR row near top-right -> right-aligned below trigger
  const ltrTop = computeClampedPopoverPosition({
    triggerRect: { left: 1000, right: 1026, top: 140, bottom: 166 },
    menuSize,
    viewport: vp,
    align: 'end',
    isRtl: false,
  });
  assert.equal(ltrTop.placement, 'bottom');
  assert.equal(ltrTop.left, 1026 - 196);
  assert.equal(ltrTop.top, 170);

  // RTL row near top-left -> left-aligned below trigger
  const rtlTop = computeClampedPopoverPosition({
    triggerRect: { left: 254, right: 280, top: 140, bottom: 166 },
    menuSize,
    viewport: vp,
    align: 'end',
    isRtl: true,
  });
  assert.equal(rtlTop.placement, 'bottom');
  assert.equal(rtlTop.left, 254);

  // Bottom row at 1280x720 -> flips upward so menu never clips below 720px
  const bottomRow = computeClampedPopoverPosition({
    triggerRect: { left: 254, right: 280, top: 650, bottom: 676 },
    menuSize,
    viewport: vp,
    align: 'end',
    isRtl: true,
  });
  assert.equal(bottomRow.placement, 'top');
  assert.ok(bottomRow.top >= 8);
  assert.ok(bottomRow.top + menuSize.height <= 650);
});

test('computeContextMenuPosition supports RTL leftward opening and edge-safe submenu flipping', () => {
  // RTL center right-click opens leftward from cursor and opens submenus leftward
  const rtlCenter = computeContextMenuPosition({
    clientX: 700,
    clientY: 300,
    menuWidth: 240,
    menuHeight: 260,
    viewportWidth: 1280,
    viewportHeight: 720,
    submenuWidth: 230,
    isRtl: true,
  });
  assert.equal(rtlCenter.left, 700 - 240);
  assert.equal(rtlCenter.openSubmenuLeft, true);

  // RTL right-click near left edge clamps menu >= 8px and flips submenu rightward so it never clips left
  const rtlLeftEdge = computeContextMenuPosition({
    clientX: 40,
    clientY: 300,
    menuWidth: 240,
    menuHeight: 260,
    viewportWidth: 1280,
    viewportHeight: 720,
    submenuWidth: 230,
    isRtl: true,
  });
  assert.ok(rtlLeftEdge.left >= 8);
  assert.equal(rtlLeftEdge.openSubmenuLeft, false);
});

test('static RTL guardrail: every numeric and range <input> in src/components enforces dir="ltr"', () => {
  const componentsRoot = path.resolve(process.cwd(), 'src/components');
  const violations: string[] = [];

  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.name.endsWith('.tsx')) {
        const src = fs.readFileSync(fullPath, 'utf8');
        const matches = src.matchAll(/<input\b[\s\S]*?\/>/g);
        for (const m of matches) {
          const tag = m[0];
          const isNumericOrRange =
            /type=["'](number|range)["']/.test(tag) ||
            /inputMode=["'](numeric|decimal)["']/.test(tag);
          if (isNumericOrRange && !/dir=["']ltr["']/.test(tag)) {
            const line = src.slice(0, m.index).split('\n').length;
            violations.push(`${path.relative(process.cwd(), fullPath)}:${line}`);
          }
        }
      }
    }
  }

  walk(componentsRoot);
  assert.deepEqual(
    violations,
    [],
    `Found numeric/range inputs missing dir="ltr": ${violations.join(', ')}`,
  );
});
