import {
  buildDrawnGlyphPatch,
  buildEditableGraphFromGlyph,
  cloneGraph,
  type EditableContour,
  type EditableGlyphGraph,
} from './nodeTool/nodeGraphCodec';
import {
  parseSubpaths,
  serializeSubpaths,
} from './pathGeometry';
import type {
  ContourLayerMeta,
  GlyphBackgroundLayer,
  GlyphDefinition,
} from './types';

export interface ContourWindingInfo {
  orientation: 'cw' | 'ccw';
  role: 'fill' | 'hole';
  area: number;
}

export interface VisibleOutlineBuckets {
  /** Visible, exportable printable contours (raw asset coordinates). */
  solidPathData: string[];
  /** Visible, non-exportable construction/helper contours (raw asset coordinates). */
  constructionPathData: string[];
  /** True when at least one visible contour exists and all visible contours are locked. */
  allVisibleLocked: boolean;
  /** Count of hidden contours. */
  hiddenCount: number;
  /** Count of locked contours. */
  lockedCount: number;
  /** Count of construction (non-exportable) contours. */
  constructionCount: number;
}

export function createDefaultContourLayerMeta(
  index: number,
  fallbackId?: string,
): ContourLayerMeta {
  return {
    id: fallbackId || `layer_c_${index + 1}`,
    name: `Contour ${index + 1}`,
    visible: true,
    locked: false,
    exportable: true,
  };
}

export function getContourLayerMeta(
  contour: EditableContour,
  index: number,
): ContourLayerMeta {
  if (contour.layerMeta) {
    return contour.layerMeta;
  }
  return createDefaultContourLayerMeta(index, contour.id);
}

export function isContourVisible(contour: EditableContour): boolean {
  return contour.layerMeta ? contour.layerMeta.visible !== false : true;
}

export function isContourLocked(contour: EditableContour): boolean {
  return Boolean(contour.layerMeta?.locked);
}

export function isContourExportable(contour: EditableContour): boolean {
  return contour.layerMeta ? contour.layerMeta.exportable !== false : true;
}

export function isContourEditable(contour: EditableContour): boolean {
  return isContourVisible(contour) && !isContourLocked(contour);
}

/**
 * Computes whether a contour's winding follows MAHARIF's OpenType CFF convention
 * in Y-up font coordinates: counter-clockwise (CCW, signedArea > 0) = outer fill,
 * clockwise (CW, signedArea < 0) = inner hole / counter.
 */
export function computeContourWindingInfo(contour: EditableContour): ContourWindingInfo {
  if (contour.nodes.length < 3) {
    return { orientation: 'ccw', role: 'fill', area: 0 };
  }
  let signed2 = 0;
  const n = contour.nodes.length;
  for (let i = 0; i < n; i += 1) {
    const a = contour.nodes[i];
    const b = contour.nodes[(i + 1) % n];
    signed2 += a.x * b.y - b.x * a.y;
  }
  const area = signed2 / 2;
  // In Y-up OpenType CFF coordinates: positive signed area = CCW (outer fill), negative = CW (hole)
  const orientation: 'cw' | 'ccw' = area >= 0 ? 'ccw' : 'cw';
  return {
    orientation,
    role: orientation === 'ccw' ? 'fill' : 'hole',
    area: Math.abs(area),
  };
}

/**
 * Returns raw normalized SVG path strings containing ONLY contours whose `exportable`
 * flag is true (default). Construction/helper contours (`exportable === false`) are
 * cleanly omitted before font compilation without mutating the editable glyph asset.
 */
export function getExportableGlyphPathData(glyph: GlyphDefinition): string[] {
  if (!glyph.asset || glyph.asset.normalizedPathData.length === 0) return [];
  const metaList = glyph.asset.contourMetadata;
  if (!metaList || metaList.length === 0 || metaList.every((m) => m.exportable !== false)) {
    return [...glyph.asset.normalizedPathData];
  }

  const out: string[] = [];
  let flatIdx = 0;
  for (const d of glyph.asset.normalizedPathData) {
    const subpaths = parseSubpaths(d);
    const kept = [];
    for (const sp of subpaths) {
      const meta = metaList[flatIdx];
      flatIdx += 1;
      if (!meta || meta.exportable !== false) {
        kept.push(sp);
      }
    }
    if (kept.length > 0) {
      const serialized = serializeSubpaths(kept).trim();
      if (serialized) out.push(serialized);
    }
  }
  return out;
}

