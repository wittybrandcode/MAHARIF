import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../componentResolver';
import type { BoundingBox, FontProject, GlyphDefinition } from '../types';
import {
  checkGlyphMasterCompatibility,
  type MasterCompatibilityIssue,
  type MasterCompatibilityRepair,
} from './masterCompatibility';
import { resolveMasterGlyphOutline } from './spineMasterGenerator';
import { getDefaultMaster } from './variableDesignSpace';
import type { FontMaster } from './variableTypes';

export type MasterAuditStatus = 'compatible' | 'auto_repaired' | 'fallback_static';

export interface OnionSkinMasterLayer {
  masterId: string;
  nameEn: string;
  nameAr: string;
  isDefault: boolean;
  location: Record<string, number>;
  pathData: string[];
  advanceWidth: number;
  leftSideBearing: number;
  bounds: BoundingBox | null;
  hasExplicitLayer: boolean;
}

export interface GlyphCompatibilityAuditEntry {
  glyphId: string;
  productionName: string;
  baseChar: string;
  arabicName: string;
  form: GlyphDefinition['form'];
  joiningType: GlyphDefinition['joiningType'];
  status: MasterAuditStatus;
  contourCount: number;
  issues: MasterCompatibilityIssue[];
  repairs: MasterCompatibilityRepair[];
  layers: OnionSkinMasterLayer[];
  unionBounds: BoundingBox | null;
  maxAdvanceWidth: number;
  /** True when non-default masters keep the same left/right cursive seam coordinates within 2u. */
  seamStable: boolean;
  leftSeamDrift: number;
  rightSeamDrift: number;
}

export interface ProjectCompatibilityAuditReport {
  enabled: boolean;
  masterCount: number;
  defaultMasterId: string | null;
  totalAudited: number;
  compatibleCount: number;
  autoRepairedCount: number;
  fallbackCount: number;
  seamDriftCount: number;
  entries: GlyphCompatibilityAuditEntry[];
}

function mergeBounds(boxes: Array<BoundingBox | null>): BoundingBox | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let found = false;

  for (const b of boxes) {
    if (!b || !Number.isFinite(b.minX) || !Number.isFinite(b.maxX)) continue;
    found = true;
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }

  if (!found) return null;
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

function computeSeamDrift(
  glyph: GlyphDefinition,
  defaultLayer: OnionSkinMasterLayer | undefined,
  layers: OnionSkinMasterLayer[],
): { seamStable: boolean; leftSeamDrift: number; rightSeamDrift: number } {
  if (!defaultLayer?.bounds || glyph.form === 'mark') {
    return { seamStable: true, leftSeamDrift: 0, rightSeamDrift: 0 };
  }
  const checksLeft = glyph.form === 'initial' || glyph.form === 'medial' || glyph.productionName === 'tatweel';
  const checksRight = glyph.form === 'final' || glyph.form === 'medial' || glyph.productionName === 'tatweel';
  if (!checksLeft && !checksRight) {
    return { seamStable: true, leftSeamDrift: 0, rightSeamDrift: 0 };
  }

  let maxLeftDrift = 0;
  let maxRightDrift = 0;

  for (const layer of layers) {
    if (layer.isDefault || !layer.bounds) continue;
    if (checksLeft) {
      maxLeftDrift = Math.max(maxLeftDrift, Math.abs(layer.bounds.minX - defaultLayer.bounds.minX));
    }
    if (checksRight) {
      const defRightGap = defaultLayer.advanceWidth - defaultLayer.bounds.maxX;
      const curRightGap = layer.advanceWidth - layer.bounds.maxX;
      maxRightDrift = Math.max(maxRightDrift, Math.abs(curRightGap - defRightGap));
    }
  }

  const roundedLeft = Math.round(maxLeftDrift);
  const roundedRight = Math.round(maxRightDrift);
  return {
    seamStable: roundedLeft <= 2 && roundedRight <= 2,
    leftSeamDrift: roundedLeft,
    rightSeamDrift: roundedRight,
  };
}

/**
 * Audits Variable Font master compatibility and collects Onion Skin outline layers
 * across every drawn glyph in the project.
 */
