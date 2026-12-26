import type { Anchor, AnchorClass, KerningClass, KerningPair } from '../types';
import type { CompiledKernPair } from './gdefWriter';
import {
  buildAnchorTableWithVariation,
  buildVariationIndexTable,
  resolveKerningVariationIndex,
  VALUE_FORMAT_X_ADVANCE,
  VALUE_FORMAT_X_ADVANCE_WITH_DEVICE,
  type GposVariableMasterData,
  type GposVariationIndex,
  type VariableAnchorVariations,
} from './gposVariationTables';
import {
  BinaryWriter,
  buildClassDefFormat2,
  buildCoverageFormat1,
} from './sfntContainer';

// ---------------------------------------------------------------------------
// GPOS Subtable Builders (PairPos Format 1/2, MarkToAnchor, Cursive)
// Supports OpenType 1.9 Variable Font Anchor Format 3 & PairPos XAdvDevice
// ---------------------------------------------------------------------------

export function buildAnchorFormat1(x: number, y: number): Uint8Array {
  return buildAnchorTableWithVariation(x, y, null);
}

export function findAnchor(anchors: Anchor[], anchorClass: AnchorClass): Anchor | undefined {
  return anchors.find((a) => a.anchorClass === anchorClass);
}

export interface CompiledVariableKernPair extends CompiledKernPair {
  variation?: GposVariationIndex | null;
}

const MAX_SAFE_SUBTABLE_BYTES = 60000;

function serializePairPosFormat1Chunk(
  firstGlyphs: number[],
  byFirst: Map<number, Map<number, { value: number; variation: GposVariationIndex | null }>>,
  hasAnyVariation: boolean,
): Uint8Array | null {
  if (firstGlyphs.length === 0) return null;

  const coverageBytes = buildCoverageFormat1(firstGlyphs);
  const headerSize = 10 + firstGlyphs.length * 2;
  const coverageOffset = headerSize;

  if (!hasAnyVariation) {
    // Classic static PairPosFormat1 (ValueFormat1 = 0x0004: XAdvance only)
    const pairSetBuffers: Uint8Array[] = [];
    for (const gid1 of firstGlyphs) {
      const secondEntries = Array.from(byFirst.get(gid1)!.entries()).sort((a, b) => a[0] - b[0]);
      const pw = new BinaryWriter(2 + secondEntries.length * 4);
      pw.writeUint16(secondEntries.length);
      for (const [gid2, rec] of secondEntries) {
        pw.writeUint16(gid2);
        pw.writeInt16(rec.value);
      }
      pairSetBuffers.push(pw.toUint8Array());
    }

    let running = coverageOffset + coverageBytes.length;
    const pairSetOffsets: number[] = [];
    for (const buf of pairSetBuffers) {
      pairSetOffsets.push(running);
      running += buf.length;
    }

    if (running > 0xffff) {
      return null;
    }

    const w = new BinaryWriter(running);
    w.writeUint16(1); // posFormat = 1
    w.writeUint16(coverageOffset);
    w.writeUint16(VALUE_FORMAT_X_ADVANCE);
    w.writeUint16(0x0000);
    w.writeUint16(firstGlyphs.length);
    for (const off of pairSetOffsets) {
      w.writeUint16(off);
    }
    w.writeBytes(coverageBytes);
    for (const buf of pairSetBuffers) {
      w.writeBytes(buf);
    }
    return w.toUint8Array();
  }

  // Variable PairPosFormat1 (ValueFormat1 = 0x0044: XAdvance + XAdvDevice VariationIndex)
  // Per OpenType 1.9 & HarfBuzz (`PairSet::apply`), ValueRecord Device/VariationIndex offsets
  // inside PairPosFormat1 are relative to the beginning of their enclosing `PairSet` table.
  const sortedSecondsByFirst = firstGlyphs.map((gid1) =>
    Array.from(byFirst.get(gid1)!.entries()).sort((a, b) => a[0] - b[0]),
  );

  let running = coverageOffset + coverageBytes.length;
  const pairSetOffsets: number[] = [];
  for (const entries of sortedSecondsByFirst) {
    pairSetOffsets.push(running);
    running += 2 + entries.length * 6;
  }

  const varIndexOffsetByKey = new Map<string, number>();
  const varIndexBuffers: Uint8Array[] = [];
  const getVarIndexAbsOffset = (v: GposVariationIndex | null): number => {
    if (!v) return 0;
    const key = `${v.outerIndex}:${v.innerIndex}`;
    let off = varIndexOffsetByKey.get(key);
    if (off === undefined) {
      off = running;
      const tbl = buildVariationIndexTable(v.outerIndex, v.innerIndex);
      varIndexBuffers.push(tbl);
      varIndexOffsetByKey.set(key, off);
      running += tbl.length;
    }
    return off;
  };

  const pairSetBuffers: Uint8Array[] = [];
  for (let idx = 0; idx < sortedSecondsByFirst.length; idx += 1) {
    const entries = sortedSecondsByFirst[idx];
    const pairSetStart = pairSetOffsets[idx];
    const pw = new BinaryWriter(2 + entries.length * 6);
    pw.writeUint16(entries.length);
    for (const [gid2, rec] of entries) {
      const absOff = getVarIndexAbsOffset(rec.variation);
      const relOff = absOff > 0 ? absOff - pairSetStart : 0;
      pw.writeUint16(gid2);
      pw.writeInt16(rec.value);
      pw.writeUint16(relOff);
    }
    pairSetBuffers.push(pw.toUint8Array());
  }

  if (running > 0xffff) {
    return null;
  }

  const w = new BinaryWriter(running);
  w.writeUint16(1); // posFormat = 1
  w.writeUint16(coverageOffset);
  w.writeUint16(VALUE_FORMAT_X_ADVANCE_WITH_DEVICE); // 0x0044
  w.writeUint16(0x0000);
  w.writeUint16(firstGlyphs.length);
  for (const off of pairSetOffsets) {
    w.writeUint16(off);
  }
  w.writeBytes(coverageBytes);
  for (const buf of pairSetBuffers) {
    w.writeBytes(buf);
  }
  for (const vBuf of varIndexBuffers) {
    w.writeBytes(vBuf);
  }
  return w.toUint8Array();
}

