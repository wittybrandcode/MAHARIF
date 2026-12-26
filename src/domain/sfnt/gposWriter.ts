import type { Anchor, AnchorClass, GlyphDefinition, KerningClass, KerningPair } from '../types';
import {
  buildCursivePosSubtable,
  buildMarkToAnchorSubtable,
  buildMarkToLigatureSubtable,
  buildPairPosFormat1Subtables,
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
// Supports LookupType 2 (PairPos), 3 (Cursive RTL), 4 (MarkToBase),
// 5 (MarkToLigature), 6 (MarkToMark), and 9 (ExtensionPos overflow wrapper).
// ---------------------------------------------------------------------------

export const GPOS_LOOKUP_FLAG_RTL = 0x0001;
export const GPOS_LOOKUP_FLAG_IGNORE_MARKS = 0x0008;
export const GPOS_LOOKUP_FLAG_CURS_RTL = GPOS_LOOKUP_FLAG_RTL | GPOS_LOOKUP_FLAG_IGNORE_MARKS; // 0x0009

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
  /** Optional test hook to force ExtensionPos (LookupType 9) wrapping below 65,535 bytes. */
  extensionThresholdBytes?: number;
}

export interface GposBuildStats {
  tableBytes: Uint8Array | null;
  features: string[];
  kernPairCount: number;
  kernClassPairCount: number;
  markBaseCount: number;
  markLigCount?: number;
  markMarkCount: number;
  mkmkCount: number;
  cursCount: number;
  lookupCount: number;
  usedExtensionPos?: boolean;
  variableAnchorCount?: number;
  variableKernCount?: number;
}

interface BuiltGposLookup {
  featureTag: 'kern' | 'mark' | 'mkmk' | 'curs';
  lookupType: number;
  lookupFlag: number;
  subtables: Uint8Array[];
}

function isLigatureGlyph(glyph: GlyphDefinition): boolean {
  return glyph.category === 'ligatures' || glyph.form === 'ligature';
}

function getLigatureComponentCount(glyph: GlyphDefinition): number {
  if (Array.isArray(glyph.ligatureComponents) && glyph.ligatureComponents.length >= 2) {
    return glyph.ligatureComponents.length;
  }
  let maxExplicit = 0;
  for (const a of glyph.anchors) {
    if (typeof a.ligatureComponent === 'number' && a.ligatureComponent > maxExplicit) {
      maxExplicit = a.ligatureComponent;
    } else {
      const m = /^(?:top|bottom)_(\d+)$/.exec(a.name);
      if (m) {
        const idx = Number.parseInt(m[1], 10);
        if (idx > maxExplicit) maxExplicit = idx;
      }
    }
  }
  return Math.max(2, maxExplicit);
}

function estimateGlyphHorizontalSpan(glyph: GlyphDefinition): { minX: number; maxX: number } {
  const assetBounds = glyph.asset?.boundsInFontUnits;
  if (assetBounds && assetBounds.width > 10) {
    const sx = glyph.metrics.scaleX || 1;
    const ox = glyph.metrics.offsetX || 0;
    const x1 = assetBounds.minX * sx + ox;
    const x2 = assetBounds.maxX * sx + ox;
    return { minX: Math.min(x1, x2), maxX: Math.max(x1, x2) };
  }
  const aw = Math.max(120, glyph.metrics.advanceWidth || 600);
  const lsb = Math.max(0, Math.min(aw * 0.25, glyph.metrics.leftSideBearing || aw * 0.08));
  const rsb = Math.max(0, Math.min(aw * 0.25, glyph.metrics.rightSideBearing || aw * 0.08));
  return { minX: lsb, maxX: Math.max(lsb + 80, aw - rsb) };
}

function findExplicitLigatureComponentAnchor(
  anchors: Anchor[],
  baseClass: AnchorClass,
  componentIndexZeroBased: number,
): Anchor | undefined {
  const oneBased = componentIndexZeroBased + 1;
  return (
    anchors.find((a) => a.anchorClass === baseClass && a.ligatureComponent === oneBased) ??
    anchors.find((a) => a.anchorClass === baseClass && a.name === `${baseClass}_${oneBased}`)
  );
}

