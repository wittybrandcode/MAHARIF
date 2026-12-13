import { forwardRef, useRef, type InputHTMLAttributes } from 'react';
import { MagnifyingGlass, X } from '@phosphor-icons/react';
import { useUiLocale } from '../../i18n/uiLocale';

export interface StudioSearchInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  wrapperClassName?: string;
  size?: 'sm' | 'md';
}

export const StudioSearchInput = forwardRef<HTMLInputElement, StudioSearchInputProps>(
  function StudioSearchInput(
    { wrapperClassName = 'w-56', className = '', size = 'sm', value, ...rest },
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

    const hasValue = typeof value === 'string' ? value.length > 0 : Boolean(value);

    const handleClear = () => {
      const el = localRef.current;
      if (!el) return;
      const valueSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set;
      if (valueSetter) {
        valueSetter.call(el, '');
      } else {
        el.value = '';
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.focus({ preventScroll: true });
    };

    const paddingClass =
      size === 'md'
        ? hasValue
          ? 'ps-9 pe-8 py-2 text-xs'
          : 'ps-9 pe-3 py-2 text-xs'
        : hasValue
          ? 'ps-8 pe-7 py-1.5 text-xs'
          : 'ps-8 pe-3 py-1.5 text-xs';

    return (
      <div className={`relative ${wrapperClassName}`}>
        <MagnifyingGlass
          weight="fill"
          aria-hidden="true"
          className={`text-[#8E95A2] absolute top-1/2 -translate-y-1/2 pointer-events-none ${
            size === 'md' ? 'w-4 h-4 start-3' : 'w-3.5 h-3.5 start-2.5'
          }`}
        />
        <input
          {...rest}
          ref={assignRef}
          type="search"
          value={value}
          className={`w-full bg-[#16181D] border border-[#434853] hover:border-[#59606F] focus:border-[#8CC63F] focus:ring-1 focus:ring-[#8CC63F]/30 focus:outline-none rounded-none text-[#DCE0E8] placeholder:text-[#8E95A2] transition-colors ${paddingClass} ${className}`}
        />
        {hasValue && (
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleClear}
            aria-label={tr('Clear search', 'مسح البحث')}
            className="absolute end-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded-none bg-[#2C3038] text-[#B8BEC9] hover:text-[#1C1E22] hover:bg-[#C8CDD8] transition-colors cursor-pointer"
          >
            <X weight="bold" className="w-3 h-3" />
          </button>
        )}
      </div>
    );
  },
);
