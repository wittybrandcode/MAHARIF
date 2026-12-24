import type * as opentypeNamespace from 'opentype.js';
import type { GlyphDefinition } from '../types';
import type { GsubScriptRecord } from './fontImportTypes';

/**
 * Arabic Presentation Forms-B (`U+FE80`–`U+FEFC`) fallback mapping for fonts that rely
 * on legacy presentation codepoints instead of (or in addition to) GSUB lookups.
 */
export const PRESENTATION_FORM_TO_PRODUCTION_NAME: Record<number, string> = {
  0xfe80: 'hamza',
  0xfe81: 'alefMadda',
  0xfe82: 'alefMadda.fina',
  0xfe83: 'alefHamzaAbove',
  0xfe84: 'alefHamzaAbove.fina',
  0xfe85: 'wawHamza',
  0xfe86: 'wawHamza.fina',
  0xfe87: 'alefHamzaBelow',
  0xfe88: 'alefHamzaBelow.fina',
  0xfe89: 'yehHamza',
  0xfe8a: 'yehHamza.fina',
  0xfe8b: 'yehHamza.init',
  0xfe8c: 'yehHamza.medi',
  0xfe8d: 'alef',
  0xfe8e: 'alef.fina',
  0xfe8f: 'beh',
  0xfe90: 'beh.fina',
  0xfe91: 'beh.init',
  0xfe92: 'beh.medi',
  0xfe93: 'tehMarbuta',
  0xfe94: 'tehMarbuta.fina',
  0xfe95: 'teh',
  0xfe96: 'teh.fina',
  0xfe97: 'teh.init',
  0xfe98: 'teh.medi',
  0xfe99: 'theh',
  0xfe9a: 'theh.fina',
  0xfe9b: 'theh.init',
  0xfe9c: 'theh.medi',
  0xfe9d: 'jeem',
  0xfe9e: 'jeem.fina',
  0xfe9f: 'jeem.init',
  0xfea0: 'jeem.medi',
  0xfea1: 'hah',
  0xfea2: 'hah.fina',
  0xfea3: 'hah.init',
  0xfea4: 'hah.medi',
  0xfea5: 'khah',
  0xfea6: 'khah.fina',
  0xfea7: 'khah.init',
  0xfea8: 'khah.medi',
  0xfea9: 'dal',
  0xfeaa: 'dal.fina',
  0xfeab: 'thal',
  0xfeac: 'thal.fina',
  0xfead: 'reh',
  0xfeae: 'reh.fina',
  0xfeaf: 'zain',
  0xfeb0: 'zain.fina',
  0xfeb1: 'seen',
  0xfeb2: 'seen.fina',
  0xfeb3: 'seen.init',
  0xfeb4: 'seen.medi',
  0xfeb5: 'sheen',
  0xfeb6: 'sheen.fina',
  0xfeb7: 'sheen.init',
  0xfeb8: 'sheen.medi',
  0xfeb9: 'sad',
  0xfeba: 'sad.fina',
  0xfebb: 'sad.init',
  0xfebc: 'sad.medi',
  0xfebd: 'dad',
  0xfebe: 'dad.fina',
  0xfebf: 'dad.init',
  0xfec0: 'dad.medi',
  0xfec1: 'tah',
  0xfec2: 'tah.fina',
  0xfec3: 'tah.init',
  0xfec4: 'tah.medi',
  0xfec5: 'zah',
  0xfec6: 'zah.fina',
  0xfec7: 'zah.init',
  0xfec8: 'zah.medi',
  0xfec9: 'ain',
  0xfeca: 'ain.fina',
  0xfecb: 'ain.init',
  0xfecc: 'ain.medi',
  0xfecd: 'ghain',
  0xfece: 'ghain.fina',
  0xfecf: 'ghain.init',
  0xfed0: 'ghain.medi',
  0xfed1: 'feh',
  0xfed2: 'feh.fina',
  0xfed3: 'feh.init',
  0xfed4: 'feh.medi',
  0xfed5: 'qaf',
  0xfed6: 'qaf.fina',
  0xfed7: 'qaf.init',
  0xfed8: 'qaf.medi',
  0xfed9: 'kaf',
  0xfeda: 'kaf.fina',
  0xfedb: 'kaf.init',
  0xfedc: 'kaf.medi',
  0xfedd: 'lam',
  0xfede: 'lam.fina',
  0xfedf: 'lam.init',
  0xfee0: 'lam.medi',
  0xfee1: 'meem',
  0xfee2: 'meem.fina',
  0xfee3: 'meem.init',
  0xfee4: 'meem.medi',
  0xfee5: 'noon',
  0xfee6: 'noon.fina',
  0xfee7: 'noon.init',
  0xfee8: 'noon.medi',
  0xfee9: 'heh',
  0xfeea: 'heh.fina',
  0xfeeb: 'heh.init',
  0xfeec: 'heh.medi',
  0xfeed: 'waw',
  0xfeee: 'waw.fina',
  0xfeef: 'alefMaksura',
  0xfef0: 'alefMaksura.fina',
  0xfef1: 'yeh',
  0xfef2: 'yeh.fina',
  0xfef3: 'yeh.init',
  0xfef4: 'yeh.medi',
  0xfef5: 'lam_alefMadda',
  0xfef6: 'lam_alefMadda.fina',
  0xfef7: 'lam_alefHamzaAbove',
  0xfef8: 'lam_alefHamzaAbove.fina',
  0xfef9: 'lam_alefHamzaBelow',
  0xfefa: 'lam_alefHamzaBelow.fina',
  0xfefb: 'lam_alef',
  0xfefc: 'lam_alef.fina',
};

