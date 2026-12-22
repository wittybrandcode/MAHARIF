import {
  BinaryWriter,
  buildCoverageFormat1,
  compareAsciiTags,
} from './sfntContainer';

// ---------------------------------------------------------------------------
// OpenType GSUB v1.0 Binary Table Builder
// Supports:
// - LookupType 1 Format 2 (SingleSubst)
// - LookupType 4 Format 1 (LigatureSubst, longest match first)
// - LookupType 6 Format 3 (ChainContextSubst Coverage-based with IgnoreMarks)
// ---------------------------------------------------------------------------

export const GSUB_IGNORE_MARKS_FLAG = 0x0008;

export const ARABIC_GSUB_EXECUTION_ORDER: readonly string[] = [
  'isol',
  'init',
  'medi',
  'fina',
  'rlig',
  'calt',
  'liga',
  'dlig',
  'ss01',
  'ss02',
  'ss03',
  'ss04',
  'ss05',
  'salt',
];

export interface GsubSingleRuleInput {
  feature: string;
  sub: number;
  by: number;
}

export interface GsubLigatureRuleInput {
  feature: string;
  sub: number[];
  by: number;
}

export interface GsubContextualRuleInput {
  feature: string;
  /** Logical stream order of preceding glyph IDs (writer reverses per OpenType spec). */
  backtrack: number[];
  /** Optional class-level backtrack coverages (each position is an array of glyph IDs). */
  backtrackSets?: number[][];
  /** Target glyph ID to be substituted (or ignored when `ignore: true`) at sequenceIndex = 0. */
  target: number;
  /** Logical stream order of following glyph IDs. */
  lookahead: number[];
  /** Optional class-level lookahead coverages (each position is an array of glyph IDs). */
  lookaheadSets?: number[][];
  /** Replacement glyph ID applied via helper LookupType 1 (ignored when `ignore: true`). */
  replacement: number;
  /** When true, emits a LookupType 6 Format 3 subtable with substCount = 0 (`ignore sub`). */
  ignore?: boolean;
}

export interface BuildAdvancedGsubInput {
  singles?: GsubSingleRuleInput[];
  ligatures?: GsubLigatureRuleInput[];
  contextual?: GsubContextualRuleInput[];
  /** Default LookupFlag for emitted lookups (defaults to 0x0008 = IgnoreMarks). */
  lookupFlag?: number;
}

interface BuiltLookupSpec {
  lookupType: number;
  lookupFlag: number;
  subtables: Uint8Array[];
}

function buildSingleSubstFormat2Subtable(
  rules: Array<{ sub: number; by: number }>,
): Uint8Array | null {
  const dedup = new Map<number, number>();
  for (const r of rules) {
    if (r.sub <= 0 || r.by <= 0) continue;
    if (!dedup.has(r.sub)) {
      dedup.set(r.sub, r.by);
    }
  }
  if (dedup.size === 0) return null;

  const sortedGids = Array.from(dedup.keys()).sort((a, b) => a - b);
  const coverage = buildCoverageFormat1(sortedGids);
  const headerLen = 6 + sortedGids.length * 2;

  const w = new BinaryWriter(headerLen + coverage.length);
  w.writeUint16(2); // SubstFormat 2
  w.writeUint16(headerLen); // CoverageOffset
  w.writeUint16(sortedGids.length); // GlyphCount
  for (const gid of sortedGids) {
    w.writeUint16(dedup.get(gid)!);
  }
  w.writeBytes(coverage);
  return w.toUint8Array();
}

