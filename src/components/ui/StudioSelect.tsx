import { forwardRef, type SelectHTMLAttributes } from 'react';
import { CaretDown } from '@phosphor-icons/react';

export interface StudioSelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  size?: 'xs' | 'sm' | 'md';
  wrapperClassName?: string;
}

export const StudioSelect = forwardRef<HTMLSelectElement, StudioSelectProps>(
  function StudioSelect(
    { size = 'sm', wrapperClassName = '', className = '', children, dir, disabled, ...rest },
    ref,
  ) {
    const isForcedLtr = dir === 'ltr';

    const sizeClasses =
      size === 'xs'
        ? isForcedLtr
          ? 'pl-2 pr-6 py-0.5 text-[11px]'
          : 'ps-2 pe-6 py-0.5 text-[11px]'
        : size === 'md'
          ? isForcedLtr
            ? 'pl-3 pr-8 py-2 text-xs'
            : 'ps-3 pe-8 py-2 text-xs'
          : isForcedLtr
            ? 'pl-2.5 pr-7 py-1.5 text-xs'
            : 'ps-2.5 pe-7 py-1.5 text-xs';

    const iconPositionClass = isForcedLtr ? 'right-2' : 'end-2';

    return (
      <div className={`relative inline-flex items-center ${wrapperClassName}`}>
        <select
          {...rest}
          ref={ref}
          dir={dir}
          disabled={disabled}
          className={`w-full appearance-none bg-[#16181D] border border-[#434853] hover:border-[#59606F] focus:border-[#8CC63F] focus:ring-1 focus:ring-[#8CC63F]/30 focus:outline-none rounded-none text-[#DCE0E8] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${sizeClasses} ${className}`}
        >
          {children}
        </select>
        <CaretDown
          weight="fill"
          aria-hidden="true"
          className={`w-3 h-3 text-[#B8BEC9] pointer-events-none absolute top-1/2 -translate-y-1/2 ${iconPositionClass} ${
            disabled ? 'opacity-40' : ''
          }`}
        />
      </div>
    );
  },
);
