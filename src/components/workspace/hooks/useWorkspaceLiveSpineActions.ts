import { useCallback, type Dispatch, type SetStateAction } from 'react';
import type { CalligraphicNibSettings } from '../../../domain/proVectorTools';
import type {
  GlyphDefinition,
  LiveSpineStroke,
  SpineWidthStop,
} from '../../../domain/types';
import {
  applyPresetToLiveSpine,
  cloneLiveSpineStroke,
  createLiveSpineFromDraftPoints,
  deleteNodeFromLiveSpine,
  flipLiveSpineWidthProfile,
  insertNodeOnLiveSpine,
  normalizeWidthStops,
  toggleLiveSpineNodeType,
  updateLiveSpineGeometryFromDraftPoints,
  type SpinePresetId,
} from '../../../domain/vector/liveSpineEngine';
import {
  bakeLiveSpineToOutline,
  convertOpenContourToLiveSpine,
  getGlyphLiveSpinesInFontSpace,
  removeLiveSpineFromGlyph,
  syncGlyphAssetLiveSpines,
  updateLiveSpineInGlyph,
} from '../../../domain/vector/liveSpineSync';
import type { ActiveTool, InspectorTab, PenDraftPoint } from '../workspaceTypes';

interface UseWorkspaceLiveSpineActionsParams {
  rawGlyph: GlyphDefinition | null;
  glyph: GlyphDefinition | null;
  effectiveTool: ActiveTool;
  fontLiveSpines: LiveSpineStroke[];
  selectedSpineId: string | null;
  selectedWidthStopId: string | null;
  selectedSpineNode: { spineId: string; nodeId: string } | null;
  penDrawMode: 'contour' | 'live_spine';
  penSpineBaseWidth: number;
  continuingSpineId: string | null;
  calligraphySettings: CalligraphicNibSettings;
  pixelsPerUnit: number;
  penDraftPoints: PenDraftPoint[];
  setPenDraftPoints: Dispatch<SetStateAction<PenDraftPoint[]>>;
  handleCancelPenDraft: () => void;
  handleCanvasDoubleClick: () => void;
  setSelectedNodeIds: Dispatch<SetStateAction<string[]>>;
  setSelectedHandle: Dispatch<SetStateAction<{ nodeId: string; which: 'in' | 'out' } | null>>;
  setActiveTool: Dispatch<SetStateAction<ActiveTool>>;
  setInspectorTab: Dispatch<SetStateAction<InspectorTab>>;
  setPenDrawMode: Dispatch<SetStateAction<'contour' | 'live_spine'>>;
  setPenSpineBaseWidth: Dispatch<SetStateAction<number>>;
  setContinuingSpineId: Dispatch<SetStateAction<string | null>>;
  setSelectedSpineId: Dispatch<SetStateAction<string | null>>;
  setSelectedWidthStopId: Dispatch<SetStateAction<string | null>>;
  setSelectedSpineNode: Dispatch<SetStateAction<{ spineId: string; nodeId: string } | null>>;
  setStopPopover: Dispatch<
    SetStateAction<{ spineId: string; stopId: string; screenX: number; screenY: number } | null>
  >;
  recordHistoryPoint: () => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>, immediate?: boolean) => void;
}

