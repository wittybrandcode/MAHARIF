import { glyphHasResolvedArtwork } from '../componentResolver';
import type {
  GsubAlternateRuleInput,
  GsubContextualRuleInput,
  GsubLigatureRuleInput,
  GsubLocalizedSingleRuleInput,
  GsubMultipleRuleInput,
  GsubSingleRuleInput,
} from '../sfntTableWriters';
import { parseCustomFea } from '../shaping/customFeaParser';
import {
  isCharacterVariantTag,
  isDecorativeAlternateTag,
  isStylisticSetTag,
} from '../stylisticAlternates';
import type { FontProject, GlyphDefinition } from '../types';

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

export interface CollectedGsubRules {
  gsubSingles: GsubSingleRuleInput[];
  gsubLocalizedSingles: GsubLocalizedSingleRuleInput[];
  gsubMultiples: GsubMultipleRuleInput[];
  gsubAlternates: GsubAlternateRuleInput[];
  gsubLigatures: GsubLigatureRuleInput[];
  gsubContextual: GsubContextualRuleInput[];
  gsubRulesCount: number;
}

export function collectGsubRules(params: {
  project: FontProject;
  exportedSlots: GlyphDefinition[];
  glyphIndexByName: Map<string, number>;
  nominalByBaseChar: Map<string, GlyphDefinition>;
  nominalByUnicode: Map<string, GlyphDefinition>;
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
}): CollectedGsubRules {
  const {
    project,
    exportedSlots,
    glyphIndexByName,
    nominalByBaseChar,
    nominalByUnicode,
    glyphsById,
  } = params;

  let gsubRulesCount = 0;
  const sc = project.shapingConfig;
  const seenSingles = new Set<string>();
  const seenLocalized = new Set<string>();
  const seenMultiples = new Set<string>();
  const seenLigatures = new Set<string>();
  const seenContextual = new Set<string>();
  const gsubSingles: GsubSingleRuleInput[] = [];
  const gsubLocalizedSingles: GsubLocalizedSingleRuleInput[] = [];
  const gsubMultiples: GsubMultipleRuleInput[] = [];
  const gsubAlternates: GsubAlternateRuleInput[] = [];
  const gsubLigatures: GsubLigatureRuleInput[] = [];
  const gsubContextual: GsubContextualRuleInput[] = [];

  const addSingleRule = (feature: string, sub: number | undefined, by: number | undefined) => {
    if (!sub || !by || sub <= 0 || by <= 0) return;
    const key = `${feature}:${sub}:${by}`;
    if (seenSingles.has(key)) return;
    seenSingles.add(key);
    gsubSingles.push({ feature, sub, by });
    gsubRulesCount += 1;
  };

  const addLocalizedSingleRule = (
    languageTag: string,
    sub: number | undefined,
    by: number | undefined,
  ) => {
    if (!sub || !by || sub <= 0 || by <= 0 || sub === by) return;
    const key = `${languageTag}:${sub}:${by}`;
    if (seenLocalized.has(key)) return;
    seenLocalized.add(key);
    gsubLocalizedSingles.push({ languageTag, sub, by });
    gsubRulesCount += 1;
  };

  const addMultipleRule = (
    feature: string,
    sub: number | undefined,
    by: number[],
  ) => {
    if (!sub || sub <= 0 || by.length < 2 || by.some((gid) => !gid || gid <= 0)) return;
    const key = `${feature}:${sub}:${by.join(',')}`;
    if (seenMultiples.has(key)) return;
    seenMultiples.add(key);
    gsubMultiples.push({ feature, sub, by: [...by] });
    gsubRulesCount += 1;
  };

  const addAlternateRule = (feature: string, sub: number | undefined, by: number[]) => {
    if (!sub || sub <= 0) return;
    const uniqueAlts: number[] = [];
    for (const gid of by) {
      if (gid > 0 && gid !== sub && !uniqueAlts.includes(gid)) {
        uniqueAlts.push(gid);
      }
    }
    if (uniqueAlts.length === 0) return;
    gsubAlternates.push({ feature, sub, by: uniqueAlts });
    gsubRulesCount += 1;
  };

  const addLigatureRule = (feature: string, sub: number[], by: number | undefined) => {
    if (!by || by <= 0 || sub.length < 2 || sub.some((id) => !id || id <= 0)) return;
    const key = `${feature}:${sub.join(',')}:${by}`;
    if (seenLigatures.has(key)) return;
    seenLigatures.add(key);
    gsubLigatures.push({ feature, sub, by });
    gsubRulesCount += 1;
  };

  const addContextualRule = (
    feature: string,
    backtrack: number[],
    target: number | undefined,
    lookahead: number[],
    replacement: number | undefined,
  ) => {
    if (
      !target ||
      !replacement ||
      target <= 0 ||
      replacement <= 0 ||
      backtrack.some((id) => !id || id <= 0) ||
      lookahead.some((id) => !id || id <= 0)
    ) {
      return;
    }
    const key = `${feature}:${backtrack.join(',')}|${target}|${lookahead.join(',')}:${replacement}`;
    if (seenContextual.has(key)) return;
    seenContextual.add(key);
    gsubContextual.push({ feature, backtrack, target, lookahead, replacement });
    gsubRulesCount += 1;
  };

  // Phase 2: Localization (`locl` with `dflt`, `ARA `, `FAR `, `URD `, `SND `, `KSH `)
  if (sc.enableLocalization !== false) {
    for (const loc of sc.localizationRules ?? []) {
      if (!loc.enabled) continue;
      addLocalizedSingleRule(
        loc.languageTag,
        glyphIndexByName.get(loc.targetGlyphName),
        glyphIndexByName.get(loc.replacementGlyphName),
      );
    }
  }

  // Phase 2: Glyph Composition / Decomposition (`ccmp` — LookupType 4 compose, LookupType 2 decompose, LookupType 1 single)
  if (sc.enableGlyphComposition !== false) {
    for (const comp of sc.compositionRules ?? []) {
      if (!comp.enabled) continue;
      const inIds = comp.inputGlyphNames
        .map((name) => glyphIndexByName.get(name))
        .filter((gid): gid is number => gid !== undefined && gid > 0);
      const outIds = comp.outputGlyphNames
        .map((name) => glyphIndexByName.get(name))
        .filter((gid): gid is number => gid !== undefined && gid > 0);
      if (
        inIds.length !== comp.inputGlyphNames.length ||
        outIds.length !== comp.outputGlyphNames.length
      ) {
        continue;
      }
      if (comp.mode === 'compose') {
        if (inIds.length >= 2 && outIds.length === 1) {
          addLigatureRule('ccmp', inIds, outIds[0]);
        } else if (inIds.length === 1 && outIds.length === 1) {
          addSingleRule('ccmp', inIds[0], outIds[0]);
        }
      } else if (comp.mode === 'decompose' && inIds.length === 1 && outIds.length >= 2) {
        addMultipleRule('ccmp', inIds[0], outIds);
      }
    }
  }

  if (sc.enablePositionalForms) {
    for (const slot of exportedSlots) {
      if (slot.category === 'alternates' || slot.category === 'ligatures') {
        continue;
      }
      if (
        slot.form === 'isolated' &&
        (slot.category === 'arabic_letters' || slot.category === 'hamza_forms') &&
        glyphHasResolvedArtwork(slot, glyphsById)
      ) {
        const gid = glyphIndexByName.get(slot.productionName);
        addSingleRule('isol', gid, gid);
        continue;
      }
      if (slot.form !== 'initial' && slot.form !== 'medial' && slot.form !== 'final') {
        continue;
      }
      const featureTag =
        slot.form === 'initial' ? 'init' : slot.form === 'medial' ? 'medi' : 'fina';
      const baseGlyph =
        (slot.baseUnicode ? nominalByUnicode.get(slot.baseUnicode) : undefined) ??
        (slot.baseChar ? nominalByBaseChar.get(slot.baseChar) : undefined);
      if (!baseGlyph) continue;
      addSingleRule(
        featureTag,
        glyphIndexByName.get(baseGlyph.productionName),
        glyphIndexByName.get(slot.productionName),
      );
    }

    // Also link `lam_alef` -> `lam_alef.fina` when final ligature is present
    for (const pair of LIGATURE_BASE_PAIRS) {
      addSingleRule(
        'fina',
        glyphIndexByName.get(pair.ligatureBase),
        glyphIndexByName.get(pair.ligatureFinal),
      );
    }
  }

  if (sc.enableMandatoryLamAlef) {
    const lamInitIdx = glyphIndexByName.get('lam.init');
    const lamMediIdx = glyphIndexByName.get('lam.medi');

    for (const pair of LIGATURE_BASE_PAIRS) {
      const ligIsoIdx = glyphIndexByName.get(pair.ligatureBase);
      const ligFinaIdx = glyphIndexByName.get(pair.ligatureFinal);
      const firstGlyph = nominalByUnicode.get(pair.firstUnicode);
      const secondGlyph = nominalByUnicode.get(pair.secondUnicode);
      if (!firstGlyph || !secondGlyph) continue;

      const lamIdx = glyphIndexByName.get(firstGlyph.productionName);
      const alefIdx = glyphIndexByName.get(secondGlyph.productionName);
      const alefFinaIdx = glyphIndexByName.get(`${secondGlyph.productionName}.fina`);

      if (ligIsoIdx && lamIdx && alefIdx) {
        addLigatureRule('rlig', [lamIdx, alefIdx], ligIsoIdx);
      }
      if (ligIsoIdx && lamInitIdx && alefFinaIdx) {
        addLigatureRule('rlig', [lamInitIdx, alefFinaIdx], ligIsoIdx);
      }
      if (ligIsoIdx && lamInitIdx && alefIdx) {
        addLigatureRule('rlig', [lamInitIdx, alefIdx], ligIsoIdx);
      }
      if (ligFinaIdx && lamMediIdx && alefFinaIdx) {
        addLigatureRule('rlig', [lamMediIdx, alefFinaIdx], ligFinaIdx);
      }
      if (ligFinaIdx && lamMediIdx && alefIdx) {
        addLigatureRule('rlig', [lamMediIdx, alefIdx], ligFinaIdx);
      }
    }
  }

  // Custom 2–4 glyph ligatures (`rlig`, `liga`, `dlig`, `clig`)
  const allowDlig = sc.enableDiscretionaryLigatures ?? true;
  for (const lig of sc.customLigatures ?? []) {
    if (!lig.enabled) continue;
    if (lig.featureTag === 'dlig' && !allowDlig) continue;
    const compIds = lig.components
      .map((name) => glyphIndexByName.get(name))
      .filter((gid): gid is number => gid !== undefined && gid > 0);
    if (compIds.length !== lig.components.length || compIds.length < 2) continue;
    const byId = glyphIndexByName.get(lig.replacementGlyphName);
    addLigatureRule(lig.featureTag, compIds, byId);
  }

  // Contextual alternates, swashes & stylistic/variant sets (`calt`, `cswh`, `ss01`..`ss20`, `cv01`..`cv99`)
  const allowCalt = sc.enableContextualAlternates ?? true;
  const aaltByTarget = new Map<number, number[]>();
  const recordAaltCandidate = (targetIdx: number | undefined, altIdx: number | undefined) => {
    if (!targetIdx || !altIdx || targetIdx <= 0 || altIdx <= 0 || targetIdx === altIdx) return;
    const bucket = aaltByTarget.get(targetIdx);
    if (bucket) {
      if (!bucket.includes(altIdx)) bucket.push(altIdx);
    } else {
      aaltByTarget.set(targetIdx, [altIdx]);
    }
  };

  for (const ctx of sc.contextualRules ?? []) {
    if (!ctx.enabled) continue;
    if (ctx.featureTag === 'calt' && !allowCalt) continue;
    const backtrackIds = ctx.backtrack
      .map((name) => glyphIndexByName.get(name))
      .filter((gid): gid is number => gid !== undefined && gid > 0);
    const lookaheadIds = ctx.lookahead
      .map((name) => glyphIndexByName.get(name))
      .filter((gid): gid is number => gid !== undefined && gid > 0);
    if (
      backtrackIds.length !== ctx.backtrack.length ||
      lookaheadIds.length !== ctx.lookahead.length
    ) {
      continue;
    }
    const targetId = glyphIndexByName.get(ctx.targetGlyphName);
    const replId = glyphIndexByName.get(ctx.replacementGlyphName);
    addContextualRule(ctx.featureTag, backtrackIds, targetId, lookaheadIds, replId);
    recordAaltCandidate(targetId, replId);
  }

  // Alternate slots (`salt`, `swsh`, `jalt`, `titl`, `ornm`, `rand`, `ss01`..`ss20`, `cv01`..`cv99`)
  // Multiple alternates under the same (featureTag, targetGlyph) emit LookupType 3 Format 1;
  // `rand` always emits LookupType 3 Format 1 per OpenType spec; single alternates emit LookupType 1 Format 2.
  const contextualFeatureReplacements = new Set<string>();
  for (const ctx of sc.contextualRules ?? []) {
    if (
      ctx.enabled &&
      (isStylisticSetTag(ctx.featureTag) || isCharacterVariantTag(ctx.featureTag))
    ) {
      contextualFeatureReplacements.add(`${ctx.featureTag}|${ctx.replacementGlyphName}`);
    }
  }

  const standaloneAlternates = new Map<
    string,
    { featureTag: string; targetIdx: number; altGids: number[] }
  >();

  for (const slot of exportedSlots) {
    if (slot.category !== 'alternates' || slot.unicode !== null) continue;
    const f = slot.openTypeFeature;
    const isStylisticSet = isStylisticSetTag(f);
    const isCharVariant = isCharacterVariantTag(f);
    const isDecorative = isDecorativeAlternateTag(f);
    const isSaltAlternate = !f || f === 'salt';
    if (!isStylisticSet && !isCharVariant && !isDecorative && !isSaltAlternate) continue;
    if (isSaltAlternate && !sc.enableStylisticAlternates) continue;
    if (
      (isStylisticSet || isCharVariant) &&
      f &&
      contextualFeatureReplacements.has(`${f}|${slot.productionName}`)
    ) {
      continue;
    }

    const altIdx = glyphIndexByName.get(slot.productionName);
    const targetSlot = project.glyphs.find(
      (g) =>
        g.category !== 'alternates' &&
        g.baseChar === slot.baseChar &&
        g.form === slot.form,
    );
    if (!targetSlot) continue;
    const targetIdx = glyphIndexByName.get(targetSlot.productionName);
    if (!targetIdx || !altIdx || targetIdx <= 0 || altIdx <= 0 || targetIdx === altIdx) continue;

    const featureTag =
      (isStylisticSet || isCharVariant || isDecorative) && f ? f : 'salt';
    const groupKey = `${featureTag}:${targetIdx}`;
    const existingGroup = standaloneAlternates.get(groupKey);
    if (existingGroup) {
      if (!existingGroup.altGids.includes(altIdx)) {
        existingGroup.altGids.push(altIdx);
      }
    } else {
      standaloneAlternates.set(groupKey, {
        featureTag,
        targetIdx,
        altGids: [altIdx],
      });
    }
    recordAaltCandidate(targetIdx, altIdx);
  }

  for (const group of standaloneAlternates.values()) {
    if (group.featureTag === 'rand' || group.altGids.length > 1) {
      addAlternateRule(group.featureTag, group.targetIdx, group.altGids);
    } else if (group.altGids.length === 1) {
      addSingleRule(group.featureTag, group.targetIdx, group.altGids[0]);
    }
  }

  // Automatic OpenType `aalt` (Access All Alternates, LookupType 3 Format 1)
  if (sc.enableAccessAllAlternates !== false && aaltByTarget.size > 0) {
    for (const [targetIdx, altGids] of aaltByTarget.entries()) {
      addAlternateRule('aalt', targetIdx, altGids);
    }
  }

  // Wave 4: Custom OpenType FEA source rules (`single`, `ligature`, `contextual`, `ignore sub`)
  if (sc.enableCustomFea !== false && sc.customFeaCode?.trim()) {
    const parsedFea = parseCustomFea(sc.customFeaCode);

    for (const s of parsedFea.singles) {
      addSingleRule(
        s.feature,
        glyphIndexByName.get(s.sub),
        glyphIndexByName.get(s.by),
      );
    }

    for (const l of parsedFea.ligatures) {
      const compIds = l.components
        .map((name) => glyphIndexByName.get(name))
        .filter((gid): gid is number => gid !== undefined && gid > 0);
      if (compIds.length !== l.components.length || compIds.length < 2) continue;
      addLigatureRule(l.feature, compIds, glyphIndexByName.get(l.by));
    }

    for (const c of parsedFea.contextual) {
      const targetId = glyphIndexByName.get(c.target);
      if (!targetId || targetId <= 0) continue;
      const replId = c.ignore
        ? 0
        : (c.replacement ? glyphIndexByName.get(c.replacement) : undefined);
      if (!c.ignore && (!replId || replId <= 0)) continue;

      const backtrackSets = c.backtrackSets
        .map((set) =>
          set
            .map((name) => glyphIndexByName.get(name))
            .filter((gid): gid is number => gid !== undefined && gid > 0),
        )
        .filter((set) => set.length > 0);
      const lookaheadSets = c.lookaheadSets
        .map((set) =>
          set
            .map((name) => glyphIndexByName.get(name))
            .filter((gid): gid is number => gid !== undefined && gid > 0),
        )
        .filter((set) => set.length > 0);

      if (
        backtrackSets.length !== c.backtrackSets.length ||
        lookaheadSets.length !== c.lookaheadSets.length
      ) {
        continue;
      }

      const key = `${c.feature}:${c.ignore ? 'IGN' : 'SUB'}:${backtrackSets
        .map((s) => s.join('+'))
        .join(',')}|${targetId}|${lookaheadSets.map((s) => s.join('+')).join(',')}:${replId ?? 0}`;
      if (seenContextual.has(key)) continue;
      seenContextual.add(key);

      gsubContextual.push({
        feature: c.feature,
        backtrack: backtrackSets.map((s) => s[0]),
        backtrackSets,
        target: targetId,
        lookahead: lookaheadSets.map((s) => s[0]),
        lookaheadSets,
        replacement: replId ?? 0,
        ignore: c.ignore,
      });
      gsubRulesCount += 1;
    }
  }

  return {
    gsubSingles,
    gsubLocalizedSingles,
    gsubMultiples,
    gsubAlternates,
    gsubLigatures,
    gsubContextual,
    gsubRulesCount,
  };
}
