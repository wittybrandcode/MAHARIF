import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { resolveRovingHorizontalIndex } from './studioUiMath';

export interface StudioSegmentedControlOption<T extends string = string> {
  value: T;
  label?: ReactNode;
  icon?: ReactNode;
  title?: string;
  ariaLabel?: string;
  disabled?: boolean;
  testId?: string;
}

export interface StudioSegmentedControlProps<T extends string = string> {
  value: T;
  options: readonly StudioSegmentedControlOption<T>[];
  onChange: (value: T) => void;
  size?: '2xs' | 'xs' | 'sm';
  fullWidth?: boolean;
  className?: string;
  ariaLabel?: string;
  /** Optional explicit text direction override for ArrowLeft/ArrowRight navigation. */
  dir?: 'rtl' | 'ltr';
}

function detectIsRtl(el: HTMLElement | null, explicitDir?: 'rtl' | 'ltr'): boolean {
  if (explicitDir) return explicitDir === 'rtl';
  if (typeof document !== 'undefined') {
    const ancestorDir = el?.closest('[dir]')?.getAttribute('dir');
    if (ancestorDir === 'rtl' || ancestorDir === 'ltr') return ancestorDir === 'rtl';
    return document.documentElement.dir === 'rtl';
  }
  return false;
}

/**
 * Accessible, RTL-aware segmented toggle/filter control with roving keyboard
 * navigation (`ArrowLeft` / `ArrowRight` / `Home` / `End`).
 */
export function StudioSegmentedControl<T extends string = string>({
  value,
  options,
  onChange,
  size = 'xs',
  fullWidth = false,
  className = '',
  ariaLabel,
  dir,
}: StudioSegmentedControlProps<T>) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const heightClass =
    size === '2xs'
      ? 'h-[22px] text-[10.5px]'
      : size === 'sm'
        ? 'h-7 text-xs'
        : 'h-6 text-[11px]';

  const padClass =
    size === '2xs' ? 'px-1.5 gap-1' : size === 'sm' ? 'px-2.5 gap-1.5' : 'px-2 gap-1';

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    const isRtl = detectIsRtl(e.currentTarget, dir);
    const nextIdx = resolveRovingHorizontalIndex(options, currentIndex, e.key, isRtl);
    if (nextIdx === null) return;
    e.preventDefault();
    const targetOpt = options[nextIdx];
    buttonRefs.current[nextIdx]?.focus();
    if (!targetOpt.disabled) {
      onChange(targetOpt.value);
    }
  };

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      dir={dir}
      className={`studio-segmented ${fullWidth ? 'flex w-full' : 'inline-flex'} ${className}`}
    >
      {options.map((opt, idx) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            disabled={opt.disabled}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            aria-pressed={active}
            aria-label={opt.ariaLabel}
            title={opt.title}
            data-testid={opt.testId}
            className={`inline-flex items-center justify-center whitespace-nowrap font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-primary/80 disabled:opacity-35 disabled:cursor-not-allowed ${heightClass} ${padClass} ${
              fullWidth ? 'flex-1 min-w-0' : ''
            } ${
              active
                ? 'bg-accent-primary text-accent-ink font-semibold'
                : 'bg-transparent text-ink-secondary hover:text-white hover:bg-surface-hover'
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
