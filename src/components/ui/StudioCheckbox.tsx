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
        className={`relative inline-flex items-center justify-center w-3.5 h-3.5 shrink-0 ${wrapperClassName}`}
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
          className={`w-3.5 h-3.5 rounded-none border flex items-center justify-center transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent-primary/45 peer-focus-visible:border-accent-primary ${
            checked
              ? 'bg-accent-primary border-accent-soft text-accent-ink'
              : 'bg-surface-well border-line-default peer-hover:border-[#5D6575] text-transparent'
          } ${disabled ? 'opacity-45' : ''}`}
        >
          <Check
            weight="bold"
            className={`w-2.5 h-2.5 transition-transform duration-120 ${
              checked ? 'scale-100' : 'scale-75'
            }`}
          />
        </span>
      </span>
    );
  },
);
