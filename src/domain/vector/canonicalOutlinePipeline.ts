import {
  glyphHasComponents,
  resolveCompositeFontUnitPathsNonZero,
} from '../componentResolver';
import { getExportableGlyphPathData } from '../glyphLayers';
import {
  analyzeGlyphWinding,
  autoFixGlyphWinding,
  parseSubpaths,
  prepareNormalizedPathsForFontExport,
  reverseSingleContour,
  reverseSubpath,
  serializeSubpaths,
  type GlyphWindingReport,
  type ParsedSubpath,
  type PathSegment,
} from '../pathGeometry';
import type { GlyphDefinition } from '../types';
import {
  convertEvenOddPathsToNonZero,
  unionNormalizedPaths,
} from './vectorBooleanOps';

/**
 * Canonical winding direction convention in Y-up font coordinates:
 * - `'cff'`: OpenType CFF / PostScript & MAHARIF internal studio canonical space
 *            (outer contours = CCW [`signedArea > 0`], inner counters = CW [`signedArea < 0`]).
 * - `'truetype'`: OpenType TrueType `glyf` space
 *            (outer contours = CW [`signedArea < 0`], inner counters = CCW [`signedArea > 0`]).
 */
export type CanonicalWindingConvention = 'cff' | 'truetype';

export type CanonicalWindingMode = 'full' | 'overlapping_outer_only' | 'none';
export type CanonicalCoordinatePrecision = 'float' | 'integer';

export interface CanonicalOutlineTransform {
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
}

export interface CanonicalOutlinePipelineOptions {
  /** Input fill rule (`'nonzero'` by default). */
  fillRule?: 'nonzero' | 'evenodd';
  /** Optional per-path fill rules (used when importing multi-path SVGs). */
  perPathFillRules?: ReadonlyArray<'nonzero' | 'evenodd'>;
  /** Optional flags marking paths produced by stroke expansion (always force canonical winding). */
  perPathFromStroke?: ReadonlyArray<boolean>;
  /** Convert `evenodd` contours to `nonzero` OpenType-compatible outlines (default: true). */
  convertEvenOddToNonZero?: boolean;
  /**
   * Stage 1 (Parse & Clean): drop zero-length `L` segments, drop degenerate specks/fragments,
   * and close open multi-segment contours (default: false; enabled for preview & export).
   */
  sanitizeGeometry?: boolean;
  /**
   * Stage 2 (Containment & Winding Classification):
   * - `'full'`: enforce outer/counter winding across all closed contours
   * - `'overlapping_outer_only'`: only flip overlapping outer contours with winding conflicts
   * - `'none'`: keep input contour directions intact
   */
  windingMode?: CanonicalWindingMode;
  /** Target Y-up winding convention (default: `'cff'`). */
  targetWinding?: CanonicalWindingConvention;
  /**
   * Run planar Boolean Union to remove contour overlaps / self-intersections:
   * - `true`: run whenever contours exist (static font export)
   * - `'if_overlapping'`: run only when Stage 1+2 detects overlaps or self-intersections (preview)
   * - `false`: skip overlap union (default)
   */
  removeOverlaps?: boolean | 'if_overlapping';
  /**
   * Variable Font topology guard: when `true`, never drops contours, never runs destructive
   * overlap union, and never alters segment counts.
   */
  preserveTopology?: boolean;
  /** Optional affine transform applied prior to coordinate quantization. */
  transform?: CanonicalOutlineTransform;
  /**
   * Stage 3 (Coordinate Precision):
   * - `'float'`: keep studio precision (0.001 font units)
   * - `'integer'`: snap coordinates to integer font units for binary SFNT export
   */
  coordinatePrecision?: CanonicalCoordinatePrecision;
}

export interface CanonicalOutlinePipelineStats {
  closedOpenCount: number;
  droppedDegenerateCount: number;
  fixedWindingCount: number;
  evenOddConverted: boolean;
  overlapsRemoved: boolean;
  strokeWindingAdjusted: boolean;
}

export interface CanonicalOutlinePipelineResult {
  paths: string[];
  subpaths: ParsedSubpath[];
  fillRule: 'nonzero' | 'evenodd';
  perPathFillRules: Array<'nonzero' | 'evenodd'>;
  report: GlyphWindingReport;
  stats: CanonicalOutlinePipelineStats;
}

