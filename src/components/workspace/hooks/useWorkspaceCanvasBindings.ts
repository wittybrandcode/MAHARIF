import type { MutableRefObject } from 'react';
import type { GlyphDefinition } from '../../../domain/types';
import type { ActiveTool, GlyphWorkspaceViewProps } from '../workspaceTypes';
import type { useGuidesAndAnchors } from './useGuidesAndAnchors';
import type { useNodeBezierEditor } from './useNodeBezierEditor';
import type { useOutlineTransform } from './useOutlineTransform';
import type { useVectorDrawingTools } from './useVectorDrawingTools';
import { useWorkspaceContextMenu } from './useWorkspaceContextMenu';
import { useWorkspaceDragSession } from './useWorkspaceDragSession';
import { useWorkspaceKeyboardShortcuts } from './useWorkspaceKeyboardShortcuts';
import type { useWorkspaceLiveSpineActions } from './useWorkspaceLiveSpineActions';
import type { useWorkspaceObjectClipboardActions } from './useWorkspaceObjectClipboardActions';
import type { useWorkspaceToolAndViewState } from './useWorkspaceToolAndViewState';
import type { useWorkspaceTransientAndHistory } from './useWorkspaceTransientAndHistory';
import type { useWorkspaceViewport } from './useWorkspaceViewport';

interface UseWorkspaceCanvasBindingsParams {
  props: GlyphWorkspaceViewProps;
  locale: 'en' | 'ar';
  tr: (en: string, ar: string) => string;
  rawGlyph: GlyphDefinition | null;
  transient: ReturnType<typeof useWorkspaceTransientAndHistory>;
  ui: ReturnType<typeof useWorkspaceToolAndViewState>;
  outlineTransform: ReturnType<typeof useOutlineTransform>;
  viewportApi: ReturnType<typeof useWorkspaceViewport>;
  guidesAndAnchors: ReturnType<typeof useGuidesAndAnchors>;
  nodeEditor: ReturnType<typeof useNodeBezierEditor>;
  vectorTools: ReturnType<typeof useVectorDrawingTools>;
  liveSpineActions: ReturnType<typeof useWorkspaceLiveSpineActions>;
  objActions: ReturnType<typeof useWorkspaceObjectClipboardActions>;
  onClearContextMenu: () => void;
  clearContextMenuRef: MutableRefObject<() => void>;
  clearDragRef: MutableRefObject<() => void>;
  resetAfterGlyphSwitchRef: MutableRefObject<(nextRawGlyph: GlyphDefinition) => void>;
}

