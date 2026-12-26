import { shapeArabicTextForPreview } from '../arabicShapingEngine';
import { calculateRightSideBearing } from '../fontUnits';
import type { BoundingBox, FontProject, GlyphDefinition, GlyphMetrics } from '../types';
import { resolveContextualNeighbors } from './workspaceTransforms';

export interface LiveWorkspaceNeighbors {
  /** Visually on the right of the active glyph (preceding letter in RTL Arabic). */
  rightNeighbor: GlyphDefinition | null;
  /** Visually on the left of the active glyph (following letter in RTL Arabic). */
  leftNeighbor: GlyphDefinition | null;
  /** Exact font-unit X offset of rightNeighbor relative to active glyph origin (0), including kerning. */
  rightShiftX: number | null;
  /** Exact font-unit X offset of leftNeighbor relative to active glyph origin (0), including kerning. */
  leftShiftX: number | null;
  /** Whether neighbors were resolved from the active live word strip vs automatic positional fallback. */
  source: 'live_word' | 'auto_fallback';
}

/**
 * Resolves the connected Arabic neighbors (`rightNeighbor` = preceding RTL letter,
 * `leftNeighbor` = following RTL letter) directly from the active live Arabic word
 * in `WorkspaceLiveWordStrip`, including kerning-aware X offsets.
 *
 * Falls back cleanly to `resolveContextualNeighbors(project, activeGlyph)` whenever
 * the live word is empty or does not contain the currently edited glyph.
 */
export function resolveLiveWordNeighbors(
  project: FontProject,
  activeGlyph: GlyphDefinition,
  liveWordText?: string | null,
): LiveWorkspaceNeighbors {
  if (activeGlyph.category === 'diacritics' || activeGlyph.form === 'mark') {
    return {
      rightNeighbor: null,
      leftNeighbor: null,
      rightShiftX: null,
      leftShiftX: null,
      source: 'auto_fallback',
    };
  }

  const trimmed = (liveWordText ?? '').trim();
  if (trimmed.length > 0) {
    // Ensure the live active glyph overrides its stored copy so AW/metrics stay live during drags
    const existing = project.glyphs.find((g) => g.id === activeGlyph.id);
    const effectiveProject =
      existing && existing !== activeGlyph
        ? {
            ...project,
            glyphs: project.glyphs.map((g) => (g.id === activeGlyph.id ? activeGlyph : g)),
          }
        : project;

    const shaped = shapeArabicTextForPreview(trimmed, effectiveProject);

    // Sort visual tokens left-to-right by originX so right neighbor is next index (higher originX)
    // and left neighbor is previous index (lower originX), staying immune to whitespace gaps.
    const visualTokens = shaped.tokens
      .filter((tok) => tok.kind !== 'whitespace' && tok.glyph && tok.glyph.productionName !== 'space')
      .sort((a, b) => a.originX - b.originX);

    const activeIdx = visualTokens.findIndex((tok) => tok.glyph?.id === activeGlyph.id);
    if (activeIdx !== -1) {
      const activeTok = visualTokens[activeIdx];
      const leftTok = activeIdx > 0 ? visualTokens[activeIdx - 1] : null;
      const rightTok = activeIdx + 1 < visualTokens.length ? visualTokens[activeIdx + 1] : null;

      // Only accept adjacent tokens that belong to the same word (no whitespace gap separating them)
      const activeSpanLeft = activeTok.originX;
      const activeSpanRight = activeTok.originX + activeTok.advanceWidth;
      const maxGap = Math.max(180, project.metrics.unitsPerEm * 0.28);

      const rightValid =
        rightTok?.glyph &&
        rightTok.glyph.id !== activeGlyph.id &&
        Math.abs(rightTok.originX - activeSpanRight) <= maxGap;
      const leftValid =
        leftTok?.glyph &&
        leftTok.glyph.id !== activeGlyph.id &&
        Math.abs(activeSpanLeft - (leftTok.originX + leftTok.advanceWidth)) <= maxGap;

      if (rightValid || leftValid) {
        return {
          rightNeighbor: rightValid && rightTok?.glyph ? rightTok.glyph : null,
          leftNeighbor: leftValid && leftTok?.glyph ? leftTok.glyph : null,
          rightShiftX: rightValid && rightTok ? Math.round(rightTok.originX - activeTok.originX) : null,
          leftShiftX: leftValid && leftTok ? Math.round(leftTok.originX - activeTok.originX) : null,
          source: 'live_word',
        };
      }
    }
  }

  const fallback = resolveContextualNeighbors(project, activeGlyph);
  return {
    rightNeighbor: fallback.rightNeighbor,
    leftNeighbor: fallback.leftNeighbor,
    rightShiftX: fallback.rightNeighbor ? activeGlyph.metrics.advanceWidth : null,
    leftShiftX: fallback.leftNeighbor ? -fallback.leftNeighbor.metrics.advanceWidth : null,
    source: 'auto_fallback',
  };
}

/**
 * Adjusts Right Side Bearing interactively by updating `advanceWidth` and `rightSideBearing`
 * from a dragged right-edge font X position while keeping `leftSideBearing` and `offsetX` locked.
 */
export function computeRightSideBearingAdjustment(params: {
  targetAdvanceEdgeFontX: number;
  initialMetrics: GlyphMetrics;
  rawBounds: BoundingBox | null;
}): GlyphMetrics {
  const { targetAdvanceEdgeFontX, initialMetrics, rawBounds } = params;
  const nextAw = Math.max(0, Math.round(targetAdvanceEdgeFontX));

  if (!rawBounds) {
    const deltaAw = nextAw - initialMetrics.advanceWidth;
    return {
      ...initialMetrics,
      advanceWidth: nextAw,
      rightSideBearing: Math.round(initialMetrics.rightSideBearing + deltaAw),
    };
  }

  const scaledWidth = Math.abs(rawBounds.width * initialMetrics.scaleX);
  const nextRsb = calculateRightSideBearing(
    nextAw,
    initialMetrics.leftSideBearing,
    scaledWidth,
  );

  return {
    ...initialMetrics,
    advanceWidth: nextAw,
    rightSideBearing: nextRsb,
  };
}
