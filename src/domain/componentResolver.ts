import { calculateRightSideBearing } from './fontUnits';
import {
  parseSubpaths,
  reverseSubpath,
  serializeSubpaths,
  type ParsedSubpath,
  type PathSegment,
} from './pathGeometry';
import type {
  BoundingBox,
  GlyphDefinition,
  GlyphMetrics,
  GlyphStatus,
} from './types';
import { getExportableGlyphPathData } from './glyphLayers';
import { convertEvenOddPathsToNonZero } from './vector/vectorBooleanOps';

const MAX_COMPONENT_DEPTH = 8;

export interface ResolvedComponentLayer {
  componentId: string;
  sourceGlyphId: string;
  sourceProductionName: string;
  fillRule: 'nonzero' | 'evenodd';
  pathData: string[];
  bounds: BoundingBox | null;
  locked: boolean;
  visible: boolean;
  order: number;
  brokenSource: boolean;
  cycleBlocked: boolean;
}

export interface CompositeResolutionResult {
  /** Own outline paths already transformed into Y-up font units (`glyph.metrics`). */
  ownFontUnitPaths: string[];
  /** Own outline fillRule. */
  ownFillRule: 'nonzero' | 'evenodd';
  /** Individual component layers already transformed recursively into Y-up font units. */
  layers: ResolvedComponentLayer[];
  /** Combined Y-up font-unit paths (own artwork first, then ordered component layers). */
  allFontUnitPaths: string[];
  /** True when any referenced component's source glyph is missing or empty. */
  hasBrokenSource: boolean;
  /** True when resolving encountered a cycle in the component graph. */
  hasCycle: boolean;
  /** True if any layer (own or component) uses SVG fill-rule="evenodd". */
  hasEvenOddLayer: boolean;
}

export function buildGlyphLookupMap(
  glyphs: readonly GlyphDefinition[],
): Map<string, GlyphDefinition> {
  return new Map(glyphs.map((g) => [g.id, g]));
}

export function glyphHasOwnArtwork(glyph: GlyphDefinition | null | undefined): boolean {
  return Boolean(glyph?.asset && glyph.asset.normalizedPathData.length > 0);
}

export function glyphHasComponents(glyph: GlyphDefinition | null | undefined): boolean {
  return Boolean(glyph?.components && glyph.components.length > 0);
}

/**
 * Returns true if the glyph has its own SVG artwork OR resolves at least one
 * non-empty linked component outline. When `glyphsById` is omitted, checks own artwork
 * OR presence of linked component refs.
 */
export function glyphHasResolvedArtwork(
  glyph: GlyphDefinition | null | undefined,
  glyphsById?: ReadonlyMap<string, GlyphDefinition>,
): boolean {
  if (!glyph) return false;
  if (glyphHasOwnArtwork(glyph)) return true;
  const comps = glyph.components ?? [];
  if (comps.length === 0) return false;
  if (!glyphsById) return true;

  const visited = new Set<string>([glyph.id]);
  const stack = [...comps.map((c) => c.sourceGlyphId)];
  while (stack.length > 0) {
    const srcId = stack.pop()!;
    if (visited.has(srcId)) continue;
    visited.add(srcId);
    const src = glyphsById.get(srcId);
    if (!src) continue;
    if (glyphHasOwnArtwork(src)) return true;
    for (const child of src.components ?? []) {
      stack.push(child.sourceGlyphId);
    }
  }
  return false;
}

/**
 * Checks whether adding `candidateSourceGlyphId` as a component inside `targetGlyphId`
 * would introduce a direct self-reference or transitive cycle (`A -> B -> ... -> A`).
 */
export function detectComponentCycle(
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  targetGlyphId: string,
  candidateSourceGlyphId: string,
): boolean {
  if (targetGlyphId === candidateSourceGlyphId) return true;

  const visited = new Set<string>();
  const stack: string[] = [candidateSourceGlyphId];

  while (stack.length > 0) {
    const currentId = stack.pop()!;
    if (currentId === targetGlyphId) return true;
    if (visited.has(currentId)) continue;
    visited.add(currentId);

    const current = glyphsById.get(currentId);
    if (!current?.components) continue;
    for (const comp of current.components) {
      if (!visited.has(comp.sourceGlyphId)) {
        stack.push(comp.sourceGlyphId);
      }
    }
  }

  return false;
}

