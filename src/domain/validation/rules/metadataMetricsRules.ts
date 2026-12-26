import { isValidOptionalHttpUrl } from '../../commercialMetadata';
import { computeCompositeBounds, glyphHasResolvedArtwork } from '../../componentResolver';
import { hasMetricLinkCycle } from '../../metricsLinking';
import { FontMetadataSchema, FontMetricsSchema } from '../../schemas';
import { inferWeightClassFromStyleName } from '../../sfnt/os2AndHeadPatcher';
import type { ValidationIssue } from '../../types';
import type { ValidationRuleContext } from '../types';

const POSTSCRIPT_FORBIDDEN_REGEX = /[\s[\](){}<>/%]/;
const ASCII_PRINTABLE_REGEX = /^[\x21-\x7E]+$/;

/**
 * Validates font metadata, OpenType PostScript naming rules, global vertical metrics,
 * horizontal glyph metrics, space integrity, vertical clipping, metric links, and kerning hygiene.
 */
export function runMetadataAndMetricsRules(ctx: ValidationRuleContext): ValidationIssue[] {
  const { project, tr, glyphsById, glyphsByName } = ctx;
  const issues: ValidationIssue[] = [];

  // 1. Metadata schema
  const metaResult = FontMetadataSchema.safeParse(project.metadata);
  if (!metaResult.success) {
    for (const err of metaResult.error.issues) {
      issues.push({
        id: `meta_${err.path.join('_')}`,
        severity: 'error',
        category: 'metadata',
        code: 'META_INVALID',
        message: err.message,
        remediation: tr(
          'Open Project Settings and complete all required font family metadata.',
          'افتح إعدادات المشروع وأكمل جميع بيانات عائلة الخط المطلوبة.',
        ),
      });
    }
  }

  if (!project.metadata.designer.trim()) {
    issues.push({
      id: 'meta_designer_missing',
      severity: 'warning',
      category: 'metadata',
      code: 'META_DESIGNER_EMPTY',
      muteKey: 'META_DESIGNER_EMPTY',
      message: tr(
        'Designer name is empty in font metadata.',
        'اسم المصمم فارغ في بيانات الخط.',
      ),
      remediation: tr(
        'Add a designer or foundry credit in Project Settings for OpenType name table records.',
        'أضف اسم المصمم أو الاستوديو في إعدادات المشروع لسجلات جدول الأسماء في OpenType.',
      ),
    });
  }

  // PostScript name safety check (ASCII printable, <= 63 chars, no forbidden delimiters)
  const rawPsBase = `${project.metadata.familyName.replace(/\s+/g, '')}-${project.metadata.styleName.replace(/\s+/g, '')}`;
  if (
    rawPsBase.length > 63 ||
    POSTSCRIPT_FORBIDDEN_REGEX.test(rawPsBase) ||
    !ASCII_PRINTABLE_REGEX.test(rawPsBase)
  ) {
    issues.push({
      id: 'meta_postscript_invalid',
      severity: 'warning',
      category: 'metadata',
      code: 'META_POSTSCRIPT_NAME',
      muteKey: 'META_POSTSCRIPT_NAME',
      message: tr(
        `Family/Style names produce a non-ASCII or oversized PostScript name ("${rawPsBase.slice(0, 40)}").`,
        `اسم العائلة والنمط ينتجان اسم PostScript غير متوافق مع ASCII أو يتجاوز 63 حرفاً ("${rawPsBase.slice(0, 40)}").`,
      ),
      remediation: tr(
        'Use concise Latin ASCII family and style names in Project Settings so CFF/name tables remain spec-compliant.',
        'استخدم اسماً لاتينياً مختصراً بأحرف ASCII للعائلة والنمط في إعدادات المشروع لضمان توافق جداول CFF و name.',
      ),
    });
  }

  // Commercial foundry metadata checks (elevated in Strict Foundry profile)
  if (!project.metadata.copyright.trim()) {
    issues.push({
      id: 'meta_copyright_empty',
      severity: 'info',
      category: 'metadata',
      code: 'META_COPYRIGHT_EMPTY',
      muteKey: 'META_COPYRIGHT_EMPTY',
      message: tr(
        'Copyright notice (NameID 0) is empty in font metadata.',
        'بيان حقوق الملكية (NameID 0) فارغ في بيانات الخط.',
      ),
      remediation: tr(
        'Open Project Settings → Legal & Licensing and generate or enter a copyright notice before commercial release.',
        'افتح إعدادات المشروع ← الحقوق والترخيص وأضف بيان حقوق الملكية قبل الإصدار التجاري.',
      ),
    });
  }

  const vendorIdTrimmed = (project.metadata.vendorId ?? '').trim();
  if (!vendorIdTrimmed) {
    issues.push({
      id: 'meta_vendor_id_missing',
      severity: 'info',
      category: 'metadata',
      code: 'META_VENDOR_ID_MISSING',
      muteKey: 'META_VENDOR_ID_MISSING',
      message: tr(
        'OpenType Vendor ID (OS/2.achVendID) is unset and will fall back to "MHRF".',
        'معرّف المسبك (OS/2.achVendID) غير محدد وسيتم استخدام القيمة الافتراضية "MHRF".',
      ),
      remediation: tr(
        'Set a 4-character ASCII Vendor ID in Project Settings to identify your foundry in OS/2.',
        'عيّن معرّف مسبك من 4 أحرف لاتينية في إعدادات المشروع لتعريف مسبكك داخل جدول OS/2.',
      ),
    });
  }

  const urlChecks: Array<{ key: string; value: string | undefined; labelEn: string; labelAr: string }> = [
    { key: 'licenseUrl', value: project.metadata.licenseUrl, labelEn: 'License URL', labelAr: 'رابط الترخيص' },
    { key: 'manufacturerUrl', value: project.metadata.manufacturerUrl, labelEn: 'Foundry URL', labelAr: 'رابط المسبك' },
    { key: 'designerUrl', value: project.metadata.designerUrl, labelEn: 'Designer URL', labelAr: 'رابط المصمم' },
  ];
  for (const check of urlChecks) {
    if (check.value && !isValidOptionalHttpUrl(check.value)) {
      issues.push({
        id: `meta_url_invalid_${check.key}`,
        severity: 'warning',
        category: 'metadata',
        code: 'META_LICENSE_URL_INVALID',
        muteKey: `META_LICENSE_URL_INVALID:${check.key}`,
        message: tr(
          `${check.labelEn} ("${check.value.slice(0, 48)}") is not a valid http(s) URL.`,
          `${check.labelAr} ("${check.value.slice(0, 48)}") ليس رابط http(s) صالحاً.`,
        ),
        remediation: tr(
          'Use a full https:// URL or leave the field empty in Project Settings.',
          'أدخل رابطاً كاملاً يبدأ بـ https:// أو اترك الحقل فارغاً في إعدادات المشروع.',
        ),
      });
    }
  }

  if (
    typeof project.metadata.weightClassOverride === 'number' &&
    Number.isFinite(project.metadata.weightClassOverride)
  ) {
    const inferredWeight = inferWeightClassFromStyleName(project.metadata.styleName);
    if (Math.abs(project.metadata.weightClassOverride - inferredWeight) >= 200) {
      issues.push({
        id: 'meta_weight_style_mismatch',
        severity: 'warning',
        category: 'metadata',
        code: 'META_WEIGHT_STYLE_MISMATCH',
        muteKey: 'META_WEIGHT_STYLE_MISMATCH',
        message: tr(
          `Explicit OS/2 weightClass (${project.metadata.weightClassOverride}) conflicts with style name "${project.metadata.styleName}" (inferred ${inferredWeight}).`,
          `قيمة الوزن الصريحة (${project.metadata.weightClassOverride}) تتعارض مع اسم النمط "${project.metadata.styleName}" (المُستنتج ${inferredWeight}).`,
        ),
        remediation: tr(
          'Align styleName and OS/2 Weight Class in Project Settings so OS font pickers group weights accurately.',
          'طابق بين اسم النمط وفئة الوزن في إعدادات المشروع لتصنيف الأوزان بدقة في أنظمة التشغيل.',
        ),
      });
    }
  }

  // 2. Global font metrics schema
  const metricsResult = FontMetricsSchema.safeParse(project.metrics);
  if (!metricsResult.success) {
    for (const err of metricsResult.error.issues) {
      issues.push({
        id: `metrics_${err.path.join('_')}`,
        severity: 'error',
        category: 'metrics',
        code: 'METRICS_INVALID',
        message: err.message,
        remediation: tr(
          'Review global vertical metrics in Project Settings.',
          'راجع المقاييس الرأسية العامة في إعدادات المشروع.',
        ),
      });
    }
  }

  const verticalSpan = project.metrics.ascender - project.metrics.descender;
  if (verticalSpan < project.metrics.unitsPerEm * 0.8) {
    issues.push({
      id: 'metrics_span_narrow',
      severity: 'warning',
      category: 'metrics',
      code: 'METRICS_VERTICAL_SPAN',
      muteKey: 'METRICS_VERTICAL_SPAN',
      message: tr(
        `Total ascender-to-descender span (${verticalSpan} u) is unusually narrow for UPM ${project.metrics.unitsPerEm}.`,
        `النطاق الكلي بين الصاعد والهابط (${verticalSpan} u) ضيق بشكل غير معتاد لقيمة UPM ${project.metrics.unitsPerEm}.`,
      ),
      remediation: tr(
        'Verify ascender and descender values so Arabic tall stems and sub-baseline bowls do not clip.',
        'تحقق من قيم الصاعد والهابط حتى لا تنقص أطراف الألف واللام أو انحناءات الحروف تحت السطر.',
      ),
    });
  }

  // 3. Space glyph integrity (if defined in inventory)
  const spaceGlyph = project.glyphs.find(
    (g) => g.productionName === 'space' || g.unicode === 'U+0020',
  );
  if (spaceGlyph && spaceGlyph.metrics.advanceWidth <= 0) {
    issues.push({
      id: `space_zero_aw_${spaceGlyph.id}`,
      severity: 'error',
      category: 'metrics',
      code: 'SPACE_GLYPH_ZERO_ADVANCE',
      glyphId: spaceGlyph.id,
      productionName: spaceGlyph.productionName,
      fixAction: 'clamp_negative_advance',
      fixLabel: tr('Set Space Width', 'ضبط عرض المسافة'),
      message: tr(
        `Space glyph (U+0020) has zero or negative advance width (${spaceGlyph.metrics.advanceWidth} u).`,
        `محرف المسافة (U+0020) يمتلك عرضاً صفرياً أو سالباً (${spaceGlyph.metrics.advanceWidth} u).`,
      ),
      remediation: tr(
        'Set a positive advance width for space (typically 22%–32% of UPM) so words separate cleanly.',
        'عيّن عرضاً موجباً للمسافة (عادة 22%–32% من UPM) حتى تنفصل الكلمات بشكل سليم.',
      ),
    });
  }

  // 4. Per-glyph metrics, vertical clipping & side-bearing links
  const maxSafeTop = project.metrics.ascender + Math.round(project.metrics.unitsPerEm * 0.45);
  const minSafeBottom = project.metrics.descender - Math.round(project.metrics.unitsPerEm * 0.45);

  for (const glyph of project.glyphs) {
    if (glyph.metrics.advanceWidth < 0) {
      issues.push({
        id: `negative_aw_${glyph.id}`,
        severity: 'error',
        category: 'metrics',
        code: 'NEGATIVE_ADVANCE_WIDTH',
        glyphId: glyph.id,
        productionName: glyph.productionName,
        fixAction: 'clamp_negative_advance',
        fixLabel: tr('Clamp to 0', 'ضبط إلى 0'),
        message: tr(
          `Glyph "${glyph.productionName}" has a negative advance width (${glyph.metrics.advanceWidth} u).`,
          `المحرف "${glyph.productionName}" يمتلك عرض تقدم سالب (${glyph.metrics.advanceWidth} u).`,
        ),
        remediation: tr(
          'OpenType hmtx advance widths must be non-negative (>= 0).',
          'يجب أن يكون عرض التقدم في جدول hmtx غير سالب (0 أو أكبر).',
        ),
      });
    }

    if (glyph.category === 'diacritics' && glyph.metrics.advanceWidth !== 0) {
      issues.push({
        id: `mark_nonzero_aw_${glyph.id}`,
        severity: 'warning',
        category: 'metrics',
        code: 'MARK_NONZERO_ADVANCE',
        muteKey: `MARK_NONZERO_ADVANCE:${glyph.id}`,
        glyphId: glyph.id,
        productionName: glyph.productionName,
        fixAction: 'zero_mark_advance',
        fixLabel: tr('Set 0 u', 'تصفير العرض'),
        message: tr(
          `Diacritic "${glyph.productionName}" has non-zero advance width (${glyph.metrics.advanceWidth} u).`,
          `الحركة "${glyph.productionName}" تمتلك عرضاً غير صفري (${glyph.metrics.advanceWidth} u).`,
        ),
        remediation: tr(
          'Combining Arabic diacritics normally use 0 advance width and position via mark anchors.',
          'الحركات التشكيلية العربية تستخدم عادة عرضاً صفرياً (0) وتتموضع عبر مرتكزات التشكيل.',
        ),
      });
    }

    if (glyphHasResolvedArtwork(glyph, glyphsById)) {
      const bounds = computeCompositeBounds(glyph, glyphsById);
      if (bounds && (bounds.maxY > maxSafeTop || bounds.minY < minSafeBottom)) {
        issues.push({
          id: `vertical_clip_${glyph.id}`,
          severity: 'warning',
          category: 'metrics',
          code: 'VERTICAL_BOUNDS_CLIPPING',
          muteKey: `VERTICAL_BOUNDS_CLIPPING:${glyph.id}`,
          glyphId: glyph.id,
          productionName: glyph.productionName,
          message: tr(
            `Glyph "${glyph.productionName}" vertical extent (${Math.round(bounds.minY)}..${Math.round(bounds.maxY)} u) exceeds safe clipping limits (${minSafeBottom}..${maxSafeTop} u).`,
            `الامتداد الرأسي للمحرف "${glyph.productionName}" (${Math.round(bounds.minY)}..${Math.round(bounds.maxY)} u) يتجاوز حدود القصّ الآمنة (${minSafeBottom}..${maxSafeTop} u).`,
          ),
          remediation: tr(
            'Rescale or reposition the outline, or widen global ascender/descender in Project Metrics.',
            'عدّل حجم المسار أو موضعه، أو وسّع قيم الصاعد والهابط في مقاييس المشروع.',
          ),
        });
      }
    }

    const sideLinks = [
      { side: 'lsb' as const, label: 'LSB', link: glyph.metrics.lsbLink },
      { side: 'rsb' as const, label: 'RSB', link: glyph.metrics.rsbLink },
    ];
    for (const { side, label, link } of sideLinks) {
      if (!link) continue;
      if (!glyphsById.has(link.sourceGlyphId)) {
        issues.push({
          id: `metric_link_missing_${side}_${glyph.id}`,
          severity: 'warning',
          category: 'metrics',
          code: 'METRIC_LINK_MISSING_SOURCE',
          muteKey: `METRIC_LINK_MISSING_SOURCE:${glyph.id}`,
          glyphId: glyph.id,
          productionName: glyph.productionName,
          fixAction: 'clear_missing_metric_links',
          fixLabel: tr('Clear Broken Link', 'إزالة الرابط المعطوب'),
          message: tr(
            `Glyph "${glyph.productionName}" links ${label} to a missing source glyph (${link.sourceGlyphId}).`,
            `الحرف "${glyph.productionName}" يربط ${label} بحرف مصدر غير موجود (${link.sourceGlyphId}).`,
          ),
          remediation: tr(
            'Open Metrics & Kerning or Glyph Workspace and relink or clear the broken metric link.',
            'افتح المقاييس والتقارب أو ساحة الرسم وأعد ربط الهامش أو أزل الرابط المعطوب.',
          ),
        });
      } else if (hasMetricLinkCycle(glyphsById, glyph.id, side)) {
        issues.push({
          id: `metric_link_cycle_${side}_${glyph.id}`,
          severity: 'error',
          category: 'metrics',
          code: 'METRIC_LINK_CYCLE',
          glyphId: glyph.id,
          productionName: glyph.productionName,
          message: tr(
            `Circular ${label} metric link cycle detected on "${glyph.productionName}".`,
            `تم رصد حلقة ربط دائرية في مقياس ${label} للحرف "${glyph.productionName}".`,
          ),
          remediation: tr(
            'Break the cyclic metric link in Metrics & Kerning so side bearings propagate cleanly.',
            'اكسر الرابط الدائري في شاشة المقاييس والتقارب حتى تنتشر الهوامش بشكل سليم.',
          ),
        });
      }
    }
  }

  // 5. Orphan kerning pair hygiene
  const validClassNames = new Set(
    (project.kerningClasses ?? []).map((cls) => (cls.name.startsWith('@') ? cls.name : `@${cls.name}`)),
  );
  const isValidKernRef = (ref: string) =>
    ref.startsWith('@') ? validClassNames.has(ref) : glyphsByName.has(ref);

  for (const pair of project.kerningPairs) {
    if (!isValidKernRef(pair.rightGlyph) || !isValidKernRef(pair.leftGlyph)) {
      issues.push({
        id: `orphan_kern_${pair.id}`,
        severity: 'warning',
        category: 'metrics',
        code: 'ORPHAN_KERNING_PAIR',
        muteKey: `ORPHAN_KERNING_PAIR:${pair.id}`,
        fixAction: 'remove_orphan_kerning',
        fixLabel: tr('Prune Orphan Pairs', 'حذف الأزواج اليتيمة'),
        message: tr(
          `Kerning pair "${pair.rightGlyph} + ${pair.leftGlyph}" (${pair.value} u) references a missing glyph or class.`,
          `زوج التقارب "${pair.rightGlyph} + ${pair.leftGlyph}" (${pair.value} u) يشير إلى محرف أو فئة غير موجودة.`,
        ),
        remediation: tr(
          'Remove orphan kerning pairs so GPOS pair positioning compiles cleanly.',
          'احذف أزواج التقارب اليتيمة حتى يُبنى جدول GPOS دون مراجع معطوبة.',
        ),
      });
    }
  }

  return issues;
}
