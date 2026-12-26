import {
  applyCompositionPass,
  applyLocalizationPass,
  buildLogicalUnitsFromText,
  type RawLogicalUnit,
} from './previewSubstitutionPasses';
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

  const units = buildLogicalUnitsFromText(
    text,
    sc.enableMandatoryLamAlef,
    nominalByChar,
    byProductionName,
  );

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
