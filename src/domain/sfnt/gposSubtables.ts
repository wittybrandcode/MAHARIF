import type { Anchor, AnchorClass, KerningClass, KerningPair } from '../types';
import type { CompiledKernPair } from './gdefWriter';
import {
  BinaryWriter,
  buildClassDefFormat2,
  buildCoverageFormat1,
} from './sfntContainer';

// ---------------------------------------------------------------------------
// GPOS Subtable Builders (PairPos Format 1/2, MarkToAnchor, Cursive)
// ---------------------------------------------------------------------------

export function buildAnchorFormat1(x: number, y: number): Uint8Array {
  const w = new BinaryWriter(6);
  w.writeUint16(1);
  w.writeInt16(Math.round(x));
  w.writeInt16(Math.round(y));
  return w.toUint8Array();
}

export function findAnchor(anchors: Anchor[], anchorClass: AnchorClass): Anchor | undefined {
  return anchors.find((a) => a.anchorClass === anchorClass);
}

export function buildPairPosFormat1Subtable(
  pairs: CompiledKernPair[],
  options: { keepZeroValues?: boolean } = {},
): Uint8Array | null {
  const keepZeroValues = options.keepZeroValues ?? false;
  const byFirst = new Map<number, Map<number, number>>();
  for (const p of pairs) {
    if ((!keepZeroValues && p.value === 0) || p.rightGlyphId <= 0 || p.leftGlyphId <= 0) continue;
    let secondMap = byFirst.get(p.rightGlyphId);
    if (!secondMap) {
      secondMap = new Map<number, number>();
      byFirst.set(p.rightGlyphId, secondMap);
    }
    secondMap.set(p.leftGlyphId, Math.max(-2000, Math.min(2000, Math.round(p.value))));
  }

  const firstGlyphs = Array.from(byFirst.keys()).sort((a, b) => a - b);
  if (firstGlyphs.length === 0) return null;

  const coverageBytes = buildCoverageFormat1(firstGlyphs);
  const pairSetBuffers: Uint8Array[] = [];
  for (const gid1 of firstGlyphs) {
    const secondEntries = Array.from(byFirst.get(gid1)!.entries()).sort((a, b) => a[0] - b[0]);
    const pw = new BinaryWriter(2 + secondEntries.length * 4);
    pw.writeUint16(secondEntries.length);
    for (const [gid2, val] of secondEntries) {
      pw.writeUint16(gid2);
      pw.writeInt16(val); // ValueFormat1 = 0x0004 (XAdvance only)
    }
    pairSetBuffers.push(pw.toUint8Array());
  }

  const headerSize = 10 + firstGlyphs.length * 2;
  const coverageOffset = headerSize;
  let running = coverageOffset + coverageBytes.length;
  const pairSetOffsets: number[] = [];
  for (const buf of pairSetBuffers) {
    pairSetOffsets.push(running);
    running += buf.length;
  }

  const w = new BinaryWriter(running);
  w.writeUint16(1); // posFormat = 1
  w.writeUint16(coverageOffset);
  w.writeUint16(0x0004); // valueFormat1: XAdvance
  w.writeUint16(0x0000); // valueFormat2: None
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

export interface PairPosFormat2Result {
  subtable: Uint8Array;
  effectivePairs: number;
  lookupValue: (rightGlyphId: number, leftGlyphId: number) => number;
}

/**
 * Builds an OpenType GPOS PairPos Format 2 subtable for class-to-class kerning pairs.
 * Uses exact disjoint equivalence-class partitioning so glyphs participating in multiple
 * overlapping kerning classes never lose rules (first-match order preserved).
 */
export function buildPairPosFormat2Subtable(
  classPairs: KerningPair[],
  kerningClasses: KerningClass[],
  glyphIdByName: Map<string, number>,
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
  }

  const resolvedRules: ResolvedRule[] = [];
  for (const p of classPairs) {
    if (p.value === 0) continue;
    const rIds = resolveTokenGids(p.rightGlyph);
    const lIds = resolveTokenGids(p.leftGlyph);
    if (rIds.length === 0 || lIds.length === 0) continue;
    resolvedRules.push({
      rightSet: new Set(rIds),
      leftSet: new Set(lIds),
      value: Math.max(-2000, Math.min(2000, Math.round(p.value))),
    });
  }

  if (resolvedRules.length === 0) return null;

  // Partition participating right & left glyphs into disjoint equivalence classes based on
  // the exact subset of rules each glyph belongs to.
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
    const classToRuleIndices: number[][] = [[]]; // class 0 = default (no rules)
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

  const matrix = new Map<string, number>();
  let effectivePairs = 0;

  for (let c1 = 1; c1 < rightEq.classCount; c1 += 1) {
    const rRuleIndices = rightEq.classToRuleIndices[c1];
    for (let c2 = 1; c2 < leftEq.classCount; c2 += 1) {
      const lRuleSet = new Set(leftEq.classToRuleIndices[c2]);
      // First matching rule wins (matching buildKerningLookup Tier 4 order)
      for (const rIdx of rRuleIndices) {
        if (lRuleSet.has(rIdx)) {
          const val = resolvedRules[rIdx].value;
          if (val !== 0) {
            matrix.set(`${c1}:${c2}`, val);
            effectivePairs += 1;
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

  const matrixOffset = 16;
  const matrixBytesLen = rightEq.classCount * leftEq.classCount * 2;
  const covOffAfterMatrix = matrixOffset + matrixBytesLen;
  const cd1OffAfterMatrix = covOffAfterMatrix + coverageBytes.length;
  const cd2OffAfterMatrix = cd1OffAfterMatrix + classDef1Bytes.length;
  if (cd2OffAfterMatrix > 0xffff) {
    return null;
  }

  const totalLen = cd2OffAfterMatrix + classDef2Bytes.length;
  const w = new BinaryWriter(totalLen);
  w.writeUint16(2); // posFormat = 2
  w.writeUint16(covOffAfterMatrix);
  w.writeUint16(0x0004); // valueFormat1: XAdvance
  w.writeUint16(0x0000); // valueFormat2: None
  w.writeUint16(cd1OffAfterMatrix);
  w.writeUint16(cd2OffAfterMatrix);
  w.writeUint16(rightEq.classCount);
  w.writeUint16(leftEq.classCount);

  for (let c1 = 0; c1 < rightEq.classCount; c1 += 1) {
    for (let c2 = 0; c2 < leftEq.classCount; c2 += 1) {
      w.writeInt16(matrix.get(`${c1}:${c2}`) ?? 0);
    }
  }
  w.writeBytes(coverageBytes);
  w.writeBytes(classDef1Bytes);
  w.writeBytes(classDef2Bytes);

  const lookupValue = (rightGlyphId: number, leftGlyphId: number): number => {
    const c1 = rightEq.glyphClassMap.get(rightGlyphId);
    const c2 = leftEq.glyphClassMap.get(leftGlyphId);
    if (c1 === undefined || c2 === undefined) return 0;
    return matrix.get(`${c1}:${c2}`) ?? 0;
  };

  return { subtable: w.toUint8Array(), effectivePairs, lookupValue };
}

export interface MarkToAnchorSubtableResult {
  subtable: Uint8Array;
  markCount: number;
  baseCount: number;
}

/**
 * Shared binary writer for both GPOS LookupType 4 (`mark`: MarkToBase)
 * and LookupType 6 (`mkmk`: MarkToMark), which share identical table layouts.
 */
export function buildMarkToAnchorSubtable(
  markEntries: Array<{ glyphId: number; anchorClass: number; anchor: Anchor }>,
  baseEntries: Array<{ glyphId: number; anchorsByClass: Map<number, Anchor> }>,
  classCount: number,
): MarkToAnchorSubtableResult | null {
  if (markEntries.length === 0 || baseEntries.length === 0 || classCount === 0) return null;

  const sortedMarks = [...markEntries].sort((a, b) => a.glyphId - b.glyphId);
  const sortedBases = [...baseEntries].sort((a, b) => a.glyphId - b.glyphId);

  const markCoverage = buildCoverageFormat1(sortedMarks.map((m) => m.glyphId));
  const baseCoverage = buildCoverageFormat1(sortedBases.map((b) => b.glyphId));

  // Build MarkArray (anchor offsets relative to start of MarkArray)
  const markHeaderLen = 2 + sortedMarks.length * 4;
  const markAnchors: Uint8Array[] = [];
  const markAnchorOffsets: number[] = [];
  let markPos = markHeaderLen;
  for (const m of sortedMarks) {
    const ab = buildAnchorFormat1(m.anchor.x, m.anchor.y);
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
      const anc = b.anchorsByClass.get(cls);
      if (anc) {
        const ab = buildAnchorFormat1(anc.x, anc.y);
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
  };
}

export function buildCursivePosSubtable(
  entries: Array<{ glyphId: number; entry?: Anchor; exit?: Anchor }>,
): { subtable: Uint8Array; count: number } | null {
  const valid = entries
    .filter((e) => e.glyphId > 0 && (e.entry || e.exit))
    .sort((a, b) => a.glyphId - b.glyphId);
  if (valid.length === 0) return null;

  const coverage = buildCoverageFormat1(valid.map((v) => v.glyphId));
  const headerSize = 6 + valid.length * 4;
  const covOff = headerSize;
  let pos = covOff + coverage.length;

  const anchorsData: Uint8Array[] = [];
  const recordOffsets: Array<{ entryOff: number; exitOff: number }> = [];
  for (const item of valid) {
    let entryOff = 0;
    let exitOff = 0;
    if (item.entry) {
      const ab = buildAnchorFormat1(item.entry.x, item.entry.y);
      entryOff = pos;
      anchorsData.push(ab);
      pos += ab.length;
    }
    if (item.exit) {
      const ab = buildAnchorFormat1(item.exit.x, item.exit.y);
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

  return { subtable: w.toUint8Array(), count: valid.length };
}
