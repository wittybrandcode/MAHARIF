import * as opentypeNamespace from 'opentype.js';
import { generateArabicGlyphInventory, getCoveragePresetConfig } from '../arabicInventory';
import { calculateRightSideBearing, createDefaultFontMetrics } from '../fontUnits';
import { computeExactPathDataBounds } from '../nodeToolEngine';
import { canonicalizeBinaryFontGlyphPaths } from '../vector/canonicalOutlinePipeline';
import { decodeWoff2ToSfnt, isWoff2Magic } from '../sfnt/woff2Codec';
import { unpackWoff1ToSfnt } from '../sfntTableWriters';
import {
  STYLISTIC_ALTERNATE_FEATURES,
  suggestAlternateProductionName,
  type StylisticAlternateFeatureTag,
} from '../stylisticAlternates';
import type {
  BoundingBox,
  FontMetadata,
  FontMetrics,
  GlyphDefinition,
  UnitsPerEm,
} from '../types';
import { LATIN_COMPANION_SPECS } from './latinCompanionMerger';
import { extractGsubFeatureRules } from './gsubLookupExtractor';
import {
  resolveMissingArabicGlyphsViaHarfBuzz,
  scalePathDataStrings,
  type HarfBuzzImportOracleResult,
} from './harfbuzzImportOracle';
import {
  createFailedFontInspection,
  MAX_FONT_FILE_BYTES,
  type FontBinaryInspection,
  type FontGlyphMatchMethod,
  type MatchedFontGlyph,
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
import {
  buildFontImportAudit,
  type UnmappedSourceGlyphDescriptor,
} from './importAudit';

function countGlyphContoursFast(glyph: opentypeNamespace.Glyph | undefined): number {
  if (!glyph) return 0;
  const rawCount = (glyph as unknown as { numberOfContours?: number }).numberOfContours;
  if (typeof rawCount === 'number' && rawCount > 0) {
    return rawCount;
  }
  const cmds = glyph.path?.commands;
  if (!Array.isArray(cmds) || cmds.length === 0) return 0;
  let moves = 0;
  for (let i = 0; i < cmds.length; i += 1) {
    if (cmds[i].type === 'M') moves += 1;
  }
  return moves;
}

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
  return inspectFontBinaryInternal(arrayBuffer, filename).inspection;
}

interface InternalInspectionContext {
  inspection: FontBinaryInspection;
  sfntBytes: Uint8Array | null;
  unicodeToGlyphIndex: Map<number, number>;
  resolvedSourceIndices: Map<string, number>;
  emptyMatchedGids: Map<string, number>;
  missingProbeSlots: ReturnType<typeof generateArabicGlyphInventory>;
  totalSourceGlyphs: number;
}

