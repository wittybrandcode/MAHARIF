import { zlibSync, unzlibSync } from 'fflate';

// ---------------------------------------------------------------------------
// Low-level Big-Endian Binary Writer & SFNT Container Utilities
// ---------------------------------------------------------------------------

export class BinaryWriter {
  private buf: Uint8Array;
  private view: DataView;
  private len = 0;

  constructor(initialCapacity = 1024) {
    this.buf = new Uint8Array(Math.max(64, initialCapacity));
    this.view = new DataView(this.buf.buffer);
  }

  get length(): number {
    return this.len;
  }

  private ensure(extra: number): void {
    const needed = this.len + extra;
    if (needed <= this.buf.length) return;
    let nextCap = this.buf.length;
    while (nextCap < needed) nextCap *= 2;
    const next = new Uint8Array(nextCap);
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
    this.view = new DataView(this.buf.buffer);
  }

  writeUint8(v: number): void {
    this.ensure(1);
    this.buf[this.len] = v & 0xff;
    this.len += 1;
  }

  writeInt8(v: number): void {
    this.ensure(1);
    this.view.setInt8(this.len, v);
    this.len += 1;
  }

  writeUint16(v: number): void {
    this.ensure(2);
    this.view.setUint16(this.len, v & 0xffff, false);
    this.len += 2;
  }

  writeInt16(v: number): void {
    this.ensure(2);
    this.view.setInt16(this.len, Math.max(-32768, Math.min(32767, Math.round(v))), false);
    this.len += 2;
  }

  writeUint32(v: number): void {
    this.ensure(4);
    this.view.setUint32(this.len, v >>> 0, false);
    this.len += 4;
  }

  writeTag(tag: string): void {
    if (tag.length !== 4) {
      throw new Error(`OpenType tag must be 4 ASCII chars, got "${tag}"`);
    }
    this.ensure(4);
    for (let i = 0; i < 4; i += 1) {
      this.buf[this.len + i] = tag.charCodeAt(i) & 0xff;
    }
    this.len += 4;
  }

  writeBytes(bytes: Uint8Array): void {
    if (bytes.length === 0) return;
    this.ensure(bytes.length);
    this.buf.set(bytes, this.len);
    this.len += bytes.length;
  }

  writeAscii(text: string): void {
    this.ensure(text.length);
    for (let i = 0; i < text.length; i += 1) {
      this.buf[this.len + i] = text.charCodeAt(i) & 0x7f;
    }
    this.len += text.length;
  }

  padTo(alignment: number): void {
    const rem = this.len % alignment;
    if (rem === 0) return;
    const pad = alignment - rem;
    this.ensure(pad);
    this.buf.fill(0, this.len, this.len + pad);
    this.len += pad;
  }

  patchUint16(offset: number, v: number): void {
    this.view.setUint16(offset, v & 0xffff, false);
  }

  patchUint32(offset: number, v: number): void {
    this.view.setUint32(offset, v >>> 0, false);
  }

  toUint8Array(): Uint8Array {
    return this.buf.slice(0, this.len);
  }
}

export function compareAsciiTags(a: string, b: string): number {
  for (let i = 0; i < 4; i += 1) {
    const ca = a.charCodeAt(i);
    const cb = b.charCodeAt(i);
    if (ca !== cb) return ca - cb;
  }
  return 0;
}

export function computeTableChecksum(bytes: Uint8Array, isHeadTable = false): number {
  const paddedLen = (bytes.length + 3) & ~3;
  let sum = 0;
  for (let i = 0; i < paddedLen; i += 4) {
    if (isHeadTable && i === 8) {
      // `head.checkSumAdjustment` must be treated as 0 during checksum calculation
      continue;
    }
    const b0 = i < bytes.length ? bytes[i] : 0;
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const b3 = i + 3 < bytes.length ? bytes[i + 3] : 0;
    const word = ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
    sum = (sum + word) >>> 0;
  }
  return sum >>> 0;
}

export interface SfntTableSlice {
  tag: string;
  bytes: Uint8Array;
}

export interface ParsedSfntContainer {
  sfntVersion: number;
  tables: Map<string, Uint8Array>;
}

