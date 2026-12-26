import { encodeWoff2FromSfnt } from './sfnt/woff2Codec';
import { applyFoundryProfileToProject, type FoundryProfile } from './foundryProfiles';
import type { FontProject } from './types';
import {
  buildNotdefNormalizedPaths,
  buildOpenTypePathFromGlyph,
  opentypeLib,
  parseUnicodeCodePoint,
  prepareCompiledGlyphs,
  resolveExportNormalizedPathsForGlyph,
  sanitizePostScriptToken,
} from './compiler/compilerOutlinePreparer';
import {
  assembleAndFinalizeSfnt,
  collectGsubRules,
  type LocalFontGposSummary,
} from './compiler/compilerTableAssembler';

export {
  buildNotdefNormalizedPaths,
  buildOpenTypePathFromGlyph,
  parseUnicodeCodePoint,
  resolveExportNormalizedPathsForGlyph,
};
export type { LocalFontGposSummary };

export type LocalFontFormat = 'otf' | 'ttf' | 'woff' | 'woff2';

export interface LocalFontCompileOptions {
  format?: LocalFontFormat;
  /** Underlying outline flavor when format is 'woff' or 'woff2' (default: 'ttf'). */
  woffFlavor?: 'ttf' | 'otf';
  /** Include GDEF glyph class definitions (default: true). */
  includeGdef?: boolean;
  /** Include binary GPOS table (kern, mark, mkmk, curs) (default: true). */
  includeGpos?: boolean;
  /** Include legacy Windows Format 0 kern table alongside GPOS (default: true). */
  includeLegacyKern?: boolean;
  /** Include empty Unicode slots (default false: exports outlined glyphs + GSUB-required nominals + space/.notdef). */
  includeEmptySlots?: boolean;
  /** Run non-destructive evenodd->nonzero & Boolean Union overlap removal on transient export paths (default: project.exportConfig?.removeOverlapsOnExport ?? true). */
  removeOverlapsOnExport?: boolean;
  /** Emit OpenType `gasp` v1 ClearType symmetric smoothing table (default: project.exportConfig?.enableScreenHinting ?? true). */
  enableScreenHinting?: boolean;
  /** Non-destructively stamp a Studio Foundry Profile's metadata onto the exported binary. */
  foundryProfile?: FoundryProfile | null;
  /** Internal optimization for Variable Font compilation: build cmap/GSUB/name/OS2/kern skeleton without CFF outline serialization (since VF replaces outlines with synchronized TrueType glyf/gvar). */
  skipOutlinePaths?: boolean;
}

export interface LocalFontCompileResult {
  format: LocalFontFormat;
  bytes: Uint8Array;
  arrayBuffer: ArrayBuffer;
  filename: string;
  postScriptName: string;
  tables: string[];
  glyphCount: number;
  outlinedCount: number;
  cmapCount: number;
  gsubRulesCount: number;
  gpos: LocalFontGposSummary;
  hasGdef: boolean;
  hasGpos: boolean;
  hasLegacyKern: boolean;
  limitations: string[];
}

export function buildLocalFontFilename(
  project: FontProject,
  format: LocalFontFormat = 'otf',
): string {
  const slug = `${project.metadata.familyName}-${project.metadata.styleName}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'maharif-font'}-local.${format}`;
}

/**
 * Compiles a FontProject directly in the browser to a production-grade OpenType/Webfont binary
 * (`.otf` CFF, `.ttf` TrueType quadratic, or `.woff` 1.0 compressed Webfont), including:
 * - `GDEF` glyph classification (Base / Ligature / Mark)
 * - `GSUB` Arabic shaping (`init`, `medi`, `fina`, `rlig` incl. medial/final Lam-Alef, `salt`)
 * - `GPOS` binary positioning (`kern`, `mark`, `mkmk`, `curs`)
 * - Optional legacy Windows Format 0 `kern` table
 */