const IDENTITY_TRANSFORM: CanonicalOutlineTransform = {
  scaleX: 1,
  scaleY: 1,
  offsetX: 0,
  offsetY: 0,
};

function isIdentityTransform(t?: CanonicalOutlineTransform): boolean {
  if (!t) return true;
  return t.scaleX === 1 && t.scaleY === 1 && t.offsetX === 0 && t.offsetY === 0;
}

function quantizeCoord(v: number, precision: CanonicalCoordinatePrecision): number {
  const next = precision === 'integer' ? Math.round(v) : Math.round(v * 1000) / 1000;
  return Object.is(next, -0) ? 0 : next;
}

function transformAndQuantizeSubpath(
  sp: ParsedSubpath,
  transform: CanonicalOutlineTransform,
  precision: CanonicalCoordinatePrecision,
): ParsedSubpath {
  const tx = (x: number) => quantizeCoord(x * transform.scaleX + transform.offsetX, precision);
  const ty = (y: number) => quantizeCoord(y * transform.scaleY + transform.offsetY, precision);

  return {
    startX: tx(sp.startX),
    startY: ty(sp.startY),
    closed: sp.closed,
    segments: sp.segments.map((seg): PathSegment => {
      if (seg.type === 'L') {
        return { type: 'L', x: tx(seg.x), y: ty(seg.y) };
      }
      if (seg.type === 'Q') {
        return {
          type: 'Q',
          cx: tx(seg.cx),
          cy: ty(seg.cy),
          x: tx(seg.x),
          y: ty(seg.y),
        };
      }
      return {
        type: 'C',
        x1: tx(seg.x1),
        y1: ty(seg.y1),
        x2: tx(seg.x2),
        y2: ty(seg.y2),
        x: tx(seg.x),
        y: ty(seg.y),
      };
    }),
  };
}

function emptyReport(): GlyphWindingReport {
  return analyzeGlyphWinding([]);
}

/**
 * Single canonical geometry & winding pipeline shared across SVG import, binary font import,
 * Illustrator Bridge sync, live studio previews, static OTF/TTF/WOFF2 export, and Variable Fonts.
 *
 * Guarantees WYSIWYG parity: every contour passes through one deterministic 3-stage contract:
 * 1. Parse & Clean (zero-length segment removal, degenerate speck pruning, open-contour closing)
 * 2. Containment & Winding Classification (outer CCW / counter CW in CFF, inverted in TrueType)
 * 3. Affine Transform & Coordinate Precision (`float` for studio, `integer` for binary SFNT)
 */
