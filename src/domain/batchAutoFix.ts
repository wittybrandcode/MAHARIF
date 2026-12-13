import {
  buildGlyphLookupMap,
  computeCompositeBounds,
  computePathDataBounds,
  syncDependentGlyphMetrics,
} from './componentResolver';
import { calculateRightSideBearing } from './fontUnits';
import { propagateLinkedMetrics } from './metricsLinking';
import {
  parseSubpaths,
  prepareNormalizedPathsForFontExport,
  serializeSubpaths,
  type ParsedSubpath,
  type PathSegment,
} from './pathGeometry';
import type { BoundingBox, FontProject, GlyphDefinition, GlyphStatus } from './types';
import { convertEvenOddPathsToNonZero } from './vector/vectorBooleanOps';

export interface BatchAutoFixReport {
  fixedGlyphCount: number;
  windingFixedCount: number;
  closedContoursCount: number;
  roundedPathsCount: number;
  evenOddFixedCount: number;
  boundsNormalizedCount: number;
  markZeroAdvanceCount: number;
  metricsLinkedCount: number;
  fixedGlyphNames: string[];
}

export interface BatchAutoFixResult {
  nextProject: FontProject;
  report: BatchAutoFixReport;
}

function roundSubpathCoordinates(subpaths: ParsedSubpath[]): {
  subpaths: ParsedSubpath[];
  changed: boolean;
} {
  let changed = false;
  const r = (n: number): number => {
    const rounded = Math.round(n);
    if (Math.abs(rounded - n) > 1e-6) changed = true;
    return rounded;
  };

  const next = subpaths.map((sp) => {
    const startX = r(sp.startX);
    const startY = r(sp.startY);
    const segments: PathSegment[] = sp.segments.map((seg) => {
      if (seg.type === 'L') {
        return { type: 'L', x: r(seg.x), y: r(seg.y) };
      }
      if (seg.type === 'Q') {
        return { type: 'Q', cx: r(seg.cx), cy: r(seg.cy), x: r(seg.x), y: r(seg.y) };
      }
      return {
        type: 'C',
        x1: r(seg.x1),
        y1: r(seg.y1),
        x2: r(seg.x2),
        y2: r(seg.y2),
        x: r(seg.x),
        y: r(seg.y),
      };
    });
    return {
      startX,
      startY,
      segments,
      closed: sp.closed,
    };
  });

  return { subpaths: next, changed };
}

function boundsDiffer(a: BoundingBox, b: BoundingBox, eps = 0.5): boolean {
  return (
    Math.abs(a.minX - b.minX) > eps ||
    Math.abs(a.minY - b.minY) > eps ||
    Math.abs(a.maxX - b.maxX) > eps ||
    Math.abs(a.maxY - b.maxY) > eps
  );
}

/**
 * Runs a comprehensive non-destructive batch cleanup across all glyphs in a FontProject:
 * 1. Converts `evenodd` fill rules to OpenType-safe `nonzero` winding
 * 2. Rounds fractional contour coordinates & glyph offsets to crisp integer font units
 * 3. Closes open contours and fixes CFF outer (CCW) / counter (CW) winding conflicts
 * 4. Recomputes accurate `boundsInFontUnits` and side bearings
 * 5. Enforces `advanceWidth = 0` on combining diacritic marks & clamps negative widths
 * 6. Propagates linked `LSB` / `RSB` metrics across dependent glyphs
 */
