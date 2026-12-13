import { getExportableGlyphPathData } from './glyphLayers';
import { analyzeGlyphWinding, prepareNormalizedPathsForFontExport } from './pathGeometry';
import type { GlyphAsset, GlyphDefinition } from './types';
import { unionNormalizedPaths } from './vector/vectorBooleanOps';

export interface ResolvedPreviewPath {
  d: string;
  paths: string[];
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

  // Respect explicit evenodd fill rules without mutating intentional parity cutouts.
  if (fillRule === 'evenodd') {
    const paths = normalizedPathData.slice();
    return {
      d: paths.join(' '),
      paths,
      fillRule: 'evenodd',
    };
  }

  const inputPaths = normalizedPathData.slice();
  const report = analyzeGlyphWinding(inputPaths);

  // Fast path: closed, properly wound, non-overlapping contours need zero geometry work.
  if (
    !report.hasWindingIssues &&
    report.openCount === 0 &&
    !report.hasOverlapOrSelfIntersection
  ) {
    return {
      d: inputPaths.join(' '),
      paths: inputPaths,
      fillRule: 'nonzero',
    };
  }

  // Close open contours, drop degenerate specks, and align outer (CCW) / counter (CW) winding
  // so overlapping strokes never cancel out to zero-winding voids in SVG previews.
  const prepared = prepareNormalizedPathsForFontExport(inputPaths);
  let resolvedPaths =
    prepared.normalizedPathData.length > 0 ? prepared.normalizedPathData : inputPaths;

  // Match the compiled OpenType font (`Live Font Proof`) by removing contour overlaps /
  // self-intersections when present, with safe fallback to the winding-aligned contours.
  if (prepared.report.hasOverlapOrSelfIntersection) {
    try {
      const unioned = unionNormalizedPaths(resolvedPaths);
      if (unioned.normalizedPathData.length > 0) {
        resolvedPaths = unioned.normalizedPathData;
      }
    } catch {
      // Retain winding-aligned paths if planar union encounters degenerate geometry.
    }
  }

  return {
    d: resolvedPaths.join(' '),
    paths: resolvedPaths,
    fillRule: 'nonzero',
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
