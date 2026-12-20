import { fontYToSvgY } from './fontUnits';
import type { BoundingBox, FontMetrics } from './types';

export interface MetricGlyphViewBox {
  minX: number;
  width: number;
  height: number;
  topFontY: number;
  bottomFontY: number;
  baselineSvgY: number;
  viewBox: string;
}

export interface TightYUpViewBox {
  minX: number;
  minY: number;
  width: number;
  height: number;
  svgMinY: number;
  viewBox: string;
}

export interface ShapedLineViewBox {
  minX: number;
  width: number;
  height: number;
  topFontY: number;
  bottomFontY: number;
  baselineSvgY: number;
  viewBox: string;
  pixelWidth: number;
  pixelHeight: number;
}

/**
 * Computes the canonical metric-aligned SVG viewBox (Y-down with `topFontY` flip)
 * for single-glyph thumbnails (`GlyphOutlineThumb`, `BatchImportTable`, `FontImportSummaryStep`).
 */
export function computeMetricGlyphViewBox(
  bounds: BoundingBox,
  fontMetrics: FontMetrics,
  advanceWidth: number,
  options: {
    topPadRatio?: number;
    bottomPadRatio?: number;
    minPadXRatio?: number;
    contentPadXRatio?: number;
    minContentWidthRatio?: number;
  } = {},
): MetricGlyphViewBox {
  const m = fontMetrics;
  const topPadRatio = options.topPadRatio ?? 0.14;
  const bottomPadRatio = options.bottomPadRatio ?? 0.12;
  const minPadXRatio = options.minPadXRatio ?? 0.18;
  const contentPadXRatio = options.contentPadXRatio ?? 0.18;
  const minContentWidthRatio = options.minContentWidthRatio ?? 0.45;

  const topFontY =
    Math.max(m.ascender, m.topMarkZoneTop, bounds.maxY) + m.unitsPerEm * topPadRatio;
  const bottomFontY =
    Math.min(m.descender, m.bottomMarkZoneBottom, bounds.minY) - m.unitsPerEm * bottomPadRatio;
  const height = Math.max(100, topFontY - bottomFontY);

  const contentMinX = Math.min(0, bounds.minX);
  const contentMaxX = Math.max(advanceWidth, bounds.maxX, m.unitsPerEm * minContentWidthRatio);
  const padX = Math.max(
    m.unitsPerEm * minPadXRatio,
    (contentMaxX - contentMinX) * contentPadXRatio,
  );
  const minX = contentMinX - padX;
  const width = Math.max(100, contentMaxX - contentMinX + padX * 2);
  const baselineSvgY = fontYToSvgY(m.baseline, topFontY);

  return {
    minX,
    width,
    height,
    topFontY,
    bottomFontY,
    baselineSvgY,
    viewBox: `${minX} 0 ${width} ${height}`,
  };
}

/**
 * Computes a tight Y-flipped SVG viewBox (`<g transform="scale(1,-1)">`) around a bounding box,
 * used by template cards and compact dashboard glyph badges.
 */
export function computeTightYUpViewBox(
  bounds: BoundingBox | null,
  options: {
    padRatio?: number;
    minPad?: number;
    minWidth?: number;
    minHeight?: number;
    uniformPad?: boolean;
    fallbackViewBox?: string;
  } = {},
): TightYUpViewBox {
  const minWidth = options.minWidth ?? 160;
  const minHeight = options.minHeight ?? 160;

  if (!bounds) {
    return {
      minX: 0,
      minY: -200,
      width: 800,
      height: 1000,
      svgMinY: -800,
      viewBox: options.fallbackViewBox ?? '0 -800 800 1000',
    };
  }

  const padRatio = options.padRatio ?? 0.16;
  const minPad = options.minPad ?? 70;
  const rawW = Math.max(40, bounds.width || 100);
  const rawH = Math.max(40, bounds.height || 100);

  let padX: number;
  let padY: number;
  if (options.uniformPad) {
    const pad = Math.max(minPad, Math.round(Math.max(rawW, rawH) * padRatio));
    padX = pad;
    padY = pad;
  } else {
    padX = Math.max(minPad, Math.round(rawW * padRatio));
    padY = Math.max(minPad, Math.round(rawH * padRatio));
  }

  const minX = bounds.minX - padX;
  const minY = bounds.minY - padY;
  const width = Math.max(minWidth, rawW + padX * 2);
  const height = Math.max(minHeight, rawH + padY * 2);
  const svgMinY = -(minY + height);

  return {
    minX,
    minY,
    width,
    height,
    svgMinY,
    viewBox: `${minX} ${svgMinY} ${width} ${height}`,
  };
}

