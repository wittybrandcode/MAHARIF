import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  computeLiveJoiningDiagnostics,
  computeMarkCloudOverlay,
} from '../../domain/arabicSmartTools';
import {
  CALLIGRAPHIC_NIB_PRESETS,
  DEFAULT_CALLIGRAPHIC_NIB,
  findLineGraphIntersections,
  normalizeNibSettings,
  type CalligraphicNibSettings,
  type CalligraphicPresetId,
} from '../../domain/proVectorTools';
import type { GlyphDefinition, Guide } from '../../domain/types';
import {
  computeCaliperMeasurement,
  createEmptyHistory,
  pushWorkspaceHistory,
  stepRedoHistory,
  stepUndoHistory,
  type WorkspaceHistoryState,
  type WorkspaceSnapshot,
} from '../../domain/workspaceEngine';
import { useUiLocale } from '../../i18n/uiLocale';
import {
  type ActiveTool,
  type GlyphWorkspaceViewProps,
  type InspectorTab,
  type TransientGlyphOverlay,
} from './workspaceTypes';
import { useGuidesAndAnchors } from './hooks/useGuidesAndAnchors';
import { useNodeBezierEditor } from './hooks/useNodeBezierEditor';
import { useOutlineTransform } from './hooks/useOutlineTransform';
import { useVectorDrawingTools } from './hooks/useVectorDrawingTools';
import { useWorkspaceContextMenu } from './hooks/useWorkspaceContextMenu';
import { useWorkspaceDragSession } from './hooks/useWorkspaceDragSession';
import { useWorkspaceKeyboardShortcuts } from './hooks/useWorkspaceKeyboardShortcuts';
import {
  getTrackedAxisFontValues,
  useWorkspaceViewport,
} from './hooks/useWorkspaceViewport';

