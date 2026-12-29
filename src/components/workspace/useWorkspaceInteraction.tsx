import { useCallback, useRef } from 'react';
import type { GlyphDefinition } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import type { GlyphWorkspaceViewProps } from './workspaceTypes';
import { useGuidesAndAnchors } from './hooks/useGuidesAndAnchors';
import { useNodeBezierEditor } from './hooks/useNodeBezierEditor';
import { useOutlineTransform } from './hooks/useOutlineTransform';
import { useVectorDrawingTools } from './hooks/useVectorDrawingTools';
import { useWorkspaceCanvasBindings } from './hooks/useWorkspaceCanvasBindings';
import { useWorkspaceDerivedOverlays } from './hooks/useWorkspaceDerivedOverlays';
import { useWorkspaceLiveSpineActions } from './hooks/useWorkspaceLiveSpineActions';
import { useWorkspaceObjectClipboardActions } from './hooks/useWorkspaceObjectClipboardActions';
import { useWorkspaceToolAndViewState } from './hooks/useWorkspaceToolAndViewState';
import { useWorkspaceTransientAndHistory } from './hooks/useWorkspaceTransientAndHistory';
import { useWorkspaceViewport } from './hooks/useWorkspaceViewport';

export function useWorkspaceInteraction(props: GlyphWorkspaceViewProps, liveWordText?: string) {
  const { locale, tr } = useUiLocale();
  const {
    project,
    selectedGlyph,
    onUpdateGlyph,
    onUpdateUserGuides,
    onUpdateSnapPreferences,
    onApplyWorkspaceSnapshot,
    getGlyphHistory,
    onPushGlyphHistory,
    onUndoGlyphHistory,
    onRedoGlyphHistory,
  } = props;

  const rawGlyph = selectedGlyph ?? project.glyphs[0] ?? null;

  const transient = useWorkspaceTransientAndHistory({
    project,
    rawGlyph,
    onApplyWorkspaceSnapshot,
    getGlyphHistory,
    onPushGlyphHistory,
    onUndoGlyphHistory,
    onRedoGlyphHistory,
  });
  const ui = useWorkspaceToolAndViewState(rawGlyph);

  const clearContextMenuRef = useRef<() => void>(() => undefined);
  const resetAfterGlyphSwitchRef = useRef<(nextRawGlyph: GlyphDefinition) => void>(() => undefined);
  const clearDragRef = useRef<() => void>(() => undefined);

  const onClearContextMenu = useCallback(() => {
    clearContextMenuRef.current();
  }, []);

  const onGlyphContextChanged = useCallback(
    (nextRawGlyph: GlyphDefinition) => {
      transient.clearTransientOverlays();
      transient.resetLocalHistoryIfNeeded();
      clearContextMenuRef.current();
      resetAfterGlyphSwitchRef.current(nextRawGlyph);
    },
    [transient.clearTransientOverlays, transient.resetLocalHistoryIfNeeded],
  );

  const outlineTransform = useOutlineTransform({
    project,
    glyph: transient.glyph,
    recordHistoryPoint: transient.recordHistoryPoint,
    onUpdateGlyph,
  });

  const viewportApi = useWorkspaceViewport({
    project,
    rawGlyph,
    glyph: transient.glyph,
    transformedBounds: outlineTransform.transformedBounds,
    showContextPreview: ui.showContextPreview,
    liveWordText,
    onGlyphContextChanged,
    onClearContextMenu,
  });

  const guidesAndAnchors = useGuidesAndAnchors({
    project,
    glyph: transient.glyph,
    effectiveProjectGuides: transient.effectiveProjectGuides,
    tr,
    recordHistoryPoint: transient.recordHistoryPoint,
    onUpdateGlyph,
    onUpdateUserGuides,
    onUpdateSnapPreferences,
  });

  const nodeEditor = useNodeBezierEditor({
    fontMetrics: project.metrics,
    glyph: transient.glyph,
    effectiveTool: ui.effectiveTool,
    inspectorTab: ui.inspectorTab,
    showNodes: ui.showNodes,
    showCurvatureComb: ui.showCurvatureComb,
    calligraphySettings: ui.calligraphySettings,
    setShowNodes: ui.setShowNodes,
    setActiveTool: ui.setActiveTool,
    recordHistoryPoint: transient.recordHistoryPoint,
    onUpdateGlyph,
    tr,
    onNotify: props.onNotify,
  });

  const vectorTools = useVectorDrawingTools({
    glyph: transient.glyph,
    effectiveTool: ui.effectiveTool,
    calligraphySettings: ui.calligraphySettings,
    setCalligraphySettings: ui.setCalligraphySettings,
    applyCalligraphyPreset: ui.applyCalligraphyPreset,
    commitEditedGraph: nodeEditor.commitEditedGraph,
    setShowNodes: ui.setShowNodes,
  });

  const liveSpineActions = useWorkspaceLiveSpineActions({
    rawGlyph,
    glyph: transient.glyph,
    effectiveTool: ui.effectiveTool,
    fontLiveSpines: transient.fontLiveSpines,
    selectedSpineId: ui.selectedSpineId,
    selectedWidthStopId: ui.selectedWidthStopId,
    selectedSpineNode: ui.selectedSpineNode,
    penDrawMode: ui.penDrawMode,
    penSpineBaseWidth: ui.penSpineBaseWidth,
    continuingSpineId: ui.continuingSpineId,
    calligraphySettings: ui.calligraphySettings,
    pixelsPerUnit: viewportApi.viewport.pixelsPerUnit,
    penDraftPoints: vectorTools.penDraftPoints,
    setPenDraftPoints: vectorTools.setPenDraftPoints,
    handleCancelPenDraft: vectorTools.handleCancelPenDraft,
    handleCanvasDoubleClick: vectorTools.handleCanvasDoubleClick,
    setSelectedNodeIds: nodeEditor.setSelectedNodeIds,
    setSelectedHandle: nodeEditor.setSelectedHandle,
    setActiveTool: ui.setActiveTool,
    setInspectorTab: ui.setInspectorTab,
    setPenDrawMode: ui.setPenDrawMode,
    setPenSpineBaseWidth: ui.setPenSpineBaseWidth,
    setContinuingSpineId: ui.setContinuingSpineId,
    setSelectedSpineId: ui.setSelectedSpineId,
    setSelectedWidthStopId: ui.setSelectedWidthStopId,
    setSelectedSpineNode: ui.setSelectedSpineNode,
    setStopPopover: ui.setStopPopover,
    recordHistoryPoint: transient.recordHistoryPoint,
    onUpdateGlyph,
  });

  const objActions = useWorkspaceObjectClipboardActions({
    rawGlyph,
    activeTool: ui.activeTool,
    fontLiveSpines: transient.fontLiveSpines,
    editableGraph: nodeEditor.editableGraph,
    selectedNodeIds: nodeEditor.selectedNodeIds,
    selectedSpineId: ui.selectedSpineId,
    selectedObjectIds: ui.selectedObjectIds,
    setSelectedObjectIds: ui.setSelectedObjectIds,
    setSelectedSpineId: ui.setSelectedSpineId,
    setSelectedWidthStopId: ui.setSelectedWidthStopId,
    setSelectedNodeIds: nodeEditor.setSelectedNodeIds,
    setSelectedHandle: nodeEditor.setSelectedHandle,
    setActiveTool: ui.setActiveTool,
    setShowNodes: ui.setShowNodes,
    setStopPopover: ui.setStopPopover,
    handleSelectContourNodes: nodeEditor.handleSelectContourNodes,
    recordHistoryPoint: transient.recordHistoryPoint,
    onUpdateGlyph,
  });

  const { keyboard, dragSession, ctxMenu, resolvedEffectiveTool } = useWorkspaceCanvasBindings({
    props,
    locale,
    tr,
    rawGlyph,
    transient,
    ui,
    outlineTransform,
    viewportApi,
    guidesAndAnchors,
    nodeEditor,
    vectorTools,
    liveSpineActions,
    objActions,
    onClearContextMenu,
    clearContextMenuRef,
    clearDragRef,
    resetAfterGlyphSwitchRef,
  });

  const derived = useWorkspaceDerivedOverlays({
    project,
    glyph: transient.glyph,
    effectiveTool: ui.effectiveTool,
    dragState: dragSession.dragState,
    editableGraph: nodeEditor.editableGraph,
    penDraftPoints: vectorTools.penDraftPoints,
    pointerFontPos: dragSession.pointerFontPos,
    viewport: viewportApi.viewport,
    allGuides: guidesAndAnchors.allGuides,
    measurementSegment: guidesAndAnchors.measurementSegment,
    showMarkCloud: ui.showMarkCloud,
    stackedDiacriticPresetId: guidesAndAnchors.stackedDiacriticPresetId,
    showContextPreview: ui.showContextPreview,
    contextualNeighbors: viewportApi.contextualNeighbors,
  });

  return {
    ...ui,
    glyph: transient.glyph,
    effectiveTool: resolvedEffectiveTool,
    altPressed: keyboard.altPressed,
    shiftPressed: keyboard.shiftPressed,
    history: transient.history,
    currentSnapshot: transient.currentSnapshot,
    recordHistoryPoint: transient.recordHistoryPoint,
    handleUndo: transient.handleUndo,
    handleRedo: transient.handleRedo,
    fontLiveSpines: transient.fontLiveSpines,
    fastPreviewSpineId: transient.fastPreviewSpineId,
    fastPreviewPath: transient.fastPreviewPath,
    ...outlineTransform,
    ...viewportApi,
    ...guidesAndAnchors,
    ...nodeEditor,
    handleSelectContourNodes: objActions.handleSelectContourNodesWithSync,
    handleDuplicateSingleContour: objActions.handleDuplicateSingleContourLiveSafe,
    handleDeleteSingleContour: objActions.handleDeleteSingleContourLiveSafe,
    handleDuplicateSelection:
      objActions.validSelectedObjectIds.length > 0
        ? () => objActions.handleDuplicateSelectedObjects()
        : nodeEditor.handleDuplicateSelection,
    ...vectorTools,
    ...liveSpineActions,
    handleCancelPenDraft: liveSpineActions.handleCancelPenDraftSafe,
    handleCanvasDoubleClick: liveSpineActions.handleCanvasDoubleClickSafe,
    ...dragSession,
    ...ctxMenu,
    canvasObjects: objActions.canvasObjects,
    selectedObjectIds: objActions.validSelectedObjectIds,
    handleDeleteSelectedObjects: () => objActions.handleDeleteSelectedObjects(),
    handleDuplicateSelectedObjects: () => objActions.handleDuplicateSelectedObjects(),
    handleCopySelectedObjects: () => objActions.handleCopySelectedObjects(),
    handlePasteClipboardObjects: () => objActions.handlePasteClipboardObjects('offset'),
    handleSelectAllObjects: objActions.handleSelectAllObjects,
    handleFlipSelectedObjects: (axis: 'horizontal' | 'vertical') =>
      objActions.handleFlipSelectedObjects(axis),
    handleAlignSelectedObjects: objActions.handleAlignSelectedObjects,
    handleDoubleClickCanvasObject: objActions.handleDoubleClickCanvasObject,
    handleEditSelectedObjectNodes: objActions.handleEditSelectedObjectNodes,
    ...derived,
  };
}
