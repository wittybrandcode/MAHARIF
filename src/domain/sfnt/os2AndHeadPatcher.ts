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
export function inferFontStyleFlags(styleName: string): FontStyleFlags {
  const s = styleName.trim().toLowerCase();
  const usWeightClass = inferWeightClassFromStyleName(styleName);
  const isBold = usWeightClass >= 700;
  const isItalic = /(italic|oblique|slanted|مائل)/.test(s);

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

export interface Os2HeadPatchOptions {
  styleName: string;
  version: string;
  ascender: number;
  descender: number;
  topMarkMaxY?: number;
  bottomMarkMinY?: number;
}

/**
 * Patches binary `OS/2` and `head` tables inside an SFNT font container so
 * `usWeightClass`, `fsSelection` (including `USE_TYPO_METRICS`), `usWinAscent/usWinDescent`
 * (expanded safely to avoid clipping Arabic diacritics on Windows), `head.fontRevision`,
 * and `head.macStyle` conform to cross-platform production standards.
 */
export function patchOs2AndHeadTables(
  sfntBytes: Uint8Array<ArrayBuffer>,
  options: Os2HeadPatchOptions,
): Uint8Array<ArrayBuffer> {
  const parsed = parseSfntContainer(sfntBytes);
  const upsert: Record<string, Uint8Array> = {};
  const flags = inferFontStyleFlags(options.styleName);

  const os2Raw = parsed.tables.get('OS/2');
  if (os2Raw && os2Raw.length >= 78) {
    const os2 = new Uint8Array(os2Raw);
    const view = new DataView(os2.buffer, os2.byteOffset, os2.byteLength);

    // Ensure OS/2 version >= 4 so USE_TYPO_METRICS bit (bit 7) is honored across engines
    const existingVersion = view.getUint16(0, false);
    if (existingVersion < 4 && os2.length >= 96) {
      view.setUint16(0, 4, false);
    }

    // usWeightClass (offset 4)
    view.setUint16(4, flags.usWeightClass, false);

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

    upsert['OS/2'] = os2;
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

  if (Object.keys(upsert).length === 0) return sfntBytes;
  return new Uint8Array(rebuildSfntWithTables(sfntBytes, { upsert })) as Uint8Array<ArrayBuffer>;
}
