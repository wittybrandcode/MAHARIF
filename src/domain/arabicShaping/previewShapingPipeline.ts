import { splitIntoBidiRuns, type BidiDirection } from '../bidiRuns';
import { buildGlyphLookupMap } from '../componentResolver';
import type {
  FontProject,
  GlyphDefinition,
  GlyphForm,
  StylisticSetTag,
} from '../types';
import {
  layoutTokensWithKerningAndBidi,
  summarizePreviewStats,
} from './shapingBidiLayout';
import { parseCustomFea } from '../shaping/customFeaParser';
import { applyCustomFeaFeaturePass } from './customFeaPreviewPass';
import {
  STYLISTIC_SET_TAGS,
  applyContextualPass,
  applyLigaturePass,
  buildTokensFromWorkingSequence,
  type ArabicShapingPreviewResult,
  type ShapeArabicPreviewOptions,
  type WorkingToken,
} from './shapingRulePasses';

const LAM_CHAR = 'ل';
const ALEF_LIGATURE_SECOND_CHARS: Record<string, string> = {
  'ا': 'lam_alef',
  'آ': 'lam_alefMadda',
  'أ': 'lam_alefHamzaAbove',
  'إ': 'lam_alefHamzaBelow',
};

function codePointTag(ch: string): string {
  const hex = ch.codePointAt(0)?.toString(16).toUpperCase().padStart(4, '0') ?? '0000';
  return `U+${hex}`;
}

interface RawLogicalUnit {
  sourceText: string;
  codePoint: string;
  kind: 'base' | 'ligature' | 'whitespace' | 'uncovered';
  joiningType: GlyphDefinition['joiningType'] | 'none';
  ligatureBaseName?: string;
  nominalGlyph: GlyphDefinition | null;
  runIndex: number;
  runDirection: BidiDirection;
  marks: Array<{ char: string; codePoint: string; glyph: GlyphDefinition | null }>;
}

/**
 * Shapes an Arabic string using Unicode Arabic joining rules + project ShapingConfig
 * (including `isol/init/medi/fina`, `rlig`, `calt`, `liga`, `dlig`, `ss01`..`ss05`, and `salt`)
 * against the project's live glyph slots and mark anchors.
 */
