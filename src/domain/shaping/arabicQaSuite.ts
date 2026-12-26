import {
  shapeArabicTextForPreview,
  type ArabicShapingPreviewResult,
} from '../arabicShapingEngine';
import {
  buildGlyphLookupMap,
  resolveGlyphComposite,
  transformPathDataAffine,
} from '../componentResolver';
import {
  resolvePreviewDisplayLayersForComposite,
  type ResolvedGlyphRenderLayer,
} from '../previewPathResolver';
import type { FontProject } from '../types';

export type ArabicQaGroupId = 'lam_alef' | 'hamza_family' | 'left_breakers' | 'stress_words';

export interface ArabicQaTestCaseSpec {
  id: string;
  groupId: ArabicQaGroupId;
  text: string;
  titleEn: string;
  titleAr: string;
  expectLigature?: boolean;
  /** When true, checks that characters immediately following right-joining breakers never take medial/final form. */
  verifyLeftBreak?: boolean;
  /** When true, checks that attached diacritics resolve GPOS anchors. */
  verifyMarksAnchored?: boolean;
}

export const ARABIC_QA_GROUPS: readonly {
  id: ArabicQaGroupId;
  titleEn: string;
  titleAr: string;
  subtitleEn: string;
  subtitleAr: string;
}[] = [
  {
    id: 'lam_alef',
    titleEn: 'Mandatory Lam-Alef (rlig)',
    titleAr: 'لام-ألف الإلزامية (rlig)',
    subtitleEn: 'Isolated and final Lam-Alef ligatures across Alef variants.',
    subtitleAr: 'تراكيب لام-ألف المنفصلة والمتصلة لجميع أشكال الألف.',
  },
  {
    id: 'hamza_family',
    titleEn: 'Hamza & Teh Marbuta Family',
    titleAr: 'عائلة الهمزات والتاء المربوطة',
    subtitleEn: 'Hamza carriers, Teh Marbuta, and Heh across isolated and connected contexts.',
    subtitleAr: 'أشكال الهمزة والتاء المربوطة والهاء في المواضع المنفصلة والمتصلة.',
  },
  {
    id: 'left_breakers',
    titleEn: 'Left-Breaking (Right-Joining) Letters',
    titleAr: 'الحروف القاطعة للوصل يساراً',
    subtitleEn: 'Verifies ا د ذ ر ز و ة ى never join leftward into the following letter.',
    subtitleAr: 'التحقق من أن ا د ذ ر ز و ة ى لا تتصل يساراً بالحرف التالي.',
  },
  {
    id: 'stress_words',
    titleEn: 'Real Arabic Typography Stress Words',
    titleAr: 'كلمات ضغط عربية حقيقية',
    subtitleEn: 'Dense joining, mandatory rlig, multi-mark stacking (mkmk), and Hamza transitions.',
    subtitleAr: 'اختبار الوصل الكثيف والربط الإلزامي وتكديس الحركات والهمزات معاً.',
  },
] as const;

