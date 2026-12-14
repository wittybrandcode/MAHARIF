import { useCallback, useState, type Dispatch, type MouseEvent as ReactMouseEvent, type SetStateAction } from 'react';
import {
  AlignBottomSimple,
  AlignCenterHorizontalSimple,
  AlignLeftSimple,
  AlignRightSimple,
  ArrowCounterClockwise,
  ArrowsClockwise,
  ArrowsLeftRight,
  CheckCircle,
  ClipboardText,
  Copy,
  CopySimple,
  Exclude,
  FlipHorizontal,
  FlipVertical,
  Intersect,
  Lock,
  Magnet,
  Plus,
  Ruler,
  Scissors,
  SelectionAll,
  Sparkle,
  Subtract,
  Target,
  Trash,
  Unite,
} from '@phosphor-icons/react';
import type { ContextMenuEntry } from '../../StudioContextMenu';
import {
  ALL_ANCHOR_CLASSES,
  buildMissingRecommendedAnchors,
  ensureUniqueAnchorName,
  snapAnchorPosition,
} from '../../../domain/anchorEngine';
import type { EditableGlyphGraph, NodeType } from '../../../domain/nodeToolEngine';
import type { BooleanOperationKind } from '../../../domain/proVectorTools';
import type { GlyphWindingReport } from '../../../domain/pathGeometry';
import type {
  Anchor,
  BoundingBox,
  FontProject,
  GlyphDefinition,
  GlyphStatus,
  Guide,
} from '../../../domain/types';
import {
  computeCenteredAnchorX,
  computeLeftSideBearingAdjustment,
  type OutlineAlignmentCommand,
  type WorkspaceViewport,
} from '../../../domain/workspaceEngine';
import { localizeAnchorClassLabel, localizeGlyphStatus, type UiLocale } from '../../../i18n/uiLocale';
import type { WorkspaceContextTarget } from '../workspaceTypes';
import {
  buildCaliperMenuEntries,
  buildCanvasMenuEntries,
  buildGuideMenuEntries,
  buildRulerCornerMenuEntries,
  buildRulerMenuEntries,
  type StageContextMenuDeps,
} from './contextMenuStageBuilders';

const EMPTY_MENU_ENTRIES: ContextMenuEntry[] = [];

export interface UseWorkspaceContextMenuParams extends Omit<StageContextMenuDeps, 'm' | 'glyph'> {
  locale: UiLocale;
  project: FontProject;
  glyph: GlyphDefinition | null;
  viewport: WorkspaceViewport;
  editableGraph: EditableGlyphGraph | null;
  transformedBounds: BoundingBox | null;
  windingReport: GlyphWindingReport | null;
  selectedNodeIds: string[];
  selectedAnchorId: string | null;
  setSelectedGuideId: Dispatch<SetStateAction<string | null>>;
  setConfirmRemove: Dispatch<SetStateAction<boolean>>;
  onSetGlyphStatus: (glyphId: string, status: GlyphStatus) => void;
  handleConvertNodesType: (targetType?: NodeType, overrideNodeIds?: string[]) => void;
  handleAlignSelectedNodesAction: (axis: 'x' | 'y') => void;
  handleDeleteNodesAction: (overrideNodeIds?: string[]) => void;
  handleInsertNodeAtSegment: (contourId: string, segmentIndex: number, t?: number) => void;
  handleToggleSegmentCurve: (contourId: string, segmentIndex: number) => void;
  handleBalanceSegmentHandles?: (contourId: string, segmentIndex: number) => void;
  handleAlignOutline: (command: OutlineAlignmentCommand) => void;
  handleResetTransform: () => void;
  handleReverseContour: () => void;
  handleAutoFixWinding: () => void;
  handleUnionContours: () => void;
  handleBooleanOp?: (op: BooleanOperationKind) => void;
  handleToggleSimplify?: () => void;
  handleMetricInputChange: (
    field: 'advanceWidth' | 'leftSideBearing' | 'rightSideBearing',
    raw: string,
  ) => void;
}

