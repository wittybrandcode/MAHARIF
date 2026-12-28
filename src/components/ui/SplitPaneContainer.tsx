import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
} from '@phosphor-icons/react';
import {
  clampSplitSize,
  computeKeyboardSplitDelta,
  computePointerSplitSize,
  type SplitDirection,
  type SplitPrimarySide,
  type SplitTextDir,
} from './splitPaneMath';

interface SplitPaneContainerProps {
  storageKey?: string;
  direction?: SplitDirection;
  defaultPrimarySize: number;
  minPrimarySize?: number;
  maxPrimarySize?: number;
  primarySide?: SplitPrimarySide;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  collapsed?: boolean;
  hideDivider?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  collapseLabel?: string;
  primaryClassName?: string;
  secondaryClassName?: string;
  primary: ReactNode;
  secondary: ReactNode;
  dir?: SplitTextDir;
  testId?: string;
}

export function SplitPaneContainer({
  storageKey,
  direction = 'horizontal',
  defaultPrimarySize,
  minPrimarySize = 200,
  maxPrimarySize = 520,
  primarySide = 'end',
  collapsible = false,
  defaultCollapsed = false,
  collapsed: controlledCollapsed,
  hideDivider = false,
  onCollapsedChange,
  collapseLabel,
  primaryClassName = '',
  secondaryClassName = '',
  primary,
  secondary,
  dir = 'ltr',
  testId,
}: SplitPaneContainerProps) {
  const [size, setSize] = useState<number>(() => {
    const safeDefault = clampSplitSize(defaultPrimarySize, minPrimarySize, maxPrimarySize);
    if (!storageKey || typeof window === 'undefined') return safeDefault;
    try {
      const saved = Number(window.localStorage.getItem(storageKey));
      if (Number.isFinite(saved) && saved >= minPrimarySize && saved <= maxPrimarySize) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return safeDefault;
  });

  const [uncontrolledCollapsed, setUncontrolledCollapsed] = useState<boolean>(() => {
    if (!collapsible || !storageKey || typeof window === 'undefined') return defaultCollapsed;
    try {
      const saved = window.localStorage.getItem(`${storageKey}:collapsed`);
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch {
      // ignore
    }
    return defaultCollapsed;
  });

  const isCollapsed = controlledCollapsed ?? uncontrolledCollapsed;
  const [dragging, setDragging] = useState(false);

  const latestSizeRef = useRef(size);
  latestSizeRef.current = size;

  const latestCollapsedRef = useRef(isCollapsed);
  latestCollapsedRef.current = isCollapsed;

  const prevStorageKeyRef = useRef(storageKey);
  useEffect(() => {
    if (prevStorageKeyRef.current === storageKey) return;
    prevStorageKeyRef.current = storageKey;
    const safeDefault = clampSplitSize(defaultPrimarySize, minPrimarySize, maxPrimarySize);
    let nextSize = safeDefault;
    let nextCollapsed = defaultCollapsed;
    if (storageKey && typeof window !== 'undefined') {
      try {
        const saved = Number(window.localStorage.getItem(storageKey));
        if (Number.isFinite(saved) && saved >= minPrimarySize && saved <= maxPrimarySize) {
          nextSize = saved;
        }
        if (collapsible) {
          const savedCol = window.localStorage.getItem(`${storageKey}:collapsed`);
          if (savedCol === '1') nextCollapsed = true;
          else if (savedCol === '0') nextCollapsed = false;
        }
      } catch {
        // ignore storage errors
      }
    }
    latestSizeRef.current = nextSize;
    setSize(nextSize);
    latestCollapsedRef.current = nextCollapsed;
    setUncontrolledCollapsed(nextCollapsed);
  }, [collapsible, defaultCollapsed, defaultPrimarySize, maxPrimarySize, minPrimarySize, storageKey]);

  const dragOriginRef = useRef<{ pos: number; startSize: number } | null>(null);

  const persistSize = useCallback(
    (nextSize: number) => {
      if (!storageKey || typeof window === 'undefined') return;
      try {
        window.localStorage.setItem(storageKey, String(nextSize));
      } catch {
        // ignore storage errors
      }
    },
    [storageKey],
  );

  const setCollapsedState = useCallback(
    (nextCollapsed: boolean) => {
      if (!collapsible) return;
      setUncontrolledCollapsed(nextCollapsed);
      onCollapsedChange?.(nextCollapsed);
      if (storageKey && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(`${storageKey}:collapsed`, nextCollapsed ? '1' : '0');
        } catch {
          // ignore
        }
      }
    },
    [collapsible, onCollapsedChange, storageKey],
  );

  useEffect(() => {
    if (!dragging) return;

    const onPointerMove = (e: PointerEvent) => {
      const origin = dragOriginRef.current;
      if (!origin) return;
      const currentPos = direction === 'horizontal' ? e.clientX : e.clientY;
      const result = computePointerSplitSize({
        startSize: origin.startSize,
        deltaPx: currentPos - origin.pos,
        direction,
        primarySide,
        dir,
        min: minPrimarySize,
        max: maxPrimarySize,
        collapsible,
      });

      if (result.shouldCollapse) {
        if (!latestCollapsedRef.current) {
          latestCollapsedRef.current = true;
          setCollapsedState(true);
        }
        return;
      }

      if (latestCollapsedRef.current) {
        latestCollapsedRef.current = false;
        setCollapsedState(false);
      }
      latestSizeRef.current = result.size;
      setSize(result.size);
    };

    const finishDrag = () => {
      setDragging(false);
      dragOriginRef.current = null;
      persistSize(latestSizeRef.current);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
    };
  }, [
    collapsible,
    dir,
    direction,
    dragging,
    maxPrimarySize,
    minPrimarySize,
    persistSize,
    primarySide,
    setCollapsedState,
  ]);

  const handleDividerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement)?.closest('[data-split-collapse-btn="true"]')) {
      return;
    }
    e.preventDefault();
    dragOriginRef.current = {
      pos: direction === 'horizontal' ? e.clientX : e.clientY,
      startSize: isCollapsed ? minPrimarySize : latestSizeRef.current,
    };
    setDragging(true);
  };

  const handleDividerDoubleClick = () => {
    const resetSize = clampSplitSize(defaultPrimarySize, minPrimarySize, maxPrimarySize);
    latestSizeRef.current = resetSize;
    setSize(resetSize);
    persistSize(resetSize);
    if (collapsible && isCollapsed) {
      setCollapsedState(false);
    }
  };

  const handleDividerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (collapsible && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      setCollapsedState(!isCollapsed);
      return;
    }
    const delta = computeKeyboardSplitDelta(e.key, e.shiftKey, direction, primarySide, dir);
    if (delta === 0) return;
    e.preventDefault();
    if (collapsible && isCollapsed && delta > 0) {
      setCollapsedState(false);
    }
    const next = clampSplitSize(latestSizeRef.current + delta, minPrimarySize, maxPrimarySize);
    latestSizeRef.current = next;
    setSize(next);
    persistSize(next);
  };

  const primaryPane = isCollapsed ? null : (
    <div
      data-testid={testId ? `${testId}-primary` : undefined}
      style={direction === 'horizontal' ? { width: `${size}px` } : { height: `${size}px` }}
      className={`shrink-0 min-w-0 min-h-0 overflow-hidden flex flex-col ${primaryClassName}`}
    >
      {primary}
    </div>
  );

  const secondaryPane = (
    <div
      data-testid={testId ? `${testId}-secondary` : undefined}
      className={`flex-1 min-w-0 min-h-0 overflow-hidden flex flex-col ${secondaryClassName}`}
    >
      {secondary}
    </div>
  );

  const renderCollapseIcon = () => {
    if (direction === 'vertical') {
      const pointTowardPrimary = primarySide === 'end' ? !isCollapsed : isCollapsed;
      return pointTowardPrimary ? (
        <CaretDown weight="fill" className="w-2.5 h-2.5" />
      ) : (
        <CaretUp weight="fill" className="w-2.5 h-2.5" />
      );
    }
    const isPhysicallyOnRight =
      (primarySide === 'end' && dir === 'ltr') || (primarySide === 'start' && dir === 'rtl');
    const pointRight = isPhysicallyOnRight ? !isCollapsed : isCollapsed;
    return pointRight ? (
      <CaretRight weight="fill" className="w-2.5 h-2.5" />
    ) : (
      <CaretLeft weight="fill" className="w-2.5 h-2.5" />
    );
  };

  const divider = (
    <div
      role="separator"
      tabIndex={0}
      data-testid={testId ? `${testId}-divider` : undefined}
      aria-orientation={direction === 'horizontal' ? 'vertical' : 'horizontal'}
      aria-valuenow={isCollapsed ? 0 : size}
      aria-valuemin={collapsible ? 0 : minPrimarySize}
      aria-valuemax={maxPrimarySize}
      title={
        collapseLabel ??
        (dir === 'rtl'
          ? 'اسحب لتغيير المقاس · نقر مزدوج للاستعادة'
          : 'Drag to resize · Double-click to reset')
      }
      onPointerDown={handleDividerPointerDown}
      onDoubleClick={handleDividerDoubleClick}
      onKeyDown={handleDividerKeyDown}
      style={{ touchAction: 'none' }}
      className={`group relative shrink-0 flex items-center justify-center transition-colors select-none focus-visible:outline-1 focus-visible:outline-accent-primary ${
        direction === 'horizontal'
          ? 'w-[6px] cursor-col-resize border-x border-line-default hover:bg-accent-primary/20'
          : 'h-[6px] cursor-row-resize border-y border-line-default hover:bg-accent-primary/20'
      } ${dragging ? 'bg-accent-primary/45 border-accent-primary/60' : 'bg-[#1A1D23]'}`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none transition-colors ${
          direction === 'horizontal' ? 'w-[2px] h-7' : 'h-[2px] w-7'
        } ${dragging ? 'bg-accent-primary' : 'bg-line-strong group-hover:bg-accent-primary'}`}
      />
      {collapsible && (
        <button
          type="button"
          data-split-collapse-btn="true"
          data-testid={testId ? `${testId}-collapse` : undefined}
          aria-label={collapseLabel ?? (isCollapsed ? 'Expand pane' : 'Collapse pane')}
          aria-expanded={!isCollapsed}
          onClick={(e) => {
            e.stopPropagation();
            setCollapsedState(!isCollapsed);
          }}
          className={`absolute z-10 flex items-center justify-center bg-surface-hover border border-line-strong text-ink-secondary hover:bg-accent-primary hover:border-accent-soft hover:text-accent-ink transition-colors cursor-pointer ${
            direction === 'horizontal' ? 'w-[14px] h-6' : 'h-[14px] w-6'
          }`}
        >
          {renderCollapseIcon()}
        </button>
      )}
    </div>
  );

  return (
    <div
      dir={dir}
      data-testid={testId}
      className={`flex-1 min-w-0 min-h-0 flex overflow-hidden ${
        direction === 'horizontal' ? 'flex-row' : 'flex-col'
      }`}
    >
      {primarySide === 'start' ? (
        <>
          {primaryPane}
          {!hideDivider && divider}
          {secondaryPane}
        </>
      ) : (
        <>
          {secondaryPane}
          {!hideDivider && divider}
          {primaryPane}
        </>
      )}
    </div>
  );
}
