import { calculateRightSideBearing } from '../../../../domain/fontUnits';
import {
  balanceSelectedNodesHandles,
  buildEditableGraphFromGlyph,
  convertSelectedNodesType,
  cycleNodeSelection,
  deleteSelectedNodes,
  deleteSelectedNodesSmart,
  moveNodeHandle,
  moveSelectedNodes,
  retractSingleHandle,
} from '../../../../domain/nodeToolEngine';
import { resolveNudgeStep } from '../../../../domain/studioPreferences';
import { getCurrentStudioPreferences } from '../../../../state/StudioPreferencesContext';
import {
  buildSerializedGraphGlyphPatch,
  type WorkspaceKeyboardEventLike,
  type WorkspaceKeyHandlerContext,
} from './workspaceShortcutMap';

export function handleNodeCurveShortcutKey(
  e: WorkspaceKeyboardEventLike,
  lower: string,
  hasModifier: boolean,
  ctx: WorkspaceKeyHandlerContext,
): boolean {
  const {
    glyph,
    activeTool,
    selectedNodeIds,
    selectedHandle,
    selectedSpineNode,
    onToggleSelectedSpineNodeType,
    recordHistoryPoint,
    onUpdateGlyph,
  } = ctx;

  if (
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
    return true;
  }

  if (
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
    const patch = buildSerializedGraphGlyphPatch(nextGraph, glyph);
    if (patch) onUpdateGlyph(glyph.id, patch, true);
    return true;
  }

  if (!hasModifier && lower === 'b' && activeTool === 'nodes' && glyph?.asset) {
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
      const patch = buildSerializedGraphGlyphPatch(nextGraph, glyph);
      if (patch) onUpdateGlyph(glyph.id, patch, true);
    }
    return true;
  }

  return false;
}

export function handleSelectionDeleteAndCycleKey(
  e: WorkspaceKeyboardEventLike,
  hasModifier: boolean,
  ctx: WorkspaceKeyHandlerContext,
): boolean {
  const {
    glyph,
    activeTool,
    inspectorTab,
    selectedAnchorId,
    setSelectedAnchorId,
    selectedNodeIds,
    setSelectedNodeIds,
    selectedHandle,
    setSelectedHandle,
    selectedSpineNode,
    onDeleteSelectedSpineNode,
    selectedWidthStopId,
    onDeleteSelectedWidthStop,
    selectedObjectIds = [],
    onDeleteSelectedObjects,
    measurementSegment,
    setMeasurementSegment,
    onDeletePinnedRuler,
    recordHistoryPoint,
    onUpdateGlyph,
  } = ctx;

  const isDeleteKey = e.key === 'Delete' || e.key === 'Backspace';

  if (isDeleteKey && activeTool === 'select' && selectedObjectIds.length > 0 && onDeleteSelectedObjects) {
    e.preventDefault();
    onDeleteSelectedObjects();
    return true;
  }

  if (e.key === 'Tab' && !hasModifier && activeTool === 'nodes' && glyph?.asset) {
    e.preventDefault();
    const graph = buildEditableGraphFromGlyph(glyph);
    const nextId = cycleNodeSelection(graph, selectedNodeIds, e.shiftKey ? -1 : 1);
    if (nextId) {
      setSelectedNodeIds([nextId]);
      setSelectedHandle(null);
    }
    return true;
  }

  if (isDeleteKey && glyph?.asset && activeTool === 'nodes' && selectedHandle !== null) {
    e.preventDefault();
    const graph = buildEditableGraphFromGlyph(glyph);
    const nextGraph = retractSingleHandle(graph, selectedHandle.nodeId, selectedHandle.which);
    if (nextGraph !== graph) {
      recordHistoryPoint();
      const patch = buildSerializedGraphGlyphPatch(nextGraph, glyph);
      if (patch) onUpdateGlyph(glyph.id, patch, true);
      setSelectedNodeIds([selectedHandle.nodeId]);
      setSelectedHandle(null);
    }
    return true;
  }

  if (isDeleteKey && glyph?.asset && activeTool === 'nodes' && selectedNodeIds.length > 0) {
    e.preventDefault();
    const graph = buildEditableGraphFromGlyph(glyph);
    const { graph: nextGraph, deletedCount } = e.altKey
      ? deleteSelectedNodes(graph, new Set(selectedNodeIds))
      : deleteSelectedNodesSmart(graph, new Set(selectedNodeIds));
    if (deletedCount > 0) {
      recordHistoryPoint();
      const patch = buildSerializedGraphGlyphPatch(nextGraph, glyph, true);
      if (patch) onUpdateGlyph(glyph.id, patch, true);
      setSelectedNodeIds([]);
      setSelectedHandle(null);
    }
    return true;
  }

  if (isDeleteKey && glyph && selectedAnchorId && inspectorTab === 'anchors') {
    if (glyph.anchors.some((a) => a.id === selectedAnchorId)) {
      e.preventDefault();
      recordHistoryPoint();
      const remaining = glyph.anchors.filter((a) => a.id !== selectedAnchorId);
      onUpdateGlyph(glyph.id, { anchors: remaining });
      setSelectedAnchorId(remaining[0]?.id ?? null);
    }
    return true;
  }

  if (
    isDeleteKey &&
    (activeTool === 'nodes' || activeTool === 'width') &&
    selectedSpineNode &&
    selectedNodeIds.length === 0 &&
    selectedHandle === null &&
    onDeleteSelectedSpineNode
  ) {
    e.preventDefault();
    onDeleteSelectedSpineNode();
    return true;
  }

  if (isDeleteKey && activeTool === 'width' && selectedWidthStopId && onDeleteSelectedWidthStop) {
    e.preventDefault();
    onDeleteSelectedWidthStop();
    return true;
  }

  if (
    isDeleteKey &&
    activeTool === 'measure' &&
    glyph?.pinnedRulers &&
    glyph.pinnedRulers.length > 0 &&
    onDeletePinnedRuler
  ) {
    e.preventDefault();
    const lastRuler = glyph.pinnedRulers[glyph.pinnedRulers.length - 1];
    onDeletePinnedRuler(lastRuler.id);
    return true;
  }

  if (isDeleteKey && measurementSegment) {
    e.preventDefault();
    setMeasurementSegment(null);
    return true;
  }

  return false;
}

