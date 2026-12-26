import { parseSfntContainer } from '../sfnt/sfntContainer';
import type { ArabicLanguageSystemTag } from '../types';
import type {
  ExtractedAdvancedGsubBinaryRules,
  GsubChainingContextRule,
  GsubLigatureRule,
  GsubLocalizedSingleRule,
  GsubMultipleRule,
  GsubSingleRule,
} from './gsubLookupExtractor';

const SUPPORTED_ARABIC_LANG_SYS = new Set<string>([
  'dflt',
  'ARA ',
  'FAR ',
  'URD ',
  'SND ',
  'KSH ',
]);

const LIGATURE_RULE_FEATURES = new Set<'rlig' | 'liga' | 'dlig' | 'clig'>([
  'rlig',
  'liga',
  'dlig',
  'clig',
]);

function isContextualFeatureTag(tag: string): boolean {
  if (tag === 'calt' || tag === 'cswh') return true;
  if (/^ss(?:0[1-9]|1\d|20)$/.test(tag)) return true;
  if (/^cv(?:0[1-9]|[1-9]\d)$/.test(tag)) return true;
  return false;
}

function readGsubTag(bytes: Uint8Array, offset: number): string {
  if (offset < 0 || offset + 4 > bytes.length) return '';
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3],
  );
}

function readU16(view: DataView, offset: number): number | null {
  if (offset < 0 || offset + 2 > view.byteLength) return null;
  return view.getUint16(offset, false);
}

function readI16(view: DataView, offset: number): number | null {
  if (offset < 0 || offset + 2 > view.byteLength) return null;
  return view.getInt16(offset, false);
}

function readU32(view: DataView, offset: number): number | null {
  if (offset < 0 || offset + 4 > view.byteLength) return null;
  return view.getUint32(offset, false);
}

function parseBinaryCoverage(view: DataView, covOffset: number): number[] {
  const format = readU16(view, covOffset);
  if (format === 1) {
    const count = readU16(view, covOffset + 2);
    if (count === null || count > 65535) return [];
    const out: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const gid = readU16(view, covOffset + 4 + i * 2);
      if (gid === null) break;
      out.push(gid);
    }
    return out;
  }
  if (format === 2) {
    const rangeCount = readU16(view, covOffset + 2);
    if (rangeCount === null || rangeCount > 65535) return [];
    const out: number[] = [];
    for (let i = 0; i < rangeCount; i += 1) {
      const recOff = covOffset + 4 + i * 6;
      const startGid = readU16(view, recOff);
      const endGid = readU16(view, recOff + 2);
      if (startGid === null || endGid === null || endGid < startGid || endGid - startGid > 65535) {
        continue;
      }
      for (let g = startGid; g <= endGid; g += 1) {
        out.push(g);
      }
    }
    return out;
  }
  return [];
}

interface BinaryLookupDescriptor {
  lookupType: number;
  subtableOffsets: number[];
}

function unwrapExtensionSubtable(
  view: DataView,
  lookupType: number,
  subOff: number,
  depth = 0,
): { lookupType: number; subOff: number } | null {
  if (depth > 4 || subOff <= 0 || subOff >= view.byteLength) return null;
  if (lookupType !== 7) return { lookupType, subOff };
  const format = readU16(view, subOff);
  const extType = readU16(view, subOff + 2);
  const extOffset = readU32(view, subOff + 4);
  if (format !== 1 || extType === null || extOffset === null || extType === 7) return null;
  return unwrapExtensionSubtable(view, extType, subOff + extOffset, depth + 1);
}

function parseSingleSubstSubtable(view: DataView, subOff: number): GsubSingleRule[] {
  const format = readU16(view, subOff);
  const covRel = readU16(view, subOff + 2);
  if (format === null || covRel === null) return [];
  const glyphs = parseBinaryCoverage(view, subOff + covRel);
  const out: GsubSingleRule[] = [];

  if (format === 1) {
    const delta = readI16(view, subOff + 4);
    if (delta === null) return [];
    for (const g of glyphs) {
      const by = (g + delta) & 0xffff;
      if (g > 0 && by > 0) {
        out.push({ sub: g, by });
      }
    }
  } else if (format === 2) {
    const count = readU16(view, subOff + 4) ?? 0;
    const len = Math.min(count, glyphs.length);
    for (let i = 0; i < len; i += 1) {
      const by = readU16(view, subOff + 6 + i * 2);
      if (by !== null && glyphs[i] > 0 && by > 0) {
        out.push({ sub: glyphs[i], by });
      }
    }
  }
  return out;
}

