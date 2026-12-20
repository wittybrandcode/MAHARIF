import { CheckCircle, Info, Warning, WarningCircle, X } from '@phosphor-icons/react';
import { MAX_STUDIO_TOASTS, normalizeStudioToastTone, type StudioFeedbackTone } from './studioFeedbackMath';
import { StudioSpinner } from './StudioSpinner';

export interface StudioToastAction {
  label: string;
  onClick: () => void;
}

export interface StudioToastItem {
  id: string;
  tone: StudioFeedbackTone;
  message: string;
  action?: StudioToastAction;
  busy?: boolean;
}

const TONE_STYLE_MAP: Record<
  StudioFeedbackTone,
  { container: string; accent: string; iconClass: string }
> = {
  success: {
    container: 'bg-[#172116]/95 border-[var(--status-success-border)] text-[#E4F7C5]',
    accent: 'border-s-[var(--status-success)]',
    iconClass: 'text-[var(--status-success)]',
  },
  info: {
    container: 'bg-[#131E29]/95 border-[var(--status-info-border)] text-[#D6EEFF]',
    accent: 'border-s-[var(--status-info)]',
    iconClass: 'text-[var(--status-info)]',
  },
  warning: {
    container: 'bg-[#241E14]/95 border-[var(--status-warn-border)] text-status-warn-soft',
    accent: 'border-s-[var(--status-warn)]',
    iconClass: 'text-[var(--status-warn)]',
  },
  error: {
    container: 'bg-[#28161A]/95 border-[var(--status-danger-border)] text-status-danger-soft',
    accent: 'border-s-[var(--status-danger)]',
    iconClass: 'text-[var(--status-danger)]',
  },
  neutral: {
    container: 'bg-surface-panel/95 border-white/[0.12] text-[var(--text-primary)]',
    accent: 'border-s-white/40',
    iconClass: 'text-[var(--text-secondary)]',
  },
};

function renderToneIcon(tone: StudioFeedbackTone, iconClass: string, busy?: boolean) {
  if (busy) {
    return <StudioSpinner size="xs" tone="accent" />;
  }
  switch (tone) {
    case 'success':
      return <CheckCircle weight="fill" className={`w-3.5 h-3.5 shrink-0 ${iconClass}`} />;
    case 'info':
      return <Info weight="fill" className={`w-3.5 h-3.5 shrink-0 ${iconClass}`} />;
    case 'warning':
      return <Warning weight="fill" className={`w-3.5 h-3.5 shrink-0 ${iconClass}`} />;
    case 'error':
      return <WarningCircle weight="fill" className={`w-3.5 h-3.5 shrink-0 ${iconClass}`} />;
    default:
      return <Info weight="regular" className={`w-3.5 h-3.5 shrink-0 ${iconClass}`} />;
  }
}

export interface StudioToastStackProps {
  toasts: readonly StudioToastItem[];
  onDismiss: (id: string) => void;
  dir?: 'rtl' | 'ltr';
  dismissLabel?: string;
}

/**
 * Stacked zero-radius toast system anchored at `bottom-end` above the status bar,
 * automatically mirroring with RTL/LTR and capping visible items at 3.
 */
export function StudioToastStack({
  toasts,
  onDismiss,
  dir = 'ltr',
  dismissLabel = 'Dismiss notification',
}: StudioToastStackProps) {
  if (toasts.length === 0) return null;

  const visible = toasts.slice(-MAX_STUDIO_TOASTS);

  return (
    <div
      dir={dir}
      aria-live="polite"
      aria-atomic="false"
      data-testid="studio-toast-stack"
      className="fixed bottom-8 end-4 z-50 flex flex-col gap-2 max-w-[380px] w-[calc(100vw-2rem)] pointer-events-none"
    >
      {visible.map((toast) => {
        const tone = normalizeStudioToastTone(toast.tone);
        const style = TONE_STYLE_MAP[tone];
        return (
          <div
            key={toast.id}
            role={tone === 'error' ? 'alert' : 'status'}
            data-testid={`studio-toast-${tone}`}
            className={`pointer-events-auto studio-toast-enter px-3 py-2.5 rounded-none border border-s-2 backdrop-blur-md shadow-[0_14px_40px_rgba(0,0,0,0.55)] text-xs flex items-center gap-2.5 ${style.container} ${style.accent}`}
          >
            {renderToneIcon(tone, style.iconClass, toast.busy)}
            <span className="flex-1 min-w-0 leading-snug">{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                data-testid="toast-action-btn"
                onClick={toast.action.onClick}
                className="px-2 py-1 text-[11px] font-semibold bg-[#10141A]/90 border border-[var(--accent-soft-border)] text-accent-bright hover:bg-accent-surface hover:text-white rounded-none whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label={dismissLabel}
              className="studio-icon-btn p-1 rounded-none shrink-0 cursor-pointer"
            >
              <X weight="regular" className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
