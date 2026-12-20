import {
  buildGlyphLookupMap,
  resolveGlyphComposite,
} from '../componentResolver';
import type { FontMetrics, FontProject, GlyphDefinition } from '../types';
import {
  samplePathPolygons,
  translatePathData,
  type Pt,
} from './smartGeometryHelpers';

export type JoinSeamStatus = 'ok' | 'gap' | 'step_mismatch' | 'no_artwork';

export interface JoinSeamBand {
  yMin: number;
  yMax: number;
  thickness: number;
}

export interface JoinSeamReport {
  side: 'right' | 'left';
  seamX: number;
  neighborGlyphId: string | null;
  neighborProductionName: string | null;
  neighborShiftX: number;
  neighborShiftY: number;
  alignedBy: 'cursive_anchor' | 'advance_width';
  status: JoinSeamStatus;
  overlapUnits: number;
  activeBand: JoinSeamBand | null;
  neighborBand: JoinSeamBand | null;
  verticalStepDelta: number;
  thicknessDelta: number;
}

export interface LiveJoiningDiagnostics {
  applicable: boolean;
  rightSeam: JoinSeamReport | null;
  leftSeam: JoinSeamReport | null;
  overallStatus: JoinSeamStatus;
}

function measureSeamEdgeAndBand(
  polys: Pt[][],
  side: 'leftmost' | 'rightmost',
  bandWidth: number,
  fontMetrics: FontMetrics,
): { edgeX: number; band: JoinSeamBand } | null {
  const allPts: Pt[] = [];
  for (const poly of polys) {
    for (const pt of poly) {
      allPts.push(pt);
    }
  }
  if (allPts.length === 0) return null;

  // Prefer points in the Arabic Kashida / baseline joining zone so overhanging ascenders/dots don't fool the seam detector
  const zoneMinY = fontMetrics.descender * 0.45;
  const zoneMaxY = Math.max(fontMetrics.arabicBodyHeight * 0.9, fontMetrics.unitsPerEm * 0.35);
  const zonePts = allPts.filter((p) => p.y >= zoneMinY && p.y <= zoneMaxY);
  const refPts = zonePts.length >= 4 ? zonePts : allPts;

  const edgeX =
    side === 'rightmost'
      ? Math.max(...refPts.map((p) => p.x))
      : Math.min(...refPts.map((p) => p.x));

  const slicePts = refPts.filter((p) => Math.abs(p.x - edgeX) <= bandWidth);
  const bandPts = slicePts.length >= 2 ? slicePts : refPts;

  let yMin = Infinity;
  let yMax = -Infinity;
  for (const pt of bandPts) {
    if (pt.y < yMin) yMin = pt.y;
    if (pt.y > yMax) yMax = pt.y;
  }

  return {
    edgeX,
    band: {
      yMin: Math.round(yMin),
      yMax: Math.round(yMax),
      thickness: Math.round(Math.max(0, yMax - yMin)),
    },
  };
}