export function parseSfntContainer(sfntBytes: Uint8Array): ParsedSfntContainer {
  if (sfntBytes.byteLength < 12) {
    throw new Error('Invalid SFNT binary: buffer shorter than 12-byte offset table.');
  }
  const view = new DataView(sfntBytes.buffer, sfntBytes.byteOffset, sfntBytes.byteLength);
  const sfntVersion = view.getUint32(0, false);
  const numTables = view.getUint16(4, false);
  if (sfntBytes.byteLength < 12 + numTables * 16) {
    throw new Error('Invalid SFNT binary: truncated table directory.');
  }
  const tables = new Map<string, Uint8Array>();
  for (let i = 0; i < numTables; i += 1) {
    const recOffset = 12 + i * 16;
    const tag = String.fromCharCode(
      sfntBytes[recOffset],
      sfntBytes[recOffset + 1],
      sfntBytes[recOffset + 2],
      sfntBytes[recOffset + 3],
    );
    const offset = view.getUint32(recOffset + 8, false);
    const length = view.getUint32(recOffset + 12, false);
    if (offset + length > sfntBytes.byteLength) {
      throw new Error(`Invalid SFNT binary: table "${tag}" exceeds buffer bounds.`);
    }
    tables.set(tag, sfntBytes.slice(offset, offset + length));
  }
  return { sfntVersion, tables };
}

export function assembleSfntContainer(
  sfntVersion: number,
  tableMap: Map<string, Uint8Array>,
): Uint8Array {
  const entries: SfntTableSlice[] = Array.from(tableMap.entries())
    .map(([tag, bytes]) => ({ tag, bytes }))
    .sort((a, b) => compareAsciiTags(a.tag, b.tag));

  const numTables = entries.length;
  let maxPow2 = 1;
  let entrySelector = 0;
  while (maxPow2 * 2 <= numTables) {
    maxPow2 *= 2;
    entrySelector += 1;
  }
  const searchRange = maxPow2 * 16;
  const rangeShift = numTables * 16 - searchRange;

  const w = new BinaryWriter(12 + numTables * 16 + 4096);
  w.writeUint32(sfntVersion);
  w.writeUint16(numTables);
  w.writeUint16(searchRange);
  w.writeUint16(entrySelector);
  w.writeUint16(rangeShift);

  const recordsOffset = w.length;
  for (let i = 0; i < numTables; i += 1) {
    w.writeTag(entries[i].tag);
    w.writeUint32(0); // checkSum placeholder
    w.writeUint32(0); // offset placeholder
    w.writeUint32(entries[i].bytes.length);
  }

  let headOffset = -1;
  for (let i = 0; i < numTables; i += 1) {
    const { tag, bytes } = entries[i];
    const cleanBytes = bytes.slice();
    if (tag === 'head') {
      if (cleanBytes.length < 54) {
        throw new Error('Invalid "head" table: expected at least 54 bytes.');
      }
      // Zero checkSumAdjustment before computing checksum
      cleanBytes[8] = 0;
      cleanBytes[9] = 0;
      cleanBytes[10] = 0;
      cleanBytes[11] = 0;
    }

    const tableOffset = w.length;
    if (tag === 'head') headOffset = tableOffset;
    const checksum = computeTableChecksum(cleanBytes, tag === 'head');
    w.writeBytes(cleanBytes);
    w.padTo(4);

    const rec = recordsOffset + i * 16;
    w.patchUint32(rec + 4, checksum);
    w.patchUint32(rec + 8, tableOffset);
  }

  const out = w.toUint8Array();
  if (headOffset >= 0) {
    const totalSum = computeTableChecksum(out, false);
    const adjustment = (0xb1b0afba - totalSum) >>> 0;
    const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
    view.setUint32(headOffset + 8, adjustment, false);
  }
  return out;
}

