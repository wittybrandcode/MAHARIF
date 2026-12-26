import type * as opentypeNamespace from 'opentype.js';
import type { ArabicLanguageSystemTag } from '../types';
import type { OpenTypeSubstitutionReadApi } from './fontImportTypes';

export interface GsubSingleRule {
  sub: number;
  by: number;
}

export interface GsubMultipleRule {
  sub: number;
  by: number[];
}

export interface GsubLigatureRule {
  sub: number[];
  by: number;
}

export interface GsubAlternateRule {
  sub: number;
  by: number[];
}

export interface GsubLocalizedSingleRule {
  languageTag: ArabicLanguageSystemTag;
  sub: number;
  by: number;
}

export interface GsubChainingContextRule {
  featureTag: string;
  /** Preceding glyph IDs in logical stream order (already un-reversed from OpenType backtrack order). */
  backtrack: number[];
  target: number;
  /** Following glyph IDs in logical stream order. */
  lookahead: number[];
  replacement: number;
}

export interface ExtractedAdvancedGsubBinaryRules {
  detectedFeatures: string[];
  localizedSingles: GsubLocalizedSingleRule[];
  ccmpSingles: GsubSingleRule[];
  ccmpDecompositions: GsubMultipleRule[];
  ccmpCompositions: GsubLigatureRule[];
  ligaturesByFeature: Array<{
    featureTag: 'rlig' | 'liga' | 'dlig' | 'clig';
    sub: number[];
    by: number;
  }>;
  contextualRules: GsubChainingContextRule[];
}

export interface ExtractedGsubFeatureRules {
  singles: GsubSingleRule[];
  ligatures: GsubLigatureRule[];
  alternates: GsubAlternateRule[];
  hasLookups: boolean;
}

interface RawCoverageTable {
  format?: number;
  glyphs?: number[];
  ranges?: Array<{ start: number; end: number }>;
}

interface RawLookupRecord {
  sequenceIndex?: number;
  lookupListIndex?: number;
}

interface RawContextualRule {
  lookupRecords?: RawLookupRecord[];
}

interface RawGsubSubtable {
  substFormat?: number;
  lookupType?: number;
  extension?: RawGsubSubtable;
  coverage?: RawCoverageTable;
  deltaGlyphId?: number;
  substitute?: number[];
  alternateSets?: number[][];
  ligatureSets?: Array<Array<{ ligGlyph: number; components: number[] }>>;
  ruleSets?: Array<RawContextualRule[] | null>;
  classSets?: Array<RawContextualRule[] | null>;
  chainRuleSets?: Array<RawContextualRule[] | null>;
  chainClassSet?: Array<RawContextualRule[] | null>;
  lookupRecords?: RawLookupRecord[];
}

interface RawGsubLookup {
  lookupType: number;
  subtables?: RawGsubSubtable[];
}

interface RawGsubFeatureRecord {
  tag: string;
  feature?: {
    lookupListIndexes?: number[];
  };
}

interface RawGsubLangSys {
  reqFeatureIndex?: number;
  featureIndexes?: number[];
}

interface RawGsubScriptRecord {
  tag: string;
  script?: {
    defaultLangSys?: RawGsubLangSys;
    langSysRecords?: Array<{ tag: string; langSys?: RawGsubLangSys }>;
  };
}

interface RawGsubTable {
  scripts?: RawGsubScriptRecord[];
  features?: RawGsubFeatureRecord[];
  lookups?: RawGsubLookup[];
}

function expandCoverageTable(coverage: RawCoverageTable | undefined): number[] {
  if (!coverage) return [];
  if (coverage.format === 1 && Array.isArray(coverage.glyphs)) {
    return coverage.glyphs;
  }
  if (coverage.format === 2 && Array.isArray(coverage.ranges)) {
    const out: number[] = [];
    for (const range of coverage.ranges) {
      if (
        typeof range?.start === 'number' &&
        typeof range?.end === 'number' &&
        range.end >= range.start &&
        range.end - range.start < 65536
      ) {
        for (let g = range.start; g <= range.end; g += 1) {
          out.push(g);
        }
      }
    }
    return out;
  }
  return [];
}

function collectNestedLookupIndexes(subtable: RawGsubSubtable): number[] {
  const indexes: number[] = [];
  const pushRecords = (records: RawLookupRecord[] | undefined) => {
    if (!Array.isArray(records)) return;
    for (const rec of records) {
      if (typeof rec?.lookupListIndex === 'number' && rec.lookupListIndex >= 0) {
        indexes.push(rec.lookupListIndex);
      }
    }
  };

  pushRecords(subtable.lookupRecords);

  const ruleLists = [
    subtable.ruleSets,
    subtable.classSets,
    subtable.chainRuleSets,
    subtable.chainClassSet,
  ];
  for (const list of ruleLists) {
    if (!Array.isArray(list)) continue;
    for (const ruleSet of list) {
      if (!Array.isArray(ruleSet)) continue;
      for (const rule of ruleSet) {
        pushRecords(rule?.lookupRecords);
      }
    }
  }

  return indexes;
}

