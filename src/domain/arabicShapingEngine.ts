import {
  computeCompoundMarkAttachments,
  type MarkAttachmentPreview,
} from './anchorEngine';
import { splitIntoBidiRuns, type BidiDirection } from './bidiRuns';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from './componentResolver';
import { buildKerningLookup } from './kerningEngine';
import type {
  ContextualShapingRule,
  CoverageConfig,
  CustomLigatureRule,
  FontProject,
  GlyphDefinition,
  GlyphForm,
  OpenTypeFeatureTag,
  ShapingConfig,
  StylisticSetTag,
} from './types';

export interface ShapingPresetDefinition {
  id: ShapingConfig['preset'];
  label: string;
  labelAr: string;
  description: string;
  descriptionAr: string;
  featuresSummary: string;
}

export const SHAPING_PRESETS: ShapingPresetDefinition[] = [
  {
    id: 'standard_arabic',
    label: 'Standard Arabic',
    labelAr: 'العربية القياسية',
    description:
      'Essential joining forms (isol, init, medi, fina) plus mandatory Lam-Alef ligatures where covered.',
    descriptionAr:
      'أشكال الربط الأساسية (isol، init، medi، fina) مع تراكيب لام-ألف الإلزامية عند شمولها في التغطية.',
    featuresSummary: 'isol · init · medi · fina · rlig',
  },
  {
    id: 'editorial_arabic',
    label: 'Editorial Arabic',
    labelAr: 'العربية التحريرية',
    description:
      'Complete Arabic typography profile with positional forms, Lam-Alef ligatures, diacritic mark attachment, and alternates.',
    descriptionAr:
      'ملف طباعي عربي متكامل يشمل الأشكال الموضعية وتراكيب لام-ألف وربط التشكيل والبدائل الأسلوبية.',
    featuresSummary: 'isol · init · medi · fina · rlig · mark · mkmk · salt',
  },
  {
    id: 'minimal_joining',
    label: 'Minimal Joining',
    labelAr: 'الربط الأساسي فقط',
    description:
      'Core contextual joining lookups only; ligatures, diacritics, and cursive anchors remain disabled.',
    descriptionAr:
      'جداول الربط السياقي الأساسية فقط؛ مع تعطيل التراكيب والتشكيل ومراسي الاتصال الخطي.',
    featuresSummary: 'isol · init · medi · fina',
  },
];

export function localizeShapingPreset(
  preset: ShapingPresetDefinition,
  locale: 'en' | 'ar' = 'en',
): { label: string; description: string } {
  return locale === 'ar'
    ? { label: preset.labelAr, description: preset.descriptionAr }
    : { label: preset.label, description: preset.description };
}

export function buildShapingConfigForPreset(
  preset: ShapingConfig['preset'],
  coverage: CoverageConfig,
  existing?: ShapingConfig,
): ShapingConfig {
  const preservedAdvanced = {
    customLigatures: existing?.customLigatures ?? [],
    contextualRules: existing?.contextualRules ?? [],
    stylisticSetLabels: existing?.stylisticSetLabels ?? {},
  };

  switch (preset) {
    case 'minimal_joining':
      return {
        preset: 'minimal_joining',
        enablePositionalForms: true,
        enableMandatoryLamAlef: false,
        enableMarkToBase: false,
        enableMarkToMark: false,
        enableCursiveAttachment: false,
        enableStylisticAlternates: false,
        enableContextualAlternates: false,
        enableDiscretionaryLigatures: false,
        ...preservedAdvanced,
      };
    case 'editorial_arabic':
      return {
        preset: 'editorial_arabic',
        enablePositionalForms: true,
        enableMandatoryLamAlef: coverage.ligatures,
        enableMarkToBase: coverage.diacritics,
        enableMarkToMark: coverage.diacritics,
        enableCursiveAttachment: false,
        enableStylisticAlternates: coverage.alternates,
        enableContextualAlternates: true,
        enableDiscretionaryLigatures: true,
        ...preservedAdvanced,
      };
    case 'standard_arabic':
    default:
      return {
        preset: 'standard_arabic',
        enablePositionalForms: true,
        enableMandatoryLamAlef: coverage.ligatures,
        enableMarkToBase: false,
        enableMarkToMark: false,
        enableCursiveAttachment: false,
        enableStylisticAlternates: false,
        enableContextualAlternates: true,
        enableDiscretionaryLigatures: true,
        ...preservedAdvanced,
      };
  }
}

