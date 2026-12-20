import { isContourLocked, isContourVisible } from '../../glyphLayers';
import {
  buildGlyphAssetForOutline,
  serializeGraphToGlyphAssetUpdate,
  type EditableContour,
  type EditableGlyphGraph,
  type EditableNode,
} from '../../nodeTool/nodeGraphCodec';
import type {
  ContourLayerMeta,
  GlyphDefinition,
  LiveSpineStroke,
} from '../../types';
import {
  buildLiveSpineContours,
  cloneLiveSpineStroke,
} from '../liveSpineEngine';
import {
  transformLiveSpineToRawSpace,
  type GlyphLiveSpinePatch,
} from '../liveSpineSync';
import { round2 } from '../vectorShapesAndPen';

export function translateNode(node: EditableNode, dx: number, dy: number): EditableNode {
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

export function translateContour(contour: EditableContour, dx: number, dy: number): EditableContour {
  return {
    ...contour,
    nodes: contour.nodes.map((n) => translateNode(n, dx, dy)),
  };
}

export function translateLiveSpine(
  spine: LiveSpineStroke,
  dx: number,
  dy: number,
): LiveSpineStroke {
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

export function cloneContourWithFreshIds(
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

export function cloneLiveSpineWithFreshIds(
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

export interface CombinedPatchInternalResult {
  patch: GlyphLiveSpinePatch;
  reindexedGraph: EditableGlyphGraph;
  /** Maps pre-reindex `contour.id` -> canonical post-parse `contour_${idx}_0` ID. */
  contourIdRemap: Map<string, string>;
}

export function buildCombinedPatchInternal(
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

export function resolveSelectedTargets(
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
