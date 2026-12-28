import { Trash } from '@phosphor-icons/react';
import type { EditableNode, NodeType } from '../../../domain/nodeToolEngine';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioNumberInput } from '../../ui/StudioNumberInput';

interface InspectorNodeActionsProps {
  selectedNodeIds: string[];
  totalNodesCount: number;
  singleSelectedNode: EditableNode | null;
  onConvertNodesType: (targetType?: NodeType) => void;
  onBalanceHandles?: () => void;
  onDeleteSelectedNodes: () => void;
  onAlignSelectedNodes: (axis: 'x' | 'y') => void;
  onUpdateSelectedNodeCoord: (axis: 'x' | 'y', raw: string) => void;
  onAddExtrema: () => void;
  onRoundCoordinates: () => void;
  onRetractHandles: () => void;
}

export function InspectorNodeActions({
  selectedNodeIds,
  totalNodesCount,
  singleSelectedNode,
  onConvertNodesType,
  onBalanceHandles,
  onDeleteSelectedNodes,
  onAlignSelectedNodes,
  onUpdateSelectedNodeCoord,
  onAddExtrema,
  onRoundCoordinates,
  onRetractHandles,
}: InspectorNodeActionsProps) {
  const { tr } = useUiLocale();

  const handleSetSymmetric = () => {
    onConvertNodesType('smooth');
    onBalanceHandles?.();
  };

  return (
    <div
      data-testid="workspace-node-inspector"
      className="space-y-3 pb-3 border-b border-white/[0.08]"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-accent-primary">
          {tr('Bezier Nodes', 'خصائص العقد')}
        </h3>
        <span dir="ltr" className="text-[10px] font-mono tabular-nums text-ink-muted">
          {selectedNodeIds.length > 0
            ? `${selectedNodeIds.length} / ${totalNodesCount}`
            : tr(`${totalNodesCount} nodes`, `${totalNodesCount} نقطة`)}
        </span>
      </div>

      {/* Node Coordinates */}
      {singleSelectedNode ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] text-ink-muted">
            <span dir="ltr" className="font-mono">
              {singleSelectedNode.id}
            </span>
            <span
              dir="ltr"
              className="px-1.5 py-0.5 rounded-none bg-accent-surface border border-accent-border text-accent-primary font-bold uppercase text-[9.5px]"
            >
              {singleSelectedNode.nodeType}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <StudioNumberInput
              id="node-coord-x"
              data-testid="node-coord-x"
              aria-label="X (u)"
              size="xs"
              prefix="X"
              unit="u"
              step={1}
              value={Math.round(singleSelectedNode.x * 100) / 100}
              onChange={(e) => onUpdateSelectedNodeCoord('x', e.target.value)}
            />
            <StudioNumberInput
              id="node-coord-y"
              data-testid="node-coord-y"
              aria-label="Y (u)"
              size="xs"
              prefix="Y"
              unit="u"
              step={1}
              value={Math.round(singleSelectedNode.y * 100) / 100}
              onChange={(e) => onUpdateSelectedNodeCoord('y', e.target.value)}
            />
          </div>
        </div>
      ) : (
        <div className="px-2 py-1.5 bg-surface-well border border-white/[0.06] text-[11px] text-ink-muted">
          {selectedNodeIds.length > 1
            ? tr(`${selectedNodeIds.length} nodes selected`, `${selectedNodeIds.length} عقد محددة`)
            : tr('Select a node or double-click a segment', 'اختر عقدة أو انقر مرتين على مسار')}
        </div>
      )}

      {/* 3-Way Node Type: Corner / Smooth / Symmetric */}
      <div className="space-y-1">
        <span className="block text-[10px] text-ink-muted">
          {tr('Node Type', 'نوع العقدة')}
        </span>
        <div className="studio-segmented grid grid-cols-3 h-6 p-[2px] gap-[2px]">
          <button
            type="button"
            data-testid="node-convert-corner"
            disabled={selectedNodeIds.length === 0}
            onClick={() => onConvertNodesType('corner')}
            className={`h-full rounded-none text-[10.5px] font-medium cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors ${
              singleSelectedNode?.nodeType === 'corner'
                ? 'bg-surface-elevated text-ink-bright font-semibold'
                : 'bg-transparent text-ink-secondary hover:text-ink-bright hover:bg-white/[0.05]'
            }`}
          >
            {tr('Corner', 'زاوية')}
          </button>
          <button
            type="button"
            data-testid="node-convert-smooth"
            disabled={selectedNodeIds.length === 0}
            onClick={() => onConvertNodesType('smooth')}
            className={`h-full rounded-none text-[10.5px] font-medium cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors ${
              singleSelectedNode?.nodeType === 'smooth'
                ? 'bg-surface-elevated text-ink-bright font-semibold'
                : 'bg-transparent text-ink-secondary hover:text-ink-bright hover:bg-white/[0.05]'
            }`}
          >
            {tr('Smooth', 'سلسة')}
          </button>
          <button
            type="button"
            data-testid="node-convert-symmetric"
            disabled={selectedNodeIds.length === 0}
            onClick={handleSetSymmetric}
            className="h-full rounded-none text-[10.5px] font-medium cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors bg-transparent text-ink-secondary hover:text-accent-soft hover:bg-white/[0.05]"
          >
            {tr('Symmetric', 'متماثلة')}
          </button>
        </div>
      </div>

      {/* Node Alignment */}
      <div className="space-y-1">
        <span className="block text-[10px] text-ink-muted">
          {tr('Align Nodes', 'محاذاة العقد')}
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="node-align-x"
            disabled={selectedNodeIds.length < 2}
            onClick={() => onAlignSelectedNodes('x')}
            className="studio-btn h-6 px-2 text-[10.5px] font-medium rounded-none disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            {tr('Align X', 'محاذاة عمودية')}
          </button>
          <button
            type="button"
            data-testid="node-align-y"
            disabled={selectedNodeIds.length < 2}
            onClick={() => onAlignSelectedNodes('y')}
            className="studio-btn h-6 px-2 text-[10.5px] font-medium rounded-none disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            {tr('Align Y', 'محاذاة أفقية')}
          </button>
        </div>
      </div>

      {/* Compact Curve Hygiene & Delete */}
      <div className="flex items-center gap-1 pt-0.5">
        <div className="studio-segmented flex flex-1 h-6">
          <button
            type="button"
            data-testid="node-add-extrema"
            onClick={onAddExtrema}
            className="flex-1 h-full px-1 text-[10px] font-semibold text-accent-primary bg-transparent hover:bg-line-subtle cursor-pointer truncate"
          >
            {tr('+Extremes', '+أطراف')}
          </button>
          <button
            type="button"
            data-testid="node-round-coords"
            onClick={onRoundCoordinates}
            className="flex-1 h-full px-1 text-[10px] font-semibold text-ink-secondary bg-transparent hover:bg-line-subtle hover:text-white cursor-pointer truncate"
          >
            {tr('Round', 'تقريب')}
          </button>
          <button
            type="button"
            data-testid="node-retract-handles"
            disabled={selectedNodeIds.length === 0}
            onClick={onRetractHandles}
            className="flex-1 h-full px-1 text-[10px] font-semibold text-ink-secondary bg-transparent hover:bg-line-subtle hover:text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer truncate"
          >
            {tr('Retract', 'سحب')}
          </button>
        </div>

        <button
          type="button"
          data-testid="node-delete-btn"
          disabled={selectedNodeIds.length === 0}
          onClick={onDeleteSelectedNodes}
          aria-label={tr('Delete Selected Node', 'حذف العقدة المحددة')}
          title={tr('Delete Selected Node (Del)', 'حذف العقدة المحددة (Del)')}
          className="studio-btn-danger w-6 h-6 shrink-0 rounded-none disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center"
        >
          <Trash weight="regular" className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}
