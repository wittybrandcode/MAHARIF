import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { CaretLeft, CaretRight, Check } from '@phosphor-icons/react';
import { computeContextMenuPosition } from '../domain/workspaceEngine';
import { useUiLocale } from '../i18n/uiLocale';

export type ContextMenuEntry =
  | {
      type: 'header';
      label: string;
      badge?: string;
    }
  | {
      type: 'separator';
    }
  | {
      type: 'item';
      id: string;
      label: string;
      icon?: ReactNode;
      shortcut?: string;
      rightValue?: string;
      checked?: boolean;
      danger?: boolean;
      disabled?: boolean;
      onSelect: () => void;
    }
  | {
      type: 'submenu';
      id: string;
      label: string;
      icon?: ReactNode;
      disabled?: boolean;
      items: ContextMenuEntry[];
    };

interface StudioContextMenuProps {
  open: boolean;
  clientX: number;
  clientY: number;
  entries: ContextMenuEntry[];
  onClose: () => void;
  testId?: string;
}

function SubmenuPanel({
  entries,
  onClose,
  openSubmenuLeft,
}: {
  entries: ContextMenuEntry[];
  onClose: () => void;
  openSubmenuLeft: boolean;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [topOffset, setTopOffset] = useState(0);

  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const parent = el.offsetParent as HTMLElement | null;
    if (!parent) return;

    const parentRect = parent.getBoundingClientRect();
    const rect = el.getBoundingClientRect();
    const padding = 8;
    const maxBottom = window.innerHeight - padding;

    let desiredTop = parentRect.top;
    if (desiredTop + rect.height > maxBottom) {
      desiredTop = maxBottom - rect.height;
    }
    if (desiredTop < padding) {
      desiredTop = padding;
    }

    setTopOffset(Math.round(desiredTop - parentRect.top));
  }, [entries]);

  return (
    <div
      ref={panelRef}
      data-testid="workspace-context-submenu"
      style={{ top: `${topOffset}px` }}
      className={`absolute z-[135] w-56 max-h-[calc(100vh-16px)] overflow-y-auto studio-popover-surface py-1 ${
        openSubmenuLeft ? 'right-full mr-1.5' : 'left-full ml-1.5'
      }`}
    >
      <MenuRows
        entries={entries}
        onClose={onClose}
        openSubmenuId={null}
        onOpenSubmenu={() => undefined}
        openSubmenuLeft={openSubmenuLeft}
      />
    </div>
  );
}