export function runCanonicalOutlinePipeline(
  inputPaths: readonly string[],
  options: CanonicalOutlinePipelineOptions = {},
): CanonicalOutlinePipelineResult {
  const inputFillRule = options.fillRule ?? 'nonzero';
  const convertEvenOdd = options.convertEvenOddToNonZero ?? true;
  const preserveTopology = options.preserveTopology ?? false;
  const sanitizeGeometry = preserveTopology ? false : (options.sanitizeGeometry ?? false);
  const windingMode: CanonicalWindingMode = options.windingMode ?? 'full';
  const targetWinding: CanonicalWindingConvention = options.targetWinding ?? 'cff';
  const removeOverlaps = preserveTopology ? false : (options.removeOverlaps ?? false);
  const coordinatePrecision: CanonicalCoordinatePrecision = options.coordinatePrecision ?? 'float';
  const transform = options.transform ?? IDENTITY_TRANSFORM;

  if (inputPaths.length === 0) {
    return {
      paths: [],
      subpaths: [],
      fillRule: inputFillRule,
      perPathFillRules: [],
      report: emptyReport(),
      stats: {
        closedOpenCount: 0,
        droppedDegenerateCount: 0,
        fixedWindingCount: 0,
        evenOddConverted: false,
        overlapsRemoved: false,
        strokeWindingAdjusted: false,
      },
    };
  }

  let workingPaths = inputPaths.slice();
  const perPathFillRules: Array<'nonzero' | 'evenodd'> = workingPaths.map(
    (_, idx) => options.perPathFillRules?.[idx] ?? inputFillRule,
  );
  const perPathFromStroke = options.perPathFromStroke ?? [];

  let evenOddConverted = false;
  let strokeWindingAdjusted = false;
  let closedOpenCount = 0;
  let droppedDegenerateCount = 0;
  let fixedWindingCount = 0;
  let overlapsRemoved = false;

  // Stage 0: Resolve evenodd parity cutouts into canonical nonzero contours when requested
  const hasAnyEvenOdd =
    inputFillRule === 'evenodd' || perPathFillRules.some((r) => r === 'evenodd');
  if (convertEvenOdd && hasAnyEvenOdd && !preserveTopology) {
    for (let idx = 0; idx < workingPaths.length; idx += 1) {
      if (perPathFillRules[idx] !== 'evenodd') continue;
      const converted = convertEvenOddPathsToNonZero([workingPaths[idx]]);
      if (converted.normalizedPathData.length > 0) {
        workingPaths[idx] = converted.normalizedPathData.join(' ');
        perPathFillRules[idx] = 'nonzero';
        evenOddConverted = true;
      }
    }
  }

  // Ensure stroke-expanded paths always carry canonical winding immediately
  for (let idx = 0; idx < workingPaths.length; idx += 1) {
    if (!perPathFromStroke[idx]) continue;
    const fixed = autoFixGlyphWinding([workingPaths[idx]]);
    workingPaths[idx] = fixed.fixedPathData[0] ?? workingPaths[idx];
    fixedWindingCount += fixed.changedCount;
    strokeWindingAdjusted = true;
  }

  const resolvedFillRule: 'nonzero' | 'evenodd' =
    evenOddConverted || (convertEvenOdd && hasAnyEvenOdd)
      ? 'nonzero'
      : perPathFillRules.every((r) => r === 'nonzero')
        ? 'nonzero'
        : inputFillRule;

  // Stage 1 & Stage 2: Clean geometry + classify containment & align winding in CFF Y-up space
  let report: GlyphWindingReport;
  if (resolvedFillRule === 'evenodd' && !convertEvenOdd) {
    report = analyzeGlyphWinding(workingPaths);
  } else if (sanitizeGeometry) {
    const prepared = prepareNormalizedPathsForFontExport(workingPaths);
    closedOpenCount = prepared.closedOpenCount;
    droppedDegenerateCount = prepared.droppedDegenerateCount;
    fixedWindingCount += prepared.fixedWindingCount;
    if (prepared.normalizedPathData.length > 0) {
      workingPaths = prepared.normalizedPathData;
      report = prepared.report;
    } else {
      workingPaths = [];
      report = prepared.report;
    }
  } else if (windingMode === 'full') {
    const fixed = autoFixGlyphWinding(workingPaths);
    workingPaths = fixed.fixedPathData;
    fixedWindingCount += fixed.changedCount;
    report = fixed.reportAfter;
  } else if (windingMode === 'overlapping_outer_only') {
    report = analyzeGlyphWinding(workingPaths);
    const overlappingOuterConflicts = report.contours.filter(
      (c) => c.role === 'outer' && c.overlapsOtherContour && c.hasWindingConflict,
    );
    if (overlappingOuterConflicts.length > 0) {
      let aligned = workingPaths.slice();
      for (const conflict of overlappingOuterConflicts) {
        aligned = reverseSingleContour(aligned, conflict.pathIndex, conflict.subpathIndex);
        fixedWindingCount += 1;
      }
      workingPaths = aligned;
      strokeWindingAdjusted = true;
      report = analyzeGlyphWinding(workingPaths);
    }
  } else {
    report = analyzeGlyphWinding(workingPaths);
  }

  // Optional planar Boolean Union to remove contour overlaps / self-intersections
  const shouldRunUnion =
    removeOverlaps === true ||
    (removeOverlaps === 'if_overlapping' && report.hasOverlapOrSelfIntersection);
  if (shouldRunUnion && resolvedFillRule === 'nonzero' && workingPaths.length > 0) {
    try {
      const unioned = unionNormalizedPaths(workingPaths);
      if (unioned.normalizedPathData.length > 0) {
        workingPaths = unioned.normalizedPathData;
        overlapsRemoved = unioned.changed;
        if (sanitizeGeometry) {
          const rePrepared = prepareNormalizedPathsForFontExport(workingPaths);
          workingPaths = rePrepared.normalizedPathData;
          fixedWindingCount += rePrepared.fixedWindingCount;
          report = rePrepared.report;
        } else {
          report = analyzeGlyphWinding(workingPaths);
        }
      }
    } catch {
      // Preserve winding-aligned contours if planar union hits degenerate geometry.
    }
  }

  // Stage 3: Parse final subpaths, apply optional TrueType winding inversion, transform & quantize
  const needsTransformOrQuantize =
    !isIdentityTransform(transform) ||
    coordinatePrecision === 'integer' ||
    targetWinding === 'truetype';

  const finalSubpaths: ParsedSubpath[] = [];
  let finalPaths: string[];

  if (needsTransformOrQuantize) {
    const transformedPaths: string[] = [];
    for (const d of workingPaths) {
      const parsed = parseSubpaths(d);
      const nextSubpaths = parsed.map((sp) => {
        const oriented = targetWinding === 'truetype' ? reverseSubpath(sp) : sp;
        return transformAndQuantizeSubpath(oriented, transform, coordinatePrecision);
      });
      if (nextSubpaths.length > 0) {
        finalSubpaths.push(...nextSubpaths);
        transformedPaths.push(serializeSubpaths(nextSubpaths));
      }
    }
    finalPaths = transformedPaths;
  } else {
    finalPaths = workingPaths;
    for (const d of workingPaths) {
      finalSubpaths.push(...parseSubpaths(d));
    }
  }

  return {
    paths: finalPaths,
    subpaths: finalSubpaths,
    fillRule: resolvedFillRule,
    perPathFillRules: finalPaths.map((_, idx) =>
      resolvedFillRule === 'nonzero' ? 'nonzero' : (perPathFillRules[idx] ?? resolvedFillRule),
    ),
    report,
    stats: {
      closedOpenCount,
      droppedDegenerateCount,
      fixedWindingCount,
      evenOddConverted,
      overlapsRemoved,
      strokeWindingAdjusted,
    },
  };
}

