import {
  collectSiblingObjectSnapGuides,
  computeObjectsBoundingBox,
  extractCanvasSelectableObjects,
  scaleCanvasObjects,
  translateCanvasObjects,
} from '../../../../domain/vector/canvasObjectSelection';
import {
  collectSnapCandidates,
  snapBoundingBoxTranslation,
  snapCoordinate,
} from '../../../../domain/workspaceEngine';
import type { DragMoveContext } from './dragMoveTypes';

export function handleObjectTransformDrag(ctx: DragMoveContext): boolean {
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

  if (dragState.kind === 'move_objects' && rawGlyph.asset) {
    const dragDistPx =
      Math.hypot(fp.x - dragState.startFontX, fp.y - dragState.startFontY) * viewport.pixelsPerUnit;
    if (!dragState.hasMoved && dragDistPx < 2) {
      return true;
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
    return true;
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

    if (!mutation.changed && !dragState.hasMoved) return true;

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
    return true;
  }

  return false;
}
