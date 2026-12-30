import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { createPortal } from 'react-dom';
import { computeClampedTooltipPosition } from '../domain/floatingViewportClamp';
import { getActiveUiLocale } from '../i18n/uiLocale';
import { useStudioPreferences } from '../state/StudioPreferencesContext';

export type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

interface StudioTooltipProps {
  label: string;
  shortcut?: string;
  side?: TooltipSide;
  delayMs?: number;
  disabled?: boolean;
  children: ReactElement<Record<string, unknown>>;
}

interface TooltipCoords {
  top: number;
  left: number;
}

export function StudioTooltip({
  label,
  shortcut,
  side = 'top',
  delayMs = 180,
  disabled = false,
  children,
}: StudioTooltipProps) {
  const { preferences } = useStudioPreferences();
  const effectiveDisabled = disabled || !preferences.general.showTooltips;
  const [open, setOpen] = useState(false);
  const [positioned, setPositioned] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords>({ top: -9999, left: -9999 });
  const triggerRef = useRef<HTMLElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    const tip = tooltipRef.current;
    if (!el || !tip) return;
    const rect = el.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();

    const clamped = computeClampedTooltipPosition({
      triggerRect: {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
      },
      tooltipSize: {
        width: tipRect.width || 120,
        height: tipRect.height || 28,
      },
      preferredSide: side,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
      },
      gap: 8,
      padding: 8,
    });

    setCoords({ top: clamped.top, left: clamped.left });
    setPositioned(true);
  }, [side]);

  const handleOpen = useCallback(
    (immediate = false) => {
      if (effectiveDisabled || !label) return;
      clearTimer();
      const show = () => {
        setPositioned(false);
        setOpen(true);
      };
      if (immediate || delayMs <= 0) {
        show();
      } else {
        timerRef.current = window.setTimeout(show, delayMs);
      }
    },
    [clearTimer, delayMs, effectiveDisabled, label],
  );

  const handleClose = useCallback(() => {
    clearTimer();
    setOpen(false);
    setPositioned(false);
  }, [clearTimer]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, label, shortcut, side, updatePosition]);

  useEffect(() => {
    if (effectiveDisabled) handleClose();
  }, [effectiveDisabled, handleClose]);

  useEffect(() => {
    if (!open) return;
    const dismiss = () => handleClose();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, handleClose]);

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  if (!isValidElement(children)) {
    return children;
  }

  const childProps = children.props as Record<string, unknown>;
  const origMouseEnter = childProps.onMouseEnter as ((e: unknown) => void) | undefined;
  const origMouseLeave = childProps.onMouseLeave as ((e: unknown) => void) | undefined;
  const origFocus = childProps.onFocus as ((e: unknown) => void) | undefined;
  const origBlur = childProps.onBlur as ((e: unknown) => void) | undefined;
  const origMouseDown = childProps.onMouseDown as ((e: unknown) => void) | undefined;
  const origClick = childProps.onClick as ((e: unknown) => void) | undefined;

  const cloned = cloneElement(children, {
    ref: (node: HTMLElement | null) => {
      triggerRef.current = node;
    },
    onMouseEnter: (e: unknown) => {
      handleOpen(false);
      origMouseEnter?.(e);
    },
    onMouseLeave: (e: unknown) => {
      handleClose();
      origMouseLeave?.(e);
    },
    onFocus: (e: unknown) => {
      const target = (e as { currentTarget?: HTMLElement } | null)?.currentTarget;
      let isKeyboardFocus = false;
      try {
        isKeyboardFocus = Boolean(target?.matches?.(':focus-visible'));
      } catch {
        isKeyboardFocus = false;
      }
      if (isKeyboardFocus) {
        handleOpen(true);
      }
      origFocus?.(e);
    },
    onBlur: (e: unknown) => {
      handleClose();
      origBlur?.(e);
    },
    onMouseDown: (e: unknown) => {
      handleClose();
      origMouseDown?.(e);
    },
    onClick: (e: unknown) => {
      handleClose();
      origClick?.(e);
    },
  });

  return (
    <>
      {cloned}
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tooltipRef}
            role="tooltip"
            dir={getActiveUiLocale() === 'ar' ? 'rtl' : 'ltr'}
            style={{
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              visibility: positioned ? 'visible' : 'hidden',
            }}
            className="fixed z-[120] pointer-events-none max-w-[calc(100vw-16px)] px-2.5 py-1.5 bg-surface-well/95 backdrop-blur-md border border-white/[0.12] text-ink-primary text-[11px] font-medium rounded-none shadow-[0_12px_32px_rgba(0,0,0,0.52)] whitespace-nowrap flex items-center gap-2"
          >
            <span className="truncate">{label}</span>
            {shortcut && (
              <kbd
                dir="ltr"
                className="px-1.5 py-0.5 bg-white/[0.06] border border-white/[0.08] rounded-none text-[10px] font-mono text-ink-secondary shrink-0"
              >
                {shortcut}
              </kbd>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
