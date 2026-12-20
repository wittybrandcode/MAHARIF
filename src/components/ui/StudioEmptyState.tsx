import type { ReactNode } from 'react';

export interface StudioEmptyStateProps {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  secondaryAction?: ReactNode;
  compact?: boolean;
  className?: string;
  testId?: string;
}

/**
 * Unified empty / no-results presentation for studio lists, panels, and modals.
 */
export function StudioEmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
  compact = false,
  className = '',
  testId,
}: StudioEmptyStateProps) {
  return (
    <div
      data-testid={testId}
      className={`flex flex-col items-center justify-center text-center rounded-none border border-dashed border-white/[0.1] bg-surface-input/60 ${
        compact ? 'px-4 py-6 gap-2' : 'px-6 py-10 gap-3'
      } ${className}`}
    >
      {icon ? (
        <div
          className={`flex items-center justify-center rounded-none bg-white/[0.05] text-ink-muted ${
            compact ? 'w-8 h-8' : 'w-10 h-10'
          }`}
        >
          {icon}
        </div>
      ) : null}
      <div className="space-y-1 max-w-md">
        <div className={`${compact ? 'text-xs' : 'text-sm'} font-medium text-ink-primary`}>
          {title}
        </div>
        {description ? (
          <p className={`${compact ? 'text-[11px]' : 'text-xs'} text-ink-muted leading-relaxed`}>
            {description}
          </p>
        ) : null}
      </div>
      {action || secondaryAction ? (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {action}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}