/**
 * Preset for SVG importers (Single SVG, Batch SVG, Illustrator Bridge 1:1, Sheet & Clipboard):
 * converts `evenodd` -> `nonzero` when requested, fixes stroke-expanded contours, and aligns
 * conflicting overlapping outer contours while preserving open-contour warnings for studio editing.
 */
export function canonicalizeImportedSvgPaths(
  normalizedPathData: readonly string[],
  options: {
    fillRule?: 'nonzero' | 'evenodd';
    perPathFillRules?: ReadonlyArray<'nonzero' | 'evenodd'>;
    perPathFromStroke?: ReadonlyArray<boolean>;
    convertEvenOddToNonZero?: boolean;
  } = {},
): CanonicalOutlinePipelineResult {
  return runCanonicalOutlinePipeline(normalizedPathData, {
    fillRule: options.fillRule ?? 'nonzero',
    perPathFillRules: options.perPathFillRules,
    perPathFromStroke: options.perPathFromStroke,
    convertEvenOddToNonZero: options.convertEvenOddToNonZero ?? true,
    sanitizeGeometry: false,
    windingMode: 'overlapping_outer_only',
    targetWinding: 'cff',
    removeOverlaps: false,
    coordinatePrecision: 'float',
  });
}

/**
 * Preset for binary font importers (`.otf`, `.ttf`, `.woff`, `.woff2`):
 * aligns every glyph's contours to canonical CFF Y-up winding (`CCW` outer / `CW` counter)
 * so TrueType CW-outer glyphs and mixed-winding CFF glyphs render identically across the studio.
 */
export function canonicalizeBinaryFontGlyphPaths(
  extractedPaths: readonly string[],
): CanonicalOutlinePipelineResult {
  return runCanonicalOutlinePipeline(extractedPaths, {
    fillRule: 'nonzero',
    convertEvenOddToNonZero: true,
    sanitizeGeometry: false,
    windingMode: 'full',
    targetWinding: 'cff',
    removeOverlaps: false,
    coordinatePrecision: 'float',
  });
}

/**
 * Preset for live studio previews (`PreviewVectorCanvas`, `GlyphVectorPreview`, `ShapedArabicPreviewLine`,
 * Bridge previews, etc.): fast-paths already-clean paths, respects explicit `evenodd`, and otherwise
 * sanitizes, aligns winding, and resolves overlapping junctions identically to compiled `Live Font Proof`.
 */
