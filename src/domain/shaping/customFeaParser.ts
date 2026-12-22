import {
  SUPPORTED_CUSTOM_FEA_FEATURES,
  SUPPORTED_FEATURE_SET,
  tokenizeFea,
  type CustomFeaDiagnostic,
  type CustomFeaDiagnosticSeverity,
  type FeaToken,
  type ParsedCustomFeaResult,
  type ParsedFeaContextualRule,
  type ParsedFeaLigatureRule,
  type ParsedFeaSingleRule,
  type ResolvedGlyphAtom,
  type SupportedCustomFeaFeature,
} from './customFeaTypes';

export {
  SUPPORTED_CUSTOM_FEA_FEATURES,
  type CustomFeaDiagnostic,
  type CustomFeaDiagnosticSeverity,
  type ParsedCustomFeaResult,
  type ParsedFeaContextualRule,
  type ParsedFeaLigatureRule,
  type ParsedFeaSingleRule,
  type SupportedCustomFeaFeature,
};

const MAX_LIGATURE_EXPANSION = 128;

export function parseCustomFea(
  source: string,
  availableGlyphNames?: ReadonlySet<string>,
): ParsedCustomFeaResult {
  const diagnostics: CustomFeaDiagnostic[] = [];
  const classes = new Map<string, string[]>();
  const namedLookups = new Map<string, FeaToken[]>();
  const singles: ParsedFeaSingleRule[] = [];
  const ligatures: ParsedFeaLigatureRule[] = [];
  const contextual: ParsedFeaContextualRule[] = [];
  const featuresUsedSet = new Set<SupportedCustomFeaFeature>();

  const pushDiag = (
    severity: CustomFeaDiagnosticSeverity,
    line: number,
    column: number,
    code: string,
    messageEn: string,
    messageAr: string,
  ) => {
    diagnostics.push({ line, column, severity, code, messageEn, messageAr });
  };

  const trimmed = source.trim();
  if (!trimmed) {
    return {
      diagnostics: [],
      errorCount: 0,
      warningCount: 0,
      classes: {},
      singles: [],
      ligatures: [],
      contextual: [],
      stats: {
        totalRules: 0,
        featuresUsed: [],
        classesDefined: 0,
        ignoreRulesCount: 0,
      },
    };
  }

  const tokens = tokenizeFea(source);
  let pos = 0;

  const peek = (offset = 0): FeaToken | undefined => tokens[pos + offset];
  const next = (): FeaToken | undefined => tokens[pos++];

  const validateGlyphName = (name: string, line: number, column: number): boolean => {
    if (!availableGlyphNames) return true;
    if (availableGlyphNames.has(name)) return true;
    pushDiag(
      'error',
      line,
      column,
      'unknown_glyph',
      `Glyph "${name}" does not exist in this project's inventory.`,
      `الحرف "${name}" غير موجود في مخزون حروف هذا المشروع.`,
    );
    return false;
  };

  const expandInlineClass = (
    tokList: FeaToken[],
    startIdx: number,
  ): { glyphs: string[]; nextIdx: number; valid: boolean } => {
    const openTok = tokList[startIdx];
    let idx = startIdx + 1;
    const out: string[] = [];
    let valid = true;

    while (idx < tokList.length && !(tokList[idx].kind === 'symbol' && tokList[idx].value === ']')) {
      const tok = tokList[idx];
      if (tok.kind === 'class') {
        const members = classes.get(tok.value);
        if (!members) {
          pushDiag(
            'error',
            tok.line,
            tok.column,
            'unknown_class',
            `Undefined glyph class "${tok.value}". Define it before use.`,
            `فئة الحروف "${tok.value}" غير معرّفة. يرجى تعريفها قبل الاستخدام.`,
          );
          valid = false;
        } else {
          out.push(...members);
        }
      } else if (tok.kind === 'ident') {
        if (validateGlyphName(tok.value, tok.line, tok.column)) {
          out.push(tok.value);
        } else {
          valid = false;
        }
      } else {
        pushDiag(
          'error',
          tok.line,
          tok.column,
          'invalid_class_member',
          `Unexpected token "${tok.value}" inside glyph class [...].`,
          `رمز غير متوقع "${tok.value}" داخل فئة الحروف [...].`,
        );
        valid = false;
      }
      idx += 1;
    }

    if (idx >= tokList.length) {
      pushDiag(
        'error',
        openTok.line,
        openTok.column,
        'unclosed_class',
        'Unclosed glyph class bracket "[". Expected "]".',
        'قوس فئة الحروف "[" غير مغلق. المتوقع "]".',
      );
      return { glyphs: [], nextIdx: idx, valid: false };
    }

    if (out.length === 0 && valid) {
      pushDiag(
        'warning',
        openTok.line,
        openTok.column,
        'empty_class',
        'Empty glyph class "[]".',
        'فئة حروف فارغة "[]".',
      );
      valid = false;
    }

    return { glyphs: Array.from(new Set(out)), nextIdx: idx + 1, valid };
  };

  const parseClassDefinition = (stmt: FeaToken[]) => {
    const nameTok = stmt[0];
    if (nameTok.value.length <= 1) {
      pushDiag(
        'error',
        nameTok.line,
        nameTok.column,
        'invalid_class_name',
        'Glyph class name after "@" cannot be empty.',
        'لا يمكن أن يكون اسم فئة الحروف بعد "@" فارغاً.',
      );
      return;
    }
    if (stmt.length < 4 || stmt[1].value !== '=' || stmt[2].value !== '[') {
      pushDiag(
        'error',
        nameTok.line,
        nameTok.column,
        'invalid_class_syntax',
        `Expected class syntax: ${nameTok.value} = [glyph1 glyph2];`,
        `صياغة تعريف الفئة غير صحيحة. الصياغة المتوقعة: ${nameTok.value} = [glyph1 glyph2];`,
      );
      return;
    }

    const expanded = expandInlineClass(stmt, 2);
    if (expanded.valid) {
      classes.set(nameTok.value, expanded.glyphs);
    } else if (!classes.has(nameTok.value)) {
      // Register empty sentinel so later references don't cascade with duplicate errors if partial
      classes.set(nameTok.value, expanded.glyphs);
    }
  };

  const parseAtomSequence = (
    seqTokens: FeaToken[],
  ): { atoms: ResolvedGlyphAtom[]; valid: boolean } => {
    const atoms: ResolvedGlyphAtom[] = [];
    let valid = true;
    let idx = 0;

    while (idx < seqTokens.length) {
      const tok = seqTokens[idx];
      let glyphs: string[] = [];
      let atomValid = true;
      const startLine = tok.line;
      const startCol = tok.column;

      if (tok.kind === 'symbol' && tok.value === '[') {
        const res = expandInlineClass(seqTokens, idx);
        glyphs = res.glyphs;
        atomValid = res.valid;
        idx = res.nextIdx;
      } else if (tok.kind === 'class') {
        const members = classes.get(tok.value);
        if (!members) {
          pushDiag(
            'error',
            tok.line,
            tok.column,
            'unknown_class',
            `Undefined glyph class "${tok.value}". Define it before use.`,
            `فئة الحروف "${tok.value}" غير معرّفة. يرجى تعريفها قبل الاستخدام.`,
          );
          atomValid = false;
        } else if (members.length === 0) {
          atomValid = false;
        } else {
          glyphs = members;
        }
        idx += 1;
      } else if (tok.kind === 'ident') {
        if (validateGlyphName(tok.value, tok.line, tok.column)) {
          glyphs = [tok.value];
        } else {
          atomValid = false;
        }
        idx += 1;
      } else {
        pushDiag(
          'error',
          tok.line,
          tok.column,
          'unexpected_token',
          `Unexpected token "${tok.value}" in substitution rule.`,
          `رمز غير متوقع "${tok.value}" داخل قاعدة الاستبدال.`,
        );
        atomValid = false;
        idx += 1;
      }

      let marked = false;
      if (idx < seqTokens.length && seqTokens[idx].kind === 'symbol' && seqTokens[idx].value === "'") {
        marked = true;
        idx += 1;
      }

      if (!atomValid) {
        valid = false;
      }
      atoms.push({ glyphs, marked, line: startLine, column: startCol });
    }

    return { atoms, valid };
  };

  const evaluateRuleStatement = (
    stmt: FeaToken[],
    featureTag: SupportedCustomFeaFeature | null,
    lookupDepth = 0,
  ) => {
    if (stmt.length === 0) return;
    const first = stmt[0];

    // Class definition inside feature/lookup
    if (first.kind === 'class') {
      parseClassDefinition(stmt);
      return;
    }

    // Harmless OpenType directives
    if (
      first.kind === 'ident' &&
      (first.value === 'script' ||
        first.value === 'language' ||
        first.value === 'languagesystem' ||
        first.value === 'lookupflag')
    ) {
      return;
    }

    // Reference to named lookup: `lookup my_lookup;`
    if (first.kind === 'ident' && first.value === 'lookup' && stmt.length === 2) {
      const lookupName = stmt[1].value;
      const bodyTokens = namedLookups.get(lookupName);
      if (!bodyTokens) {
        pushDiag(
          'error',
          stmt[1].line,
          stmt[1].column,
          'unknown_lookup',
          `Referenced lookup "${lookupName}" is not defined.`,
          `جدول البحث المشار إليه "${lookupName}" غير معرّف.`,
        );
        return;
      }
      if (lookupDepth > 4) {
        pushDiag(
          'error',
          stmt[1].line,
          stmt[1].column,
          'lookup_cycle',
          `Recursive lookup reference detected for "${lookupName}".`,
          `تم اكتشاف استدعاء دائري لجدول البحث "${lookupName}".`,
        );
        return;
      }
      if (featureTag) {
        evaluateBlockTokens(bodyTokens, featureTag, lookupDepth + 1);
      }
      return;
    }

    const isIgnoreSub =
      first.kind === 'ident' &&
      first.value === 'ignore' &&
      stmt[1]?.kind === 'ident' &&
      (stmt[1].value === 'sub' || stmt[1].value === 'substitute');

    const isSub =
      first.kind === 'ident' && (first.value === 'sub' || first.value === 'substitute');

    if (!isIgnoreSub && !isSub) {
      pushDiag(
        'error',
        first.line,
        first.column,
        'unsupported_statement',
        `Unsupported statement starting with "${first.value}". Supported: @class, feature, lookup, sub, ignore sub.`,
        `عبارة غير مدعومة تبدأ بـ "${first.value}". العبارات المدعومة: @class، feature، lookup، sub، ignore sub.`,
      );
      return;
    }

    if (!featureTag) {
      pushDiag(
        'error',
        first.line,
        first.column,
        'rule_outside_feature',
        'Substitution rules must be placed inside a "feature <tag> { ... } <tag>;" block.',
        'يجب وضع قواعد الاستبدال داخل كتلة "feature <tag> { ... } <tag>;".',
      );
      return;
    }

    // Handle `ignore sub backtrack target' lookahead;`
    if (isIgnoreSub) {
      const lhsTokens = stmt.slice(2);
      if (lhsTokens.length === 0) {
        pushDiag(
          'error',
          first.line,
          first.column,
          'empty_ignore_sub',
          '"ignore sub" requires a glyph sequence with a marked target (e.g. ignore sub reh beh.init\';).',
          'تتطلب "ignore sub" تسلسلاً يحتوي على حرف هدف مع علامة الاقتباس المفردة (\').',
        );
        return;
      }
      const parsedLhs = parseAtomSequence(lhsTokens);
      if (!parsedLhs.valid) return;

      const markedIndices = parsedLhs.atoms
        .map((a, idx) => (a.marked ? idx : -1))
        .filter((idx) => idx >= 0);

      if (markedIndices.length !== 1) {
        pushDiag(
          'error',
          first.line,
          first.column,
          'ignore_mark_count',
          '"ignore sub" must mark exactly one target glyph/class with an apostrophe (\').',
          'يجب تحديد هدف واحد بالضبط بعلامة (\') داخل عبارة "ignore sub".',
        );
        return;
      }

      const targetIdx = markedIndices[0];
      const backtrackSets = parsedLhs.atoms.slice(0, targetIdx).map((a) => a.glyphs);
      const targetAtom = parsedLhs.atoms[targetIdx];
      const lookaheadSets = parsedLhs.atoms.slice(targetIdx + 1).map((a) => a.glyphs);

      featuresUsedSet.add(featureTag);
      for (const targetGlyph of targetAtom.glyphs) {
        contextual.push({
          feature: featureTag,
          backtrackSets,
          target: targetGlyph,
          lookaheadSets,
          replacement: null,
          ignore: true,
          line: first.line,
        });
      }
      return;
    }

    // Handle `sub ... by ...;`
    const bodyTokens = stmt.slice(1);
    const byIdx = bodyTokens.findIndex((t) => t.kind === 'ident' && t.value === 'by');
    if (byIdx <= 0 || byIdx >= bodyTokens.length - 1) {
      pushDiag(
        'error',
        first.line,
        first.column,
        'missing_by_clause',
        'Invalid "sub" syntax. Expected: sub <source> by <replacement>;',
        'صياغة "sub" غير مكتملة. المتوقع: sub <المصدر> by <البديل>;',
      );
      return;
    }

    const lhsTokens = bodyTokens.slice(0, byIdx);
    const rhsTokens = bodyTokens.slice(byIdx + 1);
    const parsedLhs = parseAtomSequence(lhsTokens);
    const parsedRhs = parseAtomSequence(rhsTokens);
    if (!parsedLhs.valid || !parsedRhs.valid) return;

    const markedIndices = parsedLhs.atoms
      .map((a, idx) => (a.marked ? idx : -1))
      .filter((idx) => idx >= 0);

    // 1) Contextual Substitution (`sub backtrack target' lookahead by replacement;`)
    if (markedIndices.length > 0) {
      if (markedIndices.length > 1) {
        pushDiag(
          'error',
          first.line,
          first.column,
          'multiple_marked_targets',
          'Contextual substitution supports marking one target glyph/class (\') per statement.',
          'يدعم الاستبدال السياقي تحديد هدف واحد فقط بعلامة (\') في كل سطر.',
        );
        return;
      }
      if (parsedRhs.atoms.length !== 1) {
        pushDiag(
          'error',
          rhsTokens[0].line,
          rhsTokens[0].column,
          'contextual_rhs_count',
          'Contextual substitution replacement after "by" must be a single glyph or matching glyph class.',
          'يجب أن يكون البديل بعد "by" في الاستبدال السياقي حرفاً واحداً أو فئة مطابقة.',
        );
        return;
      }

      const targetIdx = markedIndices[0];
      const backtrackSets = parsedLhs.atoms.slice(0, targetIdx).map((a) => a.glyphs);
      const targetGlyphs = parsedLhs.atoms[targetIdx].glyphs;
      const lookaheadSets = parsedLhs.atoms.slice(targetIdx + 1).map((a) => a.glyphs);
      const replGlyphs = parsedRhs.atoms[0].glyphs;

      if (replGlyphs.length !== 1 && replGlyphs.length !== targetGlyphs.length) {
        pushDiag(
          'error',
          rhsTokens[0].line,
          rhsTokens[0].column,
          'class_length_mismatch',
          `Replacement class length (${replGlyphs.length}) must be 1 or match target class length (${targetGlyphs.length}).`,
          `عدد حروف فئة البديل (${replGlyphs.length}) يجب أن يكون 1 أو مطابقاً لعدد حروف الهدف (${targetGlyphs.length}).`,
        );
        return;
      }

      featuresUsedSet.add(featureTag);
      for (let k = 0; k < targetGlyphs.length; k += 1) {
        const replacement = replGlyphs.length === 1 ? replGlyphs[0] : replGlyphs[k];
        contextual.push({
          feature: featureTag,
          backtrackSets,
          target: targetGlyphs[k],
          lookaheadSets,
          replacement,
          ignore: false,
          line: first.line,
        });
      }
      return;
    }

    // 2) Single Substitution (`sub A by B;` or `sub @clsA by @clsB;`)
    if (parsedLhs.atoms.length === 1) {
      if (parsedRhs.atoms.length !== 1) {
        pushDiag(
          'error',
          rhsTokens[0].line,
          rhsTokens[0].column,
          'single_rhs_count',
          'Single substitution expects one replacement glyph or matching class after "by".',
          'يتطلب الاستبدال المفرد حرفاً بديلاً واحداً أو فئة مطابقة بعد "by".',
        );
        return;
      }

      const srcGlyphs = parsedLhs.atoms[0].glyphs;
      const dstGlyphs = parsedRhs.atoms[0].glyphs;
      if (dstGlyphs.length !== 1 && dstGlyphs.length !== srcGlyphs.length) {
        pushDiag(
          'error',
          rhsTokens[0].line,
          rhsTokens[0].column,
          'class_length_mismatch',
          `Replacement class length (${dstGlyphs.length}) must be 1 or match source class length (${srcGlyphs.length}).`,
          `عدد حروف فئة البديل (${dstGlyphs.length}) يجب أن يكون 1 أو مطابقاً لعدد حروف المصدر (${srcGlyphs.length}).`,
        );
        return;
      }

      featuresUsedSet.add(featureTag);
      for (let k = 0; k < srcGlyphs.length; k += 1) {
        singles.push({
          feature: featureTag,
          sub: srcGlyphs[k],
          by: dstGlyphs.length === 1 ? dstGlyphs[0] : dstGlyphs[k],
          line: first.line,
        });
      }
      return;
    }

    // 3) Ligature Substitution (`sub A B [C] by L;`)
    if (parsedLhs.atoms.length >= 2) {
      if (parsedRhs.atoms.length !== 1 || parsedRhs.atoms[0].glyphs.length !== 1) {
        pushDiag(
          'error',
          rhsTokens[0].line,
          rhsTokens[0].column,
          'ligature_rhs_single',
          'Ligature substitution must produce exactly one target ligature glyph after "by".',
          'يجب أن ينتج الاستبدال الرباطي حرف رباط واحد فقط بعد "by".',
        );
        return;
      }

      const replacement = parsedRhs.atoms[0].glyphs[0];
      let combos: string[][] = [[]];
      for (const atom of parsedLhs.atoms) {
        const nextCombos: string[][] = [];
        for (const prefix of combos) {
          for (const g of atom.glyphs) {
            if (nextCombos.length >= MAX_LIGATURE_EXPANSION) break;
            nextCombos.push([...prefix, g]);
          }
          if (nextCombos.length >= MAX_LIGATURE_EXPANSION) break;
        }
        combos = nextCombos;
      }

      if (combos.length >= MAX_LIGATURE_EXPANSION) {
        pushDiag(
          'warning',
          first.line,
          first.column,
          'ligature_expansion_capped',
          `Ligature class expansion was capped at ${MAX_LIGATURE_EXPANSION} combinations.`,
          `تم تحديد توسّع فئات الرباط عند ${MAX_LIGATURE_EXPANSION} تركيبة للحفاظ على الأداء.`,
        );
      }

      featuresUsedSet.add(featureTag);
      for (const components of combos) {
        ligatures.push({
          feature: featureTag,
          components,
          by: replacement,
          line: first.line,
        });
      }
    }
  };

  const evaluateBlockTokens = (
    blockTokens: FeaToken[],
    featureTag: SupportedCustomFeaFeature | null,
    lookupDepth = 0,
  ) => {
    let idx = 0;
    while (idx < blockTokens.length) {
      const tok = blockTokens[idx];

      // Nested `lookup <name> { ... } <name>;` inside a feature block
      if (
        tok.kind === 'ident' &&
        tok.value === 'lookup' &&
        blockTokens[idx + 1]?.kind === 'ident' &&
        blockTokens[idx + 2]?.kind === 'symbol' &&
        blockTokens[idx + 2]?.value === '{'
      ) {
        const lookupName = blockTokens[idx + 1].value;
        idx += 3;
        const inner: FeaToken[] = [];
        let braceDepth = 1;
        while (idx < blockTokens.length && braceDepth > 0) {
          const cur = blockTokens[idx];
          if (cur.kind === 'symbol' && cur.value === '{') braceDepth += 1;
          else if (cur.kind === 'symbol' && cur.value === '}') {
            braceDepth -= 1;
            if (braceDepth === 0) break;
          }
          inner.push(cur);
          idx += 1;
        }
        if (braceDepth !== 0) {
          pushDiag(
            'error',
            tok.line,
            tok.column,
            'unclosed_lookup',
            `Unclosed lookup block "${lookupName}". Expected "}".`,
            `كتلة جدول البحث "${lookupName}" غير مغلقة. المتوقع "}".`,
          );
          return;
        }
        idx += 1; // skip '}'
        if (blockTokens[idx]?.kind === 'ident' && blockTokens[idx].value === lookupName) {
          idx += 1;
        }
        if (blockTokens[idx]?.kind === 'symbol' && blockTokens[idx].value === ';') {
          idx += 1;
        }
        namedLookups.set(lookupName, inner);
        evaluateBlockTokens(inner, featureTag, lookupDepth + 1);
        continue;
      }

      // Collect one semicolon-terminated statement
      const stmt: FeaToken[] = [];
      const stmtStart = tok;
      while (idx < blockTokens.length && !(blockTokens[idx].kind === 'symbol' && blockTokens[idx].value === ';')) {
        stmt.push(blockTokens[idx]);
        idx += 1;
      }

      if (idx >= blockTokens.length) {
        if (stmt.length > 0) {
          pushDiag(
            'error',
            stmt[stmt.length - 1].line,
            stmt[stmt.length - 1].column,
            'missing_semicolon',
            `Missing ";" at the end of statement starting with "${stmtStart.value}".`,
            `الفاصلة المنقوطة ";" مفقودة في نهاية السطر الذي يبدأ بـ "${stmtStart.value}".`,
          );
        }
        break;
      }

      idx += 1; // consume ';'
      evaluateRuleStatement(stmt, featureTag, lookupDepth);
    }
  };

  // Top-level parse loop
  while (pos < tokens.length) {
    const tok = peek()!;

    // Top-level `feature <tag> { ... } <tag>;`
    if (tok.kind === 'ident' && tok.value === 'feature') {
      next();
      const tagTok = next();
      if (!tagTok || tagTok.kind !== 'ident') {
        pushDiag(
          'error',
          tok.line,
          tok.column,
          'missing_feature_tag',
          'Expected a 4-letter OpenType feature tag after "feature" (e.g. calt, rlig, ss01).',
          'متوقع وسم ميزة OpenType من 4 أحرف بعد "feature" (مثل calt أو rlig أو ss01).',
        );
        break;
      }

      const openBrace = next();
      if (!openBrace || openBrace.kind !== 'symbol' || openBrace.value !== '{') {
        pushDiag(
          'error',
          tagTok.line,
          tagTok.column,
          'missing_open_brace',
          `Expected "{" after "feature ${tagTok.value}".`,
          `متوقع "{" بعد "feature ${tagTok.value}".`,
        );
        continue;
      }

      const innerTokens: FeaToken[] = [];
      let depth = 1;
      while (pos < tokens.length && depth > 0) {
        const cur = next()!;
        if (cur.kind === 'symbol' && cur.value === '{') {
          depth += 1;
          innerTokens.push(cur);
        } else if (cur.kind === 'symbol' && cur.value === '}') {
          depth -= 1;
          if (depth > 0) innerTokens.push(cur);
        } else {
          innerTokens.push(cur);
        }
      }

      if (depth !== 0) {
        pushDiag(
          'error',
          tok.line,
          tok.column,
          'unclosed_feature',
          `Unclosed feature block "${tagTok.value}". Expected "} ${tagTok.value};".`,
          `كتلة الميزة "${tagTok.value}" غير مغلقة. المتوقع "} ${tagTok.value};".`,
        );
        break;
      }

      const closeTagTok = peek();
      if (closeTagTok?.kind === 'ident') {
        next();
        if (closeTagTok.value !== tagTok.value) {
          pushDiag(
            'error',
            closeTagTok.line,
            closeTagTok.column,
            'mismatched_closing_tag',
            `Closing feature tag "${closeTagTok.value}" does not match opening tag "${tagTok.value}".`,
            `وسم إغلاق الميزة "${closeTagTok.value}" لا يطابق وسم الفتح "${tagTok.value}".`,
          );
        }
      } else {
        pushDiag(
          'error',
          tok.line,
          tok.column,
          'missing_closing_tag',
          `Expected closing tag "${tagTok.value};" after "}".`,
          `متوقع وسم الإغلاق "${tagTok.value};" بعد "}".`,
        );
      }

      if (peek()?.kind === 'symbol' && peek()?.value === ';') {
        next();
      } else {
        pushDiag(
          'error',
          closeTagTok?.line ?? tok.line,
          closeTagTok?.column ?? tok.column,
          'missing_semicolon',
          `Missing ";" after closing feature "${tagTok.value}".`,
          `الفاصلة المنقوطة ";" مفقودة بعد إغلاق الميزة "${tagTok.value}".`,
        );
      }

      if (!SUPPORTED_FEATURE_SET.has(tagTok.value)) {
        pushDiag(
          'error',
          tagTok.line,
          tagTok.column,
          'unsupported_feature',
          `Feature tag "${tagTok.value}" is not supported for GSUB injection. Supported: ${SUPPORTED_CUSTOM_FEA_FEATURES.join(', ')}.`,
          `الميزة "${tagTok.value}" غير مدعومة للحقن في جدول GSUB. المدعوم: ${SUPPORTED_CUSTOM_FEA_FEATURES.join(', ')}.`,
        );
        continue;
      }

      const beforeCount = singles.length + ligatures.length + contextual.length;
      evaluateBlockTokens(innerTokens, tagTok.value as SupportedCustomFeaFeature);
      const afterCount = singles.length + ligatures.length + contextual.length;
      if (afterCount === beforeCount && innerTokens.length === 0) {
        pushDiag(
          'warning',
          tagTok.line,
          tagTok.column,
          'empty_feature',
          `Feature block "${tagTok.value}" is empty.`,
          `كتلة الميزة "${tagTok.value}" فارغة ولا تحتوي قواعد.`,
        );
      }
      continue;
    }

    // Top-level named `lookup <name> { ... } <name>;`
    if (
      tok.kind === 'ident' &&
      tok.value === 'lookup' &&
      peek(1)?.kind === 'ident' &&
      peek(2)?.kind === 'symbol' &&
      peek(2)?.value === '{'
    ) {
      next(); // lookup
      const nameTok = next()!;
      next(); // {
      const innerTokens: FeaToken[] = [];
      let depth = 1;
      while (pos < tokens.length && depth > 0) {
        const cur = next()!;
        if (cur.kind === 'symbol' && cur.value === '{') {
          depth += 1;
          innerTokens.push(cur);
        } else if (cur.kind === 'symbol' && cur.value === '}') {
          depth -= 1;
          if (depth > 0) innerTokens.push(cur);
        } else {
          innerTokens.push(cur);
        }
      }
      if (depth !== 0) {
        pushDiag(
          'error',
          tok.line,
          tok.column,
          'unclosed_lookup',
          `Unclosed lookup block "${nameTok.value}".`,
          `كتلة جدول البحث "${nameTok.value}" غير مغلقة.`,
        );
        break;
      }
      if (peek()?.kind === 'ident') next();
      if (peek()?.kind === 'symbol' && peek()?.value === ';') next();
      namedLookups.set(nameTok.value, innerTokens);
      continue;
    }

    // Top-level statement terminated by `;` (e.g. `@class = [...];` or `languagesystem ...;`)
    const stmt: FeaToken[] = [];
    while (pos < tokens.length && !(peek()!.kind === 'symbol' && peek()!.value === ';')) {
      stmt.push(next()!);
    }
    if (pos >= tokens.length) {
      if (stmt.length > 0) {
        pushDiag(
          'error',
          stmt[stmt.length - 1].line,
          stmt[stmt.length - 1].column,
          'missing_semicolon',
          `Missing ";" at end of statement starting with "${stmt[0].value}".`,
          `الفاصلة المنقوطة ";" مفقودة في نهاية العبارة التي تبدأ بـ "${stmt[0].value}".`,
        );
      }
      break;
    }
    next(); // consume ';'
    evaluateRuleStatement(stmt, null);
  }

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;
  const ignoreRulesCount = contextual.filter((r) => r.ignore).length;

  return {
    diagnostics,
    errorCount,
    warningCount,
    classes: Object.fromEntries(classes.entries()),
    singles,
    ligatures,
    contextual,
    stats: {
      totalRules: singles.length + ligatures.length + contextual.length,
      featuresUsed: Array.from(featuresUsedSet),
      classesDefined: classes.size,
      ignoreRulesCount,
    },
  };
}