function parseMultipleSubstSubtable(view: DataView, subOff: number): GsubMultipleRule[] {
  const format = readU16(view, subOff);
  const covRel = readU16(view, subOff + 2);
  const seqCount = readU16(view, subOff + 4);
  if (format !== 1 || covRel === null || seqCount === null) return [];

  const glyphs = parseBinaryCoverage(view, subOff + covRel);
  const len = Math.min(seqCount, glyphs.length);
  const out: GsubMultipleRule[] = [];

  for (let i = 0; i < len; i += 1) {
    const seqRel = readU16(view, subOff + 6 + i * 2);
    if (seqRel === null || seqRel === 0) continue;
    const seqOff = subOff + seqRel;
    const glyphCount = readU16(view, seqOff) ?? 0;
    if (glyphCount < 2 || glyphCount > 8) continue;
    const by: number[] = [];
    for (let j = 0; j < glyphCount; j += 1) {
      const gid = readU16(view, seqOff + 2 + j * 2);
      if (gid === null || gid <= 0) break;
      by.push(gid);
    }
    if (by.length === glyphCount && glyphs[i] > 0) {
      out.push({ sub: glyphs[i], by });
    }
  }
  return out;
}

function parseLigatureSubstSubtable(view: DataView, subOff: number): GsubLigatureRule[] {
  const format = readU16(view, subOff);
  const covRel = readU16(view, subOff + 2);
  const ligSetCount = readU16(view, subOff + 4);
  if (format !== 1 || covRel === null || ligSetCount === null) return [];

  const glyphs = parseBinaryCoverage(view, subOff + covRel);
  const len = Math.min(ligSetCount, glyphs.length);
  const out: GsubLigatureRule[] = [];

  for (let i = 0; i < len; i += 1) {
    const firstGid = glyphs[i];
    const ligSetRel = readU16(view, subOff + 6 + i * 2);
    if (ligSetRel === null || ligSetRel === 0) continue;
    const ligSetOff = subOff + ligSetRel;
    const ligCount = readU16(view, ligSetOff) ?? 0;
    for (let j = 0; j < ligCount; j += 1) {
      const ligRel = readU16(view, ligSetOff + 2 + j * 2);
      if (ligRel === null || ligRel === 0) continue;
      const ligOff = ligSetOff + ligRel;
      const ligGlyph = readU16(view, ligOff);
      const compCount = readU16(view, ligOff + 2);
      if (ligGlyph === null || ligGlyph <= 0 || compCount === null || compCount < 2 || compCount > 8) {
        continue;
      }
      const sub: number[] = [firstGid];
      let valid = firstGid > 0;
      for (let c = 0; c < compCount - 1; c += 1) {
        const compGid = readU16(view, ligOff + 4 + c * 2);
        if (compGid === null || compGid <= 0) {
          valid = false;
          break;
        }
        sub.push(compGid);
      }
      if (valid) {
        out.push({ sub, by: ligGlyph });
      }
    }
  }
  return out;
}

function resolveSingleMapForLookup(
  view: DataView,
  lookups: BinaryLookupDescriptor[],
  lookupIdx: number,
  cache: Map<number, Map<number, number>>,
): Map<number, number> {
  const existing = cache.get(lookupIdx);
  if (existing) return existing;
  const map = new Map<number, number>();
  cache.set(lookupIdx, map);

  const lk = lookups[lookupIdx];
  if (!lk) return map;
  for (const rawSubOff of lk.subtableOffsets) {
    const resolved = unwrapExtensionSubtable(view, lk.lookupType, rawSubOff);
    if (!resolved || resolved.lookupType !== 1) continue;
    for (const rule of parseSingleSubstSubtable(view, resolved.subOff)) {
      if (!map.has(rule.sub)) {
        map.set(rule.sub, rule.by);
      }
    }
  }
  return map;
}