export function compileLocalFont(
  rawProject: FontProject,
  options: LocalFontCompileOptions = {},
): LocalFontCompileResult {
  const project = options.foundryProfile
    ? applyFoundryProfileToProject(rawProject, options.foundryProfile)
    : rawProject;
  const format: LocalFontFormat = options.format ?? 'otf';
  if (format === 'woff2') {
    throw new Error(
      'compileLocalFont() is synchronous and does not support WOFF2 Brotli compression; use compileLocalFontAsync() instead.',
    );
  }
  const woffFlavor: 'ttf' | 'otf' = options.woffFlavor ?? 'ttf';
  const includeGdef = options.includeGdef ?? true;
  const includeGpos = options.includeGpos ?? true;
  const includeLegacyKern = options.includeLegacyKern ?? true;
  const includeEmptySlots = options.includeEmptySlots ?? false;
  const removeOverlapsOnExport =
    options.removeOverlapsOnExport ?? project.exportConfig?.removeOverlapsOnExport ?? true;
  const enableScreenHinting =
    options.enableScreenHinting ?? project.exportConfig?.enableScreenHinting ?? true;
  const skipOutlinePaths = options.skipOutlinePaths ?? false;
  const needsTrueTypeContours =
    !skipOutlinePaths && (format === 'ttf' || (format === 'woff' && woffFlavor === 'ttf'));

  const upm = project.metrics.unitsPerEm;
  const ascender = Math.max(1, Math.round(project.metrics.ascender));
  const descender = Math.min(-1, Math.round(project.metrics.descender));

  const prepared = prepareCompiledGlyphs(project, {
    upm,
    ascender,
    descender,
    includeEmptySlots,
    removeOverlapsOnExport,
    skipOutlinePaths,
    needsTrueTypeContours,
  });

  const familyAscii = sanitizePostScriptToken(project.metadata.familyName, 'MaharifFont');
  const styleAscii = sanitizePostScriptToken(project.metadata.styleName, 'Regular');
  const postScriptName = `${familyAscii}-${styleAscii}`.slice(0, 63);

  const font = new opentypeLib.Font({
    familyName: project.metadata.familyName.trim() || 'MAHARIF Font',
    styleName: project.metadata.styleName.trim() || 'Regular',
    postScriptName,
    designer: project.metadata.designer || undefined,
    manufacturer: project.metadata.foundry || 'MAHARIF Studio',
    version: project.metadata.version || '1.000',
    copyright: project.metadata.copyright || undefined,
    license: project.metadata.license || undefined,
    description: project.metadata.description || undefined,
    unitsPerEm: upm,
    ascender,
    descender,
    glyphs: prepared.otGlyphs,
  });

  const gsubRules = collectGsubRules({
    project,
    exportedSlots: prepared.exportedSlots,
    glyphIndexByName: prepared.glyphIndexByName,
    nominalByBaseChar: prepared.nominalByBaseChar,
    nominalByUnicode: prepared.nominalByUnicode,
    glyphsById: prepared.glyphsById,
  });

  // Generate base CFF SFNT via opentype.js (without opentype.js GSUB; we write GSUB v1.0 directly)
  const baseSfntBytes = new Uint8Array(font.toArrayBuffer());
  const assembled = assembleAndFinalizeSfnt({
    baseSfntBytes,
    project,
    ascender,
    descender,
    format,
    woffFlavor,
    includeGdef,
    includeGpos,
    includeLegacyKern,
    enableScreenHinting,
    exportedEntries: prepared.exportedEntries,
    glyphIndexByName: prepared.glyphIndexByName,
    seenCodePoints: prepared.seenCodePoints,
    ttfGlyphInputs: prepared.ttfGlyphInputs,
    gsubRules,
  });

  return {
    format,
    bytes: assembled.finalBytes,
    arrayBuffer: assembled.arrayBuffer,
    filename: buildLocalFontFilename(project, format),
    postScriptName,
    tables: assembled.tables,
    glyphCount: prepared.otGlyphs.length,
    outlinedCount: prepared.outlinedCount,
    cmapCount: prepared.cmapCount,
    gsubRulesCount: gsubRules.gsubRulesCount,
    gpos: assembled.gposSummary,
    hasGdef: assembled.hasGdef,
    hasGpos: assembled.hasGpos,
    hasLegacyKern: assembled.hasLegacyKern,
    limitations: assembled.limitations,
  };
}

/**
 * Asynchronous counterpart to `compileLocalFont` that also supports WOFF 2.0 (`.woff2`)
 * via lazy-loaded Brotli WASM encoding from an SFNT binary (`ttf` flavor by default).
 */
export async function compileLocalFontAsync(
  project: FontProject,
  options: LocalFontCompileOptions = {},
): Promise<LocalFontCompileResult> {
  const format: LocalFontFormat = options.format ?? 'otf';
  if (format !== 'woff2') {
    return compileLocalFont(project, options);
  }

  const baseFlavor: 'ttf' | 'otf' = options.woffFlavor === 'otf' ? 'otf' : 'ttf';
  const baseResult = compileLocalFont(project, {
    ...options,
    format: baseFlavor,
  });
  const woff2Bytes = await encodeWoff2FromSfnt(baseResult.bytes);
  const arrayBuffer = woff2Bytes.buffer.slice(
    woff2Bytes.byteOffset,
    woff2Bytes.byteOffset + woff2Bytes.byteLength,
  ) as ArrayBuffer;

  return {
    ...baseResult,
    format: 'woff2',
    bytes: woff2Bytes,
    arrayBuffer,
    filename: buildLocalFontFilename(project, 'woff2'),
  };
}
