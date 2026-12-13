import { useEffect, useState, type DragEvent } from 'react';
import {
  ArrowDown,
  ArrowsClockwise,
  ArrowSquareOut,
  ArrowsLeftRight,
  ArrowUp,
  CaretDown,
  CaretRight,
  Compass,
  Copy,
  DotsSixVertical,
  DotsThree,
  Eye,
  EyeSlash,
  FolderSimple,
  GridFour,
  LineSegment,
  Lock,
  LockOpen,
  PencilSimple,
  Ruler,
  Shapes,
  Stack,
  Target,
  Trash,
} from '@phosphor-icons/react';
import { ANCHOR_CLASS_META } from '../../../domain/anchorEngine';
import {
  computeContourWindingInfo,
  getContourLayerMeta,
} from '../../../domain/glyphLayers';
import type { EditableGlyphGraph } from '../../../domain/nodeToolEngine';
import type {
  Anchor,
  ContourLayerMeta,
  FontProject,
  GlyphComponentRef,
  GlyphDefinition,
  Guide,
  PinnedRuler,
  TracingImageConfig,
} from '../../../domain/types';
import {
  computeCaliperMeasurement,
  getAngledGuideAngleDeg,
  type CaliperMeasurement,
} from '../../../domain/workspaceEngine';
import { useUiLocale } from '../../../i18n/uiLocale';
import { TracingImagePanel } from './TracingImagePanel';

export interface InspectorLayersTabProps {
  project: FontProject;
  glyph: GlyphDefinition;
  editableGraph: EditableGlyphGraph | null;
  selectedNodeIds: string[];
  selectedComponentId: string | null;
  selectedAnchorId: string | null;
  allGuides: Guide[];
  pinnedRulers?: PinnedRuler[];
  measurementCaliper: CaliperMeasurement | null;
  caliperVisible: boolean;
  showGrid: boolean;
  showDimensions: boolean;
  showReferenceGhost: boolean;
  showContextPreview: boolean;
  showMarkCloud?: boolean;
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
  onCopyForegroundToBackground: () => void;
  onSwapForegroundAndBackground: () => void;
  onClearBackgroundLayer: () => void;
  onToggleBackgroundVisible: () => void;
  onSetBackgroundOpacity: (opacity: number) => void;
  onUploadTracingImage: (file: File) => Promise<void> | void;
  onUpdateTracingImage: (patch: Partial<TracingImageConfig>, immediate?: boolean) => void;
  onResetTracingImagePlacement: () => void;
  onClearTracingImage: () => void;
  onSelectComponentId: (id: string | null) => void;
  onSelectGlyph: (glyphId: string) => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>, immediate?: boolean) => void;
  onRecordHistoryPoint: () => void;
  onSelectAnchorId: (id: string | null) => void;
  onUpdateGuide: (guide: Guide, patch: Partial<Guide>) => void;
  onDeleteGuide: (guide: Guide) => void;
  onToggleCaliperVisible: () => void;
  onClearCaliper: () => void;
  onTogglePinnedRulerVisible?: (rulerId: string) => void;
  onDeletePinnedRuler?: (rulerId: string) => void;
  onClearAllPinnedRulers?: () => void;
  onConvertRulerToGuide?: (
    ruler: Pick<PinnedRuler, 'p1' | 'p2' | 'label'>,
    mode?: 'auto' | 'horizontal' | 'vertical' | 'angled',
    scope?: 'project' | 'glyph',
  ) => void;
  onToggleGrid: () => void;
  onToggleDimensions: () => void;
  onToggleReferenceGhost: () => void;
  onToggleContextPreview: () => void;
  onToggleMarkCloud?: () => void;
}

