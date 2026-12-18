import { BinaryWriter } from './sfntContainer';
import { f2Dot14ToFloat, floatToF2Dot14 } from './fvarWriter';
import type { VariationRegion } from '../variable/variationMath';

// ---------------------------------------------------------------------------
// OpenType 1.9 `gvar` Table Writer & Binary Inspector (v1.0)
// ---------------------------------------------------------------------------

const TUPLE_EMBEDDED_PEAK_TUPLE = 0x8000;
const TUPLE_INTERMEDIATE_REGION = 0x4000;
const TUPLE_PRIVATE_POINT_NUMBERS = 0x2000;
const TUPLE_INDEX_MASK = 0x0fff;
const SHARED_POINT_NUMBERS = 0x8000;
const COUNT_MASK = 0x0fff;

const DELTAS_ARE_ZERO = 0x80;
const DELTAS_ARE_WORDS = 0x40;
const DELTA_RUN_COUNT_MASK = 0x3f;

/**
 * Encodes an array of integer coordinate deltas using OpenType `gvar` Packed Deltas RLE
 * (`0x80` zero-runs, `0x00` int8-runs, `0x40` int16-runs; max 64 values per run).
 */
export function packGvarDeltas(deltas: readonly number[]): Uint8Array {
  if (deltas.length === 0) return new Uint8Array(0);
  const w = new BinaryWriter(deltas.length + 8);
  const ints = deltas.map((d) => {
    const r = Math.round(d);
    return Math.max(-32768, Math.min(32767, Object.is(r, -0) ? 0 : r));
  });

  let i = 0;
  const n = ints.length;
  while (i < n) {
    const val = ints[i];
    if (val === 0) {
      let run = 1;
      while (i + run < n && run < 64 && ints[i + run] === 0) {
        run += 1;
      }
      w.writeUint8(DELTAS_ARE_ZERO | (run - 1));
      i += run;
    } else if (val < -128 || val > 127) {
      let run = 1;
      while (
        i + run < n &&
        run < 64 &&
        (ints[i + run] < -128 || ints[i + run] > 127)
      ) {
        run += 1;
      }
      w.writeUint8(DELTAS_ARE_WORDS | (run - 1));
      for (let k = 0; k < run; k += 1) {
        w.writeInt16(ints[i + k]);
      }
      i += run;
    } else {
      let run = 1;
      while (
        i + run < n &&
        run < 64 &&
        ints[i + run] !== 0 &&
        ints[i + run] >= -128 &&
        ints[i + run] <= 127
      ) {
        run += 1;
      }
      w.writeUint8(run - 1);
      for (let k = 0; k < run; k += 1) {
        w.writeInt8(ints[i + k]);
      }
      i += run;
    }
  }

  return w.toUint8Array();
}

/**
 * Decodes OpenType `gvar` Packed Deltas into `expectedCount` signed integers.
 */
export function unpackGvarDeltas(
  bytes: Uint8Array,
  startOffset: number,
  expectedCount: number,
): { deltas: number[]; nextOffset: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const deltas: number[] = [];
  let pos = startOffset;

  while (deltas.length < expectedCount && pos < bytes.length) {
    const control = bytes[pos];
    pos += 1;
    const runCount = (control & DELTA_RUN_COUNT_MASK) + 1;
    const isZero = (control & DELTAS_ARE_ZERO) !== 0;
    const isWords = (control & DELTAS_ARE_WORDS) !== 0;

    if (isZero) {
      for (let k = 0; k < runCount && deltas.length < expectedCount; k += 1) {
        deltas.push(0);
      }
    } else if (isWords) {
      for (let k = 0; k < runCount && deltas.length < expectedCount; k += 1) {
        deltas.push(view.getInt16(pos, false));
        pos += 2;
      }
    } else {
      for (let k = 0; k < runCount && deltas.length < expectedCount; k += 1) {
        deltas.push(view.getInt8(pos));
        pos += 1;
      }
    }
  }

  return { deltas, nextOffset: pos };
}

export interface GvarGlyphVariationInput {
  /** Number of outline points `N` in the `glyf` table for this glyph (`0` for empty glyphs like `space`). */
  outlinePointCount: number;
  /** Per-region outline X deltas (length `N`). Aligned with `regions`. */
  deltaXByRegion: readonly (readonly number[])[];
  /** Per-region outline Y deltas (length `N`). Aligned with `regions`. */
  deltaYByRegion: readonly (readonly number[])[];
  /** Per-region horizontal origin phantom point 0 X delta (usually `0` when `hmtx.lsb === xMin`). */
  phantomOriginXDeltaByRegion?: readonly number[];
  /** Per-region advanceWidth delta (applied to phantom point 1 X: `originDelta + advanceDelta`). */
  advanceWidthDeltaByRegion: readonly number[];
}

