import * as opentypeNamespace from 'opentype.js';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../componentResolver';
import { inspectFvarTableBinary } from '../sfnt/fvarWriter';
import { inspectGdefTableBinary } from '../sfnt/gdefWriter';
import { parseSfntContainer, verifySfntChecksums } from '../sfnt/sfntContainer';
import { decodeWoff2ToSfnt, isWoff2Magic } from '../sfnt/woff2Codec';
import { unpackWoff1ToSfnt } from '../sfntTableWriters';
import type { FontProject, ValidationIssue } from '../types';
import type {
  LocalHarfBuzzShapeOptions,
  LocalHarfBuzzShapeResult,
} from '../../services/localHarfBuzzShaper';
import type { BinarySmokeCheckItem, BinarySmokeReport } from './types';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

function isWoff1Magic(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x77 &&
    bytes[1] === 0x4f &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46
  );
}

function readSfntTableTags(sfntBytes: Uint8Array): Set<string> {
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

async function unpackToSfntBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (isWoff2Magic(bytes)) return decodeWoff2ToSfnt(bytes);
  if (isWoff1Magic(bytes)) return unpackWoff1ToSfnt(bytes);
  return bytes;
}

export type HarfBuzzShaperFn = (
  fontBytes: Uint8Array | ArrayBuffer,
  text: string,
) => Promise<LocalHarfBuzzShapeResult>;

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
      message: tr(`Compiled font binary failed SFNT parsing: ${reason}`, `فشل تحليل ملف الخط المبني: ${reason}`),
      remediation: tr(
        'Check glyph outlines and export configuration, then recompile.',
        'راجع مسارات المحارف وإعدادات التصدير ثم أعد البناء.',
      ),
    });
  }

  return { checks, issues };
}

/**
 * Picks a real Arabic joining probe word whose nominal letters are actually drawn in the project
 * (preferring canonical words like "بسم" or "سليم" when drawn).
 */
