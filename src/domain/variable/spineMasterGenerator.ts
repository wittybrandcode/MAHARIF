import {
  buildGlyphLookupMap,
  computePathDataBounds,
  glyphHasResolvedArtwork,
  resolveGlyphComposite,
  transformPathDataAffine,
} from '../componentResolver';
import { getExportableGlyphPathData } from '../glyphLayers';
import type {
  Anchor,
  BoundingBox,
  FontMetrics,
  FontProject,
  GlyphDefinition,
  LiveSpineStroke,
} from '../types';
import {
  cloneLiveSpineStroke,
  expandLiveSpineMastersLocked,
  scaleLiveSpineWidth,
} from '../vector/liveSpineEngine';
import { getGlyphLiveSpinesInFontSpace } from '../vector/liveSpineSync';
import { checkGlyphMasterCompatibility } from './masterCompatibility';
import {
  configureVariableAxes,
  createDefaultWeightVariableConfig,
  getDefaultMaster,
} from './variableDesignSpace';
import type {
  FontMaster,
  FontMasterLayer,
  VariableFontConfig,
} from './variableTypes';

const SMART_DOT_COMP_PREFIX = 'comp_smartdot_';
const MAX_COMPOSITE_DEPTH = 8;

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

/**
 * Scales a font-space `LiveSpineStroke` for a specific Variable Font master
 * (applying `weightMultiplier` and optional calligraphic nib `contrastOverride`)
 * without altering centerline node count, handles, or terminal styles.
 */
export function scaleLiveSpineForMaster(
  spine: LiveSpineStroke,
  weightMultiplier: number,
  contrastOverride?: number,
): LiveSpineStroke {
  const safeMult = clamp(weightMultiplier, 0.25, 3.5);
  let scaled =
    Math.abs(safeMult - 1) > 1e-4
      ? scaleLiveSpineWidth(spine, safeMult)
      : cloneLiveSpineStroke(spine);

  if (contrastOverride !== undefined && Number.isFinite(contrastOverride)) {
    const safeContrast = clamp(Number(contrastOverride.toFixed(3)), 0.05, 1.0);
    scaled = {
      ...scaled,
      mode: 'calligraphic',
      baseContrast: safeContrast,
      widthStops: scaled.widthStops.map((stop) => ({
        ...stop,
        contrast: safeContrast,
      })),
    };
  }

  return scaled;
}

export interface ArabicMasterMetricShift {
  shiftX: number;
  advanceWidth: number;
  leftSideBearing: number;
}

/**
 * Computes Arabic-joining-aware horizontal shift and advance width for a non-default
 * master outline so cursive seams (`init` left, `fina` right, `medi`/`tatweel` bilateral)
 * remain pinned with 0u drift across Light -> Regular -> Bold -> Black, and marks keep 0 advance.
 */
