import type { Dispatch, SetStateAction } from 'react';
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
  buildEditableGraphFromGlyph,
  type EditableGlyphGraph,
} from '../../../domain/nodeToolEngine';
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
import type { WorkspaceSnapshot } from '../../../domain/workspaceEngine';
import type { ActiveTool } from '../workspaceTypes';

interface UseContourLayersAndBackgroundParams {
  fontMetrics: FontMetrics;
  glyph: GlyphDefinition | null;
  editableGraph: EditableGlyphGraph | null;
  commitEditedGraph: (nextGraph: EditableGlyphGraph, immediate?: boolean) => void;
  setSelectedNodeIds: Dispatch<SetStateAction<string[]>>;
  setSelectedHandle: Dispatch<SetStateAction<{ nodeId: string; which: 'in' | 'out' } | null>>;
  setShowNodes: Dispatch<SetStateAction<boolean>>;
  setActiveTool: Dispatch<SetStateAction<ActiveTool>>;
  recordHistoryPoint: (snapshotBefore?: WorkspaceSnapshot | null) => void;
  onUpdateGlyph: (
    glyphId: string,
    patch: Partial<GlyphDefinition>,
    immediate?: boolean,
  ) => void;
}

export function useContourLayersAndBackground({
  fontMetrics,
  glyph,
  editableGraph,
  commitEditedGraph,
  setSelectedNodeIds,
  setSelectedHandle,
  setShowNodes,
  setActiveTool,
  recordHistoryPoint,
  onUpdateGlyph,
}: UseContourLayersAndBackgroundParams) {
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
  };
}