export function handleArrowNudgeKey(
  e: WorkspaceKeyboardEventLike,
  ctx: WorkspaceKeyHandlerContext,
): boolean {
  const {
    glyph,
    activeTool,
    selectedHandle,
    selectedNodeIds,
    selectedObjectIds = [],
    onNudgeSelectedObjects,
    recordHistoryPoint,
    onUpdateGlyph,
  } = ctx;

  if (
    !glyph?.asset ||
    e.ctrlKey ||
    e.metaKey ||
    (e.key !== 'ArrowLeft' &&
      e.key !== 'ArrowRight' &&
      e.key !== 'ArrowUp' &&
      e.key !== 'ArrowDown')
  ) {
    return false;
  }

  e.preventDefault();
  const step = resolveNudgeStep(getCurrentStudioPreferences().canvas, {
    shiftKey: e.shiftKey,
    altKey: e.altKey,
  });
  const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
  const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;

  if (activeTool === 'nodes' && selectedHandle) {
    const graph = buildEditableGraphFromGlyph(glyph);
    let activeHandlePt: { x: number; y: number } | null = null;
    for (const c of graph.contours) {
      const node = c.nodes.find((n) => n.id === selectedHandle.nodeId);
      if (node) {
        activeHandlePt = selectedHandle.which === 'in' ? node.handleIn : node.handleOut;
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
      const patch = buildSerializedGraphGlyphPatch(nextGraph, glyph);
      if (patch) onUpdateGlyph(glyph.id, patch, true);
      return true;
    }
  }

  if (activeTool === 'nodes' && selectedNodeIds.length > 0) {
    const graph = buildEditableGraphFromGlyph(glyph);
    const nextGraph = moveSelectedNodes(graph, new Set(selectedNodeIds), dx, dy);
    recordHistoryPoint();
    const patch = buildSerializedGraphGlyphPatch(nextGraph, glyph);
    if (patch) onUpdateGlyph(glyph.id, patch, true);
    return true;
  }

  if (activeTool === 'select' && selectedObjectIds.length > 0 && onNudgeSelectedObjects) {
    onNudgeSelectedObjects(dx, dy);
    return true;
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
  return true;
}
