import { CornersIn } from '@phosphor-icons/react';
import {
  WORKSPACE_TOOL_DOCK_SPEC,
  type WorkspaceToolId,
} from '../../domain/workspaceContextModel';
import { useUiLocale } from '../../i18n/uiLocale';

interface WorkspaceFocusHudProps {
  effectiveTool: WorkspaceToolId;
  onExitFocus: () => void;
}

export function WorkspaceFocusHud({
  effectiveTool,
  onExitFocus,
}: WorkspaceFocusHudProps) {
  const { locale, tr } = useUiLocale();
  const activeToolSpec =
    WORKSPACE_TOOL_DOCK_SPEC.find((t) => t.id === effectiveTool) ?? WORKSPACE_TOOL_DOCK_SPEC[0];
  const focusToolTitle = locale === 'ar' ? activeToolSpec.labelAr : activeToolSpec.labelEn;

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-testid="workspace-focus-hud"
      className="absolute top-2.5 end-2.5 z-30 flex items-center gap-1.5 bg-surface-well/95 backdrop-blur-sm border border-white/[0.11] px-2 h-[28px] shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
    >
      <span className="text-[10.5px] font-medium text-ink-secondary whitespace-nowrap">
        {focusToolTitle}
      </span>
      <span
        dir="ltr"
        className="px-1 py-0.5 text-[9.5px] font-mono text-accent-soft bg-accent-primary/[0.12] border border-accent-primary/25"
      >
        {activeToolSpec.shortcut}
      </span>
      <span className="w-px h-3.5 bg-white/[0.1]" aria-hidden="true" />
      <button
        type="button"
        data-testid="workspace-focus-exit-btn"
        onClick={onExitFocus}
        aria-label={tr('Exit Focus Mode (Tab)', 'إنهاء وضع التركيز (Tab)')}
        className="h-[20px] px-1.5 inline-flex items-center gap-1 text-[10.5px] font-medium text-ink-bright hover:bg-white/[0.08] transition-colors cursor-pointer whitespace-nowrap"
      >
        <CornersIn weight="bold" className="w-3 h-3 text-accent-primary" />
        <span>{tr('Exit Focus', 'إنهاء التركيز')}</span>
        <kbd
          dir="ltr"
          className="px-1 text-[9px] font-mono text-ink-muted bg-surface-input border border-white/[0.1]"
        >
          Tab
        </kbd>
      </button>
    </div>
  );
}
