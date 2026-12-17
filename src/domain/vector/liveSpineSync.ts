import { realignDependentSmartDots } from '../arabicSmartTools';
import { buildGlyphLookupMap, syncDependentGlyphMetrics } from '../componentResolver';
import { propagateLinkedMetrics } from '../metricsLinking';
import {
  buildEditableGraphFromGlyph,
  buildGlyphAssetForOutline,
  serializeGraphToGlyphAssetUpdate,
  type EditableContour,
  type EditableGlyphGraph,
} from '../nodeTool/nodeGraphCodec';
import { computeOpticalSidebearingBalance } from '../opticalSpacingAssist';
import { duplicateFontProject } from '../projectFactory';
import type {
  FontProject,
  GlyphDefinition,
  GlyphMetrics,
  LiveSpineStroke,
  SpineCapStyle,
  SpineWidthMode,
} from '../types';
import {
  buildLiveSpineContours,
  cloneLiveSpineStroke,
  createLiveSpineFromDraftPoints,
  scaleLiveSpineWidth,
  type SpinePresetId,
} from './liveSpineEngine';
import { round2 } from './vectorShapesAndPen';

export type GlyphLiveSpinePatch = Pick<GlyphDefinition, 'status' | 'asset' | 'metrics'>;

/**
 * Transforms a raw-asset-space `LiveSpineStroke` into canvas font-unit space
 * using the glyph's `scaleX / scaleY / offsetX / offsetY`.
 */
export function transformLiveSpineToFontSpace(
  spine: LiveSpineStroke,
  metrics: Pick<GlyphMetrics, 'scaleX' | 'scaleY' | 'offsetX' | 'offsetY'>,
): LiveSpineStroke {
  const { scaleX, scaleY, offsetX, offsetY } = metrics;
  const isIdentity =
    Math.abs(scaleX - 1) < 1e-6 &&
    Math.abs(scaleY - 1) < 1e-6 &&
    Math.abs(offsetX) < 1e-6 &&
    Math.abs(offsetY) < 1e-6;
  if (isIdentity) {
    return cloneLiveSpineStroke(spine);
  }
  const widthScale = Math.sqrt(Math.max(1e-4, Math.abs(scaleX * scaleY)));
  return {
    ...cloneLiveSpineStroke(spine),
    baseWidth: round2(Math.max(2, spine.baseWidth * widthScale)),
    nodes: spine.nodes.map((n) => ({
      ...n,
      x: round2(n.x * scaleX + offsetX),
      y: round2(n.y * scaleY + offsetY),
      handleIn: n.handleIn
        ? {
            x: round2(n.handleIn.x * scaleX + offsetX),
            y: round2(n.handleIn.y * scaleY + offsetY),
          }
        : null,
      handleOut: n.handleOut
        ? {
            x: round2(n.handleOut.x * scaleX + offsetX),
            y: round2(n.handleOut.y * scaleY + offsetY),
          }
        : null,
    })),
    widthStops: spine.widthStops.map((s) => ({
      ...s,
      widthLeft: round2(Math.max(0.5, s.widthLeft * widthScale)),
      widthRight: round2(Math.max(0.5, s.widthRight * widthScale)),
    })),
  };
}

/**
 * Inverse-transforms a font-unit-space `LiveSpineStroke` back into raw asset space
 * for storage inside `glyph.asset.liveSpines`.
 */
