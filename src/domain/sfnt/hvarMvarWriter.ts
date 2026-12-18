import { BinaryWriter, compareAsciiTags } from './sfntContainer';
import { f2Dot14ToFloat, floatToF2Dot14 } from './fvarWriter';
import type { VariationRegion } from '../variable/variationMath';

// ---------------------------------------------------------------------------
// Shared OpenType 1.9 `ItemVariationStore` (used by HVAR, MVAR, and GDEF v1.3)
// ---------------------------------------------------------------------------

export interface ItemVariationDataInput {
  /** Indices into `regions` for columns of `deltaSets`. */
  regionIndexes: number[];
  /** Array of item rows; each row has `regionIndexes.length` integer deltas. */
  deltaSets: number[][];
}

export interface BuildItemVariationStoreInput {
  axisCount: number;
  regions: readonly VariationRegion[];
  dataSubtables: readonly ItemVariationDataInput[];
}

function buildItemVariationDataSubtable(subtable: ItemVariationDataInput): Uint8Array {
  const itemCount = subtable.deltaSets.length;
  const colCount = subtable.regionIndexes.length;

  // Partition columns so any column with |delta| > 127 comes first as int16 (`wordDeltaCount`)
  const wideCols: number[] = [];
  const narrowCols: number[] = [];
  for (let c = 0; c < colCount; c += 1) {
    let needsWord = false;
    for (let r = 0; r < itemCount; r += 1) {
      const v = Math.round(subtable.deltaSets[r]?.[c] ?? 0);
      if (v < -128 || v > 127) {
        needsWord = true;
        break;
      }
    }
    if (needsWord) {
      wideCols.push(c);
    } else {
      narrowCols.push(c);
    }
  }

  const orderedCols = [...wideCols, ...narrowCols];
  const wordDeltaCount = wideCols.length;
  const orderedRegionIndexes = orderedCols.map((c) => subtable.regionIndexes[c]);

  const rowBytes = wordDeltaCount * 2 + narrowCols.length;
  const w = new BinaryWriter(6 + colCount * 2 + itemCount * rowBytes);
  w.writeUint16(itemCount);
  w.writeUint16(wordDeltaCount); // bit 15 = 0 (16-bit/8-bit deltas)
  w.writeUint16(colCount);
  for (const rIdx of orderedRegionIndexes) {
    w.writeUint16(rIdx);
  }

  for (let r = 0; r < itemCount; r += 1) {
    const row = subtable.deltaSets[r] ?? [];
    for (let k = 0; k < wideCols.length; k += 1) {
      w.writeInt16(Math.round(row[wideCols[k]] ?? 0));
    }
    for (let k = 0; k < narrowCols.length; k += 1) {
      const clamped = Math.max(-128, Math.min(127, Math.round(row[narrowCols[k]] ?? 0)));
      w.writeInt8(clamped);
    }
  }

  return w.toUint8Array();
}

export function buildItemVariationStore(input: BuildItemVariationStoreInput): Uint8Array {
  const { axisCount, regions, dataSubtables } = input;

  // Build VariationRegionList
  const regionListW = new BinaryWriter(4 + regions.length * axisCount * 6);
  regionListW.writeUint16(axisCount);
  regionListW.writeUint16(regions.length);
  for (const reg of regions) {
    for (let a = 0; a < axisCount; a += 1) {
      const ax = reg.axes[a];
      regionListW.writeInt16(floatToF2Dot14(ax?.startCoord ?? 0));
      regionListW.writeInt16(floatToF2Dot14(ax?.peakCoord ?? 0));
      regionListW.writeInt16(floatToF2Dot14(ax?.endCoord ?? 0));
    }
  }
  const regionListBytes = regionListW.toUint8Array();

  const builtSubtables = dataSubtables.map((st) => buildItemVariationDataSubtable(st));
  const headerSize = 8 + builtSubtables.length * 4;
  const variationRegionListOffset = headerSize;

  let curOffset = variationRegionListOffset + regionListBytes.length;
  const subtableOffsets: number[] = [];
  for (const st of builtSubtables) {
    subtableOffsets.push(curOffset);
    curOffset += st.length;
  }

  const w = new BinaryWriter(curOffset);
  w.writeUint16(1); // format = 1
  w.writeUint32(variationRegionListOffset);
  w.writeUint16(builtSubtables.length);
  for (const off of subtableOffsets) {
    w.writeUint32(off);
  }
  w.writeBytes(regionListBytes);
  for (const st of builtSubtables) {
    w.writeBytes(st);
  }

  return w.toUint8Array();
}