/**
 * Builds one or more OpenType GPOS `PairPosFormat1` subtables, automatically chunking
 * `firstGlyphs` into multiple subtables whenever a single subtable would exceed the
 * 16-bit `Offset16` limit (65,535 bytes).
 */
export function buildPairPosFormat1Subtables(
  pairs: CompiledVariableKernPair[],
  options: { keepZeroValues?: boolean; maxSubtableBytes?: number } = {},
): Uint8Array[] {
  const keepZeroValues = options.keepZeroValues ?? false;
  const maxBytes = Math.min(0xfff0, Math.max(256, options.maxSubtableBytes ?? MAX_SAFE_SUBTABLE_BYTES));
  const byFirst = new Map<
    number,
    Map<number, { value: number; variation: GposVariationIndex | null }>
  >();

  let hasAnyVariation = false;
  for (const p of pairs) {
    const variation = p.variation ?? null;
    if (
      (!keepZeroValues && p.value === 0 && !variation) ||
      p.rightGlyphId <= 0 ||
      p.leftGlyphId <= 0
    ) {
      continue;
    }
    if (variation) hasAnyVariation = true;
    let secondMap = byFirst.get(p.rightGlyphId);
    if (!secondMap) {
      secondMap = new Map();
      byFirst.set(p.rightGlyphId, secondMap);
    }
    secondMap.set(p.leftGlyphId, {
      value: Math.max(-2000, Math.min(2000, Math.round(p.value))),
      variation,
    });
  }

  const firstGlyphs = Array.from(byFirst.keys()).sort((a, b) => a - b);
  if (firstGlyphs.length === 0) return [];

  const subtables: Uint8Array[] = [];
  let chunk: number[] = [];
  let estimatedBytes = 14; // PairPosFormat1 header (10) + Coverage header (4)
  const chunkVarKeys = new Set<string>();

  const flushChunk = () => {
    if (chunk.length === 0) return;
    let chunkHasVar = false;
    if (hasAnyVariation) {
      for (const gid1 of chunk) {
        for (const rec of byFirst.get(gid1)!.values()) {
          if (rec.variation) {
            chunkHasVar = true;
            break;
          }
        }
        if (chunkHasVar) break;
      }
    }
    let buf = serializePairPosFormat1Chunk(chunk, byFirst, chunkHasVar);
    if (!buf && chunkHasVar) {
      // Fallback to static for this chunk if VariationIndex pool pushed over 65535
      buf = serializePairPosFormat1Chunk(chunk, byFirst, false);
    }
    if (!buf && chunk.length > 1) {
      // Bisect recursively if a conservative estimate still exceeded 65535
      const mid = Math.floor(chunk.length / 2);
      const leftPart = chunk.slice(0, mid);
      const rightPart = chunk.slice(mid);
      chunk = leftPart;
      flushChunk();
      chunk = rightPart;
      flushChunk();
      return;
    }
    if (buf) {
      subtables.push(buf);
    }
    chunk = [];
    estimatedBytes = 14;
    chunkVarKeys.clear();
  };

  for (const gid1 of firstGlyphs) {
    const secondMap = byFirst.get(gid1)!;
    const entryStride = hasAnyVariation ? 6 : 4;
    let extraVarBytes = 0;
    if (hasAnyVariation) {
      for (const rec of secondMap.values()) {
        if (rec.variation) {
          const vk = `${rec.variation.outerIndex}:${rec.variation.innerIndex}`;
          if (!chunkVarKeys.has(vk)) extraVarBytes += 6;
        }
      }
    }
    // Each firstGlyph adds: 2 (pairSetOffset) + 2 (coverage glyph) + 2 (pairValueCount) + count * stride
    const glyphContribution = 6 + secondMap.size * entryStride + extraVarBytes;
    if (chunk.length > 0 && estimatedBytes + glyphContribution > maxBytes) {
      flushChunk();
    }
    chunk.push(gid1);
    estimatedBytes += glyphContribution;
    if (hasAnyVariation) {
      for (const rec of secondMap.values()) {
        if (rec.variation) {
          chunkVarKeys.add(`${rec.variation.outerIndex}:${rec.variation.innerIndex}`);
        }
      }
    }
  }
  flushChunk();

  return subtables;
}

