import type { Anchor, AnchorClass, GlyphDefinition, KerningClass, KerningPair } from '../types';
import {
  buildCursivePosSubtable,
  buildMarkToAnchorSubtable,
  buildPairPosFormat1Subtable,
  buildPairPosFormat2Subtable,
  findAnchor,
  type CompiledVariableKernPair,
} from './gposSubtables';
import {
  resolveAnchorVariationIndices,
  resolveKerningVariationIndex,
  type GposVariableMasterData,
  type GposVariationIndex,
  type VariableAnchorVariations,
} from './gposVariationTables';
import { BinaryWriter } from './sfntContainer';

// ---------------------------------------------------------------------------
// GPOS Binary Table Writer (`kern`, `mark`, `mkmk`, `curs`) & Inspector
// ---------------------------------------------------------------------------

export interface GposGlyphEntry {
  glyphId: number;
  glyph: GlyphDefinition;
}

export interface BuildGposContext {
  glyphEntries: GposGlyphEntry[];
  glyphIdByName: Map<string, number>;
  kerningPairs: KerningPair[];
  kerningClasses: KerningClass[];
  enableMarkToBase: boolean;
  enableMarkToMark: boolean;
  enableCursiveAttachment: boolean;
  /** Optional Variable Font master variation context (emits Anchor Format 3 & PairPos XAdvDevice). */
  variableMasters?: GposVariableMasterData;
}

export interface GposBuildStats {
  tableBytes: Uint8Array | null;
  features: string[];
  kernPairCount: number;
  kernClassPairCount: number;
  markBaseCount: number;
  markMarkCount: number;
  mkmkCount: number;
  cursCount: number;
  lookupCount: number;
  variableAnchorCount?: number;
  variableKernCount?: number;
}

interface BuiltGposLookup {
  featureTag: 'kern' | 'mark' | 'mkmk' | 'curs';
  lookupType: number;
  lookupFlag: number;
  subtables: Uint8Array[];
}

