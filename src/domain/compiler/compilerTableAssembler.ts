import {
  buildAdvancedGsubTable,
  buildGaspTable,
  buildGdefTable,
  buildGposTable,
  buildKernTable,
  convertCffSfntToTrueTypeSfnt,
  packageWoff1,
  parseSfntContainer,
  patchCommercialMetadataInNameTable,
  rebuildSfntWithTables,
  type CompiledKernPair,
  type GdefGlyphClassification,
  type TrueTypeGlyphInput,
} from '../sfntTableWriters';
import { patchOs2AndHeadTables } from '../sfnt/os2AndHeadPatcher';
import type { FontProject, GlyphDefinition, KerningPair } from '../types';
import { collectGsubRules, type CollectedGsubRules } from './compilerGsubCollector';

export { collectGsubRules, type CollectedGsubRules };

export interface LocalFontGposSummary {
  features: string[];
  lookupCount: number;
  kernPairCount: number;
  kernClassPairCount: number;
  markBaseCount: number;
  markMarkCount: number;
  mkmkCount: number;
  cursCount: number;
}

export function expandLegacyKernPairs(
  project: FontProject,
  glyphIdByName: Map<string, number>,
): CompiledKernPair[] {
  const classMap = new Map<string, string[]>();
  for (const cls of project.kerningClasses ?? []) {
    const tag = cls.name.startsWith('@') ? cls.name : `@${cls.name}`;
    classMap.set(tag, cls.members);
  }

  const resolvedMap = new Map<string, CompiledKernPair>();
  const setOrClearPair = (rightName: string, leftName: string, value: number) => {
    const rId = glyphIdByName.get(rightName);
    const lId = glyphIdByName.get(leftName);
    if (!rId || !lId) return;
    const key = `${rId}:${lId}`;
    if (value === 0) {
      resolvedMap.delete(key);
      return;
    }
    if (!resolvedMap.has(key) && resolvedMap.size >= 8000) return;
    resolvedMap.set(key, { rightGlyphId: rId, leftGlyphId: lId, value });
  };

  const pairs = project.kerningPairs ?? [];
  const tier1: KerningPair[] = [];
  const tier2: KerningPair[] = [];
  const tier3: KerningPair[] = [];
  const tier4: KerningPair[] = [];

  for (const pair of pairs) {
    const rCls = pair.rightGlyph.startsWith('@');
    const lCls = pair.leftGlyph.startsWith('@');
    if (!rCls && !lCls) tier1.push(pair);
    else if (!rCls && lCls) tier2.push(pair);
    else if (rCls && !lCls) tier3.push(pair);
    else tier4.push(pair);
  }

  const expandTier = (tierPairs: KerningPair[], reverseForFirstMatch: boolean) => {
    const list = reverseForFirstMatch ? [...tierPairs].reverse() : tierPairs;
    for (const pair of list) {
      const rights = pair.rightGlyph.startsWith('@')
        ? (classMap.get(pair.rightGlyph) ?? [])
        : [pair.rightGlyph];
      const lefts = pair.leftGlyph.startsWith('@')
        ? (classMap.get(pair.leftGlyph) ?? [])
        : [pair.leftGlyph];
      for (const r of rights) {
        for (const l of lefts) {
          setOrClearPair(r, l, pair.value);
        }
      }
    }
  };

  // Apply ascending precedence: Tier 4 (@class+@class) < Tier 3 (@class+exact) < Tier 2 (exact+@class) < Tier 1 (exact+exact)
  expandTier(tier4, true);
  expandTier(tier3, true);
  expandTier(tier2, true);
  expandTier(tier1, false);

  return Array.from(resolvedMap.values());
}

export interface AssembledSfntOutput {
  finalBytes: Uint8Array;
  arrayBuffer: ArrayBuffer;
  tables: string[];
  gposSummary: LocalFontGposSummary;
  hasGdef: boolean;
  hasGpos: boolean;
  hasLegacyKern: boolean;
  limitations: string[];
}