export function shapeArabicTextForPreview(
  text: string,
  project: FontProject,
  options?: ShapeArabicPreviewOptions,
): ArabicShapingPreviewResult {
  const sc = project.shapingConfig;
  const activeSet = options?.activeFeatures
    ? options.activeFeatures instanceof Set
      ? options.activeFeatures
      : new Set<string>(options.activeFeatures)
    : null;

  const isCaltActive =
    (sc.enableContextualAlternates ?? true) && (activeSet ? activeSet.has('calt') : true);
  const isLigaActive = activeSet ? activeSet.has('liga') : true;
  const isDligActive =
    (sc.enableDiscretionaryLigatures ?? true) && (activeSet ? activeSet.has('dlig') : false);
  const preferAlternates =
    Boolean(sc.enableStylisticAlternates) &&
    Boolean(options?.preferAlternates || activeSet?.has('salt'));
  const activeStylisticSets = new Set<StylisticSetTag>(
    STYLISTIC_SET_TAGS.filter((tag) => activeSet?.has(tag)),
  );

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const nominalByChar = new Map<string, GlyphDefinition>();
  const formLookup = new Map<string, GlyphDefinition>();
  const saltAlternateLookup = new Map<string, GlyphDefinition>();
  const ssAlternateLookup = new Map<string, GlyphDefinition>();
  const byProductionName = new Map<string, GlyphDefinition>();

  const contextualSsReplacements = new Set<string>();
  for (const ctxRule of sc.contextualRules ?? []) {
    if (ctxRule.enabled && ctxRule.featureTag.startsWith('ss')) {
      contextualSsReplacements.add(`${ctxRule.featureTag}|${ctxRule.replacementGlyphName}`);
    }
  }

  for (const glyph of project.glyphs) {
    byProductionName.set(glyph.productionName, glyph);
    if (glyph.category === 'alternates' && glyph.unicode === null) {
      if (
        glyph.openTypeFeature === 'ss01' ||
        glyph.openTypeFeature === 'ss02' ||
        glyph.openTypeFeature === 'ss03' ||
        glyph.openTypeFeature === 'ss04' ||
        glyph.openTypeFeature === 'ss05'
      ) {
        if (!contextualSsReplacements.has(`${glyph.openTypeFeature}|${glyph.productionName}`)) {
          ssAlternateLookup.set(
            `${glyph.openTypeFeature}|${glyph.baseChar}|${glyph.form}`,
            glyph,
          );
        }
      } else if (!glyph.openTypeFeature || glyph.openTypeFeature === 'salt') {
        saltAlternateLookup.set(`${glyph.baseChar}|${glyph.form}`, glyph);
      }
      continue;
    }
    if (glyph.unicode !== null && glyph.baseChar) {
      nominalByChar.set(glyph.baseChar, glyph);
    }
    if (glyph.baseChar && glyph.category !== 'ligatures') {
      formLookup.set(`${glyph.baseChar}|${glyph.form}`, glyph);
    }
  }

  const bidiRuns = splitIntoBidiRuns(text, 'rtl');
  const units: RawLogicalUnit[] = [];

  const isMarkChar = (ch: string): boolean => {
    const g = nominalByChar.get(ch);
    return Boolean(g && g.joiningType === 'transparent');
  };

  for (let runIndex = 0; runIndex < bidiRuns.length; runIndex += 1) {
    const run = bidiRuns[runIndex];
    const chars = Array.from(run.text);
    let i = 0;
    while (i < chars.length) {
      const ch = chars[i];
      const cp = codePointTag(ch);

      if (ch === '\n' || ch === '\r' || ch === '\t') {
        units.push({
          sourceText: ch,
          codePoint: cp,
          kind: 'whitespace',
          joiningType: 'none',
          nominalGlyph: null,
          runIndex,
          runDirection: run.direction,
          marks: [],
        });
        i += 1;
        continue;
      }

      // Unicode Zero-Width Joiner (U+200D) and Zero-Width Non-Joiner (U+200C)
      if (ch === '\u200D' || ch === '\u200C') {
        units.push({
          sourceText: ch,
          codePoint: cp,
          kind: 'whitespace',
          joiningType: ch === '\u200D' ? 'join_causing' : 'non_joining',
          nominalGlyph: null,
          runIndex,
          runDirection: run.direction,
          marks: [],
        });
        i += 1;
        continue;
      }

      const nominal = nominalByChar.get(ch) ?? null;

      // Attach transparent mark to the preceding logical unit (or emit standalone if at start)
      if (nominal && nominal.joiningType === 'transparent') {
        const prev = units[units.length - 1];
        if (prev && prev.runIndex === runIndex && (prev.kind === 'base' || prev.kind === 'ligature')) {
          prev.marks.push({ char: ch, codePoint: cp, glyph: nominal });
          i += 1;
          continue;
        }
        units.push({
          sourceText: ch,
          codePoint: cp,
          kind: 'base',
          joiningType: 'transparent',
          nominalGlyph: nominal,
          runIndex,
          runDirection: run.direction,
          marks: [],
        });
        i += 1;
        continue;
      }

      // Check Mandatory Lam-Alef ligature (allowing intervening transparent marks on Lam)
      if (sc.enableMandatoryLamAlef && ch === LAM_CHAR) {
        let lookahead = i + 1;
        const interveningMarks: Array<{ char: string; codePoint: string; glyph: GlyphDefinition | null }> = [];
        while (lookahead < chars.length && isMarkChar(chars[lookahead])) {
          const mc = chars[lookahead];
          interveningMarks.push({
            char: mc,
            codePoint: codePointTag(mc),
            glyph: nominalByChar.get(mc) ?? null,
          });
          lookahead += 1;
        }

        const secondChar = lookahead < chars.length ? chars[lookahead] : '';
        const ligBaseName = ALEF_LIGATURE_SECOND_CHARS[secondChar];
        if (ligBaseName && byProductionName.has(ligBaseName)) {
          units.push({
            sourceText: `${ch}${secondChar}`,
            codePoint: `${cp}+${codePointTag(secondChar)}`,
            kind: 'ligature',
            joiningType: 'ligature',
            ligatureBaseName: ligBaseName,
            nominalGlyph: byProductionName.get(ligBaseName) ?? null,
            runIndex,
            runDirection: run.direction,
            marks: interveningMarks,
          });
          i = lookahead + 1;
          continue;
        }
      }

      if (!nominal) {
        units.push({
          sourceText: ch,
          codePoint: cp,
          kind: 'uncovered',
          joiningType: 'none',
          nominalGlyph: null,
          runIndex,
          runDirection: run.direction,
          marks: [],
        });
        i += 1;
        continue;
      }

      units.push({
        sourceText: ch,
        codePoint: cp,
        kind: 'base',
        joiningType: nominal.joiningType,
        nominalGlyph: nominal,
        runIndex,
        runDirection: run.direction,
        marks: [],
      });
      i += 1;
    }
  }

  // Step 1: Positional Arabic Joining (`isol` / `init` / `medi` / `fina`) + `rlig` Lam-Alef
  const canJoinLeft = (unit: RawLogicalUnit | undefined, currentRunIndex: number): boolean =>
    Boolean(
      unit &&
        unit.runIndex === currentRunIndex &&
        (unit.joiningType === 'dual' || unit.joiningType === 'join_causing'),
    );

  const canJoinRight = (unit: RawLogicalUnit | undefined, currentRunIndex: number): boolean =>
    Boolean(
      unit &&
        unit.runIndex === currentRunIndex &&
        (unit.joiningType === 'dual' ||
          unit.joiningType === 'right' ||
          unit.joiningType === 'join_causing' ||
          unit.joiningType === 'ligature'),
    );

  let working: WorkingToken[] = units.map((unit, idx) => {
    const prevUnit = idx > 0 ? units[idx - 1] : undefined;
    const nextUnit = idx + 1 < units.length ? units[idx + 1] : undefined;

    if (unit.kind === 'whitespace') {
      return {
        sourceText: unit.sourceText,
        codePoint: unit.codePoint,
        kind: 'whitespace',
        targetForm: 'whitespace',
        baseChar: '',
        glyph: null,
        runIndex: unit.runIndex,
        runDirection: unit.runDirection,
        marks: [],
      };
    }

    if (unit.kind === 'uncovered') {
      return {
        sourceText: unit.sourceText,
        codePoint: unit.codePoint,
        kind: 'uncovered',
        targetForm: 'uncovered',
        baseChar: '',
        glyph: null,
        runIndex: unit.runIndex,
        runDirection: unit.runDirection,
        marks: [],
      };
    }

    const prevJoins = sc.enablePositionalForms && canJoinLeft(prevUnit, unit.runIndex);
    const nextJoins = sc.enablePositionalForms && canJoinRight(nextUnit, unit.runIndex);

    let resolvedGlyph: GlyphDefinition | null = unit.nominalGlyph;
    let targetForm: GlyphForm = unit.nominalGlyph?.form ?? 'isolated';

    if (unit.kind === 'ligature' && unit.ligatureBaseName) {
      targetForm = prevJoins ? 'final' : 'ligature';
      const candidateName = prevJoins ? `${unit.ligatureBaseName}.fina` : unit.ligatureBaseName;
      resolvedGlyph =
        byProductionName.get(candidateName) ?? byProductionName.get(unit.ligatureBaseName) ?? null;
    } else if (unit.joiningType === 'dual') {
      if (prevJoins && nextJoins) targetForm = 'medial';
      else if (!prevJoins && nextJoins) targetForm = 'initial';
      else if (prevJoins && !nextJoins) targetForm = 'final';
      else targetForm = 'isolated';

      resolvedGlyph = formLookup.get(`${unit.sourceText}|${targetForm}`) ?? unit.nominalGlyph;
    } else if (unit.joiningType === 'right') {
      targetForm = prevJoins ? 'final' : 'isolated';
      resolvedGlyph = formLookup.get(`${unit.sourceText}|${targetForm}`) ?? unit.nominalGlyph;
    }

    return {
      sourceText: unit.sourceText,
      codePoint: unit.codePoint,
      kind: unit.kind === 'ligature' ? 'ligature' : 'glyph',
      targetForm,
      baseChar: unit.sourceText,
      glyph: resolvedGlyph,
      runIndex: unit.runIndex,
      runDirection: unit.runDirection,
      marks: [...unit.marks],
    };
  });

  // Step 2..7: Exact Arabic OpenType GSUB execution order matching buildAdvancedGsubTable()
  const parsedCustomFea =
    !options?.ignoreCustomRules &&
    sc.enableCustomFea !== false &&
    sc.customFeaCode?.trim()
      ? parseCustomFea(sc.customFeaCode)
      : null;

  if (!options?.ignoreCustomRules) {
    working = applyLigaturePass(working, sc, byProductionName, 'rlig');
    working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, 'rlig');

    if (isCaltActive) {
      working = applyContextualPass(working, sc, byProductionName, 'calt');
      working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, 'calt');
    }
    if (isLigaActive) {
      working = applyLigaturePass(working, sc, byProductionName, 'liga');
      working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, 'liga');
    }
    if (isDligActive) {
      working = applyLigaturePass(working, sc, byProductionName, 'dlig');
      working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, 'dlig');
    }
  }

  for (const ssTag of STYLISTIC_SET_TAGS) {
    if (!activeStylisticSets.has(ssTag)) continue;
    if (!options?.ignoreCustomRules) {
      working = applyContextualPass(working, sc, byProductionName, ssTag);
      working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, ssTag);
    }
    working = working.map((tok) => {
      if (!tok.glyph || tok.kind === 'whitespace' || tok.kind === 'uncovered') return tok;
      const alt = ssAlternateLookup.get(`${ssTag}|${tok.baseChar}|${tok.targetForm}`);
      return alt ? { ...tok, glyph: alt } : tok;
    });
  }

  if (preferAlternates) {
    working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, 'salt');
    working = working.map((tok) => {
      if (!tok.glyph || tok.kind === 'whitespace' || tok.kind === 'uncovered') return tok;
      const alt = saltAlternateLookup.get(`${tok.baseChar}|${tok.targetForm}`);
      return alt ? { ...tok, glyph: alt } : tok;
    });
  }

  const tokensWithoutX = buildTokensFromWorkingSequence(working, sc, project, glyphsById);
  const { tokens, totalAdvanceWidth } = layoutTokensWithKerningAndBidi(tokensWithoutX, project);
  const stats = summarizePreviewStats(tokens);

  return {
    previewKind: 'inventory_simulation',
    verifiedByHarfBuzz: false,
    tokens,
    totalAdvanceWidth,
    stats,
  };
}
