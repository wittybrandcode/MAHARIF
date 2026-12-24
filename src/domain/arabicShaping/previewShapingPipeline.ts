import { splitIntoBidiRuns, type BidiDirection } from '../bidiRuns';
import { buildGlyphLookupMap } from '../componentResolver';
import {
  CHARACTER_VARIANT_TAGS,
  DECORATIVE_ALTERNATE_FEATURES,
  isCharacterVariantTag,
  isDecorativeAlternateTag,
  isStylisticSetTag,
} from '../stylisticAlternates';
import type {
  ArabicLanguageSystemTag,
  CharacterVariantTag,
  DecorativeAlternateTag,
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

function applyLocalizationPass(
  working: WorkingToken[],
  project: FontProject,
  byProductionName: ReadonlyMap<string, GlyphDefinition>,
  languageTag: ArabicLanguageSystemTag,
): WorkingToken[] {
  const sc = project.shapingConfig;
  if (sc.enableLocalization === false) return working;
  const rules = (sc.localizationRules ?? []).filter(
    (r) =>
      r.enabled &&
      (r.languageTag === 'dflt' || r.languageTag === languageTag) &&
      byProductionName.has(r.replacementGlyphName),
  );
  if (rules.length === 0) return working;

  // Language-specific rules override `dflt` rules for the same target
  const map = new Map<string, GlyphDefinition>();
  for (const r of rules) {
    if (r.languageTag === 'dflt') {
      map.set(r.targetGlyphName, byProductionName.get(r.replacementGlyphName)!);
    }
  }
  for (const r of rules) {
    if (r.languageTag === languageTag && languageTag !== 'dflt') {
      map.set(r.targetGlyphName, byProductionName.get(r.replacementGlyphName)!);
    }
  }
  if (map.size === 0) return working;

  return working.map((tok) => {
    if (!tok.glyph || tok.kind === 'whitespace' || tok.kind === 'uncovered') return tok;
    const repl = map.get(tok.glyph.productionName);
    if (!repl) return tok;
    return {
      ...tok,
      glyph: repl,
    };
  });
}

function applyCompositionPass(
  working: WorkingToken[],
  project: FontProject,
  byProductionName: ReadonlyMap<string, GlyphDefinition>,
): WorkingToken[] {
  const sc = project.shapingConfig;
  if (sc.enableGlyphComposition === false) return working;
  const rules = (sc.compositionRules ?? []).filter((r) => r.enabled);
  if (rules.length === 0) return working;

  let current = working;

  // 1. Decompose (`1 -> N`, LookupType 2)
  const decomposeRules = rules.filter(
    (r) =>
      r.mode === 'decompose' &&
      r.inputGlyphNames.length === 1 &&
      r.outputGlyphNames.length >= 2 &&
      r.outputGlyphNames.every((name) => byProductionName.has(name)),
  );
  if (decomposeRules.length > 0) {
    const decompByTarget = new Map(
      decomposeRules.map((r) => [r.inputGlyphNames[0], r.outputGlyphNames]),
    );
    const expanded: WorkingToken[] = [];
    for (const tok of current) {
      if (!tok.glyph || tok.kind === 'whitespace' || tok.kind === 'uncovered') {
        expanded.push(tok);
        continue;
      }
      const seqNames = decompByTarget.get(tok.glyph.productionName);
      if (!seqNames) {
        expanded.push(tok);
        continue;
      }
      const resolvedGlyphs = seqNames.map((n) => byProductionName.get(n)!);
      const baseParts: GlyphDefinition[] = [];
      const markParts: Array<{ char: string; codePoint: string; glyph: GlyphDefinition | null }> = [];
      for (const g of resolvedGlyphs) {
        if (g.joiningType === 'transparent' || g.form === 'mark') {
          markParts.push({
            char: g.baseChar || tok.sourceText,
            codePoint: g.unicode ?? tok.codePoint,
            glyph: g,
          });
        } else {
          baseParts.push(g);
        }
      }
      if (baseParts.length === 0) {
        expanded.push(tok);
      } else {
        baseParts.forEach((part, idx) => {
          expanded.push({
            ...tok,
            glyph: part,
            baseGlyph: part,
            targetForm: part.form,
            marks: idx === baseParts.length - 1 ? [...markParts, ...tok.marks] : [],
          });
        });
      }
    }
    current = expanded;
  }

  // 2. Compose (`N -> 1` or `1 -> 1`, LookupType 4 / 1)
  const composeRules = rules
    .filter(
      (r) =>
        r.mode === 'compose' &&
        r.outputGlyphNames.length === 1 &&
        byProductionName.has(r.outputGlyphNames[0]),
    )
    .sort((a, b) => b.inputGlyphNames.length - a.inputGlyphNames.length);

  if (composeRules.length > 0) {
    const nextSeq: WorkingToken[] = [];
    let pos = 0;
    while (pos < current.length) {
      const tok = current[pos];
      if (!tok.glyph || tok.kind === 'whitespace' || tok.kind === 'uncovered') {
        nextSeq.push(tok);
        pos += 1;
        continue;
      }

      // Check base + attached mark composition (e.g., [base, mark] -> composed) first
      let matchedBaseMark = false;
      if (tok.marks.length > 0) {
        for (const rule of composeRules) {
          if (rule.inputGlyphNames.length < 2) continue;
          if (rule.inputGlyphNames[0] !== tok.glyph.productionName) continue;
          const neededMarks = rule.inputGlyphNames.slice(1);
          if (tok.marks.length >= neededMarks.length) {
            const marksMatch = neededMarks.every(
              (mName, idx) => tok.marks[idx]?.glyph?.productionName === mName,
            );
            if (marksMatch) {
              const repl = byProductionName.get(rule.outputGlyphNames[0])!;
              nextSeq.push({
                ...tok,
                glyph: repl,
                baseGlyph: repl,
                targetForm: repl.form,
                marks: tok.marks.slice(neededMarks.length),
              });
              matchedBaseMark = true;
              break;
            }
          }
        }
      }
      if (matchedBaseMark) {
        pos += 1;
        continue;
      }

      // Check adjacent base token composition (`N -> 1` or `1 -> 1`)
      let matchedRule = null;
      for (const rule of composeRules) {
        if (pos + rule.inputGlyphNames.length > current.length) continue;
        const ok = rule.inputGlyphNames.every((name, offset) => {
          const cand = current[pos + offset];
          return (
            cand.glyph &&
            cand.runIndex === tok.runIndex &&
            cand.glyph.productionName === name
          );
        });
        if (ok) {
          matchedRule = rule;
          break;
        }
      }

      if (matchedRule) {
        const span = current.slice(pos, pos + matchedRule.inputGlyphNames.length);
        const repl = byProductionName.get(matchedRule.outputGlyphNames[0])!;
        nextSeq.push({
          sourceText: span.map((s) => s.sourceText).join(''),
          codePoint: span.map((s) => s.codePoint).join('+'),
          kind: span.length > 1 ? 'ligature' : tok.kind,
          targetForm: repl.form,
          baseChar: repl.baseChar || span[0].baseChar,
          glyph: repl,
          baseGlyph: repl,
          runIndex: tok.runIndex,
          runDirection: tok.runDirection,
          marks: span.flatMap((s) => s.marks),
        });
        pos += matchedRule.inputGlyphNames.length;
      } else {
        nextSeq.push(tok);
        pos += 1;
      }
    }
    current = nextSeq;
  }

  return current;
}

/**
 * Shapes an Arabic string using Unicode Arabic joining rules + full 100% Arabic OpenType
 * ShapingConfig (`locl`, `ccmp`, `isol/init/medi/fina`, `rlig`, `calt`, `clig`, `liga`, `dlig`,
 * `cswh`, `swsh`, `titl`, `jalt`, `ornm`, `ss01`..`ss20`, `cv01`..`cv99`, `salt`, `rand`)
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
  const languageTag: ArabicLanguageSystemTag = options?.languageTag ?? 'dflt';

  const isCaltActive =
    (sc.enableContextualAlternates ?? true) && (activeSet ? activeSet.has('calt') : true);
  const isCligActive = activeSet ? activeSet.has('clig') : true;
  const isLigaActive = activeSet ? activeSet.has('liga') : true;
  const isDligActive =
    (sc.enableDiscretionaryLigatures ?? true) && (activeSet ? activeSet.has('dlig') : false);
  const isCswhActive = activeSet ? activeSet.has('cswh') : false;
  const preferAlternates =
    Boolean(sc.enableStylisticAlternates) &&
    Boolean(options?.preferAlternates || activeSet?.has('salt'));
  const isRandActive = Boolean(activeSet?.has('rand'));
  const activeDecorative = new Set<DecorativeAlternateTag>(
    DECORATIVE_ALTERNATE_FEATURES.filter((tag) => tag !== 'rand' && activeSet?.has(tag)),
  );
  const activeStylisticSets = new Set<StylisticSetTag>(
    STYLISTIC_SET_TAGS.filter((tag) => activeSet?.has(tag)),
  );
  const activeCharVariants = new Set<CharacterVariantTag>(
    CHARACTER_VARIANT_TAGS.filter((tag) => activeSet?.has(tag)),
  );

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const nominalByChar = new Map<string, GlyphDefinition>();
  const formLookup = new Map<string, GlyphDefinition>();
  const saltAlternateLookup = new Map<string, GlyphDefinition>();
  const featureAlternateLookup = new Map<string, GlyphDefinition>();
  const randPoolLookup = new Map<string, GlyphDefinition[]>();
  const byProductionName = new Map<string, GlyphDefinition>();

  const contextualFeatureReplacements = new Set<string>();
  for (const ctxRule of sc.contextualRules ?? []) {
    if (
      ctxRule.enabled &&
      (isStylisticSetTag(ctxRule.featureTag) || isCharacterVariantTag(ctxRule.featureTag))
    ) {
      contextualFeatureReplacements.add(`${ctxRule.featureTag}|${ctxRule.replacementGlyphName}`);
    }
  }

  for (const glyph of project.glyphs) {
    byProductionName.set(glyph.productionName, glyph);
    if (glyph.category === 'alternates' && glyph.unicode === null) {
      const f = glyph.openTypeFeature;
      if (f === 'rand') {
        const randKey = `${glyph.baseChar}|${glyph.form}`;
        const pool = randPoolLookup.get(randKey) ?? [];
        pool.push(glyph);
        randPoolLookup.set(randKey, pool);
      } else if (
        isStylisticSetTag(f) ||
        isCharacterVariantTag(f) ||
        isDecorativeAlternateTag(f)
      ) {
        if (!contextualFeatureReplacements.has(`${f}|${glyph.productionName}`)) {
          const key = `${f}|${glyph.baseChar}|${glyph.form}`;
          if (!featureAlternateLookup.has(key)) {
            featureAlternateLookup.set(key, glyph);
          }
        }
      } else if (!f || f === 'salt') {
        const saltKey = `${glyph.baseChar}|${glyph.form}`;
        if (!saltAlternateLookup.has(saltKey)) {
          saltAlternateLookup.set(saltKey, glyph);
        }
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
        baseGlyph: null,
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
        baseGlyph: null,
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
      baseGlyph: resolvedGlyph,
      runIndex: unit.runIndex,
      runDirection: unit.runDirection,
      marks: [...unit.marks],
    };
  });

  // Step 2..N: Exact 100% Arabic OpenType GSUB execution order matching buildAdvancedGsubTable()
  const parsedCustomFea =
    !options?.ignoreCustomRules &&
    sc.enableCustomFea !== false &&
    sc.customFeaCode?.trim()
      ? parseCustomFea(sc.customFeaCode)
      : null;

  if (!options?.ignoreCustomRules) {
    // 1. `locl` (Localization)
    working = applyLocalizationPass(working, project, byProductionName, languageTag);
    working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, 'locl');

    // 2. `ccmp` (Glyph Composition / Decomposition)
    working = applyCompositionPass(working, project, byProductionName);
    working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, 'ccmp');

    // 3. `rlig`
    working = applyLigaturePass(working, sc, byProductionName, 'rlig');
    working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, 'rlig');

    // 4. `calt`
    if (isCaltActive) {
      working = applyContextualPass(working, sc, byProductionName, 'calt');
      working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, 'calt');
    }

    // 5. `clig` (Contextual Ligatures)
    if (isCligActive) {
      working = applyLigaturePass(working, sc, byProductionName, 'clig');
      working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, 'clig');
    }

    // 6. `liga` & `dlig`
    if (isLigaActive) {
      working = applyLigaturePass(working, sc, byProductionName, 'liga');
      working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, 'liga');
    }
    if (isDligActive) {
      working = applyLigaturePass(working, sc, byProductionName, 'dlig');
      working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, 'dlig');
    }

    // 7. `cswh` (Contextual Swash)
    if (isCswhActive) {
      working = applyContextualPass(working, sc, byProductionName, 'cswh');
      working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, 'cswh');
    }
  }

  // 8. Decorative & Justification Alternates (`swsh`, `titl`, `jalt`, `ornm`)
  for (const decTag of ['swsh', 'titl', 'jalt', 'ornm'] as const) {
    if (!activeDecorative.has(decTag)) continue;
    if (!options?.ignoreCustomRules) {
      working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, decTag);
    }
    working = working.map((tok) => {
      if (!tok.glyph || tok.kind === 'whitespace' || tok.kind === 'uncovered') return tok;
      const alt = featureAlternateLookup.get(`${decTag}|${tok.baseChar}|${tok.targetForm}`);
      return alt ? { ...tok, glyph: alt } : tok;
    });
  }

  // 9. Stylistic Sets (`ss01`..`ss20`)
  for (const ssTag of STYLISTIC_SET_TAGS) {
    if (!activeStylisticSets.has(ssTag)) continue;
    if (!options?.ignoreCustomRules) {
      working = applyContextualPass(working, sc, byProductionName, ssTag);
      working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, ssTag);
    }
    working = working.map((tok) => {
      if (!tok.glyph || tok.kind === 'whitespace' || tok.kind === 'uncovered') return tok;
      const alt = featureAlternateLookup.get(`${ssTag}|${tok.baseChar}|${tok.targetForm}`);
      return alt ? { ...tok, glyph: alt } : tok;
    });
  }

  // 10. Character Variants (`cv01`..`cv99`)
  for (const cvTag of CHARACTER_VARIANT_TAGS) {
    if (!activeCharVariants.has(cvTag)) continue;
    if (!options?.ignoreCustomRules) {
      working = applyContextualPass(working, sc, byProductionName, cvTag);
      working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, cvTag);
    }
    working = working.map((tok) => {
      if (!tok.glyph || tok.kind === 'whitespace' || tok.kind === 'uncovered') return tok;
      const alt = featureAlternateLookup.get(`${cvTag}|${tok.baseChar}|${tok.targetForm}`);
      return alt ? { ...tok, glyph: alt } : tok;
    });
  }

  // 11. `salt` (Stylistic Alternates)
  if (preferAlternates) {
    working = applyCustomFeaFeaturePass(working, parsedCustomFea, byProductionName, 'salt');
    working = working.map((tok) => {
      if (!tok.glyph || tok.kind === 'whitespace' || tok.kind === 'uncovered') return tok;
      const alt = saltAlternateLookup.get(`${tok.baseChar}|${tok.targetForm}`);
      return alt ? { ...tok, glyph: alt } : tok;
    });
  }

  // 12. `rand` (Deterministic pseudo-random cycling across repeated letters so handwriting variation stays stable)
  if (isRandActive) {
    const occurrenceCount = new Map<string, number>();
    working = working.map((tok) => {
      if (!tok.glyph || tok.kind === 'whitespace' || tok.kind === 'uncovered') return tok;
      const randKey = `${tok.baseChar}|${tok.targetForm}`;
      const pool = randPoolLookup.get(randKey);
      if (!pool || pool.length === 0) return tok;
      const count = occurrenceCount.get(randKey) ?? 0;
      occurrenceCount.set(randKey, count + 1);
      // Cycle across [alt1, alt2, ..., base] when multiple alternates exist, or [alt1, base] when 1 exists
      const choices = [...pool, tok.glyph];
      const chosen = choices[count % choices.length];
      return { ...tok, glyph: chosen };
    });
  }

  // 13. Per-token interactive alternate overrides from Preview click-to-swap popover
  if (options?.tokenAlternateOverrides) {
    working = working.map((tok, idx) => {
      const overrideName = options.tokenAlternateOverrides?.[idx];
      if (!overrideName || tok.kind === 'whitespace' || tok.kind === 'uncovered') return tok;
      const overrideGlyph = byProductionName.get(overrideName);
      if (!overrideGlyph) return tok;
      return {
        ...tok,
        glyph: overrideGlyph,
        hasExplicitOverride: true,
      };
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