export function buildGposTable(ctx: BuildGposContext): GposBuildStats {
  const lookups: BuiltGposLookup[] = [];

  // 1. Kerning (`kern` LookupType 2): strict 4-tier OpenType precedence:
  //    Tier 1: exact + exact
  //    Tier 2: exact + @class
  //    Tier 3: @class + exact
  //    Tier 4: @class + @class
  //    Tiers 1..3 compile into Format 1 (Subtable 0) ahead of Tier 4 Format 2 (Subtable 1),
  //    preserving explicit 0u overrides whenever a lower tier would otherwise apply.
  const classMembersByTag = new Map<string, number[]>();
  for (const cls of ctx.kerningClasses) {
    const tag = cls.name.startsWith('@') ? cls.name : `@${cls.name}`;
    const ids: number[] = [];
    for (const memberName of cls.members) {
      const gid = ctx.glyphIdByName.get(memberName);
      if (gid !== undefined && gid > 0) ids.push(gid);
    }
    if (ids.length > 0) {
      classMembersByTag.set(tag, Array.from(new Set(ids)));
    }
  }

  // Merge default kerningPairs with any master-only kerningDeltas pairs (default value = 0)
  const effectiveKerningPairs: KerningPair[] = [...ctx.kerningPairs];
  if (ctx.variableMasters) {
    const existingKeys = new Set(
      ctx.kerningPairs.map((p) => `${p.rightGlyph}|${p.leftGlyph}`),
    );
    for (const master of ctx.variableMasters.masters) {
      if (master.isDefault || !master.kerningDeltas) continue;
      for (const [rawKey, deltaVal] of Object.entries(master.kerningDeltas)) {
        if (!Number.isFinite(deltaVal) || Math.round(deltaVal) === 0) continue;
        const sepIdx = rawKey.includes('|') ? rawKey.indexOf('|') : rawKey.indexOf(':');
        if (sepIdx <= 0) continue;
        const rightGlyph = rawKey.slice(0, sepIdx);
        const leftGlyph = rawKey.slice(sepIdx + 1);
        const normKey = `${rightGlyph}|${leftGlyph}`;
        if (!rightGlyph || !leftGlyph || existingKeys.has(normKey)) continue;
        existingKeys.add(normKey);
        effectiveKerningPairs.push({
          id: `vdelta_${normKey}`,
          rightGlyph,
          leftGlyph,
          value: 0,
        });
      }
    }
  }

  const tier1Exact: KerningPair[] = [];
  const tier2RightExact: KerningPair[] = [];
  const tier3LeftExact: KerningPair[] = [];
  const tier4ClassClass: KerningPair[] = [];

  for (const pair of effectiveKerningPairs) {
    const rClass = pair.rightGlyph.startsWith('@');
    const lClass = pair.leftGlyph.startsWith('@');
    if (!rClass && !lClass) tier1Exact.push(pair);
    else if (!rClass && lClass) tier2RightExact.push(pair);
    else if (rClass && !lClass) tier3LeftExact.push(pair);
    else tier4ClassClass.push(pair);
  }

  const format2Result = buildPairPosFormat2Subtable(
    tier4ClassClass,
    ctx.kerningClasses,
    ctx.glyphIdByName,
    ctx.variableMasters,
  );
  const lookupTier4HasRule = format2Result?.lookupHasRule ?? (() => false);

  // Merge Tiers 3 -> 2 -> 1 in ascending priority into Format 1 pair map
  const format1Map = new Map<string, CompiledVariableKernPair>();
  const setFormat1 = (
    rId: number,
    lId: number,
    value: number,
    variation: GposVariationIndex | null,
  ) => {
    if (rId <= 0 || lId <= 0) return;
    format1Map.set(`${rId}:${lId}`, { rightGlyphId: rId, leftGlyphId: lId, value, variation });
  };

  // Tier 3 (@class + exact): iterate in reverse so earlier rules win
  for (let i = tier3LeftExact.length - 1; i >= 0; i -= 1) {
    const pair = tier3LeftExact[i];
    const lId = ctx.glyphIdByName.get(pair.leftGlyph);
    if (lId === undefined || lId <= 0) continue;
    const variation = resolveKerningVariationIndex(
      ctx.variableMasters,
      pair.rightGlyph,
      pair.leftGlyph,
      pair.value,
    );
    const rIds = classMembersByTag.get(pair.rightGlyph) ?? [];
    for (const rId of rIds) {
      setFormat1(rId, lId, pair.value, variation);
    }
  }

  // Tier 2 (exact + @class): iterate in reverse so earlier rules win and override Tier 3
  for (let i = tier2RightExact.length - 1; i >= 0; i -= 1) {
    const pair = tier2RightExact[i];
    const rId = ctx.glyphIdByName.get(pair.rightGlyph);
    if (rId === undefined || rId <= 0) continue;
    const variation = resolveKerningVariationIndex(
      ctx.variableMasters,
      pair.rightGlyph,
      pair.leftGlyph,
      pair.value,
    );
    const lIds = classMembersByTag.get(pair.leftGlyph) ?? [];
    for (const lId of lIds) {
      setFormat1(rId, lId, pair.value, variation);
    }
  }

  // Tier 1 (exact + exact): highest precedence, overrides Tiers 2, 3, and 4
  for (const pair of tier1Exact) {
    const rId = ctx.glyphIdByName.get(pair.rightGlyph);
    const lId = ctx.glyphIdByName.get(pair.leftGlyph);
    if (rId !== undefined && rId > 0 && lId !== undefined && lId > 0) {
      const variation = resolveKerningVariationIndex(
        ctx.variableMasters,
        pair.rightGlyph,
        pair.leftGlyph,
        pair.value,
      );
      setFormat1(rId, lId, pair.value, variation);
    }
  }

  // Keep non-zero pairs, variable pairs, AND explicit 0u exceptions that cancel a Tier 4 class rule
  const exactPairs: CompiledVariableKernPair[] = [];
  let variableKernCount = format2Result?.variableCellCount ?? 0;
  for (const entry of format1Map.values()) {
    if (
      entry.value !== 0 ||
      entry.variation !== null ||
      lookupTier4HasRule(entry.rightGlyphId, entry.leftGlyphId)
    ) {
      exactPairs.push(entry);
      if (entry.variation) variableKernCount += 1;
    }
  }

  const kernSubtables: Uint8Array[] = [];
  const format1Sub = buildPairPosFormat1Subtable(exactPairs, { keepZeroValues: true });
  if (format1Sub) kernSubtables.push(format1Sub);
  if (format2Result) kernSubtables.push(format2Result.subtable);

  if (kernSubtables.length > 0) {
    lookups.push({
      featureTag: 'kern',
      lookupType: 2,
      lookupFlag: 0x0008, // IgnoreMarks
      subtables: kernSubtables,
    });
  }

  let variableAnchorCount = 0;

  // 2. Mark-to-Base (`mark` LookupType 4)
  let markBaseCount = 0;
  let markMarkCount = 0;
  if (ctx.enableMarkToBase) {
    const markGlyphs = ctx.glyphEntries.filter(
      (e) => e.glyph.category === 'diacritics' || e.glyph.form === 'mark',
    );
    const baseGlyphs = ctx.glyphEntries.filter(
      (e) =>
        e.glyphId > 0 &&
        e.glyph.category !== 'diacritics' &&
        e.glyph.form !== 'mark' &&
        e.glyph.productionName !== 'space',
    );

    const hasTopPair =
      markGlyphs.some((m) => findAnchor(m.glyph.anchors, 'mark_top')) &&
      baseGlyphs.some((b) => findAnchor(b.glyph.anchors, 'top'));
    const hasBottomPair =
      markGlyphs.some((m) => findAnchor(m.glyph.anchors, 'mark_bottom')) &&
      baseGlyphs.some((b) => findAnchor(b.glyph.anchors, 'bottom'));

    const classMapping: Array<{
      classIdx: number;
      baseClass: AnchorClass;
      markClass: AnchorClass;
    }> = [];
    if (hasTopPair) {
      classMapping.push({
        classIdx: classMapping.length,
        baseClass: 'top',
        markClass: 'mark_top',
      });
    }
    if (hasBottomPair) {
      classMapping.push({
        classIdx: classMapping.length,
        baseClass: 'bottom',
        markClass: 'mark_bottom',
      });
    }

    if (classMapping.length > 0) {
      const mEntries: Array<{
        glyphId: number;
        anchorClass: number;
        anchor: Anchor;
        variation?: VariableAnchorVariations | null;
      }> = [];
      for (const m of markGlyphs) {
        for (const cm of classMapping) {
          const anc = findAnchor(m.glyph.anchors, cm.markClass);
          if (anc) {
            mEntries.push({
              glyphId: m.glyphId,
              anchorClass: cm.classIdx,
              anchor: anc,
              variation: resolveAnchorVariationIndices(
                ctx.variableMasters,
                m.glyph.id,
                cm.markClass,
                anc,
              ),
            });
            break;
          }
        }
      }

      const bEntries: Array<{
        glyphId: number;
        anchorsByClass: Map<number, { anchor: Anchor; variation?: VariableAnchorVariations | null }>;
      }> = [];
      for (const b of baseGlyphs) {
        const anchorsByClass = new Map<
          number,
          { anchor: Anchor; variation?: VariableAnchorVariations | null }
        >();
        for (const cm of classMapping) {
          const anc = findAnchor(b.glyph.anchors, cm.baseClass);
          if (anc) {
            anchorsByClass.set(cm.classIdx, {
              anchor: anc,
              variation: resolveAnchorVariationIndices(
                ctx.variableMasters,
                b.glyph.id,
                cm.baseClass,
                anc,
              ),
            });
          }
        }
        if (anchorsByClass.size > 0) {
          bEntries.push({ glyphId: b.glyphId, anchorsByClass });
        }
      }

      const markRes = buildMarkToAnchorSubtable(mEntries, bEntries, classMapping.length);
      if (markRes) {
        markBaseCount = markRes.baseCount;
        markMarkCount = markRes.markCount;
        variableAnchorCount += markRes.variableAnchorCount;
        lookups.push({
          featureTag: 'mark',
          lookupType: 4,
          lookupFlag: 0x0000,
          subtables: [markRes.subtable],
        });
      }
    }
  }

  // 3. Mark-to-Mark (`mkmk` LookupType 6)
  let mkmkCount = 0;
  if (ctx.enableMarkToMark) {
    const marks = ctx.glyphEntries.filter(
      (e) => e.glyph.category === 'diacritics' || e.glyph.form === 'mark',
    );
    const hasTopStack =
      marks.some((m) => findAnchor(m.glyph.anchors, 'mark_top')) &&
      marks.some((m) => findAnchor(m.glyph.anchors, 'top'));
    const hasBottomStack =
      marks.some((m) => findAnchor(m.glyph.anchors, 'mark_bottom')) &&
      marks.some((m) => findAnchor(m.glyph.anchors, 'bottom'));

    const stackClasses: Array<{
      classIdx: number;
      baseClass: AnchorClass;
      markClass: AnchorClass;
    }> = [];
    if (hasTopStack) {
      stackClasses.push({
        classIdx: stackClasses.length,
        baseClass: 'top',
        markClass: 'mark_top',
      });
    }
    if (hasBottomStack) {
      stackClasses.push({
        classIdx: stackClasses.length,
        baseClass: 'bottom',
        markClass: 'mark_bottom',
      });
    }

    if (stackClasses.length > 0) {
      const m1Entries: Array<{
        glyphId: number;
        anchorClass: number;
        anchor: Anchor;
        variation?: VariableAnchorVariations | null;
      }> = [];
      const m2Entries: Array<{
        glyphId: number;
        anchorsByClass: Map<number, { anchor: Anchor; variation?: VariableAnchorVariations | null }>;
      }> = [];

      for (const m of marks) {
        for (const sc of stackClasses) {
          const anc = findAnchor(m.glyph.anchors, sc.markClass);
          if (anc) {
            m1Entries.push({
              glyphId: m.glyphId,
              anchorClass: sc.classIdx,
              anchor: anc,
              variation: resolveAnchorVariationIndices(
                ctx.variableMasters,
                m.glyph.id,
                sc.markClass,
                anc,
              ),
            });
            break;
          }
        }
        const m2Map = new Map<
          number,
          { anchor: Anchor; variation?: VariableAnchorVariations | null }
        >();
        for (const sc of stackClasses) {
          const anc = findAnchor(m.glyph.anchors, sc.baseClass);
          if (anc) {
            m2Map.set(sc.classIdx, {
              anchor: anc,
              variation: resolveAnchorVariationIndices(
                ctx.variableMasters,
                m.glyph.id,
                sc.baseClass,
                anc,
              ),
            });
          }
        }
        if (m2Map.size > 0) {
          m2Entries.push({ glyphId: m.glyphId, anchorsByClass: m2Map });
        }
      }

      const mkmkRes = buildMarkToAnchorSubtable(m1Entries, m2Entries, stackClasses.length);
      if (mkmkRes) {
        mkmkCount = mkmkRes.baseCount;
        variableAnchorCount += mkmkRes.variableAnchorCount;
        lookups.push({
          featureTag: 'mkmk',
          lookupType: 6,
          lookupFlag: 0x0000,
          subtables: [mkmkRes.subtable],
        });
      }
    }
  }

  // 4. Cursive Attachment (`curs` LookupType 3)
  let cursCount = 0;
  if (ctx.enableCursiveAttachment) {
    const cursEntries = ctx.glyphEntries.map((e) => {
      const entryAnc = findAnchor(e.glyph.anchors, 'entry');
      const exitAnc = findAnchor(e.glyph.anchors, 'exit');
      return {
        glyphId: e.glyphId,
        entry: entryAnc,
        entryVariation: entryAnc
          ? resolveAnchorVariationIndices(ctx.variableMasters, e.glyph.id, 'entry', entryAnc)
          : null,
        exit: exitAnc,
        exitVariation: exitAnc
          ? resolveAnchorVariationIndices(ctx.variableMasters, e.glyph.id, 'exit', exitAnc)
          : null,
      };
    });
    const cursRes = buildCursivePosSubtable(cursEntries);
    if (cursRes) {
      cursCount = cursRes.count;
      variableAnchorCount += cursRes.variableAnchorCount;
      lookups.push({
        featureTag: 'curs',
        lookupType: 3,
        lookupFlag: 0x0008, // IgnoreMarks
        subtables: [cursRes.subtable],
      });
    }
  }

  if (lookups.length === 0) {
    return {
      tableBytes: null,
      features: [],
      kernPairCount: 0,
      kernClassPairCount: 0,
      markBaseCount: 0,
      markMarkCount: 0,
      mkmkCount: 0,
      cursCount: 0,
      lookupCount: 0,
      variableAnchorCount: 0,
      variableKernCount: 0,
    };
  }

  // Feature ordering in OpenType FeatureList must be sorted ascending by ASCII tag
  const featureOrder: Array<'curs' | 'kern' | 'mark' | 'mkmk'> = ['curs', 'kern', 'mark', 'mkmk'];
  const activeFeatureTags = featureOrder.filter((tag) =>
    lookups.some((l) => l.featureTag === tag),
  );

  // LookupList binary
  const lookupBuffers: Uint8Array[] = lookups.map((lk) => {
    const headerLen = 6 + lk.subtables.length * 2;
    let pos = headerLen;
    const subOffsets: number[] = [];
    for (const sub of lk.subtables) {
      subOffsets.push(pos);
      pos += sub.length;
    }
    const lw = new BinaryWriter(pos);
    lw.writeUint16(lk.lookupType);
    lw.writeUint16(lk.lookupFlag);
    lw.writeUint16(lk.subtables.length);
    for (const off of subOffsets) lw.writeUint16(off);
    for (const sub of lk.subtables) lw.writeBytes(sub);
    return lw.toUint8Array();
  });

  const lookupListHeaderLen = 2 + lookupBuffers.length * 2;
  let lookupPos = lookupListHeaderLen;
  const lookupOffsets: number[] = [];
  for (const buf of lookupBuffers) {
    lookupOffsets.push(lookupPos);
    lookupPos += buf.length;
  }
  const lookupListW = new BinaryWriter(lookupPos);
  lookupListW.writeUint16(lookupBuffers.length);
  for (const off of lookupOffsets) lookupListW.writeUint16(off);
  for (const buf of lookupBuffers) lookupListW.writeBytes(buf);
  const lookupListBytes = lookupListW.toUint8Array();

  // FeatureList binary (sorted strictly ascending by tag)
  const featureTables: Array<{ tag: string; bytes: Uint8Array }> = activeFeatureTags.map((tag) => {
    const indices: number[] = [];
    lookups.forEach((lk, idx) => {
      if (lk.featureTag === tag) indices.push(idx);
    });
    const fw = new BinaryWriter(4 + indices.length * 2);
    fw.writeUint16(0); // featureParamsOffset = NULL
    fw.writeUint16(indices.length);
    for (const idx of indices) fw.writeUint16(idx);
    return { tag, bytes: fw.toUint8Array() };
  });

  const featureListHeaderLen = 2 + featureTables.length * 6;
  let featPos = featureListHeaderLen;
  const featOffsets: number[] = [];
  for (const ft of featureTables) {
    featOffsets.push(featPos);
    featPos += ft.bytes.length;
  }
  const featureListW = new BinaryWriter(featPos);
  featureListW.writeUint16(featureTables.length);
  for (let i = 0; i < featureTables.length; i += 1) {
    featureListW.writeTag(featureTables[i].tag);
    featureListW.writeUint16(featOffsets[i]);
  }
  for (const ft of featureTables) featureListW.writeBytes(ft.bytes);
  const featureListBytes = featureListW.toUint8Array();

  // ScriptList binary: 'DFLT' then 'arab'
  const scriptTags = ['DFLT', 'arab'];
  const langSysW = new BinaryWriter(6 + featureTables.length * 2);
  langSysW.writeUint16(0); // lookupOrderOffset = NULL
  langSysW.writeUint16(0xffff); // requiredFeatureIndex = none
  langSysW.writeUint16(featureTables.length);
  for (let i = 0; i < featureTables.length; i += 1) {
    langSysW.writeUint16(i);
  }
  const langSysBytes = langSysW.toUint8Array();
  const scriptW = new BinaryWriter(4 + langSysBytes.length);
  scriptW.writeUint16(4); // defaultLangSysOffset from Script start
  scriptW.writeUint16(0); // langSysCount = 0
  scriptW.writeBytes(langSysBytes);
  const scriptBytes = scriptW.toUint8Array();

  const scriptListHeaderLen = 2 + scriptTags.length * 6;
  const scriptListW = new BinaryWriter(scriptListHeaderLen + scriptBytes.length * scriptTags.length);
  scriptListW.writeUint16(scriptTags.length);
  for (let i = 0; i < scriptTags.length; i += 1) {
    scriptListW.writeTag(scriptTags[i]);
    scriptListW.writeUint16(scriptListHeaderLen + i * scriptBytes.length);
  }
  for (let i = 0; i < scriptTags.length; i += 1) {
    scriptListW.writeBytes(scriptBytes);
  }
  const scriptListBytes = scriptListW.toUint8Array();

  // Assemble GPOS v1.0
  const gposHeaderLen = 10;
  const scriptListOffset = gposHeaderLen;
  const featureListOffset = scriptListOffset + scriptListBytes.length;
  const lookupListOffset = featureListOffset + featureListBytes.length;

  const gposW = new BinaryWriter(lookupListOffset + lookupListBytes.length);
  gposW.writeUint16(1); // majorVersion
  gposW.writeUint16(0); // minorVersion
  gposW.writeUint16(scriptListOffset);
  gposW.writeUint16(featureListOffset);
  gposW.writeUint16(lookupListOffset);
  gposW.writeBytes(scriptListBytes);
  gposW.writeBytes(featureListBytes);
  gposW.writeBytes(lookupListBytes);

  return {
    tableBytes: gposW.toUint8Array(),
    features: activeFeatureTags,
    kernPairCount: exactPairs.length,
    kernClassPairCount: format2Result?.effectivePairs ?? 0,
    markBaseCount,
    markMarkCount,
    mkmkCount,
    cursCount,
    lookupCount: lookups.length,
    variableAnchorCount,
    variableKernCount,
  };
}

