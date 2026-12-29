import {
  computeCompositeBounds,
  glyphHasResolvedArtwork,
  resolveCompositeFontUnitPathsNonZero,
} from './componentResolver';
import {
  classifyInkGap,
  computeMinimumInkGap,
  type InkGapClassification,
} from './opticalInkCaliper';
import type { FontMetrics, GlyphDefinition } from './types';

export interface KerningPairTarget {
  rightName: string;
  leftName: string;
  contextWord?: string;
}

export interface KerningStageViewport {
  stageWidth: number;
  stageHeight: number;
  leftRulerW: number;
  topRulerH: number;
  plotW: number;
  plotH: number;
  scale: number;
  /** CSS pixel X of the kerning seam origin (`rightOriginX` -> `0u` on the top horizontal ruler). */
  seamOriginPxX: number;
  /** CSS pixel Y of the font baseline (`y = 0u` on the left vertical ruler). */
  baselinePxY: number;
  /** Visible horizontal font-unit range relative to the seam (`0u` at `rightOriginX`). */
  rulerXMin: number;
  rulerXMax: number;
  /** Visible vertical font-unit range (Y-up, `0u` at baseline). */
  rulerYMin: number;
  rulerYMax: number;
  /** Stage font-unit X of right glyph origin (always 0 in seam-centered coordinates). */
  rightOriginX: number;
  /** Stage font-unit X of left glyph origin (`-effectiveKern - leftAw` in seam-centered coordinates). */
  leftOriginX: number;
}

export interface KerningCaliperMeasurement {
  /** Minimum horizontal ink-to-ink distance in font units (`< 0` = collision). */
  minGapUnits: number;
  /** Vertical height (font Y) where closest approach occurs. */
  contactY: number;
  /** Stage seam-relative X of the right glyph's left ink edge at `contactY`. */
  rightInkX: number;
  /** Stage seam-relative X of the left glyph's right ink edge at `contactY`. */
  leftInkX: number;
  classification: InkGapClassification;
  /** False when both glyphs have real vector outlines measured by `computeMinimumInkGap`. */
  isEstimated: boolean;
  usedFallbackBounds: boolean;
}

export interface KerningSidebearingSpan {
  originX: number;
  advanceWidth: number;
  lsb: number;
  rsb: number;
  inkMinX: number;
  inkMaxX: number;
  hasRealInk: boolean;
}

export type KerningShortcutAction =
  | { type: 'adjust'; delta: number }
  | { type: 'reset_zero' }
  | { type: 'step_pair'; direction: 1 | -1 };

/**
 * Computes an isotropic 1:1 CSS-pixel viewport for the Kerning Stage where:
 * - `0u` on the horizontal ruler is strictly locked to the seam (`rightOriginX = 0`).
 * - `0u` on the vertical ruler is locked to the font baseline (`y = 0`).
 * - Both glyphs and their kerning shift fit comfortably without stretching.
 */