export interface BuildGvarInput {
  axisCount: number;
  regions: readonly VariationRegion[];
  /** Ordered strictly by Glyph ID (`0 .. glyphCount - 1`). */
  glyphs: readonly GvarGlyphVariationInput[];
}

interface QuantizedRegionTuple {
  peakQ: number[];
  startQ: number[];
  endQ: number[];
  needsIntermediate: boolean;
  peakKey: string;
}

function quantizeRegion(region: VariationRegion, axisCount: number): QuantizedRegionTuple {
  const peakQ: number[] = [];
  const startQ: number[] = [];
  const endQ: number[] = [];
  let needsIntermediate = false;

  for (let a = 0; a < axisCount; a += 1) {
    const ax = region.axes[a];
    const pQ = floatToF2Dot14(ax?.peakCoord ?? 0);
    const sQ = floatToF2Dot14(ax?.startCoord ?? 0);
    const eQ = floatToF2Dot14(ax?.endCoord ?? 0);
    peakQ.push(pQ);
    startQ.push(sQ);
    endQ.push(eQ);

    // Implied OpenType default start/end for a given peak coordinate
    const impliedStartQ = pQ < 0 ? pQ : 0;
    const impliedEndQ = pQ > 0 ? pQ : 0;
    if (sQ !== impliedStartQ || eQ !== impliedEndQ) {
      needsIntermediate = true;
    }
  }

  return {
    peakQ,
    startQ,
    endQ,
    needsIntermediate,
    peakKey: peakQ.join(','),
  };
}

/**
 * Builds an OpenType 1.9 `gvar` v1.0 table with shared peak tuples, exact intermediate
 * region headers (`0x4000`), all 4 TrueType phantom points (`N + 4`), packed RLE deltas,
 * and automatic `Offset16` (`flags=0`) vs `Offset32` (`flags=1`) table offsets.
 */
