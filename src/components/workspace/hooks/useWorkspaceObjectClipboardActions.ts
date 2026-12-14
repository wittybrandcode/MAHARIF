import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import {
  buildEditableGraphFromGlyph,
  type EditableGlyphGraph,
} from '../../../domain/nodeToolEngine';
import type { GlyphDefinition, LiveSpineStroke } from '../../../domain/types';
import {
  alignCanvasObjects,
  deleteCanvasObjects,
  extractCanvasSelectableObjects,
  extractClipboardPayload,
  flipCanvasObjects,
  makeContourObjectId,
  makeSpineObjectId,
  pasteClipboardPayload,
  pasteClipboardPayloadAtPoint,
  translateCanvasObjects,
  type CanvasClipboardPayload,
  type CanvasSelectableObject,
} from '../../../domain/vector/canvasObjectSelection';
import { getGlyphLiveSpinesInFontSpace } from '../../../domain/vector/liveSpineSync';
import type { ActiveTool } from '../workspaceTypes';

let sharedCanvasClipboard: CanvasClipboardPayload | null = null;

interface UseWorkspaceObjectClipboardActionsParams {
  rawGlyph: GlyphDefinition | null;
  activeTool: ActiveTool;
  fontLiveSpines: LiveSpineStroke[];
  editableGraph: EditableGlyphGraph | null;
  selectedNodeIds: string[];
  selectedSpineId: string | null;
  selectedObjectIds: string[];
  setSelectedObjectIds: Dispatch<SetStateAction<string[]>>;
  setSelectedSpineId: Dispatch<SetStateAction<string | null>>;
  setSelectedWidthStopId: Dispatch<SetStateAction<string | null>>;
  setSelectedNodeIds: Dispatch<SetStateAction<string[]>>;
  setSelectedHandle: Dispatch<SetStateAction<{ nodeId: string; which: 'in' | 'out' } | null>>;
  setActiveTool: Dispatch<SetStateAction<ActiveTool>>;
  setShowNodes: Dispatch<SetStateAction<boolean>>;
  setStopPopover: Dispatch<
    SetStateAction<{ spineId: string; stopId: string; screenX: number; screenY: number } | null>
  >;
  handleSelectContourNodes: (contourId: string, additive: boolean) => void;
  recordHistoryPoint: () => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>, immediate?: boolean) => void;
}

