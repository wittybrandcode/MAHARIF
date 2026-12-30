import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  type SetStateAction,
} from 'react';
import { createRecommendedAnchor, snapAnchorPosition } from '../../../domain/anchorEngine';
import {
  constrainAngleStep,
  findClosestSegmentHit,
  type EditableGlyphGraph,
  type Point2D,
} from '../../../domain/nodeToolEngine';
import type {
  CalligraphicNibSettings,
  PenDraftPoint,
  ShapePrimitiveKind,
} from '../../../domain/proVectorTools';
import { classifyDroppedFiles } from '../../../domain/importDropClassifier';
import type {
  AnchorClass,
  FontProject,
  GlyphDefinition,
  Guide,
  LiveSpineStroke,
} from '../../../domain/types';
import {
  buildLiveSpineFastPreviewPath,
  cloneLiveSpineStroke,
  evaluateSpineProfileAt,
  normalizeWidthStops,
  projectPointOntoSpine,
} from '../../../domain/vector/liveSpineEngine';
import type { CanvasSelectableObject } from '../../../domain/vector/canvasObjectSelection';
import {
  cloneWorkspaceSnapshot,
  collectSnapCandidates,
  screenToFont,
  snapPoint2D,
  type SnapResult,
  type WorkspaceSnapshot,
  type WorkspaceViewport,
} from '../../../domain/workspaceEngine';
import type {
  ActiveTool,
  DragInteraction,
  InspectorTab,
  TransientGlyphOverlay,
} from '../workspaceTypes';
import { commitDragMouseUp, processDragMouseMove } from './dragSessionHandlers';

interface UseWorkspaceDragSessionParams {
  project: FontProject;
  rawGlyph: GlyphDefinition | null;
  glyph: GlyphDefinition | null;
  effectiveProjectGuides: Guide[];
  canvasHostRef: RefObject<HTMLDivElement | null>;
  viewport: WorkspaceViewport;
  setViewport: Dispatch<SetStateAction<WorkspaceViewport>>;
  effectiveTool: ActiveTool;
  altPressed: boolean;
  spacePressed: boolean;
  editableGraph: EditableGlyphGraph | null;
  shapePrimitiveKind: ShapePrimitiveKind;
  penDraftPoints: PenDraftPoint[];
  setPenDraftPoints: Dispatch<SetStateAction<PenDraftPoint[]>>;
  placementAnchorClass: AnchorClass;
  currentSnapshot: WorkspaceSnapshot | null;
  transientGlyphOverlayRef: RefObject<TransientGlyphOverlay | null>;
  setTransientGlyphOverlay: Dispatch<SetStateAction<TransientGlyphOverlay | null>>;
  transientProjectGuidesRef: RefObject<Guide[] | null>;
  setTransientProjectGuides: Dispatch<SetStateAction<Guide[] | null>>;
  recordHistoryPoint: (snapshotBefore?: WorkspaceSnapshot | null) => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>, immediate?: boolean) => void;
  onUpdateUserGuides: (guides: Guide[]) => void;
  onOpenImportModal: (glyphId: string, initialFile?: File | null) => void;
  onOpenBatchImportModal?: (initialFiles?: File[]) => void;
  onOpenFontImport?: (initialFile?: File | null) => void;
  onUploadTracingImage?: (file: File) => Promise<void> | void;
  onClearContextMenu: () => void;
  penDrawMode?: 'contour' | 'live_spine';
  onCommitPenDraft: (closed?: boolean) => void;
  onCommitPenAsLiveSpine?: (closed?: boolean) => void;
  onInsertNodeAtSegment: (contourId: string, segmentIndex: number, t?: number) => void;
  setSelectedGuideId: Dispatch<SetStateAction<string | null>>;
  setMeasurementSegment: Dispatch<
    SetStateAction<{ p1: { x: number; y: number }; p2: { x: number; y: number } } | null>
  >;
  onAddPinnedRuler?: (p1: { x: number; y: number }, p2: { x: number; y: number }) => void;
  setSelectedNodeIds: Dispatch<SetStateAction<string[]>>;
  setSelectedHandle: Dispatch<SetStateAction<{ nodeId: string; which: 'in' | 'out' } | null>>;
  setSelectedAnchorId: Dispatch<SetStateAction<string | null>>;
  setInspectorTab: Dispatch<SetStateAction<InspectorTab>>;
  fontLiveSpines: LiveSpineStroke[];
  calligraphySettings?: CalligraphicNibSettings;
  setSelectedSpineId: Dispatch<SetStateAction<string | null>>;
  setSelectedWidthStopId: Dispatch<SetStateAction<string | null>>;
  canvasObjects?: CanvasSelectableObject[];
  setSelectedObjectIds?: Dispatch<SetStateAction<string[]>>;
}

