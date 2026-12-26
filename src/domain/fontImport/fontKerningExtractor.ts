import type * as opentypeNamespace from 'opentype.js';
import { makeKerningPairId } from '../kerningEngine';
import { parseSfntContainer } from '../sfnt/sfntContainer';
import type { KerningClass, KerningPair } from '../types';
import type { MatchedFontGlyph } from './fontImportTypes';

// ---------------------------------------------------------------------------
// Direct Binary GPOS PairPos (Format 1, Format 2 & Extension T9) + Legacy kern
// Eliminates O(N^2) opentype.js polling, removes the 1500-pair cap, and
// materializes real OpenType kerning classes (`KerningClass[]`).
// ---------------------------------------------------------------------------

export interface ExtractedKerningData {
  kerningPairs: KerningPair[];
  kerningClasses: KerningClass[];
}

const MAX_LEGACY_KERN_PAIRS = 50_000;

function readTag(bytes: Uint8Array, offset: number): string {
  if (offset < 0 || offset + 4 > bytes.length) return '';
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3],
  );
}

function readUint16Safe(view: DataView, offset: number): number | null {
  if (offset < 0 || offset + 2 > view.byteLength) return null;
  return view.getUint16(offset, false);
}

function readInt16Safe(view: DataView, offset: number): number | null {
  if (offset < 0 || offset + 2 > view.byteLength) return null;
  return view.getInt16(offset, false);
}

function readUint32Safe(view: DataView, offset: number): number | null {
  if (offset < 0 || offset + 4 > view.byteLength) return null;
  return view.getUint32(offset, false);
}

function countValueRecordBytes(valueFormat: number): number {
  let bits = 0;
  let v = valueFormat & 0x00ff;
  while (v !== 0) {
    bits += v & 1;
    v >>>= 1;
  }
  return bits * 2;
}

/**
 * Reads the horizontal kerning value from a GPOS ValueRecord.
 * Prefers `XAdvance` (bit 0x0004), falling back to `XPlacement` (bit 0x0001) if only XPlacement is present.
 */
function readValueRecordKern(view: DataView, offset: number, valueFormat: number): number {
  if ((valueFormat & 0x0004) !== 0) {
    let fieldIdx = 0;
    if ((valueFormat & 0x0001) !== 0) fieldIdx += 1;
    if ((valueFormat & 0x0002) !== 0) fieldIdx += 1;
    return readInt16Safe(view, offset + fieldIdx * 2) ?? 0;
  }
  if ((valueFormat & 0x0001) !== 0) {
    return readInt16Safe(view, offset) ?? 0;
  }
  return 0;
}

function parseCoverageTable(view: DataView, covOffset: number): number[] {
  const format = readUint16Safe(view, covOffset);
  if (format === 1) {
    const count = readUint16Safe(view, covOffset + 2);
    if (count === null || count > 65535) return [];
    const glyphs: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const gid = readUint16Safe(view, covOffset + 4 + i * 2);
      if (gid === null) break;
      glyphs.push(gid);
    }
    return glyphs;
  }
  if (format === 2) {
    const rangeCount = readUint16Safe(view, covOffset + 2);
    if (rangeCount === null || rangeCount > 65535) return [];
    const glyphs: number[] = [];
    for (let i = 0; i < rangeCount; i += 1) {
      const recOff = covOffset + 4 + i * 6;
      const startGid = readUint16Safe(view, recOff);
      const endGid = readUint16Safe(view, recOff + 2);
      if (startGid === null || endGid === null || endGid < startGid) continue;
      if (endGid - startGid > 65535) continue;
      for (let g = startGid; g <= endGid; g += 1) {
        glyphs.push(g);
      }
    }
    return glyphs;
  }
  return [];
}

