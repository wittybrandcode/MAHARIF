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
import type { PenDraftPoint, ShapePrimitiveKind } from '../../../domain/proVectorTools';
import { isSupportedTracingImageFile } from '../../../domain/tracingImage';
import type { AnchorClass, FontProject, GlyphDefinition, Guide } from '../../../domain/types';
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
  onUploadTracingImage?: (file: File) => Promise<void> | void;
  onClearContextMenu: () => void;
  onCommitPenDraft: (closed?: boolean) => void;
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
    onUploadTracingImage,
    onClearContextMenu,
    onCommitPenDraft,
    onInsertNodeAtSegment,
    setSelectedGuideId,
    setMeasurementSegment,
    onAddPinnedRuler,
    setSelectedNodeIds,
    setSelectedHandle,
    setSelectedAnchorId,
    setInspectorTab,
  } = params;

  const [pointerFontPos, setPointerFontPos] = useState<{ x: number; y: number } | null>(null);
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

    if (effectiveTool === 'nodes') {
      e.preventDefault();
      if (editableGraph) {
        const hit = findClosestSegmentHit(
          editableGraph,
          fp,
          12 / Math.max(0.05, viewport.pixelsPerUnit),
        );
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

    if (effectiveTool === 'pen' || effectiveTool === 'calligraphy') {
      e.preventDefault();
      if (effectiveTool === 'pen' && penDraftPoints.length >= 3) {
        const first = penDraftPoints[0];
        if (Math.hypot(fp.x - first.x, fp.y - first.y) * viewport.pixelsPerUnit <= 12) {
          onCommitPenDraft(true);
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
    }
  };

  const handleCanvasMouseMove = (e: ReactMouseEvent<SVGSVGElement>) => {
    if (dragState) return;
    const rect = canvasHostRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPointerFontPos(screenToFont(viewport, e.clientX - rect.left, e.clientY - rect.top));
  };

  const handleCanvasDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setIsDraggingSvg(true);
  };

  const handleCanvasDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingSvg(false);
    if (!glyph) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      if (isSupportedTracingImageFile(file) && onUploadTracingImage) {
        void onUploadTracingImage(file);
        setInspectorTab('layers');
      } else {
        onOpenImportModal(glyph.id, file);
      }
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