function inspectFontBinaryInternal(
  arrayBuffer: ArrayBuffer,
  filename: string,
  extraHarfBuzz?: HarfBuzzImportOracleResult,
): InternalInspectionContext {
  const emptyContext = (inspection: FontBinaryInspection): InternalInspectionContext => ({
    inspection,
    sfntBytes: null,
    unicodeToGlyphIndex: new Map(),
    resolvedSourceIndices: new Map(),
    emptyMatchedGids: new Map(),
    missingProbeSlots: [],
    totalSourceGlyphs: 0,
  });

  const byteLength = arrayBuffer.byteLength;
  if (byteLength === 0) {
    return emptyContext(
      createFailedFontInspection(filename, byteLength, ['The selected font file is empty (0 bytes).']),
    );
  }
  if (byteLength > MAX_FONT_FILE_BYTES) {
    return emptyContext(
      createFailedFontInspection(filename, byteLength, [
        `Font file exceeds the ${Math.round(MAX_FONT_FILE_BYTES / (1024 * 1024))} MB upload limit.`,
      ]),
    );
  }

  const head = new Uint8Array(arrayBuffer, 0, Math.min(4, byteLength));
  if (
    head.length === 4 &&
    head[0] === 0x77 && // 'w'
    head[1] === 0x4f && // 'O'
    head[2] === 0x46 && // 'F'
    head[3] === 0x32    // '2'
  ) {
    return emptyContext(
      createFailedFontInspection(filename, byteLength, [
        'WOFF2 fonts use Brotli compression and cannot be parsed directly in browser mode. Please convert to .otf, .ttf, or .woff first.',
      ]),
    );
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
      return emptyContext(
        createFailedFontInspection(filename, byteLength, [
          `Unable to unpack WOFF 1.0 font "${filename}": ${
            err instanceof Error ? err.message : 'Corrupted WOFF container.'
          }`,
        ]),
      );
    }
  }

  let font: opentypeNamespace.Font;
  try {
    font = opentype.parse(workingBuffer);
  } catch (err) {
    return emptyContext(
      createFailedFontInspection(filename, byteLength, [
        `Unable to parse font binary "${filename}": ${
          err instanceof Error ? err.message : 'Unsupported or corrupted SFNT tables.'
        }`,
      ]),
    );
  }

  if (!font || !font.glyphs || font.glyphs.length === 0) {
    return emptyContext(
      createFailedFontInspection(filename, byteLength, [
        `Parsed "${filename}", but it contains zero glyphs.`,
      ]),
    );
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

  const opentypeContourCache = new Map<number, boolean>();
  const sourceGlyphHasOutlines = (idx: number): boolean => {
    const hbDirect = extraHarfBuzz?.directPathsByGid.get(idx);
    if (hbDirect && hbDirect.length > 0) return true;
    const cached = opentypeContourCache.get(idx);
    if (cached !== undefined) return cached;
    const g = sourceGlyphs[idx];
    const hasOutlines = Boolean(g && extractGlyphContours(g, 1).pathData.length > 0);
    opentypeContourCache.set(idx, hasOutlines);
    return hasOutlines;
  };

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
    const existing = resolvedSource.get(productionName);
    if (!existing) {
      resolvedSource.set(productionName, { sourceIndex, method });
      return;
    }
    // Upgrade a zero-contour placeholder match (e.g. empty `U+FEFB`/`U+FEFC` or `ccmp`
    // intermediate glyph) whenever a later tier/HarfBuzz probe finds an outlined glyph.
    if (
      productionName !== 'space' &&
      !sourceGlyphHasOutlines(existing.sourceIndex) &&
      sourceGlyphHasOutlines(sourceIndex)
    ) {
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

  // Tier 2: OpenType GSUB lookups (init, medi, fina, isol, rlig, liga, ccmp, calt, rclt, salt)
  // Uses raw GSUB lookup extraction so LookupType 7 (Extension) and LookupType 5/6 (Contextual)
  // rules used by modern professional Arabic fonts are properly unwrapped.
  const detectedFeaturesSet = new Set<string>();
  const scriptLangPairs = enumerateGsubScriptLanguages(font);

  const finaExtracted = extractGsubFeatureRules(font, 'fina', scriptLangPairs);
  const positionalFeatureRules = [
    { tag: 'init', suffix: '.init', extracted: extractGsubFeatureRules(font, 'init', scriptLangPairs) },
    { tag: 'medi', suffix: '.medi', extracted: extractGsubFeatureRules(font, 'medi', scriptLangPairs) },
    { tag: 'fina', suffix: '.fina', extracted: finaExtracted },
    { tag: 'isol', suffix: '', extracted: extractGsubFeatureRules(font, 'isol', scriptLangPairs) },
  ] as const;

  for (const { tag, suffix, extracted } of positionalFeatureRules) {
    if (extracted.hasLookups || extracted.singles.length > 0) {
      detectedFeaturesSet.add(tag);
    }
    for (const rule of extracted.singles) {
      const baseProd = nominalNameBySourceIndex.get(rule.sub);
      if (!baseProd) continue;
      const targetProd = `${baseProd}${suffix}`;
      if (slotByProductionName.has(targetProd)) {
        assignMatch(targetProd, rule.by, 'gsub_single');
      }
    }
  }

  const ligatureFeatureExtractions = (['rlig', 'liga', 'clig', 'ccmp', 'calt', 'cswh', 'rclt', 'locl'] as const).map(
    (tag) => {
      const extracted = extractGsubFeatureRules(font, tag, scriptLangPairs);
      if (extracted.hasLookups || extracted.ligatures.length > 0 || extracted.singles.length > 0) {
        detectedFeaturesSet.add(tag);
      }
      return { tag, extracted };
    },
  );

  const matchLamAlefFromGsub = () => {
    const lamIndex = unicodeToGlyphIndex.get(0x0644);
    const lamInitIndex = resolvedSource.get('lam.init')?.sourceIndex;
    const lamMediIndex = resolvedSource.get('lam.medi')?.sourceIndex;

    for (const { extracted } of ligatureFeatureExtractions) {
      for (const rule of extracted.ligatures) {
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

    for (const pair of LIGATURE_SPEC_PAIRS) {
      const isoSource = resolvedSource.get(pair.isolatedName)?.sourceIndex;
      if (isoSource !== undefined && !resolvedSource.has(pair.finalName)) {
        for (const rule of finaExtracted.singles) {
          if (rule.sub === isoSource) {
            assignMatch(pair.finalName, rule.by, 'gsub_single');
          }
        }
      }
    }
  };

  matchLamAlefFromGsub();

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

  // Tier 4: Production / Adobe / AGL / Glyphs / Presentation-Form glyph name fallback
  // (skip optional alternates here so dynamic GSUB salt/ss01-ss05 discovery takes precedence)
  for (const slot of fullMasterInventory) {
    if (slot.category === 'alternates') continue;
    const existing = resolvedSource.get(slot.productionName);
    if (
      existing &&
      (slot.productionName === 'space' || sourceGlyphHasOutlines(existing.sourceIndex))
    ) {
      continue;
    }
    for (const alias of collectFontNameAliasesForSlot(slot)) {
      const idx = glyphNameToIndex.get(alias);
      if (idx !== undefined) {
        assignMatch(slot.productionName, idx, 'glyph_name');
        if (sourceGlyphHasOutlines(idx)) break;
      }
    }
  }

  // Re-run GSUB Lam-Alef matching after Tier 3 & Tier 4 in case `lam.medi`/`lam.init`/
  // `alef.fina` were resolved via Presentation Forms or glyph names rather than Type 1 GSUB.
  matchLamAlefFromGsub();

  // Tier 5: Optional HarfBuzz WASM shaping probe matches (populated by `inspectFontBinaryAsync`)
  if (extraHarfBuzz) {
    for (const [prodName, srcIdx] of extraHarfBuzz.singleMatches.entries()) {
      assignMatch(prodName, srcIdx, 'harfbuzz_probe');
    }
  }

  // Dynamic Stylistic Alternates Discovery (`salt`, `ss01`..`ss20`, and `aalt`)
  // Scans every resolved primary Arabic slot and imports ALL unique alternates per base glyph
  // (including multi-alternate GSUB LookupType 3 AlternateSets). Specific `salt` and `ss01`..`ss20`
  // tags take precedence; any remaining unique GIDs exposed only in `aalt` are imported under `salt`.
  const primarySlotBySourceIndex = new Map<number, GlyphDefinition>();
  const primarySourceIndexSet = new Set<number>([0]);
  for (const [prodName, match] of resolvedSource.entries()) {
    const slot = slotByProductionName.get(prodName);
    if (!slot || slot.category === 'alternates') continue;
    primarySourceIndexSet.add(match.sourceIndex);
    if (!primarySlotBySourceIndex.has(match.sourceIndex)) {
      primarySlotBySourceIndex.set(match.sourceIndex, slot);
    }
  }

  interface DynamicAlternateCandidate {
    productionName: string;
    baseSlot: GlyphDefinition;
    sourceIndex: number;
    featureTag: StylisticAlternateFeatureTag;
  }

  const dynamicAlternateSpecs: DynamicAlternateCandidate[] = [];
  const claimedAlternateNames = new Set<string>();
  const claimedAlternateSourceByFeature = new Set<string>();
  const claimedAlternateGidsGlobally = new Set<number>();
  const ALTERNATE_SCAN_TAGS: readonly (StylisticAlternateFeatureTag | 'aalt')[] = [
    ...STYLISTIC_ALTERNATE_FEATURES,
    'aalt',
  ];

  for (const scanTag of ALTERNATE_SCAN_TAGS) {
    const extracted = extractGsubFeatureRules(font, scanTag, scriptLangPairs);
    if (extracted.hasLookups || extracted.singles.length > 0 || extracted.alternates.length > 0) {
      detectedFeaturesSet.add(scanTag);
    }
    if (extracted.singles.length === 0 && extracted.alternates.length === 0) continue;

    const effectiveFeature: StylisticAlternateFeatureTag = scanTag === 'aalt' ? 'salt' : scanTag;
    const altLookup = new Map<number, number[]>();
    for (const r of extracted.singles) {
      altLookup.set(r.sub, [...(altLookup.get(r.sub) ?? []), r.by]);
    }
    for (const r of extracted.alternates) {
      altLookup.set(r.sub, [...(altLookup.get(r.sub) ?? []), ...r.by]);
    }

    for (const [subGid, candidateByGids] of altLookup.entries()) {
      const baseSlot = primarySlotBySourceIndex.get(subGid);
      if (!baseSlot) continue;
      if (baseSlot.productionName === 'space' || baseSlot.category === 'diacritics') continue;

      const seenCandidateGids = new Set<number>();
      for (const gid of candidateByGids) {
        if (seenCandidateGids.has(gid)) continue;
        seenCandidateGids.add(gid);

        if (
          gid <= 0 ||
          gid >= totalSourceGlyphs ||
          gid === subGid ||
          primarySourceIndexSet.has(gid) ||
          !sourceGlyphHasOutlines(gid)
        ) {
          continue;
        }

        // For `aalt`, skip GIDs already claimed under a specific `salt` or `ss01`..`ss20` feature
        if (scanTag === 'aalt' && claimedAlternateGidsGlobally.has(gid)) {
          continue;
        }

        const featureSourceKey = `${effectiveFeature}|${gid}`;
        if (claimedAlternateSourceByFeature.has(featureSourceKey)) {
          continue;
        }

        const targetProdName = suggestAlternateProductionName(
          baseSlot,
          effectiveFeature,
          claimedAlternateNames,
        );
        if (claimedAlternateNames.has(targetProdName)) {
          continue;
        }

        claimedAlternateNames.add(targetProdName);
        claimedAlternateSourceByFeature.add(featureSourceKey);
        claimedAlternateGidsGlobally.add(gid);

        if (slotByProductionName.has(targetProdName) && !resolvedSource.has(targetProdName)) {
          assignMatch(targetProdName, gid, 'gsub_alternate');
        } else {
          dynamicAlternateSpecs.push({
            productionName: targetProdName,
            baseSlot,
            sourceIndex: gid,
            featureTag: effectiveFeature,
          });
        }
      }
    }
  }

  // Fallback glyph-name check for the 4 canonical alternate slots only when no GSUB salt matched them
  for (const slot of fullMasterInventory) {
    if (slot.category !== 'alternates' || resolvedSource.has(slot.productionName)) continue;
    for (const alias of collectFontNameAliasesForSlot(slot)) {
      const idx = glyphNameToIndex.get(alias);
      if (idx !== undefined && !primarySourceIndexSet.has(idx) && sourceGlyphHasOutlines(idx)) {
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

  const materializeComposite = (
    slot: (typeof fullMasterInventory)[number],
    composite: NonNullable<HarfBuzzImportOracleResult['compositeLigatures'] extends Map<string, infer V> ? V : never>,
  ): boolean => {
    if (composite.parts.length === 0) return false;
    let combinedPaths = scalePathDataStrings(composite.sourcePaths, coordScale);
    let compositeOpenContours = 0;
    const partNames = [...composite.partNames];

    if (combinedPaths.length === 0) {
      for (const part of composite.parts) {
        const partGlyph = sourceGlyphs[part.glyphId];
        if (!partGlyph) continue;
        matchedSourceIndices.add(part.glyphId);
        partNames.push(partGlyph.name || `#${part.glyphId}`);
        const extracted = extractGlyphContours(partGlyph, coordScale, part.dx, part.dy);
        combinedPaths.push(...extracted.pathData);
        compositeOpenContours += extracted.openContours;
      }
    } else {
      for (const part of composite.parts) {
        matchedSourceIndices.add(part.glyphId);
      }
    }
    if (combinedPaths.length === 0) return false;

    let normalizedPathData = combinedPaths;
    let windingFixedFromTrueType = false;
    const slotWarnings: string[] = [];
    const canonical = canonicalizeBinaryFontGlyphPaths(normalizedPathData);
    if (canonical.stats.fixedWindingCount > 0) {
      normalizedPathData = canonical.paths;
      if (outlineFormat === 'truetype') {
        windingFixedFromTrueType = true;
        truetypeWindingNormalized += 1;
      } else {
        cffWindingNormalized += 1;
      }
    }
    const hasWindingIssues = canonical.report.hasWindingIssues;
    if (hasWindingIssues && canonical.report.issueMessage) {
      slotWarnings.push(canonical.report.issueMessage);
    }

    const boundsInFontUnits: BoundingBox = computeExactPathDataBounds(normalizedPathData);
    const advanceWidth = Math.max(
      0,
      Math.min(10000, Math.round(composite.advanceWidth * coordScale)),
    );
    if (advanceWidth > 0) {
      positiveAdvanceWidths.push(advanceWidth);
    }
    const leftSideBearing = Math.round(boundsInFontUnits.minX);
    const rightSideBearing = calculateRightSideBearing(
      advanceWidth,
      leftSideBearing,
      boundsInFontUnits.width,
    );

    matchedGlyphs.push({
      productionName: slot.productionName,
      baseChar: slot.baseChar,
      category: slot.category,
      form: slot.form,
      unicode: slot.unicode,
      sourceGlyphIndex: composite.parts[0].glyphId,
      sourceGlyphName: partNames.join('+') || `#${composite.parts[0].glyphId}`,
      matchMethod: 'harfbuzz_probe',
      advanceWidth,
      leftSideBearing,
      rightSideBearing,
      normalizedPathData,
      boundsInFontUnits,
      contourCount: normalizedPathData.length,
      isSpace: false,
      hasOpenContours: compositeOpenContours > 0,
      hasWindingIssues,
      windingFixedFromTrueType,
      warnings: slotWarnings,
    });
    return true;
  };

  for (const slot of fullMasterInventory) {
    const match = resolvedSource.get(slot.productionName);
    if (!match) {
      const composite = extraHarfBuzz?.compositeLigatures.get(slot.productionName);
      if (composite) {
        materializeComposite(slot, composite);
      }
      continue;
    }

    const otGlyph = sourceGlyphs[match.sourceIndex];
    const isSpace = slot.productionName === 'space' || slot.unicode === 'U+0020';
    const { pathData: opentypePaths, openContours } = extractGlyphContours(otGlyph, coordScale);
    let extractedPaths = opentypePaths;
    let recoveredViaHarfBuzz = false;

    if (extractedPaths.length === 0 && !isSpace) {
      const hbDirect = extraHarfBuzz?.directPathsByGid.get(match.sourceIndex);
      if (hbDirect && hbDirect.length > 0) {
        extractedPaths = scalePathDataStrings(hbDirect, coordScale);
        recoveredViaHarfBuzz = true;
      } else {
        const composite = extraHarfBuzz?.compositeLigatures.get(slot.productionName);
        if (composite && materializeComposite(slot, composite)) {
          continue;
        }
      }
    }

    matchedSourceIndices.add(match.sourceIndex);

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

    let normalizedPathData = extractedPaths;
    let windingFixedFromTrueType = false;
    const slotWarnings: string[] = [];

    if (!recoveredViaHarfBuzz && openContours > 0) {
      slotWarnings.push(
        `Detected ${openContours} open contour${openContours === 1 ? '' : 's'} in source glyph "${otGlyph.name || match.sourceIndex}".`,
      );
    }

    let hasWindingIssues = false;
    if (normalizedPathData.length > 0) {
      const canonical = canonicalizeBinaryFontGlyphPaths(normalizedPathData);
      if (canonical.stats.fixedWindingCount > 0) {
        normalizedPathData = canonical.paths;
        if (outlineFormat === 'truetype') {
          windingFixedFromTrueType = true;
          truetypeWindingNormalized += 1;
        } else {
          cffWindingNormalized += 1;
        }
      }
      hasWindingIssues = canonical.report.hasWindingIssues;
      if (canonical.report.hasWindingIssues && canonical.report.issueMessage) {
        slotWarnings.push(canonical.report.issueMessage);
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
      openTypeFeature: slot.openTypeFeature ?? null,
      arabicName: slot.arabicName,
      transliteration: slot.transliteration,
      referenceDisplay: slot.referenceDisplay,
      baseUnicode: slot.baseUnicode,
      isDynamicAlternate: false,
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

  // Materialize dynamically discovered Arabic stylistic alternates (`salt` and `ss01`..`ss05`)
  for (const dyn of dynamicAlternateSpecs) {
    const otGlyph = sourceGlyphs[dyn.sourceIndex];
    if (!otGlyph) continue;

    const { pathData: opentypePaths, openContours } = extractGlyphContours(otGlyph, coordScale);
    let extractedPaths = opentypePaths;
    let recoveredViaHarfBuzz = false;
    if (extractedPaths.length === 0) {
      const hbDirect = extraHarfBuzz?.directPathsByGid.get(dyn.sourceIndex);
      if (hbDirect && hbDirect.length > 0) {
        extractedPaths = scalePathDataStrings(hbDirect, coordScale);
        recoveredViaHarfBuzz = true;
      }
    }
    if (extractedPaths.length === 0) continue;

    matchedSourceIndices.add(dyn.sourceIndex);

    let normalizedPathData = extractedPaths;
    let windingFixedFromTrueType = false;
    const slotWarnings: string[] = [];

    if (!recoveredViaHarfBuzz && openContours > 0) {
      slotWarnings.push(
        `Detected ${openContours} open contour${openContours === 1 ? '' : 's'} in source glyph "${otGlyph.name || dyn.sourceIndex}".`,
      );
    }

    const canonical = canonicalizeBinaryFontGlyphPaths(normalizedPathData);
    if (canonical.stats.fixedWindingCount > 0) {
      normalizedPathData = canonical.paths;
      if (outlineFormat === 'truetype') {
        windingFixedFromTrueType = true;
        truetypeWindingNormalized += 1;
      } else {
        cffWindingNormalized += 1;
      }
    }
    const hasWindingIssues = canonical.report.hasWindingIssues;
    if (canonical.report.hasWindingIssues && canonical.report.issueMessage) {
      slotWarnings.push(canonical.report.issueMessage);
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

    const tagSuffixAr = dyn.featureTag === 'salt' ? 'بديل' : dyn.featureTag.toUpperCase();
    const tagSuffixEn = dyn.featureTag === 'salt' ? 'Alt' : dyn.featureTag.toUpperCase();

    matchedGlyphs.push({
      productionName: dyn.productionName,
      baseChar: dyn.baseSlot.baseChar,
      category: 'alternates',
      form: dyn.baseSlot.form,
      unicode: null,
      openTypeFeature: dyn.featureTag,
      arabicName: `${dyn.baseSlot.arabicName} (${tagSuffixAr})`,
      transliteration: `${dyn.baseSlot.transliteration} ${tagSuffixEn}`,
      referenceDisplay: dyn.baseSlot.referenceDisplay,
      baseUnicode: dyn.baseSlot.baseUnicode ?? dyn.baseSlot.unicode,
      isDynamicAlternate: true,
      sourceGlyphIndex: dyn.sourceIndex,
      sourceGlyphName: otGlyph.name || `#${dyn.sourceIndex}`,
      matchMethod: 'gsub_alternate',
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

  if (matchedGlyphs.length === 0) {
    return emptyContext(
      createFailedFontInspection(
        filename,
        byteLength,
        [
          `No Arabic Unicode characters or Arabic GSUB/Presentation glyphs were found in "${filename}" (${totalSourceGlyphs} source glyphs inspected).`,
        ],
        warnings,
      ),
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

    const canonical = canonicalizeBinaryFontGlyphPaths(normalizedPathData);
    if (canonical.stats.fixedWindingCount > 0) {
      normalizedPathData = canonical.paths;
      if (outlineFormat === 'truetype') {
        windingFixedFromTrueType = true;
        truetypeWindingNormalized += 1;
      } else {
        cffWindingNormalized += 1;
      }
    }
    const hasWindingIssues = canonical.report.hasWindingIssues;
    if (canonical.report.hasWindingIssues && canonical.report.issueMessage) {
      slotWarnings.push(canonical.report.issueMessage);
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
  const unmappedSourceGlyphs: UnmappedSourceGlyphDescriptor[] = [];
  let unmappedSourceGlyphsCount = 0;
  for (let idx = 1; idx < totalSourceGlyphs; idx += 1) {
    if (!matchedSourceIndices.has(idx)) {
      unmappedSourceGlyphsCount += 1;
      const g = sourceGlyphs[idx];
      const gName = g.name || '';
      if (gName && sampleUnmappedNames.length < 10) {
        sampleUnmappedNames.push(gName);
      }
      const unicodes =
        Array.isArray(g.unicodes) && g.unicodes.length > 0
          ? g.unicodes.filter((cp) => cp > 0)
          : typeof g.unicode === 'number' && g.unicode > 0
            ? [g.unicode]
            : [];
      unmappedSourceGlyphs.push({
        glyphIndex: idx,
        name: gName,
        unicodes,
        contourCount: countGlyphContoursFast(g),
      });
    }
  }

  const importAudit = buildFontImportAudit({
    fullMasterInventory,
    matchedGlyphs,
    unmappedSourceGlyphs,
  });

  const { detectedCoverage, counts } = summarizeFontInspectionCoverageAndCounts(
    matchedGlyphs,
    truetypeWindingNormalized,
  );

  if (counts.positional === 0 && counts.nominal > 0) {
    warnings.push(
      'No GSUB positional rules (init/medi/fina) or Arabic Presentation Forms-B glyphs were found; positional slots remain empty for drawing.',
    );
  }

  const emptyMatchedGids = new Map<string, number>();
  for (const matched of matchedGlyphs) {
    if (!matched.isSpace && matched.normalizedPathData.length === 0) {
      emptyMatchedGids.set(matched.productionName, matched.sourceGlyphIndex);
    }
  }

  const missingProbeSlots = fullMasterInventory.filter((slot) => {
    if (slot.productionName === 'space' || slot.unicode === 'U+0020') return false;
    return !resolvedSource.has(slot.productionName) || emptyMatchedGids.has(slot.productionName);
  });
  const resolvedSourceIndices = new Map<string, number>();
  for (const [prodName, m] of resolvedSource.entries()) {
    resolvedSourceIndices.set(prodName, m.sourceIndex);
  }

  return {
    inspection: {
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
      importAudit,
    },
    sfntBytes: new Uint8Array(workingBuffer),
    unicodeToGlyphIndex,
    resolvedSourceIndices,
    emptyMatchedGids,
    missingProbeSlots,
    totalSourceGlyphs,
  };
}

/**
 * Asynchronously inspects `.otf`, `.ttf`, `.woff`, and Brotli-compressed `.woff2` font
 * binaries (`ArrayBuffer`), decompressing WOFF2 lazily, running static GSUB/Extension/
 * Presentation/Name matching, and falling back to a HarfBuzz WASM shaping & outline
 * recovery pass for any unmatched or zero-contour Arabic slots.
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

  let isWoff2 = false;
  let workingBuffer = arrayBuffer;

  if (isWoff2Magic(arrayBuffer)) {
    isWoff2 = true;
    try {
      const sfntBytes = await decodeWoff2ToSfnt(arrayBuffer);
      workingBuffer = sfntBytes.buffer.slice(
        sfntBytes.byteOffset,
        sfntBytes.byteOffset + sfntBytes.byteLength,
      ) as ArrayBuffer;
    } catch (err) {
      return createFailedFontInspection(filename, byteLength, [
        `Unable to decode WOFF2 binary "${filename}": ${
          err instanceof Error ? err.message : 'Corrupted or unsupported WOFF2 Brotli stream.'
        }`,
      ]);
    }
  }

  const firstPass = inspectFontBinaryInternal(workingBuffer, filename);
  let finalInspection = firstPass.inspection;

  if (
    finalInspection.ok &&
    firstPass.sfntBytes &&
    (firstPass.missingProbeSlots.length > 0 || firstPass.emptyMatchedGids.size > 0)
  ) {
    const hbResult = await resolveMissingArabicGlyphsViaHarfBuzz(
      firstPass.sfntBytes,
      firstPass.missingProbeSlots,
      firstPass.unicodeToGlyphIndex,
      firstPass.totalSourceGlyphs,
      firstPass.resolvedSourceIndices,
      firstPass.emptyMatchedGids,
    );
    if (
      hbResult.singleMatches.size > 0 ||
      hbResult.compositeLigatures.size > 0 ||
      hbResult.directPathsByGid.size > 0
    ) {
      finalInspection = inspectFontBinaryInternal(
        workingBuffer,
        filename,
        hbResult,
      ).inspection;
    }
  }

  if (!isWoff2) {
    return finalInspection;
  }

  if (!finalInspection.ok) {
    return {
      ...finalInspection,
      fileSizeBytes: byteLength,
    };
  }

  return {
    ...finalInspection,
    fileSizeBytes: byteLength,
    warnings: [
      'Decoded WOFF 2.0 (Brotli) container to SFNT before importing.',
      ...finalInspection.warnings,
    ],
  };
}