function pickJoiningProbeWord(project: FontProject): string | null {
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
 * Executes the complete post-compile Binary SFNT + HarfBuzz WASM Arabic Shaping Smoke Suite.
 */
export async function runBinaryAndHarfBuzzSmokeAudit(
  fontBytes: Uint8Array,
  project: FontProject,
  shapeWithHarfBuzz: HarfBuzzShaperFn,
  options: { locale?: 'en' | 'ar'; formatLabel?: string } = {},
): Promise<BinarySmokeReport> {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const locale = options.locale ?? 'en';
  const tr = (en: string, ar: string) => (locale === 'ar' ? ar : en);
  const formatLabel = options.formatLabel ?? 'OTF';

  const sfntAudit = await auditCompiledSfntTables(fontBytes, project, locale);
  const checks: BinarySmokeCheckItem[] = [...sfntAudit.checks];
  const issues: ValidationIssue[] = [...sfntAudit.issues];
  let shaperVersion: string | null = null;

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const hasDrawn = (prodName: string) => {
    const g = project.glyphs.find((item) => item.productionName === prodName);
    return g ? glyphHasResolvedArtwork(g, glyphsById) : false;
  };

  // Suite 1: Arabic Positional Joining (init / medi / fina)
  const joiningWord = pickJoiningProbeWord(project);
  if (!project.shapingConfig.enablePositionalForms || !joiningWord) {
    checks.push({
      id: 'hb_joining',
      category: 'joining',
      titleEn: 'HarfBuzz Positional Joining (init/medi/fina)',
      titleAr: 'اتصال الأشكال عبر HarfBuzz (init/medi/fina)',
      status: 'skipped',
      detailEn: 'Draw at least 2 dual-joining Arabic letters to verify GSUB joining.',
      detailAr: 'ارسم حرفين متصلين على الأقل للتحقق الآلي من جداول الاتصال GSUB.',
    });
  } else {
    try {
      const shaped = await shapeWithHarfBuzz(fontBytes, joiningWord);
      shaperVersion = shaped.shaperVersion;
      const names = shaped.glyphs.map((g) => g.glyphName);
      const hasNotdef = shaped.glyphs.some((g) => g.glyphId === 0 || g.glyphName === '.notdef');
      const hasPositional = names.some((n) => /\.(init|medi|fina)$/.test(n));

      if (hasNotdef) {
        checks.push({
          id: 'hb_joining',
          category: 'joining',
          titleEn: 'HarfBuzz Positional Joining (init/medi/fina)',
          titleAr: 'اتصال الأشكال عبر HarfBuzz (init/medi/fina)',
          sampleText: joiningWord,
          status: 'fail',
          detailEn: `Shaping "${joiningWord}" produced .notdef fallback.`,
          detailAr: `تشكيل "${joiningWord}" أنتج محرف .notdef مفقود.`,
          shapedGlyphNames: names,
        });
        issues.push({
          id: 'hb_joining_notdef',
          severity: 'error',
          category: 'binary',
          code: 'HARFBUZZ_NOTDEF_FALLBACK',
          message: tr(
            `HarfBuzz shaping of "${joiningWord}" fell back to .notdef.`,
            `تشكيل كلمة "${joiningWord}" عبر HarfBuzz سقط إلى .notdef.`,
          ),
          remediation: tr(
            'Verify nominal Unicode assignments and export outlines for the tested Arabic letters.',
            'تحقق من ترميز Unicode ومسارات الحروف العربية المختبرة.',
          ),
        });
      } else if (!hasPositional) {
        checks.push({
          id: 'hb_joining',
          category: 'joining',
          titleEn: 'HarfBuzz Positional Joining (init/medi/fina)',
          titleAr: 'اتصال الأشكال عبر HarfBuzz (init/medi/fina)',
          sampleText: joiningWord,
          status: 'warning',
          detailEn: `No init/medi/fina substitutions fired for "${joiningWord}" (draw contextual forms).`,
          detailAr: `لم تتفعّل استبدالات init/medi/fina لكلمة "${joiningWord}" (تأكد من رسم الأشكال المتصلة).`,
          shapedGlyphNames: names,
        });
        issues.push({
          id: 'hb_joining_inactive',
          severity: 'warning',
          category: 'binary',
          code: 'HARFBUZZ_JOINING_INACTIVE',
          muteKey: 'HARFBUZZ_JOINING_INACTIVE',
          message: tr(
            `HarfBuzz did not apply positional joining substitutions on "${joiningWord}".`,
            `لم يطبّق HarfBuzz استبدالات الاتصال السياقي على كلمة "${joiningWord}".`,
          ),
          remediation: tr(
            'Draw initial, medial, and final glyph forms and ensure Positional Forms are enabled in Shaping.',
            'ارسم الأشكال الأولية والوسطية والنهائية وتأكد من تفعيل الأشكال السياقية في التشكيل.',
          ),
        });
      } else {
        checks.push({
          id: 'hb_joining',
          category: 'joining',
          titleEn: 'HarfBuzz Positional Joining (init/medi/fina)',
          titleAr: 'اتصال الأشكال عبر HarfBuzz (init/medi/fina)',
          sampleText: joiningWord,
          status: 'pass',
          detailEn: `Verified contextual joining with zero .notdef.`,
          detailAr: `تم التحقق من الاتصال السياقي دون أي .notdef.`,
          shapedGlyphNames: names,
        });
      }
    } catch (err) {
      checks.push({
        id: 'hb_joining',
        category: 'joining',
        titleEn: 'HarfBuzz Positional Joining',
        titleAr: 'اتصال الأشكال عبر HarfBuzz',
        sampleText: joiningWord,
        status: 'warning',
        detailEn: err instanceof Error ? err.message : 'HarfBuzz unavailable',
        detailAr: 'تعذّر تشغيل محرك HarfBuzz المحلي.',
      });
    }
  }

  // Suite 2: Mandatory Lam-Alef (rlig)
  if (
    project.shapingConfig.enableMandatoryLamAlef &&
    hasDrawn('lam') &&
    hasDrawn('alef') &&
    hasDrawn('lam_alef')
  ) {
    try {
      const shaped = await shapeWithHarfBuzz(fontBytes, 'لا');
      shaperVersion = shaperVersion ?? shaped.shaperVersion;
      const names = shaped.glyphs.map((g) => g.glyphName);
      const ligTriggered = names.some((n) => n.includes('lam_alef'));
      if (ligTriggered) {
        checks.push({
          id: 'hb_lam_alef',
          category: 'ligatures',
          titleEn: 'Mandatory Lam-Alef (rlig)',
          titleAr: 'ربطة لام-ألف الإلزامية (rlig)',
          sampleText: 'لا',
          status: 'pass',
          detailEn: 'rlig substituted "لا" into lam_alef ligature cleanly.',
          detailAr: 'تم تفعيل ربطة lam_alef تلقائياً لتركيب "لا".',
          shapedGlyphNames: names,
        });
      } else {
        checks.push({
          id: 'hb_lam_alef',
          category: 'ligatures',
          titleEn: 'Mandatory Lam-Alef (rlig)',
          titleAr: 'ربطة لام-ألف الإلزامية (rlig)',
          sampleText: 'لا',
          status: 'warning',
          detailEn: 'HarfBuzz did not trigger lam_alef substitution for "لا".',
          detailAr: 'لم تتفعّل ربطة lam_alef عند تشكيل "لا" في HarfBuzz.',
          shapedGlyphNames: names,
        });
        issues.push({
          id: 'hb_lam_alef_inactive',
          severity: 'warning',
          category: 'binary',
          code: 'HARFBUZZ_LAM_ALEF_INACTIVE',
          muteKey: 'HARFBUZZ_LAM_ALEF_INACTIVE',
          message: tr(
            'Mandatory Lam-Alef (rlig) ligature did not fire when shaping "لا" in HarfBuzz.',
            'لم تتفعّل ربطة لام-ألف (rlig) عند تشكيل "لا" عبر HarfBuzz.',
          ),
          remediation: tr(
            'Verify lam.init, alef.fina, and lam_alef outlines and ensure Mandatory Lam-Alef is enabled.',
            'تحقق من مسارات lam.init و alef.fina و lam_alef وتأكد من تفعيل ربطة لام-ألف الإلزامية.',
          ),
        });
      }
    } catch {
      // Non-fatal
    }
  } else {
    checks.push({
      id: 'hb_lam_alef',
      category: 'ligatures',
      titleEn: 'Mandatory Lam-Alef (rlig)',
      titleAr: 'ربطة لام-ألف الإلزامية (rlig)',
      sampleText: 'لا',
      status: 'skipped',
      detailEn: 'Draw lam, alef, and lam_alef to test mandatory rlig substitution.',
      detailAr: 'ارسم اللام والألف وربطة lam_alef لاختبار استبدال rlig.',
    });
  }

  // Suite 3: Diacritic Mark Positioning (mark / mkmk)
  const drawnMark = project.glyphs.find(
    (g) =>
      g.category === 'diacritics' &&
      g.baseChar &&
      g.unicode !== null &&
      glyphHasResolvedArtwork(g, glyphsById),
  );
  const drawnBase = project.glyphs.find(
    (g) =>
      g.category === 'arabic_letters' &&
      g.form === 'isolated' &&
      g.baseChar &&
      glyphHasResolvedArtwork(g, glyphsById),
  );
  if (project.shapingConfig.enableMarkToBase && drawnBase && drawnMark) {
    const sample = `${drawnBase.baseChar}${drawnMark.baseChar}`;
    try {
      const shaped = await shapeWithHarfBuzz(fontBytes, sample);
      shaperVersion = shaperVersion ?? shaped.shaperVersion;
      const names = shaped.glyphs.map((g) => g.glyphName);
      const hasNotdef = shaped.glyphs.some((g) => g.glyphId === 0 || g.glyphName === '.notdef');
      const markRun = shaped.glyphs.find((g) => g.glyphName === drawnMark.productionName);
      const hasGposOffset =
        markRun !== undefined && (markRun.xOffset !== 0 || markRun.yOffset !== 0);
      const zeroAdvance = markRun !== undefined && markRun.xAdvance === 0;

      if (hasNotdef) {
        checks.push({
          id: 'hb_marks',
          category: 'marks',
          titleEn: 'Mark Attachment (GPOS mark)',
          titleAr: 'تموضع التشكيل (GPOS mark)',
          sampleText: sample,
          status: 'fail',
          detailEn: `Shaping "${sample}" produced .notdef.`,
          detailAr: `تشكيل "${sample}" أنتج .notdef.`,
          shapedGlyphNames: names,
        });
      } else if (zeroAdvance && hasGposOffset) {
        checks.push({
          id: 'hb_marks',
          category: 'marks',
          titleEn: 'Mark Attachment (GPOS mark)',
          titleAr: 'تموضع التشكيل (GPOS mark)',
          sampleText: sample,
          status: 'pass',
          detailEn: `Mark "${drawnMark.productionName}" attached with offset (${markRun.xOffset}, ${markRun.yOffset}) and 0 advance.`,
          detailAr: `تم ربط الحركة "${drawnMark.productionName}" بإزاحة (${markRun.xOffset}، ${markRun.yOffset}) وعرض 0.`,
          shapedGlyphNames: names,
        });
      } else {
        checks.push({
          id: 'hb_marks',
          category: 'marks',
          titleEn: 'Mark Attachment (GPOS mark)',
          titleAr: 'تموضع التشكيل (GPOS mark)',
          sampleText: sample,
          status: 'warning',
          detailEn: zeroAdvance
            ? `Mark "${drawnMark.productionName}" shaped with (0,0) GPOS offset — check base/mark anchors.`
            : `Mark "${drawnMark.productionName}" has non-zero shaped advance (${markRun?.xAdvance ?? '?'} u).`,
          detailAr: zeroAdvance
            ? `الحركة "${drawnMark.productionName}" بلا إزاحة GPOS (0,0) — تحقق من مراسي الحرف والحركة.`
            : `الحركة "${drawnMark.productionName}" تمتلك عرضاً غير صفري (${markRun?.xAdvance ?? '?'} u).`,
          shapedGlyphNames: names,
        });
      }
    } catch {
      // Non-fatal
    }
  } else {
    checks.push({
      id: 'hb_marks',
      category: 'marks',
      titleEn: 'Mark Attachment (GPOS mark)',
      titleAr: 'تموضع التشكيل (GPOS mark)',
      status: 'skipped',
      detailEn: 'Draw at least one base Arabic letter and one diacritic mark to test GPOS marks.',
      detailAr: 'ارسم حرفاً عربياً وحركة تشكيل على الأقل لاختبار ربط التشكيل GPOS.',
    });
  }

  // Suite 4: Kashida elongation
  if (hasDrawn('tatweel') && joiningWord && joiningWord.length >= 2) {
    const chars = Array.from(joiningWord);
    const kashidaSample = `${chars[0]}\u0640${chars[1]}`;
    try {
      const shaped = await shapeWithHarfBuzz(fontBytes, kashidaSample);
      shaperVersion = shaperVersion ?? shaped.shaperVersion;
      const names = shaped.glyphs.map((g) => g.glyphName);
      const hasNotdef = shaped.glyphs.some((g) => g.glyphId === 0 || g.glyphName === '.notdef');
      checks.push({
        id: 'hb_kashida',
        category: 'kashida',
        titleEn: 'Kashida Elongation (tatweel)',
        titleAr: 'تطويل الكشيدة (tatweel)',
        sampleText: kashidaSample,
        status: hasNotdef ? 'fail' : 'pass',
        detailEn: hasNotdef
          ? 'Kashida sample produced .notdef fallback.'
          : 'Kashida elongation shaped cleanly.',
        detailAr: hasNotdef
          ? 'عينة التطويل أنتجت محرف .notdef.'
          : 'تم تشكيل وصلة التطويل (الكشيدة) بنجاح.',
        shapedGlyphNames: names,
      });
    } catch {
      // Non-fatal
    }
  } else {
    checks.push({
      id: 'hb_kashida',
      category: 'kashida',
      titleEn: 'Kashida Elongation (tatweel)',
      titleAr: 'تطويل الكشيدة (tatweel)',
      status: 'skipped',
      detailEn: 'Draw tatweel (U+0640) and joining letters to test Kashida elongation.',
      detailAr: 'ارسم الكشيدة (U+0640) وحروفاً متصلة لاختبار التطويل.',
    });
  }

  const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    checkedAt: new Date().toISOString(),
    elapsedMs: Math.max(1, Math.round(end - start)),
    shaperVersion,
    formatLabel,
    checks,
    issues,
    passCount: checks.filter((c) => c.status === 'pass').length,
    warningCount: checks.filter((c) => c.status === 'warning').length,
    failCount: checks.filter((c) => c.status === 'fail').length,
    skippedCount: checks.filter((c) => c.status === 'skipped').length,
  };
}