export function useWorkspaceCanvasBindings({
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
}: UseWorkspaceCanvasBindingsParams) {
  const {
    project,
    onSelectGlyph,
    onUpdateGlyph,
    onUpdateUserGuides,
    onOpenImportModal,
    onOpenBatchImportModal,
    onOpenFontImport,
    onSetGlyphStatus,
  } = props;

  const keyboard = useWorkspaceKeyboardShortcuts({
    project,
    glyph: transient.glyph,
    activeTool: ui.activeTool,
    setActiveTool: ui.setActiveTool,
    setSpacePressed: ui.setSpacePressed,
    inspectorTab: ui.inspectorTab,
    setInspectorTab: ui.setInspectorTab,
    selectedAnchorId: guidesAndAnchors.selectedAnchorId,
    setSelectedAnchorId: guidesAndAnchors.setSelectedAnchorId,
    selectedNodeIds: nodeEditor.selectedNodeIds,
    setSelectedNodeIds: nodeEditor.setSelectedNodeIds,
    selectedHandle: nodeEditor.selectedHandle,
    setSelectedHandle: nodeEditor.setSelectedHandle,
    penDraftPoints: vectorTools.penDraftPoints,
    setPenDraftPoints: vectorTools.setPenDraftPoints,
    setShowNodes: ui.setShowNodes,
    setShowDimensions: ui.setShowDimensions,
    setWireframeMode: ui.setWireframeMode,
    setShowCrosshair: ui.setShowCrosshair,
    setShowCurvatureComb: ui.setShowCurvatureComb,
    setShowContextPreview: ui.setShowContextPreview,
    setShowMarkCloud: ui.setShowMarkCloud,
    measurementSegment: guidesAndAnchors.measurementSegment,
    setMeasurementSegment: guidesAndAnchors.setMeasurementSegment,
    onDeletePinnedRuler: guidesAndAnchors.handleDeletePinnedRuler,
    onClearDrag: () => {
      clearDragRef.current();
      ui.setStopPopover(null);
      ui.setContinuingSpineId(null);
    },
    onClearContextMenu,
    onCancelSimplify: nodeEditor.handleCancelSimplify,
    onCancelExpandStroke: nodeEditor.handleCancelExpandStroke,
    handleCommitCalligraphyDraft: vectorTools.handleCommitCalligraphyDraft,
    penDrawMode: ui.penDrawMode,
    onCommitPenAsLiveSpine: liveSpineActions.handleCommitPenAsLiveSpine,
    onCommitCalligraphyAsLiveSpine: liveSpineActions.handleCommitCalligraphyAsLiveSpine,
    handleUndo: transient.handleUndo,
    handleRedo: transient.handleRedo,
    handleZoomByFactor: viewportApi.handleZoomByFactor,
    handleFitGlyph: viewportApi.handleFitGlyph,
    handleZoomHundredPercent: viewportApi.handleZoomHundredPercent,
    toggleGrid: guidesAndAnchors.toggleGrid,
    toggleMasterSnap: guidesAndAnchors.toggleMasterSnap,
    recordHistoryPoint: transient.recordHistoryPoint,
    onSelectGlyph,
    onUpdateGlyph,
    handleUnionContours: nodeEditor.handleUnionContours,
    selectedWidthStopId: ui.selectedWidthStopId,
    onDeleteSelectedWidthStop: liveSpineActions.handleDeleteSelectedWidthStop,
    selectedSpineNode: ui.selectedSpineNode,
    onDeleteSelectedSpineNode: liveSpineActions.handleDeleteSelectedSpineNode,
    onToggleSelectedSpineNodeType: liveSpineActions.handleToggleSelectedSpineNodeType,
    selectedObjectIds: objActions.validSelectedObjectIds,
    setSelectedObjectIds: ui.setSelectedObjectIds,
    onSelectAllObjects: objActions.handleSelectAllObjects,
    onDuplicateSelectedObjects: () => objActions.handleDuplicateSelectedObjects(),
    onCutSelectedObjects: () => objActions.handleCutSelectedObjects(),
    onCopySelectedObjects: () => objActions.handleCopySelectedObjects(),
    onPasteClipboardObjects: () => objActions.handlePasteClipboardObjects('offset'),
    onPasteClipboardObjectsInPlace: () => objActions.handlePasteClipboardObjects('in_place'),
    onDeleteSelectedObjects: () => objActions.handleDeleteSelectedObjects(),
    onNudgeSelectedObjects: objActions.handleNudgeSelectedObjects,
  });

  const dragSession = useWorkspaceDragSession({
    project,
    rawGlyph,
    glyph: transient.glyph,
    effectiveProjectGuides: transient.effectiveProjectGuides,
    canvasHostRef: viewportApi.canvasHostRef,
    viewport: viewportApi.viewport,
    setViewport: viewportApi.setViewport,
    effectiveTool: ui.effectiveTool,
    altPressed: keyboard.altPressed,
    spacePressed: keyboard.spacePressed,
    editableGraph: nodeEditor.editableGraph,
    shapePrimitiveKind: vectorTools.shapePrimitiveKind,
    penDraftPoints: vectorTools.penDraftPoints,
    setPenDraftPoints: vectorTools.setPenDraftPoints,
    placementAnchorClass: guidesAndAnchors.placementAnchorClass,
    currentSnapshot: transient.currentSnapshot,
    transientGlyphOverlayRef: transient.transientGlyphOverlayRef,
    setTransientGlyphOverlay: transient.setTransientGlyphOverlay,
    transientProjectGuidesRef: transient.transientProjectGuidesRef,
    setTransientProjectGuides: transient.setTransientProjectGuides,
    recordHistoryPoint: transient.recordHistoryPoint,
    onUpdateGlyph,
    onUpdateUserGuides,
    onOpenImportModal,
    onOpenBatchImportModal,
    onOpenFontImport,
    onUploadTracingImage: nodeEditor.handleUploadTracingImage,
    onClearContextMenu: () => {
      onClearContextMenu();
      ui.setStopPopover(null);
    },
    onCommitPenDraft: vectorTools.handleCommitPenDraft,
    penDrawMode: ui.penDrawMode,
    onCommitPenAsLiveSpine: liveSpineActions.handleCommitPenAsLiveSpine,
    onInsertNodeAtSegment: nodeEditor.handleInsertNodeAtSegment,
    setSelectedGuideId: guidesAndAnchors.setSelectedGuideId,
    setMeasurementSegment: guidesAndAnchors.setMeasurementSegment,
    onAddPinnedRuler: guidesAndAnchors.handleAddPinnedRuler,
    setSelectedNodeIds: nodeEditor.setSelectedNodeIds,
    setSelectedHandle: nodeEditor.setSelectedHandle,
    setSelectedAnchorId: guidesAndAnchors.setSelectedAnchorId,
    setInspectorTab: ui.setInspectorTab,
    fontLiveSpines: transient.fontLiveSpines,
    calligraphySettings: ui.calligraphySettings,
    setSelectedSpineId: ui.setSelectedSpineId,
    setSelectedWidthStopId: ui.setSelectedWidthStopId,
    canvasObjects: objActions.canvasObjects,
    setSelectedObjectIds: ui.setSelectedObjectIds,
  });
  clearDragRef.current = () => dragSession.setDragState(null);

  const resolvedEffectiveTool: ActiveTool =
    ui.spacePressed && dragSession.dragState?.kind !== 'pen_pull_handle' ? 'pan' : ui.activeTool;

  const ctxMenu = useWorkspaceContextMenu({
    locale,
    tr,
    project,
    glyph: transient.glyph,
    viewport: viewportApi.viewport,
    allGuides: guidesAndAnchors.allGuides,
    editableGraph: nodeEditor.editableGraph,
    transformedBounds: outlineTransform.transformedBounds,
    windingReport: outlineTransform.windingReport,
    selectedNodeIds: nodeEditor.selectedNodeIds,
    selectedAnchorId: guidesAndAnchors.selectedAnchorId,
    placementAnchorClass: guidesAndAnchors.placementAnchorClass,
    showCrosshair: ui.showCrosshair,
    setShowCrosshair: ui.setShowCrosshair,
    showDimensions: ui.showDimensions,
    setShowDimensions: ui.setShowDimensions,
    showNodes: ui.showNodes,
    setShowNodes: ui.setShowNodes,
    wireframeMode: ui.wireframeMode,
    setWireframeMode: ui.setWireframeMode,
    showContextPreview: ui.showContextPreview,
    setShowContextPreview: ui.setShowContextPreview,
    showMarkCloud: ui.showMarkCloud,
    setShowMarkCloud: ui.setShowMarkCloud,
    showReferenceGhost: ui.showReferenceGhost,
    setShowReferenceGhost: ui.setShowReferenceGhost,
    setSelectedAnchorId: guidesAndAnchors.setSelectedAnchorId,
    setSelectedGuideId: guidesAndAnchors.setSelectedGuideId,
    setInspectorTab: ui.setInspectorTab,
    setMeasurementSegment: guidesAndAnchors.setMeasurementSegment,
    setConfirmRemove: ui.setConfirmRemove,
    history: transient.history,
    recordHistoryPoint: transient.recordHistoryPoint,
    onUpdateGlyph,
    onUpdateUserGuides,
    onSetGlyphStatus,
    onOpenImportModal,
    toggleGrid: guidesAndAnchors.toggleGrid,
    applyGridSubdivisionPreset: guidesAndAnchors.applyGridSubdivisionPreset,
    scaleGridDensity: guidesAndAnchors.scaleGridDensity,
    toggleMasterSnap: guidesAndAnchors.toggleMasterSnap,
    handleFitGlyph: viewportApi.handleFitGlyph,
    handleFitWidth: viewportApi.handleFitWidth,
    handleZoomHundredPercent: viewportApi.handleZoomHundredPercent,
    handleZoomByFactor: viewportApi.handleZoomByFactor,
    handleUndo: transient.handleUndo,
    handleRedo: transient.handleRedo,
    addUserGuideAt: guidesAndAnchors.addUserGuideAt,
    handleUpdateGuide: guidesAndAnchors.handleUpdateGuide,
    handleDeleteGuide: guidesAndAnchors.handleDeleteGuide,
    pinnedRulers: guidesAndAnchors.pinnedRulers,
    handleConvertRulerToGuide: guidesAndAnchors.handleConvertRulerToGuide,
    handleTogglePinnedRulerVisible: guidesAndAnchors.handleTogglePinnedRulerVisible,
    handleDeletePinnedRuler: guidesAndAnchors.handleDeletePinnedRuler,
    handleClearAllPinnedRulers: guidesAndAnchors.handleClearAllPinnedRulers,
    handleConvertNodesType: nodeEditor.handleConvertNodesType,
    handleAlignSelectedNodesAction: nodeEditor.handleAlignSelectedNodesAction,
    handleDeleteNodesAction: nodeEditor.handleDeleteNodesAction,
    handleInsertNodeAtSegment: nodeEditor.handleInsertNodeAtSegment,
    handleToggleSegmentCurve: nodeEditor.handleToggleSegmentCurve,
    handleBalanceSegmentHandles: nodeEditor.handleBalanceSegmentHandles,
    handleAlignOutline: outlineTransform.handleAlignOutline,
    handleResetTransform: outlineTransform.handleResetTransform,
    handleReverseContour: outlineTransform.handleReverseContour,
    handleAutoFixWinding: outlineTransform.handleAutoFixWinding,
    handleUnionContours: nodeEditor.handleUnionContours,
    handleBooleanOp: nodeEditor.handleBooleanOp,
    handleToggleSimplify: nodeEditor.handleToggleSimplify,
    handleMetricInputChange: outlineTransform.handleMetricInputChange,
    canvasObjects: objActions.canvasObjects,
    selectedObjectIds: objActions.validSelectedObjectIds,
    hasClipboard: objActions.hasClipboard,
    clipboardItemCount: objActions.clipboardCount,
    onCutObjects: objActions.handleCutSelectedObjects,
    onCopyObjects: objActions.handleCopySelectedObjects,
    onPasteObjects: objActions.handlePasteClipboardObjects,
    onDuplicateObjects: objActions.handleDuplicateSelectedObjects,
    onDeleteObjects: objActions.handleDeleteSelectedObjects,
    onFlipObjects: objActions.handleFlipSelectedObjects,
    onSelectAllObjects: objActions.handleSelectAllObjects,
  });

  clearContextMenuRef.current = () => ctxMenu.setContextMenu(null);
  resetAfterGlyphSwitchRef.current = (nextRawGlyph) => {
    dragSession.setActiveSnapX(null);
    dragSession.setActiveSnapY(null);
    dragSession.setActiveAngledSnapGuideId(null);
    ui.resetSelectionForGlyphSwitch(nextRawGlyph);
    guidesAndAnchors.setSelectedAnchorId(nextRawGlyph.anchors[0]?.id ?? null);
    nodeEditor.setSelectedNodeIds([]);
    nodeEditor.setSelectedHandle(null);
    nodeEditor.handleCancelSimplify();
    nodeEditor.handleCancelExpandStroke();
    vectorTools.setPenDraftPoints([]);
    guidesAndAnchors.setPlacementAnchorClass(
      nextRawGlyph.category === 'diacritics' || nextRawGlyph.form === 'mark' ? 'mark_top' : 'top',
    );
    guidesAndAnchors.setPreviewPartnerGlyphId('');
  };

  return { keyboard, dragSession, ctxMenu, resolvedEffectiveTool };
}
