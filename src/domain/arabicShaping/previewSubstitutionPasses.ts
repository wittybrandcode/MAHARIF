import { splitIntoBidiRuns, type BidiDirection } from '../bidiRuns';
import type {
  ArabicLanguageSystemTag,
  FontProject,
  GlyphDefinition,
} from '../types';
import type { WorkingToken } from './shapingRulePasses';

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

export interface RawLogicalUnit {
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

export function buildLogicalUnitsFromText(
  text: string,
  enableMandatoryLamAlef: boolean,
  nominalByChar: ReadonlyMap<string, GlyphDefinition>,
  byProductionName: ReadonlyMap<string, GlyphDefinition>,
): RawLogicalUnit[] {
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

      if (enableMandatoryLamAlef && ch === LAM_CHAR) {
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

  return units;
}

export function applyLocalizationPass(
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
    return { ...tok, glyph: repl };
  });
}

export function applyCompositionPass(
  working: WorkingToken[],
  project: FontProject,
  byProductionName: ReadonlyMap<string, GlyphDefinition>,
): WorkingToken[] {
  const sc = project.shapingConfig;
  if (sc.enableGlyphComposition === false) return working;
  const rules = (sc.compositionRules ?? []).filter((r) => r.enabled);
  if (rules.length === 0) return working;

  let current = working;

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
