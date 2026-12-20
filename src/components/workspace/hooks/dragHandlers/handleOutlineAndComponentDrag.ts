import {
  buildGlyphLookupMap,
  computeCompositeBounds,
} from '../../../../domain/componentResolver';
import { calculateRightSideBearing } from '../../../../domain/fontUnits';
import {
  collectSnapCandidates,
  computeScaledGlyphMetrics,
  snapBoundingBoxTranslation,
  snapCoordinate,
} from '../../../../domain/workspaceEngine';
import type { DragMoveContext } from './dragMoveTypes';

export function handleOutlineAndComponentDrag(ctx: DragMoveContext): boolean {
  const {
    e,
    dragState,
    rawGlyph,
    project,
    viewport,
    projectGuides,
    fp,
    bypassSnap,
    setViewport,
    setActiveSnapX,
    setActiveSnapY,
    setDragState,
    applyTransientGlyphOverlay,
  } = ctx;

  if (dragState.kind === 'pan') {
    const dx = e.clientX - dragState.startClientX;
    const dy = e.clientY - dragState.startClientY;
    setViewport((prev) => ({
      ...prev,
      originScreenX: dragState.initialOriginX + dx,
      originScreenY: dragState.initialOriginY + dy,
    }));
    return true;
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
    return true;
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
    return true;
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
    return true;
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
        ? snapCoordinate(
            fp.x,
            'x',
            candidates,
            project.snapPreferences,
            viewport.pixelsPerUnit,
            bypassSnap,
          )
        : null;
    const snapY =
      dragState.handle.includes('n') || dragState.handle.includes('s')
        ? snapCoordinate(
            fp.y,
            'y',
            candidates,
            project.snapPreferences,
            viewport.pixelsPerUnit,
            bypassSnap,
          )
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
    return true;
  }

  return false;
}
