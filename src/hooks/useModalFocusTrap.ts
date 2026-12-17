import { useEffect, type RefObject } from 'react';
import { getFocusableElements, resolveFocusTrapWrapTarget } from '../domain/focusTrap';

/**
 * Traps keyboard Tab / Shift+Tab navigation inside an open modal dialog or drawer,
 * moves initial focus into the dialog, and restores focus to the triggering element on close.
 */
export function useModalFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  open: boolean,
  initialFocusRef?: RefObject<HTMLElement | null>
): void {
  useEffect(() => {
    if (!open) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const rafId = window.requestAnimationFrame(() => {
      const container = containerRef.current;
      if (!container) return;

      // Respect any element inside the dialog that already received autoFocus
      if (
        document.activeElement instanceof HTMLElement &&
        container.contains(document.activeElement)
      ) {
        return;
      }

      const preferred = initialFocusRef?.current;
      if (preferred && container.contains(preferred)) {
        preferred.focus();
        return;
      }

      const focusables = getFocusableElements(container);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        if (!container.hasAttribute('tabindex')) {
          container.setAttribute('tabindex', '-1');
        }
        container.focus();
      }
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const container = containerRef.current;
      if (!container) return;

      // If multiple stacked dialogs exist, only trap for the topmost one
      const openDialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (openDialogs.length > 1) {
        const topDialog = openDialogs[openDialogs.length - 1];
        if (topDialog !== container && !topDialog.contains(container)) {
          return;
        }
      }

      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        e.preventDefault();
        container.focus();
        return;
      }

      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const activeIndex = active ? focusables.indexOf(active) : -1;
      const wrapTarget = resolveFocusTrapWrapTarget(activeIndex, focusables.length, e.shiftKey);

      if (wrapTarget !== null) {
        e.preventDefault();
        focusables[wrapTarget].focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown, true);
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [containerRef, open, initialFocusRef]);
}
