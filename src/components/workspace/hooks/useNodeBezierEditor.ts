import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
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
  harmonizeSmoothNodeHandles,
  insertNodeOnSegment,
  moveSelectedNodes,
  retractSingleHandle,
  type EditableGlyphGraph,
  type EditableNode,
  type NodeType,
} from '../../../domain/nodeToolEngine';
import {
  addExtremaToGraph,
  duplicateContoursInGraph,
  retractHandlesOnNodes,
  roundGraphCoordinates,
  toggleSegmentCurveType,
  transformGraphGeometry,
  type CalligraphicNibSettings,
} from '../../../domain/proVectorTools';
import type { FontMetrics, GlyphDefinition } from '../../../domain/types';
import {
  extractTransformedOutlineDetails,
  type WorkspaceSnapshot,
} from '../../../domain/workspaceEngine';
import type { ActiveTool, InspectorTab } from '../workspaceTypes';
import { useContourLayersAndBackground } from './useContourLayersAndBackground';
import { useOutlineCurveTools } from './useOutlineCurveTools';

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
  tr?: (en: string, ar: string) => string;
  onNotify?: (tone: 'neutral' | 'success' | 'warning' | 'error', message: string) => void;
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
  tr = (en) => en,
  onNotify,
}: UseNodeBezierEditorParams) {
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectedHandle, setSelectedHandle] = useState<{
    nodeId: string;
    which: 'in' | 'out';
  } | null>(null);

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
    glyph,
    inspectorTab,
    isNodeEditMode,
    showCurvatureComb,
    showNodes,
  ]);

  const commitEditedGraph = (nextGraph: EditableGlyphGraph, immediate = true) => {
    if (!glyph) return;
    recordHistoryPoint();
    onUpdateGlyph(glyph.id, buildDrawnGlyphPatch(nextGraph, glyph), immediate);
  };

  const curveTools = useOutlineCurveTools({
    glyph, editableGraph, selectedNodeIds, showCurvatureComb, calligraphySettings,
    commitEditedGraph, recordHistoryPoint, onUpdateGlyph,
    setSelectedNodeIds, setSelectedHandle, setShowNodes, tr, onNotify,
  });

  const resolvedEditableGraph = useMemo<EditableGlyphGraph | null>(() => {
    if (editableGraph) return editableGraph;
    if ((curveTools.simplifyActive || curveTools.expandStrokeActive) && glyph?.asset) {
      return buildEditableGraphFromGlyph(glyph);
    }
    return null;
  }, [curveTools.expandStrokeActive, curveTools.simplifyActive, editableGraph, glyph]);

  const layerAndBg = useContourLayersAndBackground({
    fontMetrics,
    glyph,
    editableGraph: resolvedEditableGraph,
    commitEditedGraph,
    setSelectedNodeIds,
    setSelectedHandle,
    setShowNodes,
    setActiveTool,
    recordHistoryPoint,
    onUpdateGlyph,
  });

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
    const baseGraph = resolvedEditableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = transformGraphGeometry(baseGraph, {
      ...options,
      targetNodeIds: selectedNodeIds,
    });
    commitEditedGraph(nextGraph, true);
  };

  const handleDuplicateSelection = () => {
    if (!glyph?.asset) return;
    const baseGraph = resolvedEditableGraph ?? buildEditableGraphFromGlyph(glyph);
    const dup = duplicateContoursInGraph(baseGraph, selectedNodeIds, { x: 40, y: 0 });
    commitEditedGraph(dup.graph, true);
    setSelectedNodeIds(dup.duplicatedNodeIds);
    setShowNodes(true);
  };

  const handleAddExtrema = () => {
    if (!glyph?.asset) return;
    const baseGraph = resolvedEditableGraph ?? buildEditableGraphFromGlyph(glyph);
    const { graph: nextGraph, addedCount, addedNodeIds } = addExtremaToGraph(
      baseGraph,
      selectedNodeIds,
    );
    if (addedCount > 0) {
      commitEditedGraph(nextGraph, true);
      setSelectedNodeIds(addedNodeIds);
      setSelectedHandle(null);
      setShowNodes(true);
      onNotify?.(
        'success',
        tr(
          `Added ${addedCount} extremum ${addedCount === 1 ? 'node' : 'nodes'}`,
          `تمت إضافة ${addedCount} ${addedCount === 1 ? 'نقطة تطرف' : 'نقاط تطرف'}`,
        ),
      );
    } else {
      onNotify?.(
        'neutral',
        tr(
          'All curves already have extremum nodes',
          'جميع المنحنيات تحتوي بالفعل على نقاط التطرف',
        ),
      );
    }
  };

  const handleRoundCoordinates = () => {
    if (!glyph?.asset) return;
    const baseGraph = resolvedEditableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = roundGraphCoordinates(baseGraph);
    commitEditedGraph(nextGraph, true);
  };

  const handleRetractHandles = () => {
    if (!glyph?.asset || selectedNodeIds.length === 0) return;
    const baseGraph = resolvedEditableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = retractHandlesOnNodes(baseGraph, selectedNodeIds);
    commitEditedGraph(nextGraph, true);
  };

  const handleRetractSingleHandle = (nodeId: string, which: 'in' | 'out') => {
    if (!glyph?.asset) return;
    const baseGraph = resolvedEditableGraph ?? buildEditableGraphFromGlyph(glyph);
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
    const g = resolvedEditableGraph ?? buildEditableGraphFromGlyph(glyph);
    return {
      contourCount: g.contours.length,
      nodeCount: g.contours.reduce((acc, c) => acc + c.nodes.length, 0),
    };
  }, [glyph, resolvedEditableGraph]);

  const handleToggleSegmentCurve = (contourId: string, segmentIndex: number) => {
    if (!glyph?.asset) return;
    const baseGraph = resolvedEditableGraph ?? buildEditableGraphFromGlyph(glyph);
    const nextGraph = toggleSegmentCurveType(baseGraph, contourId, segmentIndex);
    commitEditedGraph(nextGraph, true);
  };

  const handleConvertNodesType = (targetType?: NodeType, overrideNodeIds?: string[]) => {
    if (!glyph?.asset || !resolvedEditableGraph) return;
    const ids = overrideNodeIds ?? selectedNodeIds;
    if (ids.length === 0) return;
    const nextGraph = convertSelectedNodesType(resolvedEditableGraph, new Set(ids), targetType);
    commitEditedGraph(nextGraph, true);
  };

  const handleToggleNodeType = (nodeId: string) => {
    if (!glyph?.asset || !resolvedEditableGraph) return;
    const nextGraph = convertSelectedNodesType(resolvedEditableGraph, new Set([nodeId]));
    commitEditedGraph(nextGraph, true);
    setSelectedNodeIds([nodeId]);
  };

  const handleDeleteNodesAction = (
    overrideNodeIds?: string[],
    options?: { smart?: boolean },
  ) => {
    if (!glyph?.asset || !resolvedEditableGraph) return;
    const ids = overrideNodeIds ?? selectedNodeIds;
    if (ids.length === 0) return;
    const useSmart = options?.smart ?? true;
    const { graph: nextGraph, deletedCount } = useSmart
      ? deleteSelectedNodesSmart(resolvedEditableGraph, new Set(ids))
      : deleteSelectedNodes(resolvedEditableGraph, new Set(ids));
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
    if (!glyph?.asset || !resolvedEditableGraph) return;
    const { graph: nextGraph, insertedNodeId } = insertNodeOnSegment(
      resolvedEditableGraph,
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
    if (!glyph?.asset || !resolvedEditableGraph) return;
    const nextGraph = balanceSegmentHandles(resolvedEditableGraph, contourId, segmentIndex);
    if (nextGraph !== resolvedEditableGraph) {
      commitEditedGraph(nextGraph, true);
    }
  };

  const handleBalanceHandlesAction = (overrideNodeIds?: string[]) => {
    if (!glyph?.asset) return;
    const baseGraph = resolvedEditableGraph ?? buildEditableGraphFromGlyph(glyph);
    const ids = new Set(overrideNodeIds ?? selectedNodeIds);
    const balanced = balanceSelectedNodesHandles(baseGraph, ids);
    const nextGraph = harmonizeSmoothNodeHandles(balanced, ids);
    if (nextGraph !== baseGraph) {
      commitEditedGraph(nextGraph, true);
      onNotify?.(
        'success',
        tr('Curve handles balanced and harmonized', 'تمت موازنة وتناغم أذرع المنحنيات'),
      );
    } else {
      onNotify?.(
        'neutral',
        tr('Curve handles are already balanced', 'أذرع المنحنيات متوازنة بالفعل'),
      );
    }
  };

  const handleAlignSelectedNodesAction = (axis: 'x' | 'y') => {
    if (!glyph?.asset || !resolvedEditableGraph || selectedNodeIds.length < 2) return;
    const nextGraph = alignSelectedNodes(resolvedEditableGraph, new Set(selectedNodeIds), axis);
    commitEditedGraph(nextGraph, true);
  };

  const handleDistributeSelectedNodesAction = () => {
    if (!glyph?.asset || !resolvedEditableGraph || selectedNodeIds.length < 3) return;
    const nextGraph = distributeSelectedNodes(
      resolvedEditableGraph,
      new Set(selectedNodeIds),
      'auto',
    );
    if (nextGraph !== resolvedEditableGraph) {
      commitEditedGraph(nextGraph, true);
    }
  };

  const handleUpdateSelectedNodeCoord = (axis: 'x' | 'y', raw: string) => {
    if (!glyph?.asset || !resolvedEditableGraph || selectedNodeIds.length !== 1) return;
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    const targetId = selectedNodeIds[0];
    let currentNode: EditableNode | null = null;
    for (const c of resolvedEditableGraph.contours) {
      const found = c.nodes.find((n) => n.id === targetId);
      if (found) {
        currentNode = found;
        break;
      }
    }
    if (!currentNode) return;
    const dx = axis === 'x' ? val - currentNode.x : 0;
    const dy = axis === 'y' ? val - currentNode.y : 0;
    const nextGraph = moveSelectedNodes(resolvedEditableGraph, new Set([targetId]), dx, dy);
    commitEditedGraph(nextGraph, true);
  };

  return {
    selectedNodeIds,
    setSelectedNodeIds,
    selectedHandle,
    setSelectedHandle,
    outlineDetails,
    editableGraph: resolvedEditableGraph,
    outlineTopologyStats,
    commitEditedGraph,
    handleToggleNodeTool,
    handleGeometryTransform,
    handleDuplicateSelection,
    handleAddExtrema,
    handleRoundCoordinates,
    handleRetractHandles,
    handleRetractSingleHandle,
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
    ...curveTools,
    ...layerAndBg,
    findClosestSegmentHit,
  };
}