export function transformLiveSpineToRawSpace(
  spine: LiveSpineStroke,
  metrics: Pick<GlyphMetrics, 'scaleX' | 'scaleY' | 'offsetX' | 'offsetY'>,
): LiveSpineStroke {
  const safeScaleX = Math.abs(metrics.scaleX) < 1e-6 ? 1 : metrics.scaleX;
  const safeScaleY = Math.abs(metrics.scaleY) < 1e-6 ? 1 : metrics.scaleY;
  const isIdentity =
    Math.abs(safeScaleX - 1) < 1e-6 &&
    Math.abs(safeScaleY - 1) < 1e-6 &&
    Math.abs(metrics.offsetX) < 1e-6 &&
    Math.abs(metrics.offsetY) < 1e-6;
  if (isIdentity) {
    return cloneLiveSpineStroke(spine);
  }
  const invWidthScale = 1 / Math.sqrt(Math.max(1e-4, Math.abs(safeScaleX * safeScaleY)));
  return {
    ...cloneLiveSpineStroke(spine),
    baseWidth: round2(Math.max(2, spine.baseWidth * invWidthScale)),
    nodes: spine.nodes.map((n) => ({
      ...n,
      x: round2((n.x - metrics.offsetX) / safeScaleX),
      y: round2((n.y - metrics.offsetY) / safeScaleY),
      handleIn: n.handleIn
        ? {
            x: round2((n.handleIn.x - metrics.offsetX) / safeScaleX),
            y: round2((n.handleIn.y - metrics.offsetY) / safeScaleY),
          }
        : null,
      handleOut: n.handleOut
        ? {
            x: round2((n.handleOut.x - metrics.offsetX) / safeScaleX),
            y: round2((n.handleOut.y - metrics.offsetY) / safeScaleY),
          }
        : null,
    })),
    widthStops: spine.widthStops.map((s) => ({
      ...s,
      widthLeft: round2(Math.max(0.5, s.widthLeft * invWidthScale)),
      widthRight: round2(Math.max(0.5, s.widthRight * invWidthScale)),
    })),
  };
}

/**
 * Returns all `LiveSpineStroke` entries of a glyph transformed into font-unit space
 * ready for canvas display, hit-testing, and inspector editing.
 */
export function getGlyphLiveSpinesInFontSpace(glyph: GlyphDefinition): LiveSpineStroke[] {
  const raw = glyph.asset?.liveSpines;
  if (!raw || raw.length === 0) return [];
  return raw.map((sp) => transformLiveSpineToFontSpace(sp, glyph.metrics));
}

/**
 * Non-destructively synchronizes a glyph's `liveSpines` (passed in font-unit space)
 * into `normalizedPathData`, `contourMetadata`, `boundsInFontUnits`, and `metrics`,
 * while preserving every manual (non-spine) contour untouched.
 */
export function syncGlyphAssetLiveSpines(
  glyph: GlyphDefinition,
  fontSpaceSpines: readonly LiveSpineStroke[],
  options?: { excludeContourIds?: ReadonlySet<string> },
): GlyphLiveSpinePatch {
  const existingGraph = buildEditableGraphFromGlyph(glyph);
  const excludeIds = options?.excludeContourIds;

  // Keep all manual contours (no sourceSpineId) untouched
  const manualContours: EditableContour[] = existingGraph.contours.filter((c) => {
    if (c.layerMeta?.sourceSpineId) return false;
    if (excludeIds && excludeIds.has(c.id)) return false;
    return true;
  });

  // Expand each live spine in font space
  const generatedContours: EditableContour[] = [];
  for (const spine of fontSpaceSpines) {
    const built = buildLiveSpineContours(
      spine,
      manualContours.length + generatedContours.length,
    );
    generatedContours.push(...built);
  }

  const combinedContours: EditableContour[] = [...manualContours, ...generatedContours].map(
    (c, idx) => ({
      ...c,
      pathIndex: idx,
      subpathIndex: 0,
    }),
  );

  const nextGraph: EditableGlyphGraph = {
    contours: combinedContours,
    pathEntryCount: combinedContours.length,
  };

  const update = serializeGraphToGlyphAssetUpdate(nextGraph, glyph);
  const rawSpines = fontSpaceSpines.map((sp) => transformLiveSpineToRawSpace(sp, glyph.metrics));

  return {
    status:
      glyph.status === 'empty' && combinedContours.length > 0
        ? 'imported'
        : glyph.status,
    asset: buildGlyphAssetForOutline(
      glyph,
      update.normalizedPathData,
      update.boundsInFontUnits,
      update.cornerNodeKeys,
      update.contourMetadata ?? null,
      rawSpines.length > 0 ? rawSpines : null,
    ),
    metrics: update.metrics,
  };
}

/**
 * Updates an existing live spine by ID (or appends it if new) and resyncs the glyph asset.
 */
export function updateLiveSpineInGlyph(
  glyph: GlyphDefinition,
  updatedFontSpine: LiveSpineStroke,
): GlyphLiveSpinePatch {
  const existing = getGlyphLiveSpinesInFontSpace(glyph);
  const idx = existing.findIndex((sp) => sp.id === updatedFontSpine.id);
  const next =
    idx >= 0
      ? existing.map((sp, i) => (i === idx ? cloneLiveSpineStroke(updatedFontSpine) : sp))
      : [...existing, cloneLiveSpineStroke(updatedFontSpine)];
  return syncGlyphAssetLiveSpines(glyph, next);
}

