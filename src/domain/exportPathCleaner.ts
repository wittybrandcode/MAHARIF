import {
  buildGlyphLookupMap,
  computePathDataBounds,
  glyphHasComponents,
} from './componentResolver';
import { glyphHasNonExportableContours } from './glyphLayers';
import type { FontProject, GlyphDefinition } from './types';
import { canonicalizeGlyphExportOutlines } from './vector/canonicalOutlinePipeline';

export interface TransientExportCleanResult {
  project: FontProject;
  cleanedCount: number;
  cancelled: boolean;
}

function defaultYieldTurn(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function projectNeedsExportCleaning(
  project: FontProject,
  removeOverlapsOnExport: boolean,
): boolean {
  return project.glyphs.some(
    (g) =>
      glyphHasComponents(g) ||
      glyphHasNonExportableContours(g) ||
      (g.asset !== null &&
        g.asset.normalizedPathData.length > 0 &&
        (removeOverlapsOnExport || g.asset.fillRule === 'evenodd')),
  );
}

function cleanSingleGlyphForExport(
  slot: GlyphDefinition,
  glyphsById: Map<string, GlyphDefinition>,
  removeOverlapsOnExport: boolean,
): { glyph: GlyphDefinition; processed: boolean } {
  const hasComps = glyphHasComponents(slot);
  const hasOwn = Boolean(slot.asset && slot.asset.normalizedPathData.length > 0);
  if (!hasComps && !hasOwn) {
    return { glyph: slot, processed: false };
  }

  const resolvedPaths = canonicalizeGlyphExportOutlines(slot, {
    removeOverlapsOnExport,
    glyphsById,
    targetWinding: 'cff',
    coordinatePrecision: 'float',
    applyMetricsTransform: false,
  }).paths;

  if (hasComps) {
    const bakedBounds = computePathDataBounds(resolvedPaths) ?? {
      minX: 0,
      minY: 0,
      maxX: 0,
      maxY: 0,
      width: 0,
      height: 0,
    };
    return {
      processed: true,
      glyph: {
        ...slot,
        components: [],
        asset:
          resolvedPaths.length > 0
            ? {
                id: slot.asset?.id ?? `export_${slot.id}`,
                originalFilename: slot.asset?.originalFilename ?? `${slot.productionName}.svg`,
                importedAt: slot.updatedAt,
                rawSvg: '',
                normalizedPathData: resolvedPaths,
                fillRule: 'nonzero',
                viewBox: {
                  x: Math.round(bakedBounds.minX),
                  y: 0,
                  width: Math.max(1, Math.round(bakedBounds.width)),
                  height: Math.max(1, Math.round(bakedBounds.height)),
                },
                boundsInFontUnits: bakedBounds,
                warnings: [],
              }
            : null,
        metrics: {
          ...slot.metrics,
          offsetX: 0,
          offsetY: 0,
          scaleX: 1,
          scaleY: 1,
        },
      },
    };
  }

  if (slot.asset) {
    return {
      processed: true,
      glyph: {
        ...slot,
        asset:
          resolvedPaths.length > 0
            ? {
                ...slot.asset,
                normalizedPathData: resolvedPaths,
                fillRule: 'nonzero',
                contourMetadata: undefined,
              }
            : null,
      },
    };
  }

  return { glyph: slot, processed: true };
}

/**
 * Synchronous variant of `prepareTransientProjectForExportAsync` used by synchronous
 * multi-format exports so outlines and composites are normalized once across OTF/TTF/WOFF.
 */
export function prepareTransientProjectForExport(
  project: FontProject,
  removeOverlapsOnExport: boolean,
): FontProject {
  if (!projectNeedsExportCleaning(project, removeOverlapsOnExport)) {
    return project;
  }
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const nextGlyphs = project.glyphs.map(
    (slot) => cleanSingleGlyphForExport(slot, glyphsById, removeOverlapsOnExport).glyph,
  );
  return {
    ...project,
    glyphs: nextGlyphs,
  };
}

/**
 * Prepares a non-destructive transient shallow clone of `project` with clean `nonzero`
 * export contours (and flattened composite glyphs) resolved in chunks so Worker cancellation
 * and UI responsiveness remain smooth across 100+ glyph projects. Never mutates caller state.
 */
export async function prepareTransientProjectForExportAsync(
  project: FontProject,
  removeOverlapsOnExport: boolean,
  options: {
    chunkSize?: number;
    shouldCancel?: () => boolean;
    yieldTurn?: () => Promise<void>;
  } = {},
): Promise<TransientExportCleanResult> {
  const chunkSize = Math.max(1, options.chunkSize ?? 12);
  const shouldCancel = options.shouldCancel ?? (() => false);
  const yieldTurn = options.yieldTurn ?? defaultYieldTurn;

  if (shouldCancel()) {
    return { project, cleanedCount: 0, cancelled: true };
  }

  if (!projectNeedsExportCleaning(project, removeOverlapsOnExport)) {
    return { project, cleanedCount: 0, cancelled: false };
  }

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const nextGlyphs: GlyphDefinition[] = new Array(project.glyphs.length);
  let processedOutlined = 0;

  for (let i = 0; i < project.glyphs.length; i += 1) {
    const cleaned = cleanSingleGlyphForExport(
      project.glyphs[i],
      glyphsById,
      removeOverlapsOnExport,
    );
    nextGlyphs[i] = cleaned.glyph;
    if (!cleaned.processed) {
      continue;
    }

    processedOutlined += 1;

    if (processedOutlined % chunkSize === 0 && i < project.glyphs.length - 1) {
      await yieldTurn();
      if (shouldCancel()) {
        return { project, cleanedCount: processedOutlined, cancelled: true };
      }
    }
  }

  return {
    project: {
      ...project,
      glyphs: nextGlyphs,
    },
    cleanedCount: processedOutlined,
    cancelled: false,
  };
}
