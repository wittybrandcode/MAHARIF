import {
  adjustCubicSegmentCurve,
  constrainHandleDragTarget,
  moveNodeHandle,
  moveSelectedNodes,
  resolvePulledHandleSide,
  serializeGraphToGlyphAssetUpdate,
  snapPointToSiblingNodes,
  type EditableNode,
  type Point2D,
} from '../../../../domain/nodeToolEngine';
import {
  collectSnapCandidates,
  snapCoordinate,
  snapPoint2D,
} from '../../../../domain/workspaceEngine';
import type { DragMoveContext } from './dragMoveTypes';

export function handleNodeBezierDrag(ctx: DragMoveContext): boolean {
  const {
    e,
    dragState,
    rawGlyph,
    project,
    viewport,
    projectGuides,
    fp,
    bypassSnap,
    setActiveSnapX,
    setActiveSnapY,
    setActiveAngledSnapGuideId,
    setDragState,
    applyTransientGlyphOverlay,
  } = ctx;

  if (dragState.kind === 'move_nodes' && rawGlyph.asset) {
    const dragDistPx =
      Math.hypot(fp.x - dragState.startFontX, fp.y - dragState.startFontY) * viewport.pixelsPerUnit;
    if (!dragState.hasMoved && dragDistPx < 2) {
      return true;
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
        const snapX = snapCoordinate(
          primaryNode.x + dx,
          'x',
          candidates,
          project.snapPreferences,
          viewport.pixelsPerUnit,
          bypassSnap,
        );
        const snapY = snapCoordinate(
          primaryNode.y + dy,
          'y',
          candidates,
          project.snapPreferences,
          viewport.pixelsPerUnit,
          bypassSnap,
        );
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
    const nextGraph = moveSelectedNodes(
      dragState.initialGraph,
      new Set(dragState.selectedNodeIds),
      dx,
      dy,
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
    return true;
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
        return true;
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
    return true;
  }

  if (dragState.kind === 'drag_segment' && rawGlyph.asset) {
    const dragDistPx =
      Math.hypot(fp.x - dragState.startFontX, fp.y - dragState.startFontY) * viewport.pixelsPerUnit;
    if (!dragState.hasMoved && dragDistPx < 2) {
      return true;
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
    return true;
  }

  return false;
}