/**
 * Returns true if any contour in the glyph is marked as non-exportable construction geometry.
 */
export function glyphHasNonExportableContours(glyph: GlyphDefinition): boolean {
  return Boolean(
    glyph.asset?.contourMetadata?.some((meta) => meta.exportable === false),
  );
}

/**
 * Splits a glyph's raw `normalizedPathData` into visible printable contours vs visible
 * construction contours for canvas rendering, respecting per-contour `visible`, `locked`,
 * and `exportable` metadata.
 */
export function getVisibleGlyphOutlineBuckets(
  glyph: GlyphDefinition,
  excludeSourceSpineId?: string | null,
): VisibleOutlineBuckets {
  if (!glyph.asset || glyph.asset.normalizedPathData.length === 0) {
    return {
      solidPathData: [],
      constructionPathData: [],
      allVisibleLocked: false,
      hiddenCount: 0,
      lockedCount: 0,
      constructionCount: 0,
    };
  }

  const metaList = glyph.asset.contourMetadata;
  if (!metaList || metaList.length === 0) {
    return {
      solidPathData: [...glyph.asset.normalizedPathData],
      constructionPathData: [],
      allVisibleLocked: false,
      hiddenCount: 0,
      lockedCount: 0,
      constructionCount: 0,
    };
  }

  const solidPathData: string[] = [];
  const constructionPathData: string[] = [];
  let flatIdx = 0;
  let visibleCount = 0;
  let visibleLockedCount = 0;
  let hiddenCount = 0;
  let lockedCount = 0;
  let constructionCount = 0;

  for (const d of glyph.asset.normalizedPathData) {
    const subpaths = parseSubpaths(d);
    const solidSubpaths = [];
    const constructionSubpaths = [];
    for (const sp of subpaths) {
      const meta = metaList[flatIdx];
      flatIdx += 1;
      const visible = meta ? meta.visible !== false : true;
      const locked = Boolean(meta?.locked);
      const exportable = meta ? meta.exportable !== false : true;
      if (locked) lockedCount += 1;
      if (!exportable) constructionCount += 1;
      if (!visible) {
        hiddenCount += 1;
        continue;
      }
      if (excludeSourceSpineId && meta?.sourceSpineId === excludeSourceSpineId) {
        continue;
      }
      visibleCount += 1;
      if (locked) visibleLockedCount += 1;
      if (exportable) {
        solidSubpaths.push(sp);
      } else {
        constructionSubpaths.push(sp);
      }
    }
    if (solidSubpaths.length > 0) {
      const s = serializeSubpaths(solidSubpaths).trim();
      if (s) solidPathData.push(s);
    }
    if (constructionSubpaths.length > 0) {
      const s = serializeSubpaths(constructionSubpaths).trim();
      if (s) constructionPathData.push(s);
    }
  }

  return {
    solidPathData,
    constructionPathData,
    allVisibleLocked: visibleCount > 0 && visibleLockedCount === visibleCount,
    hiddenCount,
    lockedCount,
    constructionCount,
  };
}

/**
 * Updates metadata (`name`, `visible`, `locked`, `exportable`) for a single contour in a graph.
 */
export function updateContourLayerMetaInGraph(
  graph: EditableGlyphGraph,
  contourId: string,
  patch: Partial<Pick<ContourLayerMeta, 'name' | 'visible' | 'locked' | 'exportable'>>,
): EditableGlyphGraph {
  const next = cloneGraph(graph);
  next.contours = next.contours.map((contour, idx) => {
    if (contour.id !== contourId) return contour;
    const base = getContourLayerMeta(contour, idx);
    return {
      ...contour,
      layerMeta: {
        ...base,
        ...patch,
      },
    };
  });
  return next;
}

/**
 * Toggles Solo/Isolate mode on `contourId`: if any other contour is currently visible,
 * hides all others and ensures `contourId` is visible; if `contourId` is already the only
 * visible contour, restores visibility for all contours.
 */