export function computeArabicMasterMetricShift(params: {
  glyph: Pick<GlyphDefinition, 'form' | 'joiningType' | 'metrics'>;
  defaultBounds: BoundingBox | null;
  masterBounds: BoundingBox | null;
  weightMultiplier: number;
}): ArabicMasterMetricShift {
  const { glyph, defaultBounds, masterBounds, weightMultiplier } = params;
  const dAdv = Math.max(0, Math.round(glyph.metrics.advanceWidth));

  if (!defaultBounds || !masterBounds) {
    return {
      shiftX: 0,
      advanceWidth: glyph.form === 'mark' ? 0 : dAdv,
      leftSideBearing: Math.round(glyph.metrics.leftSideBearing),
    };
  }

  const dMinX = defaultBounds.minX;
  const dMaxX = defaultBounds.maxX;
  const dWidth = defaultBounds.width;
  const dCenterX = (dMinX + dMaxX) * 0.5;

  const mMinX = masterBounds.minX;
  const mMaxX = masterBounds.maxX;
  const mWidth = masterBounds.width;
  const mCenterX = (mMinX + mMaxX) * 0.5;

  // Arabic marks MUST keep zero advance width and expand symmetrically around their center
  if (glyph.form === 'mark') {
    const shiftX = Math.round(dCenterX - mCenterX);
    return {
      shiftX,
      advanceWidth: 0,
      leftSideBearing: Math.round(mMinX + shiftX),
    };
  }

  // Bilateral joining forms (`medial` + `tatweel` kashida): lock BOTH left and right seams
  if (glyph.form === 'medial' || glyph.joiningType === 'join_causing') {
    const shiftX = Math.round(dMinX - mMinX);
    const shiftedMaxX = mMaxX + shiftX;
    const defaultRsb = dAdv - dMaxX;
    const nextAdv = Math.max(0, Math.round(shiftedMaxX + defaultRsb));
    return {
      shiftX,
      advanceWidth: nextAdv,
      leftSideBearing: Math.round(mMinX + shiftX),
    };
  }

  // Left-joining (`initial`): pin left joining edge (`x ≈ dMinX`) and expand advance on the right
  if (glyph.form === 'initial') {
    const shiftX = Math.round(dMinX - mMinX);
    const shiftedMaxX = mMaxX + shiftX;
    const defaultRsb = dAdv - dMaxX;
    const nextAdv = Math.max(0, Math.round(shiftedMaxX + defaultRsb));
    return {
      shiftX,
      advanceWidth: nextAdv,
      leftSideBearing: Math.round(mMinX + shiftX),
    };
  }

  // Right-joining (`final`): pin right joining edge (`advanceWidth - maxX === defaultRsb`)
  if (glyph.form === 'final') {
    const defaultRsb = dAdv - dMaxX;
    const widthDelta = mWidth - dWidth;
    const nextAdv = Math.max(0, Math.round(dAdv + widthDelta));
    const targetMaxX = nextAdv - defaultRsb;
    const shiftX = Math.round(targetMaxX - mMaxX);
    return {
      shiftX,
      advanceWidth: nextAdv,
      leftSideBearing: Math.round(mMinX + shiftX),
    };
  }

  // Isolated / ligature / symbol: optical expansion with gentle tightening on heavier weights
  const widthDelta = mWidth - dWidth;
  const opticalSbDelta = Math.round(-6 * (weightMultiplier - 1));
  const nextAdv = Math.max(0, Math.round(dAdv + widthDelta + opticalSbDelta * 2));
  const shiftX = Math.round(dMinX + opticalSbDelta - mMinX);
  return {
    shiftX,
    advanceWidth: nextAdv,
    leftSideBearing: Math.round(mMinX + shiftX),
  };
}

/**
 * Shifts Arabic mark, base, and cursive anchors (`top`, `bottom`, `mark_top`, `mark_bottom`,
 * `entry`, `exit`, `custom`) to track stroke thickness growth across masters so diacritics
 * never collide with heavier Bold/Black outlines.
 */
export function computeMasterShiftedAnchors(params: {
  defaultAnchors: readonly Anchor[];
  defaultBounds: BoundingBox | null;
  shiftedMasterBounds: BoundingBox | null;
  shiftX: number;
  defaultAdvanceWidth: number;
  masterAdvanceWidth: number;
  weightMultiplier: number;
  avgStrokeWidth: number;
}): Anchor[] {
  const {
    defaultAnchors,
    defaultBounds,
    shiftedMasterBounds,
    shiftX,
    defaultAdvanceWidth,
    masterAdvanceWidth,
    weightMultiplier,
    avgStrokeWidth,
  } = params;

  if (defaultAnchors.length === 0) return [];

  const rawDyTop =
    defaultBounds && shiftedMasterBounds
      ? shiftedMasterBounds.maxY - defaultBounds.maxY
      : avgStrokeWidth * (weightMultiplier - 1) * 0.5;
  const rawDyBottom =
    defaultBounds && shiftedMasterBounds
      ? shiftedMasterBounds.minY - defaultBounds.minY
      : -avgStrokeWidth * (weightMultiplier - 1) * 0.5;

  // Guarantee monotonic clearance: heavier weights never push top anchors down or bottom anchors up
  const dyTop =
    weightMultiplier >= 1
      ? Math.round(Math.max(0, rawDyTop))
      : Math.round(Math.min(0, rawDyTop));
  const dyBottom =
    weightMultiplier >= 1
      ? Math.round(Math.min(0, rawDyBottom))
      : Math.round(Math.max(0, rawDyBottom));

  const dxCenter =
    defaultBounds && shiftedMasterBounds
      ? Math.round(
          ((shiftedMasterBounds.minX + shiftedMasterBounds.maxX) -
            (defaultBounds.minX + defaultBounds.maxX)) *
            0.5,
        )
      : shiftX;
  const advDelta = masterAdvanceWidth - defaultAdvanceWidth;

  return defaultAnchors.map((anc) => {
    if (anc.anchorClass === 'top') {
      // Base top anchor rises as the base letter thickens upward
      return {
        ...anc,
        x: Math.round(anc.x + dxCenter),
        y: Math.round(anc.y + dyTop),
      };
    }
    if (anc.anchorClass === 'bottom') {
      // Base bottom anchor drops as the base letter thickens downward
      return {
        ...anc,
        x: Math.round(anc.x + dxCenter),
        y: Math.round(anc.y + dyBottom),
      };
    }
    if (anc.anchorClass === 'mark_top') {
      // Top diacritic attachment point sits at the bottom of the mark: drops by dyBottom so
      // `base.top.y - mark.mark_top.y` rises by BOTH base growth and mark growth!
      return {
        ...anc,
        x: Math.round(anc.x + dxCenter),
        y: Math.round(anc.y + dyBottom),
      };
    }
    if (anc.anchorClass === 'mark_bottom') {
      // Bottom diacritic attachment point sits at the top of the mark: rises by dyTop so
      // `base.bottom.y - mark.mark_bottom.y` drops by BOTH base growth and mark growth!
      return {
        ...anc,
        x: Math.round(anc.x + dxCenter),
        y: Math.round(anc.y + dyTop),
      };
    }
    if (anc.anchorClass === 'entry') {
      return {
        ...anc,
        x: Math.round(anc.x + advDelta),
        y: Math.round(anc.y),
      };
    }
    if (anc.anchorClass === 'exit') {
      return {
        ...anc,
        x: Math.round(anc.x + shiftX),
        y: Math.round(anc.y),
      };
    }
    return {
      ...anc,
      x: Math.round(anc.x + dxCenter),
      y: Math.round(anc.y + Math.round((dyTop + dyBottom) * 0.5)),
    };
  });
}

