import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { hasOpenModalDialog, isTypingTarget, resolveShortcutKey } from '../../../domain/domUtils';
import { calculateRightSideBearing } from '../../../domain/fontUnits';
import {
  balanceSelectedNodesHandles,
  buildDrawnGlyphPatch,
  buildEditableGraphFromGlyph,
  convertSelectedNodesType,
  cycleNodeSelection,
  deleteSelectedNodes,
  deleteSelectedNodesSmart,
  moveNodeHandle,
  moveSelectedNodes,
  retractSingleHandle,
  serializeGraphToGlyphAssetUpdate,
} from '../../../domain/nodeToolEngine';
import {
  appendContourToGraph,
  createContourFromPenPoints,
  duplicateContoursInGraph,
  type PenDraftPoint,
} from '../../../domain/proVectorTools';
import type { FontProject, GlyphDefinition } from '../../../domain/types';
import type { WorkspaceSnapshot } from '../../../domain/workspaceEngine';
import type { ActiveTool, InspectorTab } from '../workspaceTypes';

interface UseWorkspaceKeyboardShortcutsParams {
  project: FontProject;
  glyph: GlyphDefinition | null;
  activeTool: ActiveTool;
  setActiveTool: Dispatch<SetStateAction<ActiveTool>>;
  setSpacePressed: Dispatch<SetStateAction<boolean>>;
  inspectorTab: InspectorTab;
  setInspectorTab: Dispatch<SetStateAction<InspectorTab>>;
  selectedAnchorId: string | null;
  setSelectedAnchorId: Dispatch<SetStateAction<string | null>>;
  selectedNodeIds: string[];
  setSelectedNodeIds: Dispatch<SetStateAction<string[]>>;
  selectedHandle: { nodeId: string; which: 'in' | 'out' } | null;
  setSelectedHandle: Dispatch<SetStateAction<{ nodeId: string; which: 'in' | 'out' } | null>>;
  penDraftPoints: PenDraftPoint[];
  setPenDraftPoints: Dispatch<SetStateAction<PenDraftPoint[]>>;
  setShowNodes: Dispatch<SetStateAction<boolean>>;
  setShowDimensions: Dispatch<SetStateAction<boolean>>;
  setWireframeMode: Dispatch<SetStateAction<boolean>>;
  setShowCrosshair: Dispatch<SetStateAction<boolean>>;
  setShowCurvatureComb?: Dispatch<SetStateAction<boolean>>;
  setShowContextPreview: Dispatch<SetStateAction<boolean>>;
  setShowMarkCloud?: Dispatch<SetStateAction<boolean>>;
  measurementSegment?: { p1: { x: number; y: number }; p2: { x: number; y: number } } | null;
  setMeasurementSegment: Dispatch<
    SetStateAction<{ p1: { x: number; y: number }; p2: { x: number; y: number } } | null>
  >;
  onDeletePinnedRuler?: (rulerId: string) => void;
  onClearDrag: () => void;
  onClearContextMenu: () => void;
  onCancelSimplify?: () => void;
  onCancelExpandStroke?: () => void;
  handleCommitCalligraphyDraft?: (expand?: boolean) => void;
  handleUndo: () => void;
  handleRedo: () => void;
  handleZoomByFactor: (factor: number) => void;
  handleFitGlyph: () => void;
  handleZoomHundredPercent: () => void;
  toggleGrid: () => void;
  toggleMasterSnap: () => void;
  recordHistoryPoint: (snapshotBefore?: WorkspaceSnapshot | null) => void;
  onSelectGlyph: (glyphId: string) => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>, immediate?: boolean) => void;
  handleUnionContours?: () => void;
  penDrawMode?: 'contour' | 'live_spine';
  onCommitPenAsLiveSpine?: (closed?: boolean) => void;
  onCommitCalligraphyAsLiveSpine?: () => void;
  selectedWidthStopId?: string | null;
  onDeleteSelectedWidthStop?: () => void;
  selectedSpineNode?: { spineId: string; nodeId: string } | null;
  onDeleteSelectedSpineNode?: () => void;
  onToggleSelectedSpineNodeType?: () => void;
  selectedObjectIds?: string[];
  setSelectedObjectIds?: Dispatch<SetStateAction<string[]>>;
  onSelectAllObjects?: () => void;
  onDuplicateSelectedObjects?: () => void;
  onCutSelectedObjects?: () => void;
  onCopySelectedObjects?: () => void;
  onPasteClipboardObjects?: () => void;
  onPasteClipboardObjectsInPlace?: () => void;
  onDeleteSelectedObjects?: () => void;
  onNudgeSelectedObjects?: (dx: number, dy: number) => void;
}

