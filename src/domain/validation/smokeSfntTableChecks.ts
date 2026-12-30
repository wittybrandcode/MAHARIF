import * as opentypeNamespace from 'opentype.js';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../componentResolver';
import { inspectNameTableBinary } from '../sfnt/namePatcher';
import { parseSfntContainer, verifySfntChecksums } from '../sfnt/sfntContainer';
import { decodeWoff2ToSfnt, isWoff2Magic } from '../sfnt/woff2Codec';
import { unpackWoff1ToSfnt } from '../sfntTableWriters';
import type { FontProject, ValidationIssue } from '../types';
import type { BinarySmokeCheckItem } from './types';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

export function isWoff1Magic(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x77 &&
    bytes[1] === 0x4f &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46
  );
}

export function readSfntTableTags(sfntBytes: Uint8Array): Set<string> {
  const tags = new Set<string>();
  if (sfntBytes.byteLength < 12) return tags;
  const view = new DataView(sfntBytes.buffer, sfntBytes.byteOffset, sfntBytes.byteLength);
  const numTables = view.getUint16(4, false);
  for (let i = 0; i < numTables; i += 1) {
    const offset = 12 + i * 16;
    if (offset + 4 > sfntBytes.byteLength) break;
    const tag = String.fromCharCode(
      sfntBytes[offset],
      sfntBytes[offset + 1],
      sfntBytes[offset + 2],
      sfntBytes[offset + 3],
    );
    tags.add(tag);
  }
  return tags;
}

export async function unpackToSfntBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (isWoff2Magic(bytes)) return decodeWoff2ToSfnt(bytes);
  if (isWoff1Magic(bytes)) return unpackWoff1ToSfnt(bytes);
  return bytes;
}

/**
 * Picks a real Arabic joining probe word whose nominal letters are actually drawn in the project
 * (preferring canonical words like "بسم" or "سليم" when drawn).
 */
export function pickJoiningProbeWord(project: FontProject): string | null {
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const drawnChars = new Set<string>();
  const drawnDualChars: string[] = [];

  for (const g of project.glyphs) {
    if (g.form === 'isolated' && g.baseChar && glyphHasResolvedArtwork(g, glyphsById)) {
      drawnChars.add(g.baseChar);
      if (g.joiningType === 'dual') {
        drawnDualChars.push(g.baseChar);
      }
    }
  }

  const canonicalCandidates = ['بسم', 'سليم', 'عربي', 'كتب', 'محارف'];
  for (const word of canonicalCandidates) {
    if (Array.from(word).every((ch) => drawnChars.has(ch))) {
      return word;
    }
  }

  if (drawnDualChars.length >= 2) {
    const a = drawnDualChars[0];
    const b = drawnDualChars[1];
    const c = drawnDualChars[2] ?? drawnDualChars[0];
    return `${a}${b}${c}`;
  }
  return null;
}

/**
 * Pure SFNT structural binary table audit (OS/2, hhea, cmap, name, GSUB, GPOS).
 * Works cleanly in both Node tests and browser sessions.
 */
