import * as opentypeNamespace from 'opentype.js';
import { generateArabicGlyphInventory, getCoveragePresetConfig } from '../arabicInventory';
import { calculateRightSideBearing, createDefaultFontMetrics } from '../fontUnits';
import { computeExactPathDataBounds } from '../nodeToolEngine';
import { autoFixGlyphWinding } from '../pathGeometry';
import { decodeWoff2ToSfnt, isWoff2Magic } from '../sfnt/woff2Codec';
import { unpackWoff1ToSfnt } from '../sfntTableWriters';
import type { BoundingBox, FontMetadata, FontMetrics, UnitsPerEm } from '../types';
import { LATIN_COMPANION_SPECS } from './latinCompanionMerger';
import {
  createFailedFontInspection,
  MAX_FONT_FILE_BYTES,
  type FontBinaryInspection,
  type FontGlyphMatchMethod,
  type MatchedFontGlyph,
  type OpenTypeSubstitutionReadApi,
} from './fontImportTypes';
import { extractFontKerningPairs } from './fontKerningExtractor';
import {
  collectFontNameAliasesForSlot,
  enumerateGsubScriptLanguages,
  extractGlyphContours,
  fallbackFamilyFromFilename,
  LIGATURE_SPEC_PAIRS,
  normalizeOpenTypeVersion,
  parseHexUnicode,
  PRESENTATION_FORM_TO_PRODUCTION_NAME,
  readFontNameField,
} from './fontMappingTables';
import { summarizeFontInspectionCoverageAndCounts } from './fontProjectMaterializer';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

/**
 * Inspects a compiled OpenType/TrueType/WOFF font binary (`ArrayBuffer`) and maps its
 * metadata, vertical metrics, glyph outlines, Arabic GSUB lookups (`init`, `medi`, `fina`,
 * `rlig`, `salt`), Presentation Forms-B fallbacks, and kerning pairs into an inspectable
 * studio import preview without mutating any project yet.
 */