/**
 * Detects whether a glyph participates in any cycle already present in its component graph
 * (for example from a hand-edited JSON archive).
 */
export function glyphHasComponentCycle(
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  glyphId: string,
): boolean {
  const glyph = glyphsById.get(glyphId);
  if (!glyph?.components || glyph.components.length === 0) return false;
  return glyph.components.some((comp) =>
    detectComponentCycle(glyphsById, glyphId, comp.sourceGlyphId),
  );
}

/**
 * Returns direct dependents whose `components` list references `sourceGlyphId`.
 */
export function findComponentDependents(
  glyphs: readonly GlyphDefinition[],
  sourceGlyphId: string,
): GlyphDefinition[] {
  return glyphs.filter((g) =>
    (g.components ?? []).some((comp) => comp.sourceGlyphId === sourceGlyphId),
  );
}

/**
 * Returns all glyph IDs (direct + transitive) that depend on any ID in `sourceGlyphIds`,
 * excluding the source IDs themselves unless a transitive dependency cycles back.
 */
export function findTransitiveDependentGlyphIds(
  glyphs: readonly GlyphDefinition[],
  sourceGlyphIds: readonly string[],
): string[] {
  const reverseMap = new Map<string, string[]>();
  for (const glyph of glyphs) {
    for (const comp of glyph.components ?? []) {
      const list = reverseMap.get(comp.sourceGlyphId);
      if (list) list.push(glyph.id);
      else reverseMap.set(comp.sourceGlyphId, [glyph.id]);
    }
  }

  const visited = new Set<string>(sourceGlyphIds);
  const queue = [...sourceGlyphIds];
  const dependents: string[] = [];

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const children = reverseMap.get(currentId) ?? [];
    for (const childId of children) {
      if (visited.has(childId)) continue;
      visited.add(childId);
      dependents.push(childId);
      queue.push(childId);
    }
  }

  return dependents;
}

function evalSubpathPoints(subpath: ParsedSubpath): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [{ x: subpath.startX, y: subpath.startY }];
  let curX = subpath.startX;
  let curY = subpath.startY;
  const steps = 16;

  for (const seg of subpath.segments) {
    if (seg.type === 'L') {
      pts.push({ x: seg.x, y: seg.y });
      curX = seg.x;
      curY = seg.y;
    } else if (seg.type === 'Q') {
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        const mt = 1 - t;
        pts.push({
          x: mt * mt * curX + 2 * mt * t * seg.cx + t * t * seg.x,
          y: mt * mt * curY + 2 * mt * t * seg.cy + t * t * seg.y,
        });
      }
      curX = seg.x;
      curY = seg.y;
    } else {
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        const mt = 1 - t;
        pts.push({
          x:
            mt * mt * mt * curX +
            3 * mt * mt * t * seg.x1 +
            3 * mt * t * t * seg.x2 +
            t * t * t * seg.x,
          y:
            mt * mt * mt * curY +
            3 * mt * mt * t * seg.y1 +
            3 * mt * t * t * seg.y2 +
            t * t * t * seg.y,
        });
      }
      curX = seg.x;
      curY = seg.y;
    }
  }

  return pts;
}

