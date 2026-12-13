import { forwardRef, useRef, type InputHTMLAttributes, type KeyboardEvent, type MouseEvent } from 'react';
import { CaretDown, CaretUp } from '@phosphor-icons/react';
import { canStepNumericValue, stepNumericValue } from '../../domain/numberInput';
import { useUiLocale } from '../../i18n/uiLocale';

export interface StudioNumberInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  size?: 'xs' | 'sm' | 'md';
  unit?: string;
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

    const currentVal = value ?? localRef.current?.value ?? 0;
    const canInc =
      !disabled && !readOnly && canStepNumericValue(currentVal as string | number, 1, parsedMin, parsedMax);
    const canDec =
      !disabled && !readOnly && canStepNumericValue(currentVal as string | number, -1, parsedMin, parsedMax);

    const applyStep = (direction: 1 | -1, coarse: boolean) => {
      const el = localRef.current;
      if (!el || disabled || readOnly) return;
      const next = stepNumericValue({
        currentValue: (value !== undefined ? value : el.value) as string | number,
        direction,
        step: parsedStep,
        min: Number.isFinite(parsedMin) ? parsedMin : undefined,
        max: Number.isFinite(parsedMax) ? parsedMax : undefined,
        coarse,
      });
      setNativeInputValue(el, next);
    };

    const handleStepClick = (direction: 1 | -1) => (e: MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      applyStep(direction, e.shiftKey);
      localRef.current?.focus({ preventScroll: true });
    };

    const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
      onKeyDown?.(e);
      if (e.defaultPrevented) return;
      if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        applyStep(e.key === 'ArrowUp' ? 1 : -1, true);
      }
    };

    const padClass =
      size === 'xs'
        ? 'px-1.5 py-0.5 text-[11px]'
        : size === 'md'
          ? 'px-2.5 py-1.5 text-xs'
          : 'px-2 py-1 text-xs';

    const stepperWidth = size === 'xs' ? 'w-[18px]' : 'w-[20px]';

    return (
      <div
        dir="ltr"
        className={`group/num inline-flex min-w-0 items-stretch overflow-hidden rounded-none border bg-[#16181D] border-[#434853] hover:border-[#59606F] focus-within:border-[#8CC63F] focus-within:ring-1 focus-within:ring-[#8CC63F]/30 transition-colors ${
          disabled ? 'opacity-50 pointer-events-none' : ''
        } ${className}`}
      >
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
          className={`flex-1 min-w-0 bg-transparent font-mono tabular-nums text-[#DCE0E8] placeholder:text-[#8E95A2] outline-none ${padClass} ${inputClassName}`}
        />

        {unit && (
          <span
            aria-hidden="true"
            className="self-center pe-1.5 text-[10px] font-mono text-[#8E95A2] select-none shrink-0"
          >
            {unit}
          </span>
        )}

        <div
          className={`${stepperWidth} shrink-0 flex flex-col border-l border-[#3A3E47] bg-[#2C3038]`}
        >
          <button
            type="button"
            tabIndex={-1}
            disabled={!canInc}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleStepClick(1)}
            aria-label={tr('Increase value (Shift for ×10)', 'زيادة القيمة (Shift ×10)')}
            title={tr('Increase (Shift+Click ×10)', 'زيادة (Shift+نقر ×10)')}
            className="flex-1 flex items-center justify-center text-[#B8BEC9] hover:text-[#1C1E22] hover:bg-[#C8CDD8] active:bg-[#8CC63F] active:text-[#0E1706] border-b border-[#3A3E47] transition-colors cursor-pointer disabled:opacity-25 disabled:pointer-events-none"
          >
            <CaretUp weight="fill" className="w-2.5 h-2.5" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            disabled={!canDec}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleStepClick(-1)}
            aria-label={tr('Decrease value (Shift for ×10)', 'إنقاص القيمة (Shift ×10)')}
            title={tr('Decrease (Shift+Click ×10)', 'إنقاص (Shift+نقر ×10)')}
            className="flex-1 flex items-center justify-center text-[#B8BEC9] hover:text-[#1C1E22] hover:bg-[#C8CDD8] active:bg-[#8CC63F] active:text-[#0E1706] transition-colors cursor-pointer disabled:opacity-25 disabled:pointer-events-none"
          >
            <CaretDown weight="fill" className="w-2.5 h-2.5" />
          </button>
        </div>
      </div>
    );
  },
);
