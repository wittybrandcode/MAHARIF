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
import type { PenDraftPoint } from '../../../domain/proVectorTools';
import type { FontProject, GlyphDefinition, Guide } from '../../../domain/types';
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
  }
}
