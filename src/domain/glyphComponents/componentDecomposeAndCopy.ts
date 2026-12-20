import { calculateRightSideBearing } from '../fontUnits';
import type { ContourLayerMeta, GlyphDefinition } from '../types';
import { convertEvenOddPathsToNonZero } from '../vector/vectorBooleanOps';
import {
  resolveCompositeFontUnitPathsNonZero,
  resolveGlyphComposite,
} from './componentCompositeSolver';
import { computePathDataBounds, transformPathDataAffine } from './componentPathTransforms';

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