function getManualFontUnitPathsForGlyph(glyph: GlyphDefinition): string[] {
  if (!glyph.asset || glyph.asset.normalizedPathData.length === 0) return [];
  const meta = glyph.asset.contourMetadata;
  const hasSpineMeta = Boolean(meta && meta.some((m) => Boolean(m.sourceSpineId)));
  if (!hasSpineMeta && glyph.asset.liveSpines && glyph.asset.liveSpines.length > 0) {
    // Starter/baked glyphs whose static normalizedPathData was boolean-unioned from liveSpines
    // have no separate manual contours; liveSpines are the full parametric source.
    return [];
  }

  const rawManual: string[] = [];
  for (let i = 0; i < glyph.asset.normalizedPathData.length; i += 1) {
    const m = meta?.[i];
    if (m?.sourceSpineId) continue;
    if (m && m.exportable === false) continue;
    rawManual.push(glyph.asset.normalizedPathData[i]);
  }
  if (rawManual.length === 0) return [];

  return transformPathDataAffine(rawManual, {
    offsetX: glyph.metrics.offsetX,
    offsetY: glyph.metrics.offsetY,
    scaleX: glyph.metrics.scaleX,
    scaleY: glyph.metrics.scaleY,
  });
}

export interface ResolvedMasterGlyphOutline {
  normalizedPathData: string[];
  advanceWidth: number;
  leftSideBearing: number;
  anchors: Anchor[];
  bounds: BoundingBox | null;
}

/**
 * Resolves a glyph's complete Y-up font-unit outline, metrics, and anchors at a given master,
 * recursively resolving linked components from the same master and shifting smart dots
 * cleanly to avoid colliding with heavier master stems.
 */
