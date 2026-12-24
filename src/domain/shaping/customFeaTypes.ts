// ---------------------------------------------------------------------------
// Shared Types & Tokenizer for Adobe OpenType FEA Subset Parser (Wave 4)
// ---------------------------------------------------------------------------

const CV_FEA_FEATURES = Array.from(
  { length: 99 },
  (_, index) => `cv${String(index + 1).padStart(2, '0')}`,
) as ReadonlyArray<`cv${string}`>;

export const SUPPORTED_CUSTOM_FEA_FEATURES = [
  'locl',
  'ccmp',
  'aalt',
  'isol',
  'init',
  'medi',
  'fina',
  'rlig',
  'calt',
  'clig',
  'liga',
  'dlig',
  'cswh',
  'swsh',
  'titl',
  'jalt',
  'ornm',
  'ss01',
  'ss02',
  'ss03',
  'ss04',
  'ss05',
  'ss06',
  'ss07',
  'ss08',
  'ss09',
  'ss10',
  'ss11',
  'ss12',
  'ss13',
  'ss14',
  'ss15',
  'ss16',
  'ss17',
  'ss18',
  'ss19',
  'ss20',
  ...CV_FEA_FEATURES,
  'salt',
  'rand',
] as const;

export type SupportedCustomFeaFeature = (typeof SUPPORTED_CUSTOM_FEA_FEATURES)[number];

export const SUPPORTED_FEATURE_SET = new Set<string>(SUPPORTED_CUSTOM_FEA_FEATURES);

export type CustomFeaDiagnosticSeverity = 'error' | 'warning';

export interface CustomFeaDiagnostic {
  line: number;
  column: number;
  severity: CustomFeaDiagnosticSeverity;
  code: string;
  messageEn: string;
  messageAr: string;
}

export interface ParsedFeaSingleRule {
  feature: SupportedCustomFeaFeature;
  sub: string;
  by: string;
  line: number;
}

export interface ParsedFeaLigatureRule {
  feature: SupportedCustomFeaFeature;
  components: string[];
  by: string;
  line: number;
}

export interface ParsedFeaContextualRule {
  feature: SupportedCustomFeaFeature;
  backtrackSets: string[][];
  target: string;
  lookaheadSets: string[][];
  replacement: string | null;
  ignore: boolean;
  line: number;
}

export interface ParsedCustomFeaResult {
  diagnostics: CustomFeaDiagnostic[];
  errorCount: number;
  warningCount: number;
  classes: Record<string, string[]>;
  singles: ParsedFeaSingleRule[];
  ligatures: ParsedFeaLigatureRule[];
  contextual: ParsedFeaContextualRule[];
  stats: {
    totalRules: number;
    featuresUsed: SupportedCustomFeaFeature[];
    classesDefined: number;
    ignoreRulesCount: number;
  };
}

export interface FeaToken {
  kind: 'ident' | 'class' | 'symbol';
  value: string;
  line: number;
  column: number;
}

export interface ResolvedGlyphAtom {
  glyphs: string[];
  marked: boolean;
  line: number;
  column: number;
}

export function tokenizeFea(source: string): FeaToken[] {
  const tokens: FeaToken[] = [];
  let i = 0;
  let line = 1;
  let column = 1;

  const advance = (count = 1) => {
    for (let k = 0; k < count && i < source.length; k += 1) {
      if (source[i] === '\n') {
        line += 1;
        column = 1;
      } else {
        column += 1;
      }
      i += 1;
    }
  };

  while (i < source.length) {
    const ch = source[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      advance();
      continue;
    }
    if (ch === '#') {
      while (i < source.length && source[i] !== '\n') advance();
      continue;
    }
    if (
      ch === '{' ||
      ch === '}' ||
      ch === '[' ||
      ch === ']' ||
      ch === '=' ||
      ch === ';' ||
      ch === "'"
    ) {
      tokens.push({ kind: 'symbol', value: ch, line, column });
      advance();
      continue;
    }
    if (ch === '@') {
      const startLine = line;
      const startCol = column;
      let val = '@';
      advance();
      while (i < source.length && /[A-Za-z0-9_.\-]/.test(source[i])) {
        val += source[i];
        advance();
      }
      tokens.push({ kind: 'class', value: val, line: startLine, column: startCol });
      continue;
    }
    if (ch === '\\' || /[A-Za-z0-9_.\-+]/.test(ch)) {
      const startLine = line;
      const startCol = column;
      let val = '';
      if (ch === '\\') advance();
      while (i < source.length && /[A-Za-z0-9_.\-+]/.test(source[i])) {
        val += source[i];
        advance();
      }
      if (val.length > 0) {
        tokens.push({ kind: 'ident', value: val, line: startLine, column: startCol });
      }
      continue;
    }
    tokens.push({ kind: 'symbol', value: ch, line, column });
    advance();
  }

  return tokens;
}