function collectSubtableRules(
  lookupType: number,
  subtable: RawGsubSubtable | undefined,
  allLookups: RawGsubLookup[],
  visitedLookups: Set<number>,
  out: ExtractedGsubFeatureRules,
  depth = 0,
): void {
  if (!subtable || depth > 8) return;

  // LookupType 7: Extension Substitution (wraps another lookup type inside `.extension`)
  if (lookupType === 7) {
    if (typeof subtable.lookupType === 'number' && subtable.extension) {
      collectSubtableRules(
        subtable.lookupType,
        subtable.extension,
        allLookups,
        visitedLookups,
        out,
        depth + 1,
      );
    }
    return;
  }

  // LookupType 1: Single Substitution
  if (lookupType === 1) {
    const glyphs = expandCoverageTable(subtable.coverage);
    if (subtable.substFormat === 1 && typeof subtable.deltaGlyphId === 'number') {
      const delta = subtable.deltaGlyphId;
      for (const g of glyphs) {
        const target = (g + delta) & 0xffff;
        if (target > 0) {
          out.singles.push({ sub: g, by: target });
        }
      }
    } else if (Array.isArray(subtable.substitute)) {
      const len = Math.min(glyphs.length, subtable.substitute.length);
      for (let i = 0; i < len; i += 1) {
        out.singles.push({ sub: glyphs[i], by: subtable.substitute[i] });
      }
    }
    return;
  }

  // LookupType 3: Alternate Substitution
  if (lookupType === 3) {
    const glyphs = expandCoverageTable(subtable.coverage);
    if (Array.isArray(subtable.alternateSets)) {
      const len = Math.min(glyphs.length, subtable.alternateSets.length);
      for (let i = 0; i < len; i += 1) {
        const alts = subtable.alternateSets[i];
        if (Array.isArray(alts) && alts.length > 0) {
          out.alternates.push({ sub: glyphs[i], by: alts });
        }
      }
    }
    return;
  }

  // LookupType 4: Ligature Substitution
  if (lookupType === 4) {
    const glyphs = expandCoverageTable(subtable.coverage);
    if (Array.isArray(subtable.ligatureSets)) {
      const len = Math.min(glyphs.length, subtable.ligatureSets.length);
      for (let i = 0; i < len; i += 1) {
        const startGlyph = glyphs[i];
        const ligSet = subtable.ligatureSets[i];
        if (!Array.isArray(ligSet)) continue;
        for (const lig of ligSet) {
          if (typeof lig?.ligGlyph === 'number' && Array.isArray(lig?.components)) {
            out.ligatures.push({
              sub: [startGlyph, ...lig.components],
              by: lig.ligGlyph,
            });
          }
        }
      }
    }
    return;
  }

  // LookupType 5 & 6: Contextual & Chaining Contextual Substitution
  // Follow referenced lookupListIndexes so ligatures/singles triggered via contextual
  // rules (common in Glyphs/FontMake/Adobe Arabic fonts for `rlig`/`calt`/`ccmp`) are found.
  if (lookupType === 5 || lookupType === 6) {
    const nestedIndexes = collectNestedLookupIndexes(subtable);
    for (const nestedIdx of nestedIndexes) {
      collectLookupRulesByIndex(nestedIdx, allLookups, visitedLookups, out, depth + 1);
    }
  }
}

function collectLookupRulesByIndex(
  lookupIdx: number,
  allLookups: RawGsubLookup[],
  visitedLookups: Set<number>,
  out: ExtractedGsubFeatureRules,
  depth = 0,
): void {
  if (depth > 8 || visitedLookups.has(lookupIdx)) return;
  const lookup = allLookups[lookupIdx];
  if (!lookup || !Array.isArray(lookup.subtables)) return;
  visitedLookups.add(lookupIdx);
  out.hasLookups = true;
  for (const subtable of lookup.subtables) {
    collectSubtableRules(lookup.lookupType, subtable, allLookups, visitedLookups, out, depth);
  }
}