export function useWorkspaceInteraction(props: GlyphWorkspaceViewProps) {
  const { locale, tr } = useUiLocale();
  const {
    project,
    selectedGlyph,
    onSelectGlyph,
    onUpdateGlyph,
    onUpdateUserGuides,
    onUpdateSnapPreferences,
    onApplyWorkspaceSnapshot,
    getGlyphHistory,
    onPushGlyphHistory,
    onUndoGlyphHistory,
    onRedoGlyphHistory,
    onOpenImportModal,
    onSetGlyphStatus,
  } = props;

  const rawGlyph = selectedGlyph ?? project.glyphs[0] ?? null;

  const [transientGlyphOverlay, setTransientGlyphOverlay] = useState<TransientGlyphOverlay | null>(
    null,
  );
  const transientGlyphOverlayRef = useRef<TransientGlyphOverlay | null>(null);
  const [transientProjectGuides, setTransientProjectGuides] = useState<Guide[] | null>(null);
  const transientProjectGuidesRef = useRef<Guide[] | null>(null);

  const glyph = useMemo<GlyphDefinition | null>(() => {
    if (!rawGlyph) return null;
    if (!transientGlyphOverlay || transientGlyphOverlay.glyphId !== rawGlyph.id) {
      return rawGlyph;
    }
    const hasAssetPatch =
      transientGlyphOverlay.normalizedPathData !== undefined ||
      transientGlyphOverlay.boundsInFontUnits !== undefined ||
      transientGlyphOverlay.cornerNodeKeys !== undefined ||
      transientGlyphOverlay.contourMetadata !== undefined;
    return {
      ...rawGlyph,
      metrics: transientGlyphOverlay.metrics ?? rawGlyph.metrics,
      components: transientGlyphOverlay.components ?? rawGlyph.components,
      anchors: transientGlyphOverlay.anchors ?? rawGlyph.anchors,
      guides: transientGlyphOverlay.guides ?? rawGlyph.guides,
      backgroundLayer:
        transientGlyphOverlay.backgroundLayer !== undefined
          ? transientGlyphOverlay.backgroundLayer
          : rawGlyph.backgroundLayer,
      asset:
        rawGlyph.asset && hasAssetPatch
          ? {
              ...rawGlyph.asset,
              normalizedPathData:
                transientGlyphOverlay.normalizedPathData ?? rawGlyph.asset.normalizedPathData,
              boundsInFontUnits:
                transientGlyphOverlay.boundsInFontUnits ?? rawGlyph.asset.boundsInFontUnits,
              cornerNodeKeys:
                transientGlyphOverlay.cornerNodeKeys !== undefined
                  ? transientGlyphOverlay.cornerNodeKeys.length > 0
                    ? transientGlyphOverlay.cornerNodeKeys
                    : undefined
                  : rawGlyph.asset.cornerNodeKeys,
              contourMetadata:
                transientGlyphOverlay.contourMetadata !== undefined
                  ? transientGlyphOverlay.contourMetadata
                  : rawGlyph.asset.contourMetadata,
            }
          : rawGlyph.asset,
    };
  }, [rawGlyph, transientGlyphOverlay]);

  const effectiveProjectGuides = transientProjectGuides ?? project.userGuides;

  const [activeTool, setActiveTool] = useState<ActiveTool>('select');
  const [spacePressed, setSpacePressed] = useState(false);
  const effectiveTool: ActiveTool = spacePressed ? 'pan' : activeTool;
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('transform');
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(
    rawGlyph?.components?.[0]?.id ?? null,
  );
  const [showReferenceGhost, setShowReferenceGhost] = useState(true);
  const [showNodes, setShowNodes] = useState(false);
  const [showDimensions, setShowDimensions] = useState(true);
  const [wireframeMode, setWireframeMode] = useState(false);
  const [showCrosshair, setShowCrosshair] = useState(false);
  const [showCurvatureComb, setShowCurvatureComb] = useState(false);
  const [showContextPreview, setShowContextPreview] = useState(false);
  const [showMarkCloud, setShowMarkCloud] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [calligraphySettings, setCalligraphySettingsState] = useState<CalligraphicNibSettings>(
    DEFAULT_CALLIGRAPHIC_NIB,
  );
  const setCalligraphySettings = useCallback((patch: Partial<CalligraphicNibSettings>) => {
    setCalligraphySettingsState((prev) => normalizeNibSettings({ ...prev, ...patch }));
  }, []);
  const applyCalligraphyPreset = useCallback((presetId: CalligraphicPresetId) => {
    const found = CALLIGRAPHIC_NIB_PRESETS.find((p) => p.id === presetId);
    if (found) {
      setCalligraphySettingsState({ ...found.settings });
    }
  }, []);
  const [localHistory, setLocalHistory] = useState<WorkspaceHistoryState>(() =>
    createEmptyHistory(),
  );

  const prevActiveToolRef = useRef<ActiveTool>(activeTool);
  useEffect(() => {
    if (prevActiveToolRef.current !== activeTool) {
      prevActiveToolRef.current = activeTool;
      if (activeTool === 'anchor') {
        setInspectorTab('anchors');
      } else if (activeTool === 'nodes') {
        setInspectorTab((prev) => (prev === 'layers' ? 'layers' : 'transform'));
      }
    }
  }, [activeTool]);

  const history: WorkspaceHistoryState = useMemo(() => {
    if (glyph && getGlyphHistory) {
      return getGlyphHistory(glyph.id);
    }
    return localHistory;
  }, [getGlyphHistory, glyph, localHistory]);

  const currentSnapshot = useMemo<WorkspaceSnapshot | null>(() => {
    if (!glyph) return null;
    return {
      glyphId: glyph.id,
      glyphMetrics: { ...glyph.metrics },
      glyphGuides: glyph.guides.map((g) => ({ ...g })),
      projectGuides: effectiveProjectGuides.map((g) => ({ ...g })),
      glyphPinnedRulers: (glyph.pinnedRulers ?? []).map((r) => ({
        ...r,
        p1: { ...r.p1 },
        p2: { ...r.p2 },
      })),
      glyphAnchors: glyph.anchors.map((a) => ({ ...a })),
      glyphComponents: glyph.components ? glyph.components.map((c) => ({ ...c })) : [],
      normalizedPathData: glyph.asset?.normalizedPathData
        ? [...glyph.asset.normalizedPathData]
        : undefined,
      boundsInFontUnits: glyph.asset?.boundsInFontUnits
        ? { ...glyph.asset.boundsInFontUnits }
        : undefined,
      cornerNodeKeys: glyph.asset?.cornerNodeKeys ? [...glyph.asset.cornerNodeKeys] : [],
      contourMetadata: glyph.asset?.contourMetadata
        ? glyph.asset.contourMetadata.map((m) => ({ ...m }))
        : undefined,
      backgroundLayer: glyph.backgroundLayer
        ? {
            ...glyph.backgroundLayer,
            pathData: [...glyph.backgroundLayer.pathData],
            tracingImage: glyph.backgroundLayer.tracingImage
              ? { ...glyph.backgroundLayer.tracingImage }
              : undefined,
          }
        : undefined,
    };
  }, [effectiveProjectGuides, glyph]);

  const recordHistoryPoint = useCallback(
    (snapshotBefore?: WorkspaceSnapshot | null) => {
      const target = snapshotBefore ?? currentSnapshot;
      if (!target) return;
      if (glyph && onPushGlyphHistory) {
        onPushGlyphHistory(glyph.id, target);
      } else {
        setLocalHistory((prev) => pushWorkspaceHistory(prev, target));
      }
    },
    [currentSnapshot, glyph, onPushGlyphHistory],
  );

  const handleUndo = useCallback(() => {
    if (!currentSnapshot || !glyph) return;
    transientGlyphOverlayRef.current = null;
    setTransientGlyphOverlay(null);
    transientProjectGuidesRef.current = null;
    setTransientProjectGuides(null);
    if (onUndoGlyphHistory) {
      onUndoGlyphHistory(glyph.id, currentSnapshot);
      return;
    }
    const res = stepUndoHistory(localHistory, currentSnapshot);
    if (!res.restored) return;
    setLocalHistory(res.nextHistory);
    onApplyWorkspaceSnapshot(res.restored);
  }, [currentSnapshot, glyph, localHistory, onApplyWorkspaceSnapshot, onUndoGlyphHistory]);

  const handleRedo = useCallback(() => {
    if (!currentSnapshot || !glyph) return;
    transientGlyphOverlayRef.current = null;
    setTransientGlyphOverlay(null);
    transientProjectGuidesRef.current = null;
    setTransientProjectGuides(null);
    if (onRedoGlyphHistory) {
      onRedoGlyphHistory(glyph.id, currentSnapshot);
      return;
    }
    const res = stepRedoHistory(localHistory, currentSnapshot);
    if (!res.restored) return;
    setLocalHistory(res.nextHistory);
    onApplyWorkspaceSnapshot(res.restored);
  }, [currentSnapshot, glyph, localHistory, onApplyWorkspaceSnapshot, onRedoGlyphHistory]);

  const clearContextMenuRef = useRef<() => void>(() => undefined);
  const resetAfterGlyphSwitchRef = useRef<(nextRawGlyph: GlyphDefinition) => void>(() => undefined);

  const onClearContextMenu = useCallback(() => {
    clearContextMenuRef.current();
  }, []);

  const onGlyphContextChanged = useCallback(
    (nextRawGlyph: GlyphDefinition) => {
      transientGlyphOverlayRef.current = null;
      setTransientGlyphOverlay(null);
      transientProjectGuidesRef.current = null;
      setTransientProjectGuides(null);
      if (!getGlyphHistory) {
        setLocalHistory(createEmptyHistory());
      }
      setConfirmRemove(false);
      clearContextMenuRef.current();
      resetAfterGlyphSwitchRef.current(nextRawGlyph);
    },
    [getGlyphHistory],
  );

  const outlineTransform = useOutlineTransform({
    project,
    glyph,
    recordHistoryPoint,
    onUpdateGlyph,
  });

  const viewportApi = useWorkspaceViewport({
    project,
    rawGlyph,
    glyph,
    transformedBounds: outlineTransform.transformedBounds,
    showContextPreview,
    onGlyphContextChanged,
    onClearContextMenu,
  });

  const guidesAndAnchors = useGuidesAndAnchors({
    project,
    glyph,
    effectiveProjectGuides,
    tr,
    recordHistoryPoint,
    onUpdateGlyph,
    onUpdateUserGuides,
    onUpdateSnapPreferences,
  });

  const clearDragRef = useRef<() => void>(() => undefined);

  const nodeEditor = useNodeBezierEditor({
    fontMetrics: project.metrics,
    glyph,
    effectiveTool,
    inspectorTab,
    showNodes,
    showCurvatureComb,
    calligraphySettings,
    setShowNodes,
    setActiveTool,
    recordHistoryPoint,
    onUpdateGlyph,
  });

  const vectorTools = useVectorDrawingTools({
    glyph,
    effectiveTool,
    calligraphySettings,
    setCalligraphySettings,
    applyCalligraphyPreset,
    commitEditedGraph: nodeEditor.commitEditedGraph,
    setShowNodes,
  });

  const keyboard = useWorkspaceKeyboardShortcuts({
    project,
    glyph,
    activeTool,
    setActiveTool,
    setSpacePressed,
    inspectorTab,
    setInspectorTab,
    selectedAnchorId: guidesAndAnchors.selectedAnchorId,
    setSelectedAnchorId: guidesAndAnchors.setSelectedAnchorId,
    selectedNodeIds: nodeEditor.selectedNodeIds,
    setSelectedNodeIds: nodeEditor.setSelectedNodeIds,
    selectedHandle: nodeEditor.selectedHandle,
    setSelectedHandle: nodeEditor.setSelectedHandle,
    penDraftPoints: vectorTools.penDraftPoints,
    setPenDraftPoints: vectorTools.setPenDraftPoints,
    setShowNodes,
    setShowDimensions,
    setWireframeMode,
    setShowCrosshair,
    setShowCurvatureComb,
    setShowContextPreview,
    setShowMarkCloud,
    measurementSegment: guidesAndAnchors.measurementSegment,
    setMeasurementSegment: guidesAndAnchors.setMeasurementSegment,
    onDeletePinnedRuler: guidesAndAnchors.handleDeletePinnedRuler,
    onClearDrag: () => clearDragRef.current(),
    onClearContextMenu,
    onCancelSimplify: nodeEditor.handleCancelSimplify,
    onCancelExpandStroke: nodeEditor.handleCancelExpandStroke,
    handleCommitCalligraphyDraft: vectorTools.handleCommitCalligraphyDraft,
    handleUndo,
    handleRedo,
    handleZoomByFactor: viewportApi.handleZoomByFactor,
    handleFitGlyph: viewportApi.handleFitGlyph,
    handleZoomHundredPercent: viewportApi.handleZoomHundredPercent,
    toggleGrid: guidesAndAnchors.toggleGrid,
    toggleMasterSnap: guidesAndAnchors.toggleMasterSnap,
    recordHistoryPoint,
    onSelectGlyph,
    onUpdateGlyph,
    handleUnionContours: nodeEditor.handleUnionContours,
  });

  const dragSession = useWorkspaceDragSession({
    project,
    rawGlyph,
    glyph,
    effectiveProjectGuides,
    canvasHostRef: viewportApi.canvasHostRef,
    viewport: viewportApi.viewport,
    setViewport: viewportApi.setViewport,
    effectiveTool,
    altPressed: keyboard.altPressed,
    spacePressed: keyboard.spacePressed,
    editableGraph: nodeEditor.editableGraph,
    shapePrimitiveKind: vectorTools.shapePrimitiveKind,
    penDraftPoints: vectorTools.penDraftPoints,
    setPenDraftPoints: vectorTools.setPenDraftPoints,
    placementAnchorClass: guidesAndAnchors.placementAnchorClass,
    currentSnapshot,
    transientGlyphOverlayRef,
    setTransientGlyphOverlay,
    transientProjectGuidesRef,
    setTransientProjectGuides,
    recordHistoryPoint,
    onUpdateGlyph,
    onUpdateUserGuides,
    onOpenImportModal,
    onUploadTracingImage: nodeEditor.handleUploadTracingImage,
    onClearContextMenu,
    onCommitPenDraft: vectorTools.handleCommitPenDraft,
    onInsertNodeAtSegment: nodeEditor.handleInsertNodeAtSegment,
    setSelectedGuideId: guidesAndAnchors.setSelectedGuideId,
    setMeasurementSegment: guidesAndAnchors.setMeasurementSegment,
    onAddPinnedRuler: guidesAndAnchors.handleAddPinnedRuler,
    setSelectedNodeIds: nodeEditor.setSelectedNodeIds,
    setSelectedHandle: nodeEditor.setSelectedHandle,
    setSelectedAnchorId: guidesAndAnchors.setSelectedAnchorId,
    setInspectorTab,
  });
  clearDragRef.current = () => dragSession.setDragState(null);

  const resolvedEffectiveTool: ActiveTool =
    spacePressed && dragSession.dragState?.kind !== 'pen_pull_handle' ? 'pan' : activeTool;

  const ctxMenu = useWorkspaceContextMenu({
    locale,
    tr,
    project,
    glyph,
    viewport: viewportApi.viewport,
    allGuides: guidesAndAnchors.allGuides,
    editableGraph: nodeEditor.editableGraph,
    transformedBounds: outlineTransform.transformedBounds,
    windingReport: outlineTransform.windingReport,
    selectedNodeIds: nodeEditor.selectedNodeIds,
    selectedAnchorId: guidesAndAnchors.selectedAnchorId,
    placementAnchorClass: guidesAndAnchors.placementAnchorClass,
    showCrosshair,
    setShowCrosshair,
    showDimensions,
    setShowDimensions,
    showNodes,
    setShowNodes,
    wireframeMode,
    setWireframeMode,
    showContextPreview,
    setShowContextPreview,
    showMarkCloud,
    setShowMarkCloud,
    showReferenceGhost,
    setShowReferenceGhost,
    setSelectedAnchorId: guidesAndAnchors.setSelectedAnchorId,
    setSelectedGuideId: guidesAndAnchors.setSelectedGuideId,
    setInspectorTab,
    setMeasurementSegment: guidesAndAnchors.setMeasurementSegment,
    setConfirmRemove,
    history,
    recordHistoryPoint,
    onUpdateGlyph,
    onUpdateUserGuides,
    onSetGlyphStatus,
    onOpenImportModal,
    toggleGrid: guidesAndAnchors.toggleGrid,
    toggleMasterSnap: guidesAndAnchors.toggleMasterSnap,
    handleFitGlyph: viewportApi.handleFitGlyph,
    handleFitWidth: viewportApi.handleFitWidth,
    handleZoomHundredPercent: viewportApi.handleZoomHundredPercent,
    handleZoomByFactor: viewportApi.handleZoomByFactor,
    handleUndo,
    handleRedo,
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
  });

  clearContextMenuRef.current = () => ctxMenu.setContextMenu(null);
  resetAfterGlyphSwitchRef.current = (nextRawGlyph) => {
    dragSession.setActiveSnapX(null);
    dragSession.setActiveSnapY(null);
    dragSession.setActiveAngledSnapGuideId(null);
    setSelectedComponentId(nextRawGlyph.components?.[0]?.id ?? null);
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

  const knifePreviewIntersections = useMemo(() => {
    if (
      !dragSession.dragState ||
      dragSession.dragState.kind !== 'knife_cut' ||
      !nodeEditor.editableGraph
    ) {
      return [];
    }
    return findLineGraphIntersections(
      nodeEditor.editableGraph,
      dragSession.dragState.p1,
      dragSession.dragState.p2,
    );
  }, [dragSession.dragState, nodeEditor.editableGraph]);

  const penHoveredStartPoint = useMemo(() => {
    if (
      effectiveTool !== 'pen' ||
      vectorTools.penDraftPoints.length < 3 ||
      !dragSession.pointerFontPos
    ) {
      return false;
    }
    const first = vectorTools.penDraftPoints[0];
    const distPx =
      Math.hypot(
        dragSession.pointerFontPos.x - first.x,
        dragSession.pointerFontPos.y - first.y,
      ) * viewportApi.viewport.pixelsPerUnit;
    return distPx <= 12;
  }, [
    dragSession.pointerFontPos,
    effectiveTool,
    vectorTools.penDraftPoints,
    viewportApi.viewport.pixelsPerUnit,
  ]);

  const measurementCaliper = guidesAndAnchors.measurementSegment
    ? computeCaliperMeasurement(
        guidesAndAnchors.measurementSegment.p1,
        guidesAndAnchors.measurementSegment.p2,
      )
    : null;
  // Active caliper renders only during live Measure drag; persisted rulers come from glyph.pinnedRulers
  const activeCaliperRaw =
    dragSession.dragState?.kind === 'measure_caliper'
      ? { p1: dragSession.dragState.p1, p2: dragSession.dragState.p2 }
      : null;
  const activeCaliper = activeCaliperRaw
    ? computeCaliperMeasurement(activeCaliperRaw.p1, activeCaliperRaw.p2)
    : null;

  const { trackedFontX, trackedFontY } = getTrackedAxisFontValues(
    dragSession.dragState,
    guidesAndAnchors.allGuides,
    glyph,
    dragSession.pointerFontPos,
  );

  const markCloudOverlay = useMemo(() => {
    if (!glyph || !showMarkCloud) return null;
    return computeMarkCloudOverlay(glyph, project);
  }, [glyph, project, showMarkCloud]);

  const joiningDiagnostics = useMemo(() => {
    if (!glyph || !showContextPreview) return null;
    return computeLiveJoiningDiagnostics(glyph, project, viewportApi.contextualNeighbors);
  }, [glyph, project, showContextPreview, viewportApi.contextualNeighbors]);

  return {
    glyph,
    activeTool,
    setActiveTool,
    effectiveTool: resolvedEffectiveTool,
    inspectorTab,
    setInspectorTab,
    showReferenceGhost,
    setShowReferenceGhost,
    showNodes,
    setShowNodes,
    showDimensions,
    setShowDimensions,
    wireframeMode,
    setWireframeMode,
    showCrosshair,
    setShowCrosshair,
    showCurvatureComb,
    setShowCurvatureComb,
    showContextPreview,
    setShowContextPreview,
    showMarkCloud,
    setShowMarkCloud,
    markCloudOverlay,
    joiningDiagnostics,
    confirmRemove,
    setConfirmRemove,
    altPressed: keyboard.altPressed,
    shiftPressed: keyboard.shiftPressed,
    history,
    currentSnapshot,
    recordHistoryPoint,
    handleUndo,
    handleRedo,
    ...outlineTransform,
    ...viewportApi,
    ...guidesAndAnchors,
    ...nodeEditor,
    ...vectorTools,
    ...dragSession,
    ...ctxMenu,
    selectedComponentId,
    setSelectedComponentId,
    activeCaliper,
    measurementCaliper,
    trackedFontX,
    trackedFontY,
    penHoveredStartPoint,
    knifePreviewIntersections,
  };
}
