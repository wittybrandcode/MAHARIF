import { clampProgressPercent } from './studioFeedbackMath';

export type StudioProgressTone = 'accent' | 'info' | 'warn' | 'danger';
export type StudioProgressSize = 'xs' | 'sm' | 'md';

const TRACK_HEIGHT: Record<StudioProgressSize, string> = {
  xs: 'h-[2px]',
  sm: 'h-[4px]',
  md: 'h-[6px]',
};

const BAR_COLORS: Record<StudioProgressTone, string> = {
  accent: 'bg-[var(--accent-primary)]',
  info: 'bg-[var(--status-info)]',
  warn: 'bg-[var(--status-warn)]',
  danger: 'bg-[var(--status-danger)]',
};

export interface StudioProgressBarProps {
  /** Progress percentage `[0, 100]`. Omit or pass `null` for indeterminate mode. */
  value?: number | null;
  tone?: StudioProgressTone;
  size?: StudioProgressSize;
  /** Visible compact label shown above the bar. */
  label?: string;
  /** Screen-reader accessible label when no visible `label` is rendered. */
  ariaLabel?: string;
  /** Display tabular numeric percentage next to the label in determinate mode. */
  showPercent?: boolean;
  className?: string;
  testId?: string;
}

/**
 * Sharp 0px progress indicator supporting determinate percentage tracking
 * and quiet RTL-aware indeterminate sweeps for heavy font operations.
 */
export function StudioProgressBar({
  value = null,
  tone = 'accent',
  size = 'sm',
  label,
  ariaLabel,
  showPercent = false,
  className = '',
  testId,
}: StudioProgressBarProps) {
  const percent = clampProgressPercent(value);
  const isIndeterminate = percent === null;

  return (
    <div data-testid={testId} className={`w-full space-y-1 ${className}`}>
      {(label || (showPercent && !isIndeterminate)) && (
        <div className="flex items-center justify-between gap-2 text-[10.5px] leading-none">
          {label ? (
            <span className="text-[var(--text-secondary)] truncate">{label}</span>
          ) : (
            <span />
          )}
          {showPercent && !isIndeterminate && (
            <span
              dir="ltr"
              className="font-mono tabular-nums text-[var(--text-primary)] shrink-0"
            >
              {percent}%
            </span>
          )}
        </div>
      )}

      <div
        role="progressbar"
        aria-label={ariaLabel ?? label ?? 'Progress'}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={isIndeterminate ? undefined : percent}
        className={`relative w-full ${TRACK_HEIGHT[size]} rounded-none bg-white/[0.08] overflow-hidden`}
      >
        {isIndeterminate ? (
          <div className={`studio-indeterminate-bar ${BAR_COLORS[tone]} rounded-none`} />
        ) : (
          <div
            className={`h-full ${BAR_COLORS[tone]} rounded-none transition-[width] duration-150 ease-out`}
            style={{ width: `${percent}%` }}
          />
        )}
      </div>
    </div>
  );
}
