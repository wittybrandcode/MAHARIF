/**
 * Lightweight, deterministic UAX #9 BiDi run segmenter for Arabic-primary
 * mixed typography (Arabic + Latin + European digits 0-9 + Arabic-Indic digits ٠-٩).
 *
 * Shared by both `arabicShapingEngine.ts` (JS Preview) and `localHarfBuzzShaper.ts`
 * (HarfBuzz WASM) so mixed RTL/LTR runs produce 100% consistent visual ordering.
 */

export type BidiDirection = 'rtl' | 'ltr';
export type BidiScript = 'Arab' | 'Latn';

export interface BidiRun {
  /** UTF-16 start offset in the input string (inclusive). */
  start: number;
  /** UTF-16 end offset in the input string (exclusive). */
  end: number;
  /** Substring slice for this directional run. */
  text: string;
  /** Resolved visual direction of glyphs inside this run. */
  direction: BidiDirection;
  /** Dominant script hint for OpenType shaping (`Arab` vs `Latn`). */
  script: BidiScript;
}

type BidiCharClass = 'R' | 'L' | 'EN' | 'AN' | 'ES' | 'CS' | 'NSM' | 'WS' | 'ON';

function isArabicIndicDigit(cp: number): boolean {
  return (cp >= 0x0660 && cp <= 0x0669) || (cp >= 0x06f0 && cp <= 0x06f9);
}

function isArabicCombiningMark(cp: number): boolean {
  return (
    (cp >= 0x0610 && cp <= 0x061a) ||
    (cp >= 0x064b && cp <= 0x065f) ||
    cp === 0x0670 ||
    (cp >= 0x06d6 && cp <= 0x06dc) ||
    (cp >= 0x06df && cp <= 0x06e4) ||
    (cp >= 0x06e7 && cp <= 0x06e8) ||
    (cp >= 0x06ea && cp <= 0x06ed) ||
    (cp >= 0x0300 && cp <= 0x036f)
  );
}

function isStrongRtlChar(cp: number): boolean {
  if (isArabicIndicDigit(cp) || isArabicCombiningMark(cp)) return false;
  // Arabic punctuation (U+060C comma, U+061B semicolon, U+061F question mark) are neutral
  if (cp === 0x060c || cp === 0x061b || cp === 0x061f) return false;
  return (
    (cp >= 0x0600 && cp <= 0x06ff) ||
    (cp >= 0x0750 && cp <= 0x077f) ||
    (cp >= 0x08a0 && cp <= 0x08ff) ||
    (cp >= 0xfb50 && cp <= 0xfdff) ||
    (cp >= 0xfe70 && cp <= 0xfeff) ||
    (cp >= 0x0590 && cp <= 0x05ff)
  );
}

function isStrongLtrChar(cp: number): boolean {
  return (
    (cp >= 0x0041 && cp <= 0x005a) || // A-Z
    (cp >= 0x0061 && cp <= 0x007a) || // a-z
    (cp >= 0x00c0 && cp <= 0x00d6) ||
    (cp >= 0x00d8 && cp <= 0x00f6) ||
    (cp >= 0x00f8 && cp <= 0x024f) ||
    (cp >= 0x0370 && cp <= 0x04ff) ||
    (cp >= 0x1e00 && cp <= 0x1eff)
  );
}

function classifyCodePoint(cp: number): BidiCharClass {
  if (cp >= 0x0030 && cp <= 0x0039) return 'EN';
  if (isArabicIndicDigit(cp)) return 'AN';
  if (isArabicCombiningMark(cp) || cp === 0x200c || cp === 0x200d) return 'NSM';
  if (isStrongRtlChar(cp)) return 'R';
  if (isStrongLtrChar(cp)) return 'L';
  if (cp === 0x002b || cp === 0x002d) return 'ES'; // +, -
  if (
    cp === 0x002c ||
    cp === 0x002e ||
    cp === 0x003a ||
    cp === 0x002f ||
    cp === 0x066b ||
    cp === 0x066c
  ) {
    return 'CS';
  }
  if (cp === 0x0020 || cp === 0x0009 || cp === 0x00a0) return 'WS';
  return 'ON';
}

function isNeutral(cls: BidiCharClass): boolean {
  return cls === 'WS' || cls === 'ON' || cls === 'ES' || cls === 'CS';
}

/**
 * Splits a single line (no newline characters) into contiguous directional BiDi runs
 * following UAX #9 weak/neutral resolution for an RTL or LTR paragraph.
 */
