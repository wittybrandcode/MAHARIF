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
  ContourLayerMeta,
  GlyphDefinition,
  GlyphMetrics,
  GlyphStatus,
} from './types';
import { getExportableGlyphPathData } from './glyphLayers';
import { convertEvenOddPathsToNonZero } from './vector/vectorBooleanOps';

const MAX_COMPONENT_DEPTH = 8;
const SMART_DOT_COMP_PREFIX = 'comp_smartdot_';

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
  if (glyphHasOwnArtwork(glyph) && getExportableGlyphPathData(glyph).length > 0) return true;
  const visibleComps = (glyph.components ?? []).filter((c) => c.visible !== false);
  if (visibleComps.length === 0) return false;
  if (!glyphsById) return true;

  const visited = new Set<string>([glyph.id]);
  const stack: Array<{ id: string; excludeSmartDots: boolean }> = visibleComps.map((c) => ({
    id: c.sourceGlyphId,
    excludeSmartDots: Boolean(c.excludeSmartDots),
  }));
  while (stack.length > 0) {
    const item = stack.pop()!;
    const visitKey = `${item.id}:${item.excludeSmartDots ? '1' : '0'}`;
    if (visited.has(visitKey) || item.id === glyph.id) continue;
    visited.add(visitKey);
    const src = glyphsById.get(item.id);
    if (!src) continue;
    if (glyphHasOwnArtwork(src) && getExportableGlyphPathData(src).length > 0) return true;
    for (const child of src.components ?? []) {
      if (child.visible === false) continue;
      if (item.excludeSmartDots && child.id.startsWith(SMART_DOT_COMP_PREFIX)) continue;
      stack.push({
        id: child.sourceGlyphId,
        excludeSmartDots: item.excludeSmartDots || Boolean(child.excludeSmartDots),
      });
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
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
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
  const offsetX = Number.isFinite(options.offsetX) ? options.offsetX : 0;
  const offsetY = Number.isFinite(options.offsetY) ? options.offsetY : 0;
  const scaleX =
    Number.isFinite(options.scaleX) && Math.abs(options.scaleX) >= 1e-6 ? options.scaleX : 1;
  const scaleY =
    Number.isFinite(options.scaleY) && Math.abs(options.scaleY) >= 1e-6 ? options.scaleY : 1;
  const rotationDeg =
    options.rotationDeg !== undefined && Number.isFinite(options.rotationDeg)
      ? options.rotationDeg
      : 0;
  const pivotX =
    options.pivotX !== undefined && Number.isFinite(options.pivotX) ? options.pivotX : 0;
  const pivotY =
    options.pivotY !== undefined && Number.isFinite(options.pivotY) ? options.pivotY : 0;
  const preserveWindingOnNegativeDet = options.preserveWindingOnNegativeDet ?? true;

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
  excludeSmartDots = false,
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
    if (comp.visible === false) continue;
    if (excludeSmartDots && comp.id.startsWith(SMART_DOT_COMP_PREFIX)) continue;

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
      excludeSmartDots || Boolean(comp.excludeSmartDots),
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

    const isVisible = comp.visible !== false;
    const ancestors = new Set<string>([glyph.id, src.id]);
    const srcRes = resolveGlyphFlatFontUnitPiecesInternal(
      src,
      glyphsById,
      ancestors,
      1,
      Boolean(comp.excludeSmartDots),
    );
    if (srcRes.hasCycle) hasCycle = true;

    const srcAllPaths = srcRes.pieces.flatMap((p) => p.pathData);
    if (srcAllPaths.length === 0) {
      if (isVisible) hasBrokenSource = true;
      layers.push({
        componentId: comp.id,
        sourceGlyphId: comp.sourceGlyphId,
        sourceProductionName: src.productionName,
        fillRule: 'nonzero',
        pathData: [],
        bounds: null,
        locked: Boolean(comp.locked),
        visible: isVisible,
        order: comp.order,
        brokenSource: true,
        cycleBlocked: srcRes.hasCycle,
      });
      continue;
    }

    if (isVisible && srcRes.hasBrokenSource) hasBrokenSource = true;

    const srcBounds = computePathDataBounds(srcAllPaths);
    const pivotX = srcBounds ? (srcBounds.minX + srcBounds.maxX) / 2 : 0;
    const pivotY = srcBounds ? (srcBounds.minY + srcBounds.maxY) / 2 : 0;

    // Normalize any mixed evenodd pieces cleanly when nested
    const hasMixedRules = srcRes.pieces.some((p) => p.fillRule === 'evenodd');
    if (isVisible && hasMixedRules) hasEvenOddLayer = true;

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
    if (isVisible) {
      allFontUnitPaths.push(...layerPaths);
    }

    layers.push({
      componentId: comp.id,
      sourceGlyphId: comp.sourceGlyphId,
      sourceProductionName: src.productionName,
      fillRule: 'nonzero',
      pathData: layerPaths,
      bounds: layerBounds,
      locked: Boolean(comp.locked),
      visible: isVisible,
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
    if (layer.visible && !layer.cycleBlocked && layer.pathData.length > 0) {
      out.push(...layer.pathData);
    }
  }

  return out;
}

/**
 * Computes the accurate Y-up font-unit BoundingBox covering both the glyph's
 * transformed own artwork and all resolved visible component layers.
 */
export function computeCompositeBounds(
  glyph: GlyphDefinition,
  glyphsById?: ReadonlyMap<string, GlyphDefinition>,
): BoundingBox | null {
  let ownBounds: BoundingBox | null = null;
  if (glyph.asset && glyph.asset.normalizedPathData.length > 0) {
    const hasFilteredOwnContours = Boolean(
      glyph.asset.contourMetadata?.some((m) => m.exportable === false),
    );
    if (hasFilteredOwnContours) {
      ownBounds = computePathDataBounds(resolveGlyphOwnFontUnitPaths(glyph));
    } else {
      const b = glyph.asset.boundsInFontUnits;
      const { scaleX, scaleY, offsetX, offsetY } = glyph.metrics;
      const minX = b.minX * scaleX + offsetX;
      const maxX = b.maxX * scaleX + offsetX;
      const minY = b.minY * scaleY + offsetY;
      const maxY = b.maxY * scaleY + offsetY;
      if (
        Number.isFinite(minX) &&
        Number.isFinite(maxX) &&
        Number.isFinite(minY) &&
        Number.isFinite(maxY)
      ) {
        ownBounds = {
          minX: Math.min(minX, maxX),
          maxX: Math.max(minX, maxX),
          minY: Math.min(minY, maxY),
          maxY: Math.max(minY, maxY),
          width: Math.abs(maxX - minX),
          height: Math.abs(maxY - minY),
        };
      }
    }
  }

  const comps = glyph.components ?? [];
  if (comps.length === 0 || !glyphsById) {
    return ownBounds;
  }

  const composite = resolveGlyphComposite(glyph, glyphsById);
  return mergeBoundingBoxes([
    ownBounds,
    ...composite.layers.filter((l) => l.visible).map((l) => l.bounds),
  ]);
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

  const composite = resolveGlyphComposite(glyph, glyphsById);
  const bakedPaths: string[] = [];
  const contourMetadata: ContourLayerMeta[] = [];
  const stamp = Date.now().toString(36);

  if (composite.ownFontUnitPaths.length > 0) {
    const ownBaked =
      composite.ownFillRule === 'evenodd'
        ? convertEvenOddPathsToNonZero(composite.ownFontUnitPaths).normalizedPathData
        : composite.ownFontUnitPaths;
    const existingMeta = glyph.asset?.contourMetadata ?? [];
    const exportableExistingNames = (glyph.asset?.normalizedPathData ?? [])
      .map((_, idx) => existingMeta[idx])
      .filter((meta) => !meta || (meta.visible !== false && meta.exportable !== false))
      .map((meta) => meta?.name);

    ownBaked.forEach((pathD, idx) => {
      bakedPaths.push(pathD);
      contourMetadata.push({
        id: `decomp_own_${stamp}_${idx}`,
        name: exportableExistingNames[idx] || `${glyph.productionName} #${idx + 1}`,
        visible: true,
        locked: false,
        exportable: true,
      });
    });
  }

  for (const layer of composite.layers) {
    if (!layer.visible || layer.cycleBlocked || layer.pathData.length === 0) continue;
    layer.pathData.forEach((pathD, idx) => {
      bakedPaths.push(pathD);
      contourMetadata.push({
        id: `decomp_${layer.componentId}_${stamp}_${idx}`,
        name:
          layer.pathData.length > 1
            ? `${layer.sourceProductionName} #${idx + 1}`
            : layer.sourceProductionName,
        visible: true,
        locked: false,
        exportable: true,
      });
    });
  }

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
      id: glyph.asset?.id ?? `decomposed_${glyph.id}_${stamp}`,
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
      contourMetadata,
      liveSpines: [],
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

/**
 * Resolves `sourceGlyph`'s artwork into standalone font-unit paths and appends them
 * directly into `targetGlyph`'s own `normalizedPathData` (without creating a live
 * component link), preserving `targetGlyph`'s existing outlines and live spines.
 */
export function appendDetachedGlyphCopyToPatch(
  targetGlyph: GlyphDefinition,
  sourceGlyph: GlyphDefinition,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  offset: { x: number; y: number } = { x: 0, y: 0 },
): Partial<GlyphDefinition> | null {
  const sourcePaths = resolveCompositeFontUnitPathsNonZero(sourceGlyph, glyphsById);
  if (sourcePaths.length === 0) return null;

  const shiftedSourcePaths =
    offset.x !== 0 || offset.y !== 0
      ? transformPathDataAffine(sourcePaths, {
          offsetX: offset.x,
          offsetY: offset.y,
          scaleX: 1,
          scaleY: 1,
          rotationDeg: 0,
        })
      : sourcePaths;

  // Map font-unit paths back into targetGlyph's raw outline space if target has non-identity transform
  const sx =
    Number.isFinite(targetGlyph.metrics.scaleX) && Math.abs(targetGlyph.metrics.scaleX) > 1e-6
      ? targetGlyph.metrics.scaleX
      : 1;
  const sy =
    Number.isFinite(targetGlyph.metrics.scaleY) && Math.abs(targetGlyph.metrics.scaleY) > 1e-6
      ? targetGlyph.metrics.scaleY
      : 1;
  const ox = Number.isFinite(targetGlyph.metrics.offsetX) ? targetGlyph.metrics.offsetX : 0;
  const oy = Number.isFinite(targetGlyph.metrics.offsetY) ? targetGlyph.metrics.offsetY : 0;

  const isIdentityTarget =
    Math.abs(sx - 1) < 1e-6 &&
    Math.abs(sy - 1) < 1e-6 &&
    Math.abs(ox) < 1e-6 &&
    Math.abs(oy) < 1e-6;

  const rawPathsToAppend = isIdentityTarget
    ? shiftedSourcePaths
    : transformPathDataAffine(shiftedSourcePaths, {
        offsetX: -ox / sx,
        offsetY: -oy / sy,
        scaleX: 1 / sx,
        scaleY: 1 / sy,
        rotationDeg: 0,
      });

  const existingPaths = targetGlyph.asset?.normalizedPathData ?? [];
  const combinedPaths = [...existingPaths, ...rawPathsToAppend];
  const bounds = computePathDataBounds(combinedPaths) ?? {
    minX: 0,
    minY: 0,
    maxX: 0,
    maxY: 0,
    width: 0,
    height: 0,
  };

  const now = new Date().toISOString();
  const nextContourMetadata = targetGlyph.asset?.contourMetadata
    ? [
        ...targetGlyph.asset.contourMetadata,
        ...rawPathsToAppend.map((_, idx) => ({
          id: `copy_${sourceGlyph.productionName}_${Date.now().toString(36)}_${idx}`,
          name: `${sourceGlyph.productionName} copy${rawPathsToAppend.length > 1 ? ` ${idx + 1}` : ''}`,
          visible: true,
          locked: false,
          exportable: true,
        })),
      ]
    : undefined;

  const leftSideBearing = Math.round(bounds.minX * sx + ox);
  const scaledWidth = bounds.width * Math.abs(sx);
  const rightSideBearing = calculateRightSideBearing(
    targetGlyph.metrics.advanceWidth,
    leftSideBearing,
    scaledWidth,
  );

  return {
    asset: {
      id: targetGlyph.asset?.id ?? `copy_${targetGlyph.id}_${Date.now().toString(36)}`,
      originalFilename:
        targetGlyph.asset?.originalFilename || `${targetGlyph.productionName}-copy.svg`,
      importedAt: now,
      rawSvg: targetGlyph.asset?.rawSvg ?? '',
      normalizedPathData: combinedPaths,
      fillRule: 'nonzero',
      viewBox: targetGlyph.asset?.viewBox ?? {
        x: Math.round(bounds.minX),
        y: 0,
        width: Math.max(1, Math.round(bounds.width)),
        height: Math.max(1, Math.round(bounds.height)),
      },
      boundsInFontUnits: bounds,
      warnings: targetGlyph.asset?.warnings ?? [],
      cornerNodeKeys: targetGlyph.asset?.cornerNodeKeys,
      contourMetadata: nextContourMetadata,
      liveSpines: targetGlyph.asset?.liveSpines,
    },
    status: targetGlyph.status === 'empty' ? 'imported' : targetGlyph.status,
    metrics: {
      ...targetGlyph.metrics,
      leftSideBearing,
      rightSideBearing,
    },
    updatedAt: now,
  };
}