export function computePathDataBounds(normalizedPathData: readonly string[]): BoundingBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let hasAny = false;

  for (const d of normalizedPathData) {
    const subpaths = parseSubpaths(d);
    for (const sp of subpaths) {
      const pts = evalSubpathPoints(sp);
      for (const p of pts) {
        hasAny = true;
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
    }
  }

  if (!hasAny) return null;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

export function mergeBoundingBoxes(boxes: readonly (BoundingBox | null | undefined)[]): BoundingBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let hasAny = false;

  for (const b of boxes) {
    if (!b) continue;
    hasAny = true;
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }

  if (!hasAny) return null;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

export interface PathAffineTransformOptions {
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  rotationDeg?: number;
  pivotX?: number;
  pivotY?: number;
  /** Flip subpath orientation automatically when determinant is negative (`scaleX * scaleY < 0`). Default: true. */
  preserveWindingOnNegativeDet?: boolean;
}

/**
 * Applies an exact affine transformation (`translate(-pivot) -> scale -> rotate -> translate(+pivot + offset)`)
 * to SVG `M/L/Q/C/Z` path strings in Y-up font coordinates.
 */
export function transformPathDataAffine(
  pathData: readonly string[],
  options: PathAffineTransformOptions,
): string[] {
  if (pathData.length === 0) return [];
  const {
    offsetX,
    offsetY,
    scaleX,
    scaleY,
    rotationDeg = 0,
    pivotX = 0,
    pivotY = 0,
    preserveWindingOnNegativeDet = true,
  } = options;

  const isIdentity =
    offsetX === 0 &&
    offsetY === 0 &&
    scaleX === 1 &&
    scaleY === 1 &&
    rotationDeg === 0;
  if (isIdentity) return [...pathData];

  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.abs(rotationDeg) < 1e-6 ? 1 : Math.cos(rad);
  const sin = Math.abs(rotationDeg) < 1e-6 ? 0 : Math.sin(rad);
  const reverseNeeded = preserveWindingOnNegativeDet && scaleX * scaleY < 0;

  const mapPt = (x: number, y: number): { x: number; y: number } => {
    const sx = (x - pivotX) * scaleX;
    const sy = (y - pivotY) * scaleY;
    const rx = sx * cos - sy * sin;
    const ry = sx * sin + sy * cos;
    return {
      x: pivotX + rx + offsetX,
      y: pivotY + ry + offsetY,
    };
  };

  return pathData
    .map((d) => {
      const subpaths = parseSubpaths(d);
      if (subpaths.length === 0) return '';
      const transformed = subpaths.map((sp) => {
        const start = mapPt(sp.startX, sp.startY);
        const segments: PathSegment[] = sp.segments.map((seg) => {
          if (seg.type === 'L') {
            const p = mapPt(seg.x, seg.y);
            return { type: 'L', x: p.x, y: p.y };
          }
          if (seg.type === 'Q') {
            const c = mapPt(seg.cx, seg.cy);
            const p = mapPt(seg.x, seg.y);
            return { type: 'Q', cx: c.x, cy: c.y, x: p.x, y: p.y };
          }
          const c1 = mapPt(seg.x1, seg.y1);
          const c2 = mapPt(seg.x2, seg.y2);
          const p = mapPt(seg.x, seg.y);
          return { type: 'C', x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y, x: p.x, y: p.y };
        });
        const nextSp: ParsedSubpath = {
          startX: start.x,
          startY: start.y,
          segments,
          closed: sp.closed,
        };
        return reverseNeeded ? reverseSubpath(nextSp) : nextSp;
      });
      return serializeSubpaths(transformed);
    })
    .filter((d) => d.length > 0);
}

/**
 * Applies `glyph.metrics` (`scaleX/Y`, `offsetX/Y`) to the glyph's own raw SVG paths
 * to obtain Y-up font-unit paths.
 */
export function resolveGlyphOwnFontUnitPaths(glyph: GlyphDefinition): string[] {
  const exportable = getExportableGlyphPathData(glyph);
  if (exportable.length === 0) return [];
  const { scaleX, scaleY, offsetX, offsetY } = glyph.metrics;
  return transformPathDataAffine(exportable, {
    offsetX,
    offsetY,
    scaleX,
    scaleY,
    rotationDeg: 0,
    pivotX: 0,
    pivotY: 0,
    preserveWindingOnNegativeDet: false,
  });
}

function resolveGlyphFlatFontUnitPiecesInternal(
  glyph: GlyphDefinition,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  ancestors: Set<string>,
  depth: number,
): {
  pieces: Array<{ pathData: string[]; fillRule: 'nonzero' | 'evenodd' }>;
  hasBrokenSource: boolean;
  hasCycle: boolean;
} {
  const pieces: Array<{ pathData: string[]; fillRule: 'nonzero' | 'evenodd' }> = [];
  let hasBrokenSource = false;
  let hasCycle = false;

  if (glyphHasOwnArtwork(glyph)) {
    const ownPaths = resolveGlyphOwnFontUnitPaths(glyph);
    if (ownPaths.length > 0) {
      pieces.push({
        pathData: ownPaths,
        fillRule: glyph.asset?.fillRule ?? 'nonzero',
      });
    }
  }

  const orderedComponents = [...(glyph.components ?? [])].sort((a, b) => a.order - b.order);
  if (orderedComponents.length === 0) {
    return { pieces, hasBrokenSource, hasCycle };
  }

  for (const comp of orderedComponents) {
    if (ancestors.has(comp.sourceGlyphId) || depth >= MAX_COMPONENT_DEPTH) {
      hasCycle = true;
      continue;
    }

    const src = glyphsById.get(comp.sourceGlyphId);
    if (!src) {
      hasBrokenSource = true;
      continue;
    }

    const nextAncestors = new Set(ancestors);
    nextAncestors.add(comp.sourceGlyphId);

    const srcResolved = resolveGlyphFlatFontUnitPiecesInternal(
      src,
      glyphsById,
      nextAncestors,
      depth + 1,
    );
    if (srcResolved.hasBrokenSource) hasBrokenSource = true;
    if (srcResolved.hasCycle) hasCycle = true;

    const srcAllPaths = srcResolved.pieces.flatMap((p) => p.pathData);
    if (srcAllPaths.length === 0) {
      hasBrokenSource = true;
      continue;
    }

    const srcBounds = computePathDataBounds(srcAllPaths);
    const pivotX = srcBounds ? (srcBounds.minX + srcBounds.maxX) / 2 : 0;
    const pivotY = srcBounds ? (srcBounds.minY + srcBounds.maxY) / 2 : 0;

    for (const piece of srcResolved.pieces) {
      const transformed = transformPathDataAffine(piece.pathData, {
        offsetX: comp.offsetX,
        offsetY: comp.offsetY,
        scaleX: comp.scaleX,
        scaleY: comp.scaleY,
        rotationDeg: comp.rotationDeg,
        pivotX,
        pivotY,
        preserveWindingOnNegativeDet: true,
      });
      if (transformed.length > 0) {
        pieces.push({ pathData: transformed, fillRule: piece.fillRule });
      }
    }
  }

  return { pieces, hasBrokenSource, hasCycle };
}

/**
 * Resolves a glyph's complete visual & geometric composition in Y-up font units,
 * keeping each direct component as an individually selectable/renderable layer.
 */
export function resolveGlyphComposite(
  glyph: GlyphDefinition,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
): CompositeResolutionResult {
  const ownFontUnitPaths = resolveGlyphOwnFontUnitPaths(glyph);
  const ownFillRule = glyph.asset?.fillRule ?? 'nonzero';
  const orderedComponents = [...(glyph.components ?? [])].sort((a, b) => a.order - b.order);

  const layers: ResolvedComponentLayer[] = [];
  const allFontUnitPaths: string[] = [...ownFontUnitPaths];
  let hasBrokenSource = false;
  let hasCycle = false;
  let hasEvenOddLayer = ownFontUnitPaths.length > 0 && ownFillRule === 'evenodd';

  for (const comp of orderedComponents) {
    if (comp.sourceGlyphId === glyph.id) {
      hasCycle = true;
      layers.push({
        componentId: comp.id,
        sourceGlyphId: comp.sourceGlyphId,
        sourceProductionName: glyph.productionName,
        fillRule: 'nonzero',
        pathData: [],
        bounds: null,
        locked: Boolean(comp.locked),
        visible: comp.visible !== false,
        order: comp.order,
        brokenSource: false,
        cycleBlocked: true,
      });
      continue;
    }

    const src = glyphsById.get(comp.sourceGlyphId);
    if (!src) {
      hasBrokenSource = true;
      layers.push({
        componentId: comp.id,
        sourceGlyphId: comp.sourceGlyphId,
        sourceProductionName: comp.sourceGlyphId.replace(/^glyph_/, ''),
        fillRule: 'nonzero',
        pathData: [],
        bounds: null,
        locked: Boolean(comp.locked),
        visible: comp.visible !== false,
        order: comp.order,
        brokenSource: true,
        cycleBlocked: false,
      });
      continue;
    }

    const ancestors = new Set<string>([glyph.id, src.id]);
    const srcRes = resolveGlyphFlatFontUnitPiecesInternal(src, glyphsById, ancestors, 1);
    if (srcRes.hasCycle) hasCycle = true;

    const srcAllPaths = srcRes.pieces.flatMap((p) => p.pathData);
    if (srcAllPaths.length === 0) {
      hasBrokenSource = true;
      layers.push({
        componentId: comp.id,
        sourceGlyphId: comp.sourceGlyphId,
        sourceProductionName: src.productionName,
        fillRule: 'nonzero',
        pathData: [],
        bounds: null,
        locked: Boolean(comp.locked),
        visible: comp.visible !== false,
        order: comp.order,
        brokenSource: true,
        cycleBlocked: srcRes.hasCycle,
      });
      continue;
    }

    if (srcRes.hasBrokenSource) hasBrokenSource = true;

    const srcBounds = computePathDataBounds(srcAllPaths);
    const pivotX = srcBounds ? (srcBounds.minX + srcBounds.maxX) / 2 : 0;
    const pivotY = srcBounds ? (srcBounds.minY + srcBounds.maxY) / 2 : 0;

    // Normalize any mixed evenodd pieces cleanly when nested
    const hasMixedRules = srcRes.pieces.some((p) => p.fillRule === 'evenodd');
    if (hasMixedRules) hasEvenOddLayer = true;

    const layerPaths = srcRes.pieces.flatMap((piece) => {
      const piecePaths =
        piece.fillRule === 'evenodd'
          ? convertEvenOddPathsToNonZero(piece.pathData).normalizedPathData
          : piece.pathData;
      return transformPathDataAffine(piecePaths, {
        offsetX: comp.offsetX,
        offsetY: comp.offsetY,
        scaleX: comp.scaleX,
        scaleY: comp.scaleY,
        rotationDeg: comp.rotationDeg,
        pivotX,
        pivotY,
        preserveWindingOnNegativeDet: true,
      });
    });

    const layerBounds = computePathDataBounds(layerPaths);
    allFontUnitPaths.push(...layerPaths);

    layers.push({
      componentId: comp.id,
      sourceGlyphId: comp.sourceGlyphId,
      sourceProductionName: src.productionName,
      fillRule: 'nonzero',
      pathData: layerPaths,
      bounds: layerBounds,
      locked: Boolean(comp.locked),
      visible: comp.visible !== false,
      order: comp.order,
      brokenSource: srcRes.hasBrokenSource,
      cycleBlocked: srcRes.hasCycle,
    });
  }

  return {
    ownFontUnitPaths,
    ownFillRule,
    layers,
    allFontUnitPaths,
    hasBrokenSource,
    hasCycle,
    hasEvenOddLayer,
  };
}

/**
 * Resolves flattened `nonzero`-ready Y-up font-unit path strings for a glyph
 * (including both its own transformed outline and all linked components).
 */
export function resolveCompositeFontUnitPathsNonZero(
  glyph: GlyphDefinition,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
): string[] {
  const res = resolveGlyphComposite(glyph, glyphsById);
  const out: string[] = [];

  if (res.ownFontUnitPaths.length > 0) {
    if (res.ownFillRule === 'evenodd') {
      out.push(...convertEvenOddPathsToNonZero(res.ownFontUnitPaths).normalizedPathData);
    } else {
      out.push(...res.ownFontUnitPaths);
    }
  }

  for (const layer of res.layers) {
    if (!layer.cycleBlocked && layer.pathData.length > 0) {
      out.push(...layer.pathData);
    }
  }

  return out;
}

/**
 * Computes the accurate Y-up font-unit BoundingBox covering both the glyph's
 * transformed own artwork and all resolved component layers.
 */
export function computeCompositeBounds(
  glyph: GlyphDefinition,
  glyphsById?: ReadonlyMap<string, GlyphDefinition>,
): BoundingBox | null {
  let ownBounds: BoundingBox | null = null;
  if (glyph.asset) {
    const b = glyph.asset.boundsInFontUnits;
    const { scaleX, scaleY, offsetX, offsetY } = glyph.metrics;
    const minX = b.minX * scaleX + offsetX;
    const maxX = b.maxX * scaleX + offsetX;
    const minY = b.minY * scaleY + offsetY;
    const maxY = b.maxY * scaleY + offsetY;
    ownBounds = {
      minX: Math.min(minX, maxX),
      maxX: Math.max(minX, maxX),
      minY: Math.min(minY, maxY),
      maxY: Math.max(minY, maxY),
      width: Math.abs(maxX - minX),
      height: Math.abs(maxY - minY),
    };
  }

  const comps = glyph.components ?? [];
  if (comps.length === 0 || !glyphsById) {
    return ownBounds;
  }

  const composite = resolveGlyphComposite(glyph, glyphsById);
  return mergeBoundingBoxes([ownBounds, ...composite.layers.map((l) => l.bounds)]);
}

/**
 * Recomputes LSB, RSB, and empty/imported status for the specified glyphs (plus all
 * transitive dependents) whenever artwork or component geometry changes.
 */
export function syncDependentGlyphMetrics(
  glyphs: GlyphDefinition[],
  touchedGlyphIds?: readonly string[],
): GlyphDefinition[] {
  const glyphsById = buildGlyphLookupMap(glyphs);
  const candidateIds = new Set<string>();

  if (touchedGlyphIds && touchedGlyphIds.length > 0) {
    for (const id of touchedGlyphIds) candidateIds.add(id);
    for (const depId of findTransitiveDependentGlyphIds(glyphs, touchedGlyphIds)) {
      candidateIds.add(depId);
    }
  } else {
    for (const g of glyphs) candidateIds.add(g.id);
  }

  const now = new Date().toISOString();
  let changed = false;

  const nextGlyphs = glyphs.map((glyph) => {
    if (!candidateIds.has(glyph.id)) return glyph;

    const bounds = computeCompositeBounds(glyph, glyphsById);
    const hasResolved = glyphHasResolvedArtwork(glyph, glyphsById);
    const nextStatus: GlyphStatus = hasResolved
      ? glyph.status === 'empty'
        ? 'imported'
        : glyph.status
      : glyphHasComponents(glyph)
        ? glyph.status === 'empty'
          ? 'empty'
          : glyph.status
        : 'empty';

    let nextMetrics: GlyphMetrics = glyph.metrics;
    if (bounds) {
      const lsb = Math.round(bounds.minX);
      const rsb = calculateRightSideBearing(glyph.metrics.advanceWidth, lsb, bounds.width);
      if (lsb !== glyph.metrics.leftSideBearing || rsb !== glyph.metrics.rightSideBearing) {
        nextMetrics = {
          ...glyph.metrics,
          leftSideBearing: lsb,
          rightSideBearing: rsb,
        };
      }
    }

    if (nextMetrics !== glyph.metrics || nextStatus !== glyph.status) {
      changed = true;
      return {
        ...glyph,
        status: nextStatus,
        metrics: nextMetrics,
        updatedAt: now,
      };
    }

    return glyph;
  });

  return changed ? nextGlyphs : glyphs;
}

/**
 * Flattens a glyph's own outline + linked component layers into independent standalone
 * contours with normalized identity metrics (`scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0`)
 * and clears `components: []`. Safe to record in Undo history before applying.
 */
export function decomposeGlyphComponentsToPatch(
  glyph: GlyphDefinition,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
): Partial<GlyphDefinition> | null {
  const comps = glyph.components ?? [];
  if (comps.length === 0) return null;

  const bakedPaths = resolveCompositeFontUnitPathsNonZero(glyph, glyphsById);
  const now = new Date().toISOString();

  if (bakedPaths.length === 0) {
    return {
      asset: null,
      components: [],
      status: 'empty',
      updatedAt: now,
    };
  }

  const bounds = computePathDataBounds(bakedPaths) ?? {
    minX: 0,
    minY: 0,
    maxX: 0,
    maxY: 0,
    width: 0,
    height: 0,
  };

  const leftSideBearing = Math.round(bounds.minX);
  const rightSideBearing = calculateRightSideBearing(
    glyph.metrics.advanceWidth,
    leftSideBearing,
    bounds.width,
  );

  return {
    asset: {
      id: glyph.asset?.id ?? `decomposed_${glyph.id}_${Date.now().toString(36)}`,
      originalFilename: glyph.asset?.originalFilename || `${glyph.productionName}-decomposed.svg`,
      importedAt: now,
      rawSvg: '',
      normalizedPathData: bakedPaths,
      fillRule: 'nonzero',
      viewBox: {
        x: Math.round(bounds.minX),
        y: 0,
        width: Math.max(1, Math.round(bounds.width)),
        height: Math.max(1, Math.round(bounds.height)),
      },
      boundsInFontUnits: bounds,
      warnings: [],
    },
    components: [],
    status: glyph.status === 'empty' ? 'imported' : glyph.status,
    metrics: {
      ...glyph.metrics,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      leftSideBearing,
      rightSideBearing,
    },
    updatedAt: now,
  };
}

export function createComponentRefId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `comp_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `comp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}