export function buildPairPosFormat1Subtable(
  pairs: CompiledVariableKernPair[],
  options: { keepZeroValues?: boolean } = {},
): Uint8Array | null {
  const subs = buildPairPosFormat1Subtables(pairs, options);
  return subs[0] ?? null;
}

export interface PairPosFormat2Result {
  subtable: Uint8Array;
  effectivePairs: number;
  variableCellCount: number;
  lookupValue: (rightGlyphId: number, leftGlyphId: number) => number;
  lookupHasRule: (rightGlyphId: number, leftGlyphId: number) => boolean;
}

/**
 * Builds an OpenType GPOS PairPos Format 2 subtable for class-to-class kerning pairs.
 * Uses exact disjoint equivalence-class partitioning so glyphs participating in multiple
 * overlapping kerning classes never lose rules (first-match order preserved).
 * Supports OpenType 1.9 Variable Font `XAdvDevice` (`0x0044`) when `varData` provides master kerning deltas.
 */
export function buildPairPosFormat2Subtable(
  classPairs: KerningPair[],
  kerningClasses: KerningClass[],
  glyphIdByName: Map<string, number>,
  varData?: GposVariableMasterData,
): PairPosFormat2Result | null {
  const classMembersByTag = new Map<string, number[]>();
  for (const cls of kerningClasses) {
    const tag = cls.name.startsWith('@') ? cls.name : `@${cls.name}`;
    const ids: number[] = [];
    for (const memberName of cls.members) {
      const gid = glyphIdByName.get(memberName);
      if (gid !== undefined && gid > 0) ids.push(gid);
    }
    if (ids.length > 0) {
      classMembersByTag.set(tag, Array.from(new Set(ids)).sort((a, b) => a - b));
    }
  }

  const resolveTokenGids = (token: string): number[] => {
    if (token.startsWith('@')) {
      return classMembersByTag.get(token) ?? [];
    }
    const gid = glyphIdByName.get(token);
    return gid !== undefined && gid > 0 ? [gid] : [];
  };

  interface ResolvedRule {
    rightSet: Set<number>;
    leftSet: Set<number>;
    value: number;
    variation: GposVariationIndex | null;
  }

  const resolvedRules: ResolvedRule[] = [];
  for (const p of classPairs) {
    const variation = resolveKerningVariationIndex(varData, p.rightGlyph, p.leftGlyph, p.value);
    if (p.value === 0 && !variation) continue;
    const rIds = resolveTokenGids(p.rightGlyph);
    const lIds = resolveTokenGids(p.leftGlyph);
    if (rIds.length === 0 || lIds.length === 0) continue;
    resolvedRules.push({
      rightSet: new Set(rIds),
      leftSet: new Set(lIds),
      value: Math.max(-2000, Math.min(2000, Math.round(p.value))),
      variation,
    });
  }

  if (resolvedRules.length === 0) return null;

  const rightRulesByGid = new Map<number, number[]>();
  const leftRulesByGid = new Map<number, number[]>();

  resolvedRules.forEach((rule, ruleIdx) => {
    for (const gid of rule.rightSet) {
      const arr = rightRulesByGid.get(gid);
      if (arr) arr.push(ruleIdx);
      else rightRulesByGid.set(gid, [ruleIdx]);
    }
    for (const gid of rule.leftSet) {
      const arr = leftRulesByGid.get(gid);
      if (arr) arr.push(ruleIdx);
      else leftRulesByGid.set(gid, [ruleIdx]);
    }
  });

  const buildEquivalenceClasses = (rulesByGid: Map<number, number[]>) => {
    const sigToClass = new Map<string, number>();
    const classToRuleIndices: number[][] = [[]];
    const glyphClassMap = new Map<number, number>();
    let nextClass = 1;

    const sortedGids = Array.from(rulesByGid.keys()).sort((a, b) => a - b);
    for (const gid of sortedGids) {
      const indices = rulesByGid.get(gid)!;
      const sig = indices.join(',');
      let clsIdx = sigToClass.get(sig);
      if (clsIdx === undefined) {
        clsIdx = nextClass++;
        sigToClass.set(sig, clsIdx);
        classToRuleIndices.push(indices);
      }
      glyphClassMap.set(gid, clsIdx);
    }

    return { glyphClassMap, classToRuleIndices, classCount: nextClass };
  };

  const rightEq = buildEquivalenceClasses(rightRulesByGid);
  const leftEq = buildEquivalenceClasses(leftRulesByGid);

  if (rightEq.classCount <= 1 || leftEq.classCount <= 1) return null;

  const matrix = new Map<string, { value: number; variation: GposVariationIndex | null }>();
  let effectivePairs = 0;
  let variableCellCount = 0;

  for (let c1 = 1; c1 < rightEq.classCount; c1 += 1) {
    const rRuleIndices = rightEq.classToRuleIndices[c1];
    for (let c2 = 1; c2 < leftEq.classCount; c2 += 1) {
      const lRuleSet = new Set(leftEq.classToRuleIndices[c2]);
      for (const rIdx of rRuleIndices) {
        if (lRuleSet.has(rIdx)) {
          const { value, variation } = resolvedRules[rIdx];
          if (value !== 0 || variation !== null) {
            matrix.set(`${c1}:${c2}`, { value, variation });
            effectivePairs += 1;
            if (variation) variableCellCount += 1;
          }
          break;
        }
      }
    }
  }

  if (effectivePairs === 0) return null;

  const coveredGlyphs = Array.from(rightEq.glyphClassMap.keys()).sort((a, b) => a - b);
  const coverageBytes = buildCoverageFormat1(coveredGlyphs);
  const classDef1Bytes = buildClassDefFormat2(
    Array.from(rightEq.glyphClassMap.entries()).map(([glyphId, glyphClass]) => ({
      glyphId,
      glyphClass,
    })),
  );
  const classDef2Bytes = buildClassDefFormat2(
    Array.from(leftEq.glyphClassMap.entries()).map(([glyphId, glyphClass]) => ({
      glyphId,
      glyphClass,
    })),
  );

  const hasVariations = variableCellCount > 0;
  const cellBytes = hasVariations ? 4 : 2;
  const matrixOffset = 16;
  const matrixBytesLen = rightEq.classCount * leftEq.classCount * cellBytes;
  const covOffAfterMatrix = matrixOffset + matrixBytesLen;
  const cd1OffAfterMatrix = covOffAfterMatrix + coverageBytes.length;
  const cd2OffAfterMatrix = cd1OffAfterMatrix + classDef1Bytes.length;
  let runningEnd = cd2OffAfterMatrix + classDef2Bytes.length;

  const varIndexOffsetByKey = new Map<string, number>();
  const varIndexBuffers: Uint8Array[] = [];
  const getVarIndexOffset = (v: GposVariationIndex | null): number => {
    if (!v) return 0;
    const key = `${v.outerIndex}:${v.innerIndex}`;
    let off = varIndexOffsetByKey.get(key);
    if (off === undefined) {
      off = runningEnd;
      const tbl = buildVariationIndexTable(v.outerIndex, v.innerIndex);
      varIndexBuffers.push(tbl);
      varIndexOffsetByKey.set(key, off);
      runningEnd += tbl.length;
    }
    return off;
  };

  if (hasVariations) {
    // Pre-allocate offsets for every variable cell
    for (let c1 = 0; c1 < rightEq.classCount; c1 += 1) {
      for (let c2 = 0; c2 < leftEq.classCount; c2 += 1) {
        const cell = matrix.get(`${c1}:${c2}`);
        if (cell?.variation) {
          getVarIndexOffset(cell.variation);
        }
      }
    }
  }

  if (runningEnd > 0xffff) {
    return null;
  }

  const w = new BinaryWriter(runningEnd);
  w.writeUint16(2); // posFormat = 2
  w.writeUint16(covOffAfterMatrix);
  w.writeUint16(hasVariations ? VALUE_FORMAT_X_ADVANCE_WITH_DEVICE : VALUE_FORMAT_X_ADVANCE);
  w.writeUint16(0x0000); // valueFormat2: None
  w.writeUint16(cd1OffAfterMatrix);
  w.writeUint16(cd2OffAfterMatrix);
  w.writeUint16(rightEq.classCount);
  w.writeUint16(leftEq.classCount);

  for (let c1 = 0; c1 < rightEq.classCount; c1 += 1) {
    for (let c2 = 0; c2 < leftEq.classCount; c2 += 1) {
      const cell = matrix.get(`${c1}:${c2}`);
      w.writeInt16(cell?.value ?? 0);
      if (hasVariations) {
        w.writeUint16(getVarIndexOffset(cell?.variation ?? null));
      }
    }
  }
  w.writeBytes(coverageBytes);
  w.writeBytes(classDef1Bytes);
  w.writeBytes(classDef2Bytes);
  for (const vBuf of varIndexBuffers) {
    w.writeBytes(vBuf);
  }

  const lookupValue = (rightGlyphId: number, leftGlyphId: number): number => {
    const c1 = rightEq.glyphClassMap.get(rightGlyphId);
    const c2 = leftEq.glyphClassMap.get(leftGlyphId);
    if (c1 === undefined || c2 === undefined) return 0;
    return matrix.get(`${c1}:${c2}`)?.value ?? 0;
  };

  const lookupHasRule = (rightGlyphId: number, leftGlyphId: number): boolean => {
    const c1 = rightEq.glyphClassMap.get(rightGlyphId);
    const c2 = leftEq.glyphClassMap.get(leftGlyphId);
    if (c1 === undefined || c2 === undefined) return false;
    return matrix.has(`${c1}:${c2}`);
  };

  return {
    subtable: w.toUint8Array(),
    effectivePairs,
    variableCellCount,
    lookupValue,
    lookupHasRule,
  };
}

