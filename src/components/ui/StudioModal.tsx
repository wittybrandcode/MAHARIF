import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { X } from '@phosphor-icons/react';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { STUDIO_MODAL_SIZE_CLASSES, type StudioModalSize } from './studioUiMath';

export type { StudioModalSize };

/**
 * Reference-counted body scroll lock so stacked modals never prematurely
 * restore page scrolling when only the topmost modal closes.
 */
let openModalScrollLockCount = 0;
let previousBodyOverflow: string | null = null;

function acquireBodyScrollLock(): () => void {
  if (typeof document === 'undefined') return () => {};
  if (openModalScrollLockCount === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  openModalScrollLockCount += 1;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    openModalScrollLockCount = Math.max(0, openModalScrollLockCount - 1);
    if (openModalScrollLockCount === 0 && previousBodyOverflow !== null) {
      document.body.style.overflow = previousBodyOverflow;
      previousBodyOverflow = null;
    }
  };
}

export interface StudioModalProps {
  /** Controls visibility. Defaults to `true` for conditionally mounted modals. */
  open?: boolean;
  onClose: () => void;
  /** Disables Escape, backdrop click, and the header close button (e.g. while compiling/saving). */
  dismissible?: boolean;
  /** Allow dismissing via Escape key (when `dismissible` is true). Defaults to `true`. */
  closeOnEscape?: boolean;
  /** Allow dismissing via clicking outside the modal panel (when `dismissible` is true). Defaults to `true`. */
  closeOnBackdrop?: boolean;
  size?: StudioModalSize;
  /** Optional override for panel max-width/height layout classes. */
  panelClassName?: string;
  /** Outer backdrop overlay padding/alignment/z-index classes. */
  overlayClassName?: string;
  /** Body wrapper classes. */
  bodyClassName?: string;
  /** Footer wrapper classes. */
  footerClassName?: string;
  /** Header wrapper classes. */
  headerClassName?: string;
  /** Text direction (`rtl` / `ltr`). Inherits from document if omitted. */
  dir?: 'rtl' | 'ltr';
  /** Accessible name when no visible `title` heading is used. */
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  /** Standard header props (ignored when custom `header` node is provided). */
  icon?: ReactNode;
  title?: ReactNode;
  titleId?: string;
  subtitle?: ReactNode;
  headerActions?: ReactNode;
  /** Custom close button label for screen readers and tooltip. */
  closeLabel?: string;
  showCloseButton?: boolean;
  closeButtonTestId?: string;
  /** Optional custom header replacing the standard header chrome. */
  header?: ReactNode;
  /** Optional sticky footer slot. */
  footer?: ReactNode;
  /** Optional custom element to receive initial focus inside the dialog. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** `data-testid` applied to the dialog panel element (`role="dialog"`). */
  testId?: string;
  /** `data-testid` applied to the backdrop container. */
  overlayTestId?: string;
  /** Stop keyboard Escape from closing underlying dialogs when stacked. */
  children: ReactNode;
}

export function StudioModal({
  open = true,
  onClose,
  dismissible = true,
  closeOnEscape = true,
  closeOnBackdrop = true,
  size = 'lg',
  panelClassName = '',
  overlayClassName = '',
  bodyClassName = '',
  footerClassName = '',
  headerClassName = '',
  dir,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  icon,
  title,
  titleId,
  subtitle,
  headerActions,
  closeLabel = 'Close',
  showCloseButton = true,
  closeButtonTestId,
  header,
  footer,
  initialFocusRef,
  testId,
  overlayTestId,
  children,
}: StudioModalProps) {
  const generatedTitleId = useId();
  const effectiveTitleId = titleId ?? generatedTitleId;
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const dismissibleRef = useRef(dismissible);
  const closeOnEscapeRef = useRef(closeOnEscape);

  onCloseRef.current = onClose;
  dismissibleRef.current = dismissible;
  closeOnEscapeRef.current = closeOnEscape;

  useModalFocusTrap(dialogRef, open, initialFocusRef);

  useEffect(() => {
    if (!open) return;
    return acquireBodyScrollLock();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const container = dialogRef.current;
      if (!container) return;

      // Only handle Escape for the topmost open modal dialog
      const openDialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (openDialogs.length > 1) {
        const topDialog = openDialogs[openDialogs.length - 1];
        if (topDialog !== container && !topDialog.contains(container)) {
          return;
        }
      }

      if (!dismissibleRef.current || !closeOnEscapeRef.current) {
        e.preventDefault();
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      onCloseRef.current();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  if (!open) return null;

  const resolvedLabelledBy =
    ariaLabelledBy ?? (!ariaLabel && !header && title ? effectiveTitleId : undefined);

  const hasDefaultHeader = !header && (title || subtitle || icon || headerActions || showCloseButton);

  const defaultPanelSizing = STUDIO_MODAL_SIZE_CLASSES[size];

  return (
    <div
      data-testid={overlayTestId}
      dir={dir}
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (!dismissible || !closeOnBackdrop) return;
        onClose();
      }}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/72 backdrop-blur-[2px] p-4 studio-backdrop-enter ${overlayClassName}`}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={resolvedLabelledBy}
        aria-describedby={ariaDescribedBy}
        data-testid={testId}
        className={`w-full ${defaultPanelSizing} max-h-[90vh] rounded-none border border-white/[0.11] bg-surface-panel shadow-[0_24px_64px_rgba(0,0,0,0.62)] flex flex-col overflow-hidden text-ink-primary studio-modal-enter ${panelClassName}`}
      >
        {header ??
          (hasDefaultHeader ? (
            <div
              className={`shrink-0 flex items-center justify-between gap-4 px-5 py-3.5 border-b border-white/[0.07] bg-surface-well ${headerClassName}`}
            >
              <div className="flex items-center gap-3 min-w-0">
                {icon ? (
                  <div className="w-7 h-7 rounded-none bg-accent-primary/10 border border-accent-primary/25 flex items-center justify-center text-accent-primary shrink-0">
                    {icon}
                  </div>
                ) : null}
                <div className="min-w-0">
                  {title ? (
                    <h2
                      id={effectiveTitleId}
                      className="text-sm font-semibold text-ink-bright truncate"
                    >
                      {title}
                    </h2>
                  ) : null}
                  {subtitle ? (
                    <div className="text-[11.5px] text-ink-muted truncate mt-0.5">{subtitle}</div>
                  ) : null}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {headerActions}
                {showCloseButton ? (
                  <button
                    type="button"
                    data-testid={closeButtonTestId}
                    onClick={onClose}
                    disabled={!dismissible}
                    aria-label={closeLabel}
                    title={closeLabel}
                    className="w-7 h-7 rounded-none inline-flex items-center justify-center text-ink-muted hover:text-ink-bright hover:bg-white/[0.08] border border-transparent hover:border-white/[0.08] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                  >
                    <X weight="bold" className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>
            </div>
          ) : null)}

        {bodyClassName ? (
          <div className={`flex-1 min-h-0 overflow-y-auto ${bodyClassName}`}>{children}</div>
        ) : (
          children
        )}

        {footer ? (
          <div
            className={`shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-white/[0.07] bg-surface-well ${footerClassName}`}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
