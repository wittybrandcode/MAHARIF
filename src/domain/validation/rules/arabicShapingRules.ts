import { computeCompositeBounds, glyphHasResolvedArtwork } from '../../componentResolver';
import type { GlyphDefinition, ValidationIssue } from '../../types';
import type { ValidationRuleContext } from '../types';

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) * 0.5;
}

/**
 * Arabic-specific typography QA rules:
 * - Positional family completeness (isol/init/medi/fina)
 * - Cursive entry/exit baseline & connection continuity
 * - Mandatory Lam-Alef ligature outline readiness
 * - Base-letter mark attachment anchors (top/bottom)
 * - Diacritic mark anchors & Shadda mkmk stacking anchors
 * - Kashida (tatweel) outline & baseline alignment
 * - Custom OpenType ligature & contextual rule glyph reference integrity
 */
export function runArabicShapingAndAnchorRules(ctx: ValidationRuleContext): ValidationIssue[] {
  const { project, tr, glyphsById, glyphsByName, seenNames } = ctx;
  const issues: ValidationIssue[] = [];

  // 1. Positional family completeness for Arabic letters
  if (project.shapingConfig.enablePositionalForms) {
    const families = new Map<
      string,
      {
        baseChar: string;
        arabicName: string;
        transliteration: string;
        joiningType: GlyphDefinition['joiningType'];
        forms: Partial<Record<'isolated' | 'initial' | 'medial' | 'final', GlyphDefinition>>;
      }
    >();

    for (const glyph of project.glyphs) {
      if (glyph.category !== 'arabic_letters' && glyph.category !== 'hamza_forms') continue;
      if (
        glyph.form !== 'isolated' &&
        glyph.form !== 'initial' &&
        glyph.form !== 'medial' &&
        glyph.form !== 'final'
      ) {
        continue;
      }
      const key = glyph.baseUnicode ?? glyph.unicode ?? glyph.id;
      let fam = families.get(key);
      if (!fam) {
        fam = {
          baseChar: glyph.baseChar,
          arabicName: glyph.arabicName,
          transliteration: glyph.transliteration,
          joiningType: glyph.joiningType,
          forms: {},
        };
        families.set(key, fam);
      }
      fam.forms[glyph.form] = glyph;
    }

    for (const [key, fam] of families.entries()) {
      const expectedForms: Array<'isolated' | 'initial' | 'medial' | 'final'> =
        fam.joiningType === 'dual'
          ? ['isolated', 'initial', 'medial', 'final']
          : fam.joiningType === 'right'
            ? ['isolated', 'final']
            : ['isolated'];

      const presentSlots = expectedForms
        .map((f) => fam.forms[f])
        .filter((g): g is GlyphDefinition => Boolean(g));
      if (presentSlots.length <= 1) continue;

      const drawnSlots = presentSlots.filter((g) => glyphHasResolvedArtwork(g, glyphsById));
      const missingSlots = presentSlots.filter((g) => !glyphHasResolvedArtwork(g, glyphsById));

      // Flag partial Arabic families where at least one form is drawn while siblings are missing
      if (drawnSlots.length > 0 && missingSlots.length > 0) {
        const missingLabels = missingSlots.map((g) => g.form).join(', ');
        const firstMissing = missingSlots[0];
        issues.push({
          id: `arabic_family_incomplete_${key}`,
          severity: 'warning',
          category: 'shaping',
          code: 'ARABIC_INCOMPLETE_POSITIONAL_FAMILY',
          muteKey: `ARABIC_INCOMPLETE_POSITIONAL_FAMILY:${key}`,
          glyphId: firstMissing.id,
          productionName: firstMissing.productionName,
          message: tr(
            `Arabic letter "${fam.baseChar}" (${fam.transliteration}) has ${drawnSlots.length}/${presentSlots.length} positional forms drawn; missing: ${missingLabels}.`,
            `الحرف العربي "${fam.baseChar}" (${fam.arabicName}) مرسوم منه ${drawnSlots.length}/${presentSlots.length} أشكال فقط؛ ينقصه: ${missingLabels}.`,
          ),
          remediation: tr(
            'Draw all joining forms for this letter so Arabic words connect without falling back to isolated shapes.',
            'ارسم جميع أشكال الاتصال لهذا الحرف حتى تتصل الكلمات العربية دون كسر أو رجوع للشكل المنفصل.',
          ),
        });
      }
    }
  }

  // 2. Mandatory Lam-Alef coverage & outline checks
  if (project.shapingConfig.enableMandatoryLamAlef && !project.coverage.ligatures) {
    issues.push({
      id: 'shaping_lam_alef_disabled_cov',
      severity: 'warning',
      category: 'shaping',
      code: 'SHAPING_LIGATURES_COVERAGE_MISMATCH',
      muteKey: 'SHAPING_LIGATURES_COVERAGE_MISMATCH',
      fixAction: 'enable_ligatures_coverage',
      fixLabel: tr('Enable Ligatures', 'تفعيل التراكيب'),
      message: tr(
        'Mandatory Lam-Alef shaping is enabled, but Ligatures coverage is turned off.',
        'ميزة تراكيب لام-ألف مفعّلة، لكن شمول التراكيب معطّل في التغطية.',
      ),
      remediation: tr(
        'Enable Ligatures in Project Settings so Lam-Alef slots are generated in the inventory.',
        'فعّل التراكيب (Ligatures) في إعدادات المشروع لتوليد خانات لام-ألف في المخزون.',
      ),
    });
  } else if (project.shapingConfig.enableMandatoryLamAlef && project.coverage.ligatures) {
    const lamDrawn = ['lam', 'lam.init'].some((name) => {
      const g = glyphsByName.get(name);
      return g ? glyphHasResolvedArtwork(g, glyphsById) : false;
    });
    const alefDrawn = ['alef', 'alef.fina'].some((name) => {
      const g = glyphsByName.get(name);
      return g ? glyphHasResolvedArtwork(g, glyphsById) : false;
    });
    if (lamDrawn && alefDrawn) {
      for (const targetName of ['lam_alef', 'lam_alef.fina']) {
        const ligGlyph = glyphsByName.get(targetName);
        if (ligGlyph && !glyphHasResolvedArtwork(ligGlyph, glyphsById)) {
          issues.push({
            id: `lam_alef_missing_${ligGlyph.id}`,
            severity: 'warning',
            category: 'shaping',
            code: 'LAM_ALEF_OUTLINE_MISSING',
            muteKey: `LAM_ALEF_OUTLINE_MISSING:${ligGlyph.id}`,
            glyphId: ligGlyph.id,
            productionName: ligGlyph.productionName,
            message: tr(
              `Mandatory ligature "${ligGlyph.productionName}" (لا) has no outline even though Lam and Alef are drawn.`,
              `الربطة الإلزامية "${ligGlyph.productionName}" (لا) فارغة رغم أن حرفي اللام والألف مرسومان.`,
            ),
            remediation: tr(
              'Draw the mandatory Lam-Alef ligature in Workspace so "لا" shapes properly in Arabic text.',
              'ارسم ربطة لام-ألف الإلزامية في مساحة الرسم ليظهر تركيب "لا" بشكل سليم في النصوص العربية.',
            ),
          });
        }
      }
    }
  }

  // 3. Cursive entry/exit continuity check
  const tatweel = project.glyphs.find(
    (g) => g.productionName === 'tatweel' || g.unicode === 'U+0640',
  );
  const tatweelBounds =
    tatweel && glyphHasResolvedArtwork(tatweel, glyphsById)
      ? computeCompositeBounds(tatweel, glyphsById)
      : null;

  const joiningGlyphs = project.glyphs.filter(
    (g) =>
      (g.category === 'arabic_letters' || g.category === 'hamza_forms') &&
      (g.form === 'initial' || g.form === 'medial' || g.form === 'final') &&
      glyphHasResolvedArtwork(g, glyphsById),
  );

  const cursiveAnchorYs: number[] = [];
  for (const g of joiningGlyphs) {
    for (const a of g.anchors) {
      if (a.anchorClass === 'entry' || a.anchorClass === 'exit') {
        cursiveAnchorYs.push(a.y);
      }
    }
  }
  const cursiveTol = Math.max(35, Math.round(project.metrics.unitsPerEm * 0.06));
  if (cursiveAnchorYs.length >= 2) {
    const medianY = median(cursiveAnchorYs);
    for (const g of joiningGlyphs) {
      const badAnchor = g.anchors.find(
        (a) =>
          (a.anchorClass === 'entry' || a.anchorClass === 'exit') &&
          Math.abs(a.y - medianY) > cursiveTol,
      );
      if (badAnchor) {
        issues.push({
          id: `cursive_continuity_${g.id}`,
          severity: 'warning',
          category: 'shaping',
          code: 'ARABIC_CURSIVE_CONTINUITY_MISMATCH',
          muteKey: `ARABIC_CURSIVE_CONTINUITY_MISMATCH:${g.id}`,
          glyphId: g.id,
          productionName: g.productionName,
          fixAction: 'align_arabic_joining_height',
          fixLabel: tr('Align Joining Height', 'توحيد ارتفاع الاتصال'),
          message: tr(
            `Cursive "${badAnchor.anchorClass}" anchor on "${g.productionName}" (y=${Math.round(badAnchor.y)}) deviates from the joining line median (y=${Math.round(medianY)}).`,
            `مرتكز الاتصال "${badAnchor.anchorClass}" في "${g.productionName}" (y=${Math.round(badAnchor.y)}) تنحرف عن متوسط خط الاتصال (y=${Math.round(medianY)}).`,
          ),
          remediation: tr(
            'Align entry/exit anchors across joining Arabic forms so cursive connections remain seamless without vertical stair-steps.',
            'حاذِ مرتكزات الدخول والخروج في الأشكال المتصلة حتى يتصل الخط العربي بسلاسة دون انكسار رأسي.',
          ),
        });
      }
    }
  } else if (tatweelBounds) {
    const bandTol = Math.max(45, Math.round(project.metrics.unitsPerEm * 0.08));
    for (const g of joiningGlyphs) {
      const b = computeCompositeBounds(g, glyphsById);
      if (!b) continue;
      if (b.minY > tatweelBounds.maxY + bandTol || b.maxY < tatweelBounds.minY - bandTol) {
        issues.push({
          id: `cursive_band_${g.id}`,
          severity: 'warning',
          category: 'shaping',
          code: 'ARABIC_CURSIVE_CONTINUITY_MISMATCH',
          muteKey: `ARABIC_CURSIVE_CONTINUITY_MISMATCH:${g.id}`,
          glyphId: g.id,
          productionName: g.productionName,
          fixAction: 'align_arabic_joining_height',
          fixLabel: tr('Align Joining Height', 'توحيد ارتفاع الاتصال'),
          message: tr(
            `Joining form "${g.productionName}" vertical range (${Math.round(b.minY)}..${Math.round(b.maxY)} u) does not intersect the Kashida joining band (${Math.round(tatweelBounds.minY)}..${Math.round(tatweelBounds.maxY)} u).`,
            `النطاق الرأسي للشكل المتصل "${g.productionName}" (${Math.round(b.minY)}..${Math.round(b.maxY)} u) لا يلتقي مع شريط اتصال الكشيدة (${Math.round(tatweelBounds.minY)}..${Math.round(tatweelBounds.maxY)} u).`,
          ),
          remediation: tr(
            'Align the joining stem to the baseline / tatweel band in Workspace so adjacent letters connect cleanly.',
            'حاذِ وصلة الاتصال في مساحة الرسم مع خط الأساس وشريط الكشيدة لتفادي انقطاع الاتصال.',
          ),
        });
      }
    }
  }

  // 4. Mark-to-Base & Mark-to-Mark (mkmk) anchor readiness
  if (project.shapingConfig.enableMarkToBase && project.coverage.diacritics) {
    const importedMarksWithoutAnchors = project.glyphs.filter(
      (g) =>
        g.category === 'diacritics' &&
        glyphHasResolvedArtwork(g, glyphsById) &&
        !g.anchors.some((a) => a.anchorClass === 'mark_top' || a.anchorClass === 'mark_bottom'),
    );
    for (const mark of importedMarksWithoutAnchors) {
      issues.push({
        id: `anchors_mark_missing_${mark.id}`,
        severity: 'warning',
        category: 'anchors',
        code: 'MARK_MISSING_ANCHORS',
        muteKey: `MARK_MISSING_ANCHORS:${mark.id}`,
        glyphId: mark.id,
        productionName: mark.productionName,
        fixAction: 'auto_place_anchors',
        fixLabel: tr('Auto-Place Anchor', 'توزيع المرتكز تلقائياً'),
        message: tr(
          `Diacritic "${mark.productionName}" (${mark.transliteration}) lacks a mark_top / mark_bottom anchor.`,
          `الحركة "${mark.productionName}" (${mark.arabicName}) تفتقر إلى مرتكز ربط (mark_top / mark_bottom).`,
        ),
        remediation: tr(
          'Place a mark_top or mark_bottom anchor so GPOS mark positioning attaches this diacritic accurately.',
          'أضف مرتكز mark_top أو mark_bottom لربط الحركة فوق الحرف أو تحته بدقة عبر GPOS.',
        ),
      });
    }

    const drawnBasesWithoutAnchors = project.glyphs.filter(
      (g) =>
        (g.category === 'arabic_letters' || g.category === 'hamza_forms') &&
        glyphHasResolvedArtwork(g, glyphsById) &&
        !g.anchors.some((a) => a.anchorClass === 'top' || a.anchorClass === 'bottom'),
    );
    for (const base of drawnBasesWithoutAnchors) {
      issues.push({
        id: `anchors_base_missing_${base.id}`,
        severity: 'warning',
        category: 'anchors',
        code: 'BASE_MISSING_ANCHORS',
        muteKey: `BASE_MISSING_ANCHORS:${base.id}`,
        glyphId: base.id,
        productionName: base.productionName,
        fixAction: 'auto_place_anchors',
        fixLabel: tr('Auto-Place Anchors', 'توزيع المرتكزات تلقائياً'),
        message: tr(
          `Base letter "${base.productionName}" (${base.baseChar}) has no top/bottom mark attachment anchors.`,
          `الحرف الأساسي "${base.productionName}" (${base.baseChar}) يفتقر إلى مرتكزات التشكيل top / bottom.`,
        ),
        remediation: tr(
          'Auto-place or fine-tune top and bottom anchors so vowels center cleanly above and below this letter.',
          'وزّع مرتكزات top و bottom تلقائياً أو اضبطها يدوياً لتتموضع الحركات بدقة فوق الحرف وتحته.',
        ),
      });
    }
  }

  if (project.shapingConfig.enableMarkToMark && project.coverage.diacritics) {
    const shadda = project.glyphs.find(
      (g) => g.unicode === 'U+0651' || g.productionName.toLowerCase().includes('shadda'),
    );
    if (
      shadda &&
      glyphHasResolvedArtwork(shadda, glyphsById) &&
      !shadda.anchors.some((a) => a.anchorClass === 'top')
    ) {
      issues.push({
        id: `shadda_mkmk_missing_${shadda.id}`,
        severity: 'warning',
        category: 'anchors',
        code: 'SHADDA_MKMK_MISSING_ANCHORS',
        muteKey: `SHADDA_MKMK_MISSING_ANCHORS:${shadda.id}`,
        glyphId: shadda.id,
        productionName: shadda.productionName,
        fixAction: 'auto_place_anchors',
        fixLabel: tr('Add mkmk Anchor', 'إضافة مرتكز الشدة'),
        message: tr(
          `Shadda ("${shadda.productionName}") is missing a "top" anchor for Mark-to-Mark (mkmk) vowel stacking.`,
          `الشدة ("${shadda.productionName}") تفتقر إلى مرتكز "top" اللازمة لتكديس الحركات فوق الشدة (mkmk).`,
        ),
        remediation: tr(
          'Add a "top" anchor above Shadda so Fatha/Damma/Kasra stack cleanly without colliding with Shadda.',
          'أضف مرتكز "top" أعلى الشدة حتى تتموضع الفتحة والضمة والكسرة فوقها دون تداخل.',
        ),
      });
    }
  }

  // 5. Kashida (tatweel U+0640) baseline alignment
  const hasOutlinedArabicLetters = project.glyphs.some(
    (g) => g.category === 'arabic_letters' && glyphHasResolvedArtwork(g, glyphsById),
  );
  if (
    project.shapingConfig.enablePositionalForms &&
    (hasOutlinedArabicLetters ||
      (tatweel !== undefined && glyphHasResolvedArtwork(tatweel, glyphsById)))
  ) {
    if (tatweel) {
      if (!glyphHasResolvedArtwork(tatweel, glyphsById)) {
        issues.push({
          id: 'kashida_tatweel_missing',
          severity: 'warning',
          category: 'shaping',
          code: 'KASHIDA_TATWEEL_MISSING',
          muteKey: 'KASHIDA_TATWEEL_MISSING',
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
      } else if (tatweelBounds) {
        const baseline = project.metrics.baseline;
        const tolerance = Math.max(40, Math.round(project.metrics.unitsPerEm * 0.08));
        if (tatweelBounds.minY > baseline + tolerance || tatweelBounds.maxY < baseline - tolerance) {
          issues.push({
            id: 'kashida_baseline_mismatch',
            severity: 'warning',
            category: 'metrics',
            code: 'KASHIDA_BASELINE_MISMATCH',
            muteKey: 'KASHIDA_BASELINE_MISMATCH',
            fixAction: 'align_tatweel_baseline',
            fixLabel: tr('Align to Baseline', 'محاذاة للسطر'),
            message: tr(
              `Kashida (tatweel U+0640) vertical bounds (${Math.round(tatweelBounds.minY)}..${Math.round(tatweelBounds.maxY)} u) miss the baseline (${baseline} u).`,
              `نطاق الكشيدة الرأسي (${Math.round(tatweelBounds.minY)}..${Math.round(tatweelBounds.maxY)} u) غير محاذٍ لخط الأساس (${baseline} u).`,
            ),
            remediation: tr(
              'Nudge tatweel vertically onto the baseline so elongations connect seamlessly.',
              'حرّك مسار tatweel رأسياً ليرتكز بدقة على خط الأساس.',
            ),
            glyphId: tatweel.id,
            productionName: tatweel.productionName,
          });
        }
      }
    }
  }

  // 6. Custom OpenType ligature & contextual rule glyph reference integrity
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
        muteKey: `OPENTYPE_RULE_MISSING_GLYPH:${lig.id}`,
        fixAction: 'remove_broken_ot_rules',
        fixLabel: tr('Clean Broken Rules', 'تنظيف القواعد المعطوبة'),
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

  for (const ctxRule of project.shapingConfig.contextualRules ?? []) {
    if (!ctxRule.enabled) continue;
    const refs = [
      ...ctxRule.backtrack,
      ctxRule.targetGlyphName,
      ...ctxRule.lookahead,
      ctxRule.replacementGlyphName,
    ];
    const missing = refs.filter((name) => !seenNames.has(name));
    if (missing.length > 0) {
      issues.push({
        id: `ot_ctx_missing_${ctxRule.id}`,
        severity: 'warning',
        category: 'shaping',
        code: 'OPENTYPE_RULE_MISSING_GLYPH',
        muteKey: `OPENTYPE_RULE_MISSING_GLYPH:${ctxRule.id}`,
        fixAction: 'remove_broken_ot_rules',
        fixLabel: tr('Clean Broken Rules', 'تنظيف القواعد المعطوبة'),
        message: tr(
          `Contextual rule (${ctxRule.featureTag}) references missing glyph(s): ${missing.join(', ')}.`,
          `القاعدة السياقية (${ctxRule.featureTag}) تشير إلى خانات مفقودة: ${missing.join('، ')}.`,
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
