import {
  glyphHasComponentCycle,
  glyphHasComponents,
  resolveGlyphComposite,
} from '../../componentResolver';
import type { ValidationIssue } from '../../types';
import type { ValidationRuleContext } from '../types';

const EXCESSIVE_NODE_THRESHOLD = 320;

/**
 * Validates glyph inventory uniqueness, cmap integrity, component dependency graphs,
 * winding/overlap safety, and FontBakery-grade vector outline geometry quality.
 */
export function runInventoryAndOutlineRules(ctx: ValidationRuleContext): ValidationIssue[] {
  const { project, tr, glyphsById, getWindingReport, getGeometryReport } = ctx;
  const issues: ValidationIssue[] = [];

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

    // Vector outline geometry & winding checks
    if (glyph.asset && glyph.asset.normalizedPathData.length > 0) {
      const winding = getWindingReport(glyph.asset.normalizedPathData);
      const geom = getGeometryReport(glyph.asset.normalizedPathData);

      if (geom.openContourCount > 0) {
        issues.push({
          id: `open_contour_${glyph.id}`,
          severity: 'warning',
          category: 'outline',
          code: 'OPEN_CONTOUR',
          muteKey: `OPEN_CONTOUR:${glyph.id}`,
          glyphId: glyph.id,
          productionName: glyph.productionName,
          fixAction: 'close_open_contours',
          fixLabel: tr('Close Contours', 'إغلاق المسارات'),
          message: tr(
            `Glyph "${glyph.productionName}" has ${geom.openContourCount} unclosed contour${geom.openContourCount === 1 ? '' : 's'}.`,
            `المحرف "${glyph.productionName}" يحتوي على ${geom.openContourCount} مسار مفتوح غير مغلق.`,
          ),
          remediation: tr(
            'Close open contours before exporting so CFF/TrueType rasterizers fill shapes consistently.',
            'أغلق المسارات المفتوحة قبل التصدير حتى تعبّئ محركات CFF و TrueType الشكل بدقة.',
          ),
        });
      }

      if (winding.hasWindingIssues && winding.issueMessage) {
        issues.push({
          id: `winding_conflict_${glyph.id}`,
          severity: 'warning',
          category: 'outline',
          code: 'CONTOUR_WINDING_CONFLICT',
          muteKey: `CONTOUR_WINDING_CONFLICT:${glyph.id}`,
          fixAction: 'fix_winding',
          fixLabel: tr('Fix Winding', 'تصحيح الالتفاف'),
          message: tr(
            `Contour winding issue in "${glyph.productionName}": ${winding.issueMessage}`,
            `تعارض اتجاه المسار في "${glyph.productionName}": ${winding.issueMessage}`,
          ),
          remediation: tr(
            'Auto-fix contour winding so outer shapes are CCW and inner counters are CW.',
            'صحّح اتجاه المسارات بحيث تكون الحدود الخارجية عكس عقارب الساعة والفجوات الداخلية معها.',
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
          muteKey: `EVENODD_FILL_RULE:${glyph.id}`,
          fixAction: 'fix_evenodd',
          fixLabel: tr('Convert to NonZero', 'تحويل إلى NonZero'),
          message: tr(
            `SVG outline in "${glyph.productionName}" uses fill-rule="evenodd", which OpenType fonts ignore in favor of nonzero winding.`,
            `رسم SVG في "${glyph.productionName}" يعتمد قاعدة التعبئة evenodd، بينما تتجاهلها خطوط OpenType وتستخدم قاعدة nonzero فقط.`,
          ),
          remediation: tr(
            'Convert evenodd contours to nonzero winding so rendered fills match the font binary.',
            'حوّل المسارات من evenodd إلى nonzero حتى تطابق التعبئة النتيجة النهائية للخط.',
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
          muteKey: `CONTOUR_OVERLAP_OR_SELF_INTERSECTION:${glyph.id}`,
          message: tr(msgEn, msgAr),
          remediation: tr(
            'Split self-intersecting loops with the Knife tool or enable Remove Overlaps on Export.',
            'افصل الحلقات المتقاطعة ذاتيًا بأداة القص أو فعّل إزالة التداخلات عند التصدير.',
          ),
          glyphId: glyph.id,
          productionName: glyph.productionName,
        });
      }

      if (geom.fractionalCoordCount > 0) {
        issues.push({
          id: `fractional_coords_${glyph.id}`,
          severity: 'warning',
          category: 'outline',
          code: 'FRACTIONAL_COORDINATES',
          muteKey: `FRACTIONAL_COORDINATES:${glyph.id}`,
          glyphId: glyph.id,
          productionName: glyph.productionName,
          fixAction: 'round_coordinates',
          fixLabel: tr('Snap to Integer', 'تقريب للأعداد الصحيحة'),
          message: tr(
            `Glyph "${glyph.productionName}" contains ${geom.fractionalCoordCount} fractional coordinate value${geom.fractionalCoordCount === 1 ? '' : 's'}.`,
            `المحرف "${glyph.productionName}" يحتوي على ${geom.fractionalCoordCount} إحداثي كسري غير مقرب.`,
          ),
          remediation: tr(
            'Round outline coordinates to integer font units for crisp hinting and smaller font binaries.',
            'قرّب إحداثيات المسار إلى وحدات صحيحة لضمان دقة التلميح وتقليل حجم ملف الخط.',
          ),
        });
      }

      if (geom.missingExtremaCount > 0) {
        issues.push({
          id: `missing_extrema_${glyph.id}`,
          severity: 'warning',
          category: 'outline',
          code: 'MISSING_EXTREMA',
          muteKey: `MISSING_EXTREMA:${glyph.id}`,
          glyphId: glyph.id,
          productionName: glyph.productionName,
          fixAction: 'add_missing_extrema',
          fixLabel: tr('Add Extrema', 'إضافة نقاط الأقطاب'),
          message: tr(
            `Glyph "${glyph.productionName}" is missing ${geom.missingExtremaCount} curve extremum node${geom.missingExtremaCount === 1 ? '' : 's'}.`,
            `المحرف "${glyph.productionName}" يفتقد ${geom.missingExtremaCount} نقطة قطب (Extremum) على المنحنيات.`,
          ),
          remediation: tr(
            'Insert on-curve nodes at horizontal and vertical tangents for reliable rasterization and hinting.',
            'أضف نقاطاً على المنحنى عند أقصى انحناء أفقي وعمودي لضمان وضوح العرض والتلميح.',
          ),
        });
      }

      if (geom.microContourCount > 0) {
        issues.push({
          id: `micro_contour_${glyph.id}`,
          severity: 'warning',
          category: 'outline',
          code: 'DEGENERATE_MICRO_CONTOUR',
          muteKey: `DEGENERATE_MICRO_CONTOUR:${glyph.id}`,
          glyphId: glyph.id,
          productionName: glyph.productionName,
          fixAction: 'remove_micro_contours',
          fixLabel: tr('Remove Specks', 'إزالة الشوائب'),
          message: tr(
            `Glyph "${glyph.productionName}" contains ${geom.microContourCount} tiny degenerate speck contour${geom.microContourCount === 1 ? '' : 's'}.`,
            `المحرف "${glyph.productionName}" يحتوي على ${geom.microContourCount} مسار دقيق تالف (شوائب متجهة).`,
          ),
          remediation: tr(
            'Remove stray micro-contours (< 9 u²) to avoid rendering artifacts and bloated outlines.',
            'أزل المسارات الدقيقة العالقة (أقل من 9 وحدات مربعة) لتجنب التشوه وتضخم الملف.',
          ),
        });
      }

      if (geom.totalNodeCount > EXCESSIVE_NODE_THRESHOLD) {
        issues.push({
          id: `excessive_nodes_${glyph.id}`,
          severity: 'info',
          category: 'outline',
          code: 'EXCESSIVE_NODE_COUNT',
          muteKey: `EXCESSIVE_NODE_COUNT:${glyph.id}`,
          glyphId: glyph.id,
          productionName: glyph.productionName,
          message: tr(
            `Glyph "${glyph.productionName}" has ${geom.totalNodeCount} nodes (recommended <= ${EXCESSIVE_NODE_THRESHOLD}).`,
            `المحرف "${glyph.productionName}" يحتوي على ${geom.totalNodeCount} نقطة (الموصى به <= ${EXCESSIVE_NODE_THRESHOLD}).`,
          ),
          remediation: tr(
            'Simplify redundant path points in Workspace to reduce webfont file size.',
            'بسّط النقاط الزائدة في مساحة الرسم لتقليل حجم ملف خط الويب.',
          ),
        });
      }
    }

    // Component graph integrity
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
        'Import or draw artwork for all required slots before submitting a production font build.',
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
      muteKey: 'GLYPHS_NEEDS_REVIEW',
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
        'Proceed to Build & Export once all pre-flight checks pass.',
        'جاهزة للبناء والتصدير المحلي أو عبر المحرك الخارجي.',
      ),
    });
  }

  return issues;
}
