import type { FontMetadata } from '../types';
import { BinaryWriter } from './sfntContainer';

// ---------------------------------------------------------------------------
// OpenType `name` Table Patcher for Variable Fonts (Name IDs >= 256 & ID 25)
// ---------------------------------------------------------------------------

export interface ParsedNameRecord {
  platformID: number;
  encodingID: number;
  languageID: number;
  nameID: number;
  rawBytes: Uint8Array;
}

export interface VariableNameAllocationInput {
  /** PostScript Variations Prefix (stored in Name ID 25, e.g. "MaharifStarter"). */
  variationsPostScriptPrefix?: string;
  /** Axis display labels (ordered by axis index). */
  axes: Array<{
    tag: string;
    nameEn: string;
    nameAr?: string;
  }>;
  /** Named instance labels & PostScript names. */
  instances: Array<{
    id: string;
    nameEn: string;
    nameAr?: string;
    postScriptName: string;
  }>;
  /** Extra unique names required by STAT axis values (e.g. "Regular" if not already present). */
  extraNames?: Array<{
    key: string;
    nameEn: string;
    nameAr?: string;
  }>;
}

export interface PatchedVariableNameTableResult {
  tableBytes: Uint8Array;
  variationsPrefixNameId: number | null;
  axisNameIds: Record<string, number>;
  instanceSubfamilyNameIds: Record<string, number>;
  instancePostScriptNameIds: Record<string, number>;
  extraNameIds: Record<string, number>;
  elidedFallbackNameId: number;
}

export function encodeUtf16Be(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    bytes[i * 2] = (code >>> 8) & 0xff;
    bytes[i * 2 + 1] = code & 0xff;
  }
  return bytes;
}

export function decodeUtf16Be(bytes: Uint8Array): string {
  const chars: string[] = [];
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    chars.push(String.fromCharCode((bytes[i] << 8) | bytes[i + 1]));
  }
  return chars.join('');
}

export function decodeMacRomanApprox(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function encodeAsciiBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    out[i] = code >= 0x20 && code <= 0x7e ? code : 0x3f;
  }
  return out;
}

function parseExistingNameRecords(nameBytes: Uint8Array): ParsedNameRecord[] {
  if (nameBytes.byteLength < 6) {
    return [];
  }
  const view = new DataView(nameBytes.buffer, nameBytes.byteOffset, nameBytes.byteLength);
  const count = view.getUint16(2, false);
  const stringOffset = view.getUint16(4, false);
  const records: ParsedNameRecord[] = [];

  for (let i = 0; i < count; i += 1) {
    const recOff = 6 + i * 12;
    if (recOff + 12 > nameBytes.byteLength) break;
    const platformID = view.getUint16(recOff, false);
    const encodingID = view.getUint16(recOff + 2, false);
    const languageID = view.getUint16(recOff + 4, false);
    const nameID = view.getUint16(recOff + 6, false);
    const length = view.getUint16(recOff + 8, false);
    const offset = view.getUint16(recOff + 10, false);
    const absStart = stringOffset + offset;
    const absEnd = Math.min(nameBytes.byteLength, absStart + length);
    if (absStart <= absEnd) {
      records.push({
        platformID,
        encodingID,
        languageID,
        nameID,
        rawBytes: nameBytes.slice(absStart, absEnd),
      });
    }
  }

  return records;
}

function compareNameRecords(a: ParsedNameRecord, b: ParsedNameRecord): number {
  if (a.platformID !== b.platformID) return a.platformID - b.platformID;
  if (a.encodingID !== b.encodingID) return a.encodingID - b.encodingID;
  if (a.languageID !== b.languageID) return a.languageID - b.languageID;
  return a.nameID - b.nameID;
}

function serializeNameTableFormat0(records: ParsedNameRecord[]): Uint8Array {
  // Deduplicate identical (platformID, encodingID, languageID, nameID) keys keeping last
  const map = new Map<string, ParsedNameRecord>();
  for (const rec of records) {
    const key = `${rec.platformID}:${rec.encodingID}:${rec.languageID}:${rec.nameID}`;
    map.set(key, rec);
  }
  const sorted = Array.from(map.values()).sort(compareNameRecords);

  const storageOffset = 6 + sorted.length * 12;
  const stringData = new BinaryWriter(1024);
  const stringKeyToOffset = new Map<string, number>();

  const recordMetas: Array<{ rec: ParsedNameRecord; offset: number; length: number }> = [];
  for (const rec of sorted) {
    // Deduplicate identical byte strings in storage pool
    let byteKey = '';
    for (let i = 0; i < rec.rawBytes.length; i += 1) {
      byteKey += String.fromCharCode(rec.rawBytes[i]);
    }
    let off = stringKeyToOffset.get(byteKey);
    if (off === undefined) {
      off = stringData.length;
      stringData.writeBytes(rec.rawBytes);
      stringKeyToOffset.set(byteKey, off);
    }
    recordMetas.push({ rec, offset: off, length: rec.rawBytes.length });
  }

  const w = new BinaryWriter(storageOffset + stringData.length + 4);
  w.writeUint16(0); // format 0
  w.writeUint16(recordMetas.length);
  w.writeUint16(storageOffset);

  for (const { rec, offset, length } of recordMetas) {
    w.writeUint16(rec.platformID);
    w.writeUint16(rec.encodingID);
    w.writeUint16(rec.languageID);
    w.writeUint16(rec.nameID);
    w.writeUint16(length);
    w.writeUint16(offset);
  }
  w.writeBytes(stringData.toUint8Array());
  return w.toUint8Array();
}