export function inspectFontBinary(
  arrayBuffer: ArrayBuffer,
  filename: string,
): FontBinaryInspection {
  const byteLength = arrayBuffer.byteLength;
  if (byteLength === 0) {
    return createFailedFontInspection(filename, byteLength, ['The selected font file is empty (0 bytes).']);
  }
  if (byteLength > MAX_FONT_FILE_BYTES) {
    return createFailedFontInspection(filename, byteLength, [
      `Font file exceeds the ${Math.round(MAX_FONT_FILE_BYTES / (1024 * 1024))} MB upload limit.`,
    ]);
  }

  const head = new Uint8Array(arrayBuffer, 0, Math.min(4, byteLength));
  if (
    head.length === 4 &&
    head[0] === 0x77 && // 'w'
    head[1] === 0x4f && // 'O'
    head[2] === 0x46 && // 'F'
    head[3] === 0x32    // '2'
  ) {
    return createFailedFontInspection(filename, byteLength, [
      'WOFF2 fonts use Brotli compression and cannot be parsed directly in browser mode. Please convert to .otf, .ttf, or .woff first.',
    ]);
  }

  let workingBuffer = arrayBuffer;
  const isWoff1 =
    head.length === 4 &&
    head[0] === 0x77 && // 'w'
    head[1] === 0x4f && // 'O'
    head[2] === 0x46 && // 'F'
    head[3] === 0x46;   // 'F'

  if (isWoff1) {
    try {
      const unpacked = unpackWoff1ToSfnt(new Uint8Array(arrayBuffer));
      workingBuffer = unpacked.buffer.slice(
        unpacked.byteOffset,
        unpacked.byteOffset + unpacked.byteLength,
      ) as ArrayBuffer;
    } catch (err) {
      return createFailedFontInspection(filename, byteLength, [
        `Unable to unpack WOFF 1.0 font "${filename}": ${
          err instanceof Error ? err.message : 'Corrupted WOFF container.'
        }`,
      ]);
    }
  }

  let font: opentypeNamespace.Font;
  try {
    font = opentype.parse(workingBuffer);
  } catch (err) {
    return createFailedFontInspection(filename, byteLength, [
      `Unable to parse font binary "${filename}": ${
        err instanceof Error ? err.message : 'Unsupported or corrupted SFNT tables.'
      }`,
    ]);
  }

  if (!font || !font.glyphs || font.glyphs.length === 0) {
    return createFailedFontInspection(filename, byteLength, [
      `Parsed "${filename}", but it contains zero glyphs.`,
    ]);
  }

  const warnings: string[] = [];
  const rawUnitsPerEm = Number.isFinite(font.unitsPerEm) && font.unitsPerEm > 0 ? font.unitsPerEm : 1000;
  let targetUnitsPerEm: UnitsPerEm;
  let coordScale = 1;

  if (rawUnitsPerEm === 1000 || rawUnitsPerEm === 2048) {
    targetUnitsPerEm = rawUnitsPerEm;
    coordScale = 1;
  } else {
    targetUnitsPerEm = rawUnitsPerEm >= 1500 ? 2048 : 1000;
    coordScale = targetUnitsPerEm / rawUnitsPerEm;
    warnings.push(
      `Normalized non-standard UPM (${rawUnitsPerEm}) to ${targetUnitsPerEm} UPM (all glyph outlines and metrics scaled by ${coordScale.toFixed(4)}×).`,
    );
  }

  const outlineFormat: 'cff' | 'truetype' =
    font.outlinesFormat === 'truetype' ? 'truetype' : 'cff';

  const metadata: FontMetadata = {
    familyName: readFontNameField(
      font.names,
      ['preferredFamily', 'fontFamily'],
      64,
      fallbackFamilyFromFilename(filename),
    ),
    styleName: readFontNameField(
      font.names,
      ['preferredSubfamily', 'fontSubfamily'],
      32,
      'Regular',
    ),
    designer: readFontNameField(font.names, ['designer'], 80, ''),
    foundry: readFontNameField(font.names, ['manufacturer'], 80, ''),
    version: normalizeOpenTypeVersion(readFontNameField(font.names, ['version'], 40, '1.000')),
    copyright: readFontNameField(font.names, ['copyright'], 200, ''),
    license: readFontNameField(font.names, ['license'], 120, ''),
    description: readFontNameField(font.names, ['description'], 500, ''),
  };

  const defaults = createDefaultFontMetrics(targetUnitsPerEm);
  const os2 = (font.tables as unknown as { os2?: Record<string, number> })?.os2;

  const rawAsc =
    Number.isFinite(font.ascender) && font.ascender > 0
      ? font.ascender
      : os2 && Number.isFinite(os2.sTypoAscender) && os2.sTypoAscender > 0
        ? os2.sTypoAscender
        : defaults.ascender / coordScale;

  const rawDesc =
    Number.isFinite(font.descender) && font.descender < 0
      ? font.descender
      : os2 && Number.isFinite(os2.sTypoDescender) && os2.sTypoDescender < 0
        ? os2.sTypoDescender
        : defaults.descender / coordScale;

  const ascender = Math.max(100, Math.round(rawAsc * coordScale));
  const descender = Math.min(-50, Math.round(rawDesc * coordScale));

  const rawCapHeight =
    os2 && Number.isFinite(os2.sCapHeight) && os2.sCapHeight > 0
      ? os2.sCapHeight
      : rawAsc * 0.85;
  const rawXHeight =
    os2 && Number.isFinite(os2.sxHeight) && os2.sxHeight > 0
      ? os2.sxHeight
      : rawAsc * 0.58;

  const capHeight = Math.max(100, Math.round(rawCapHeight * coordScale));
  const xHeight = Math.max(80, Math.round(rawXHeight * coordScale));
  const arabicBodyHeight = Math.max(
    100,
    Math.round(Math.min(ascender * 0.72, Math.max(xHeight * 1.12, targetUnitsPerEm * 0.52))),
  );
  const topMarkZoneBottom = Math.round(arabicBodyHeight + targetUnitsPerEm * 0.06);
  const topMarkZoneTop = Math.max(
    topMarkZoneBottom + 80,
    Math.round(Math.max(ascender, topMarkZoneBottom + targetUnitsPerEm * 0.24)),
  );
  const bottomMarkZoneTop = Math.round(-targetUnitsPerEm * 0.08);
  const bottomMarkZoneBottom = Math.min(
    bottomMarkZoneTop - 80,
    Math.round(Math.min(descender, bottomMarkZoneTop - targetUnitsPerEm * 0.22)),
  );

  // Build glyph index lookup maps across all source glyphs
  const totalSourceGlyphs = font.glyphs.length;
  const sourceGlyphs: opentypeNamespace.Glyph[] = [];
  const unicodeToGlyphIndex = new Map<number, number>();
  const glyphNameToIndex = new Map<string, number>();

  for (let idx = 0; idx < totalSourceGlyphs; idx += 1) {
    const g = font.glyphs.get(idx);
    sourceGlyphs.push(g);
    if (g.name) {
      const lower = g.name.toLowerCase();
      if (!glyphNameToIndex.has(lower)) {
        glyphNameToIndex.set(lower, idx);
      }
    }
    const cps =
      Array.isArray(g.unicodes) && g.unicodes.length > 0
        ? g.unicodes
        : typeof g.unicode === 'number' && g.unicode > 0
          ? [g.unicode]
          : [];
    for (const cp of cps) {
      if (cp > 0 && !unicodeToGlyphIndex.has(cp)) {
        unicodeToGlyphIndex.set(cp, idx);
      }
    }
  }

  const provisionalMetrics: FontMetrics = {
    unitsPerEm: targetUnitsPerEm,
    baseline: 0,
    ascender,
    descender,
    arabicBodyHeight,
    topMarkZoneBottom,
    topMarkZoneTop,
    bottomMarkZoneTop,
    bottomMarkZoneBottom,
    capHeight,
    xHeight,
    defaultAdvanceWidth: defaults.defaultAdvanceWidth,
    defaultSideBearing: defaults.defaultSideBearing,
  };

  const fullMasterInventory = generateArabicGlyphInventory(
    getCoveragePresetConfig('full_arabic_editorial'),
    provisionalMetrics,
  );
  const slotByProductionName = new Map(
    fullMasterInventory.map((slot) => [slot.productionName, slot]),
  );

  const resolvedSource = new Map<
    string,
    { sourceIndex: number; method: FontGlyphMatchMethod }
  >();
  const assignMatch = (
    productionName: string,
    sourceIndex: number,
    method: FontGlyphMatchMethod,
  ) => {
    if (sourceIndex <= 0 || sourceIndex >= totalSourceGlyphs) return;
    if (!slotByProductionName.has(productionName)) return;
    if (!resolvedSource.has(productionName)) {
      resolvedSource.set(productionName, { sourceIndex, method });
    }
  };

  // Tier 1: Direct Unicode cmap
  const unicodeToNominalName = new Map<number, string>();
  for (const slot of fullMasterInventory) {
    if (slot.unicode && slot.category !== 'alternates') {
      const cp = parseHexUnicode(slot.unicode);
      if (cp !== null) {
        unicodeToNominalName.set(cp, slot.productionName);
        const srcIdx = unicodeToGlyphIndex.get(cp);
        if (srcIdx !== undefined) {
          assignMatch(slot.productionName, srcIdx, 'cmap');
        }
      }
    }
  }

  const nominalNameBySourceIndex = new Map<number, string>();
  for (const [prodName, match] of resolvedSource.entries()) {
    if (match.method === 'cmap') {
      nominalNameBySourceIndex.set(match.sourceIndex, prodName);
    }
  }

  // Tier 2: OpenType GSUB lookups (init, medi, fina, isol, rlig, liga, salt)
  const detectedFeaturesSet = new Set<string>();
  const substitution = font.substitution as unknown as OpenTypeSubstitutionReadApi | undefined;
  const scriptLangPairs = enumerateGsubScriptLanguages(font);

  if (substitution) {
    const safeGetSingle = (tag: string, script: string, language: string) => {
      try {
        return substitution.getSingle(tag, script, language) ?? [];
      } catch {
        return [];
      }
    };
    const safeGetLigatures = (tag: string, script: string, language: string) => {
      try {
        return substitution.getLigatures(tag, script, language) ?? [];
      } catch {
        return [];
      }
    };
    const safeGetAlternates = (tag: string, script: string, language: string) => {
      try {
        return substitution.getAlternates(tag, script, language) ?? [];
      } catch {
        return [];
      }
    };

    for (const [tag, suffix] of [
      ['init', '.init'],
      ['medi', '.medi'],
      ['fina', '.fina'],
      ['isol', ''],
    ] as const) {
      for (const { script, language } of scriptLangPairs) {
        const rules = safeGetSingle(tag, script, language);
        if (rules.length > 0) {
          detectedFeaturesSet.add(tag);
        }
        for (const rule of rules) {
          const baseProd = nominalNameBySourceIndex.get(rule.sub);
          if (!baseProd) continue;
          const targetProd = `${baseProd}${suffix}`;
          if (slotByProductionName.has(targetProd)) {
            assignMatch(targetProd, rule.by, 'gsub_single');
          }
        }
      }
    }

    for (const pair of LIGATURE_SPEC_PAIRS) {
      const isoSource = resolvedSource.get(pair.isolatedName)?.sourceIndex;
      if (isoSource !== undefined) {
        for (const { script, language } of scriptLangPairs) {
          for (const rule of safeGetSingle('fina', script, language)) {
            if (rule.sub === isoSource) {
              assignMatch(pair.finalName, rule.by, 'gsub_single');
            }
          }
        }
      }
    }

    const lamIndex = unicodeToGlyphIndex.get(0x0644);
    const lamInitIndex = resolvedSource.get('lam.init')?.sourceIndex;
    const lamMediIndex = resolvedSource.get('lam.medi')?.sourceIndex;

    for (const tag of ['rlig', 'liga'] as const) {
      for (const { script, language } of scriptLangPairs) {
        const ligRules = safeGetLigatures(tag, script, language);
        if (ligRules.length > 0) {
          detectedFeaturesSet.add(tag);
        }
        for (const rule of ligRules) {
          if (rule.sub.length !== 2) continue;
          const [c0, c1] = rule.sub;

          for (const spec of LIGATURE_SPEC_PAIRS) {
            const alefNominalIdx = unicodeToGlyphIndex.get(spec.secondCp);
            const alefFinaIdx = resolvedSource.get(
              `${unicodeToNominalName.get(spec.secondCp)}.fina`,
            )?.sourceIndex;

            const secondMatches =
              c1 === alefNominalIdx || (alefFinaIdx !== undefined && c1 === alefFinaIdx);
            if (!secondMatches) continue;

            if (c0 === lamIndex || (lamInitIndex !== undefined && c0 === lamInitIndex)) {
              assignMatch(spec.isolatedName, rule.by, 'gsub_ligature');
            } else if (lamMediIndex !== undefined && c0 === lamMediIndex) {
              assignMatch(spec.finalName, rule.by, 'gsub_ligature');
            }
          }
        }
      }
    }

    for (const pair of LIGATURE_SPEC_PAIRS) {
      const isoSource = resolvedSource.get(pair.isolatedName)?.sourceIndex;
      if (isoSource !== undefined && !resolvedSource.has(pair.finalName)) {
        for (const { script, language } of scriptLangPairs) {
          for (const rule of safeGetSingle('fina', script, language)) {
            if (rule.sub === isoSource) {
              assignMatch(pair.finalName, rule.by, 'gsub_single');
            }
          }
        }
      }
    }

    for (const { script, language } of scriptLangPairs) {
      const singles = safeGetSingle('salt', script, language);
      const alts = safeGetAlternates('salt', script, language);
      if (singles.length > 0 || alts.length > 0) {
        detectedFeaturesSet.add('salt');
      }
      const altLookup = new Map<number, number[]>();
      for (const r of singles) {
        altLookup.set(r.sub, [...(altLookup.get(r.sub) ?? []), r.by]);
      }
      for (const r of alts) {
        altLookup.set(r.sub, [...(altLookup.get(r.sub) ?? []), ...r.by]);
      }

      for (const altSlot of fullMasterInventory.filter((s) => s.category === 'alternates')) {
        const baseName = altSlot.productionName.replace(/\.alt$/, '');
        const baseSourceIdx = resolvedSource.get(baseName)?.sourceIndex;
        if (baseSourceIdx !== undefined) {
          const candidates = altLookup.get(baseSourceIdx);
          if (candidates && candidates.length > 0) {
            assignMatch(altSlot.productionName, candidates[0], 'gsub_alternate');
          }
        }
      }
    }
  }

  // Detect GPOS features (mark, mkmk, curs, kern) when present in the binary
  const gposTable = (
    font.tables as unknown as { gpos?: { features?: Array<{ tag?: string }> } }
  )?.gpos;
  if (Array.isArray(gposTable?.features)) {
    for (const feature of gposTable.features) {
      if (typeof feature?.tag === 'string' && feature.tag.length > 0) {
        detectedFeaturesSet.add(feature.tag);
      }
    }
  }

  // Tier 3: Arabic Presentation Forms-B (`U+FE80`–`U+FEFC`) fallback
  for (const [cpStr, prodName] of Object.entries(PRESENTATION_FORM_TO_PRODUCTION_NAME)) {
    const cp = Number(cpStr);
    const srcIdx = unicodeToGlyphIndex.get(cp);
    if (srcIdx !== undefined) {
      assignMatch(prodName, srcIdx, 'presentation_form');
    }
  }

  // Tier 4: Production / Adobe / AGL glyph name fallback
  for (const slot of fullMasterInventory) {
    if (resolvedSource.has(slot.productionName)) continue;
    for (const alias of collectFontNameAliasesForSlot(slot)) {
      const idx = glyphNameToIndex.get(alias);
      if (idx !== undefined) {
        assignMatch(slot.productionName, idx, 'glyph_name');
        break;
      }
    }
  }

  // Materialize matched glyph outlines + metrics
  const matchedSourceIndices = new Set<number>([0]);
  const matchedGlyphs: MatchedFontGlyph[] = [];
  const positiveAdvanceWidths: number[] = [];
  let truetypeWindingNormalized = 0;
  let cffWindingNormalized = 0;

  for (const slot of fullMasterInventory) {
    const match = resolvedSource.get(slot.productionName);
    if (!match) continue;

    matchedSourceIndices.add(match.sourceIndex);
    const otGlyph = sourceGlyphs[match.sourceIndex];
    const isSpace = slot.productionName === 'space' || slot.unicode === 'U+0020';

    const rawAdvance =
      typeof otGlyph.advanceWidth === 'number' && Number.isFinite(otGlyph.advanceWidth)
        ? Math.round(otGlyph.advanceWidth * coordScale)
        : slot.category === 'diacritics'
          ? 0
          : defaults.defaultAdvanceWidth;
    const advanceWidth = Math.max(0, Math.min(10000, rawAdvance));

    if (!isSpace && slot.category !== 'diacritics' && advanceWidth > 0) {
      positiveAdvanceWidths.push(advanceWidth);
    }

    const { pathData: extractedPaths, openContours } = extractGlyphContours(otGlyph, coordScale);
    let normalizedPathData = extractedPaths;
    let windingFixedFromTrueType = false;
    const slotWarnings: string[] = [];

    if (openContours > 0) {
      slotWarnings.push(
        `Detected ${openContours} open contour${openContours === 1 ? '' : 's'} in source glyph "${otGlyph.name || match.sourceIndex}".`,
      );
    }

    let hasWindingIssues = false;
    if (normalizedPathData.length > 0) {
      if (outlineFormat === 'truetype') {
        const fixed = autoFixGlyphWinding(normalizedPathData);
        if (fixed.changedCount > 0) {
          normalizedPathData = fixed.fixedPathData;
          windingFixedFromTrueType = true;
          truetypeWindingNormalized += 1;
        }
        hasWindingIssues = fixed.reportAfter.hasWindingIssues;
        if (fixed.reportAfter.hasWindingIssues && fixed.reportAfter.issueMessage) {
          slotWarnings.push(fixed.reportAfter.issueMessage);
        }
      } else {
        const fixed = autoFixGlyphWinding(normalizedPathData);
        if (fixed.changedCount > 0) {
          normalizedPathData = fixed.fixedPathData;
          cffWindingNormalized += 1;
        }
        hasWindingIssues = fixed.reportAfter.hasWindingIssues;
        if (fixed.reportAfter.hasWindingIssues && fixed.reportAfter.issueMessage) {
          slotWarnings.push(fixed.reportAfter.issueMessage);
        }
      }
    } else if (!isSpace) {
      slotWarnings.push(
        `Source glyph "${otGlyph.name || match.sourceIndex}" has no vector contours.`,
      );
    }

    const boundsInFontUnits: BoundingBox =
      normalizedPathData.length > 0
        ? computeExactPathDataBounds(normalizedPathData)
        : { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };

    const leftSideBearing =
      normalizedPathData.length > 0
        ? Math.round(boundsInFontUnits.minX)
        : slot.category === 'diacritics'
          ? 0
          : Math.round((otGlyph.leftSideBearing ?? 0) * coordScale);
    const rightSideBearing =
      normalizedPathData.length > 0
        ? calculateRightSideBearing(advanceWidth, leftSideBearing, boundsInFontUnits.width)
        : slot.category === 'diacritics'
          ? 0
          : advanceWidth;

    matchedGlyphs.push({
      productionName: slot.productionName,
      baseChar: slot.baseChar,
      category: slot.category,
      form: slot.form,
      unicode: slot.unicode,
      sourceGlyphIndex: match.sourceIndex,
      sourceGlyphName: otGlyph.name || `#${match.sourceIndex}`,
      matchMethod: match.method,
      advanceWidth,
      leftSideBearing,
      rightSideBearing,
      normalizedPathData,
      boundsInFontUnits,
      contourCount: normalizedPathData.length,
      isSpace,
      hasOpenContours: openContours > 0,
      hasWindingIssues,
      windingFixedFromTrueType,
      warnings: slotWarnings,
    });
  }

  if (matchedGlyphs.length === 0) {
    return createFailedFontInspection(
      filename,
      byteLength,
      [
        `No Arabic Unicode characters or Arabic GSUB/Presentation glyphs were found in "${filename}" (${totalSourceGlyphs} source glyphs inspected).`,
      ],
      warnings,
    );
  }

  // Preserve merged Latin companion glyphs (A-Z, a-z, 0-9, basic punctuation) for lossless
  // bilingual round-trips while keeping Latin-only font rejection above intact.
  const matchedUnicodes = new Set<number>();
  for (const matched of matchedGlyphs) {
    if (matched.unicode) {
      const cp = parseHexUnicode(matched.unicode);
      if (cp !== null) matchedUnicodes.add(cp);
    }
  }

  for (const spec of LATIN_COMPANION_SPECS) {
    if (resolvedSource.has(spec.productionName) || matchedUnicodes.has(spec.codePoint)) {
      continue;
    }
    const srcIdx = unicodeToGlyphIndex.get(spec.codePoint);
    if (srcIdx === undefined || srcIdx <= 0 || matchedSourceIndices.has(srcIdx)) {
      continue;
    }

    const otGlyph = sourceGlyphs[srcIdx];
    const { pathData: extractedPaths, openContours } = extractGlyphContours(otGlyph, coordScale);
    if (extractedPaths.length === 0) continue;

    matchedSourceIndices.add(srcIdx);
    matchedUnicodes.add(spec.codePoint);

    let normalizedPathData = extractedPaths;
    let windingFixedFromTrueType = false;
    const slotWarnings: string[] = [];

    if (openContours > 0) {
      slotWarnings.push(
        `Detected ${openContours} open contour${openContours === 1 ? '' : 's'} in source glyph "${otGlyph.name || srcIdx}".`,
      );
    }

    const fixed = autoFixGlyphWinding(normalizedPathData);
    if (fixed.changedCount > 0) {
      normalizedPathData = fixed.fixedPathData;
      if (outlineFormat === 'truetype') {
        windingFixedFromTrueType = true;
        truetypeWindingNormalized += 1;
      } else {
        cffWindingNormalized += 1;
      }
    }
    const hasWindingIssues = fixed.reportAfter.hasWindingIssues;
    if (fixed.reportAfter.hasWindingIssues && fixed.reportAfter.issueMessage) {
      slotWarnings.push(fixed.reportAfter.issueMessage);
    }

    const boundsInFontUnits: BoundingBox = computeExactPathDataBounds(normalizedPathData);
    const rawAdvance =
      typeof otGlyph.advanceWidth === 'number' && Number.isFinite(otGlyph.advanceWidth)
        ? Math.round(otGlyph.advanceWidth * coordScale)
        : Math.max(200, Math.round(boundsInFontUnits.maxX + 60));
    const advanceWidth = Math.max(0, Math.min(10000, rawAdvance));
    const leftSideBearing = Math.round(boundsInFontUnits.minX);
    const rightSideBearing = calculateRightSideBearing(
      advanceWidth,
      leftSideBearing,
      boundsInFontUnits.width,
    );

    matchedGlyphs.push({
      productionName: spec.productionName,
      baseChar: spec.char,
      category: spec.category,
      form: 'isolated',
      unicode: spec.unicode,
      sourceGlyphIndex: srcIdx,
      sourceGlyphName: otGlyph.name || `#${srcIdx}`,
      matchMethod: 'cmap',
      advanceWidth,
      leftSideBearing,
      rightSideBearing,
      normalizedPathData,
      boundsInFontUnits,
      contourCount: normalizedPathData.length,
      isSpace: false,
      hasOpenContours: openContours > 0,
      hasWindingIssues,
      windingFixedFromTrueType,
      warnings: slotWarnings,
    });
  }

  let defaultAdvanceWidth = defaults.defaultAdvanceWidth;
  if (positiveAdvanceWidths.length > 0) {
    const sorted = [...positiveAdvanceWidths].sort((a, b) => a - b);
    defaultAdvanceWidth = sorted[Math.floor(sorted.length / 2)];
  }
  const metrics: FontMetrics = {
    ...provisionalMetrics,
    defaultAdvanceWidth,
  };

  const kerningPairs = extractFontKerningPairs(
    font,
    matchedGlyphs,
    coordScale,
    detectedFeaturesSet,
  );

  if (truetypeWindingNormalized > 0) {
    warnings.push(
      `Converted ${truetypeWindingNormalized} TrueType glyph${truetypeWindingNormalized === 1 ? '' : 's'} from CW-outer to OpenType CFF CCW-outer contour winding.`,
    );
  }
  if (cffWindingNormalized > 0) {
    warnings.push(
      `Aligned contour winding in ${cffWindingNormalized} CFF glyph${cffWindingNormalized === 1 ? '' : 's'} to standard CCW-outer / CW-counter directions.`,
    );
  }

  const sampleUnmappedNames: string[] = [];
  let unmappedSourceGlyphsCount = 0;
  for (let idx = 1; idx < totalSourceGlyphs; idx += 1) {
    if (!matchedSourceIndices.has(idx)) {
      unmappedSourceGlyphsCount += 1;
      if (sampleUnmappedNames.length < 10) {
        const gName = sourceGlyphs[idx].name;
        if (gName) sampleUnmappedNames.push(gName);
      }
    }
  }

  const { detectedCoverage, counts } = summarizeFontInspectionCoverageAndCounts(
    matchedGlyphs,
    truetypeWindingNormalized,
  );

  if (counts.positional === 0 && counts.nominal > 0) {
    warnings.push(
      'No GSUB positional rules (init/medi/fina) or Arabic Presentation Forms-B glyphs were found; positional slots remain empty for drawing.',
    );
  }

  return {
    ok: true,
    errors: [],
    warnings,
    filename,
    fileSizeBytes: byteLength,
    outlineFormat,
    rawUnitsPerEm,
    targetUnitsPerEm,
    coordScale,
    totalSourceGlyphs,
    detectedFeatures: Array.from(detectedFeaturesSet),
    metadata,
    metrics,
    detectedCoverage,
    matchedGlyphs,
    kerningPairs,
    counts,
    unmappedSourceGlyphsCount,
    sampleUnmappedNames,
  };
}

