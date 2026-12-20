import {
  resolveGlyphComposite,
  transformPathDataAffine,
} from './componentResolver';
import { getExportableGlyphPathData } from './glyphLayers';
import type { GlyphAsset, GlyphDefinition } from './types';
import { canonicalizePreviewOutlinePaths } from './vector/canonicalOutlinePipeline';

export interface ResolvedPreviewPath {
  d: string;
  paths: string[];
  fillRule: 'nonzero' | 'evenodd';
}

export interface ResolvedGlyphRenderLayer {
  d: string;
  fillRule: 'nonzero' | 'evenodd';
}

const EMPTY_NONZERO: ResolvedPreviewPath = {
  d: '',
  paths: [],
  fillRule: 'nonzero',
};

const EMPTY_EVENODD: ResolvedPreviewPath = {
  d: '',
  paths: [],
  fillRule: 'evenodd',
};

const pathArrayCache = new WeakMap<
  readonly string[],
  Partial<Record<'nonzero' | 'evenodd', ResolvedPreviewPath>>
>();

const glyphAssetCache = new WeakMap<GlyphAsset, ResolvedPreviewPath>();

function computeResolvedPreviewPath(
  normalizedPathData: readonly string[],
  fillRule: 'nonzero' | 'evenodd',
): ResolvedPreviewPath {
  if (normalizedPathData.length === 0) {
    return fillRule === 'evenodd' ? EMPTY_EVENODD : EMPTY_NONZERO;
  }

  const canonical = canonicalizePreviewOutlinePaths(normalizedPathData, fillRule);
  return {
    d: canonical.paths.join(' '),
    paths: canonical.paths,
    fillRule: canonical.fillRule,
  };
}

/**
 * Resolves memoized, display-ready SVG path data matching OpenType `nonzero` rendering
 * without mutating the source `normalizedPathData` array.
 */
export function resolvePreviewDisplayPaths(
  normalizedPathData: readonly string[],
  fillRule: 'nonzero' | 'evenodd' = 'nonzero',
): ResolvedPreviewPath {
  if (normalizedPathData.length === 0) {
    return fillRule === 'evenodd' ? EMPTY_EVENODD : EMPTY_NONZERO;
  }

  let bucket = pathArrayCache.get(normalizedPathData);
  const cached = bucket?.[fillRule];
  if (cached) {
    return cached;
  }

  const computed = computeResolvedPreviewPath(normalizedPathData, fillRule);
  if (!bucket) {
    bucket = {};
    pathArrayCache.set(normalizedPathData, bucket);
  }
  bucket[fillRule] = computed;
  return computed;
}

/**
 * Resolves memoized, export-faithful preview path data for a `GlyphDefinition`:
 * filters non-exportable construction contours, aligns contour winding, and resolves
 * overlapping curve junctions identically to `Live Font Proof`.
 */
export function resolvePreviewDisplayPathsForGlyph(
  glyph: GlyphDefinition,
): ResolvedPreviewPath {
  const asset = glyph.asset;
  if (!asset || asset.normalizedPathData.length === 0) {
    return EMPTY_NONZERO;
  }

  const cached = glyphAssetCache.get(asset);
  if (cached) {
    return cached;
  }

  const exportablePaths = getExportableGlyphPathData(glyph);
  const computed = computeResolvedPreviewPath(exportablePaths, asset.fillRule);
  glyphAssetCache.set(asset, computed);
  return computed;
}

/**
 * Resolves a glyph (including its own outline and any visible composite component layers)
 * into per-layer compound SVG `<path>` payloads in Y-up font coordinates.
 *
 * Keeping each glyph's contours combined inside one compound `d` string guarantees that
 * inner counters punch out properly, while keeping separate glyphs/layers distinct prevents
 * negative cursive overlaps from cancelling out.
 */
export function resolvePreviewDisplayLayersForComposite(
  glyph: GlyphDefinition,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  offset: { x?: number; y?: number } = {},
): ResolvedGlyphRenderLayer[] {
  const composite = resolveGlyphComposite(glyph, glyphsById);
  const dx = offset.x ?? 0;
  const dy = offset.y ?? 0;
  const needsShift = dx !== 0 || dy !== 0;

  const pushLayer = (
    paths: readonly string[],
    fillRule: 'nonzero' | 'evenodd',
    out: ResolvedGlyphRenderLayer[],
  ) => {
    if (paths.length === 0) return;
    const resolved = resolvePreviewDisplayPaths(paths, fillRule);
    if (resolved.paths.length === 0) return;
    const finalPaths = needsShift
      ? transformPathDataAffine(resolved.paths, {
          offsetX: dx,
          offsetY: dy,
          scaleX: 1,
          scaleY: 1,
        })
      : resolved.paths;
    const d = finalPaths.join(' ');
    if (d) {
      out.push({ d, fillRule: resolved.fillRule });
    }
  };

  const out: ResolvedGlyphRenderLayer[] = [];
  pushLayer(composite.ownFontUnitPaths, composite.ownFillRule, out);
  for (const layer of composite.layers) {
    if (layer.cycleBlocked || !layer.visible || layer.pathData.length === 0) continue;
    pushLayer(layer.pathData, layer.fillRule, out);
  }
  return out;
}