export interface WorkspaceKeyboardEventLike {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  target: EventTarget | null;
  preventDefault: () => void;
}

export interface WorkspaceKeyHandlerContext extends UseWorkspaceKeyboardShortcutsParams {
  setAltPressed: Dispatch<SetStateAction<boolean>>;
  setShiftPressed: Dispatch<SetStateAction<boolean>>;
}

export function handleWorkspaceKeyDown(
  e: WorkspaceKeyboardEventLike,
  ctx: WorkspaceKeyHandlerContext,
): void {
  const {
    project,
    glyph,
    activeTool,
    setActiveTool,
    setSpacePressed,
    inspectorTab,
    setInspectorTab,
    selectedAnchorId,
    setSelectedAnchorId,
    selectedNodeIds,
    setSelectedNodeIds,
    selectedHandle,
    setSelectedHandle,
    penDraftPoints,
    setPenDraftPoints,
    setShowNodes,
    setShowDimensions,
    setWireframeMode,
    setShowCrosshair,
    setShowCurvatureComb,
    setShowContextPreview,
    setShowMarkCloud,
    measurementSegment,
    setMeasurementSegment,
    onDeletePinnedRuler,
    onClearDrag,
    onClearContextMenu,
    onCancelSimplify,
    onCancelExpandStroke,
    handleCommitCalligraphyDraft,
    handleUndo,
    handleRedo,
    handleZoomByFactor,
    handleFitGlyph,
    handleZoomHundredPercent,
    toggleGrid,
    toggleMasterSnap,
    recordHistoryPoint,
    onSelectGlyph,
    onUpdateGlyph,
    handleUnionContours,
    penDrawMode,
    onCommitPenAsLiveSpine,
    onCommitCalligraphyAsLiveSpine,
    selectedWidthStopId,
    onDeleteSelectedWidthStop,
    selectedSpineNode,
    onDeleteSelectedSpineNode,
    onToggleSelectedSpineNodeType,
    selectedObjectIds = [],
    setSelectedObjectIds,
    onSelectAllObjects,
    onDuplicateSelectedObjects,
    onCutSelectedObjects,
    onCopySelectedObjects,
    onPasteClipboardObjects,
    onPasteClipboardObjectsInPlace,
    onDeleteSelectedObjects,
    onNudgeSelectedObjects,
    setAltPressed,
    setShiftPressed,
  } = ctx;

  if (hasOpenModalDialog()) return;

  if (e.key === 'Alt') setAltPressed(true);
  if (e.key === 'Shift') setShiftPressed(true);
  if (e.code === 'Space' && !isTypingTarget(e.target)) {
    e.preventDefault();
    setSpacePressed(true);
  }

  const shortcutKey = resolveShortcutKey(e);

  if ((e.metaKey || e.ctrlKey) && !e.altKey && shortcutKey === 'z') {
    if (isTypingTarget(e.target)) return;
    e.preventDefault();
    if (e.shiftKey) handleRedo();
    else handleUndo();
    return;
  }

  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && shortcutKey === 'y') {
    if (isTypingTarget(e.target)) return;
    e.preventDefault();
    handleRedo();
    return;
  }

  if (isTypingTarget(e.target)) return;

  const hasModifier = e.ctrlKey || e.metaKey || e.altKey;
  const lower = shortcutKey;

  if ((e.metaKey || e.ctrlKey) && !e.altKey && lower === 'a') {
    e.preventDefault();
    if (activeTool === 'nodes' && glyph?.asset) {
      const graph = buildEditableGraphFromGlyph(glyph);
      const allNodeIds = graph.contours
        .filter((c) => !c.layerMeta?.sourceSpineId && c.layerMeta?.visible !== false && !c.layerMeta?.locked)
        .flatMap((c) => c.nodes.map((n) => n.id));
      setSelectedNodeIds(allNodeIds);
      setSelectedHandle(null);
    } else if (onSelectAllObjects) {
      onSelectAllObjects();
    }
    return;
  }

  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && lower === 'x') {
    if (onCutSelectedObjects) {
      e.preventDefault();
      onCutSelectedObjects();
      return;
    }
  }

  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && lower === 'c') {
    if (onCopySelectedObjects) {
      e.preventDefault();
      onCopySelectedObjects();
      return;
    }
  }

  if ((e.metaKey || e.ctrlKey) && !e.altKey && e.shiftKey && lower === 'v') {
    if (onPasteClipboardObjectsInPlace) {
      e.preventDefault();
      onPasteClipboardObjectsInPlace();
      return;
    }
  }

  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && lower === 'v') {
    if (onPasteClipboardObjects) {
      e.preventDefault();
      onPasteClipboardObjects();
      return;
    }
  }

  if (!hasModifier && lower === 'v') {
    setActiveTool('select');
  } else if (!hasModifier && lower === 'h') {
    setActiveTool('pan');
  } else if (!hasModifier && lower === 'p') {
    setActiveTool('pen');
  } else if (!hasModifier && lower === 'q') {
    setActiveTool('calligraphy');
  } else if (!hasModifier && lower === 'r') {
    setActiveTool('shapes');
  } else if (!hasModifier && lower === 'k') {
    setActiveTool('knife');
  } else if (!hasModifier && lower === 'a') {
    setActiveTool('anchor');
    setInspectorTab('anchors');
  } else if (!hasModifier && lower === 'l') {
    setInspectorTab('layers');
  } else if (!hasModifier && e.shiftKey && lower === 'm') {
    e.preventDefault();
    setShowMarkCloud?.((prev) => !prev);
  } else if (
    !hasModifier &&
    lower === 'm' &&
    !(
      activeTool === 'nodes' &&
      glyph?.asset &&
      (selectedNodeIds.length > 0 || selectedHandle !== null || selectedSpineNode !== null)
    )
  ) {
    setActiveTool('measure');
  } else if (
    !hasModifier &&
    (lower === 'm' || e.key === 'Enter') &&
    activeTool === 'nodes' &&
    selectedSpineNode &&
    selectedNodeIds.length === 0 &&
    selectedHandle === null &&
    onToggleSelectedSpineNodeType
  ) {
    e.preventDefault();
    onToggleSelectedSpineNodeType();
  } else if (
    !hasModifier &&
    (lower === 'm' || e.key === 'Enter') &&
    activeTool === 'nodes' &&
    glyph?.asset &&
    (selectedNodeIds.length > 0 || selectedHandle !== null)
  ) {
    e.preventDefault();
    const targetIds =
      selectedNodeIds.length > 0
        ? new Set(selectedNodeIds)
        : new Set([selectedHandle!.nodeId]);
    const graph = buildEditableGraphFromGlyph(glyph);
    const nextGraph = convertSelectedNodesType(graph, targetIds);
    recordHistoryPoint();
    const update = serializeGraphToGlyphAssetUpdate(nextGraph, glyph);
    onUpdateGlyph(
      glyph.id,
      {
        asset: {
          ...glyph.asset,
          normalizedPathData: update.normalizedPathData,
          boundsInFontUnits: update.boundsInFontUnits,
          cornerNodeKeys:
            update.cornerNodeKeys.length > 0 ? update.cornerNodeKeys : undefined,
        },
        metrics: update.metrics,
      },
      true,
    );
  } else if (!hasModifier && lower === 'b' && activeTool === 'nodes' && glyph?.asset) {
    e.preventDefault();
    const targetIds =
      selectedNodeIds.length > 0
        ? new Set(selectedNodeIds)
        : selectedHandle
          ? new Set([selectedHandle.nodeId])
          : new Set<string>();
    const graph = buildEditableGraphFromGlyph(glyph);
    const nextGraph = balanceSelectedNodesHandles(graph, targetIds);
    if (nextGraph !== graph) {
      recordHistoryPoint();
      const update = serializeGraphToGlyphAssetUpdate(nextGraph, glyph);
      onUpdateGlyph(
        glyph.id,
        {
          asset: {
            ...glyph.asset,
            normalizedPathData: update.normalizedPathData,
            boundsInFontUnits: update.boundsInFontUnits,
            cornerNodeKeys:
              update.cornerNodeKeys.length > 0 ? update.cornerNodeKeys : undefined,
          },
          metrics: update.metrics,
        },
        true,
      );
    }
  } else if (!hasModifier && lower === 'g') {
    toggleGrid();
  } else if (!hasModifier && lower === 's') {
    toggleMasterSnap();
  } else if (!hasModifier && lower === 'n') {
    setActiveTool((prev) => (prev === 'nodes' ? 'select' : 'nodes'));
  } else if ((e.metaKey || e.ctrlKey) && lower === 'd') {
    e.preventDefault();
    if (
      onDuplicateSelectedObjects &&
      (selectedObjectIds.length > 0 || activeTool === 'select')
    ) {
      onDuplicateSelectedObjects();
    } else if (glyph?.asset) {
      const graph = buildEditableGraphFromGlyph(glyph);
      const dup = duplicateContoursInGraph(graph, selectedNodeIds, { x: 40, y: 0 });
      recordHistoryPoint();
      const update = serializeGraphToGlyphAssetUpdate(dup.graph, glyph);
      onUpdateGlyph(
        glyph.id,
        {
          asset: {
            ...glyph.asset,
            normalizedPathData: update.normalizedPathData,
            boundsInFontUnits: update.boundsInFontUnits,
            cornerNodeKeys:
              update.cornerNodeKeys.length > 0 ? update.cornerNodeKeys : undefined,
            contourMetadata: update.contourMetadata,
          },
          metrics: update.metrics,
        },
        true,
      );
      setSelectedNodeIds(dup.duplicatedNodeIds);
    }
  } else if (!hasModifier && e.shiftKey && lower === 'u') {
    e.preventDefault();
    handleUnionContours?.();
  } else if (!hasModifier && lower === 'd') {
    setShowDimensions((prev) => !prev);
  } else if (!hasModifier && e.shiftKey && lower === 'w') {
    e.preventDefault();
    setWireframeMode((prev) => !prev);
  } else if (!hasModifier && !e.shiftKey && lower === 'w') {
    setActiveTool('width');
    setInspectorTab('transform');
  } else if (!hasModifier && e.shiftKey && lower === 'c') {
    e.preventDefault();
    setShowCurvatureComb?.((prev) => !prev);
  } else if (!hasModifier && lower === 'c') {
    setShowCrosshair((prev) => !prev);
  } else if (!hasModifier && lower === 'j') {
    setShowContextPreview((prev) => !prev);
  } else if (!hasModifier && lower === '[' && glyph && project.glyphs.length > 1) {
    e.preventDefault();
    const idx = project.glyphs.findIndex((g) => g.id === glyph.id);
    if (idx >= 0) {
      const prevIdx = (idx - 1 + project.glyphs.length) % project.glyphs.length;
      onSelectGlyph(project.glyphs[prevIdx].id);
    }
  } else if (!hasModifier && lower === ']' && glyph && project.glyphs.length > 1) {
    e.preventDefault();
    const idx = project.glyphs.findIndex((g) => g.id === glyph.id);
    if (idx >= 0) {
      const nextIdx = (idx + 1) % project.glyphs.length;
      onSelectGlyph(project.glyphs[nextIdx].id);
    }
  } else if (e.key === 'Enter' && activeTool === 'pen' && penDraftPoints.length >= 2 && glyph) {
    e.preventDefault();
    if (penDrawMode === 'live_spine' && onCommitPenAsLiveSpine) {
      onCommitPenAsLiveSpine(false);
    } else {
      const baseGraph = glyph.asset
        ? buildEditableGraphFromGlyph(glyph)
        : { contours: [], pathEntryCount: 0 };
      const contour = createContourFromPenPoints(
        penDraftPoints,
        penDraftPoints.length >= 3,
        baseGraph,
      );
      if (contour) {
        const nextGraph = appendContourToGraph(baseGraph, contour);
        recordHistoryPoint();
        onUpdateGlyph(glyph.id, buildDrawnGlyphPatch(nextGraph, glyph), true);
        setPenDraftPoints([]);
        setShowNodes(true);
      }
    }
  } else if (
    e.key === 'Enter' &&
    activeTool === 'calligraphy' &&
    penDraftPoints.length >= 2 &&
    glyph
  ) {
    e.preventDefault();
    if (onCommitCalligraphyAsLiveSpine) {
      onCommitCalligraphyAsLiveSpine();
    } else {
      handleCommitCalligraphyDraft?.(true);
    }
  } else if (
    (e.key === 'Delete' || e.key === 'Backspace') &&
    (activeTool === 'pen' || activeTool === 'calligraphy') &&
    penDraftPoints.length > 0
  ) {
    e.preventDefault();
    setPenDraftPoints((prev) => prev.slice(0, -1));
  } else if (e.key === 'Escape') {
    setMeasurementSegment(null);
    onClearContextMenu();
    onCancelSimplify?.();
    onCancelExpandStroke?.();
    setSelectedNodeIds([]);
    setSelectedHandle(null);
    setSelectedObjectIds?.([]);
    setPenDraftPoints([]);
    onClearDrag();
  } else if (
    (e.key === 'Delete' || e.key === 'Backspace') &&
    activeTool === 'select' &&
    selectedObjectIds.length > 0 &&
    onDeleteSelectedObjects
  ) {
    e.preventDefault();
    onDeleteSelectedObjects();
  } else if (
    e.key === 'Tab' &&
    !hasModifier &&
    activeTool === 'nodes' &&
    glyph?.asset
  ) {
    e.preventDefault();
    const graph = buildEditableGraphFromGlyph(glyph);
    const nextId = cycleNodeSelection(graph, selectedNodeIds, e.shiftKey ? -1 : 1);
    if (nextId) {
      setSelectedNodeIds([nextId]);
      setSelectedHandle(null);
    }
  } else if (
    (e.key === 'Delete' || e.key === 'Backspace') &&
    glyph?.asset &&
    activeTool === 'nodes' &&
    selectedHandle !== null
  ) {
    e.preventDefault();
    const graph = buildEditableGraphFromGlyph(glyph);
    const nextGraph = retractSingleHandle(
      graph,
      selectedHandle.nodeId,
      selectedHandle.which,
    );
    if (nextGraph !== graph) {
      recordHistoryPoint();
      const update = serializeGraphToGlyphAssetUpdate(nextGraph, glyph);
      onUpdateGlyph(
        glyph.id,
        {
          asset: {
            ...glyph.asset,
            normalizedPathData: update.normalizedPathData,
            boundsInFontUnits: update.boundsInFontUnits,
            cornerNodeKeys:
              update.cornerNodeKeys.length > 0 ? update.cornerNodeKeys : undefined,
          },
          metrics: update.metrics,
        },
        true,
      );
      setSelectedNodeIds([selectedHandle.nodeId]);
      setSelectedHandle(null);
    }
  } else if (
    (e.key === 'Delete' || e.key === 'Backspace') &&
    glyph?.asset &&
    activeTool === 'nodes' &&
    selectedNodeIds.length > 0
  ) {
    e.preventDefault();
    const graph = buildEditableGraphFromGlyph(glyph);
    const { graph: nextGraph, deletedCount } = e.altKey
      ? deleteSelectedNodes(graph, new Set(selectedNodeIds))
      : deleteSelectedNodesSmart(graph, new Set(selectedNodeIds));
    if (deletedCount > 0) {
      recordHistoryPoint();
      const update = serializeGraphToGlyphAssetUpdate(nextGraph, glyph);
      onUpdateGlyph(
        glyph.id,
        {
          asset: {
            ...glyph.asset,
            normalizedPathData: update.normalizedPathData,
            boundsInFontUnits: update.boundsInFontUnits,
            cornerNodeKeys:
              update.cornerNodeKeys.length > 0 ? update.cornerNodeKeys : undefined,
            contourMetadata: update.contourMetadata,
          },
          metrics: update.metrics,
        },
        true,
      );
      setSelectedNodeIds([]);
      setSelectedHandle(null);
    }
  } else if (
    (e.key === 'Delete' || e.key === 'Backspace') &&
    glyph &&
    selectedAnchorId &&
    inspectorTab === 'anchors'
  ) {
    if (glyph.anchors.some((a) => a.id === selectedAnchorId)) {
      e.preventDefault();
      recordHistoryPoint();
      const remaining = glyph.anchors.filter((a) => a.id !== selectedAnchorId);
      onUpdateGlyph(glyph.id, { anchors: remaining });
      setSelectedAnchorId(remaining[0]?.id ?? null);
    }
  } else if (
    (e.key === 'Delete' || e.key === 'Backspace') &&
    (activeTool === 'nodes' || activeTool === 'width') &&
    selectedSpineNode &&
    selectedNodeIds.length === 0 &&
    selectedHandle === null &&
    onDeleteSelectedSpineNode
  ) {
    e.preventDefault();
    onDeleteSelectedSpineNode();
  } else if (
    (e.key === 'Delete' || e.key === 'Backspace') &&
    activeTool === 'width' &&
    selectedWidthStopId &&
    onDeleteSelectedWidthStop
  ) {
    e.preventDefault();
    onDeleteSelectedWidthStop();
  } else if (
    (e.key === 'Delete' || e.key === 'Backspace') &&
    activeTool === 'measure' &&
    glyph?.pinnedRulers &&
    glyph.pinnedRulers.length > 0 &&
    onDeletePinnedRuler
  ) {
    e.preventDefault();
    const lastRuler = glyph.pinnedRulers[glyph.pinnedRulers.length - 1];
    onDeletePinnedRuler(lastRuler.id);
  } else if (
    (e.key === 'Delete' || e.key === 'Backspace') &&
    measurementSegment
  ) {
    e.preventDefault();
    setMeasurementSegment(null);
  } else if (!hasModifier && (lower === '=' || lower === '+')) {
    e.preventDefault();
    handleZoomByFactor(1.25);
  } else if (!hasModifier && lower === '-') {
    e.preventDefault();
    handleZoomByFactor(0.8);
  } else if (!hasModifier && lower === '0') {
    e.preventDefault();
    handleFitGlyph();
  } else if (!hasModifier && lower === '1') {
    e.preventDefault();
    handleZoomHundredPercent();
  } else if (
    glyph?.asset &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    (e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight' ||
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown')
  ) {
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
    if (activeTool === 'nodes' && selectedHandle) {
      const graph = buildEditableGraphFromGlyph(glyph);
      let activeHandlePt: { x: number; y: number } | null = null;
      for (const c of graph.contours) {
        const node = c.nodes.find((n) => n.id === selectedHandle.nodeId);
        if (node) {
          activeHandlePt =
            selectedHandle.which === 'in' ? node.handleIn : node.handleOut;
          break;
        }
      }
      if (activeHandlePt) {
        const nextGraph = moveNodeHandle(
          graph,
          selectedHandle.nodeId,
          selectedHandle.which,
          { x: activeHandlePt.x + dx, y: activeHandlePt.y + dy },
          false,
        );
        recordHistoryPoint();
        const update = serializeGraphToGlyphAssetUpdate(nextGraph, glyph);
        onUpdateGlyph(
          glyph.id,
          {
            asset: {
              ...glyph.asset,
              normalizedPathData: update.normalizedPathData,
              boundsInFontUnits: update.boundsInFontUnits,
              cornerNodeKeys:
                update.cornerNodeKeys.length > 0 ? update.cornerNodeKeys : undefined,
            },
            metrics: update.metrics,
          },
          true,
        );
        return;
      }
    }
    if (activeTool === 'nodes' && selectedNodeIds.length > 0) {
      const graph = buildEditableGraphFromGlyph(glyph);
      const nextGraph = moveSelectedNodes(graph, new Set(selectedNodeIds), dx, dy);
      recordHistoryPoint();
      const update = serializeGraphToGlyphAssetUpdate(nextGraph, glyph);
      onUpdateGlyph(
        glyph.id,
        {
          asset: {
            ...glyph.asset,
            normalizedPathData: update.normalizedPathData,
            boundsInFontUnits: update.boundsInFontUnits,
            cornerNodeKeys:
              update.cornerNodeKeys.length > 0 ? update.cornerNodeKeys : undefined,
          },
          metrics: update.metrics,
        },
        true,
      );
      return;
    }
    if (activeTool === 'select' && selectedObjectIds.length > 0 && onNudgeSelectedObjects) {
      onNudgeSelectedObjects(dx, dy);
      return;
    }
    recordHistoryPoint();
    const nextOffsetX = Number((glyph.metrics.offsetX + dx).toFixed(2));
    const nextOffsetY = Number((glyph.metrics.offsetY + dy).toFixed(2));
    const raw = glyph.asset.boundsInFontUnits;
    const newMinX = raw.minX * glyph.metrics.scaleX + nextOffsetX;
    const width = raw.width * glyph.metrics.scaleX;
    const lsb = Math.round(newMinX);
    const rsb = calculateRightSideBearing(glyph.metrics.advanceWidth, lsb, width);
    onUpdateGlyph(glyph.id, {
      metrics: {
        ...glyph.metrics,
        offsetX: nextOffsetX,
        offsetY: nextOffsetY,
        leftSideBearing: lsb,
        rightSideBearing: rsb,
      },
    });
  }
}

