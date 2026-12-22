import {
  embeddingPermissionToFsType,
  encodeSignedFixed16_16,
  normalizeVendorIdBytes,
} from '../commercialMetadata';
import type { FontEmbeddingPermission, FontWidthClass } from '../types';
import { parseSfntContainer, rebuildSfntWithTables } from './sfntContainer';

export interface FontStyleFlags {
  usWeightClass: number;
  isBold: boolean;
  isItalic: boolean;
  /** OS/2.fsSelection bitmask (includes USE_TYPO_METRICS = 0x0080 for cross-platform line metrics) */
  fsSelection: number;
  /** head.macStyle bitmask (bit 0 = Bold, bit 1 = Italic) */
  macStyle: number;
}

const FS_SELECTION_ITALIC = 0x0001;
const FS_SELECTION_BOLD = 0x0020;
const FS_SELECTION_REGULAR = 0x0040;
const FS_SELECTION_USE_TYPO_METRICS = 0x0080;

/**
 * Maps human-readable OpenType style names (English or Arabic) to standard
 * OS/2 `usWeightClass` values (100–900).
 */
export function inferWeightClassFromStyleName(styleName: string): number {
  const s = styleName.trim().toLowerCase();
  if (!s) return 400;

  // Check explicit compound names before base tokens
  if (/(extra[\s-]*light|ultra[\s-]*light|hairline|خفيف\s*جداً)/.test(s)) return 200;
  if (/(extra[\s-]*bold|ultra[\s-]*bold|عريض\s*جداً|ثقيل)/.test(s)) return 800;
  if (/(semi[\s-]*bold|demi[\s-]*bold|نصف\s*عريض|شبه\s*عريض)/.test(s)) return 600;
  if (/(thin|رفيع)/.test(s)) return 100;
  if (/(light|خفيف)/.test(s)) return 300;
  if (/(medium|متوسط)/.test(s)) return 500;
  if (/(black|heavy|أسود|فائق)/.test(s)) return 900;
  if (/(bold|عريض|غامق)/.test(s)) return 700;
  return 400;
}

/**
 * Computes consistent OS/2 (`usWeightClass`, `fsSelection`) and `head.macStyle` flags
 * from a typeface style name so Windows Word, macOS, Adobe, and browsers classify
 * font weight, italic slant, and Arabic vertical metrics accurately.
 */
export function inferFontStyleFlags(
  styleName: string,
  weightClassOverride?: number | null,
  italicAngle?: number,
): FontStyleFlags {
  const s = styleName.trim().toLowerCase();
  const explicitWeight =
    typeof weightClassOverride === 'number' && Number.isFinite(weightClassOverride)
      ? Math.max(100, Math.min(900, Math.round(weightClassOverride)))
      : null;
  const usWeightClass = explicitWeight ?? inferWeightClassFromStyleName(styleName);
  const isBold = usWeightClass >= 700;
  const isItalic =
    /(italic|oblique|slanted|مائل)/.test(s) ||
    (typeof italicAngle === 'number' && Number.isFinite(italicAngle) && Math.abs(italicAngle) >= 1);

  let fsSelection = FS_SELECTION_USE_TYPO_METRICS;
  if (isItalic) fsSelection |= FS_SELECTION_ITALIC;
  if (isBold) fsSelection |= FS_SELECTION_BOLD;
  if (!isBold && !isItalic) fsSelection |= FS_SELECTION_REGULAR;

  let macStyle = 0;
  if (isBold) macStyle |= 0x0001;
  if (isItalic) macStyle |= 0x0002;

  return {
    usWeightClass,
    isBold,
    isItalic,
    fsSelection,
    macStyle,
  };
}

/**
 * Converts a version string such as "1.000" or "Version 2.15" into a 16.16 Fixed integer
 * for the OpenType `head.fontRevision` field.
 */