export function rebuildSfntWithTables(
  baseSfntBytes: Uint8Array,
  options: {
    sfntVersion?: number;
    upsert?: Record<string, Uint8Array>;
    remove?: string[];
  },
): Uint8Array {
  const parsed = parseSfntContainer(baseSfntBytes);
  const nextTables = new Map(parsed.tables);
  if (options.remove) {
    for (const tag of options.remove) {
      nextTables.delete(tag);
    }
  }
  if (options.upsert) {
    for (const [tag, bytes] of Object.entries(options.upsert)) {
      nextTables.set(tag, bytes);
    }
  }
  return assembleSfntContainer(options.sfntVersion ?? parsed.sfntVersion, nextTables);
}

export function verifySfntChecksums(sfntBytes: Uint8Array): {
  valid: boolean;
  fontChecksum: number;
  headAdjustmentMatches: boolean;
  tableCount: number;
  tags: string[];
} {
  const parsed = parseSfntContainer(sfntBytes);
  const fontChecksum = computeTableChecksum(sfntBytes, false);
  const tags = Array.from(parsed.tables.keys());
  const sortedTags = [...tags].sort(compareAsciiTags);
  const tagsSorted = tags.every((t, i) => t === sortedTags[i]);

  const view = new DataView(sfntBytes.buffer, sfntBytes.byteOffset, sfntBytes.byteLength);
  const numTables = view.getUint16(4, false);
  let allTablesValid = tagsSorted;
  for (let i = 0; i < numTables; i += 1) {
    const rec = 12 + i * 16;
    const tag = String.fromCharCode(
      sfntBytes[rec],
      sfntBytes[rec + 1],
      sfntBytes[rec + 2],
      sfntBytes[rec + 3],
    );
    const recordedSum = view.getUint32(rec + 4, false);
    const tbl = parsed.tables.get(tag);
    if (!tbl) {
      allTablesValid = false;
      continue;
    }
    const computed = computeTableChecksum(tbl, tag === 'head');
    if (computed !== recordedSum) {
      allTablesValid = false;
    }
  }

  return {
    valid: allTablesValid && fontChecksum === 0xb1b0afba,
    fontChecksum,
    headAdjustmentMatches: fontChecksum === 0xb1b0afba,
    tableCount: parsed.tables.size,
    tags,
  };
}

// ---------------------------------------------------------------------------
// Shared OpenType Layout Helpers (Coverage & ClassDef)
// ---------------------------------------------------------------------------

export function buildCoverageFormat1(sortedUniqueGlyphIds: number[]): Uint8Array {
  const w = new BinaryWriter(4 + sortedUniqueGlyphIds.length * 2);
  w.writeUint16(1); // CoverageFormat 1
  w.writeUint16(sortedUniqueGlyphIds.length);
  for (const gid of sortedUniqueGlyphIds) {
    w.writeUint16(gid);
  }
  return w.toUint8Array();
}

export function buildClassDefFormat2(
  entries: Array<{ glyphId: number; glyphClass: number }>,
): Uint8Array {
  const filtered = entries
    .filter((e) => e.glyphClass > 0 && e.glyphId >= 0)
    .sort((a, b) => a.glyphId - b.glyphId);

  // Deduplicate keeping first class assignment per glyphId
  const unique: Array<{ glyphId: number; glyphClass: number }> = [];
  let prevGid = -1;
  for (const item of filtered) {
    if (item.glyphId === prevGid) continue;
    unique.push(item);
    prevGid = item.glyphId;
  }

  const ranges: Array<{ start: number; end: number; cls: number }> = [];
  for (const item of unique) {
    const last = ranges[ranges.length - 1];
    if (last && last.cls === item.glyphClass && item.glyphId === last.end + 1) {
      last.end = item.glyphId;
    } else {
      ranges.push({ start: item.glyphId, end: item.glyphId, cls: item.glyphClass });
    }
  }

  const w = new BinaryWriter(4 + ranges.length * 6);
  w.writeUint16(2); // ClassDef Format 2
  w.writeUint16(ranges.length);
  for (const r of ranges) {
    w.writeUint16(r.start);
    w.writeUint16(r.end);
    w.writeUint16(r.cls);
  }
  return w.toUint8Array();
}

// ---------------------------------------------------------------------------
// WOFF 1.0 Webfont Packager & Unpacker
// ---------------------------------------------------------------------------

