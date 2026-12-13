import {
  buildGlyphLookupMap,
  computeCompositeBounds,
  glyphHasComponentCycle,
  glyphHasComponents,
  glyphHasResolvedArtwork,
  resolveGlyphComposite,
} from './componentResolver.ts';
import { hasMetricLinkCycle } from './metricsLinking.ts';
import { analyzeGlyphWinding, type GlyphWindingReport } from './pathGeometry.ts';
import { FontMetadataSchema, FontMetricsSchema } from './schemas.ts';
import type { FontProject, GlyphDefinition, ValidationIssue } from './types.ts';

const windingReportCache = new WeakMap<string[], GlyphWindingReport>();

function getCachedWindingReport(pathData: string[]): GlyphWindingReport {
  const cached = windingReportCache.get(pathData);
  if (cached) return cached;
  const computed = analyzeGlyphWinding(pathData);
  windingReportCache.set(pathData, computed);
  return computed;
}

export interface ShapingLetterRow {
  baseUnicode: string;
  baseChar: string;
  arabicName: string;
  transliteration: string;
  joiningType: GlyphDefinition['joiningType'];
  isolated?: GlyphDefinition;
  initial?: GlyphDefinition;
  medial?: GlyphDefinition;
  final?: GlyphDefinition;
  missingRequiredCount: number;
}

/**
 * Computes a joining-aware shaping matrix grouped by base Arabic letter/variant.
 * Reflects the true required forms: Dual (4), Right (2), Non-joining (1).
 */
export function computeArabicShapingMatrix(project: FontProject): ShapingLetterRow[] {
  const byBase = new Map<string, ShapingLetterRow>();

  for (const glyph of project.glyphs) {
    if (glyph.category !== 'arabic_letters' && glyph.category !== 'hamza_forms') {
      continue;
    }
    const key = glyph.baseUnicode ?? glyph.unicode ?? glyph.id;
    let row = byBase.get(key);
    if (!row) {
      row = {
        baseUnicode: key,
        baseChar: glyph.baseChar,
        arabicName: glyph.arabicName,
        transliteration: glyph.transliteration,
        joiningType: glyph.joiningType,
        missingRequiredCount: 0,
      };
      byBase.set(key, row);
    }

    if (glyph.form === 'isolated') row.isolated = glyph;
    if (glyph.form === 'initial') row.initial = glyph;
    if (glyph.form === 'medial') row.medial = glyph;
    if (glyph.form === 'final') row.final = glyph;

    if (glyph.required && glyph.status !== 'ready') {
      row.missingRequiredCount += 1;
    }
  }

  return Array.from(byBase.values());
}

/**
 * Validates a font project synchronously across metadata, global metrics,
 * joining-aware inventory rules, and slot readiness.
 */
