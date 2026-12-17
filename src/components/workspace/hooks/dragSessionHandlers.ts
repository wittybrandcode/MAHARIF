import type { Dispatch, SetStateAction } from 'react';
import { snapAnchorPosition } from '../../../domain/anchorEngine';
import {
  buildGlyphLookupMap,
  computeCompositeBounds,
} from '../../../domain/componentResolver';
import { calculateRightSideBearing } from '../../../domain/fontUnits';
import {
  adjustCubicSegmentCurve,
  constrainAngleStep,
  constrainHandleDragTarget,
  moveNodeHandle,
  moveSelectedNodes,
  resolvePulledHandleSide,
  serializeGraphToGlyphAssetUpdate,
  snapPointToSiblingNodes,
  type EditableNode,
  type Point2D,
} from '../../../domain/nodeToolEngine';
import type { CalligraphicNibSettings, PenDraftPoint } from '../../../domain/proVectorTools';
import { normalizeNibSettings } from '../../../domain/proVectorTools';
import type { FontProject, GlyphDefinition, Guide } from '../../../domain/types';
import {
  buildLiveSpineFastPreviewPath,
  cloneLiveSpineStroke,
  evaluateSampledSpineAtU,
  normalizeWidthStops,
  projectPointOntoSpine,
  sampleLiveSpine,
} from '../../../domain/vector/liveSpineEngine';
import {
  buildFreehandQalamFastPreviewPath,
} from '../../../domain/vector/freehandSpineFitter';
import { applyTerminalHandleDrag } from '../../../domain/vector/spineTerminals';
import {
  collectSiblingObjectSnapGuides,
  computeObjectsBoundingBox,
  extractCanvasSelectableObjects,
  scaleCanvasObjects,
  translateCanvasObjects,
} from '../../../domain/vector/canvasObjectSelection';
import {
  collectSnapCandidates,
  computeLeftSideBearingAdjustment,
  computeScaledGlyphMetrics,
  getTransformedGlyphBounds,
  snapBoundingBoxTranslation,
  snapCoordinate,
  snapPoint2D,
  type SnapResult,
  type WorkspaceViewport,
} from '../../../domain/workspaceEngine';
import type { DragInteraction, TransientGlyphOverlay } from '../workspaceTypes';

export { commitDragMouseUp, type DragCommitContext } from './dragCommitHandler';

export interface DragMoveContext {
  e: MouseEvent;
  dragState: DragInteraction;
  rawGlyph: GlyphDefinition;
  glyph: GlyphDefinition;
  project: FontProject;
  viewport: WorkspaceViewport;
  projectGuides: Guide[];
  fp: { x: number; y: number };
  inside: boolean;
  bypassSnap: boolean;
  spacePressed?: boolean;
  penAnchorRef?: { current: Point2D | null };
  penLastFpRef?: { current: Point2D | null };
  calligraphySettings?: CalligraphicNibSettings;
  setViewport: Dispatch<SetStateAction<WorkspaceViewport>>;
  setActiveSnapX: Dispatch<SetStateAction<SnapResult | null>>;
  setActiveSnapY: Dispatch<SetStateAction<SnapResult | null>>;
  setActiveAngledSnapGuideId?: Dispatch<SetStateAction<string | null>>;
  setDragState: Dispatch<SetStateAction<DragInteraction | null>>;
  setPenDraftPoints: Dispatch<SetStateAction<PenDraftPoint[]>>;
  applyTransientGlyphOverlay: (overlay: TransientGlyphOverlay) => void;
  applyTransientProjectGuides: (guides: Guide[]) => void;
}

