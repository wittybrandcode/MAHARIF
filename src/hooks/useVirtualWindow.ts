import { useEffect, useMemo, useState, type RefObject } from 'react';
import {
  computeResponsiveGridColumns,
  computeVirtualWindow,
  type VirtualGridColumnCount,
  type VirtualWindowRange,
} from '../domain/virtualWindow';

interface UseVirtualWindowOptions {
  scrollContainerRef: RefObject<HTMLElement | null>;
  itemCount: number;
  rowHeight: number;
  /**
   * When `'responsive-grid'`, column count is derived from the measured
   * container width via `computeResponsiveGridColumns`. Otherwise uses the
   * provided fixed column count (default `1`).
   */
  columnMode?: 'fixed' | 'responsive-grid';
  fixedColumns?: number;
  overscanRows?: number;
  minVirtualizeCount?: number;
  /**
   * Optional key that resets scroll position back to top when filters or
   * view modes change.
   */
  resetKey?: string | number;
}

export interface UseVirtualWindowResult {
  range: VirtualWindowRange;
  columnCount: VirtualGridColumnCount | number;
  containerWidth: number;
  viewportHeight: number;
}

export function useVirtualWindow({
  scrollContainerRef,
  itemCount,
  rowHeight,
  columnMode = 'fixed',
  fixedColumns = 1,
  overscanRows = 3,
  minVirtualizeCount = 60,
  resetKey,
}: UseVirtualWindowOptions): UseVirtualWindowResult {
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    let rafId: number | null = null;

    const measure = () => {
      const nextWidth = el.clientWidth;
      const nextHeight = el.clientHeight;
      setViewportSize((prev) =>
        prev.width === nextWidth && prev.height === nextHeight
          ? prev
          : { width: nextWidth, height: nextHeight },
      );
      setScrollTop(el.scrollTop);
    };

    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        setScrollTop(el.scrollTop);
      });
    };

    measure();
    el.addEventListener('scroll', handleScroll, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        measure();
      });
      ro.observe(el);
    } else {
      window.addEventListener('resize', measure);
    }

    return () => {
      el.removeEventListener('scroll', handleScroll);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      if (ro) {
        ro.disconnect();
      } else {
        window.removeEventListener('resize', measure);
      }
    };
  }, [scrollContainerRef]);

  useEffect(() => {
    if (resetKey === undefined) return;
    const el = scrollContainerRef.current;
    if (el && el.scrollTop !== 0) {
      el.scrollTop = 0;
      setScrollTop(0);
    }
  }, [resetKey, scrollContainerRef]);

  const columnCount =
    columnMode === 'responsive-grid'
      ? computeResponsiveGridColumns(viewportSize.width)
      : fixedColumns;

  const range = useMemo(
    () =>
      computeVirtualWindow({
        itemCount,
        columnCount,
        rowHeight,
        scrollTop,
        viewportHeight: viewportSize.height,
        overscanRows,
        minVirtualizeCount,
      }),
    [
      columnCount,
      itemCount,
      minVirtualizeCount,
      overscanRows,
      rowHeight,
      scrollTop,
      viewportSize.height,
    ],
  );

  return {
    range,
    columnCount,
    containerWidth: viewportSize.width,
    viewportHeight: viewportSize.height,
  };
}