export function resolveMasterGlyphOutline(
  project: FontProject,
  master: FontMaster,
  glyph: GlyphDefinition,
  glyphsByIdArg?: ReadonlyMap<string, GlyphDefinition>,
  depth = 0,
  visitedIds?: ReadonlySet<string>,
): ResolvedMasterGlyphOutline {
  const glyphsById = glyphsByIdArg ?? buildGlyphLookupMap(project.glyphs);
  const defaultMaster = getDefaultMaster(project.variableFont);
  const layer = master.glyphLayers[glyph.id];

  // Own paths for this master (prefer explicit master layer, else fallback to glyph own font-unit paths)
  let ownPaths: string[];
  if (layer && layer.normalizedPathData && layer.normalizedPathData.length > 0) {
    ownPaths = [...layer.normalizedPathData];
  } else {
    const rawExportable = getExportableGlyphPathData(glyph);
    ownPaths =
      rawExportable.length > 0
        ? transformPathDataAffine(rawExportable, {
            offsetX: glyph.metrics.offsetX,
            offsetY: glyph.metrics.offsetY,
            scaleX: glyph.metrics.scaleX,
            scaleY: glyph.metrics.scaleY,
          })
        : [];
  }

  const combinedPaths: string[] = [...ownPaths];
  const visibleComps = (glyph.components ?? [])
    .filter((c) => c.visible !== false)
    .sort((a, b) => a.order - b.order);

  if (visibleComps.length > 0 && depth < MAX_COMPOSITE_DEPTH) {
    const nextVisited = new Set(visitedIds ?? []);
    nextVisited.add(glyph.id);

    // Pre-compute primary non-dot base component bounds growth (for smart-dot vertical clearance)
    let baseDyTop = 0;
    let baseDyBottom = 0;
    let baseCenterY = project.metrics.arabicBodyHeight * 0.5;
    let baseDxCenter = 0;

    if (!master.isDefault && defaultMaster) {
      const primaryBaseComp = visibleComps.find(
        (c) => !c.id.startsWith(SMART_DOT_COMP_PREFIX),
      );
      if (primaryBaseComp) {
        const baseGlyph = glyphsById.get(primaryBaseComp.sourceGlyphId);
        if (baseGlyph && !nextVisited.has(baseGlyph.id)) {
          const defBase = resolveMasterGlyphOutline(
            project,
            defaultMaster,
            baseGlyph,
            glyphsById,
            depth + 1,
            nextVisited,
          );
          const curBase = resolveMasterGlyphOutline(
            project,
            master,
            baseGlyph,
            glyphsById,
            depth + 1,
            nextVisited,
          );
          if (defBase.bounds && curBase.bounds) {
            baseDyTop = Math.round(curBase.bounds.maxY - defBase.bounds.maxY);
            baseDyBottom = Math.round(curBase.bounds.minY - defBase.bounds.minY);
            baseCenterY = (defBase.bounds.minY + defBase.bounds.maxY) * 0.5 + primaryBaseComp.offsetY;
            baseDxCenter = Math.round(
              ((curBase.bounds.minX + curBase.bounds.maxX) -
                (defBase.bounds.minX + defBase.bounds.maxX)) *
                0.5,
            );
          }
        }
      }
    }

    for (const comp of visibleComps) {
      if (nextVisited.has(comp.sourceGlyphId)) continue;
      const srcGlyph = glyphsById.get(comp.sourceGlyphId);
      if (!srcGlyph) continue;

      const resolvedSrc = resolveMasterGlyphOutline(
        project,
        master,
        srcGlyph,
        glyphsById,
        depth + 1,
        nextVisited,
      );
      if (resolvedSrc.normalizedPathData.length === 0) continue;

      let extraOffsetX = 0;
      let extraOffsetY = 0;
      if (!master.isDefault && comp.id.startsWith(SMART_DOT_COMP_PREFIX) && resolvedSrc.bounds) {
        const dotCenterY =
          (resolvedSrc.bounds.minY + resolvedSrc.bounds.maxY) * 0.5 + comp.offsetY;
        extraOffsetX = baseDxCenter;
        extraOffsetY = dotCenterY >= baseCenterY ? baseDyTop : baseDyBottom;
      }

      const transformed = transformPathDataAffine(resolvedSrc.normalizedPathData, {
        offsetX: comp.offsetX + extraOffsetX,
        offsetY: comp.offsetY + extraOffsetY,
        scaleX: comp.scaleX,
        scaleY: comp.scaleY,
        rotationDeg: comp.rotationDeg,
      });
      combinedPaths.push(...transformed);
    }
  }

  const bounds = computePathDataBounds(combinedPaths);
  const advanceWidth =
    layer !== undefined
      ? Math.max(0, Math.round(layer.advanceWidth))
      : glyph.form === 'mark'
        ? 0
        : Math.max(0, Math.round(glyph.metrics.advanceWidth));
  const leftSideBearing =
    layer !== undefined
      ? Math.round(layer.leftSideBearing)
      : bounds
        ? Math.round(bounds.minX)
        : Math.round(glyph.metrics.leftSideBearing);
  const anchors =
    layer !== undefined
      ? layer.anchors.map((a) => ({ ...a }))
      : glyph.anchors.map((a) => ({ ...a }));

  return {
    normalizedPathData: combinedPaths,
    advanceWidth,
    leftSideBearing,
    anchors,
    bounds,
  };
}

export interface GenerateVariableMastersOptions {
  /** Overwrite `manual_override` masters too (default false — preserves hand-edited masters). */
  forceOverwriteManual?: boolean;
  /** Synchronized cubic fit tolerance in font units (default 1.1u). */
  fitTolerance?: number;
  /** Keep existing non-default `manual_override` glyph layers intact (default true). */
  preserveManualGlyphLayers?: boolean;
  /** Explicitly enable (`true`) or disable (`false`) the 2nd Arabic `CNTR` Qalam Contrast axis. */
  enableContrastAxis?: boolean;
  /** Explicitly enable (`true`) or disable (`false`) the `wdth` Width axis (75–125). */
  enableWidthAxis?: boolean;
  /** Explicitly enable (`true`) or disable (`false`) the `KASH` Kashida elongation axis (0–100). */
  enableKashidaAxis?: boolean;
}