function MenuRows({
  entries,
  onClose,
  openSubmenuId,
  onOpenSubmenu,
  openSubmenuLeft,
}: {
  entries: ContextMenuEntry[];
  onClose: () => void;
  openSubmenuId: string | null;
  onOpenSubmenu: (id: string | null) => void;
  openSubmenuLeft: boolean;
}) {
  return (
    <>
      {entries.map((entry, idx) => {
        if (entry.type === 'header') {
          return (
            <div
              key={`hdr_${idx}`}
              className="px-3 py-1.5 flex items-center justify-between gap-3 border-b border-white/[0.07] mb-1 text-[10px] font-mono text-ink-muted select-none"
            >
              <span dir="auto" className="truncate font-semibold text-ink-primary">{entry.label}</span>
              {entry.badge && (
                <span dir="ltr" className="shrink-0 text-ink-secondary tabular-nums">{entry.badge}</span>
              )}
            </div>
          );
        }

        if (entry.type === 'separator') {
          return <div key={`sep_${idx}`} className="my-1 border-t border-white/[0.07]" />;
        }

        if (entry.type === 'submenu') {
          const isSubOpen = openSubmenuId === entry.id && !entry.disabled;
          return (
            <div
              key={entry.id}
              className="relative"
              onMouseEnter={() => {
                if (!entry.disabled) onOpenSubmenu(entry.id);
              }}
            >
              <button
                type="button"
                role="menuitem"
                aria-haspopup="menu"
                aria-expanded={isSubOpen}
                data-testid={`ctx-submenu-${entry.id}`}
                disabled={entry.disabled}
                onClick={() => {
                  if (!entry.disabled) {
                    onOpenSubmenu(isSubOpen ? null : entry.id);
                  }
                }}
                className={`mx-1 w-[calc(100%-8px)] px-2 py-1.5 rounded-none text-start text-xs flex items-center justify-between gap-3 transition-colors ${
                  entry.disabled
                    ? 'text-[#545B68] cursor-not-allowed'
                    : isSubOpen
                      ? 'bg-white/[0.09] text-white cursor-pointer'
                      : 'text-ink-primary hover:bg-white/[0.06] hover:text-white cursor-pointer'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0 text-ink-secondary">
                    {entry.icon ?? null}
                  </span>
                  <span className="truncate">{entry.label}</span>
                </span>
                {openSubmenuLeft ? (
                  <CaretLeft weight="bold" className="w-3 h-3 text-ink-muted shrink-0" />
                ) : (
                  <CaretRight weight="bold" className="w-3 h-3 text-ink-muted shrink-0" />
                )}
              </button>

              {isSubOpen && (
                <SubmenuPanel
                  entries={entry.items}
                  onClose={onClose}
                  openSubmenuLeft={openSubmenuLeft}
                />
              )}
            </div>
          );
        }

        return (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            data-testid={`ctx-item-${entry.id}`}
            disabled={entry.disabled}
            onMouseEnter={() => onOpenSubmenu(null)}
            onClick={() => {
              if (entry.disabled) return;
              entry.onSelect();
              onClose();
            }}
            className={`mx-1 w-[calc(100%-8px)] px-2 py-1.5 rounded-none text-start text-xs flex items-center justify-between gap-3 transition-colors ${
              entry.disabled
                ? 'text-[#545B68] cursor-not-allowed'
                : entry.danger
                  ? 'text-status-danger-soft hover:bg-status-danger/15 hover:text-[#FEE2E2] cursor-pointer'
                  : 'text-ink-primary hover:bg-white/[0.06] hover:text-white cursor-pointer'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <span
                className={`w-3.5 h-3.5 flex items-center justify-center shrink-0 ${
                  entry.disabled
                    ? 'text-[#4B5260]'
                    : entry.danger
                      ? 'text-status-danger'
                      : 'text-ink-secondary'
                }`}
              >
                {entry.checked ? (
                  <Check weight="bold" className="w-3.5 h-3.5 text-accent-primary" />
                ) : (
                  entry.icon ?? null
                )}
              </span>
              <span className="truncate">{entry.label}</span>
            </span>

            {(entry.shortcut || entry.rightValue) && (
              <span dir="ltr" className="shrink-0 flex items-center gap-1.5">
                {entry.rightValue && (
                  <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                    {entry.rightValue}
                  </span>
                )}
                {entry.shortcut && (
                  <kbd className="px-1.5 py-0.5 bg-surface-input border border-white/[0.09] rounded-none text-[10px] font-mono text-ink-secondary">
                    {entry.shortcut}
                  </kbd>
                )}
              </span>
            )}
          </button>
        );
      })}
    </>
  );
}

export function StudioContextMenu({
  open,
  clientX,
  clientY,
  entries,
  onClose,
  testId = 'workspace-context-menu',
}: StudioContextMenuProps) {
  const { locale } = useUiLocale();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [openSubmenuId, setOpenSubmenuId] = useState<string | null>(null);
  const [pos, setPos] = useState(() => ({
    left: clientX,
    top: clientY,
    openSubmenuLeft: false,
  }));

  useEffect(() => {
    setOpenSubmenuId(null);
  }, [clientX, clientY, open]);

  useLayoutEffect(() => {
    if (!open || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    setPos(
      computeContextMenuPosition({
        clientX,
        clientY,
        menuWidth: rect.width || 240,
        menuHeight: rect.height || 260,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        submenuWidth: 230,
        isRtl: locale === 'ar',
      }),
    );
  }, [open, clientX, clientY, entries, locale]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && e.target instanceof Node && !menuRef.current.contains(e.target)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const handleDismiss = () => onClose();

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleDismiss);
    window.addEventListener('blur', handleDismiss);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('blur', handleDismiss);
    };
  }, [open, onClose]);

  if (!open || entries.length === 0 || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-testid={testId}
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className="fixed z-[130] w-60 studio-popover-surface py-1 select-none"
    >
      <MenuRows
        entries={entries}
        onClose={onClose}
        openSubmenuId={openSubmenuId}
        onOpenSubmenu={setOpenSubmenuId}
        openSubmenuLeft={pos.openSubmenuLeft}
      />
    </div>,
    document.body,
  );
}