export interface ShapingFeatureStatus {
  key:
    | 'enablePositionalForms'
    | 'enableMandatoryLamAlef'
    | 'enableMarkToBase'
    | 'enableMarkToMark'
    | 'enableCursiveAttachment'
    | 'enableStylisticAlternates';
  tag: string;
  title: string;
  description: string;
  enabled: boolean;
  supportedByCoverage: boolean;
  totalSlots: number;
  importedSlots: number;
  readySlots: number;
  anchorReadyNote?: string;
}

export interface ShapingReadinessSummary {
  features: ShapingFeatureStatus[];
  requiredPositionalTotal: number;
  requiredPositionalImported: number;
  requiredPositionalReady: number;
  missingRequiredFormsCount: number;
  ligatureTotal: number;
  ligatureReady: number;
  alternatesTotal: number;
  alternatesReady: number;
}

export function computeShapingReadinessSummary(
  project: FontProject,
  locale: 'en' | 'ar' = 'en',
): ShapingReadinessSummary {
  const tr = (en: string, ar: string) => (locale === 'ar' ? ar : en);
  const sc = project.shapingConfig;
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const positionalSlots = project.glyphs.filter(
    (g) =>
      (g.category === 'arabic_letters' || g.category === 'hamza_forms') &&
      g.required,
  );
  const positionalImported = positionalSlots.filter((g) => glyphHasResolvedArtwork(g, glyphsById)).length;
  const positionalReady = positionalSlots.filter((g) => g.status === 'ready').length;

  const ligatures = project.glyphs.filter((g) => g.category === 'ligatures');
  const ligaturesImported = ligatures.filter((g) => glyphHasResolvedArtwork(g, glyphsById)).length;
  const ligaturesReady = ligatures.filter((g) => g.status === 'ready').length;

  const marks = project.glyphs.filter((g) => g.category === 'diacritics');
  const marksImported = marks.filter((g) => glyphHasResolvedArtwork(g, glyphsById)).length;
  const marksReady = marks.filter((g) => g.status === 'ready').length;
  const marksWithMarkAnchors = marks.filter((g) =>
    g.anchors.some((a) => a.anchorClass === 'mark_top' || a.anchorClass === 'mark_bottom'),
  ).length;
  const marksWithStackAnchors = marks.filter(
    (g) =>
      g.anchors.some((a) => a.anchorClass === 'mark_top' || a.anchorClass === 'mark_bottom') &&
      g.anchors.some((a) => a.anchorClass === 'top' || a.anchorClass === 'bottom'),
  ).length;

  const basesWithAnchors = positionalSlots.filter((g) =>
    g.anchors.some((a) => a.anchorClass === 'top' || a.anchorClass === 'bottom'),
  ).length;

  const joiningGlyphs = project.glyphs.filter(
    (g) => g.joiningType === 'dual' || g.joiningType === 'right',
  );
  const cursiveReadyCount = joiningGlyphs.filter((g) =>
    g.anchors.some((a) => a.anchorClass === 'entry' || a.anchorClass === 'exit'),
  ).length;

  const alternates = project.glyphs.filter((g) => g.category === 'alternates');
  const alternatesImported = alternates.filter((g) => glyphHasResolvedArtwork(g, glyphsById)).length;
  const alternatesReady = alternates.filter((g) => g.status === 'ready').length;

  const features: ShapingFeatureStatus[] = [
    {
      key: 'enablePositionalForms',
      tag: 'isol · init · medi · fina',
      title: tr('Standard Arabic Positional Joining', 'الربط الموضعي العربي القياسي'),
      description: tr(
        'Substitutes isolated, initial, medial, and final shapes strictly according to dual/right/non-joining rules.',
        'يستبدل الأشكال المنعزلة والأولية والوسطية والنهائية بدقة وفق قواعد الاتصال الثنائي واليميني والمنفصل.',
      ),
      enabled: sc.enablePositionalForms,
      supportedByCoverage: true,
      totalSlots: positionalSlots.length,
      importedSlots: positionalImported,
      readySlots: positionalReady,
    },
    {
      key: 'enableMandatoryLamAlef',
      tag: 'rlig',
      title: tr('Mandatory Lam-Alef Ligatures', 'تراكيب لام-ألف الإلزامية'),
      description: tr(
        'Forms required isolated and final Lam-Alef ligatures (لا، لأ، لإ، لآ) automatically whenever Lam meets Alef.',
        'يكوّن تراكيب لام-ألف المنعزلة والنهائية (لا، لأ، لإ، لآ) تلقائياً عند التقاء اللام بالألف.',
      ),
      enabled: sc.enableMandatoryLamAlef,
      supportedByCoverage: project.coverage.ligatures,
      totalSlots: ligatures.length,
      importedSlots: ligaturesImported,
      readySlots: ligaturesReady,
    },
    {
      key: 'enableMarkToBase',
      tag: 'mark',
      title: tr('Mark-to-Base Diacritic Positioning', 'تموضع التشكيل فوق الحروف'),
      description: tr(
        'Positions Tashkeel marks above/below base letters using top/bottom and _top/_bottom anchors.',
        'يضبط تموضع الحركات والتشكيل أعلى وأسفل الحروف باستخدام مراسي top/bottom و _top/_bottom.',
      ),
      enabled: sc.enableMarkToBase,
      supportedByCoverage: project.coverage.diacritics,
      totalSlots: marks.length,
      importedSlots: marksImported,
      readySlots: marksReady,
      anchorReadyNote: tr(
        `${basesWithAnchors} base · ${marksWithMarkAnchors} mark anchors placed`,
        `${basesWithAnchors} حرف أساس · ${marksWithMarkAnchors} حركة بأنكورز`,
      ),
    },
    {
      key: 'enableMarkToMark',
      tag: 'mkmk',
      title: tr('Mark-to-Mark Stacking', 'تراكب الحركات فوق الحركات'),
      description: tr(
        'Stacks secondary vowels over Shadda or existing marks using paired stacking anchors.',
        'يركّب الحركات الثانوية فوق الشدة أو التشكيل القائم عبر مراسي التراكب المتقابلة.',
      ),
      enabled: sc.enableMarkToMark,
      supportedByCoverage: project.coverage.diacritics,
      totalSlots: marks.length,
      importedSlots: marksImported,
      readySlots: marksReady,
      anchorReadyNote: tr(
        `${marksWithStackAnchors} marks have stacking anchors`,
        `${marksWithStackAnchors} حركة تمتلك أنكورز تراكب`,
      ),
    },
    {
      key: 'enableCursiveAttachment',
      tag: 'curs',
      title: tr('Cursive Entry / Exit Attachment', 'التحام الدخول والخروج الخطي'),
      description: tr(
        'Aligns baseline or calligraphic entry/exit strokes cleanly across adjacent Arabic glyphs.',
        'يحاذي نقاط الدخول والخروج الخطية بدقة بين الحروف العربية المتجاورة.',
      ),
      enabled: sc.enableCursiveAttachment,
      supportedByCoverage: true,
      totalSlots: joiningGlyphs.length,
      importedSlots: joiningGlyphs.filter((g) => glyphHasResolvedArtwork(g, glyphsById)).length,
      readySlots: cursiveReadyCount,
      anchorReadyNote: tr(
        `${cursiveReadyCount} glyphs with entry/exit anchors`,
        `${cursiveReadyCount} حرفاً بأنكورز entry/exit`,
      ),
    },
    {
      key: 'enableStylisticAlternates',
      tag: 'salt',
      title: tr('Stylistic Swash Alternates', 'البدائل الأسلوبية'),
      description: tr(
        'Exposes optional alternate letterforms (such as Swash Kaf or Retroflex Yeh) through OpenType salt.',
        'يتيح الأشكال البديلة الاختيارية (مثل الكاف الممتدة أو الياء الراجعة) عبر ميزة OpenType salt.',
      ),
      enabled: sc.enableStylisticAlternates,
      supportedByCoverage: project.coverage.alternates,
      totalSlots: alternates.length,
      importedSlots: alternatesImported,
      readySlots: alternatesReady,
    },
  ];

  return {
    features,
    requiredPositionalTotal: positionalSlots.length,
    requiredPositionalImported: positionalImported,
    requiredPositionalReady: positionalReady,
    missingRequiredFormsCount: Math.max(0, positionalSlots.length - positionalImported),
    ligatureTotal: ligatures.length,
    ligatureReady: ligaturesReady,
    alternatesTotal: alternates.length,
    alternatesReady: alternatesReady,
  };
}

