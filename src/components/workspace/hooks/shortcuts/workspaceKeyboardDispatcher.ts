import { hasOpenModalDialog, isTypingTarget, resolveShortcutKey } from '../../../../domain/domUtils';
import { buildDrawnGlyphPatch, buildEditableGraphFromGlyph } from '../../../../domain/nodeToolEngine';
import {
  appendContourToGraph,
  createContourFromPenPoints,
  duplicateContoursInGraph,
} from '../../../../domain/proVectorTools';
import {
  handleArrowNudgeKey,
  handleNodeCurveShortcutKey,
  handleSelectionDeleteAndCycleKey,
} from './workspaceKeyboardNodeAndNudge';
import {
  buildSerializedGraphGlyphPatch,
  SIMPLE_TOOL_SHORTCUTS,
  ZOOM_SHORTCUT_FACTORS,
  type WorkspaceKeyboardEventLike,
  type WorkspaceKeyHandlerContext,
} from './workspaceShortcutMap';

function handleClipboardAndSelectAllKeys(
  e: WorkspaceKeyboardEventLike,
  lower: string,
  ctx: WorkspaceKeyHandlerContext,
): boolean {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return false;

  if (lower === 'a') {
    e.preventDefault();
    if (ctx.activeTool === 'nodes' && ctx.glyph?.asset) {
      const graph = buildEditableGraphFromGlyph(ctx.glyph);
      const allNodeIds = graph.contours
        .filter((c) => !c.layerMeta?.sourceSpineId && c.layerMeta?.visible !== false && !c.layerMeta?.locked)
        .flatMap((c) => c.nodes.map((n) => n.id));
      ctx.setSelectedNodeIds(allNodeIds);
      ctx.setSelectedHandle(null);
    } else if (ctx.onSelectAllObjects) {
      ctx.onSelectAllObjects();
    }
    return true;
  }

  if (!e.shiftKey && lower === 'x' && ctx.onCutSelectedObjects) {
    e.preventDefault();
    ctx.onCutSelectedObjects();
    return true;
  }
  if (!e.shiftKey && lower === 'c' && ctx.onCopySelectedObjects) {
    e.preventDefault();
    ctx.onCopySelectedObjects();
    return true;
  }
  if (e.shiftKey && lower === 'v' && ctx.onPasteClipboardObjectsInPlace) {
    e.preventDefault();
    ctx.onPasteClipboardObjectsInPlace();
    return true;
  }
  if (!e.shiftKey && lower === 'v' && ctx.onPasteClipboardObjects) {
    e.preventDefault();
    ctx.onPasteClipboardObjects();
    return true;
  }

  return false;
}

function handlePenDraftAndEscapeKeys(
  e: WorkspaceKeyboardEventLike,
  ctx: WorkspaceKeyHandlerContext,
): boolean {
  const {
    glyph,
    activeTool,
    penDraftPoints,
    setPenDraftPoints,
    penDrawMode,
    onCommitPenAsLiveSpine,
    onCommitCalligraphyAsLiveSpine,
    handleCommitCalligraphyDraft,
    recordHistoryPoint,
    onUpdateGlyph,
    setShowNodes,
    setMeasurementSegment,
    onClearContextMenu,
    onCancelSimplify,
    onCancelExpandStroke,
    setSelectedNodeIds,
    setSelectedHandle,
    setSelectedObjectIds,
    onClearDrag,
  } = ctx;

  if (e.key === 'Enter' && activeTool === 'pen' && penDraftPoints.length >= 2 && glyph) {
    e.preventDefault();
    if (penDrawMode === 'live_spine' && onCommitPenAsLiveSpine) {
      onCommitPenAsLiveSpine(false);
    } else {
      const baseGraph = glyph.asset
        ? buildEditableGraphFromGlyph(glyph)
        : { contours: [], pathEntryCount: 0 };
      const contour = createContourFromPenPoints(penDraftPoints, penDraftPoints.length >= 3, baseGraph);
      if (contour) {
        const nextGraph = appendContourToGraph(baseGraph, contour);
        recordHistoryPoint();
        onUpdateGlyph(glyph.id, buildDrawnGlyphPatch(nextGraph, glyph), true);
        setPenDraftPoints([]);
        setShowNodes(true);
      }
    }
    return true;
  }

  if (e.key === 'Enter' && activeTool === 'calligraphy' && penDraftPoints.length >= 2 && glyph) {
    e.preventDefault();
    if (onCommitCalligraphyAsLiveSpine) onCommitCalligraphyAsLiveSpine();
    else handleCommitCalligraphyDraft?.(true);
    return true;
  }

  if (
    (e.key === 'Delete' || e.key === 'Backspace') &&
    (activeTool === 'pen' || activeTool === 'calligraphy') &&
    penDraftPoints.length > 0
  ) {
    e.preventDefault();
    setPenDraftPoints((prev) => prev.slice(0, -1));
    return true;
  }

  if (e.key === 'Escape') {
    setMeasurementSegment(null);
    onClearContextMenu();
    onCancelSimplify?.();
    onCancelExpandStroke?.();
    setSelectedNodeIds([]);
    setSelectedHandle(null);
    setSelectedObjectIds?.([]);
    setPenDraftPoints([]);
    onClearDrag();
    return true;
  }

  return false;
}

