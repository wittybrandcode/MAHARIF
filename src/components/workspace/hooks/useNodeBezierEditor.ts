import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import {
  batchUpdateContourLayersInGraph,
  copyForegroundToBackground,
  deleteSingleContourInGraph,
  duplicateSingleContourInGraph,
  groupContoursInGraph,
  isContourEditable,
  moveContourToIndexInGraph,
  renameContourGroupInGraph,
  reorderContourInGraph,
  reverseSingleContourInGraph,
  soloContourInGraph,
  swapForegroundAndBackground,
  ungroupContoursInGraph,
  updateContourLayerMetaInGraph,
} from '../../../domain/glyphLayers';
import {
  alignSelectedNodes,
  balanceSelectedNodesHandles,
  balanceSegmentHandles,
  buildDrawnGlyphPatch,
  buildEditableGraphFromGlyph,
  convertSelectedNodesType,
  deleteSelectedNodes,
  deleteSelectedNodesSmart,
  distributeSelectedNodes,
  findClosestSegmentHit,
  insertNodeOnSegment,
  moveSelectedNodes,
  retractSingleHandle,
  type EditableGlyphGraph,
  type EditableNode,
  type NodeType,
} from '../../../domain/nodeToolEngine';
import {
  addExtremaToGraph,
  applyBooleanOpToGraph,
  computeGraphCurvatureComb,
  detectGraphCurveDiagnostics,
  duplicateContoursInGraph,
  expandGraphStrokes,
  retractHandlesOnNodes,
  roundGraphCoordinates,
  simplifyGraphContours,
  toggleSegmentCurveType,
  transformGraphGeometry,
  type BooleanOperationKind,
  type CalligraphicNibSettings,
  type CurvatureCombSegment,
  type CurveDiagnosticsReport,
  type ExpandGraphStrokesResult,
  type SimplifyGraphResult,
} from '../../../domain/proVectorTools';
import {
  createDefaultTracingImageConfig,
  loadTracingImageFromFile,
  patchTracingImageConfig,
} from '../../../domain/tracingImage';
import type {
  ContourLayerMeta,
  FontMetrics,
  GlyphDefinition,
  TracingImageConfig,
} from '../../../domain/types';
import {
  extractTransformedOutlineDetails,
  type WorkspaceSnapshot,
} from '../../../domain/workspaceEngine';
import type { ActiveTool, InspectorTab } from '../workspaceTypes';

interface UseNodeBezierEditorParams {
  fontMetrics: FontMetrics;
  glyph: GlyphDefinition | null;
  effectiveTool: ActiveTool;
  inspectorTab: InspectorTab;
  showNodes: boolean;
  showCurvatureComb: boolean;
  calligraphySettings: CalligraphicNibSettings;
  setShowNodes: Dispatch<SetStateAction<boolean>>;
  setActiveTool: Dispatch<SetStateAction<ActiveTool>>;
  recordHistoryPoint: (snapshotBefore?: WorkspaceSnapshot | null) => void;
  onUpdateGlyph: (
    glyphId: string,
    patch: Partial<GlyphDefinition>,
    immediate?: boolean,
  ) => void;
}

