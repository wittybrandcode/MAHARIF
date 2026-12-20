import { forwardRef, type SelectHTMLAttributes } from 'react';
import { CaretDown } from '@phosphor-icons/react';

export interface StudioSelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  size?: '2xs' | 'xs' | 'sm' | 'md';
  wrapperClassName?: string;
}

export const StudioSelect = forwardRef<HTMLSelectElement, StudioSelectProps>(
  function StudioSelect(
    { size = 'sm', wrapperClassName = '', className = '', children, dir, disabled, ...rest },
    ref,
  ) {
    const isForcedLtr = dir === 'ltr';

    const sizeClasses =
      size === '2xs'
        ? isForcedLtr
          ? 'h-[22px] pl-1.5 pr-5 text-[10.5px]'
          : 'h-[22px] ps-1.5 pe-5 text-[10.5px]'
        : size === 'xs'
          ? isForcedLtr
            ? 'h-6 pl-2 pr-6 text-[11px]'
            : 'h-6 ps-2 pe-6 text-[11px]'
          : size === 'md'
            ? isForcedLtr
              ? 'h-8 pl-2.5 pr-7 text-xs'
              : 'h-8 ps-2.5 pe-7 text-xs'
            : isForcedLtr
              ? 'h-7 pl-2 pr-6 text-xs'
              : 'h-7 ps-2 pe-6 text-xs';

    const iconPositionClass =
      size === '2xs'
        ? isForcedLtr
          ? 'right-1.5'
          : 'end-1.5'
        : isForcedLtr
          ? 'right-2'
          : 'end-2';

    return (
      <div className={`group/sel relative inline-flex items-center ${wrapperClassName}`}>
        <select
          {...rest}
          ref={ref}
          dir={dir}
          disabled={disabled}
          className={`w-full appearance-none bg-surface-input border border-white/[0.08] hover:border-white/[0.16] focus:border-accent-primary/80 focus:ring-1 focus:ring-accent-primary/25 focus:outline-none rounded-none text-ink-primary transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${sizeClasses} ${className}`}
        >
          {children}
        </select>
        <CaretDown
          weight="bold"
          aria-hidden="true"
          className={`w-2.5 h-2.5 text-ink-subtle group-hover/sel:text-ink-primary pointer-events-none absolute top-1/2 -translate-y-1/2 transition-colors ${iconPositionClass} ${
            disabled ? 'opacity-35' : ''
          }`}
        />
      </div>
    );
  },
);