export function parseFontRevisionFixed(version: string): number {
  const match = /(\d+)(?:\.(\d+))?/.exec(version.trim());
  if (!match) return 0x00010000; // 1.000
  const major = Math.max(0, Math.min(32767, parseInt(match[1], 10)));
  const fracStr = (match[2] ?? '0').slice(0, 4).padEnd(3, '0');
  const fracVal = Number(`0.${fracStr}`);
  const minor = Math.max(0, Math.min(65535, Math.round(fracVal * 65536)));
  return ((major << 16) | minor) >>> 0;
}

export interface Os2RangeBitmasks {
  ulUnicodeRange1: number;
  ulUnicodeRange2: number;
  ulUnicodeRange3: number;
  ulUnicodeRange4: number;
  ulCodePageRange1: number;
  ulCodePageRange2: number;
}

/**
 * Computes accurate OpenType `OS/2` `ulUnicodeRange1..4` and `ulCodePageRange1..2`
 * bitmasks from the compiled font's `cmap` code points so Windows, macOS, Adobe,
 * and browsers accurately detect Arabic, merged Basic Latin, numerals, and punctuation.
 */
export function computeOs2UnicodeAndCodePageRanges(
  codePoints: Iterable<number>,
): Os2RangeBitmasks {
  let r1 = 0;
  let r2 = 0;
  let r3 = 0;
  const r4 = 0;
  let cp1 = 0;
  const cp2 = 0;

  let hasBasicLatin = false;
  let hasLatin1Supplement = false;
  let hasArabic = false;
  let hasGeneralPunctuation = false;
  let hasArabicPresA = false;
  let hasArabicPresB = false;

  for (const cp of codePoints) {
    if (!Number.isFinite(cp) || cp <= 0) continue;
    // Exclude bare space (U+0020) alone from falsely advertising Basic Latin on Arabic-only fonts
    if (cp >= 0x0021 && cp <= 0x007e) {
      hasBasicLatin = true;
    } else if (cp >= 0x00a0 && cp <= 0x00ff) {
      hasLatin1Supplement = true;
    } else if (
      (cp >= 0x0600 && cp <= 0x06ff) ||
      (cp >= 0x0750 && cp <= 0x077f) ||
      (cp >= 0x08a0 && cp <= 0x08ff)
    ) {
      hasArabic = true;
    } else if (cp >= 0x2000 && cp <= 0x206f) {
      hasGeneralPunctuation = true;
    } else if (cp >= 0xfb50 && cp <= 0xfdff) {
      hasArabicPresA = true;
    } else if (cp >= 0xfe70 && cp <= 0xfeff) {
      hasArabicPresB = true;
    }
  }

  if (hasBasicLatin) {
    r1 |= 1 << 0; // Bit 0: Basic Latin
    cp1 |= 1 << 0; // Bit 0: Latin 1 (Windows-1252)
  }
  if (hasLatin1Supplement) {
    r1 |= 1 << 1; // Bit 1: Latin-1 Supplement
    cp1 |= 1 << 0;
  }
  if (hasArabic) {
    r1 |= 1 << 13; // Bit 13: Arabic
    cp1 |= 1 << 6; // Bit 6: Arabic (Windows-1256)
  }
  if (hasGeneralPunctuation) {
    r1 |= (1 << 31) >>> 0; // Bit 31: General Punctuation
  }
  if (hasArabicPresA) {
    r2 |= (1 << 31) >>> 0; // Bit 63: Arabic Presentation Forms-A
    cp1 |= 1 << 6;
  }
  if (hasArabicPresB) {
    r3 |= 1 << 3; // Bit 67: Arabic Presentation Forms-B
    cp1 |= 1 << 6;
  }

  // Fallback: ensure at least Latin 1 codepage bit is non-zero if cmap had only space
  if (cp1 === 0) {
    cp1 = 1 << 0;
  }

  return {
    ulUnicodeRange1: r1 >>> 0,
    ulUnicodeRange2: r2 >>> 0,
    ulUnicodeRange3: r3 >>> 0,
    ulUnicodeRange4: r4 >>> 0,
    ulCodePageRange1: cp1 >>> 0,
    ulCodePageRange2: cp2 >>> 0,
  };
}

