import { glyphHasResolvedArtwork, buildGlyphLookupMap } from '../componentResolver';
import { buildKerningFeaturesSnippet } from '../kerningEngine';
import type { FontProject, GlyphDefinition } from '../types';

export type CustomFeaTemplateId =
  | 'contextual_after_reh_dal'
  | 'custom_ligature_dlig'
  | 'stylistic_set_ss01'
  | 'ignore_context_guard';

export interface CustomFeaTemplateSpec {
  id: CustomFeaTemplateId;
  featureTag: string;
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
}

export const CUSTOM_FEA_TEMPLATES: readonly CustomFeaTemplateSpec[] = [
  {
    id: 'contextual_after_reh_dal',
    featureTag: 'calt',
    titleEn: 'Contextual Alternate (after Reh/Dal)',
    titleAr: 'استبدال سياقي (بعد راء/دال)',
    descriptionEn: 'Substitutes a target glyph when preceded by a right-joining group.',
    descriptionAr: 'يستبدل حرفاً محدداً عند وروده بعد مجموعة حروف متصلة يمينياً.',
  },
  {
    id: 'custom_ligature_dlig',
    featureTag: 'dlig',
    titleEn: 'Custom Ligature (dlig / rlig)',
    titleAr: 'رباط مخصص (dlig / rlig)',
    descriptionEn: 'Combines two or three positional glyphs into a single ligature glyph.',
    descriptionAr: 'يدمج حرفين أو ثلاثة أشكال موضعية في حرف رباط واحد.',
  },
  {
    id: 'stylistic_set_ss01',
    featureTag: 'ss01',
    titleEn: 'Stylistic Set (ss01)',
    titleAr: 'بديل أسلوبي (ss01)',
    descriptionEn: 'Maps an alternate letterform under stylistic set ss01.',
    descriptionAr: 'يفعّل شكلاً بديلاً لحرف ضمن المجموعة الأسلوبية ss01.',
  },
  {
    id: 'ignore_context_guard',
    featureTag: 'calt',
    titleEn: 'Contextual Ignore Guard',
    titleAr: 'استثناء سياقي (ignore sub)',
    descriptionEn: 'Prevents a contextual substitution in a specific protected context.',
    descriptionAr: 'يمنع تطبيق الاستبدال السياقي في سياق محمي معيّن قبل القاعدة العامة.',
  },
];

function pickExistingGlyph(
  names: ReadonlySet<string>,
  candidates: readonly string[],
  fallback: string,
): string {
  for (const c of candidates) {
    if (names.has(c)) return c;
  }
  return fallback;
}

/**
 * Generates an immediately valid, project-aware Arabic OpenType FEA snippet
 * using real glyph production names present in the active project inventory.
 */