function collectFeatureLookupIndexesForPair(
  gsub: RawGsubTable,
  tag: string,
  scriptTag: string,
  languageTag: string,
): number[] {
  const scripts = gsub.scripts ?? [];
  const features = gsub.features ?? [];
  const scriptRec = scripts.find((s) => s.tag === scriptTag);
  if (!scriptRec?.script) return [];

  let langSys: RawGsubLangSys | undefined;
  if (languageTag === 'dflt') {
    langSys = scriptRec.script.defaultLangSys;
  } else {
    langSys = scriptRec.script.langSysRecords?.find((r) => r.tag === languageTag)?.langSys;
  }
  if (!langSys) return [];

  const candidateFeatureIndexes: number[] = [];
  if (
    typeof langSys.reqFeatureIndex === 'number' &&
    langSys.reqFeatureIndex !== 0xffff &&
    langSys.reqFeatureIndex >= 0
  ) {
    candidateFeatureIndexes.push(langSys.reqFeatureIndex);
  }
  if (Array.isArray(langSys.featureIndexes)) {
    for (const fi of langSys.featureIndexes) {
      if (typeof fi === 'number' && fi >= 0) {
        candidateFeatureIndexes.push(fi);
      }
    }
  }

  const lookupIndexes: number[] = [];
  for (const fi of candidateFeatureIndexes) {
    const featRec = features[fi];
    if (featRec?.tag === tag && Array.isArray(featRec.feature?.lookupListIndexes)) {
      for (const li of featRec.feature.lookupListIndexes) {
        if (typeof li === 'number' && li >= 0) {
          lookupIndexes.push(li);
        }
      }
    }
  }

  return lookupIndexes;
}

/**
 * Extracts GSUB single, ligature, and alternate rules for a feature tag across all
 * relevant script/language systems, properly unwrapping `LookupType 7` (Extension
 * Substitution) and following nested lookups inside `LookupType 5/6` (Contextual /
 * Chaining Contextual) subtables—which `opentype.js`'s built-in `getSingle`/`getLigatures`
 * helpers silently omit.
 */
export function extractGsubFeatureRules(
  font: opentypeNamespace.Font,
  tag: string,
  scriptLangPairs: Array<{ script: string; language: string }>,
): ExtractedGsubFeatureRules {
  const out: ExtractedGsubFeatureRules = {
    singles: [],
    ligatures: [],
    alternates: [],
    hasLookups: false,
  };

  const gsub = (font.tables as unknown as { gsub?: RawGsubTable })?.gsub;
  if (gsub && Array.isArray(gsub.lookups) && Array.isArray(gsub.features)) {
    const visitedLookups = new Set<number>();
    let matchedViaLangSys = false;

    for (const { script, language } of scriptLangPairs) {
      const lookupIndexes = collectFeatureLookupIndexesForPair(gsub, tag, script, language);
      if (lookupIndexes.length > 0) {
        matchedViaLangSys = true;
        for (const lookupIdx of lookupIndexes) {
          collectLookupRulesByIndex(lookupIdx, gsub.lookups, visitedLookups, out);
        }
      }
    }

    // Fallback: if a font registers the feature record without linking `arab`/`DFLT` cleanly,
    // still scan matching top-level feature records so rules aren't lost.
    if (!matchedViaLangSys) {
      for (const featRec of gsub.features) {
        if (featRec?.tag === tag && Array.isArray(featRec.feature?.lookupListIndexes)) {
          for (const lookupIdx of featRec.feature.lookupListIndexes) {
            collectLookupRulesByIndex(lookupIdx, gsub.lookups, visitedLookups, out);
          }
        }
      }
    }

    if (out.hasLookups) {
      return out;
    }
  }

  // Fallback to opentype.js helper API for synthetic/mock Font instances without raw `tables.gsub`
  const substitution = font.substitution as unknown as OpenTypeSubstitutionReadApi | undefined;
  if (!substitution) return out;

  for (const { script, language } of scriptLangPairs) {
    try {
      const singles = substitution.getSingle(tag, script, language) ?? [];
      if (singles.length > 0) {
        out.hasLookups = true;
        out.singles.push(...singles);
      }
    } catch {
      // Ignore missing script/feature pair
    }
    try {
      const ligs = substitution.getLigatures(tag, script, language) ?? [];
      if (ligs.length > 0) {
        out.hasLookups = true;
        out.ligatures.push(...ligs);
      }
    } catch {
      // Ignore missing script/feature pair
    }
    try {
      const alts = substitution.getAlternates(tag, script, language) ?? [];
      if (alts.length > 0) {
        out.hasLookups = true;
        out.alternates.push(...alts);
      }
    } catch {
      // Ignore missing script/feature pair
    }
  }

  return out;
}

export { extractAdvancedGsubRulesFromSfnt } from './advancedGsubExtractor';
