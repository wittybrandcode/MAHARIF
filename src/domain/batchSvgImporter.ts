import {
  inspectAndNormalizeSvg,
  type SvgImportAnalysis,
} from './svgImporter';
import type { FontMetrics, GlyphDefinition, GlyphForm } from './types';

export type MatchConfidence =
  | 'production_name'
  | 'unicode'
  | 'arabic_char'
  | 'manual'
  | 'unmatched';

export type BatchItemStatus =
  | 'new'
  | 'replace'
  | 'warning'
  | 'error'
  | 'unmatched';

export interface BatchMatchResult {
  glyph: GlyphDefinition | null;
  matchKind: MatchConfidence;
}

export interface BatchSvgItem {
  id: string;
  filename: string;
  rawSvgText: string;
  fileError: string | null;
  targetGlyphId: string | null;
  matchKind: MatchConfidence;
  analysis: SvgImportAnalysis | null;
  status: BatchItemStatus;
}

const SUFFIX_TO_FORM: Record<string, GlyphForm> = {
  isol: 'isolated',
  init: 'initial',
  medi: 'medial',
  fina: 'final',
};

function extractFilenameStem(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? filename;
  return base.replace(/\.svg$/i, '').trim();
}

function normalizeUnicodeHex(hexDigits: string): string {
  const upper = hexDigits.toUpperCase();
  const padded = upper.length < 4 ? upper.padStart(4, '0') : upper;
  return `U+${padded}`;
}

/**
 * Matches a dropped/selected SVG filename against the project's glyph inventory.
 * Supports:
 * 1. Production names directly (`beh.medi.svg`, `alef.fina.svg`, `alef.svg`, `lam_alef.isol.svg`, `lam-alef.fina.svg`)
 * 2. Unicode codes (`U+0628.svg`, `0628.svg`, `uni0628.svg`, `u0628.svg`, plus `.init`/`.medi`/`.fina`/`.isol` variants)
 * 3. Arabic characters (`ب.svg`, `لا.svg`, or positional ZWJ display strings)
 */
export function matchFilenameToGlyphSlot(
  filename: string,
  glyphs: GlyphDefinition[],
): BatchMatchResult {
  const stem = extractFilenameStem(filename);
  if (!stem) {
    return { glyph: null, matchKind: 'unmatched' };
  }

  const lower = stem.toLowerCase();

  // 1a. Exact productionName match (case-sensitive, then case-insensitive)
  const exactProd = glyphs.find((g) => g.productionName === stem);
  if (exactProd) {
    return { glyph: exactProd, matchKind: 'production_name' };
  }

  const caseInsensitiveProd = glyphs.find((g) => g.productionName.toLowerCase() === lower);
  if (caseInsensitiveProd) {
    return { glyph: caseInsensitiveProd, matchKind: 'production_name' };
  }

  // 1b. Normalized separator & `.isol` alias (`lam_alef.isol`, `lam-alef.fina`, `beh_medi`)
  const normalizedCandidates = new Set<string>();
  const underscoreNormalized = lower
    .replace(/-/g, '_')
    .replace(/_(init|medi|fina|isol)$/i, '.$1');
  normalizedCandidates.add(underscoreNormalized);

  if (underscoreNormalized.endsWith('.isol')) {
    normalizedCandidates.add(underscoreNormalized.slice(0, -5));
  }
  if (lower.endsWith('.isol')) {
    normalizedCandidates.add(lower.slice(0, -5));
  }

  for (const candidate of normalizedCandidates) {
    const matched = glyphs.find((g) => g.productionName.toLowerCase() === candidate);
    if (matched) {
      return { glyph: matched, matchKind: 'production_name' };
    }
  }

  // 2. Unicode patterns (`U+0628`, `0628`, `uni0628`, `u0628`, optionally with `.init`/`.medi`/`.fina`/`.isol`)
  const unicodeMatch = lower.match(
    /^(?:u\+|uni|u)?([0-9a-f]{4,6})(?:\.(isol|init|medi|fina))?$/i,
  );
  if (unicodeMatch) {
    const code = normalizeUnicodeHex(unicodeMatch[1]);
    const suffix = unicodeMatch[2]?.toLowerCase();

    if (suffix && suffix in SUFFIX_TO_FORM) {
      const targetForm = SUFFIX_TO_FORM[suffix];
      const byUnicodeAndForm = glyphs.find(
        (g) =>
          g.category !== 'alternates' &&
          (g.baseUnicode?.toUpperCase() === code || g.unicode?.toUpperCase() === code) &&
          g.form === targetForm,
      );
      if (byUnicodeAndForm) {
        return { glyph: byUnicodeAndForm, matchKind: 'unicode' };
      }
    } else {
      const byCmapUnicode = glyphs.find((g) => g.unicode?.toUpperCase() === code);
      if (byCmapUnicode) {
        return { glyph: byCmapUnicode, matchKind: 'unicode' };
      }
      const fallbackBase = glyphs.find(
        (g) =>
          g.category !== 'alternates' &&
          g.baseUnicode?.toUpperCase() === code &&
          (g.form === 'isolated' || g.form === 'mark' || g.form === 'symbol'),
      );
      if (fallbackBase) {
        return { glyph: fallbackBase, matchKind: 'unicode' };
      }
    }
  }

  // 3. Arabic character match (`ب.svg`, `لا.svg`, or exact positional referenceDisplay)
  const exactRefDisplay = glyphs.find(
    (g) => g.category !== 'alternates' && g.referenceDisplay === stem,
  );
  if (exactRefDisplay) {
    return { glyph: exactRefDisplay, matchKind: 'arabic_char' };
  }

  const baseMatches = glyphs.filter(
    (g) => g.category !== 'alternates' && g.baseChar === stem,
  );
  if (baseMatches.length > 0) {
    const preferred =
      baseMatches.find((g) => g.unicode !== null) ??
      baseMatches.find(
        (g) =>
          g.form === 'isolated' ||
          g.form === 'ligature' ||
          g.form === 'mark' ||
          g.form === 'symbol',
      ) ??
      baseMatches[0];
    return { glyph: preferred, matchKind: 'arabic_char' };
  }

  return { glyph: null, matchKind: 'unmatched' };
}

