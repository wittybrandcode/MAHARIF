import type { ReactNode } from 'react';
import { Check, Warning, WarningCircle } from '@phosphor-icons/react';
import { StudioSpinner } from './StudioSpinner';

export type StudioInlineStatusState = 'idle' | 'working' | 'success' | 'warning' | 'error';

export interface StudioInlineStatusProps {
  state: StudioInlineStatusState;
  label: ReactNode;
  /** Optional compact tabular detail (e.g. saved timestamp or progress ratio). */
  detail?: ReactNode;
  /** Optional idle icon override when state === 'idle'. */
  idleIcon?: ReactNode;
  className?: string;
  testId?: string;
}

const TEXT_COLOR: Record<StudioInlineStatusState, string> = {
  idle: 'text-[var(--text-secondary)]',
  working: 'text-[var(--text-primary)]',
  success: 'text-[var(--text-secondary)]',
  warning: 'text-[var(--status-warn)]',
  error: 'text-[var(--status-danger)]',
};

/**
 * Quiet, zero-jitter inline status indicator for status bars and panel headers.
 */
export function StudioInlineStatus({
  state,
  label,
  detail,
  idleIcon,
  className = '',
  testId,
}: StudioInlineStatusProps) {
  const icon = (() => {
    switch (state) {
      case 'working':
        return <StudioSpinner size="xs" tone="accent" />;
      case 'success':
        return <Check weight="bold" className="w-3 h-3 text-[var(--status-success)]" />;
      case 'warning':
        return <Warning weight="fill" className="w-3 h-3 text-[var(--status-warn)]" />;
      case 'error':
        return <WarningCircle weight="fill" className="w-3 h-3 text-[var(--status-danger)]" />;
      default:
        return idleIcon ?? null;
    }
  })();

  return (
    <span
      role="status"
      aria-live="polite"
      data-testid={testId}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap ${TEXT_COLOR[state]} ${className}`}
    >
      <span className="inline-flex items-center justify-center w-3 h-3 shrink-0">{icon}</span>
      <span>{label}</span>
      {detail ? (
        <>
          <span aria-hidden="true" className="text-white/20">
            ·
          </span>
          <span dir="ltr" className="font-mono tabular-nums text-[var(--text-secondary)]">
            {detail}
          </span>
        </>
      ) : null}
    </span>
  );
}