export function useWorkspaceContextMenu(params: UseWorkspaceContextMenuParams) {
  const [contextMenu, setContextMenu] = useState<{
    clientX: number;
    clientY: number;
    target: WorkspaceContextTarget;
  } | null>(null);

  const openContextMenu = useCallback(
    (e: ReactMouseEvent<Element>, target: WorkspaceContextTarget) => {
      e.preventDefault();
      e.stopPropagation();
      setContextMenu({ clientX: e.clientX, clientY: e.clientY, target });
    },
    [],
  );

  const {
    locale,
    tr,
    project,
    glyph,
    viewport,
    editableGraph,
    transformedBounds,
    windingReport,
    selectedNodeIds,
    selectedAnchorId,
    setSelectedAnchorId,
    setSelectedGuideId,
    setInspectorTab,
    setConfirmRemove,
    recordHistoryPoint,
    onUpdateGlyph,
    onSetGlyphStatus,
    onOpenImportModal,
    handleConvertNodesType,
    handleAlignSelectedNodesAction,
    handleDeleteNodesAction,
    handleInsertNodeAtSegment,
    handleToggleSegmentCurve,
    handleBalanceSegmentHandles,
    handleAlignOutline,
    handleResetTransform,
    handleReverseContour,
    handleAutoFixWinding,
    handleUnionContours,
    handleBooleanOp,
    handleToggleSimplify,
    handleMetricInputChange,
    addUserGuideAt,
    canvasObjects = [],
    selectedObjectIds = [],
    hasClipboard = false,
    clipboardItemCount = 0,
    onCutObjects,
    onCopyObjects,
    onPasteObjects,
    onDuplicateObjects,
    onDeleteObjects,
    onFlipObjects,
    onSelectAllObjects,
  } = params;

  const m = project.metrics;

  const contextMenuEntries: ContextMenuEntry[] = (() => {
    if (!contextMenu || !glyph) return EMPTY_MENU_ENTRIES;
    const t = contextMenu.target;
    const stageDeps: StageContextMenuDeps = { ...params, glyph, m };

    if (t.kind === 'ruler') return buildRulerMenuEntries(t, stageDeps);
    if (t.kind === 'ruler_corner') return buildRulerCornerMenuEntries(stageDeps);
    if (t.kind === 'guide') return buildGuideMenuEntries(t, stageDeps);
    if (t.kind === 'caliper') return buildCaliperMenuEntries(t, stageDeps);

    if (t.kind === 'node') {
      const targetNode = editableGraph?.contours.find((c) => c.id === t.contourId)?.nodes.find((n) => n.id === t.nodeId);
      const nodeBadge = targetNode ? `${Math.round(targetNode.x)}, ${Math.round(targetNode.y)}u` : undefined;
      const isSmooth = targetNode?.nodeType === 'smooth';
      return [
        { type: 'header', label: isSmooth ? tr('Node · Smooth', 'نقطة · ناعمة') : tr('Node · Corner', 'نقطة · زاوية'), badge: nodeBadge },
        { type: 'item', id: 'node-toggle-smooth', label: isSmooth ? tr('Convert to Corner', 'تحويل إلى زاوية') : tr('Convert to Smooth', 'تحويل إلى ناعمة'), shortcut: 'DblClick', icon: <Sparkle weight="fill" className="w-3.5 h-3.5" />, onSelect: () => handleConvertNodesType(isSmooth ? 'corner' : 'smooth') },
        { type: 'item', id: 'node-align-y', label: tr('Align Selected Horizontal (Same Y)', 'محاذاة أفقية للنقاط (نفس Y)'), icon: <AlignCenterHorizontalSimple weight="fill" className="w-3.5 h-3.5" />, disabled: selectedNodeIds.length < 2, onSelect: () => handleAlignSelectedNodesAction('y') },
        { type: 'item', id: 'node-align-x', label: tr('Align Selected Vertical (Same X)', 'محاذاة عمودية للنقاط (نفس X)'), icon: <AlignBottomSimple weight="fill" className="w-3.5 h-3.5" />, disabled: selectedNodeIds.length < 2, onSelect: () => handleAlignSelectedNodesAction('x') },
        { type: 'separator' },
        {
          type: 'item',
          id: 'node-delete',
          label: selectedNodeIds.length > 1 ? tr(`Delete ${selectedNodeIds.length} Nodes`, `حذف ${selectedNodeIds.length} نقاط`) : tr('Delete Node', 'حذف النقطة'),
          shortcut: 'Del',
          icon: <Trash weight="fill" className="w-3.5 h-3.5" />,
          danger: true,
          onSelect: () => handleDeleteNodesAction(),
        },
      ];
    }

    if (t.kind === 'segment') {
      return [
        { type: 'header', label: tr('Contour Segment', 'قطعة مسار'), badge: `${Math.round(t.point.x)}, ${Math.round(t.point.y)}u` },
        { type: 'item', id: 'segment-add-node', label: tr('Add Node Here', 'إضافة نقطة هنا'), shortcut: 'Alt+Click', icon: <Plus weight="fill" className="w-3.5 h-3.5" />, onSelect: () => handleInsertNodeAtSegment(t.contourId, t.segmentIndex, t.t) },
        { type: 'item', id: 'segment-toggle-curve', label: tr('Toggle Line / Curve Segment', 'تبديل بين مستقيم ومنحنى'), icon: <ArrowsClockwise weight="fill" className="w-3.5 h-3.5" />, onSelect: () => handleToggleSegmentCurve(t.contourId, t.segmentIndex) },
        ...(handleBalanceSegmentHandles
          ? [
              {
                type: 'item' as const,
                id: 'segment-balance-handles',
                label: tr('Balance Segment Handles', 'موازنة أذرع القطعة'),
                icon: <Sparkle weight="fill" className="w-3.5 h-3.5" />,
                onSelect: () => handleBalanceSegmentHandles(t.contourId, t.segmentIndex),
              },
            ]
          : []),
      ];
    }

    if (t.kind === 'outline') {
      const clickedObj = t.objectId
        ? canvasObjects.find((o) => o.id === t.objectId) ?? null
        : null;
      const targetIds: string[] = (() => {
        if (clickedObj && !clickedObj.locked) {
          return selectedObjectIds.includes(clickedObj.id)
            ? selectedObjectIds
            : [clickedObj.id];
        }
        if (selectedObjectIds.length > 0) return selectedObjectIds;
        return canvasObjects.filter((o) => o.visible && !o.locked).map((o) => o.id);
      })();
      const hasTargets = targetIds.length > 0;
      const isSingleClickedObj = clickedObj !== null && targetIds.length === 1;
      const headerLabel =
        targetIds.length > 1
          ? tr(`${targetIds.length} Selected Objects`, `${targetIds.length} عناصر محددة`)
          : isSingleClickedObj
            ? clickedObj.name
            : tr(`Outline · ${glyph.productionName}`, `المسار · ${glyph.productionName}`);
      const activeBounds = isSingleClickedObj ? clickedObj.bounds : transformedBounds;
      const boundsBadge = activeBounds
        ? `${Math.round(activeBounds.width)}×${Math.round(activeBounds.height)}u`
        : undefined;
      const selectableCount = canvasObjects.filter((o) => o.visible && !o.locked).length;
      const pasteSuffix = clipboardItemCount > 1 ? ` (${clipboardItemCount})` : '';

      return [
        { type: 'header', label: headerLabel, badge: boundsBadge },
        ...(onCutObjects
          ? [
              {
                type: 'item' as const,
                id: 'outline-cut',
                label: tr('Cut', 'قص'),
                shortcut: 'Ctrl+X',
                icon: <Scissors weight="fill" className="w-3.5 h-3.5" />,
                disabled: !hasTargets,
                onSelect: () => onCutObjects(targetIds),
              },
            ]
          : []),
        ...(onCopyObjects
          ? [
              {
                type: 'item' as const,
                id: 'outline-copy',
                label: tr('Copy', 'نسخ'),
                shortcut: 'Ctrl+C',
                icon: <Copy weight="fill" className="w-3.5 h-3.5" />,
                disabled: !hasTargets,
                onSelect: () => onCopyObjects(targetIds),
              },
            ]
          : []),
        ...(onPasteObjects
          ? [
              {
                type: 'item' as const,
                id: 'outline-paste',
                label: tr(`Paste${pasteSuffix}`, `لصق${pasteSuffix}`),
                shortcut: 'Ctrl+V',
                icon: <ClipboardText weight="fill" className="w-3.5 h-3.5" />,
                disabled: !hasClipboard,
                onSelect: () => onPasteObjects('offset'),
              },
              {
                type: 'item' as const,
                id: 'outline-paste-in-place',
                label: tr('Paste in Place', 'لصق في نفس المكان'),
                shortcut: 'Ctrl+Shift+V',
                icon: <ClipboardText weight="regular" className="w-3.5 h-3.5" />,
                disabled: !hasClipboard,
                onSelect: () => onPasteObjects('in_place'),
              },
            ]
          : []),
        ...(onDuplicateObjects
          ? [
              {
                type: 'item' as const,
                id: 'outline-duplicate',
                label: tr('Duplicate', 'تكرار'),
                shortcut: 'Ctrl+D',
                icon: <CopySimple weight="fill" className="w-3.5 h-3.5" />,
                disabled: !hasTargets,
                onSelect: () => onDuplicateObjects(targetIds),
              },
            ]
          : []),
        ...(onDeleteObjects
          ? [
              {
                type: 'item' as const,
                id: 'outline-delete-objects',
                label:
                  targetIds.length > 1
                    ? tr(`Delete ${targetIds.length} Objects`, `حذف ${targetIds.length} عناصر`)
                    : tr('Delete', 'حذف'),
                shortcut: 'Del',
                icon: <Trash weight="fill" className="w-3.5 h-3.5" />,
                danger: true,
                disabled: !hasTargets,
                onSelect: () => onDeleteObjects(targetIds),
              },
            ]
          : []),
        { type: 'separator' },
        ...(onSelectAllObjects
          ? [
              {
                type: 'item' as const,
                id: 'outline-select-all',
                label: tr('Select All', 'تحديد الكل'),
                shortcut: 'Ctrl+A',
                icon: <SelectionAll weight="fill" className="w-3.5 h-3.5" />,
                disabled: selectableCount === 0,
                onSelect: onSelectAllObjects,
              },
            ]
          : []),
        {
          type: 'submenu',
          id: 'outline-transform-sub',
          label: tr('Transform & Flip', 'التحويل والقلب'),
          icon: <FlipHorizontal weight="fill" className="w-3.5 h-3.5" />,
          disabled: !glyph.asset,
          items: [
            ...(onFlipObjects
              ? [
                  {
                    type: 'item' as const,
                    id: 'outline-flip-h',
                    label: tr('Flip Horizontal', 'قلب أفقي'),
                    icon: <FlipHorizontal weight="fill" className="w-3.5 h-3.5" />,
                    disabled: !hasTargets,
                    onSelect: () => onFlipObjects('horizontal', targetIds),
                  },
                  {
                    type: 'item' as const,
                    id: 'outline-flip-v',
                    label: tr('Flip Vertical', 'قلب عمودي'),
                    icon: <FlipVertical weight="fill" className="w-3.5 h-3.5" />,
                    disabled: !hasTargets,
                    onSelect: () => onFlipObjects('vertical', targetIds),
                  },
                  { type: 'separator' as const },
                ]
              : []),
            { type: 'item', id: 'outline-reverse-contour', label: tr('Reverse Contour', 'عكس اتجاه المسار'), icon: <ArrowsLeftRight weight="fill" className="w-3.5 h-3.5" />, disabled: !glyph.asset, onSelect: handleReverseContour },
            {
              type: 'item',
              id: 'outline-autofix-winding',
              label: windingReport?.hasWindingIssues ? tr(`Auto-Fix Winding (${windingReport.conflictCount})`, `إصلاح اتجاه المسار (${windingReport.conflictCount})`) : tr('Auto-Fix Winding Direction', 'إصلاح اتجاه المسار تلقائياً'),
              icon: <Sparkle weight="fill" className="w-3.5 h-3.5" />,
              disabled: !glyph.asset || !windingReport?.hasWindingIssues,
              onSelect: handleAutoFixWinding,
            },
            { type: 'separator' },
            { type: 'item', id: 'outline-reset', label: tr('Reset Transform', 'إعادة ضبط التحويل'), icon: <ArrowCounterClockwise weight="fill" className="w-3.5 h-3.5" />, disabled: !glyph.asset, onSelect: handleResetTransform },
            {
              type: 'item',
              id: 'outline-lock-aspect',
              label: tr('Lock Aspect Ratio', 'قفل نسبة الأبعاد'),
              checked: glyph.metrics.lockAspectRatio,
              icon: <Lock weight="fill" className="w-3.5 h-3.5" />,
              onSelect: () => {
                recordHistoryPoint();
                onUpdateGlyph(glyph.id, { metrics: { ...glyph.metrics, lockAspectRatio: !glyph.metrics.lockAspectRatio } });
              },
            },
          ],
        },
        {
          type: 'submenu',
          id: 'outline-align-sub',
          label: tr('Align & Normalize', 'المحاذاة والتسوية'),
          icon: <AlignCenterHorizontalSimple weight="fill" className="w-3.5 h-3.5" />,
          disabled: !glyph.asset,
          items: [
            { type: 'item', id: 'align-left-lsb', label: tr('Align Left to LSB', 'محاذاة اليسار إلى LSB'), icon: <AlignLeftSimple weight="fill" className="w-3.5 h-3.5" />, onSelect: () => handleAlignOutline('align_lsb') },
            { type: 'item', id: 'align-center-aw', label: tr('Center Horizontally in AW', 'توسيط أفقي في عرض التقدم'), icon: <AlignCenterHorizontalSimple weight="fill" className="w-3.5 h-3.5" />, onSelect: () => handleAlignOutline('center_horizontal') },
            { type: 'item', id: 'align-right-rsb', label: tr('Align Right to RSB', 'محاذاة اليمين إلى RSB'), icon: <AlignRightSimple weight="fill" className="w-3.5 h-3.5" />, onSelect: () => handleAlignOutline('align_rsb') },
            { type: 'separator' },
            { type: 'item', id: 'align-baseline', label: tr('Snap Bottom to Baseline', 'محاذاة الأسفل لخط الأساس'), icon: <AlignBottomSimple weight="fill" className="w-3.5 h-3.5" />, onSelect: () => handleAlignOutline('snap_baseline') },
            { type: 'item', id: 'align-arabic-body', label: tr('Fit Arabic Body Height', 'ملاءمة ارتفاع جسم الحرف العربي'), onSelect: () => handleAlignOutline('fit_arabic_body') },
            { type: 'item', id: 'align-asc-desc', label: tr('Fit Ascender..Descender', 'ملاءمة بين الصاعد والهابط'), onSelect: () => handleAlignOutline('fit_ascender') },
            { type: 'separator' },
            { type: 'item', id: 'align-balance-bearings', label: tr('Balance LSB & RSB', 'موازنة الهوامش LSB و RSB'), icon: <ArrowsLeftRight weight="fill" className="w-3.5 h-3.5" />, onSelect: () => handleAlignOutline('balance_bearings') },
          ],
        },
        {
          type: 'submenu',
          id: 'outline-boolean-sub',
          label: tr('Boolean Operations', 'العمليات البولينية'),
          icon: <Unite weight="fill" className="w-3.5 h-3.5" />,
          disabled: !glyph.asset,
          items: [
            {
              type: 'item',
              id: 'outline-boolean-union',
              label: tr('Union / Remove Overlap', 'دمج / توحيد المسارات'),
              shortcut: 'Shift+U',
              icon: <Unite weight="fill" className="w-3.5 h-3.5" />,
              onSelect: () => (handleBooleanOp ? handleBooleanOp('union') : handleUnionContours()),
            },
            {
              type: 'item',
              id: 'outline-boolean-subtract',
              label: tr('Subtract (Minus Front)', 'طرح (قص الأمامي)'),
              icon: <Subtract weight="fill" className="w-3.5 h-3.5" />,
              onSelect: () => handleBooleanOp?.('subtract'),
            },
            {
              type: 'item',
              id: 'outline-boolean-intersect',
              label: tr('Intersect', 'تقاطع'),
              icon: <Intersect weight="fill" className="w-3.5 h-3.5" />,
              onSelect: () => handleBooleanOp?.('intersect'),
            },
            {
              type: 'item',
              id: 'outline-boolean-exclude',
              label: tr('Exclude (XOR)', 'استبعاد (XOR)'),
              icon: <Exclude weight="fill" className="w-3.5 h-3.5" />,
              onSelect: () => handleBooleanOp?.('exclude'),
            },
          ],
        },
        ...(handleToggleSimplify
          ? [
              {
                type: 'item' as const,
                id: 'outline-simplify-path',
                label: tr('Simplify / Clean Path…', 'تبسيط وتنعيم المسار…'),
                icon: <Sparkle weight="fill" className="w-3.5 h-3.5" />,
                disabled: !glyph.asset,
                onSelect: handleToggleSimplify,
              },
            ]
          : []),
        { type: 'separator' },
        {
          type: 'submenu',
          id: 'outline-guides-sub',
          label: tr('Guides & Anchors', 'الأدلة والأنكورز'),
          icon: <Ruler weight="fill" className="w-3.5 h-3.5" />,
          items: [
            {
              type: 'item',
              id: 'outline-center-vguide',
              label: tr('Add Center Vertical Guide', 'إضافة دليل عمودي بالمنتصف'),
              disabled: !transformedBounds,
              icon: <Ruler weight="fill" className="w-3.5 h-3.5" />,
              onSelect: () => {
                if (!transformedBounds) return;
                addUserGuideAt('vertical', Math.round((transformedBounds.minX + transformedBounds.maxX) / 2), tr(`${glyph.productionName} Center`, `منتصف ${glyph.productionName}`), 'glyph');
              },
            },
            {
              type: 'item',
              id: 'outline-top-hguide',
              label: tr('Add Top Horizontal Guide', 'إضافة دليل أفقي بالأعلى'),
              disabled: !transformedBounds,
              icon: <Ruler weight="fill" className="w-3.5 h-3.5" />,
              onSelect: () => {
                if (!transformedBounds) return;
                addUserGuideAt('horizontal', Math.round(transformedBounds.maxY), tr(`${glyph.productionName} Top`, `أعلى ${glyph.productionName}`), 'glyph');
              },
            },
            { type: 'separator' },
            {
              type: 'item',
              id: 'outline-auto-anchors',
              label: tr('Auto-Place Anchors', 'توزيع الأنكورز تلقائياً'),
              icon: <Sparkle weight="fill" className="w-3.5 h-3.5" />,
              onSelect: () => {
                const nextAnchors = buildMissingRecommendedAnchors(glyph, project.metrics);
                if (nextAnchors.length === glyph.anchors.length) return;
                recordHistoryPoint();
                onUpdateGlyph(glyph.id, { anchors: nextAnchors });
                setSelectedAnchorId(nextAnchors[nextAnchors.length - 1]?.id ?? null);
                setInspectorTab('anchors');
              },
            },
          ],
        },
        {
          type: 'submenu',
          id: 'outline-status-sub',
          label: tr('Slot Status', 'حالة الخانة'),
          icon: <CheckCircle weight="fill" className="w-3.5 h-3.5" />,
          items: (['imported', 'needs_review', 'ready'] as const).map((st) => ({
            type: 'item',
            id: `outline-status-${st}`,
            label: localizeGlyphStatus(st, locale),
            checked: glyph.status === st,
            onSelect: () => onSetGlyphStatus(glyph.id, st),
          })),
        },
        { type: 'separator' },
        { type: 'item', id: 'outline-replace-svg', label: tr('Replace SVG…', 'استبدال SVG…'), icon: <ArrowsClockwise weight="fill" className="w-3.5 h-3.5" />, onSelect: () => onOpenImportModal(glyph.id) },
        { type: 'item', id: 'outline-remove', label: tr('Clear Entire Glyph…', 'مسح كامل الحرف…'), icon: <Trash weight="fill" className="w-3.5 h-3.5" />, danger: true, onSelect: () => { setInspectorTab('transform'); setConfirmRemove(true); } },
      ];
    }

    if (t.kind === 'anchor') {
      const anc = glyph.anchors.find((a) => a.id === t.anchorId);
      if (!anc) return EMPTY_MENU_ENTRIES;
      return [
        { type: 'header', label: tr(`Anchor · ${anc.name}`, `نقطة أنكور · ${anc.name}`), badge: `${anc.x}, ${anc.y}u` },
        {
          type: 'item',
          id: 'anchor-center-x',
          label: tr('Center Horizontally on Outline', 'توسيط أفقي على المسار'),
          icon: <AlignCenterHorizontalSimple weight="fill" className="w-3.5 h-3.5" />,
          onSelect: () => {
            const centerX = computeCenteredAnchorX(glyph);
            recordHistoryPoint();
            onUpdateGlyph(glyph.id, { anchors: glyph.anchors.map((a) => (a.id === anc.id ? { ...a, x: centerX } : a)) });
          },
        },
        {
          type: 'submenu',
          id: 'anchor-class-sub',
          label: tr('Anchor Class', 'نوع نقطة الأنكور'),
          icon: <Target weight="fill" className="w-3.5 h-3.5" />,
          items: ALL_ANCHOR_CLASSES.map((cls) => ({
            type: 'item',
            id: `anchor-cls-${cls}`,
            label: localizeAnchorClassLabel(cls, locale),
            checked: anc.anchorClass === cls,
            onSelect: () => {
              recordHistoryPoint();
              onUpdateGlyph(glyph.id, { anchors: glyph.anchors.map((a) => (a.id === anc.id ? { ...a, anchorClass: cls } : a)) });
            },
          })),
        },
        {
          type: 'item',
          id: 'anchor-snap-nearest',
          label: tr('Snap to Nearest Metric / Guide', 'التقاط لأقرب مقياس أو دليل'),
          icon: <Magnet weight="fill" className="w-3.5 h-3.5" />,
          onSelect: () => {
            const snapped = snapAnchorPosition({
              rawX: anc.x, rawY: anc.y, glyph, fontMetrics: project.metrics, projectGuides: project.userGuides,
              snapPreferences: { ...project.snapPreferences, enabled: true }, pixelsPerUnit: viewport.pixelsPerUnit,
              excludeAnchorId: anc.id, altBypass: false,
            });
            recordHistoryPoint();
            onUpdateGlyph(glyph.id, { anchors: glyph.anchors.map((a) => (a.id === anc.id ? { ...a, x: snapped.x, y: snapped.y } : a)) });
          },
        },
        { type: 'separator' },
        {
          type: 'item',
          id: 'anchor-add-vh-guides',
          label: tr('Add V & H Guides Here', 'إضافة دليل عمودي وأفقي هنا'),
          icon: <Ruler weight="fill" className="w-3.5 h-3.5" />,
          onSelect: () => {
            recordHistoryPoint();
            const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            const vGuide: Guide = { id: `guide_v_${stamp}`, orientation: 'vertical', position: Math.round(anc.x), label: `${anc.name} X`, locked: false, visible: true, scope: 'glyph' };
            const hGuide: Guide = { id: `guide_h_${stamp}`, orientation: 'horizontal', position: Math.round(anc.y), label: `${anc.name} Y`, locked: false, visible: true, scope: 'glyph' };
            onUpdateGlyph(glyph.id, { guides: [...glyph.guides, vGuide, hGuide] });
            setSelectedGuideId(vGuide.id);
          },
        },
        {
          type: 'item',
          id: 'anchor-duplicate',
          label: tr('Duplicate Anchor', 'تكرار نقطة الأنكور'),
          icon: <Copy weight="fill" className="w-3.5 h-3.5" />,
          onSelect: () => {
            recordHistoryPoint();
            const uniqueName = ensureUniqueAnchorName(`${anc.name}_copy`, glyph.anchors);
            const dup: Anchor = { ...anc, id: `anc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, name: uniqueName, x: anc.x + 25 };
            onUpdateGlyph(glyph.id, { anchors: [...glyph.anchors, dup] });
            setSelectedAnchorId(dup.id);
            setInspectorTab('anchors');
          },
        },
        { type: 'separator' },
        {
          type: 'item',
          id: 'anchor-delete',
          label: tr('Delete Anchor', 'حذف نقطة الأنكور'),
          shortcut: 'Del',
          icon: <Trash weight="fill" className="w-3.5 h-3.5" />,
          danger: true,
          onSelect: () => {
            recordHistoryPoint();
            const remaining = glyph.anchors.filter((a) => a.id !== anc.id);
            onUpdateGlyph(glyph.id, { anchors: remaining });
            if (selectedAnchorId === anc.id) setSelectedAnchorId(remaining[0]?.id ?? null);
          },
        },
      ];
    }

    if (t.kind === 'advance_width') {
      const halfAw = Math.round(glyph.metrics.advanceWidth / 2);
      return [
        { type: 'header', label: tr('Advance Width', 'عرض التقدم (AW)'), badge: `${glyph.metrics.advanceWidth}u` },
        { type: 'item', id: 'aw-balance-bearings', label: tr('Balance LSB & RSB', 'موازنة الهوامش LSB و RSB'), icon: <ArrowsLeftRight weight="fill" className="w-3.5 h-3.5" />, disabled: !glyph.asset, onSelect: () => handleAlignOutline('balance_bearings') },
        { type: 'item', id: 'aw-reset-default', label: tr(`Reset AW to Default (${m.defaultAdvanceWidth}u)`, `إعادة AW للافتراضي (${m.defaultAdvanceWidth}u)`), icon: <ArrowCounterClockwise weight="fill" className="w-3.5 h-3.5" />, onSelect: () => handleMetricInputChange('advanceWidth', String(m.defaultAdvanceWidth)) },
        { type: 'separator' },
        { type: 'item', id: 'aw-guide-half', label: tr(`Add Guide at AW/2 (${halfAw}u)`, `إضافة دليل عند AW/2 (${halfAw}u)`), icon: <Ruler weight="fill" className="w-3.5 h-3.5" />, onSelect: () => addUserGuideAt('vertical', halfAw, tr('Advance Center (AW/2)', 'منتصف العرض (AW/2)'), 'project') },
        { type: 'item', id: 'aw-guide-edge', label: tr(`Add Guide at AW (${glyph.metrics.advanceWidth}u)`, `إضافة دليل عند AW (${glyph.metrics.advanceWidth}u)`), icon: <Ruler weight="fill" className="w-3.5 h-3.5" />, onSelect: () => addUserGuideAt('vertical', glyph.metrics.advanceWidth, tr('Advance Width', 'عرض التقدم'), 'glyph') },
      ];
    }

    if (t.kind === 'lsb') {
      return [
        { type: 'header', label: tr('Left Side Bearing', 'الهامش الأيسر (LSB)'), badge: `${glyph.metrics.leftSideBearing}u` },
        {
          type: 'item',
          id: 'lsb-set-default',
          label: tr(`Set LSB to Default (${m.defaultSideBearing}u)`, `ضبط LSB للافتراضي (${m.defaultSideBearing}u)`),
          icon: <AlignLeftSimple weight="fill" className="w-3.5 h-3.5" />,
          disabled: !glyph.asset,
          onSelect: () => {
            if (!glyph.asset) return;
            recordHistoryPoint();
            const nextMetrics = computeLeftSideBearingAdjustment({ targetLsbFontX: m.defaultSideBearing, initialMetrics: glyph.metrics, rawBounds: glyph.asset.boundsInFontUnits });
            onUpdateGlyph(glyph.id, { metrics: nextMetrics });
          },
        },
        { type: 'item', id: 'lsb-balance-bearings', label: tr('Balance LSB & RSB', 'موازنة الهوامش LSB و RSB'), icon: <ArrowsLeftRight weight="fill" className="w-3.5 h-3.5" />, disabled: !glyph.asset, onSelect: () => handleAlignOutline('balance_bearings') },
        { type: 'item', id: 'lsb-center-aw', label: tr('Center Outline in AW', 'توسيط المسار في عرض التقدم'), icon: <AlignCenterHorizontalSimple weight="fill" className="w-3.5 h-3.5" />, disabled: !glyph.asset, onSelect: () => handleAlignOutline('center_horizontal') },
      ];
    }

    return buildCanvasMenuEntries(t, stageDeps);
  })();

  return {
    contextMenu,
    setContextMenu,
    openContextMenu,
    contextMenuEntries,
  };
}
