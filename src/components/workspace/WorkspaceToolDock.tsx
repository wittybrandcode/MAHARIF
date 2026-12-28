import {
  ArrowUUpLeft,
  ArrowUUpRight,
  ArrowsOutLineHorizontal,
  BezierCurve,
  Crosshair,
  Cursor,
  Feather,
  Hand,
  PenNib,
  Ruler,
  Scissors,
  Shapes,
} from '@phosphor-icons/react';
import {
  WORKSPACE_TOOL_DOCK_SPEC,
  WORKSPACE_TOOL_GROUPS,
  type WorkspaceToolSpec,
} from '../../domain/workspaceContextModel';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';
import type { ActiveTool } from './workspaceTypes';

interface WorkspaceToolDockProps {
  effectiveTool: ActiveTool;
  showNodes: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onSelectTool: (tool: ActiveTool) => void;
  onToggleNodes: () => void;
  onSelectAnchorTool: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

const TOOL_ARIA_LABELS_EN: Record<ActiveTool, string> = {
  select: 'Select tool',
  pen: 'Pen drawing tool',
  calligraphy: 'Calligraphic nib tool',
  shapes: 'Shape primitives tool',
  nodes: 'Node editing tool',
  width: 'Variable width tool',
  knife: 'Knife slice tool',
  anchor: 'Anchor tool',
  measure: 'Measure caliper tool',
  pan: 'Pan tool',
};

function renderToolIcon(tool: ActiveTool, active: boolean) {
  const weight = active ? 'fill' : 'regular';
  switch (tool) {
    case 'select':
      return <Cursor weight={weight} className="w-4 h-4" />;
    case 'pen':
      return <PenNib weight={weight} className="w-4 h-4" />;
    case 'calligraphy':
      return <Feather weight={weight} className="w-4 h-4" />;
    case 'shapes':
      return <Shapes weight={weight} className="w-4 h-4" />;
    case 'nodes':
      return <BezierCurve weight={weight} className="w-4 h-4" />;
    case 'width':
      return (
        <ArrowsOutLineHorizontal
          weight={active ? 'bold' : 'regular'}
          className="w-4 h-4"
        />
      );
    case 'knife':
      return <Scissors weight={weight} className="w-4 h-4" />;
    case 'anchor':
      return <Crosshair weight={weight} className="w-4 h-4" />;
    case 'measure':
      return <Ruler weight={weight} className="w-4 h-4" />;
    case 'pan':
    default:
      return <Hand weight={weight} className="w-4 h-4" />;
  }
}

export function WorkspaceToolDock({
  effectiveTool,
  showNodes,
  canUndo,
  canRedo,
  onSelectTool,
  onToggleNodes,
  onSelectAnchorTool,
  onUndo,
  onRedo,
}: WorkspaceToolDockProps) {
  const { locale, tr } = useUiLocale();
  const tooltipSide = locale === 'ar' ? 'left' : 'right';

  const toolBtnClass = (active: boolean) =>
    `w-[30px] h-[30px] flex items-center justify-center rounded-none cursor-pointer transition-colors ${
      active
        ? 'bg-accent-primary/[0.15] border border-accent-primary/35 text-accent-soft'
        : 'bg-transparent border border-transparent text-ink-muted hover:bg-white/[0.06] hover:text-ink-bright'
    }`;

  const handleToolClick = (tool: ActiveTool) => {
    if (tool === 'nodes') {
      onToggleNodes();
      return;
    }
    if (tool === 'anchor') {
      onSelectAnchorTool();
      return;
    }
    onSelectTool(tool);
  };

  const renderToolButton = (spec: WorkspaceToolSpec) => {
    const isNodesTool = spec.id === 'nodes';
    const isExactActive = effectiveTool === spec.id;
    const isPressed = isNodesTool ? isExactActive || showNodes : isExactActive;
    const label = locale === 'ar' ? spec.labelAr : spec.labelEn;
    const ariaLabel = locale === 'ar' ? spec.labelAr : TOOL_ARIA_LABELS_EN[spec.id];

    const btnClass = isNodesTool
      ? `w-[30px] h-[30px] flex items-center justify-center rounded-none cursor-pointer transition-colors ${
          isExactActive
            ? 'bg-accent-primary/[0.15] border border-accent-primary/35 text-accent-soft'
            : showNodes
              ? 'bg-accent-primary/[0.09] border border-accent-primary/25 text-accent-primary'
              : 'bg-transparent border border-transparent text-ink-muted hover:bg-white/[0.06] hover:text-ink-bright'
        }`
      : toolBtnClass(isExactActive);

    return (
      <StudioTooltip key={spec.id} label={label} shortcut={spec.shortcut} side={tooltipSide}>
        <button
          type="button"
          data-testid={spec.testId}
          data-tool-id={spec.id}
          onClick={() => handleToolClick(spec.id)}
          aria-label={ariaLabel}
          aria-pressed={isPressed}
          className={btnClass}
        >
          {renderToolIcon(spec.id, isPressed)}
        </button>
      </StudioTooltip>
    );
  };

  return (
    <aside
      aria-label={tr('CAD drawing tools dock', 'شريط أدوات الرسم الجانبي')}
      data-testid="workspace-tool-dock"
      className="w-[40px] shrink-0 bg-surface-well border-e border-white/[0.07] py-2 flex flex-col items-center justify-between gap-2 select-none"
    >
      {/* 4 Logical CAD Stages: Select → Draw → Edit → Measure & Pan */}
      <div className="flex flex-col items-center">
        {WORKSPACE_TOOL_GROUPS.map((group, groupIdx) => {
          const groupTools = WORKSPACE_TOOL_DOCK_SPEC.filter((item) => item.group === group.key);
          return (
            <div key={group.key} className="flex flex-col items-center">
              {groupIdx > 0 && (
                <div className="w-5 h-px bg-white/[0.08] my-1.5" aria-hidden="true" />
              )}
              <div
                role="group"
                data-tool-group={group.key}
                aria-label={locale === 'ar' ? group.labelAr : group.labelEn}
                className="flex flex-col items-center gap-1"
              >
                {groupTools.map(renderToolButton)}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom History Stack */}
      <div className="flex flex-col items-center gap-1 pt-2 border-t border-white/[0.07]">
        <StudioTooltip label={tr('Undo', 'تراجع')} shortcut="Ctrl+Z" side={tooltipSide}>
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo workspace edit"
            className="w-[30px] h-[26px] flex items-center justify-center studio-icon-btn rounded-none disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
          >
            <ArrowUUpLeft weight="bold" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Redo', 'إعادة')} shortcut="Ctrl+Shift+Z" side={tooltipSide}>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo workspace edit"
            className="w-[30px] h-[26px] flex items-center justify-center studio-icon-btn rounded-none disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
          >
            <ArrowUUpRight weight="bold" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>
      </div>
    </aside>
  );
}