export interface MarkToAnchorSubtableResult {
  subtable: Uint8Array;
  markCount: number;
  baseCount: number;
  variableAnchorCount: number;
}

/**
 * Shared binary writer for both GPOS LookupType 4 (`mark`: MarkToBase)
 * and LookupType 6 (`mkmk`: MarkToMark), supporting both static Anchor Format 1
 * and Variable Font Anchor Format 3 with `VariationIndex` (`0x8000`).
 */
export function buildMarkToAnchorSubtable(
  markEntries: Array<{
    glyphId: number;
    anchorClass: number;
    anchor: Anchor;
    variation?: VariableAnchorVariations | null;
  }>,
  baseEntries: Array<{
    glyphId: number;
    anchorsByClass: Map<number, { anchor: Anchor; variation?: VariableAnchorVariations | null }>;
  }>,
  classCount: number,
): MarkToAnchorSubtableResult | null {
  if (markEntries.length === 0 || baseEntries.length === 0 || classCount === 0) return null;

  const sortedMarks = [...markEntries].sort((a, b) => a.glyphId - b.glyphId);
  const sortedBases = [...baseEntries].sort((a, b) => a.glyphId - b.glyphId);

  const markCoverage = buildCoverageFormat1(sortedMarks.map((m) => m.glyphId));
  const baseCoverage = buildCoverageFormat1(sortedBases.map((b) => b.glyphId));

  let variableAnchorCount = 0;

  // Build MarkArray (anchor offsets relative to start of MarkArray)
  const markHeaderLen = 2 + sortedMarks.length * 4;
  const markAnchors: Uint8Array[] = [];
  const markAnchorOffsets: number[] = [];
  let markPos = markHeaderLen;
  for (const m of sortedMarks) {
    if (m.variation?.xVarIndex || m.variation?.yVarIndex) {
      variableAnchorCount += 1;
    }
    const ab = buildAnchorTableWithVariation(m.anchor.x, m.anchor.y, m.variation);
    markAnchorOffsets.push(markPos);
    markAnchors.push(ab);
    markPos += ab.length;
  }
  const markArrayW = new BinaryWriter(markPos);
  markArrayW.writeUint16(sortedMarks.length);
  for (let i = 0; i < sortedMarks.length; i += 1) {
    markArrayW.writeUint16(sortedMarks[i].anchorClass);
    markArrayW.writeUint16(markAnchorOffsets[i]);
  }
  for (const ab of markAnchors) {
    markArrayW.writeBytes(ab);
  }
  const markArrayBytes = markArrayW.toUint8Array();

  // Build BaseArray / Mark2Array (anchor offsets relative to start of BaseArray)
  const baseHeaderLen = 2 + sortedBases.length * classCount * 2;
  const baseAnchors: Uint8Array[] = [];
  const baseAnchorOffsets: number[][] = [];
  let basePos = baseHeaderLen;
  for (const b of sortedBases) {
    const rowOffsets: number[] = [];
    for (let cls = 0; cls < classCount; cls += 1) {
      const entry = b.anchorsByClass.get(cls);
      if (entry) {
        if (entry.variation?.xVarIndex || entry.variation?.yVarIndex) {
          variableAnchorCount += 1;
        }
        const ab = buildAnchorTableWithVariation(entry.anchor.x, entry.anchor.y, entry.variation);
        rowOffsets.push(basePos);
        baseAnchors.push(ab);
        basePos += ab.length;
      } else {
        rowOffsets.push(0);
      }
    }
    baseAnchorOffsets.push(rowOffsets);
  }
  const baseArrayW = new BinaryWriter(basePos);
  baseArrayW.writeUint16(sortedBases.length);
  for (const row of baseAnchorOffsets) {
    for (const off of row) {
      baseArrayW.writeUint16(off);
    }
  }
  for (const ab of baseAnchors) {
    baseArrayW.writeBytes(ab);
  }
  const baseArrayBytes = baseArrayW.toUint8Array();

  const headerSize = 12;
  const markCovOff = headerSize;
  const baseCovOff = markCovOff + markCoverage.length;
  const markArrOff = baseCovOff + baseCoverage.length;
  const baseArrOff = markArrOff + markArrayBytes.length;

  const w = new BinaryWriter(baseArrOff + baseArrayBytes.length);
  w.writeUint16(1); // posFormat = 1
  w.writeUint16(markCovOff);
  w.writeUint16(baseCovOff);
  w.writeUint16(classCount);
  w.writeUint16(markArrOff);
  w.writeUint16(baseArrOff);
  w.writeBytes(markCoverage);
  w.writeBytes(baseCoverage);
  w.writeBytes(markArrayBytes);
  w.writeBytes(baseArrayBytes);

  return {
    subtable: w.toUint8Array(),
    markCount: sortedMarks.length,
    baseCount: sortedBases.length,
    variableAnchorCount,
  };
}