export interface InspectedItemVariationStore {
  format: number;
  axisCount: number;
  regionCount: number;
  regions: Array<Array<{ startCoord: number; peakCoord: number; endCoord: number }>>;
  subtables: Array<{
    itemCount: number;
    wordDeltaCount: number;
    regionIndexes: number[];
    deltaSets: number[][];
  }>;
}

export function inspectItemVariationStoreBinary(
  bytes: Uint8Array,
  baseOffset = 0,
): InspectedItemVariationStore {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const format = view.getUint16(baseOffset, false);
  const regionListOff = baseOffset + view.getUint32(baseOffset + 2, false);
  const dataCount = view.getUint16(baseOffset + 6, false);

  const axisCount = view.getUint16(regionListOff, false);
  const regionCount = view.getUint16(regionListOff + 2, false);
  const regions: InspectedItemVariationStore['regions'] = [];
  let rPos = regionListOff + 4;
  for (let r = 0; r < regionCount; r += 1) {
    const axes: Array<{ startCoord: number; peakCoord: number; endCoord: number }> = [];
    for (let a = 0; a < axisCount; a += 1) {
      axes.push({
        startCoord: f2Dot14ToFloat(view.getInt16(rPos, false)),
        peakCoord: f2Dot14ToFloat(view.getInt16(rPos + 2, false)),
        endCoord: f2Dot14ToFloat(view.getInt16(rPos + 4, false)),
      });
      rPos += 6;
    }
    regions.push(axes);
  }

  const subtables: InspectedItemVariationStore['subtables'] = [];
  for (let i = 0; i < dataCount; i += 1) {
    const relOff = view.getUint32(baseOffset + 8 + i * 4, false);
    if (relOff === 0) continue;
    const stOff = baseOffset + relOff;
    const itemCount = view.getUint16(stOff, false);
    const wordDeltaCountRaw = view.getUint16(stOff + 2, false);
    const longWords = (wordDeltaCountRaw & 0x8000) !== 0;
    const wordDeltaCount = wordDeltaCountRaw & 0x7fff;
    const regionIndexCount = view.getUint16(stOff + 4, false);

    let pos = stOff + 6;
    const regionIndexes: number[] = [];
    for (let c = 0; c < regionIndexCount; c += 1) {
      regionIndexes.push(view.getUint16(pos, false));
      pos += 2;
    }

    const deltaSets: number[][] = [];
    for (let item = 0; item < itemCount; item += 1) {
      const row: number[] = [];
      for (let c = 0; c < regionIndexCount; c += 1) {
        if (c < wordDeltaCount) {
          if (longWords) {
            row.push(view.getInt32(pos, false));
            pos += 4;
          } else {
            row.push(view.getInt16(pos, false));
            pos += 2;
          }
        } else if (longWords) {
          row.push(view.getInt16(pos, false));
          pos += 2;
        } else {
          row.push(view.getInt8(pos));
          pos += 1;
        }
      }
      deltaSets.push(row);
    }

    subtables.push({ itemCount, wordDeltaCount, regionIndexes, deltaSets });
  }

  return { format, axisCount, regionCount, regions, subtables };
}

// ---------------------------------------------------------------------------
// OpenType 1.9 `DeltaSetIndexMap` Format 0
// ---------------------------------------------------------------------------

