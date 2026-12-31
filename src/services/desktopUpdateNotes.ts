import { APP_RELEASE_NOTES } from '../domain/welcomeScreenModel';

const ARABIC_CHAR_RE = /[\u0600-\u06FF]/;

const BOILERPLATE_LINE_RE =
  /\b(windows installer|currentuser|nsis|x64-setup\.exe|direct self-update|installed copies of maharif|no administrator privileges required|download and run|upgrade silently)\b/i;

const RELEASE_TITLE_RE = /^(?:محارف\s*[—–-]\s*)?MAHARIF\s+v?\d+\.\d+\.\d+(?:\s*\([^)]*\))?$/i;

function stripMarkdownLine(line: string): string {
  return line
    .trim()
    .replace(/^#{1,6}\s+/, '')
    .replace(/^[-*•]\s+/, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function isRedundantBoilerplate(cleanLine: string): boolean {
  if (!cleanLine || cleanLine.length < 4) return true;
  if (/^[-_*]{3,}$/.test(cleanLine)) return true;
  if (RELEASE_TITLE_RE.test(cleanLine)) return true;
  if (BOILERPLATE_LINE_RE.test(cleanLine)) return true;
  return false;
}

function normalizeTag(version: string): string {
  const cleaned = version.trim().replace(/^v/i, '');
  return cleaned ? `v${cleaned}` : '';
}

function splitSummaryIntoHighlights(summary: string, maxItems: number): string[] {
  const parts = summary
    .split(/[؛;]+|\.\s+/)
    .map((segment) => segment.replace(/^[،,\s]+|[،,.\s]+$/g, '').trim())
    .filter((segment) => segment.length >= 12);

  if (parts.length === 0) return [];
  return parts.slice(0, maxItems);
}

/**
 * Turns raw GitHub Release notes (which may contain Markdown syntax or generic
 * NSIS installer boilerplate) into a concise, scannable list of user-facing
 * highlights localized for the active studio UI language.
 */
export function parseDesktopUpdateHighlights(
  rawNotes: string,
  version: string,
  locale: 'ar' | 'en',
  maxItems = 4,
): string[] {
  const cleanedLines = rawNotes
    .split(/\r?\n/)
    .map(stripMarkdownLine)
    .filter((line) => !isRedundantBoilerplate(line));

  if (cleanedLines.length > 0) {
    const arabicLines = cleanedLines.filter((line) => ARABIC_CHAR_RE.test(line));
    const latinLines = cleanedLines.filter((line) => !ARABIC_CHAR_RE.test(line));

    const preferred =
      locale === 'ar'
        ? arabicLines.length > 0
          ? arabicLines
          : cleanedLines
        : latinLines.length > 0
          ? latinLines
          : cleanedLines;

    return preferred.slice(0, maxItems);
  }

  // Fallback 1: check curated local release notes if this version is known
  const tag = normalizeTag(version);
  const knownNote = APP_RELEASE_NOTES.find(
    (item) => item.tag.toLowerCase() === tag.toLowerCase(),
  );
  if (knownNote) {
    const summary = locale === 'ar' ? knownNote.summaryAr : knownNote.summaryEn;
    const bullets = splitSummaryIntoHighlights(summary, maxItems);
    if (bullets.length > 0) {
      return bullets;
    }
    return [locale === 'ar' ? knownNote.titleAr : knownNote.titleEn];
  }

  // Fallback 2: calm, honest generic line when release body has no details
  return [
    locale === 'ar'
      ? 'تحسينات عامة في الاستقرار والأداء وتصحيح أخطاء.'
      : 'General stability, performance improvements, and bug fixes.',
  ];
}

export function formatUpdatePubDate(
  pubDate: string | null | undefined,
  locale: 'ar' | 'en',
): string | null {
  if (!pubDate || !pubDate.trim()) return null;
  const parsed = new Date(pubDate);
  if (Number.isNaN(parsed.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(parsed);
  } catch {
    return parsed.toISOString().slice(0, 10);
  }
}

export function formatUpdateSize(bytes: number | null | undefined): string | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
    return null;
  }
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) {
    return `${mb.toFixed(1)} MB`;
  }
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${kb} KB`;
}
