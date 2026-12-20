import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  ArrowsOutLineHorizontal,
  BezierCurve,
  Copy,
  FlipHorizontal,
  FlipVertical,
  Trash,
} from '@phosphor-icons/react';
import { useUiLocale } from '../../../../i18n/uiLocale';

export interface SelectObjectsHudBarProps {
  selectedObjectIdsCount: number;
  selectionHasLiveSpine: boolean;
  onDuplicateSelectedObjects?: () => void;
  onDeleteSelectedObjects?: () => void;
  onFlipSelectedObjects?: (axis: 'horizontal' | 'vertical') => void;
  onAlignSelectedObjects?: (
    alignment: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom',
  ) => void;
  onEditSelectedObjectNodes?: () => void;
  onActivateWidthToolFromSelection?: () => void;
}

export function SelectObjectsHudBar({
  selectedObjectIdsCount,
  selectionHasLiveSpine,
  onDuplicateSelectedObjects,
  onDeleteSelectedObjects,
  onFlipSelectedObjects,
  onAlignSelectedObjects,
  onEditSelectedObjectNodes,
  onActivateWidthToolFromSelection,
}: SelectObjectsHudBarProps) {
  const { tr } = useUiLocale();

  return (
    <div data-testid="select-objects-toolbar" className="inline-flex items-center gap-1">
      <span
        data-testid="select-objects-count"
        className="px-1.5 py-0.5 text-[10px] font-mono font-semibold text-accent-soft bg-accent-surface border border-[#446326]"
      >
        {selectedObjectIdsCount} {tr('selected', 'محدد')}
      </span>
      {onDuplicateSelectedObjects && (
        <button
          type="button"
          data-testid="select-action-duplicate"
          aria-label={tr('Duplicate selected (Ctrl+D)', 'استنساخ المحدد (Ctrl+D)')}
          title={tr('Duplicate (Ctrl+D or Ctrl+Drag)', 'استنساخ (Ctrl+D أو Ctrl+سحب)')}
          onClick={onDuplicateSelectedObjects}
          className="inline-flex items-center gap-1 px-2 py-0.5 studio-btn rounded-none cursor-pointer"
        >
          <Copy weight="fill" className="w-3 h-3" />
          <span>{tr('Clone', 'استنساخ')}</span>
        </button>
      )}
      {onFlipSelectedObjects && (
        <>
          <button
            type="button"
            data-testid="select-action-flip-h"
            aria-label={tr('Flip Horizontal', 'قلب أفقي')}
            title={tr('Flip Horizontal', 'قلب أفقي')}
            onClick={() => onFlipSelectedObjects('horizontal')}
            className="inline-flex items-center px-1.5 py-0.5 studio-btn rounded-none cursor-pointer"
          >
            <FlipHorizontal weight="fill" className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="select-action-flip-v"
            aria-label={tr('Flip Vertical', 'قلب عمودي')}
            title={tr('Flip Vertical', 'قلب عمودي')}
            onClick={() => onFlipSelectedObjects('vertical')}
            className="inline-flex items-center px-1.5 py-0.5 studio-btn rounded-none cursor-pointer"
          >
            <FlipVertical weight="fill" className="w-3.5 h-3.5" />
          </button>
        </>
      )}
      {selectedObjectIdsCount >= 2 && onAlignSelectedObjects && (
        <>
          <span className="w-px h-3.5 bg-line-default mx-0.5" />
          <button
            type="button"
            data-testid="select-action-align-cx"
            aria-label={tr('Align Centers Horizontal', 'توسيط أفقي')}
            title={tr('Align Centers Horizontal', 'توسيط أفقي')}
            onClick={() => onAlignSelectedObjects('centerX')}
            className="inline-flex items-center px-1.5 py-0.5 studio-btn rounded-none cursor-pointer"
          >
            <AlignCenterHorizontal weight="fill" className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="select-action-align-cy"
            aria-label={tr('Align Centers Vertical', 'توسيط عمودي')}
            title={tr('Align Centers Vertical', 'توسيط عمودي')}
            onClick={() => onAlignSelectedObjects('centerY')}
            className="inline-flex items-center px-1.5 py-0.5 studio-btn rounded-none cursor-pointer"
          >
            <AlignCenterVertical weight="fill" className="w-3.5 h-3.5" />
          </button>
        </>
      )}
      <span className="w-px h-3.5 bg-line-default mx-0.5" />
      {onEditSelectedObjectNodes && (
        <button
          type="button"
          data-testid="select-action-edit-nodes"
          onClick={onEditSelectedObjectNodes}
          className="inline-flex items-center gap-1 px-2 py-0.5 studio-btn rounded-none cursor-pointer"
        >
          <BezierCurve weight="fill" className="w-3 h-3 text-accent-primary" />
          <span>{tr('Nodes', 'العقد')}</span>
        </button>
      )}
      {selectionHasLiveSpine && onActivateWidthToolFromSelection && (
        <button
          type="button"
          data-testid="select-action-width-tool"
          onClick={onActivateWidthToolFromSelection}
          className="inline-flex items-center gap-1 px-2 py-0.5 studio-btn rounded-none cursor-pointer"
        >
          <ArrowsOutLineHorizontal weight="bold" className="w-3 h-3 text-status-info" />
          <span>{tr('Width', 'السُمك')}</span>
        </button>
      )}
      {onDeleteSelectedObjects && (
        <button
          type="button"
          data-testid="select-action-delete"
          aria-label={tr('Delete selected (Del)', 'حذف المحدد (Del)')}
          title={tr('Delete (Del)', 'حذف (Del)')}
          onClick={onDeleteSelectedObjects}
          className="inline-flex items-center gap-1 px-2 py-0.5 studio-btn hover:border-red-500/60 hover:text-red-300 rounded-none cursor-pointer"
        >
          <Trash weight="fill" className="w-3 h-3" />
          <span>{tr('Delete', 'حذف')}</span>
        </button>
      )}
      <span className="hidden lg:inline-block px-1.5 text-[10px] text-ink-muted border-s border-line-default ms-0.5">
        {tr(
          'Ctrl+Drag: Clone · Shift: Axis · Dbl-click: Nodes',
          'Ctrl+سحب: استنساخ · Shift: محور · نقرتين: عقد',
        )}
      </span>
    </div>
  );
}
