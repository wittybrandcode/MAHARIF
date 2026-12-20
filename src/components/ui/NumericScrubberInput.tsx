import { useEffect, useRef, useState } from 'react';
import { scrubNumericValue } from '../../domain/numberInput';
import { StudioNumberInput } from './StudioNumberInput';

interface NumericScrubberInputProps {
  id: string;
  label: string;
  prefix?: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  decimals?: number;
  size?: '2xs' | 'xs' | 'sm';
  onValueChange: (rawString: string) => void;
  className?: string;
  inputWidthClass?: string;
  layout?: 'row' | 'stacked' | 'inline';
}

export function NumericScrubberInput({
  id,
  label,
  prefix,
  value,
  step = 1,
  min,
  max,
  unit,
  decimals = 0,
  size = 'xs',
  onValueChange,
  className = '',
  inputWidthClass = 'w-24',
  layout = 'row',
}: NumericScrubberInputProps) {
  const [scrubbing, setScrubbing] = useState(false);
  const dragStateRef = useRef<{
    startX: number;
    startValue: number;
    lastApplied: number;
  } | null>(null);

  useEffect(() => {
    if (!scrubbing) return;

    const handleMove = (e: PointerEvent) => {
      const state = dragStateRef.current;
      if (!state) return;
      const next = scrubNumericValue({
        startValue: state.startValue,
        deltaPx: e.clientX - state.startX,
        pixelsPerStep: 3,
        step,
        min,
        max,
        coarse: e.shiftKey,
        fine: e.altKey,
        decimals,
      });
      if (next !== state.lastApplied) {
        state.lastApplied = next;
        onValueChange(String(next));
      }
    };

    const handleUp = () => {
      dragStateRef.current = null;
      setScrubbing(false);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [decimals, max, min, onValueChange, scrubbing, step]);

  if (layout === 'inline') {
    return (
      <StudioNumberInput
        id={id}
        size={size}
        prefix={prefix ?? label}
        prefixTitle={`${label} · Shift ×10 · Alt ×0.1`}
        aria-label={label}
        step={step}
        min={min}
        max={max}
        unit={unit}
        scrubDecimals={decimals}
        className={`w-full ${className}`}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
      />
    );
  }

  return (
    <div
      className={
        layout === 'stacked'
          ? `flex flex-col gap-0.5 min-w-0 ${className}`
          : `flex items-center justify-between gap-2 min-w-0 ${className}`
      }
    >
      <label
        htmlFor={id}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          dragStateRef.current = {
            startX: e.clientX,
            startValue: Number.isFinite(value) ? value : 0,
            lastApplied: Number.isFinite(value) ? value : 0,
          };
          setScrubbing(true);
        }}
        title={`${label} (drag horizontally to scrub · Shift ×10 · Alt ×0.1)`}
        className={`select-none truncate cursor-ew-resize transition-colors ${
          layout === 'stacked' ? 'text-[10px]' : 'text-[11px]'
        } ${scrubbing ? 'text-accent-primary' : 'text-ink-secondary hover:text-ink-primary'}`}
      >
        {label}
      </label>
      <StudioNumberInput
        id={id}
        size={size}
        step={step}
        min={min}
        max={max}
        unit={unit}
        className={`${layout === 'stacked' ? 'w-full' : inputWidthClass} shrink-0`}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
      />
    </div>
  );
}