export function useWorkspaceDragSession(params: UseWorkspaceDragSessionParams) {
  const {
    project,
    rawGlyph,
    glyph,
    effectiveProjectGuides,
    canvasHostRef,
    viewport,
    setViewport,
    effectiveTool,
    altPressed,
    spacePressed,
    editableGraph,
    shapePrimitiveKind,
    penDraftPoints,
    setPenDraftPoints,
    placementAnchorClass,
    currentSnapshot,
    transientGlyphOverlayRef,
    setTransientGlyphOverlay,
    transientProjectGuidesRef,
    setTransientProjectGuides,
    recordHistoryPoint,
    onUpdateGlyph,
    onUpdateUserGuides,
    onOpenImportModal,
    onOpenBatchImportModal,
    onOpenFontImport,
    onUploadTracingImage,
    onClearContextMenu,
    penDrawMode = 'contour',
    onCommitPenDraft,
    onCommitPenAsLiveSpine,
    onInsertNodeAtSegment,
    setSelectedGuideId,
    setMeasurementSegment,
    onAddPinnedRuler,
    setSelectedNodeIds,
    setSelectedHandle,
    setSelectedAnchorId,
    setInspectorTab,
    fontLiveSpines,
    calligraphySettings,
    setSelectedSpineId,
    setSelectedWidthStopId,
    canvasObjects = [],
    setSelectedObjectIds,
  } = params;

  const [pointerFontPos, setPointerFontPosRaw] = useState<{ x: number; y: number } | null>(null);
  const pointerRafIdRef = useRef<number | null>(null);
  const pendingPointerPosRef = useRef<{ x: number; y: number } | null>(null);

  const commitPointerFontPos = useCallback((next: { x: number; y: number } | null) => {
    setPointerFontPosRaw((prev) => {
      if (prev === null && next === null) return prev;
      if (
        prev &&
        next &&
        Math.round(prev.x) === Math.round(next.x) &&
        Math.round(prev.y) === Math.round(next.y)
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  const setPointerFontPos = useCallback(
    (next: { x: number; y: number } | null) => {
      if (pointerRafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(pointerRafIdRef.current);
        pointerRafIdRef.current = null;
      }
      pendingPointerPosRef.current = null;
      commitPointerFontPos(next);
    },
    [commitPointerFontPos],
  );

  useEffect(() => {
    return () => {
      if (pointerRafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(pointerRafIdRef.current);
        pointerRafIdRef.current = null;
      }
    };
  }, []);

  const [activeSnapX, setActiveSnapX] = useState<SnapResult | null>(null);
  const [activeSnapY, setActiveSnapY] = useState<SnapResult | null>(null);
  const [activeAngledSnapGuideId, setActiveAngledSnapGuideId] = useState<string | null>(null);
  const [dragState, setDragState] = useState<DragInteraction | null>(null);
  const [isDraggingSvg, setIsDraggingSvg] = useState(false);

  const glyphRef = useRef(glyph);
  glyphRef.current = glyph;
  const rawGlyphRef = useRef(rawGlyph);
  rawGlyphRef.current = rawGlyph;
  const effectiveProjectGuidesRef = useRef(effectiveProjectGuides);
  effectiveProjectGuidesRef.current = effectiveProjectGuides;
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const altPressedRef = useRef(altPressed);
  altPressedRef.current = altPressed;
  const spacePressedRef = useRef(spacePressed);
  spacePressedRef.current = spacePressed;
  const penAnchorRef = useRef<Point2D | null>(null);
  const penLastFpRef = useRef<Point2D | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;
  const recordHistoryPointRef = useRef(recordHistoryPoint);
  recordHistoryPointRef.current = recordHistoryPoint;
  const onAddPinnedRulerRef = useRef(onAddPinnedRuler);
  onAddPinnedRulerRef.current = onAddPinnedRuler;
  const canvasObjectsRef = useRef(canvasObjects);
  canvasObjectsRef.current = canvasObjects;
  const fontLiveSpinesRef = useRef(fontLiveSpines);
  fontLiveSpinesRef.current = fontLiveSpines;
  const calligraphySettingsRef = useRef(calligraphySettings);
  calligraphySettingsRef.current = calligraphySettings;

  const dragStateRef = useRef<DragInteraction | null>(null);
  dragStateRef.current = dragState;

  const updateDragState: Dispatch<SetStateAction<DragInteraction | null>> = useCallback(
    (updater) => {
      const next =
        typeof updater === 'function' ? updater(dragStateRef.current) : updater;
      dragStateRef.current = next;
      setDragState(next);
    },
    [],
  );

  const clearTransientState = useCallback(() => {
    transientGlyphOverlayRef.current = null;
    setTransientGlyphOverlay(null);
    transientProjectGuidesRef.current = null;
    setTransientProjectGuides(null);
  }, [setTransientGlyphOverlay, setTransientProjectGuides, transientGlyphOverlayRef, transientProjectGuidesRef]);

  const isDragging = dragState !== null;

  useEffect(() => {
    if (!isDragging || !rawGlyphRef.current) return;

    const applyTransientGlyphOverlay = (overlay: TransientGlyphOverlay) => {
      transientGlyphOverlayRef.current = overlay;
      setTransientGlyphOverlay(overlay);
    };

    const applyTransientProjectGuides = (guides: Guide[]) => {
      transientProjectGuidesRef.current = guides;
      setTransientProjectGuides(guides);
    };

    const onMouseMove = (e: MouseEvent) => {
      const curDrag = dragStateRef.current;
      const curRawGlyph = rawGlyphRef.current;
      const curGlyph = glyphRef.current;
      const curViewport = viewportRef.current;
      const curProject = projectRef.current;
      if (!curDrag || !curRawGlyph || !curGlyph) return;

      const rect = canvasHostRef.current?.getBoundingClientRect();
      const sx = rect ? e.clientX - rect.left : 0;
      const sy = rect ? e.clientY - rect.top : 0;
      const inside = Boolean(rect && sx >= 0 && sx <= rect.width && sy >= 0 && sy <= rect.height);
      const fp = screenToFont(curViewport, sx, sy);
      setPointerFontPos(fp);

      processDragMouseMove({
        e,
        dragState: curDrag,
        rawGlyph: curRawGlyph,
        glyph: curGlyph,
        project: curProject,
        viewport: curViewport,
        projectGuides: effectiveProjectGuidesRef.current,
        fp,
        inside,
        bypassSnap: e.altKey || altPressedRef.current,
        spacePressed: spacePressedRef.current,
        penAnchorRef,
        penLastFpRef,
        calligraphySettings: calligraphySettingsRef.current,
        setViewport,
        setActiveSnapX,
        setActiveSnapY,
        setActiveAngledSnapGuideId,
        setDragState: updateDragState,
        setPenDraftPoints,
        applyTransientGlyphOverlay,
        applyTransientProjectGuides,
      });
    };

    const onMouseUp = () => {
      const curDrag = dragStateRef.current;
      if (curDrag) {
        commitDragMouseUp({
          dragState: curDrag,
          overlay: transientGlyphOverlayRef.current,
          pendingProjectGuides: transientProjectGuidesRef.current,
          rawGlyph: rawGlyphRef.current,
          glyph: glyphRef.current,
          project: projectRef.current,
          recordHistoryPoint: recordHistoryPointRef.current,
          onUpdateGlyph,
          onUpdateUserGuides,
          setSelectedGuideId,
          setMeasurementSegment,
          onAddPinnedRuler: onAddPinnedRulerRef.current,
          setSelectedNodeIds,
          setSelectedHandle,
          canvasObjects: canvasObjectsRef.current,
          fontLiveSpines: fontLiveSpinesRef.current,
          calligraphySettings: calligraphySettingsRef.current,
          setSelectedObjectIds,
          setSelectedSpineId,
        });
      }
      clearTransientState();
      penAnchorRef.current = null;
      penLastFpRef.current = null;
      updateDragState(null);
      setActiveSnapX(null);
      setActiveSnapY(null);
      setActiveAngledSnapGuideId(null);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [
    canvasHostRef,
    clearTransientState,
    isDragging,
    onUpdateGlyph,
    onUpdateUserGuides,
    setMeasurementSegment,
    setPenDraftPoints,
    setSelectedGuideId,
    setSelectedHandle,
    setSelectedNodeIds,
    setSelectedObjectIds,
    setSelectedSpineId,
    setTransientGlyphOverlay,
    setTransientProjectGuides,
    setViewport,
    transientGlyphOverlayRef,
    transientProjectGuidesRef,
    updateDragState,
  ]);

  const handleCanvasMouseDown = (e: ReactMouseEvent<SVGSVGElement>) => {
    if (!glyph) return;
    onClearContextMenu();
    if (e.button !== 0 && e.button !== 1) return;
    if (effectiveTool === 'pan' || e.button === 1) {
      e.preventDefault();
      updateDragState({
        kind: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        initialOriginX: viewport.originScreenX,
        initialOriginY: viewport.originScreenY,
      });
      return;
    }

    const rect = canvasHostRef.current?.getBoundingClientRect();
    if (!rect || e.button !== 0) return;
    const fp = screenToFont(viewport, e.clientX - rect.left, e.clientY - rect.top);
    const bypassSnap = e.altKey || altPressed;

    if (effectiveTool === 'select') {
      e.preventDefault();
      updateDragState({
        kind: 'marquee_objects',
        startFontX: fp.x,
        startFontY: fp.y,
        currentFontX: fp.x,
        currentFontY: fp.y,
        additive: e.shiftKey,
      });
      return;
    }

    if (effectiveTool === 'nodes') {
      e.preventDefault();
      if (editableGraph) {
        const manualOnlyGraph: EditableGlyphGraph = {
          contours: editableGraph.contours.filter((c) => !c.layerMeta?.sourceSpineId),
          pathEntryCount: editableGraph.pathEntryCount,
        };
        const hit =
          manualOnlyGraph.contours.length > 0
            ? findClosestSegmentHit(
                manualOnlyGraph,
                fp,
                12 / Math.max(0.05, viewport.pixelsPerUnit),
              )
            : null;
        if (hit) {
          if (e.altKey) {
            onInsertNodeAtSegment(hit.contourId, hit.segmentIndex, hit.t);
            return;
          }
          if (currentSnapshot) {
            updateDragState({
              kind: 'drag_segment',
              contourId: hit.contourId,
              segmentIndex: hit.segmentIndex,
              t: hit.t,
              startFontX: fp.x,
              startFontY: fp.y,
              initialGraph: editableGraph,
              initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
              hasMoved: false,
              additive: e.shiftKey,
            });
            return;
          }
        }
      }
      updateDragState({
        kind: 'marquee_nodes',
        startFontX: fp.x,
        startFontY: fp.y,
        currentFontX: fp.x,
        currentFontY: fp.y,
        additive: e.shiftKey,
      });
      return;
    }

    if (effectiveTool === 'anchor' && currentSnapshot) {
      e.preventDefault();
      const snapped = snapAnchorPosition({
        rawX: fp.x,
        rawY: fp.y,
        glyph,
        fontMetrics: project.metrics,
        projectGuides: project.userGuides,
        snapPreferences: project.snapPreferences,
        pixelsPerUnit: viewport.pixelsPerUnit,
        altBypass: bypassSnap,
      });
      recordHistoryPoint();
      const newAnchor = createRecommendedAnchor(
        glyph,
        placementAnchorClass,
        project.metrics,
        glyph.anchors,
        { x: snapped.x, y: snapped.y },
      );
      onUpdateGlyph(glyph.id, { anchors: [...glyph.anchors, newAnchor] });
      setSelectedAnchorId(newAnchor.id);
      setInspectorTab('anchors');
      return;
    }

    if (effectiveTool === 'calligraphy' && currentSnapshot) {
      e.preventDefault();
      updateDragState({
        kind: 'freehand_qalam',
        samples: [{ x: Math.round(fp.x * 100) / 100, y: Math.round(fp.y * 100) / 100, t: Date.now() }],
        initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
        hasMoved: false,
      });
      return;
    }

    if (effectiveTool === 'pen') {
      e.preventDefault();
      if (penDraftPoints.length >= 3) {
        const first = penDraftPoints[0];
        if (Math.hypot(fp.x - first.x, fp.y - first.y) * viewport.pixelsPerUnit <= 12) {
          if (penDrawMode === 'live_spine' && onCommitPenAsLiveSpine) {
            onCommitPenAsLiveSpine(true);
          } else {
            onCommitPenDraft(true);
          }
          return;
        }
      }
      const candidates = collectSnapCandidates({
        fontMetrics: project.metrics,
        glyph,
        projectGuides: project.userGuides,
        snapPreferences: project.snapPreferences,
      });
      let px = fp.x;
      let py = fp.y;
      if (e.shiftKey && penDraftPoints.length >= 1) {
        const last = penDraftPoints[penDraftPoints.length - 1];
        const constrained = constrainAngleStep(last, fp, 45);
        px = constrained.x;
        py = constrained.y;
      } else {
        const snapped = snapPoint2D({
          rawX: px,
          rawY: py,
          candidates,
          projectGuides: project.userGuides,
          glyphGuides: glyph.guides,
          snapPreferences: project.snapPreferences,
          pixelsPerUnit: viewport.pixelsPerUnit,
          altBypass: bypassSnap,
        });
        px = snapped.x;
        py = snapped.y;
      }
      const nextIdx = penDraftPoints.length;
      penAnchorRef.current = { x: px, y: py };
      penLastFpRef.current = fp;
      setPenDraftPoints((prev) => [
        ...prev,
        { x: px, y: py, handleIn: null, handleOut: null, nodeType: 'corner' },
      ]);
      updateDragState({ kind: 'pen_pull_handle', pointIndex: nextIdx, anchorX: px, anchorY: py, dragged: false });
      return;
    }

    if (effectiveTool === 'shapes') {
      e.preventDefault();
      const candidates = collectSnapCandidates({
        fontMetrics: project.metrics,
        glyph,
        projectGuides: project.userGuides,
        snapPreferences: project.snapPreferences,
      });
      const snapped = snapPoint2D({
        rawX: fp.x,
        rawY: fp.y,
        candidates,
        projectGuides: project.userGuides,
        glyphGuides: glyph.guides,
        snapPreferences: project.snapPreferences,
        pixelsPerUnit: viewport.pixelsPerUnit,
        altBypass: bypassSnap,
      });
      updateDragState({
        kind: 'draw_shape',
        shapeKind: shapePrimitiveKind,
        startFontX: snapped.x,
        startFontY: snapped.y,
        currentFontX: snapped.x,
        currentFontY: snapped.y,
        constrainSquare: e.shiftKey,
      });
      return;
    }

    if (effectiveTool === 'knife') {
      e.preventDefault();
      updateDragState({ kind: 'knife_cut', p1: fp, p2: fp });
      return;
    }

    if (effectiveTool === 'measure') {
      e.preventDefault();
      const candidates = collectSnapCandidates({
        fontMetrics: project.metrics,
        glyph,
        projectGuides: project.userGuides,
        snapPreferences: project.snapPreferences,
        excludeSelfOutline: false,
      });
      const snapped = snapPoint2D({
        rawX: fp.x,
        rawY: fp.y,
        candidates,
        projectGuides: project.userGuides,
        glyphGuides: glyph.guides,
        snapPreferences: project.snapPreferences,
        pixelsPerUnit: viewport.pixelsPerUnit,
        altBypass: bypassSnap,
      });
      const p1 = { x: snapped.x, y: snapped.y };
      updateDragState({ kind: 'measure_caliper', p1, p2: p1 });
      return;
    }

    if (effectiveTool === 'width' && fontLiveSpines.length > 0 && currentSnapshot) {
      e.preventDefault();
      let bestMatch: {
        spine: LiveSpineStroke;
        u: number;
        distance: number;
      } | null = null;
      const minPxThreshold = 20 / Math.max(0.05, viewport.pixelsPerUnit);

      for (const spine of fontLiveSpines) {
        if (!spine.visible || spine.locked) continue;
        const proj = projectPointOntoSpine(spine, fp);
        if (!proj) continue;
        const localProfile = evaluateSpineProfileAt(spine, proj.u);
        const hitRadius = Math.max(
          minPxThreshold,
          Math.max(localProfile.widthLeft, localProfile.widthRight) + 12 / Math.max(0.05, viewport.pixelsPerUnit),
        );
        if (proj.distance <= hitRadius && (!bestMatch || proj.distance < bestMatch.distance)) {
          bestMatch = { spine, u: proj.u, distance: proj.distance };
        }
      }

      if (bestMatch) {
        const u = Math.max(0, Math.min(1, Math.round(bestMatch.u * 1000) / 1000));
        const profileAtU = evaluateSpineProfileAt(bestMatch.spine, u);
        const newStopId = `stop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const updatedSpines = fontLiveSpines.map((sp) => {
          const clone = cloneLiveSpineStroke(sp);
          if (clone.id !== bestMatch!.spine.id) return clone;
          clone.widthStops = normalizeWidthStops([
            ...clone.widthStops,
            {
              id: newStopId,
              position: u,
              widthLeft: Math.round(profileAtU.widthLeft * 10) / 10,
              widthRight: Math.round(profileAtU.widthRight * 10) / 10,
            },
          ]);
          return clone;
        });
        const targetSpine = updatedSpines.find((s) => s.id === bestMatch!.spine.id)!;
        setSelectedSpineId(targetSpine.id);
        setSelectedWidthStopId(newStopId);
        const fastPreviewPath = buildLiveSpineFastPreviewPath(targetSpine);
        const initOverlay: TransientGlyphOverlay = {
          glyphId: glyph.id,
          fontLiveSpines: updatedSpines,
          fastPreviewSpineId: targetSpine.id,
          fastPreviewPath,
        };
        transientGlyphOverlayRef.current = initOverlay;
        setTransientGlyphOverlay(initOverlay);
        updateDragState({
          kind: 'drag_spine_width',
          spineId: targetSpine.id,
          stopId: newStopId,
          side: 'both',
          initialSpines: updatedSpines,
          initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
          hasMoved: false,
        });
      }
    }
  };

  const handleCanvasMouseMove = useCallback(
    (e: ReactMouseEvent<SVGSVGElement>) => {
      if (dragStateRef.current) return;
      const rect = canvasHostRef.current?.getBoundingClientRect();
      if (!rect) return;
      const nextPos = screenToFont(viewportRef.current, e.clientX - rect.left, e.clientY - rect.top);
      pendingPointerPosRef.current = nextPos;
      if (typeof requestAnimationFrame !== 'function') {
        commitPointerFontPos(nextPos);
        return;
      }
      if (pointerRafIdRef.current === null) {
        pointerRafIdRef.current = requestAnimationFrame(() => {
          pointerRafIdRef.current = null;
          if (!dragStateRef.current) {
            commitPointerFontPos(pendingPointerPosRef.current);
          }
        });
      }
    },
    [canvasHostRef, commitPointerFontPos],
  );

  const handleCanvasDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setIsDraggingSvg(true);
  };

  const handleCanvasDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingSvg(false);
    const files = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
    if (files.length === 0) return;

    const action = classifyDroppedFiles(files, 'workspace');
    if (action.kind === 'font_binary' && onOpenFontImport) {
      onOpenFontImport(action.fontFile);
      return;
    }
    if (action.kind === 'batch_svg') {
      if (onOpenBatchImportModal) {
        onOpenBatchImportModal(action.svgFiles);
      } else if (glyph) {
        onOpenImportModal(glyph.id, action.svgFiles[0]);
      }
      return;
    }
    if (!glyph) return;
    if (action.kind === 'tracing_image' && onUploadTracingImage) {
      void onUploadTracingImage(action.imageFile);
      setInspectorTab('layers');
    } else if (action.kind === 'single_svg') {
      onOpenImportModal(glyph.id, action.svgFile);
    } else if (action.kind === 'unsupported') {
      onOpenImportModal(glyph.id, action.firstFile);
    }
  };

  return {
    pointerFontPos,
    setPointerFontPos,
    activeSnapX,
    setActiveSnapX,
    activeSnapY,
    setActiveSnapY,
    activeAngledSnapGuideId,
    setActiveAngledSnapGuideId,
    dragState,
    setDragState: updateDragState,
    isDraggingSvg,
    setIsDraggingSvg,
    clearTransientState,
    handleCanvasMouseDown,
    handleCanvasMouseMove,
    handleCanvasDragOver,
    handleCanvasDrop,
  };
}
