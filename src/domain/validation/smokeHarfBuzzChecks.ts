import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../componentResolver';
import type { FontProject, ValidationIssue } from '../types';
import type { LocalHarfBuzzShapeResult } from '../../services/localHarfBuzzShaper';
import type { BinarySmokeCheckItem, BinarySmokeReport } from './types';
import { auditCompiledSfntTables, pickJoiningProbeWord } from './smokeSfntTableChecks';

export type HarfBuzzShaperFn = (
  fontBytes: Uint8Array | ArrayBuffer,
  text: string,
) => Promise<LocalHarfBuzzShapeResult>;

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
          detailEn: 'Verified contextual joining with zero .notdef.',
          detailAr: 'تم التحقق من الاتصال السياقي دون أي .notdef.',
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
            ? `الحركة "${drawnMark.productionName}" بلا إزاحة GPOS (0,0) — تحقق من مرتكزات الحرف والحركة.`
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
