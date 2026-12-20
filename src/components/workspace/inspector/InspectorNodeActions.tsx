import { Trash } from '@phosphor-icons/react';
import type { EditableNode, NodeType } from '../../../domain/nodeToolEngine';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioNumberInput } from '../../ui/StudioNumberInput';

interface InspectorNodeActionsProps {
  selectedNodeIds: string[];
  totalNodesCount: number;
  singleSelectedNode: EditableNode | null;
  onConvertNodesType: (targetType?: NodeType) => void;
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
  onDeleteSelectedNodes,
  onAlignSelectedNodes,
  onUpdateSelectedNodeCoord,
  onAddExtrema,
  onRoundCoordinates,
  onRetractHandles,
}: InspectorNodeActionsProps) {
  const { tr } = useUiLocale();

  return (
    <div
      data-testid="workspace-node-inspector"
      className="space-y-2.5 pb-3 border-b border-line-default"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-accent-primary">
          {tr('Direct Node Editor', 'محرر النقاط')}
        </h3>
        <span className="text-[10px] font-mono tabular-nums text-ink-muted">
          {selectedNodeIds.length > 0
            ? tr(
                `${selectedNodeIds.length} / ${totalNodesCount} selected`,
                `${selectedNodeIds.length} / ${totalNodesCount} محدد`,
              )
            : tr(`${totalNodesCount} nodes`, `${totalNodesCount} نقطة`)}
        </span>
      </div>

      {singleSelectedNode ? (
        <div className="space-y-1.5 pt-0.5">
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
        <div className="text-[11px] text-ink-muted">
          {selectedNodeIds.length > 1
            ? tr(`${selectedNodeIds.length} nodes selected`, `${selectedNodeIds.length} نقاط محددة`)
            : tr('Select a node or double-click a segment', 'اختر نقطة أو انقر مرتين على مسار')}
        </div>
      )}

      <div className="grid grid-cols-2 gap-1">
        <button
          type="button"
          data-testid="node-convert-smooth"
          disabled={selectedNodeIds.length === 0}
          onClick={() => onConvertNodesType('smooth')}
          className="studio-btn h-6 px-2 text-[10.5px] font-semibold rounded-none disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          {tr('Smooth', 'ناعم')}
        </button>
        <button
          type="button"
          data-testid="node-convert-corner"
          disabled={selectedNodeIds.length === 0}
          onClick={() => onConvertNodesType('corner')}
          className="studio-btn h-6 px-2 text-[10.5px] font-semibold rounded-none disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          {tr('Corner', 'زاوية')}
        </button>
        <button
          type="button"
          data-testid="node-align-x"
          disabled={selectedNodeIds.length < 2}
          onClick={() => onAlignSelectedNodes('x')}
          className="studio-btn h-6 px-2 text-[10.5px] font-semibold rounded-none disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          {tr('Align Vertical (X)', 'محاذاة عمودية (X)')}
        </button>
        <button
          type="button"
          data-testid="node-align-y"
          disabled={selectedNodeIds.length < 2}
          onClick={() => onAlignSelectedNodes('y')}
          className="studio-btn h-6 px-2 text-[10.5px] font-semibold rounded-none disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          {tr('Align Horiz (Y)', 'محاذاة أفقية (Y)')}
        </button>
      </div>

      <div className="studio-segmented flex w-full h-6">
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
          {tr('Round Int', 'تقريب')}
        </button>
        <button
          type="button"
          data-testid="node-retract-handles"
          disabled={selectedNodeIds.length === 0}
          onClick={onRetractHandles}
          className="flex-1 h-full px-1 text-[10px] font-semibold text-ink-secondary bg-transparent hover:bg-line-subtle hover:text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer truncate"
        >
          {tr('Retract', 'سحب الأذرع')}
        </button>
      </div>

      <button
        type="button"
        data-testid="node-delete-btn"
        disabled={selectedNodeIds.length === 0}
        onClick={onDeleteSelectedNodes}
        className="studio-btn-danger w-full h-6 px-2 text-[10.5px] rounded-none disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1.5"
      >
        <Trash weight="regular" className="w-3 h-3" />
        <span>
          {selectedNodeIds.length > 1
            ? tr('Delete Selected Nodes', 'حذف النقاط المحددة')
            : tr('Delete Selected Node', 'حذف النقطة المحددة')}
        </span>
      </button>
    </div>
  );
}