export function soloContourInGraph(
  graph: EditableGlyphGraph,
  contourId: string,
): EditableGlyphGraph {
  if (graph.contours.length <= 1) return graph;
  const targetExists = graph.contours.some((c) => c.id === contourId);
  if (!targetExists) return graph;

  const isAlreadySolo = graph.contours.every((c, idx) => {
    const vis = getContourLayerMeta(c, idx).visible;
    return c.id === contourId ? vis : !vis;
  });

  const next = cloneGraph(graph);
  next.contours = next.contours.map((contour, idx) => {
    const base = getContourLayerMeta(contour, idx);
    return {
      ...contour,
      layerMeta: {
        ...base,
        visible: isAlreadySolo ? true : contour.id === contourId,
      },
    };
  });
  return next;
}

/**
 * Shows all contours or unlocks all contours in one pass.
 */
export function batchUpdateContourLayersInGraph(
  graph: EditableGlyphGraph,
  patch: Partial<Pick<ContourLayerMeta, 'visible' | 'locked' | 'exportable'>>,
): EditableGlyphGraph {
  const next = cloneGraph(graph);
  next.contours = next.contours.map((contour, idx) => ({
    ...contour,
    layerMeta: {
      ...getContourLayerMeta(contour, idx),
      ...patch,
    },
  }));
  return next;
}

/**
 * Reorders a contour up (`direction = -1`) or down (`direction = 1`) in contour order,
 * assigning normalized sequential `pathIndex` values so the new order persists on serialization.
 */
export function reorderContourInGraph(
  graph: EditableGlyphGraph,
  contourId: string,
  direction: -1 | 1,
): EditableGlyphGraph {
  const idx = graph.contours.findIndex((c) => c.id === contourId);
  if (idx < 0) return graph;
  const targetIdx = idx + direction;
  if (targetIdx < 0 || targetIdx >= graph.contours.length) return graph;
  return moveContourToIndexInGraph(graph, contourId, targetIdx);
}

/**
 * Moves a contour directly to any target index `[0 .. contours.length - 1]` (used by
 * Layers drag-and-drop reordering), normalizing sequential `pathIndex` values so the
 * new order persists identically on serialization.
 */
export function moveContourToIndexInGraph(
  graph: EditableGlyphGraph,
  sourceContourId: string,
  targetIndex: number,
): EditableGlyphGraph {
  const fromIdx = graph.contours.findIndex((c) => c.id === sourceContourId);
  if (fromIdx < 0) return graph;
  const clampedTarget = Math.max(0, Math.min(graph.contours.length - 1, Math.round(targetIndex)));
  if (clampedTarget === fromIdx) return graph;

  const next = cloneGraph(graph);
  const [moved] = next.contours.splice(fromIdx, 1);
  next.contours.splice(clampedTarget, 0, moved);
  next.contours = next.contours.map((c, i) => ({
    ...c,
    pathIndex: i,
    subpathIndex: 0,
  }));
  next.pathEntryCount = next.contours.length;
  return next;
}

/**
 * Assigns an optional flat `groupId` and `groupName` to the specified contours without
 * altering contour geometry or forcing nested folder hierarchy for ungrouped contours.
 */
