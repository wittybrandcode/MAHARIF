import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeResponsiveGridColumns,
  computeVirtualWindow,
  VIRTUAL_GRID_COLUMN_CLASS,
} from './virtualWindow';

test('computeResponsiveGridColumns maps container widths to 2..6 columns cleanly', () => {
  assert.equal(computeResponsiveGridColumns(0), 4);
  assert.equal(computeResponsiveGridColumns(360), 2);
  assert.equal(computeResponsiveGridColumns(560), 3);
  assert.equal(computeResponsiveGridColumns(820), 4);
  assert.equal(computeResponsiveGridColumns(1050), 5);
  assert.equal(computeResponsiveGridColumns(1300), 6);
  assert.equal(VIRTUAL_GRID_COLUMN_CLASS[computeResponsiveGridColumns(1300)], 'grid-cols-6');
});

test('computeVirtualWindow handles empty and below-threshold lists without virtualization overhead', () => {
  const empty = computeVirtualWindow({
    itemCount: 0,
    rowHeight: 50,
    scrollTop: 0,
    viewportHeight: 600,
  });
  assert.equal(empty.virtualized, false);
  assert.equal(empty.startIndex, 0);
  assert.equal(empty.endIndex, 0);
  assert.equal(empty.totalHeight, 0);

  const small = computeVirtualWindow({
    itemCount: 25,
    columnCount: 5,
    rowHeight: 168,
    scrollTop: 0,
    viewportHeight: 600,
    minVirtualizeCount: 60,
  });
  assert.equal(small.virtualized, false);
  assert.equal(small.startIndex, 0);
  assert.equal(small.endIndex, 25);
  assert.equal(small.paddingTop, 0);
  assert.equal(small.paddingBottom, 0);
});

test('computeVirtualWindow windows a 2,000-row table at top, middle, and bottom while preserving exact total height', () => {
  const rowHeight = 48;
  const viewportHeight = 540;
  const itemCount = 2000;

  const top = computeVirtualWindow({
    itemCount,
    rowHeight,
    scrollTop: 0,
    viewportHeight,
    overscanRows: 4,
  });
  assert.equal(top.virtualized, true);
  assert.equal(top.startIndex, 0);
  assert.ok(top.endIndex > 10 && top.endIndex < 30);
  assert.equal(top.paddingTop, 0);
  assert.equal(
    top.paddingTop + (top.endRow - top.startRow) * rowHeight + top.paddingBottom,
    top.totalHeight,
  );

  const mid = computeVirtualWindow({
    itemCount,
    rowHeight,
    scrollTop: 48 * 1000,
    viewportHeight,
    overscanRows: 4,
  });
  assert.equal(mid.virtualized, true);
  assert.equal(mid.startRow, 996);
  assert.equal(mid.startIndex, 996);
  assert.ok(mid.endIndex > 1010 && mid.endIndex <= 1020);
  assert.equal(mid.paddingTop, 996 * rowHeight);
  assert.equal(
    mid.paddingTop + (mid.endRow - mid.startRow) * rowHeight + mid.paddingBottom,
    mid.totalHeight,
  );

  const bottom = computeVirtualWindow({
    itemCount,
    rowHeight,
    scrollTop: 999999, // intentionally beyond end to verify clamping
    viewportHeight,
    overscanRows: 4,
  });
  assert.equal(bottom.virtualized, true);
  assert.equal(bottom.endIndex, itemCount);
  assert.equal(bottom.paddingBottom, 0);
  assert.equal(
    bottom.paddingTop + (bottom.endRow - bottom.startRow) * rowHeight + bottom.paddingBottom,
    bottom.totalHeight,
  );
});

test('computeVirtualWindow windows a 1,200-glyph multi-column grid accurately', () => {
  const rowHeight = 168;
  const columnCount = 5;
  const itemCount = 1200;

  const win = computeVirtualWindow({
    itemCount,
    columnCount,
    rowHeight,
    scrollTop: rowHeight * 40,
    viewportHeight: 700,
    overscanRows: 2,
  });

  assert.equal(win.virtualized, true);
  assert.equal(win.totalRows, 240);
  assert.equal(win.startRow, 38);
  assert.equal(win.startIndex, 38 * 5);
  assert.equal(win.endRow, 48); // 40 + ceil(700/168=5) + 2 + 1 = 48
  assert.equal(win.endIndex, 48 * 5);
  assert.equal(win.paddingTop, 38 * rowHeight);
  assert.equal(win.paddingBottom, (240 - 48) * rowHeight);
});

test('computeVirtualWindow falls back safely when viewportHeight is 0 before layout measurement', () => {
  const initial = computeVirtualWindow({
    itemCount: 154,
    columnCount: 4,
    rowHeight: 168,
    scrollTop: -20,
    viewportHeight: 0,
    overscanRows: 2,
    fallbackViewportHeight: 720,
  });

  assert.equal(initial.virtualized, true);
  assert.equal(initial.startIndex, 0);
  assert.ok(initial.endIndex >= 20 && initial.endIndex < 154);
  assert.equal(initial.paddingTop, 0);
  assert.ok(initial.paddingBottom > 0);
});