export interface ShapedAttachedMark {
  char: string;
  codePoint: string;
  glyph: GlyphDefinition | null;
  hasArtwork: boolean;
  isReady: boolean;
  attachmentPreview: MarkAttachmentPreview | null;
  anchored: boolean;
}

export interface ShapedPreviewToken {
  id: string;
  sourceText: string;
  codePoint: string;
  kind: 'glyph' | 'ligature' | 'whitespace' | 'uncovered';
  targetForm: GlyphForm | 'uncovered' | 'whitespace';
  expectedProductionName: string;
  glyph: GlyphDefinition | null;
  hasArtwork: boolean;
  isReady: boolean;
  advanceWidth: number;
  /** Kerning adjustment applied between this glyph (right) and the following glyph (left) in RTL order. */
  kernToNext: number;
  /** X origin of this glyph box in the RTL-laid-out specimen line (0 = left edge of line). */
  originX: number;
  /** Resolved BiDi direction for this token (`rtl` for Arabic, `ltr` for Latin/numeral runs). */
  direction?: BidiDirection;
  attachedMarks: ShapedAttachedMark[];
}

export interface ArabicShapingPreviewResult {
  /** Explicitly never claims HarfBuzz verification in Phase 5. */
  previewKind: 'inventory_simulation';
  verifiedByHarfBuzz: false;
  tokens: ShapedPreviewToken[];
  totalAdvanceWidth: number;
  stats: {
    totalRenderable: number;
    artworkReady: number;
    artworkImportedOrReady: number;
    missingArtwork: number;
    uncovered: number;
    ligaturesFormed: number;
    marksAttached: number;
    marksAnchored: number;
  };
}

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

