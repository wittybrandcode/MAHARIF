import * as opentypeNamespace from 'opentype.js';
import { calculateRightSideBearing, createDefaultGlyphMetrics } from '../fontUnits';
import { computeExactPathDataBounds } from '../nodeToolEngine';
import { autoFixGlyphWinding } from '../pathGeometry';
import { decodeWoff2ToSfnt, isWoff2Magic } from '../sfnt/woff2Codec';
import { unpackWoff1ToSfnt } from '../sfntTableWriters';
import type {
  FontProject,
  GlyphCategory,
  GlyphDefinition,
} from '../types';
import { extractGlyphContours, parseHexUnicode } from './fontMappingTables';

function isProtectedArabicGlyph(glyph: GlyphDefinition): boolean {
  if (
    glyph.category === 'arabic_letters' ||
    glyph.category === 'hamza_forms' ||
    glyph.category === 'diacritics' ||
    glyph.category === 'ligatures'
  ) {
    return true;
  }
  if (glyph.unicode) {
    const cp = parseHexUnicode(glyph.unicode);
    if (
      cp !== null &&
      ((cp >= 0x0600 && cp <= 0x08ff) || (cp >= 0xfb50 && cp <= 0xfeff))
    ) {
      return true;
    }
  }
  return false;
}

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

export interface LatinCompanionSlotSpec {
  group: 'digits' | 'uppercase' | 'lowercase' | 'punctuation';
  productionName: string;
  char: string;
  codePoint: number;
  unicode: string;
  arabicName: string;
  transliteration: string;
  category: GlyphCategory;
}

function buildCharRange(
  group: LatinCompanionSlotSpec['group'],
  chars: string,
  category: GlyphCategory,
  namePrefixAr: string,
): LatinCompanionSlotSpec[] {
  const out: LatinCompanionSlotSpec[] = [];
  for (const ch of chars) {
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;
    const hex = cp.toString(16).toUpperCase().padStart(4, '0');
    const safeName =
      group === 'digits'
        ? ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][
            cp - 0x30
          ] ?? `uni${hex}`
        : group === 'uppercase' || group === 'lowercase'
          ? ch
          : PUNCTUATION_NAMES[ch] ?? `uni${hex}`;
    out.push({
      group,
      productionName: safeName,
      char: ch,
      codePoint: cp,
      unicode: `U+${hex}`,
      arabicName: `${namePrefixAr} ${ch}`,
      transliteration: safeName,
      category,
    });
  }
  return out;
}

const PUNCTUATION_NAMES: Record<string, string> = {
  '!': 'exclam',
  '?': 'question',
  ',': 'comma',
  ':': 'colon',
  ';': 'semicolon',
  '(': 'parenleft',
  ')': 'parenright',
  '-': 'hyphen',
  '/': 'slash',
  '@': 'at',
  '&': 'ampersand',
  '%': 'percent',
  '+': 'plus',
  '=': 'equal',
};

export const LATIN_COMPANION_SPECS: readonly LatinCompanionSlotSpec[] = [
  ...buildCharRange('digits', '0123456789', 'numerals', 'رقم لاتيني'),
  ...buildCharRange('uppercase', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'alternates', 'حرف لاتيني'),
  ...buildCharRange('lowercase', 'abcdefghijklmnopqrstuvwxyz', 'alternates', 'حرف لاتيني'),
  ...buildCharRange('punctuation', '!?,:;()-/@&%+=', 'punctuation', 'ترقيم'),
];

export interface LatinCompanionMergeOptions {
  includeDigits: boolean;
  includeUppercase: boolean;
  includeLowercase: boolean;
  includePunctuation: boolean;
  /** Scale imported Latin outlines so source Cap Height matches target project Cap Height. */
  autoMatchCapHeight: boolean;
  /** Replace already-present Latin slots if true; otherwise skip existing outlined slots. */
  overwriteExisting?: boolean;
}

