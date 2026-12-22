import { glyphHasResolvedArtwork } from '../componentResolver';
import type {
  GsubContextualRuleInput,
  GsubLigatureRuleInput,
  GsubSingleRuleInput,
} from '../sfntTableWriters';
import { parseCustomFea } from '../shaping/customFeaParser';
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
  const seenLigatures = new Set<string>();
  const seenContextual = new Set<string>();
  const gsubSingles: GsubSingleRuleInput[] = [];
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

  // Custom 2–4 glyph ligatures (rlig, liga, dlig)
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

  // Contextual alternates & stylistic sets (`calt`, `ss01`..`ss05`) via LookupType 6 Format 3
  const allowCalt = sc.enableContextualAlternates ?? true;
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
  }

  // Alternate slots (`salt` and standalone `ss01`..`ss05` alternate slots)
  // Exclude `calt` alternates and `ss01..ss05` alternates that are driven by contextual rules
  const contextualSsReplacements = new Set<string>();
  for (const ctx of sc.contextualRules ?? []) {
    if (ctx.enabled && ctx.featureTag.startsWith('ss')) {
      contextualSsReplacements.add(`${ctx.featureTag}|${ctx.replacementGlyphName}`);
    }
  }
  for (const slot of exportedSlots) {
    if (slot.category !== 'alternates' || slot.unicode !== null) continue;
    const isStylisticSet =
      slot.openTypeFeature === 'ss01' ||
      slot.openTypeFeature === 'ss02' ||
      slot.openTypeFeature === 'ss03' ||
      slot.openTypeFeature === 'ss04' ||
      slot.openTypeFeature === 'ss05';
    const isSaltAlternate = !slot.openTypeFeature || slot.openTypeFeature === 'salt';
    if (!isStylisticSet && !isSaltAlternate) continue;
    if (isSaltAlternate && !sc.enableStylisticAlternates) continue;
    if (
      isStylisticSet &&
      slot.openTypeFeature &&
      contextualSsReplacements.has(`${slot.openTypeFeature}|${slot.productionName}`)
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
    const featureTag = isStylisticSet && slot.openTypeFeature ? slot.openTypeFeature : 'salt';
    addSingleRule(featureTag, targetIdx, altIdx);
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

  return { gsubSingles, gsubLigatures, gsubContextual, gsubRulesCount };
}
