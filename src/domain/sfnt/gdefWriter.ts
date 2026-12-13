import { BinaryWriter, buildClassDefFormat2 } from './sfntContainer';

// ---------------------------------------------------------------------------
// GDEF Table Writer (v1.0)
// ---------------------------------------------------------------------------

export interface GdefGlyphClassification {
  glyphId: number;
  glyphClass: 1 | 2 | 3 | 4; // 1=Base, 2=Ligature, 3=Mark, 4=Component
}

export function buildGdefTable(classifications: GdefGlyphClassification[]): Uint8Array {
  const classDefBytes = buildClassDefFormat2(classifications);
  const w = new BinaryWriter(12 + classDefBytes.length);
  w.writeUint16(1); // majorVersion
  w.writeUint16(0); // minorVersion
  w.writeUint16(12); // glyphClassDefOffset
  w.writeUint16(0); // attachListOffset
  w.writeUint16(0); // ligCaretListOffset
  w.writeUint16(0); // markAttachClassDefOffset
  w.writeBytes(classDefBytes);
  return w.toUint8Array();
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
