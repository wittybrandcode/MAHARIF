import {
  AlignCenterHorizontalSimple,
  AlignCenterVerticalSimple,
  Circle,
  LineSegments,
  Scales,
  Square,
  Trash,
} from '@phosphor-icons/react';
import type { NodeType } from '../../../domain/nodeToolEngine';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioTooltip } from '../../StudioTooltip';
import { segIconBtn } from './ContextualSharedGroups';

interface ContextualNodeOpsGroupProps {
  selectedNodeCount: number;
  contourCount?: number;
  onConvertNodesType?: (targetType?: NodeType) => void;
  onAlignSelectedNodes?: (axis: 'x' | 'y') => void;
  onBalanceHandles?: () => void;
  onRetractHandles?: () => void;
  onDeleteSelectedNodes?: () => void;
}

export function ContextualNodeOpsGroup({
  selectedNodeCount,
  contourCount = 0,
  onConvertNodesType,
  onAlignSelectedNodes,
  onBalanceHandles,
  onRetractHandles,
  onDeleteSelectedNodes,
}: ContextualNodeOpsGroupProps) {
  const { tr } = useUiLocale();

  return (
    <div
      dir="ltr"
      role="group"
      data-testid="workspace-toolbar-node-ops"
      aria-label={tr('Direct node operations', 'عمليات العقد المباشرة')}
      className="studio-segmented h-[22px] shrink-0"
    >
      {onConvertNodesType && (
        <>
          <StudioTooltip label={tr('Convert Selected Nodes to Smooth', 'تحويل العقد المحددة إلى ناعم')} side="bottom">
            <button
              type="button"
              data-testid="toolbar-node-smooth"
              disabled={selectedNodeCount === 0}
              onClick={() => onConvertNodesType('smooth')}
              aria-label={tr('Smooth Node', 'عقدة ناعمة')}
              className={segIconBtn(false)}
            >
              <Circle weight="regular" className="w-[12px] h-[12px]" />
            </button>
          </StudioTooltip>

          <StudioTooltip label={tr('Convert Selected Nodes to Corner', 'تحويل العقد المحددة إلى زاوية')} side="bottom">
            <button
              type="button"
              data-testid="toolbar-node-corner"
              disabled={selectedNodeCount === 0}
              onClick={() => onConvertNodesType('corner')}
              aria-label={tr('Corner Node', 'عقدة زاوية')}
              className={segIconBtn(false)}
            >
              <Square weight="regular" className="w-[12px] h-[12px]" />
            </button>
          </StudioTooltip>
        </>
      )}

      {onAlignSelectedNodes && (
        <>
          <StudioTooltip label={tr('Align Selected Nodes Vertically (X)', 'محاذاة العقد المحددة عموديًا (X)')} side="bottom">
            <button
              type="button"
              data-testid="toolbar-node-align-x"
              disabled={selectedNodeCount < 2}
              onClick={() => onAlignSelectedNodes('x')}
              aria-label={tr('Align Nodes Vertically', 'محاذاة العقد عموديًا')}
              className={segIconBtn(false)}
            >
              <AlignCenterHorizontalSimple weight="regular" className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>

          <StudioTooltip label={tr('Align Selected Nodes Horizontally (Y)', 'محاذاة العقد المحددة أفقيًا (Y)')} side="bottom">
            <button
              type="button"
              data-testid="toolbar-node-align-y"
              disabled={selectedNodeCount < 2}
              onClick={() => onAlignSelectedNodes('y')}
              aria-label={tr('Align Nodes Horizontally', 'محاذاة العقد أفقيًا')}
              className={segIconBtn(false)}
            >
              <AlignCenterVerticalSimple weight="regular" className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>
        </>
      )}

      {onBalanceHandles && (
        <StudioTooltip
          label={
            selectedNodeCount > 0
              ? tr('Balance & Harmonize Selected Handles', 'موازنة وتناغم أذرع العقد المحددة')
              : tr('Balance & Harmonize All Curve Handles', 'موازنة وتناغم جميع أذرع المنحنيات')
          }
          side="bottom"
        >
          <button
            type="button"
            data-testid="toolbar-node-balance"
            disabled={selectedNodeCount === 0 && contourCount === 0}
            onClick={onBalanceHandles}
            aria-label={tr('Balance Handles', 'موازنة الأذرع')}
            className={segIconBtn(false)}
          >
            <Scales weight="regular" className="w-[13px] h-[13px]" />
          </button>
        </StudioTooltip>
      )}

      {onRetractHandles && (
        <StudioTooltip label={tr('Retract Handles to Corner', 'سحب الأذرع للداخل')} side="bottom">
          <button
            type="button"
            data-testid="toolbar-node-retract"
            disabled={selectedNodeCount === 0}
            onClick={onRetractHandles}
            aria-label={tr('Retract Handles', 'سحب الأذرع')}
            className={segIconBtn(false)}
          >
            <LineSegments weight="regular" className="w-[13px] h-[13px]" />
          </button>
        </StudioTooltip>
      )}

      {onDeleteSelectedNodes && (
        <StudioTooltip label={tr('Delete Selected Nodes', 'حذف العقد المحددة')} shortcut="Del" side="bottom">
          <button
            type="button"
            data-testid="toolbar-node-delete"
            disabled={selectedNodeCount === 0}
            onClick={onDeleteSelectedNodes}
            aria-label={tr('Delete Selected Nodes', 'حذف العقد المحددة')}
            className="w-[22px] h-full shrink-0 flex items-center justify-center transition-colors cursor-pointer bg-transparent text-ink-secondary hover:bg-status-danger-surface hover:text-status-danger-soft disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-ink-secondary"
          >
            <Trash weight="regular" className="w-[13px] h-[13px]" />
          </button>
        </StudioTooltip>
      )}
    </div>
  );
}