export const KASHIDA_CHAR = '\u0640';

const DEFAULT_DUAL_JOINING_ARABIC_CHARS = new Set([
  'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ع', 'غ',
  'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'ه', 'ي', 'ئ', 'پ', 'چ', 'گ', 'ڤ', 'ڭ', 'ى',
]);

/**
 * Inserts Kashida (`U+0640`) elongation bars after eligible connected dual-joining Arabic letters
 * without breaking joining words or ending punctuation.
 */
export function insertKashidaIntoArabicText(
  text: string,
  stretchCount = 1,
  project?: FontProject,
): string {
  const count = Math.max(1, Math.min(5, Math.round(stretchCount)));
  const kashidaRun = KASHIDA_CHAR.repeat(count);

  const joiningByChar = new Map<string, GlyphDefinition['joiningType']>();
  if (project) {
    for (const g of project.glyphs) {
      if (g.unicode !== null && g.baseChar) {
        joiningByChar.set(g.baseChar, g.joiningType);
      }
    }
  }

  const isTransparent = (ch: string): boolean => {
    const jt = joiningByChar.get(ch);
    if (jt) return jt === 'transparent';
    return /[\u064B-\u065F\u0670\u06D6-\u06ED]/.test(ch);
  };

  const isDualJoining = (ch: string): boolean => {
    const jt = joiningByChar.get(ch);
    if (jt) return jt === 'dual';
    return DEFAULT_DUAL_JOINING_ARABIC_CHARS.has(ch);
  };

  const isArabicBaseLetter = (ch: string): boolean => {
    const jt = joiningByChar.get(ch);
    if (jt && jt !== 'transparent' && jt !== 'non_joining') {
      return true;
    }
    return /[\u0621-\u064A\u0671-\u06D3]/.test(ch);
  };

  // Process word segments separated by whitespace
  return text
    .split(/(\s+)/)
    .map((segment) => {
      if (!segment || /^\s+$/.test(segment)) return segment;
      const chars = Array.from(segment);

      // Find the rightmost eligible dual-joining letter that connects to a following base letter
      let insertAfterIdx = -1;
      for (let i = 0; i < chars.length; i += 1) {
        if (!isDualJoining(chars[i])) continue;
        // Skip any transparent diacritics attached to chars[i]
        let look = i + 1;
        while (look < chars.length && isTransparent(chars[look])) {
          look += 1;
        }
        if (look < chars.length && isArabicBaseLetter(chars[look])) {
          insertAfterIdx = look - 1;
        }
      }

      if (insertAfterIdx < 0) return segment;
      return [
        ...chars.slice(0, insertAfterIdx + 1),
        kashidaRun,
        ...chars.slice(insertAfterIdx + 1),
      ].join('');
    })
    .join('');
}

