/**
 * Pure viewport-clamping geometry helpers for floating UI surfaces
 * (tooltips, anchored dropdown popovers, and RTL/LTR context menus).
 *
 * Domain-pure: zero React or DOM imports so it can be unit-tested cleanly
 * across Windows desktop resolutions (1280×720, 1366×768, 1440×900, 1536×864).
 */

export type FloatingSide = 'top' | 'bottom' | 'left' | 'right';

export interface FloatingRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface FloatingSize {
  width: number;
  height: number;
}

export interface ClampedTooltipPosition {
  left: number;
  top: number;
  resolvedSide: FloatingSide;
}

export interface ClampedPopoverPosition {
  left: number;
  top: number;
  placement: 'bottom' | 'top';
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(max, value));
}

/**
 * Computes exact pixel (left, top) coordinates for a fixed-position tooltip so it:
 * 1. Automatically flips to the opposite side when the preferred side overflows the viewport.
 * 2. Clamps both axes strictly inside [padding, viewport - size - padding] so tooltips
 *    on edge buttons (brand logo, header menu, tool dock, status bar) never clip in LTR or RTL.
 */
export function computeClampedTooltipPosition(params: {
  triggerRect: FloatingRect;
  tooltipSize: FloatingSize;
  preferredSide: FloatingSide;
  viewport: FloatingSize;
  gap?: number;
  padding?: number;
}): ClampedTooltipPosition {
  const {
    triggerRect,
    tooltipSize,
    preferredSide,
    viewport,
    gap = 8,
    padding = 8,
  } = params;

  const triggerCenterX = (triggerRect.left + triggerRect.right) / 2;
  const triggerCenterY = (triggerRect.top + triggerRect.bottom) / 2;

  const fitsBottom =
    triggerRect.bottom + gap + tooltipSize.height <= viewport.height - padding;
  const fitsTop = triggerRect.top - gap - tooltipSize.height >= padding;
  const fitsRight =
    triggerRect.right + gap + tooltipSize.width <= viewport.width - padding;
  const fitsLeft = triggerRect.left - gap - tooltipSize.width >= padding;

  let resolvedSide: FloatingSide = preferredSide;
  if (preferredSide === 'bottom' && !fitsBottom && fitsTop) {
    resolvedSide = 'top';
  } else if (preferredSide === 'top' && !fitsTop && fitsBottom) {
    resolvedSide = 'bottom';
  } else if (preferredSide === 'right' && !fitsRight && fitsLeft) {
    resolvedSide = 'left';
  } else if (preferredSide === 'left' && !fitsLeft && fitsRight) {
    resolvedSide = 'right';
  }

  let rawLeft = triggerCenterX - tooltipSize.width / 2;
  let rawTop = triggerRect.top - gap - tooltipSize.height;

  switch (resolvedSide) {
    case 'top':
      rawLeft = triggerCenterX - tooltipSize.width / 2;
      rawTop = triggerRect.top - gap - tooltipSize.height;
      break;
    case 'bottom':
      rawLeft = triggerCenterX - tooltipSize.width / 2;
      rawTop = triggerRect.bottom + gap;
      break;
    case 'left':
      rawLeft = triggerRect.left - gap - tooltipSize.width;
      rawTop = triggerCenterY - tooltipSize.height / 2;
      break;
    case 'right':
      rawLeft = triggerRect.right + gap;
      rawTop = triggerCenterY - tooltipSize.height / 2;
      break;
  }

  const maxLeft = Math.max(padding, viewport.width - tooltipSize.width - padding);
  const maxTop = Math.max(padding, viewport.height - tooltipSize.height - padding);

  return {
    left: Math.round(clamp(rawLeft, padding, maxLeft)),
    top: Math.round(clamp(rawTop, padding, maxTop)),
    resolvedSide,
  };
}

/**
 * Computes exact pixel (left, top) coordinates for an anchored dropdown menu
 * rendered in a viewport portal (e.g. table row actions menu or header popover).
 *
 * Respects logical alignment (`start` / `end`) in both LTR and RTL, flips above
 * the trigger when near the bottom viewport edge, and clamps strictly inside
 * the viewport padding.
 */
export function computeClampedPopoverPosition(params: {
  triggerRect: FloatingRect;
  menuSize: FloatingSize;
  viewport: FloatingSize;
  align?: 'start' | 'end';
  isRtl?: boolean;
  gap?: number;
  padding?: number;
}): ClampedPopoverPosition {
  const {
    triggerRect,
    menuSize,
    viewport,
    align = 'end',
    isRtl = false,
    gap = 4,
    padding = 8,
  } = params;

  // Logical alignment:
  // LTR: start -> triggerRect.left, end -> triggerRect.right - menuWidth
  // RTL: start -> triggerRect.right - menuWidth, end -> triggerRect.left
  const alignRightEdge = (!isRtl && align === 'end') || (isRtl && align === 'start');
  const rawLeft = alignRightEdge
    ? triggerRect.right - menuSize.width
    : triggerRect.left;

  const belowTop = triggerRect.bottom + gap;
  const aboveTop = triggerRect.top - gap - menuSize.height;
  const fitsBelow = belowTop + menuSize.height <= viewport.height - padding;
  const fitsAbove = aboveTop >= padding;

  const placement: 'bottom' | 'top' = !fitsBelow && fitsAbove ? 'top' : 'bottom';
  const rawTop = placement === 'top' ? aboveTop : belowTop;

  const maxLeft = Math.max(padding, viewport.width - menuSize.width - padding);
  const maxTop = Math.max(padding, viewport.height - menuSize.height - padding);

  return {
    left: Math.round(clamp(rawLeft, padding, maxLeft)),
    top: Math.round(clamp(rawTop, padding, maxTop)),
    placement,
  };
}