export function assembleAndFinalizeSfnt(params: {
  baseSfntBytes: Uint8Array<ArrayBuffer>;
  project: FontProject;
  ascender: number;
  descender: number;
  format: 'otf' | 'ttf' | 'woff';
  woffFlavor: 'ttf' | 'otf';
  includeGdef: boolean;
  includeGpos: boolean;
  includeLegacyKern: boolean;
  enableScreenHinting?: boolean;
  exportedEntries: Array<{ glyphId: number; glyph: GlyphDefinition }>;
  glyphIndexByName: Map<string, number>;
  seenCodePoints: Set<number>;
  ttfGlyphInputs: TrueTypeGlyphInput[];
  gsubRules: CollectedGsubRules;
}): AssembledSfntOutput {
  const {
    project,
    ascender,
    descender,
    format,
    woffFlavor,
    includeGdef,
    includeGpos,
    includeLegacyKern,
    enableScreenHinting = true,
    exportedEntries,
    glyphIndexByName,
    seenCodePoints,
    ttfGlyphInputs,
    gsubRules,
  } = params;
  const sc = project.shapingConfig;
  let sfntBytes = params.baseSfntBytes;

  // Build binary GSUB v1.0, GDEF, GPOS, and legacy kern
  const upsertTables: Record<string, Uint8Array> = {};
  const advancedGsub = buildAdvancedGsubTable({
    singles: gsubRules.gsubSingles,
    localizedSingles: gsubRules.gsubLocalizedSingles,
    multiples: gsubRules.gsubMultiples,
    alternates: gsubRules.gsubAlternates,
    ligatures: gsubRules.gsubLigatures,
    contextual: gsubRules.gsubContextual,
  });
  if (advancedGsub) {
    upsertTables.GSUB = advancedGsub;
  }

  let hasGdef = false;
  if (includeGdef) {
    const gdefClassifications: GdefGlyphClassification[] = exportedEntries
      .filter((e) => e.glyph.productionName !== 'space')
      .map((e) => ({
        glyphId: e.glyphId,
        glyphClass:
          e.glyph.category === 'diacritics' || e.glyph.form === 'mark'
            ? 3
            : e.glyph.category === 'ligatures'
              ? 2
              : 1,
      }));
    if (gdefClassifications.length > 0) {
      upsertTables.GDEF = buildGdefTable(gdefClassifications);
      hasGdef = true;
    }
  }

  let gposSummary: LocalFontGposSummary = {
    features: [],
    lookupCount: 0,
    kernPairCount: 0,
    kernClassPairCount: 0,
    markBaseCount: 0,
    markMarkCount: 0,
    mkmkCount: 0,
    cursCount: 0,
  };
  let hasGpos = false;
  if (includeGpos) {
    const gposStats = buildGposTable({
      glyphEntries: exportedEntries,
      glyphIdByName: glyphIndexByName,
      kerningPairs: project.kerningPairs ?? [],
      kerningClasses: project.kerningClasses ?? [],
      enableMarkToBase: sc.enableMarkToBase,
      enableMarkToMark: sc.enableMarkToMark,
      enableCursiveAttachment: sc.enableCursiveAttachment,
    });
    if (gposStats.tableBytes) {
      upsertTables.GPOS = gposStats.tableBytes;
      hasGpos = true;
      gposSummary = {
        features: gposStats.features,
        lookupCount: gposStats.lookupCount,
        kernPairCount: gposStats.kernPairCount,
        kernClassPairCount: gposStats.kernClassPairCount,
        markBaseCount: gposStats.markBaseCount,
        markMarkCount: gposStats.markMarkCount,
        mkmkCount: gposStats.mkmkCount,
        cursCount: gposStats.cursCount,
      };
    }
  }

  let hasLegacyKern = false;
  if (includeLegacyKern && (project.kerningPairs?.length ?? 0) > 0) {
    const expandedPairs = expandLegacyKernPairs(project, glyphIndexByName);
    const kernBytes = buildKernTable(expandedPairs);
    if (kernBytes) {
      upsertTables.kern = kernBytes;
      hasLegacyKern = true;
    }
  }

  // Emit OpenType `gasp` v1 ClearType symmetric smoothing table for crisp small-size screen rendering
  if (enableScreenHinting) {
    upsertTables.gasp = buildGaspTable();
  }

  // Patch commercial foundry metadata records (NameIDs 0, 7–14, 16, 17, 19) into OpenType `name` table
  const baseParsedForName = parseSfntContainer(sfntBytes);
  const existingNameTable = baseParsedForName.tables.get('name');
  if (existingNameTable) {
    upsertTables.name = patchCommercialMetadataInNameTable(existingNameTable, project.metadata);
  }

  if (Object.keys(upsertTables).length > 0) {
    sfntBytes = new Uint8Array(rebuildSfntWithTables(sfntBytes, { upsert: upsertTables }));
  }

  // Harden OS/2 (usWeightClass, usWidthClass, fsType, achVendID, fsSelection + USE_TYPO_METRICS,
  // ulUnicodeRange/CodePageRange, sxHeight/sCapHeight, Win mark bounds), hhea, head, and post
  sfntBytes = new Uint8Array(
    patchOs2AndHeadTables(sfntBytes, {
      styleName: project.metadata.styleName,
      version: project.metadata.version,
      ascender,
      descender,
      topMarkMaxY: project.metrics.topMarkZoneTop,
      bottomMarkMinY: project.metrics.bottomMarkZoneBottom,
      xHeight: project.metrics.xHeight,
      capHeight: project.metrics.capHeight,
      codePoints: seenCodePoints,
      vendorId: project.metadata.vendorId,
      weightClassOverride: project.metadata.weightClassOverride,
      widthClass: project.metadata.widthClass,
      embeddingPermission: project.metadata.embeddingPermission,
      italicAngle: project.metadata.italicAngle,
      underlinePosition: project.metadata.underlinePosition,
      underlineThickness: project.metadata.underlineThickness,
    }),
  );

  // Convert CFF SFNT to TrueType SFNT when compiling `.ttf` or `.woff` (with TTF flavor)
  const targetSfntMode: 'otf' | 'ttf' =
    format === 'ttf' || (format === 'woff' && woffFlavor === 'ttf') ? 'ttf' : 'otf';
  if (targetSfntMode === 'ttf') {
    sfntBytes = new Uint8Array(convertCffSfntToTrueTypeSfnt(sfntBytes, ttfGlyphInputs));
  }

  const parsedFinalSfnt = parseSfntContainer(sfntBytes);
  const tables = Array.from(parsedFinalSfnt.tables.keys());

  const finalBytes = format === 'woff' ? packageWoff1(sfntBytes) : sfntBytes;
  const arrayBuffer = finalBytes.buffer.slice(
    finalBytes.byteOffset,
    finalBytes.byteOffset + finalBytes.byteLength,
  ) as ArrayBuffer;

  const limitations: string[] = [];
  if (!hasGpos && (project.kerningPairs.length > 0 || sc.enableMarkToBase)) {
    limitations.push(
      'No GPOS lookups were emitted because matching kerning pairs or mark/base anchors have not been placed yet.',
    );
  }

  return {
    finalBytes,
    arrayBuffer,
    tables,
    gposSummary,
    hasGdef,
    hasGpos,
    hasLegacyKern,
    limitations,
  };
}
