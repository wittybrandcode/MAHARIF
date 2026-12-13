import { calculateAdvanceWidth } from '../fontUnits';
import {
  analyzeGlyphWinding,
  autoFixGlyphWinding,
  reverseSingleContour,
} from '../pathGeometry';
import type {
  BoundingBox,
  FontMetrics,
  GlyphAsset,
  GlyphDefinition,
  ValidationIssue,
} from '../types';
import { convertEvenOddPathsToNonZero } from '../vector/vectorBooleanOps';
import {
  computeSegmentsBounds,
  parseSvgPathToSegments,
  serializeSegments,
  transformSegments,
  type Matrix2D,
} from './svgShapes';
import {
  MAX_SVG_FILE_BYTES,
  parseSvgXml,
  scanAndExtractSvgPaths,
} from './svgXmlScanner';

export interface SvgPlacementOptions {
  /** Auto-fit outline to baseline & Arabic body height (or mark zone for diacritics) while preserving aspect ratio. */
  autoFitToMetrics: boolean;
  /** When replacing an existing drawing, preserve existing slot metrics unless explicitly reset. */
  preserveExistingMetrics: boolean;
  /** Automatically convert `fill-rule="evenodd"` contours to valid OpenType `nonzero` outlines on import (default: true). */
  convertEvenOddToNonZero?: boolean;
  /** Automatically expand stroked shapes (`stroke` / `stroke-width`) into closed outlines on import (default: true). */
  expandStrokes?: boolean;
}

export interface SvgImportAnalysis {
  ok: boolean;
  errors: string[];
  warnings: string[];
  pathCount: number;
  openContourCount: number;
  fillRule: 'nonzero' | 'evenodd';
  sourceFillRule: 'nonzero' | 'evenodd';
  evenOddConverted: boolean;
  hasStrokes: boolean;
  strokesExpanded: boolean;
  viewBox: { x: number; y: number; width: number; height: number };
  normalizedPathData: string[];
  boundsInFontUnits: BoundingBox | null;
  suggestedAdvanceWidth: number | null;
  sanitizedSvg: string;
}

const LOWER_MARK_NAMES = new Set(['kasra', 'kasratan', 'alefbelow', 'hamzabelow']);

export function getMarkZonePlacement(glyph: GlyphDefinition): 'top' | 'bottom' | null {
  const isMark = glyph.form === 'mark' || glyph.category === 'diacritics';
  if (!isMark) return null;
  if (
    LOWER_MARK_NAMES.has(glyph.productionName.toLowerCase()) ||
    glyph.productionName.toLowerCase().includes('below')
  ) {
    return 'bottom';
  }
  return 'top';
}

/**
 * Inspects, sanitizes, transforms, and normalizes an individual SVG file into
 * project Font Units (Y-up) for a specific target glyph slot.
 */
