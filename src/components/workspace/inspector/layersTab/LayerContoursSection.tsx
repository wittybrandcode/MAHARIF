import { useState, type DragEvent } from 'react';
import {
  ArrowDown,
  ArrowsClockwise,
  ArrowUp,
  CaretDown,
  CaretRight,
  Compass,
  Copy,
  DotsSixVertical,
  Eye,
  EyeSlash,
  FolderSimple,
  Lock,
  LockOpen,
  PencilSimple,
  Shapes,
  Trash,
} from '@phosphor-icons/react';
import {
  computeContourWindingInfo,
  getContourLayerMeta,
} from '../../../../domain/glyphLayers';
import type { EditableContour } from '../../../../domain/nodeToolEngine';
import type { ContourLayerMeta } from '../../../../domain/types';
import { useUiLocale } from '../../../../i18n/uiLocale';

interface LayerContoursSectionProps {
  contours: EditableContour[];
  selectedNodeIds: string[];
  open: boolean;
  onToggleOpen: () => void;
  onSelectContourNodes: (contourId: string, additive: boolean) => void;
  onUpdateContourMeta: (
    contourId: string,
    patch: Partial<Pick<ContourLayerMeta, 'name' | 'visible' | 'locked' | 'exportable'>>,
  ) => void;
  onSoloContour: (contourId: string) => void;
  onBatchContourLayers: (
    patch: Partial<Pick<ContourLayerMeta, 'visible' | 'locked' | 'exportable'>>,
  ) => void;
  onReorderContour: (contourId: string, direction: -1 | 1) => void;
  onMoveContourToIndex?: (sourceContourId: string, targetIndex: number) => void;
  onGroupContours?: (contourIds: string[], groupName?: string) => void;
  onUngroupContours?: (groupId: string) => void;
  onReverseSingleContour: (contourId: string) => void;
  onDuplicateSingleContour: (contourId: string) => void;
  onDeleteSingleContour: (contourId: string) => void;
}

