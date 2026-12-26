import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../componentResolver';
import { isStylisticAlternateSlot } from '../stylisticAlternates';
import type { CoverageConfig, FontProject, ShapingConfig } from '../types';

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
      'جداول الربط السياقي الأساسية فقط؛ مع تعطيل التراكيب والتشكيل ومرتكزات الاتصال الخطي.',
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
    enableAccessAllAlternates: existing?.enableAccessAllAlternates ?? true,
    enableLocalization: existing?.enableLocalization ?? true,
    enableGlyphComposition: existing?.enableGlyphComposition ?? true,
    customLigatures: existing?.customLigatures ?? [],
    contextualRules: existing?.contextualRules ?? [],
    localizationRules: existing?.localizationRules ?? [],
    compositionRules: existing?.compositionRules ?? [],
    stylisticSetLabels: existing?.stylisticSetLabels ?? {},
    characterVariantLabels: existing?.characterVariantLabels ?? {},
    customFeaCode: existing?.customFeaCode ?? '',
    enableCustomFea: existing?.enableCustomFea ?? true,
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

  const alternates = project.glyphs.filter((g) => isStylisticAlternateSlot(g));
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
        'يضبط تموضع الحركات والتشكيل أعلى وأسفل الحروف باستخدام مرتكزات top/bottom و _top/_bottom.',
      ),
      enabled: sc.enableMarkToBase,
      supportedByCoverage: project.coverage.diacritics,
      totalSlots: marks.length,
      importedSlots: marksImported,
      readySlots: marksReady,
      anchorReadyNote: tr(
        `${basesWithAnchors} base · ${marksWithMarkAnchors} mark anchors placed`,
        `${basesWithAnchors} حرف أساس · ${marksWithMarkAnchors} حركة بمرتكزات`,
      ),
    },
    {
      key: 'enableMarkToMark',
      tag: 'mkmk',
      title: tr('Mark-to-Mark Stacking', 'تراكب الحركات فوق الحركات'),
      description: tr(
        'Stacks secondary vowels over Shadda or existing marks using paired stacking anchors.',
        'يركّب الحركات الثانوية فوق الشدة أو التشكيل القائم عبر مرتكزات التراكب المتقابلة.',
      ),
      enabled: sc.enableMarkToMark,
      supportedByCoverage: project.coverage.diacritics,
      totalSlots: marks.length,
      importedSlots: marksImported,
      readySlots: marksReady,
      anchorReadyNote: tr(
        `${marksWithStackAnchors} marks have stacking anchors`,
        `${marksWithStackAnchors} حركة تمتلك مرتكزات تراكب`,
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
        `${cursiveReadyCount} حرفاً بمرتكزات entry/exit`,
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