export interface Os2HeadPatchOptions {
  styleName: string;
  version: string;
  ascender: number;
  descender: number;
  topMarkMaxY?: number;
  bottomMarkMinY?: number;
  xHeight?: number;
  capHeight?: number;
  codePoints?: Iterable<number>;
  vendorId?: string;
  weightClassOverride?: number | null;
  widthClass?: FontWidthClass;
  embeddingPermission?: FontEmbeddingPermission;
  italicAngle?: number;
  underlinePosition?: number;
  underlineThickness?: number;
}

/**
 * Patches binary `OS/2`, `hhea`, `head`, and `post` tables inside an SFNT font container so
 * `usWeightClass`, `usWidthClass`, `fsType`, `achVendID`, `fsSelection` (including
 * `USE_TYPO_METRICS`), `ulUnicodeRange1..4`, `ulCodePageRange1..2`, `sxHeight`/`sCapHeight`,
 * `usWinAscent/usWinDescent` (expanded safely to avoid clipping Arabic diacritics on Windows),
 * `head.fontRevision`, `head.macStyle`, and `post` italic/underline fields conform to commercial
 * foundry standards.
 */
export function patchOs2AndHeadTables(
  sfntBytes: Uint8Array<ArrayBuffer>,
  options: Os2HeadPatchOptions,
): Uint8Array<ArrayBuffer> {
  const parsed = parseSfntContainer(sfntBytes);
  const upsert: Record<string, Uint8Array> = {};
  const flags = inferFontStyleFlags(
    options.styleName,
    options.weightClassOverride,
    options.italicAngle,
  );

  const os2Raw = parsed.tables.get('OS/2');
  if (os2Raw && os2Raw.length >= 78) {
    // Always emit a full 96-byte OS/2 v4 table so USE_TYPO_METRICS, codePageRanges,
    // sxHeight, and sCapHeight are honored across Windows, macOS, Adobe, and browsers.
    const os2 = new Uint8Array(Math.max(96, os2Raw.length));
    os2.set(os2Raw, 0);
    const view = new DataView(os2.buffer, os2.byteOffset, os2.byteLength);

    const existingVersion = view.getUint16(0, false);
    if (existingVersion < 4) {
      view.setUint16(0, 4, false);
    }

    // usWeightClass (offset 4)
    view.setUint16(4, flags.usWeightClass, false);

    // usWidthClass (offset 6): 1..9, default 5 (Medium/Normal)
    const widthClass =
      typeof options.widthClass === 'number' && options.widthClass >= 1 && options.widthClass <= 9
        ? Math.round(options.widthClass)
        : 5;
    view.setUint16(6, widthClass, false);

    // fsType (offset 8): embedding licensing permission bitmask
    view.setUint16(8, embeddingPermissionToFsType(options.embeddingPermission), false);

    // ulUnicodeRange1..4 (offsets 42, 46, 50, 54) & ulCodePageRange1..2 (offsets 78, 82)
    if (options.codePoints) {
      const ranges = computeOs2UnicodeAndCodePageRanges(options.codePoints);
      view.setUint32(42, ranges.ulUnicodeRange1, false);
      view.setUint32(46, ranges.ulUnicodeRange2, false);
      view.setUint32(50, ranges.ulUnicodeRange3, false);
      view.setUint32(54, ranges.ulUnicodeRange4, false);
      view.setUint32(78, ranges.ulCodePageRange1, false);
      view.setUint32(82, ranges.ulCodePageRange2, false);
    }

    // achVendID (offsets 58..61): 4-byte ASCII vendor tag
    const [v0, v1, v2, v3] = normalizeVendorIdBytes(options.vendorId);
    os2[58] = v0;
    os2[59] = v1;
    os2[60] = v2;
    os2[61] = v3;

    // fsSelection (offset 62)
    view.setUint16(62, flags.fsSelection, false);

    // Typo metrics (offsets 68, 70, 72)
    const typoAsc = Math.round(options.ascender);
    const typoDesc = Math.round(options.descender <= 0 ? options.descender : -Math.abs(options.descender));
    view.setInt16(68, typoAsc, false);
    view.setInt16(70, typoDesc, false);
    view.setInt16(72, 0, false);

    // Win clipping bounds (offsets 74, 76): cover both ascender/descender and Arabic mark zones
    const currentWinAsc = view.getUint16(74, false);
    const currentWinDesc = view.getUint16(76, false);
    const winAsc = Math.max(
      currentWinAsc,
      Math.max(0, typoAsc),
      Math.max(0, Math.round(options.topMarkMaxY ?? 0)),
    );
    const winDesc = Math.max(
      currentWinDesc,
      Math.abs(typoDesc),
      Math.abs(Math.min(0, Math.round(options.bottomMarkMinY ?? 0))),
    );
    view.setUint16(74, Math.min(65535, winAsc), false);
    view.setUint16(76, Math.min(65535, winDesc), false);

    // OS/2 v2–v4 vertical & fallback fields (offsets 86..95)
    if (typeof options.xHeight === 'number' && Number.isFinite(options.xHeight) && options.xHeight > 0) {
      view.setInt16(86, Math.max(1, Math.min(32767, Math.round(options.xHeight))), false);
    }
    if (typeof options.capHeight === 'number' && Number.isFinite(options.capHeight) && options.capHeight > 0) {
      view.setInt16(88, Math.max(1, Math.min(32767, Math.round(options.capHeight))), false);
    }
    view.setUint16(90, 0, false); // usDefaultChar (.notdef)
    view.setUint16(92, 0x0020, false); // usBreakChar (space)
    const currentMaxContext = os2Raw.length >= 96 ? view.getUint16(94, false) : 0;
    view.setUint16(94, Math.max(currentMaxContext, 4), false); // usMaxContext

    upsert['OS/2'] = os2;
  }

  const hheaRaw = parsed.tables.get('hhea');
  if (hheaRaw && hheaRaw.length >= 36) {
    const hhea = new Uint8Array(hheaRaw);
    const hv = new DataView(hhea.buffer, hhea.byteOffset, hhea.byteLength);
    hv.setInt16(4, Math.round(options.ascender), false);
    hv.setInt16(6, Math.round(options.descender <= 0 ? options.descender : -Math.abs(options.descender)), false);
    hv.setInt16(8, 0, false); // lineGap = 0 aligned with sTypoLineGap
    upsert.hhea = hhea;
  }

  const headRaw = parsed.tables.get('head');
  if (headRaw && headRaw.length >= 54) {
    const head = new Uint8Array(headRaw);
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength);

    // fontRevision Fixed 16.16 (offset 4)
    view.setUint32(4, parseFontRevisionFixed(options.version), false);

    // macStyle uint16 (offset 44)
    view.setUint16(44, flags.macStyle, false);

    upsert.head = head;
  }

  const postRaw = parsed.tables.get('post');
  const hasPostPatch =
    typeof options.italicAngle === 'number' ||
    typeof options.underlinePosition === 'number' ||
    typeof options.underlineThickness === 'number';
  if (postRaw && postRaw.length >= 12 && hasPostPatch) {
    const post = new Uint8Array(postRaw);
    const pv = new DataView(post.buffer, post.byteOffset, post.byteLength);
    if (typeof options.italicAngle === 'number' && Number.isFinite(options.italicAngle)) {
      pv.setInt32(4, encodeSignedFixed16_16(options.italicAngle), false);
    }
    if (
      typeof options.underlinePosition === 'number' &&
      Number.isFinite(options.underlinePosition)
    ) {
      pv.setInt16(8, Math.max(-32768, Math.min(32767, Math.round(options.underlinePosition))), false);
    }
    if (
      typeof options.underlineThickness === 'number' &&
      Number.isFinite(options.underlineThickness)
    ) {
      pv.setInt16(10, Math.max(0, Math.min(32767, Math.round(options.underlineThickness))), false);
    }
    upsert.post = post;
  }

  if (Object.keys(upsert).length === 0) return sfntBytes;
  return new Uint8Array(rebuildSfntWithTables(sfntBytes, { upsert })) as Uint8Array<ArrayBuffer>;
}
