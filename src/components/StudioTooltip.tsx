import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { createPortal } from 'react-dom';
import { getActiveUiLocale } from '../i18n/uiLocale';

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
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLElement | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const gap = 8;

    let top = rect.top + rect.height / 2;
    let left = rect.left + rect.width / 2;

    if (side === 'top') {
      top = rect.top - gap;
      left = rect.left + rect.width / 2;
    } else if (side === 'bottom') {
      top = rect.bottom + gap;
      left = rect.left + rect.width / 2;
    } else if (side === 'right') {
      top = rect.top + rect.height / 2;
      left = rect.right + gap;
    } else if (side === 'left') {
      top = rect.top + rect.height / 2;
      left = rect.left - gap;
    }

    setCoords({
      top: Math.max(8, Math.min(window.innerHeight - 8, top)),
      left: Math.max(8, Math.min(window.innerWidth - 8, left)),
    });
  }, [side]);

  const handleOpen = useCallback(
    (immediate = false) => {
      if (disabled || !label) return;
      clearTimer();
      const show = () => {
        updatePosition();
        setOpen(true);
      };
      if (immediate || delayMs <= 0) {
        show();
      } else {
        timerRef.current = window.setTimeout(show, delayMs);
      }
    },
    [clearTimer, delayMs, disabled, label, updatePosition],
  );

  const handleClose = useCallback(() => {
    clearTimer();
    setOpen(false);
  }, [clearTimer]);

  useEffect(() => {
    if (disabled) handleClose();
  }, [disabled, handleClose]);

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

  const transformClass =
    side === 'top'
      ? '-translate-x-1/2 -translate-y-full'
      : side === 'bottom'
        ? '-translate-x-1/2'
        : side === 'right'
          ? '-translate-y-1/2'
          : '-translate-x-full -translate-y-1/2';

  return (
    <>
      {cloned}
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            dir={getActiveUiLocale() === 'ar' ? 'rtl' : 'ltr'}
            style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
            className={`fixed z-[120] pointer-events-none ${transformClass} px-2.5 py-1 bg-[#1F232B] border border-[#494F5C] text-[#DCE0E8] text-[11px] font-medium rounded-none shadow-2xl whitespace-nowrap flex items-center gap-2`}
          >
            <span>{label}</span>
            {shortcut && (
              <kbd
                dir="ltr"
                className="px-1 py-0.25 bg-[#14171C] border border-[#434853] rounded-none text-[10px] font-mono text-[#8CC63F]"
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