export function InspectorLayersTab({
  project,
  glyph,
  editableGraph,
  selectedNodeIds,
  selectedComponentId,
  selectedAnchorId,
  allGuides,
  pinnedRulers = [],
  measurementCaliper,
  caliperVisible,
  showGrid,
  showDimensions,
  showReferenceGhost,
  showContextPreview,
  showMarkCloud = false,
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
  onCopyForegroundToBackground,
  onSwapForegroundAndBackground,
  onClearBackgroundLayer,
  onToggleBackgroundVisible,
  onSetBackgroundOpacity,
  onUploadTracingImage,
  onUpdateTracingImage,
  onResetTracingImagePlacement,
  onClearTracingImage,
  onSelectComponentId,
  onSelectGlyph,
  onUpdateGlyph,
  onRecordHistoryPoint,
  onSelectAnchorId,
  onUpdateGuide,
  onDeleteGuide,
  onToggleCaliperVisible,
  onClearCaliper,
  onTogglePinnedRulerVisible,
  onDeletePinnedRuler,
  onClearAllPinnedRulers,
  onConvertRulerToGuide,
  onToggleGrid,
  onToggleDimensions,
  onToggleReferenceGhost,
  onToggleContextPreview,
  onToggleMarkCloud,
}: InspectorLayersTabProps) {
  const { tr } = useUiLocale();

  const contours = editableGraph?.contours ?? [];
  const components = glyph.components ?? [];
  const anchors = glyph.anchors;
  const bg = glyph.backgroundLayer;
  const hasBg = Boolean(bg && bg.pathData.length > 0);
  const hasTracingImage = Boolean(bg?.tracingImage);
  const hasAnyBg = hasBg || hasTracingImage;
  const activeRulersCount = pinnedRulers.length > 0 ? pinnedRulers.length : measurementCaliper ? 1 : 0;
  const guidesAndRulersCount = allGuides.length + activeRulersCount;

  const [renamingContourId, setRenamingContourId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [expandedContourId, setExpandedContourId] = useState<string | null>(null);
  const [draggedContourId, setDraggedContourId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    index: number;
    position: 'before' | 'after';
  } | null>(null);

  const [openContours, setOpenContours] = useState(true);
  const [openGuides, setOpenGuides] = useState(() => guidesAndRulersCount > 0);
  const [openAnchors, setOpenAnchors] = useState(() => anchors.length > 0);
  const [openComponents, setOpenComponents] = useState(() => components.length > 0);
  const [openBackground, setOpenBackground] = useState(() => hasAnyBg);
  const [openHelpers, setOpenHelpers] = useState(false);

  // Auto-open Guides & Rulers when a ruler is measured or a guide is added
  useEffect(() => {
    if (guidesAndRulersCount > 0) setOpenGuides(true);
  }, [guidesAndRulersCount]);

  // Auto-open Background section when a background sketch or tracing image is added
  useEffect(() => {
    if (hasAnyBg) setOpenBackground(true);
  }, [hasAnyBg]);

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

  const updateComponent = (compId: string, patch: Partial<GlyphComponentRef>) => {
    onRecordHistoryPoint();
    onUpdateGlyph(
      glyph.id,
      {
        components: components.map((c) => (c.id === compId ? { ...c, ...patch } : c)),
      },
      true,
    );
  };

  const updateAnchor = (anchorId: string, patch: Partial<Anchor>) => {
    onRecordHistoryPoint();
    onUpdateGlyph(
      glyph.id,
      {
        anchors: anchors.map((a) => (a.id === anchorId ? { ...a, ...patch } : a)),
      },
      true,
    );
  };

  const deleteAnchor = (anchorId: string) => {
    onRecordHistoryPoint();
    const remaining = anchors.filter((a) => a.id !== anchorId);
    onUpdateGlyph(glyph.id, { anchors: remaining }, true);
    if (selectedAnchorId === anchorId) {
      onSelectAnchorId(remaining[0]?.id ?? null);
    }
  };

  const allAnchorsVisible = anchors.length > 0 && anchors.every((a) => a.visible !== false);
  const toggleAllAnchorsVisible = () => {
    if (anchors.length === 0) return;
    onRecordHistoryPoint();
    const nextVis = !allAnchorsVisible;
    onUpdateGlyph(
      glyph.id,
      { anchors: anchors.map((a) => ({ ...a, visible: nextVis })) },
      true,
    );
  };

  return (
    <div data-testid="workspace-layers-tab" className="space-y-2">
      {/* 1. CONTOURS & SHAPES */}
      <section
        data-testid="layers-section-contours"
        className="border border-[#3A3E47] bg-[#1E222A]"
      >
        <div className="px-2 py-1.5 bg-[#242830] flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => setOpenContours((prev) => !prev)}
            className="flex items-center gap-1.5 text-[11px] font-semibold text-[#DCE0E8] cursor-pointer min-w-0"
          >
            {openContours ? (
              <CaretDown weight="bold" className="w-3 h-3 text-[#8E95A2] shrink-0" />
            ) : (
              <CaretRight weight="bold" className="w-3 h-3 text-[#8E95A2] shrink-0" />
            )}
            <Shapes weight="fill" className="w-3.5 h-3.5 text-[#8CC63F] shrink-0" />
            <span className="truncate">{tr('Contours', 'المسارات')}</span>
            <span className="font-mono text-[10px] text-[#8E95A2]">({contours.length})</span>
          </button>
          <div className="flex items-center gap-1 shrink-0">
            {selectedContourIds.length >= 2 && onGroupContours && (
              <button
                type="button"
                data-testid="layers-group-selected"
                onClick={() => onGroupContours(selectedContourIds)}
                title={tr('Group selected contours', 'تجميع المسارات المحددة')}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] studio-btn rounded-none cursor-pointer text-[#38BDF8]"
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
                className="px-1.5 py-0.5 text-[10px] studio-btn rounded-none cursor-pointer text-[#8CC63F]"
              >
                {tr('Show all', 'إظهار الكل')}
              </button>
            )}
            {anyContourLocked && (
              <button
                type="button"
                data-testid="layers-unlock-all-contours"
                onClick={() => onBatchContourLayers({ locked: false })}
                className="px-1.5 py-0.5 text-[10px] studio-btn rounded-none cursor-pointer text-[#FBBF24]"
              >
                {tr('Unlock', 'فتح الكل')}
              </button>
            )}
          </div>
        </div>

        {openContours && (
          <div className="divide-y divide-[#2E333D]">
            {contours.length === 0 ? (
              <div className="px-2.5 py-2.5 text-[11px] text-[#8E95A2]">
                {tr('No contours yet.', 'لا توجد مسارات بعد.')}
              </div>
            ) : (
              contours.map((contour, idx) => {
                const meta = getContourLayerMeta(contour, idx);
                const winding = computeContourWindingInfo(contour);
                const isSelectedContour = contour.nodes.some((n) => selectedNodeSet.has(n.id));
                const isRenaming = renamingContourId === contour.id;
                const isExpanded = expandedContourId === contour.id;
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
                      isDropBefore ? 'border-t-2 border-t-[#8CC63F]' : ''
                    } ${isDropAfter ? 'border-b-2 border-b-[#8CC63F]' : ''} ${
                      isDragged
                        ? 'opacity-45 bg-[#2A2F3A]'
                        : isSelectedContour
                          ? 'bg-[#8CC63F]/12'
                          : !meta.visible
                            ? 'opacity-50 bg-[#1B1E24]'
                            : 'hover:bg-[#252A34]'
                    }`}
                  >
                    {/* Single clean main row */}
                    <div className="px-2 py-1.5 flex items-center gap-1.5 min-w-0">
                      {canDragReorder && (
                        <span
                          data-testid={`layer-contour-drag-${idx}`}
                          title={tr('Drag to reorder', 'اسحب لإعادة الترتيب')}
                          className="text-[#5C6370] hover:text-[#B8BEC9] cursor-grab active:cursor-grabbing shrink-0"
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
                            ? tr('Locked contour', 'مسار مقفل')
                            : tr('Click to select · Double-click to rename', 'اضغط للتحديد · نقر مزدوج للتسمية')
                        }
                        className="flex items-center gap-1.5 min-w-0 flex-1 text-start cursor-pointer disabled:cursor-default"
                      >
                        <span
                          className={`w-2 h-2 shrink-0 border ${
                            !meta.exportable
                              ? 'border-[#38BDF8] border-dashed bg-[#38BDF8]/25'
                              : winding.role === 'fill'
                                ? 'border-[#8CC63F] bg-[#8CC63F]'
                                : 'border-[#B8BEC9] bg-transparent'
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
                            className="w-full px-1 py-0.5 text-[11px] bg-[#14171C] border border-[#8CC63F] text-[#DCE0E8] outline-none"
                          />
                        ) : (
                          <span
                            className={`truncate text-[11px] font-medium ${
                              !meta.exportable
                                ? 'text-[#38BDF8]'
                                : isSelectedContour
                                  ? 'text-white'
                                  : 'text-[#DCE0E8]'
                            }`}
                          >
                            {meta.name}
                          </span>
                        )}
                      </button>

                      {meta.groupId && (
                        <span
                          data-testid={`layer-contour-group-tag-${idx}`}
                          className="px-1 py-0.5 text-[9px] font-mono bg-[#2A2E37] border border-[#434853] text-[#B8BEC9] shrink-0 max-w-[60px] truncate"
                          title={meta.groupName || tr('Group', 'مجموعة')}
                        >
                          {meta.groupName || tr('Group', 'مجموعة')}
                        </span>
                      )}

                      {!meta.exportable && (
                        <span className="px-1 py-0.5 text-[9px] font-mono bg-[#38BDF8]/15 text-[#38BDF8] shrink-0">
                          {tr('Helper', 'مساعد')}
                        </span>
                      )}

                      <span
                        dir="ltr"
                        className="text-[10px] font-mono tabular-nums text-[#7C8391] shrink-0"
                      >
                        {contour.nodes.length}n
                      </span>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          data-testid={`layer-contour-visible-${idx}`}
                          aria-label={meta.visible ? tr('Hide contour', 'إخفاء المسار') : tr('Show contour', 'إظهار المسار')}
                          title={meta.visible ? tr('Hide', 'إخفاء') : tr('Show', 'إظهار')}
                          onClick={() => onUpdateContourMeta(contour.id, { visible: !meta.visible })}
                          className={`p-1 rounded-none cursor-pointer ${
                            meta.visible
                              ? 'text-[#B8BEC9] hover:text-white'
                              : 'text-[#6E7582] hover:text-[#DCE0E8]'
                          }`}
                        >
                          {meta.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
                        </button>

                        <button
                          type="button"
                          data-testid={`layer-contour-lock-${idx}`}
                          aria-label={meta.locked ? tr('Unlock contour', 'فتح قفل المسار') : tr('Lock contour', 'قفل المسار')}
                          title={meta.locked ? tr('Unlock', 'فتح القفل') : tr('Lock', 'قفل')}
                          onClick={() => onUpdateContourMeta(contour.id, { locked: !meta.locked })}
                          className={`p-1 rounded-none cursor-pointer ${
                            meta.locked
                              ? 'text-[#FBBF24] hover:text-[#FDE68A]'
                              : 'text-[#6E7582] hover:text-[#DCE0E8]'
                          }`}
                        >
                          {meta.locked ? (
                            <Lock weight="fill" className="w-3.5 h-3.5" />
                          ) : (
                            <LockOpen className="w-3.5 h-3.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          data-testid={`layer-contour-more-${idx}`}
                          aria-label={tr('Contour options', 'خيارات المسار')}
                          title={tr('More actions', 'خيارات إضافية')}
                          onClick={() =>
                            setExpandedContourId((prev) => (prev === contour.id ? null : contour.id))
                          }
                          className={`p-1 rounded-none cursor-pointer ${
                            isExpanded
                              ? 'text-[#8CC63F] bg-[#8CC63F]/15'
                              : 'text-[#8E95A2] hover:text-[#DCE0E8]'
                          }`}
                        >
                          <DotsThree weight="bold" className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Expandable compact action bar (shown only on demand via ⋯) */}
                    {isExpanded && (
                      <div
                        data-testid={`layer-contour-actions-${idx}`}
                        className="px-2 pb-1.5 pt-1 bg-[#181B22] border-t border-[#2E333D] flex items-center justify-between gap-1 text-[10px]"
                      >
                        <span className="font-mono text-[#8E95A2] truncate">
                          {!meta.exportable
                            ? tr('No export', 'بلا تصدير')
                            : `${winding.role === 'fill' ? tr('Fill', 'ملء') : tr('Hole', 'تفريغ')} · ${winding.orientation.toUpperCase()}`}
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0">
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
                            className={`p-1 rounded-none cursor-pointer ${
                              meta.exportable
                                ? 'text-[#8E95A2] hover:text-[#38BDF8]'
                                : 'text-[#38BDF8] bg-[#38BDF8]/15'
                            }`}
                          >
                            <Compass weight={meta.exportable ? 'regular' : 'fill'} className="w-3.5 h-3.5" />
                          </button>
                          {meta.groupId && onUngroupContours && (
                            <button
                              type="button"
                              data-testid={`layer-contour-ungroup-${idx}`}
                              title={tr('Ungroup', 'فك التجميع')}
                              onClick={() => onUngroupContours(meta.groupId!)}
                              className="px-1 py-0.5 text-[10px] text-[#38BDF8] hover:text-white cursor-pointer"
                            >
                              {tr('Ungroup', 'فك')}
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
                            className="p-1 text-[#8E95A2] hover:text-[#DCE0E8] cursor-pointer"
                          >
                            <PencilSimple className="w-3.5 h-3.5" />
                          </button>
                          {contours.length > 1 && (
                            <>
                              <button
                                type="button"
                                data-testid={`layer-contour-solo-${idx}`}
                                title={tr('Solo / Isolate', 'عزل المسار')}
                                onClick={() => onSoloContour(contour.id)}
                                className={`px-1 py-0.5 font-mono font-bold cursor-pointer ${
                                  isSoloActive
                                    ? 'bg-[#8CC63F] text-[#14171C]'
                                    : 'text-[#8E95A2] hover:text-[#DCE0E8]'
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
                                className="p-1 text-[#8E95A2] hover:text-[#DCE0E8] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                data-testid={`layer-contour-down-${idx}`}
                                disabled={idx === contours.length - 1}
                                title={tr('Move down', 'تحريك لأسفل')}
                                onClick={() => onReorderContour(contour.id, 1)}
                                className="p-1 text-[#8E95A2] hover:text-[#DCE0E8] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            data-testid={`layer-contour-reverse-${idx}`}
                            title={tr('Reverse direction', 'عكس اتجاه المسار')}
                            onClick={() => onReverseSingleContour(contour.id)}
                            className="p-1 text-[#8E95A2] hover:text-[#DCE0E8] cursor-pointer"
                          >
                            <ArrowsClockwise className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            data-testid={`layer-contour-duplicate-${idx}`}
                            title={tr('Duplicate', 'نسخ المسار')}
                            onClick={() => onDuplicateSingleContour(contour.id)}
                            className="p-1 text-[#8E95A2] hover:text-[#DCE0E8] cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            data-testid={`layer-contour-delete-${idx}`}
                            title={tr('Delete contour', 'حذف المسار')}
                            onClick={() => onDeleteSingleContour(contour.id)}
                            className="p-1 text-[#8E95A2] hover:text-[#F87171] cursor-pointer"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {constructionCount > 0 && (
              <div className="px-2.5 py-1.5 bg-[#38BDF8]/10 text-[10px] text-[#38BDF8]">
                {tr(
                  `${constructionCount} helper shape(s) excluded from export`,
                  `${constructionCount} شكل مساعد مستبعد من التصدير`,
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. GUIDES & MEASUREMENT RULERS */}
      <section
        data-testid="layers-section-guides"
        className="border border-[#3A3E47] bg-[#1E222A]"
      >
        <div className="px-2 py-1.5 bg-[#242830] flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => setOpenGuides((prev) => !prev)}
            className="flex items-center gap-1.5 text-[11px] font-semibold text-[#DCE0E8] cursor-pointer min-w-0"
          >
            {openGuides ? (
              <CaretDown weight="bold" className="w-3 h-3 text-[#8E95A2] shrink-0" />
            ) : (
              <CaretRight weight="bold" className="w-3 h-3 text-[#8E95A2] shrink-0" />
            )}
            <Ruler weight="fill" className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
            <span className="truncate">{tr('Guides & Rulers', 'المساطر والأدلة')}</span>
            <span className="font-mono text-[10px] text-[#8E95A2]">({guidesAndRulersCount})</span>
          </button>
          {pinnedRulers.length >= 2 && onClearAllPinnedRulers && (
            <button
              type="button"
              data-testid="layers-clear-all-rulers"
              onClick={onClearAllPinnedRulers}
              className="px-1.5 py-0.5 text-[10px] studio-btn rounded-none cursor-pointer text-[#F87171]"
            >
              {tr('Clear rulers', 'مسح المساطر')}
            </button>
          )}
        </div>

        {openGuides && (
          <div className="divide-y divide-[#2E333D]">
            {guidesAndRulersCount === 0 ? (
              <div className="px-2.5 py-2 text-[11px] text-[#8E95A2]">
                {tr(
                  'Drag from rulers for a guide, or use M to pin measurement rulers.',
                  'اسحب من المسطرة لإضافة دليل، أو استخدم M لتثبيت مساطر قياس.',
                )}
              </div>
            ) : (
              <>
                {pinnedRulers.length > 0
                  ? pinnedRulers.map((ruler, idx) => {
                      const m = computeCaliperMeasurement(ruler.p1, ruler.p2);
                      return (
                        <div
                          key={ruler.id}
                          data-testid={`layer-ruler-row-${idx}`}
                          data-ruler-id={ruler.id}
                          title={`D ${m.distance}u · ΔX ${m.dx} · ΔY ${m.dy} · ${m.angleDeg}°`}
                          className={`px-2 py-1.5 flex items-center justify-between gap-1.5 ${
                            !ruler.visible ? 'opacity-50' : 'bg-[#8CC63F]/8'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Ruler weight="fill" className="w-3.5 h-3.5 text-[#8CC63F] shrink-0" />
                            <span className="text-[11px] font-medium text-[#DCE0E8] truncate">
                              {ruler.label?.trim() || tr(`Ruler #${idx + 1}`, `مسطرة #${idx + 1}`)}
                            </span>
                            <span dir="ltr" className="text-[10px] font-mono text-[#8CC63F] shrink-0">
                              {m.distance}u
                            </span>
                            <span dir="ltr" className="text-[10px] font-mono text-[#8E95A2] shrink-0">
                              {m.angleDeg}°
                            </span>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {onConvertRulerToGuide && (
                              <button
                                type="button"
                                data-testid={`layer-ruler-convert-${idx}`}
                                aria-label={tr(`Convert ruler ${idx + 1} to guide`, `تحويل المسطرة ${idx + 1} إلى دليل`)}
                                title={tr('Convert to Guide', 'تحويل إلى دليل')}
                                onClick={() => onConvertRulerToGuide(ruler, 'auto', 'glyph')}
                                className="p-1 text-[#38BDF8] hover:text-white cursor-pointer"
                              >
                                <LineSegment className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {onTogglePinnedRulerVisible && (
                              <button
                                type="button"
                                data-testid={`layer-ruler-visible-${idx}`}
                                aria-label={
                                  ruler.visible
                                    ? tr(`Hide ruler ${idx + 1}`, `إخفاء المسطرة ${idx + 1}`)
                                    : tr(`Show ruler ${idx + 1}`, `إظهار المسطرة ${idx + 1}`)
                                }
                                title={ruler.visible ? tr('Hide ruler', 'إخفاء المسطرة') : tr('Show ruler', 'إظهار المسطرة')}
                                onClick={() => onTogglePinnedRulerVisible(ruler.id)}
                                className={`p-1 cursor-pointer ${
                                  ruler.visible ? 'text-[#B8BEC9] hover:text-white' : 'text-[#6E7582]'
                                }`}
                              >
                                {ruler.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
                              </button>
                            )}
                            {onDeletePinnedRuler && (
                              <button
                                type="button"
                                data-testid={`layer-ruler-delete-${idx}`}
                                aria-label={tr(`Delete ruler ${idx + 1}`, `حذف المسطرة ${idx + 1}`)}
                                title={tr('Delete ruler', 'حذف المسطرة')}
                                onClick={() => onDeletePinnedRuler(ruler.id)}
                                className="p-1 text-[#8E95A2] hover:text-[#F87171] cursor-pointer"
                              >
                                <Trash className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  : measurementCaliper && (
                      <div
                        data-testid="layer-ruler-row"
                        title={`D ${measurementCaliper.distance}u · ΔX ${measurementCaliper.dx} · ΔY ${measurementCaliper.dy} · ${measurementCaliper.angleDeg}°`}
                        className={`px-2 py-1.5 flex items-center justify-between gap-1.5 ${
                          !caliperVisible ? 'opacity-50' : 'bg-[#8CC63F]/8'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Ruler weight="fill" className="w-3.5 h-3.5 text-[#8CC63F] shrink-0" />
                          <span className="text-[11px] font-medium text-[#DCE0E8] truncate">
                            {tr('Ruler', 'مسطرة القياس')}
                          </span>
                          <span dir="ltr" className="text-[10px] font-mono text-[#8CC63F] shrink-0">
                            {measurementCaliper.distance}u
                          </span>
                          <span dir="ltr" className="text-[10px] font-mono text-[#8E95A2] shrink-0">
                            {measurementCaliper.angleDeg}°
                          </span>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            data-testid="layer-ruler-visible"
                            aria-label={caliperVisible ? tr('Hide ruler', 'إخفاء المسطرة') : tr('Show ruler', 'إظهار المسطرة')}
                            title={caliperVisible ? tr('Hide ruler', 'إخفاء المسطرة') : tr('Show ruler', 'إظهار المسطرة')}
                            onClick={onToggleCaliperVisible}
                            className={`p-1 cursor-pointer ${
                              caliperVisible ? 'text-[#B8BEC9] hover:text-white' : 'text-[#6E7582]'
                            }`}
                          >
                            {caliperVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            data-testid="layer-ruler-delete"
                            aria-label={tr('Delete ruler', 'حذف مسطرة القياس')}
                            title={tr('Delete ruler', 'حذف المسطرة')}
                            onClick={onClearCaliper}
                            className="p-1 text-[#8E95A2] hover:text-[#F87171] cursor-pointer"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                {allGuides.map((guide) => {
                  const isAngled = guide.orientation === 'angled';
                  const angleDeg = isAngled ? getAngledGuideAngleDeg(guide) : null;
                  return (
                    <div
                      key={guide.id}
                      data-testid={`layer-guide-row-${guide.id}`}
                      data-guide-orientation={guide.orientation}
                      className={`px-2 py-1.5 flex items-center justify-between gap-1.5 ${
                        !guide.visible ? 'opacity-50' : 'hover:bg-[#252A34]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          dir="ltr"
                          className="px-1 py-0.5 text-[9px] font-mono bg-[#2A2E37] border border-[#434853] text-[#38BDF8] shrink-0"
                        >
                          {isAngled
                            ? `∠${angleDeg}°`
                            : guide.orientation === 'horizontal'
                              ? 'H'
                              : 'V'}
                        </span>
                        <span className="text-[11px] text-[#DCE0E8] truncate">
                          {guide.label || tr('Guide', 'دليل')}
                        </span>
                        <span dir="ltr" className="text-[10px] font-mono text-[#8E95A2] shrink-0">
                          {isAngled ? `${guide.position},${guide.originY ?? 0}` : `${guide.position}u`}
                        </span>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          aria-label={guide.visible ? tr('Hide guide', 'إخفاء الدليل') : tr('Show guide', 'إظهار الدليل')}
                          title={guide.visible ? tr('Hide', 'إخفاء') : tr('Show', 'إظهار')}
                          onClick={() => onUpdateGuide(guide, { visible: !guide.visible })}
                          className={`p-1 cursor-pointer ${
                            guide.visible ? 'text-[#B8BEC9] hover:text-white' : 'text-[#6E7582]'
                          }`}
                        >
                          {guide.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          aria-label={guide.locked ? tr('Unlock guide', 'فتح الدليل') : tr('Lock guide', 'قفل الدليل')}
                          title={guide.locked ? tr('Unlock', 'فتح') : tr('Lock', 'قفل')}
                          onClick={() => onUpdateGuide(guide, { locked: !guide.locked })}
                          className={`p-1 cursor-pointer ${
                            guide.locked ? 'text-[#FBBF24]' : 'text-[#6E7582] hover:text-[#DCE0E8]'
                          }`}
                        >
                          {guide.locked ? (
                            <Lock weight="fill" className="w-3.5 h-3.5" />
                          ) : (
                            <LockOpen className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label={tr('Delete guide', 'حذف الدليل')}
                          title={tr('Delete', 'حذف')}
                          onClick={() => onDeleteGuide(guide)}
                          className="p-1 text-[#8E95A2] hover:text-[#F87171] cursor-pointer"
                        >
                          <Trash className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        )}
      </section>

      {/* 3. ANCHORS */}
      <section
        data-testid="layers-section-anchors"
        className="border border-[#3A3E47] bg-[#1E222A]"
      >
        <div className="px-2 py-1.5 bg-[#242830] flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => setOpenAnchors((prev) => !prev)}
            className="flex items-center gap-1.5 text-[11px] font-semibold text-[#DCE0E8] cursor-pointer min-w-0"
          >
            {openAnchors ? (
              <CaretDown weight="bold" className="w-3 h-3 text-[#8E95A2] shrink-0" />
            ) : (
              <CaretRight weight="bold" className="w-3 h-3 text-[#8E95A2] shrink-0" />
            )}
            <Target weight="fill" className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
            <span className="truncate">{tr('Anchors', 'نقاط الارتكاز')}</span>
            <span className="font-mono text-[10px] text-[#8E95A2]">({anchors.length})</span>
          </button>
          {anchors.length > 0 && (
            <button
              type="button"
              title={allAnchorsVisible ? tr('Hide all anchors', 'إخفاء كل النقاط') : tr('Show all anchors', 'إظهار كل النقاط')}
              onClick={toggleAllAnchorsVisible}
              className="p-1 text-[#8E95A2] hover:text-[#DCE0E8] cursor-pointer"
            >
              {allAnchorsVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        {openAnchors && anchors.length > 0 && (
          <div className="divide-y divide-[#2E333D]">
            {anchors.map((anc) => {
              const meta = ANCHOR_CLASS_META[anc.anchorClass];
              const isVisible = anc.visible !== false;
              const isLocked = Boolean(anc.locked);
              const isSelected = selectedAnchorId === anc.id;

              return (
                <div
                  key={anc.id}
                  data-testid={`layer-anchor-row-${anc.name}`}
                  className={`px-2 py-1.5 flex items-center justify-between gap-1.5 ${
                    isSelected ? 'bg-[#8CC63F]/12' : 'hover:bg-[#252A34]'
                  } ${!isVisible ? 'opacity-50' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectAnchorId(anc.id)}
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-start cursor-pointer"
                  >
                    <span
                      className="w-2 h-2 rotate-45 shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span dir="ltr" className="font-mono text-[11px] text-[#DCE0E8] truncate">
                      {anc.name}
                    </span>
                    <span dir="ltr" className="text-[10px] font-mono text-[#7C8391] shrink-0">
                      {anc.x}, {anc.y}
                    </span>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      data-testid={`layer-anchor-visible-${anc.name}`}
                      onClick={() => updateAnchor(anc.id, { visible: !isVisible })}
                      className={`p-1 cursor-pointer ${
                        isVisible ? 'text-[#B8BEC9] hover:text-white' : 'text-[#6E7582]'
                      }`}
                    >
                      {isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      data-testid={`layer-anchor-lock-${anc.name}`}
                      onClick={() => updateAnchor(anc.id, { locked: !isLocked })}
                      className={`p-1 cursor-pointer ${
                        isLocked ? 'text-[#FBBF24]' : 'text-[#6E7582] hover:text-[#DCE0E8]'
                      }`}
                    >
                      {isLocked ? <Lock weight="fill" className="w-3.5 h-3.5" /> : <LockOpen className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      data-testid={`layer-anchor-delete-${anc.name}`}
                      title={tr('Delete anchor', 'حذف النقطة')}
                      onClick={() => deleteAnchor(anc.id)}
                      className="p-1 text-[#8E95A2] hover:text-[#F87171] cursor-pointer"
                    >
                      <Trash className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. COMPONENTS (compact when empty) */}
      <section
        data-testid="layers-section-components"
        className="border border-[#3A3E47] bg-[#1E222A]"
      >
        <button
          type="button"
          onClick={() => setOpenComponents((prev) => !prev)}
          className="w-full px-2 py-1.5 bg-[#242830] flex items-center justify-between text-[11px] font-semibold text-[#DCE0E8] cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            {openComponents ? (
              <CaretDown weight="bold" className="w-3 h-3 text-[#8E95A2]" />
            ) : (
              <CaretRight weight="bold" className="w-3 h-3 text-[#8E95A2]" />
            )}
            <span className="truncate">{tr('Components', 'المكونات')}</span>
            <span className="font-mono text-[10px] text-[#8E95A2]">({components.length})</span>
          </span>
        </button>

        {openComponents && (
          <div className="divide-y divide-[#2E333D]">
            {components.length === 0 ? (
              <div className="px-2.5 py-2 text-[11px] text-[#8E95A2]">
                {tr('No linked components.', 'لا توجد مكونات مرتبطة.')}
              </div>
            ) : (
              components.map((comp) => {
                const source = project.glyphs.find((g) => g.id === comp.sourceGlyphId);
                const isVisible = comp.visible !== false;
                const isLocked = Boolean(comp.locked);
                const isSelected = selectedComponentId === comp.id;

                return (
                  <div
                    key={comp.id}
                    data-testid={`layer-component-row-${comp.id}`}
                    className={`px-2 py-1.5 flex items-center justify-between gap-1.5 ${
                      isSelected ? 'bg-[#8CC63F]/12' : 'hover:bg-[#252A34]'
                    } ${!isVisible ? 'opacity-50' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectComponentId(comp.id)}
                      className="flex items-center gap-1.5 min-w-0 flex-1 text-start cursor-pointer"
                    >
                      <span dir="ltr" className="font-mono text-[11px] text-[#DCE0E8] truncate">
                        {source?.productionName ?? comp.sourceGlyphId}
                      </span>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateComponent(comp.id, { visible: !isVisible })}
                        className={`p-1 cursor-pointer ${
                          isVisible ? 'text-[#B8BEC9] hover:text-white' : 'text-[#6E7582]'
                        }`}
                      >
                        {isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateComponent(comp.id, { locked: !isLocked })}
                        className={`p-1 cursor-pointer ${
                          isLocked ? 'text-[#FBBF24]' : 'text-[#6E7582] hover:text-[#DCE0E8]'
                        }`}
                      >
                        {isLocked ? <Lock weight="fill" className="w-3.5 h-3.5" /> : <LockOpen className="w-3.5 h-3.5" />}
                      </button>
                      {source && (
                        <button
                          type="button"
                          title={tr('Open source glyph', 'فتح الحرف المصدر')}
                          onClick={() => onSelectGlyph(source.id)}
                          className="p-1 text-[#8E95A2] hover:text-[#8CC63F] cursor-pointer"
                        >
                          <ArrowSquareOut className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>

      {/* 5. BACKGROUND SKETCH LAYER (compact header with quick Copy button) */}
      <section
        data-testid="layers-section-background"
        className="border border-[#3A3E47] bg-[#1E222A]"
      >
        <div className="px-2 py-1.5 bg-[#242830] flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => setOpenBackground((prev) => !prev)}
            className="flex items-center gap-1.5 text-[11px] font-semibold text-[#DCE0E8] cursor-pointer min-w-0"
          >
            {openBackground ? (
              <CaretDown weight="bold" className="w-3 h-3 text-[#8E95A2] shrink-0" />
            ) : (
              <CaretRight weight="bold" className="w-3 h-3 text-[#8E95A2] shrink-0" />
            )}
            <Stack weight="fill" className="w-3.5 h-3.5 text-[#9AA2B0] shrink-0" />
            <span className="truncate">{tr('Background', 'الخلفية')}</span>
          </button>
          <div className="flex items-center gap-1 shrink-0">
            {hasBg ? (
              <button
                type="button"
                data-testid="layer-bg-toggle-visible"
                title={bg?.visible ? tr('Hide background', 'إخفاء الخلفية') : tr('Show background', 'إظهار الخلفية')}
                onClick={onToggleBackgroundVisible}
                className={`p-1 cursor-pointer ${
                  bg?.visible ? 'text-[#8CC63F]' : 'text-[#6E7582]'
                }`}
              >
                {bg?.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
              </button>
            ) : (
              <button
                type="button"
                data-testid="layer-bg-copy-fg"
                disabled={!glyph.asset}
                onClick={onCopyForegroundToBackground}
                className="px-1.5 py-0.5 text-[10px] studio-btn rounded-none cursor-pointer disabled:opacity-40"
              >
                {tr('Copy FG', 'نسخ للخلف')}
              </button>
            )}
          </div>
        </div>

        {openBackground && (
          <div className="p-2 space-y-2 border-t border-[#2E333D]">
            <TracingImagePanel
              tracingImage={bg?.tracingImage}
              onUploadTracingImage={onUploadTracingImage}
              onUpdateTracingImage={onUpdateTracingImage}
              onResetTracingImagePlacement={onResetTracingImagePlacement}
              onClearTracingImage={onClearTracingImage}
            />
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9BA2B0]">
                {tr('Vector Sketch', 'مسار الخلفية')}
              </div>
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  data-testid={hasBg ? 'layer-bg-copy-fg' : undefined}
                  disabled={!glyph.asset}
                  onClick={onCopyForegroundToBackground}
                  className="px-1.5 py-1 text-[10px] studio-btn rounded-none cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  <span>{tr('Copy', 'نسخ')}</span>
                </button>
                <button
                  type="button"
                  data-testid="layer-bg-swap"
                  disabled={!hasBg}
                  onClick={onSwapForegroundAndBackground}
                  className="px-1.5 py-1 text-[10px] studio-btn rounded-none cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1"
                >
                  <ArrowsLeftRight className="w-3 h-3" />
                  <span>{tr('Swap', 'تبديل')}</span>
                </button>
                <button
                  type="button"
                  data-testid="layer-bg-clear"
                  disabled={!hasBg}
                  onClick={onClearBackgroundLayer}
                  className="px-1.5 py-1 text-[10px] studio-btn rounded-none cursor-pointer disabled:opacity-40 hover:text-[#F87171] flex items-center justify-center gap-1"
                >
                  <Trash className="w-3 h-3" />
                  <span>{tr('Clear', 'مسح')}</span>
                </button>
              </div>
              {hasBg && bg && (
                <div className="flex items-center gap-2 text-[10px] text-[#8E95A2]">
                  <span className="shrink-0">{tr('Opacity', 'الشفافية')}</span>
                  <input
                    type="range"
                    data-testid="layer-bg-opacity"
                    min={10}
                    max={85}
                    step={5}
                    value={Math.round(bg.opacity * 100)}
                    onChange={(e) => onSetBackgroundOpacity(Number(e.target.value) / 100)}
                    className="flex-1 accent-[#8CC63F] cursor-pointer h-1.5"
                  />
                  <span dir="ltr" className="font-mono tabular-nums text-[#DCE0E8] shrink-0">
                    {Math.round(bg.opacity * 100)}%
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 6. DISPLAY / CANVAS HELPERS (compact collapsed footer) */}
      <section
        data-testid="layers-section-overlays"
        className="border border-[#3A3E47] bg-[#1E222A]"
      >
        <button
          type="button"
          onClick={() => setOpenHelpers((prev) => !prev)}
          className="w-full px-2 py-1.5 bg-[#242830] flex items-center justify-between text-[11px] font-semibold text-[#DCE0E8] cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            {openHelpers ? (
              <CaretDown weight="bold" className="w-3 h-3 text-[#8E95A2]" />
            ) : (
              <CaretRight weight="bold" className="w-3 h-3 text-[#8E95A2]" />
            )}
            <GridFour className="w-3.5 h-3.5 text-[#8E95A2]" />
            <span>{tr('Canvas Display', 'عرض اللوحة')}</span>
          </span>
        </button>

        {openHelpers && (
          <div className="p-2 grid grid-cols-2 gap-1 border-t border-[#2E333D]">
            <button
              type="button"
              onClick={onToggleGrid}
              className={`px-2 py-1 text-[10px] rounded-none cursor-pointer flex items-center justify-between ${
                showGrid ? 'studio-btn-active' : 'studio-btn'
              }`}
            >
              <span>{tr('Grid', 'الشبكة')}</span>
              {showGrid ? <Eye className="w-3 h-3" /> : <EyeSlash className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={onToggleDimensions}
              className={`px-2 py-1 text-[10px] rounded-none cursor-pointer flex items-center justify-between ${
                showDimensions ? 'studio-btn-active' : 'studio-btn'
              }`}
            >
              <span>{tr('Dimensions', 'الأبعاد')}</span>
              {showDimensions ? <Eye className="w-3 h-3" /> : <EyeSlash className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={onToggleReferenceGhost}
              className={`px-2 py-1 text-[10px] rounded-none cursor-pointer flex items-center justify-between ${
                showReferenceGhost ? 'studio-btn-active' : 'studio-btn'
              }`}
            >
              <span>{tr('Ghost', 'المرجع')}</span>
              {showReferenceGhost ? <Eye className="w-3 h-3" /> : <EyeSlash className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={onToggleContextPreview}
              className={`px-2 py-1 text-[10px] rounded-none cursor-pointer flex items-center justify-between ${
                showContextPreview ? 'studio-btn-active' : 'studio-btn'
              }`}
            >
              <span>{tr('Context', 'السياق')}</span>
              {showContextPreview ? <Eye className="w-3 h-3" /> : <EyeSlash className="w-3 h-3" />}
            </button>
            {onToggleMarkCloud && (
              <button
                type="button"
                data-testid="layers-toggle-mark-cloud"
                onClick={onToggleMarkCloud}
                className={`col-span-2 px-2 py-1 text-[10px] rounded-none cursor-pointer flex items-center justify-between ${
                  showMarkCloud ? 'studio-btn-active' : 'studio-btn'
                }`}
              >
                <span>{tr('Mark Cloud', 'سحابة التشكيل')}</span>
                {showMarkCloud ? <Eye className="w-3 h-3" /> : <EyeSlash className="w-3 h-3" />}
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
