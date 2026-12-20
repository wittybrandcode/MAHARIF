import {
  cloneGraph,
  type EditableContour,
  type EditableGlyphGraph,
} from '../../nodeTool/nodeGraphCodec';
import type { BoundingBox, GlyphDefinition, LiveSpineStroke } from '../../types';
import type { ScaleHandle } from '../../workspaceEngine';
import { cloneLiveSpineStroke } from '../liveSpineEngine';
import { reverseEditableContour, round2 } from '../vectorShapesAndPen';
import {
  buildCombinedGraphAndSpinesPatch,
  buildCombinedPatchInternal,
  cloneContourWithFreshIds,
  cloneLiveSpineWithFreshIds,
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
 * Translates (or duplicates + translates when `duplicate: true`) the selected
 * manual contours and/or Live Spines cleanly without baking Live Spines.
 */
export function translateCanvasObjects(params: {
  rawGlyph: GlyphDefinition;
  baseGraph: EditableGlyphGraph;
  baseSpines: readonly LiveSpineStroke[];
  selectedObjectIds: ReadonlySet<string>;
  dx: number;
  dy: number;
  duplicate?: boolean;
  stamp?: string;
}): CanvasObjectsMutationResult {
  const {
    rawGlyph,
    baseGraph,
    baseSpines,
    selectedObjectIds,
    dx,
    dy,
    duplicate = false,
    stamp = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
  } = params;

  const { selectedContourIds, selectedSpineIds } = resolveSelectedTargets(
    baseGraph,
    baseSpines,
    selectedObjectIds,
  );

  if (
    !Number.isFinite(dx) ||
    !Number.isFinite(dy) ||
    (selectedContourIds.size === 0 && selectedSpineIds.size === 0)
  ) {
    return {
      nextGraph: cloneGraph(baseGraph),
      nextSpines: baseSpines.map(cloneLiveSpineStroke),
      resultObjectIds: Array.from(selectedObjectIds),
      patch: buildCombinedGraphAndSpinesPatch(rawGlyph, baseGraph, baseSpines),
      changed: false,
    };
  }

  if (!duplicate) {
    const nextSpines = baseSpines.map((sp) =>
      selectedSpineIds.has(sp.id) ? translateLiveSpine(sp, dx, dy) : cloneLiveSpineStroke(sp),
    );
    const nextContours = baseGraph.contours.map((c) => {
      const sid = c.layerMeta?.sourceSpineId;
      if (selectedContourIds.has(c.id) || (sid && selectedSpineIds.has(sid))) {
        return translateContour(c, dx, dy);
      }
      return c;
    });
    const nextGraph: EditableGlyphGraph = {
      contours: nextContours,
      pathEntryCount: nextContours.length,
    };
    const combined = buildCombinedPatchInternal(rawGlyph, nextGraph, nextSpines);
    const resultObjectIds: string[] = [
      ...Array.from(selectedContourIds).map((cid) =>
        makeContourObjectId(combined.contourIdRemap.get(cid) ?? cid),
      ),
      ...Array.from(selectedSpineIds).map(makeSpineObjectId),
    ];
    return {
      nextGraph: combined.reindexedGraph,
      nextSpines,
      resultObjectIds,
      patch: combined.patch,
      changed: dx !== 0 || dy !== 0,
    };
  }

  const nextSpines = baseSpines.map(cloneLiveSpineStroke);
  const nextContours = cloneGraph(baseGraph).contours;
  const spineIdMap = new Map<string, LiveSpineStroke>();
  const clonedSpineResultIds: string[] = [];
  const clonedContourTempIds: string[] = [];

  let copyIdx = 0;
  for (const sp of baseSpines) {
    if (!selectedSpineIds.has(sp.id)) continue;
    const clonedSpine = cloneLiveSpineWithFreshIds(sp, dx, dy, stamp, copyIdx);
    copyIdx += 1;
    spineIdMap.set(sp.id, clonedSpine);
    nextSpines.push(clonedSpine);
    clonedSpineResultIds.push(makeSpineObjectId(clonedSpine.id));
  }

  for (const contour of baseGraph.contours) {
    const sid = contour.layerMeta?.sourceSpineId;
    if (sid && spineIdMap.has(sid)) {
      const clonedSpine = spineIdMap.get(sid)!;
      const clonedContour = cloneContourWithFreshIds(
        contour,
        dx,
        dy,
        nextContours.length,
        stamp,
        clonedSpine.id,
        clonedSpine.name,
      );
      nextContours.push(clonedContour);
    } else if (!sid && selectedContourIds.has(contour.id)) {
      const clonedContour = cloneContourWithFreshIds(
        contour,
        dx,
        dy,
        nextContours.length,
        stamp,
      );
      nextContours.push(clonedContour);
      clonedContourTempIds.push(clonedContour.id);
    }
  }

  const nextGraph: EditableGlyphGraph = {
    contours: nextContours,
    pathEntryCount: nextContours.length,
  };
  const combined = buildCombinedPatchInternal(rawGlyph, nextGraph, nextSpines);
  const resultObjectIds: string[] = [
    ...clonedSpineResultIds,
    ...clonedContourTempIds.map((cid) =>
      makeContourObjectId(combined.contourIdRemap.get(cid) ?? cid),
    ),
  ];

  return {
    nextGraph: combined.reindexedGraph,
    nextSpines,
    resultObjectIds,
    patch: combined.patch,
    changed: true,
  };
}

/**
 * Scales selected manual contours and/or Live Spines around the opposite anchor
 * of `initialBounds` according to the dragged 8-point `ScaleHandle`.
 */
export function scaleCanvasObjects(params: {
  rawGlyph: GlyphDefinition;
  baseGraph: EditableGlyphGraph;
  baseSpines: readonly LiveSpineStroke[];
  selectedObjectIds: ReadonlySet<string>;
  handle: ScaleHandle;
  initialBounds: BoundingBox;
  pointerFontX: number;
  pointerFontY: number;
  aspectLocked: boolean;
  resyncLiveSpines?: boolean;
}): CanvasObjectsMutationResult {
  const {
    rawGlyph,
    baseGraph,
    baseSpines,
    selectedObjectIds,
    handle,
    initialBounds,
    pointerFontX,
    pointerFontY,
    aspectLocked,
    resyncLiveSpines = false,
  } = params;

  const { selectedContourIds, selectedSpineIds } = resolveSelectedTargets(
    baseGraph,
    baseSpines,
    selectedObjectIds,
  );

  if (
    !Number.isFinite(pointerFontX) ||
    !Number.isFinite(pointerFontY) ||
    !Number.isFinite(initialBounds.minX) ||
    !Number.isFinite(initialBounds.maxX) ||
    !Number.isFinite(initialBounds.minY) ||
    !Number.isFinite(initialBounds.maxY) ||
    !Number.isFinite(initialBounds.width) ||
    !Number.isFinite(initialBounds.height) ||
    (selectedContourIds.size === 0 && selectedSpineIds.size === 0)
  ) {
    return {
      nextGraph: cloneGraph(baseGraph),
      nextSpines: baseSpines.map(cloneLiveSpineStroke),
      resultObjectIds: Array.from(selectedObjectIds),
      patch: buildCombinedGraphAndSpinesPatch(rawGlyph, baseGraph, baseSpines),
      changed: false,
    };
  }

  const minSpan = 6;
  const baseW = Math.max(1, initialBounds.width);
  const baseH = Math.max(1, initialBounds.height);
  const hasW = handle.includes('w');
  const hasE = handle.includes('e');
  const hasN = handle.includes('n');
  const hasS = handle.includes('s');

  const anchorX = hasW
    ? initialBounds.maxX
    : hasE
      ? initialBounds.minX
      : (initialBounds.minX + initialBounds.maxX) * 0.5;
  const anchorY = hasS
    ? initialBounds.maxY
    : hasN
      ? initialBounds.minY
      : (initialBounds.minY + initialBounds.maxY) * 0.5;

  let sx = 1;
  let sy = 1;

  if (hasE) {
    sx = Math.max(minSpan, pointerFontX - anchorX) / baseW;
  } else if (hasW) {
    sx = Math.max(minSpan, anchorX - pointerFontX) / baseW;
  }
  if (hasN) {
    sy = Math.max(minSpan, pointerFontY - anchorY) / baseH;
  } else if (hasS) {
    sy = Math.max(minSpan, anchorY - pointerFontY) / baseH;
  }

  const isCorner = (hasE || hasW) && (hasN || hasS);
  if (aspectLocked && isCorner) {
    const uniform = Math.abs(sx - 1) >= Math.abs(sy - 1) ? sx : sy;
    sx = uniform;
    sy = uniform;
  }

  sx = Math.max(0.05, Math.min(20, sx));
  sy = Math.max(0.05, Math.min(20, sy));
  const widthScale = Math.sqrt(sx * sy);

  const scalePt = (p: { x: number; y: number }) => ({
    x: round2(anchorX + (p.x - anchorX) * sx),
    y: round2(anchorY + (p.y - anchorY) * sy),
  });

  const nextSpines = baseSpines.map((sp) => {
    if (!selectedSpineIds.has(sp.id)) return cloneLiveSpineStroke(sp);
    const cloned = cloneLiveSpineStroke(sp);
    cloned.baseWidth = round2(Math.max(2, Math.min(500, cloned.baseWidth * widthScale)));
    cloned.nodes = cloned.nodes.map((n) => {
      const p = scalePt(n);
      return {
        ...n,
        x: p.x,
        y: p.y,
        handleIn: n.handleIn ? scalePt(n.handleIn) : null,
        handleOut: n.handleOut ? scalePt(n.handleOut) : null,
      };
    });
    cloned.widthStops = cloned.widthStops.map((st) => ({
      ...st,
      widthLeft: round2(Math.max(0.5, Math.min(500, st.widthLeft * widthScale))),
      widthRight: round2(Math.max(0.5, Math.min(500, st.widthRight * widthScale))),
    }));
    return cloned;
  });

  const nextContours = baseGraph.contours.map((c) => {
    const sid = c.layerMeta?.sourceSpineId;
    if (!selectedContourIds.has(c.id) && !(sid && selectedSpineIds.has(sid))) {
      return c;
    }
    return {
      ...c,
      nodes: c.nodes.map((n) => {
        const p = scalePt(n);
        return {
          ...n,
          x: p.x,
          y: p.y,
          handleIn: n.handleIn ? scalePt(n.handleIn) : null,
          handleOut: n.handleOut ? scalePt(n.handleOut) : null,
        };
      }),
    };
  });

  const nextGraph: EditableGlyphGraph = {
    contours: nextContours,
    pathEntryCount: nextContours.length,
  };

  const combined = buildCombinedPatchInternal(rawGlyph, nextGraph, nextSpines, {
    resyncSpineIds: resyncLiveSpines ? selectedSpineIds : undefined,
  });
  const resultObjectIds: string[] = [
    ...Array.from(selectedContourIds).map((cid) =>
      makeContourObjectId(combined.contourIdRemap.get(cid) ?? cid),
    ),
    ...Array.from(selectedSpineIds).map(makeSpineObjectId),
  ];

  return {
    nextGraph: combined.reindexedGraph,
    nextSpines,
    resultObjectIds,
    patch: combined.patch,
    changed: Math.abs(sx - 1) > 1e-4 || Math.abs(sy - 1) > 1e-4,
  };
}

/**
 * Mirrors selected manual contours and/or Live Spines horizontally or vertically around
 * their combined bounding box center, preserving CCW winding and calligraphic parity.
 */
export function flipCanvasObjects(params: {
  rawGlyph: GlyphDefinition;
  baseGraph: EditableGlyphGraph;
  baseSpines: readonly LiveSpineStroke[];
  selectedObjectIds: ReadonlySet<string>;
  axis: 'horizontal' | 'vertical';
}): CanvasObjectsMutationResult {
  const { rawGlyph, baseGraph, baseSpines, selectedObjectIds, axis } = params;
  const objects = extractCanvasSelectableObjects(baseGraph, baseSpines);
  const bounds = computeObjectsBoundingBox(objects, selectedObjectIds);
  const { selectedContourIds, selectedSpineIds } = resolveSelectedTargets(
    baseGraph,
    baseSpines,
    selectedObjectIds,
  );

  if (!bounds || (selectedContourIds.size === 0 && selectedSpineIds.size === 0)) {
    return {
      nextGraph: cloneGraph(baseGraph),
      nextSpines: baseSpines.map(cloneLiveSpineStroke),
      resultObjectIds: Array.from(selectedObjectIds),
      patch: buildCombinedGraphAndSpinesPatch(rawGlyph, baseGraph, baseSpines),
      changed: false,
    };
  }

  const cx = (bounds.minX + bounds.maxX) * 0.5;
  const cy = (bounds.minY + bounds.maxY) * 0.5;
  const mirrorPt = (p: { x: number; y: number }) =>
    axis === 'horizontal'
      ? { x: round2(2 * cx - p.x), y: round2(p.y) }
      : { x: round2(p.x), y: round2(2 * cy - p.y) };

  const mirrorAngle = (deg: number) => (((180 - deg) % 180) + 180) % 180;

  const nextSpines = baseSpines.map((sp) => {
    if (!selectedSpineIds.has(sp.id)) return cloneLiveSpineStroke(sp);
    const cloned = cloneLiveSpineStroke(sp);
    cloned.baseAngleDeg = round2(mirrorAngle(cloned.baseAngleDeg));
    cloned.nodes = cloned.nodes.map((n) => {
      const p = mirrorPt(n);
      return {
        ...n,
        x: p.x,
        y: p.y,
        handleIn: n.handleIn ? mirrorPt(n.handleIn) : null,
        handleOut: n.handleOut ? mirrorPt(n.handleOut) : null,
      };
    });
    cloned.widthStops = cloned.widthStops.map((st) => ({
      ...st,
      widthLeft: st.widthRight,
      widthRight: st.widthLeft,
      angleDeg: st.angleDeg !== undefined ? round2(mirrorAngle(st.angleDeg)) : undefined,
    }));
    return cloned;
  });

  const nextContours = baseGraph.contours.map((c) => {
    if (!selectedContourIds.has(c.id)) return c;
    const mirrored: EditableContour = {
      ...c,
      nodes: c.nodes.map((n) => {
        const p = mirrorPt(n);
        return {
          ...n,
          x: p.x,
          y: p.y,
          handleIn: n.handleIn ? mirrorPt(n.handleIn) : null,
          handleOut: n.handleOut ? mirrorPt(n.handleOut) : null,
        };
      }),
    };
    return reverseEditableContour(mirrored);
  });

  const nextGraph: EditableGlyphGraph = {
    contours: nextContours,
    pathEntryCount: nextContours.length,
  };

  const combined = buildCombinedPatchInternal(rawGlyph, nextGraph, nextSpines, {
    resyncSpineIds: selectedSpineIds,
  });
  return {
    nextGraph: combined.reindexedGraph,
    nextSpines,
    resultObjectIds: [
      ...Array.from(selectedContourIds).map((cid) =>
        makeContourObjectId(combined.contourIdRemap.get(cid) ?? cid),
      ),
      ...Array.from(selectedSpineIds).map(makeSpineObjectId),
    ],
    patch: combined.patch,
    changed: true,
  };
}