function analyzeSingleJoinSeam(params: {
  side: 'right' | 'left';
  activeGlyph: GlyphDefinition;
  activePolys: Pt[][];
  neighborGlyph: GlyphDefinition | null;
  glyphsById: Map<string, GlyphDefinition>;
  fontMetrics: FontMetrics;
}): JoinSeamReport {
  const { side, activeGlyph, activePolys, neighborGlyph, glyphsById, fontMetrics } = params;

  let neighborShiftX = 0;
  let neighborShiftY = 0;
  let alignedBy: 'cursive_anchor' | 'advance_width' = 'advance_width';

  if (neighborGlyph) {
    if (side === 'right') {
      const activeEntry = activeGlyph.anchors.find((a) => a.anchorClass === 'entry');
      const nbExit = neighborGlyph.anchors.find((a) => a.anchorClass === 'exit');
      if (activeEntry && nbExit) {
        neighborShiftX = Math.round(activeEntry.x - nbExit.x);
        neighborShiftY = Math.round(activeEntry.y - nbExit.y);
        alignedBy = 'cursive_anchor';
      } else {
        neighborShiftX = Math.round(activeGlyph.metrics.advanceWidth);
      }
    } else {
      const activeExit = activeGlyph.anchors.find((a) => a.anchorClass === 'exit');
      const nbEntry = neighborGlyph.anchors.find((a) => a.anchorClass === 'entry');
      if (activeExit && nbEntry) {
        neighborShiftX = Math.round(activeExit.x - nbEntry.x);
        neighborShiftY = Math.round(activeExit.y - nbEntry.y);
        alignedBy = 'cursive_anchor';
      } else {
        neighborShiftX = Math.round(-neighborGlyph.metrics.advanceWidth);
      }
    }
  }

  const seamX =
    side === 'right'
      ? Math.round(activeGlyph.metrics.advanceWidth)
      : 0;

  if (activePolys.length === 0) {
    return {
      side,
      seamX,
      neighborGlyphId: neighborGlyph?.id ?? null,
      neighborProductionName: neighborGlyph?.productionName ?? null,
      neighborShiftX,
      neighborShiftY,
      alignedBy,
      status: 'no_artwork',
      overlapUnits: 0,
      activeBand: null,
      neighborBand: null,
      verticalStepDelta: 0,
      thicknessDelta: 0,
    };
  }

  const bandWidth = Math.max(36, fontMetrics.unitsPerEm * 0.048);
  const activeMeasure = measureSeamEdgeAndBand(
    activePolys,
    side === 'right' ? 'rightmost' : 'leftmost',
    bandWidth,
    fontMetrics,
  );

  let neighborMeasure: { edgeX: number; band: JoinSeamBand } | null = null;
  if (neighborGlyph) {
    const resolvedNb = resolveGlyphComposite(neighborGlyph, glyphsById);
    if (resolvedNb.allFontUnitPaths.length > 0) {
      const shiftedNbPaths = translatePathData(
        resolvedNb.allFontUnitPaths,
        neighborShiftX,
        neighborShiftY,
      );
      const nbPolys = samplePathPolygons(shiftedNbPaths, 8);
      neighborMeasure = measureSeamEdgeAndBand(
        nbPolys,
        side === 'right' ? 'leftmost' : 'rightmost',
        bandWidth,
        fontMetrics,
      );
    }
  }

  if (!activeMeasure) {
    return {
      side,
      seamX,
      neighborGlyphId: neighborGlyph?.id ?? null,
      neighborProductionName: neighborGlyph?.productionName ?? null,
      neighborShiftX,
      neighborShiftY,
      alignedBy,
      status: 'no_artwork',
      overlapUnits: 0,
      activeBand: null,
      neighborBand: neighborMeasure?.band ?? null,
      verticalStepDelta: 0,
      thicknessDelta: 0,
    };
  }

  const targetEdgeX = neighborMeasure ? neighborMeasure.edgeX : seamX;
  const overlapUnits = Math.round(
    side === 'right'
      ? activeMeasure.edgeX - targetEdgeX
      : targetEdgeX - activeMeasure.edgeX,
  );

  let verticalStepDelta = 0;
  let thicknessDelta = 0;
  if (neighborMeasure) {
    const dMin = Math.abs(activeMeasure.band.yMin - neighborMeasure.band.yMin);
    const dMax = Math.abs(activeMeasure.band.yMax - neighborMeasure.band.yMax);
    verticalStepDelta = Math.round(Math.max(dMin, dMax));
    thicknessDelta = Math.round(
      Math.abs(activeMeasure.band.thickness - neighborMeasure.band.thickness),
    );
  }

  const GAP_TOLERANCE = -4;
  const STEP_TOLERANCE = Math.max(16, Math.round(fontMetrics.unitsPerEm * 0.018));

  let status: JoinSeamStatus = 'ok';
  if (overlapUnits < GAP_TOLERANCE) {
    status = 'gap';
  } else if (
    neighborMeasure &&
    (verticalStepDelta > STEP_TOLERANCE || thicknessDelta > STEP_TOLERANCE)
  ) {
    status = 'step_mismatch';
  }

  return {
    side,
    seamX,
    neighborGlyphId: neighborGlyph?.id ?? null,
    neighborProductionName: neighborGlyph?.productionName ?? null,
    neighborShiftX,
    neighborShiftY,
    alignedBy,
    status,
    overlapUnits,
    activeBand: activeMeasure.band,
    neighborBand: neighborMeasure?.band ?? null,
    verticalStepDelta,
    thicknessDelta,
  };
}

/**
 * Analyzes Arabic cursive joining seams (right/left) for initial, medial, and final
 * forms against adjacent neighbor glyphs, reporting exact overlap/gap and Kashida step alignment.
 */
export function computeLiveJoiningDiagnostics(
  glyph: GlyphDefinition,
  project: FontProject,
  neighbors: { rightNeighbor: GlyphDefinition | null; leftNeighbor: GlyphDefinition | null },
): LiveJoiningDiagnostics {
  const needsRight = glyph.form === 'medial' || glyph.form === 'final';
  const needsLeft = glyph.form === 'initial' || glyph.form === 'medial';

  if (!needsRight && !needsLeft) {
    return {
      applicable: false,
      rightSeam: null,
      leftSeam: null,
      overallStatus: 'ok',
    };
  }

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const resolvedActive = resolveGlyphComposite(glyph, glyphsById);
  const activePolys = samplePathPolygons(resolvedActive.allFontUnitPaths, 8);

  const rightSeam = needsRight
    ? analyzeSingleJoinSeam({
        side: 'right',
        activeGlyph: glyph,
        activePolys,
        neighborGlyph: neighbors.rightNeighbor,
        glyphsById,
        fontMetrics: project.metrics,
      })
    : null;

  const leftSeam = needsLeft
    ? analyzeSingleJoinSeam({
        side: 'left',
        activeGlyph: glyph,
        activePolys,
        neighborGlyph: neighbors.leftNeighbor,
        glyphsById,
        fontMetrics: project.metrics,
      })
    : null;

  const statuses = [rightSeam?.status, leftSeam?.status].filter(
    (s): s is JoinSeamStatus => Boolean(s),
  );

  let overallStatus: JoinSeamStatus = 'ok';
  if (statuses.includes('no_artwork')) overallStatus = 'no_artwork';
  else if (statuses.includes('gap')) overallStatus = 'gap';
  else if (statuses.includes('step_mismatch')) overallStatus = 'step_mismatch';

  return {
    applicable: true,
    rightSeam,
    leftSeam,
    overallStatus,
  };
}