export type VariableHarfBuzzShaperFn = (
  fontBytes: Uint8Array | ArrayBuffer,
  text: string,
  options?: LocalHarfBuzzShapeOptions,
) => Promise<LocalHarfBuzzShapeResult>;

/**
 * Post-build Variable Font Smoke Gate (Phase V5.4):
 * Verifies required OpenType 1.9 Variable tables (`fvar`, `STAT`, `gvar`, `HVAR`),
 * SFNT table checksums, `GDEF v1.3 ItemVariationStore`, and real HarfBuzz WASM
 * shaping across `min`, `default`, and `max` axis coordinates.
 */
export async function runVariableFontSmokeAudit(
  fontBytes: Uint8Array,
  project: FontProject,
  shapeWithHarfBuzz: VariableHarfBuzzShaperFn,
  options: { locale?: 'en' | 'ar'; formatLabel?: string } = {},
): Promise<BinarySmokeReport> {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const locale = options.locale ?? 'en';
  const tr = (en: string, ar: string) => (locale === 'ar' ? ar : en);
  const formatLabel = options.formatLabel ?? 'VF-TTF';

  const checks: BinarySmokeCheckItem[] = [];
  const issues: ValidationIssue[] = [];
  let shaperVersion: string | null = null;

  let sfntBytes: Uint8Array | null = null;
  let fvarAxes: Array<{ tag: string; minValue: number; defaultValue: number; maxValue: number }> = [];

  try {
    sfntBytes = await unpackToSfntBytes(fontBytes);
    const parsed = parseSfntContainer(sfntBytes);
    const checksums = verifySfntChecksums(sfntBytes);

    // 1. Required Variable SFNT tables + Checksums
    const requiredVfTables = ['fvar', 'STAT', 'gvar', 'HVAR'] as const;
    const missingVf = requiredVfTables.filter((t) => !parsed.tables.has(t));
    if (missingVf.length > 0 || !checksums.valid) {
      const detailPartsEn: string[] = [];
      const detailPartsAr: string[] = [];
      if (missingVf.length > 0) {
        detailPartsEn.push(`Missing tables: ${missingVf.join(', ')}`);
        detailPartsAr.push(`جداول مفقودة: ${missingVf.join('، ')}`);
      }
      if (!checksums.valid) {
        detailPartsEn.push('SFNT checksum mismatch');
        detailPartsAr.push('عدم تطابق مجموع التحقق SFNT');
      }
      checks.push({
        id: 'vf_tables',
        category: 'sfnt',
        titleEn: 'Variable Font Tables (fvar / STAT / gvar / HVAR)',
        titleAr: 'جداول الخط المتغير (fvar / STAT / gvar / HVAR)',
        status: 'fail',
        detailEn: detailPartsEn.join(' · '),
        detailAr: detailPartsAr.join(' · '),
      });
      issues.push({
        id: 'vf_tables_invalid',
        severity: 'error',
        category: 'binary',
        code: 'VF_TABLES_MISSING',
        message: tr(
          `Variable Font binary failed table integrity check: ${detailPartsEn.join(', ')}.`,
          `فشل فحص سلامة جداول الخط المتغير: ${detailPartsAr.join('، ')}.`,
        ),
        remediation: tr(
          'Re-sync Variable Font masters and recompile the Variable Font.',
          'أعد مزامنة ماسترز الخط المتغير وأعد البناء.',
        ),
      });
    } else {
      const presentExtras = ['avar', 'MVAR', 'GPOS', 'GSUB'].filter((t) => parsed.tables.has(t));
      checks.push({
        id: 'vf_tables',
        category: 'sfnt',
        titleEn: 'Variable Font Tables (fvar / STAT / gvar / HVAR)',
        titleAr: 'جداول الخط المتغير (fvar / STAT / gvar / HVAR)',
        status: 'pass',
        detailEn: `All required VF tables & checksums valid${presentExtras.length ? ` · +${presentExtras.join(', ')}` : ''}`,
        detailAr: `جميع جداول الخط المتغير ومجاميع التحقق سليمة${presentExtras.length ? ` · +${presentExtras.join('، ')}` : ''}`,
      });
    }

    // 2. fvar Axis & Named Instances inspection
    const fvarBytes = parsed.tables.get('fvar');
    if (fvarBytes) {
      const fvar = inspectFvarTableBinary(fvarBytes);
      const axesValid =
        fvar.axisCount > 0 &&
        fvar.axes.every(
          (a) => a.minValue < a.maxValue && a.defaultValue >= a.minValue && a.defaultValue <= a.maxValue,
        );
      if (fvar.axes.length > 0 && axesValid) {
        fvarAxes = fvar.axes.map((a) => ({
          tag: a.tag,
          minValue: a.minValue,
          defaultValue: a.defaultValue,
          maxValue: a.maxValue,
        }));
        const rangeSummary = fvar.axes
          .map((a) => `${a.tag} ${a.minValue}–${a.maxValue} (def ${a.defaultValue})`)
          .join(' · ');
        checks.push({
          id: 'vf_fvar_axes',
          category: 'sfnt',
          titleEn: 'DesignSpace Axes & Named Instances (fvar)',
          titleAr: 'محاور التصميم والأوزان المسماة (fvar)',
          status: 'pass',
          detailEn: `${rangeSummary} · ${fvar.instanceCount} instances`,
          detailAr: `${rangeSummary} · ${fvar.instanceCount} نمط مسمى`,
        });
      } else {
        checks.push({
          id: 'vf_fvar_axes',
          category: 'sfnt',
          titleEn: 'DesignSpace Axes & Named Instances (fvar)',
          titleAr: 'محاور التصميم والأوزان المسماة (fvar)',
          status: 'fail',
          detailEn: 'fvar axis range is empty or out of bounds.',
          detailAr: 'نطاق محاور fvar فارغ أو غير صالح.',
        });
      }
    }

    // 3. Variable Arabic GPOS / GDEF v1.3 ItemVariationStore
    const gdefBytes = parsed.tables.get('GDEF');
    if (gdefBytes) {
      const gdef = inspectGdefTableBinary(gdefBytes);
      const itemCount = gdef.itemVariationStore?.subtables[0]?.itemCount ?? 0;
      if (gdef.minorVersion >= 3 && itemCount > 0) {
        checks.push({
          id: 'vf_gdef_varstore',
          category: 'marks',
          titleEn: 'Variable Arabic GPOS (GDEF v1.3 VarStore)',
          titleAr: 'تكيّف التشكيل والتقارب العربي (GDEF v1.3)',
          status: 'pass',
          detailEn: `GDEF v${gdef.majorVersion}.${gdef.minorVersion} · ${itemCount} variation delta sets`,
          detailAr: `GDEF v${gdef.majorVersion}.${gdef.minorVersion} · ${itemCount} مجموعة فروقات حية`,
        });
      } else {
        checks.push({
          id: 'vf_gdef_varstore',
          category: 'marks',
          titleEn: 'Variable Arabic GPOS (GDEF v1.3 VarStore)',
          titleAr: 'تكيّف التشكيل والتقارب العربي (GDEF v1.3)',
          status: 'warning',
          detailEn: `GDEF v${gdef.majorVersion}.${gdef.minorVersion} without active GPOS variation deltas.`,
          detailAr: `جدول GDEF v${gdef.majorVersion}.${gdef.minorVersion} لا يحتوي فروقات GPOS متغيرة نشطة.`,
        });
      }
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Unable to parse Variable Font binary';
    checks.push({
      id: 'vf_parse_error',
      category: 'sfnt',
      titleEn: 'Variable Font Binary Integrity',
      titleAr: 'سلامة ملف الخط المتغير',
      status: 'fail',
      detailEn: reason,
      detailAr: `تعذّر تحليل ملف الخط المتغير: ${reason}`,
    });
    issues.push({
      id: 'vf_parse_failed',
      severity: 'error',
      category: 'binary',
      code: 'VF_PARSE_FAILED',
      message: tr(`Variable Font binary failed inspection: ${reason}`, `فشل فحص ملف الخط المتغير: ${reason}`),
      remediation: tr('Recompile the Variable Font binary.', 'أعد بناء ملف الخط المتغير.'),
    });
  }

  // 4. HarfBuzz WASM shaping across ALL declared axes (primary min/def/max + secondary extremes & 2D corners)
  const primaryAxis = fvarAxes[0] ?? null;
  const secondaryAxes = fvarAxes.slice(1);
  const axisTagLabel = fvarAxes.map((a) => a.tag).join(' + ') || 'wght';
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const hasAnyDrawnGlyph = project.glyphs.some((g) => glyphHasResolvedArtwork(g, glyphsById));
  const probeWord = pickJoiningProbeWord(project) ?? 'ب';

  if (sfntBytes && primaryAxis && !hasAnyDrawnGlyph) {
    checks.push({
      id: 'vf_hb_variations',
      category: 'joining',
      titleEn: `HarfBuzz Variation Proof (${axisTagLabel})`,
      titleAr: `فحص تشكيل HarfBuzz المتغير (${axisTagLabel})`,
      status: 'skipped',
      detailEn: `Draw at least one Arabic glyph to verify live ${axisTagLabel} shaping in HarfBuzz.`,
      detailAr: `ارسم حرفاً عربياً واحداً على الأقل للتحقق من تشكيل المحور ${axisTagLabel} عبر HarfBuzz.`,
    });
  } else if (sfntBytes && primaryAxis) {
    try {
      const defaultLoc: Record<string, number> = {};
      for (const axis of fvarAxes) {
        defaultLoc[axis.tag] = axis.defaultValue;
      }

      const probePoints: Array<{ label: string; variations: Record<string, number> }> = [
        { label: `${primaryAxis.tag}=${primaryAxis.minValue}`, variations: { ...defaultLoc, [primaryAxis.tag]: primaryAxis.minValue } },
        { label: `${primaryAxis.tag}=${primaryAxis.defaultValue}`, variations: { ...defaultLoc, [primaryAxis.tag]: primaryAxis.defaultValue } },
        { label: `${primaryAxis.tag}=${primaryAxis.maxValue}`, variations: { ...defaultLoc, [primaryAxis.tag]: primaryAxis.maxValue } },
      ];

      for (const extraAxis of secondaryAxes) {
        probePoints.push(
          {
            label: `${extraAxis.tag}=${extraAxis.minValue}`,
            variations: { ...defaultLoc, [extraAxis.tag]: extraAxis.minValue },
          },
          {
            label: `${extraAxis.tag}=${extraAxis.maxValue}`,
            variations: { ...defaultLoc, [extraAxis.tag]: extraAxis.maxValue },
          },
          {
            label: `${primaryAxis.tag}=${primaryAxis.maxValue},${extraAxis.tag}=${extraAxis.maxValue}`,
            variations: {
              ...defaultLoc,
              [primaryAxis.tag]: primaryAxis.maxValue,
              [extraAxis.tag]: extraAxis.maxValue,
            },
          },
        );
      }

      const results: Array<{ label: string; res: LocalHarfBuzzShapeResult }> = [];
      for (const probe of probePoints) {
        const res = await shapeWithHarfBuzz(sfntBytes, probeWord, {
          variations: probe.variations,
        });
        shaperVersion = shaperVersion ?? res.shaperVersion;
        results.push({ label: probe.label, res });
      }

      const anyNotdef = results.some((r) =>
        r.res.glyphs.some((g) => g.glyphId === 0 || g.glyphName === '.notdef'),
      );
      const anyCollapsed = results.some((r) => r.res.totalAdvanceWidth <= 0);
      const minAdv = results[0].res.totalAdvanceWidth;
      const defAdv = results[1].res.totalAdvanceWidth;
      const maxAdv = results[2].res.totalAdvanceWidth;
      const allAdvances = results.map((r) => r.res.totalAdvanceWidth);
      const varied = new Set(allAdvances).size > 1;
      const extraProbeCount = results.length - 3;

      if (anyNotdef || anyCollapsed) {
        checks.push({
          id: 'vf_hb_variations',
          category: 'joining',
          titleEn: `HarfBuzz Variation Proof (${axisTagLabel})`,
          titleAr: `فحص تشكيل HarfBuzz المتغير (${axisTagLabel})`,
          sampleText: probeWord,
          status: 'fail',
          detailEn: anyNotdef
            ? `Shaping "${probeWord}" produced .notdef at one or more ${axisTagLabel} coordinates.`
            : `Shaped advance collapsed to 0u across ${axisTagLabel} range.`,
          detailAr: anyNotdef
            ? `تشكيل "${probeWord}" أنتج .notdef عند أحد إحداثيات ${axisTagLabel}.`
            : `انهار عرض التقدم إلى 0u عبر نطاق المحور ${axisTagLabel}.`,
          shapedGlyphNames: results[1].res.glyphs.map((g) => g.glyphName),
        });
        issues.push({
          id: 'vf_hb_failed',
          severity: 'error',
          category: 'binary',
          code: 'VF_HARFBUZZ_FAILED',
          message: tr(
            `HarfBuzz Variable Font shaping failed on "${probeWord}" across ${axisTagLabel} extremes.`,
            `فشل تشكيل الخط المتغير عبر HarfBuzz لكلمة "${probeWord}" عند أطراف المحور ${axisTagLabel}.`,
          ),
          remediation: tr(
            'Check master topology compatibility and re-sync masters before exporting.',
            'تحقق من التوافق الطوبولوجي للماسترز وأعد المزامنة قبل التصدير.',
          ),
        });
      } else {
        const extraSummaryEn =
          extraProbeCount > 0 ? ` · +${extraProbeCount} ${secondaryAxes.map((a) => a.tag).join('/')} corner proofs` : '';
        const extraSummaryAr =
          extraProbeCount > 0 ? ` · +${extraProbeCount} فحوصات ${secondaryAxes.map((a) => a.tag).join('/')}` : '';
        checks.push({
          id: 'vf_hb_variations',
          category: 'joining',
          titleEn: `HarfBuzz Variation Proof (${axisTagLabel})`,
          titleAr: `فحص تشكيل HarfBuzz المتغير (${axisTagLabel})`,
          sampleText: probeWord,
          status: varied ? 'pass' : 'warning',
          detailEn: varied
            ? `"${probeWord}" advance: ${minAdv}u (${primaryAxis.minValue}) → ${defAdv}u (${primaryAxis.defaultValue}) → ${maxAdv}u (${primaryAxis.maxValue})${extraSummaryEn} · 0 .notdef`
            : `"${probeWord}" shaped cleanly (0 .notdef) with static advance ${defAdv}u across ${axisTagLabel}.`,
          detailAr: varied
            ? `عرض "${probeWord}": ${minAdv}u (${primaryAxis.minValue}) ← ${defAdv}u (${primaryAxis.defaultValue}) ← ${maxAdv}u (${primaryAxis.maxValue})${extraSummaryAr} · دون أي .notdef`
            : `تم تشكيل "${probeWord}" بنجاح دون .notdef بعرض ثابت ${defAdv}u عبر ${axisTagLabel}.`,
          shapedGlyphNames: results[1].res.glyphs.map((g) => g.glyphName),
        });
      }
    } catch (err) {
      checks.push({
        id: 'vf_hb_variations',
        category: 'joining',
        titleEn: `HarfBuzz Variation Proof (${axisTagLabel})`,
        titleAr: `فحص تشكيل HarfBuzz المتغير (${axisTagLabel})`,
        sampleText: probeWord,
        status: 'warning',
        detailEn: err instanceof Error ? err.message : 'HarfBuzz WASM unavailable',
        detailAr: 'تعذّر تشغيل محرك HarfBuzz المحلي.',
      });
    }
  }

  const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    checkedAt: new Date().toISOString(),
    elapsedMs: Math.max(1, Math.round(end - start)),
    shaperVersion,
    formatLabel,
    checks,
    issues,
    passCount: checks.filter((c) => c.status === 'pass').length,
    warningCount: checks.filter((c) => c.status === 'warning').length,
    failCount: checks.filter((c) => c.status === 'fail').length,
    skippedCount: checks.filter((c) => c.status === 'skipped').length,
  };
}