export function computeKerningStageViewport(params: {
  stageWidth: number;
  stageHeight: number;
  leftRulerW: number;
  topRulerH: number;
  metrics: FontMetrics;
  rightAw: number;
  leftAw: number;
  effectiveKern: number;
}): KerningStageViewport {
  const {
    stageWidth,
    stageHeight,
    leftRulerW,
    topRulerH,
    metrics,
    rightAw,
    leftAw,
    effectiveKern,
  } = params;

  const plotW = Math.max(220, stageWidth - leftRulerW);
  const plotH = Math.max(150, stageHeight - topRulerH);

  const topFontY = metrics.ascender + metrics.unitsPerEm * 0.14;
  const bottomFontY = metrics.descender - metrics.unitsPerEm * 0.14;
  const verticalSpan = Math.max(metrics.unitsPerEm * 1.1, topFontY - bottomFontY);

  // Seam-centered coordinates: right glyph sits at [0 .. rightAw],
  // left glyph sits at [-effectiveKern - leftAw .. -effectiveKern]
  const rightOriginX = 0;
  const leftOriginX = -effectiveKern - leftAw;

  const contentMinX = Math.min(leftOriginX, rightOriginX);
  const contentMaxX = Math.max(leftOriginX + leftAw, rightOriginX + rightAw);
  const padX = Math.max(220, Math.round(metrics.unitsPerEm * 0.28));
  const horizontalSpan = Math.max(metrics.unitsPerEm * 1.5, contentMaxX - contentMinX + padX * 2);

  const scaleY = plotH / verticalSpan;
  const scaleX = plotW / horizontalSpan;
  const scale = Math.max(0.05, Math.min(scaleY, scaleX));

  const contentCenterX = (contentMinX + contentMaxX) / 2;
  const contentCenterY = (topFontY + bottomFontY) / 2;

  const seamOriginPxX = leftRulerW + plotW / 2 - contentCenterX * scale;
  const baselinePxY = topRulerH + plotH / 2 + contentCenterY * scale;

  const rulerXMin = (leftRulerW - seamOriginPxX) / scale;
  const rulerXMax = (leftRulerW + plotW - seamOriginPxX) / scale;
  const rulerYMax = (baselinePxY - topRulerH) / scale;
  const rulerYMin = (baselinePxY - (topRulerH + plotH)) / scale;

  return {
    stageWidth,
    stageHeight,
    leftRulerW,
    topRulerH,
    plotW,
    plotH,
    scale,
    seamOriginPxX,
    baselinePxY,
    rulerXMin,
    rulerXMax,
    rulerYMin,
    rulerYMax,
    rightOriginX,
    leftOriginX,
  };
}

/**
 * Computes exact horizontal LSB/RSB spans in seam-centered stage coordinates for a glyph.
 */
export function computeGlyphStageSidebearings(
  glyph: GlyphDefinition | null,
  originX: number,
  fallbackAw: number,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
): KerningSidebearingSpan {
  const aw = glyph?.metrics.advanceWidth ?? fallbackAw;
  const bounds = glyph ? computeCompositeBounds(glyph, glyphsById) : null;

  if (bounds) {
    const inkMinX = originX + Math.round(bounds.minX);
    const inkMaxX = originX + Math.round(bounds.maxX);
    return {
      originX,
      advanceWidth: aw,
      lsb: Math.round(bounds.minX),
      rsb: Math.round(aw - bounds.maxX),
      inkMinX,
      inkMaxX,
      hasRealInk: true,
    };
  }

  const lsb = Math.round(glyph?.metrics.leftSideBearing ?? 50);
  const rsb = Math.round(glyph?.metrics.rightSideBearing ?? 50);
  const inkMinX = originX + lsb;
  const inkMaxX = Math.max(inkMinX, originX + aw - rsb);
  return {
    originX,
    advanceWidth: aw,
    lsb,
    rsb,
    inkMinX,
    inkMaxX,
    hasRealInk: false,
  };
}

/**
 * Computes the Live Optical Ink Caliper measurement between the Right glyph (1st RTL)
 * and Left glyph (2nd RTL) in seam-centered coordinates (`rightOriginX = 0`).
 *
 * Uses exact `computeMinimumInkGap` scanline envelopes whenever both glyphs have vector outlines,
 * and falls back cleanly to sidebearing box distance when either glyph is still undrawn.
 */
