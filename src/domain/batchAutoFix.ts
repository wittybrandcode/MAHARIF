import { buildMissingRecommendedAnchors } from './anchorEngine';
import {
  buildGlyphLookupMap,
  computeCompositeBounds,
  computePathDataBounds,
  glyphHasResolvedArtwork,
  syncDependentGlyphMetrics,
} from './componentResolver';
import { calculateRightSideBearing } from './fontUnits';
import { propagateLinkedMetrics } from './metricsLinking';
import {
  analyzeGlyphWinding,
  parseSubpaths,
  prepareNormalizedPathsForFontExport,
  serializeSubpaths,
  type ParsedSubpath,
  type PathSegment,
} from './pathGeometry';
import type { BoundingBox, FontProject, GlyphDefinition, GlyphStatus } from './types';
import { convertEvenOddPathsToNonZero, unionNormalizedPaths } from './vector/vectorBooleanOps';
import {
  insertMissingExtremaOnPaths,
  removeMicroContoursFromPaths,
} from './validation/geometryInspector';

export interface BatchAutoFixReport {
  fixedGlyphCount: number;
  windingFixedCount: number;
  closedContoursCount: number;
  roundedPathsCount: number;
  evenOddFixedCount: number;
  boundsNormalizedCount: number;
  markZeroAdvanceCount: number;
  metricsLinkedCount: number;
  anchorsAddedCount: number;
  bearingsBalancedCount: number;
  extremaAddedCount: number;
  overlapsRemovedCount: number;
  microContoursRemovedCount?: number;
  brokenLinksClearedCount?: number;
  orphanKerningRemovedCount?: number;
  brokenOtRulesRemovedCount?: number;
  joiningAlignedCount?: number;
  fixedGlyphNames: string[];
}

export interface BatchAutoFixResult {
  nextProject: FontProject;
  report: BatchAutoFixReport;
}

export interface AutoFixUndoSnapshot {
  projectId: string;
  capturedAt: string;
  previousProject: FontProject;
  report: BatchAutoFixReport;
}

function cloneProjectForUndo(project: FontProject): FontProject {
  if (typeof structuredClone === 'function') {
    return structuredClone(project);
  }
  return JSON.parse(JSON.stringify(project)) as FontProject;
}

export function createAutoFixUndoSnapshot(
  previousProject: FontProject,
  report: BatchAutoFixReport,
): AutoFixUndoSnapshot {
  return {
    projectId: previousProject.id,
    capturedAt: new Date().toISOString(),
    previousProject: cloneProjectForUndo(previousProject),
    report: {
      ...report,
      fixedGlyphNames: [...report.fixedGlyphNames],
    },
  };
}

export function restoreAutoFixUndoSnapshot(snapshot: AutoFixUndoSnapshot): FontProject {
  return cloneProjectForUndo(snapshot.previousProject);
}

function medianValue(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) * 0.5;
}

/**
 * Aligns deviating Arabic cursive entry/exit anchors onto their family median Y,
 * or nudges off-band joining forms onto the Kashida (tatweel) joining band when
 * cursive anchors are absent — resolving ARABIC_CURSIVE_CONTINUITY_MISMATCH.
 */