export function inspectAndNormalizeSvg(
  rawSvgText: string,
  targetGlyph: GlyphDefinition,
  fontMetrics: FontMetrics,
  options: SvgPlacementOptions = {
    autoFitToMetrics: true,
    preserveExistingMetrics: true,
    convertEvenOddToNonZero: true,
    expandStrokes: true,
  },
): SvgImportAnalysis {
  const shouldConvertEvenOdd = options.convertEvenOddToNonZero ?? true;
  const shouldExpandStrokes = options.expandStrokes ?? true;

  if (!rawSvgText || !rawSvgText.trim()) {
    return {
      ok: false,
      errors: ['The SVG file is empty.'],
      warnings: [],
      pathCount: 0,
      openContourCount: 0,
      fillRule: 'nonzero',
      sourceFillRule: 'nonzero',
      evenOddConverted: false,
      hasStrokes: false,
      strokesExpanded: false,
      viewBox: { x: 0, y: 0, width: 0, height: 0 },
      normalizedPathData: [],
      boundsInFontUnits: null,
      suggestedAdvanceWidth: null,
      sanitizedSvg: '',
    };
  }

  const byteLength = new TextEncoder().encode(rawSvgText).byteLength;
  if (byteLength > MAX_SVG_FILE_BYTES) {
    return {
      ok: false,
      errors: [
        `SVG file exceeds the ${(MAX_SVG_FILE_BYTES / (1024 * 1024)).toFixed(0)} MB safety limit.`,
      ],
      warnings: [],
      pathCount: 0,
      openContourCount: 0,
      fillRule: 'nonzero',
      sourceFillRule: 'nonzero',
      evenOddConverted: false,
      hasStrokes: false,
      strokesExpanded: false,
      viewBox: { x: 0, y: 0, width: 0, height: 0 },
      normalizedPathData: [],
      boundsInFontUnits: null,
      suggestedAdvanceWidth: null,
      sanitizedSvg: '',
    };
  }

  const { root, error: xmlError } = parseSvgXml(rawSvgText);
  if (!root || xmlError) {
    return {
      ok: false,
      errors: [xmlError ?? 'Unable to parse SVG XML document.'],
      warnings: [],
      pathCount: 0,
      openContourCount: 0,
      fillRule: 'nonzero',
      sourceFillRule: 'nonzero',
      evenOddConverted: false,
      hasStrokes: false,
      strokesExpanded: false,
      viewBox: { x: 0, y: 0, width: 0, height: 0 },
      normalizedPathData: [],
      boundsInFontUnits: null,
      suggestedAdvanceWidth: null,
      sanitizedSvg: '',
    };
  }

  let viewBox: { x: number; y: number; width: number; height: number } = {
    x: 0,
    y: 0,
    width: fontMetrics.unitsPerEm,
    height: fontMetrics.unitsPerEm,
  };
  if (root.attrs.viewbox) {
    const vb = root.attrs.viewbox
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0) {
      viewBox = { x: vb[0], y: vb[1], width: vb[2], height: vb[3] };
    }
  } else {
    const w = parseFloat(root.attrs.width ?? '');
    const h = parseFloat(root.attrs.height ?? '');
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      viewBox = { x: 0, y: 0, width: w, height: h };
    }
  }

  const scanned = scanAndExtractSvgPaths(root, { expandStrokes: shouldExpandStrokes });
  const warnings = new Set<string>(scanned.warnings);

  if (scanned.errors.length > 0) {
    return {
      ok: false,
      errors: scanned.errors,
      warnings: Array.from(warnings),
      pathCount: 0,
      openContourCount: 0,
      fillRule: scanned.fillRule,
      sourceFillRule: scanned.fillRule,
      evenOddConverted: false,
      hasStrokes: scanned.hasStrokes,
      strokesExpanded: false,
      viewBox,
      normalizedPathData: [],
      boundsInFontUnits: null,
      suggestedAdvanceWidth: null,
      sanitizedSvg: '',
    };
  }

  if (scanned.extractedPaths.length === 0) {
    return {
      ok: false,
      errors: [
        'No vector paths or supported shapes were found in this SVG. Convert strokes and text to vector outlines in Adobe Illustrator before exporting.',
      ],
      warnings: Array.from(warnings),
      pathCount: 0,
      openContourCount: 0,
      fillRule: scanned.fillRule,
      sourceFillRule: scanned.fillRule,
      evenOddConverted: false,
      hasStrokes: scanned.hasStrokes,
      strokesExpanded: false,
      viewBox,
      normalizedPathData: [],
      boundsInFontUnits: null,
      suggestedAdvanceWidth: null,
      sanitizedSvg: '',
    };
  }

  if (scanned.strokeOnlyCount > 0 && scanned.expandedStrokeCount === 0) {
    warnings.add(
      `${scanned.strokeOnlyCount} path${scanned.strokeOnlyCount === 1 ? ' uses' : 's use'} stroke without fill. Font outlines require closed filled contours (Object -> Path -> Outline Stroke in Illustrator).`,
    );
  }

  if (scanned.openContourCount > 0) {
    warnings.add(
      `Detected ${scanned.openContourCount} open contour${scanned.openContourCount === 1 ? '' : 's'} (missing Z close command). OpenType outlines should be closed paths.`,
    );
  }

  const rawBounds = computeSegmentsBounds(scanned.extractedPaths);
  if (!rawBounds || (rawBounds.width === 0 && rawBounds.height === 0)) {
    return {
      ok: false,
      errors: ['Extracted vector geometry has zero width and zero height.'],
      warnings: Array.from(warnings),
      pathCount: scanned.extractedPaths.length,
      openContourCount: scanned.openContourCount,
      fillRule: scanned.fillRule,
      sourceFillRule: scanned.fillRule,
      evenOddConverted: false,
      hasStrokes: scanned.hasStrokes,
      strokesExpanded: scanned.expandedStrokeCount > 0,
      viewBox,
      normalizedPathData: [],
      boundsInFontUnits: null,
      suggestedAdvanceWidth: null,
      sanitizedSvg: '',
    };
  }

  // Normalize from SVG Y-down into Project Font Units (Y-up, Baseline = 0)
  const markZone = getMarkZonePlacement(targetGlyph);
  const isMark = markZone !== null;
  let uniformScale = 1;
  let targetMinX = 0;
  let targetMinY = 0;

  if (options.autoFitToMetrics) {
    if (isMark) {
      const zoneBottom =
        markZone === 'bottom'
          ? fontMetrics.bottomMarkZoneBottom
          : fontMetrics.topMarkZoneBottom;
      const zoneTop =
        markZone === 'bottom' ? fontMetrics.bottomMarkZoneTop : fontMetrics.topMarkZoneTop;
      const zoneHeight = Math.max(fontMetrics.unitsPerEm * 0.14, zoneTop - zoneBottom);
      const targetHeight = zoneHeight * 0.68;
      const denom = rawBounds.height > 0 ? rawBounds.height : rawBounds.width;
      uniformScale = targetHeight / denom;
      const scaledWidth = rawBounds.width * uniformScale;
      const scaledHeight = rawBounds.height * uniformScale;
      const zoneMidY = (zoneBottom + zoneTop) / 2;
      targetMinX = -scaledWidth / 2;
      targetMinY = zoneMidY - scaledHeight / 2;
    } else {
      const targetHeight = fontMetrics.arabicBodyHeight;
      const denom = rawBounds.height > 0 ? rawBounds.height : rawBounds.width;
      uniformScale = targetHeight / denom;
      targetMinX = fontMetrics.defaultSideBearing;
      targetMinY = fontMetrics.baseline;
    }
  } else {
    uniformScale = 1;
    targetMinX = rawBounds.minX;
    targetMinY = viewBox.height - rawBounds.maxY;
  }

  const normalizeMatrix: Matrix2D = [
    uniformScale,
    0,
    0,
    -uniformScale,
    targetMinX - rawBounds.minX * uniformScale,
    targetMinY + rawBounds.maxY * uniformScale,
  ];

  const normalizedSegmentsList = scanned.extractedPaths.map((segs) =>
    transformSegments(segs, normalizeMatrix),
  );
  const normalizedPathData = normalizedSegmentsList.map(serializeSegments);
  const perPathFillRules = scanned.extractedPathFillRules.slice();
  let evenOddConverted = false;

  if (shouldConvertEvenOdd && scanned.fillRule === 'evenodd') {
    for (let idx = 0; idx < normalizedPathData.length; idx += 1) {
      const pathRule = perPathFillRules[idx] ?? scanned.fillRule;
      if (pathRule !== 'evenodd') continue;
      const converted = convertEvenOddPathsToNonZero([normalizedPathData[idx]]);
      if (converted.normalizedPathData.length > 0) {
        normalizedPathData[idx] = converted.normalizedPathData.join(' ');
        perPathFillRules[idx] = 'nonzero';
        evenOddConverted = true;
      }
    }
  }

  let strokeWindingAdjusted = false;
  for (let idx = 0; idx < normalizedPathData.length; idx += 1) {
    if (scanned.extractedPathFromStroke[idx]) {
      normalizedPathData[idx] = autoFixGlyphWinding([normalizedPathData[idx]]).fixedPathData[0] ?? normalizedPathData[idx];
      strokeWindingAdjusted = true;
    }
  }

  const resolvedFillRule: 'nonzero' | 'evenodd' = evenOddConverted
    ? 'nonzero'
    : shouldConvertEvenOdd && scanned.fillRule === 'evenodd'
      ? 'nonzero'
      : scanned.fillRule;

  if (resolvedFillRule === 'nonzero' && normalizedPathData.length > 0) {
    const windingReport = analyzeGlyphWinding(normalizedPathData);
    const overlappingOuterConflicts = windingReport.contours.filter(
      (c) => c.role === 'outer' && c.overlapsOtherContour && c.hasWindingConflict,
    );
    if (overlappingOuterConflicts.length > 0) {
      let aligned = normalizedPathData.slice();
      for (const conflict of overlappingOuterConflicts) {
        aligned = reverseSingleContour(aligned, conflict.pathIndex, conflict.subpathIndex);
      }
      for (let idx = 0; idx < normalizedPathData.length; idx += 1) {
        normalizedPathData[idx] = aligned[idx] ?? normalizedPathData[idx];
      }
      strokeWindingAdjusted = true;
    }
  }

  const boundsInFontUnits =
    evenOddConverted || strokeWindingAdjusted
      ? (computeSegmentsBounds(
          normalizedPathData.map((d) => parseSvgPathToSegments(d).segments),
        ) ?? computeSegmentsBounds(normalizedSegmentsList))
      : computeSegmentsBounds(normalizedSegmentsList);

  const suggestedAdvanceWidth = isMark
    ? 0
    : boundsInFontUnits
      ? calculateAdvanceWidth(
          fontMetrics.defaultSideBearing,
          boundsInFontUnits.width,
          fontMetrics.defaultSideBearing,
        )
      : fontMetrics.defaultAdvanceWidth;

  const sanitizedSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBox.width} ${viewBox.height}">${normalizedPathData
    .map((d, idx) => `<path d="${d}" fill-rule="${perPathFillRules[idx] ?? resolvedFillRule}" />`)
    .join('')}</svg>`;

  return {
    ok: true,
    errors: [],
    warnings: Array.from(warnings),
    pathCount: normalizedPathData.length,
    openContourCount: scanned.openContourCount,
    fillRule: resolvedFillRule,
    sourceFillRule: scanned.fillRule,
    evenOddConverted,
    hasStrokes: scanned.hasStrokes,
    strokesExpanded: scanned.expandedStrokeCount > 0,
    viewBox,
    normalizedPathData,
    boundsInFontUnits,
    suggestedAdvanceWidth,
    sanitizedSvg,
  };
}

/**
 * Builds the persisted GlyphAsset & updated slot patch after the designer accepts an import.
 */
export function buildGlyphImportPatch(
  analysis: SvgImportAnalysis,
  originalFilename: string,
  targetGlyph: GlyphDefinition,
  fontMetrics: FontMetrics,
  preserveExistingMetrics: boolean,
): Partial<GlyphDefinition> {
  if (!analysis.ok || !analysis.boundsInFontUnits) {
    throw new Error('Cannot apply a failed SVG import analysis to a glyph slot.');
  }

  const now = new Date().toISOString();
  const asset: GlyphAsset = {
    id: `asset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    originalFilename,
    importedAt: now,
    rawSvg: analysis.sanitizedSvg,
    normalizedPathData: analysis.normalizedPathData,
    fillRule: analysis.fillRule,
    viewBox: analysis.viewBox,
    boundsInFontUnits: analysis.boundsInFontUnits,
    warnings: analysis.warnings,
  };

  const validationIssues: ValidationIssue[] = analysis.warnings.map((msg, i) => ({
    id: `svg_warn_${targetGlyph.id}_${i}`,
    severity: 'warning',
    category: 'outline',
    code: 'SVG_IMPORT_WARNING',
    message: msg,
    remediation: 'Inspect the imported outline in the Glyph Workspace or re-export clean outlines from Adobe Illustrator.',
    glyphId: targetGlyph.id,
    productionName: targetGlyph.productionName,
  }));

  const isReplacement = targetGlyph.asset !== null;
  const shouldKeepMetrics = isReplacement && preserveExistingMetrics;

  const nextMetrics = shouldKeepMetrics
    ? targetGlyph.metrics
    : {
        ...targetGlyph.metrics,
        advanceWidth: analysis.suggestedAdvanceWidth ?? targetGlyph.metrics.advanceWidth,
        leftSideBearing:
          targetGlyph.form === 'mark' ? 0 : fontMetrics.defaultSideBearing,
        rightSideBearing:
          targetGlyph.form === 'mark' ? 0 : fontMetrics.defaultSideBearing,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
      };

  return {
    asset,
    metrics: nextMetrics,
    status: analysis.warnings.length > 0 ? 'needs_review' : 'imported',
    validationIssues,
    updatedAt: now,
  };
}