export interface MarkToLigatureSubtableResult {
  subtable: Uint8Array;
  markCount: number;
  ligatureCount: number;
  totalComponentCount: number;
  variableAnchorCount: number;
}

/**
 * Binary writer for OpenType GPOS LookupType 5 (`mark`: MarkToLigature / MarkLigPosFormat1).
 * Emits an independent `ComponentRecord` per logical ligature component (e.g. component 0 = Lam,
 * component 1 = Alef in `lam_alef`) so marks on distinct components position accurately in
 * HarfBuzz, DirectWrite, CoreText, and Adobe InDesign.
 */
export function buildMarkToLigatureSubtable(
  markEntries: Array<{
    glyphId: number;
    anchorClass: number;
    anchor: Anchor;
    variation?: VariableAnchorVariations | null;
  }>,
  ligatureEntries: Array<{
    glyphId: number;
    components: Array<
      Map<number, { anchor: Anchor; variation?: VariableAnchorVariations | null }>
    >;
  }>,
  classCount: number,
): MarkToLigatureSubtableResult | null {
  const validLigatures = ligatureEntries
    .filter((entry) => entry.glyphId > 0 && entry.components.length > 0)
    .sort((a, b) => a.glyphId - b.glyphId);
  if (markEntries.length === 0 || validLigatures.length === 0 || classCount === 0) {
    return null;
  }

  const sortedMarks = [...markEntries].sort((a, b) => a.glyphId - b.glyphId);
  const markCoverage = buildCoverageFormat1(sortedMarks.map((m) => m.glyphId));
  const ligatureCoverage = buildCoverageFormat1(validLigatures.map((l) => l.glyphId));

  let variableAnchorCount = 0;

  // Build MarkArray (anchor offsets relative to start of MarkArray)
  const markHeaderLen = 2 + sortedMarks.length * 4;
  const markAnchors: Uint8Array[] = [];
  const markAnchorOffsets: number[] = [];
  let markPos = markHeaderLen;
  for (const m of sortedMarks) {
    if (m.variation?.xVarIndex || m.variation?.yVarIndex) {
      variableAnchorCount += 1;
    }
    const ab = buildAnchorTableWithVariation(m.anchor.x, m.anchor.y, m.variation);
    markAnchorOffsets.push(markPos);
    markAnchors.push(ab);
    markPos += ab.length;
  }
  const markArrayW = new BinaryWriter(markPos);
  markArrayW.writeUint16(sortedMarks.length);
  for (let i = 0; i < sortedMarks.length; i += 1) {
    markArrayW.writeUint16(sortedMarks[i].anchorClass);
    markArrayW.writeUint16(markAnchorOffsets[i]);
  }
  for (const ab of markAnchors) {
    markArrayW.writeBytes(ab);
  }
  const markArrayBytes = markArrayW.toUint8Array();

  // Build each LigatureAttach table (anchor offsets relative to start of LigatureAttach)
  let totalComponentCount = 0;
  const ligAttachBuffers: Uint8Array[] = [];
  for (const lig of validLigatures) {
    const compCount = lig.components.length;
    totalComponentCount += compCount;
    const attachHeaderLen = 2 + compCount * classCount * 2;
    const anchorPayloads: Uint8Array[] = [];
    const compOffsets: number[][] = [];
    let attachPos = attachHeaderLen;

    for (let compIdx = 0; compIdx < compCount; compIdx += 1) {
      const compMap = lig.components[compIdx];
      const rowOffsets: number[] = [];
      for (let cls = 0; cls < classCount; cls += 1) {
        const entry = compMap.get(cls);
        if (entry) {
          if (entry.variation?.xVarIndex || entry.variation?.yVarIndex) {
            variableAnchorCount += 1;
          }
          const ab = buildAnchorTableWithVariation(entry.anchor.x, entry.anchor.y, entry.variation);
          rowOffsets.push(attachPos);
          anchorPayloads.push(ab);
          attachPos += ab.length;
        } else {
          rowOffsets.push(0);
        }
      }
      compOffsets.push(rowOffsets);
    }

    const attachW = new BinaryWriter(attachPos);
    attachW.writeUint16(compCount);
    for (const row of compOffsets) {
      for (const off of row) {
        attachW.writeUint16(off);
      }
    }
    for (const ab of anchorPayloads) {
      attachW.writeBytes(ab);
    }
    ligAttachBuffers.push(attachW.toUint8Array());
  }

  // Build LigatureArray (ligatureAttachOffsets relative to start of LigatureArray)
  const ligArrayHeaderLen = 2 + ligAttachBuffers.length * 2;
  let ligArrayPos = ligArrayHeaderLen;
  const ligAttachOffsets: number[] = [];
  for (const buf of ligAttachBuffers) {
    ligAttachOffsets.push(ligArrayPos);
    ligArrayPos += buf.length;
  }
  const ligArrayW = new BinaryWriter(ligArrayPos);
  ligArrayW.writeUint16(ligAttachBuffers.length);
  for (const off of ligAttachOffsets) {
    ligArrayW.writeUint16(off);
  }
  for (const buf of ligAttachBuffers) {
    ligArrayW.writeBytes(buf);
  }
  const ligArrayBytes = ligArrayW.toUint8Array();

  const headerSize = 12;
  const markCovOff = headerSize;
  const ligCovOff = markCovOff + markCoverage.length;
  const markArrOff = ligCovOff + ligatureCoverage.length;
  const ligArrOff = markArrOff + markArrayBytes.length;

  const totalLen = ligArrOff + ligArrayBytes.length;
  if (totalLen > 0xffff) {
    return null;
  }

  const w = new BinaryWriter(totalLen);
  w.writeUint16(1); // posFormat = 1
  w.writeUint16(markCovOff);
  w.writeUint16(ligCovOff);
  w.writeUint16(classCount);
  w.writeUint16(markArrOff);
  w.writeUint16(ligArrOff);
  w.writeBytes(markCoverage);
  w.writeBytes(ligatureCoverage);
  w.writeBytes(markArrayBytes);
  w.writeBytes(ligArrayBytes);

  return {
    subtable: w.toUint8Array(),
    markCount: sortedMarks.length,
    ligatureCount: validLigatures.length,
    totalComponentCount,
    variableAnchorCount,
  };
}

