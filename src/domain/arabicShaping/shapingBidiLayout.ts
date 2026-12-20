import type { BidiDirection } from '../bidiRuns';
import { buildKerningLookup } from '../kerningEngine';
import type { FontProject } from '../types';
import type { ArabicShapingPreviewResult, ShapedPreviewToken } from './shapingRulePasses';

export function layoutTokensWithKerningAndBidi(
  tokensWithoutX: Array<
    Omit<ShapedPreviewToken, 'originX'> & { runIndex: number; runDirection: BidiDirection }
  >,
  project: FontProject,
): { tokens: ShapedPreviewToken[]; totalAdvanceWidth: number } {
  // Apply project kerning pairs across consecutive non-whitespace tokens within the same BiDi run
  const resolveKern = buildKerningLookup(project.kerningPairs ?? [], project.kerningClasses ?? []);
  const withKern = tokensWithoutX.map((tok, idx) => {
    const next = idx + 1 < tokensWithoutX.length ? tokensWithoutX[idx + 1] : undefined;
    if (
      tok.glyph &&
      next?.glyph &&
      tok.runIndex === next.runIndex &&
      tok.kind !== 'whitespace' &&
      next.kind !== 'whitespace'
    ) {
      return {
        ...tok,
        kernToNext: resolveKern(tok.glyph.productionName, next.glyph.productionName),
      };
    }
    return tok;
  });

  // Compute BiDi-aware horizontal positions in a normalized LTR-positive [0, totalAdvanceWidth] space:
  // RTL paragraph places runs right-to-left; inside each RTL run glyphs advance leftward,
  // while inside each embedded LTR run (Latin / 0-9 / ٠-٩) glyphs advance left-to-right.
  let cursorRight = 0;
  let minEdge = 0;
  let maxEdge = 0;
  const rawOriginByIdx = new Array<number>(withKern.length).fill(0);

  let idx = 0;
  while (idx < withKern.length) {
    const runIdx = withKern[idx].runIndex;
    const runDir = withKern[idx].runDirection;
    let runEnd = idx + 1;
    while (runEnd < withKern.length && withKern[runEnd].runIndex === runIdx) {
      runEnd += 1;
    }

    if (runDir === 'rtl') {
      for (let k = idx; k < runEnd; k += 1) {
        const tok = withKern[k];
        const originX = cursorRight - tok.advanceWidth;
        rawOriginByIdx[k] = originX;
        minEdge = Math.min(minEdge, originX);
        maxEdge = Math.max(maxEdge, originX + tok.advanceWidth);
        cursorRight = originX - tok.kernToNext;
      }
    } else {
      let runWidth = 0;
      for (let k = idx; k < runEnd; k += 1) {
        runWidth += withKern[k].advanceWidth + withKern[k].kernToNext;
      }
      let ltrCursor = cursorRight - runWidth;
      for (let k = idx; k < runEnd; k += 1) {
        const tok = withKern[k];
        const originX = ltrCursor;
        rawOriginByIdx[k] = originX;
        minEdge = Math.min(minEdge, originX);
        maxEdge = Math.max(maxEdge, originX + tok.advanceWidth);
        ltrCursor += tok.advanceWidth + tok.kernToNext;
      }
      cursorRight -= runWidth;
    }

    idx = runEnd;
  }

  const shiftX = -minEdge;
  const totalAdvanceWidth = Math.max(0, maxEdge - minEdge);
  const tokens: ShapedPreviewToken[] = withKern.map(({ runIndex: _ri, runDirection: _rd, ...tok }, k) => ({
    ...tok,
    originX: rawOriginByIdx[k] + shiftX,
  }));

  return { tokens, totalAdvanceWidth };
}

export function summarizePreviewStats(
  tokens: readonly ShapedPreviewToken[],
): ArabicShapingPreviewResult['stats'] {
  let totalRenderable = 0;
  let artworkReady = 0;
  let artworkImportedOrReady = 0;
  let missingArtwork = 0;
  let uncovered = 0;
  let ligaturesFormed = 0;
  let marksAttached = 0;
  let marksAnchored = 0;

  for (const tok of tokens) {
    if (tok.kind === 'whitespace') continue;
    totalRenderable += 1;
    if (tok.kind === 'uncovered') {
      uncovered += 1;
    } else {
      if (tok.isReady) artworkReady += 1;
      if (tok.hasArtwork) artworkImportedOrReady += 1;
      else if (tok.glyph?.productionName !== 'space') missingArtwork += 1;
      if (tok.kind === 'ligature') ligaturesFormed += 1;
    }

    for (const m of tok.attachedMarks) {
      marksAttached += 1;
      if (m.anchored) marksAnchored += 1;
    }
  }

  return {
    totalRenderable,
    artworkReady,
    artworkImportedOrReady,
    missingArtwork,
    uncovered,
    ligaturesFormed,
    marksAttached,
    marksAnchored,
  };
}