export function auditProjectMasterCompatibility(
  project: FontProject,
): ProjectCompatibilityAuditReport {
  const vf = project.variableFont;
  if (!vf || !vf.enabled || vf.masters.length === 0) {
    return {
      enabled: false,
      masterCount: 0,
      defaultMasterId: null,
      totalAudited: 0,
      compatibleCount: 0,
      autoRepairedCount: 0,
      fallbackCount: 0,
      seamDriftCount: 0,
      entries: [],
    };
  }

  const defaultMaster: FontMaster = getDefaultMaster(vf) ?? vf.masters[0];
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const entries: GlyphCompatibilityAuditEntry[] = [];

  let compatibleCount = 0;
  let autoRepairedCount = 0;
  let fallbackCount = 0;
  let seamDriftCount = 0;

  for (const glyph of project.glyphs) {
    if (!glyphHasResolvedArtwork(glyph, glyphsById)) continue;

    const layers: OnionSkinMasterLayer[] = vf.masters.map((master) => {
      const resolved = resolveMasterGlyphOutline(project, master, glyph, glyphsById);
      const explicitLayer = master.glyphLayers[glyph.id];
      return {
        masterId: master.id,
        nameEn: master.nameEn,
        nameAr: master.nameAr,
        isDefault: master.id === defaultMaster.id,
        location: { ...master.location },
        pathData: resolved.normalizedPathData,
        advanceWidth: resolved.advanceWidth,
        leftSideBearing: resolved.leftSideBearing,
        bounds: resolved.bounds,
        hasExplicitLayer: Boolean(explicitLayer && explicitLayer.normalizedPathData?.length),
      };
    });

    const compatReport = checkGlyphMasterCompatibility(
      layers.map((layer) => ({
        masterId: layer.masterId,
        normalizedPathData: layer.pathData,
      })),
      defaultMaster.id,
      {
        autoRepairWinding: true,
        autoRepairStartPoint: true,
        allowSegmentTypePromotion: true,
      },
    );

    let status: MasterAuditStatus;
    if (compatReport.fallbackToStatic || !compatReport.compatible) {
      status = 'fallback_static';
      fallbackCount += 1;
    } else if (compatReport.repairs.length > 0) {
      status = 'auto_repaired';
      autoRepairedCount += 1;
    } else {
      status = 'compatible';
      compatibleCount += 1;
    }

    const defaultLayer = layers.find((l) => l.isDefault);
    const { seamStable, leftSeamDrift, rightSeamDrift } = computeSeamDrift(
      glyph,
      defaultLayer,
      layers,
    );
    if (!seamStable) {
      seamDriftCount += 1;
    }

    const maxAdvanceWidth = layers.reduce(
      (acc, layer) => Math.max(acc, Number.isFinite(layer.advanceWidth) ? layer.advanceWidth : 0),
      Math.max(0, glyph.metrics.advanceWidth),
    );

    entries.push({
      glyphId: glyph.id,
      productionName: glyph.productionName,
      baseChar: glyph.baseChar,
      arabicName: glyph.arabicName,
      form: glyph.form,
      joiningType: glyph.joiningType,
      status,
      contourCount: compatReport.contourCount,
      issues: compatReport.issues,
      repairs: compatReport.repairs,
      layers,
      unionBounds: mergeBounds(layers.map((l) => l.bounds)),
      maxAdvanceWidth,
      seamStable,
      leftSeamDrift,
      rightSeamDrift,
    });
  }

  // Sort so fallback issues surface first, then auto-repaired, then seam drifts, then compatible
  const rank: Record<MasterAuditStatus, number> = {
    fallback_static: 0,
    auto_repaired: 1,
    compatible: 2,
  };
  entries.sort((a, b) => {
    const rDiff = rank[a.status] - rank[b.status];
    if (rDiff !== 0) return rDiff;
    if (a.seamStable !== b.seamStable) return a.seamStable ? 1 : -1;
    return a.productionName.localeCompare(b.productionName);
  });

  return {
    enabled: true,
    masterCount: vf.masters.length,
    defaultMasterId: defaultMaster.id,
    totalAudited: entries.length,
    compatibleCount,
    autoRepairedCount,
    fallbackCount,
    seamDriftCount,
    entries,
  };
}
