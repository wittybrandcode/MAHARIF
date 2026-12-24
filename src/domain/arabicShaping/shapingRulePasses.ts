import {
  computeCompoundMarkAttachments,
  type MarkAttachmentPreview,
} from '../anchorEngine';
import type { BidiDirection } from '../bidiRuns';
import { glyphHasResolvedArtwork } from '../componentResolver';
import { STYLISTIC_SET_TAGS } from '../stylisticAlternates';
import type {
  ContextualShapingRule,
  CustomLigatureRule,
  FontProject,
  GlyphDefinition,
  GlyphForm,
  OpenTypeFeatureTag,
  ShapingConfig,
} from '../types';

export { STYLISTIC_SET_TAGS };

export interface ShapedAttachedMark {
  char: string;
  codePoint: string;
  glyph: GlyphDefinition | null;
  hasArtwork: boolean;
  isReady: boolean;
  attachmentPreview: MarkAttachmentPreview | null;
  anchored: boolean;
}

export interface ShapedPreviewToken {
  id: string;
  /** Logical index in the shaped token sequence (stable key for per-token alternate overrides). */
  tokenIndex: number;
  sourceText: string;
  codePoint: string;
  kind: 'glyph' | 'ligature' | 'whitespace' | 'uncovered';
  targetForm: GlyphForm | 'uncovered' | 'whitespace';
  expectedProductionName: string;
  glyph: GlyphDefinition | null;
  /** Canonical non-alternate base glyph for this token (preserved even when swapped to an alternate). */
  baseGlyph: GlyphDefinition | null;
  /** True when the rendered glyph differs from its canonical base glyph (via salt/ssXX/popover swap). */
  isAlternateSwapped: boolean;
  /** True when explicitly chosen via per-token override in Preview. */
  hasExplicitOverride: boolean;
  hasArtwork: boolean;
  isReady: boolean;
  advanceWidth: number;
  /** Kerning adjustment applied between this glyph (right) and the following glyph (left) in RTL order. */
  kernToNext: number;
  /** X origin of this glyph box in the RTL-laid-out specimen line (0 = left edge of line). */
  originX: number;
  /** Resolved BiDi direction for this token (`rtl` for Arabic, `ltr` for Latin/numeral runs). */
  direction?: BidiDirection;
  attachedMarks: ShapedAttachedMark[];
}

export interface ArabicShapingPreviewResult {
  /** Explicitly never claims HarfBuzz verification in Phase 5. */
  previewKind: 'inventory_simulation';
  verifiedByHarfBuzz: false;
  tokens: ShapedPreviewToken[];
  totalAdvanceWidth: number;
  stats: {
    totalRenderable: number;
    artworkReady: number;
    artworkImportedOrReady: number;
    missingArtwork: number;
    uncovered: number;
    ligaturesFormed: number;
    marksAttached: number;
    marksAnchored: number;
  };
}

export interface ShapeArabicPreviewOptions {
  preferAlternates?: boolean;
  /** Optional explicit set/list of active OpenType tags (e.g., `['calt', 'liga', 'dlig', 'ss01', 'swsh', 'jalt', 'cv01', 'rand']`). */
  activeFeatures?: readonly OpenTypeFeatureTag[] | ReadonlySet<string>;
  /** Active OpenType Arabic language system for `locl` preview (`dflt`, `ARA `, `FAR `, `URD `, `SND `, `KSH `). */
  languageTag?: import('../types').ArabicLanguageSystemTag;
  /** When true, skips custom ligature and contextual rules (used by ligature plan resolution). */
  ignoreCustomRules?: boolean;
  /** Per-token alternate glyph overrides (`tokenIndex -> glyph.productionName`) from Preview popover. */
  tokenAlternateOverrides?: Readonly<Record<number, string>>;
}

export interface WorkingToken {
  sourceText: string;
  codePoint: string;
  kind: 'glyph' | 'ligature' | 'whitespace' | 'uncovered';
  targetForm: GlyphForm | 'uncovered' | 'whitespace';
  baseChar: string;
  glyph: GlyphDefinition | null;
  baseGlyph: GlyphDefinition | null;
  hasExplicitOverride?: boolean;
  runIndex: number;
  runDirection: BidiDirection;
  marks: Array<{ char: string; codePoint: string; glyph: GlyphDefinition | null }>;
}

