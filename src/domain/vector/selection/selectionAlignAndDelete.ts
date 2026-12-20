import { cloneGraph, type EditableGlyphGraph } from '../../nodeTool/nodeGraphCodec';
import type { GlyphDefinition, LiveSpineStroke } from '../../types';
import { cloneLiveSpineStroke } from '../liveSpineEngine';
import { round2 } from '../vectorShapesAndPen';
import {
  buildCombinedGraphAndSpinesPatch,
  buildCombinedPatchInternal,
  resolveSelectedTargets,
  translateContour,
  translateLiveSpine,
} from './selectionPatchBuilder';
import {
  computeObjectsBoundingBox,
  extractCanvasSelectableObjects,
  makeContourObjectId,
  makeSpineObjectId,
  type CanvasObjectsMutationResult,
} from './selectionQueries';

/**
 * Aligns 2+ selected objects to their shared selection bounding box along X or Y.
 */
export function alignCanvasObjects(params: {
  rawGlyph: GlyphDefinition;
  baseGraph: EditableGlyphGraph;
  baseSpines: readonly LiveSpineStroke[];
  selectedObjectIds: ReadonlySet<string>;
  alignment: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';
}): CanvasObjectsMutationResult {
  const { rawGlyph, baseGraph, baseSpines, selectedObjectIds, alignment } = params;
  const objects = extractCanvasSelectableObjects(baseGraph, baseSpines).filter(
    (o) => selectedObjectIds.has(o.id) && o.visible && !o.locked,
  );
  if (objects.length < 2) {
    return {
      nextGraph: cloneGraph(baseGraph),
      nextSpines: baseSpines.map(cloneLiveSpineStroke),
      resultObjectIds: Array.from(selectedObjectIds),
      patch: buildCombinedGraphAndSpinesPatch(rawGlyph, baseGraph, baseSpines),
      changed: false,
    };
  }

  const shared = computeObjectsBoundingBox(objects, selectedObjectIds)!;
  const targetCenterX = (shared.minX + shared.maxX) * 0.5;
  const targetCenterY = (shared.minY + shared.maxY) * 0.5;

  const deltas = new Map<string, { dx: number; dy: number }>();
  let anyMoved = false;
  for (const obj of objects) {
    let dx = 0;
    let dy = 0;
    if (alignment === 'left') dx = shared.minX - obj.bounds.minX;
    else if (alignment === 'right') dx = shared.maxX - obj.bounds.maxX;
    else if (alignment === 'centerX') dx = targetCenterX - (obj.bounds.minX + obj.bounds.maxX) * 0.5;
    else if (alignment === 'bottom') dy = shared.minY - obj.bounds.minY;
    else if (alignment === 'top') dy = shared.maxY - obj.bounds.maxY;
    else if (alignment === 'centerY') dy = targetCenterY - (obj.bounds.minY + obj.bounds.maxY) * 0.5;
    dx = round2(dx);
    dy = round2(dy);
    if (Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4) anyMoved = true;
    deltas.set(obj.id, { dx, dy });
  }

  if (!anyMoved) {
    return {
      nextGraph: cloneGraph(baseGraph),
      nextSpines: baseSpines.map(cloneLiveSpineStroke),
      resultObjectIds: objects.map((o) => o.id),
      patch: buildCombinedGraphAndSpinesPatch(rawGlyph, baseGraph, baseSpines),
      changed: false,
    };
  }

  const nextSpines = baseSpines.map((sp) => {
    const d = deltas.get(makeSpineObjectId(sp.id));
    return d ? translateLiveSpine(sp, d.dx, d.dy) : cloneLiveSpineStroke(sp);
  });

  const nextContours = baseGraph.contours.map((c) => {
    const sid = c.layerMeta?.sourceSpineId;
    const key = sid ? makeSpineObjectId(sid) : makeContourObjectId(c.id);
    const d = deltas.get(key);
    return d ? translateContour(c, d.dx, d.dy) : c;
  });

  const nextGraph: EditableGlyphGraph = {
    contours: nextContours,
    pathEntryCount: nextContours.length,
  };

  const combined = buildCombinedPatchInternal(rawGlyph, nextGraph, nextSpines);
  return {
    nextGraph: combined.reindexedGraph,
    nextSpines,
    resultObjectIds: objects.map((o) =>
      o.kind === 'spine'
        ? o.id
        : makeContourObjectId(combined.contourIdRemap.get(o.contourIds[0]) ?? o.contourIds[0]),
    ),
    patch: combined.patch,
    changed: true,
  };
}

/**
 * Deletes all selected unlocked manual contours and/or Live Spines (plus their generated contours).
 */
export function deleteCanvasObjects(params: {
  rawGlyph: GlyphDefinition;
  baseGraph: EditableGlyphGraph;
  baseSpines: readonly LiveSpineStroke[];
  selectedObjectIds: ReadonlySet<string>;
}): CanvasObjectsMutationResult {
  const { rawGlyph, baseGraph, baseSpines, selectedObjectIds } = params;
  const { selectedContourIds, selectedSpineIds } = resolveSelectedTargets(
    baseGraph,
    baseSpines,
    selectedObjectIds,
  );

  if (selectedContourIds.size === 0 && selectedSpineIds.size === 0) {
    return {
      nextGraph: cloneGraph(baseGraph),
      nextSpines: baseSpines.map(cloneLiveSpineStroke),
      resultObjectIds: [],
      patch: buildCombinedGraphAndSpinesPatch(rawGlyph, baseGraph, baseSpines),
      changed: false,
    };
  }

  const nextSpines = baseSpines
    .filter((sp) => !selectedSpineIds.has(sp.id))
    .map(cloneLiveSpineStroke);
  const nextContours = baseGraph.contours.filter((c) => {
    const sid = c.layerMeta?.sourceSpineId;
    if (sid && selectedSpineIds.has(sid)) return false;
    if (!sid && selectedContourIds.has(c.id)) return false;
    return true;
  });

  const nextGraph: EditableGlyphGraph = {
    contours: nextContours,
    pathEntryCount: nextContours.length,
  };

  return {
    nextGraph,
    nextSpines,
    resultObjectIds: [],
    patch: buildCombinedGraphAndSpinesPatch(rawGlyph, nextGraph, nextSpines),
    changed: true,
  };
}