function pushLocalizedNameRecords(
  records: ParsedNameRecord[],
  nameID: number,
  nameEn: string,
  nameAr?: string,
): void {
  const cleanEn = nameEn.trim() || `Name${nameID}`;
  const utf16En = encodeUtf16Be(cleanEn);
  // Platform 0 (Unicode BMP, en) + Platform 3 (Windows Unicode BMP, en-US 0x0409)
  records.push({
    platformID: 0,
    encodingID: 3,
    languageID: 0,
    nameID,
    rawBytes: utf16En,
  });
  records.push({
    platformID: 3,
    encodingID: 1,
    languageID: 0x0409,
    nameID,
    rawBytes: utf16En,
  });
  // Macintosh Roman (Platform 1, Encoding 0, Language 0) when strictly ASCII for maximum legacy compatibility
  if (/^[\x20-\x7E]+$/.test(cleanEn)) {
    records.push({
      platformID: 1,
      encodingID: 0,
      languageID: 0,
      nameID,
      rawBytes: encodeAsciiBytes(cleanEn),
    });
  }
  if (nameAr && nameAr.trim().length > 0 && nameAr.trim() !== cleanEn) {
    records.push({
      platformID: 3,
      encodingID: 1,
      languageID: 0x0401, // Arabic (Saudi Arabia)
      nameID,
      rawBytes: encodeUtf16Be(nameAr.trim()),
    });
  }
}

/**
 * Preserves all existing records from a compiled `name` table and allocates
 * OpenType 1.9 Variable Font name entries (`nameID = 25` and `nameID >= 256`)
 * for axes, named instances, PostScript names, and STAT axis values.
 */
export function patchNameTableForVariations(
  baseNameBytes: Uint8Array,
  input: VariableNameAllocationInput,
): PatchedVariableNameTableResult {
  const records = parseExistingNameRecords(baseNameBytes);

  let maxExistingId = 255;
  for (const rec of records) {
    if (rec.nameID > maxExistingId) {
      maxExistingId = rec.nameID;
    }
  }
  let nextNameId = Math.max(256, maxExistingId + 1);

  // Deduplicate identical (nameEn + nameAr) allocations within >= 256
  const allocatedByLabel = new Map<string, number>();
  const allocateLabel = (nameEn: string, nameAr?: string): number => {
    const key = `${nameEn.trim()}|${(nameAr ?? '').trim()}`;
    const existing = allocatedByLabel.get(key);
    if (existing !== undefined) return existing;
    const id = nextNameId;
    nextNameId += 1;
    allocatedByLabel.set(key, id);
    pushLocalizedNameRecords(records, id, nameEn, nameAr);
    return id;
  };

  let variationsPrefixNameId: number | null = null;
  if (input.variationsPostScriptPrefix && input.variationsPostScriptPrefix.trim().length > 0) {
    const cleanPrefix = input.variationsPostScriptPrefix
      .replace(/[^A-Za-z0-9-]/g, '')
      .slice(0, 63);
    if (cleanPrefix.length > 0) {
      variationsPrefixNameId = 25;
      pushLocalizedNameRecords(records, 25, cleanPrefix);
    }
  }

  const axisNameIds: Record<string, number> = {};
  for (const axis of input.axes) {
    axisNameIds[axis.tag] = allocateLabel(axis.nameEn, axis.nameAr);
  }

  const instanceSubfamilyNameIds: Record<string, number> = {};
  const instancePostScriptNameIds: Record<string, number> = {};
  for (const inst of input.instances) {
    instanceSubfamilyNameIds[inst.id] = allocateLabel(inst.nameEn, inst.nameAr);
    const cleanPs = inst.postScriptName.replace(/[^A-Za-z0-9-]/g, '').slice(0, 63) || `Inst-${inst.id}`;
    const psId = nextNameId;
    nextNameId += 1;
    pushLocalizedNameRecords(records, psId, cleanPs);
    instancePostScriptNameIds[inst.id] = psId;
  }

  const extraNameIds: Record<string, number> = {};
  for (const extra of input.extraNames ?? []) {
    extraNameIds[extra.key] = allocateLabel(extra.nameEn, extra.nameAr);
  }

  // Elided fallback nameID for STAT: prefer "Regular" nameID if allocated, else standard subfamily ID 2
  const regularKey = Object.entries(instanceSubfamilyNameIds).find(([instId]) => {
    const inst = input.instances.find((i) => i.id === instId);
    return inst?.nameEn.trim().toLowerCase() === 'regular';
  });
  const elidedFallbackNameId = regularKey ? regularKey[1] : 2;

  return {
    tableBytes: serializeNameTableFormat0(records),
    variationsPrefixNameId,
    axisNameIds,
    instanceSubfamilyNameIds,
    instancePostScriptNameIds,
    extraNameIds,
    elidedFallbackNameId,
  };
}

