import {
  buildEditableGraphFromGlyph,
  cloneGraph,
  type EditableContour,
  type EditableGlyphGraph,
} from '../../nodeTool/nodeGraphCodec';
import type { BoundingBox, GlyphDefinition, LiveSpineStroke } from '../../types';
import {
  buildLiveSpineContours,
  cloneLiveSpineStroke,
} from '../liveSpineEngine';
import { getGlyphLiveSpinesInFontSpace } from '../liveSpineSync';
import { round2 } from '../vectorShapesAndPen';
import {
  buildCombinedPatchInternal,
  cloneContourWithFreshIds,
  cloneLiveSpineWithFreshIds,
  resolveSelectedTargets,
} from './selectionPatchBuilder';
import {
  makeContourObjectId,
  makeSpineObjectId,
  type CanvasClipboardPayload,
  type CanvasObjectsMutationResult,
} from './selectionQueries';

/**
 * Extracts a deep-cloned clipboard payload of the selected manual contours and Live Spines.
 */
export function extractClipboardPayload(
  sourceGlyphId: string,
  baseGraph: EditableGlyphGraph,
  baseSpines: readonly LiveSpineStroke[],
  selectedObjectIds: ReadonlySet<string>,
): CanvasClipboardPayload | null {
  const { selectedContourIds, selectedSpineIds } = resolveSelectedTargets(
    baseGraph,
    baseSpines,
    selectedObjectIds,
  );
  if (selectedContourIds.size === 0 && selectedSpineIds.size === 0) return null;

  const spines = baseSpines
    .filter((sp) => selectedSpineIds.has(sp.id))
    .map(cloneLiveSpineStroke);
  const contours = cloneGraph(baseGraph).contours.filter(
    (c) => !c.layerMeta?.sourceSpineId && selectedContourIds.has(c.id),
  );

  if (spines.length === 0 && contours.length === 0) return null;
  return { sourceGlyphId, contours, spines };
}

/**
 * Pastes a `CanvasClipboardPayload` into `targetGlyph` (same glyph or different glyph),
 * assigning fresh IDs, preserving Live Spines as live, and returning the newly pasted object IDs.
 */
export function pasteClipboardPayload(params: {
  targetGlyph: GlyphDefinition;
  payload: CanvasClipboardPayload;
  dx?: number;
  dy?: number;
  stamp?: string;
}): CanvasObjectsMutationResult {
  const {
    targetGlyph,
    payload,
    dx = 0,
    dy = 0,
    stamp = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
  } = params;

  const baseGraph: EditableGlyphGraph = targetGlyph.asset
    ? buildEditableGraphFromGlyph(targetGlyph)
    : { contours: [], pathEntryCount: 0 };
  const baseSpines = getGlyphLiveSpinesInFontSpace(targetGlyph);

  const nextSpines = baseSpines.map(cloneLiveSpineStroke);
  const nextContours = cloneGraph(baseGraph).contours;
  const pastedContourTempIds: string[] = [];
  const pastedSpineResultIds: string[] = [];
  const resyncSpineIds = new Set<string>();

  for (let i = 0; i < payload.contours.length; i += 1) {
    const cloned = cloneContourWithFreshIds(
      payload.contours[i],
      dx,
      dy,
      nextContours.length,
      stamp,
    );
    nextContours.push(cloned);
    pastedContourTempIds.push(cloned.id);
  }

  for (let i = 0; i < payload.spines.length; i += 1) {
    const clonedSpine = cloneLiveSpineWithFreshIds(payload.spines[i], dx, dy, stamp, i);
    nextSpines.push(clonedSpine);
    resyncSpineIds.add(clonedSpine.id);
    pastedSpineResultIds.push(makeSpineObjectId(clonedSpine.id));
  }

  const nextGraph: EditableGlyphGraph = {
    contours: nextContours,
    pathEntryCount: nextContours.length,
  };
  const combined = buildCombinedPatchInternal(targetGlyph, nextGraph, nextSpines, {
    resyncSpineIds,
  });
  const resultObjectIds: string[] = [
    ...pastedContourTempIds.map((cid) =>
      makeContourObjectId(combined.contourIdRemap.get(cid) ?? cid),
    ),
    ...pastedSpineResultIds,
  ];

  return {
    nextGraph: combined.reindexedGraph,
    nextSpines,
    resultObjectIds,
    patch: combined.patch,
    changed: resultObjectIds.length > 0,
  };
}

/**
 * Computes the combined font-unit bounding box of all contours and Live Spines
 * stored inside a `CanvasClipboardPayload` (used for centering "Paste Here").
 */
export function computeClipboardPayloadBounds(
  payload: CanvasClipboardPayload,
): BoundingBox | null {
  const expandedSpineContours: EditableContour[] = [];
  for (const sp of payload.spines) {
    expandedSpineContours.push(...buildLiveSpineContours(sp, expandedSpineContours.length));
  }
  const allContours: EditableContour[] = [...payload.contours, ...expandedSpineContours];
  if (allContours.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const contour of allContours) {
    for (const node of contour.nodes) {
      if (node.x < minX) minX = node.x;
      if (node.y < minY) minY = node.y;
      if (node.x > maxX) maxX = node.x;
      if (node.y > maxY) maxY = node.y;
      if (node.handleIn) {
        if (node.handleIn.x < minX) minX = node.handleIn.x;
        if (node.handleIn.y < minY) minY = node.handleIn.y;
        if (node.handleIn.x > maxX) maxX = node.handleIn.x;
        if (node.handleIn.y > maxY) maxY = node.handleIn.y;
      }
      if (node.handleOut) {
        if (node.handleOut.x < minX) minX = node.handleOut.x;
        if (node.handleOut.y < minY) minY = node.handleOut.y;
        if (node.handleOut.x > maxX) maxX = node.handleOut.x;
        if (node.handleOut.y > maxY) maxY = node.handleOut.y;
      }
    }
  }
  if (!Number.isFinite(minX)) return null;
  return {
    minX: round2(minX),
    minY: round2(minY),
    maxX: round2(maxX),
    maxY: round2(maxY),
    width: round2(Math.max(0, maxX - minX)),
    height: round2(Math.max(0, maxY - minY)),
  };
}

/**
 * Pastes a clipboard payload centered directly at `targetCenter` in Y-up font coordinates.
 */
export function pasteClipboardPayloadAtPoint(params: {
  targetGlyph: GlyphDefinition;
  payload: CanvasClipboardPayload;
  targetCenter: { x: number; y: number };
  stamp?: string;
}): CanvasObjectsMutationResult {
  const { targetGlyph, payload, targetCenter, stamp } = params;
  const bounds = computeClipboardPayloadBounds(payload);
  const dx = bounds ? round2(targetCenter.x - (bounds.minX + bounds.maxX) * 0.5) : 0;
  const dy = bounds ? round2(targetCenter.y - (bounds.minY + bounds.maxY) * 0.5) : 0;
  return pasteClipboardPayload({
    targetGlyph,
    payload,
    dx,
    dy,
    stamp,
  });
}
