export type VirtualGridColumnCount = 2 | 3 | 4 | 5 | 6;

export interface VirtualWindowInput {
  itemCount: number;
  columnCount?: number;
  rowHeight: number;
  scrollTop: number;
  viewportHeight: number;
  overscanRows?: number;
  /**
   * Minimum item count before windowing kicks in. Below this threshold,
   * all items render directly without spacer padding.
   */
  minVirtualizeCount?: number;
  /**
   * Fallback viewport height in pixels used before ResizeObserver measures
   * the scroll container on the first paint.
   */
  fallbackViewportHeight?: number;
}

export interface VirtualWindowRange {
  virtualized: boolean;
  startIndex: number;
  endIndex: number;
  startRow: number;
  endRow: number;
  totalRows: number;
  totalHeight: number;
  paddingTop: number;
  paddingBottom: number;
}

export const VIRTUAL_GRID_COLUMN_CLASS: Record<VirtualGridColumnCount, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
  6: 'grid-cols-6',
};

/**
 * Computes responsive grid column count from the actual measured scroll
 * container width (so resizing the docked split-pane inspector keeps the
 * virtualized grid columns and row height math in exact sync).
 */
export function computeResponsiveGridColumns(containerWidth: number): VirtualGridColumnCount {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    return 4;
  }
  if (containerWidth < 500) return 2;
  if (containerWidth < 700) return 3;
  if (containerWidth < 920) return 4;
  if (containerWidth < 1180) return 5;
  return 6;
}

/**
 * Computes the visible item slice and top/bottom spacer heights for a
 * fixed-row-height list or multi-column grid.
 */
export function computeVirtualWindow({
  itemCount,
  columnCount = 1,
  rowHeight,
  scrollTop,
  viewportHeight,
  overscanRows = 3,
  minVirtualizeCount = 60,
  fallbackViewportHeight = 720,
}: VirtualWindowInput): VirtualWindowRange {
  const safeCount = Math.max(0, Math.floor(itemCount));
  const safeCols = Math.max(1, Math.floor(columnCount));
  const safeRowHeight = Math.max(1, rowHeight);
  const totalRows = Math.ceil(safeCount / safeCols);
  const totalHeight = totalRows * safeRowHeight;

  if (safeCount === 0) {
    return {
      virtualized: false,
      startIndex: 0,
      endIndex: 0,
      startRow: 0,
      endRow: 0,
      totalRows: 0,
      totalHeight: 0,
      paddingTop: 0,
      paddingBottom: 0,
    };
  }

  if (safeCount < minVirtualizeCount) {
    return {
      virtualized: false,
      startIndex: 0,
      endIndex: safeCount,
      startRow: 0,
      endRow: totalRows,
      totalRows,
      totalHeight,
      paddingTop: 0,
      paddingBottom: 0,
    };
  }

  const effectiveViewport =
    Number.isFinite(viewportHeight) && viewportHeight > 0
      ? viewportHeight
      : Math.max(safeRowHeight, fallbackViewportHeight);
  const clampedScrollTop = Math.max(
    0,
    Math.min(
      Number.isFinite(scrollTop) ? scrollTop : 0,
      Math.max(0, totalHeight - effectiveViewport),
    ),
  );
  const safeOverscan = Math.max(0, Math.floor(overscanRows));

  const firstVisibleRow = Math.floor(clampedScrollTop / safeRowHeight);
  const visibleRowSpan = Math.ceil(effectiveViewport / safeRowHeight);
  const startRow = Math.max(0, firstVisibleRow - safeOverscan);
  const endRow = Math.min(totalRows, firstVisibleRow + visibleRowSpan + safeOverscan + 1);

  const startIndex = Math.min(safeCount, startRow * safeCols);
  const endIndex = Math.min(safeCount, endRow * safeCols);
  const paddingTop = startRow * safeRowHeight;
  const paddingBottom = Math.max(0, (totalRows - endRow) * safeRowHeight);

  return {
    virtualized: true,
    startIndex,
    endIndex,
    startRow,
    endRow,
    totalRows,
    totalHeight,
    paddingTop,
    paddingBottom,
  };
}
