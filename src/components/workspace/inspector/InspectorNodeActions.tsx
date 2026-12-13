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
      className="space-y-2.5 pb-3 border-b border-[#3A3E47]"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#8CC63F]">
          {tr('Direct Node Editor', 'محرر النقاط')}
        </h3>
        <span className="text-[10px] font-mono tabular-nums text-[#8E95A2]">
          {selectedNodeIds.length > 0
            ? tr(
                `${selectedNodeIds.length} / ${totalNodesCount} selected`,
                `${selectedNodeIds.length} / ${totalNodesCount} محدد`,
              )
            : tr(`${totalNodesCount} nodes`, `${totalNodesCount} نقطة`)}
        </span>
      </div>

      {singleSelectedNode ? (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-[10px] text-[#8E95A2]">
            <span dir="ltr" className="font-mono">
              {singleSelectedNode.id}
            </span>
            <span
              dir="ltr"
              className="px-1.5 py-0.5 rounded-none bg-[#1D2817] border border-[#4A6B29] text-[#8CC63F] font-bold uppercase"
            >
              {singleSelectedNode.nodeType}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label htmlFor="node-coord-x" className="block text-[10px] text-[#8E95A2]">
                <span dir="ltr">X (u)</span>
              </label>
              <StudioNumberInput
                id="node-coord-x"
                data-testid="node-coord-x"
                size="sm"
                step={1}
                value={Math.round(singleSelectedNode.x * 100) / 100}
                onChange={(e) => onUpdateSelectedNodeCoord('x', e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="node-coord-y" className="block text-[10px] text-[#8E95A2]">
                <span dir="ltr">Y (u)</span>
              </label>
              <StudioNumberInput
                id="node-coord-y"
                data-testid="node-coord-y"
                size="sm"
                step={1}
                value={Math.round(singleSelectedNode.y * 100) / 100}
                onChange={(e) => onUpdateSelectedNodeCoord('y', e.target.value)}
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="text-[11px] text-[#8E95A2]">
          {selectedNodeIds.length > 1
            ? tr(`${selectedNodeIds.length} nodes selected`, `${selectedNodeIds.length} نقاط محددة`)
            : tr('Select a node or double-click a segment', 'اختر نقطة أو انقر مرتين على مسار')}
        </div>
      )}

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          data-testid="node-convert-smooth"
          disabled={selectedNodeIds.length === 0}
          onClick={() => onConvertNodesType('smooth')}
          className="studio-btn py-1 px-2 text-[11px] font-semibold rounded-none disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          {tr('Smooth', 'ناعم')}
        </button>
        <button
          type="button"
          data-testid="node-convert-corner"
          disabled={selectedNodeIds.length === 0}
          onClick={() => onConvertNodesType('corner')}
          className="studio-btn py-1 px-2 text-[11px] font-semibold rounded-none disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          {tr('Corner', 'زاوية')}
        </button>
        <button
          type="button"
          data-testid="node-align-x"
          disabled={selectedNodeIds.length < 2}
          onClick={() => onAlignSelectedNodes('x')}
          className="studio-btn py-1 px-2 text-[11px] font-semibold rounded-none disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          {tr('Align Vertical (X)', 'محاذاة عمودية (X)')}
        </button>
        <button
          type="button"
          data-testid="node-align-y"
          disabled={selectedNodeIds.length < 2}
          onClick={() => onAlignSelectedNodes('y')}
          className="studio-btn py-1 px-2 text-[11px] font-semibold rounded-none disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          {tr('Align Horiz (Y)', 'محاذاة أفقية (Y)')}
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          data-testid="node-add-extrema"
          onClick={onAddExtrema}
          className="studio-btn py-1 px-1.5 text-[10px] font-semibold text-[#8CC63F] rounded-none cursor-pointer truncate"
        >
          {tr('+Extremes', '+أطراف')}
        </button>
        <button
          type="button"
          data-testid="node-round-coords"
          onClick={onRoundCoordinates}
          className="studio-btn py-1 px-1.5 text-[10px] font-semibold rounded-none cursor-pointer truncate"
        >
          {tr('Round Int', 'تقريب')}
        </button>
        <button
          type="button"
          data-testid="node-retract-handles"
          disabled={selectedNodeIds.length === 0}
          onClick={onRetractHandles}
          className="studio-btn py-1 px-1.5 text-[10px] font-semibold rounded-none disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer truncate"
        >
          {tr('Retract', 'سحب الأذرع')}
        </button>
      </div>

      <button
        type="button"
        data-testid="node-delete-btn"
        disabled={selectedNodeIds.length === 0}
        onClick={onDeleteSelectedNodes}
        className="studio-btn-danger w-full py-1 px-2 text-[11px] rounded-none disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1.5"
      >
        <Trash weight="fill" className="w-3 h-3" />
        <span>
          {selectedNodeIds.length > 1
            ? tr('Delete Selected Nodes', 'حذف النقاط المحددة')
            : tr('Delete Selected Node', 'حذف النقطة المحددة')}
        </span>
      </button>
    </div>
  );
}