export function computeKerningStageCaliper(params: {
  rightGlyph: GlyphDefinition | null;
  leftGlyph: GlyphDefinition | null;
  rightAw: number;
  leftAw: number;
  effectiveKern: number;
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  metrics: FontMetrics;
}): KerningCaliperMeasurement | null {
  const { rightGlyph, leftGlyph, rightAw, leftAw, effectiveKern, glyphsById, metrics } = params;
  if (!rightGlyph && !leftGlyph) return null;

  const rightOriginX = 0;
  const unkernedLeftOriginX = -leftAw;

  const rightHasArt = Boolean(rightGlyph && glyphHasResolvedArtwork(rightGlyph, glyphsById));
  const leftHasArt = Boolean(leftGlyph && glyphHasResolvedArtwork(leftGlyph, glyphsById));

  if (rightGlyph && leftGlyph && rightHasArt && leftHasArt) {
    const rightPaths = resolveCompositeFontUnitPathsNonZero(rightGlyph, glyphsById);
    const leftPaths = resolveCompositeFontUnitPathsNonZero(leftGlyph, glyphsById);
    const exact = computeMinimumInkGap(
      rightPaths,
      rightOriginX,
      leftPaths,
      unkernedLeftOriginX,
      effectiveKern,
    );
    if (exact) {
      return {
        minGapUnits: Math.round(exact.minGapUnits),
        contactY: Math.round(exact.contactY),
        rightInkX: exact.rightInkX,
        leftInkX: exact.leftInkX,
        classification: exact.classification,
        isEstimated: false,
        usedFallbackBounds: exact.usedFallbackBounds,
      };
    }
  }

  // Fallback for undrawn starter glyphs: measure between estimated sidebearing ink boundaries
  const leftOriginX = -effectiveKern - leftAw;
  const rightSpan = computeGlyphStageSidebearings(rightGlyph, rightOriginX, rightAw, glyphsById);
  const leftSpan = computeGlyphStageSidebearings(leftGlyph, leftOriginX, leftAw, glyphsById);
  const gap = Math.round(rightSpan.inkMinX - leftSpan.inkMaxX);
  const midY = Math.round(metrics.arabicBodyHeight * 0.52);

  return {
    minGapUnits: gap,
    contactY: midY,
    rightInkX: rightSpan.inkMinX,
    leftInkX: leftSpan.inkMaxX,
    classification: classifyInkGap(gap),
    isEstimated: true,
    usedFallbackBounds: true,
  };
}

/**
 * Resolves a keyboard event on the Kerning Stage into a precision kerning action:
 * - `ArrowRight` or `Alt + ArrowRight`: tighten by `-1u` (`Shift`: `-10u`)
 * - `ArrowLeft` or `Alt + ArrowLeft`: widen by `+1u` (`Shift`: `+10u`)
 * - `Alt + ArrowDown` / `Alt + ArrowUp`: step to next / previous pair
 * - `0` (Digit0 / Numpad0): reset kerning to `0u`
 * - `Tab`: next pair (`Shift + Tab`: previous pair)
 */
export function resolveKerningStageShortcut(e: {
  key: string;
  code?: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}): KerningShortcutAction | null {
  if (e.ctrlKey || e.metaKey) return null;

  if (e.key === 'ArrowRight') {
    return { type: 'adjust', delta: e.shiftKey ? -10 : -1 };
  }
  if (e.key === 'ArrowLeft') {
    return { type: 'adjust', delta: e.shiftKey ? 10 : 1 };
  }
  if (e.altKey) {
    if (e.key === 'ArrowDown') {
      return { type: 'step_pair', direction: 1 };
    }
    if (e.key === 'ArrowUp') {
      return { type: 'step_pair', direction: -1 };
    }
    return null;
  }
  if (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0') {
    if (e.shiftKey) return null;
    return { type: 'reset_zero' };
  }
  if (e.key === 'Tab') {
    return { type: 'step_pair', direction: e.shiftKey ? -1 : 1 };
  }
  return null;
}

/**
 * Steps cleanly to the next or previous kerning pair in an ordered list (saved pairs or templates),
 * wrapping around at both ends.
 */
export function selectAdjacentKerningPair(
  list: readonly KerningPairTarget[],
  currentRight: string,
  currentLeft: string,
  direction: 1 | -1 = 1,
): KerningPairTarget | null {
  if (list.length === 0) return null;
  const idx = list.findIndex(
    (item) => item.rightName === currentRight && item.leftName === currentLeft,
  );
  if (idx < 0) {
    return direction === 1 ? list[0] : list[list.length - 1];
  }
  const nextIdx = (idx + direction + list.length) % list.length;
  return list[nextIdx];
}
