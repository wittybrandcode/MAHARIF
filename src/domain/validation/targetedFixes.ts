import { alignArabicJoiningHeightsInGlyphs } from '../batchAutoFix';
import {
  buildGlyphLookupMap,
  computeCompositeBounds,
  computePathDataBounds,
  glyphHasResolvedArtwork,
  syncDependentGlyphMetrics,
} from '../componentResolver';
import { calculateRightSideBearing } from '../fontUnits';
import { propagateLinkedMetrics } from '../metricsLinking';
import {
  parseSubpaths,
  prepareNormalizedPathsForFontExport,
  serializeSubpaths,
  type ParsedSubpath,
  type PathSegment,
} from '../pathGeometry';
import { reconcileGlyphInventory } from '../arabicInventory';
import type {
  Anchor,
  FontProject,
  GlyphDefinition,
  ValidationFixActionId,
} from '../types';
import { convertEvenOddPathsToNonZero } from '../vector/vectorBooleanOps';
import {
  insertMissingExtremaOnPaths,
  removeMicroContoursFromPaths,
} from './geometryInspector';

export interface TargetedValidationFixResult {
  nextProject: FontProject;
  fixedCount: number;
  summaryEn: string;
  summaryAr: string;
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
  const next = subpaths.map((sp) => ({
    startX: r(sp.startX),
    startY: r(sp.startY),
    closed: sp.closed,
    segments: sp.segments.map((seg): PathSegment => {
      if (seg.type === 'L') return { type: 'L', x: r(seg.x), y: r(seg.y) };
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
    }),
  }));
  return { subpaths: next, changed };
}

function isBottomDiacritic(glyph: GlyphDefinition): boolean {
  const lower = glyph.productionName.toLowerCase();
  return (
    glyph.unicode === 'U+0650' ||
    glyph.unicode === 'U+064D' ||
    glyph.unicode === 'U+0655' ||
    lower.includes('kasra') ||
    lower.includes('below')
  );
}

function buildSmartDefaultAnchors(
  glyph: GlyphDefinition,
  project: FontProject,
  glyphsById: Map<string, GlyphDefinition>,
): Anchor[] {
  const bounds = computeCompositeBounds(glyph, glyphsById);
  const centerX = bounds
    ? Math.round((bounds.minX + bounds.maxX) * 0.5)
    : Math.round(glyph.metrics.advanceWidth * 0.5);
  const nextAnchors = [...glyph.anchors];

  const hasClass = (cls: Anchor['anchorClass']) => nextAnchors.some((a) => a.anchorClass === cls);

  if (glyph.category === 'diacritics' || glyph.form === 'mark') {
    const isBottom = isBottomDiacritic(glyph);
    const markClass: Anchor['anchorClass'] = isBottom ? 'mark_bottom' : 'mark_top';
    if (!hasClass('mark_top') && !hasClass('mark_bottom')) {
      const y = bounds
        ? Math.round(isBottom ? bounds.maxY + 20 : bounds.minY - 20)
        : Math.round(
            isBottom
              ? project.metrics.bottomMarkZoneTop
              : project.metrics.topMarkZoneBottom,
          );
      nextAnchors.push({
        id: `auto_${markClass}_${glyph.id}`,
        name: markClass,
        anchorClass: markClass,
        x: centerX,
        y,
      });
    }
    const isShadda =
      glyph.unicode === 'U+0651' || glyph.productionName.toLowerCase().includes('shadda');
    if (isShadda && !hasClass('top')) {
      const topY = bounds
        ? Math.round(bounds.maxY + 45)
        : Math.round(project.metrics.topMarkZoneTop);
      nextAnchors.push({
        id: `auto_mkmk_top_${glyph.id}`,
        name: 'top',
        anchorClass: 'top',
        x: centerX,
        y: topY,
      });
    }
    return nextAnchors;
  }

  // Base letter top & bottom mark anchors
  const pad = Math.max(40, Math.round(project.metrics.unitsPerEm * 0.05));
  if (!hasClass('top')) {
    const topY = bounds
      ? Math.round(Math.max(bounds.maxY + pad, project.metrics.topMarkZoneBottom))
      : Math.round(project.metrics.topMarkZoneBottom);
    nextAnchors.push({
      id: `auto_top_${glyph.id}`,
      name: 'top',
      anchorClass: 'top',
      x: centerX,
      y: topY,
    });
  }
  if (!hasClass('bottom')) {
    const bottomY = bounds
      ? Math.round(Math.min(bounds.minY - pad, project.metrics.bottomMarkZoneTop))
      : Math.round(project.metrics.bottomMarkZoneTop);
    nextAnchors.push({
      id: `auto_bottom_${glyph.id}`,
      name: 'bottom',
      anchorClass: 'bottom',
      x: centerX,
      y: bottomY,
    });
  }

  return nextAnchors;
}

