import type { GsubContextualRuleInput } from '../sfntTableWriters';
import { parseCustomFea } from '../shaping/customFeaParser';

export function appendCustomFeaGsubRules(params: {
  customFeaCode: string;
  glyphIndexByName: Map<string, number>;
  seenContextual: Set<string>;
  gsubContextual: GsubContextualRuleInput[];
  addSingleRule: (feature: string, fromId: number | undefined, toId: number | undefined) => void;
  addLigatureRule: (feature: string, components: number[], ligatureId: number | undefined) => void;
}): number {
  const {
    customFeaCode,
    glyphIndexByName,
    seenContextual,
    gsubContextual,
    addSingleRule,
    addLigatureRule,
  } = params;

  const parsedFea = parseCustomFea(customFeaCode);
  let addedContextualCount = 0;

  for (const s of parsedFea.singles) {
    addSingleRule(s.feature, glyphIndexByName.get(s.sub), glyphIndexByName.get(s.by));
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
      : c.replacement
        ? glyphIndexByName.get(c.replacement)
        : undefined;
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
    addedContextualCount += 1;
  }

  return addedContextualCount;
}
