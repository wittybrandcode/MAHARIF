import {
  inspectItemVariationStoreBinary,
  type InspectedItemVariationStore,
} from './hvarMvarWriter';
import { BinaryWriter, buildClassDefFormat2 } from './sfntContainer';

// ---------------------------------------------------------------------------
// GDEF Table Writer (v1.0 for static fonts, v1.3 with ItemVariationStore for VF)
// ---------------------------------------------------------------------------

export interface GdefGlyphClassification {
  glyphId: number;
  glyphClass: 1 | 2 | 3 | 4; // 1=Base, 2=Ligature, 3=Mark, 4=Component
}

export interface BuildGdefOptions {
  /** Optional serialized OpenType 1.9 ItemVariationStore (upgrades GDEF header from v1.0 to v1.3). */
  itemVariationStoreBytes?: Uint8Array | null;
}

export function buildGdefTable(
  classifications: GdefGlyphClassification[],
  options: BuildGdefOptions = {},
): Uint8Array {
  const classDefBytes = classifications.length > 0 ? buildClassDefFormat2(classifications) : null;
  const ivsBytes =
    options.itemVariationStoreBytes && options.itemVariationStoreBytes.length > 0
      ? options.itemVariationStoreBytes
      : null;

  if (!ivsBytes) {
    // Classic GDEF v1.0 (12-byte header) — preserves 100% static font compatibility
    const bytes = classDefBytes ?? buildClassDefFormat2([]);
    const w = new BinaryWriter(12 + bytes.length);
    w.writeUint16(1); // majorVersion
    w.writeUint16(0); // minorVersion
    w.writeUint16(12); // glyphClassDefOffset
    w.writeUint16(0); // attachListOffset
    w.writeUint16(0); // ligCaretListOffset
    w.writeUint16(0); // markAttachClassDefOffset
    w.writeBytes(bytes);
    return w.toUint8Array();
  }

  // GDEF v1.3 (18-byte header: adds markGlyphSetsDefOffset [uint16] + itemVarStoreOffset [uint32])
  const headerSize = 18;
  const glyphClassDefOffset = classDefBytes ? headerSize : 0;
  const rawAfterClassDef = headerSize + (classDefBytes ? classDefBytes.length : 0);
  // Align ItemVariationStore to 4-byte boundary for clean SFNT memory access
  const itemVarStoreOffset = (rawAfterClassDef + 3) & ~3;

  const w = new BinaryWriter(itemVarStoreOffset + ivsBytes.length);
  w.writeUint16(1); // majorVersion
  w.writeUint16(3); // minorVersion
  w.writeUint16(glyphClassDefOffset);
  w.writeUint16(0); // attachListOffset
  w.writeUint16(0); // ligCaretListOffset
  w.writeUint16(0); // markAttachClassDefOffset
  w.writeUint16(0); // markGlyphSetsDefOffset (v1.2)
  w.writeUint32(itemVarStoreOffset); // itemVarStoreOffset (v1.3)
  if (classDefBytes) {
    w.writeBytes(classDefBytes);
  }
  w.padTo(4);
  w.writeBytes(ivsBytes);
  return w.toUint8Array();
}

export interface InspectedGdefTable {
  majorVersion: number;
  minorVersion: number;
  glyphClassDefOffset: number;
  markGlyphSetsDefOffset: number;
  itemVarStoreOffset: number;
  itemVariationStore: InspectedItemVariationStore | null;
}

export function inspectGdefTableBinary(bytes: Uint8Array): InspectedGdefTable {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const majorVersion = view.getUint16(0, false);
  const minorVersion = view.getUint16(2, false);
  const glyphClassDefOffset = view.getUint16(4, false);
  const markGlyphSetsDefOffset = minorVersion >= 2 && bytes.byteLength >= 14 ? view.getUint16(12, false) : 0;
  const itemVarStoreOffset = minorVersion >= 3 && bytes.byteLength >= 18 ? view.getUint32(14, false) : 0;
  const itemVariationStore =
    itemVarStoreOffset > 0 && itemVarStoreOffset < bytes.byteLength
      ? inspectItemVariationStoreBinary(bytes, itemVarStoreOffset)
      : null;

  return {
    majorVersion,
    minorVersion,
    glyphClassDefOffset,
    markGlyphSetsDefOffset,
    itemVarStoreOffset,
    itemVariationStore,
  };
}

// ---------------------------------------------------------------------------
// Legacy Windows `kern` Table Writer (Format 0)
// ---------------------------------------------------------------------------

export interface CompiledKernPair {
  rightGlyphId: number; // First glyph in logical/RTL stream
  leftGlyphId: number;  // Second glyph in logical/RTL stream
  value: number;
}

export function buildKernTable(pairs: CompiledKernPair[]): Uint8Array | null {
  const uniqueMap = new Map<number, CompiledKernPair>();
  for (const p of pairs) {
    if (p.value === 0 || p.rightGlyphId <= 0 || p.leftGlyphId <= 0) continue;
    const key = ((p.rightGlyphId & 0xffff) << 16) | (p.leftGlyphId & 0xffff);
    uniqueMap.set(key, {
      rightGlyphId: p.rightGlyphId,
      leftGlyphId: p.leftGlyphId,
      value: Math.max(-2000, Math.min(2000, Math.round(p.value))),
    });
  }

  const sorted = Array.from(uniqueMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map((entry) => entry[1]);

  if (sorted.length === 0) return null;

  // Windows kern format 0 subtable length fits in uint16 (6 + 8 + 6*n <= 65535 => max ~10920 pairs)
  const capped = sorted.slice(0, 10000);
  const nPairs = capped.length;
  let maxPow2 = 1;
  let entrySelector = 0;
  while (maxPow2 * 2 <= nPairs) {
    maxPow2 *= 2;
    entrySelector += 1;
  }
  const searchRange = maxPow2 * 6;
  const rangeShift = nPairs * 6 - searchRange;
  const subtableLength = 6 + 8 + nPairs * 6;

  const w = new BinaryWriter(4 + subtableLength);
  // Table header
  w.writeUint16(0); // version = 0 (Windows)
  w.writeUint16(1); // nTables = 1
  // Subtable header
  w.writeUint16(0); // subtable version = 0
  w.writeUint16(subtableLength);
  w.writeUint16(0x0001); // coverage: horizontal + format 0
  // Format 0 binary search header
  w.writeUint16(nPairs);
  w.writeUint16(searchRange);
  w.writeUint16(entrySelector);
  w.writeUint16(rangeShift);

  for (const p of capped) {
    w.writeUint16(p.rightGlyphId);
    w.writeUint16(p.leftGlyphId);
    w.writeInt16(p.value);
  }

  return w.toUint8Array();
}