function resolveLigatureComponentAnchor(
  glyph: GlyphDefinition,
  baseClass: AnchorClass,
  componentIndexZeroBased: number,
  componentCount: number,
): Anchor | undefined {
  const explicit = findExplicitLigatureComponentAnchor(
    glyph.anchors,
    baseClass,
    componentIndexZeroBased,
  );
  if (explicit) return explicit;

  const fallbackBase = glyph.anchors.find(
    (a) => a.anchorClass === baseClass && a.ligatureComponent === undefined,
  );
  if (!fallbackBase) return undefined;

  // Synthesize distinct per-component X positions in Arabic RTL order:
  // component 0 (e.g. Lam in `lam_alef`) sits on the RIGHT side; last component (Alef) sits on the LEFT.
  const { minX, maxX } = estimateGlyphHorizontalSpan(glyph);
  const span = Math.max(80, maxX - minX);
  const ratioFromLeft = (componentCount - 1 - componentIndexZeroBased + 0.5) / componentCount;
  const synthesizedX = Math.round(minX + span * ratioFromLeft);

  return {
    ...fallbackBase,
    id: `${fallbackBase.id}_comp_${componentIndexZeroBased + 1}`,
    name: `${baseClass}_${componentIndexZeroBased + 1}`,
    x: synthesizedX,
    y: Math.round(fallbackBase.y),
    ligatureComponent: componentIndexZeroBased + 1,
  };
}

function serializeLookupList(
  lookups: BuiltGposLookup[],
  extensionThreshold = 0xffff,
): { bytes: Uint8Array; usedExtensionPos: boolean } {
  // First try compact direct encoding
  let needsExtension = false;
  const directLookupBuffers: Uint8Array[] = [];

  for (const lk of lookups) {
    const headerLen = 6 + lk.subtables.length * 2;
    let pos = headerLen;
    for (const sub of lk.subtables) {
      if (pos > extensionThreshold) {
        needsExtension = true;
        break;
      }
      pos += sub.length;
    }
    if (needsExtension) break;
  }

  if (!needsExtension) {
    const lookupListHeaderLen = 2 + lookups.length * 2;
    let lookupPos = lookupListHeaderLen;
    const lookupOffsets: number[] = [];

    for (const lk of lookups) {
      if (lookupPos > extensionThreshold) {
        needsExtension = true;
        break;
      }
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
      const buf = lw.toUint8Array();
      lookupOffsets.push(lookupPos);
      directLookupBuffers.push(buf);
      lookupPos += buf.length;
    }

    if (!needsExtension) {
      const lookupListW = new BinaryWriter(lookupPos);
      lookupListW.writeUint16(directLookupBuffers.length);
      for (const off of lookupOffsets) lookupListW.writeUint16(off);
      for (const buf of directLookupBuffers) lookupListW.writeBytes(buf);
      return { bytes: lookupListW.toUint8Array(), usedExtensionPos: false };
    }
  }

  // ExtensionPos (LookupType 9) encoding:
  // Place all Lookup headers + 8-byte ExtensionPosFormat1 records contiguously at the front
  // so every 16-bit offset stays tiny, then place all actual subtable payloads right after,
  // referenced by 32-bit `extensionOffset` from each 8-byte ExtensionPos record.
  const lookupListHeaderLen = 2 + lookups.length * 2;
  const lookupOffsets: number[] = [];
  const extStubAbsOffsetsByLookup: number[][] = [];
  let frontPos = lookupListHeaderLen;

  for (const lk of lookups) {
    lookupOffsets.push(frontPos);
    const lkHeaderLen = 6 + lk.subtables.length * 2;
    const stubOffsets: number[] = [];
    for (let s = 0; s < lk.subtables.length; s += 1) {
      stubOffsets.push(frontPos + lkHeaderLen + s * 8);
    }
    extStubAbsOffsetsByLookup.push(stubOffsets);
    frontPos += lkHeaderLen + lk.subtables.length * 8;
  }

  let payloadPos = frontPos;
  const payloadAbsOffsetsByLookup: number[][] = [];
  for (const lk of lookups) {
    const absOffsets: number[] = [];
    for (const sub of lk.subtables) {
      absOffsets.push(payloadPos);
      payloadPos += sub.length;
    }
    payloadAbsOffsetsByLookup.push(absOffsets);
  }

  const w = new BinaryWriter(payloadPos);
  w.writeUint16(lookups.length);
  for (const off of lookupOffsets) {
    w.writeUint16(off);
  }

  for (let i = 0; i < lookups.length; i += 1) {
    const lk = lookups[i];
    const lkHeaderLen = 6 + lk.subtables.length * 2;
    w.writeUint16(9); // LookupType 9 = ExtensionPos
    w.writeUint16(lk.lookupFlag);
    w.writeUint16(lk.subtables.length);
    for (let s = 0; s < lk.subtables.length; s += 1) {
      w.writeUint16(lkHeaderLen + s * 8);
    }
    for (let s = 0; s < lk.subtables.length; s += 1) {
      const stubAbs = extStubAbsOffsetsByLookup[i][s];
      const payloadAbs = payloadAbsOffsetsByLookup[i][s];
      w.writeUint16(1); // ExtensionPosFormat1
      w.writeUint16(lk.lookupType); // real LookupType (2, 3, 4, 5, 6)
      w.writeUint32(payloadAbs - stubAbs); // Offset32 from start of ExtensionPosFormat1
    }
  }

  for (const lk of lookups) {
    for (const sub of lk.subtables) {
      w.writeBytes(sub);
    }
  }

  return { bytes: w.toUint8Array(), usedExtensionPos: true };
}