function parseClassDefTable(
  view: DataView,
  classDefOffset: number,
  allowedGids: ReadonlySet<number>,
): Map<number, number[]> {
  const result = new Map<number, number[]>();
  const add = (cls: number, gid: number) => {
    if (!allowedGids.has(gid)) return;
    let list = result.get(cls);
    if (!list) {
      list = [];
      result.set(cls, list);
    }
    list.push(gid);
  };

  const format = readUint16Safe(view, classDefOffset);
  if (format === 1) {
    const startGid = readUint16Safe(view, classDefOffset + 2);
    const glyphCount = readUint16Safe(view, classDefOffset + 4);
    if (startGid === null || glyphCount === null || glyphCount > 65535) return result;
    for (let i = 0; i < glyphCount; i += 1) {
      const gid = startGid + i;
      if (!allowedGids.has(gid)) continue;
      const cls = readUint16Safe(view, classDefOffset + 6 + i * 2);
      if (cls !== null && cls > 0) add(cls, gid);
    }
    return result;
  }
  if (format === 2) {
    const rangeCount = readUint16Safe(view, classDefOffset + 2);
    if (rangeCount === null || rangeCount > 65535) return result;
    for (let i = 0; i < rangeCount; i += 1) {
      const recOff = classDefOffset + 4 + i * 6;
      const startGid = readUint16Safe(view, recOff);
      const endGid = readUint16Safe(view, recOff + 2);
      const cls = readUint16Safe(view, recOff + 4);
      if (startGid === null || endGid === null || cls === null || endGid < startGid) continue;
      if (cls === 0 || endGid - startGid > 65535) continue;
      for (let g = startGid; g <= endGid; g += 1) {
        if (allowedGids.has(g)) add(cls, g);
      }
    }
    return result;
  }
  return result;
}

function sanitizeClassSlug(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  return cleaned.slice(0, 18) || 'grp';
}

/**
 * Extracts OpenType GPOS `PairPos` (Format 1 exact pairs, Format 2 class-to-class matrices,
 * and LookupType 9 ExtensionPos wrappers) plus legacy `kern` fallback directly from SFNT bytes.
 * Materializes genuine `KerningClass` records and imposes no artificial 1500-pair cap.
 */
