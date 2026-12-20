/**
 * Pure keyboard navigation and modal sizing helpers for Studio UI primitives.
 * Zero React/DOM imports so behavior is deterministic and unit-testable.
 */

export type StudioModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';

export const STUDIO_MODAL_SIZE_CLASSES: Record<StudioModalSize, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-5xl',
  full: 'max-w-[calc(100vw-2rem)] max-h-[calc(100vh-2rem)]',
};

export interface RovingNavOption {
  value: string;
  disabled?: boolean;
}

/**
 * Resolves the next enabled index for RTL/LTR-aware horizontal tab or segmented
 * control keyboard navigation (`ArrowLeft`, `ArrowRight`, `Home`, `End`).
 *
 * Returns `null` when the key is unrelated or no other enabled item exists.
 */
export function resolveRovingHorizontalIndex(
  options: readonly RovingNavOption[],
  currentIndex: number,
  key: string,
  isRtl: boolean,
): number | null {
  const count = options.length;
  if (count === 0) return null;

  const isEnabled = (idx: number) => idx >= 0 && idx < count && !options[idx].disabled;

  const findNext = (startIdx: number, step: 1 | -1): number | null => {
    for (let offset = 1; offset <= count; offset += 1) {
      const candidate = (startIdx + step * offset + count * 2) % count;
      if (isEnabled(candidate)) return candidate;
    }
    return null;
  };

  if (key === 'Home') {
    for (let i = 0; i < count; i += 1) {
      if (isEnabled(i)) return i;
    }
    return null;
  }

  if (key === 'End') {
    for (let i = count - 1; i >= 0; i -= 1) {
      if (isEnabled(i)) return i;
    }
    return null;
  }

  if (key !== 'ArrowRight' && key !== 'ArrowLeft') {
    return null;
  }

  // In LTR, ArrowRight advances forward (+1); in RTL, ArrowLeft advances forward (+1).
  const step: 1 | -1 =
    key === 'ArrowRight' ? (isRtl ? -1 : 1) : isRtl ? 1 : -1;

  const safeCurrent = currentIndex >= 0 && currentIndex < count ? currentIndex : step === 1 ? -1 : 0;
  return findNext(safeCurrent, step);
}
