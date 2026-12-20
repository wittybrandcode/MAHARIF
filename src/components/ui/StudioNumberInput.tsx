import {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { CaretDown, CaretUp } from '@phosphor-icons/react';
import {
  canStepNumericValue,
  getWheelStepDirection,
  scrubNumericValue,
  stepNumericValue,
} from '../../domain/numberInput';
import { useUiLocale } from '../../i18n/uiLocale';

export interface StudioNumberInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size' | 'prefix'> {
  size?: '2xs' | 'xs' | 'sm' | 'md';
  unit?: string;
  prefix?: ReactNode;
  prefixTitle?: string;
  scrubPixelsPerStep?: number;
  scrubDecimals?: number;
  inputClassName?: string;
  stepperStep?: number;
}

function setNativeInputValue(input: HTMLInputElement, nextValue: number) {
  const valueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  )?.set;
  if (valueSetter) {
    valueSetter.call(input, String(nextValue));
  } else {
    input.value = String(nextValue);
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

export const StudioNumberInput = forwardRef<HTMLInputElement, StudioNumberInputProps>(
  function StudioNumberInput(
    {
      className = 'w-full',
      inputClassName = 'text-right',
      size = 'sm',
      unit,
      prefix,
      prefixTitle,
      scrubPixelsPerStep = 3,
      scrubDecimals,
      stepperStep,
      value,
      min,
      max,
      step,
      disabled,
      readOnly,
      onKeyDown,
      ...rest
    },
    forwardedRef,
  ) {
    const { tr } = useUiLocale();
    const localRef = useRef<HTMLInputElement | null>(null);
    const repeatTimeoutRef = useRef<number | null>(null);
    const repeatIntervalRef = useRef<number | null>(null);
    const [scrubbing, setScrubbing] = useState(false);

    const assignRef = (node: HTMLInputElement | null) => {
      localRef.current = node;
      if (typeof forwardedRef === 'function') {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    };

    const parsedStep =
      typeof stepperStep === 'number'
        ? stepperStep
        : typeof step === 'number'
          ? step
          : typeof step === 'string' && step !== 'any'
            ? Number(step) || 1
            : 1;
    const parsedMin = typeof min === 'number' ? min : min !== undefined ? Number(min) : undefined;
    const parsedMax = typeof max === 'number' ? max : max !== undefined ? Number(max) : undefined;
    const safeMin = typeof parsedMin === 'number' && Number.isFinite(parsedMin) ? parsedMin : undefined;
    const safeMax = typeof parsedMax === 'number' && Number.isFinite(parsedMax) ? parsedMax : undefined;

    const currentVal = value ?? localRef.current?.value ?? 0;
    const canInc =
      !disabled && !readOnly && canStepNumericValue(currentVal as string | number, 1, safeMin, safeMax);
    const canDec =
      !disabled && !readOnly && canStepNumericValue(currentVal as string | number, -1, safeMin, safeMax);

    const stopRepeat = useCallback(() => {
      if (repeatTimeoutRef.current !== null) {
        window.clearTimeout(repeatTimeoutRef.current);
        repeatTimeoutRef.current = null;
      }
      if (repeatIntervalRef.current !== null) {
        window.clearInterval(repeatIntervalRef.current);
        repeatIntervalRef.current = null;
      }
    }, []);

    useEffect(() => stopRepeat, [stopRepeat]);

    const applyStep = useCallback(
      (direction: 1 | -1, coarse: boolean, fine = false) => {
        const el = localRef.current;
        if (!el || disabled || readOnly) return;
        const liveVal = el.value !== '' ? el.value : (value ?? 0);
        const next = stepNumericValue({
          currentValue: liveVal as string | number,
          direction,
          step: parsedStep,
          min: safeMin,
          max: safeMax,
          coarse,
          fine,
        });
        setNativeInputValue(el, next);
      },
      [disabled, parsedStep, readOnly, safeMax, safeMin, value],
    );

    // Focused mouse-wheel stepping (non-passive so we prevent page scroll cleanly)
    useEffect(() => {
      const el = localRef.current;
      if (!el || disabled || readOnly) return;

      const handleWheel = (e: WheelEvent) => {
        if (document.activeElement !== el) return;
        const dir = getWheelStepDirection(e.deltaY);
        if (dir === 0) return;
        e.preventDefault();
        applyStep(dir, e.shiftKey, e.altKey);
      };

      el.addEventListener('wheel', handleWheel, { passive: false });
      return () => {
        el.removeEventListener('wheel', handleWheel);
      };
    }, [applyStep, disabled, readOnly]);

    const handleStepPointerDown =
      (direction: 1 | -1) => (e: ReactPointerEvent<HTMLButtonElement>) => {
        if (e.button !== 0 || disabled || readOnly) return;
        e.preventDefault();
        const coarse = e.shiftKey;
        const fine = e.altKey;
        applyStep(direction, coarse, fine);
        localRef.current?.focus({ preventScroll: true });

        stopRepeat();
        repeatTimeoutRef.current = window.setTimeout(() => {
          repeatIntervalRef.current = window.setInterval(() => {
            applyStep(direction, coarse, fine);
          }, 55);
        }, 320);
      };

    const handlePrefixPointerDown = (e: ReactPointerEvent<HTMLSpanElement>) => {
      if (e.button !== 0 || disabled || readOnly) return;
      const el = localRef.current;
      if (!el) return;
      e.preventDefault();

      const parsedStart = Number(el.value !== '' ? el.value : value);
      const startValue = Number.isFinite(parsedStart) ? parsedStart : safeMin ?? 0;
      const startX = e.clientX;
      let lastApplied = startValue;

      setScrubbing(true);

      const handleMove = (moveEvent: PointerEvent) => {
        const next = scrubNumericValue({
          startValue,
          deltaPx: moveEvent.clientX - startX,
          pixelsPerStep: scrubPixelsPerStep,
          step: parsedStep,
          min: safeMin,
          max: safeMax,
          coarse: moveEvent.shiftKey,
          fine: moveEvent.altKey,
          decimals: scrubDecimals,
        });
        if (next !== lastApplied) {
          lastApplied = next;
          setNativeInputValue(el, next);
        }
      };

      const handleUp = () => {
        setScrubbing(false);
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        window.removeEventListener('pointercancel', handleUp);
      };

      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', handleUp);
    };

    const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
      onKeyDown?.(e);
      if (e.defaultPrevented) return;
      if ((e.shiftKey || e.altKey) && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        applyStep(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey, e.altKey && !e.shiftKey);
      }
    };

    const heightClass =
      size === '2xs'
        ? 'h-[22px]'
        : size === 'xs'
          ? 'h-6'
          : size === 'md'
            ? 'h-8'
            : 'h-7';

    const inputSizeClass =
      size === '2xs'
        ? 'px-1 text-[11px] leading-none'
        : size === 'xs'
          ? 'px-1.5 text-[11px] leading-none'
          : size === 'md'
            ? 'px-2 text-xs leading-none'
            : 'px-1.5 text-xs leading-none';

    const prefixSizeClass =
      size === '2xs'
        ? 'px-1 text-[9.5px]'
        : size === 'xs'
          ? 'px-1.5 text-[10px]'
          : 'px-1.5 text-[10.5px]';

    const stepperWidth = size === 'md' ? 'w-[16px]' : 'w-[14px]';

    return (
      <div
        dir="ltr"
        className={`group/num inline-flex min-w-0 items-stretch overflow-hidden rounded-none border bg-surface-input ${heightClass} ${
          scrubbing
            ? 'border-accent-primary/80 ring-1 ring-accent-primary/25'
            : 'border-white/[0.08] hover:border-white/[0.16] focus-within:border-accent-primary/80 focus-within:ring-1 focus-within:ring-accent-primary/25'
        } transition-colors ${disabled ? 'opacity-45 pointer-events-none' : ''} ${className}`}
      >
        {prefix !== undefined && prefix !== null && (
          <span
            onPointerDown={handlePrefixPointerDown}
            title={
              prefixTitle ??
              tr(
                'Drag horizontally to adjust · Shift ×10 · Alt ×0.1',
                'اسحب أفقياً لتعديل القيمة · Shift ×10 · Alt ×0.1',
              )
            }
            className={`inline-flex items-center justify-center shrink-0 select-none font-mono font-semibold border-r border-white/[0.06] bg-white/[0.03] ${prefixSizeClass} ${
              disabled || readOnly
                ? 'text-ink-dim'
                : scrubbing
                  ? 'cursor-ew-resize text-accent-bright bg-accent-primary/15'
                  : 'cursor-ew-resize text-ink-muted hover:text-ink-primary hover:bg-white/[0.07]'
            } transition-colors`}
          >
            {prefix}
          </span>
        )}

        <input
          {...rest}
          ref={assignRef}
          type="number"
          dir="ltr"
          value={value}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          readOnly={readOnly}
          onKeyDown={handleKeyDown}
          className={`flex-1 min-w-0 h-full bg-transparent font-mono tabular-nums text-ink-primary placeholder:text-ink-subtle outline-none ${inputSizeClass} ${inputClassName}`}
        />

        {unit && (
          <span
            aria-hidden="true"
            className="self-center pe-1 text-[9.5px] font-mono text-ink-subtle select-none shrink-0"
          >
            {unit}
          </span>
        )}

        <div
          className={`${stepperWidth} shrink-0 flex flex-col border-l border-white/[0.06] group-hover/num:border-white/[0.1] bg-white/[0.02] transition-colors`}
        >
          <button
            type="button"
            tabIndex={-1}
            disabled={!canInc}
            onPointerDown={handleStepPointerDown(1)}
            onPointerUp={stopRepeat}
            onPointerLeave={stopRepeat}
            onPointerCancel={stopRepeat}
            aria-label={tr('Increase value (Shift ×10, Alt ×0.1)', 'زيادة القيمة (Shift ×10 · Alt ×0.1)')}
            title={tr('Increase (Hold to repeat · Shift ×10 · Alt ×0.1)', 'زيادة (اضغط مطولاً · Shift ×10 · Alt ×0.1)')}
            className="flex-1 flex items-center justify-center rounded-none text-ink-subtle group-hover/num:text-ink-secondary hover:!text-white hover:bg-white/[0.1] active:!bg-accent-primary active:!text-accent-ink border-b border-white/[0.06] transition-colors cursor-pointer disabled:opacity-20 disabled:pointer-events-none"
          >
            <CaretUp weight="bold" className="w-[8px] h-[8px]" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            disabled={!canDec}
            onPointerDown={handleStepPointerDown(-1)}
            onPointerUp={stopRepeat}
            onPointerLeave={stopRepeat}
            onPointerCancel={stopRepeat}
            aria-label={tr('Decrease value (Shift ×10, Alt ×0.1)', 'إنقاص القيمة (Shift ×10 · Alt ×0.1)')}
            title={tr('Decrease (Hold to repeat · Shift ×10 · Alt ×0.1)', 'إنقاص (اضغط مطولاً · Shift ×10 · Alt ×0.1)')}
            className="flex-1 flex items-center justify-center rounded-none text-ink-subtle group-hover/num:text-ink-secondary hover:!text-white hover:bg-white/[0.1] active:!bg-accent-primary active:!text-accent-ink transition-colors cursor-pointer disabled:opacity-20 disabled:pointer-events-none"
          >
            <CaretDown weight="bold" className="w-[8px] h-[8px]" />
          </button>
        </div>
      </div>
    );
  },
);