export const SENSITIVE_ARABIC_QA_CASES: readonly ArabicQaTestCaseSpec[] = [
  // 1. Mandatory Lam-Alef (rlig)
  { id: 'rlig_la', groupId: 'lam_alef', text: 'لا', titleEn: 'Isolated Lam-Alef', titleAr: 'لا المنفصلة', expectLigature: true },
  { id: 'rlig_la_hamza_top', groupId: 'lam_alef', text: 'لأ', titleEn: 'Lam-Alef Hamza Above', titleAr: 'لأ المنفصلة', expectLigature: true },
  { id: 'rlig_la_hamza_bot', groupId: 'lam_alef', text: 'لإ', titleEn: 'Lam-Alef Hamza Below', titleAr: 'لإ المنفصلة', expectLigature: true },
  { id: 'rlig_la_madda', groupId: 'lam_alef', text: 'لآ', titleEn: 'Lam-Alef Madda', titleAr: 'لآ المنفصلة', expectLigature: true },
  { id: 'rlig_bla', groupId: 'lam_alef', text: 'بلا', titleEn: 'Final Lam-Alef (بلا)', titleAr: 'لا المتصلة (بلا)', expectLigature: true },
  { id: 'rlig_bla_top', groupId: 'lam_alef', text: 'بلأ', titleEn: 'Final Lam-Alef Hamza Above', titleAr: 'لأ المتصلة (بلأ)', expectLigature: true },
  { id: 'rlig_bla_bot', groupId: 'lam_alef', text: 'بلإ', titleEn: 'Final Lam-Alef Hamza Below', titleAr: 'لإ المتصلة (بلإ)', expectLigature: true },
  { id: 'rlig_bla_madda', groupId: 'lam_alef', text: 'بلآ', titleEn: 'Final Lam-Alef Madda', titleAr: 'لآ المتصلة (بلآ)', expectLigature: true },

  // 2. Hamza & Heh Family
  { id: 'hamza_alef_top', groupId: 'hamza_family', text: 'أَ إِ آ', titleEn: 'Alef Hamza & Madda', titleAr: 'أَ إِ آ', verifyMarksAnchored: true },
  { id: 'hamza_carriers', groupId: 'hamza_family', text: 'ؤ ئ ء', titleEn: 'Waw / Yeh / Standalone Hamza', titleAr: 'ؤ ئ ء' },
  { id: 'hamza_words_1', groupId: 'hamza_family', text: 'سأل مؤمن شاطئ', titleEn: 'Medial & Final Hamza Words', titleAr: 'سأل مؤمن شاطئ' },
  { id: 'hamza_teh_heh', groupId: 'hamza_family', text: 'مدرسة هذه هلال', titleEn: 'Teh Marbuta & Heh Forms', titleAr: 'مدرسة هذه هلال' },

  // 3. Left-breaking letters
  { id: 'break_alef_dal', groupId: 'left_breakers', text: 'اب دب ذب', titleEn: 'Alef / Dal / Thal + Beh', titleAr: 'اب دب ذب', verifyLeftBreak: true },
  { id: 'break_reh_zain_waw', groupId: 'left_breakers', text: 'رب زب وب', titleEn: 'Reh / Zain / Waw + Beh', titleAr: 'رب زب وب', verifyLeftBreak: true },
  { id: 'break_teh_alefmaksura', groupId: 'left_breakers', text: 'ةب ىب', titleEn: 'Teh Marbuta / Alef Maksura + Beh', titleAr: 'ةب ىب', verifyLeftBreak: true },
  { id: 'break_words', groupId: 'left_breakers', text: 'دار ورد أرز ذوق', titleEn: 'Multi-Break Words', titleAr: 'دار ورد أرز ذوق', verifyLeftBreak: true },

  // 4. Stress Words
  { id: 'stress_mustashfa', groupId: 'stress_words', text: 'مُسْتَشْفَى', titleEn: 'Mustashfa (Dense Tashkeel)', titleAr: 'مُسْتَشْفَى', verifyMarksAnchored: true },
  { id: 'stress_mutakhassisun', groupId: 'stress_words', text: 'المُتَخَصِّصُونَ', titleEn: 'Mutakhassisun (Shadda+Kasra mkmk)', titleAr: 'المُتَخَصِّصُونَ', verifyMarksAnchored: true },
  { id: 'stress_bismillah', groupId: 'stress_words', text: 'بِسْمِ اللَّهِ', titleEn: 'Bismillah (Shadda+Fatha + Joining)', titleAr: 'بِسْمِ اللَّهِ', verifyMarksAnchored: true },
  { id: 'stress_yuminun', groupId: 'stress_words', text: 'يُؤْمِنُونَ', titleEn: 'Yuminun (Waw Hamza + Marks)', titleAr: 'يُؤْمِنُونَ', verifyMarksAnchored: true },
  { id: 'stress_asdiqauna', groupId: 'stress_words', text: 'أَصْدِقَاؤُنَا', titleEn: 'Asdiqauna (Right-Breakers + Marks)', titleAr: 'أَصْدِقَاؤُنَا', verifyMarksAnchored: true },
  { id: 'stress_quran', groupId: 'stress_words', text: 'قُرْآنٌ', titleEn: 'Quran (Madda + Tanwin)', titleAr: 'قُرْآنٌ', verifyMarksAnchored: true },
] as const;