/**
 * Removes a live spine and its generated contours while keeping all manual contours intact.
 */
export function removeLiveSpineFromGlyph(
  glyph: GlyphDefinition,
  spineId: string,
): GlyphLiveSpinePatch {
  const existing = getGlyphLiveSpinesInFontSpace(glyph);
  const next = existing.filter((sp) => sp.id !== spineId);
  return syncGlyphAssetLiveSpines(glyph, next);
}

/**
 * Permanently bakes a `LiveSpineStroke` into standard editable Bézier contour(s)
 * by stripping `sourceSpineId` from its generated contour metadata and removing
 * the spine from `asset.liveSpines`.
 */
export function bakeLiveSpineToOutline(
  glyph: GlyphDefinition,
  spineId: string,
): { patch: GlyphLiveSpinePatch; bakedContourCount: number } {
  const existingSpines = getGlyphLiveSpinesInFontSpace(glyph);
  const targetSpine = existingSpines.find((sp) => sp.id === spineId);
  const existingGraph = buildEditableGraphFromGlyph(glyph);

  let bakedContourCount = 0;
  const nextContours: EditableContour[] = [];
  for (const contour of existingGraph.contours) {
    if (contour.layerMeta?.sourceSpineId === spineId) {
      bakedContourCount += 1;
      const { sourceSpineId: _stripped, ...restMeta } = contour.layerMeta;
      nextContours.push({
        ...contour,
        layerMeta: {
          ...restMeta,
          name: restMeta.name || targetSpine?.name || 'Baked Outline',
        },
      });
    } else if (!contour.layerMeta?.sourceSpineId) {
      nextContours.push(contour);
    }
  }

  // Re-generate remaining unbaked spines cleanly
  const remainingSpines = existingSpines.filter((sp) => sp.id !== spineId);
  for (const sp of remainingSpines) {
    const built = buildLiveSpineContours(sp, nextContours.length);
    nextContours.push(...built);
  }

  const reindexed = nextContours.map((c, idx) => ({
    ...c,
    pathIndex: idx,
    subpathIndex: 0,
  }));

  const update = serializeGraphToGlyphAssetUpdate(
    { contours: reindexed, pathEntryCount: reindexed.length },
    glyph,
  );
  const rawRemaining = remainingSpines.map((sp) =>
    transformLiveSpineToRawSpace(sp, glyph.metrics),
  );

  return {
    bakedContourCount,
    patch: {
      status: glyph.status === 'empty' && reindexed.length > 0 ? 'imported' : glyph.status,
      asset: buildGlyphAssetForOutline(
        glyph,
        update.normalizedPathData,
        update.boundsInFontUnits,
        update.cornerNodeKeys,
        update.contourMetadata ?? null,
        rawRemaining.length > 0 ? rawRemaining : null,
      ),
      metrics: update.metrics,
    },
  };
}

/**
 * Converts an existing open (or selected) manual `EditableContour` inside a glyph
 * into a live variable-width `LiveSpineStroke`, removing the raw contour.
 */
export function convertOpenContourToLiveSpine(
  glyph: GlyphDefinition,
  contourId: string,
  options?: {
    mode?: SpineWidthMode;
    baseWidth?: number;
    baseAngleDeg?: number;
    baseContrast?: number;
    startCap?: SpineCapStyle;
    endCap?: SpineCapStyle;
    presetId?: SpinePresetId;
  },
): { patch: GlyphLiveSpinePatch; createdSpine: LiveSpineStroke } | null {
  const graph = buildEditableGraphFromGlyph(glyph);
  const target = graph.contours.find((c) => c.id === contourId);
  if (!target || target.nodes.length < 2 || target.layerMeta?.sourceSpineId) {
    return null;
  }

  const existingSpines = getGlyphLiveSpinesInFontSpace(glyph);
  const spineName =
    target.layerMeta?.name || `Live Spine ${existingSpines.length + 1}`;

  const createdSpine = createLiveSpineFromDraftPoints(
    target.nodes.map((n) => ({
      x: n.x,
      y: n.y,
      handleIn: n.handleIn ? { ...n.handleIn } : null,
      handleOut: n.handleOut ? { ...n.handleOut } : null,
      nodeType: n.nodeType,
    })),
    {
      name: spineName,
      closed: target.closed,
      mode: options?.mode ?? 'perpendicular',
      baseWidth: options?.baseWidth ?? 72,
      baseAngleDeg: options?.baseAngleDeg ?? 38,
      baseContrast: options?.baseContrast ?? 0.2,
      startCap: options?.startCap ?? 'round',
      endCap: options?.endCap ?? 'round',
      presetId: options?.presetId,
    },
  );

  const patch = syncGlyphAssetLiveSpines(glyph, [...existingSpines, createdSpine], {
    excludeContourIds: new Set([contourId]),
  });

  return { patch, createdSpine };
}