export function stripKashidaFromText(text: string): string {
  return text.split(KASHIDA_CHAR).join('');
}

export interface ShapeArabicPreviewOptions {
  preferAlternates?: boolean;
  /** Optional explicit set/list of active OpenType tags (e.g., `['calt', 'liga', 'dlig', 'ss01']`). */
  activeFeatures?: readonly OpenTypeFeatureTag[] | ReadonlySet<string>;
  /** When true, skips custom ligature and contextual rules (used by ligature plan resolution). */
  ignoreCustomRules?: boolean;
}

const STYLISTIC_SET_TAGS: readonly StylisticSetTag[] = [
  'ss01',
  'ss02',
  'ss03',
  'ss04',
  'ss05',
];

function buildTokensFromWorkingSequence(
  seq: Array<{
    sourceText: string;
    codePoint: string;
    kind: 'glyph' | 'ligature' | 'whitespace' | 'uncovered';
    targetForm: GlyphForm | 'uncovered' | 'whitespace';
    glyph: GlyphDefinition | null;
    runIndex: number;
    runDirection: BidiDirection;
    marks: Array<{ char: string; codePoint: string; glyph: GlyphDefinition | null }>;
  }>,
  sc: ShapingConfig,
  project: FontProject,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
): Array<Omit<ShapedPreviewToken, 'originX'> & { runIndex: number; runDirection: BidiDirection }> {
  return seq.map((item, idx) => {
    if (item.kind === 'whitespace') {
      return {
        id: `tok_${idx}`,
        sourceText: item.sourceText,
        codePoint: item.codePoint,
        kind: 'whitespace',
        targetForm: 'whitespace',
        expectedProductionName: 'whitespace',
        glyph: null,
        hasArtwork: false,
        isReady: false,
        advanceWidth: 0,
        kernToNext: 0,
        direction: item.runDirection,
        runIndex: item.runIndex,
        runDirection: item.runDirection,
        attachedMarks: [],
      };
    }

    if (item.kind === 'uncovered') {
      return {
        id: `tok_${idx}`,
        sourceText: item.sourceText,
        codePoint: item.codePoint,
        kind: 'uncovered',
        targetForm: 'uncovered',
        expectedProductionName: item.codePoint,
        glyph: null,
        hasArtwork: false,
        isReady: false,
        advanceWidth: Math.round(project.metrics.defaultAdvanceWidth * 0.7),
        kernToNext: 0,
        direction: item.runDirection,
        runIndex: item.runIndex,
        runDirection: item.runDirection,
        attachedMarks: [],
      };
    }

    const resolvedGlyph = item.glyph;
    const resolvedAttachments = computeCompoundMarkAttachments(
      resolvedGlyph,
      item.marks.map((m) => m.glyph),
      {
        enableMarkToBase: sc.enableMarkToBase,
        enableMarkToMark: sc.enableMarkToMark,
      },
    );
    const attachedMarks: ShapedAttachedMark[] = item.marks.map((mark, markIdx) => {
      const preview = resolvedAttachments[markIdx] ?? null;
      return {
        char: mark.char,
        codePoint: mark.codePoint,
        glyph: mark.glyph,
        hasArtwork: glyphHasResolvedArtwork(mark.glyph, glyphsById),
        isReady: mark.glyph?.status === 'ready',
        attachmentPreview: preview,
        anchored: preview !== null,
      };
    });

    const isSpace = resolvedGlyph?.productionName === 'space';
    const hasGlyphArtwork = glyphHasResolvedArtwork(resolvedGlyph, glyphsById);
    const aw = resolvedGlyph
      ? hasGlyphArtwork || isSpace
        ? resolvedGlyph.metrics.advanceWidth
        : Math.max(360, Math.round(resolvedGlyph.metrics.advanceWidth * 0.85))
      : project.metrics.defaultAdvanceWidth;

    return {
      id: `tok_${idx}`,
      sourceText: item.sourceText,
      codePoint: item.codePoint,
      kind: item.kind,
      targetForm: item.targetForm,
      expectedProductionName: resolvedGlyph?.productionName ?? item.codePoint,
      glyph: resolvedGlyph,
      hasArtwork: hasGlyphArtwork,
      isReady: resolvedGlyph?.status === 'ready',
      advanceWidth: aw,
      kernToNext: 0,
      direction: item.runDirection,
      runIndex: item.runIndex,
      runDirection: item.runDirection,
      attachedMarks,
    };
  });
}

