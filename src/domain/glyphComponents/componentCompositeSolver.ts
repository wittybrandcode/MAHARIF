import { calculateRightSideBearing } from '../fontUnits';
import type { BoundingBox, GlyphDefinition, GlyphMetrics, GlyphStatus } from '../types';
import { convertEvenOddPathsToNonZero } from '../vector/vectorBooleanOps';
import {
  MAX_COMPONENT_DEPTH,
  SMART_DOT_COMP_PREFIX,
  buildGlyphLookupMap,
  findTransitiveDependentGlyphIds,
  glyphHasComponents,
  glyphHasOwnArtwork,
  glyphHasResolvedArtwork,
  type CompositeResolutionResult,
  type ResolvedComponentLayer,
} from './componentGraphQueries';
import {
  computePathDataBounds,
  mergeBoundingBoxes,
  resolveGlyphOwnFontUnitPaths,
  transformPathDataAffine,
} from './componentPathTransforms';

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