const LEFT_BREAKING_CHARS = new Set(['ا', 'أ', 'إ', 'آ', 'د', 'ذ', 'ر', 'ز', 'و', 'ؤ', 'ة', 'ى']);

export type ArabicQaStatus = 'pass' | 'warning' | 'missing';

export interface ArabicQaFinding {
  severity: 'warning' | 'missing';
  messageEn: string;
  messageAr: string;
  glyphId?: string;
}

export interface ArabicQaCaseResult {
  spec: ArabicQaTestCaseSpec;
  status: ArabicQaStatus;
  shaped: ArabicShapingPreviewResult;
  findings: ArabicQaFinding[];
  missingGlyphIds: string[];
  missingProductionNames: string[];
  /** Ready-to-render Y-up font-unit paths (base + marks laid out in sequence). */
  previewPaths: string[];
  /** Per-glyph/layer compound SVG `<path>` payloads with normalized winding so counters punch out cleanly. */
  previewGlyphLayers: ResolvedGlyphRenderLayer[];
  previewTotalAdvance: number;
}

export interface ArabicQaSuiteReport {
  cases: ArabicQaCaseResult[];
  counts: {
    total: number;
    pass: number;
    warning: number;
    missing: number;
  };
}

export function runArabicQaSuite(
  project: FontProject,
  cases: readonly ArabicQaTestCaseSpec[] = SENSITIVE_ARABIC_QA_CASES,
): ArabicQaSuiteReport {
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const results: ArabicQaCaseResult[] = [];

  for (const spec of cases) {
    const shaped = shapeArabicTextForPreview(spec.text, project);
    const findings: ArabicQaFinding[] = [];
    const missingGlyphIds: string[] = [];
    const missingProductionNames: string[] = [];
    const previewPaths: string[] = [];
    const previewGlyphLayers: ResolvedGlyphRenderLayer[] = [];

    for (const tok of shaped.tokens) {
      if (tok.kind === 'whitespace') continue;

      if (tok.kind === 'uncovered') {
        missingProductionNames.push(tok.sourceText);
        findings.push({
          severity: 'missing',
          messageEn: `Uncovered character "${tok.sourceText}" (${tok.codePoint}).`,
          messageAr: `المحرف "${tok.sourceText}" (${tok.codePoint}) غير مشمول في التغطية.`,
        });
      } else if (!tok.hasArtwork && tok.glyph?.productionName !== 'space') {
        if (tok.glyph) missingGlyphIds.push(tok.glyph.id);
        missingProductionNames.push(tok.expectedProductionName);
        findings.push({
          severity: 'missing',
          glyphId: tok.glyph?.id,
          messageEn: `Missing outline for "${tok.expectedProductionName}".`,
          messageAr: `ينقص رسم المحرف "${tok.expectedProductionName}".`,
        });
      } else if (tok.glyph && tok.hasArtwork) {
        const resolved = resolveGlyphComposite(tok.glyph, glyphsById);
        previewPaths.push(
          ...transformPathDataAffine(resolved.allFontUnitPaths, {
            offsetX: tok.originX,
            offsetY: 0,
            scaleX: 1,
            scaleY: 1,
          }),
        );
        previewGlyphLayers.push(
          ...resolvePreviewDisplayLayersForComposite(tok.glyph, glyphsById, {
            x: tok.originX,
            y: 0,
          }),
        );
      }

      for (const mk of tok.attachedMarks) {
        if (!mk.hasArtwork) {
          if (mk.glyph) missingGlyphIds.push(mk.glyph.id);
          missingProductionNames.push(mk.glyph?.productionName ?? mk.codePoint);
          findings.push({
            severity: 'missing',
            glyphId: mk.glyph?.id,
            messageEn: `Missing diacritic outline for "${mk.glyph?.productionName ?? mk.codePoint}".`,
            messageAr: `ينقص رسم الحركة "${mk.glyph?.productionName ?? mk.codePoint}".`,
          });
        } else if (mk.glyph) {
          const mkRes = resolveGlyphComposite(mk.glyph, glyphsById);
          const dx = mk.attachmentPreview?.deltaX ?? 0;
          const dy = mk.attachmentPreview?.deltaY ?? 0;
          previewPaths.push(
            ...transformPathDataAffine(mkRes.allFontUnitPaths, {
              offsetX: tok.originX + dx,
              offsetY: dy,
              scaleX: 1,
              scaleY: 1,
            }),
          );
          previewGlyphLayers.push(
            ...resolvePreviewDisplayLayersForComposite(mk.glyph, glyphsById, {
              x: tok.originX + dx,
              y: dy,
            }),
          );
          if (spec.verifyMarksAnchored && !mk.anchored) {
            findings.push({
              severity: 'warning',
              glyphId: mk.glyph.id,
              messageEn: `Diacritic "${mk.glyph.productionName}" is not anchored onto "${tok.expectedProductionName}".`,
              messageAr: `الحركة "${mk.glyph.productionName}" غير مربوطة بمرتكز على "${tok.expectedProductionName}".`,
            });
          }
        }
      }
    }

    // Check mandatory Lam-Alef ligature formation
    if (spec.expectLigature && shaped.stats.ligaturesFormed === 0) {
      findings.push({
        severity: 'warning',
        messageEn: 'Expected mandatory Lam-Alef (rlig) ligature did not form.',
        messageAr: 'لم تتشكل ربطة لام-ألف الإلزامية (rlig) المتوقعة.',
      });
    }

    // Check left-breaking invariant
    if (spec.verifyLeftBreak) {
      for (let i = 0; i < shaped.tokens.length - 1; i += 1) {
        const cur = shaped.tokens[i];
        const next = shaped.tokens[i + 1];
        if (!cur || !next || cur.kind === 'whitespace' || next.kind === 'whitespace') continue;
        if (LEFT_BREAKING_CHARS.has(cur.sourceText)) {
          if (next.targetForm === 'medial' || next.targetForm === 'final') {
            findings.push({
              severity: 'warning',
              glyphId: next.glyph?.id,
              messageEn: `"${next.sourceText}" incorrectly took "${next.targetForm}" form after left-breaking "${cur.sourceText}".`,
              messageAr: `أخذ الحرف "${next.sourceText}" الشكل "${next.targetForm}" بشكل خاطئ بعد الحرف القاطع "${cur.sourceText}".`,
            });
          }
        }
      }
    }

    let status: ArabicQaStatus = 'pass';
    if (findings.some((f) => f.severity === 'missing')) {
      status = 'missing';
    } else if (findings.some((f) => f.severity === 'warning')) {
      status = 'warning';
    }

    results.push({
      spec,
      status,
      shaped,
      findings,
      missingGlyphIds: Array.from(new Set(missingGlyphIds)),
      missingProductionNames: Array.from(new Set(missingProductionNames)),
      previewPaths,
      previewGlyphLayers,
      previewTotalAdvance: shaped.totalAdvanceWidth,
    });
  }

  return {
    cases: results,
    counts: {
      total: results.length,
      pass: results.filter((r) => r.status === 'pass').length,
      warning: results.filter((r) => r.status === 'warning').length,
      missing: results.filter((r) => r.status === 'missing').length,
    },
  };
}