export function buildDeltaSetIndexMapFormat0(
  entries: ReadonlyArray<{ outerIndex: number; innerIndex: number }>,
): Uint8Array {
  let maxInner = 0;
  let maxOuter = 0;
  for (const e of entries) {
    if (e.innerIndex > maxInner) maxInner = e.innerIndex;
    if (e.outerIndex > maxOuter) maxOuter = e.outerIndex;
  }

  let innerBits = 1;
  while (innerBits < 16 && (1 << innerBits) <= maxInner) {
    innerBits += 1;
  }
  let outerBits = 0;
  while (outerBits < 16 && (1 << outerBits) <= maxOuter) {
    outerBits += 1;
  }

  const totalBits = innerBits + outerBits;
  const entrySize = Math.max(1, Math.min(4, Math.ceil(totalBits / 8)));
  const entryFormat = (((entrySize - 1) & 0x03) << 4) | ((innerBits - 1) & 0x0f);

  const w = new BinaryWriter(4 + entries.length * entrySize);
  w.writeUint8(0); // format 0
  w.writeUint8(entryFormat);
  w.writeUint16(entries.length);

  for (const e of entries) {
    const packed = ((e.outerIndex << innerBits) | (e.innerIndex & ((1 << innerBits) - 1))) >>> 0;
    for (let byteIdx = entrySize - 1; byteIdx >= 0; byteIdx -= 1) {
      w.writeUint8((packed >>> (byteIdx * 8)) & 0xff);
    }
  }

  return w.toUint8Array();
}

// ---------------------------------------------------------------------------
// OpenType 1.9 `HVAR` Table Writer & Binary Inspector (v1.0)
// ---------------------------------------------------------------------------

export interface BuildHvarInput {
  axisCount: number;
  regions: readonly VariationRegion[];
  /** Per-glyph advanceWidth deltas (`glyphCount` rows × `regions.length` columns). */
  advanceWidthDeltasByGlyph: readonly (readonly number[])[];
  /** Optional per-glyph LSB deltas (`glyphCount` rows × `regions.length` columns). */
  lsbDeltasByGlyph?: readonly (readonly number[])[];
}

export function buildHvarTable(input: BuildHvarInput): Uint8Array {
  const { axisCount, regions, advanceWidthDeltasByGlyph, lsbDeltasByGlyph } = input;
  const regionIndexes = regions.map((_, i) => i);

  const hasNonZeroLsb =
    Boolean(lsbDeltasByGlyph) &&
    lsbDeltasByGlyph!.some((row) => row.some((v) => Math.round(v) !== 0));

  const subtables: ItemVariationDataInput[] = [
    {
      regionIndexes,
      deltaSets: advanceWidthDeltasByGlyph.map((row) =>
        regionIndexes.map((r) => Math.round(row[r] ?? 0)),
      ),
    },
  ];

  let lsbMapBytes: Uint8Array | null = null;
  if (hasNonZeroLsb && lsbDeltasByGlyph) {
    subtables.push({
      regionIndexes,
      deltaSets: lsbDeltasByGlyph.map((row) =>
        regionIndexes.map((r) => Math.round(row[r] ?? 0)),
      ),
    });
    lsbMapBytes = buildDeltaSetIndexMapFormat0(
      lsbDeltasByGlyph.map((_, gid) => ({ outerIndex: 1, innerIndex: gid })),
    );
  }

  const ivsBytes = buildItemVariationStore({
    axisCount,
    regions,
    dataSubtables: subtables,
  });

  const itemVariationStoreOffset = 20;
  // advanceWidthMappingOffset = 0 uses direct implicit mapping (outer=0, inner=gid)
  const advanceWidthMappingOffset = 0;
  const lsbMappingOffset = lsbMapBytes ? itemVariationStoreOffset + ivsBytes.length : 0;
  const rsbMappingOffset = 0;

  const w = new BinaryWriter(
    itemVariationStoreOffset + ivsBytes.length + (lsbMapBytes?.length ?? 0),
  );
  w.writeUint16(1); // majorVersion
  w.writeUint16(0); // minorVersion
  w.writeUint32(itemVariationStoreOffset);
  w.writeUint32(advanceWidthMappingOffset);
  w.writeUint32(lsbMappingOffset);
  w.writeUint32(rsbMappingOffset);
  w.writeBytes(ivsBytes);
  if (lsbMapBytes) {
    w.writeBytes(lsbMapBytes);
  }

  return w.toUint8Array();
}

export interface InspectedHvarTable {
  majorVersion: number;
  minorVersion: number;
  itemVariationStoreOffset: number;
  advanceWidthMappingOffset: number;
  lsbMappingOffset: number;
  rsbMappingOffset: number;
  itemVariationStore: InspectedItemVariationStore;
}