export function useWorkspaceObjectClipboardActions({
  rawGlyph,
  activeTool,
  fontLiveSpines,
  editableGraph,
  selectedNodeIds,
  selectedSpineId,
  selectedObjectIds,
  setSelectedObjectIds,
  setSelectedSpineId,
  setSelectedWidthStopId,
  setSelectedNodeIds,
  setSelectedHandle,
  setActiveTool,
  setShowNodes,
  setStopPopover,
  handleSelectContourNodes,
  recordHistoryPoint,
  onUpdateGlyph,
}: UseWorkspaceObjectClipboardActionsParams) {
  const [clipboardVersion, setClipboardVersion] = useState(0);

  const canvasObjects = useMemo<CanvasSelectableObject[]>(
    () => extractCanvasSelectableObjects(editableGraph, fontLiveSpines),
    [editableGraph, fontLiveSpines],
  );

  const validSelectedObjectIds = useMemo(() => {
    if (selectedObjectIds.length === 0) return [];
    const idSet = new Set(canvasObjects.map((o) => o.id));
    return selectedObjectIds.filter((id) => idSet.has(id));
  }, [canvasObjects, selectedObjectIds]);

  const getActiveObjectIdsOrAll = useCallback((): string[] => {
    if (validSelectedObjectIds.length > 0) return validSelectedObjectIds;
    if (selectedSpineId) {
      const spObjId = makeSpineObjectId(selectedSpineId);
      if (canvasObjects.some((o) => o.id === spObjId && o.visible && !o.locked)) {
        return [spObjId];
      }
    }
    return canvasObjects.filter((o) => o.visible && !o.locked).map((o) => o.id);
  }, [canvasObjects, selectedSpineId, validSelectedObjectIds]);

  const handleSelectAllObjects = useCallback(() => {
    const allIds = canvasObjects.filter((o) => o.visible && !o.locked).map((o) => o.id);
    setSelectedObjectIds(allIds);
    const firstSpine = allIds.find((id) => id.startsWith('spine:'));
    if (firstSpine) {
      setSelectedSpineId(firstSpine.slice('spine:'.length));
    }
  }, [canvasObjects, setSelectedObjectIds, setSelectedSpineId]);

  const handleDeleteSelectedObjects = useCallback(
    (overrideObjectIds?: string[]) => {
      if (!rawGlyph) return;
      const targetIds =
        overrideObjectIds && overrideObjectIds.length > 0
          ? overrideObjectIds
          : validSelectedObjectIds;
      if (targetIds.length === 0) return;
      const baseGraph = editableGraph ?? (rawGlyph.asset ? buildEditableGraphFromGlyph(rawGlyph) : null);
      if (!baseGraph) return;
      const res = deleteCanvasObjects({
        rawGlyph,
        baseGraph,
        baseSpines: getGlyphLiveSpinesInFontSpace(rawGlyph),
        selectedObjectIds: new Set(targetIds),
      });
      if (!res.changed) return;
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, res.patch, true);
      setSelectedObjectIds([]);
      setSelectedNodeIds([]);
      setSelectedHandle(null);
      setStopPopover(null);
      const remainingSpines = res.patch.asset?.liveSpines ?? [];
      setSelectedSpineId(remainingSpines[0]?.id ?? null);
      setSelectedWidthStopId(remainingSpines[0]?.widthStops?.[0]?.id ?? null);
    },
    [
      editableGraph,
      onUpdateGlyph,
      rawGlyph,
      recordHistoryPoint,
      setSelectedHandle,
      setSelectedNodeIds,
      setSelectedObjectIds,
      setSelectedSpineId,
      setSelectedWidthStopId,
      setStopPopover,
      validSelectedObjectIds,
    ],
  );

  const handleDuplicateSelectedObjects = useCallback(
    (overrideObjectIds?: string[]) => {
      if (!rawGlyph) return;
      const targetIds =
        overrideObjectIds && overrideObjectIds.length > 0
          ? overrideObjectIds
          : getActiveObjectIdsOrAll();
      if (targetIds.length === 0) return;
      const baseGraph = editableGraph ?? (rawGlyph.asset ? buildEditableGraphFromGlyph(rawGlyph) : null);
      if (!baseGraph) return;
      const res = translateCanvasObjects({
        rawGlyph,
        baseGraph,
        baseSpines: getGlyphLiveSpinesInFontSpace(rawGlyph),
        selectedObjectIds: new Set(targetIds),
        dx: 40,
        dy: 0,
        duplicate: true,
      });
      if (!res.changed) return;
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, res.patch, true);
      setSelectedObjectIds(res.resultObjectIds);
      const firstSpine = res.resultObjectIds.find((id) => id.startsWith('spine:'));
      if (firstSpine) {
        setSelectedSpineId(firstSpine.slice('spine:'.length));
      }
    },
    [
      editableGraph,
      getActiveObjectIdsOrAll,
      onUpdateGlyph,
      rawGlyph,
      recordHistoryPoint,
      setSelectedObjectIds,
      setSelectedSpineId,
    ],
  );

  const resolveCopyTargetIds = useCallback(
    (baseGraph: EditableGlyphGraph, overrideObjectIds?: string[]): string[] => {
      if (overrideObjectIds && overrideObjectIds.length > 0) return overrideObjectIds;
      if (validSelectedObjectIds.length > 0) return validSelectedObjectIds;
      if (selectedNodeIds.length > 0) {
        const nodeSet = new Set(selectedNodeIds);
        const matched = baseGraph.contours
          .filter((c) => c.nodes.some((n) => nodeSet.has(n.id)))
          .map((c) =>
            c.layerMeta?.sourceSpineId
              ? makeSpineObjectId(c.layerMeta.sourceSpineId)
              : makeContourObjectId(c.id),
          );
        const unique = Array.from(new Set(matched));
        if (unique.length > 0) return unique;
      }
      return getActiveObjectIdsOrAll();
    },
    [getActiveObjectIdsOrAll, selectedNodeIds, validSelectedObjectIds],
  );

  const handleCopySelectedObjects = useCallback(
    (overrideObjectIds?: string[]) => {
      if (!rawGlyph) return;
      const baseGraph = editableGraph ?? (rawGlyph.asset ? buildEditableGraphFromGlyph(rawGlyph) : null);
      if (!baseGraph) return;
      const targetIds = resolveCopyTargetIds(baseGraph, overrideObjectIds);
      if (targetIds.length === 0) return;
      const payload = extractClipboardPayload(
        rawGlyph.id,
        baseGraph,
        getGlyphLiveSpinesInFontSpace(rawGlyph),
        new Set(targetIds),
      );
      if (payload) {
        sharedCanvasClipboard = payload;
        setClipboardVersion((v) => v + 1);
      }
    },
    [editableGraph, rawGlyph, resolveCopyTargetIds],
  );

  const handleCutSelectedObjects = useCallback(
    (overrideObjectIds?: string[]) => {
      if (!rawGlyph) return;
      const baseGraph = editableGraph ?? (rawGlyph.asset ? buildEditableGraphFromGlyph(rawGlyph) : null);
      if (!baseGraph) return;
      const targetIds = resolveCopyTargetIds(baseGraph, overrideObjectIds);
      if (targetIds.length === 0) return;
      const baseSpines = getGlyphLiveSpinesInFontSpace(rawGlyph);
      const targetSet = new Set(targetIds);
      const payload = extractClipboardPayload(rawGlyph.id, baseGraph, baseSpines, targetSet);
      if (!payload) return;
      const res = deleteCanvasObjects({
        rawGlyph,
        baseGraph,
        baseSpines,
        selectedObjectIds: targetSet,
      });
      sharedCanvasClipboard = payload;
      setClipboardVersion((v) => v + 1);
      if (!res.changed) return;
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, res.patch, true);
      setSelectedObjectIds([]);
      setSelectedNodeIds([]);
      setSelectedHandle(null);
      setStopPopover(null);
      const remainingSpines = res.patch.asset?.liveSpines ?? [];
      setSelectedSpineId(remainingSpines[0]?.id ?? null);
      setSelectedWidthStopId(remainingSpines[0]?.widthStops?.[0]?.id ?? null);
    },
    [
      editableGraph,
      onUpdateGlyph,
      rawGlyph,
      recordHistoryPoint,
      resolveCopyTargetIds,
      setSelectedHandle,
      setSelectedNodeIds,
      setSelectedObjectIds,
      setSelectedSpineId,
      setSelectedWidthStopId,
      setStopPopover,
    ],
  );

  const handlePasteClipboardObjects = useCallback(
    (mode?: 'offset' | 'in_place' | { x: number; y: number }) => {
      if (!rawGlyph || !sharedCanvasClipboard) return;
      const sameGlyph = sharedCanvasClipboard.sourceGlyphId === rawGlyph.id;
      const res =
        mode && typeof mode === 'object'
          ? pasteClipboardPayloadAtPoint({
              targetGlyph: rawGlyph,
              payload: sharedCanvasClipboard,
              targetCenter: mode,
            })
          : pasteClipboardPayload({
              targetGlyph: rawGlyph,
              payload: sharedCanvasClipboard,
              dx: mode === 'in_place' ? 0 : sameGlyph ? 36 : 0,
              dy: 0,
            });
      if (!res.changed) return;
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, res.patch, true);
      setActiveTool('select');
      setSelectedObjectIds(res.resultObjectIds);
      const firstSpine = res.resultObjectIds.find((id) => id.startsWith('spine:'));
      if (firstSpine) {
        setSelectedSpineId(firstSpine.slice('spine:'.length));
      }
    },
    [onUpdateGlyph, rawGlyph, recordHistoryPoint, setActiveTool, setSelectedObjectIds, setSelectedSpineId],
  );

  const handleFlipSelectedObjects = useCallback(
    (axis: 'horizontal' | 'vertical', overrideObjectIds?: string[]) => {
      if (!rawGlyph) return;
      const targetIds =
        overrideObjectIds && overrideObjectIds.length > 0
          ? overrideObjectIds
          : validSelectedObjectIds.length > 0
            ? validSelectedObjectIds
            : getActiveObjectIdsOrAll();
      if (targetIds.length === 0) return;
      const baseGraph = editableGraph ?? (rawGlyph.asset ? buildEditableGraphFromGlyph(rawGlyph) : null);
      if (!baseGraph) return;
      const res = flipCanvasObjects({
        rawGlyph,
        baseGraph,
        baseSpines: getGlyphLiveSpinesInFontSpace(rawGlyph),
        selectedObjectIds: new Set(targetIds),
        axis,
      });
      if (!res.changed) return;
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, res.patch, true);
      setSelectedObjectIds(res.resultObjectIds);
    },
    [
      editableGraph,
      getActiveObjectIdsOrAll,
      onUpdateGlyph,
      rawGlyph,
      recordHistoryPoint,
      setSelectedObjectIds,
      validSelectedObjectIds,
    ],
  );

  const handleAlignSelectedObjects = useCallback(
    (alignment: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom') => {
      if (!rawGlyph || validSelectedObjectIds.length < 2) return;
      const baseGraph = editableGraph ?? (rawGlyph.asset ? buildEditableGraphFromGlyph(rawGlyph) : null);
      if (!baseGraph) return;
      const res = alignCanvasObjects({
        rawGlyph,
        baseGraph,
        baseSpines: getGlyphLiveSpinesInFontSpace(rawGlyph),
        selectedObjectIds: new Set(validSelectedObjectIds),
        alignment,
      });
      if (!res.changed) return;
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, res.patch, true);
      setSelectedObjectIds(res.resultObjectIds);
    },
    [editableGraph, onUpdateGlyph, rawGlyph, recordHistoryPoint, setSelectedObjectIds, validSelectedObjectIds],
  );

  const handleNudgeSelectedObjects = useCallback(
    (dx: number, dy: number) => {
      if (!rawGlyph || validSelectedObjectIds.length === 0) return;
      const baseGraph = editableGraph ?? (rawGlyph.asset ? buildEditableGraphFromGlyph(rawGlyph) : null);
      if (!baseGraph) return;
      const res = translateCanvasObjects({
        rawGlyph,
        baseGraph,
        baseSpines: getGlyphLiveSpinesInFontSpace(rawGlyph),
        selectedObjectIds: new Set(validSelectedObjectIds),
        dx,
        dy,
        duplicate: false,
      });
      if (!res.changed) return;
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, res.patch, true);
      setSelectedObjectIds(res.resultObjectIds);
    },
    [editableGraph, onUpdateGlyph, rawGlyph, recordHistoryPoint, setSelectedObjectIds, validSelectedObjectIds],
  );

  const handleDoubleClickCanvasObject = useCallback(
    (obj: CanvasSelectableObject) => {
      if (obj.kind === 'spine' && obj.spineId) {
        setSelectedSpineId(obj.spineId);
        setSelectedObjectIds([obj.id]);
        setActiveTool('nodes');
        setSelectedNodeIds([]);
        setSelectedHandle(null);
      } else if (obj.contourIds[0]) {
        const cid = obj.contourIds[0];
        const contour = editableGraph?.contours.find((c) => c.id === cid);
        setSelectedObjectIds([obj.id]);
        setActiveTool('nodes');
        setShowNodes(true);
        if (contour) {
          setSelectedNodeIds(contour.nodes.map((n) => n.id));
          setSelectedHandle(null);
        }
      }
    },
    [
      editableGraph?.contours,
      setActiveTool,
      setSelectedHandle,
      setSelectedNodeIds,
      setSelectedObjectIds,
      setSelectedSpineId,
      setShowNodes,
    ],
  );

  const handleEditSelectedObjectNodes = useCallback(() => {
    const first = canvasObjects.find((o) => validSelectedObjectIds.includes(o.id));
    if (first) {
      handleDoubleClickCanvasObject(first);
    } else {
      setActiveTool('nodes');
    }
  }, [canvasObjects, handleDoubleClickCanvasObject, setActiveTool, validSelectedObjectIds]);

  const handleSelectContourNodesWithSync = useCallback(
    (contourId: string, additive = false) => {
      const contour = editableGraph?.contours.find((c) => c.id === contourId);
      const sourceSpineId = contour?.layerMeta?.sourceSpineId;
      const objId = sourceSpineId ? makeSpineObjectId(sourceSpineId) : makeContourObjectId(contourId);
      setSelectedObjectIds((prev) =>
        additive ? Array.from(new Set([...prev, objId])) : [objId],
      );
      if (sourceSpineId) {
        setSelectedSpineId(sourceSpineId);
        return;
      }
      if (activeTool === 'nodes') {
        handleSelectContourNodes(contourId, additive);
      }
    },
    [activeTool, editableGraph?.contours, handleSelectContourNodes, setSelectedObjectIds, setSelectedSpineId],
  );

  const handleDuplicateSingleContourLiveSafe = useCallback(
    (contourId: string) => {
      if (!rawGlyph) return;
      const baseGraph = editableGraph ?? (rawGlyph.asset ? buildEditableGraphFromGlyph(rawGlyph) : null);
      if (!baseGraph) return;
      const contour = baseGraph.contours.find((c) => c.id === contourId);
      if (!contour) return;
      const objId = contour.layerMeta?.sourceSpineId
        ? makeSpineObjectId(contour.layerMeta.sourceSpineId)
        : makeContourObjectId(contourId);
      const res = translateCanvasObjects({
        rawGlyph,
        baseGraph,
        baseSpines: getGlyphLiveSpinesInFontSpace(rawGlyph),
        selectedObjectIds: new Set([objId]),
        dx: 40,
        dy: 0,
        duplicate: true,
      });
      if (!res.changed) return;
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, res.patch, true);
      setSelectedObjectIds(res.resultObjectIds);
      const firstSpine = res.resultObjectIds.find((id) => id.startsWith('spine:'));
      if (firstSpine) {
        setSelectedSpineId(firstSpine.slice('spine:'.length));
      }
    },
    [editableGraph, onUpdateGlyph, rawGlyph, recordHistoryPoint, setSelectedObjectIds, setSelectedSpineId],
  );

  const handleDeleteSingleContourLiveSafe = useCallback(
    (contourId: string) => {
      if (!rawGlyph) return;
      const baseGraph = editableGraph ?? (rawGlyph.asset ? buildEditableGraphFromGlyph(rawGlyph) : null);
      if (!baseGraph) return;
      const contour = baseGraph.contours.find((c) => c.id === contourId);
      if (!contour) return;
      const objId = contour.layerMeta?.sourceSpineId
        ? makeSpineObjectId(contour.layerMeta.sourceSpineId)
        : makeContourObjectId(contourId);
      const res = deleteCanvasObjects({
        rawGlyph,
        baseGraph,
        baseSpines: getGlyphLiveSpinesInFontSpace(rawGlyph),
        selectedObjectIds: new Set([objId]),
      });
      if (!res.changed) return;
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, res.patch, true);
      setSelectedObjectIds((prev) => prev.filter((id) => id !== objId));
      setSelectedNodeIds([]);
      setSelectedHandle(null);
      const remainingSpines = res.patch.asset?.liveSpines ?? [];
      setSelectedSpineId(remainingSpines[0]?.id ?? null);
    },
    [
      editableGraph,
      onUpdateGlyph,
      rawGlyph,
      recordHistoryPoint,
      setSelectedHandle,
      setSelectedNodeIds,
      setSelectedObjectIds,
      setSelectedSpineId,
    ],
  );

  const clipboardSummary = useMemo(
    () => ({
      hasClipboard: Boolean(sharedCanvasClipboard),
      clipboardCount:
        (sharedCanvasClipboard?.contours.length ?? 0) +
        (sharedCanvasClipboard?.spines.length ?? 0),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clipboardVersion],
  );

  return {
    canvasObjects,
    validSelectedObjectIds,
    hasClipboard: clipboardSummary.hasClipboard,
    clipboardCount: clipboardSummary.clipboardCount,
    handleSelectAllObjects,
    handleDeleteSelectedObjects,
    handleDuplicateSelectedObjects,
    handleCopySelectedObjects,
    handleCutSelectedObjects,
    handlePasteClipboardObjects,
    handleFlipSelectedObjects,
    handleAlignSelectedObjects,
    handleNudgeSelectedObjects,
    handleDoubleClickCanvasObject,
    handleEditSelectedObjectNodes,
    handleSelectContourNodesWithSync,
    handleDuplicateSingleContourLiveSafe,
    handleDeleteSingleContourLiveSafe,
  };
}
