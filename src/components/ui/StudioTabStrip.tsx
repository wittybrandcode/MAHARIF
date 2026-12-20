import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { resolveRovingHorizontalIndex } from './studioUiMath';

export interface StudioTabItem<T extends string = string> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  badge?: ReactNode;
  disabled?: boolean;
  title?: string;
  testId?: string;
  panelId?: string;
}

export interface StudioTabStripProps<T extends string = string> {
  value: T;
  items: readonly StudioTabItem<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  variant?: 'underline' | 'pill' | 'bordered';
  size?: 'xs' | 'sm';
  fullWidth?: boolean;
  className?: string;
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
 * Accessible `role="tablist"` tab strip with `aria-selected`, roving `tabIndex`,
 * and RTL-aware `ArrowLeft` / `ArrowRight` / `Home` / `End` keyboard navigation.
 */
export function StudioTabStrip<T extends string = string>({
  value,
  items,
  onChange,
  ariaLabel,
  variant = 'pill',
  size = 'sm',
  fullWidth = false,
  className = '',
  dir,
}: StudioTabStripProps<T>) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    const isRtl = detectIsRtl(e.currentTarget, dir);
    const nextIdx = resolveRovingHorizontalIndex(items, currentIndex, e.key, isRtl);
    if (nextIdx === null) return;
    e.preventDefault();
    const target = items[nextIdx];
    tabRefs.current[nextIdx]?.focus();
    if (!target.disabled) {
      onChange(target.value);
    }
  };

  const containerClass =
    variant === 'underline'
      ? `flex items-center gap-1 border-b border-white/[0.07] ${fullWidth ? 'w-full' : ''}`
      : variant === 'bordered'
        ? `inline-flex items-center gap-1 p-1 rounded-none bg-[#0F1217] border border-white/[0.08] ${fullWidth ? 'w-full flex' : ''}`
        : `inline-flex items-center gap-1 ${fullWidth ? 'w-full flex' : ''}`;

  const padClass = size === 'xs' ? 'px-2 py-1 text-[11px] gap-1.5' : 'px-3 py-1.5 text-xs gap-1.5';

  return (
    <div role="tablist" aria-label={ariaLabel} dir={dir} className={`${containerClass} ${className}`}>
      {items.map((item, idx) => {
        const selected = item.value === value;
        const activeClass =
          variant === 'underline'
            ? 'text-ink-primary border-b-2 border-accent-primary -mb-px'
            : variant === 'bordered'
              ? 'bg-accent-primary/16 text-[#D8F3A9] border border-accent-primary/35'
              : 'bg-accent-primary text-accent-ink font-semibold';

        const inactiveClass =
          variant === 'underline'
            ? 'text-ink-muted hover:text-ink-primary border-b-2 border-transparent -mb-px'
            : variant === 'bordered'
              ? 'text-[#9DA5B4] hover:text-ink-primary border border-transparent hover:bg-white/[0.04]'
              : 'text-[#9DA5B4] hover:text-ink-primary hover:bg-white/[0.06]';

        return (
          <button
            key={item.value}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={item.panelId}
            tabIndex={selected ? 0 : -1}
            disabled={item.disabled}
            title={item.title}
            data-testid={item.testId}
            onClick={() => onChange(item.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`inline-flex items-center justify-center whitespace-nowrap font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-primary/80 disabled:opacity-35 disabled:cursor-not-allowed ${
              variant === 'underline' ? '' : 'rounded-none'
            } ${padClass} ${fullWidth ? 'flex-1 min-w-0' : ''} ${
              selected ? activeClass : inactiveClass
            }`}
          >
            {item.icon}
            <span className="truncate">{item.label}</span>
            {item.badge !== undefined ? (
              <span
                className={`text-[10px] font-mono tabular-nums px-1 py-0.2 rounded-none ${
                  selected && variant === 'pill'
                    ? 'bg-black/15 text-accent-ink'
                    : 'bg-white/[0.08] text-ink-secondary'
                }`}
              >
                {item.badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