export function processDragMouseMove(ctx: DragMoveContext): void {
  const {
    e,
    dragState,
    rawGlyph,
    glyph,
    project,
    viewport,
    projectGuides,
    fp,
    inside,
    bypassSnap,
    spacePressed = false,
    penAnchorRef,
    penLastFpRef,
    calligraphySettings,
    setViewport,
    setActiveSnapX,
    setActiveSnapY,
    setActiveAngledSnapGuideId,
    setDragState,
    setPenDraftPoints,
    applyTransientGlyphOverlay,
    applyTransientProjectGuides,
  } = ctx;

  if (dragState.kind === 'pan') {
    const dx = e.clientX - dragState.startClientX;
    const dy = e.clientY - dragState.startClientY;
    setViewport((prev) => ({
      ...prev,
      originScreenX: dragState.initialOriginX + dx,
      originScreenY: dragState.initialOriginY + dy,
    }));
    return;
  }

  if (dragState.kind === 'move_outline' && rawGlyph.asset) {
    const dxFont = fp.x - dragState.startFontX;
    const dyFont = fp.y - dragState.startFontY;
    const candidates = collectSnapCandidates({
      fontMetrics: project.metrics,
      glyph: { ...rawGlyph, metrics: dragState.initialMetrics },
      projectGuides,
      snapPreferences: project.snapPreferences,
      excludeSelfOutline: true,
    });
    const snapped = snapBoundingBoxTranslation({
      proposedOffsetX: dragState.initialMetrics.offsetX + dxFont,
      proposedOffsetY: dragState.initialMetrics.offsetY + dyFont,
      rawBounds: rawGlyph.asset.boundsInFontUnits,
      scaleX: dragState.initialMetrics.scaleX,
      scaleY: dragState.initialMetrics.scaleY,
      candidates,
      snapPreferences: project.snapPreferences,
      pixelsPerUnit: viewport.pixelsPerUnit,
      altBypass: bypassSnap,
    });
    setActiveSnapX(snapped.snapX);
    setActiveSnapY(snapped.snapY);

    const nextOffsetX = Number(snapped.offsetX.toFixed(2));
    const nextOffsetY = Number(snapped.offsetY.toFixed(2));
    const raw = rawGlyph.asset.boundsInFontUnits;
    const lsb = Math.round(raw.minX * dragState.initialMetrics.scaleX + nextOffsetX);
    const rsb = calculateRightSideBearing(
      dragState.initialMetrics.advanceWidth,
      lsb,
      raw.width * dragState.initialMetrics.scaleX,
    );
    applyTransientGlyphOverlay({
      glyphId: rawGlyph.id,
      metrics: {
        ...dragState.initialMetrics,
        offsetX: nextOffsetX,
        offsetY: nextOffsetY,
        leftSideBearing: lsb,
        rightSideBearing: rsb,
      },
    });
    return;
  }

  if (dragState.kind === 'move_tracing_image' && rawGlyph.backgroundLayer?.tracingImage) {
    const dxFont = fp.x - dragState.startFontX;
    const dyFont = fp.y - dragState.startFontY;
    const nextX = Math.round((dragState.initialX + dxFont) * 10) / 10;
    const nextY = Math.round((dragState.initialY + dyFont) * 10) / 10;
    applyTransientGlyphOverlay({
      glyphId: rawGlyph.id,
      backgroundLayer: {
        ...rawGlyph.backgroundLayer,
        tracingImage: {
          ...rawGlyph.backgroundLayer.tracingImage,
          x: nextX,
          y: nextY,
        },
      },
    });
    if (!dragState.hasMoved && (Math.abs(dxFont) > 0.5 || Math.abs(dyFont) > 0.5)) {
      setDragState((prev) =>
        prev && prev.kind === 'move_tracing_image' ? { ...prev, hasMoved: true } : prev,
      );
    }
    return;
  }

  if (dragState.kind === 'move_component') {
    const dx = fp.x - dragState.startFontX;
    const dy = fp.y - dragState.startFontY;
    const nextOffsetX = Number((dragState.initialOffsetX + dx).toFixed(2));
    const nextOffsetY = Number((dragState.initialOffsetY + dy).toFixed(2));
    const nextComponents = dragState.initialComponents.map((comp) =>
      comp.id === dragState.componentId
        ? { ...comp, offsetX: nextOffsetX, offsetY: nextOffsetY }
        : comp,
    );
    const glyphsById = buildGlyphLookupMap(project.glyphs);
    const nextBounds = computeCompositeBounds(
      { ...rawGlyph, components: nextComponents },
      glyphsById,
    );
    const nextMetrics = nextBounds
      ? {
          ...dragState.initialMetrics,
          leftSideBearing: Math.round(nextBounds.minX),
          rightSideBearing: calculateRightSideBearing(
            dragState.initialMetrics.advanceWidth,
            Math.round(nextBounds.minX),
            nextBounds.width,
          ),
        }
      : dragState.initialMetrics;
    setActiveSnapX(null);
    setActiveSnapY(null);
    applyTransientGlyphOverlay({
      glyphId: rawGlyph.id,
      components: nextComponents,
      metrics: nextMetrics,
    });
    return;
  }

  if (dragState.kind === 'scale_outline' && rawGlyph.asset) {
    const candidates = collectSnapCandidates({
      fontMetrics: project.metrics,
      glyph: { ...rawGlyph, metrics: dragState.initialMetrics },
      projectGuides,
      snapPreferences: project.snapPreferences,
      excludeSelfOutline: true,
    });
    const snapX =
      dragState.handle.includes('e') || dragState.handle.includes('w')
        ? snapCoordinate(fp.x, 'x', candidates, project.snapPreferences, viewport.pixelsPerUnit, bypassSnap)
        : null;
    const snapY =
      dragState.handle.includes('n') || dragState.handle.includes('s')
        ? snapCoordinate(fp.y, 'y', candidates, project.snapPreferences, viewport.pixelsPerUnit, bypassSnap)
        : null;
    setActiveSnapX(snapX?.snapped ? snapX : null);
    setActiveSnapY(snapY?.snapped ? snapY : null);

    const aspectLocked = e.shiftKey
      ? !dragState.initialMetrics.lockAspectRatio
      : dragState.initialMetrics.lockAspectRatio;
    const nextMetrics = computeScaledGlyphMetrics({
      handle: dragState.handle,
      initialMetrics: dragState.initialMetrics,
      rawBounds: rawGlyph.asset.boundsInFontUnits,
      pointerFontX: snapX?.snapped ? snapX.value : fp.x,
      pointerFontY: snapY?.snapped ? snapY.value : fp.y,
      aspectLocked,
    });
    applyTransientGlyphOverlay({ glyphId: rawGlyph.id, metrics: nextMetrics });
    return;
  }

  if (dragState.kind === 'move_advance_width') {
    const candidates = collectSnapCandidates({
      fontMetrics: project.metrics,
      glyph: rawGlyph,
      projectGuides,
      snapPreferences: project.snapPreferences,
      excludeSelfOutline: false,
    });
    const filteredX = candidates.x.filter((c) => c.target !== 'advance_width');
    const snapX = snapCoordinate(
      fp.x,
      'x',
      { x: filteredX, y: candidates.y },
      project.snapPreferences,
      viewport.pixelsPerUnit,
      bypassSnap,
    );
    setActiveSnapX(snapX.snapped ? snapX : null);
    setActiveSnapY(null);
    const nextAw = Math.max(0, Math.round(snapX.snapped ? snapX.value : fp.x));
    const glyphsById = buildGlyphLookupMap(project.glyphs);
    const bounds = getTransformedGlyphBounds(rawGlyph, glyphsById);
    const rsb = bounds ? Math.round(nextAw - bounds.maxX) : dragState.initialMetrics.rightSideBearing;
    applyTransientGlyphOverlay({
      glyphId: rawGlyph.id,
      metrics: { ...dragState.initialMetrics, advanceWidth: nextAw, rightSideBearing: rsb },
    });
    return;
  }

  if (dragState.kind === 'move_lsb' && rawGlyph.asset) {
    const candidates = collectSnapCandidates({
      fontMetrics: project.metrics,
      glyph: rawGlyph,
      projectGuides,
      snapPreferences: project.snapPreferences,
      excludeSelfOutline: true,
    });
    const filteredX = candidates.x.filter((c) => c.target !== 'side_bearings');
    const snapX = snapCoordinate(
      fp.x,
      'x',
      { x: filteredX, y: candidates.y },
      project.snapPreferences,
      viewport.pixelsPerUnit,
      bypassSnap,
    );
    setActiveSnapX(snapX.snapped ? snapX : null);
    setActiveSnapY(null);
    const nextMetrics = computeLeftSideBearingAdjustment({
      targetLsbFontX: snapX.snapped ? snapX.value : fp.x,
      initialMetrics: dragState.initialMetrics,
      rawBounds: rawGlyph.asset.boundsInFontUnits,
    });
    applyTransientGlyphOverlay({ glyphId: rawGlyph.id, metrics: nextMetrics });
    return;
  }

  if (dragState.kind === 'measure_caliper') {
    const candidates = collectSnapCandidates({
      fontMetrics: project.metrics,
      glyph,
      projectGuides,
      snapPreferences: project.snapPreferences,
      excludeSelfOutline: false,
    });
    const snapped = snapPoint2D({
      rawX: fp.x,
      rawY: fp.y,
      candidates,
      projectGuides,
      glyphGuides: glyph.guides,
      snapPreferences: project.snapPreferences,
      pixelsPerUnit: viewport.pixelsPerUnit,
      altBypass: bypassSnap,
    });
    setActiveSnapX(snapped.snapX);
    setActiveSnapY(snapped.snapY);
    setActiveAngledSnapGuideId?.(snapped.angledSnap?.guideId ?? null);
    const targetP2 = { x: snapped.x, y: snapped.y };
    setDragState((prev) =>
      prev && prev.kind === 'measure_caliper' ? { ...prev, p2: targetP2 } : prev,
    );
    return;
  }

  if (dragState.kind === 'move_anchor') {
    const snapped = snapAnchorPosition({
      rawX: fp.x,
      rawY: fp.y,
      glyph: rawGlyph,
      fontMetrics: project.metrics,
      projectGuides,
      snapPreferences: project.snapPreferences,
      pixelsPerUnit: viewport.pixelsPerUnit,
      excludeAnchorId: dragState.anchorId,
      altBypass: bypassSnap,
    });
    setActiveSnapX(snapped.snapX);
    setActiveSnapY(snapped.snapY);
    setActiveAngledSnapGuideId?.(snapped.angledSnap?.guideId ?? null);
    applyTransientGlyphOverlay({
      glyphId: rawGlyph.id,
      anchors: rawGlyph.anchors.map((a) =>
        a.id === dragState.anchorId ? { ...a, x: snapped.x, y: snapped.y } : a,
      ),
    });
    return;
  }

  if (dragState.kind === 'move_guide') {
    const candidates = collectSnapCandidates({
      fontMetrics: project.metrics,
      glyph: rawGlyph,
      projectGuides: project.userGuides,
      snapPreferences: project.snapPreferences,
      excludeGuideId: dragState.guideId,
    });
    if (dragState.orientation === 'angled') {
      const rawX =
        dragState.startFontX !== undefined && dragState.initialPosition !== undefined
          ? dragState.initialPosition + (fp.x - dragState.startFontX)
          : fp.x;
      const rawY =
        dragState.startFontY !== undefined && dragState.initialOriginY !== undefined
          ? dragState.initialOriginY + (fp.y - dragState.startFontY)
          : fp.y;
      const snapX = snapCoordinate(rawX, 'x', candidates, project.snapPreferences, viewport.pixelsPerUnit, bypassSnap);
      const snapY = snapCoordinate(rawY, 'y', candidates, project.snapPreferences, viewport.pixelsPerUnit, bypassSnap);
      setActiveSnapX(snapX.snapped ? snapX : null);
      setActiveSnapY(snapY.snapped ? snapY : null);
      setActiveAngledSnapGuideId?.(null);
      const nextX = Math.round(snapX.snapped ? snapX.value : rawX);
      const nextY = Math.round(snapY.snapped ? snapY.value : rawY);
      if (dragState.scope === 'project') {
        applyTransientProjectGuides(
          project.userGuides.map((g) =>
            g.id === dragState.guideId ? { ...g, position: nextX, originY: nextY } : g,
          ),
        );
      } else {
        applyTransientGlyphOverlay({
          glyphId: rawGlyph.id,
          guides: rawGlyph.guides.map((g) =>
            g.id === dragState.guideId ? { ...g, position: nextX, originY: nextY } : g,
          ),
        });
      }
      return;
    }

    const axis = dragState.orientation === 'vertical' ? 'x' : 'y';
    const rawPos = axis === 'x' ? fp.x : fp.y;
    const snapRes = snapCoordinate(rawPos, axis, candidates, project.snapPreferences, viewport.pixelsPerUnit, bypassSnap);
    setActiveSnapX(axis === 'x' && snapRes.snapped ? snapRes : null);
    setActiveSnapY(axis === 'y' && snapRes.snapped ? snapRes : null);
    setActiveAngledSnapGuideId?.(null);
    const nextPos = Math.round(snapRes.snapped ? snapRes.value : rawPos);
    if (dragState.scope === 'project') {
      applyTransientProjectGuides(
        project.userGuides.map((g) => (g.id === dragState.guideId ? { ...g, position: nextPos } : g)),
      );
    } else {
      applyTransientGlyphOverlay({
        glyphId: rawGlyph.id,
        guides: rawGlyph.guides.map((g) => (g.id === dragState.guideId ? { ...g, position: nextPos } : g)),
      });
    }
    return;
  }

  if (dragState.kind === 'move_nodes' && rawGlyph.asset) {
    const dragDistPx =
      Math.hypot(fp.x - dragState.startFontX, fp.y - dragState.startFontY) * viewport.pixelsPerUnit;
    if (!dragState.hasMoved && dragDistPx < 2) {
      return;
    }
    if (!dragState.hasMoved) {
      setDragState((prev) =>
        prev && prev.kind === 'move_nodes' ? { ...prev, hasMoved: true } : prev,
      );
    }

    let primaryNode: EditableNode | null = null;
    for (const c of dragState.initialGraph.contours) {
      const found = c.nodes.find((n) => n.id === dragState.primaryNodeId);
      if (found) {
        primaryNode = found;
        break;
      }
    }
    let dx = fp.x - dragState.startFontX;
    let dy = fp.y - dragState.startFontY;
    if (e.shiftKey) {
      if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    if (primaryNode) {
      const candidates = collectSnapCandidates({
        fontMetrics: project.metrics,
        glyph: rawGlyph,
        projectGuides,
        snapPreferences: project.snapPreferences,
        excludeSelfOutline: true,
      });
      const snapped2D = snapPoint2D({
        rawX: primaryNode.x + dx,
        rawY: primaryNode.y + dy,
        candidates,
        projectGuides,
        glyphGuides: rawGlyph.guides,
        snapPreferences: project.snapPreferences,
        pixelsPerUnit: viewport.pixelsPerUnit,
        altBypass: bypassSnap || e.shiftKey,
      });
      if (e.shiftKey) {
        const snapX = snapCoordinate(primaryNode.x + dx, 'x', candidates, project.snapPreferences, viewport.pixelsPerUnit, bypassSnap);
        const snapY = snapCoordinate(primaryNode.y + dy, 'y', candidates, project.snapPreferences, viewport.pixelsPerUnit, bypassSnap);
        setActiveSnapX(snapX.snapped ? snapX : null);
        setActiveSnapY(snapY.snapped ? snapY : null);
        setActiveAngledSnapGuideId?.(null);
        if (snapX.snapped && dx !== 0) dx = snapX.value - primaryNode.x;
        if (snapY.snapped && dy !== 0) dy = snapY.value - primaryNode.y;
      } else {
        setActiveSnapX(snapped2D.snapX);
        setActiveSnapY(snapped2D.snapY);
        setActiveAngledSnapGuideId?.(snapped2D.angledSnap?.guideId ?? null);
        if (snapped2D.angledSnap) {
          dx = snapped2D.x - primaryNode.x;
          dy = snapped2D.y - primaryNode.y;
        } else {
          if (snapped2D.snapX) dx = snapped2D.snapX.value - primaryNode.x;
          if (snapped2D.snapY) dy = snapped2D.snapY.value - primaryNode.y;
        }
      }

      if (!bypassSnap && project.snapPreferences.enabled && !snapped2D.angledSnap) {
        const siblingSnap = snapPointToSiblingNodes(
          dragState.initialGraph,
          { x: primaryNode.x + dx, y: primaryNode.y + dy },
          dragState.primaryNodeId,
          new Set(dragState.selectedNodeIds),
          5 / Math.max(0.05, viewport.pixelsPerUnit),
        );
        if (!snapped2D.snapX && siblingSnap.snappedX !== null && (!e.shiftKey || dx !== 0)) {
          dx = siblingSnap.snappedX - primaryNode.x;
        }
        if (!snapped2D.snapY && siblingSnap.snappedY !== null && (!e.shiftKey || dy !== 0)) {
          dy = siblingSnap.snappedY - primaryNode.y;
        }
      }
    }
    const nextGraph = moveSelectedNodes(dragState.initialGraph, new Set(dragState.selectedNodeIds), dx, dy);
    const update = serializeGraphToGlyphAssetUpdate(nextGraph, rawGlyph);
    applyTransientGlyphOverlay({
      glyphId: rawGlyph.id,
      normalizedPathData: update.normalizedPathData,
      boundsInFontUnits: update.boundsInFontUnits,
      metrics: update.metrics,
      cornerNodeKeys: update.cornerNodeKeys,
      contourMetadata: update.contourMetadata,
    });
    return;
  }

  if (dragState.kind === 'move_handle' && rawGlyph.asset) {
    if (
      !dragState.hasMoved &&
      dragState.startFontX !== undefined &&
      dragState.startFontY !== undefined
    ) {
      const dragDistPx =
        Math.hypot(fp.x - dragState.startFontX, fp.y - dragState.startFontY) *
        viewport.pixelsPerUnit;
      if (dragDistPx < 2) {
        return;
      }
    }

    let activeWhich = dragState.which;
    if (dragState.pullOutAuto && !dragState.hasMoved) {
      activeWhich = resolvePulledHandleSide(dragState.initialGraph, dragState.nodeId, fp);
      setDragState((prev) =>
        prev && prev.kind === 'move_handle'
          ? { ...prev, which: activeWhich, pullOutAuto: false, hasMoved: true }
          : prev,
      );
    } else if (!dragState.hasMoved) {
      setDragState((prev) =>
        prev && prev.kind === 'move_handle' ? { ...prev, hasMoved: true } : prev,
      );
    }

    const rawTarget: Point2D =
      dragState.startFontX !== undefined &&
      dragState.startFontY !== undefined &&
      dragState.initialHandleX !== undefined &&
      dragState.initialHandleY !== undefined
        ? {
            x: dragState.initialHandleX + (fp.x - dragState.startFontX),
            y: dragState.initialHandleY + (fp.y - dragState.startFontY),
          }
        : { x: fp.x, y: fp.y };

    const breakSymmetry = bypassSnap;
    let targetPt: Point2D = { ...rawTarget };
    if (e.shiftKey) {
      targetPt = constrainHandleDragTarget(
        dragState.initialGraph,
        dragState.nodeId,
        activeWhich,
        targetPt,
      );
      setActiveSnapX(null);
      setActiveSnapY(null);
      setActiveAngledSnapGuideId?.(null);
    } else {
      const candidates = collectSnapCandidates({
        fontMetrics: project.metrics,
        glyph: rawGlyph,
        projectGuides,
        snapPreferences: project.snapPreferences,
        excludeSelfOutline: true,
      });
      const snapped2D = snapPoint2D({
        rawX: rawTarget.x,
        rawY: rawTarget.y,
        candidates,
        projectGuides,
        glyphGuides: rawGlyph.guides,
        snapPreferences: project.snapPreferences,
        pixelsPerUnit: viewport.pixelsPerUnit,
        altBypass: breakSymmetry,
      });
      setActiveSnapX(snapped2D.snapX);
      setActiveSnapY(snapped2D.snapY);
      setActiveAngledSnapGuideId?.(snapped2D.angledSnap?.guideId ?? null);
      targetPt = {
        x: snapped2D.x,
        y: snapped2D.y,
      };
      if (!breakSymmetry && project.snapPreferences.enabled && !snapped2D.angledSnap) {
        const siblingSnap = snapPointToSiblingNodes(
          dragState.initialGraph,
          targetPt,
          dragState.nodeId,
          new Set<string>(),
          5 / Math.max(0.05, viewport.pixelsPerUnit),
          true,
        );
        if (!snapped2D.snapX && siblingSnap.snappedX !== null) {
          targetPt.x = siblingSnap.snappedX;
        }
        if (!snapped2D.snapY && siblingSnap.snappedY !== null) {
          targetPt.y = siblingSnap.snappedY;
        }
      }
    }
    const nextGraph = moveNodeHandle(
      dragState.initialGraph,
      dragState.nodeId,
      activeWhich,
      targetPt,
      breakSymmetry,
    );
    const update = serializeGraphToGlyphAssetUpdate(nextGraph, rawGlyph);
    applyTransientGlyphOverlay({
      glyphId: rawGlyph.id,
      normalizedPathData: update.normalizedPathData,
      boundsInFontUnits: update.boundsInFontUnits,
      metrics: update.metrics,
      cornerNodeKeys: update.cornerNodeKeys,
      contourMetadata: update.contourMetadata,
    });
    return;
  }

  if (dragState.kind === 'drag_segment' && rawGlyph.asset) {
    const dragDistPx =
      Math.hypot(fp.x - dragState.startFontX, fp.y - dragState.startFontY) * viewport.pixelsPerUnit;
    if (!dragState.hasMoved && dragDistPx < 2) {
      return;
    }
    if (!dragState.hasMoved) {
      setDragState((prev) =>
        prev && prev.kind === 'drag_segment' ? { ...prev, hasMoved: true } : prev,
      );
    }
    const dx = fp.x - dragState.startFontX;
    const dy = fp.y - dragState.startFontY;
    setActiveSnapX(null);
    setActiveSnapY(null);
    const nextGraph = adjustCubicSegmentCurve(
      dragState.initialGraph,
      dragState.contourId,
      dragState.segmentIndex,
      dragState.t,
      dx,
      dy,
      e.shiftKey,
    );
    const update = serializeGraphToGlyphAssetUpdate(nextGraph, rawGlyph);
    applyTransientGlyphOverlay({
      glyphId: rawGlyph.id,
      normalizedPathData: update.normalizedPathData,
      boundsInFontUnits: update.boundsInFontUnits,
      metrics: update.metrics,
      cornerNodeKeys: update.cornerNodeKeys,
      contourMetadata: update.contourMetadata,
    });
    return;
  }

  if (dragState.kind === 'marquee_nodes') {
    setDragState((prev) =>
      prev && prev.kind === 'marquee_nodes' ? { ...prev, currentFontX: fp.x, currentFontY: fp.y } : prev,
    );
    return;
  }

  if (dragState.kind === 'drag_new_guide') {
    const candidates = collectSnapCandidates({
      fontMetrics: project.metrics,
      glyph,
      projectGuides,
      snapPreferences: project.snapPreferences,
    });
    const axis = dragState.orientation === 'vertical' ? 'x' : 'y';
    const rawPos = axis === 'x' ? fp.x : fp.y;
    const snapRes = snapCoordinate(rawPos, axis, candidates, project.snapPreferences, viewport.pixelsPerUnit, bypassSnap);
    setActiveSnapX(axis === 'x' && snapRes.snapped ? snapRes : null);
    setActiveSnapY(axis === 'y' && snapRes.snapped ? snapRes : null);
    const nextPos = Math.round(snapRes.snapped ? snapRes.value : rawPos);
    setDragState((prev) =>
      prev && prev.kind === 'drag_new_guide'
        ? { ...prev, currentPosition: nextPos, insideCanvas: inside }
        : prev,
    );
    return;
  }

  if (dragState.kind === 'draw_shape') {
    const candidates = collectSnapCandidates({
      fontMetrics: project.metrics,
      glyph,
      projectGuides,
      snapPreferences: project.snapPreferences,
    });
    const snapped = snapPoint2D({
      rawX: fp.x,
      rawY: fp.y,
      candidates,
      projectGuides,
      glyphGuides: glyph.guides,
      snapPreferences: project.snapPreferences,
      pixelsPerUnit: viewport.pixelsPerUnit,
      altBypass: bypassSnap,
    });
    setActiveSnapX(snapped.snapX);
    setActiveSnapY(snapped.snapY);
    setActiveAngledSnapGuideId?.(snapped.angledSnap?.guideId ?? null);
    setDragState((prev) =>
      prev && prev.kind === 'draw_shape'
        ? {
            ...prev,
            currentFontX: snapped.x,
            currentFontY: snapped.y,
            constrainSquare: e.shiftKey,
          }
        : prev,
    );
    return;
  }

  if (dragState.kind === 'knife_cut') {
    let targetX = fp.x;
    let targetY = fp.y;
    if (e.shiftKey) {
      const dx = targetX - dragState.p1.x;
      const dy = targetY - dragState.p1.y;
      const snappedAng = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(dx, dy);
      targetX = dragState.p1.x + Math.cos(snappedAng) * len;
      targetY = dragState.p1.y + Math.sin(snappedAng) * len;
      setActiveAngledSnapGuideId?.(null);
    } else {
      const candidates = collectSnapCandidates({
        fontMetrics: project.metrics,
        glyph,
        projectGuides,
        snapPreferences: project.snapPreferences,
      });
      const snapped = snapPoint2D({
        rawX: targetX,
        rawY: targetY,
        candidates,
        projectGuides,
        glyphGuides: glyph.guides,
        snapPreferences: project.snapPreferences,
        pixelsPerUnit: viewport.pixelsPerUnit,
        altBypass: bypassSnap,
      });
      setActiveSnapX(snapped.snapX);
      setActiveSnapY(snapped.snapY);
      setActiveAngledSnapGuideId?.(snapped.angledSnap?.guideId ?? null);
      targetX = snapped.x;
      targetY = snapped.y;
    }
    setDragState((prev) =>
      prev && prev.kind === 'knife_cut' ? { ...prev, p2: { x: targetX, y: targetY } } : prev,
    );
    return;
  }

  if (dragState.kind === 'pen_pull_handle') {
    const anchor = penAnchorRef?.current ?? { x: dragState.anchorX, y: dragState.anchorY };
    const prevFp = penLastFpRef?.current ?? fp;
    if (penLastFpRef) penLastFpRef.current = fp;

    if (spacePressed) {
      const moveDx = fp.x - prevFp.x;
      const moveDy = fp.y - prevFp.y;
      if (moveDx !== 0 || moveDy !== 0) {
        if (penAnchorRef) {
          penAnchorRef.current = { x: anchor.x + moveDx, y: anchor.y + moveDy };
        }
        setPenDraftPoints((prev) =>
          prev.map((pt, idx) =>
            idx === dragState.pointIndex
              ? {
                  ...pt,
                  x: pt.x + moveDx,
                  y: pt.y + moveDy,
                  handleIn: pt.handleIn
                    ? { x: pt.handleIn.x + moveDx, y: pt.handleIn.y + moveDy }
                    : null,
                  handleOut: pt.handleOut
                    ? { x: pt.handleOut.x + moveDx, y: pt.handleOut.y + moveDy }
                    : null,
                }
              : pt,
          ),
        );
      }
      return;
    }

    const dragDistPx = Math.hypot(fp.x - anchor.x, fp.y - anchor.y) * viewport.pixelsPerUnit;
    if (dragDistPx > 4 || dragState.dragged) {
      const outPt = e.shiftKey
        ? constrainAngleStep(anchor, fp, 45)
        : { x: fp.x, y: fp.y };
      const breakSymmetry = e.altKey;
      setPenDraftPoints((prev) =>
        prev.map((pt, idx) => {
          if (idx !== dragState.pointIndex) return pt;
          if (breakSymmetry) {
            return {
              ...pt,
              handleOut: outPt,
              nodeType: 'corner',
            };
          }
          const inPt = { x: 2 * anchor.x - outPt.x, y: 2 * anchor.y - outPt.y };
          return {
            ...pt,
            handleOut: outPt,
            handleIn: inPt,
            nodeType: 'smooth',
          };
        }),
      );
      if (!dragState.dragged) {
        setDragState((prev) =>
          prev && prev.kind === 'pen_pull_handle' ? { ...prev, dragged: true } : prev,
        );
      }
    }
    return;
  }

  if (dragState.kind === 'drag_spine_width') {
    if (!Number.isFinite(fp.x) || !Number.isFinite(fp.y)) return;
    const spines = dragState.initialSpines.map(cloneLiveSpineStroke);
    const targetSpine = spines.find((s) => s.id === dragState.spineId);
    if (!targetSpine) return;
    const stopIdx = targetSpine.widthStops.findIndex((st) => st.id === dragState.stopId);
    if (stopIdx < 0) return;

    const sampled = sampleLiveSpine(targetSpine);
    const stop = targetSpine.widthStops[stopIdx];
    const evalPt = evaluateSampledSpineAtU(sampled, stop.position, targetSpine.closed);
    if (!evalPt) return;

    const dx = fp.x - evalPt.point.x;
    const dy = fp.y - evalPt.point.y;
    let axisX = evalPt.normal.x;
    let axisY = evalPt.normal.y;
    if (targetSpine.mode === 'calligraphic') {
      const nibAngleRad = ((stop.angleDeg ?? targetSpine.baseAngleDeg) * Math.PI) / 180;
      const ux = Math.cos(nibAngleRad);
      const uy = Math.sin(nibAngleRad);
      const dot = ux * evalPt.normal.x + uy * evalPt.normal.y;
      axisX = dot >= 0 ? ux : -ux;
      axisY = dot >= 0 ? uy : -uy;
    }
    const signedDist = dx * axisX + dy * axisY;
    let radius = Math.abs(signedDist);
    if (e.shiftKey) {
      radius = Math.round(radius / 5) * 5;
    }
    radius = Math.max(0, Math.min(400, Math.round(radius * 10) / 10));

    if (e.altKey) {
      const targetSide: 'left' | 'right' =
        dragState.side === 'left' || dragState.side === 'right'
          ? dragState.side
          : signedDist >= 0
            ? 'left'
            : 'right';
      if (targetSide === 'left') {
        targetSpine.widthStops[stopIdx] = { ...stop, widthLeft: radius };
      } else {
        targetSpine.widthStops[stopIdx] = { ...stop, widthRight: radius };
      }
    } else {
      const symmetricVal = Math.max(1, radius);
      targetSpine.widthStops[stopIdx] = {
        ...stop,
        widthLeft: symmetricVal,
        widthRight: symmetricVal,
      };
    }

    if (!dragState.hasMoved) {
      setDragState((prev) =>
        prev && prev.kind === 'drag_spine_width' ? { ...prev, hasMoved: true } : prev,
      );
    }

    const fastPreviewPath = buildLiveSpineFastPreviewPath(targetSpine);
    applyTransientGlyphOverlay({
      glyphId: rawGlyph.id,
      fontLiveSpines: spines,
      fastPreviewSpineId: targetSpine.id,
      fastPreviewPath,
    });
    return;
  }

  if (dragState.kind === 'drag_spine_stop_slide') {
    const spines = dragState.initialSpines.map(cloneLiveSpineStroke);
    const targetSpine = spines.find((s) => s.id === dragState.spineId);
    if (!targetSpine) return;
    const stopIdx = targetSpine.widthStops.findIndex((st) => st.id === dragState.stopId);
    if (stopIdx < 0) return;

    if (!Number.isFinite(fp.x) || !Number.isFinite(fp.y)) return;
    const proj = projectPointOntoSpine(targetSpine, fp);
    if (!proj) return;

    let nextU = Math.max(0, Math.min(1, Math.round(proj.u * 1000) / 1000));
    const minStopGap = 0.003;
    const otherPositions = targetSpine.widthStops
      .filter((st) => st.id !== dragState.stopId)
      .map((st) => st.position);
    if (otherPositions.some((pos) => Math.abs(pos - nextU) < minStopGap)) {
      const nudgeUp = Math.min(1, Math.round((nextU + minStopGap) * 1000) / 1000);
      const nudgeDown = Math.max(0, Math.round((nextU - minStopGap) * 1000) / 1000);
      if (!otherPositions.some((pos) => Math.abs(pos - nudgeUp) < minStopGap)) {
        nextU = nudgeUp;
      } else if (!otherPositions.some((pos) => Math.abs(pos - nudgeDown) < minStopGap)) {
        nextU = nudgeDown;
      } else {
        return;
      }
    }
    targetSpine.widthStops[stopIdx] = {
      ...targetSpine.widthStops[stopIdx],
      position: nextU,
    };
    targetSpine.widthStops = normalizeWidthStops(targetSpine.widthStops);

    if (!dragState.hasMoved) {
      setDragState((prev) =>
        prev && prev.kind === 'drag_spine_stop_slide' ? { ...prev, hasMoved: true } : prev,
      );
    }

    const fastPreviewPath = buildLiveSpineFastPreviewPath(targetSpine);
    applyTransientGlyphOverlay({
      glyphId: rawGlyph.id,
      fontLiveSpines: spines,
      fastPreviewSpineId: targetSpine.id,
      fastPreviewPath,
    });
    return;
  }

  if (dragState.kind === 'drag_spine_node') {
    const dragDistPx =
      Math.hypot(fp.x - dragState.startFontX, fp.y - dragState.startFontY) * viewport.pixelsPerUnit;
    if (!dragState.hasMoved && dragDistPx < 2) return;
    if (!dragState.hasMoved) {
      setDragState((prev) =>
        prev && prev.kind === 'drag_spine_node' ? { ...prev, hasMoved: true } : prev,
      );
    }

    const spines = dragState.initialSpines.map(cloneLiveSpineStroke);
    const targetSpine = spines.find((s) => s.id === dragState.spineId);
    if (!targetSpine) return;
    const nodeIdx = targetSpine.nodes.findIndex((n) => n.id === dragState.nodeId);
    if (nodeIdx < 0) return;

    const node = targetSpine.nodes[nodeIdx];
    let dx = fp.x - dragState.startFontX;
    let dy = fp.y - dragState.startFontY;
    if (e.shiftKey) {
      if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
      else dx = 0;
    }

    const candidates = collectSnapCandidates({
      fontMetrics: project.metrics,
      glyph: rawGlyph,
      projectGuides,
      snapPreferences: project.snapPreferences,
      excludeSelfOutline: true,
    });
    const snapped = snapPoint2D({
      rawX: node.x + dx,
      rawY: node.y + dy,
      candidates,
      projectGuides,
      glyphGuides: rawGlyph.guides,
      snapPreferences: project.snapPreferences,
      pixelsPerUnit: viewport.pixelsPerUnit,
      altBypass: bypassSnap || e.shiftKey,
    });
    setActiveSnapX(snapped.snapX);
    setActiveSnapY(snapped.snapY);
    if (!e.shiftKey) {
      dx = snapped.x - node.x;
      dy = snapped.y - node.y;
    }

    targetSpine.nodes[nodeIdx] = {
      ...node,
      x: Math.round((node.x + dx) * 100) / 100,
      y: Math.round((node.y + dy) * 100) / 100,
      handleIn: node.handleIn
        ? {
            x: Math.round((node.handleIn.x + dx) * 100) / 100,
            y: Math.round((node.handleIn.y + dy) * 100) / 100,
          }
        : null,
      handleOut: node.handleOut
        ? {
            x: Math.round((node.handleOut.x + dx) * 100) / 100,
            y: Math.round((node.handleOut.y + dy) * 100) / 100,
          }
        : null,
    };

    const fastPreviewPath = buildLiveSpineFastPreviewPath(targetSpine);
    applyTransientGlyphOverlay({
      glyphId: rawGlyph.id,
      fontLiveSpines: spines,
      fastPreviewSpineId: targetSpine.id,
      fastPreviewPath,
    });
    return;
  }

  if (dragState.kind === 'drag_spine_handle') {
    const spines = dragState.initialSpines.map(cloneLiveSpineStroke);
    const targetSpine = spines.find((s) => s.id === dragState.spineId);
    if (!targetSpine) return;
    const nodeIdx = targetSpine.nodes.findIndex((n) => n.id === dragState.nodeId);
    if (nodeIdx < 0) return;

    const node = targetSpine.nodes[nodeIdx];
    const targetPt = e.shiftKey
      ? constrainAngleStep({ x: node.x, y: node.y }, fp, 45)
      : { x: Math.round(fp.x * 100) / 100, y: Math.round(fp.y * 100) / 100 };

    const breakSymmetry = e.altKey;
    const nextNode = { ...node };
    if (dragState.which === 'out') {
      nextNode.handleOut = targetPt;
      if (breakSymmetry) {
        nextNode.nodeType = 'corner';
      } else if (nextNode.nodeType === 'smooth' && nextNode.handleIn) {
        const oppLen = Math.hypot(nextNode.handleIn.x - node.x, nextNode.handleIn.y - node.y);
        const curLen = Math.hypot(targetPt.x - node.x, targetPt.y - node.y);
        if (curLen > 1e-4 && oppLen > 1e-4) {
          const ux = (node.x - targetPt.x) / curLen;
          const uy = (node.y - targetPt.y) / curLen;
          nextNode.handleIn = {
            x: Math.round((node.x + ux * oppLen) * 100) / 100,
            y: Math.round((node.y + uy * oppLen) * 100) / 100,
          };
        }
      }
    } else {
      nextNode.handleIn = targetPt;
      if (breakSymmetry) {
        nextNode.nodeType = 'corner';
      } else if (nextNode.nodeType === 'smooth' && nextNode.handleOut) {
        const oppLen = Math.hypot(nextNode.handleOut.x - node.x, nextNode.handleOut.y - node.y);
        const curLen = Math.hypot(targetPt.x - node.x, targetPt.y - node.y);
        if (curLen > 1e-4 && oppLen > 1e-4) {
          const ux = (node.x - targetPt.x) / curLen;
          const uy = (node.y - targetPt.y) / curLen;
          nextNode.handleOut = {
            x: Math.round((node.x + ux * oppLen) * 100) / 100,
            y: Math.round((node.y + uy * oppLen) * 100) / 100,
          };
        }
      }
    }

    targetSpine.nodes[nodeIdx] = nextNode;

    if (!dragState.hasMoved) {
      setDragState((prev) =>
        prev && prev.kind === 'drag_spine_handle' ? { ...prev, hasMoved: true } : prev,
      );
    }

    const fastPreviewPath = buildLiveSpineFastPreviewPath(targetSpine);
    applyTransientGlyphOverlay({
      glyphId: rawGlyph.id,
      fontLiveSpines: spines,
      fastPreviewSpineId: targetSpine.id,
      fastPreviewPath,
    });
    return;
  }

  if (dragState.kind === 'move_objects' && rawGlyph.asset) {
    const dragDistPx =
      Math.hypot(fp.x - dragState.startFontX, fp.y - dragState.startFontY) * viewport.pixelsPerUnit;
    if (!dragState.hasMoved && dragDistPx < 2) {
      return;
    }

    const isCloning = dragState.duplicateOnDrag || e.ctrlKey || e.metaKey || e.altKey;
    // Keep snapping active during Ctrl+Drag cloning; only bypass snap if Alt alone is held
    const bypassObjectSnap = e.altKey && !e.ctrlKey && !e.metaKey;

    let dx = fp.x - dragState.startFontX;
    let dy = fp.y - dragState.startFontY;
    if (e.shiftKey) {
      if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
      else dx = 0;
    }

    const selectedSet = new Set(dragState.selectedObjectIds);
    const candidates = collectSnapCandidates({
      fontMetrics: project.metrics,
      glyph: rawGlyph,
      projectGuides,
      snapPreferences: project.snapPreferences,
      excludeSelfOutline: true,
    });
    const siblingGuides = collectSiblingObjectSnapGuides(dragState.initialObjects, selectedSet);
    for (const sx of siblingGuides.x) {
      candidates.x.push({ axis: 'x', value: sx, target: 'smart_alignment', label: 'Align' });
    }
    for (const sy of siblingGuides.y) {
      candidates.y.push({ axis: 'y', value: sy, target: 'smart_alignment', label: 'Align' });
    }

    const snapped = snapBoundingBoxTranslation({
      proposedOffsetX: dx,
      proposedOffsetY: dy,
      rawBounds: dragState.initialBounds,
      scaleX: 1,
      scaleY: 1,
      candidates,
      snapPreferences: project.snapPreferences,
      pixelsPerUnit: viewport.pixelsPerUnit,
      altBypass: bypassObjectSnap,
    });

    if (e.shiftKey) {
      if (dx !== 0) {
        dx = snapped.offsetX;
        setActiveSnapX(snapped.snapX);
        setActiveSnapY(null);
      } else {
        dy = snapped.offsetY;
        setActiveSnapX(null);
        setActiveSnapY(snapped.snapY);
      }
    } else {
      dx = snapped.offsetX;
      dy = snapped.offsetY;
      setActiveSnapX(snapped.snapX);
      setActiveSnapY(snapped.snapY);
    }

    const roundedDx = Math.round(dx * 100) / 100;
    const roundedDy = Math.round(dy * 100) / 100;

    const mutation = translateCanvasObjects({
      rawGlyph,
      baseGraph: dragState.initialGraph,
      baseSpines: dragState.initialSpines,
      selectedObjectIds: selectedSet,
      dx: roundedDx,
      dy: roundedDy,
      duplicate: isCloning,
      stamp: dragState.cloneStamp,
    });

    if (
      !dragState.hasMoved ||
      dragState.isCloning !== isCloning ||
      dragState.lastDx !== roundedDx ||
      dragState.lastDy !== roundedDy
    ) {
      setDragState((prev) =>
        prev && prev.kind === 'move_objects'
          ? {
              ...prev,
              hasMoved: true,
              isCloning,
              lastDx: roundedDx,
              lastDy: roundedDy,
            }
          : prev,
      );
    }

    applyTransientGlyphOverlay({
      glyphId: rawGlyph.id,
      normalizedPathData: mutation.patch.asset?.normalizedPathData,
      boundsInFontUnits: mutation.patch.asset?.boundsInFontUnits,
      metrics: mutation.patch.metrics,
      cornerNodeKeys: mutation.patch.asset?.cornerNodeKeys ?? [],
      contourMetadata: mutation.patch.asset?.contourMetadata,
      fontLiveSpines: mutation.nextSpines,
      objectMutationPatch: mutation.patch,
      pendingSelectedObjectIds: mutation.resultObjectIds,
    });
    return;
  }

  if (dragState.kind === 'scale_objects' && rawGlyph.asset) {
    const aspectLocked = e.shiftKey
      ? !rawGlyph.metrics.lockAspectRatio
      : rawGlyph.metrics.lockAspectRatio;

    const candidates = collectSnapCandidates({
      fontMetrics: project.metrics,
      glyph: rawGlyph,
      projectGuides,
      snapPreferences: project.snapPreferences,
      excludeSelfOutline: true,
    });
    const snapX =
      dragState.handle.includes('e') || dragState.handle.includes('w')
        ? snapCoordinate(fp.x, 'x', candidates, project.snapPreferences, viewport.pixelsPerUnit, bypassSnap)
        : null;
    const snapY =
      dragState.handle.includes('n') || dragState.handle.includes('s')
        ? snapCoordinate(fp.y, 'y', candidates, project.snapPreferences, viewport.pixelsPerUnit, bypassSnap)
        : null;
    setActiveSnapX(snapX?.snapped ? snapX : null);
    setActiveSnapY(snapY?.snapped ? snapY : null);

    const targetX = snapX?.snapped ? snapX.value : fp.x;
    const targetY = snapY?.snapped ? snapY.value : fp.y;

    const mutation = scaleCanvasObjects({
      rawGlyph,
      baseGraph: dragState.initialGraph,
      baseSpines: dragState.initialSpines,
      selectedObjectIds: new Set(dragState.selectedObjectIds),
      handle: dragState.handle,
      initialBounds: dragState.initialBounds,
      pointerFontX: targetX,
      pointerFontY: targetY,
      aspectLocked,
      resyncLiveSpines: false,
    });

    if (!mutation.changed && !dragState.hasMoved) return;

    const selectedScaledBox = computeObjectsBoundingBox(
      extractCanvasSelectableObjects(mutation.nextGraph, mutation.nextSpines),
      new Set(mutation.resultObjectIds),
    );
    const liveWidth = selectedScaledBox
      ? Math.round(selectedScaledBox.width)
      : Math.round(dragState.initialBounds.width);
    const liveHeight = selectedScaledBox
      ? Math.round(selectedScaledBox.height)
      : Math.round(dragState.initialBounds.height);

    setDragState((prev) =>
      prev && prev.kind === 'scale_objects'
        ? {
            ...prev,
            hasMoved: prev.hasMoved || mutation.changed,
            lastPointerFontX: targetX,
            lastPointerFontY: targetY,
            lastAspectLocked: aspectLocked,
            liveWidth,
            liveHeight,
          }
        : prev,
    );

    applyTransientGlyphOverlay({
      glyphId: rawGlyph.id,
      normalizedPathData: mutation.patch.asset?.normalizedPathData,
      boundsInFontUnits: mutation.patch.asset?.boundsInFontUnits,
      metrics: mutation.patch.metrics,
      cornerNodeKeys: mutation.patch.asset?.cornerNodeKeys ?? [],
      contourMetadata: mutation.patch.asset?.contourMetadata,
      fontLiveSpines: mutation.nextSpines,
      objectMutationPatch: mutation.patch,
      pendingSelectedObjectIds: mutation.resultObjectIds,
    });
    return;
  }

  if (dragState.kind === 'marquee_objects') {
    setDragState((prev) =>
      prev && prev.kind === 'marquee_objects'
        ? { ...prev, currentFontX: fp.x, currentFontY: fp.y }
        : prev,
    );
    return;
  }

  if (dragState.kind === 'drag_spine_terminal') {
    const spines = dragState.initialSpines.map(cloneLiveSpineStroke);
    const targetSpine = spines.find((s) => s.id === dragState.spineId);
    if (!targetSpine) return;

    const result = applyTerminalHandleDrag({
      spine: targetSpine,
      handle: dragState.initialHandle,
      pointerFont: fp,
      shiftKey: e.shiftKey,
    });

    if (dragState.end === 'start') {
      targetSpine.startCapConfig = result.nextConfig;
    } else {
      targetSpine.endCapConfig = result.nextConfig;
    }

    setDragState((prev) =>
      prev && prev.kind === 'drag_spine_terminal'
        ? {
            ...prev,
            hasMoved: true,
            lastPointerFontX: fp.x,
            lastPointerFontY: fp.y,
            readoutLabel: result.readoutLabel,
          }
        : prev,
    );

    const fastPreviewPath = buildLiveSpineFastPreviewPath(targetSpine);
    applyTransientGlyphOverlay({
      glyphId: rawGlyph.id,
      fontLiveSpines: spines,
      fastPreviewSpineId: targetSpine.id,
      fastPreviewPath,
    });
    return;
  }

  if (dragState.kind === 'freehand_qalam' && calligraphySettings) {
    const last = dragState.samples[dragState.samples.length - 1];
    const minStepFont = Math.max(1.8, 2.2 / Math.max(0.15, viewport.pixelsPerUnit));
    if (last && Math.hypot(fp.x - last.x, fp.y - last.y) < minStepFont) {
      return;
    }
    const nextSamples = [
      ...dragState.samples,
      { x: Math.round(fp.x * 100) / 100, y: Math.round(fp.y * 100) / 100, t: Date.now() },
    ];
    setDragState((prev) =>
      prev && prev.kind === 'freehand_qalam'
        ? { ...prev, samples: nextSamples, hasMoved: true }
        : prev,
    );
    const norm = normalizeNibSettings(calligraphySettings);
    const previewPath = buildFreehandQalamFastPreviewPath(nextSamples, {
      width: norm.width,
      angleDeg: norm.angleDeg,
      contrast: norm.contrast,
      smoothness: norm.smoothness,
      startCap: norm.startCap,
      endCap: norm.endCap,
      startCapConfig: norm.startCapConfig,
      endCapConfig: norm.endCapConfig,
      velocityTaper: norm.velocityTaper,
    });
    if (previewPath) {
      applyTransientGlyphOverlay({
        glyphId: rawGlyph.id,
        fastPreviewPath: previewPath,
      });
    }
  }
}
