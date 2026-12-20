import { useEffect, useState } from 'react';
import { shouldRevealDeferredLoader } from './studioFeedbackMath';

export type StudioSpinnerSize = 'xs' | 'sm' | 'md' | 'lg';
export type StudioSpinnerTone = 'accent' | 'neutral' | 'ink' | 'danger' | 'info' | 'warn';

const SIZE_CLASSES: Record<StudioSpinnerSize, string> = {
  xs: 'w-3 h-3',
  sm: 'w-3.5 h-3.5',
  md: 'w-4 h-4',
  lg: 'w-6 h-6',
};

const TONE_CLASSES: Record<StudioSpinnerTone, string> = {
  accent: 'text-[var(--accent-primary)]',
  neutral: 'text-[var(--text-secondary)]',
  ink: 'text-[var(--accent-ink)]',
  danger: 'text-[var(--status-danger)]',
  info: 'text-[var(--status-info)]',
  warn: 'text-[var(--status-warn)]',
};

export interface StudioSpinnerProps {
  size?: StudioSpinnerSize;
  tone?: StudioSpinnerTone;
  /** Accessible status label announced politely when rendered standalone. */
  label?: string;
  /** Optional delay (ms) before revealing the spinner to avoid flicker on fast tasks. */
  delayMs?: number;
  className?: string;
  testId?: string;
}

/**
 * Architectural geometric spinner using crisp square SVG frame geometry
 * (zero CSS border-radius, respecting MAHARIF strict 0px design discipline).
 */
export function StudioSpinner({
  size = 'sm',
  tone = 'accent',
  label,
  delayMs = 0,
  className = '',
  testId,
}: StudioSpinnerProps) {
  const [visible, setVisible] = useState(() => shouldRevealDeferredLoader(0, delayMs));

  useEffect(() => {
    if (shouldRevealDeferredLoader(0, delayMs)) {
      setVisible(true);
      return;
    }
    setVisible(false);
    const timer = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs]);

  if (!visible) return null;

  return (
    <span
      role={label ? 'status' : undefined}
      aria-live={label ? 'polite' : undefined}
      data-testid={testId}
      className={`inline-flex items-center justify-center shrink-0 ${className}`}
    >
      <svg
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className={`${SIZE_CLASSES[size]} ${TONE_CLASSES[tone]} studio-spinner`}
      >
        <rect
          x="2"
          y="2"
          width="12"
          height="12"
          stroke="currentColor"
          strokeOpacity="0.22"
          strokeWidth="1.75"
        />
        <path
          d="M2 8V2H8"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="square"
        />
      </svg>
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}