export function alignArabicJoiningHeightsInGlyphs(
  project: FontProject,
  glyphs: GlyphDefinition[],
  now: string,
  targetGlyphIds?: Set<string> | null,
): { glyphs: GlyphDefinition[]; alignedIds: Set<string> } {
  const glyphsById = buildGlyphLookupMap(glyphs);
  const alignedIds = new Set<string>();
  const isTargeted = (id: string) => !targetGlyphIds || targetGlyphIds.has(id);

  const joiningGlyphs = glyphs.filter(
    (g) =>
      (g.category === 'arabic_letters' || g.category === 'hamza_forms') &&
      (g.form === 'initial' || g.form === 'medial' || g.form === 'final') &&
      glyphHasResolvedArtwork(g, glyphsById),
  );
  if (joiningGlyphs.length === 0) {
    return { glyphs, alignedIds };
  }
  const joiningIdSet = new Set(joiningGlyphs.map((g) => g.id));

  const cursiveAnchorYs: number[] = [];
  for (const g of joiningGlyphs) {
    for (const a of g.anchors) {
      if (a.anchorClass === 'entry' || a.anchorClass === 'exit') {
        cursiveAnchorYs.push(a.y);
      }
    }
  }

  const cursiveTol = Math.max(35, Math.round(project.metrics.unitsPerEm * 0.06));
  if (cursiveAnchorYs.length >= 2) {
    const targetY = Math.round(medianValue(cursiveAnchorYs));
    const nextGlyphs = glyphs.map((g) => {
      if (!joiningIdSet.has(g.id) || !isTargeted(g.id)) return g;
      let changed = false;
      const nextAnchors = g.anchors.map((a) => {
        if (
          (a.anchorClass === 'entry' || a.anchorClass === 'exit') &&
          Math.abs(a.y - targetY) > cursiveTol
        ) {
          changed = true;
          return { ...a, y: targetY };
        }
        return a;
      });
      if (!changed) return g;
      alignedIds.add(g.id);
      return { ...g, anchors: nextAnchors, updatedAt: now };
    });
    return { glyphs: nextGlyphs, alignedIds };
  }

  const tatweel = glyphs.find(
    (g) => g.productionName === 'tatweel' || g.unicode === 'U+0640',
  );
  const tatweelBounds =
    tatweel && glyphHasResolvedArtwork(tatweel, glyphsById)
      ? computeCompositeBounds(tatweel, glyphsById)
      : null;

  if (!tatweelBounds) {
    return { glyphs, alignedIds };
  }

  const bandTol = Math.max(45, Math.round(project.metrics.unitsPerEm * 0.08));
  const nextGlyphs = glyphs.map((g) => {
    if (!joiningIdSet.has(g.id) || !isTargeted(g.id)) return g;
    const b = computeCompositeBounds(g, glyphsById);
    if (!b) return g;
    if (b.minY > tatweelBounds.maxY + bandTol || b.maxY < tatweelBounds.minY - bandTol) {
      const deltaY = Math.round(tatweelBounds.minY - b.minY);
      if (deltaY !== 0) {
        alignedIds.add(g.id);
        return {
          ...g,
          metrics: {
            ...g.metrics,
            offsetY: Math.round(g.metrics.offsetY + deltaY),
          },
          updatedAt: now,
        };
      }
    }
    return g;
  });

  return { glyphs: nextGlyphs, alignedIds };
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
  let anchorsAddedCount = 0;
  let bearingsBalancedCount = 0;
  let extremaAddedCount = 0;
  let overlapsRemovedCount = 0;
  let microContoursRemovedCount = 0;
  let brokenLinksClearedCount = 0;

  const validGlyphIdSet = new Set(project.glyphs.map((g) => g.id));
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

      // 1b. Safely remove overlaps / self-intersections on static (non-live-spine) outlines
      const hasLiveSpines = Boolean(nextAsset.liveSpines && nextAsset.liveSpines.length > 0);
      if (!hasLiveSpines && workingPaths.length > 0) {
        const windingBefore = analyzeGlyphWinding(workingPaths);
        const overlapScoreBefore =
          windingBefore.overlappingContourCount + windingBefore.selfIntersectingCount;
        if (overlapScoreBefore > 0) {
          const merged = unionNormalizedPaths(workingPaths);
          if (merged.normalizedPathData.length > 0) {
            const windingAfter = analyzeGlyphWinding(merged.normalizedPathData);
            const overlapScoreAfter =
              windingAfter.overlappingContourCount + windingAfter.selfIntersectingCount;
            if (overlapScoreAfter < overlapScoreBefore) {
              const cleanedMicro = removeMicroContoursFromPaths(merged.normalizedPathData);
              workingPaths =
                cleanedMicro.normalizedPathData.length > 0
                  ? cleanedMicro.normalizedPathData
                  : merged.normalizedPathData;
              overlapsRemovedCount += 1;
              glyphTouched = true;
            }
          }
        }
      }

      // 1c. Remove stray micro-contours (< 9 u²) on static outlines
      if (!hasLiveSpines && workingPaths.length > 0) {
        const cleanedMicro = removeMicroContoursFromPaths(workingPaths);
        if (cleanedMicro.removedCount > 0 && cleanedMicro.normalizedPathData.length > 0) {
          workingPaths = cleanedMicro.normalizedPathData;
          microContoursRemovedCount += cleanedMicro.removedCount;
          glyphTouched = true;
        }
      }

      // 1d. Insert missing curve extrema before integer rounding
      const extremaRes = insertMissingExtremaOnPaths(workingPaths);
      if (extremaRes.addedExtremaCount > 0 && extremaRes.normalizedPathData.length > 0) {
        workingPaths = extremaRes.normalizedPathData;
        extremaAddedCount += extremaRes.addedExtremaCount;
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

    // 5. Normalize glyph horizontal metrics, space width, combining mark zero-advance & broken metric links
    const isMark = glyph.category === 'diacritics' || glyph.form === 'mark';
    const isSpace = glyph.productionName === 'space' || glyph.unicode === 'U+0020';
    let targetAdvance = nextMetrics.advanceWidth;
    let metricsChanged = false;

    if (isSpace && targetAdvance <= 0) {
      targetAdvance = Math.round(project.metrics.unitsPerEm * 0.28);
      bearingsBalancedCount += 1;
      metricsChanged = true;
    } else if (isMark && targetAdvance !== 0) {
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

    const lsbBroken =
      Boolean(nextMetrics.lsbLink) && !validGlyphIdSet.has(nextMetrics.lsbLink!.sourceGlyphId);
    const rsbBroken =
      Boolean(nextMetrics.rsbLink) && !validGlyphIdSet.has(nextMetrics.rsbLink!.sourceGlyphId);
    if (lsbBroken || rsbBroken) {
      brokenLinksClearedCount += (lsbBroken ? 1 : 0) + (rsbBroken ? 1 : 0);
      metricsChanged = true;
    }

    if (metricsChanged) {
      nextMetrics = {
        ...nextMetrics,
        advanceWidth: targetAdvance,
        offsetX: roundedOffsetX,
        offsetY: roundedOffsetY,
        lsbLink: lsbBroken ? null : nextMetrics.lsbLink,
        rsbLink: rsbBroken ? null : nextMetrics.rsbLink,
      };
      glyphTouched = true;
    }

    const nextValidationIssues = glyphTouched
      ? glyph.validationIssues.filter(
          (vi) =>
            vi.code !== 'FONT_BINARY_IMPORT_WARNING' ||
            !/evenodd|winding|open contour/i.test(vi.message),
        )
      : glyph.validationIssues;

    if (!glyphTouched) return glyph;

    fixedGlyphIdSet.add(glyph.id);
    fixedGlyphNameSet.add(glyph.productionName);
    return {
      ...glyph,
      asset: nextAsset,
      metrics: nextMetrics,
      status: nextStatus,
      validationIssues: nextValidationIssues,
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

  // Recompute LSB/RSB, repair zero-advance non-marks, and add missing anchors on outlined glyphs
  const normalizedBearings = synced.map((glyph) => {
    const hasArt = glyphHasResolvedArtwork(glyph, syncedById);
    const bounds = computeCompositeBounds(glyph, syncedById);
    let nextMetrics = glyph.metrics;
    let nextAnchors = glyph.anchors;
    let touched = false;

    const isMark = glyph.category === 'diacritics' || glyph.form === 'mark';
    if (bounds) {
      let targetAdvance = nextMetrics.advanceWidth;
      if (!isMark && targetAdvance <= 0 && bounds.width > 0) {
        const pad = Math.max(24, project.metrics.defaultSideBearing);
        targetAdvance = Math.round(bounds.maxX + pad);
        bearingsBalancedCount += 1;
        touched = true;
      }
      const nextLsb = Math.round(bounds.minX);
      const nextRsb = calculateRightSideBearing(targetAdvance, nextLsb, bounds.width);
      const orig = originalBearingsById.get(glyph.id);
      const changedFromOriginal =
        orig !== undefined && (nextLsb !== orig.lsb || nextRsb !== orig.rsb);
      const changedFromSynced =
        targetAdvance !== glyph.metrics.advanceWidth ||
        nextLsb !== glyph.metrics.leftSideBearing ||
        nextRsb !== glyph.metrics.rightSideBearing;

      if (changedFromOriginal || changedFromSynced) {
        fixedGlyphIdSet.add(glyph.id);
        fixedGlyphNameSet.add(glyph.productionName);
        boundsNormalizedIds.add(glyph.id);
      }

      if (changedFromSynced) {
        nextMetrics = {
          ...nextMetrics,
          advanceWidth: targetAdvance,
          leftSideBearing: nextLsb,
          rightSideBearing: nextRsb,
        };
        touched = true;
      }
    }

    // Align off-baseline Kashida (tatweel U+0640) onto baseline when outside tolerance
    if (bounds && (glyph.productionName === 'tatweel' || glyph.unicode === 'U+0640')) {
      const baseline = project.metrics.baseline;
      const tolerance = Math.max(40, Math.round(project.metrics.unitsPerEm * 0.08));
      if (bounds.minY > baseline + tolerance || bounds.maxY < baseline - tolerance) {
        const deltaY = Math.round(baseline - bounds.minY);
        if (deltaY !== 0) {
          nextMetrics = {
            ...nextMetrics,
            offsetY: Math.round(nextMetrics.offsetY + deltaY),
          };
          fixedGlyphIdSet.add(glyph.id);
          fixedGlyphNameSet.add(glyph.productionName);
          touched = true;
        }
      }
    }

    // Add missing recommended Arabic anchors (including Shadda mkmk 'top' when mark_top already exists)
    if (hasArt && glyph.productionName !== 'space') {
      const missingRecommended = buildMissingRecommendedAnchors(glyph, project.metrics);
      if (missingRecommended.length > 0) {
        nextAnchors = [...glyph.anchors, ...missingRecommended];
        anchorsAddedCount += 1;
        fixedGlyphIdSet.add(glyph.id);
        fixedGlyphNameSet.add(glyph.productionName);
        touched = true;
      }
    }

    if (!touched) {
      return glyph;
    }
    return {
      ...glyph,
      metrics: nextMetrics,
      anchors: nextAnchors,
      updatedAt: now,
    };
  });

  // 5b. Align Arabic cursive entry/exit heights or off-band joining forms onto the Kashida band
  const joiningAligned = alignArabicJoiningHeightsInGlyphs(project, normalizedBearings, now);
  for (const id of joiningAligned.alignedIds) {
    fixedGlyphIdSet.add(id);
    const g = joiningAligned.glyphs.find((item) => item.id === id);
    if (g) fixedGlyphNameSet.add(g.productionName);
  }
  const joiningAlignedCount = joiningAligned.alignedIds.size;

  // 6. Propagate linked metrics across dependent glyphs
  const propagated = propagateLinkedMetrics(joiningAligned.glyphs);
  for (const id of propagated.updatedGlyphIds) {
    fixedGlyphIdSet.add(id);
    const g = propagated.glyphs.find((item) => item.id === id);
    if (g) fixedGlyphNameSet.add(g.productionName);
  }

  // 7. Prune orphan kerning pairs and broken enabled OpenType rules
  const validProductionNames = new Set(propagated.glyphs.map((g) => g.productionName));
  const validKernClasses = new Set(
    (project.kerningClasses ?? []).map((c) => (c.name.startsWith('@') ? c.name : `@${c.name}`)),
  );
  const isValidKernRef = (ref: string) =>
    ref.startsWith('@') ? validKernClasses.has(ref) : validProductionNames.has(ref);
  const keptKerningPairs = project.kerningPairs.filter(
    (p) => isValidKernRef(p.rightGlyph) && isValidKernRef(p.leftGlyph),
  );
  const orphanKerningRemovedCount = project.kerningPairs.length - keptKerningPairs.length;

  let brokenOtRulesRemovedCount = 0;
  const keptCustomLigatures = (project.shapingConfig.customLigatures ?? []).filter((lig) => {
    if (!lig.enabled) return true;
    const ok =
      lig.components.every((c) => validProductionNames.has(c)) &&
      validProductionNames.has(lig.replacementGlyphName);
    if (!ok) brokenOtRulesRemovedCount += 1;
    return ok;
  });
  const keptContextualRules = (project.shapingConfig.contextualRules ?? []).filter((rule) => {
    if (!rule.enabled) return true;
    const refs = [
      ...rule.backtrack,
      rule.targetGlyphName,
      ...rule.lookahead,
      rule.replacementGlyphName,
    ];
    const ok = refs.every((r) => validProductionNames.has(r));
    if (!ok) brokenOtRulesRemovedCount += 1;
    return ok;
  });

  const anyProjectLevelFix =
    fixedGlyphIdSet.size > 0 || orphanKerningRemovedCount > 0 || brokenOtRulesRemovedCount > 0;

  return {
    nextProject: {
      ...project,
      glyphs: propagated.glyphs,
      kerningPairs: orphanKerningRemovedCount > 0 ? keptKerningPairs : project.kerningPairs,
      shapingConfig:
        brokenOtRulesRemovedCount > 0
          ? {
              ...project.shapingConfig,
              customLigatures: keptCustomLigatures,
              contextualRules: keptContextualRules,
            }
          : project.shapingConfig,
      updatedAt: anyProjectLevelFix ? now : project.updatedAt,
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
      anchorsAddedCount,
      bearingsBalancedCount,
      extremaAddedCount,
      overlapsRemovedCount,
      microContoursRemovedCount,
      brokenLinksClearedCount,
      orphanKerningRemovedCount,
      brokenOtRulesRemovedCount,
      joiningAlignedCount,
      fixedGlyphNames: Array.from(fixedGlyphNameSet),
    },
  };
}