/**
 * Computes topology-preserving horizontal scale factor for a glyph at a master
 * driven by `wdth` (`spineWidthScale`) and/or `KASH` (`spineKashidaAmount`).
 * Diacritic marks always stay at 1.0 to preserve optical balance.
 */
export function computeMasterHorizontalScale(
  glyph: Pick<GlyphDefinition, 'form' | 'joiningType' | 'unicode' | 'productionName'>,
  master: Pick<FontMaster, 'isDefault' | 'spineWidthScale' | 'spineKashidaAmount'>,
): number {
  if (master.isDefault || glyph.form === 'mark') return 1;
  let scaleX = 1;
  if (typeof master.spineWidthScale === 'number' && Number.isFinite(master.spineWidthScale)) {
    scaleX *= clamp(master.spineWidthScale, 0.5, 2.0);
  }
  if (typeof master.spineKashidaAmount === 'number' && master.spineKashidaAmount > 0) {
    const kash = clamp(master.spineKashidaAmount, 0, 1);
    const isTatweel =
      glyph.unicode === 'U+0640' ||
      glyph.joiningType === 'join_causing' ||
      glyph.productionName.toLowerCase().includes('tatweel');
    if (isTatweel) {
      scaleX *= 1 + 1.4 * kash;
    } else if (glyph.form === 'medial') {
      scaleX *= 1 + 0.32 * kash;
    } else if (glyph.form === 'initial' || glyph.form === 'final') {
      scaleX *= 1 + 0.22 * kash;
    }
  }
  return Math.abs(scaleX - 1) < 1e-4 ? 1 : scaleX;
}

function scalePathsHorizontallyAroundX(
  paths: string[],
  scaleX: number,
  centerX: number,
): string[] {
  if (Math.abs(scaleX - 1) < 1e-4 || paths.length === 0) return paths;
  return transformPathDataAffine(paths, {
    offsetX: centerX * (1 - scaleX),
    offsetY: 0,
    scaleX,
    scaleY: 1,
  });
}

function scaleSpinesHorizontallyAroundX(
  spines: LiveSpineStroke[],
  scaleX: number,
  centerX: number,
): LiveSpineStroke[] {
  if (Math.abs(scaleX - 1) < 1e-4 || spines.length === 0) return spines;
  const mapX = (x: number) => centerX + (x - centerX) * scaleX;
  return spines.map((sp) => ({
    ...sp,
    nodes: sp.nodes.map((n) => ({
      ...n,
      x: mapX(n.x),
      handleIn: n.handleIn ? { x: mapX(n.handleIn.x), y: n.handleIn.y } : null,
      handleOut: n.handleOut ? { x: mapX(n.handleOut.x), y: n.handleOut.y } : null,
    })),
  }));
}

function scaleAnchorsAroundX(
  anchors: readonly Anchor[],
  scaleX: number,
  centerX: number,
): Anchor[] {
  if (Math.abs(scaleX - 1) < 1e-4 || anchors.length === 0) {
    return anchors.map((a) => ({ ...a }));
  }
  return anchors.map((anc) => {
    if (anc.anchorClass === 'entry' || anc.anchorClass === 'exit') {
      return { ...anc };
    }
    return {
      ...anc,
      x: Math.round(centerX + (anc.x - centerX) * scaleX),
    };
  });
}

export interface GenerateVariableMastersSummary {
  masterCount: number;
  totalOutlinedGlyphs: number;
  spineGlyphCount: number;
  compositeGlyphCount: number;
  staticGlyphCount: number;
  compatibleGlyphCount: number;
  incompatibleGlyphIds: string[];
}

export interface GenerateVariableMastersResult {
  project: FontProject;
  variableFont: VariableFontConfig;
  summary: GenerateVariableMastersSummary;
}

function deriveMasterFontMetrics(
  baseMetrics: FontMetrics,
  weightMultiplier: number,
): FontMetrics {
  // Subtle vertical metric consistency across weights while preserving all FontMetrics invariants
  const bodyDelta = Math.round((weightMultiplier - 1) * 14);
  return {
    ...baseMetrics,
    arabicBodyHeight: Math.max(50, baseMetrics.arabicBodyHeight + bodyDelta),
    defaultAdvanceWidth: Math.max(
      100,
      Math.round(baseMetrics.defaultAdvanceWidth + (weightMultiplier - 1) * 45),
    ),
  };
}

/**
 * Generates or synchronizes topology-locked multi-master layers (`Light 300`, `Regular 400`,
 * `Bold 700`, `Black 900`, plus optional 2nd Arabic `CNTR` Nib Contrast axis & corner masters)
 * directly from the project's Live Variable Spines, while protecting Arabic cursive seams,
 * shifting diacritic anchors, and synchronizing composite component twins.
 */