export function extractFontKerningData(
  sfntBytes: Uint8Array,
  font: opentypeNamespace.Font,
  matchedGlyphs: MatchedFontGlyph[],
  coordScale: number,
  detectedFeaturesSet: Set<string>,
): ExtractedKerningData {
  const kerningPairs: KerningPair[] = [];
  const kerningClasses: KerningClass[] = [];

  const prodBySourceIndex = new Map<number, string>();
  const mappedGidSet = new Set<number>();
  for (const item of matchedGlyphs) {
    if (!item.isSpace && item.sourceGlyphIndex > 0) {
      prodBySourceIndex.set(item.sourceGlyphIndex, item.productionName);
      mappedGidSet.add(item.sourceGlyphIndex);
    }
  }

  const seenPairKeys = new Set<string>();
  const exactZeroExceptionKeys = new Set<string>();
  const classTagBySig = new Map<string, string>();
  const usedClassNames = new Set<string>();
  let classSeq = 1;

  const getOrCreateClassTag = (side: 'R' | 'L', members: string[]): string => {
    const uniqueSorted = Array.from(new Set(members)).sort();
    if (uniqueSorted.length === 1) return uniqueSorted[0];
    const sig = `${side}:${uniqueSorted.join('|')}`;
    const existing = classTagBySig.get(sig);
    if (existing) return existing;

    const baseSlug = sanitizeClassSlug(uniqueSorted[0]);
    let candidate = `@kern_${side.toLowerCase()}_${baseSlug}`;
    while (usedClassNames.has(candidate)) {
      candidate = `@kern_${side.toLowerCase()}_${baseSlug}_${classSeq++}`;
    }
    usedClassNames.add(candidate);
    classTagBySig.set(sig, candidate);
    kerningClasses.push({
      id: `kc_imp_${side.toLowerCase()}_${kerningClasses.length + 1}`,
      name: candidate,
      members: uniqueSorted,
    });
    return candidate;
  };

  let extractedAnyGposKern = false;

  // 1. Direct binary GPOS `PairPos` parsing (Format 1, Format 2, and ExtensionPos Type 9)
  let gposBytes: Uint8Array | undefined;
  try {
    gposBytes = parseSfntContainer(sfntBytes).tables.get('GPOS');
  } catch {
    gposBytes = undefined;
  }

  if (gposBytes && gposBytes.length >= 10) {
    const view = new DataView(gposBytes.buffer, gposBytes.byteOffset, gposBytes.byteLength);
    const featureListOffset = readUint16Safe(view, 6);
    const lookupListOffset = readUint16Safe(view, 8);

    if (featureListOffset !== null && lookupListOffset !== null) {
      const kernLookupIndices = new Set<number>();
      const featureCount = readUint16Safe(view, featureListOffset) ?? 0;
      for (let i = 0; i < featureCount; i += 1) {
        const recOff = featureListOffset + 2 + i * 6;
        const tag = readTag(gposBytes, recOff);
        const featRel = readUint16Safe(view, recOff + 4);
        if (tag !== 'kern' || featRel === null) continue;
        detectedFeaturesSet.add('kern');
        const featOff = featureListOffset + featRel;
        const lkIndexCount = readUint16Safe(view, featOff + 2) ?? 0;
        for (let j = 0; j < lkIndexCount; j += 1) {
          const lkIdx = readUint16Safe(view, featOff + 4 + j * 2);
          if (lkIdx !== null) kernLookupIndices.add(lkIdx);
        }
      }

      const processPairPosSubtable = (lookupType: number, subOff: number, depth = 0) => {
        if (depth > 4 || subOff <= 0 || subOff >= gposBytes!.length) return;

        if (lookupType === 9) {
          const posFormat = readUint16Safe(view, subOff);
          const extType = readUint16Safe(view, subOff + 2);
          const extOffset = readUint32Safe(view, subOff + 4);
          if (posFormat === 1 && extType !== null && extOffset !== null && extType !== 9) {
            processPairPosSubtable(extType, subOff + extOffset, depth + 1);
          }
          return;
        }

        if (lookupType !== 2) return;
        const posFormat = readUint16Safe(view, subOff);
        const covRel = readUint16Safe(view, subOff + 2);
        const valFmt1 = readUint16Safe(view, subOff + 4);
        const valFmt2 = readUint16Safe(view, subOff + 6);
        if (posFormat === null || covRel === null || valFmt1 === null || valFmt2 === null) return;

        const val1Bytes = countValueRecordBytes(valFmt1);
        const val2Bytes = countValueRecordBytes(valFmt2);

        if (posFormat === 1) {
          const pairSetCount = readUint16Safe(view, subOff + 8);
          if (pairSetCount === null) return;
          const firstGlyphs = parseCoverageTable(view, subOff + covRel);
          const len = Math.min(pairSetCount, firstGlyphs.length);
          const recordStride = 2 + val1Bytes + val2Bytes;

          for (let i = 0; i < len; i += 1) {
            const firstGid = firstGlyphs[i];
            const rightProd = prodBySourceIndex.get(firstGid);
            if (!rightProd) continue;
            const pairSetRel = readUint16Safe(view, subOff + 10 + i * 2);
            if (pairSetRel === null || pairSetRel === 0) continue;
            const psOff = subOff + pairSetRel;
            const pairValueCount = readUint16Safe(view, psOff);
            if (pairValueCount === null) continue;

            for (let j = 0; j < pairValueCount; j += 1) {
              const recOff = psOff + 2 + j * recordStride;
              const secondGid = readUint16Safe(view, recOff);
              if (secondGid === null) break;
              const leftProd = prodBySourceIndex.get(secondGid);
              if (!leftProd) continue;

              let rawKern = readValueRecordKern(view, recOff + 2, valFmt1);
              if (rawKern === 0 && val2Bytes > 0) {
                rawKern = readValueRecordKern(view, recOff + 2 + val1Bytes, valFmt2);
              }
              const scaledKern = Math.max(-2000, Math.min(2000, Math.round(rawKern * coordScale)));
              const key = `${rightProd}|${leftProd}`;
              if (seenPairKeys.has(key) || exactZeroExceptionKeys.has(key)) continue;

              if (scaledKern === 0) {
                exactZeroExceptionKeys.add(key);
                continue;
              }

              seenPairKeys.add(key);
              extractedAnyGposKern = true;
              kerningPairs.push({
                id: makeKerningPairId(rightProd, leftProd),
                rightGlyph: rightProd,
                leftGlyph: leftProd,
                value: scaledKern,
              });
            }
          }
          return;
        }

        if (posFormat === 2) {
          const classDef1Rel = readUint16Safe(view, subOff + 8);
          const classDef2Rel = readUint16Safe(view, subOff + 10);
          const class1Count = readUint16Safe(view, subOff + 12);
          const class2Count = readUint16Safe(view, subOff + 14);
          if (
            classDef1Rel === null ||
            classDef2Rel === null ||
            class1Count === null ||
            class2Count === null ||
            class1Count === 0 ||
            class2Count === 0
          ) {
            return;
          }

          const coveredFirstGlyphs = parseCoverageTable(view, subOff + covRel);
          const coveredMappedFirst = new Set<number>();
          for (const gid of coveredFirstGlyphs) {
            if (mappedGidSet.has(gid)) coveredMappedFirst.add(gid);
          }
          if (coveredMappedFirst.size === 0) return;

          const class1Gids = parseClassDefTable(view, subOff + classDef1Rel, coveredMappedFirst);
          // Any covered glyph not explicitly assigned to class >= 1 belongs to class 0
          const explicitlyAssigned1 = new Set<number>();
          for (const list of class1Gids.values()) {
            for (const g of list) explicitlyAssigned1.add(g);
          }
          const class0First: number[] = [];
          for (const g of coveredMappedFirst) {
            if (!explicitlyAssigned1.has(g)) class0First.push(g);
          }
          if (class0First.length > 0) {
            class1Gids.set(0, class0First);
          }

          const class2Gids = parseClassDefTable(view, subOff + classDef2Rel, mappedGidSet);

          const class1Prods = new Map<number, string[]>();
          for (const [cls, gids] of class1Gids.entries()) {
            const prods = gids
              .map((gid) => prodBySourceIndex.get(gid))
              .filter((p): p is string => Boolean(p));
            if (prods.length > 0) class1Prods.set(cls, prods);
          }

          const class2Prods = new Map<number, string[]>();
          for (const [cls, gids] of class2Gids.entries()) {
            const prods = gids
              .map((gid) => prodBySourceIndex.get(gid))
              .filter((p): p is string => Boolean(p));
            if (prods.length > 0) class2Prods.set(cls, prods);
          }

          const cellStride = val1Bytes + val2Bytes;
          if (cellStride === 0) return;
          const matrixBase = subOff + 16;

          for (const [c1, rProds] of class1Prods.entries()) {
            if (c1 >= class1Count) continue;
            for (const [c2, lProds] of class2Prods.entries()) {
              if (c2 >= class2Count) continue;
              const cellOff = matrixBase + (c1 * class2Count + c2) * cellStride;
              let rawKern = readValueRecordKern(view, cellOff, valFmt1);
              if (rawKern === 0 && val2Bytes > 0) {
                rawKern = readValueRecordKern(view, cellOff + val1Bytes, valFmt2);
              }
              if (rawKern === 0) continue;
              const scaledKern = Math.max(-2000, Math.min(2000, Math.round(rawKern * coordScale)));
              if (scaledKern === 0) continue;

              const rightToken = getOrCreateClassTag('R', rProds);
              const leftToken = getOrCreateClassTag('L', lProds);
              const key = `${rightToken}|${leftToken}`;
              if (seenPairKeys.has(key)) continue;

              seenPairKeys.add(key);
              extractedAnyGposKern = true;
              kerningPairs.push({
                id: makeKerningPairId(rightToken, leftToken),
                rightGlyph: rightToken,
                leftGlyph: leftToken,
                value: scaledKern,
              });

              // Preserve any explicit 0u Format-1 exceptions that cancelled this class rule
              for (const rp of rProds) {
                for (const lp of lProds) {
                  const exKey = `${rp}|${lp}`;
                  if (exactZeroExceptionKeys.has(exKey) && !seenPairKeys.has(exKey)) {
                    seenPairKeys.add(exKey);
                    kerningPairs.push({
                      id: makeKerningPairId(rp, lp),
                      rightGlyph: rp,
                      leftGlyph: lp,
                      value: 0,
                    });
                  }
                }
              }
            }
          }
        }
      };

      const lookupCount = readUint16Safe(view, lookupListOffset) ?? 0;
      const targetLookups =
        kernLookupIndices.size > 0
          ? Array.from(kernLookupIndices).sort((a, b) => a - b)
          : Array.from({ length: lookupCount }, (_, idx) => idx);

      for (const lkIdx of targetLookups) {
        if (lkIdx < 0 || lkIdx >= lookupCount) continue;
        const lkRel = readUint16Safe(view, lookupListOffset + 2 + lkIdx * 2);
        if (lkRel === null) continue;
        const lkOff = lookupListOffset + lkRel;
        const lookupType = readUint16Safe(view, lkOff);
        const subtableCount = readUint16Safe(view, lkOff + 4);
        if (lookupType === null || subtableCount === null) continue;
        if (lookupType !== 2 && lookupType !== 9) continue;

        for (let s = 0; s < subtableCount; s += 1) {
          const subRel = readUint16Safe(view, lkOff + 6 + s * 2);
          if (subRel === null) continue;
          processPairPosSubtable(lookupType, lkOff + subRel);
        }
      }
    }
  }

  // 2. Legacy `kern` table fallback (when no GPOS PairPos pairs were present)
  const legacyKernPairs = font.kerningPairs ?? {};
  const legacyEntries = Object.entries(legacyKernPairs);
  if (legacyEntries.length > 0) {
    detectedFeaturesSet.add('kern');
    if (!extractedAnyGposKern) {
      for (const [pairKey, rawKern] of legacyEntries) {
        const commaIdx = pairKey.indexOf(',');
        if (commaIdx <= 0) continue;
        const idx1 = Number(pairKey.slice(0, commaIdx));
        const idx2 = Number(pairKey.slice(commaIdx + 1));
        const rightProd = prodBySourceIndex.get(idx1);
        const leftProd = prodBySourceIndex.get(idx2);
        if (!rightProd || !leftProd) continue;
        if (!Number.isFinite(rawKern) || rawKern === 0) continue;
        const scaledKern = Math.max(-2000, Math.min(2000, Math.round(rawKern * coordScale)));
        if (scaledKern === 0) continue;
        const key = `${rightProd}|${leftProd}`;
        if (seenPairKeys.has(key)) continue;
        seenPairKeys.add(key);
        kerningPairs.push({
          id: makeKerningPairId(rightProd, leftProd),
          rightGlyph: rightProd,
          leftGlyph: leftProd,
          value: scaledKern,
        });
        if (kerningPairs.length >= MAX_LEGACY_KERN_PAIRS) break;
      }
    }
  }

  return { kerningPairs, kerningClasses };
}

/**
 * Backwards-compatible helper returning only `KerningPair[]`.
 */
export function extractFontKerningPairs(
  font: opentypeNamespace.Font,
  matchedGlyphs: MatchedFontGlyph[],
  coordScale: number,
  detectedFeaturesSet: Set<string>,
  sfntBytes?: Uint8Array,
): KerningPair[] {
  if (sfntBytes) {
    return extractFontKerningData(sfntBytes, font, matchedGlyphs, coordScale, detectedFeaturesSet)
      .kerningPairs;
  }
  return extractFontKerningData(
    new Uint8Array(0),
    font,
    matchedGlyphs,
    coordScale,
    detectedFeaturesSet,
  ).kerningPairs;
}
