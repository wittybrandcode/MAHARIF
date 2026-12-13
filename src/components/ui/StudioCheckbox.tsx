import { forwardRef, type InputHTMLAttributes } from 'react';
import { Check } from '@phosphor-icons/react';

export interface StudioCheckboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  wrapperClassName?: string;
}

export const StudioCheckbox = forwardRef<HTMLInputElement, StudioCheckboxProps>(
  function StudioCheckbox(
    { wrapperClassName = '', className = '', checked, disabled, ...rest },
    ref,
  ) {
    return (
      <span
        className={`relative inline-flex items-center justify-center w-4 h-4 shrink-0 ${wrapperClassName}`}
      >
        <input
          {...rest}
          ref={ref}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          className={`peer absolute inset-0 w-full h-full opacity-0 m-0 cursor-pointer disabled:cursor-not-allowed z-10 ${className}`}
        />
        <span
          aria-hidden="true"
          className={`w-4 h-4 rounded-none border flex items-center justify-center transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[#8CC63F]/45 peer-focus-visible:border-[#8CC63F] ${
            checked
              ? 'bg-[#8CC63F] border-[#B5E472] text-[#0E1706]'
              : 'bg-[#16181D] border-[#434853] peer-hover:border-[#59606F] text-transparent'
          } ${disabled ? 'opacity-45' : ''}`}
        >
          <Check
            weight="bold"
            className={`w-3 h-3 transition-transform duration-150 ${
              checked ? 'scale-100' : 'scale-75'
            }`}
          />
        </span>
      </span>
    );
  },
);