export interface LatinCompanionMergeResult {
  ok: boolean;
  nextProject: FontProject;
  importedCount: number;
  skippedCount: number;
  appliedScaleFactor: number;
  sourceFamilyName: string;
  error?: string;
}

/**
 * Extracts selected Basic Latin / Digits / Punctuation glyphs from a compiled
 * `.otf`, `.ttf`, `.woff`, or `.woff2` binary, harmonizes their vertical scale
 * to the target Arabic project's `capHeight` / `unitsPerEm`, and merges them
 * cleanly into `targetProject` without touching any Arabic glyphs.
 */
export async function mergeLatinCompanionFromFontBuffer(
  arrayBuffer: ArrayBuffer,
  filename: string,
  targetProject: FontProject,
  options: LatinCompanionMergeOptions,
): Promise<LatinCompanionMergeResult> {
  if (!arrayBuffer || arrayBuffer.byteLength === 0) {
    return {
      ok: false,
      nextProject: targetProject,
      importedCount: 0,
      skippedCount: 0,
      appliedScaleFactor: 1,
      sourceFamilyName: filename,
      error: 'Selected font file is empty.',
    };
  }

  let workingBuffer = arrayBuffer;
  const headerBytes = new Uint8Array(arrayBuffer, 0, Math.min(4, arrayBuffer.byteLength));
  const isWoff1 =
    headerBytes.length === 4 &&
    headerBytes[0] === 0x77 && // 'w'
    headerBytes[1] === 0x4f && // 'O'
    headerBytes[2] === 0x46 && // 'F'
    headerBytes[3] === 0x46;   // 'F'

  if (isWoff2Magic(arrayBuffer)) {
    try {
      const decoded = await decodeWoff2ToSfnt(arrayBuffer);
      workingBuffer = decoded.buffer.slice(
        decoded.byteOffset,
        decoded.byteOffset + decoded.byteLength,
      ) as ArrayBuffer;
    } catch (err) {
      return {
        ok: false,
        nextProject: targetProject,
        importedCount: 0,
        skippedCount: 0,
        appliedScaleFactor: 1,
        sourceFamilyName: filename,
        error:
          err instanceof Error
            ? `Unable to decompress WOFF2 font: ${err.message}`
            : 'Unable to decompress WOFF2 font.',
      };
    }
  } else if (isWoff1) {
    try {
      const decoded = unpackWoff1ToSfnt(new Uint8Array(arrayBuffer));
      workingBuffer = decoded.buffer.slice(
        decoded.byteOffset,
        decoded.byteOffset + decoded.byteLength,
      ) as ArrayBuffer;
    } catch (err) {
      return {
        ok: false,
        nextProject: targetProject,
        importedCount: 0,
        skippedCount: 0,
        appliedScaleFactor: 1,
        sourceFamilyName: filename,
        error:
          err instanceof Error
            ? `Unable to unpack WOFF 1.0 font: ${err.message}`
            : 'Unable to unpack WOFF 1.0 font.',
      };
    }
  }

  let font: opentypeNamespace.Font;
  try {
    font = opentype.parse(workingBuffer);
  } catch (err) {
    return {
      ok: false,
      nextProject: targetProject,
      importedCount: 0,
      skippedCount: 0,
      appliedScaleFactor: 1,
      sourceFamilyName: filename,
      error:
        err instanceof Error
          ? `Unable to parse font "${filename}": ${err.message}`
          : `Unable to parse font "${filename}".`,
    };
  }

  // Index source glyphs by Unicode code point first so we can measure actual 'H' capHeight
  // whenever OS/2.sCapHeight is absent or zero.
  const unicodeToSourceGlyph = new Map<number, opentypeNamespace.Glyph>();
  for (let i = 1; i < font.glyphs.length; i += 1) {
    const g = font.glyphs.get(i);
    const cps =
      Array.isArray(g.unicodes) && g.unicodes.length > 0
        ? g.unicodes
        : typeof g.unicode === 'number' && g.unicode > 0
          ? [g.unicode]
          : [];
    for (const cp of cps) {
      if (!unicodeToSourceGlyph.has(cp)) {
        unicodeToSourceGlyph.set(cp, g);
      }
    }
  }

  const rawUpm =
    Number.isFinite(font.unitsPerEm) && font.unitsPerEm > 0 ? font.unitsPerEm : 1000;
  const targetUpm = targetProject.metrics.unitsPerEm;
  const baseUpmScale = targetUpm / rawUpm;

  const os2 = (font.tables as unknown as { os2?: Record<string, number> })?.os2;
  let measuredCapHeight: number | null = null;
  if (!(os2 && Number.isFinite(os2.sCapHeight) && os2.sCapHeight > 0)) {
    const capGlyph = unicodeToSourceGlyph.get(0x0048); // 'H'
    if (capGlyph) {
      const { pathData: capPaths } = extractGlyphContours(capGlyph, 1);
      if (capPaths.length > 0) {
        const capBounds = computeExactPathDataBounds(capPaths);
        if (capBounds && Number.isFinite(capBounds.maxY) && capBounds.maxY > 50) {
          measuredCapHeight = capBounds.maxY;
        }
      }
    }
  }

  const rawCapHeight =
    os2 && Number.isFinite(os2.sCapHeight) && os2.sCapHeight > 0
      ? os2.sCapHeight
      : measuredCapHeight !== null
        ? measuredCapHeight
        : Number.isFinite(font.ascender) && font.ascender > 0
          ? font.ascender * 0.85
          : rawUpm * 0.7;

  const capMatchRatio =
    options.autoMatchCapHeight && rawCapHeight > 50
      ? Math.max(
          0.55,
          Math.min(1.6, targetProject.metrics.capHeight / (rawCapHeight * baseUpmScale)),
        )
      : 1;
  const finalScale = baseUpmScale * capMatchRatio;

  const selectedGroups = new Set<LatinCompanionSlotSpec['group']>();
  if (options.includeDigits) selectedGroups.add('digits');
  if (options.includeUppercase) selectedGroups.add('uppercase');
  if (options.includeLowercase) selectedGroups.add('lowercase');
  if (options.includePunctuation) selectedGroups.add('punctuation');

  const specsToMerge = LATIN_COMPANION_SPECS.filter((s) => selectedGroups.has(s.group));
  if (specsToMerge.length === 0) {
    return {
      ok: false,
      nextProject: targetProject,
      importedCount: 0,
      skippedCount: 0,
      appliedScaleFactor: finalScale,
      sourceFamilyName: filename,
      error: 'Select at least one character group (Digits, A-Z, a-z, or Punctuation).',
    };
  }

  const now = new Date().toISOString();
  const existingByUnicode = new Map<string, number>();
  const existingByName = new Map<string, number>();
  const nextGlyphs = [...targetProject.glyphs];

  nextGlyphs.forEach((g, idx) => {
    if (g.unicode) existingByUnicode.set(g.unicode.toUpperCase(), idx);
    existingByName.set(g.productionName, idx);
  });

  let importedCount = 0;
  let skippedCount = 0;

  for (const spec of specsToMerge) {
    const src = unicodeToSourceGlyph.get(spec.codePoint);
    if (!src) continue;

    const { pathData: rawPaths } = extractGlyphContours(src, finalScale);
    if (rawPaths.length === 0) continue;

    const existingIdx =
      existingByUnicode.get(spec.unicode.toUpperCase()) ??
      existingByName.get(spec.productionName);

    if (
      existingIdx !== undefined &&
      (isProtectedArabicGlyph(nextGlyphs[existingIdx]) ||
        (!options.overwriteExisting && nextGlyphs[existingIdx].asset !== null))
    ) {
      skippedCount += 1;
      continue;
    }

    const windingFixed = autoFixGlyphWinding(rawPaths);
    const normalizedPathData =
      windingFixed.fixedPathData.length > 0 ? windingFixed.fixedPathData : rawPaths;
    const bounds = computeExactPathDataBounds(normalizedPathData);
    if (!bounds || (bounds.width <= 0 && bounds.height <= 0)) continue;

    const rawAdv =
      typeof src.advanceWidth === 'number' && Number.isFinite(src.advanceWidth)
        ? src.advanceWidth
        : Math.max(200, bounds.maxX / finalScale + 60);
    const advanceWidth = Math.max(40, Math.round(rawAdv * finalScale));
    const lsb = Math.round(bounds.minX);
    const rsb = calculateRightSideBearing(advanceWidth, lsb, bounds.width);

    const defaultMetrics = createDefaultGlyphMetrics(targetProject.metrics, false);
    const mergedGlyph: GlyphDefinition =
      existingIdx !== undefined
        ? {
            ...nextGlyphs[existingIdx],
            status: 'ready',
            asset: {
              id: `asset_latin_${spec.productionName}_${spec.codePoint.toString(16)}`,
              originalFilename: filename,
              importedAt: now,
              rawSvg: '',
              viewBox: {
                x: bounds.minX,
                y: bounds.minY,
                width: Math.max(1, bounds.width),
                height: Math.max(1, bounds.height),
              },
              normalizedPathData,
              fillRule: 'nonzero',
              boundsInFontUnits: bounds,
              warnings: [],
            },
            metrics: {
              ...nextGlyphs[existingIdx].metrics,
              advanceWidth,
              leftSideBearing: lsb,
              rightSideBearing: rsb,
              offsetX: 0,
              offsetY: 0,
              scaleX: 1,
              scaleY: 1,
            },
            updatedAt: now,
          }
        : {
            id: `glyph_latin_${spec.productionName}_${spec.codePoint.toString(16)}`,
            productionName: spec.productionName,
            category: spec.category,
            baseChar: spec.char,
            referenceDisplay: spec.char,
            unicode: spec.unicode,
            baseUnicode: spec.unicode,
            arabicName: spec.arabicName,
            transliteration: spec.transliteration,
            joiningType: 'non_joining',
            form: 'isolated',
            openTypeFeature: null,
            required: false,
            status: 'ready',
            asset: {
              id: `asset_latin_${spec.productionName}_${spec.codePoint.toString(16)}`,
              originalFilename: filename,
              importedAt: now,
              rawSvg: '',
              viewBox: {
                x: bounds.minX,
                y: bounds.minY,
                width: Math.max(1, bounds.width),
                height: Math.max(1, bounds.height),
              },
              normalizedPathData,
              fillRule: 'nonzero',
              boundsInFontUnits: bounds,
              warnings: [],
            },
            components: [],
            metrics: {
              ...defaultMetrics,
              advanceWidth,
              leftSideBearing: lsb,
              rightSideBearing: rsb,
            },
            anchors: [],
            guides: [],
            validationIssues: [],
            notes: `Merged from ${filename}`,
            updatedAt: now,
          };

    if (existingIdx !== undefined) {
      nextGlyphs[existingIdx] = mergedGlyph;
    } else {
      const insertedIdx = nextGlyphs.length;
      nextGlyphs.push(mergedGlyph);
      existingByUnicode.set(spec.unicode.toUpperCase(), insertedIdx);
      existingByName.set(spec.productionName, insertedIdx);
    }
    importedCount += 1;
  }

  const familyName =
    font.names?.fontFamily?.en || filename.replace(/\.(otf|ttf|woff2?)$/i, '');

  return {
    ok: importedCount > 0 || skippedCount > 0,
    nextProject:
      importedCount > 0
        ? {
            ...targetProject,
            glyphs: nextGlyphs,
            updatedAt: now,
          }
        : targetProject,
    importedCount,
    skippedCount,
    appliedScaleFactor: Number(finalScale.toFixed(4)),
    sourceFamilyName: familyName,
    error:
      importedCount === 0 && skippedCount === 0
        ? 'No matching Latin/digit glyphs were found in the selected font file.'
        : undefined,
  };
}