function parseChainContextSubtable(
  view: DataView,
  subOff: number,
  featureTag: string,
  lookups: BinaryLookupDescriptor[],
  singleLookupCache: Map<number, Map<number, number>>,
): GsubChainingContextRule[] {
  const format = readU16(view, subOff);
  const out: GsubChainingContextRule[] = [];

  if (format === 3) {
    let cursor = subOff + 2;
    const backtrackCount = readU16(view, cursor);
    if (backtrackCount === null || backtrackCount > 8) return [];
    cursor += 2;
    const backtrackCovs: number[][] = [];
    for (let i = 0; i < backtrackCount; i += 1) {
      const covRel = readU16(view, cursor);
      cursor += 2;
      if (covRel === null) return [];
      backtrackCovs.push(parseBinaryCoverage(view, subOff + covRel));
    }

    const inputCount = readU16(view, cursor);
    if (inputCount === null || inputCount !== 1) return [];
    cursor += 2;
    const inputCovRel = readU16(view, cursor);
    cursor += 2;
    if (inputCovRel === null) return [];
    const inputGlyphs = parseBinaryCoverage(view, subOff + inputCovRel);

    const lookaheadCount = readU16(view, cursor);
    if (lookaheadCount === null || lookaheadCount > 8) return [];
    cursor += 2;
    const lookaheadCovs: number[][] = [];
    for (let i = 0; i < lookaheadCount; i += 1) {
      const covRel = readU16(view, cursor);
      cursor += 2;
      if (covRel === null) return [];
      lookaheadCovs.push(parseBinaryCoverage(view, subOff + covRel));
    }

    const substCount = readU16(view, cursor) ?? 0;
    cursor += 2;
    if (substCount === 0) return [];

    if (
      backtrackCovs.some((c) => c.length === 0 || c.length > 4) ||
      lookaheadCovs.some((c) => c.length === 0 || c.length > 4)
    ) {
      return [];
    }

    const helperLookupIndices: number[] = [];
    for (let s = 0; s < substCount; s += 1) {
      const seqIdx = readU16(view, cursor);
      const lkIdx = readU16(view, cursor + 2);
      cursor += 4;
      if (seqIdx === 0 && lkIdx !== null) {
        helperLookupIndices.push(lkIdx);
      }
    }
    if (helperLookupIndices.length === 0) return [];

    const logicalBacktrackCovs = [...backtrackCovs].reverse();

    const expandSequences = (sets: number[][], limit = 8): number[][] => {
      let acc: number[][] = [[]];
      for (const set of sets) {
        const next: number[][] = [];
        for (const prefix of acc) {
          for (const gid of set) {
            next.push([...prefix, gid]);
            if (next.length >= limit) break;
          }
          if (next.length >= limit) break;
        }
        acc = next;
      }
      return acc;
    };

    const backtrackSeqs = expandSequences(logicalBacktrackCovs);
    const lookaheadSeqs = expandSequences(lookaheadCovs);

    for (const targetGid of inputGlyphs) {
      let replacementGid: number | undefined;
      for (const lkIdx of helperLookupIndices) {
        const singleMap = resolveSingleMapForLookup(view, lookups, lkIdx, singleLookupCache);
        const mapped = singleMap.get(targetGid);
        if (mapped !== undefined && mapped > 0) {
          replacementGid = mapped;
          break;
        }
      }
      if (replacementGid === undefined) continue;

      for (const bt of backtrackSeqs) {
        for (const la of lookaheadSeqs) {
          out.push({
            featureTag,
            backtrack: bt,
            target: targetGid,
            lookahead: la,
            replacement: replacementGid,
          });
        }
      }
    }
    return out;
  }

  if (format === 1) {
    const covRel = readU16(view, subOff + 2);
    const ruleSetCount = readU16(view, subOff + 4);
    if (covRel === null || ruleSetCount === null) return [];
    const inputGlyphs = parseBinaryCoverage(view, subOff + covRel);
    const len = Math.min(ruleSetCount, inputGlyphs.length);

    for (let i = 0; i < len; i += 1) {
      const targetGid = inputGlyphs[i];
      const ruleSetRel = readU16(view, subOff + 6 + i * 2);
      if (ruleSetRel === null || ruleSetRel === 0) continue;
      const ruleSetOff = subOff + ruleSetRel;
      const ruleCount = readU16(view, ruleSetOff) ?? 0;

      for (let r = 0; r < ruleCount; r += 1) {
        const ruleRel = readU16(view, ruleSetOff + 2 + r * 2);
        if (ruleRel === null || ruleRel === 0) continue;
        let cursor = ruleSetOff + ruleRel;

        const btCount = readU16(view, cursor) ?? 0;
        cursor += 2;
        if (btCount > 8) continue;
        const btReversed: number[] = [];
        for (let b = 0; b < btCount; b += 1) {
          const gid = readU16(view, cursor);
          cursor += 2;
          if (gid !== null) btReversed.push(gid);
        }

        const inCount = readU16(view, cursor) ?? 0;
        cursor += 2;
        if (inCount !== 1) continue;

        const laCount = readU16(view, cursor) ?? 0;
        cursor += 2;
        if (laCount > 8) continue;
        const la: number[] = [];
        for (let l = 0; l < laCount; l += 1) {
          const gid = readU16(view, cursor);
          cursor += 2;
          if (gid !== null) la.push(gid);
        }

        const substCount = readU16(view, cursor) ?? 0;
        cursor += 2;
        let replacementGid: number | undefined;
        for (let s = 0; s < substCount; s += 1) {
          const seqIdx = readU16(view, cursor);
          const lkIdx = readU16(view, cursor + 2);
          cursor += 4;
          if (seqIdx === 0 && lkIdx !== null && replacementGid === undefined) {
            const singleMap = resolveSingleMapForLookup(view, lookups, lkIdx, singleLookupCache);
            replacementGid = singleMap.get(targetGid);
          }
        }

        if (replacementGid !== undefined && replacementGid > 0) {
          out.push({
            featureTag,
            backtrack: btReversed.reverse(),
            target: targetGid,
            lookahead: la,
            replacement: replacementGid,
          });
        }
      }
    }
  }

  return out;
}

