import type { ReactNode } from 'react';

export interface StudioSegmentedOption<T extends string = string> {
  value: T;
  label?: ReactNode;
  icon?: ReactNode;
  title?: string;
  ariaLabel?: string;
  disabled?: boolean;
  testId?: string;
}

export interface StudioSegmentedGroupProps<T extends string = string> {
  value: T;
  options: readonly StudioSegmentedOption<T>[];
  onChange: (value: T) => void;
  size?: '2xs' | 'xs' | 'sm';
  fullWidth?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function StudioSegmentedGroup<T extends string = string>({
  value,
  options,
  onChange,
  size = 'xs',
  fullWidth = false,
  className = '',
  ariaLabel,
}: StudioSegmentedGroupProps<T>) {
  const heightClass =
    size === '2xs'
      ? 'h-[22px] text-[10.5px]'
      : size === 'sm'
        ? 'h-7 text-xs'
        : 'h-6 text-[11px]';

  const padClass =
    size === '2xs' ? 'px-1.5 gap-1' : size === 'sm' ? 'px-2.5 gap-1.5' : 'px-2 gap-1';

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`studio-segmented ${fullWidth ? 'flex w-full' : 'inline-flex'} ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            disabled={opt.disabled}
            onClick={() => onChange(opt.value)}
            aria-pressed={active}
            aria-label={opt.ariaLabel}
            title={opt.title}
            data-testid={opt.testId}
            className={`inline-flex items-center justify-center whitespace-nowrap font-medium cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${heightClass} ${padClass} ${
              fullWidth ? 'flex-1 min-w-0' : ''
            } ${
              active
                ? 'bg-[#8CC63F] text-[#0E1706] font-semibold'
                : 'bg-transparent text-[#B8BEC9] hover:text-[#FFFFFF] hover:bg-[#2C313C]'
            }`}
          >
            {opt.icon}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