/**
 * Batch-scales every `LiveSpineStroke` across the entire `FontProject` by `factor`,
 * resyncing each affected glyph's outlines and side bearings non-destructively.
 */
export function scaleProjectLiveSpinesWeight(
  project: FontProject,
  factor: number,
): {
  project: FontProject;
  affectedGlyphCount: number;
  totalSpineCount: number;
} {
  let affectedGlyphCount = 0;
  let totalSpineCount = 0;
  const now = new Date().toISOString();

  const nextGlyphs = project.glyphs.map((glyph) => {
    const spines = getGlyphLiveSpinesInFontSpace(glyph);
    if (spines.length === 0) return glyph;

    const scaled = spines.map((sp) => scaleLiveSpineWidth(sp, factor));
    const patch = syncGlyphAssetLiveSpines(glyph, scaled);
    affectedGlyphCount += 1;
    totalSpineCount += scaled.length;
    return {
      ...glyph,
      ...patch,
      updatedAt: now,
    };
  });

  const synced = syncDependentGlyphMetrics(nextGlyphs);
  const propagated = propagateLinkedMetrics(synced).glyphs;
  return {
    project: {
      ...project,
      glyphs: realignDependentSmartDots(propagated, undefined, project.metrics),
      updatedAt: now,
    },
    affectedGlyphCount,
    totalSpineCount,
  };
}

export interface ProjectLiveSpineStylePatch {
  /** Optional relative width multiplier (e.g. 1.15 for +15%, 0.85 for -15%) */
  widthScale?: number;
  /** Optional global calligraphic Qalam nib angle in degrees (0..180) */
  angleDeg?: number;
  /** Optional global Qalam contrast ratio (0.05..1.0) */
  contrast?: number;
  /** Optional global stroke mode */
  mode?: SpineWidthMode;
  /** Optional global start terminal cap style */
  startCap?: SpineCapStyle;
  /** Optional global end terminal cap style */
  endCap?: SpineCapStyle;
}

/**
 * Synchronizes global Qalam/Spine styling parameters (angle, contrast, caps, mode,
 * and optional relative width scale) across every `LiveSpineStroke` in the project.
 */
export function syncProjectLiveSpineStyle(
  project: FontProject,
  stylePatch: ProjectLiveSpineStylePatch,
): {
  project: FontProject;
  affectedGlyphCount: number;
  totalSpineCount: number;
} {
  let affectedGlyphCount = 0;
  let totalSpineCount = 0;
  const now = new Date().toISOString();

  const nextGlyphs = project.glyphs.map((glyph) => {
    const spines = getGlyphLiveSpinesInFontSpace(glyph);
    if (spines.length === 0) return glyph;

    const updatedSpines = spines.map((sp) => {
      let next =
        stylePatch.widthScale !== undefined &&
        Number.isFinite(stylePatch.widthScale) &&
        stylePatch.widthScale > 0 &&
        Math.abs(stylePatch.widthScale - 1) > 1e-4
          ? scaleLiveSpineWidth(sp, stylePatch.widthScale)
          : cloneLiveSpineStroke(sp);

      if (stylePatch.mode !== undefined) {
        next = { ...next, mode: stylePatch.mode };
      }
      if (stylePatch.angleDeg !== undefined && Number.isFinite(stylePatch.angleDeg)) {
        const clampedAngle = Math.max(0, Math.min(180, Math.round(stylePatch.angleDeg)));
        next = {
          ...next,
          baseAngleDeg: clampedAngle,
          widthStops: next.widthStops.map((st) => ({
            ...st,
            angleDeg: clampedAngle,
          })),
        };
      }
      if (stylePatch.contrast !== undefined && Number.isFinite(stylePatch.contrast)) {
        const clampedContrast = Math.max(0.05, Math.min(1, Number(stylePatch.contrast.toFixed(2))));
        next = {
          ...next,
          baseContrast: clampedContrast,
          widthStops: next.widthStops.map((st) => ({
            ...st,
            contrast: clampedContrast,
          })),
        };
      }
      if (stylePatch.startCap !== undefined) {
        next = { ...next, startCap: stylePatch.startCap };
      }
      if (stylePatch.endCap !== undefined) {
        next = { ...next, endCap: stylePatch.endCap };
      }
      return next;
    });

    const patch = syncGlyphAssetLiveSpines(glyph, updatedSpines);
    affectedGlyphCount += 1;
    totalSpineCount += updatedSpines.length;
    return {
      ...glyph,
      ...patch,
      updatedAt: now,
    };
  });

  if (totalSpineCount === 0) {
    return {
      project,
      affectedGlyphCount: 0,
      totalSpineCount: 0,
    };
  }

  const synced = syncDependentGlyphMetrics(nextGlyphs);
  const propagated = propagateLinkedMetrics(synced).glyphs;
  return {
    project: {
      ...project,
      glyphs: realignDependentSmartDots(propagated, undefined, project.metrics),
      updatedAt: now,
    },
    affectedGlyphCount,
    totalSpineCount,
  };
}