export async function auditCompiledSfntTables(
  fontBytes: Uint8Array,
  project: FontProject,
  locale: 'en' | 'ar' = 'en',
): Promise<{ checks: BinarySmokeCheckItem[]; issues: ValidationIssue[] }> {
  const tr = (en: string, ar: string) => (locale === 'ar' ? ar : en);
  const checks: BinarySmokeCheckItem[] = [];
  const issues: ValidationIssue[] = [];

  try {
    const sfntBytes = await unpackToSfntBytes(fontBytes);
    const tableTags = readSfntTableTags(sfntBytes);
    const ab = sfntBytes.buffer.slice(
      sfntBytes.byteOffset,
      sfntBytes.byteOffset + sfntBytes.byteLength,
    );
    const parsed = opentype.parse(ab);

    // 1. Core SFNT table presence
    const missingCore = ['head', 'hhea', 'OS/2', 'name', 'cmap'].filter((t) => !tableTags.has(t));
    if (missingCore.length > 0) {
      checks.push({
        id: 'sfnt_core_tables',
        category: 'sfnt',
        titleEn: 'Core OpenType Tables',
        titleAr: 'جداول OpenType الأساسية',
        status: 'fail',
        detailEn: `Missing required SFNT table(s): ${missingCore.join(', ')}`,
        detailAr: `جداول SFNT أساسية مفقودة: ${missingCore.join('، ')}`,
      });
      issues.push({
        id: 'binary_missing_core_tables',
        severity: 'error',
        category: 'binary',
        code: 'BINARY_SFNT_TABLES_MISSING',
        message: tr(
          `Compiled binary is missing required SFNT table(s): ${missingCore.join(', ')}.`,
          `ملف الخط المبني يفتقد جداول SFNT أساسية: ${missingCore.join('، ')}.`,
        ),
        remediation: tr(
          'Recompile the font and inspect export compiler logs.',
          'أعد بناء الخط وراجع إعدادات التصدير.',
        ),
      });
    } else {
      const otSummary = ['GSUB', 'GPOS', 'GDEF'].filter((t) => tableTags.has(t)).join(', ');
      checks.push({
        id: 'sfnt_core_tables',
        category: 'sfnt',
        titleEn: 'SFNT & OpenType Tables',
        titleAr: 'جداول SFNT و OpenType',
        status: 'pass',
        detailEn: `${parsed.glyphs.length} glyphs · ${otSummary || 'Core tables valid'}`,
        detailAr: `${parsed.glyphs.length} محرف · ${otSummary || 'الجداول الأساسية سليمة'}`,
      });
    }

    // 2. OS/2 vs hhea vertical metrics parity
    const hheaAsc = parsed.tables.hhea?.ascender ?? parsed.ascender;
    const hheaDesc = parsed.tables.hhea?.descender ?? parsed.descender;
    const os2TypoAsc = parsed.tables.os2?.sTypoAscender;
    const os2TypoDesc = parsed.tables.os2?.sTypoDescender;
    if (
      typeof os2TypoAsc === 'number' &&
      typeof os2TypoDesc === 'number' &&
      (Math.abs(hheaAsc - os2TypoAsc) > 2 || Math.abs(hheaDesc - os2TypoDesc) > 2)
    ) {
      checks.push({
        id: 'sfnt_vertical_parity',
        category: 'sfnt',
        titleEn: 'OS/2 & hhea Vertical Metrics',
        titleAr: 'تطابق المقاييس الرأسية OS/2 و hhea',
        status: 'warning',
        detailEn: `hhea (${hheaAsc}/${hheaDesc}) differs from OS/2 sTypo (${os2TypoAsc}/${os2TypoDesc}).`,
        detailAr: `قيم hhea (${hheaAsc}/${hheaDesc}) تختلف عن OS/2 sTypo (${os2TypoAsc}/${os2TypoDesc}).`,
      });
      issues.push({
        id: 'binary_vertical_parity',
        severity: 'warning',
        category: 'binary',
        code: 'BINARY_VERTICAL_METRICS_MISMATCH',
        muteKey: 'BINARY_VERTICAL_METRICS_MISMATCH',
        message: tr(
          `Compiled hhea vertical metrics (${hheaAsc}/${hheaDesc}) do not match OS/2 sTypo (${os2TypoAsc}/${os2TypoDesc}).`,
          `مقاييس hhea الرأسية (${hheaAsc}/${hheaDesc}) لا تطابق قيم OS/2 sTypo (${os2TypoAsc}/${os2TypoDesc}).`,
        ),
        remediation: tr(
          'Keep OS/2 and hhea vertical metrics aligned so line height renders consistently across macOS, Windows, and web browsers.',
          'حافظ على تطابق مقاييس OS/2 و hhea لضمان تناسق ارتفاع السطر بين جميع الأنظمة والمتصفحات.',
        ),
      });
    } else {
      checks.push({
        id: 'sfnt_vertical_parity',
        category: 'sfnt',
        titleEn: 'OS/2 & hhea Vertical Metrics',
        titleAr: 'تطابق المقاييس الرأسية OS/2 و hhea',
        status: 'pass',
        detailEn: `Aligned (${hheaAsc} / ${hheaDesc} u · UPM ${parsed.unitsPerEm})`,
        detailAr: `متطابقة (\u2066${hheaAsc} / ${hheaDesc} u · UPM ${parsed.unitsPerEm}\u2069)`,
      });
    }

    // 3. Space U+0020 & PostScript Name check in compiled binary
    const spaceIndex = parsed.charToGlyphIndex(' ');
    const spaceGlyph = spaceIndex > 0 ? parsed.glyphs.get(spaceIndex) : null;
    const psName = parsed.names.postScriptName?.en ?? '';
    if (!spaceGlyph || (spaceGlyph.advanceWidth ?? 0) <= 0) {
      checks.push({
        id: 'sfnt_space_ps',
        category: 'sfnt',
        titleEn: 'Space Glyph & PostScript Name',
        titleAr: 'محرف المسافة واسم PostScript',
        status: 'fail',
        detailEn: 'Space (U+0020) missing or zero-width in binary cmap.',
        detailAr: 'محرف المسافة (\u2066U+0020\u2069) مفقود أو عرضه صفري في جدول cmap.',
      });
      issues.push({
        id: 'binary_space_missing',
        severity: 'error',
        category: 'binary',
        code: 'BINARY_SPACE_MISSING',
        message: tr(
          'Compiled binary is missing a valid positive-width space (U+0020) glyph in cmap.',
          'ملف الخط المبني يفتقد محرف مسافة (U+0020) صالحاً بعرض موجب في جدول cmap.',
        ),
        remediation: tr(
          'Ensure space (U+0020) has a positive advance width before releasing.',
          'تأكد من وجود عرض تقدم موجب لمحرف المسافة (U+0020) قبل الإصدار.',
        ),
      });
    } else {
      checks.push({
        id: 'sfnt_space_ps',
        category: 'sfnt',
        titleEn: 'Space Glyph & PostScript Name',
        titleAr: 'محرف المسافة واسم PostScript',
        status: 'pass',
        detailEn: `space=${spaceGlyph.advanceWidth}u · PS="${psName || project.metadata.familyName}"`,
        detailAr: `عرض المسافة \u2066${spaceGlyph.advanceWidth}u\u2069 · اسم \u2066PostScript: ${psName || project.metadata.familyName}\u2069`,
      });
    }

    // 4. SFNT Checksums & Table Directory Order
    const checksums = verifySfntChecksums(sfntBytes);
    if (!checksums.valid) {
      checks.push({
        id: 'sfnt_checksums',
        category: 'sfnt',
        titleEn: 'SFNT Table Checksums',
        titleAr: 'مجاميع التحقق لجداول SFNT',
        status: 'fail',
        detailEn: checksums.headAdjustmentMatches
          ? 'One or more SFNT table checksums or tag sort orders are invalid.'
          : 'head.checkSumAdjustment does not equal 0xB1B0AFBA.',
        detailAr: checksums.headAdjustmentMatches
          ? 'مجموع تحقق أو ترتيب جدول أو أكثر في SFNT غير سليم.'
          : 'قيمة head.checkSumAdjustment لا تطابق 0xB1B0AFBA.',
      });
      issues.push({
        id: 'binary_sfnt_checksum_invalid',
        severity: 'error',
        category: 'binary',
        code: 'BINARY_SFNT_CHECKSUM_INVALID',
        message: tr(
          'Compiled font binary failed SFNT checksum or directory order verification.',
          'فشل ملف الخط المبني في التحقق من مجاميع التحقق أو ترتيب جداول SFNT.',
        ),
        remediation: tr(
          'Recompile the font to regenerate SFNT table directory checksums.',
          'أعد بناء الخط لإعادة حساب مجاميع التحقق لجداول SFNT.',
        ),
      });
    } else {
      checks.push({
        id: 'sfnt_checksums',
        category: 'sfnt',
        titleEn: 'SFNT Table Checksums',
        titleAr: 'مجاميع التحقق لجداول SFNT',
        status: 'pass',
        detailEn: `${checksums.tableCount} tables verified · head adjustment OK`,
        detailAr: `تم التحقق من ${checksums.tableCount} جدولاً · checksum سليم`,
      });
    }

    // 5. Commercial OS/2 v4 & Name Table Record Integrity
    const container = parseSfntContainer(sfntBytes);
    const os2Raw = container.tables.get('OS/2');
    const nameRaw = container.tables.get('name');
    const commercialWarningsEn: string[] = [];
    const commercialWarningsAr: string[] = [];
    let os2Version = 0;
    let weightClass = 400;

    if (os2Raw && os2Raw.byteLength >= 96) {
      const ov = new DataView(os2Raw.buffer, os2Raw.byteOffset, os2Raw.byteLength);
      os2Version = ov.getUint16(0, false);
      weightClass = ov.getUint16(4, false);
      const ulUnicodeRange1 = ov.getUint32(42, false);
      const fsSelection = ov.getUint16(62, false);
      const usWinAscent = ov.getUint16(74, false);
      if (os2Version < 4) {
        commercialWarningsEn.push(`OS/2 v${os2Version} (< v4)`);
        commercialWarningsAr.push(`إصدار OS/2 قديم (v${os2Version})`);
      }
      if (weightClass < 100 || weightClass > 900) {
        commercialWarningsEn.push(`usWeightClass=${weightClass}`);
        commercialWarningsAr.push(`قيمة الوزن غير قياسية (${weightClass})`);
      }
      if ((fsSelection & 0x0080) === 0) {
        commercialWarningsEn.push('USE_TYPO_METRICS bit unset');
        commercialWarningsAr.push('علم USE_TYPO_METRICS غير مفعّل');
      }
      if (usWinAscent <= 0) {
        commercialWarningsEn.push('usWinAscent is 0');
        commercialWarningsAr.push('قيمة usWinAscent تساوي صفراً');
      }
      const hasDrawnArabic = pickJoiningProbeWord(project) !== null;
      if (hasDrawnArabic && (ulUnicodeRange1 & (1 << 13)) === 0) {
        commercialWarningsEn.push('Arabic OS/2 UnicodeRange bit unset');
        commercialWarningsAr.push('بت نطاق اليونيكود العربي في OS/2 غير مفعّل');
      }
    } else if (os2Raw) {
      commercialWarningsEn.push(`OS/2 table length ${os2Raw.byteLength}B (< 96B v4)`);
      commercialWarningsAr.push(`طول جدول OS/2 أقل من 96 بايت (${os2Raw.byteLength})`);
    }

    let nameSorted = true;
    let nameCount = 0;
    if (nameRaw && nameRaw.byteLength >= 6) {
      const inspectedName = inspectNameTableBinary(nameRaw);
      nameSorted = inspectedName.sortedCorrectly;
      nameCount = inspectedName.count;
      if (!nameSorted) {
        commercialWarningsEn.push('name records unsorted');
        commercialWarningsAr.push('سجلات جدول name غير مرتبة');
      }
      const missingNameIds = [1, 2, 6].filter((id) => !inspectedName.entriesById[id]?.en);
      if (missingNameIds.length > 0) {
        commercialWarningsEn.push(`missing NameIDs ${missingNameIds.join(',')}`);
        commercialWarningsAr.push(`معرفات name مفقودة: ${missingNameIds.join('، ')}`);
      }
    }

    if (commercialWarningsEn.length > 0) {
      checks.push({
        id: 'sfnt_commercial_tables',
        category: 'sfnt',
        titleEn: 'Commercial OS/2 & Name Integrity',
        titleAr: 'سلامة جداول OS/2 و name التجارية',
        status: 'warning',
        detailEn: commercialWarningsEn.join(' · '),
        detailAr: commercialWarningsAr.join(' · '),
      });
    } else {
      checks.push({
        id: 'sfnt_commercial_tables',
        category: 'sfnt',
        titleEn: 'Commercial OS/2 & Name Integrity',
        titleAr: 'سلامة جداول OS/2 و name التجارية',
        status: 'pass',
        detailEn: `OS/2 v${os2Version} (wt ${weightClass}) · ${nameCount} sorted name records`,
        detailAr: `OS/2 v${os2Version} (وزن ${weightClass}) · ${nameCount} سجل name مرتب`,
      });
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Unable to parse SFNT binary';
    checks.push({
      id: 'sfnt_parse_error',
      category: 'sfnt',
      titleEn: 'SFNT Binary Integrity',
      titleAr: 'سلامة ملف الخط الثنائي',
      status: 'fail',
      detailEn: reason,
      detailAr: `تعذّر تحليل ملف الخط الثنائي: ${reason}`,
    });
    issues.push({
      id: 'binary_parse_failed',
      severity: 'error',
      category: 'binary',
      code: 'BINARY_PARSE_FAILED',
      message: tr(
        `Compiled font binary failed SFNT parsing: ${reason}`,
        `فشل تحليل ملف الخط المبني: ${reason}`,
      ),
      remediation: tr(
        'Check glyph outlines and export configuration, then recompile.',
        'راجع مسارات المحارف وإعدادات التصدير ثم أعد البناء.',
      ),
    });
  }

  return { checks, issues };
}