export function useWorkspaceLiveSpineActions({
  rawGlyph,
  glyph,
  effectiveTool,
  fontLiveSpines,
  selectedSpineId,
  selectedWidthStopId,
  selectedSpineNode,
  penDrawMode,
  penSpineBaseWidth,
  continuingSpineId,
  calligraphySettings,
  pixelsPerUnit,
  penDraftPoints,
  setPenDraftPoints,
  handleCancelPenDraft,
  handleCanvasDoubleClick,
  setSelectedNodeIds,
  setSelectedHandle,
  setActiveTool,
  setInspectorTab,
  setPenDrawMode,
  setPenSpineBaseWidth,
  setContinuingSpineId,
  setSelectedSpineId,
  setSelectedWidthStopId,
  setSelectedSpineNode,
  setStopPopover,
  recordHistoryPoint,
  onUpdateGlyph,
}: UseWorkspaceLiveSpineActionsParams) {
  const handleUpdateLiveSpine = useCallback(
    (updatedFontSpine: LiveSpineStroke) => {
      if (!rawGlyph) return;
      recordHistoryPoint();
      const patch = updateLiveSpineInGlyph(rawGlyph, updatedFontSpine);
      onUpdateGlyph(rawGlyph.id, patch, true);
    },
    [onUpdateGlyph, rawGlyph, recordHistoryPoint],
  );

  const handleStartDrawLiveSpine = useCallback(() => {
    setContinuingSpineId(null);
    setPenDrawMode('live_spine');
    setPenDraftPoints([]);
    setActiveTool('pen');
    setInspectorTab('transform');
  }, [setActiveTool, setContinuingSpineId, setInspectorTab, setPenDraftPoints, setPenDrawMode]);

  const handleContinueLiveSpine = useCallback(
    (spineId: string) => {
      if (!rawGlyph) return;
      const target = getGlyphLiveSpinesInFontSpace(rawGlyph).find((s) => s.id === spineId);
      if (!target || target.closed) return;
      const draftPts: PenDraftPoint[] = target.nodes.map((n) => ({
        x: n.x,
        y: n.y,
        handleIn: n.handleIn ? { ...n.handleIn } : null,
        handleOut: n.handleOut ? { ...n.handleOut } : null,
        nodeType: n.nodeType === 'corner' ? 'corner' : 'smooth',
      }));
      setContinuingSpineId(target.id);
      setPenDrawMode('live_spine');
      setPenSpineBaseWidth(Math.max(4, Math.min(400, Math.round(target.baseWidth))));
      setSelectedSpineId(target.id);
      setSelectedSpineNode(null);
      setPenDraftPoints(draftPts);
      setActiveTool('pen');
      setInspectorTab('transform');
    },
    [
      rawGlyph,
      setActiveTool,
      setContinuingSpineId,
      setInspectorTab,
      setPenDraftPoints,
      setPenDrawMode,
      setPenSpineBaseWidth,
      setSelectedSpineId,
      setSelectedSpineNode,
    ],
  );

  const handleCommitPenAsLiveSpine = useCallback(
    (closed = false, overridePoints?: PenDraftPoint[]) => {
      const pts = overridePoints ?? penDraftPoints;
      if (!rawGlyph || pts.length < (closed ? 3 : 2)) return;
      const existing = getGlyphLiveSpinesInFontSpace(rawGlyph);
      const continuingTarget = continuingSpineId
        ? existing.find((s) => s.id === continuingSpineId) ?? null
        : null;
      if (continuingTarget) {
        const updated = updateLiveSpineGeometryFromDraftPoints(continuingTarget, pts, closed);
        if (!updated) return;
        recordHistoryPoint();
        const patch = updateLiveSpineInGlyph(rawGlyph, updated);
        onUpdateGlyph(rawGlyph.id, patch, true);
        setPenDraftPoints([]);
        setContinuingSpineId(null);
        setSelectedSpineId(updated.id);
        setSelectedWidthStopId(updated.widthStops[0]?.id ?? null);
        setActiveTool('width');
        setInspectorTab('transform');
        return;
      }
      const nextIndex = existing.length + 1;
      const spine = createLiveSpineFromDraftPoints(pts, {
        closed,
        name: `Spine ${nextIndex}`,
        mode: 'perpendicular',
        baseWidth: Math.max(4, Math.min(400, penSpineBaseWidth)),
        baseAngleDeg: calligraphySettings.angleDeg,
        baseContrast: calligraphySettings.contrast,
        startCap: 'round',
        endCap: 'round',
      });
      if (!spine) return;
      recordHistoryPoint();
      const patch = syncGlyphAssetLiveSpines(rawGlyph, [...existing, spine]);
      onUpdateGlyph(rawGlyph.id, patch, true);
      setPenDraftPoints([]);
      setContinuingSpineId(null);
      setSelectedSpineId(spine.id);
      setSelectedWidthStopId(spine.widthStops[0]?.id ?? null);
      setActiveTool('width');
      setInspectorTab('transform');
    },
    [
      calligraphySettings.angleDeg,
      calligraphySettings.contrast,
      continuingSpineId,
      onUpdateGlyph,
      penDraftPoints,
      penSpineBaseWidth,
      rawGlyph,
      recordHistoryPoint,
      setActiveTool,
      setContinuingSpineId,
      setInspectorTab,
      setPenDraftPoints,
      setSelectedSpineId,
      setSelectedWidthStopId,
    ],
  );

  const handleCommitCalligraphyAsLiveSpine = useCallback(
    (overridePoints?: PenDraftPoint[]) => {
      const pts = overridePoints ?? penDraftPoints;
      if (!rawGlyph || pts.length < 2) return;
      const existing = getGlyphLiveSpinesInFontSpace(rawGlyph);
      const nextIndex = existing.length + 1;
      const cap = calligraphySettings.contrast < 0.85 ? 'chisel' : 'round';
      const spine = createLiveSpineFromDraftPoints(pts, {
        closed: false,
        name: `Qalam ${nextIndex}`,
        mode: 'calligraphic',
        baseWidth: calligraphySettings.width,
        baseAngleDeg: calligraphySettings.angleDeg,
        baseContrast: calligraphySettings.contrast,
        startCap: cap,
        endCap: cap,
      });
      if (!spine) return;
      recordHistoryPoint();
      const patch = syncGlyphAssetLiveSpines(rawGlyph, [...existing, spine]);
      onUpdateGlyph(rawGlyph.id, patch, true);
      setPenDraftPoints([]);
      setContinuingSpineId(null);
      setSelectedSpineId(spine.id);
      setSelectedWidthStopId(spine.widthStops[0]?.id ?? null);
      setActiveTool('width');
      setInspectorTab('transform');
    },
    [
      calligraphySettings.angleDeg,
      calligraphySettings.contrast,
      calligraphySettings.width,
      onUpdateGlyph,
      penDraftPoints,
      rawGlyph,
      recordHistoryPoint,
      setActiveTool,
      setContinuingSpineId,
      setInspectorTab,
      setPenDraftPoints,
      setSelectedSpineId,
      setSelectedWidthStopId,
    ],
  );

  const handleCancelPenDraftSafe = useCallback(() => {
    handleCancelPenDraft();
    setContinuingSpineId(null);
  }, [handleCancelPenDraft, setContinuingSpineId]);

  const handleCanvasDoubleClickSafe = useCallback(() => {
    if (!glyph) return;
    if (effectiveTool === 'calligraphy' && penDraftPoints.length >= 2) {
      let pts = penDraftPoints;
      if (pts.length >= 3) {
        const last = pts[pts.length - 1];
        const prev = pts[pts.length - 2];
        if (Math.hypot(last.x - prev.x, last.y - prev.y) < 3) {
          pts = pts.slice(0, -1);
        }
      }
      handleCommitCalligraphyAsLiveSpine(pts);
      return;
    }
    if (
      effectiveTool === 'pen' &&
      penDrawMode === 'live_spine' &&
      penDraftPoints.length >= 2
    ) {
      let pts = penDraftPoints;
      if (pts.length >= 3) {
        const last = pts[pts.length - 1];
        const prev = pts[pts.length - 2];
        if (Math.hypot(last.x - prev.x, last.y - prev.y) < 3) {
          pts = pts.slice(0, -1);
        }
      }
      handleCommitPenAsLiveSpine(false, pts);
      return;
    }
    handleCanvasDoubleClick();
  }, [
    effectiveTool,
    glyph,
    handleCanvasDoubleClick,
    handleCommitCalligraphyAsLiveSpine,
    handleCommitPenAsLiveSpine,
    penDraftPoints,
    penDrawMode,
  ]);

  const handleSelectSpineNode = useCallback(
    (spineId: string, nodeId: string | null) => {
      setSelectedSpineId(spineId);
      setSelectedSpineNode(nodeId ? { spineId, nodeId } : null);
      if (nodeId) {
        setSelectedNodeIds([]);
        setSelectedHandle(null);
      }
    },
    [setSelectedHandle, setSelectedNodeIds, setSelectedSpineId, setSelectedSpineNode],
  );

  const handleInsertSpineNode = useCallback(
    (spineId: string, fontPoint: { x: number; y: number }) => {
      if (!rawGlyph) return;
      const target = getGlyphLiveSpinesInFontSpace(rawGlyph).find((s) => s.id === spineId);
      if (!target || target.locked) return;
      const maxDist = 20 / Math.max(0.05, pixelsPerUnit);
      const inserted = insertNodeOnLiveSpine(target, fontPoint, maxDist);
      if (!inserted) return;
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, updateLiveSpineInGlyph(rawGlyph, inserted.spine), true);
      setSelectedSpineId(spineId);
      setSelectedSpineNode({ spineId, nodeId: inserted.insertedNodeId });
    },
    [onUpdateGlyph, pixelsPerUnit, rawGlyph, recordHistoryPoint, setSelectedSpineId, setSelectedSpineNode],
  );

  const handleToggleSpineNodeType = useCallback(
    (spineId: string, nodeId: string) => {
      if (!rawGlyph) return;
      const target = getGlyphLiveSpinesInFontSpace(rawGlyph).find((s) => s.id === spineId);
      if (!target || target.locked) return;
      const updated = toggleLiveSpineNodeType(target, nodeId);
      if (!updated) return;
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, updateLiveSpineInGlyph(rawGlyph, updated), true);
      setSelectedSpineId(spineId);
      setSelectedSpineNode({ spineId, nodeId });
    },
    [onUpdateGlyph, rawGlyph, recordHistoryPoint, setSelectedSpineId, setSelectedSpineNode],
  );

  const handleDeleteSelectedSpineNode = useCallback(() => {
    if (!rawGlyph || !selectedSpineNode) return;
    const target = getGlyphLiveSpinesInFontSpace(rawGlyph).find(
      (s) => s.id === selectedSpineNode.spineId,
    );
    if (!target || target.locked) return;
    const updated = deleteNodeFromLiveSpine(target, selectedSpineNode.nodeId);
    if (!updated) return;
    recordHistoryPoint();
    onUpdateGlyph(rawGlyph.id, updateLiveSpineInGlyph(rawGlyph, updated), true);
    setSelectedSpineNode(null);
  }, [onUpdateGlyph, rawGlyph, recordHistoryPoint, selectedSpineNode, setSelectedSpineNode]);

  const handleToggleSelectedSpineNodeType = useCallback(() => {
    if (!selectedSpineNode) return;
    handleToggleSpineNodeType(selectedSpineNode.spineId, selectedSpineNode.nodeId);
  }, [handleToggleSpineNodeType, selectedSpineNode]);

  const handleActivateWidthToolForSpine = useCallback(
    (spineId: string) => {
      setSelectedSpineId(spineId);
      setActiveTool('width');
      setInspectorTab('transform');
    },
    [setActiveTool, setInspectorTab, setSelectedSpineId],
  );

  const handleUpdateLiveSpineStop = useCallback(
    (spineId: string, stopId: string, stopPatch: Partial<SpineWidthStop>) => {
      if (!rawGlyph) return;
      const spines = getGlyphLiveSpinesInFontSpace(rawGlyph);
      const target = spines.find((s) => s.id === spineId);
      if (!target) return;
      const nextSpine = cloneLiveSpineStroke(target);
      nextSpine.widthStops = normalizeWidthStops(
        nextSpine.widthStops.map((st) => (st.id === stopId ? { ...st, ...stopPatch } : st)),
      );
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, updateLiveSpineInGlyph(rawGlyph, nextSpine), true);
    },
    [onUpdateGlyph, rawGlyph, recordHistoryPoint],
  );

  const handleDeleteLiveSpineStop = useCallback(
    (spineId: string, stopId: string) => {
      if (!rawGlyph) return;
      const spines = getGlyphLiveSpinesInFontSpace(rawGlyph);
      const target = spines.find((s) => s.id === spineId);
      if (!target || target.widthStops.length <= 1) return;
      const nextSpine = cloneLiveSpineStroke(target);
      nextSpine.widthStops = normalizeWidthStops(
        nextSpine.widthStops.filter((st) => st.id !== stopId),
      );
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, updateLiveSpineInGlyph(rawGlyph, nextSpine), true);
      setSelectedWidthStopId(nextSpine.widthStops[0]?.id ?? null);
      setStopPopover((prev) => (prev?.stopId === stopId ? null : prev));
    },
    [onUpdateGlyph, rawGlyph, recordHistoryPoint, setSelectedWidthStopId, setStopPopover],
  );

  const handleDeleteSelectedWidthStop = useCallback(() => {
    if (!selectedWidthStopId) return;
    const targetSpine =
      fontLiveSpines.find((s) => s.id === selectedSpineId) ?? fontLiveSpines[0];
    if (!targetSpine) return;
    handleDeleteLiveSpineStop(targetSpine.id, selectedWidthStopId);
  }, [fontLiveSpines, handleDeleteLiveSpineStop, selectedSpineId, selectedWidthStopId]);

  const handleApplySpinePreset = useCallback(
    (spineId: string, presetId: SpinePresetId) => {
      if (!rawGlyph) return;
      const spines = getGlyphLiveSpinesInFontSpace(rawGlyph);
      const target = spines.find((s) => s.id === spineId);
      if (!target) return;
      const updated = applyPresetToLiveSpine(target, presetId);
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, updateLiveSpineInGlyph(rawGlyph, updated), true);
      setSelectedWidthStopId(updated.widthStops[0]?.id ?? null);
    },
    [onUpdateGlyph, rawGlyph, recordHistoryPoint, setSelectedWidthStopId],
  );

  const handleFlipSpineProfile = useCallback(
    (spineId: string) => {
      if (!rawGlyph) return;
      const spines = getGlyphLiveSpinesInFontSpace(rawGlyph);
      const target = spines.find((s) => s.id === spineId);
      if (!target) return;
      const flipped = flipLiveSpineWidthProfile(target);
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, updateLiveSpineInGlyph(rawGlyph, flipped), true);
    },
    [onUpdateGlyph, rawGlyph, recordHistoryPoint],
  );

  const handleBakeLiveSpine = useCallback(
    (spineId: string) => {
      if (!rawGlyph) return;
      const baked = bakeLiveSpineToOutline(rawGlyph, spineId);
      if (!baked) return;
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, baked.patch, true);
      setStopPopover(null);
      const remaining = baked.patch.asset?.liveSpines ?? [];
      setSelectedSpineId(remaining[0]?.id ?? null);
      setSelectedWidthStopId(remaining[0]?.widthStops?.[0]?.id ?? null);
    },
    [onUpdateGlyph, rawGlyph, recordHistoryPoint, setSelectedSpineId, setSelectedWidthStopId, setStopPopover],
  );

  const handleDeleteLiveSpine = useCallback(
    (spineId: string) => {
      if (!rawGlyph) return;
      recordHistoryPoint();
      const patch = removeLiveSpineFromGlyph(rawGlyph, spineId);
      onUpdateGlyph(rawGlyph.id, patch, true);
      setStopPopover(null);
      const remaining = patch.asset?.liveSpines ?? [];
      setSelectedSpineId(remaining[0]?.id ?? null);
      setSelectedWidthStopId(remaining[0]?.widthStops?.[0]?.id ?? null);
    },
    [onUpdateGlyph, rawGlyph, recordHistoryPoint, setSelectedSpineId, setSelectedWidthStopId, setStopPopover],
  );

  const handleConvertOpenContourToLiveSpine = useCallback(
    (contourId: string) => {
      if (!rawGlyph) return;
      const res = convertOpenContourToLiveSpine(rawGlyph, contourId, {
        mode: 'perpendicular',
        baseWidth: 72,
        baseAngleDeg: calligraphySettings.angleDeg,
        baseContrast: calligraphySettings.contrast,
      });
      if (!res) return;
      recordHistoryPoint();
      onUpdateGlyph(rawGlyph.id, res.patch, true);
      setSelectedSpineId(res.createdSpine.id);
      setSelectedWidthStopId(res.createdSpine.widthStops[0]?.id ?? null);
      setActiveTool('width');
      setInspectorTab('transform');
    },
    [
      calligraphySettings.angleDeg,
      calligraphySettings.contrast,
      onUpdateGlyph,
      rawGlyph,
      recordHistoryPoint,
      setActiveTool,
      setInspectorTab,
      setSelectedSpineId,
      setSelectedWidthStopId,
    ],
  );

  return {
    handleUpdateLiveSpine,
    handleStartDrawLiveSpine,
    handleContinueLiveSpine,
    handleCommitPenAsLiveSpine,
    handleCommitCalligraphyAsLiveSpine,
    handleCancelPenDraftSafe,
    handleCanvasDoubleClickSafe,
    handleSelectSpineNode,
    handleInsertSpineNode,
    handleToggleSpineNodeType,
    handleDeleteSelectedSpineNode,
    handleToggleSelectedSpineNodeType,
    handleActivateWidthToolForSpine,
    handleUpdateLiveSpineStop,
    handleDeleteLiveSpineStop,
    handleDeleteSelectedWidthStop,
    handleApplySpinePreset,
    handleFlipSpineProfile,
    handleBakeLiveSpine,
    handleDeleteLiveSpine,
    handleConvertOpenContourToLiveSpine,
  };
}