export function buildFeaTemplateForProject(
  templateId: CustomFeaTemplateId,
  project: FontProject,
): string {
  const names = new Set(project.glyphs.map((g) => g.productionName));
  const firstFallback = project.glyphs[0]?.productionName ?? 'alef';

  const reh = pickExistingGlyph(names, ['reh', 'reh.fina', 'dal'], firstFallback);
  const dal = pickExistingGlyph(names, ['dal', 'dal.fina', 'waw'], reh);
  const behInit = pickExistingGlyph(names, ['beh.init', 'teh.init', 'beh'], firstFallback);
  const alternateGlyph =
    project.glyphs.find((g) => g.category === 'alternates')?.productionName ??
    pickExistingGlyph(names, ['beh.init.alt', 'kaf.init', 'beh'], behInit);
  const ligTarget =
    project.glyphs.find((g) => g.category === 'ligatures')?.productionName ??
    pickExistingGlyph(names, ['lam_alef', 'lam_alef.fina'], alternateGlyph);
  const lamInit = pickExistingGlyph(names, ['lam.init', 'lam'], firstFallback);
  const alefFina = pickExistingGlyph(names, ['alef.fina', 'alef'], firstFallback);
  const seenInit = pickExistingGlyph(names, ['seen.init', 'meem.init', 'beh.init'], behInit);

  const groupMembers = Array.from(new Set([reh, dal])).join(' ');

  switch (templateId) {
    case 'contextual_after_reh_dal':
      return [
        `# Contextual alternate after right-joining letters`,
        `@after_breakers = [${groupMembers}];`,
        `feature calt {`,
        `  sub @after_breakers ${behInit}' by ${alternateGlyph};`,
        `} calt;`,
      ].join('\n');

    case 'custom_ligature_dlig':
      return [
        `# Custom discretionary ligature`,
        `feature dlig {`,
        `  sub ${lamInit} ${alefFina} by ${ligTarget};`,
        `} dlig;`,
      ].join('\n');

    case 'stylistic_set_ss01': {
      const altSlot = project.glyphs.find((g) => g.category === 'alternates');
      const baseForAlt = altSlot
        ? project.glyphs.find(
            (g) =>
              g.category !== 'alternates' &&
              g.baseChar === altSlot.baseChar &&
              g.form === altSlot.form,
          )?.productionName ?? behInit
        : behInit;
      return [
        `# Stylistic Set 01 alternate mapping`,
        `feature ss01 {`,
        `  sub ${baseForAlt} by ${alternateGlyph};`,
        `} ss01;`,
      ].join('\n');
    }

    case 'ignore_context_guard':
      return [
        `# Guard specific context before applying contextual substitution`,
        `@after_breakers = [${groupMembers}];`,
        `feature calt {`,
        `  ignore sub ${seenInit} ${behInit}';`,
        `  sub @after_breakers ${behInit}' by ${alternateGlyph};`,
        `} calt;`,
      ].join('\n');
  }
}

const LIGATURE_BASE_PAIRS: Array<{
  ligatureBase: string;
  ligatureFinal: string;
  firstUnicode: string;
  secondUnicode: string;
}> = [
  { ligatureBase: 'lam_alef', ligatureFinal: 'lam_alef.fina', firstUnicode: 'U+0644', secondUnicode: 'U+0627' },
  { ligatureBase: 'lam_alefMadda', ligatureFinal: 'lam_alefMadda.fina', firstUnicode: 'U+0644', secondUnicode: 'U+0622' },
  { ligatureBase: 'lam_alefHamzaAbove', ligatureFinal: 'lam_alefHamzaAbove.fina', firstUnicode: 'U+0644', secondUnicode: 'U+0623' },
  { ligatureBase: 'lam_alefHamzaBelow', ligatureFinal: 'lam_alefHamzaBelow.fina', firstUnicode: 'U+0644', secondUnicode: 'U+0625' },
];

/**
 * Generates the complete, human-readable Adobe OpenType `.fea` source
 * representing both auto-generated MAHARIF rules and the designer's custom FEA block.
 */