export function buildGposTable(ctx: BuildGposContext): GposBuildStats {
  const lookups: BuiltGposLookup[] = [];

  // 1. Kerning (`kern` LookupType 2): strict 4-tier OpenType precedence:
  //    Tier 1: exact + exact
  //    Tier 2: exact + @class
  //    Tier 3: @class + exact
  //    Tier 4: @class + @class
  //    Tiers 1..3 compile into Format 1 (Subtable 0..k) ahead of Tier 4 Format 2,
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

  // If Tier 4 Format 2 overflowed 64KB and returned null, safely expand Tier 4 first into chunked Format 1
  if (!format2Result && tier4ClassClass.length > 0) {
    for (let i = tier4ClassClass.length - 1; i >= 0; i -= 1) {
      const pair = tier4ClassClass[i];
      const variation = resolveKerningVariationIndex(
        ctx.variableMasters,
        pair.rightGlyph,
        pair.leftGlyph,
        pair.value,
      );
      const rIds = classMembersByTag.get(pair.rightGlyph) ?? [];
      const lIds = classMembersByTag.get(pair.leftGlyph) ?? [];
      for (const rId of rIds) {
        for (const lId of lIds) {
          setFormat1(rId, lId, pair.value, variation);
        }
      }
    }
  }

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

  const kernSubtables: Uint8Array[] = [
    ...buildPairPosFormat1Subtables(exactPairs, { keepZeroValues: true }),
  ];
  if (format2Result) kernSubtables.push(format2Result.subtable);

  if (kernSubtables.length > 0) {
    lookups.push({
      featureTag: 'kern',
      lookupType: 2,
      lookupFlag: GPOS_LOOKUP_FLAG_IGNORE_MARKS, // 0x0008
      subtables: kernSubtables,
    });
  }

  let variableAnchorCount = 0;

  // 2. Mark-to-Base (`mark` LookupType 4) & Mark-to-Ligature (`mark` LookupType 5)
  let markBaseCount = 0;
  let markLigCount = 0;
  let markMarkCount = 0;
  if (ctx.enableMarkToBase) {
    const markGlyphs = ctx.glyphEntries.filter(
      (e) => e.glyph.category === 'diacritics' || e.glyph.form === 'mark',
    );
    const nonMarkGlyphs = ctx.glyphEntries.filter(
      (e) =>
        e.glyphId > 0 &&
        e.glyph.category !== 'diacritics' &&
        e.glyph.form !== 'mark' &&
        e.glyph.productionName !== 'space',
    );
    const baseGlyphs = nonMarkGlyphs.filter((e) => !isLigatureGlyph(e.glyph));
    const ligatureGlyphs = nonMarkGlyphs.filter((e) => isLigatureGlyph(e.glyph));

    const hasTopPair =
      markGlyphs.some((m) => findAnchor(m.glyph.anchors, 'mark_top')) &&
      nonMarkGlyphs.some((b) => findAnchor(b.glyph.anchors, 'top'));
    const hasBottomPair =
      markGlyphs.some((m) => findAnchor(m.glyph.anchors, 'mark_bottom')) &&
      nonMarkGlyphs.some((b) => findAnchor(b.glyph.anchors, 'bottom'));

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

      // 2a. MarkToBase (LookupType 4) for GDEF Class 1 base glyphs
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

      // 2b. MarkToLigature (LookupType 5) for GDEF Class 2 ligature glyphs (e.g. lam_alef)
      const ligEntries: Array<{
        glyphId: number;
        components: Array<
          Map<number, { anchor: Anchor; variation?: VariableAnchorVariations | null }>
        >;
      }> = [];
      for (const lig of ligatureGlyphs) {
        const compCount = getLigatureComponentCount(lig.glyph);
        const components: Array<
          Map<number, { anchor: Anchor; variation?: VariableAnchorVariations | null }>
        > = [];
        let hasAnyAnchor = false;
        for (let compIdx = 0; compIdx < compCount; compIdx += 1) {
          const compMap = new Map<
            number,
            { anchor: Anchor; variation?: VariableAnchorVariations | null }
          >();
          for (const cm of classMapping) {
            const anc = resolveLigatureComponentAnchor(
              lig.glyph,
              cm.baseClass,
              compIdx,
              compCount,
            );
            if (anc) {
              hasAnyAnchor = true;
              compMap.set(cm.classIdx, {
                anchor: anc,
                variation: resolveAnchorVariationIndices(
                  ctx.variableMasters,
                  lig.glyph.id,
                  cm.baseClass,
                  anc,
                ),
              });
            }
          }
          components.push(compMap);
        }
        if (hasAnyAnchor) {
          ligEntries.push({ glyphId: lig.glyphId, components });
        }
      }

      const markLigRes = buildMarkToLigatureSubtable(mEntries, ligEntries, classMapping.length);
      if (markLigRes) {
        markLigCount = markLigRes.ligatureCount;
        if (markMarkCount === 0) {
          markMarkCount = markLigRes.markCount;
        }
        variableAnchorCount += markLigRes.variableAnchorCount;
        lookups.push({
          featureTag: 'mark',
          lookupType: 5,
          lookupFlag: 0x0000,
          subtables: [markLigRes.subtable],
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
  // Per OpenType spec for Arabic RTL cursive chains, RightToLeft (0x0001) MUST be set
  // alongside IgnoreMarks (0x0008) -> 0x0009 so the last glyph stays anchored on baseline
  // and preceding glyphs step up cleanly in RTL reading order.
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
        lookupFlag: GPOS_LOOKUP_FLAG_CURS_RTL, // 0x0009 (RightToLeft | IgnoreMarks)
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
      markLigCount: 0,
      markMarkCount: 0,
      mkmkCount: 0,
      cursCount: 0,
      lookupCount: 0,
      usedExtensionPos: false,
      variableAnchorCount: 0,
      variableKernCount: 0,
    };
  }

  // Feature ordering in OpenType FeatureList must be sorted ascending by ASCII tag
  const featureOrder: Array<'curs' | 'kern' | 'mark' | 'mkmk'> = ['curs', 'kern', 'mark', 'mkmk'];
  const activeFeatureTags = featureOrder.filter((tag) =>
    lookups.some((l) => l.featureTag === tag),
  );

  // LookupList binary (auto-wraps in ExtensionPos LookupType 9 if any Uint16 offset would overflow)
  const { bytes: lookupListBytes, usedExtensionPos } = serializeLookupList(
    lookups,
    ctx.extensionThresholdBytes ?? 0xffff,
  );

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
    markLigCount,
    markMarkCount,
    mkmkCount,
    cursCount,
    lookupCount: lookups.length,
    usedExtensionPos,
    variableAnchorCount,
    variableKernCount,
  };
}

export { inspectGposTableBinary, type GposBinaryInspection } from './gposInspector';