export interface GposBinaryInspection {
  versionMajor: number;
  versionMinor: number;
  scripts: string[];
  features: string[];
  lookups: Array<{
    lookupType: number;
    lookupFlag: number;
    subtableCount: number;
  }>;
  markSubtableSummary?: {
    markCount: number;
    baseCount: number;
    classCount: number;
  };
  mkmkSubtableSummary?: {
    mark1Count: number;
    mark2Count: number;
    classCount: number;
  };
  cursSubtableSummary?: {
    entryExitCount: number;
  };
}

export function inspectGposTableBinary(gposBytes: Uint8Array): GposBinaryInspection {
  const view = new DataView(gposBytes.buffer, gposBytes.byteOffset, gposBytes.byteLength);
  const versionMajor = view.getUint16(0, false);
  const versionMinor = view.getUint16(2, false);
  const scriptListOff = view.getUint16(4, false);
  const featureListOff = view.getUint16(6, false);
  const lookupListOff = view.getUint16(8, false);

  const readTag = (off: number) =>
    String.fromCharCode(gposBytes[off], gposBytes[off + 1], gposBytes[off + 2], gposBytes[off + 3]);

  const scriptCount = view.getUint16(scriptListOff, false);
  const scripts: string[] = [];
  for (let i = 0; i < scriptCount; i += 1) {
    scripts.push(readTag(scriptListOff + 2 + i * 6));
  }

  const featureCount = view.getUint16(featureListOff, false);
  const features: string[] = [];
  for (let i = 0; i < featureCount; i += 1) {
    features.push(readTag(featureListOff + 2 + i * 6));
  }

  const lookupCount = view.getUint16(lookupListOff, false);
  const lookups: Array<{ lookupType: number; lookupFlag: number; subtableCount: number }> = [];
  let markSubtableSummary: GposBinaryInspection['markSubtableSummary'];
  let mkmkSubtableSummary: GposBinaryInspection['mkmkSubtableSummary'];
  let cursSubtableSummary: GposBinaryInspection['cursSubtableSummary'];

  for (let i = 0; i < lookupCount; i += 1) {
    const lkRel = view.getUint16(lookupListOff + 2 + i * 2, false);
    const lkOff = lookupListOff + lkRel;
    const lookupType = view.getUint16(lkOff, false);
    const lookupFlag = view.getUint16(lkOff + 2, false);
    const subtableCount = view.getUint16(lkOff + 4, false);
    lookups.push({ lookupType, lookupFlag, subtableCount });

    if (subtableCount > 0) {
      const subRel = view.getUint16(lkOff + 6, false);
      const subOff = lkOff + subRel;
      if (lookupType === 4) {
        const markCovOff = subOff + view.getUint16(subOff + 2, false);
        const baseCovOff = subOff + view.getUint16(subOff + 4, false);
        const classCount = view.getUint16(subOff + 6, false);
        markSubtableSummary = {
          markCount: view.getUint16(markCovOff + 2, false),
          baseCount: view.getUint16(baseCovOff + 2, false),
          classCount,
        };
      } else if (lookupType === 6) {
        const m1CovOff = subOff + view.getUint16(subOff + 2, false);
        const m2CovOff = subOff + view.getUint16(subOff + 4, false);
        const classCount = view.getUint16(subOff + 6, false);
        mkmkSubtableSummary = {
          mark1Count: view.getUint16(m1CovOff + 2, false),
          mark2Count: view.getUint16(m2CovOff + 2, false),
          classCount,
        };
      } else if (lookupType === 3) {
        cursSubtableSummary = {
          entryExitCount: view.getUint16(subOff + 4, false),
        };
      }
    }
  }

  return {
    versionMajor,
    versionMinor,
    scripts,
    features,
    lookups,
    markSubtableSummary,
    mkmkSubtableSummary,
    cursSubtableSummary,
  };
}