export function inspectHvarTableBinary(bytes: Uint8Array): InspectedHvarTable {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const majorVersion = view.getUint16(0, false);
  const minorVersion = view.getUint16(2, false);
  const itemVariationStoreOffset = view.getUint32(4, false);
  const advanceWidthMappingOffset = view.getUint32(8, false);
  const lsbMappingOffset = view.getUint32(12, false);
  const rsbMappingOffset = view.getUint32(16, false);

  return {
    majorVersion,
    minorVersion,
    itemVariationStoreOffset,
    advanceWidthMappingOffset,
    lsbMappingOffset,
    rsbMappingOffset,
    itemVariationStore: inspectItemVariationStoreBinary(bytes, itemVariationStoreOffset),
  };
}

// ---------------------------------------------------------------------------
// OpenType 1.9 `MVAR` Table Writer & Binary Inspector (v1.0)
// ---------------------------------------------------------------------------

export interface MvarMetricRecordInput {
  /** Standard 4-char OpenType MVAR tag (`hasc`, `hdsc`, `xhgt`, `cpht`, etc.). */
  tag: string;
  /** Per-region deltas aligned with `regions`. */
  deltasByRegion: number[];
}

export interface BuildMvarInput {
  axisCount: number;
  regions: readonly VariationRegion[];
  records: readonly MvarMetricRecordInput[];
}

export function buildMvarTable(input: BuildMvarInput): Uint8Array {
  const { axisCount, regions, records } = input;
  const regionIndexes = regions.map((_, i) => i);

  // ValueRecords MUST be sorted in strictly ascending ASCII tag order
  const sortedRecords = [...records].sort((a, b) => compareAsciiTags(a.tag, b.tag));

  const ivsBytes = buildItemVariationStore({
    axisCount,
    regions,
    dataSubtables: [
      {
        regionIndexes,
        deltaSets: sortedRecords.map((rec) =>
          regionIndexes.map((r) => Math.round(rec.deltasByRegion[r] ?? 0)),
        ),
      },
    ],
  });

  const valueRecordSize = 8;
  const itemVariationStoreOffset = 12 + sortedRecords.length * valueRecordSize;

  const w = new BinaryWriter(itemVariationStoreOffset + ivsBytes.length);
  w.writeUint16(1); // majorVersion
  w.writeUint16(0); // minorVersion
  w.writeUint16(0); // reserved
  w.writeUint16(valueRecordSize);
  w.writeUint16(sortedRecords.length);
  w.writeUint16(itemVariationStoreOffset);

  for (let i = 0; i < sortedRecords.length; i += 1) {
    w.writeTag(sortedRecords[i].tag);
    w.writeUint16(0); // deltaSetOuterIndex
    w.writeUint16(i); // deltaSetInnerIndex
  }

  w.writeBytes(ivsBytes);
  return w.toUint8Array();
}

export interface InspectedMvarTable {
  majorVersion: number;
  minorVersion: number;
  valueRecordSize: number;
  valueRecordCount: number;
  itemVariationStoreOffset: number;
  records: Array<{
    tag: string;
    deltaSetOuterIndex: number;
    deltaSetInnerIndex: number;
  }>;
  itemVariationStore: InspectedItemVariationStore;
}

export function inspectMvarTableBinary(bytes: Uint8Array): InspectedMvarTable {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const majorVersion = view.getUint16(0, false);
  const minorVersion = view.getUint16(2, false);
  const valueRecordSize = view.getUint16(6, false);
  const valueRecordCount = view.getUint16(8, false);
  const itemVariationStoreOffset = view.getUint16(10, false);

  const records: InspectedMvarTable['records'] = [];
  for (let i = 0; i < valueRecordCount; i += 1) {
    const off = 12 + i * valueRecordSize;
    records.push({
      tag: String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]),
      deltaSetOuterIndex: view.getUint16(off + 4, false),
      deltaSetInnerIndex: view.getUint16(off + 6, false),
    });
  }

  return {
    majorVersion,
    minorVersion,
    valueRecordSize,
    valueRecordCount,
    itemVariationStoreOffset,
    records,
    itemVariationStore: inspectItemVariationStoreBinary(bytes, itemVariationStoreOffset),
  };
}