export function buildGvarTable(input: BuildGvarInput): Uint8Array {
  const { axisCount, regions, glyphs } = input;
  if (axisCount <= 0) {
    throw new Error('gvar table requires axisCount >= 1.');
  }

  const quantizedRegions = regions.map((r) => quantizeRegion(r, axisCount));

  // Deduplicate unique peak tuples into the sharedTuples array
  const sharedPeakTuples: number[][] = [];
  const sharedPeakIndexByKey = new Map<string, number>();
  for (const qr of quantizedRegions) {
    if (!sharedPeakIndexByKey.has(qr.peakKey) && sharedPeakTuples.length < 4095) {
      sharedPeakIndexByKey.set(qr.peakKey, sharedPeakTuples.length);
      sharedPeakTuples.push(qr.peakQ);
    }
  }

  const glyphDataChunks: Uint8Array[] = [];
  let totalGlyphDataBytes = 0;

  for (let gid = 0; gid < glyphs.length; gid += 1) {
    const g = glyphs[gid];
    const nOutline = Math.max(0, g.outlinePointCount);
    const totalPointsWithPhantoms = nOutline + 4;

    interface ActiveTupleEntry {
      qr: QuantizedRegionTuple;
      serializedTuple: Uint8Array;
    }
    const activeTuples: ActiveTupleEntry[] = [];

    for (let rIdx = 0; rIdx < quantizedRegions.length; rIdx += 1) {
      const qr = quantizedRegions[rIdx];
      // Skip degenerate zero-peak regions
      if (qr.peakQ.every((v) => v === 0)) continue;

      const srcX = g.deltaXByRegion[rIdx] ?? [];
      const srcY = g.deltaYByRegion[rIdx] ?? [];
      const pp0X = Math.round(g.phantomOriginXDeltaByRegion?.[rIdx] ?? 0);
      const advDelta = Math.round(g.advanceWidthDeltaByRegion[rIdx] ?? 0);
      const pp1X = pp0X + advDelta;

      const fullX = new Array<number>(totalPointsWithPhantoms).fill(0);
      const fullY = new Array<number>(totalPointsWithPhantoms).fill(0);

      let anyNonZero = pp0X !== 0 || pp1X !== 0;
      for (let i = 0; i < nOutline; i += 1) {
        const dx = Math.round(srcX[i] ?? 0);
        const dy = Math.round(srcY[i] ?? 0);
        if (dx !== 0 || dy !== 0) anyNonZero = true;
        fullX[i] = dx;
        fullY[i] = dy;
      }

      // 4 TrueType Phantom Points: [N]=left origin, [N+1]=advance width, [N+2..3]=vertical
      fullX[nOutline] = pp0X;
      fullX[nOutline + 1] = pp1X;

      if (!anyNonZero) continue;

      const packedX = packGvarDeltas(fullX);
      const packedY = packGvarDeltas(fullY);
      const tupleData = new Uint8Array(packedX.length + packedY.length);
      tupleData.set(packedX, 0);
      tupleData.set(packedY, packedX.length);
      activeTuples.push({ qr, serializedTuple: tupleData });
    }

    if (activeTuples.length === 0) {
      glyphDataChunks.push(new Uint8Array(0));
      continue;
    }

    // Build GlyphVariationData table for this glyph
    const headersW = new BinaryWriter(activeTuples.length * (4 + axisCount * 6));
    for (const entry of activeTuples) {
      const sharedIdx = sharedPeakIndexByKey.get(entry.qr.peakKey);
      let tupleIndex = 0;
      const embedPeak = sharedIdx === undefined;
      if (embedPeak) {
        tupleIndex |= TUPLE_EMBEDDED_PEAK_TUPLE;
      } else {
        tupleIndex |= sharedIdx & TUPLE_INDEX_MASK;
      }
      if (entry.qr.needsIntermediate) {
        tupleIndex |= TUPLE_INTERMEDIATE_REGION;
      }

      headersW.writeUint16(entry.serializedTuple.length);
      headersW.writeUint16(tupleIndex);

      if (embedPeak) {
        for (const pQ of entry.qr.peakQ) {
          headersW.writeInt16(pQ);
        }
      }
      if (entry.qr.needsIntermediate) {
        for (const sQ of entry.qr.startQ) {
          headersW.writeInt16(sQ);
        }
        for (const eQ of entry.qr.endQ) {
          headersW.writeInt16(eQ);
        }
      }
    }

    const headersBytes = headersW.toUint8Array();
    const dataOffset = 4 + headersBytes.length;

    const gw = new BinaryWriter(dataOffset + 1 + activeTuples.length * 32);
    gw.writeUint16(SHARED_POINT_NUMBERS | (activeTuples.length & COUNT_MASK));
    gw.writeUint16(dataOffset);
    gw.writeBytes(headersBytes);
    // Shared packed point numbers = 0x00 ("all N + 4 points in the glyph")
    gw.writeUint8(0x00);
    for (const entry of activeTuples) {
      gw.writeBytes(entry.serializedTuple);
    }
    // Pad to even byte length so Offset16 (offset / 2) is always lossless
    gw.padTo(2);

    const chunk = gw.toUint8Array();
    glyphDataChunks.push(chunk);
    totalGlyphDataBytes += chunk.length;
  }

  const useLongOffsets = totalGlyphDataBytes > 0x1fffe;
  const glyphCount = glyphs.length;
  const offsetsTableBytes = (glyphCount + 1) * (useLongOffsets ? 4 : 2);
  const sharedTuplesOffset = 20 + offsetsTableBytes;
  const sharedTuplesBytes = sharedPeakTuples.length * axisCount * 2;
  const glyphVariationDataArrayOffset = sharedTuplesOffset + sharedTuplesBytes;

  const w = new BinaryWriter(glyphVariationDataArrayOffset + totalGlyphDataBytes + 4);
  w.writeUint16(1); // majorVersion
  w.writeUint16(0); // minorVersion
  w.writeUint16(axisCount);
  w.writeUint16(sharedPeakTuples.length);
  w.writeUint32(sharedTuplesOffset);
  w.writeUint16(glyphCount);
  w.writeUint16(useLongOffsets ? 1 : 0);
  w.writeUint32(glyphVariationDataArrayOffset);

  // glyphVariationDataOffsets[glyphCount + 1]
  let runningOffset = 0;
  for (let gid = 0; gid < glyphCount; gid += 1) {
    if (useLongOffsets) {
      w.writeUint32(runningOffset);
    } else {
      w.writeUint16(runningOffset >>> 1);
    }
    runningOffset += glyphDataChunks[gid].length;
  }
  if (useLongOffsets) {
    w.writeUint32(runningOffset);
  } else {
    w.writeUint16(runningOffset >>> 1);
  }

  // sharedTuples
  for (const tuple of sharedPeakTuples) {
    for (const q of tuple) {
      w.writeInt16(q);
    }
  }

  // glyphVariationDataArray
  for (const chunk of glyphDataChunks) {
    if (chunk.length > 0) {
      w.writeBytes(chunk);
    }
  }

  return w.toUint8Array();
}

export interface InspectedGvarTuple {
  peakTuple: number[];
  intermediateStartTuple: number[] | null;
  intermediateEndTuple: number[] | null;
  deltasX: number[];
  deltasY: number[];
}

export interface InspectedGvarTable {
  majorVersion: number;
  minorVersion: number;
  axisCount: number;
  sharedTupleCount: number;
  glyphCount: number;
  flags: number;
  nonEmptyGlyphCount: number;
  sharedTuples: number[][];
  decodeGlyph: (gid: number, outlinePointCount: number) => InspectedGvarTuple[];
}