/**
 * Parses the raw SFNT `GSUB` binary table directly to extract structured, editable OpenType rules:
 * - Multi-language `locl` (`dflt`, `ARA `, `FAR `, `URD `, `SND `, `KSH `)
 * - `ccmp` decompositions (`LookupType 2`) & compositions (`LookupType 4` / `LookupType 1`)
 * - Ligature rules (`rlig`, `liga`, `dlig`, `clig`)
 * - Chaining contextual rules (`calt`, `cswh`, `ss01`–`ss20`, `cv01`–`cv99` — `LookupType 6`)
 * with full `LookupType 7` Extension unwrapping.
 */
export function extractAdvancedGsubRulesFromSfnt(
  sfntBytes: Uint8Array,
): ExtractedAdvancedGsubBinaryRules {
  const empty: ExtractedAdvancedGsubBinaryRules = {
    detectedFeatures: [],
    localizedSingles: [],
    ccmpSingles: [],
    ccmpDecompositions: [],
    ccmpCompositions: [],
    ligaturesByFeature: [],
    contextualRules: [],
  };

  let gsubBytes: Uint8Array | undefined;
  try {
    gsubBytes = parseSfntContainer(sfntBytes).tables.get('GSUB');
  } catch {
    return empty;
  }
  if (!gsubBytes || gsubBytes.length < 10) return empty;

  const view = new DataView(gsubBytes.buffer, gsubBytes.byteOffset, gsubBytes.byteLength);
  const scriptListOff = readU16(view, 4);
  const featureListOff = readU16(view, 6);
  const lookupListOff = readU16(view, 8);
  if (scriptListOff === null || featureListOff === null || lookupListOff === null) return empty;

  const lookupCount = readU16(view, lookupListOff) ?? 0;
  const lookups: BinaryLookupDescriptor[] = [];
  for (let i = 0; i < lookupCount; i += 1) {
    const lkRel = readU16(view, lookupListOff + 2 + i * 2);
    if (lkRel === null) {
      lookups.push({ lookupType: 0, subtableOffsets: [] });
      continue;
    }
    const lkOff = lookupListOff + lkRel;
    const lookupType = readU16(view, lkOff) ?? 0;
    const subCount = readU16(view, lkOff + 4) ?? 0;
    const subtableOffsets: number[] = [];
    for (let s = 0; s < subCount; s += 1) {
      const subRel = readU16(view, lkOff + 6 + s * 2);
      if (subRel !== null && subRel > 0) {
        subtableOffsets.push(lkOff + subRel);
      }
    }
    lookups.push({ lookupType, subtableOffsets });
  }

  const featureCount = readU16(view, featureListOff) ?? 0;
  const featureRecords: Array<{ tag: string; lookupIndices: number[] }> = [];
  const detectedFeaturesSet = new Set<string>();
  for (let i = 0; i < featureCount; i += 1) {
    const recOff = featureListOff + 2 + i * 6;
    const tag = readGsubTag(gsubBytes, recOff);
    const featRel = readU16(view, recOff + 4);
    if (!tag || featRel === null) {
      featureRecords.push({ tag: '', lookupIndices: [] });
      continue;
    }
    detectedFeaturesSet.add(tag);
    const featOff = featureListOff + featRel;
    const lkCount = readU16(view, featOff + 2) ?? 0;
    const lookupIndices: number[] = [];
    for (let j = 0; j < lkCount; j += 1) {
      const idx = readU16(view, featOff + 4 + j * 2);
      if (idx !== null) lookupIndices.push(idx);
    }
    featureRecords.push({ tag, lookupIndices });
  }

  const readLangSysFeatureIndices = (langSysOff: number): number[] => {
    const indices: number[] = [];
    const reqIdx = readU16(view, langSysOff + 2);
    if (reqIdx !== null && reqIdx !== 0xffff) indices.push(reqIdx);
    const count = readU16(view, langSysOff + 4) ?? 0;
    for (let i = 0; i < count; i += 1) {
      const fi = readU16(view, langSysOff + 6 + i * 2);
      if (fi !== null) indices.push(fi);
    }
    return indices;
  };

  const loclLookupsByLang = new Map<ArabicLanguageSystemTag, Set<number>>();
  const addLoclLookup = (langTag: ArabicLanguageSystemTag, lkIdx: number) => {
    let set = loclLookupsByLang.get(langTag);
    if (!set) {
      set = new Set();
      loclLookupsByLang.set(langTag, set);
    }
    set.add(lkIdx);
  };

  const scriptCount = readU16(view, scriptListOff) ?? 0;
  for (let s = 0; s < scriptCount; s += 1) {
    const recOff = scriptListOff + 2 + s * 6;
    const scriptTag = readGsubTag(gsubBytes, recOff);
    if (scriptTag !== 'arab' && scriptTag !== 'DFLT') continue;
    const scriptRel = readU16(view, recOff + 4);
    if (scriptRel === null) continue;
    const scriptOff = scriptListOff + scriptRel;

    const defaultLangRel = readU16(view, scriptOff) ?? 0;
    if (defaultLangRel > 0) {
      for (const fi of readLangSysFeatureIndices(scriptOff + defaultLangRel)) {
        const feat = featureRecords[fi];
        if (feat?.tag === 'locl') {
          for (const lkIdx of feat.lookupIndices) {
            addLoclLookup('dflt', lkIdx);
          }
        }
      }
    }

    const langSysCount = readU16(view, scriptOff + 2) ?? 0;
    for (let l = 0; l < langSysCount; l += 1) {
      const lRecOff = scriptOff + 4 + l * 6;
      const langTag = readGsubTag(gsubBytes, lRecOff);
      const langRel = readU16(view, lRecOff + 4);
      if (langRel === null || !SUPPORTED_ARABIC_LANG_SYS.has(langTag)) continue;
      for (const fi of readLangSysFeatureIndices(scriptOff + langRel)) {
        const feat = featureRecords[fi];
        if (feat?.tag === 'locl') {
          for (const lkIdx of feat.lookupIndices) {
            addLoclLookup(langTag as ArabicLanguageSystemTag, lkIdx);
          }
        }
      }
    }
  }

  const defaultLoclLookupIds = loclLookupsByLang.get('dflt') ?? new Set<number>();
  const localizedSingles: GsubLocalizedSingleRule[] = [];
  const seenLoclKeys = new Set<string>();

  for (const [langTag, lkSet] of loclLookupsByLang.entries()) {
    for (const lkIdx of lkSet) {
      if (langTag !== 'dflt' && defaultLoclLookupIds.has(lkIdx)) continue;
      const lk = lookups[lkIdx];
      if (!lk) continue;
      for (const rawSubOff of lk.subtableOffsets) {
        const resolved = unwrapExtensionSubtable(view, lk.lookupType, rawSubOff);
        if (!resolved || resolved.lookupType !== 1) continue;
        for (const rule of parseSingleSubstSubtable(view, resolved.subOff)) {
          const key = `${langTag}:${rule.sub}:${rule.by}`;
          if (seenLoclKeys.has(key)) continue;
          seenLoclKeys.add(key);
          localizedSingles.push({ languageTag: langTag, sub: rule.sub, by: rule.by });
        }
      }
    }
  }

  const ccmpSingles: GsubSingleRule[] = [];
  const ccmpDecompositions: GsubMultipleRule[] = [];
  const ccmpCompositions: GsubLigatureRule[] = [];
  const ligaturesByFeature: ExtractedAdvancedGsubBinaryRules['ligaturesByFeature'] = [];
  const contextualRules: GsubChainingContextRule[] = [];

  const seenCcmpSingle = new Set<string>();
  const seenCcmpMult = new Set<string>();
  const seenCcmpLig = new Set<string>();
  const seenFeatureLig = new Set<string>();
  const seenContextual = new Set<string>();
  const visitedFeatureLookup = new Set<string>();
  const singleLookupCache = new Map<number, Map<number, number>>();

  for (const feat of featureRecords) {
    const tag = feat.tag;
    if (!tag) continue;

    for (const lkIdx of feat.lookupIndices) {
      const visitKey = `${tag}:${lkIdx}`;
      if (visitedFeatureLookup.has(visitKey)) continue;
      visitedFeatureLookup.add(visitKey);

      const lk = lookups[lkIdx];
      if (!lk) continue;

      for (const rawSubOff of lk.subtableOffsets) {
        const resolved = unwrapExtensionSubtable(view, lk.lookupType, rawSubOff);
        if (!resolved) continue;

        if (tag === 'ccmp') {
          if (resolved.lookupType === 1) {
            for (const r of parseSingleSubstSubtable(view, resolved.subOff)) {
              const key = `${r.sub}:${r.by}`;
              if (seenCcmpSingle.has(key)) continue;
              seenCcmpSingle.add(key);
              ccmpSingles.push(r);
            }
          } else if (resolved.lookupType === 2) {
            for (const r of parseMultipleSubstSubtable(view, resolved.subOff)) {
              const key = `${r.sub}:${r.by.join(',')}`;
              if (seenCcmpMult.has(key)) continue;
              seenCcmpMult.add(key);
              ccmpDecompositions.push(r);
            }
          } else if (resolved.lookupType === 4) {
            for (const r of parseLigatureSubstSubtable(view, resolved.subOff)) {
              const key = `${r.sub.join(',')}:${r.by}`;
              if (seenCcmpLig.has(key)) continue;
              seenCcmpLig.add(key);
              ccmpCompositions.push(r);
            }
          }
        }

        if (
          LIGATURE_RULE_FEATURES.has(tag as 'rlig' | 'liga' | 'dlig' | 'clig') &&
          resolved.lookupType === 4
        ) {
          const ligTag = tag as 'rlig' | 'liga' | 'dlig' | 'clig';
          for (const r of parseLigatureSubstSubtable(view, resolved.subOff)) {
            const key = `${ligTag}:${r.sub.join(',')}:${r.by}`;
            if (seenFeatureLig.has(key)) continue;
            seenFeatureLig.add(key);
            ligaturesByFeature.push({ featureTag: ligTag, sub: r.sub, by: r.by });
          }
        }

        if (isContextualFeatureTag(tag) && resolved.lookupType === 6) {
          for (const r of parseChainContextSubtable(
            view,
            resolved.subOff,
            tag,
            lookups,
            singleLookupCache,
          )) {
            const key = `${r.featureTag}:${r.backtrack.join(',')}|${r.target}|${r.lookahead.join(',')}|${r.replacement}`;
            if (seenContextual.has(key)) continue;
            seenContextual.add(key);
            contextualRules.push(r);
          }
        }
      }
    }
  }

  return {
    detectedFeatures: Array.from(detectedFeaturesSet),
    localizedSingles,
    ccmpSingles,
    ccmpDecompositions,
    ccmpCompositions,
    ligaturesByFeature,
    contextualRules,
  };
}
