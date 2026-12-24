import type { ParsedCustomFeaResult } from '../shaping/customFeaParser';
import type { GlyphDefinition } from '../types';
import type { WorkingToken } from './shapingRulePasses';

/**
 * Applies parsed Custom FEA rules (`contextual` with `ignore sub`, `ligature`, and `single`)
 * for a single OpenType feature tag during live SVG preview simulation.
 */
export function applyCustomFeaFeaturePass(
  working: WorkingToken[],
  parsedFea: ParsedCustomFeaResult | null,
  byProductionName: ReadonlyMap<string, GlyphDefinition>,
  featureTag: string,
): WorkingToken[] {
  if (!parsedFea || parsedFea.stats.totalRules === 0) return working;

  let seq = working;

  // 1) Contextual + ignore sub rules (ignore guards evaluated first)
  const ctxRules = parsedFea.contextual
    .filter(
      (r) =>
        r.feature === featureTag &&
        (r.ignore || (r.replacement !== null && byProductionName.has(r.replacement))),
    )
    .sort((a, b) => {
      const aIgn = a.ignore ? 1 : 0;
      const bIgn = b.ignore ? 1 : 0;
      if (aIgn !== bIgn) return bIgn - aIgn;
      return (
        b.backtrackSets.length +
        b.lookaheadSets.length -
        (a.backtrackSets.length + a.lookaheadSets.length)
      );
    });

  if (ctxRules.length > 0) {
    const next = [...seq];
    for (let pos = 0; pos < next.length; pos += 1) {
      const current = next[pos];
      if (!current.glyph || current.kind === 'whitespace' || current.kind === 'uncovered') {
        continue;
      }

      for (const rule of ctxRules) {
        if (current.glyph.productionName !== rule.target) continue;
        if (
          pos < rule.backtrackSets.length ||
          pos + rule.lookaheadSets.length >= next.length
        ) {
          continue;
        }

        let backtrackOk = true;
        for (let b = 0; b < rule.backtrackSets.length; b += 1) {
          const prevTok = next[pos - rule.backtrackSets.length + b];
          const prevName = prevTok?.glyph?.productionName;
          if (
            !prevTok ||
            !prevName ||
            prevTok.runIndex !== current.runIndex ||
            !rule.backtrackSets[b].includes(prevName)
          ) {
            backtrackOk = false;
            break;
          }
        }
        if (!backtrackOk) continue;

        let lookaheadOk = true;
        for (let l = 0; l < rule.lookaheadSets.length; l += 1) {
          const nextTok = next[pos + 1 + l];
          const nextName = nextTok?.glyph?.productionName;
          if (
            !nextTok ||
            !nextName ||
            nextTok.runIndex !== current.runIndex ||
            !rule.lookaheadSets[l].includes(nextName)
          ) {
            lookaheadOk = false;
            break;
          }
        }
        if (!lookaheadOk) continue;

        if (rule.ignore) {
          break; // Guard matched -> stop evaluating contextual rules at this position
        }
        const replGlyph = rule.replacement ? byProductionName.get(rule.replacement) : undefined;
        if (replGlyph) {
          next[pos] = {
            ...current,
            glyph: replGlyph,
            targetForm: replGlyph.form,
          };
        }
        break;
      }
    }
    seq = next;
  }

  // 2) Ligature rules (longest match first)
  const ligRules = parsedFea.ligatures
    .filter(
      (r) =>
        r.feature === featureTag &&
        r.components.length >= 2 &&
        byProductionName.has(r.by),
    )
    .sort((a, b) => b.components.length - a.components.length);

  if (ligRules.length > 0) {
    const nextSeq: WorkingToken[] = [];
    let pos = 0;
    while (pos < seq.length) {
      const tok = seq[pos];
      if (!tok.glyph || tok.kind === 'whitespace' || tok.kind === 'uncovered') {
        nextSeq.push(tok);
        pos += 1;
        continue;
      }
      let matched = null;
      for (const rule of ligRules) {
        if (pos + rule.components.length > seq.length) continue;
        let ok = true;
        for (let k = 0; k < rule.components.length; k += 1) {
          const cand = seq[pos + k];
          if (
            !cand.glyph ||
            cand.runIndex !== tok.runIndex ||
            cand.glyph.productionName !== rule.components[k]
          ) {
            ok = false;
            break;
          }
        }
        if (ok) {
          matched = rule;
          break;
        }
      }
      if (matched) {
        const span = seq.slice(pos, pos + matched.components.length);
        const replGlyph = byProductionName.get(matched.by)!;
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
        pos += matched.components.length;
      } else {
        nextSeq.push(tok);
        pos += 1;
      }
    }
    seq = nextSeq;
  }

  // 3) Single substitutions
  const singleMap = new Map<string, GlyphDefinition>();
  for (const s of parsedFea.singles) {
    if (s.feature !== featureTag || singleMap.has(s.sub)) continue;
    const dst = byProductionName.get(s.by);
    if (dst) singleMap.set(s.sub, dst);
  }
  if (singleMap.size > 0) {
    seq = seq.map((tok) => {
      if (!tok.glyph || tok.kind === 'whitespace' || tok.kind === 'uncovered') return tok;
      const dst = singleMap.get(tok.glyph.productionName);
      return dst ? { ...tok, glyph: dst, targetForm: dst.form } : tok;
    });
  }

  return seq;
}
