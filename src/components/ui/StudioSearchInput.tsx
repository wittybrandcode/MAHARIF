import { forwardRef, useRef, type InputHTMLAttributes } from 'react';
import { MagnifyingGlass, X } from '@phosphor-icons/react';
import { useUiLocale } from '../../i18n/uiLocale';

export interface StudioSearchInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  wrapperClassName?: string;
  size?: 'xs' | 'sm' | 'md';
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

    const sizeClass =
      size === 'xs'
        ? hasValue
          ? 'h-6 ps-7 pe-6 text-[11px]'
          : 'h-6 ps-7 pe-2 text-[11px]'
        : size === 'md'
          ? hasValue
            ? 'h-8 ps-8 pe-7 text-xs'
            : 'h-8 ps-8 pe-2.5 text-xs'
          : hasValue
            ? 'h-7 ps-7 pe-6 text-xs'
            : 'h-7 ps-7 pe-2.5 text-xs';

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

    return (
      <div className={`relative ${wrapperClassName}`}>
        <MagnifyingGlass
          weight="regular"
          aria-hidden="true"
          className={`text-ink-muted absolute top-1/2 -translate-y-1/2 pointer-events-none ${
            size === 'md' ? 'w-3.5 h-3.5 start-2.5' : 'w-3.5 h-3.5 start-2'
          }`}
        />
        <input
          {...rest}
          ref={assignRef}
          type="search"
          value={value}
          className={`w-full bg-surface-well border border-line-default hover:border-[#535A68] focus:border-accent-primary focus:ring-1 focus:ring-accent-primary/25 focus:outline-none rounded-none text-ink-primary placeholder:text-ink-subtle transition-colors ${sizeClass} ${className}`}
        />
        {hasValue && (
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleClear}
            aria-label={tr('Clear search', 'مسح البحث')}
            className="absolute end-1 top-1/2 -translate-y-1/2 w-4 h-4 inline-flex items-center justify-center rounded-none text-ink-muted hover:text-white hover:bg-[#313642] transition-colors cursor-pointer"
          >
            <X weight="bold" className="w-2.5 h-2.5" />
          </button>
        )}
      </div>
    );
  },
);