/**
 * Applies LookupType 4 longest-first ligature rules for a given feature tag.
 */
export function applyLigaturePass(
  working: WorkingToken[],
  sc: ShapingConfig,
  byProductionName: ReadonlyMap<string, GlyphDefinition>,
  featureTag: CustomLigatureRule['featureTag'],
): WorkingToken[] {
  const rules = (sc.customLigatures ?? [])
    .filter(
      (r) =>
        r.enabled &&
        r.featureTag === featureTag &&
        r.components.length >= 2 &&
        byProductionName.has(r.replacementGlyphName),
    )
    .sort((a, b) => b.components.length - a.components.length);
  if (rules.length === 0) return working;

  const nextSeq: WorkingToken[] = [];
  let pos = 0;
  while (pos < working.length) {
    const tok = working[pos];
    if (!tok.glyph || tok.kind === 'whitespace' || tok.kind === 'uncovered') {
      nextSeq.push(tok);
      pos += 1;
      continue;
    }

    let matchedRule: CustomLigatureRule | null = null;
    for (const rule of rules) {
      if (pos + rule.components.length > working.length) continue;
      let matches = true;
      for (let k = 0; k < rule.components.length; k += 1) {
        const cand = working[pos + k];
        if (
          !cand.glyph ||
          cand.runIndex !== tok.runIndex ||
          cand.glyph.productionName !== rule.components[k]
        ) {
          matches = false;
          break;
        }
      }
      if (matches) {
        matchedRule = rule;
        break;
      }
    }

    if (matchedRule) {
      const span = working.slice(pos, pos + matchedRule.components.length);
      const replGlyph = byProductionName.get(matchedRule.replacementGlyphName)!;
      nextSeq.push({
        sourceText: span.map((s) => s.sourceText).join(''),
        codePoint: span.map((s) => s.codePoint).join('+'),
        kind: 'ligature',
        targetForm: 'ligature',
        baseChar: replGlyph.baseChar || span[0].baseChar,
        glyph: replGlyph,
        baseGlyph: replGlyph,
        runIndex: tok.runIndex,
        runDirection: tok.runDirection,
        marks: span.flatMap((s) => s.marks),
      });
      pos += matchedRule.components.length;
    } else {
      nextSeq.push(tok);
      pos += 1;
    }
  }
  return nextSeq;
}

/**
 * Applies LookupType 6 contextual substitution pass in left-to-right logical order.
 */
export function applyContextualPass(
  working: WorkingToken[],
  sc: ShapingConfig,
  byProductionName: ReadonlyMap<string, GlyphDefinition>,
  featureTag: ContextualShapingRule['featureTag'],
): WorkingToken[] {
  const rules = (sc.contextualRules ?? [])
    .filter(
      (r) =>
        r.enabled &&
        r.featureTag === featureTag &&
        byProductionName.has(r.replacementGlyphName),
    )
    .sort(
      (a, b) =>
        b.backtrack.length +
        b.lookahead.length -
        (a.backtrack.length + a.lookahead.length),
    );
  if (rules.length === 0) return working;

  const next = [...working];
  for (let pos = 0; pos < next.length; pos += 1) {
    const current = next[pos];
    if (!current.glyph || current.kind === 'whitespace' || current.kind === 'uncovered') {
      continue;
    }

    for (const rule of rules) {
      if (current.glyph.productionName !== rule.targetGlyphName) continue;
      if (pos < rule.backtrack.length || pos + rule.lookahead.length >= next.length) {
        continue;
      }

      let backtrackOk = true;
      for (let b = 0; b < rule.backtrack.length; b += 1) {
        const checkIdx = pos - rule.backtrack.length + b;
        const prevTok = next[checkIdx];
        if (
          !prevTok ||
          prevTok.runIndex !== current.runIndex ||
          prevTok.glyph?.productionName !== rule.backtrack[b]
        ) {
          backtrackOk = false;
          break;
        }
      }
      if (!backtrackOk) continue;

      let lookaheadOk = true;
      for (let l = 0; l < rule.lookahead.length; l += 1) {
        const checkIdx = pos + 1 + l;
        const nextTok = next[checkIdx];
        if (
          !nextTok ||
          nextTok.runIndex !== current.runIndex ||
          nextTok.glyph?.productionName !== rule.lookahead[l]
        ) {
          lookaheadOk = false;
          break;
        }
      }
      if (!lookaheadOk) continue;

      const replGlyph = byProductionName.get(rule.replacementGlyphName)!;
      next[pos] = {
        ...current,
        glyph: replGlyph,
        targetForm: replGlyph.form,
      };
      break;
    }
  }
  return next;
}