export function generateVariableMastersFromSpines(
  project: FontProject,
  options: GenerateVariableMastersOptions = {},
): GenerateVariableMastersResult {
  const forceOverwriteManual = options.forceOverwriteManual ?? false;
  const preserveManualGlyphLayers =
    options.preserveManualGlyphLayers ?? !forceOverwriteManual;
  const fitTolerance = options.fitTolerance ?? 1.1;
  const now = new Date().toISOString();

  let baseConfig: VariableFontConfig;
  const hasAxisToggle =
    typeof options.enableContrastAxis === 'boolean' ||
    typeof options.enableWidthAxis === 'boolean' ||
    typeof options.enableKashidaAxis === 'boolean';

  if (hasAxisToggle) {
    baseConfig = configureVariableAxes(project.variableFont, project.metrics, {
      enableContrast: options.enableContrastAxis,
      enableWidth: options.enableWidthAxis,
      enableKashida: options.enableKashidaAxis,
    });
  } else if (project.variableFont) {
    baseConfig = structuredClone(project.variableFont);
  } else {
    baseConfig = createDefaultWeightVariableConfig(project.metrics, true);
  }
  baseConfig.enabled = true;

  const defaultMaster = getDefaultMaster(baseConfig);
  if (!defaultMaster) {
    throw new Error('VariableFontConfig must contain a default master.');
  }

  // Determine which masters participate in auto-spine generation
  const targetMasters = baseConfig.masters.filter(
    (m) => m.isDefault || forceOverwriteManual || m.sourceMode === 'auto_spine',
  );
  const targetMasterIds = targetMasters.map((m) => m.id);

  // Update master-level FontMetrics for auto-spine masters
  for (const m of targetMasters) {
    const mult = m.isDefault ? 1.0 : m.spineWeightMultiplier ?? 1.0;
    m.metrics = m.isDefault ? { ...project.metrics } : deriveMasterFontMetrics(project.metrics, mult);
  }

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  let spineGlyphCount = 0;
  let compositeGlyphCount = 0;
  let staticGlyphCount = 0;

  // Pass 1: Own-artwork glyphs (Live Spine glyphs first, then static SVG glyphs)
  for (const glyph of project.glyphs) {
    const fontSpines = getGlyphLiveSpinesInFontSpace(glyph);

    if (fontSpines.length > 0) {
      spineGlyphCount += 1;
      const manualPaths = getManualFontUnitPathsForGlyph(glyph);
      const perMasterPaths: Record<string, string[]> = {};
      const perMasterSpines: Record<string, LiveSpineStroke[]> = {};
      for (const id of targetMasterIds) {
        perMasterPaths[id] = [...manualPaths];
        perMasterSpines[id] = [];
      }

      let avgStrokeWidth = 0;
      for (const sp of fontSpines) {
        avgStrokeWidth += sp.baseWidth;
        const spineVariants: Record<string, LiveSpineStroke> = {};
        for (const m of targetMasters) {
          const mult = m.isDefault ? 1.0 : m.spineWeightMultiplier ?? 1.0;
          const variant = scaleLiveSpineForMaster(sp, mult, m.spineContrastOverride);
          spineVariants[m.id] = variant;
          perMasterSpines[m.id].push(variant);
        }

        const expanded = expandLiveSpineMastersLocked(spineVariants, defaultMaster.id, {
          fitTolerance,
        });
        for (const id of targetMasterIds) {
          perMasterPaths[id].push(...(expanded.pathStringsByMaster[id] ?? []));
        }
      }
      avgStrokeWidth /= fontSpines.length;

      const defaultRawPaths = perMasterPaths[defaultMaster.id];
      const defaultBounds = computePathDataBounds(defaultRawPaths);

      // Default master layer holds the topology-locked un-unioned outline aligned with glyph metrics
      defaultMaster.glyphLayers[glyph.id] = {
        glyphId: glyph.id,
        normalizedPathData: defaultRawPaths,
        liveSpines: perMasterSpines[defaultMaster.id],
        advanceWidth: glyph.form === 'mark' ? 0 : Math.max(0, Math.round(glyph.metrics.advanceWidth)),
        leftSideBearing: defaultBounds
          ? Math.round(defaultBounds.minX)
          : Math.round(glyph.metrics.leftSideBearing),
        anchors: glyph.anchors.map((a) => ({ ...a })),
        updatedAt: now,
      };

      for (const m of targetMasters) {
        if (m.isDefault) continue;
        if (
          preserveManualGlyphLayers &&
          m.glyphLayers[glyph.id]?.source === 'manual_override'
        ) {
          continue;
        }
        const mult = m.spineWeightMultiplier ?? 1.0;
        const horizScale = computeMasterHorizontalScale(glyph, m);
        const defCenterX = defaultBounds ? (defaultBounds.minX + defaultBounds.maxX) * 0.5 : 0;

        const rawPaths =
          horizScale !== 1
            ? scalePathsHorizontallyAroundX(perMasterPaths[m.id], horizScale, defCenterX)
            : perMasterPaths[m.id];
        const rawSpines =
          horizScale !== 1
            ? scaleSpinesHorizontallyAroundX(perMasterSpines[m.id], horizScale, defCenterX)
            : perMasterSpines[m.id];
        const rawBounds = computePathDataBounds(rawPaths);

        const metricShift = computeArabicMasterMetricShift({
          glyph,
          defaultBounds,
          masterBounds: rawBounds,
          weightMultiplier: mult,
        });

        const shiftedPaths =
          metricShift.shiftX !== 0
            ? transformPathDataAffine(rawPaths, {
                offsetX: metricShift.shiftX,
                offsetY: 0,
                scaleX: 1,
                scaleY: 1,
              })
            : rawPaths;

        const shiftedSpines =
          metricShift.shiftX !== 0
            ? rawSpines.map((sp) => ({
                ...sp,
                nodes: sp.nodes.map((n) => ({
                  ...n,
                  x: n.x + metricShift.shiftX,
                  handleIn: n.handleIn ? { x: n.handleIn.x + metricShift.shiftX, y: n.handleIn.y } : null,
                  handleOut: n.handleOut ? { x: n.handleOut.x + metricShift.shiftX, y: n.handleOut.y } : null,
                })),
              }))
            : rawSpines;

        const shiftedBounds = computePathDataBounds(shiftedPaths);
        const baseAnchors =
          horizScale !== 1
            ? scaleAnchorsAroundX(glyph.anchors, horizScale, defCenterX)
            : glyph.anchors;
        const shiftedAnchors = computeMasterShiftedAnchors({
          defaultAnchors: baseAnchors,
          defaultBounds,
          shiftedMasterBounds: shiftedBounds,
          shiftX: metricShift.shiftX,
          defaultAdvanceWidth: defaultMaster.glyphLayers[glyph.id].advanceWidth,
          masterAdvanceWidth: metricShift.advanceWidth,
          weightMultiplier: mult,
          avgStrokeWidth,
        });

        m.glyphLayers[glyph.id] = {
          glyphId: glyph.id,
          normalizedPathData: shiftedPaths,
          liveSpines: shiftedSpines,
          advanceWidth: metricShift.advanceWidth,
          leftSideBearing: metricShift.leftSideBearing,
          anchors: shiftedAnchors,
          updatedAt: now,
        };
      }
      continue;
    }

    // Non-spine static SVG outline glyph (topology-locked across masters; supports wdth/KASH affine stretch)
    const resolvedStatic = resolveGlyphComposite(glyph, glyphsById);
    if (resolvedStatic.ownFontUnitPaths.length > 0) {
      staticGlyphCount += 1;
      const staticBounds = computePathDataBounds(resolvedStatic.ownFontUnitPaths);
      const staticCenterX = staticBounds ? (staticBounds.minX + staticBounds.maxX) * 0.5 : 0;
      const defaultAdv = glyph.form === 'mark' ? 0 : Math.max(0, Math.round(glyph.metrics.advanceWidth));
      const staticLayer: FontMasterLayer = {
        glyphId: glyph.id,
        normalizedPathData: [...resolvedStatic.ownFontUnitPaths],
        advanceWidth: defaultAdv,
        leftSideBearing: staticBounds
          ? Math.round(staticBounds.minX)
          : Math.round(glyph.metrics.leftSideBearing),
        anchors: glyph.anchors.map((a) => ({ ...a })),
        updatedAt: now,
      };
      for (const m of targetMasters) {
        if (
          !m.isDefault &&
          preserveManualGlyphLayers &&
          m.glyphLayers[glyph.id]?.source === 'manual_override'
        ) {
          continue;
        }
        const horizScale = computeMasterHorizontalScale(glyph, m);
        if (m.isDefault || horizScale === 1) {
          m.glyphLayers[glyph.id] = structuredClone(staticLayer);
          continue;
        }
        const scaledPaths = scalePathsHorizontallyAroundX(
          resolvedStatic.ownFontUnitPaths,
          horizScale,
          staticCenterX,
        );
        const scaledBounds = computePathDataBounds(scaledPaths);
        const metricShift = computeArabicMasterMetricShift({
          glyph,
          defaultBounds: staticBounds,
          masterBounds: scaledBounds,
          weightMultiplier: 1.0,
        });
        const finalPaths =
          metricShift.shiftX !== 0
            ? transformPathDataAffine(scaledPaths, {
                offsetX: metricShift.shiftX,
                offsetY: 0,
                scaleX: 1,
                scaleY: 1,
              })
            : scaledPaths;
        const finalBounds = computePathDataBounds(finalPaths);
        const shiftedAnchors = computeMasterShiftedAnchors({
          defaultAnchors: scaleAnchorsAroundX(glyph.anchors, horizScale, staticCenterX),
          defaultBounds: staticBounds,
          shiftedMasterBounds: finalBounds,
          shiftX: metricShift.shiftX,
          defaultAdvanceWidth: defaultAdv,
          masterAdvanceWidth: metricShift.advanceWidth,
          weightMultiplier: 1.0,
          avgStrokeWidth: 0,
        });
        m.glyphLayers[glyph.id] = {
          glyphId: glyph.id,
          normalizedPathData: finalPaths,
          advanceWidth: metricShift.advanceWidth,
          leftSideBearing: metricShift.leftSideBearing,
          anchors: shiftedAnchors,
          updatedAt: now,
        };
      }
    }
  }

  // Pass 2: Composite-only glyphs (e.g. teh/theh/noon/jeem built via linked components + smart dots)
  const workingProject: FontProject = {
    ...project,
    variableFont: baseConfig,
    updatedAt: now,
  };

  for (const glyph of project.glyphs) {
    const hasComps = Boolean(glyph.components && glyph.components.length > 0);
    const hasSpines = getGlyphLiveSpinesInFontSpace(glyph).length > 0;
    if (!hasComps || hasSpines) continue;
    if (!glyphHasResolvedArtwork(glyph, glyphsById)) continue;

    compositeGlyphCount += 1;
    const defResolved = resolveMasterGlyphOutline(workingProject, defaultMaster, glyph, glyphsById);

    for (const m of targetMasters) {
      if (m.isDefault) {
        defaultMaster.glyphLayers[glyph.id] = {
          glyphId: glyph.id,
          advanceWidth: defResolved.advanceWidth,
          leftSideBearing: defResolved.leftSideBearing,
          anchors: defResolved.anchors,
          updatedAt: now,
        };
        continue;
      }

      const mult = m.spineWeightMultiplier ?? 1.0;
      const curResolved = resolveMasterGlyphOutline(workingProject, m, glyph, glyphsById);
      const metricShift = computeArabicMasterMetricShift({
        glyph,
        defaultBounds: defResolved.bounds,
        masterBounds: curResolved.bounds,
        weightMultiplier: mult,
      });

      const shiftedAnchors = computeMasterShiftedAnchors({
        defaultAnchors: glyph.anchors,
        defaultBounds: defResolved.bounds,
        shiftedMasterBounds: curResolved.bounds,
        shiftX: metricShift.shiftX,
        defaultAdvanceWidth: defResolved.advanceWidth,
        masterAdvanceWidth: metricShift.advanceWidth,
        weightMultiplier: mult,
        avgStrokeWidth: 50,
      });

      m.glyphLayers[glyph.id] = {
        glyphId: glyph.id,
        advanceWidth: metricShift.advanceWidth,
        leftSideBearing: metricShift.leftSideBearing,
        anchors: shiftedAnchors,
        updatedAt: now,
      };
    }
  }

  // Pass 3: Verify topological compatibility across ALL outlined glyphs & ALL masters
  let totalOutlinedGlyphs = 0;
  let compatibleGlyphCount = 0;
  const incompatibleGlyphIds: string[] = [];

  for (const glyph of workingProject.glyphs) {
    if (!glyphHasResolvedArtwork(glyph, glyphsById) || glyph.productionName === 'space') {
      continue;
    }
    totalOutlinedGlyphs += 1;

    const masterOutlines = baseConfig.masters.map((m) => {
      const resolved = resolveMasterGlyphOutline(workingProject, m, glyph, glyphsById);
      return {
        masterId: m.id,
        normalizedPathData: resolved.normalizedPathData,
      };
    });

    const report = checkGlyphMasterCompatibility(masterOutlines, defaultMaster.id);
    if (report.compatible) {
      compatibleGlyphCount += 1;
    } else {
      incompatibleGlyphIds.push(glyph.id);
    }
  }

  return {
    project: workingProject,
    variableFont: baseConfig,
    summary: {
      masterCount: baseConfig.masters.length,
      totalOutlinedGlyphs,
      spineGlyphCount,
      compositeGlyphCount,
      staticGlyphCount,
      compatibleGlyphCount,
      incompatibleGlyphIds,
    },
  };
}
