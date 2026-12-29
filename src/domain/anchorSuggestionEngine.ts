import {
  createRecommendedAnchor,
  getRecommendedAnchorClasses,
} from './anchorEngine';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from './componentResolver';
import type {
  Anchor,
  AnchorClass,
  FontMetrics,
  FontProject,
  GlyphDefinition,
} from './types';

export interface AnchorSuggestionOptions {
  /** Only suggest anchors for glyphs that already have drawn vector outlines/components. */
  outlinedOnly?: boolean;
  /** Also suggest cursive GPOS `entry` / `exit` anchors on connecting `.init`, `.medi`, `.fina` forms. */
  includeCursive?: boolean;
}

export interface GlyphAnchorSuggestionItem {
  glyphId: string;
  productionName: string;
  arabicName: string;
  transliteration: string;
  referenceDisplay: string;
  form: GlyphDefinition['form'];
  hasArtwork: boolean;
  existingAnchorsCount: number;
  /** Only the NEW anchor points being proposed (never overwrites existing user anchors). */
  newAnchors: Anchor[];
  /** Complete merged anchors array ready for direct commit. */
  mergedAnchors: Anchor[];
  reasonEn: string;
  reasonAr: string;
}

export interface AnchorSuggestionPlan {
  items: GlyphAnchorSuggestionItem[];
  totalGlyphsMissing: number;
  outlinedMissingCount: number;
  totalAnchorsToAdd: number;
  includeCursive: boolean;
}

/**
 * Resolves the full recommended anchor class set for a glyph, optionally including
 * RTL cursive joining anchors (`entry` on right, `exit` on left) for connected forms.
 */
export function getSuggestedAnchorClassesForGlyph(
  glyph: GlyphDefinition,
  includeCursive = false,
): AnchorClass[] {
  const baseClasses = getRecommendedAnchorClasses(glyph);
  if (!includeCursive) return baseClasses;

  const classes: AnchorClass[] = [...baseClasses];
  if (
    glyph.category === 'arabic_letters' ||
    glyph.category === 'hamza_forms' ||
    glyph.category === 'ligatures'
  ) {
    if (glyph.form === 'initial' && glyph.joiningType === 'dual') {
      if (!classes.includes('exit')) classes.push('exit');
    } else if (glyph.form === 'medial' && glyph.joiningType === 'dual') {
      if (!classes.includes('entry')) classes.push('entry');
      if (!classes.includes('exit')) classes.push('exit');
    } else if (
      glyph.form === 'final' &&
      (glyph.joiningType === 'dual' || glyph.joiningType === 'right')
    ) {
      if (!classes.includes('entry')) classes.push('entry');
    }
  }
  return classes;
}

/**
 * Builds only the missing suggested anchors for a single glyph, preserving all existing anchors.
 */
export function suggestMissingAnchorsForGlyph(
  glyph: GlyphDefinition,
  fontMetrics: FontMetrics,
  glyphsById?: ReadonlyMap<string, GlyphDefinition>,
  includeCursive = false,
): { newAnchors: Anchor[]; mergedAnchors: Anchor[] } {
  const desired = getSuggestedAnchorClassesForGlyph(glyph, includeCursive);
  const existingClasses = new Set(glyph.anchors.map((a) => a.anchorClass));
  const mergedAnchors = [...glyph.anchors];
  const newAnchors: Anchor[] = [];

  for (const cls of desired) {
    if (existingClasses.has(cls)) continue;
    const created = createRecommendedAnchor(
      glyph,
      cls,
      fontMetrics,
      mergedAnchors,
      undefined,
      glyphsById,
    );
    mergedAnchors.push(created);
    newAnchors.push(created);
    existingClasses.add(cls);
  }

  return { newAnchors, mergedAnchors };
}

/**
 * Scans the entire project and generates an inspectable Auto-Anchor Suggestion Plan
 * for every glyph that is missing recommended GPOS `mark`, `mkmk`, or `curs` anchors.
 */
export function buildAnchorSuggestionPlan(
  project: FontProject,
  options: AnchorSuggestionOptions = {},
): AnchorSuggestionPlan {
  const outlinedOnly = options.outlinedOnly ?? false;
  const includeCursive = options.includeCursive ?? false;
  const glyphsById = buildGlyphLookupMap(project.glyphs);

  const items: GlyphAnchorSuggestionItem[] = [];
  let outlinedMissingCount = 0;
  let totalAnchorsToAdd = 0;

  for (const glyph of project.glyphs) {
    const hasArtwork = glyphHasResolvedArtwork(glyph, glyphsById);
    const { newAnchors, mergedAnchors } = suggestMissingAnchorsForGlyph(
      glyph,
      project.metrics,
      glyphsById,
      includeCursive,
    );
    if (newAnchors.length === 0) continue;

    if (hasArtwork) {
      outlinedMissingCount += 1;
    }
    if (outlinedOnly && !hasArtwork) {
      continue;
    }

    totalAnchorsToAdd += newAnchors.length;
    const isMark = glyph.category === 'diacritics' || glyph.form === 'mark';
    const hasCursiveNew = newAnchors.some(
      (a) => a.anchorClass === 'entry' || a.anchorClass === 'exit',
    );

    const reasonEn = isMark
      ? 'Mark & mkmk stacking anchors'
      : hasCursiveNew
        ? 'Mark zones + cursive join anchors'
        : hasArtwork
          ? 'Centered from outline ink bounds'
          : 'Centered from advance width & mark zones';

    const reasonAr = isMark
      ? 'مرتكزات التشكيل وتراكب الحركات (mkmk)'
      : hasCursiveNew
        ? 'نطاقات التشكيل + مرتكزات الوصل (curs)'
        : hasArtwork
          ? 'محسوبة بدقة من حدود رسم الحرف'
          : 'مرتكزة على عرض الحرف ونطاقات التشكيل';

    items.push({
      glyphId: glyph.id,
      productionName: glyph.productionName,
      arabicName: glyph.arabicName,
      transliteration: glyph.transliteration,
      referenceDisplay: glyph.referenceDisplay,
      form: glyph.form,
      hasArtwork,
      existingAnchorsCount: glyph.anchors.length,
      newAnchors,
      mergedAnchors,
      reasonEn,
      reasonAr,
    });
  }

  return {
    items,
    totalGlyphsMissing: items.length,
    outlinedMissingCount,
    totalAnchorsToAdd,
    includeCursive,
  };
}

/**
 * Converts an AnchorSuggestionPlan (or a selected subset of glyphIds) into atomic
 * batch anchor updates compatible with `onBatchUpdateGlyphAnchors` & 1-step Undo.
 */
export function buildAnchorSuggestionBatchUpdates(
  plan: AnchorSuggestionPlan,
  selectedGlyphIds?: ReadonlySet<string>,
): Array<{ glyphId: string; anchors: Anchor[] }> {
  return plan.items
    .filter((item) => !selectedGlyphIds || selectedGlyphIds.has(item.glyphId))
    .map((item) => ({
      glyphId: item.glyphId,
      anchors: item.mergedAnchors,
    }));
}