export function useNodeBezierEditor({
  fontMetrics,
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
}: UseNodeBezierEditorParams) {
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectedHandle, setSelectedHandle] = useState<{
    nodeId: string;
    which: 'in' | 'out';
  } | null>(null);
  const [unionSummaryState, setUnionSummaryState] = useState<{
    glyphId: string;
    operation: BooleanOperationKind;
    beforeContours: number;
    afterContours: number;
    beforeNodes: number;
    afterNodes: number;
    intersectionCount: number;
  } | null>(null);
  const [simplifySession, setSimplifySession] = useState<{
    active: boolean;
    tolerance: number;
  }>({ active: false, tolerance: 4 });
  const [expandStrokeActive, setExpandStrokeActive] = useState(false);

  const isNodeEditMode = effectiveTool === 'nodes';

  const outlineDetails = useMemo(() => {
    if (!glyph || (!showNodes && !isNodeEditMode) || !glyph.asset) return null;
    return extractTransformedOutlineDetails(glyph);
  }, [glyph, isNodeEditMode, showNodes]);

  const editableGraph = useMemo<EditableGlyphGraph | null>(() => {
    if (
      !glyph?.asset ||
      (!showNodes &&
        !showCurvatureComb &&
        !simplifySession.active &&
        !expandStrokeActive &&
        !isNodeEditMode &&
        inspectorTab !== 'layers' &&
        effectiveTool !== 'select' &&
        effectiveTool !== 'pen' &&
        effectiveTool !== 'calligraphy' &&
        effectiveTool !== 'shapes' &&
        effectiveTool !== 'knife')
    ) {
      return null;
    }
    return buildEditableGraphFromGlyph(glyph);
  }, [
    effectiveTool,
    expandStrokeActive,
    glyph,
    inspectorTab,
    isNodeEditMode,
    showCurvatureComb,
    showNodes,
    simplifySession.active,
  ]);

  const commitEditedGraph = (nextGraph: EditableGlyphGraph, immediate = true) => {
    if (!glyph) return;
    recordHistoryPoint();
    onUpdateGlyph(glyph.id, buildDrawnGlyphPatch(nextGraph, glyph), immediate);
  };

  const handleToggleNodeTool = () => {
    setActiveTool((prev) => (prev === 'nodes' ? 'select' : 'nodes'));
  };

  const handleGeometryTransform = (
    options:
      | { kind: 'flip_h' }
      | { kind: 'flip_v' }
      | { kind: 'rotate'; angleDeg: number }
      | { kind: 'slant'; angleDeg: number },
  ) => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = transformGraphGeometry(baseGraph, {
      ...options,
      targetNodeIds: selectedNodeIds,
    });
    commitEditedGraph(nextGraph, true);
  };

  const handleDuplicateSelection = () => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const dup = duplicateContoursInGraph(baseGraph, selectedNodeIds, { x: 40, y: 0 });
    commitEditedGraph(dup.graph, true);
    setSelectedNodeIds(dup.duplicatedNodeIds);
    setShowNodes(true);
  };

  const handleAddExtrema = () => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const { graph: nextGraph, addedCount } = addExtremaToGraph(baseGraph, selectedNodeIds);
    if (addedCount > 0) {
      commitEditedGraph(nextGraph, true);
    }
  };

  const handleRoundCoordinates = () => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = roundGraphCoordinates(baseGraph);
    commitEditedGraph(nextGraph, true);
  };

  const handleRetractHandles = () => {
    if (!glyph?.asset || selectedNodeIds.length === 0) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = retractHandlesOnNodes(baseGraph, selectedNodeIds);
    commitEditedGraph(nextGraph, true);
  };

  const handleRetractSingleHandle = (nodeId: string, which: 'in' | 'out') => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = retractSingleHandle(baseGraph, nodeId, which);
    if (nextGraph !== baseGraph) {
      commitEditedGraph(nextGraph, true);
      setSelectedNodeIds([nodeId]);
      setSelectedHandle(null);
    }
  };

  const outlineTopologyStats = useMemo(() => {
    if (!glyph?.asset || glyph.asset.normalizedPathData.length === 0) {
      return { contourCount: 0, nodeCount: 0 };
    }
    const g = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    return {
      contourCount: g.contours.length,
      nodeCount: g.contours.reduce((acc, c) => acc + c.nodes.length, 0),
    };
  }, [editableGraph, glyph]);

  const lastUnionSummary =
    glyph && unionSummaryState && unionSummaryState.glyphId === glyph.id
      ? unionSummaryState
      : null;

  const handleBooleanOp = (operation: BooleanOperationKind) => {
    if (!glyph?.asset || glyph.asset.normalizedPathData.length === 0) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const res = applyBooleanOpToGraph(baseGraph, operation, {
      targetNodeIds: selectedNodeIds,
    });
    if (!res.changed) return;
    commitEditedGraph(res.graph, true);
    setSelectedNodeIds([]);
    setSelectedHandle(null);
    setUnionSummaryState({
      glyphId: glyph.id,
      operation,
      beforeContours: res.beforeContourCount,
      afterContours: res.afterContourCount,
      beforeNodes: res.beforeNodeCount,
      afterNodes: res.afterNodeCount,
      intersectionCount: res.intersectionCount,
    });
  };

  const handleUnionContours = () => {
    handleBooleanOp('union');
  };

  const simplifyPreview = useMemo<SimplifyGraphResult | null>(() => {
    if (!simplifySession.active || !glyph?.asset || !editableGraph) return null;
    return simplifyGraphContours(editableGraph, {
      tolerance: simplifySession.tolerance,
      targetNodeIds: selectedNodeIds,
    });
  }, [editableGraph, glyph, selectedNodeIds, simplifySession.active, simplifySession.tolerance]);

  const handleToggleSimplify = () => {
    if (!glyph?.asset) return;
    setExpandStrokeActive(false);
    setSimplifySession((prev) => ({ ...prev, active: !prev.active }));
  };

  const handleSetSimplifyTolerance = (tolerance: number) => {
    const clamped = Math.max(1, Math.min(24, Number(tolerance.toFixed(1))));
    setSimplifySession((prev) => ({ ...prev, tolerance: clamped }));
  };

  const handleApplySimplify = () => {
    if (!simplifyPreview || !glyph?.asset) {
      setSimplifySession((prev) => ({ ...prev, active: false }));
      return;
    }
    if (simplifyPreview.changed) {
      commitEditedGraph(simplifyPreview.graph, true);
      setSelectedNodeIds([]);
      setSelectedHandle(null);
    }
    setSimplifySession((prev) => ({ ...prev, active: false }));
  };

  const handleCancelSimplify = () => {
    setSimplifySession((prev) => ({ ...prev, active: false }));
  };

  const expandStrokePreview = useMemo<ExpandGraphStrokesResult | null>(() => {
    if (!expandStrokeActive || !glyph?.asset || !editableGraph) return null;
    return expandGraphStrokes(editableGraph, calligraphySettings, selectedNodeIds);
  }, [calligraphySettings, editableGraph, expandStrokeActive, glyph, selectedNodeIds]);

  const handleToggleExpandStroke = () => {
    if (!glyph?.asset) return;
    setSimplifySession((prev) => ({ ...prev, active: false }));
    setExpandStrokeActive((prev) => !prev);
  };

  const handleApplyExpandStroke = () => {
    if (!expandStrokePreview || !glyph?.asset) {
      setExpandStrokeActive(false);
      return;
    }
    if (expandStrokePreview.changed) {
      commitEditedGraph(expandStrokePreview.graph, true);
      setSelectedNodeIds([]);
      setSelectedHandle(null);
      setShowNodes(true);
    }
    setExpandStrokeActive(false);
  };

  const handleCancelExpandStroke = () => {
    setExpandStrokeActive(false);
  };

  const curvatureCombSegments = useMemo<CurvatureCombSegment[]>(() => {
    if (!showCurvatureComb || !editableGraph) return [];
    return computeGraphCurvatureComb(editableGraph);
  }, [editableGraph, showCurvatureComb]);

  const curveDiagnostics = useMemo<CurveDiagnosticsReport | null>(() => {
    if (!showCurvatureComb || !editableGraph) return null;
    return detectGraphCurveDiagnostics(editableGraph);
  }, [editableGraph, showCurvatureComb]);

  const handleToggleSegmentCurve = (contourId: string, segmentIndex: number) => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = toggleSegmentCurveType(baseGraph, contourId, segmentIndex);
    commitEditedGraph(nextGraph, true);
  };

  const handleConvertNodesType = (targetType?: NodeType, overrideNodeIds?: string[]) => {
    if (!glyph?.asset || !editableGraph) return;
    const ids = overrideNodeIds ?? selectedNodeIds;
    if (ids.length === 0) return;
    const nextGraph = convertSelectedNodesType(editableGraph, new Set(ids), targetType);
    commitEditedGraph(nextGraph, true);
  };

  const handleToggleNodeType = (nodeId: string) => {
    if (!glyph?.asset || !editableGraph) return;
    const nextGraph = convertSelectedNodesType(editableGraph, new Set([nodeId]));
    commitEditedGraph(nextGraph, true);
    setSelectedNodeIds([nodeId]);
  };

  const handleDeleteNodesAction = (
    overrideNodeIds?: string[],
    options?: { smart?: boolean },
  ) => {
    if (!glyph?.asset || !editableGraph) return;
    const ids = overrideNodeIds ?? selectedNodeIds;
    if (ids.length === 0) return;
    const useSmart = options?.smart ?? true;
    const { graph: nextGraph, deletedCount } = useSmart
      ? deleteSelectedNodesSmart(editableGraph, new Set(ids))
      : deleteSelectedNodes(editableGraph, new Set(ids));
    if (deletedCount === 0) return;
    commitEditedGraph(nextGraph, true);
    setSelectedNodeIds([]);
    setSelectedHandle(null);
  };

  const handleInsertNodeAtSegment = (
    contourId: string,
    segmentIndex: number,
    t = 0.5,
  ) => {
    if (!glyph?.asset || !editableGraph) return;
    const { graph: nextGraph, insertedNodeId } = insertNodeOnSegment(
      editableGraph,
      contourId,
      segmentIndex,
      t,
    );
    if (!insertedNodeId) return;
    commitEditedGraph(nextGraph, true);
    setSelectedNodeIds([insertedNodeId]);
    setSelectedHandle(null);
  };

  const handleBalanceSegmentHandles = (contourId: string, segmentIndex: number) => {
    if (!glyph?.asset || !editableGraph) return;
    const nextGraph = balanceSegmentHandles(editableGraph, contourId, segmentIndex);
    if (nextGraph !== editableGraph) {
      commitEditedGraph(nextGraph, true);
    }
  };

  const handleBalanceHandlesAction = (overrideNodeIds?: string[]) => {
    if (!glyph?.asset || !editableGraph) return;
    const ids = overrideNodeIds ?? selectedNodeIds;
    const nextGraph = balanceSelectedNodesHandles(editableGraph, new Set(ids));
    if (nextGraph !== editableGraph) {
      commitEditedGraph(nextGraph, true);
    }
  };

  const handleAlignSelectedNodesAction = (axis: 'x' | 'y') => {
    if (!glyph?.asset || !editableGraph || selectedNodeIds.length < 2) return;
    const nextGraph = alignSelectedNodes(editableGraph, new Set(selectedNodeIds), axis);
    commitEditedGraph(nextGraph, true);
  };

  const handleDistributeSelectedNodesAction = () => {
    if (!glyph?.asset || !editableGraph || selectedNodeIds.length < 3) return;
    const nextGraph = distributeSelectedNodes(editableGraph, new Set(selectedNodeIds), 'auto');
    if (nextGraph !== editableGraph) {
      commitEditedGraph(nextGraph, true);
    }
  };

  const handleUpdateSelectedNodeCoord = (axis: 'x' | 'y', raw: string) => {
    if (!glyph?.asset || !editableGraph || selectedNodeIds.length !== 1) return;
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    const targetId = selectedNodeIds[0];
    let currentNode: EditableNode | null = null;
    for (const c of editableGraph.contours) {
      const found = c.nodes.find((n) => n.id === targetId);
      if (found) {
        currentNode = found;
        break;
      }
    }
    if (!currentNode) return;
    const dx = axis === 'x' ? val - currentNode.x : 0;
    const dy = axis === 'y' ? val - currentNode.y : 0;
    const nextGraph = moveSelectedNodes(editableGraph, new Set([targetId]), dx, dy);
    commitEditedGraph(nextGraph, true);
  };

  const handleSelectContourNodes = (contourId: string, additive: boolean) => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const target = baseGraph.contours.find((c) => c.id === contourId);
    if (!target || !isContourEditable(target)) return;
    const contourNodeIds = target.nodes.map((n) => n.id);
    setSelectedNodeIds((prev) =>
      additive ? Array.from(new Set([...prev, ...contourNodeIds])) : contourNodeIds,
    );
    setSelectedHandle(null);
    setShowNodes(true);
    setActiveTool('nodes');
  };

  const handleUpdateContourMeta = (
    contourId: string,
    patch: Partial<Pick<ContourLayerMeta, 'name' | 'visible' | 'locked' | 'exportable'>>,
  ) => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = updateContourLayerMetaInGraph(baseGraph, contourId, patch);
    commitEditedGraph(nextGraph, true);

    if (patch.visible === false || patch.locked === true) {
      const target = baseGraph.contours.find((c) => c.id === contourId);
      if (target) {
        const disabledIds = new Set(target.nodes.map((n) => n.id));
        setSelectedNodeIds((prev) => prev.filter((id) => !disabledIds.has(id)));
        setSelectedHandle((prev) => (prev && disabledIds.has(prev.nodeId) ? null : prev));
      }
    }
  };

  const handleSoloContour = (contourId: string) => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = soloContourInGraph(baseGraph, contourId);
    if (nextGraph === baseGraph) return;
    commitEditedGraph(nextGraph, true);

    const editableNodeIds = new Set<string>();
    for (const c of nextGraph.contours) {
      if (isContourEditable(c)) {
        for (const n of c.nodes) editableNodeIds.add(n.id);
      }
    }
    setSelectedNodeIds((prev) => prev.filter((id) => editableNodeIds.has(id)));
    setSelectedHandle((prev) => (prev && !editableNodeIds.has(prev.nodeId) ? null : prev));
  };

  const handleBatchContourLayers = (
    patch: Partial<Pick<ContourLayerMeta, 'visible' | 'locked' | 'exportable'>>,
  ) => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = batchUpdateContourLayersInGraph(baseGraph, patch);
    commitEditedGraph(nextGraph, true);
    if (patch.visible === false || patch.locked === true) {
      setSelectedNodeIds([]);
      setSelectedHandle(null);
    }
  };

  const handleReorderContour = (contourId: string, direction: -1 | 1) => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = reorderContourInGraph(baseGraph, contourId, direction);
    if (nextGraph === baseGraph) return;
    commitEditedGraph(nextGraph, true);
    setSelectedNodeIds([]);
    setSelectedHandle(null);
  };

  const handleMoveContourToIndex = (sourceContourId: string, targetIndex: number) => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = moveContourToIndexInGraph(baseGraph, sourceContourId, targetIndex);
    if (nextGraph === baseGraph) return;
    commitEditedGraph(nextGraph, true);
    setSelectedNodeIds([]);
    setSelectedHandle(null);
  };

  const handleGroupContours = (contourIds: string[], groupName?: string) => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const { graph: nextGraph, groupId } = groupContoursInGraph(baseGraph, contourIds, groupName);
    if (!groupId) return;
    commitEditedGraph(nextGraph, true);
  };

  const handleUngroupContours = (groupId: string) => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = ungroupContoursInGraph(baseGraph, groupId);
    if (nextGraph === baseGraph) return;
    commitEditedGraph(nextGraph, true);
  };

  const handleRenameContourGroup = (groupId: string, groupName: string) => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = renameContourGroupInGraph(baseGraph, groupId, groupName);
    if (nextGraph === baseGraph) return;
    commitEditedGraph(nextGraph, true);
  };

  const handleReverseSingleContour = (contourId: string) => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = reverseSingleContourInGraph(baseGraph, contourId);
    if (nextGraph === baseGraph) return;
    commitEditedGraph(nextGraph, true);
  };

  const handleDuplicateSingleContour = (contourId: string) => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const dup = duplicateSingleContourInGraph(baseGraph, contourId, { x: 40, y: 0 });
    if (!dup.duplicatedContourId) return;
    commitEditedGraph(dup.graph, true);
    setSelectedNodeIds(dup.duplicatedNodeIds);
    setSelectedHandle(null);
    setShowNodes(true);
  };

  const handleDeleteSingleContour = (contourId: string) => {
    if (!glyph?.asset) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = deleteSingleContourInGraph(baseGraph, contourId);
    if (nextGraph === baseGraph) return;
    if (nextGraph.contours.length === 0) {
      recordHistoryPoint();
      onUpdateGlyph(
        glyph.id,
        {
          asset: null,
          status: glyph.components && glyph.components.length > 0 ? glyph.status : 'empty',
        },
        true,
      );
    } else {
      commitEditedGraph(nextGraph, true);
    }
    setSelectedNodeIds([]);
    setSelectedHandle(null);
  };

  const handleCopyForegroundToBackground = () => {
    if (!glyph?.asset) return;
    const bg = copyForegroundToBackground(glyph);
    if (!bg) return;
    recordHistoryPoint();
    onUpdateGlyph(glyph.id, { backgroundLayer: bg }, true);
  };

  const handleSwapForegroundAndBackground = () => {
    if (!glyph?.backgroundLayer || glyph.backgroundLayer.pathData.length === 0) return;
    const patch = swapForegroundAndBackground(glyph);
    if (!patch) return;
    recordHistoryPoint();
    onUpdateGlyph(glyph.id, patch, true);
    setSelectedNodeIds([]);
    setSelectedHandle(null);
  };

  const handleClearBackgroundLayer = () => {
    if (!glyph?.backgroundLayer) return;
    recordHistoryPoint();
    if (glyph.backgroundLayer.tracingImage) {
      onUpdateGlyph(
        glyph.id,
        {
          backgroundLayer: {
            ...glyph.backgroundLayer,
            pathData: [],
          },
        },
        true,
      );
    } else {
      onUpdateGlyph(glyph.id, { backgroundLayer: undefined }, true);
    }
  };

  const handleToggleBackgroundVisible = () => {
    if (!glyph?.backgroundLayer) return;
    recordHistoryPoint();
    onUpdateGlyph(
      glyph.id,
      {
        backgroundLayer: {
          ...glyph.backgroundLayer,
          visible: !glyph.backgroundLayer.visible,
        },
      },
      true,
    );
  };

  const handleSetBackgroundOpacity = (opacity: number) => {
    if (!glyph?.backgroundLayer) return;
    const clamped = Math.max(0.05, Math.min(1, Number(opacity.toFixed(2))));
    onUpdateGlyph(
      glyph.id,
      {
        backgroundLayer: {
          ...glyph.backgroundLayer,
          opacity: clamped,
        },
      },
      false,
    );
  };

  const handleUploadTracingImage = async (file: File) => {
    if (!glyph) return;
    const config = await loadTracingImageFromFile(
      file,
      fontMetrics,
      glyph.metrics.advanceWidth,
    );
    recordHistoryPoint();
    onUpdateGlyph(
      glyph.id,
      {
        backgroundLayer: {
          pathData: glyph.backgroundLayer?.pathData ?? [],
          visible: glyph.backgroundLayer?.visible ?? true,
          opacity: glyph.backgroundLayer?.opacity ?? 0.32,
          tracingImage: config,
        },
      },
      true,
    );
  };

  const handleUpdateTracingImage = (
    patch: Partial<TracingImageConfig>,
    immediate = false,
  ) => {
    if (!glyph?.backgroundLayer?.tracingImage) return;
    if (immediate) {
      recordHistoryPoint();
    }
    const nextImg = patchTracingImageConfig(glyph.backgroundLayer.tracingImage, patch);
    onUpdateGlyph(
      glyph.id,
      {
        backgroundLayer: {
          ...glyph.backgroundLayer,
          tracingImage: nextImg,
        },
      },
      immediate,
    );
  };

  const handleResetTracingImagePlacement = () => {
    const existing = glyph?.backgroundLayer?.tracingImage;
    if (!glyph || !existing) return;
    recordHistoryPoint();
    const fitted = createDefaultTracingImageConfig({
      dataUrl: existing.dataUrl,
      filename: existing.filename,
      naturalWidth: existing.naturalWidth,
      naturalHeight: existing.naturalHeight,
      fontMetrics,
      advanceWidth: glyph.metrics.advanceWidth,
    });
    onUpdateGlyph(
      glyph.id,
      {
        backgroundLayer: {
          ...glyph.backgroundLayer!,
          tracingImage: {
            ...fitted,
            opacity: existing.opacity,
            visible: existing.visible,
            invert: existing.invert,
            contrast: existing.contrast,
            locked: existing.locked,
          },
        },
      },
      true,
    );
  };

  const handleClearTracingImage = () => {
    if (!glyph?.backgroundLayer?.tracingImage) return;
    recordHistoryPoint();
    if (glyph.backgroundLayer.pathData.length > 0) {
      onUpdateGlyph(
        glyph.id,
        {
          backgroundLayer: {
            pathData: glyph.backgroundLayer.pathData,
            visible: glyph.backgroundLayer.visible,
            opacity: glyph.backgroundLayer.opacity,
          },
        },
        true,
      );
    } else {
      onUpdateGlyph(glyph.id, { backgroundLayer: undefined }, true);
    }
  };

  return {
    selectedNodeIds,
    setSelectedNodeIds,
    selectedHandle,
    setSelectedHandle,
    outlineDetails,
    editableGraph,
    outlineTopologyStats,
    lastUnionSummary,
    commitEditedGraph,
    handleToggleNodeTool,
    handleGeometryTransform,
    handleDuplicateSelection,
    handleAddExtrema,
    handleRoundCoordinates,
    handleRetractHandles,
    handleRetractSingleHandle,
    handleUnionContours,
    handleBooleanOp,
    simplifyActive: simplifySession.active,
    simplifyTolerance: simplifySession.tolerance,
    simplifyPreview,
    handleToggleSimplify,
    handleSetSimplifyTolerance,
    handleApplySimplify,
    handleCancelSimplify,
    expandStrokeActive,
    expandStrokePreview,
    handleToggleExpandStroke,
    handleApplyExpandStroke,
    handleCancelExpandStroke,
    curvatureCombSegments,
    curveDiagnostics,
    handleToggleSegmentCurve,
    handleToggleNodeType,
    handleConvertNodesType,
    handleDeleteNodesAction,
    handleInsertNodeAtSegment,
    handleBalanceSegmentHandles,
    handleBalanceHandlesAction,
    handleAlignSelectedNodesAction,
    handleDistributeSelectedNodesAction,
    handleUpdateSelectedNodeCoord,
    handleSelectContourNodes,
    handleUpdateContourMeta,
    handleSoloContour,
    handleBatchContourLayers,
    handleReorderContour,
    handleMoveContourToIndex,
    handleGroupContours,
    handleUngroupContours,
    handleRenameContourGroup,
    handleReverseSingleContour,
    handleDuplicateSingleContour,
    handleDeleteSingleContour,
    handleCopyForegroundToBackground,
    handleSwapForegroundAndBackground,
    handleClearBackgroundLayer,
    handleToggleBackgroundVisible,
    handleSetBackgroundOpacity,
    handleUploadTracingImage,
    handleUpdateTracingImage,
    handleResetTracingImagePlacement,
    handleClearTracingImage,
    findClosestSegmentHit,
  };
}
