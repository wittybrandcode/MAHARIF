import { constrainAngleStep } from '../../../../domain/nodeToolEngine';
import {
  buildLiveSpineFastPreviewPath,
  cloneLiveSpineStroke,
  evaluateSampledSpineAtU,
  normalizeWidthStops,
  projectPointOntoSpine,
  sampleLiveSpine,
} from '../../../../domain/vector/liveSpineEngine';
import {
  collectSnapCandidates,
  snapPoint2D,
} from '../../../../domain/workspaceEngine';
import type { DragMoveContext } from './dragMoveTypes';

export function handleLiveSpineDrag(ctx: DragMoveContext): boolean {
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
    setDragState,
    applyTransientGlyphOverlay,
  } = ctx;

  if (dragState.kind === 'drag_spine_width') {
    if (!Number.isFinite(fp.x) || !Number.isFinite(fp.y)) return true;
    const spines = dragState.initialSpines.map(cloneLiveSpineStroke);
    const targetSpine = spines.find((s) => s.id === dragState.spineId);
    if (!targetSpine) return true;
    const stopIdx = targetSpine.widthStops.findIndex((st) => st.id === dragState.stopId);
    if (stopIdx < 0) return true;

    const sampled = sampleLiveSpine(targetSpine);
    const stop = targetSpine.widthStops[stopIdx];
    const evalPt = evaluateSampledSpineAtU(sampled, stop.position, targetSpine.closed);
    if (!evalPt) return true;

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
    return true;
  }

  if (dragState.kind === 'drag_spine_stop_slide') {
    const spines = dragState.initialSpines.map(cloneLiveSpineStroke);
    const targetSpine = spines.find((s) => s.id === dragState.spineId);
    if (!targetSpine) return true;
    const stopIdx = targetSpine.widthStops.findIndex((st) => st.id === dragState.stopId);
    if (stopIdx < 0) return true;

    if (!Number.isFinite(fp.x) || !Number.isFinite(fp.y)) return true;
    const proj = projectPointOntoSpine(targetSpine, fp);
    if (!proj) return true;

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
        return true;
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
    return true;
  }

  if (dragState.kind === 'drag_spine_node') {
    const dragDistPx =
      Math.hypot(fp.x - dragState.startFontX, fp.y - dragState.startFontY) * viewport.pixelsPerUnit;
    if (!dragState.hasMoved && dragDistPx < 2) return true;
    if (!dragState.hasMoved) {
      setDragState((prev) =>
        prev && prev.kind === 'drag_spine_node' ? { ...prev, hasMoved: true } : prev,
      );
    }

    const spines = dragState.initialSpines.map(cloneLiveSpineStroke);
    const targetSpine = spines.find((s) => s.id === dragState.spineId);
    if (!targetSpine) return true;
    const nodeIdx = targetSpine.nodes.findIndex((n) => n.id === dragState.nodeId);
    if (nodeIdx < 0) return true;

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
    return true;
  }

  if (dragState.kind === 'drag_spine_handle') {
    const spines = dragState.initialSpines.map(cloneLiveSpineStroke);
    const targetSpine = spines.find((s) => s.id === dragState.spineId);
    if (!targetSpine) return true;
    const nodeIdx = targetSpine.nodes.findIndex((n) => n.id === dragState.nodeId);
    if (nodeIdx < 0) return true;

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
    return true;
  }

  return false;
}