export function validateProject(
  project: FontProject,
  locale: 'en' | 'ar' = 'en',
): ValidationIssue[] {
  const tr = (en: string, ar: string) => (locale === 'ar' ? ar : en);
  const issues: ValidationIssue[] = [];

  // 1. Metadata validation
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

  // 2. Global font metrics validation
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

  // 3. Unicode cmap, production glyph name uniqueness & component graph checks
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const seenNames = new Set<string>();
  const seenCmap = new Map<string, string>();
  let emptyRequiredCount = 0;
  let invalidCount = 0;
  let reviewCount = 0;

  for (const glyph of project.glyphs) {
    if (seenNames.has(glyph.productionName)) {
      issues.push({
        id: `dup_name_${glyph.id}`,
        severity: 'error',
        category: 'inventory',
        code: 'DUPLICATE_GLYPH_NAME',
        message: tr(
          `Duplicate production glyph name "${glyph.productionName}".`,
          `اسم الإنتاج "${glyph.productionName}" مكرر.`,
        ),
        remediation: tr(
          'Each glyph slot must have a unique OpenType production name.',
          'يجب أن تمتلك كل خانة حرف اسم إنتاج فريد في OpenType.',
        ),
        glyphId: glyph.id,
        productionName: glyph.productionName,
      });
    }
    seenNames.add(glyph.productionName);

    if (glyph.unicode) {
      const existing = seenCmap.get(glyph.unicode);
      if (existing) {
        issues.push({
          id: `dup_cmap_${glyph.id}`,
          severity: 'error',
          category: 'inventory',
          code: 'DUPLICATE_UNICODE_CMAP',
          message: tr(
            `Duplicate nominal Unicode ${glyph.unicode} shared by "${existing}" and "${glyph.productionName}".`,
            `تكرار ترميز Unicode ${glyph.unicode} بين "${existing}" و"${glyph.productionName}".`,
          ),
          remediation: tr(
            'Only the nominal isolated glyph should carry a Unicode cmap code point; contextual forms must use OpenType GSUB.',
            'يجب أن يحمل الشكل المنعزل الأساسي فقط نقطة Unicode cmap؛ وتُعالج الأشكال السياقية عبر GSUB.',
          ),
          glyphId: glyph.id,
          productionName: glyph.productionName,
        });
      }
      seenCmap.set(glyph.unicode, glyph.productionName);

      if (glyph.form === 'initial' || glyph.form === 'medial' || glyph.form === 'final') {
        issues.push({
          id: `contextual_unicode_${glyph.id}`,
          severity: 'error',
          category: 'shaping',
          code: 'CONTEXTUAL_FORM_HAS_CMAP',
          message: tr(
            `Contextual form "${glyph.productionName}" must not carry an independent Unicode cmap code point.`,
            `الشكل السياقي "${glyph.productionName}" لا يجب أن يحمل نقطة Unicode مستقلة في cmap.`,
          ),
          remediation: tr(
            'Contextual forms must be substituted via OpenType init/medi/fina lookups, not mapped directly in cmap.',
            'يجب استبدال الأشكال السياقية عبر جداول OpenType init/medi/fina وليس ربطها مباشرة في cmap.',
          ),
          glyphId: glyph.id,
          productionName: glyph.productionName,
        });
      }
    }

    if (glyph.status === 'invalid') {
      invalidCount += 1;
      issues.push({
        id: `invalid_slot_${glyph.id}`,
        severity: 'error',
        category: 'outline',
        code: 'GLYPH_INVALID',
        message: tr(
          `Glyph "${glyph.productionName}" (${glyph.transliteration}) is marked Invalid.`,
          `الحرف "${glyph.productionName}" (${glyph.arabicName}) موسوم كـ غير صالح.`,
        ),
        remediation: tr(
          'Inspect the glyph slot and replace the SVG outline with clean vector paths.',
          'افحص خانة الحرف واستبدل رسم SVG بمسارات متجهة سليمة.',
        ),
        glyphId: glyph.id,
        productionName: glyph.productionName,
      });
    } else if (glyph.status === 'needs_review') {
      reviewCount += 1;
    } else if (glyph.required && glyph.status === 'empty') {
      emptyRequiredCount += 1;
    }

    if (glyph.category === 'diacritics' && glyph.metrics.advanceWidth !== 0) {
      issues.push({
        id: `mark_nonzero_aw_${glyph.id}`,
        severity: 'warning',
        category: 'metrics',
        code: 'MARK_NONZERO_ADVANCE',
        message: tr(
          `Diacritic "${glyph.productionName}" has non-zero advance width (${glyph.metrics.advanceWidth} u).`,
          `الحركة "${glyph.productionName}" تمتلك عرضاً غير صفري (${glyph.metrics.advanceWidth} u).`,
        ),
        remediation: tr(
          'Combining Arabic diacritics normally use 0 advance width and position via mark anchors.',
          'الحركات التشكيلية العربية تستخدم عادة عرضاً صفرياً (0) وتتموضع عبر مراسي التشكيل.',
        ),
        glyphId: glyph.id,
        productionName: glyph.productionName,
      });
    }

    if (glyph.asset && glyph.asset.normalizedPathData.length > 0) {
      const winding = getCachedWindingReport(glyph.asset.normalizedPathData);
      if (winding.hasWindingIssues && winding.issueMessage) {
        issues.push({
          id: `winding_conflict_${glyph.id}`,
          severity: 'warning',
          category: 'outline',
          code: 'CONTOUR_WINDING_CONFLICT',
          message: tr(
            `Contour winding issue in "${glyph.productionName}": ${winding.issueMessage}`,
            `تعارض اتجاه المسار في "${glyph.productionName}": ${winding.issueMessage}`,
          ),
          remediation: tr(
            'Open Glyph Workspace and click Auto-Fix Winding Direction in the Transform inspector or outline context menu.',
            'افتح مساحة الرسم واضغط إصلاح تلقائي لاتجاه المسار في مفتش التحويل أو قائمة السياق.',
          ),
          glyphId: glyph.id,
          productionName: glyph.productionName,
        });
      }

      if (glyph.asset.fillRule === 'evenodd') {
        issues.push({
          id: `evenodd_fill_${glyph.id}`,
          severity: 'warning',
          category: 'outline',
          code: 'EVENODD_FILL_RULE',
          message: tr(
            `SVG outline in "${glyph.productionName}" uses fill-rule="evenodd", which OpenType fonts ignore in favor of nonzero winding.`,
            `رسم SVG في "${glyph.productionName}" يعتمد قاعدة التعبئة evenodd، بينما تتجاهلها خطوط OpenType وتستخدم قاعدة nonzero فقط.`,
          ),
          remediation: tr(
            'Verify the glyph in Workspace (previewed with nonzero rules) and fix contour direction or merge overlapping contours.',
            'افحص الحرف في مساحة الرسم (تُعرض المعاينة بقاعدة nonzero المطابقة للتصدير) وعدّل اتجاه المسارات أو ادمج التداخلات.',
          ),
          glyphId: glyph.id,
          productionName: glyph.productionName,
        });
      }

      if (winding.hasOverlapOrSelfIntersection) {
        const msgEn =
          winding.selfIntersectingCount > 0 && winding.overlappingContourCount > 0
            ? `Glyph "${glyph.productionName}" has ${winding.overlappingContourCount} overlapping contours and ${winding.selfIntersectingCount} self-intersecting contours that can create voids after export.`
            : winding.selfIntersectingCount > 0
              ? `Glyph "${glyph.productionName}" has ${winding.selfIntersectingCount} self-intersecting contour(s) that can create gaps or bowtie artifacts after export.`
              : `Glyph "${glyph.productionName}" has ${winding.overlappingContourCount} partially overlapping contours; outer winding is aligned on export, though merging contours is recommended.`;

        const msgAr =
          winding.selfIntersectingCount > 0 && winding.overlappingContourCount > 0
            ? `الحرف "${glyph.arabicName}" (${glyph.productionName}) يحتوي على ${winding.overlappingContourCount} مسارات متداخلة و${winding.selfIntersectingCount} مسار متقاطع ذاتيًا قد تسبب فراغات بعد التصدير.`
            : winding.selfIntersectingCount > 0
              ? `الحرف "${glyph.arabicName}" (${glyph.productionName}) يحتوي على ${winding.selfIntersectingCount} مسار متقاطع ذاتيًا قد يسبب فجوات في منطقة التقاطع بعد التصدير.`
              : `الحرف "${glyph.arabicName}" (${glyph.productionName}) يحتوي على ${winding.overlappingContourCount} مسارات متداخلة جزئيًا؛ تم توحيد اتجاهها عند التصدير ويُنصح بتوحيدها هندسيًا.`;

        issues.push({
          id: `contour_overlap_${glyph.id}`,
          severity: 'warning',
          category: 'outline',
          code: 'CONTOUR_OVERLAP_OR_SELF_INTERSECTION',
          message: tr(msgEn, msgAr),
          remediation: tr(
            'Split self-intersecting loops with the Knife tool or clean overlapping strokes in your vector editor.',
            'افصل الحلقات المتقاطعة ذاتيًا بأداة القص أو وحّد المسارات المتداخلة في محرر المتجهات.',
          ),
          glyphId: glyph.id,
          productionName: glyph.productionName,
        });
      }
    }

    if (glyphHasComponents(glyph)) {
      if (glyphHasComponentCycle(glyphsById, glyph.id)) {
        issues.push({
          id: `component_cycle_${glyph.id}`,
          severity: 'error',
          category: 'outline',
          code: 'COMPONENT_CYCLE_DETECTED',
          message: tr(
            `Component cycle detected in "${glyph.productionName}".`,
            `تم رصد حلقة تبعية دائرية في المكونات المرتبطة للحرف "${glyph.productionName}".`,
          ),
          remediation: tr(
            'Open Glyph Workspace and unlink the circular component reference so paths resolve cleanly.',
            'افتح مساحة الرسم وافصل المكون المتسبب في الدوران حتى تُحل المسارات بشكل سليم.',
          ),
          glyphId: glyph.id,
          productionName: glyph.productionName,
        });
      } else {
        const compRes = resolveGlyphComposite(glyph, glyphsById);
        const missingSources = compRes.layers.filter((l) => l.brokenSource && !l.cycleBlocked);
        if (missingSources.length > 0) {
          issues.push({
            id: `component_missing_src_${glyph.id}`,
            severity: 'error',
            category: 'outline',
            code: 'MISSING_COMPONENT_SOURCE',
            message: tr(
              `Glyph "${glyph.productionName}" references ${missingSources.length} empty or missing component source(s) (${missingSources.map((s) => s.sourceProductionName).join(', ')}).`,
              `الحرف "${glyph.productionName}" يرتبط بـ ${missingSources.length} مكون مصدره فارغ أو مفقود (${missingSources.map((s) => s.sourceProductionName).join('، ')}).`,
            ),
            remediation: tr(
              'Import artwork into the referenced source glyph(s) or remove the broken component link.',
              'استورد رسماً للحرف المصدر المرتبط أو أزل المكون المفقود من مساحة الرسم.',
            ),
            glyphId: glyph.id,
            productionName: glyph.productionName,
          });
        }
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
          message: tr(
            `Glyph "${glyph.productionName}" links ${label} to a missing source glyph (${link.sourceGlyphId}).`,
            `الحرف "${glyph.productionName}" يربط ${label} بحرف مصدر غير موجود (${link.sourceGlyphId}).`,
          ),
          remediation: tr(
            'Open Metrics & Kerning or Glyph Workspace and relink or clear the broken metric link.',
            'افتح المقاييس والتقارب أو ساحة الرسم وأعد ربط الهامش أو أزل الرابط المعطوب.',
          ),
          glyphId: glyph.id,
          productionName: glyph.productionName,
        });
      } else if (hasMetricLinkCycle(glyphsById, glyph.id, side)) {
        issues.push({
          id: `metric_link_cycle_${side}_${glyph.id}`,
          severity: 'error',
          category: 'metrics',
          code: 'METRIC_LINK_CYCLE',
          message: tr(
            `Circular ${label} metric link cycle detected on "${glyph.productionName}".`,
            `تم رصد حلقة ربط دائرية في مقياس ${label} للحرف "${glyph.productionName}".`,
          ),
          remediation: tr(
            'Break the cyclic metric link in Metrics & Kerning so side bearings propagate cleanly.',
            'اكسر الرابط الدائري في شاشة المقاييس والتقارب حتى تنتشر الهوامش بشكل سليم.',
          ),
          glyphId: glyph.id,
          productionName: glyph.productionName,
        });
      }
    }

    for (const slotIssue of glyph.validationIssues) {
      issues.push(slotIssue);
    }
  }

  if (emptyRequiredCount > 0) {
    issues.push({
      id: 'inventory_missing_required',
      severity: 'error',
      category: 'inventory',
      code: 'REQUIRED_GLYPHS_EMPTY',
      message: tr(
        `${emptyRequiredCount} required glyph slot${emptyRequiredCount === 1 ? ' is' : 's are'} still empty.`,
        `${emptyRequiredCount} خانة حرف مطلوبة ما زالت فارغة.`,
      ),
      remediation: tr(
        'Import SVG artwork for all required slots before submitting a production font build.',
        'استورد أو ارسم جميع الخانات المطلوبة قبل بناء الخط النهائي.',
      ),
    });
  }

  if (reviewCount > 0) {
    issues.push({
      id: 'inventory_needs_review',
      severity: 'warning',
      category: 'inventory',
      code: 'GLYPHS_NEEDS_REVIEW',
      message: tr(
        `${reviewCount} glyph slot${reviewCount === 1 ? '' : 's'} marked Needs Review.`,
        `${reviewCount} خانة حرف موسومة بـ قيد المراجعة.`,
      ),
      remediation: tr(
        'Inspect metrics, alignment, and outline warnings before marking slots Ready.',
        'راجع المقاييس والمحاذاة وتنبيهات المسار قبل تعيين الحالة إلى جاهز.',
      ),
    });
  }

  if (invalidCount === 0 && emptyRequiredCount === 0 && reviewCount === 0) {
    issues.push({
      id: 'inventory_complete_info',
      severity: 'info',
      category: 'inventory',
      code: 'INVENTORY_COMPLETE',
      message: tr(
        'All required glyph slots in the selected coverage are marked Ready.',
        'جميع خانات الحروف المطلوبة في التغطية المختارة جاهزة.',
      ),
      remediation: tr(
        'Proceed to Build & Export once the external Font Engine Service is connected.',
        'جاهزة للبناء والتصدير المحلي أو عبر المحرك الخارجي.',
      ),
    });
  }

  // 4. Shaping rule & anchor readiness checks
  if (project.shapingConfig.enableMandatoryLamAlef && !project.coverage.ligatures) {
    issues.push({
      id: 'shaping_lam_alef_disabled_cov',
      severity: 'warning',
      category: 'shaping',
      code: 'SHAPING_LIGATURES_COVERAGE_MISMATCH',
      message: tr(
        'Mandatory Lam-Alef shaping is enabled, but Ligatures coverage is turned off.',
        'ميزة تراكيب لام-ألف مفعّلة، لكن شمول التراكيب معطّل في التغطية.',
      ),
      remediation: tr(
        'Enable Ligatures in Project Settings so Lam-Alef slots are generated in the inventory.',
        'فعّل التراكيب (Ligatures) في إعدادات المشروع لتوليد خانات لام-ألف في المخزون.',
      ),
    });
  }

  if (project.shapingConfig.enableMarkToBase && project.coverage.diacritics) {
    const importedMarksWithoutAnchors = project.glyphs.filter(
      (g) =>
        g.category === 'diacritics' &&
        glyphHasResolvedArtwork(g, glyphsById) &&
        g.anchors.length === 0,
    );
    if (importedMarksWithoutAnchors.length > 0) {
      issues.push({
        id: 'anchors_marks_missing',
        severity: 'warning',
        category: 'anchors',
        code: 'MARK_MISSING_ANCHORS',
        message: tr(
          `${importedMarksWithoutAnchors.length} imported diacritic glyph${importedMarksWithoutAnchors.length === 1 ? ' lacks' : 's lack'} mark attachment anchors.`,
          `${importedMarksWithoutAnchors.length} حركة مستوردة تفتقر إلى أنكورز ربط التشكيل.`,
        ),
        remediation: tr(
          'Open Metrics & Anchors or Glyph Workspace to place mark_top / mark_bottom anchors.',
          'افتح المقاييس والأنكورز أو مساحة الرسم لوضع أنكورز mark_top / mark_bottom.',
        ),
      });
    }
  }

  // 5. Kashida (tatweel U+0640) baseline alignment & custom OpenType rules integrity
  const hasOutlinedArabicLetters = project.glyphs.some(
    (g) => g.category === 'arabic_letters' && glyphHasResolvedArtwork(g, glyphsById),
  );
  if (project.shapingConfig.enablePositionalForms && (hasOutlinedArabicLetters || project.glyphs.some((g) => g.productionName === 'tatweel' && glyphHasResolvedArtwork(g, glyphsById)))) {
    const tatweel = project.glyphs.find(
      (g) => g.productionName === 'tatweel' || g.unicode === 'U+0640',
    );
    if (tatweel) {
      if (!glyphHasResolvedArtwork(tatweel, glyphsById)) {
        issues.push({
          id: 'kashida_tatweel_missing',
          severity: 'warning',
          category: 'shaping',
          code: 'KASHIDA_TATWEEL_MISSING',
          message: tr(
            'Kashida (tatweel U+0640) has no vector outline yet; elongation stretches cannot render until drawn.',
            'الكشيدة (tatweel U+0640) لا تحتوي على مسار متجه بعد؛ لن تظهر وصلات التطويل حتى يتم رسمها.',
          ),
          remediation: tr(
            'Open tatweel in Workspace and align a horizontal stroke along the font baseline.',
            'افتح خانة tatweel في مساحة الرسم واضبط شريط توصيل أفقي على خط الأساس.',
          ),
          glyphId: tatweel.id,
          productionName: tatweel.productionName,
        });
      } else {
        const bounds = computeCompositeBounds(tatweel, glyphsById);
        const baseline = project.metrics.baseline;
        const tolerance = Math.max(40, Math.round(project.metrics.unitsPerEm * 0.08));
        if (
          bounds &&
          (bounds.minY > baseline + tolerance || bounds.maxY < baseline - tolerance)
        ) {
          issues.push({
            id: 'kashida_baseline_mismatch',
            severity: 'warning',
            category: 'metrics',
            code: 'KASHIDA_BASELINE_MISMATCH',
            message: tr(
              `Kashida (tatweel U+0640) vertical bounds (${Math.round(bounds.minY)}..${Math.round(bounds.maxY)} u) miss the baseline (${baseline} u).`,
              `نطاق الكشيدة الرأسي (${Math.round(bounds.minY)}..${Math.round(bounds.maxY)} u) غير محاذٍ لخط الأساس (${baseline} u).`,
            ),
            remediation: tr(
              'Nudge tatweel vertically in Workspace so its connecting stroke rests cleanly on the baseline.',
              'حرّك مسار tatweel رأسياً في مساحة الرسم ليرتكز بدقة على خط الأساس.',
            ),
            glyphId: tatweel.id,
            productionName: tatweel.productionName,
          });
        }
      }
    }
  }

  for (const lig of project.shapingConfig.customLigatures ?? []) {
    if (!lig.enabled) continue;
    const missing = [
      ...lig.components.filter((name) => !seenNames.has(name)),
      ...(seenNames.has(lig.replacementGlyphName) ? [] : [lig.replacementGlyphName]),
    ];
    if (missing.length > 0) {
      issues.push({
        id: `ot_lig_missing_${lig.id}`,
        severity: 'warning',
        category: 'shaping',
        code: 'OPENTYPE_RULE_MISSING_GLYPH',
        message: tr(
          `Custom ${lig.featureTag} ligature rule references missing glyph(s): ${missing.join(', ')}.`,
          `قاعدة التركيب ${lig.featureTag} تشير إلى خانات مفقودة: ${missing.join('، ')}.`,
        ),
        remediation: tr(
          'Update or remove the broken rule in Advanced OpenType Rules.',
          'حدّث القاعدة أو احذفها من لوحة قواعد OpenType المتقدمة.',
        ),
      });
    }
  }

  for (const ctx of project.shapingConfig.contextualRules ?? []) {
    if (!ctx.enabled) continue;
    const refs = [
      ...ctx.backtrack,
      ctx.targetGlyphName,
      ...ctx.lookahead,
      ctx.replacementGlyphName,
    ];
    const missing = refs.filter((name) => !seenNames.has(name));
    if (missing.length > 0) {
      issues.push({
        id: `ot_ctx_missing_${ctx.id}`,
        severity: 'warning',
        category: 'shaping',
        code: 'OPENTYPE_RULE_MISSING_GLYPH',
        message: tr(
          `Contextual rule (${ctx.featureTag}) references missing glyph(s): ${missing.join(', ')}.`,
          `القاعدة السياقية (${ctx.featureTag}) تشير إلى خانات مفقودة: ${missing.join('، ')}.`,
        ),
        remediation: tr(
          'Select valid glyph slots in Advanced OpenType Rules.',
          'اختر أسماء حروف صالحة في لوحة قواعد OpenType المتقدمة.',
        ),
      });
    }
  }

  return issues;
}

