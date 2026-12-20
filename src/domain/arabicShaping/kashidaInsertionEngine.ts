import type { FontProject, GlyphDefinition } from '../types';

export const KASHIDA_CHAR = '\u0640';

const DEFAULT_DUAL_JOINING_ARABIC_CHARS = new Set([
  'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ع', 'غ',
  'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'ه', 'ي', 'ئ', 'پ', 'چ', 'گ', 'ڤ', 'ڭ', 'ى',
]);

/**
 * Inserts Kashida (`U+0640`) elongation bars after eligible connected dual-joining Arabic letters
 * without breaking joining words or ending punctuation.
 */
export function insertKashidaIntoArabicText(
  text: string,
  stretchCount = 1,
  project?: FontProject,
): string {
  const count = Math.max(1, Math.min(5, Math.round(stretchCount)));
  const kashidaRun = KASHIDA_CHAR.repeat(count);

  const joiningByChar = new Map<string, GlyphDefinition['joiningType']>();
  if (project) {
    for (const g of project.glyphs) {
      if (g.unicode !== null && g.baseChar) {
        joiningByChar.set(g.baseChar, g.joiningType);
      }
    }
  }

  const isTransparent = (ch: string): boolean => {
    const jt = joiningByChar.get(ch);
    if (jt) return jt === 'transparent';
    return /[\u064B-\u065F\u0670\u06D6-\u06ED]/.test(ch);
  };

  const isDualJoining = (ch: string): boolean => {
    const jt = joiningByChar.get(ch);
    if (jt) return jt === 'dual';
    return DEFAULT_DUAL_JOINING_ARABIC_CHARS.has(ch);
  };

  const isArabicBaseLetter = (ch: string): boolean => {
    const jt = joiningByChar.get(ch);
    if (jt && jt !== 'transparent' && jt !== 'non_joining') {
      return true;
    }
    return /[\u0621-\u064A\u0671-\u06D3]/.test(ch);
  };

  // Process word segments separated by whitespace
  return text
    .split(/(\s+)/)
    .map((segment) => {
      if (!segment || /^\s+$/.test(segment)) return segment;
      const chars = Array.from(segment);

      // Find the rightmost eligible dual-joining letter that connects to a following base letter
      let insertAfterIdx = -1;
      for (let i = 0; i < chars.length; i += 1) {
        if (!isDualJoining(chars[i])) continue;
        // Skip any transparent diacritics attached to chars[i]
        let look = i + 1;
        while (look < chars.length && isTransparent(chars[look])) {
          look += 1;
        }
        if (look < chars.length && isArabicBaseLetter(chars[look])) {
          insertAfterIdx = look - 1;
        }
      }

      if (insertAfterIdx < 0) return segment;
      return [
        ...chars.slice(0, insertAfterIdx + 1),
        kashidaRun,
        ...chars.slice(insertAfterIdx + 1),
      ].join('');
    })
    .join('');
}

export function stripKashidaFromText(text: string): string {
  return text.split(KASHIDA_CHAR).join('');
}