export function runBatchAutoFixOnProject(project: FontProject): BatchAutoFixResult {
  const now = new Date().toISOString();
  let windingFixedCount = 0;
  let closedContoursCount = 0;
  let roundedPathsCount = 0;
  let evenOddFixedCount = 0;
  const boundsNormalizedIds = new Set<string>();
  let markZeroAdvanceCount = 0;

  const fixedGlyphIdSet = new Set<string>();
  const fixedGlyphNameSet = new Set<string>();

  const cleanedGlyphs: GlyphDefinition[] = project.glyphs.map((glyph) => {
    let nextAsset = glyph.asset;
    let nextMetrics = glyph.metrics;
    let nextStatus: GlyphStatus = glyph.status;
    let glyphTouched = false;

    if (nextAsset && nextAsset.normalizedPathData.length > 0) {
      let workingPaths = nextAsset.normalizedPathData;
      let nextFillRule = nextAsset.fillRule;

      // 1. Convert evenodd fill rule to nonzero winding
      if (nextFillRule === 'evenodd') {
        const converted = convertEvenOddPathsToNonZero(workingPaths);
        if (converted.normalizedPathData.length > 0) {
          workingPaths = converted.normalizedPathData;
        }
        nextFillRule = 'nonzero';
        evenOddFixedCount += 1;
        glyphTouched = true;
      }

      // 2. Round fractional path coordinates to integer font units
      let anyRounded = false;
      const roundedPaths = workingPaths.map((d) => {
        const parsed = parseSubpaths(d);
        if (parsed.length === 0) return d;
        const { subpaths, changed } = roundSubpathCoordinates(parsed);
        if (!changed) return d;
        anyRounded = true;
        return serializeSubpaths(subpaths);
      });
      if (anyRounded) {
        workingPaths = roundedPaths;
        roundedPathsCount += 1;
        glyphTouched = true;
      }

      // 3. Close open contours & fix CFF winding directions (outer CCW, counter CW)
      const prepared = prepareNormalizedPathsForFontExport(workingPaths);
      if (prepared.normalizedPathData.length > 0) {
        if (prepared.closedOpenCount > 0) {
          closedContoursCount += prepared.closedOpenCount;
          glyphTouched = true;
        }
        if (prepared.fixedWindingCount > 0) {
          windingFixedCount += prepared.fixedWindingCount;
          glyphTouched = true;
        }
        if (
          prepared.closedOpenCount > 0 ||
          prepared.fixedWindingCount > 0 ||
          prepared.droppedDegenerateCount > 0
        ) {
          workingPaths = prepared.normalizedPathData;
          glyphTouched = true;
        }
      }

      // 4. Recompute accurate font-unit bounding box
      const computedBounds = computePathDataBounds(workingPaths);
      let nextBounds = nextAsset.boundsInFontUnits;
      if (computedBounds && boundsDiffer(computedBounds, nextAsset.boundsInFontUnits)) {
        nextBounds = computedBounds;
        boundsNormalizedIds.add(glyph.id);
        glyphTouched = true;
      }

      if (glyphTouched) {
        nextAsset = {
          ...nextAsset,
          normalizedPathData: workingPaths,
          fillRule: nextFillRule,
          boundsInFontUnits: nextBounds,
          warnings: nextAsset.warnings.filter(
            (w) => !/evenodd|winding|open contour/i.test(w),
          ),
        };
      }

      if (nextStatus === 'invalid' && workingPaths.length > 0) {
        nextStatus = 'needs_review';
        glyphTouched = true;
      }
    }

    // 5. Normalize glyph horizontal metrics & combining mark zero-advance rule
    const isMark = glyph.category === 'diacritics' || glyph.form === 'mark';
    let targetAdvance = nextMetrics.advanceWidth;
    let metricsChanged = false;

    if (isMark && targetAdvance !== 0) {
      targetAdvance = 0;
      markZeroAdvanceCount += 1;
      metricsChanged = true;
    } else if (targetAdvance < 0) {
      targetAdvance = 0;
      metricsChanged = true;
    } else if (Math.abs(Math.round(targetAdvance) - targetAdvance) > 1e-6) {
      targetAdvance = Math.round(targetAdvance);
      metricsChanged = true;
    }

    const roundedOffsetX = Math.round(nextMetrics.offsetX) || 0;
    const roundedOffsetY = Math.round(nextMetrics.offsetY) || 0;
    if (
      Math.abs(roundedOffsetX - nextMetrics.offsetX) > 1e-6 ||
      Math.abs(roundedOffsetY - nextMetrics.offsetY) > 1e-6
    ) {
      metricsChanged = true;
    }

    if (metricsChanged) {
      nextMetrics = {
        ...nextMetrics,
        advanceWidth: targetAdvance,
        offsetX: roundedOffsetX,
        offsetY: roundedOffsetY,
      };
      glyphTouched = true;
    }

    if (!glyphTouched) return glyph;

    fixedGlyphIdSet.add(glyph.id);
    fixedGlyphNameSet.add(glyph.productionName);
    return {
      ...glyph,
      asset: nextAsset,
      metrics: nextMetrics,
      status: nextStatus,
      updatedAt: now,
    };
  });

  const originalBearingsById = new Map(
    project.glyphs.map((g) => [
      g.id,
      { lsb: g.metrics.leftSideBearing, rsb: g.metrics.rightSideBearing },
    ]),
  );

  // Sync dependent composite bounds & side bearings
  const synced = syncDependentGlyphMetrics(cleanedGlyphs);
  const syncedById = buildGlyphLookupMap(synced);

  // Recompute LSB/RSB for all glyphs with resolved bounds (including clean-outline glyphs with drifted bearings)
  const normalizedBearings = synced.map((glyph) => {
    const bounds = computeCompositeBounds(glyph, syncedById);
    if (!bounds) return glyph;
    const nextLsb = Math.round(bounds.minX);
    const nextRsb = calculateRightSideBearing(glyph.metrics.advanceWidth, nextLsb, bounds.width);
    const orig = originalBearingsById.get(glyph.id);
    const changedFromOriginal =
      orig !== undefined && (nextLsb !== orig.lsb || nextRsb !== orig.rsb);
    const changedFromSynced =
      nextLsb !== glyph.metrics.leftSideBearing || nextRsb !== glyph.metrics.rightSideBearing;

    if (changedFromOriginal || changedFromSynced) {
      fixedGlyphIdSet.add(glyph.id);
      fixedGlyphNameSet.add(glyph.productionName);
      boundsNormalizedIds.add(glyph.id);
    }

    if (!changedFromSynced) {
      return glyph;
    }
    return {
      ...glyph,
      metrics: {
        ...glyph.metrics,
        leftSideBearing: nextLsb,
        rightSideBearing: nextRsb,
      },
      updatedAt: now,
    };
  });

  // 6. Propagate linked metrics across dependent glyphs
  const propagated = propagateLinkedMetrics(normalizedBearings);
  for (const id of propagated.updatedGlyphIds) {
    fixedGlyphIdSet.add(id);
    const g = propagated.glyphs.find((item) => item.id === id);
    if (g) fixedGlyphNameSet.add(g.productionName);
  }

  return {
    nextProject: {
      ...project,
      glyphs: propagated.glyphs,
      updatedAt: fixedGlyphIdSet.size > 0 ? now : project.updatedAt,
    },
    report: {
      fixedGlyphCount: fixedGlyphIdSet.size,
      windingFixedCount,
      closedContoursCount,
      roundedPathsCount,
      evenOddFixedCount,
      boundsNormalizedCount: boundsNormalizedIds.size,
      markZeroAdvanceCount,
      metricsLinkedCount: propagated.updatedGlyphIds.length,
      fixedGlyphNames: Array.from(fixedGlyphNameSet),
    },
  };
}
