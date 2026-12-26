import { snapAnchorPosition } from '../../../../domain/anchorEngine';
import { buildGlyphLookupMap } from '../../../../domain/componentResolver';
import {
  collectSnapCandidates,
  computeLeftSideBearingAdjustment,
  getTransformedGlyphBounds,
  snapCoordinate,
  snapPoint2D,
} from '../../../../domain/workspaceEngine';
import { computeRightSideBearingAdjustment } from '../../../../domain/workspace/workspaceNeighborContext';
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

  const snapAxis = (
    raw: number,
    axis: 'x' | 'y',
    candidates: ReturnType<typeof collectSnapCandidates>,
  ) =>
    snapCoordinate(
      raw,
      axis,
      candidates,
      project.snapPreferences,
      viewport.pixelsPerUnit,
      bypassSnap,
    );

  if (dragState.kind === 'move_advance_width') {
    const candidates = collectSnapCandidates({
      fontMetrics: project.metrics,
      glyph: rawGlyph,
      projectGuides,
      snapPreferences: project.snapPreferences,
      excludeSelfOutline: false,
    });
    const filteredX = candidates.x.filter((c) => c.target !== 'advance_width');
    const snapX = snapAxis(fp.x, 'x', { x: filteredX, y: candidates.y });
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

  if (dragState.kind === 'move_lsb') {
    const candidates = collectSnapCandidates({
      fontMetrics: project.metrics,
      glyph: rawGlyph,
      projectGuides,
      snapPreferences: project.snapPreferences,
      excludeSelfOutline: true,
    });
    const filteredX = candidates.x.filter((c) => c.target !== 'side_bearings');
    const snapX = snapAxis(fp.x, 'x', { x: filteredX, y: candidates.y });
    setActiveSnapX(snapX.snapped ? snapX : null);
    setActiveSnapY(null);
    const targetX = snapX.snapped ? snapX.value : fp.x;
    if (rawGlyph.asset) {
      const nextMetrics = computeLeftSideBearingAdjustment({
        targetLsbFontX: targetX,
        initialMetrics: dragState.initialMetrics,
        rawBounds: rawGlyph.asset.boundsInFontUnits,
      });
      applyTransientGlyphOverlay({ glyphId: rawGlyph.id, metrics: nextMetrics });
    } else {
      const nextLsb = Math.round(targetX);
      const delta = nextLsb - dragState.initialMetrics.leftSideBearing;
      applyTransientGlyphOverlay({
        glyphId: rawGlyph.id,
        metrics: {
          ...dragState.initialMetrics,
          offsetX: Number((dragState.initialMetrics.offsetX + delta).toFixed(2)),
          leftSideBearing: nextLsb,
          rightSideBearing: Math.round(dragState.initialMetrics.rightSideBearing - delta),
        },
      });
    }
    return true;
  }

  if (dragState.kind === 'move_rsb') {
    const candidates = collectSnapCandidates({
      fontMetrics: project.metrics,
      glyph: rawGlyph,
      projectGuides,
      snapPreferences: project.snapPreferences,
      excludeSelfOutline: false,
    });
    const filteredX = candidates.x.filter((c) => c.target !== 'advance_width');
    const snapX = snapAxis(fp.x, 'x', { x: filteredX, y: candidates.y });
    setActiveSnapX(snapX.snapped ? snapX : null);
    setActiveSnapY(null);
    const nextMetrics = computeRightSideBearingAdjustment({
      targetAdvanceEdgeFontX: snapX.snapped ? snapX.value : fp.x,
      initialMetrics: dragState.initialMetrics,
      rawBounds: rawGlyph.asset?.boundsInFontUnits ?? null,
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
    setDragState((prev) =>
      prev && prev.kind === 'measure_caliper' ? { ...prev, p2: { x: snapped.x, y: snapped.y } } : prev,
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
      const snapX = snapAxis(rawX, 'x', candidates);
      const snapY = snapAxis(rawY, 'y', candidates);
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
    const snapRes = snapAxis(rawPos, axis, candidates);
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
    const snapRes = snapAxis(rawPos, axis, candidates);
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