export function generateCompiledFeaSource(project: FontProject): string {
  const sc = project.shapingConfig;
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const byName = new Map<string, GlyphDefinition>();
  const nominalByUnicode = new Map<string, GlyphDefinition>();
  const nominalByBaseChar = new Map<string, GlyphDefinition>();

  for (const g of project.glyphs) {
    byName.set(g.productionName, g);
    if (g.unicode && g.category !== 'alternates') {
      nominalByUnicode.set(g.unicode, g);
      if (g.baseChar) nominalByBaseChar.set(g.baseChar, g);
    }
  }

  const lines: string[] = [
    `# Generated by MAHARIF Arabic Font Studio`,
    `# Family: ${project.metadata.familyName} ${project.metadata.styleName}`,
    `languagesystem DFLT dflt;`,
    `languagesystem arab dflt;`,
    ``,
  ];

  // 1. Positional forms
  if (sc.enablePositionalForms) {
    const byTag: Record<'isol' | 'init' | 'medi' | 'fina', string[]> = {
      isol: [],
      init: [],
      medi: [],
      fina: [],
    };
    for (const slot of project.glyphs) {
      if (slot.category === 'alternates' || slot.category === 'ligatures') continue;
      if (!glyphHasResolvedArtwork(slot, glyphsById)) continue;
      if (slot.form === 'isolated' && (slot.category === 'arabic_letters' || slot.category === 'hamza_forms')) {
        byTag.isol.push(`  sub ${slot.productionName} by ${slot.productionName};`);
        continue;
      }
      if (slot.form === 'initial' || slot.form === 'medial' || slot.form === 'final') {
        const tag = slot.form === 'initial' ? 'init' : slot.form === 'medial' ? 'medi' : 'fina';
        const base =
          (slot.baseUnicode ? nominalByUnicode.get(slot.baseUnicode) : undefined) ??
          (slot.baseChar ? nominalByBaseChar.get(slot.baseChar) : undefined);
        if (base) {
          byTag[tag].push(`  sub ${base.productionName} by ${slot.productionName};`);
        }
      }
    }
    for (const tag of ['isol', 'init', 'medi', 'fina'] as const) {
      if (byTag[tag].length > 0) {
        lines.push(`feature ${tag} {`, `  lookupflag IgnoreMarks;`, ...byTag[tag], `} ${tag};`, ``);
      }
    }
  }

  // 2. Mandatory Lam-Alef (`rlig`) + GUI Custom Ligatures
  const ligByFeature = new Map<string, string[]>();
  const pushLig = (tag: string, rule: string) => {
    const arr = ligByFeature.get(tag);
    if (arr) arr.push(rule);
    else ligByFeature.set(tag, [rule]);
  };

  if (sc.enableMandatoryLamAlef) {
    for (const pair of LIGATURE_BASE_PAIRS) {
      const first = nominalByUnicode.get(pair.firstUnicode);
      const second = nominalByUnicode.get(pair.secondUnicode);
      if (!first || !second) continue;
      if (byName.has(pair.ligatureBase)) {
        if (byName.has('lam.init') && byName.has(`${second.productionName}.fina`)) {
          pushLig('rlig', `  sub lam.init ${second.productionName}.fina by ${pair.ligatureBase};`);
        }
        pushLig('rlig', `  sub ${first.productionName} ${second.productionName} by ${pair.ligatureBase};`);
      }
      if (byName.has(pair.ligatureFinal) && byName.has('lam.medi') && byName.has(`${second.productionName}.fina`)) {
        pushLig('rlig', `  sub lam.medi ${second.productionName}.fina by ${pair.ligatureFinal};`);
      }
    }
  }

  for (const lig of sc.customLigatures ?? []) {
    if (!lig.enabled) continue;
    if (lig.featureTag === 'dlig' && sc.enableDiscretionaryLigatures === false) continue;
    pushLig(lig.featureTag, `  sub ${lig.components.join(' ')} by ${lig.replacementGlyphName};`);
  }

  for (const [tag, rules] of ligByFeature.entries()) {
    lines.push(`feature ${tag} {`, `  lookupflag IgnoreMarks;`, ...rules, `} ${tag};`, ``);
  }

  // 3. GUI Contextual Rules
  const ctxByFeature = new Map<string, string[]>();
  for (const ctx of sc.contextualRules ?? []) {
    if (!ctx.enabled) continue;
    if (ctx.featureTag === 'calt' && sc.enableContextualAlternates === false) continue;
    const lhsParts = [...ctx.backtrack, `${ctx.targetGlyphName}'`, ...ctx.lookahead];
    const line = `  sub ${lhsParts.join(' ')} by ${ctx.replacementGlyphName};`;
    const arr = ctxByFeature.get(ctx.featureTag);
    if (arr) arr.push(line);
    else ctxByFeature.set(ctx.featureTag, [line]);
  }
  for (const [tag, rules] of ctxByFeature.entries()) {
    lines.push(`feature ${tag} {`, `  lookupflag IgnoreMarks;`, ...rules, `} ${tag};`, ``);
  }

  // 4. Custom Designer FEA Block
  if (sc.enableCustomFea !== false && sc.customFeaCode?.trim()) {
    lines.push(
      `# --- Custom OpenType FEA (Designer Code) ---`,
      sc.customFeaCode.trim(),
      ``,
    );
  }

  // 5. Kerning (`kern`)
  if (project.kerningPairs.length > 0) {
    lines.push(
      `# --- Kerning (GPOS kern) ---`,
      buildKerningFeaturesSnippet(project.kerningPairs, project.kerningClasses),
      ``,
    );
  }

  return lines.join('\n').trim() + '\n';
}
