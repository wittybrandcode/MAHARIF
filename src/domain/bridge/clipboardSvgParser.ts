import { inspectAndNormalizeSvg } from '../svg/svgMetricFitter';
import { serializeSegments } from '../svg/svgShapes';
import { parseSvgXml, scanAndExtractSvgPaths } from '../svg/svgXmlScanner';
import type { BoundingBox, FontMetrics, GlyphDefinition } from '../types';
import { canonicalizeImportedSvgPaths } from '../vector/canonicalOutlinePipeline';
import {
  artboardSvgPathToFontPath,
  computeBridgeArtboardSpec,
  computeFontPathsBounds,
} from './bridgeMath';

export type ClipboardPastePlacementMode = 'auto' | 'exact_1to1' | 'fit_baseline';

export interface ClipboardSvgPasteResult {
  ok: boolean;
  usedMode: 'exact_1to1' | 'fit_baseline';
  normalizedPathData: string[];
  fillRule: 'nonzero' | 'evenodd';
  boundsInFontUnits: BoundingBox | null;
  suggestedAdvanceWidth: number | null;
  warnings: string[];
  error?: string;
}

/**
 * Extracts raw `<svg ...>...</svg>` markup from clipboard plain/SVG text
 * copied directly from Adobe Illustrator (`Include SVG Code`), Figma, or Inkscape.
 */
export function extractSvgFromClipboardText(rawText: string): string | null {
  if (!rawText || typeof rawText !== 'string') return null;
  const trimmed = rawText.trim();
  const startIdx = trimmed.search(/<svg[\s>]/i);
  if (startIdx === -1) return null;
  const endIdx = trimmed.toLowerCase().lastIndexOf('</svg>');
  if (endIdx === -1 || endIdx < startIdx) return null;
  return trimmed.slice(startIdx, endIdx + 6);
}

/**
 * Parses an SVG snippet pasted from Adobe Illustrator / Figma into Y-up MAHARIF font units.
 *
 * - `auto`: Uses `exact_1to1` if the clipboard SVG `viewBox.height` matches the project's
 *   MAHARIF Artboard height (`±4pt`), otherwise falls back to `fit_baseline`.
 * - `exact_1to1`: Restores 1pt = 1 font unit directly against the project baseline.
 * - `fit_baseline`: Fits the pasted outline proportionally onto the Arabic baseline & body height.
 */
export function parseClipboardSvgForGlyph(
  rawClipboardText: string,
  targetGlyph: GlyphDefinition,
  fontMetrics: FontMetrics,
  mode: ClipboardPastePlacementMode = 'auto',
): ClipboardSvgPasteResult {
  const svgSnippet = extractSvgFromClipboardText(rawClipboardText);
  if (!svgSnippet) {
    return {
      ok: false,
      usedMode: 'fit_baseline',
      normalizedPathData: [],
      fillRule: 'nonzero',
      boundsInFontUnits: null,
      suggestedAdvanceWidth: null,
      warnings: [],
      error: 'Clipboard does not contain valid SVG vector artwork.',
    };
  }

  const { root, error } = parseSvgXml(svgSnippet);
  if (!root || error) {
    return {
      ok: false,
      usedMode: 'fit_baseline',
      normalizedPathData: [],
      fillRule: 'nonzero',
      boundsInFontUnits: null,
      suggestedAdvanceWidth: null,
      warnings: [],
      error: error ?? 'Malformed SVG in clipboard.',
    };
  }

  const parseSvgLen = (val: string | undefined): number => {
    if (!val) return 0;
    const trimmed = val.trim();
    if (trimmed.endsWith('%')) return 0;
    const m = /^([+-]?(?:\d+\.?\d*|\.\d+))/.exec(trimmed);
    const n = m ? Number(m[1]) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  const spec = computeBridgeArtboardSpec(fontMetrics);
  let vbX = 0;
  let vbY = 0;
  let vbW = 0;
  let vbH = 0;
  if (root.attrs.viewbox) {
    const parts = root.attrs.viewbox
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    if (parts.length === 4) {
      [vbX, vbY, vbW, vbH] = parts;
    }
  }
  if (vbW <= 0) vbW = parseSvgLen(root.attrs.width);
  if (vbH <= 0) vbH = parseSvgLen(root.attrs.height);

  const matchesArtboardHeight = vbH > 0 && Math.abs(vbH - spec.height) <= 4;
  const resolveExact = mode === 'exact_1to1' || (mode === 'auto' && matchesArtboardHeight);

  if (resolveExact) {
    const scanned = scanAndExtractSvgPaths(root, { expandStrokes: true });
    const fontPaths: string[] = [];
    const pathFillRules: Array<'nonzero' | 'evenodd'> = [];
    const pathFromStroke: boolean[] = [];

    for (let i = 0; i < scanned.extractedPaths.length; i += 1) {
      const serialized = serializeSegments(scanned.extractedPaths[i]);
      if (!serialized) continue;
      const mapped = artboardSvgPathToFontPath(serialized, spec.baselineFromTop, vbX, vbY);
      if (!mapped) continue;
      fontPaths.push(mapped);
      pathFillRules.push(scanned.extractedPathFillRules[i] ?? scanned.fillRule);
      pathFromStroke.push(Boolean(scanned.extractedPathFromStroke[i]));
    }

    if (fontPaths.length > 0) {
      const canonical = canonicalizeImportedSvgPaths(fontPaths, {
        fillRule: scanned.fillRule,
        perPathFillRules: pathFillRules,
        perPathFromStroke: pathFromStroke,
        convertEvenOddToNonZero: true,
      });

      const bounds = computeFontPathsBounds(canonical.paths);
      return {
        ok: true,
        usedMode: 'exact_1to1',
        normalizedPathData: canonical.paths,
        fillRule: canonical.fillRule,
        boundsInFontUnits: bounds,
        suggestedAdvanceWidth: vbW > 0 ? Math.round(vbW) : null,
        warnings: scanned.warnings,
      };
    }
  }

  const fitted = inspectAndNormalizeSvg(svgSnippet, targetGlyph, fontMetrics, {
    autoFitToMetrics: true,
    preserveExistingMetrics: true,
    convertEvenOddToNonZero: true,
    expandStrokes: true,
  });

  if (!fitted.ok || fitted.normalizedPathData.length === 0) {
    return {
      ok: false,
      usedMode: 'fit_baseline',
      normalizedPathData: [],
      fillRule: 'nonzero',
      boundsInFontUnits: null,
      suggestedAdvanceWidth: null,
      warnings: fitted.warnings,
      error: fitted.errors[0] ?? 'No vector paths found in pasted SVG.',
    };
  }

  return {
    ok: true,
    usedMode: 'fit_baseline',
    normalizedPathData: fitted.normalizedPathData,
    fillRule: fitted.fillRule,
    boundsInFontUnits: fitted.boundsInFontUnits,
    suggestedAdvanceWidth: fitted.suggestedAdvanceWidth,
    warnings: fitted.warnings,
  };
}