/**
 * Computes a Y-up baseline-anchored SVG viewBox for shaping QA proof cards
 * (`KashidaSeamMatrixPanel`, `MarkStackingMatrixPanel`, `ArabicShapingQaTab`).
 */
export function computeProofBoxYUpViewBox(
  bounds: BoundingBox | null,
  options: {
    baseline: number;
    totalAdvance?: number;
    unitsPerEm?: number;
    padX?: number;
    padY?: number;
    minBelowBaseline?: number;
    minAboveBaseline?: number;
    minWidth?: number;
    minHeight?: number;
    includeOriginZero?: boolean;
  },
): TightYUpViewBox {
  const {
    baseline,
    totalAdvance = 0,
    unitsPerEm = 1000,
    padX = 90,
    padY = 70,
    minBelowBaseline = 240,
    minAboveBaseline = 760,
    minWidth = 240,
    minHeight = 400,
    includeOriginZero = true,
  } = options;

  let minX: number;
  let maxX: number;
  let minY: number;
  let maxY: number;

  if (bounds) {
    minX = (includeOriginZero ? Math.min(0, bounds.minX) : bounds.minX) - padX;
    maxX = Math.max(totalAdvance, bounds.maxX) + padX;
    minY = Math.min(baseline - minBelowBaseline, bounds.minY - padY);
    maxY = Math.max(baseline + minAboveBaseline, bounds.maxY + padY);
  } else {
    minX = -padX;
    maxX = Math.max(unitsPerEm, totalAdvance) + padX;
    minY = baseline - minBelowBaseline;
    maxY = baseline + minAboveBaseline;
  }

  const width = Math.max(minWidth, maxX - minX);
  const height = Math.max(minHeight, maxY - minY);
  const svgMinY = -(minY + height);

  return {
    minX,
    minY,
    width,
    height,
    svgMinY,
    viewBox: `${minX} ${svgMinY} ${width} ${height}`,
  };
}

/**
 * Computes the canonical SVG viewBox and pixel dimensions for a shaped Arabic text line
 * rendered at a given CSS font size (`PreviewSpecimenPanel`, `SmallSizeProofPanel`).
 */
export function computeShapedLineViewBox(
  totalAdvanceWidth: number,
  fontMetrics: FontMetrics,
  fontSizePx: number,
  options: {
    padX?: number;
    verticalPadRatio?: number;
    minViewWidth?: number;
    minViewHeight?: number;
    minPixelWidth?: number;
    minPixelHeight?: number;
  } = {},
): ShapedLineViewBox {
  const m = fontMetrics;
  const padX = options.padX ?? 60;
  const verticalPadRatio = options.verticalPadRatio ?? 0.08;
  const minViewWidth = options.minViewWidth ?? 200;
  const minViewHeight = options.minViewHeight ?? 320;
  const minPixelWidth = options.minPixelWidth ?? 80;
  const minPixelHeight = options.minPixelHeight ?? 18;

  const topFontY =
    Math.max(m.ascender, m.topMarkZoneTop) + Math.round(m.unitsPerEm * verticalPadRatio);
  const bottomFontY =
    Math.min(m.descender, m.bottomMarkZoneBottom) - Math.round(m.unitsPerEm * verticalPadRatio);
  const height = Math.max(minViewHeight, topFontY - bottomFontY);
  const width = Math.max(minViewWidth, totalAdvanceWidth + padX * 2);
  const minX = -padX;
  const baselineSvgY = fontYToSvgY(m.baseline, topFontY);

  const scale = fontSizePx / Math.max(100, m.unitsPerEm);
  const pixelHeight = Math.max(minPixelHeight, Math.round(height * scale));
  const pixelWidth = Math.max(minPixelWidth, Math.round(width * scale));

  return {
    minX,
    width,
    height,
    topFontY,
    bottomFontY,
    baselineSvgY,
    viewBox: `${minX} 0 ${width} ${height}`,
    pixelWidth,
    pixelHeight,
  };
}