export function groupContoursInGraph(
  graph: EditableGlyphGraph,
  contourIds: readonly string[],
  groupName = 'Group',
): { graph: EditableGlyphGraph; groupId: string | null } {
  const targetSet = new Set(contourIds);
  const matchingCount = graph.contours.filter((c) => targetSet.has(c.id)).length;
  if (matchingCount < 2) {
    return { graph, groupId: null };
  }

  const groupId = `grp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const cleanName = groupName.trim() || 'Group';
  const next = cloneGraph(graph);
  next.contours = next.contours.map((contour, idx) => {
    if (!targetSet.has(contour.id)) return contour;
    const base = getContourLayerMeta(contour, idx);
    return {
      ...contour,
      layerMeta: {
        ...base,
        groupId,
        groupName: cleanName,
      },
    };
  });
  return { graph: next, groupId };
}

/**
 * Removes group assignment from all contours belonging to `groupId`, restoring them to
 * flat ungrouped rows.
 */
export function ungroupContoursInGraph(
  graph: EditableGlyphGraph,
  groupId: string,
): EditableGlyphGraph {
  const hasGroup = graph.contours.some((c) => c.layerMeta?.groupId === groupId);
  if (!hasGroup) return graph;

  const next = cloneGraph(graph);
  next.contours = next.contours.map((contour, idx) => {
    if (contour.layerMeta?.groupId !== groupId) return contour;
    const base = getContourLayerMeta(contour, idx);
    const { groupId: _removedId, groupName: _removedName, ...rest } = base;
    return {
      ...contour,
      layerMeta: rest,
    };
  });
  return next;
}

/**
 * Renames an existing contour group across all its member contours.
 */
export function renameContourGroupInGraph(
  graph: EditableGlyphGraph,
  groupId: string,
  groupName: string,
): EditableGlyphGraph {
  const cleanName = groupName.trim();
  if (!cleanName) return graph;
  const next = cloneGraph(graph);
  next.contours = next.contours.map((contour, idx) => {
    if (contour.layerMeta?.groupId !== groupId) return contour;
    const base = getContourLayerMeta(contour, idx);
    return {
      ...contour,
      layerMeta: {
        ...base,
        groupName: cleanName,
      },
    };
  });
  return next;
}

/**
 * Reverses the winding order of a single contour in-place (swapping node order and handleIn/handleOut).
 */
export function reverseSingleContourInGraph(
  graph: EditableGlyphGraph,
  contourId: string,
): EditableGlyphGraph {
  const idx = graph.contours.findIndex((c) => c.id === contourId);
  if (idx < 0) return graph;
  const next = cloneGraph(graph);
  const target = next.contours[idx];
  if (target.nodes.length < 2) return graph;

  const reversedNodes = [...target.nodes].reverse().map((node) => ({
    ...node,
    handleIn: node.handleOut ? { ...node.handleOut } : null,
    handleOut: node.handleIn ? { ...node.handleIn } : null,
  }));
  next.contours[idx] = {
    ...target,
    nodes: reversedNodes,
  };
  return next;
}

/**
 * Duplicates a single contour with a small font-unit offset, cloning its layer metadata with a fresh ID/name.
 */
export function duplicateSingleContourInGraph(
  graph: EditableGlyphGraph,
  contourId: string,
  offset: { x: number; y: number } = { x: 40, y: 0 },
): { graph: EditableGlyphGraph; duplicatedNodeIds: string[]; duplicatedContourId: string | null } {
  const idx = graph.contours.findIndex((c) => c.id === contourId);
  if (idx < 0) {
    return { graph, duplicatedNodeIds: [], duplicatedContourId: null };
  }
  const next = cloneGraph(graph);
  const source = next.contours[idx];
  const sourceMeta = getContourLayerMeta(source, idx);
  const newPathIdx = next.contours.length;
  const newContourId = `contour_${newPathIdx}_0`;
  const newNodes = source.nodes.map((node, nIdx) => ({
    ...node,
    id: `c${newPathIdx}_0_n${nIdx}`,
    x: node.x + offset.x,
    y: node.y + offset.y,
    handleIn: node.handleIn
      ? { x: node.handleIn.x + offset.x, y: node.handleIn.y + offset.y }
      : null,
    handleOut: node.handleOut
      ? { x: node.handleOut.x + offset.x, y: node.handleOut.y + offset.y }
      : null,
  }));
  const clonedContour: EditableContour = {
    ...source,
    id: newContourId,
    pathIndex: newPathIdx,
    subpathIndex: 0,
    nodes: newNodes,
    layerMeta: {
      ...sourceMeta,
      id: `layer_${Date.now().toString(36)}_${newPathIdx}`,
      name: `${sourceMeta.name} Copy`,
      locked: false,
      visible: true,
    },
  };
  next.contours.push(clonedContour);
  next.pathEntryCount = next.contours.length;
  return {
    graph: next,
    duplicatedNodeIds: newNodes.map((n) => n.id),
    duplicatedContourId: newContourId,
  };
}

/**
 * Deletes a single contour by ID (preserving remaining contours' metadata).
 */
export function deleteSingleContourInGraph(
  graph: EditableGlyphGraph,
  contourId: string,
): EditableGlyphGraph {
  if (!graph.contours.some((c) => c.id === contourId)) return graph;
  const next = cloneGraph(graph);
  next.contours = next.contours
    .filter((c) => c.id !== contourId)
    .map((c, i) => ({
      ...c,
      pathIndex: i,
      subpathIndex: 0,
    }));
  next.pathEntryCount = next.contours.length;
  return next;
}

/**
 * Copies the current foreground glyph outline (in Y-up font-space coordinates) into the
 * glyph's non-exportable Background Sketch Layer.
 */
export function copyForegroundToBackground(
  glyph: GlyphDefinition,
): GlyphBackgroundLayer | null {
  if (!glyph.asset || glyph.asset.normalizedPathData.length === 0) return null;
  const graph = buildEditableGraphFromGlyph(glyph);
  if (graph.contours.length === 0) return null;

  // Serialize in font units (identity transform) so background stays aligned even if foreground metrics shift
  const fontUnitGlyph: GlyphDefinition = {
    ...glyph,
    metrics: {
      ...glyph.metrics,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
    },
  };
  const patch = buildDrawnGlyphPatch(graph, fontUnitGlyph);
  const pathData = patch.asset?.normalizedPathData ?? [];
  if (pathData.length === 0) return null;

  return {
    pathData,
    visible: true,
    opacity: glyph.backgroundLayer?.opacity ?? 0.32,
    tracingImage: glyph.backgroundLayer?.tracingImage
      ? { ...glyph.backgroundLayer.tracingImage }
      : undefined,
  };
}

/**
 * Swaps the glyph's foreground outline with its Background Sketch Layer,
 * normalizing foreground transform offsets/scales to identity so geometry matches 1:1.
 */
export function swapForegroundAndBackground(
  glyph: GlyphDefinition,
): Partial<GlyphDefinition> | null {
  const bg = glyph.backgroundLayer;
  if (!bg || bg.pathData.length === 0) return null;

  const nextBg = copyForegroundToBackground(glyph);

  // Build an identity-metric glyph from background paths to compute exact bounds & bearings
  const tempGlyph: GlyphDefinition = {
    ...glyph,
    asset: {
      id: glyph.asset?.id ?? `asset_bgswap_${Date.now().toString(36)}`,
      originalFilename: glyph.asset?.originalFilename ?? `${glyph.productionName}.svg`,
      importedAt: glyph.asset?.importedAt ?? new Date().toISOString(),
      rawSvg: glyph.asset?.rawSvg ?? '',
      normalizedPathData: [...bg.pathData],
      fillRule: 'nonzero',
      viewBox: glyph.asset?.viewBox ?? { x: 0, y: 0, width: 1000, height: 1000 },
      boundsInFontUnits: glyph.asset?.boundsInFontUnits ?? {
        minX: 0,
        minY: 0,
        maxX: 0,
        maxY: 0,
        width: 0,
        height: 0,
      },
      warnings: [],
    },
    metrics: {
      ...glyph.metrics,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
    },
  };
  const graphFromBg = buildEditableGraphFromGlyph(tempGlyph);
  const fgPatch = buildDrawnGlyphPatch(graphFromBg, tempGlyph);

  return {
    ...fgPatch,
    backgroundLayer: nextBg ?? {
      pathData: [],
      visible: bg.visible,
      opacity: bg.opacity,
      tracingImage: bg.tracingImage ? { ...bg.tracingImage } : undefined,
    },
  };
}

/**
 * Helper to compute winding orientation directly from raw subpath string.
 */
export function getSubpathWindingRole(pathD: string): 'fill' | 'hole' {
  const subpaths = parseSubpaths(pathD);
  if (subpaths.length === 0) return 'fill';
  const sp = subpaths[0];
  const pts: Array<{ x: number; y: number }> = [{ x: sp.startX, y: sp.startY }];
  for (const seg of sp.segments) {
    pts.push({ x: seg.x, y: seg.y });
  }
  let signed2 = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    signed2 += a.x * b.y - b.x * a.y;
  }
  return signed2 >= 0 ? 'fill' : 'hole';
}