export function buildTokensFromWorkingSequence(
  seq: WorkingToken[],
  sc: ShapingConfig,
  project: FontProject,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
): Array<Omit<ShapedPreviewToken, 'originX'> & { runIndex: number; runDirection: BidiDirection }> {
  return seq.map((item, idx) => {
    if (item.kind === 'whitespace') {
      return {
        id: `tok_${idx}`,
        tokenIndex: idx,
        sourceText: item.sourceText,
        codePoint: item.codePoint,
        kind: 'whitespace',
        targetForm: 'whitespace',
        expectedProductionName: 'whitespace',
        glyph: null,
        baseGlyph: null,
        isAlternateSwapped: false,
        hasExplicitOverride: false,
        hasArtwork: false,
        isReady: false,
        advanceWidth: 0,
        kernToNext: 0,
        direction: item.runDirection,
        runIndex: item.runIndex,
        runDirection: item.runDirection,
        attachedMarks: [],
      };
    }

    if (item.kind === 'uncovered') {
      return {
        id: `tok_${idx}`,
        tokenIndex: idx,
        sourceText: item.sourceText,
        codePoint: item.codePoint,
        kind: 'uncovered',
        targetForm: 'uncovered',
        expectedProductionName: item.codePoint,
        glyph: null,
        baseGlyph: null,
        isAlternateSwapped: false,
        hasExplicitOverride: false,
        hasArtwork: false,
        isReady: false,
        advanceWidth: Math.round(project.metrics.defaultAdvanceWidth * 0.7),
        kernToNext: 0,
        direction: item.runDirection,
        runIndex: item.runIndex,
        runDirection: item.runDirection,
        attachedMarks: [],
      };
    }

    const resolvedGlyph = item.glyph;
    const baseGlyph = item.baseGlyph ?? resolvedGlyph;
    const isAlternateSwapped = Boolean(
      resolvedGlyph && baseGlyph && resolvedGlyph.id !== baseGlyph.id,
    );
    const resolvedAttachments = computeCompoundMarkAttachments(
      resolvedGlyph,
      item.marks.map((m) => m.glyph),
      {
        enableMarkToBase: sc.enableMarkToBase,
        enableMarkToMark: sc.enableMarkToMark,
      },
    );
    const attachedMarks: ShapedAttachedMark[] = item.marks.map((mark, markIdx) => {
      const preview = resolvedAttachments[markIdx] ?? null;
      return {
        char: mark.char,
        codePoint: mark.codePoint,
        glyph: mark.glyph,
        hasArtwork: glyphHasResolvedArtwork(mark.glyph, glyphsById),
        isReady: mark.glyph?.status === 'ready',
        attachmentPreview: preview,
        anchored: preview !== null,
      };
    });

    const isSpace = resolvedGlyph?.productionName === 'space';
    const hasGlyphArtwork = glyphHasResolvedArtwork(resolvedGlyph, glyphsById);
    const aw = resolvedGlyph
      ? hasGlyphArtwork || isSpace
        ? resolvedGlyph.metrics.advanceWidth
        : Math.max(360, Math.round(resolvedGlyph.metrics.advanceWidth * 0.85))
      : project.metrics.defaultAdvanceWidth;

    return {
      id: `tok_${idx}`,
      tokenIndex: idx,
      sourceText: item.sourceText,
      codePoint: item.codePoint,
      kind: item.kind,
      targetForm: item.targetForm,
      expectedProductionName: resolvedGlyph?.productionName ?? item.codePoint,
      glyph: resolvedGlyph,
      baseGlyph,
      isAlternateSwapped,
      hasExplicitOverride: Boolean(item.hasExplicitOverride),
      hasArtwork: hasGlyphArtwork,
      isReady: resolvedGlyph?.status === 'ready',
      advanceWidth: aw,
      kernToNext: 0,
      direction: item.runDirection,
      runIndex: item.runIndex,
      runDirection: item.runDirection,
      attachedMarks,
    };
  });
}