export function handleWorkspaceKeyDown(
  e: WorkspaceKeyboardEventLike,
  ctx: WorkspaceKeyHandlerContext,
): void {
  if (hasOpenModalDialog()) return;

  if (e.key === 'Alt') ctx.setAltPressed(true);
  if (e.key === 'Shift') ctx.setShiftPressed(true);
  if (e.code === 'Space' && !isTypingTarget(e.target)) {
    e.preventDefault();
    ctx.setSpacePressed(true);
  }

  const lower = resolveShortcutKey(e);

  if ((e.metaKey || e.ctrlKey) && !e.altKey && lower === 'z') {
    if (isTypingTarget(e.target)) return;
    e.preventDefault();
    if (e.shiftKey) ctx.handleRedo();
    else ctx.handleUndo();
    return;
  }

  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && lower === 'y') {
    if (isTypingTarget(e.target)) return;
    e.preventDefault();
    ctx.handleRedo();
    return;
  }

  if (isTypingTarget(e.target)) return;
  if (handleClipboardAndSelectAllKeys(e, lower, ctx)) return;

  const hasModifier = e.ctrlKey || e.metaKey || e.altKey;
  const selectedObjectIds = ctx.selectedObjectIds ?? [];

  if (!hasModifier && lower in SIMPLE_TOOL_SHORTCUTS) {
    ctx.setActiveTool(SIMPLE_TOOL_SHORTCUTS[lower]);
    return;
  }
  if (!hasModifier && lower === 'a') {
    ctx.setActiveTool('anchor');
    ctx.setInspectorTab('anchors');
    return;
  }
  if (!hasModifier && lower === 'l') {
    ctx.setInspectorTab('layers');
    return;
  }
  if (!hasModifier && e.shiftKey && lower === 'm') {
    e.preventDefault();
    ctx.setShowMarkCloud?.((prev) => !prev);
    return;
  }

  const hasNodeOrSpineTarget =
    ctx.activeTool === 'nodes' &&
    Boolean(ctx.glyph?.asset) &&
    (ctx.selectedNodeIds.length > 0 || ctx.selectedHandle !== null || ctx.selectedSpineNode !== null);

  if (!hasModifier && lower === 'm' && !hasNodeOrSpineTarget) {
    ctx.setActiveTool('measure');
    return;
  }
  if (handleNodeCurveShortcutKey(e, lower, hasModifier, ctx)) return;

  if (!hasModifier && lower === 'g') {
    ctx.toggleGrid();
    return;
  }
  if (!hasModifier && lower === 's') {
    ctx.toggleMasterSnap();
    return;
  }
  if (!hasModifier && lower === 'n') {
    ctx.setActiveTool((prev) => (prev === 'nodes' ? 'select' : 'nodes'));
    return;
  }
  if ((e.metaKey || e.ctrlKey) && lower === 'd') {
    e.preventDefault();
    if (ctx.onDuplicateSelectedObjects && (selectedObjectIds.length > 0 || ctx.activeTool === 'select')) {
      ctx.onDuplicateSelectedObjects();
    } else if (ctx.glyph?.asset) {
      const graph = buildEditableGraphFromGlyph(ctx.glyph);
      const dup = duplicateContoursInGraph(graph, ctx.selectedNodeIds, { x: 40, y: 0 });
      ctx.recordHistoryPoint();
      const patch = buildSerializedGraphGlyphPatch(dup.graph, ctx.glyph, true);
      if (patch) ctx.onUpdateGlyph(ctx.glyph.id, patch, true);
      ctx.setSelectedNodeIds(dup.duplicatedNodeIds);
    }
    return;
  }
  if (!hasModifier && e.shiftKey && lower === 'u') {
    e.preventDefault();
    ctx.handleUnionContours?.();
    return;
  }
  if (!hasModifier && lower === 'd') {
    ctx.setShowDimensions((prev) => !prev);
    return;
  }
  if (!hasModifier && e.shiftKey && lower === 'w') {
    e.preventDefault();
    ctx.setWireframeMode((prev) => !prev);
    return;
  }
  if (!hasModifier && !e.shiftKey && lower === 'w') {
    ctx.setActiveTool('width');
    ctx.setInspectorTab('transform');
    return;
  }
  if (!hasModifier && e.shiftKey && lower === 'c') {
    e.preventDefault();
    ctx.setShowCurvatureComb?.((prev) => !prev);
    return;
  }
  if (!hasModifier && lower === 'c') {
    ctx.setShowCrosshair((prev) => !prev);
    return;
  }
  if (!hasModifier && lower === 'j') {
    ctx.setShowContextPreview((prev) => !prev);
    return;
  }
  if (!hasModifier && (lower === '[' || lower === ']') && ctx.glyph && ctx.project.glyphs.length > 1) {
    e.preventDefault();
    const idx = ctx.project.glyphs.findIndex((g) => g.id === ctx.glyph!.id);
    if (idx >= 0) {
      const delta = lower === '[' ? -1 : 1;
      const nextIdx = (idx + delta + ctx.project.glyphs.length) % ctx.project.glyphs.length;
      ctx.onSelectGlyph(ctx.project.glyphs[nextIdx].id);
    }
    return;
  }

  if (handlePenDraftAndEscapeKeys(e, ctx)) return;
  if (handleSelectionDeleteAndCycleKey(e, hasModifier, ctx)) return;

  const allowZoomShortcut = !e.altKey;
  if (allowZoomShortcut && lower in ZOOM_SHORTCUT_FACTORS) {
    e.preventDefault();
    ctx.handleZoomByFactor(ZOOM_SHORTCUT_FACTORS[lower]);
    return;
  }
  if (allowZoomShortcut && lower === '0') {
    e.preventDefault();
    ctx.handleFitGlyph();
    return;
  }
  if (allowZoomShortcut && lower === '1') {
    e.preventDefault();
    ctx.handleZoomHundredPercent();
    return;
  }

  handleArrowNudgeKey(e, ctx);
}
