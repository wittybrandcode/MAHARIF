import { snapAnchorPosition } from '../../../../domain/anchorEngine';
import { buildGlyphLookupMap } from '../../../../domain/componentResolver';
import {
  collectSnapCandidates,
  computeLeftSideBearingAdjustment,
  getTransformedGlyphBounds,
  snapCoordinate,
  snapPoint2D,
} from '../../../../domain/workspaceEngine';
import type { DragMoveContext } from './dragMoveTypes';

export function handleGuidesMetricsDrag(ctx: DragMoveContext): boolean {
  const {
    dragState,
    rawGlyph,
    glyph,
    project,
    viewport,
    projectGuides,
    fp,
    inside,
    bypassSnap,
    setActiveSnapX,
    setActiveSnapY,
    setActiveAngledSnapGuideId,
    setDragState,
    applyTransientGlyphOverlay,
    applyTransientProjectGuides,
  } = ctx;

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
    const rsb = bounds
      ? Math.round(nextAw - bounds.maxX)
      : dragState.initialMetrics.rightSideBearing;
    applyTransientGlyphOverlay({
      glyphId: rawGlyph.id,
      metrics: { ...dragState.initialMetrics, advanceWidth: nextAw, rightSideBearing: rsb },
    });
    return true;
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
    return true;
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
    return true;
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
    return true;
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
      const snapX = snapCoordinate(
        rawX,
        'x',
        candidates,
        project.snapPreferences,
        viewport.pixelsPerUnit,
        bypassSnap,
      );
      const snapY = snapCoordinate(
        rawY,
        'y',
        candidates,
        project.snapPreferences,
        viewport.pixelsPerUnit,
        bypassSnap,
      );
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
      return true;
    }

    const axis = dragState.orientation === 'vertical' ? 'x' : 'y';
    const rawPos = axis === 'x' ? fp.x : fp.y;
    const snapRes = snapCoordinate(
      rawPos,
      axis,
      candidates,
      project.snapPreferences,
      viewport.pixelsPerUnit,
      bypassSnap,
    );
    setActiveSnapX(axis === 'x' && snapRes.snapped ? snapRes : null);
    setActiveSnapY(axis === 'y' && snapRes.snapped ? snapRes : null);
    setActiveAngledSnapGuideId?.(null);
    const nextPos = Math.round(snapRes.snapped ? snapRes.value : rawPos);
    if (dragState.scope === 'project') {
      applyTransientProjectGuides(
        project.userGuides.map((g) =>
          g.id === dragState.guideId ? { ...g, position: nextPos } : g,
        ),
      );
    } else {
      applyTransientGlyphOverlay({
        glyphId: rawGlyph.id,
        guides: rawGlyph.guides.map((g) =>
          g.id === dragState.guideId ? { ...g, position: nextPos } : g,
        ),
      });
    }
    return true;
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
    const snapRes = snapCoordinate(
      rawPos,
      axis,
      candidates,
      project.snapPreferences,
      viewport.pixelsPerUnit,
      bypassSnap,
    );
    setActiveSnapX(axis === 'x' && snapRes.snapped ? snapRes : null);
    setActiveSnapY(axis === 'y' && snapRes.snapped ? snapRes : null);
    const nextPos = Math.round(snapRes.snapped ? snapRes.value : rawPos);
    setDragState((prev) =>
      prev && prev.kind === 'drag_new_guide'
        ? { ...prev, currentPosition: nextPos, insideCanvas: inside }
        : prev,
    );
    return true;
  }

  return false;
}
