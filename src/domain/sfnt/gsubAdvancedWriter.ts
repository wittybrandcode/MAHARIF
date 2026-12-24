import {
  BinaryWriter,
  buildCoverageFormat1,
  compareAsciiTags,
} from './sfntContainer';

// ---------------------------------------------------------------------------
// OpenType GSUB v1.0 Binary Table Builder
// Supports 100% of Arabic OpenType GSUB lookup primitives:
// - LookupType 1 Format 2 (SingleSubst)
// - LookupType 2 Format 1 (MultipleSubst — `ccmp` decomposition 1 -> N)
// - LookupType 3 Format 1 (AlternateSubst — `salt`, `swsh`, `jalt`, `titl`, `ornm`, `rand`, `ssXX`, `cvXX`, `aalt`)
// - LookupType 4 Format 1 (LigatureSubst — `ccmp`, `rlig`, `liga`, `dlig`, `clig`, longest match first)
// - LookupType 6 Format 3 (ChainContextSubst Coverage-based with IgnoreMarks — `calt`, `cswh`, `ssXX`, `cvXX`)
// - Multi-LangSys `arab` ScriptList (`DefaultLangSys` + `ARA `, `FAR `, `URD `, `SND `, `KSH `) for `locl`
// ---------------------------------------------------------------------------

export const GSUB_IGNORE_MARKS_FLAG = 0x0008;

const CV_EXECUTION_ORDER = Array.from(
  { length: 99 },
  (_, index) => `cv${String(index + 1).padStart(2, '0')}`,
);

export const ARABIC_GSUB_EXECUTION_ORDER: readonly string[] = [
  'locl',
  'ccmp',
  'isol',
  'init',
  'medi',
  'fina',
  'rlig',
  'calt',
  'clig',
  'liga',
  'dlig',
  'cswh',
  'swsh',
  'titl',
  'jalt',
  'ornm',
  'ss01',
  'ss02',
  'ss03',
  'ss04',
  'ss05',
  'ss06',
  'ss07',
  'ss08',
  'ss09',
  'ss10',
  'ss11',
  'ss12',
  'ss13',
  'ss14',
  'ss15',
  'ss16',
  'ss17',
  'ss18',
  'ss19',
  'ss20',
  ...CV_EXECUTION_ORDER,
  'salt',
  'rand',
  'aalt',
];

export interface GsubSingleRuleInput {
  feature: string;
  sub: number;
  by: number;
}

export interface GsubLocalizedSingleRuleInput {
  /** OpenType LangSys tag under `arab` (`dflt` for DefaultLangSys, or 4-byte tag like `ARA `, `FAR `, `URD `). */
  languageTag: string;
  sub: number;
  by: number;
}

export interface GsubMultipleRuleInput {
  feature: string;
  sub: number;
  /** Ordered sequence of 2+ substitute glyph IDs emitted into MultipleSubstFormat1 (LookupType 2). */
  by: number[];
}