export const LIGATURE_SPEC_PAIRS: Array<{
  isolatedName: string;
  finalName: string;
  firstCp: number;
  secondCp: number;
}> = [
  { isolatedName: 'lam_alef', finalName: 'lam_alef.fina', firstCp: 0x0644, secondCp: 0x0627 },
  { isolatedName: 'lam_alefMadda', finalName: 'lam_alefMadda.fina', firstCp: 0x0644, secondCp: 0x0622 },
  { isolatedName: 'lam_alefHamzaAbove', finalName: 'lam_alefHamzaAbove.fina', firstCp: 0x0644, secondCp: 0x0623 },
  { isolatedName: 'lam_alefHamzaBelow', finalName: 'lam_alefHamzaBelow.fina', firstCp: 0x0644, secondCp: 0x0625 },
];

export function parseHexUnicode(tag: string | null | undefined): number | null {
  if (!tag) return null;
  const m = /^U\+([0-9A-Fa-f]{4,6})$/i.exec(tag.trim());
  if (!m) return null;
  const cp = parseInt(m[1], 16);
  return Number.isFinite(cp) && cp > 0 ? cp : null;
}

function readLocalizedEntry(entry: unknown): string {
  if (!entry || typeof entry !== 'object') return '';
  const record = entry as Record<string, unknown>;
  const preferredKeys = ['en', 'en-US', 'ar', 'ar-SA', 'x-default'];
  for (const k of preferredKeys) {
    const val = record[k];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  for (const val of Object.values(record)) {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

export function readFontNameField(
  names: unknown,
  candidateFields: string[],
  maxLength: number,
  fallback = '',
): string {
  if (!names || typeof names !== 'object') return fallback.slice(0, maxLength);
  const record = names as Record<string, unknown>;
  const scopes = [record.windows, record.unicode, record.macintosh, record];

  for (const field of candidateFields) {
    for (const scope of scopes) {
      if (!scope || typeof scope !== 'object') continue;
      const scopeRec = scope as Record<string, unknown>;
      const raw = readLocalizedEntry(scopeRec[field]);
      if (raw) {
        return raw.replace(/\s+/g, ' ').trim().slice(0, maxLength);
      }
    }
  }

  return fallback.slice(0, maxLength);
}

export function normalizeOpenTypeVersion(rawVersion: string): string {
  const match = /(\d+)\.(\d{1,3})/.exec(rawVersion);
  if (!match) return '1.000';
  const major = String(parseInt(match[1], 10));
  const minor = match[2].padEnd(3, '0').slice(0, 3);
  return `${major}.${minor}`;
}

export function fallbackFamilyFromFilename(filename: string): string {
  const base = filename
    .replace(/\.(otf|ttf|woff|woff2)$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (base || 'Imported Arabic').slice(0, 64);
}

function fmtNum(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/**
 * Converts `opentype.Glyph.path.commands` (already Y-up font units) into one
 * SVG path string per contour (`normalizedPathData[]`), preserving cubic (`C`)
 * and TrueType quadratic (`Q`) geometry accurately.
 */
export function extractGlyphContours(
  otGlyph: opentypeNamespace.Glyph,
  coordScale: number,
  offsetX = 0,
  offsetY = 0,
): {
  pathData: string[];
  openContours: number;
} {
  const cmds = otGlyph.path?.commands ?? [];
  if (cmds.length === 0) {
    return { pathData: [], openContours: 0 };
  }

  const sx = (n: number) => fmtNum((n + offsetX) * coordScale);
  const sy = (n: number) => fmtNum((n + offsetY) * coordScale);
  const contours: string[] = [];
  let parts: string[] = [];
  let hasSegments = false;
  let closed = false;
  let openContours = 0;

  const flushContour = () => {
    if (parts.length > 0 && hasSegments) {
      if (!closed) {
        openContours += 1;
      }
      contours.push(parts.join(' '));
    }
    parts = [];
    hasSegments = false;
    closed = false;
  };

  for (const cmd of cmds) {
    if (cmd.type === 'M') {
      flushContour();
      parts.push(`M ${sx(cmd.x)} ${sy(cmd.y)}`);
    } else if (cmd.type === 'L') {
      if (parts.length === 0) {
        parts.push(`M ${sx(cmd.x)} ${sy(cmd.y)}`);
      } else {
        parts.push(`L ${sx(cmd.x)} ${sy(cmd.y)}`);
        hasSegments = true;
      }
    } else if (cmd.type === 'Q') {
      if (parts.length === 0) {
        parts.push(`M ${sx(cmd.x)} ${sy(cmd.y)}`);
      } else {
        parts.push(`Q ${sx(cmd.x1)} ${sy(cmd.y1)} ${sx(cmd.x)} ${sy(cmd.y)}`);
        hasSegments = true;
      }
    } else if (cmd.type === 'C') {
      if (parts.length === 0) {
        parts.push(`M ${sx(cmd.x)} ${sy(cmd.y)}`);
      } else {
        parts.push(
          `C ${sx(cmd.x1)} ${sy(cmd.y1)} ${sx(cmd.x2)} ${sy(cmd.y2)} ${sx(cmd.x)} ${sy(cmd.y)}`,
        );
        hasSegments = true;
      }
    } else if (cmd.type === 'Z') {
      if (parts.length > 0) {
        parts.push('Z');
        closed = true;
      }
      flushContour();
    }
  }

  flushContour();
  return { pathData: contours, openContours };
}

export function enumerateGsubScriptLanguages(
  font: opentypeNamespace.Font,
): Array<{ script: string; language: string }> {
  const pairs: Array<{ script: string; language: string }> = [];
  const seen = new Set<string>();
  const push = (script: string, language: string) => {
    const key = `${script}::${language}`;
    if (!seen.has(key)) {
      seen.add(key);
      pairs.push({ script, language });
    }
  };

  const gsubScripts = ((font.tables as unknown as { gsub?: { scripts?: GsubScriptRecord[] } })?.gsub
    ?.scripts ?? []) as GsubScriptRecord[];

  const sortedScripts = [...gsubScripts].sort((a, b) => {
    const rank = (tag: string) => (tag === 'arab' ? 0 : tag === 'DFLT' ? 1 : 2);
    return rank(a.tag) - rank(b.tag);
  });

  for (const rec of sortedScripts) {
    if (rec.script?.defaultLangSys) {
      push(rec.tag, 'dflt');
    }
    for (const lang of rec.script?.langSysRecords ?? []) {
      push(rec.tag, lang.tag);
    }
  }

  push('arab', 'dflt');
  push('arab', 'ARA ');
  push('DFLT', 'dflt');

  return pairs;
}

const PRODUCTION_NAME_TO_PRESENTATION_HEX = new Map<string, string>(
  Object.entries(PRESENTATION_FORM_TO_PRODUCTION_NAME).map(([cpStr, prodName]) => [
    prodName,
    Number(cpStr).toString(16).toUpperCase().padStart(4, '0'),
  ]),
);

const EXTRA_PRODUCTION_NAME_ALIASES: Record<string, readonly string[]> = {
  lam_alef: [
    'lam_alef-ar',
    'lam-ar_alef-ar',
    'lam_alef_ar',
    'lamalef',
    'lamalef-ar',
    'lamalef.isol',
    'lam_alef.isol',
    'lam_alef-ar.isol',
    'lam.init_alef.fina',
    'lam-ar.init_alef-ar.fina',
    'lam_init_alef_fina',
    'uni0644_uni0627',
    'uni0644.init_uni0627.fina',
    'uni0644_uni0627.isol',
    'unifefb',
    'unifefb.isol',
    'la-ar',
    'la.isol',
  ],
  'lam_alef.fina': [
    'lam_alef-ar.fina',
    'lam-ar_alef-ar.fina',
    'lam_alef.fina-ar',
    'lam_alef_ar.fina',
    'lam_alef_fina',
    'lamalef.fina',
    'lamalef-ar.fina',
    'lamalef_fina',
    'lam.medi_alef.fina',
    'lam-ar.medi_alef-ar.fina',
    'lam_medi_alef_fina',
    'uni0644_uni0627.fina',
    'uni0644_uni0627_fina',
    'uni0644.medi_uni0627.fina',
    'uni06440627.fina',
    'uni06440627_fina',
    'unifefc',
    'unifefc.fina',
    'la-ar.fina',
    'la.fina',
  ],
  lam_alefMadda: [
    'lam_alefmadda-ar',
    'lam-ar_alefmadda-ar',
    'lam_alefmadda.isol',
    'lam.init_alefmadda.fina',
    'lam-ar.init_alefmadda-ar.fina',
    'uni0644_uni0622',
    'uni0644.init_uni0622.fina',
    'unifef5',
    'unifef5.isol',
  ],
  'lam_alefMadda.fina': [
    'lam_alefmadda-ar.fina',
    'lam-ar_alefmadda-ar.fina',
    'lam_alefmadda.fina-ar',
    'lam.medi_alefmadda.fina',
    'lam-ar.medi_alefmadda-ar.fina',
    'uni0644_uni0622.fina',
    'uni0644.medi_uni0622.fina',
    'uni06440622.fina',
    'unifef6',
    'unifef6.fina',
  ],
  lam_alefHamzaAbove: [
    'lam_alefhamzaabove-ar',
    'lam-ar_alefhamzaabove-ar',
    'lam_alefhamzaabove.isol',
    'lam.init_alefhamzaabove.fina',
    'lam-ar.init_alefhamzaabove-ar.fina',
    'uni0644_uni0623',
    'uni0644.init_uni0623.fina',
    'unifef7',
    'unifef7.isol',
  ],
  'lam_alefHamzaAbove.fina': [
    'lam_alefhamzaabove-ar.fina',
    'lam-ar_alefhamzaabove-ar.fina',
    'lam_alefhamzaabove.fina-ar',
    'lam.medi_alefhamzaabove.fina',
    'lam-ar.medi_alefhamzaabove-ar.fina',
    'uni0644_uni0623.fina',
    'uni0644.medi_uni0623.fina',
    'uni06440623.fina',
    'unifef8',
    'unifef8.fina',
  ],
  lam_alefHamzaBelow: [
    'lam_alefhamzabelow-ar',
    'lam-ar_alefhamzabelow-ar',
    'lam_alefhamzabelow.isol',
    'lam.init_alefhamzabelow.fina',
    'lam-ar.init_alefhamzabelow-ar.fina',
    'uni0644_uni0625',
    'uni0644.init_uni0625.fina',
    'unifef9',
    'unifef9.isol',
  ],
  'lam_alefHamzaBelow.fina': [
    'lam_alefhamzabelow-ar.fina',
    'lam-ar_alefhamzabelow-ar.fina',
    'lam_alefhamzabelow.fina-ar',
    'lam.medi_alefhamzabelow.fina',
    'lam-ar.medi_alefhamzabelow-ar.fina',
    'uni0644_uni0625.fina',
    'uni0644.medi_uni0625.fina',
    'uni06440625.fina',
    'unifefa',
    'unifefa.fina',
  ],
};

export function collectFontNameAliasesForSlot(slot: GlyphDefinition): string[] {
  const prod = slot.productionName;
  const aliases = new Set<string>([prod.toLowerCase()]);

  const dotIdx = prod.indexOf('.');
  const base = dotIdx === -1 ? prod : prod.slice(0, dotIdx);
  const suffix = dotIdx === -1 ? '' : prod.slice(dotIdx);
  const bareSuffix = suffix ? suffix.slice(1) : '';

  aliases.add(`${base}-ar${suffix}`.toLowerCase());
  if (suffix) {
    aliases.add(`${base}${suffix}-ar`.toLowerCase());
    aliases.add(`${base}_${bareSuffix}`.toLowerCase());
    aliases.add(`${base}-ar_${bareSuffix}`.toLowerCase());
  }

  // Presentation Forms-B glyph name aliases (e.g. `uniFEFC`, `uFEFC`, `uniFE91`) for modern
  // professional fonts that drop U+FE80..U+FEFC from `cmap` while keeping AGL/FontForge names.
  const presHex = PRODUCTION_NAME_TO_PRESENTATION_HEX.get(prod);
  if (presHex) {
    aliases.add(`uni${presHex}`.toLowerCase());
    aliases.add(`u${presHex}`.toLowerCase());
    if (suffix) {
      aliases.add(`uni${presHex}${suffix}`.toLowerCase());
    }
  }

  const hexSource = slot.unicode ?? slot.baseUnicode;
  const cp = parseHexUnicode(hexSource);
  if (cp !== null) {
    const hex4 = cp.toString(16).toUpperCase().padStart(4, '0');
    aliases.add(`uni${hex4}${suffix}`.toLowerCase());
    aliases.add(`u${hex4}${suffix}`.toLowerCase());
    if (bareSuffix) {
      aliases.add(`uni${hex4}_${bareSuffix}`.toLowerCase());
      aliases.add(`u${hex4}_${bareSuffix}`.toLowerCase());
    }
  }

  if (slot.ligatureComponents && slot.ligatureComponents.length === 2) {
    const c1 = parseHexUnicode(slot.ligatureComponents[0]);
    const c2 = parseHexUnicode(slot.ligatureComponents[1]);
    if (c1 !== null && c2 !== null) {
      const h1 = c1.toString(16).toUpperCase().padStart(4, '0');
      const h2 = c2.toString(16).toUpperCase().padStart(4, '0');
      aliases.add(`uni${h1}${h2}${suffix}`.toLowerCase());
      aliases.add(`uni${h1}_uni${h2}${suffix}`.toLowerCase());
      if (bareSuffix) {
        aliases.add(`uni${h1}${h2}_${bareSuffix}`.toLowerCase());
        aliases.add(`uni${h1}_uni${h2}_${bareSuffix}`.toLowerCase());
      }
    }
  }

  const extra = EXTRA_PRODUCTION_NAME_ALIASES[prod];
  if (extra) {
    for (const item of extra) {
      aliases.add(item.toLowerCase());
    }
  }

  return Array.from(aliases);
}