export function canonicalizePreviewOutlinePaths(
  normalizedPathData: readonly string[],
  fillRule: 'nonzero' | 'evenodd' = 'nonzero',
): CanonicalOutlinePipelineResult {
  if (normalizedPathData.length === 0) {
    return runCanonicalOutlinePipeline([], { fillRule, convertEvenOddToNonZero: false });
  }

  if (fillRule === 'evenodd') {
    return runCanonicalOutlinePipeline(normalizedPathData, {
      fillRule: 'evenodd',
      convertEvenOddToNonZero: false,
      sanitizeGeometry: false,
      windingMode: 'none',
      removeOverlaps: false,
    });
  }

  const quickReport = analyzeGlyphWinding(normalizedPathData as string[]);
  if (
    !quickReport.hasWindingIssues &&
    quickReport.openCount === 0 &&
    !quickReport.hasOverlapOrSelfIntersection
  ) {
    const paths = normalizedPathData.slice();
    return {
      paths,
      subpaths: [],
      fillRule: 'nonzero',
      perPathFillRules: paths.map(() => 'nonzero'),
      report: quickReport,
      stats: {
        closedOpenCount: 0,
        droppedDegenerateCount: 0,
        fixedWindingCount: 0,
        evenOddConverted: false,
        overlapsRemoved: false,
        strokeWindingAdjusted: false,
      },
    };
  }

  const result = runCanonicalOutlinePipeline(normalizedPathData, {
    fillRule: 'nonzero',
    convertEvenOddToNonZero: true,
    sanitizeGeometry: true,
    windingMode: 'full',
    targetWinding: 'cff',
    removeOverlaps: 'if_overlapping',
    coordinatePrecision: 'float',
  });

  // Safe preview fallback if sanitization pruned every contour on a degenerate draft sketch
  if (result.paths.length === 0 && normalizedPathData.length > 0) {
    const fallbackPaths = normalizedPathData.slice();
    return {
      ...result,
      paths: fallbackPaths,
      perPathFillRules: fallbackPaths.map(() => 'nonzero'),
    };
  }

  return result;
}

/**
 * Preset for static font compilation & export cleaning (`OTF`, `TTF`, `WOFF`, `WOFF2`):
 * resolves a `GlyphDefinition`'s exportable contours and linked components through the exact
 * canonical pipeline (Stage 1 clean + Stage 2 winding + optional overlap union + Stage 3 rounding).
 */
export function canonicalizeGlyphExportOutlines(
  slot: GlyphDefinition,
  options: {
    removeOverlapsOnExport: boolean;
    glyphsById?: ReadonlyMap<string, GlyphDefinition>;
    targetWinding?: CanonicalWindingConvention;
    coordinatePrecision?: CanonicalCoordinatePrecision;
    applyMetricsTransform?: boolean;
  },
): CanonicalOutlinePipelineResult & { transformBaked: boolean } {
  const hasComps = Boolean(options.glyphsById && glyphHasComponents(slot));
  let sourcePaths: string[];
  let sourceFillRule: 'nonzero' | 'evenodd' = 'nonzero';

  if (hasComps && options.glyphsById) {
    sourcePaths = resolveCompositeFontUnitPathsNonZero(slot, options.glyphsById);
  } else {
    sourcePaths = getExportableGlyphPathData(slot);
    sourceFillRule = slot.asset?.fillRule ?? 'nonzero';
  }

  if (sourcePaths.length === 0) {
    return {
      ...runCanonicalOutlinePipeline([], {
        targetWinding: options.targetWinding ?? 'cff',
      }),
      transformBaked: hasComps,
    };
  }

  const bakeTransform = Boolean(options.applyMetricsTransform && !hasComps);
  const result = runCanonicalOutlinePipeline(sourcePaths, {
    fillRule: sourceFillRule,
    convertEvenOddToNonZero: true,
    sanitizeGeometry: true,
    windingMode: 'full',
    targetWinding: options.targetWinding ?? 'cff',
    removeOverlaps: options.removeOverlapsOnExport,
    transform: bakeTransform ? slot.metrics : undefined,
    coordinatePrecision: options.coordinatePrecision ?? 'float',
  });

  return {
    ...result,
    transformBaked: hasComps || bakeTransform,
  };
}
