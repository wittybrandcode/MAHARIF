/**
 * Pure focus-trap utilities for modal dialogs and drawers (WCAG 2.1 / APG).
 */

export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/**
 * Resolves whether a Tab / Shift+Tab keypress inside a modal dialog should wrap
 * focus to the first or last focusable element.
 *
 * Returns:
 * - Target index (`0` or `count - 1`) when focus is at a boundary or outside the dialog.
 * - `null` when native browser Tab traversal should proceed uninterrupted or when empty.
 */
export function resolveFocusTrapWrapTarget(
  activeIndex: number,
  count: number,
  shiftKey: boolean
): number | null {
  if (count <= 0) return null;

  if (shiftKey) {
    if (activeIndex <= 0) {
      return count - 1;
    }
    return null;
  }

  if (activeIndex < 0 || activeIndex >= count - 1) {
    return 0;
  }

  return null;
}

/**
 * Returns visible, tabbable elements inside a dialog container in DOM order.
 */
export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return candidates.filter((el) => {
    if (el.hasAttribute('disabled') || el.getAttribute('aria-hidden') === 'true') {
      return false;
    }
    if (el.tabIndex < 0) return false;
    // offsetParent === null catches display:none; fixed-position elements may also have null offsetParent,
    // so check computed visibility via getClientRects() as a fallback.
    if (el.offsetParent === null && el.getClientRects().length === 0) {
      return false;
    }
    return true;
  });
}
