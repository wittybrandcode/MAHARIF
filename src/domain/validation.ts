import type { FontProject, GlyphDefinition, ValidationIssue, ValidationProfileId } from './types';
import {
  evaluateProjectReadiness,
  type EvaluateReadinessOptions,
} from './validation/readinessEngine';

export {
  evaluateProjectReadiness,
  mapCategoryToPillar,
  type EvaluateReadinessOptions,
} from './validation/readinessEngine';
export {
  analyzeGlyphGeometry,
  insertMissingExtremaOnPaths,
  removeMicroContoursFromPaths,
  type GlyphGeometryReport,
} from './validation/geometryInspector';
export {
  applyTargetedValidationFix,
  type TargetedValidationFixResult,
} from './validation/targetedFixes';
export {
  auditCompiledSfntTables,
  runBinaryAndHarfBuzzSmokeAudit,
  runVariableFontSmokeAudit,
  type HarfBuzzShaperFn,
  type VariableHarfBuzzShaperFn,
} from './validation/binarySmokeAudit';
export {
  buildValidationReportJson,
  buildValidationReportMarkdown,
} from './validation/reportExporter';
export type {
  BinarySmokeCheckItem,
  BinarySmokeReport,
  ProjectReadinessReport,
  ReadinessGrade,
  ReadinessPillarId,
  ReadinessPillarSummary,
  ValidationIssueGroup,
} from './validation/types';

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
 * joining-aware Arabic rules, outline geometry, anchors, and slot readiness.
 * Backwards-compatible wrapper over `evaluateProjectReadiness`.
 */
export function validateProject(
  project: FontProject,
  locale: 'en' | 'ar' = 'en',
  profile?: ValidationProfileId,
): ValidationIssue[] {
  const opts: EvaluateReadinessOptions = { locale, profile };
  return evaluateProjectReadiness(project, opts).activeIssues;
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
