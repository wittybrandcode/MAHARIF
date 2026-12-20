import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../componentResolver';
import { inspectFvarTableBinary } from '../sfnt/fvarWriter';
import { inspectGdefTableBinary } from '../sfnt/gdefWriter';
import { parseSfntContainer, verifySfntChecksums } from '../sfnt/sfntContainer';
import type { FontProject, ValidationIssue } from '../types';
import type {
  LocalHarfBuzzShapeOptions,
  LocalHarfBuzzShapeResult,
} from '../../services/localHarfBuzzShaper';
import type { BinarySmokeCheckItem, BinarySmokeReport } from './types';
import { pickJoiningProbeWord, unpackToSfntBytes } from './smokeSfntTableChecks';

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