export function inspectGvarTableBinary(bytes: Uint8Array): InspectedGvarTable {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const majorVersion = view.getUint16(0, false);
  const minorVersion = view.getUint16(2, false);
  const axisCount = view.getUint16(4, false);
  const sharedTupleCount = view.getUint16(6, false);
  const sharedTuplesOffset = view.getUint32(8, false);
  const glyphCount = view.getUint16(12, false);
  const flags = view.getUint16(14, false);
  const glyphVariationDataArrayOffset = view.getUint32(16, false);

  const useLong = (flags & 1) !== 0;
  const offsets: number[] = [];
  for (let i = 0; i <= glyphCount; i += 1) {
    if (useLong) {
      offsets.push(view.getUint32(20 + i * 4, false));
    } else {
      offsets.push(view.getUint16(20 + i * 2, false) * 2);
    }
  }

  const sharedTuples: number[][] = [];
  for (let i = 0; i < sharedTupleCount; i += 1) {
    const tuple: number[] = [];
    for (let a = 0; a < axisCount; a += 1) {
      tuple.push(f2Dot14ToFloat(view.getInt16(sharedTuplesOffset + (i * axisCount + a) * 2, false)));
    }
    sharedTuples.push(tuple);
  }

  let nonEmptyGlyphCount = 0;
  for (let gid = 0; gid < glyphCount; gid += 1) {
    if (offsets[gid + 1] > offsets[gid]) nonEmptyGlyphCount += 1;
  }

  const decodeGlyph = (gid: number, outlinePointCount: number): InspectedGvarTuple[] => {
    const startRel = offsets[gid];
    const endRel = offsets[gid + 1];
    if (endRel <= startRel) return [];

    const base = glyphVariationDataArrayOffset + startRel;
    const tvCountRaw = view.getUint16(base, false);
    const hasSharedPts = (tvCountRaw & SHARED_POINT_NUMBERS) !== 0;
    const tupleCount = tvCountRaw & COUNT_MASK;
    const dataOffset = view.getUint16(base + 2, false);

    let hdrPos = base + 4;
    let dataPos = base + dataOffset;

    if (hasSharedPts) {
      // Skip shared point numbers (0x00 = all points)
      if (bytes[dataPos] === 0x00) {
        dataPos += 1;
      }
    }

    const expectedPoints = outlinePointCount + 4;
    const result: InspectedGvarTuple[] = [];
    for (let t = 0; t < tupleCount; t += 1) {
      const varDataSize = view.getUint16(hdrPos, false);
      const tupleIndex = view.getUint16(hdrPos + 2, false);
      hdrPos += 4;

      let peakTuple: number[];
      if ((tupleIndex & TUPLE_EMBEDDED_PEAK_TUPLE) !== 0) {
        peakTuple = [];
        for (let a = 0; a < axisCount; a += 1) {
          peakTuple.push(f2Dot14ToFloat(view.getInt16(hdrPos, false)));
          hdrPos += 2;
        }
      } else {
        peakTuple = [...(sharedTuples[tupleIndex & TUPLE_INDEX_MASK] ?? [])];
      }

      let intermediateStartTuple: number[] | null = null;
      let intermediateEndTuple: number[] | null = null;
      if ((tupleIndex & TUPLE_INTERMEDIATE_REGION) !== 0) {
        intermediateStartTuple = [];
        intermediateEndTuple = [];
        for (let a = 0; a < axisCount; a += 1) {
          intermediateStartTuple.push(f2Dot14ToFloat(view.getInt16(hdrPos, false)));
          hdrPos += 2;
        }
        for (let a = 0; a < axisCount; a += 1) {
          intermediateEndTuple.push(f2Dot14ToFloat(view.getInt16(hdrPos, false)));
          hdrPos += 2;
        }
      }

      const tupleEndPos = dataPos + varDataSize;
      let cursor = dataPos;
      if ((tupleIndex & TUPLE_PRIVATE_POINT_NUMBERS) !== 0 && bytes[cursor] === 0x00) {
        cursor += 1;
      }

      const unpackedX = unpackGvarDeltas(bytes, cursor, expectedPoints);
      const unpackedY = unpackGvarDeltas(bytes, unpackedX.nextOffset, expectedPoints);
      dataPos = tupleEndPos;

      result.push({
        peakTuple,
        intermediateStartTuple,
        intermediateEndTuple,
        deltasX: unpackedX.deltas,
        deltasY: unpackedY.deltas,
      });
    }

    return result;
  };

  return {
    majorVersion,
    minorVersion,
    axisCount,
    sharedTupleCount,
    glyphCount,
    flags,
    nonEmptyGlyphCount,
    sharedTuples,
    decodeGlyph,
  };
}