export function analyzeBatchSvgItem(params: {
  id: string;
  filename: string;
  rawSvgText: string;
  fileError?: string | null;
  targetGlyph: GlyphDefinition | null;
  matchKind: MatchConfidence;
  fontMetrics: FontMetrics;
  autoFitToMetrics: boolean;
  preserveExistingMetrics: boolean;
  convertEvenOddToNonZero?: boolean;
  expandStrokes?: boolean;
  simplifyRedundantNodes?: boolean;
}): BatchSvgItem {
  const {
    id,
    filename,
    rawSvgText,
    fileError = null,
    targetGlyph,
    matchKind,
    fontMetrics,
    autoFitToMetrics,
    preserveExistingMetrics,
    convertEvenOddToNonZero = true,
    expandStrokes = true,
    simplifyRedundantNodes = false,
  } = params;

  if (fileError) {
    return {
      id,
      filename,
      rawSvgText,
      fileError,
      targetGlyphId: targetGlyph?.id ?? null,
      matchKind,
      analysis: null,
      status: 'error',
    };
  }

  if (!targetGlyph) {
    return {
      id,
      filename,
      rawSvgText,
      fileError: null,
      targetGlyphId: null,
      matchKind: 'unmatched',
      analysis: null,
      status: 'unmatched',
    };
  }

  const analysis = inspectAndNormalizeSvg(rawSvgText, targetGlyph, fontMetrics, {
    autoFitToMetrics,
    preserveExistingMetrics,
    convertEvenOddToNonZero,
    expandStrokes,
    simplifyRedundantNodes,
  });

  let status: BatchItemStatus;
  if (!analysis.ok) {
    status = 'error';
  } else if (analysis.warnings.length > 0) {
    status = 'warning';
  } else if (targetGlyph.asset !== null) {
    status = 'replace';
  } else {
    status = 'new';
  }

  return {
    id,
    filename,
    rawSvgText,
    fileError: null,
    targetGlyphId: targetGlyph.id,
    matchKind,
    analysis,
    status,
  };
}

export function findDuplicateTargetGlyphIds(items: BatchSvgItem[]): Set<string> {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (!item.targetGlyphId || item.status === 'error' || item.status === 'unmatched') continue;
    counts.set(item.targetGlyphId, (counts.get(item.targetGlyphId) ?? 0) + 1);
  }
  const duplicates = new Set<string>();
  for (const [glyphId, count] of counts.entries()) {
    if (count > 1) duplicates.add(glyphId);
  }
  return duplicates;
}

export function isBatchItemReadyToImport(item: BatchSvgItem): boolean {
  return Boolean(
    item.targetGlyphId &&
      !item.fileError &&
      item.analysis?.ok &&
      item.analysis.boundsInFontUnits &&
      item.status !== 'error' &&
      item.status !== 'unmatched',
  );
}