export function LayerContoursSection({
  contours,
  selectedNodeIds,
  open,
  onToggleOpen,
  onSelectContourNodes,
  onUpdateContourMeta,
  onSoloContour,
  onBatchContourLayers,
  onReorderContour,
  onMoveContourToIndex,
  onGroupContours,
  onUngroupContours,
  onReverseSingleContour,
  onDuplicateSingleContour,
  onDeleteSingleContour,
}: LayerContoursSectionProps) {
  const { tr } = useUiLocale();
  const [renamingContourId, setRenamingContourId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [draggedContourId, setDraggedContourId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    index: number;
    position: 'before' | 'after';
  } | null>(null);

  const selectedNodeSet = new Set(selectedNodeIds);
  const selectedContourIds = contours
    .filter((c) => c.nodes.some((n) => selectedNodeSet.has(n.id)))
    .map((c) => c.id);
  const anyContourHidden = contours.some((c, i) => !getContourLayerMeta(c, i).visible);
  const anyContourLocked = contours.some((c, i) => getContourLayerMeta(c, i).locked);
  const constructionCount = contours.filter(
    (c, i) => !getContourLayerMeta(c, i).exportable,
  ).length;

  const handleContourDragStart = (e: DragEvent<HTMLDivElement>, contourId: string) => {
    setDraggedContourId(contourId);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', contourId);
    } catch {
      // Ignore restricted dataTransfer in synthetic environments
    }
  };

  const handleContourDragOver = (e: DragEvent<HTMLDivElement>, idx: number) => {
    if (!draggedContourId && !e.dataTransfer.types.includes('text/plain')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const rect = e.currentTarget.getBoundingClientRect();
    const position: 'before' | 'after' =
      e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
    setDropIndicator((prev) =>
      prev && prev.index === idx && prev.position === position ? prev : { index: idx, position },
    );
  };

  const handleContourDrop = (e: DragEvent<HTMLDivElement>, idx: number) => {
    e.preventDefault();
    const sourceId = draggedContourId || e.dataTransfer.getData('text/plain');
    const position = dropIndicator?.index === idx ? dropIndicator.position : 'after';
    setDraggedContourId(null);
    setDropIndicator(null);
    if (!sourceId || !onMoveContourToIndex) return;
    const sourceIdx = contours.findIndex((c) => c.id === sourceId);
    if (sourceIdx === -1) return;
    const rawTarget = position === 'before' ? idx : idx + 1;
    const targetIdx = sourceIdx < rawTarget ? rawTarget - 1 : rawTarget;
    if (targetIdx !== sourceIdx) {
      onMoveContourToIndex(sourceId, targetIdx);
    }
  };

  const handleContourDragEnd = () => {
    setDraggedContourId(null);
    setDropIndicator(null);
  };

  const commitRename = (contourId: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onUpdateContourMeta(contourId, { name: trimmed });
    }
    setRenamingContourId(null);
    setRenameDraft('');
  };

  return (
    <section
      data-testid="layers-section-contours"
      className="border border-line-default bg-surface-panel"
    >
      <div className="px-2 py-1.5 bg-surface-raised flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={onToggleOpen}
          className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-primary cursor-pointer min-w-0"
        >
          {open ? (
            <CaretDown weight="bold" className="w-3 h-3 text-ink-muted shrink-0" />
          ) : (
            <CaretRight weight="bold" className="w-3 h-3 text-ink-muted shrink-0" />
          )}
          <Shapes weight="fill" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
          <span className="truncate">{tr('Contours', 'المسارات')}</span>
          <span className="font-mono text-[10px] text-ink-muted">({contours.length})</span>
        </button>
        <div className="flex items-center gap-1 shrink-0">
          {selectedContourIds.length >= 2 && onGroupContours && (
            <button
              type="button"
              data-testid="layers-group-selected"
              onClick={() => onGroupContours(selectedContourIds)}
              title={tr('Group selected contours', 'تجميع المسارات المحددة')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] studio-btn rounded-none cursor-pointer text-status-info"
            >
              <FolderSimple weight="fill" className="w-3 h-3" />
              {tr(`Group (${selectedContourIds.length})`, `تجميع (${selectedContourIds.length})`)}
            </button>
          )}
          {anyContourHidden && (
            <button
              type="button"
              data-testid="layers-show-all-contours"
              onClick={() => onBatchContourLayers({ visible: true })}
              className="px-1.5 py-0.5 text-[10px] studio-btn rounded-none cursor-pointer text-accent-primary"
            >
              {tr('Show all', 'إظهار الكل')}
            </button>
          )}
          {anyContourLocked && (
            <button
              type="button"
              data-testid="layers-unlock-all-contours"
              onClick={() => onBatchContourLayers({ locked: false })}
              className="px-1.5 py-0.5 text-[10px] studio-btn rounded-none cursor-pointer text-status-warn"
            >
              {tr('Unlock', 'فتح الكل')}
            </button>
          )}
        </div>
      </div>

      {open && (
        <div className="divide-y divide-line-subtle">
          {contours.length === 0 ? (
            <div className="px-2.5 py-2.5 text-[11px] text-ink-muted">
              {tr('No contours yet.', 'لا توجد مسارات بعد.')}
            </div>
          ) : (
            contours.map((contour, idx) => {
              const meta = getContourLayerMeta(contour, idx);
              const winding = computeContourWindingInfo(contour);
              const isSelectedContour = contour.nodes.some((n) => selectedNodeSet.has(n.id));
              const isRenaming = renamingContourId === contour.id;
              const isSoloActive =
                contours.length > 1 &&
                meta.visible &&
                contours.every((c, j) =>
                  c.id === contour.id ? true : !getContourLayerMeta(c, j).visible,
                );

              const isDragged = draggedContourId === contour.id;
              const isDropBefore =
                dropIndicator?.index === idx && dropIndicator.position === 'before';
              const isDropAfter =
                dropIndicator?.index === idx && dropIndicator.position === 'after';
              const canDragReorder = contours.length > 1 && !isRenaming && Boolean(onMoveContourToIndex);
              const windingLabel = !meta.exportable
                ? tr('Helper (no export)', 'مساعد (بلا تصدير)')
                : `${winding.role === 'fill' ? tr('Fill', 'ملء') : tr('Hole', 'تفريغ')} · ${winding.orientation.toUpperCase()}`;

              return (
                <div
                  key={contour.id}
                  data-testid={`layer-contour-row-${idx}`}
                  data-contour-id={contour.id}
                  draggable={canDragReorder}
                  onDragStart={canDragReorder ? (e) => handleContourDragStart(e, contour.id) : undefined}
                  onDragOver={canDragReorder ? (e) => handleContourDragOver(e, idx) : undefined}
                  onDrop={canDragReorder ? (e) => handleContourDrop(e, idx) : undefined}
                  onDragEnd={canDragReorder ? handleContourDragEnd : undefined}
                  className={`transition-colors ${
                    isDropBefore ? 'border-t-2 border-t-accent-primary' : ''
                  } ${isDropAfter ? 'border-b-2 border-b-accent-primary' : ''} ${
                    isDragged
                      ? 'opacity-45 bg-[#2A2F3A]'
                      : isSelectedContour
                        ? 'bg-accent-primary/12'
                        : !meta.visible
                          ? 'opacity-50 bg-surface-panel'
                          : 'hover:bg-surface-raised'
                  }`}
                >
                  <div className="px-1.5 py-1 flex items-center gap-1 min-w-0 flex-nowrap">
                    {canDragReorder && (
                      <span
                        data-testid={`layer-contour-drag-${idx}`}
                        title={tr('Drag to reorder', 'اسحب لإعادة الترتيب')}
                        className="text-[#5C6370] hover:text-ink-secondary cursor-grab active:cursor-grabbing shrink-0"
                      >
                        <DotsSixVertical weight="bold" className="w-3 h-3" />
                      </span>
                    )}
                    <button
                      type="button"
                      data-testid={`layer-contour-select-${idx}`}
                      disabled={!meta.visible || meta.locked}
                      onClick={(e) => onSelectContourNodes(contour.id, e.shiftKey)}
                      onDoubleClick={() => {
                        setRenamingContourId(contour.id);
                        setRenameDraft(meta.name);
                      }}
                      title={
                        meta.locked
                          ? `${meta.name} · ${windingLabel} · ${contour.nodes.length}n (${tr('Locked', 'مقفل')})`
                          : `${meta.name} · ${windingLabel} · ${contour.nodes.length}n — ${tr('Click to select · Double-click to rename', 'اضغط للتحديد · نقر مزدوج للتسمية')}`
                      }
                      className="flex items-center gap-1.5 min-w-0 flex-1 text-start cursor-pointer disabled:cursor-default"
                    >
                      <span
                        className={`w-2 h-2 shrink-0 border ${
                          !meta.exportable
                            ? 'border-status-info border-dashed bg-status-info/25'
                            : winding.role === 'fill'
                              ? 'border-accent-primary bg-accent-primary'
                              : 'border-ink-secondary bg-transparent'
                        }`}
                      />
                      {isRenaming ? (
                        <input
                          type="text"
                          autoFocus
                          data-testid={`layer-contour-rename-input-${idx}`}
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={() => commitRename(contour.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(contour.id);
                            if (e.key === 'Escape') {
                              setRenamingContourId(null);
                              setRenameDraft('');
                            }
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="w-full px-1 py-0.5 text-[11px] bg-surface-base border border-accent-primary text-ink-primary outline-none"
                        />
                      ) : (
                        <span
                          className={`truncate text-[11px] font-medium ${
                            !meta.exportable
                              ? 'text-status-info'
                              : isSelectedContour
                                ? 'text-white'
                                : 'text-ink-primary'
                          }`}
                        >
                          {meta.name}
                        </span>
                      )}
                    </button>

                    {!isRenaming && (
                      <div
                        data-testid={`layer-contour-actions-${idx}`}
                        className="flex items-center gap-0 shrink-0 flex-nowrap"
                      >
                        <button
                          type="button"
                          data-testid={`layer-contour-exportable-${idx}`}
                          title={
                            meta.exportable
                              ? tr('Make non-exportable helper', 'تحويل لشكل إنشائي (لا يُصدّر)')
                              : tr('Restore to exportable outline', 'إرجاع كمسار قابل للتصدير')
                          }
                          onClick={() =>
                            onUpdateContourMeta(contour.id, { exportable: !meta.exportable })
                          }
                          className={`w-[18px] h-5 inline-flex items-center justify-center rounded-none cursor-pointer ${
                            meta.exportable
                              ? 'text-ink-muted hover:text-status-info'
                              : 'text-status-info bg-status-info/15'
                          }`}
                        >
                          <Compass weight={meta.exportable ? 'regular' : 'fill'} className="w-3 h-3" />
                        </button>

                        {meta.groupId && onUngroupContours && (
                          <button
                            type="button"
                            data-testid={`layer-contour-ungroup-${idx}`}
                            title={tr(`Ungroup (${meta.groupName || 'Group'})`, `فك التجميع (${meta.groupName || 'مجموعة'})`)}
                            onClick={() => onUngroupContours(meta.groupId!)}
                            className="w-[18px] h-5 inline-flex items-center justify-center text-status-info hover:text-white cursor-pointer"
                          >
                            <FolderSimple className="w-3 h-3" />
                          </button>
                        )}

                        <button
                          type="button"
                          data-testid={`layer-contour-rename-btn-${idx}`}
                          title={tr('Rename', 'إعادة تسمية')}
                          onClick={() => {
                            setRenamingContourId(contour.id);
                            setRenameDraft(meta.name);
                          }}
                          className="w-[18px] h-5 inline-flex items-center justify-center text-ink-muted hover:text-ink-primary cursor-pointer"
                        >
                          <PencilSimple className="w-3 h-3" />
                        </button>

                        {contours.length > 1 && (
                          <>
                            <button
                              type="button"
                              data-testid={`layer-contour-solo-${idx}`}
                              title={tr('Solo / Isolate', 'عزل المسار')}
                              onClick={() => onSoloContour(contour.id)}
                              className={`w-[17px] h-5 inline-flex items-center justify-center text-[10px] font-mono font-bold cursor-pointer ${
                                isSoloActive
                                  ? 'bg-accent-primary text-surface-base'
                                  : 'text-ink-muted hover:text-ink-primary'
                              }`}
                            >
                              S
                            </button>
                            <button
                              type="button"
                              data-testid={`layer-contour-up-${idx}`}
                              disabled={idx === 0}
                              title={tr('Move up', 'تحريك لأعلى')}
                              onClick={() => onReorderContour(contour.id, -1)}
                              className="w-[17px] h-5 inline-flex items-center justify-center text-ink-muted hover:text-ink-primary disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              data-testid={`layer-contour-down-${idx}`}
                              disabled={idx === contours.length - 1}
                              title={tr('Move down', 'تحريك لأسفل')}
                              onClick={() => onReorderContour(contour.id, 1)}
                              className="w-[17px] h-5 inline-flex items-center justify-center text-ink-muted hover:text-ink-primary disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          data-testid={`layer-contour-reverse-${idx}`}
                          title={`${tr('Reverse direction', 'عكس اتجاه المسار')} (${windingLabel})`}
                          onClick={() => onReverseSingleContour(contour.id)}
                          className="w-[18px] h-5 inline-flex items-center justify-center text-ink-muted hover:text-ink-primary cursor-pointer"
                        >
                          <ArrowsClockwise className="w-3 h-3" />
                        </button>

                        <button
                          type="button"
                          data-testid={`layer-contour-duplicate-${idx}`}
                          title={tr('Duplicate', 'نسخ المسار')}
                          onClick={() => onDuplicateSingleContour(contour.id)}
                          className="w-[18px] h-5 inline-flex items-center justify-center text-ink-muted hover:text-ink-primary cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                        </button>

                        <span aria-hidden="true" className="w-px h-3 bg-[#343945] mx-0.5 shrink-0" />

                        <button
                          type="button"
                          data-testid={`layer-contour-visible-${idx}`}
                          aria-label={meta.visible ? tr('Hide contour', 'إخفاء المسار') : tr('Show contour', 'إظهار المسار')}
                          title={meta.visible ? tr('Hide', 'إخفاء') : tr('Show', 'إظهار')}
                          onClick={() => onUpdateContourMeta(contour.id, { visible: !meta.visible })}
                          className={`w-[18px] h-5 inline-flex items-center justify-center rounded-none cursor-pointer ${
                            meta.visible
                              ? 'text-ink-secondary hover:text-white'
                              : 'text-ink-dim hover:text-ink-primary'
                          }`}
                        >
                          {meta.visible ? <Eye className="w-3 h-3" /> : <EyeSlash className="w-3 h-3" />}
                        </button>

                        <button
                          type="button"
                          data-testid={`layer-contour-lock-${idx}`}
                          aria-label={meta.locked ? tr('Unlock contour', 'فتح قفل المسار') : tr('Lock contour', 'قفل المسار')}
                          title={meta.locked ? tr('Unlock', 'فتح القفل') : tr('Lock', 'قفل')}
                          onClick={() => onUpdateContourMeta(contour.id, { locked: !meta.locked })}
                          className={`w-[18px] h-5 inline-flex items-center justify-center rounded-none cursor-pointer ${
                            meta.locked
                              ? 'text-status-warn hover:text-status-warn-soft'
                              : 'text-ink-dim hover:text-ink-primary'
                          }`}
                        >
                          {meta.locked ? (
                            <Lock weight="fill" className="w-3 h-3" />
                          ) : (
                            <LockOpen className="w-3 h-3" />
                          )}
                        </button>

                        <button
                          type="button"
                          data-testid={`layer-contour-delete-${idx}`}
                          title={tr('Delete contour', 'حذف المسار')}
                          onClick={() => onDeleteSingleContour(contour.id)}
                          className="w-[18px] h-5 inline-flex items-center justify-center text-ink-muted hover:text-status-danger cursor-pointer"
                        >
                          <Trash className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {constructionCount > 0 && (
            <div className="px-2.5 py-1.5 bg-status-info/10 text-[10px] text-status-info">
              {tr(
                `${constructionCount} helper shape(s) excluded from export`,
                `${constructionCount} شكل مساعد مستبعد من التصدير`,
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
