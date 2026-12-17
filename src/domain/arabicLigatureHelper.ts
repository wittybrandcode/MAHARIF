import { shapeArabicTextForPreview } from './arabicShapingEngine';
import type { FontProject } from './types';

export interface ResolvedArabicLigaturePlan {
  ok: boolean;
  arabicInput: string;
  componentGlyphNames: string[];
  suggestedProductionName: string;
  errorEn?: string;
  errorAr?: string;
}

/**
 * Resolves a plain Arabic string (e.g. "لم", "لله", "بر", "صلى") into its exact
 * positional OpenType glyph component sequence (e.g. `['lam.init', 'meem.fina']`)
 * and suggests a clean Latin production name, using MAHARIF's existing Arabic shaper.
 */
export function resolveArabicTextToLigaturePlan(
  arabicText: string,
  project: FontProject,
): ResolvedArabicLigaturePlan {
  const trimmed = arabicText.trim().replace(/\s+/g, '');
  if (!trimmed) {
    return {
      ok: false,
      arabicInput: trimmed,
      componentGlyphNames: [],
      suggestedProductionName: '',
      errorEn: 'Enter 2 to 4 Arabic letters (e.g. لم or لله).',
      errorAr: 'أدخل من حرفين إلى 4 حروف عربية (مثل: لم أو لله).',
    };
  }

  // Strip combining Tashkeel marks so ligature sequences target base letters cleanly
  const baseCharsOnly = trimmed.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');
  const shaped = shapeArabicTextForPreview(baseCharsOnly, project, {
    activeFeatures: [],
    preferAlternates: false,
    ignoreCustomRules: true,
  });

  const glyphNames: string[] = [];
  for (const token of shaped.tokens) {
    if (token.kind === 'whitespace') continue;
    if (token.glyph) {
      glyphNames.push(token.glyph.productionName);
    }
  }

  if (glyphNames.length < 2 || glyphNames.length > 4) {
    return {
      ok: false,
      arabicInput: trimmed,
      componentGlyphNames: glyphNames,
      suggestedProductionName: '',
      errorEn:
        glyphNames.length < 2
          ? 'Enter at least 2 Arabic letters that exist in this font inventory.'
          : 'Custom ligatures support between 2 and 4 letters.',
      errorAr:
        glyphNames.length < 2
          ? 'أدخل حرفين عربيين على الأقل موجودين في مخزون الخط.'
          : 'التراكيب المخصصة تدعم من حرفين إلى 4 حروف فقط.',
    };
  }

  const baseSlug = glyphNames
    .map((name) => name.split('.')[0])
    .join('_')
    .replace(/[^A-Za-z0-9_]+/g, '');

  const existingNames = new Set(project.glyphs.map((g) => g.productionName));
  let suggested = `${baseSlug || 'custom'}.liga`;
  let suffix = 2;
  while (existingNames.has(suggested)) {
    suggested = `${baseSlug || 'custom'}_${suffix}.liga`;
    suffix += 1;
  }

  return {
    ok: true,
    arabicInput: baseCharsOnly,
    componentGlyphNames: glyphNames,
    suggestedProductionName: suggested,
  };
}