function recomputeBoundsAndBearings(glyph: GlyphDefinition, workingPaths: string[]): GlyphDefinition {
  if (!glyph.asset) return glyph;
  const computedBounds = computePathDataBounds(workingPaths);
  const nextBounds = computedBounds ?? glyph.asset.boundsInFontUnits;
  const lsb = Math.round(nextBounds.minX);
  const rsb = calculateRightSideBearing(glyph.metrics.advanceWidth, lsb, nextBounds.width);
  return {
    ...glyph,
    asset: {
      ...glyph.asset,
      normalizedPathData: workingPaths,
      boundsInFontUnits: nextBounds,
    },
    metrics: {
      ...glyph.metrics,
      leftSideBearing: lsb,
      rightSideBearing: rsb,
    },
  };
}

/**
 * Applies a surgical, single-rule or single-glyph remediation action to a FontProject.
 * Non-destructive and deterministic — safe to invoke directly from the Readiness UI.
 */
export function applyTargetedValidationFix(
  project: FontProject,
  fixAction: ValidationFixActionId,
  targetGlyphIds?: string[],
): TargetedValidationFixResult {
  const now = new Date().toISOString();
  const targetSet = targetGlyphIds && targetGlyphIds.length > 0 ? new Set(targetGlyphIds) : null;
  const isTargeted = (glyphId: string) => targetSet === null || targetSet.has(glyphId);
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  let fixedCount = 0;

  if (fixAction === 'enable_ligatures_coverage') {
    if (project.coverage.ligatures) {
      return {
        nextProject: project,
        fixedCount: 0,
        summaryEn: 'Ligatures coverage is already enabled.',
        summaryAr: 'شمول التراكيب مفعّل بالفعل.',
      };
    }
    const nextCoverage = { ...project.coverage, preset: 'custom' as const, ligatures: true };
    const reconciled = reconcileGlyphInventory(project.glyphs, nextCoverage, project.metrics);
    return {
      nextProject: {
        ...project,
        coverage: nextCoverage,
        glyphs: reconciled,
        updatedAt: now,
      },
      fixedCount: 1,
      summaryEn: 'Enabled Ligatures coverage and generated Lam-Alef glyph slots.',
      summaryAr: 'تم تفعيل شمول التراكيب وتوليد خانات لام-ألف في المخزون.',
    };
  }

  if (fixAction === 'remove_orphan_kerning') {
    const validNames = new Set(project.glyphs.map((g) => g.productionName));
    const validClasses = new Set(
      (project.kerningClasses ?? []).map((c) => (c.name.startsWith('@') ? c.name : `@${c.name}`)),
    );
    const isValid = (ref: string) => (ref.startsWith('@') ? validClasses.has(ref) : validNames.has(ref));
    const kept = project.kerningPairs.filter(
      (p) => isValid(p.rightGlyph) && isValid(p.leftGlyph),
    );
    fixedCount = project.kerningPairs.length - kept.length;
    return {
      nextProject:
        fixedCount > 0
          ? { ...project, kerningPairs: kept, updatedAt: now }
          : project,
      fixedCount,
      summaryEn: `Removed ${fixedCount} orphan kerning pair${fixedCount === 1 ? '' : 's'}.`,
      summaryAr: `تم حذف ${fixedCount} زوج تقارب يتيم.`,
    };
  }

  if (fixAction === 'remove_broken_ot_rules') {
    const validNames = new Set(project.glyphs.map((g) => g.productionName));
    const nextLigs = (project.shapingConfig.customLigatures ?? []).filter((lig) => {
      if (!lig.enabled) return true;
      const ok =
        lig.components.every((c) => validNames.has(c)) && validNames.has(lig.replacementGlyphName);
      if (!ok) fixedCount += 1;
      return ok;
    });
    const nextCtx = (project.shapingConfig.contextualRules ?? []).filter((rule) => {
      if (!rule.enabled) return true;
      const refs = [
        ...rule.backtrack,
        rule.targetGlyphName,
        ...rule.lookahead,
        rule.replacementGlyphName,
      ];
      const ok = refs.every((r) => validNames.has(r));
      if (!ok) fixedCount += 1;
      return ok;
    });
    return {
      nextProject:
        fixedCount > 0
          ? {
              ...project,
              shapingConfig: {
                ...project.shapingConfig,
                customLigatures: nextLigs,
                contextualRules: nextCtx,
              },
              updatedAt: now,
            }
          : project,
      fixedCount,
      summaryEn: `Cleaned ${fixedCount} broken OpenType rule${fixedCount === 1 ? '' : 's'}.`,
      summaryAr: `تم تنظيف ${fixedCount} قاعدة OpenType معطوبة.`,
    };
  }

  if (fixAction === 'align_arabic_joining_height') {
    const aligned = alignArabicJoiningHeightsInGlyphs(project, project.glyphs, now, targetSet);
    fixedCount = aligned.alignedIds.size;
    if (fixedCount === 0) {
      return {
        nextProject: project,
        fixedCount: 0,
        summaryEn: 'Joining heights are already aligned.',
        summaryAr: 'ارتفاعات الاتصال متسقة بالفعل.',
      };
    }
    const syncedGlyphs = propagateLinkedMetrics(syncDependentGlyphMetrics(aligned.glyphs)).glyphs;
    return {
      nextProject: {
        ...project,
        glyphs: syncedGlyphs,
        updatedAt: now,
      },
      fixedCount,
      summaryEn: `Aligned joining height on ${fixedCount} Arabic glyph${fixedCount === 1 ? '' : 's'}.`,
      summaryAr: `تم توحيد ارتفاع الاتصال في ${fixedCount} محرفاً عربياً.`,
    };
  }

  // Per-glyph targeted fixes
  const nextGlyphs = project.glyphs.map((glyph) => {
    if (!isTargeted(glyph.id)) return glyph;

    switch (fixAction) {
      case 'fix_evenodd': {
        if (!glyph.asset || glyph.asset.fillRule !== 'evenodd') return glyph;
        const converted = convertEvenOddPathsToNonZero(glyph.asset.normalizedPathData);
        const paths =
          converted.normalizedPathData.length > 0
            ? converted.normalizedPathData
            : glyph.asset.normalizedPathData;
        fixedCount += 1;
        const updated = recomputeBoundsAndBearings(glyph, paths);
        return {
          ...updated,
          asset: updated.asset
            ? {
                ...updated.asset,
                fillRule: 'nonzero' as const,
                warnings: updated.asset.warnings.filter(
                  (w) => !/evenodd|winding|open contour/i.test(w),
                ),
              }
            : null,
          validationIssues: glyph.validationIssues.filter(
            (vi) =>
              vi.code !== 'FONT_BINARY_IMPORT_WARNING' ||
              !/evenodd|winding|open contour/i.test(vi.message),
          ),
          updatedAt: now,
        };
      }

      case 'fix_winding':
      case 'close_open_contours': {
        if (!glyph.asset || glyph.asset.normalizedPathData.length === 0) return glyph;
        const prepared = prepareNormalizedPathsForFontExport(glyph.asset.normalizedPathData);
        const changed =
          fixAction === 'fix_winding'
            ? prepared.fixedWindingCount > 0 || prepared.closedOpenCount > 0
            : prepared.closedOpenCount > 0;
        if (!changed || prepared.normalizedPathData.length === 0) return glyph;
        fixedCount += 1;
        const updated = recomputeBoundsAndBearings(glyph, prepared.normalizedPathData);
        return {
          ...updated,
          asset: updated.asset
            ? {
                ...updated.asset,
                warnings: updated.asset.warnings.filter(
                  (w) => !/winding|open contour/i.test(w),
                ),
              }
            : null,
          validationIssues: glyph.validationIssues.filter(
            (vi) =>
              vi.code !== 'FONT_BINARY_IMPORT_WARNING' ||
              !/winding|open contour/i.test(vi.message),
          ),
          updatedAt: now,
        };
      }

      case 'round_coordinates': {
        if (!glyph.asset || glyph.asset.normalizedPathData.length === 0) return glyph;
        let changed = false;
        const rounded = glyph.asset.normalizedPathData.map((d) => {
          const parsed = parseSubpaths(d);
          if (parsed.length === 0) return d;
          const res = roundSubpathCoordinates(parsed);
          if (!res.changed) return d;
          changed = true;
          return serializeSubpaths(res.subpaths);
        });
        const nextOffsetX = Math.round(glyph.metrics.offsetX) || 0;
        const nextOffsetY = Math.round(glyph.metrics.offsetY) || 0;
        if (
          Math.abs(nextOffsetX - glyph.metrics.offsetX) > 1e-6 ||
          Math.abs(nextOffsetY - glyph.metrics.offsetY) > 1e-6
        ) {
          changed = true;
        }
        if (!changed) return glyph;
        fixedCount += 1;
        const updated = recomputeBoundsAndBearings(glyph, rounded);
        return {
          ...updated,
          metrics: {
            ...updated.metrics,
            offsetX: nextOffsetX,
            offsetY: nextOffsetY,
          },
          updatedAt: now,
        };
      }

      case 'add_missing_extrema': {
        if (!glyph.asset || glyph.asset.normalizedPathData.length === 0) return glyph;
        const res = insertMissingExtremaOnPaths(glyph.asset.normalizedPathData);
        if (res.addedExtremaCount === 0) return glyph;
        fixedCount += 1;
        return {
          ...recomputeBoundsAndBearings(glyph, res.normalizedPathData),
          updatedAt: now,
        };
      }

      case 'remove_micro_contours': {
        if (!glyph.asset || glyph.asset.normalizedPathData.length === 0) return glyph;
        const res = removeMicroContoursFromPaths(glyph.asset.normalizedPathData);
        if (res.removedCount === 0) return glyph;
        fixedCount += 1;
        return {
          ...recomputeBoundsAndBearings(glyph, res.normalizedPathData),
          updatedAt: now,
        };
      }

      case 'zero_mark_advance': {
        const isMark = glyph.category === 'diacritics' || glyph.form === 'mark';
        if (!isMark || glyph.metrics.advanceWidth === 0) return glyph;
        fixedCount += 1;
        return {
          ...glyph,
          metrics: { ...glyph.metrics, advanceWidth: 0 },
          updatedAt: now,
        };
      }

      case 'clamp_negative_advance': {
        const isSpace = glyph.productionName === 'space' || glyph.unicode === 'U+0020';
        if (isSpace && glyph.metrics.advanceWidth <= 0) {
          fixedCount += 1;
          return {
            ...glyph,
            metrics: {
              ...glyph.metrics,
              advanceWidth: Math.round(project.metrics.unitsPerEm * 0.28),
            },
            updatedAt: now,
          };
        }
        if (glyph.metrics.advanceWidth >= 0) return glyph;
        fixedCount += 1;
        return {
          ...glyph,
          metrics: { ...glyph.metrics, advanceWidth: 0 },
          updatedAt: now,
        };
      }

      case 'auto_place_anchors': {
        if (!glyphHasResolvedArtwork(glyph, glyphsById)) return glyph;
        const nextAnchors = buildSmartDefaultAnchors(glyph, project, glyphsById);
        if (nextAnchors.length === glyph.anchors.length) return glyph;
        fixedCount += 1;
        return {
          ...glyph,
          anchors: nextAnchors,
          updatedAt: now,
        };
      }

      case 'align_tatweel_baseline': {
        if (glyph.productionName !== 'tatweel' && glyph.unicode !== 'U+0640') return glyph;
        const bounds = computeCompositeBounds(glyph, glyphsById);
        if (!bounds) return glyph;
        const deltaY = Math.round(project.metrics.baseline - bounds.minY);
        if (deltaY === 0) return glyph;
        fixedCount += 1;
        return {
          ...glyph,
          metrics: {
            ...glyph.metrics,
            offsetY: Math.round(glyph.metrics.offsetY + deltaY),
          },
          updatedAt: now,
        };
      }

      case 'clear_missing_metric_links': {
        const lsbBroken =
          Boolean(glyph.metrics.lsbLink) && !glyphsById.has(glyph.metrics.lsbLink!.sourceGlyphId);
        const rsbBroken =
          Boolean(glyph.metrics.rsbLink) && !glyphsById.has(glyph.metrics.rsbLink!.sourceGlyphId);
        if (!lsbBroken && !rsbBroken) return glyph;
        fixedCount += 1;
        return {
          ...glyph,
          metrics: {
            ...glyph.metrics,
            lsbLink: lsbBroken ? null : glyph.metrics.lsbLink,
            rsbLink: rsbBroken ? null : glyph.metrics.rsbLink,
          },
          updatedAt: now,
        };
      }
    }
  });

  if (fixedCount === 0) {
    return {
      nextProject: project,
      fixedCount: 0,
      summaryEn: 'No matching issues required changes.',
      summaryAr: 'لا توجد ملاحظات مطابقة تحتاج إلى تعديل.',
    };
  }

  const syncedGlyphs = propagateLinkedMetrics(syncDependentGlyphMetrics(nextGlyphs)).glyphs;
  return {
    nextProject: {
      ...project,
      glyphs: syncedGlyphs,
      updatedAt: now,
    },
    fixedCount,
    summaryEn: `Applied targeted fix to ${fixedCount} item${fixedCount === 1 ? '' : 's'}.`,
    summaryAr: `تم تطبيق الإصلاح الفوري على ${fixedCount} عنصر.`,
  };
}