export interface WeightVariantPreset {
  id: 'light' | 'medium' | 'bold' | 'black';
  styleName: string;
  labelAr: string;
  multiplier: number;
}

export const WEIGHT_VARIANT_PRESETS: readonly WeightVariantPreset[] = [
  { id: 'light', styleName: 'Light', labelAr: 'خفيف Light', multiplier: 0.72 },
  { id: 'medium', styleName: 'Medium', labelAr: 'متوسط Medium', multiplier: 1.18 },
  { id: 'bold', styleName: 'Bold', labelAr: 'عريض Bold', multiplier: 1.38 },
  { id: 'black', styleName: 'Black', labelAr: 'سميك Black', multiplier: 1.62 },
];

/**
 * Generates a brand-new editable weight variant project (e.g. Light / Medium / Bold)
 * by cloning the source project, scaling all Live Variable Spines by `weightMultiplier`,
 * updating subfamily metadata, and optionally rebalancing optical sidebearings.
 */
export function createWeightVariantProject(
  sourceProject: FontProject,
  options: {
    styleName: string;
    weightMultiplier: number;
    rebalanceSpacing?: boolean;
  },
): {
  variantProject: FontProject;
  affectedGlyphCount: number;
  totalSpineCount: number;
  rebalancedCount: number;
} {
  const cloned = duplicateFontProject(sourceProject);
  const now = new Date().toISOString();
  const baseWithMetadata: FontProject = {
    ...cloned,
    metadata: {
      ...sourceProject.metadata,
      styleName: options.styleName.trim() || 'Bold',
    },
    updatedAt: now,
  };

  const scaled = scaleProjectLiveSpinesWeight(baseWithMetadata, options.weightMultiplier);
  let workingProject = scaled.project;
  let rebalancedCount = 0;

  if (options.rebalanceSpacing !== false && scaled.affectedGlyphCount > 0) {
    const glyphsById = buildGlyphLookupMap(workingProject.glyphs);
    const balance = computeOpticalSidebearingBalance(
      workingProject.glyphs,
      glyphsById,
      workingProject.metrics,
    );
    if (balance.proposals.length > 0) {
      const proposalById = new Map(balance.proposals.map((p) => [p.glyphId, p]));
      const rebalancedGlyphs = workingProject.glyphs.map((g) => {
        const prop = proposalById.get(g.id);
        if (!prop) return g;
        rebalancedCount += 1;
        return {
          ...g,
          metrics: prop.nextMetrics,
          ...(prop.nextComponents ? { components: prop.nextComponents } : {}),
          updatedAt: now,
        };
      });
      const synced = syncDependentGlyphMetrics(rebalancedGlyphs);
      const propagated = propagateLinkedMetrics(synced).glyphs;
      workingProject = {
        ...workingProject,
        glyphs: realignDependentSmartDots(propagated, undefined, workingProject.metrics),
        updatedAt: now,
      };
    }
  }

  return {
    variantProject: workingProject,
    affectedGlyphCount: scaled.affectedGlyphCount,
    totalSpineCount: scaled.totalSpineCount,
    rebalancedCount,
  };
}
