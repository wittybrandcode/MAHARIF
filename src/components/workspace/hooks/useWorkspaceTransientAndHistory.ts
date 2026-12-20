import { useCallback, useMemo, useRef, useState } from 'react';
import type { FontProject, GlyphDefinition, Guide, LiveSpineStroke } from '../../../domain/types';
import { cloneLiveSpineStroke } from '../../../domain/vector/liveSpineEngine';
import { getGlyphLiveSpinesInFontSpace } from '../../../domain/vector/liveSpineSync';
import {
  createEmptyHistory,
  pushWorkspaceHistory,
  stepRedoHistory,
  stepUndoHistory,
  type WorkspaceHistoryState,
  type WorkspaceSnapshot,
} from '../../../domain/workspaceEngine';
import type { TransientGlyphOverlay } from '../workspaceTypes';

interface UseWorkspaceTransientAndHistoryParams {
  project: FontProject;
  rawGlyph: GlyphDefinition | null;
  onApplyWorkspaceSnapshot: (snapshot: WorkspaceSnapshot) => void;
  getGlyphHistory?: (glyphId: string) => WorkspaceHistoryState;
  onPushGlyphHistory?: (glyphId: string, snapshot: WorkspaceSnapshot) => void;
  onUndoGlyphHistory?: (glyphId: string, currentSnapshot: WorkspaceSnapshot) => void;
  onRedoGlyphHistory?: (glyphId: string, currentSnapshot: WorkspaceSnapshot) => void;
}

export function useWorkspaceTransientAndHistory({
  project,
  rawGlyph,
  onApplyWorkspaceSnapshot,
  getGlyphHistory,
  onPushGlyphHistory,
  onUndoGlyphHistory,
  onRedoGlyphHistory,
}: UseWorkspaceTransientAndHistoryParams) {
  const [transientGlyphOverlay, setTransientGlyphOverlay] = useState<TransientGlyphOverlay | null>(
    null,
  );
  const transientGlyphOverlayRef = useRef<TransientGlyphOverlay | null>(null);
  const [transientProjectGuides, setTransientProjectGuides] = useState<Guide[] | null>(null);
  const transientProjectGuidesRef = useRef<Guide[] | null>(null);
  const [localHistory, setLocalHistory] = useState<WorkspaceHistoryState>(() =>
    createEmptyHistory(),
  );

  const clearTransientOverlays = useCallback(() => {
    transientGlyphOverlayRef.current = null;
    setTransientGlyphOverlay(null);
    transientProjectGuidesRef.current = null;
    setTransientProjectGuides(null);
  }, []);

  const resetLocalHistoryIfNeeded = useCallback(() => {
    if (!getGlyphHistory) {
      setLocalHistory(createEmptyHistory());
    }
  }, [getGlyphHistory]);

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

  const fontLiveSpines = useMemo<LiveSpineStroke[]>(() => {
    if (!glyph) return [];
    if (
      transientGlyphOverlay &&
      transientGlyphOverlay.glyphId === glyph.id &&
      transientGlyphOverlay.fontLiveSpines
    ) {
      return transientGlyphOverlay.fontLiveSpines;
    }
    return getGlyphLiveSpinesInFontSpace(glyph);
  }, [glyph, transientGlyphOverlay]);

  const fastPreviewSpineId =
    transientGlyphOverlay && rawGlyph && transientGlyphOverlay.glyphId === rawGlyph.id
      ? (transientGlyphOverlay.fastPreviewSpineId ?? null)
      : null;
  const fastPreviewPath =
    transientGlyphOverlay && rawGlyph && transientGlyphOverlay.glyphId === rawGlyph.id
      ? (transientGlyphOverlay.fastPreviewPath ?? null)
      : null;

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
      liveSpines: glyph.asset?.liveSpines
        ? glyph.asset.liveSpines.map(cloneLiveSpineStroke)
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
    clearTransientOverlays();
    if (onUndoGlyphHistory) {
      onUndoGlyphHistory(glyph.id, currentSnapshot);
      return;
    }
    const res = stepUndoHistory(localHistory, currentSnapshot);
    if (!res.restored) return;
    setLocalHistory(res.nextHistory);
    onApplyWorkspaceSnapshot(res.restored);
  }, [
    clearTransientOverlays,
    currentSnapshot,
    glyph,
    localHistory,
    onApplyWorkspaceSnapshot,
    onUndoGlyphHistory,
  ]);

  const handleRedo = useCallback(() => {
    if (!currentSnapshot || !glyph) return;
    clearTransientOverlays();
    if (onRedoGlyphHistory) {
      onRedoGlyphHistory(glyph.id, currentSnapshot);
      return;
    }
    const res = stepRedoHistory(localHistory, currentSnapshot);
    if (!res.restored) return;
    setLocalHistory(res.nextHistory);
    onApplyWorkspaceSnapshot(res.restored);
  }, [
    clearTransientOverlays,
    currentSnapshot,
    glyph,
    localHistory,
    onApplyWorkspaceSnapshot,
    onRedoGlyphHistory,
  ]);

  return {
    glyph,
    effectiveProjectGuides,
    transientGlyphOverlayRef,
    setTransientGlyphOverlay,
    transientProjectGuidesRef,
    setTransientProjectGuides,
    clearTransientOverlays,
    resetLocalHistoryIfNeeded,
    fontLiveSpines,
    fastPreviewSpineId,
    fastPreviewPath,
    history,
    currentSnapshot,
    recordHistoryPoint,
    handleUndo,
    handleRedo,
  };
}
