import { constrainAngleStep } from '../../../../domain/nodeToolEngine';
import { normalizeNibSettings } from '../../../../domain/proVectorTools';
import { buildFreehandQalamFastPreviewPath } from '../../../../domain/vector/freehandSpineFitter';
import {
  buildLiveSpineFastPreviewPath,
  cloneLiveSpineStroke,
} from '../../../../domain/vector/liveSpineEngine';
import { applyTerminalHandleDrag } from '../../../../domain/vector/spineTerminals';
import {
  collectSnapCandidates,
  snapPoint2D,
} from '../../../../domain/workspaceEngine';
import type { DragMoveContext } from './dragMoveTypes';

export function handleMarqueeAndDrawingDrag(ctx: DragMoveContext): boolean {
  const {
    e,
    dragState,
    rawGlyph,
    glyph,
    project,
    viewport,
    projectGuides,
    fp,
    bypassSnap,
    spacePressed = false,
    penAnchorRef,
    penLastFpRef,
    calligraphySettings,
    setActiveSnapX,
    setActiveSnapY,
    setActiveAngledSnapGuideId,
    setDragState,
    setPenDraftPoints,
    applyTransientGlyphOverlay,
  } = ctx;

  if (dragState.kind === 'marquee_nodes') {
    setDragState((prev) =>
      prev && prev.kind === 'marquee_nodes'
        ? { ...prev, currentFontX: fp.x, currentFontY: fp.y }
        : prev,
    );
    return true;
  }

  if (dragState.kind === 'marquee_objects') {
    setDragState((prev) =>
      prev && prev.kind === 'marquee_objects'
        ? { ...prev, currentFontX: fp.x, currentFontY: fp.y }
        : prev,
    );
    return true;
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
    return true;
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
    return true;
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
      return true;
    }

    const dragDistPx = Math.hypot(fp.x - anchor.x, fp.y - anchor.y) * viewport.pixelsPerUnit;
    if (dragDistPx > 4 || dragState.dragged) {
      const outPt = e.shiftKey ? constrainAngleStep(anchor, fp, 45) : { x: fp.x, y: fp.y };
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
    return true;
  }

  if (dragState.kind === 'drag_spine_terminal') {
    const spines = dragState.initialSpines.map(cloneLiveSpineStroke);
    const targetSpine = spines.find((s) => s.id === dragState.spineId);
    if (!targetSpine) return true;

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
    return true;
  }

  if (dragState.kind === 'freehand_qalam' && calligraphySettings) {
    const last = dragState.samples[dragState.samples.length - 1];
    const minStepFont = Math.max(1.8, 2.2 / Math.max(0.15, viewport.pixelsPerUnit));
    if (last && Math.hypot(fp.x - last.x, fp.y - last.y) < minStepFont) {
      return true;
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
    return true;
  }

  return false;
}