/**
 * Asynchronously inspects `.otf`, `.ttf`, `.woff`, and Brotli-compressed `.woff2` font
 * binaries (`ArrayBuffer`), decompressing WOFF2 lazily before running the full Arabic
 * glyph/GSUB/kerning importer.
 */
export async function inspectFontBinaryAsync(
  arrayBuffer: ArrayBuffer,
  filename: string,
): Promise<FontBinaryInspection> {
  const byteLength = arrayBuffer.byteLength;
  if (byteLength === 0) {
    return createFailedFontInspection(filename, byteLength, ['The selected font file is empty (0 bytes).']);
  }
  if (byteLength > MAX_FONT_FILE_BYTES) {
    return createFailedFontInspection(filename, byteLength, [
      `Font file exceeds the ${Math.round(MAX_FONT_FILE_BYTES / (1024 * 1024))} MB upload limit.`,
    ]);
  }

  if (!isWoff2Magic(arrayBuffer)) {
    return inspectFontBinary(arrayBuffer, filename);
  }

  let sfntBytes: Uint8Array;
  try {
    sfntBytes = await decodeWoff2ToSfnt(arrayBuffer);
  } catch (err) {
    return createFailedFontInspection(filename, byteLength, [
      `Unable to decode WOFF2 binary "${filename}": ${
        err instanceof Error ? err.message : 'Corrupted or unsupported WOFF2 Brotli stream.'
      }`,
    ]);
  }

  const sfntAb = sfntBytes.buffer.slice(
    sfntBytes.byteOffset,
    sfntBytes.byteOffset + sfntBytes.byteLength,
  ) as ArrayBuffer;
  const inspected = inspectFontBinary(sfntAb, filename);
  if (!inspected.ok) {
    return {
      ...inspected,
      fileSizeBytes: byteLength,
    };
  }

  return {
    ...inspected,
    fileSizeBytes: byteLength,
    warnings: [
      'Decoded WOFF 2.0 (Brotli) container to SFNT before importing.',
      ...inspected.warnings,
    ],
  };
}
