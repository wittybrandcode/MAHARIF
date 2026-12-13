import { useEffect, useRef, useState } from 'react';
import { StudioNumberInput } from './StudioNumberInput';

interface NumericScrubberInputProps {
  id: string;
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  decimals?: number;
  onValueChange: (rawString: string) => void;
  className?: string;
  inputWidthClass?: string;
  layout?: 'row' | 'stacked';
}

export function NumericScrubberInput({
  id,
  label,
  value,
  step = 1,
  min,
  max,
  unit,
  decimals = 0,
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

    const handleMove = (e: MouseEvent) => {
      const state = dragStateRef.current;
      if (!state) return;
      const dx = e.clientX - state.startX;
      const multiplier = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
      const deltaUnits = Math.round(dx / 3) * step * multiplier;
      let next = state.startValue + deltaUnits;
      if (typeof min === 'number') next = Math.max(min, next);
      if (typeof max === 'number') next = Math.min(max, next);
      const factor = Math.pow(10, decimals);
      next = Math.round(next * factor) / factor;
      if (next !== state.lastApplied) {
        state.lastApplied = next;
        onValueChange(String(next));
      }
    };

    const handleUp = () => {
      dragStateRef.current = null;
      setScrubbing(false);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [decimals, max, min, onValueChange, scrubbing, step]);

  return (
    <div
      className={
        layout === 'stacked'
          ? `flex flex-col gap-1 min-w-0 ${className}`
          : `flex items-center justify-between gap-2 min-w-0 ${className}`
      }
    >
      <label
        htmlFor={id}
        onMouseDown={(e) => {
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
        } ${scrubbing ? 'text-[#8CC63F]' : 'text-[#B8BEC9] hover:text-[#DCE0E8]'}`}
      >
        {label}
      </label>
      <StudioNumberInput
        id={id}
        size="xs"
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