function splitLineIntoBidiRuns(
  line: string,
  lineStartOffset: number,
  baseDirection: BidiDirection,
): BidiRun[] {
  if (!line) return [];

  const chars: Array<{ ch: string; start: number; end: number; cp: number }> = [];
  let offset = 0;
  for (const ch of line) {
    const len = ch.length;
    chars.push({
      ch,
      start: lineStartOffset + offset,
      end: lineStartOffset + offset + len,
      cp: ch.codePointAt(0) ?? 0,
    });
    offset += len;
  }

  const n = chars.length;
  const rawClasses: BidiCharClass[] = chars.map((c) => classifyCodePoint(c.cp));
  const resolved: BidiCharClass[] = [...rawClasses];
  const baseClass: 'R' | 'L' = baseDirection === 'rtl' ? 'R' : 'L';

  // W1: Non-spacing marks inherit preceding resolved class (or paragraph direction)
  for (let i = 0; i < n; i += 1) {
    if (resolved[i] === 'NSM') {
      resolved[i] = i > 0 ? resolved[i - 1] : baseClass;
    }
  }

  // W4: Single European/Common separator between two identical number types
  for (let i = 1; i < n - 1; i += 1) {
    if (resolved[i] === 'ES' && resolved[i - 1] === 'EN' && resolved[i + 1] === 'EN') {
      resolved[i] = 'EN';
    } else if (resolved[i] === 'CS') {
      if (resolved[i - 1] === 'EN' && resolved[i + 1] === 'EN') {
        resolved[i] = 'EN';
      } else if (resolved[i - 1] === 'AN' && resolved[i + 1] === 'AN') {
        resolved[i] = 'AN';
      }
    }
  }

  // W7: European numbers following a strong LTR character (without an intervening strong RTL) become L
  let lastStrong: 'R' | 'L' = baseClass;
  for (let i = 0; i < n; i += 1) {
    if (resolved[i] === 'R' || resolved[i] === 'L') {
      lastStrong = resolved[i] as 'R' | 'L';
    } else if (resolved[i] === 'EN' && lastStrong === 'L') {
      resolved[i] = 'L';
    }
  }

  // N1/N2: Resolve runs of neutrals between strong/numeric neighbors
  let i = 0;
  while (i < n) {
    if (!isNeutral(resolved[i])) {
      i += 1;
      continue;
    }
    const runStart = i;
    while (i < n && isNeutral(resolved[i])) {
      i += 1;
    }
    const runEnd = i;

    const prevCls = runStart > 0 ? resolved[runStart - 1] : baseClass;
    const nextCls = runEnd < n ? resolved[runEnd] : baseClass;
    const leftSide: 'R' | 'L' = prevCls === 'L' ? 'L' : 'R';
    const rightSide: 'R' | 'L' = nextCls === 'L' ? 'L' : 'R';
    const fill: 'R' | 'L' = leftSide === rightSide ? leftSide : baseClass;

    for (let k = runStart; k < runEnd; k += 1) {
      resolved[k] = fill;
    }
  }

  // I1/I2: Map resolved types to final visual direction + script
  const charDirs: BidiDirection[] = new Array(n);
  const charScripts: BidiScript[] = new Array(n);
  for (let k = 0; k < n; k += 1) {
    const cls = resolved[k];
    if (cls === 'R') {
      charDirs[k] = 'rtl';
      charScripts[k] = 'Arab';
    } else if (cls === 'AN') {
      charDirs[k] = 'ltr';
      charScripts[k] = 'Arab';
    } else {
      // L or EN
      charDirs[k] = 'ltr';
      charScripts[k] = 'Latn';
    }
  }

  // Coalesce contiguous characters sharing direction & script into runs
  const runs: BidiRun[] = [];
  let segStart = 0;
  while (segStart < n) {
    const dir = charDirs[segStart];
    const script = charScripts[segStart];
    let segEnd = segStart + 1;
    while (segEnd < n && charDirs[segEnd] === dir && charScripts[segEnd] === script) {
      segEnd += 1;
    }
    const startOff = chars[segStart].start;
    const endOff = chars[segEnd - 1].end;
    runs.push({
      start: startOff,
      end: endOff,
      text: line.slice(startOff - lineStartOffset, endOff - lineStartOffset),
      direction: dir,
      script,
    });
    segStart = segEnd;
  }

  return runs;
}

/**
 * Splits text (preserving explicit line breaks as isolated runs) into logical-order BiDi runs.
 */
export function splitIntoBidiRuns(
  text: string,
  baseDirection: BidiDirection = 'rtl',
): BidiRun[] {
  if (!text) return [];

  const runs: BidiRun[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    const ch = text[cursor];
    if (ch === '\n' || ch === '\r') {
      runs.push({
        start: cursor,
        end: cursor + 1,
        text: ch,
        direction: baseDirection,
        script: baseDirection === 'rtl' ? 'Arab' : 'Latn',
      });
      cursor += 1;
      continue;
    }

    let end = cursor;
    while (end < text.length && text[end] !== '\n' && text[end] !== '\r') {
      end += 1;
    }
    runs.push(...splitLineIntoBidiRuns(text.slice(cursor, end), cursor, baseDirection));
    cursor = end;
  }

  return runs;
}

/**
 * Returns runs in visual left-to-right display order for the given paragraph direction,
 * reversing runs strictly within each line while preserving top-to-bottom line order.
 */
export function orderBidiRunsVisually(
  runs: readonly BidiRun[],
  baseDirection: BidiDirection = 'rtl',
): BidiRun[] {
  if (baseDirection !== 'rtl') return [...runs];

  const ordered: BidiRun[] = [];
  let lineStart = 0;
  for (let i = 0; i < runs.length; i += 1) {
    const t = runs[i].text;
    if (t === '\n' || t === '\r') {
      if (i > lineStart) {
        ordered.push(...runs.slice(lineStart, i).reverse());
      }
      ordered.push(runs[i]);
      lineStart = i + 1;
    }
  }
  if (lineStart < runs.length) {
    ordered.push(...runs.slice(lineStart).reverse());
  }
  return ordered;
}