/**
 * Shapes an Arabic string using Unicode Arabic joining rules + project ShapingConfig
 * (including `isol/init/medi/fina`, `rlig`, `calt`, `liga`, `dlig`, `ss01`..`ss05`, and `salt`)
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

  const isCaltActive =
    (sc.enableContextualAlternates ?? true) && (activeSet ? activeSet.has('calt') : true);
  const isLigaActive = activeSet ? activeSet.has('liga') : true;
  const isDligActive =
    (sc.enableDiscretionaryLigatures ?? true) && (activeSet ? activeSet.has('dlig') : false);
  const preferAlternates =
    Boolean(sc.enableStylisticAlternates) &&
    Boolean(options?.preferAlternates || activeSet?.has('salt'));
  const activeStylisticSets = new Set<StylisticSetTag>(
    STYLISTIC_SET_TAGS.filter((tag) => activeSet?.has(tag)),
  );

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const nominalByChar = new Map<string, GlyphDefinition>();
  const formLookup = new Map<string, GlyphDefinition>();
  const saltAlternateLookup = new Map<string, GlyphDefinition>();
  const ssAlternateLookup = new Map<string, GlyphDefinition>();
  const byProductionName = new Map<string, GlyphDefinition>();

  const contextualSsReplacements = new Set<string>();
  for (const ctxRule of sc.contextualRules ?? []) {
    if (ctxRule.enabled && ctxRule.featureTag.startsWith('ss')) {
      contextualSsReplacements.add(`${ctxRule.featureTag}|${ctxRule.replacementGlyphName}`);
    }
  }

  for (const glyph of project.glyphs) {
    byProductionName.set(glyph.productionName, glyph);
    if (glyph.category === 'alternates' && glyph.unicode === null) {
      if (
        glyph.openTypeFeature === 'ss01' ||
        glyph.openTypeFeature === 'ss02' ||
        glyph.openTypeFeature === 'ss03' ||
        glyph.openTypeFeature === 'ss04' ||
        glyph.openTypeFeature === 'ss05'
      ) {
        if (!contextualSsReplacements.has(`${glyph.openTypeFeature}|${glyph.productionName}`)) {
          ssAlternateLookup.set(
            `${glyph.openTypeFeature}|${glyph.baseChar}|${glyph.form}`,
            glyph,
          );
        }
      } else if (!glyph.openTypeFeature || glyph.openTypeFeature === 'salt') {
        saltAlternateLookup.set(`${glyph.baseChar}|${glyph.form}`, glyph);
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

  interface WorkingToken {
    sourceText: string;
    codePoint: string;
    kind: 'glyph' | 'ligature' | 'whitespace' | 'uncovered';
    targetForm: GlyphForm | 'uncovered' | 'whitespace';
    baseChar: string;
    glyph: GlyphDefinition | null;
    runIndex: number;
    runDirection: BidiDirection;
    marks: Array<{ char: string; codePoint: string; glyph: GlyphDefinition | null }>;
  }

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
      runIndex: unit.runIndex,
      runDirection: unit.runDirection,
      marks: [...unit.marks],
    };
  });

  // Helper: Apply LookupType 4 longest-first ligature rules for a given feature tag
  const applyLigaturePass = (featureTag: CustomLigatureRule['featureTag']) => {
    const rules = (sc.customLigatures ?? [])
      .filter(
        (r) =>
          r.enabled &&
          r.featureTag === featureTag &&
          r.components.length >= 2 &&
          byProductionName.has(r.replacementGlyphName),
      )
      .sort((a, b) => b.components.length - a.components.length);
    if (rules.length === 0) return;

    const nextSeq: WorkingToken[] = [];
    let pos = 0;
    while (pos < working.length) {
      const tok = working[pos];
      if (!tok.glyph || tok.kind === 'whitespace' || tok.kind === 'uncovered') {
        nextSeq.push(tok);
        pos += 1;
        continue;
      }

      let matchedRule: CustomLigatureRule | null = null;
      for (const rule of rules) {
        if (pos + rule.components.length > working.length) continue;
        let matches = true;
        for (let k = 0; k < rule.components.length; k += 1) {
          const cand = working[pos + k];
          if (
            !cand.glyph ||
            cand.runIndex !== tok.runIndex ||
            cand.glyph.productionName !== rule.components[k]
          ) {
            matches = false;
            break;
          }
        }
        if (matches) {
          matchedRule = rule;
          break;
        }
      }

      if (matchedRule) {
        const span = working.slice(pos, pos + matchedRule.components.length);
        const replGlyph = byProductionName.get(matchedRule.replacementGlyphName)!;
        nextSeq.push({
          sourceText: span.map((s) => s.sourceText).join(''),
          codePoint: span.map((s) => s.codePoint).join('+'),
          kind: 'ligature',
          targetForm: 'ligature',
          baseChar: replGlyph.baseChar || span[0].baseChar,
          glyph: replGlyph,
          runIndex: tok.runIndex,
          runDirection: tok.runDirection,
          marks: span.flatMap((s) => s.marks),
        });
        pos += matchedRule.components.length;
      } else {
        nextSeq.push(tok);
        pos += 1;
      }
    }
    working = nextSeq;
  };

  // Helper: Apply LookupType 6 contextual pass in left-to-right logical order
  const applyContextualPass = (featureTag: ContextualShapingRule['featureTag']) => {
    const rules = (sc.contextualRules ?? [])
      .filter(
        (r) =>
          r.enabled &&
          r.featureTag === featureTag &&
          byProductionName.has(r.replacementGlyphName),
      )
      .sort(
        (a, b) =>
          b.backtrack.length +
          b.lookahead.length -
          (a.backtrack.length + a.lookahead.length),
      );
    if (rules.length === 0) return;

    for (let pos = 0; pos < working.length; pos += 1) {
      const current = working[pos];
      if (!current.glyph || current.kind === 'whitespace' || current.kind === 'uncovered') {
        continue;
      }

      for (const rule of rules) {
        if (current.glyph.productionName !== rule.targetGlyphName) continue;
        if (pos < rule.backtrack.length || pos + rule.lookahead.length >= working.length) {
          continue;
        }

        let backtrackOk = true;
        for (let b = 0; b < rule.backtrack.length; b += 1) {
          const checkIdx = pos - rule.backtrack.length + b;
          const prevTok = working[checkIdx];
          if (
            !prevTok ||
            prevTok.runIndex !== current.runIndex ||
            prevTok.glyph?.productionName !== rule.backtrack[b]
          ) {
            backtrackOk = false;
            break;
          }
        }
        if (!backtrackOk) continue;

        let lookaheadOk = true;
        for (let l = 0; l < rule.lookahead.length; l += 1) {
          const checkIdx = pos + 1 + l;
          const nextTok = working[checkIdx];
          if (
            !nextTok ||
            nextTok.runIndex !== current.runIndex ||
            nextTok.glyph?.productionName !== rule.lookahead[l]
          ) {
            lookaheadOk = false;
            break;
          }
        }
        if (!lookaheadOk) continue;

        const replGlyph = byProductionName.get(rule.replacementGlyphName)!;
        working[pos] = {
          ...current,
          glyph: replGlyph,
          targetForm: replGlyph.form,
        };
        break;
      }
    }
  };

  // Step 2..7: Exact Arabic OpenType GSUB execution order matching buildAdvancedGsubTable()
  if (!options?.ignoreCustomRules) {
    applyLigaturePass('rlig');
    if (isCaltActive) applyContextualPass('calt');
    if (isLigaActive) applyLigaturePass('liga');
    if (isDligActive) applyLigaturePass('dlig');
  }

  for (const ssTag of STYLISTIC_SET_TAGS) {
    if (!activeStylisticSets.has(ssTag)) continue;
    if (!options?.ignoreCustomRules) {
      applyContextualPass(ssTag);
    }
    working = working.map((tok) => {
      if (!tok.glyph || tok.kind === 'whitespace' || tok.kind === 'uncovered') return tok;
      const alt = ssAlternateLookup.get(`${ssTag}|${tok.baseChar}|${tok.targetForm}`);
      return alt ? { ...tok, glyph: alt } : tok;
    });
  }

  if (preferAlternates) {
    working = working.map((tok) => {
      if (!tok.glyph || tok.kind === 'whitespace' || tok.kind === 'uncovered') return tok;
      const alt = saltAlternateLookup.get(`${tok.baseChar}|${tok.targetForm}`);
      return alt ? { ...tok, glyph: alt } : tok;
    });
  }

  const tokensWithoutX = buildTokensFromWorkingSequence(working, sc, project, glyphsById);

  // Apply project kerning pairs across consecutive non-whitespace tokens within the same BiDi run
  const resolveKern = buildKerningLookup(project.kerningPairs ?? [], project.kerningClasses ?? []);
  const withKern = tokensWithoutX.map((tok, idx) => {
    const next = idx + 1 < tokensWithoutX.length ? tokensWithoutX[idx + 1] : undefined;
    if (
      tok.glyph &&
      next?.glyph &&
      tok.runIndex === next.runIndex &&
      tok.kind !== 'whitespace' &&
      next.kind !== 'whitespace'
    ) {
      return {
        ...tok,
        kernToNext: resolveKern(tok.glyph.productionName, next.glyph.productionName),
      };
    }
    return tok;
  });

  // Compute BiDi-aware horizontal positions in a normalized LTR-positive [0, totalAdvanceWidth] space:
  // RTL paragraph places runs right-to-left; inside each RTL run glyphs advance leftward,
  // while inside each embedded LTR run (Latin / 0-9 / ٠-٩) glyphs advance left-to-right.
  let cursorRight = 0;
  let minEdge = 0;
  let maxEdge = 0;
  const rawOriginByIdx = new Array<number>(withKern.length).fill(0);

  let idx = 0;
  while (idx < withKern.length) {
    const runIdx = withKern[idx].runIndex;
    const runDir = withKern[idx].runDirection;
    let runEnd = idx + 1;
    while (runEnd < withKern.length && withKern[runEnd].runIndex === runIdx) {
      runEnd += 1;
    }

    if (runDir === 'rtl') {
      for (let k = idx; k < runEnd; k += 1) {
        const tok = withKern[k];
        const originX = cursorRight - tok.advanceWidth;
        rawOriginByIdx[k] = originX;
        minEdge = Math.min(minEdge, originX);
        maxEdge = Math.max(maxEdge, originX + tok.advanceWidth);
        cursorRight = originX - tok.kernToNext;
      }
    } else {
      let runWidth = 0;
      for (let k = idx; k < runEnd; k += 1) {
        runWidth += withKern[k].advanceWidth + withKern[k].kernToNext;
      }
      let ltrCursor = cursorRight - runWidth;
      for (let k = idx; k < runEnd; k += 1) {
        const tok = withKern[k];
        const originX = ltrCursor;
        rawOriginByIdx[k] = originX;
        minEdge = Math.min(minEdge, originX);
        maxEdge = Math.max(maxEdge, originX + tok.advanceWidth);
        ltrCursor += tok.advanceWidth + tok.kernToNext;
      }
      cursorRight -= runWidth;
    }

    idx = runEnd;
  }

  const shiftX = -minEdge;
  const totalAdvanceWidth = Math.max(0, maxEdge - minEdge);
  const tokens: ShapedPreviewToken[] = withKern.map(({ runIndex: _ri, runDirection: _rd, ...tok }, k) => ({
    ...tok,
    originX: rawOriginByIdx[k] + shiftX,
  }));

  let totalRenderable = 0;
  let artworkReady = 0;
  let artworkImportedOrReady = 0;
  let missingArtwork = 0;
  let uncovered = 0;
  let ligaturesFormed = 0;
  let marksAttached = 0;
  let marksAnchored = 0;

  for (const tok of tokens) {
    if (tok.kind === 'whitespace') continue;
    totalRenderable += 1;
    if (tok.kind === 'uncovered') {
      uncovered += 1;
    } else {
      if (tok.isReady) artworkReady += 1;
      if (tok.hasArtwork) artworkImportedOrReady += 1;
      else if (tok.glyph?.productionName !== 'space') missingArtwork += 1;
      if (tok.kind === 'ligature') ligaturesFormed += 1;
    }

    for (const m of tok.attachedMarks) {
      marksAttached += 1;
      if (m.anchored) marksAnchored += 1;
    }
  }

  return {
    previewKind: 'inventory_simulation',
    verifiedByHarfBuzz: false,
    tokens,
    totalAdvanceWidth,
    stats: {
      totalRenderable,
      artworkReady,
      artworkImportedOrReady,
      missingArtwork,
      uncovered,
      ligaturesFormed,
      marksAttached,
      marksAnchored,
    },
  };
}