export interface TextCoverageSegment {
  char: string;
  codePoint: string;
  matchedGlyph: GlyphDefinition | null;
  status: 'ready' | 'missing_artwork' | 'uncovered' | 'whitespace';
}

/**
 * Inspects an input string against the project's nominal glyph inventory.
 * Clearly distinguishes slot existence vs. actual artwork readiness.
 */
export function analyzeTextAgainstInventory(
  text: string,
  project: FontProject,
): TextCoverageSegment[] {
  const byChar = new Map<string, GlyphDefinition>();
  for (const glyph of project.glyphs) {
    if (glyph.unicode !== null && glyph.baseChar) {
      byChar.set(glyph.baseChar, glyph);
    }
  }

  return Array.from(text).map((char) => {
    const hex = char.codePointAt(0)?.toString(16).toUpperCase().padStart(4, '0') ?? '0000';
    const codePoint = `U+${hex}`;

    if (char === '\n' || char === '\r' || char === '\t') {
      return { char, codePoint, matchedGlyph: null, status: 'whitespace' };
    }

    const matched = byChar.get(char) ?? null;
    if (!matched) {
      return { char, codePoint, matchedGlyph: null, status: 'uncovered' };
    }
    if (matched.status === 'ready') {
      return { char, codePoint, matchedGlyph: matched, status: 'ready' };
    }
    return { char, codePoint, matchedGlyph: matched, status: 'missing_artwork' };
  });
}
