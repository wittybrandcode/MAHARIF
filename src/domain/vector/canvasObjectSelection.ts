import {
  isContourLocked,
  isContourVisible,
} from '../glyphLayers';
import {
  buildEditableGraphFromGlyph,
  buildGlyphAssetForOutline,
  cloneGraph,
  serializeGraphToGlyphAssetUpdate,
  type EditableContour,
  type EditableGlyphGraph,
  type EditableNode,
} from '../nodeTool/nodeGraphCodec';
import type {
  BoundingBox,
  ContourLayerMeta,
  GlyphDefinition,
  LiveSpineStroke,
} from '../types';
import type { ScaleHandle } from '../workspaceEngine';
import {
  buildLiveSpineContours,
  cloneLiveSpineStroke,
} from './liveSpineEngine';
import {
  getGlyphLiveSpinesInFontSpace,
  transformLiveSpineToRawSpace,
  type GlyphLiveSpinePatch,
} from './liveSpineSync';
import {
  reverseEditableContour,
  round2,
} from './vectorShapesAndPen';

export interface CanvasSelectableObject {
  /** Stable logical ID: `"spine:<spineId>"` for Live Spines, `"contour:<contourId>"` for manual contours. */
  id: string;
  kind: 'spine' | 'contour';
  spineId?: string;
  contourIds: string[];
  name: string;
  visible: boolean;
  locked: boolean;
  exportable: boolean;
  bounds: BoundingBox;
  /** Combined SVG path `d` in Y-up font-unit coordinates for accurate hit-testing & selection outlines. */
  svgPathD: string;
}

export interface CanvasClipboardPayload {
  sourceGlyphId: string;
  contours: EditableContour[];
  spines: LiveSpineStroke[];
}

export interface CanvasObjectsMutationResult {
  nextGraph: EditableGlyphGraph;
  nextSpines: LiveSpineStroke[];
  resultObjectIds: string[];
  patch: GlyphLiveSpinePatch;
  changed: boolean;
}

export function makeSpineObjectId(spineId: string): string {
  return `spine:${spineId}`;
}

export function makeContourObjectId(contourId: string): string {
  return `contour:${contourId}`;
}

function contourToSvgPathD(contour: EditableContour): string {
  const nodes = contour.nodes;
  if (nodes.length === 0) return '';
  const parts: string[] = [`M ${round2(nodes[0].x)} ${round2(nodes[0].y)}`];
  const segCount = contour.closed ? nodes.length : nodes.length - 1;
  for (let i = 0; i < segCount; i += 1) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    const hasOut = Boolean(a.handleOut);
    const hasIn = Boolean(b.handleIn);
    if (!hasOut && !hasIn) {
      if (!(contour.closed && i === nodes.length - 1)) {
        parts.push(`L ${round2(b.x)} ${round2(b.y)}`);
      }
    } else {
      const p1 = a.handleOut ?? { x: a.x, y: a.y };
      const p2 = b.handleIn ?? { x: b.x, y: b.y };
      parts.push(
        `C ${round2(p1.x)} ${round2(p1.y)} ${round2(p2.x)} ${round2(p2.y)} ${round2(b.x)} ${round2(b.y)}`,
      );
    }
  }
  if (contour.closed) parts.push('Z');
  return parts.join(' ');
}