function buildLigatureSubstFormat1Subtable(
  rules: Array<{ sub: number[]; by: number }>,
): Uint8Array | null {
  const grouped = new Map<number, Array<{ sub: number[]; by: number }>>();
  const seenKeys = new Set<string>();

  for (const r of rules) {
    if (r.sub.length < 2 || r.by <= 0 || r.sub.some((gid) => gid <= 0)) continue;
    const key = `${r.sub.join(',')}:${r.by}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const first = r.sub[0];
    const bucket = grouped.get(first);
    if (bucket) {
      bucket.push(r);
    } else {
      grouped.set(first, [r]);
    }
  }

  if (grouped.size === 0) return null;

  const sortedFirstGids = Array.from(grouped.keys()).sort((a, b) => a - b);
  const coverage = buildCoverageFormat1(sortedFirstGids);

  const ligatureSetTables: Uint8Array[] = sortedFirstGids.map((firstGid) => {
    const bucket = grouped.get(firstGid)!;
    // OpenType requires longest-first match within each LigatureSet
    bucket.sort((a, b) => b.sub.length - a.sub.length);

    const ligatureTables = bucket.map((entry) => {
      const lw = new BinaryWriter(4 + (entry.sub.length - 1) * 2);
      lw.writeUint16(entry.by); // LigGlyph
      lw.writeUint16(entry.sub.length); // CompCount
      for (let i = 1; i < entry.sub.length; i += 1) {
        lw.writeUint16(entry.sub[i]);
      }
      return lw.toUint8Array();
    });

    const setHeaderLen = 2 + ligatureTables.length * 2;
    const totalSetSize =
      setHeaderLen + ligatureTables.reduce((sum, t) => sum + t.length, 0);
    const sw = new BinaryWriter(totalSetSize);
    sw.writeUint16(ligatureTables.length); // LigatureCount
    let curRel = setHeaderLen;
    for (const tbl of ligatureTables) {
      sw.writeUint16(curRel);
      curRel += tbl.length;
    }
    for (const tbl of ligatureTables) {
      sw.writeBytes(tbl);
    }
    return sw.toUint8Array();
  });

  const subtableHeaderLen = 6 + sortedFirstGids.length * 2;
  const coverageOffset = subtableHeaderLen;
  let curSetOff = coverageOffset + coverage.length;

  const totalSize =
    curSetOff + ligatureSetTables.reduce((sum, t) => sum + t.length, 0);
  const w = new BinaryWriter(totalSize);
  w.writeUint16(1); // SubstFormat 1
  w.writeUint16(coverageOffset);
  w.writeUint16(sortedFirstGids.length); // LigSetCount
  for (const setBytes of ligatureSetTables) {
    w.writeUint16(curSetOff);
    curSetOff += setBytes.length;
  }
  w.writeBytes(coverage);
  for (const setBytes of ligatureSetTables) {
    w.writeBytes(setBytes);
  }
  return w.toUint8Array();
}

function buildChainContextSubstFormat3Subtable(params: {
  backtrackSetsLogical: number[][];
  targetGid: number;
  lookaheadSetsLogical: number[][];
  helperLookupIndex: number | null;
}): Uint8Array {
  // OpenType ChainContextSubstFormat3 requires backtrack coverages in reverse order
  // so index 0 is the glyph/class immediately preceding the input sequence.
  const toSortedUnique = (gids: number[]): number[] =>
    Array.from(new Set(gids.filter((g) => g > 0))).sort((a, b) => a - b);

  const backtrackCoverages = [...params.backtrackSetsLogical]
    .reverse()
    .map((gids) => buildCoverageFormat1(toSortedUnique(gids)));
  const inputCoverages = [buildCoverageFormat1([params.targetGid])];
  const lookaheadCoverages = params.lookaheadSetsLogical.map((gids) =>
    buildCoverageFormat1(toSortedUnique(gids)),
  );

  const bCount = backtrackCoverages.length;
  const iCount = inputCoverages.length;
  const lCount = lookaheadCoverages.length;
  const substCount = params.helperLookupIndex === null ? 0 : 1;

  const headerLen =
    2 + // substFormat
    2 + bCount * 2 +
    2 + iCount * 2 +
    2 + lCount * 2 +
    2 + substCount * 4;

  const allCoverages = [
    ...backtrackCoverages,
    ...inputCoverages,
    ...lookaheadCoverages,
  ];
  const totalBytes =
    headerLen + allCoverages.reduce((sum, cov) => sum + cov.length, 0);

  const w = new BinaryWriter(totalBytes);
  w.writeUint16(3); // SubstFormat = 3 (Coverage-based)

  let curCovOff = headerLen;
  w.writeUint16(bCount);
  for (const cov of backtrackCoverages) {
    w.writeUint16(curCovOff);
    curCovOff += cov.length;
  }

  w.writeUint16(iCount);
  for (const cov of inputCoverages) {
    w.writeUint16(curCovOff);
    curCovOff += cov.length;
  }

  w.writeUint16(lCount);
  for (const cov of lookaheadCoverages) {
    w.writeUint16(curCovOff);
    curCovOff += cov.length;
  }

  w.writeUint16(substCount);
  if (params.helperLookupIndex !== null) {
    w.writeUint16(0); // SequenceIndex = 0
    w.writeUint16(params.helperLookupIndex);
  }

  for (const cov of allCoverages) {
    w.writeBytes(cov);
  }

  return w.toUint8Array();
}

function buildLookupBytes(spec: BuiltLookupSpec): Uint8Array {
  const headerLen = 6 + spec.subtables.length * 2;
  const totalBytes =
    headerLen + spec.subtables.reduce((sum, st) => sum + st.length, 0);
  const w = new BinaryWriter(totalBytes);
  w.writeUint16(spec.lookupType);
  w.writeUint16(spec.lookupFlag);
  w.writeUint16(spec.subtables.length);
  let curOff = headerLen;
  for (const st of spec.subtables) {
    w.writeUint16(curOff);
    curOff += st.length;
  }
  for (const st of spec.subtables) {
    w.writeBytes(st);
  }
  return w.toUint8Array();
}

function buildScriptListBytes(featureCount: number): Uint8Array {
  // Emit strictly ASCII-sorted scripts: 'DFLT' then 'arab'
  const tags = ['DFLT', 'arab'];
  const langSysBytes = (() => {
    const lw = new BinaryWriter(6 + featureCount * 2);
    lw.writeUint16(0); // LookupOrderOffset (NULL)
    lw.writeUint16(0xffff); // ReqFeatureIndex (none)
    lw.writeUint16(featureCount);
    for (let i = 0; i < featureCount; i += 1) {
      lw.writeUint16(i);
    }
    return lw.toUint8Array();
  })();

  const scriptTables = tags.map(() => {
    const sw = new BinaryWriter(4 + langSysBytes.length);
    sw.writeUint16(4); // DefaultLangSysOffset = immediately after Script header
    sw.writeUint16(0); // LangSysCount
    sw.writeBytes(langSysBytes);
    return sw.toUint8Array();
  });

  const headerLen = 2 + tags.length * 6;
  const totalBytes =
    headerLen + scriptTables.reduce((sum, st) => sum + st.length, 0);
  const w = new BinaryWriter(totalBytes);
  w.writeUint16(tags.length);
  let curOff = headerLen;
  for (let i = 0; i < tags.length; i += 1) {
    w.writeTag(tags[i]);
    w.writeUint16(curOff);
    curOff += scriptTables[i].length;
  }
  for (const st of scriptTables) {
    w.writeBytes(st);
  }
  return w.toUint8Array();
}

function buildFeatureListBytes(
  features: Array<{ tag: string; lookupIndices: number[] }>,
): Uint8Array {
  const sorted = [...features].sort((a, b) => compareAsciiTags(a.tag, b.tag));
  const featureTables = sorted.map((f) => {
    const fw = new BinaryWriter(4 + f.lookupIndices.length * 2);
    fw.writeUint16(0); // FeatureParamsOffset (NULL)
    fw.writeUint16(f.lookupIndices.length);
    for (const lkIdx of f.lookupIndices) {
      fw.writeUint16(lkIdx);
    }
    return fw.toUint8Array();
  });

  const headerLen = 2 + sorted.length * 6;
  const totalBytes =
    headerLen + featureTables.reduce((sum, ft) => sum + ft.length, 0);
  const w = new BinaryWriter(totalBytes);
  w.writeUint16(sorted.length);
  let curOff = headerLen;
  for (let i = 0; i < sorted.length; i += 1) {
    w.writeTag(sorted[i].tag);
    w.writeUint16(curOff);
    curOff += featureTables[i].length;
  }
  for (const ft of featureTables) {
    w.writeBytes(ft);
  }
  return w.toUint8Array();
}

function buildLookupListBytes(lookups: BuiltLookupSpec[]): Uint8Array {
  const lookupBytesList = lookups.map(buildLookupBytes);
  const headerLen = 2 + lookupBytesList.length * 2;
  const totalBytes =
    headerLen + lookupBytesList.reduce((sum, b) => sum + b.length, 0);
  const w = new BinaryWriter(totalBytes);
  w.writeUint16(lookupBytesList.length);
  let curOff = headerLen;
  for (const b of lookupBytesList) {
    w.writeUint16(curOff);
    curOff += b.length;
  }
  for (const b of lookupBytesList) {
    w.writeBytes(b);
  }
  return w.toUint8Array();
}

function featureExecutionRank(tag: string): number {
  const idx = ARABIC_GSUB_EXECUTION_ORDER.indexOf(tag);
  return idx >= 0 ? idx : ARABIC_GSUB_EXECUTION_ORDER.length;
}

/**
 * Builds a complete OpenType `GSUB v1.0` binary table supporting Arabic
 * positional/ligature/contextual features (`isol`, `init`, `medi`, `fina`, `rlig`,
 * `calt`, `liga`, `dlig`, `ss01`..`ss05`, `salt`) with `IgnoreMarks (0x0008)`
 * and both `DFLT` and `arab` ScriptList records.
 */
export function buildAdvancedGsubTable(
  input: BuildAdvancedGsubInput,
): Uint8Array | null {
  const lookupFlag = input.lookupFlag ?? GSUB_IGNORE_MARKS_FLAG;

  const singlesByFeature = new Map<string, Array<{ sub: number; by: number }>>();
  const ligaturesByFeature = new Map<string, Array<{ sub: number[]; by: number }>>();
  const contextualByFeature = new Map<string, GsubContextualRuleInput[]>();

  for (const s of input.singles ?? []) {
    if (s.feature.length !== 4 || s.sub <= 0 || s.by <= 0) continue;
    const list = singlesByFeature.get(s.feature);
    if (list) list.push({ sub: s.sub, by: s.by });
    else singlesByFeature.set(s.feature, [{ sub: s.sub, by: s.by }]);
  }

  for (const l of input.ligatures ?? []) {
    if (
      l.feature.length !== 4 ||
      l.sub.length < 2 ||
      l.by <= 0 ||
      l.sub.some((gid) => gid <= 0)
    ) {
      continue;
    }
    const list = ligaturesByFeature.get(l.feature);
    if (list) list.push({ sub: [...l.sub], by: l.by });
    else ligaturesByFeature.set(l.feature, [{ sub: [...l.sub], by: l.by }]);
  }

  for (const c of input.contextual ?? []) {
    const bSets = c.backtrackSets ?? c.backtrack.map((gid) => [gid]);
    const lSets = c.lookaheadSets ?? c.lookahead.map((gid) => [gid]);
    const isIgnore = Boolean(c.ignore);
    if (
      c.feature.length !== 4 ||
      c.target <= 0 ||
      (!isIgnore && c.replacement <= 0) ||
      bSets.some((set) => set.length === 0 || set.some((gid) => gid <= 0)) ||
      lSets.some((set) => set.length === 0 || set.some((gid) => gid <= 0))
    ) {
      continue;
    }
    // Non-ignore rules with empty backtrack and empty lookahead compile directly to LookupType 1
    if (!isIgnore && bSets.length === 0 && lSets.length === 0) {
      const list = singlesByFeature.get(c.feature);
      if (list) list.push({ sub: c.target, by: c.replacement });
      else singlesByFeature.set(c.feature, [{ sub: c.target, by: c.replacement }]);
      continue;
    }
    const list = contextualByFeature.get(c.feature);
    if (list) list.push(c);
    else contextualByFeature.set(c.feature, [c]);
  }

  const allFeatureTags = Array.from(
    new Set([
      ...singlesByFeature.keys(),
      ...ligaturesByFeature.keys(),
      ...contextualByFeature.keys(),
    ]),
  ).sort((a, b) => {
    const rankDiff = featureExecutionRank(a) - featureExecutionRank(b);
    return rankDiff !== 0 ? rankDiff : compareAsciiTags(a, b);
  });

  if (allFeatureTags.length === 0) return null;

  // Build ordered lookups first, tracking helper lookups needed by LookupType 6 Format 3.
  const mainLookups: BuiltLookupSpec[] = [];
  const featureLookupMap = new Map<string, number[]>();

  // Temporary pending contextual records store a callback or spec until helper index is known.
  interface PendingContextEntry {
    feature: string;
    rules: GsubContextualRuleInput[];
    lookupSlot: number;
  }
  const pendingContextualLookups: PendingContextEntry[] = [];

  for (const tag of allFeatureTags) {
    const indices: number[] = [];

    const ctxRules = contextualByFeature.get(tag);
    if (ctxRules && ctxRules.length > 0) {
      // Place `ignore sub` guards first, then more specific contextual matches before shorter ones
      const sortedCtx = [...ctxRules].sort((a, b) => {
        const aIgnore = a.ignore ? 1 : 0;
        const bIgnore = b.ignore ? 1 : 0;
        if (aIgnore !== bIgnore) return bIgnore - aIgnore;
        const aSpec =
          (a.backtrackSets?.length ?? a.backtrack.length) +
          (a.lookaheadSets?.length ?? a.lookahead.length);
        const bSpec =
          (b.backtrackSets?.length ?? b.backtrack.length) +
          (b.lookaheadSets?.length ?? b.lookahead.length);
        return bSpec - aSpec;
      });
      const lookupSlot = mainLookups.length;
      mainLookups.push({
        lookupType: 6,
        lookupFlag,
        subtables: [], // Populated once helper indices are allocated at the tail
      });
      indices.push(lookupSlot);
      pendingContextualLookups.push({
        feature: tag,
        rules: sortedCtx,
        lookupSlot,
      });
    }

    const ligRules = ligaturesByFeature.get(tag);
    if (ligRules && ligRules.length > 0) {
      const ligSub = buildLigatureSubstFormat1Subtable(ligRules);
      if (ligSub) {
        indices.push(mainLookups.length);
        mainLookups.push({
          lookupType: 4,
          lookupFlag,
          subtables: [ligSub],
        });
      }
    }

    const singleRules = singlesByFeature.get(tag);
    if (singleRules && singleRules.length > 0) {
      const singleSub = buildSingleSubstFormat2Subtable(singleRules);
      if (singleSub) {
        indices.push(mainLookups.length);
        mainLookups.push({
          lookupType: 1,
          lookupFlag,
          subtables: [singleSub],
        });
      }
    }

    if (indices.length > 0) {
      featureLookupMap.set(tag, indices);
    }
  }

  if (featureLookupMap.size === 0) return null;

  // Allocate helper LookupType 1 lookups at the tail of LookupList (not linked to any Feature)
  const helperIndexByPair = new Map<string, number>();
  const helperLookups: BuiltLookupSpec[] = [];

  const getOrCreateHelperLookupIndex = (sub: number, by: number): number => {
    const key = `${sub}:${by}`;
    const existing = helperIndexByPair.get(key);
    if (existing !== undefined) return existing;

    const idx = mainLookups.length + helperLookups.length;
    const subtable = buildSingleSubstFormat2Subtable([{ sub, by }]);
    if (!subtable) {
      throw new Error(`Invalid helper single substitution ${sub} -> ${by}`);
    }
    helperLookups.push({
      lookupType: 1,
      lookupFlag,
      subtables: [subtable],
    });
    helperIndexByPair.set(key, idx);
    return idx;
  };

  for (const pending of pendingContextualLookups) {
    const subtables = pending.rules.map((rule) => {
      const backtrackSetsLogical =
        rule.backtrackSets ?? rule.backtrack.map((gid) => [gid]);
      const lookaheadSetsLogical =
        rule.lookaheadSets ?? rule.lookahead.map((gid) => [gid]);
      const helperLookupIndex = rule.ignore
        ? null
        : getOrCreateHelperLookupIndex(rule.target, rule.replacement);
      return buildChainContextSubstFormat3Subtable({
        backtrackSetsLogical,
        targetGid: rule.target,
        lookaheadSetsLogical,
        helperLookupIndex,
      });
    });
    mainLookups[pending.lookupSlot].subtables = subtables;
  }

  const allLookups = [...mainLookups, ...helperLookups];
  const featureEntries = Array.from(featureLookupMap.entries()).map(
    ([tag, lookupIndices]) => ({ tag, lookupIndices }),
  );

  const scriptListBytes = buildScriptListBytes(featureEntries.length);
  const featureListBytes = buildFeatureListBytes(featureEntries);
  const lookupListBytes = buildLookupListBytes(allLookups);

  const headerSize = 10;
  const scriptListOffset = headerSize;
  const featureListOffset = scriptListOffset + scriptListBytes.length;
  const lookupListOffset = featureListOffset + featureListBytes.length;
  const totalBytes = lookupListOffset + lookupListBytes.length;

  const w = new BinaryWriter(totalBytes);
  w.writeUint16(1); // majorVersion
  w.writeUint16(0); // minorVersion
  w.writeUint16(scriptListOffset);
  w.writeUint16(featureListOffset);
  w.writeUint16(lookupListOffset);
  w.writeBytes(scriptListBytes);
  w.writeBytes(featureListBytes);
  w.writeBytes(lookupListBytes);

  return w.toUint8Array();
}