export interface GsubAlternateRuleInput {
  feature: string;
  sub: number;
  /** Ordered list of alternate glyph IDs emitted into AlternateSubstFormat1 (LookupType 3). */
  by: number[];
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
  localizedSingles?: GsubLocalizedSingleRuleInput[];
  multiples?: GsubMultipleRuleInput[];
  alternates?: GsubAlternateRuleInput[];
  ligatures?: GsubLigatureRuleInput[];
  contextual?: GsubContextualRuleInput[];
  /** Default LookupFlag for emitted lookups (defaults to 0x0008 = IgnoreMarks; `ccmp` always uses 0). */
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

/**
 * LookupType 2 Format 1 (`MultipleSubstFormat1`)
 * Maps a single input glyph ID to an ordered sequence of 2+ substitute glyph IDs
 * (used by `ccmp` decomposition rules).
 */
function buildMultipleSubstFormat1Subtable(
  rules: Array<{ sub: number; by: number[] }>,
): Uint8Array | null {
  const byInput = new Map<number, number[]>();
  for (const r of rules) {
    if (r.sub <= 0) continue;
    const validSeq = r.by.filter((gid) => gid > 0);
    if (validSeq.length < 2) continue;
    if (!byInput.has(r.sub)) {
      byInput.set(r.sub, validSeq);
    }
  }
  if (byInput.size === 0) return null;

  const sortedInputs = Array.from(byInput.keys()).sort((a, b) => a - b);
  const coverageBytes = buildCoverageFormat1(sortedInputs);

  const sequenceTables = sortedInputs.map((inputGid) => {
    const seq = byInput.get(inputGid)!;
    const sw = new BinaryWriter(2 + seq.length * 2);
    sw.writeUint16(seq.length);
    for (const gid of seq) {
      sw.writeUint16(gid);
    }
    return sw.toUint8Array();
  });

  const headerLen = 6 + sequenceTables.length * 2;
  const coverageOffset = headerLen;
  let curSeqOffset = coverageOffset + coverageBytes.length;
  const totalBytes =
    curSeqOffset + sequenceTables.reduce((sum, st) => sum + st.length, 0);

  const w = new BinaryWriter(totalBytes);
  w.writeUint16(1); // substFormat = 1
  w.writeUint16(coverageOffset);
  w.writeUint16(sequenceTables.length);
  for (const st of sequenceTables) {
    w.writeUint16(curSeqOffset);
    curSeqOffset += st.length;
  }
  w.writeBytes(coverageBytes);
  for (const st of sequenceTables) {
    w.writeBytes(st);
  }
  return w.toUint8Array();
}

function buildAlternateSubstFormat1Subtable(
  rules: Array<{ sub: number; by: number[] }>,
): Uint8Array | null {
  const merged = new Map<number, number[]>();
  for (const r of rules) {
    if (r.sub <= 0) continue;
    const validAlts = r.by.filter((gid) => gid > 0 && gid !== r.sub);
    if (validAlts.length === 0) continue;
    const existing = merged.get(r.sub) ?? [];
    for (const gid of validAlts) {
      if (!existing.includes(gid)) {
        existing.push(gid);
      }
    }
    if (existing.length > 0) {
      merged.set(r.sub, existing);
    }
  }
  if (merged.size === 0) return null;

  const sortedGids = Array.from(merged.keys()).sort((a, b) => a - b);
  const coverage = buildCoverageFormat1(sortedGids);

  const altSetTables: Uint8Array[] = sortedGids.map((gid) => {
    const alts = merged.get(gid)!;
    const aw = new BinaryWriter(2 + alts.length * 2);
    aw.writeUint16(alts.length); // glyphCount
    for (const altGid of alts) {
      aw.writeUint16(altGid);
    }
    return aw.toUint8Array();
  });

  const subtableHeaderLen = 6 + sortedGids.length * 2;
  const coverageOffset = subtableHeaderLen;
  let curAltSetOff = coverageOffset + coverage.length;

  const totalSize =
    curAltSetOff + altSetTables.reduce((sum, tbl) => sum + tbl.length, 0);
  const w = new BinaryWriter(totalSize);
  w.writeUint16(1); // SubstFormat = 1
  w.writeUint16(coverageOffset);
  w.writeUint16(sortedGids.length); // alternateSetCount
  for (const setBytes of altSetTables) {
    w.writeUint16(curAltSetOff);
    curAltSetOff += setBytes.length;
  }
  w.writeBytes(coverage);
  for (const setBytes of altSetTables) {
    w.writeBytes(setBytes);
  }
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

function buildLangSysBytes(featureIndices: number[]): Uint8Array {
  const sorted = [...featureIndices].sort((a, b) => a - b);
  const lw = new BinaryWriter(6 + sorted.length * 2);
  lw.writeUint16(0); // LookupOrderOffset (NULL)
  lw.writeUint16(0xffff); // ReqFeatureIndex (none)
  lw.writeUint16(sorted.length);
  for (const idx of sorted) {
    lw.writeUint16(idx);
  }
  return lw.toUint8Array();
}

function buildScriptTableBytes(
  defaultFeatureIndices: number[],
  langSysByTag: ReadonlyArray<{ tag: string; featureIndices: number[] }>,
): Uint8Array {
  const sortedLangs = [...langSysByTag].sort((a, b) => compareAsciiTags(a.tag, b.tag));
  const defaultLangBytes = buildLangSysBytes(defaultFeatureIndices);
  const extraLangBytes = sortedLangs.map((entry) => buildLangSysBytes(entry.featureIndices));

  const headerLen = 4 + sortedLangs.length * 6;
  const defaultLangOffset = headerLen;
  let curOff = defaultLangOffset + defaultLangBytes.length;
  const totalBytes =
    curOff + extraLangBytes.reduce((sum, b) => sum + b.length, 0);

  const sw = new BinaryWriter(totalBytes);
  sw.writeUint16(defaultLangOffset);
  sw.writeUint16(sortedLangs.length);
  for (let i = 0; i < sortedLangs.length; i += 1) {
    sw.writeTag(sortedLangs[i].tag);
    sw.writeUint16(curOff);
    curOff += extraLangBytes[i].length;
  }
  sw.writeBytes(defaultLangBytes);
  for (const b of extraLangBytes) {
    sw.writeBytes(b);
  }
  return sw.toUint8Array();
}

function buildScriptListBytes(
  defaultFeatureIndices: number[],
  arabLangSysEntries: ReadonlyArray<{ tag: string; featureIndices: number[] }>,
): Uint8Array {
  // Emit strictly ASCII-sorted scripts: 'DFLT' then 'arab'
  const tags = ['DFLT', 'arab'];
  const scriptTables = [
    buildScriptTableBytes(defaultFeatureIndices, []),
    buildScriptTableBytes(defaultFeatureIndices, arabLangSysEntries),
  ];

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

interface FeatureListRecord {
  tag: string;
  lookupIndices: number[];
  /** Optional language system tag (`dflt`, `ARA `, `FAR `, etc.) when feature is language-scoped (`locl`). */
  langScope?: string;
}

function buildFeatureListBytes(
  features: FeatureListRecord[],
): { bytes: Uint8Array; sortedRecords: FeatureListRecord[] } {
  const sorted = [...features].sort((a, b) => {
    const tagCmp = compareAsciiTags(a.tag, b.tag);
    if (tagCmp !== 0) return tagCmp;
    return compareAsciiTags(a.langScope ?? '', b.langScope ?? '');
  });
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
  return { bytes: w.toUint8Array(), sortedRecords: sorted };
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
 * positional/ligature/contextual/alternate features (`isol`, `init`, `medi`, `fina`,
 * `rlig`, `calt`, `liga`, `dlig`, `ss01`..`ss20`, `salt`, `aalt`) with
 * `IgnoreMarks (0x0008)` and both `DFLT` and `arab` ScriptList records.
 */
export function buildAdvancedGsubTable(
  input: BuildAdvancedGsubInput,
): Uint8Array | null {
  const defaultLookupFlag = input.lookupFlag ?? GSUB_IGNORE_MARKS_FLAG;

  const singlesByFeature = new Map<string, Array<{ sub: number; by: number }>>();
  const multiplesByFeature = new Map<string, Array<{ sub: number; by: number[] }>>();
  const alternatesByFeature = new Map<string, Array<{ sub: number; by: number[] }>>();
  const ligaturesByFeature = new Map<string, Array<{ sub: number[]; by: number }>>();
  const contextualByFeature = new Map<string, GsubContextualRuleInput[]>();
  const localizedSinglesByLang = new Map<string, Array<{ sub: number; by: number }>>();

  for (const s of input.singles ?? []) {
    if (s.feature.length !== 4 || s.sub <= 0 || s.by <= 0) continue;
    const list = singlesByFeature.get(s.feature);
    if (list) list.push({ sub: s.sub, by: s.by });
    else singlesByFeature.set(s.feature, [{ sub: s.sub, by: s.by }]);
  }

  for (const ls of input.localizedSingles ?? []) {
    if (ls.sub <= 0 || ls.by <= 0) continue;
    const langKey = ls.languageTag === 'dflt' ? 'dflt' : ls.languageTag.padEnd(4, ' ').slice(0, 4);
    if (langKey === 'dflt') {
      const list = singlesByFeature.get('locl');
      if (list) list.push({ sub: ls.sub, by: ls.by });
      else singlesByFeature.set('locl', [{ sub: ls.sub, by: ls.by }]);
    } else {
      const list = localizedSinglesByLang.get(langKey);
      if (list) list.push({ sub: ls.sub, by: ls.by });
      else localizedSinglesByLang.set(langKey, [{ sub: ls.sub, by: ls.by }]);
    }
  }

  for (const m of input.multiples ?? []) {
    if (m.feature.length !== 4 || m.sub <= 0) continue;
    const validBy = m.by.filter((gid) => gid > 0);
    if (validBy.length < 2) continue;
    const list = multiplesByFeature.get(m.feature);
    if (list) list.push({ sub: m.sub, by: validBy });
    else multiplesByFeature.set(m.feature, [{ sub: m.sub, by: validBy }]);
  }

  for (const a of input.alternates ?? []) {
    if (a.feature.length !== 4 || a.sub <= 0) continue;
    const validBy = a.by.filter((gid) => gid > 0 && gid !== a.sub);
    if (validBy.length === 0) continue;
    const list = alternatesByFeature.get(a.feature);
    if (list) list.push({ sub: a.sub, by: validBy });
    else alternatesByFeature.set(a.feature, [{ sub: a.sub, by: validBy }]);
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
      ...multiplesByFeature.keys(),
      ...alternatesByFeature.keys(),
      ...ligaturesByFeature.keys(),
      ...contextualByFeature.keys(),
    ]),
  ).sort((a, b) => {
    const rankDiff = featureExecutionRank(a) - featureExecutionRank(b);
    return rankDiff !== 0 ? rankDiff : compareAsciiTags(a, b);
  });

  if (allFeatureTags.length === 0 && localizedSinglesByLang.size === 0) return null;

  const mainLookups: BuiltLookupSpec[] = [];
  const featureRecords: FeatureListRecord[] = [];
  let defaultLoclLookups: number[] = [];

  // Emit language-scoped `locl` lookups first (rank 0, before positional forms)
  const langLoclLookups = new Map<string, number[]>();
  const sortedLangKeys = Array.from(localizedSinglesByLang.keys()).sort(compareAsciiTags);
  for (const langTag of sortedLangKeys) {
    const rules = localizedSinglesByLang.get(langTag)!;
    const sub = buildSingleSubstFormat2Subtable(rules);
    if (sub) {
      const lkIdx = mainLookups.length;
      mainLookups.push({
        lookupType: 1,
        lookupFlag: 0,
        subtables: [sub],
      });
      langLoclLookups.set(langTag, [lkIdx]);
    }
  }

  interface PendingContextEntry {
    feature: string;
    rules: GsubContextualRuleInput[];
    lookupSlot: number;
  }
  const pendingContextualLookups: PendingContextEntry[] = [];

  for (const tag of allFeatureTags) {
    const indices: number[] = [];
    // `ccmp` and `locl` must see marks (lookupFlag = 0) so base+mark compositions work cleanly
    const featureLookupFlag = tag === 'ccmp' || tag === 'locl' ? 0 : defaultLookupFlag;

    const ctxRules = contextualByFeature.get(tag);
    if (ctxRules && ctxRules.length > 0) {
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
        lookupFlag: featureLookupFlag,
        subtables: [],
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
          lookupFlag: featureLookupFlag,
          subtables: [ligSub],
        });
      }
    }