function computeContoursBounds(contours: readonly EditableContour[]): BoundingBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const include = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  for (const c of contours) {
    const n = c.nodes.length;
    if (n === 0) continue;
    for (let i = 0; i < n; i += 1) {
      const a = c.nodes[i];
      include(a.x, a.y);
      if (i < n - 1 || c.closed) {
        const b = c.nodes[(i + 1) % n];
        if (a.handleOut || b.handleIn) {
          const p0 = { x: a.x, y: a.y };
          const p1 = a.handleOut ?? p0;
          const p3 = { x: b.x, y: b.y };
          const p2 = b.handleIn ?? p3;
          // Sample 8 interior points so curved bounding boxes match visual ink accurately
          for (let k = 1; k < 8; k += 1) {
            const t = k / 8;
            const mt = 1 - t;
            const x =
              mt * mt * mt * p0.x +
              3 * mt * mt * t * p1.x +
              3 * mt * t * t * p2.x +
              t * t * t * p3.x;
            const y =
              mt * mt * mt * p0.y +
              3 * mt * mt * t * p1.y +
              3 * mt * t * t * p2.y +
              t * t * t * p3.y;
            include(x, y);
          }
        }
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
 * Extracts all logical selectable objects (Live Spines grouped by `sourceSpineId`,
 * plus individual manual contours) in Y-up font-unit coordinates.
 */
export function extractCanvasSelectableObjects(
  editableGraph: EditableGlyphGraph | null,
  fontLiveSpines: readonly LiveSpineStroke[],
): CanvasSelectableObject[] {
  if (!editableGraph || editableGraph.contours.length === 0) return [];

  const spineMap = new Map<string, LiveSpineStroke>();
  for (const sp of fontLiveSpines) {
    spineMap.set(sp.id, sp);
  }

  const spineContoursMap = new Map<string, EditableContour[]>();
  const orderedKeys: Array<{ kind: 'spine'; spineId: string } | { kind: 'contour'; contour: EditableContour; idx: number }> = [];

  for (let i = 0; i < editableGraph.contours.length; i += 1) {
    const contour = editableGraph.contours[i];
    const sourceSpineId = contour.layerMeta?.sourceSpineId;
    if (sourceSpineId && spineMap.has(sourceSpineId)) {
      if (!spineContoursMap.has(sourceSpineId)) {
        spineContoursMap.set(sourceSpineId, []);
        orderedKeys.push({ kind: 'spine', spineId: sourceSpineId });
      }
      spineContoursMap.get(sourceSpineId)!.push(contour);
    } else {
      orderedKeys.push({ kind: 'contour', contour, idx: i });
    }
  }

  const objects: CanvasSelectableObject[] = [];
  for (const entry of orderedKeys) {
    if (entry.kind === 'spine') {
      const spine = spineMap.get(entry.spineId)!;
      const contours = spineContoursMap.get(entry.spineId) ?? [];
      const bounds = computeContoursBounds(contours);
      if (!bounds) continue;
      objects.push({
        id: makeSpineObjectId(spine.id),
        kind: 'spine',
        spineId: spine.id,
        contourIds: contours.map((c) => c.id),
        name: spine.name,
        visible: spine.visible !== false && contours.some((c) => isContourVisible(c)),
        locked: Boolean(spine.locked) || contours.every((c) => isContourLocked(c)),
        exportable: spine.exportable !== false,
        bounds,
        svgPathD: contours.map(contourToSvgPathD).filter(Boolean).join(' '),
      });
    } else {
      const { contour, idx } = entry;
      const bounds = computeContoursBounds([contour]);
      if (!bounds) continue;
      objects.push({
        id: makeContourObjectId(contour.id),
        kind: 'contour',
        contourIds: [contour.id],
        name: contour.layerMeta?.name || `Contour ${idx + 1}`,
        visible: isContourVisible(contour),
        locked: isContourLocked(contour),
        exportable: contour.layerMeta ? contour.layerMeta.exportable !== false : true,
        bounds,
        svgPathD: contourToSvgPathD(contour),
      });
    }
  }

  return objects;
}

/**
 * Computes the union bounding box of the selected objects in font-unit coordinates.
 */
export function computeObjectsBoundingBox(
  objects: readonly CanvasSelectableObject[],
  selectedObjectIds: ReadonlySet<string>,
): BoundingBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const obj of objects) {
    if (!selectedObjectIds.has(obj.id) || !obj.visible) continue;
    if (obj.bounds.minX < minX) minX = obj.bounds.minX;
    if (obj.bounds.minY < minY) minY = obj.bounds.minY;
    if (obj.bounds.maxX > maxX) maxX = obj.bounds.maxX;
    if (obj.bounds.maxY > maxY) maxY = obj.bounds.maxY;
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
 * Returns IDs of all visible, unlocked objects whose bounding box intersects the marquee rectangle.
 */
export function selectObjectsInMarquee(
  objects: readonly CanvasSelectableObject[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): string[] {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);

  return objects
    .filter((obj) => {
      if (!obj.visible || obj.locked) return false;
      return !(
        obj.bounds.maxX < minX ||
        obj.bounds.minX > maxX ||
        obj.bounds.maxY < minY ||
        obj.bounds.minY > maxY
      );
    })
    .map((obj) => obj.id);
}

/**
 * Collects sibling-object alignment snap targets (left/center/right X and bottom/center/top Y)
 * from all UNSELECTED visible objects in the glyph for Illustrator/Figma-style smart alignment.
 */
export function collectSiblingObjectSnapGuides(
  objects: readonly CanvasSelectableObject[],
  selectedObjectIds: ReadonlySet<string>,
): { x: number[]; y: number[] } {
  const x: number[] = [];
  const y: number[] = [];
  for (const obj of objects) {
    if (!obj.visible || selectedObjectIds.has(obj.id)) continue;
    x.push(obj.bounds.minX, (obj.bounds.minX + obj.bounds.maxX) * 0.5, obj.bounds.maxX);
    y.push(obj.bounds.minY, (obj.bounds.minY + obj.bounds.maxY) * 0.5, obj.bounds.maxY);
  }
  return { x, y };
}

function translateNode(node: EditableNode, dx: number, dy: number): EditableNode {
  return {
    ...node,
    x: round2(node.x + dx),
    y: round2(node.y + dy),
    handleIn: node.handleIn
      ? { x: round2(node.handleIn.x + dx), y: round2(node.handleIn.y + dy) }
      : null,
    handleOut: node.handleOut
      ? { x: round2(node.handleOut.x + dx), y: round2(node.handleOut.y + dy) }
      : null,
  };
}

function translateContour(contour: EditableContour, dx: number, dy: number): EditableContour {
  return {
    ...contour,
    nodes: contour.nodes.map((n) => translateNode(n, dx, dy)),
  };
}

function translateLiveSpine(spine: LiveSpineStroke, dx: number, dy: number): LiveSpineStroke {
  const cloned = cloneLiveSpineStroke(spine);
  cloned.nodes = cloned.nodes.map((n) => ({
    ...n,
    x: round2(n.x + dx),
    y: round2(n.y + dy),
    handleIn: n.handleIn
      ? { x: round2(n.handleIn.x + dx), y: round2(n.handleIn.y + dy) }
      : null,
    handleOut: n.handleOut
      ? { x: round2(n.handleOut.x + dx), y: round2(n.handleOut.y + dy) }
      : null,
  }));
  return cloned;
}

function cloneContourWithFreshIds(
  contour: EditableContour,
  dx: number,
  dy: number,
  nextPathIndex: number,
  stamp: string,
  overrideSourceSpineId?: string,
  overrideName?: string,
): EditableContour {
  const newContourId = `contour_${nextPathIndex}_0`;
  const baseMeta: ContourLayerMeta = contour.layerMeta
    ? { ...contour.layerMeta }
    : {
        id: `layer_${stamp}_${nextPathIndex}`,
        name: `Contour ${nextPathIndex + 1}`,
        visible: true,
        locked: false,
        exportable: true,
      };
  const nextMeta: ContourLayerMeta = {
    ...baseMeta,
    id: `layer_${stamp}_${nextPathIndex}`,
    name: overrideName ?? (baseMeta.name.endsWith(' Copy') ? baseMeta.name : `${baseMeta.name} Copy`),
    locked: false,
    visible: true,
    sourceSpineId: overrideSourceSpineId,
  };
  return {
    ...contour,
    id: newContourId,
    pathIndex: nextPathIndex,
    subpathIndex: 0,
    layerMeta: nextMeta,
    nodes: contour.nodes.map((n, idx) => ({
      ...translateNode(n, dx, dy),
      id: `c${nextPathIndex}_0_n${idx}`,
    })),
  };
}

function cloneLiveSpineWithFreshIds(
  spine: LiveSpineStroke,
  dx: number,
  dy: number,
  stamp: string,
  copyIndex: number,
): LiveSpineStroke {
  const newId = `spine_${stamp}_${copyIndex}`;
  const moved = translateLiveSpine(spine, dx, dy);
  return {
    ...moved,
    id: newId,
    name: moved.name.endsWith(' Copy') ? moved.name : `${moved.name} Copy`,
    locked: false,
    visible: true,
    nodes: moved.nodes.map((n, idx) => ({
      ...n,
      id: `${newId}_n${idx}`,
    })),
    widthStops: moved.widthStops.map((st, idx) => ({
      ...st,
      id: `${newId}_ws${idx}`,
    })),
  };
}

interface CombinedPatchInternalResult {
  patch: GlyphLiveSpinePatch;
  reindexedGraph: EditableGlyphGraph;
  /** Maps pre-reindex `contour.id` -> canonical post-parse `contour_${idx}_0` ID. */
  contourIdRemap: Map<string, string>;
}

function buildCombinedPatchInternal(
  rawGlyph: GlyphDefinition,
  fontGraph: EditableGlyphGraph,
  fontSpines: readonly LiveSpineStroke[],
  options?: { resyncSpineIds?: ReadonlySet<string> },
): CombinedPatchInternalResult {
  let finalContours: EditableContour[] = fontGraph.contours.map((c) => ({
    ...c,
    nodes: c.nodes.map((n) => ({
      ...n,
      handleIn: n.handleIn ? { ...n.handleIn } : null,
      handleOut: n.handleOut ? { ...n.handleOut } : null,
    })),
    layerMeta: c.layerMeta ? { ...c.layerMeta } : undefined,
  }));

  if (options?.resyncSpineIds && options.resyncSpineIds.size > 0) {
    const resyncSet = options.resyncSpineIds;
    const spineById = new Map(fontSpines.map((s) => [s.id, s]));
    const rebuilt: EditableContour[] = [];
    const emittedSpines = new Set<string>();

    for (const c of finalContours) {
      const sid = c.layerMeta?.sourceSpineId;
      if (sid && resyncSet.has(sid)) {
        if (!emittedSpines.has(sid)) {
          emittedSpines.add(sid);
          const sp = spineById.get(sid);
          if (sp) {
            rebuilt.push(...buildLiveSpineContours(sp, rebuilt.length));
          }
        }
      } else {
        rebuilt.push(c);
      }
    }
    for (const sid of resyncSet) {
      if (!emittedSpines.has(sid)) {
        const sp = spineById.get(sid);
        if (sp) {
          rebuilt.push(...buildLiveSpineContours(sp, rebuilt.length));
        }
      }
    }
    finalContours = rebuilt;
  }

  const contourIdRemap = new Map<string, string>();
  const reindexed: EditableContour[] = finalContours
    .filter((c) => c.nodes.length > 0)
    .map((c, idx) => {
      const canonicalId = `contour_${idx}_0`;
      contourIdRemap.set(c.id, canonicalId);
      return {
        ...c,
        id: canonicalId,
        pathIndex: idx,
        subpathIndex: 0,
      };
    });

  const reindexedGraph: EditableGlyphGraph = {
    contours: reindexed,
    pathEntryCount: reindexed.length,
  };

  const update = serializeGraphToGlyphAssetUpdate(reindexedGraph, rawGlyph);
  const rawSpines = fontSpines.map((sp) => transformLiveSpineToRawSpace(sp, rawGlyph.metrics));
  const hasComponents = Boolean(rawGlyph.components && rawGlyph.components.length > 0);

  return {
    reindexedGraph,
    contourIdRemap,
    patch: {
      status:
        reindexed.length === 0 && !hasComponents
          ? 'empty'
          : rawGlyph.status === 'empty' && reindexed.length > 0
            ? 'imported'
            : rawGlyph.status,
      asset: buildGlyphAssetForOutline(
        rawGlyph,
        update.normalizedPathData,
        update.boundsInFontUnits,
        update.cornerNodeKeys,
        update.contourMetadata ?? null,
        rawSpines.length > 0 ? rawSpines : null,
      ),
      metrics: update.metrics,
    },
  };
}

/**
 * Serializes a combined font-unit `EditableGlyphGraph` and font-unit `LiveSpineStroke[]`
 * back into a single atomic `GlyphLiveSpinePatch`.
 * Optionally re-expands contours for `resyncSpineIds` (used after non-rigid scale/flip of Live Spines).
 */
export function buildCombinedGraphAndSpinesPatch(
  rawGlyph: GlyphDefinition,
  fontGraph: EditableGlyphGraph,
  fontSpines: readonly LiveSpineStroke[],
  options?: { resyncSpineIds?: ReadonlySet<string> },
): GlyphLiveSpinePatch {
  return buildCombinedPatchInternal(rawGlyph, fontGraph, fontSpines, options).patch;
}

function resolveSelectedTargets(
  baseGraph: EditableGlyphGraph,
  baseSpines: readonly LiveSpineStroke[],
  selectedObjectIds: ReadonlySet<string>,
): { selectedContourIds: Set<string>; selectedSpineIds: Set<string> } {
  const selectedContourIds = new Set<string>();
  const selectedSpineIds = new Set<string>();
  const spineById = new Map(baseSpines.map((s) => [s.id, s]));

  for (const objId of selectedObjectIds) {
    if (objId.startsWith('spine:')) {
      const sid = objId.slice('spine:'.length);
      const sp = spineById.get(sid);
      if (sp && !sp.locked && sp.visible !== false) {
        selectedSpineIds.add(sid);
      }
    } else if (objId.startsWith('contour:')) {
      const cid = objId.slice('contour:'.length);
      const contour = baseGraph.contours.find((c) => c.id === cid);
      if (contour && isContourVisible(contour) && !isContourLocked(contour)) {
        if (contour.layerMeta?.sourceSpineId && spineById.has(contour.layerMeta.sourceSpineId)) {
          const sp = spineById.get(contour.layerMeta.sourceSpineId)!;
          if (!sp.locked && sp.visible !== false) {
            selectedSpineIds.add(sp.id);
          }
        } else {
          selectedContourIds.add(cid);
        }
      }
    }
  }

  return { selectedContourIds, selectedSpineIds };
}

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

  // Duplicate mode: keep originals untouched and append translated clones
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
    // Reflection flips winding orientation -> reverse to preserve CCW fill / CW hole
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