export function useWorkspaceKeyboardShortcuts(params: UseWorkspaceKeyboardShortcutsParams) {
  const {
    activeTool,
    glyph,
    handleFitGlyph,
    handleRedo,
    handleUndo,
    handleZoomByFactor,
    handleZoomHundredPercent,
    inspectorTab,
    onClearContextMenu,
    onClearDrag,
    onCancelSimplify,
    onCancelExpandStroke,
    handleCommitCalligraphyDraft,
    onSelectGlyph,
    onUpdateGlyph,
    penDraftPoints,
    project,
    recordHistoryPoint,
    selectedAnchorId,
    selectedHandle,
    selectedNodeIds,
    setActiveTool,
    setInspectorTab,
    measurementSegment,
    setMeasurementSegment,
    onDeletePinnedRuler,
    setPenDraftPoints,
    setSelectedAnchorId,
    setSelectedHandle,
    setSelectedNodeIds,
    setShowContextPreview,
    setShowMarkCloud,
    setShowCrosshair,
    setShowCurvatureComb,
    setShowDimensions,
    setShowNodes,
    setSpacePressed,
    setWireframeMode,
    toggleGrid,
    toggleMasterSnap,
    handleUnionContours,
    penDrawMode,
    onCommitPenAsLiveSpine,
    onCommitCalligraphyAsLiveSpine,
    selectedWidthStopId,
    onDeleteSelectedWidthStop,
    selectedSpineNode,
    onDeleteSelectedSpineNode,
    onToggleSelectedSpineNodeType,
    selectedObjectIds,
    setSelectedObjectIds,
    onSelectAllObjects,
    onDuplicateSelectedObjects,
    onCutSelectedObjects,
    onCopySelectedObjects,
    onPasteClipboardObjects,
    onPasteClipboardObjectsInPlace,
    onDeleteSelectedObjects,
    onNudgeSelectedObjects,
  } = params;

  const [altPressed, setAltPressed] = useState(false);
  const [shiftPressed, setShiftPressed] = useState(false);
  const [spacePressedLocal, setSpacePressedLocal] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      handleWorkspaceKeyDown(e, {
        project,
        glyph,
        activeTool,
        setActiveTool,
        setSpacePressed: (next) => {
          setSpacePressed(next);
          setSpacePressedLocal(next);
        },
        inspectorTab,
        setInspectorTab,
        selectedAnchorId,
        setSelectedAnchorId,
        selectedNodeIds,
        setSelectedNodeIds,
        selectedHandle,
        setSelectedHandle,
        penDraftPoints,
        setPenDraftPoints,
        setShowNodes,
        setShowDimensions,
        setWireframeMode,
        setShowCrosshair,
        setShowCurvatureComb,
        setShowContextPreview,
        setShowMarkCloud,
        measurementSegment,
        setMeasurementSegment,
        onDeletePinnedRuler,
        onClearDrag,
        onClearContextMenu,
        onCancelSimplify,
        onCancelExpandStroke,
        handleCommitCalligraphyDraft,
        handleUndo,
        handleRedo,
        handleZoomByFactor,
        handleFitGlyph,
        handleZoomHundredPercent,
        toggleGrid,
        toggleMasterSnap,
        recordHistoryPoint,
        onSelectGlyph,
        onUpdateGlyph,
        handleUnionContours,
        penDrawMode,
        onCommitPenAsLiveSpine,
        onCommitCalligraphyAsLiveSpine,
        selectedWidthStopId,
        onDeleteSelectedWidthStop,
        selectedSpineNode,
        onDeleteSelectedSpineNode,
        onToggleSelectedSpineNodeType,
        selectedObjectIds,
        setSelectedObjectIds,
        onSelectAllObjects,
        onDuplicateSelectedObjects,
        onCutSelectedObjects,
        onCopySelectedObjects,
        onPasteClipboardObjects,
        onPasteClipboardObjectsInPlace,
        onDeleteSelectedObjects,
        onNudgeSelectedObjects,
        setAltPressed,
        setShiftPressed,
      });
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltPressed(false);
      if (e.key === 'Shift') setShiftPressed(false);
      if (e.code === 'Space') {
        setSpacePressed(false);
        setSpacePressedLocal(false);
      }
    };

    const onWindowBlur = () => {
      setAltPressed(false);
      setShiftPressed(false);
      setSpacePressed(false);
      setSpacePressedLocal(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [
    activeTool,
    glyph,
    handleFitGlyph,
    handleRedo,
    handleUndo,
    handleZoomByFactor,
    handleZoomHundredPercent,
    inspectorTab,
    onClearContextMenu,
    onClearDrag,
    onCancelSimplify,
    onCancelExpandStroke,
    handleCommitCalligraphyDraft,
    onSelectGlyph,
    onUpdateGlyph,
    penDraftPoints,
    project,
    recordHistoryPoint,
    selectedAnchorId,
    selectedHandle,
    selectedNodeIds,
    setActiveTool,
    setInspectorTab,
    measurementSegment,
    setMeasurementSegment,
    onDeletePinnedRuler,
    setPenDraftPoints,
    setSelectedAnchorId,
    setSelectedHandle,
    setSelectedNodeIds,
    setShowContextPreview,
    setShowMarkCloud,
    setShowCrosshair,
    setShowCurvatureComb,
    setShowDimensions,
    setShowNodes,
    setSpacePressed,
    setWireframeMode,
    toggleGrid,
    toggleMasterSnap,
    handleUnionContours,
    penDrawMode,
    onCommitPenAsLiveSpine,
    onCommitCalligraphyAsLiveSpine,
    selectedWidthStopId,
    onDeleteSelectedWidthStop,
    selectedSpineNode,
    onDeleteSelectedSpineNode,
    onToggleSelectedSpineNodeType,
    selectedObjectIds,
    setSelectedObjectIds,
    onSelectAllObjects,
    onDuplicateSelectedObjects,
    onCutSelectedObjects,
    onCopySelectedObjects,
    onPasteClipboardObjects,
    onPasteClipboardObjectsInPlace,
    onDeleteSelectedObjects,
    onNudgeSelectedObjects,
  ]);

  return {
    altPressed,
    shiftPressed,
    spacePressed: spacePressedLocal,
  };
}