export function packageWoff1(sfntBytes: Uint8Array): Uint8Array {
  const parsed = parseSfntContainer(sfntBytes);
  const sortedEntries = Array.from(parsed.tables.entries()).sort((a, b) =>
    compareAsciiTags(a[0], b[0]),
  );

  const numTables = sortedEntries.length;
  let totalSfntSize = 12 + numTables * 16;

  interface PreparedWoffTable {
    tag: string;
    payload: Uint8Array;
    compLength: number;
    origLength: number;
    origChecksum: number;
  }

  const prepared: PreparedWoffTable[] = sortedEntries.map(([tag, rawBytes]) => {
    const origLength = rawBytes.length;
    totalSfntSize += (origLength + 3) & ~3;
    const origChecksum = computeTableChecksum(rawBytes, false);
    const compressed = zlibSync(rawBytes, { level: 6 });
    const useCompressed = compressed.length < origLength;
    const payload = useCompressed ? compressed : rawBytes;
    return {
      tag,
      payload,
      compLength: payload.length,
      origLength,
      origChecksum,
    };
  });

  const woffDirOffset = 44;
  const tableDataStart = woffDirOffset + numTables * 20;
  const w = new BinaryWriter(tableDataStart + totalSfntSize);

  // WOFF Header (44 bytes)
  w.writeUint32(0x774f4646); // 'wOFF'
  w.writeUint32(parsed.sfntVersion); // flavor
  w.writeUint32(0); // length placeholder
  w.writeUint16(numTables);
  w.writeUint16(0); // reserved
  w.writeUint32(totalSfntSize);
  w.writeUint16(1); // majorVersion
  w.writeUint16(0); // minorVersion
  w.writeUint32(0); // metaOffset
  w.writeUint32(0); // metaLength
  w.writeUint32(0); // metaOrigLength
  w.writeUint32(0); // privOffset
  w.writeUint32(0); // privLength

  // Directory placeholders
  for (let i = 0; i < numTables; i += 1) {
    w.writeTag(prepared[i].tag);
    w.writeUint32(0); // offset placeholder
    w.writeUint32(prepared[i].compLength);
    w.writeUint32(prepared[i].origLength);
    w.writeUint32(prepared[i].origChecksum);
  }

  for (let i = 0; i < numTables; i += 1) {
    const entry = prepared[i];
    const dataOffset = w.length;
    w.writeBytes(entry.payload);
    w.padTo(4);
    w.patchUint32(woffDirOffset + i * 20 + 4, dataOffset);
  }

  w.patchUint32(8, w.length); // total WOFF byte length
  return w.toUint8Array();
}

export function unpackWoff1ToSfnt(woffBytes: Uint8Array): Uint8Array {
  if (woffBytes.byteLength < 44) {
    throw new Error('Invalid WOFF binary: shorter than 44-byte header.');
  }
  const view = new DataView(woffBytes.buffer, woffBytes.byteOffset, woffBytes.byteLength);
  const signature = view.getUint32(0, false);
  if (signature !== 0x774f4646) {
    throw new Error('Invalid WOFF binary: missing wOFF signature.');
  }
  const flavor = view.getUint32(4, false);
  const numTables = view.getUint16(12, false);
  const tables = new Map<string, Uint8Array>();

  for (let i = 0; i < numTables; i += 1) {
    const rec = 44 + i * 20;
    const tag = String.fromCharCode(
      woffBytes[rec],
      woffBytes[rec + 1],
      woffBytes[rec + 2],
      woffBytes[rec + 3],
    );
    const offset = view.getUint32(rec + 4, false);
    const compLength = view.getUint32(rec + 8, false);
    const origLength = view.getUint32(rec + 12, false);
    const slice = woffBytes.subarray(offset, offset + compLength);
    const raw = compLength < origLength ? unzlibSync(slice) : slice.slice();
    if (raw.length !== origLength) {
      throw new Error(`WOFF decompression mismatch for table "${tag}".`);
    }
    tables.set(tag, raw);
  }

  return assembleSfntContainer(flavor, tables);
}