    const multRules = multiplesByFeature.get(tag);
    if (multRules && multRules.length > 0) {
      const multSub = buildMultipleSubstFormat1Subtable(multRules);
      if (multSub) {
        indices.push(mainLookups.length);
        mainLookups.push({
          lookupType: 2,
          lookupFlag: featureLookupFlag,
          subtables: [multSub],
        });
      }
    }

    const altRules = alternatesByFeature.get(tag);
    if (altRules && altRules.length > 0) {
      const altSub = buildAlternateSubstFormat1Subtable(altRules);
      if (altSub) {
        indices.push(mainLookups.length);
        mainLookups.push({
          lookupType: 3,
          lookupFlag: featureLookupFlag,
          subtables: [altSub],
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
          lookupFlag: featureLookupFlag,
          subtables: [singleSub],
        });
      }
    }

    if (indices.length > 0) {
      if (tag === 'locl') {
        defaultLoclLookups = indices;
        featureRecords.push({ tag: 'locl', lookupIndices: indices, langScope: 'dflt' });
      } else {
        featureRecords.push({ tag, lookupIndices: indices });
      }
    }
  }

  for (const [langTag, lkIndices] of langLoclLookups.entries()) {
    // Combine default `locl` lookups (if any) + language-specific overrides into one `locl` FeatureRecord for this LangSys
    const combined = [...defaultLoclLookups, ...lkIndices];
    featureRecords.push({
      tag: 'locl',
      lookupIndices: combined,
      langScope: langTag,
    });
  }

  if (featureRecords.length === 0) return null;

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
      lookupFlag: defaultLookupFlag,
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
  const { bytes: featureListBytes, sortedRecords } = buildFeatureListBytes(featureRecords);

  const sharedFeatureIndices: number[] = [];
  let defaultLoclFeatureIndex: number | null = null;
  const langLoclFeatureIndex = new Map<string, number>();

  sortedRecords.forEach((rec, index) => {
    if (!rec.langScope) {
      sharedFeatureIndices.push(index);
    } else if (rec.langScope === 'dflt') {
      defaultLoclFeatureIndex = index;
    } else {
      langLoclFeatureIndex.set(rec.langScope, index);
    }
  });

  const defaultFeatureIndices =
    defaultLoclFeatureIndex !== null
      ? [...sharedFeatureIndices, defaultLoclFeatureIndex]
      : [...sharedFeatureIndices];

  const arabLangSysEntries = Array.from(langLoclFeatureIndex.entries()).map(
    ([tag, featIdx]) => ({
      tag,
      featureIndices: [...sharedFeatureIndices, featIdx],
    }),
  );

  const scriptListBytes = buildScriptListBytes(defaultFeatureIndices, arabLangSysEntries);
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