const ARABIC_SCRIPT_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

function replaceNameIdRecords(
  records: ParsedNameRecord[],
  nameID: number,
  rawValue: string | undefined,
): void {
  const clean = rawValue?.trim() ?? '';
  if (!clean) return;
  // Remove previous entries for this nameID before writing fresh standardized records
  for (let i = records.length - 1; i >= 0; i -= 1) {
    if (records[i].nameID === nameID) {
      records.splice(i, 1);
    }
  }
  const hasArabic = ARABIC_SCRIPT_REGEX.test(clean);
  pushLocalizedNameRecords(records, nameID, clean, hasArabic ? clean : undefined);
  if (hasArabic) {
    // Also ensure explicit Windows Arabic (0x0401) record exists even when text is Arabic-only
    records.push({
      platformID: 3,
      encodingID: 1,
      languageID: 0x0401,
      nameID,
      rawBytes: encodeUtf16Be(clean),
    });
  }
}

/**
 * Patches commercial foundry metadata into an OpenType `name` table (Format 0)
 * while preserving existing family/style/PostScript/variation records.
 * Writes NameIDs 0 (Copyright), 7 (Trademark), 8 (Manufacturer), 9 (Designer),
 * 10 (Description), 11 (Vendor URL), 12 (Designer URL), 13 (License),
 * 14 (License URL), 16/17 (Typographic Family/Subfamily), and 19 (Sample Text).
 */
export function patchCommercialMetadataInNameTable(
  baseNameBytes: Uint8Array,
  metadata: FontMetadata,
): Uint8Array {
  const records = parseExistingNameRecords(baseNameBytes);

  replaceNameIdRecords(records, 0, metadata.copyright);
  replaceNameIdRecords(records, 7, metadata.trademark);
  replaceNameIdRecords(records, 8, metadata.foundry || 'MAHARIF Studio');
  replaceNameIdRecords(records, 9, metadata.designer);
  replaceNameIdRecords(records, 10, metadata.description);
  replaceNameIdRecords(records, 11, metadata.manufacturerUrl);
  replaceNameIdRecords(records, 12, metadata.designerUrl);
  replaceNameIdRecords(records, 13, metadata.license);
  replaceNameIdRecords(records, 14, metadata.licenseUrl);
  replaceNameIdRecords(records, 16, metadata.preferredFamily);
  replaceNameIdRecords(records, 17, metadata.preferredSubfamily);
  replaceNameIdRecords(records, 19, metadata.sampleText);

  return serializeNameTableFormat0(records);
}

export interface InspectedNameTable {
  format: number;
  count: number;
  storageOffset: number;
  sortedCorrectly: boolean;
  entriesById: Record<number, { en?: string; ar?: string }>;
}

export function inspectNameTableBinary(nameBytes: Uint8Array): InspectedNameTable {
  const view = new DataView(nameBytes.buffer, nameBytes.byteOffset, nameBytes.byteLength);
  const format = view.getUint16(0, false);
  const count = view.getUint16(2, false);
  const storageOffset = view.getUint16(4, false);
  const records = parseExistingNameRecords(nameBytes);

  let sortedCorrectly = true;
  for (let i = 1; i < records.length; i += 1) {
    if (compareNameRecords(records[i - 1], records[i]) > 0) {
      sortedCorrectly = false;
      break;
    }
  }

  const entriesById: Record<number, { en?: string; ar?: string }> = {};
  for (const rec of records) {
    if (!entriesById[rec.nameID]) entriesById[rec.nameID] = {};
    if (rec.platformID === 3 && rec.encodingID === 1 && rec.languageID === 0x0409) {
      entriesById[rec.nameID].en = decodeUtf16Be(rec.rawBytes);
    } else if (rec.platformID === 3 && rec.encodingID === 1 && rec.languageID === 0x0401) {
      entriesById[rec.nameID].ar = decodeUtf16Be(rec.rawBytes);
    } else if (rec.platformID === 0 && !entriesById[rec.nameID].en) {
      entriesById[rec.nameID].en = decodeUtf16Be(rec.rawBytes);
    } else if (rec.platformID === 1 && rec.encodingID === 0 && !entriesById[rec.nameID].en) {
      entriesById[rec.nameID].en = decodeMacRomanApprox(rec.rawBytes);
    }
  }

  return {
    format,
    count,
    storageOffset,
    sortedCorrectly,
    entriesById,
  };
}