export function buildCursivePosSubtable(
  entries: Array<{
    glyphId: number;
    entry?: Anchor;
    entryVariation?: VariableAnchorVariations | null;
    exit?: Anchor;
    exitVariation?: VariableAnchorVariations | null;
  }>,
): { subtable: Uint8Array; count: number; variableAnchorCount: number } | null {
  const valid = entries
    .filter((e) => e.glyphId > 0 && (e.entry || e.exit))
    .sort((a, b) => a.glyphId - b.glyphId);
  if (valid.length === 0) return null;

  const coverage = buildCoverageFormat1(valid.map((v) => v.glyphId));
  const headerSize = 6 + valid.length * 4;
  const covOff = headerSize;
  let pos = covOff + coverage.length;

  let variableAnchorCount = 0;
  const anchorsData: Uint8Array[] = [];
  const recordOffsets: Array<{ entryOff: number; exitOff: number }> = [];
  for (const item of valid) {
    let entryOff = 0;
    let exitOff = 0;
    if (item.entry) {
      if (item.entryVariation?.xVarIndex || item.entryVariation?.yVarIndex) {
        variableAnchorCount += 1;
      }
      const ab = buildAnchorTableWithVariation(item.entry.x, item.entry.y, item.entryVariation);
      entryOff = pos;
      anchorsData.push(ab);
      pos += ab.length;
    }
    if (item.exit) {
      if (item.exitVariation?.xVarIndex || item.exitVariation?.yVarIndex) {
        variableAnchorCount += 1;
      }
      const ab = buildAnchorTableWithVariation(item.exit.x, item.exit.y, item.exitVariation);
      exitOff = pos;
      anchorsData.push(ab);
      pos += ab.length;
    }
    recordOffsets.push({ entryOff, exitOff });
  }

  const w = new BinaryWriter(pos);
  w.writeUint16(1); // posFormat = 1
  w.writeUint16(covOff);
  w.writeUint16(valid.length);
  for (const rec of recordOffsets) {
    w.writeUint16(rec.entryOff);
    w.writeUint16(rec.exitOff);
  }
  w.writeBytes(coverage);
  for (const ab of anchorsData) {
    w.writeBytes(ab);
  }

  return { subtable: w.toUint8Array(), count: valid.length, variableAnchorCount };
}
