import { ALL_ORNAMENT_TEMPLATES } from './arabicOrnaments/ornamentTemplateCatalog';
import type { OrnamentTemplateSpec } from './arabicOrnaments/ornamentTypesAndBuilders';
import { createDefaultGlyphMetrics } from './fontUnits';
import type {
  CoverageConfig,
  CoveragePreset,
  FontMetrics,
  GlyphCategory,
  GlyphDefinition,
  GlyphForm,
  JoiningType,
  OpenTypeFeatureTag,
} from './types';

interface BaseCharacterSpec {
  key: string;
  category: GlyphCategory;
  baseChar: string;
  unicode: string;
  arabicName: string;
  transliteration: string;
  joiningType: JoiningType;
  required: boolean;
}

interface LigatureSpec {
  key: string;
  baseChar: string;
  components: string[];
  arabicName: string;
  transliteration: string;
  supportsFinal: boolean;
  required: boolean;
}

interface AlternateSpec {
  key: string;
  productionName: string;
  baseChar: string;
  referenceDisplay: string;
  baseUnicode: string;
  arabicName: string;
  transliteration: string;
  form: GlyphForm;
}

/**
 * Core 28 Arabic letters ordered canonically with Unicode ArabicShaping.txt joining types.
 * Right-joining (R): Alef, Dal, Thal, Reh, Zain, Waw -> ONLY isolated and final forms.
 * Dual-joining (D): All other 22 letters -> isolated, initial, medial, and final forms.
 */
const CORE_ARABIC_LETTERS: BaseCharacterSpec[] = [
  { key: 'alef', category: 'arabic_letters', baseChar: 'ا', unicode: 'U+0627', arabicName: 'ألف', transliteration: 'Alef', joiningType: 'right', required: true },
  { key: 'beh', category: 'arabic_letters', baseChar: 'ب', unicode: 'U+0628', arabicName: 'باء', transliteration: 'Beh', joiningType: 'dual', required: true },
  { key: 'teh', category: 'arabic_letters', baseChar: 'ت', unicode: 'U+062A', arabicName: 'تاء', transliteration: 'Teh', joiningType: 'dual', required: true },
  { key: 'theh', category: 'arabic_letters', baseChar: 'ث', unicode: 'U+062B', arabicName: 'ثاء', transliteration: 'Theh', joiningType: 'dual', required: true },
  { key: 'jeem', category: 'arabic_letters', baseChar: 'ج', unicode: 'U+062C', arabicName: 'جيم', transliteration: 'Jeem', joiningType: 'dual', required: true },
  { key: 'hah', category: 'arabic_letters', baseChar: 'ح', unicode: 'U+062D', arabicName: 'حاء', transliteration: 'Hah', joiningType: 'dual', required: true },
  { key: 'khah', category: 'arabic_letters', baseChar: 'خ', unicode: 'U+062E', arabicName: 'خاء', transliteration: 'Khah', joiningType: 'dual', required: true },
  { key: 'dal', category: 'arabic_letters', baseChar: 'د', unicode: 'U+062F', arabicName: 'دال', transliteration: 'Dal', joiningType: 'right', required: true },
  { key: 'thal', category: 'arabic_letters', baseChar: 'ذ', unicode: 'U+0630', arabicName: 'ذال', transliteration: 'Thal', joiningType: 'right', required: true },
  { key: 'reh', category: 'arabic_letters', baseChar: 'ر', unicode: 'U+0631', arabicName: 'راء', transliteration: 'Reh', joiningType: 'right', required: true },
  { key: 'zain', category: 'arabic_letters', baseChar: 'ز', unicode: 'U+0632', arabicName: 'زاي', transliteration: 'Zain', joiningType: 'right', required: true },
  { key: 'seen', category: 'arabic_letters', baseChar: 'س', unicode: 'U+0633', arabicName: 'سين', transliteration: 'Seen', joiningType: 'dual', required: true },
  { key: 'sheen', category: 'arabic_letters', baseChar: 'ش', unicode: 'U+0634', arabicName: 'شين', transliteration: 'Sheen', joiningType: 'dual', required: true },
  { key: 'sad', category: 'arabic_letters', baseChar: 'ص', unicode: 'U+0635', arabicName: 'صاد', transliteration: 'Sad', joiningType: 'dual', required: true },
  { key: 'dad', category: 'arabic_letters', baseChar: 'ض', unicode: 'U+0636', arabicName: 'ضاد', transliteration: 'Dad', joiningType: 'dual', required: true },
  { key: 'tah', category: 'arabic_letters', baseChar: 'ط', unicode: 'U+0637', arabicName: 'طاء', transliteration: 'Tah', joiningType: 'dual', required: true },
  { key: 'zah', category: 'arabic_letters', baseChar: 'ظ', unicode: 'U+0638', arabicName: 'ظاء', transliteration: 'Zah', joiningType: 'dual', required: true },
  { key: 'ain', category: 'arabic_letters', baseChar: 'ع', unicode: 'U+0639', arabicName: 'عين', transliteration: 'Ain', joiningType: 'dual', required: true },
  { key: 'ghain', category: 'arabic_letters', baseChar: 'غ', unicode: 'U+063A', arabicName: 'غين', transliteration: 'Ghain', joiningType: 'dual', required: true },
  { key: 'feh', category: 'arabic_letters', baseChar: 'ف', unicode: 'U+0641', arabicName: 'فاء', transliteration: 'Feh', joiningType: 'dual', required: true },
  { key: 'qaf', category: 'arabic_letters', baseChar: 'ق', unicode: 'U+0642', arabicName: 'قاف', transliteration: 'Qaf', joiningType: 'dual', required: true },
  { key: 'kaf', category: 'arabic_letters', baseChar: 'ك', unicode: 'U+0643', arabicName: 'كاف', transliteration: 'Kaf', joiningType: 'dual', required: true },
  { key: 'lam', category: 'arabic_letters', baseChar: 'ل', unicode: 'U+0644', arabicName: 'لام', transliteration: 'Lam', joiningType: 'dual', required: true },
  { key: 'meem', category: 'arabic_letters', baseChar: 'م', unicode: 'U+0645', arabicName: 'ميم', transliteration: 'Meem', joiningType: 'dual', required: true },
  { key: 'noon', category: 'arabic_letters', baseChar: 'ن', unicode: 'U+0646', arabicName: 'نون', transliteration: 'Noon', joiningType: 'dual', required: true },
  { key: 'heh', category: 'arabic_letters', baseChar: 'ه', unicode: 'U+0647', arabicName: 'هاء', transliteration: 'Heh', joiningType: 'dual', required: true },
  { key: 'waw', category: 'arabic_letters', baseChar: 'و', unicode: 'U+0648', arabicName: 'واو', transliteration: 'Waw', joiningType: 'right', required: true },
  { key: 'yeh', category: 'arabic_letters', baseChar: 'ي', unicode: 'U+064A', arabicName: 'ياء', transliteration: 'Yeh', joiningType: 'dual', required: true },
];

const HAMZA_AND_VARIANT_LETTERS: BaseCharacterSpec[] = [
  { key: 'hamza', category: 'hamza_forms', baseChar: 'ء', unicode: 'U+0621', arabicName: 'همزة', transliteration: 'Hamza', joiningType: 'non_joining', required: true },
  { key: 'alefMadda', category: 'hamza_forms', baseChar: 'آ', unicode: 'U+0622', arabicName: 'ألف مدة', transliteration: 'Alef Madda', joiningType: 'right', required: true },
  { key: 'alefHamzaAbove', category: 'hamza_forms', baseChar: 'أ', unicode: 'U+0623', arabicName: 'ألف همزة فوق', transliteration: 'Alef Hamza Above', joiningType: 'right', required: true },
  { key: 'wawHamza', category: 'hamza_forms', baseChar: 'ؤ', unicode: 'U+0624', arabicName: 'واو همزة', transliteration: 'Waw Hamza', joiningType: 'right', required: true },
  { key: 'alefHamzaBelow', category: 'hamza_forms', baseChar: 'إ', unicode: 'U+0625', arabicName: 'ألف همزة تحت', transliteration: 'Alef Hamza Below', joiningType: 'right', required: true },
  { key: 'yehHamza', category: 'hamza_forms', baseChar: 'ئ', unicode: 'U+0626', arabicName: 'ياء همزة', transliteration: 'Yeh Hamza', joiningType: 'dual', required: true },
  { key: 'tehMarbuta', category: 'hamza_forms', baseChar: 'ة', unicode: 'U+0629', arabicName: 'تاء مربوطة', transliteration: 'Teh Marbuta', joiningType: 'right', required: true },
  { key: 'alefMaksura', category: 'hamza_forms', baseChar: 'ى', unicode: 'U+0649', arabicName: 'ألف مقصورة', transliteration: 'Alef Maksura', joiningType: 'right', required: true },
];

const DIACRITICS_SPECS: BaseCharacterSpec[] = [
  { key: 'fatha', category: 'diacritics', baseChar: '\u064E', unicode: 'U+064E', arabicName: 'فتحة', transliteration: 'Fatha', joiningType: 'transparent', required: true },
  { key: 'damma', category: 'diacritics', baseChar: '\u064F', unicode: 'U+064F', arabicName: 'ضمة', transliteration: 'Damma', joiningType: 'transparent', required: true },
  { key: 'kasra', category: 'diacritics', baseChar: '\u0650', unicode: 'U+0650', arabicName: 'كسرة', transliteration: 'Kasra', joiningType: 'transparent', required: true },
  { key: 'fathatan', category: 'diacritics', baseChar: '\u064B', unicode: 'U+064B', arabicName: 'تنوين فتح', transliteration: 'Fathatan', joiningType: 'transparent', required: true },
  { key: 'dammatan', category: 'diacritics', baseChar: '\u064C', unicode: 'U+064C', arabicName: 'تنوين ضم', transliteration: 'Dammatan', joiningType: 'transparent', required: true },
  { key: 'kasratan', category: 'diacritics', baseChar: '\u064D', unicode: 'U+064D', arabicName: 'تنوين كسر', transliteration: 'Kasratan', joiningType: 'transparent', required: true },
  { key: 'shadda', category: 'diacritics', baseChar: '\u0651', unicode: 'U+0651', arabicName: 'شدة', transliteration: 'Shadda', joiningType: 'transparent', required: true },
  { key: 'sukun', category: 'diacritics', baseChar: '\u0652', unicode: 'U+0652', arabicName: 'سكون', transliteration: 'Sukun', joiningType: 'transparent', required: true },
  { key: 'maddahAbove', category: 'diacritics', baseChar: '\u0653', unicode: 'U+0653', arabicName: 'مدة فوقية', transliteration: 'Maddah Above', joiningType: 'transparent', required: false },
  { key: 'alefKhanjariyah', category: 'diacritics', baseChar: '\u0670', unicode: 'U+0670', arabicName: 'ألف خنجرية', transliteration: 'Superscript Alef', joiningType: 'transparent', required: false },
];

const NUMERALS_SPECS: BaseCharacterSpec[] = [
  { key: 'zeroArabic', category: 'numerals', baseChar: '٠', unicode: 'U+0660', arabicName: 'صفر عربي', transliteration: 'Arabic-Indic Zero', joiningType: 'non_joining', required: true },
  { key: 'oneArabic', category: 'numerals', baseChar: '١', unicode: 'U+0661', arabicName: 'واحد عربي', transliteration: 'Arabic-Indic One', joiningType: 'non_joining', required: true },
  { key: 'twoArabic', category: 'numerals', baseChar: '٢', unicode: 'U+0662', arabicName: 'اثنان عربي', transliteration: 'Arabic-Indic Two', joiningType: 'non_joining', required: true },
  { key: 'threeArabic', category: 'numerals', baseChar: '٣', unicode: 'U+0663', arabicName: 'ثلاثة عربي', transliteration: 'Arabic-Indic Three', joiningType: 'non_joining', required: true },
  { key: 'fourArabic', category: 'numerals', baseChar: '٤', unicode: 'U+0664', arabicName: 'أربعة عربي', transliteration: 'Arabic-Indic Four', joiningType: 'non_joining', required: true },
  { key: 'fiveArabic', category: 'numerals', baseChar: '٥', unicode: 'U+0665', arabicName: 'خمسة عربي', transliteration: 'Arabic-Indic Five', joiningType: 'non_joining', required: true },
  { key: 'sixArabic', category: 'numerals', baseChar: '٦', unicode: 'U+0666', arabicName: 'ستة عربي', transliteration: 'Arabic-Indic Six', joiningType: 'non_joining', required: true },
  { key: 'sevenArabic', category: 'numerals', baseChar: '٧', unicode: 'U+0667', arabicName: 'سبعة عربي', transliteration: 'Arabic-Indic Seven', joiningType: 'non_joining', required: true },
  { key: 'eightArabic', category: 'numerals', baseChar: '٨', unicode: 'U+0668', arabicName: 'ثمانية عربي', transliteration: 'Arabic-Indic Eight', joiningType: 'non_joining', required: true },
  { key: 'nineArabic', category: 'numerals', baseChar: '٩', unicode: 'U+0669', arabicName: 'تسعة عربي', transliteration: 'Arabic-Indic Nine', joiningType: 'non_joining', required: true },
];

const PUNCTUATION_SPECS: BaseCharacterSpec[] = [
  { key: 'space', category: 'punctuation', baseChar: ' ', unicode: 'U+0020', arabicName: 'مسافة', transliteration: 'Space', joiningType: 'non_joining', required: true },
  { key: 'commaArabic', category: 'punctuation', baseChar: '،', unicode: 'U+060C', arabicName: 'فاصلة عربية', transliteration: 'Arabic Comma', joiningType: 'non_joining', required: true },
  { key: 'semicolonArabic', category: 'punctuation', baseChar: '؛', unicode: 'U+061B', arabicName: 'فاصلة منقوطة', transliteration: 'Arabic Semicolon', joiningType: 'non_joining', required: true },
  { key: 'questionArabic', category: 'punctuation', baseChar: '؟', unicode: 'U+061F', arabicName: 'علامة استفهام', transliteration: 'Arabic Question Mark', joiningType: 'non_joining', required: true },
  { key: 'tatweel', category: 'punctuation', baseChar: 'ـ', unicode: 'U+0640', arabicName: 'تطويل / كشيدة', transliteration: 'Tatweel (Kashida)', joiningType: 'join_causing', required: false },
  { key: 'period', category: 'punctuation', baseChar: '.', unicode: 'U+002E', arabicName: 'نقطة', transliteration: 'Full Stop', joiningType: 'non_joining', required: true },
  { key: 'guillemetRight', category: 'punctuation', baseChar: '»', unicode: 'U+00BB', arabicName: 'قوس مزدوج أيمن', transliteration: 'Right Guillemet', joiningType: 'non_joining', required: false },
  { key: 'guillemetLeft', category: 'punctuation', baseChar: '«', unicode: 'U+00AB', arabicName: 'قوس مزدوج أيسر', transliteration: 'Left Guillemet', joiningType: 'non_joining', required: false },
  { key: 'emDash', category: 'punctuation', baseChar: '—', unicode: 'U+2014', arabicName: 'شرطة طويلة', transliteration: 'Em Dash', joiningType: 'non_joining', required: false },
];

const LIGATURE_SPECS: LigatureSpec[] = [
  {
    key: 'lam_alef',
    baseChar: 'لا',
    components: ['U+0644', 'U+0627'],
    arabicName: 'لام ألف',
    transliteration: 'Lam-Alef',
    supportsFinal: true,
    required: true,
  },
  {
    key: 'lam_alefMadda',
    baseChar: 'لآ',
    components: ['U+0644', 'U+0622'],
    arabicName: 'لام ألف مدة',
    transliteration: 'Lam-Alef Madda',
    supportsFinal: true,
    required: true,
  },
  {
    key: 'lam_alefHamzaAbove',
    baseChar: 'لأ',
    components: ['U+0644', 'U+0623'],
    arabicName: 'لام ألف همزة فوق',
    transliteration: 'Lam-Alef Hamza Above',
    supportsFinal: true,
    required: true,
  },
  {
    key: 'lam_alefHamzaBelow',
    baseChar: 'لإ',
    components: ['U+0644', 'U+0625'],
    arabicName: 'لام ألف همزة تحت',
    transliteration: 'Lam-Alef Hamza Below',
    supportsFinal: true,
    required: true,
  },
];

const ALTERNATE_SPECS: AlternateSpec[] = [
  {
    key: 'kaf_init_alt',
    productionName: 'kaf.init.alt',
    baseChar: 'ك',
    referenceDisplay: 'كـ',
    baseUnicode: 'U+0643',
    arabicName: 'كاف بديلة أولى',
    transliteration: 'Kaf Initial Swash Alternate',
    form: 'initial',
  },
  {
    key: 'heh_medi_alt',
    productionName: 'heh.medi.alt',
    baseChar: 'ه',
    referenceDisplay: 'ـهـ',
    baseUnicode: 'U+0647',
    arabicName: 'هاء بديلة وسطى',
    transliteration: 'Heh Medial Knotted Alternate',
    form: 'medial',
  },
  {
    key: 'beh_fina_alt',
    productionName: 'beh.fina.alt',
    baseChar: 'ب',
    referenceDisplay: 'ـب',
    baseUnicode: 'U+0628',
    arabicName: 'باء بديلة أخيرة',
    transliteration: 'Beh Final Extended Alternate',
    form: 'final',
  },
  {
    key: 'yeh_fina_alt',
    productionName: 'yeh.fina.alt',
    baseChar: 'ي',
    referenceDisplay: 'ـي',
    baseUnicode: 'U+064A',
    arabicName: 'ياء بديلة أخيرة',
    transliteration: 'Yeh Final Retroflex Alternate',
    form: 'final',
  },
];

export function getCoveragePresetConfig(preset: CoveragePreset): CoverageConfig {
  switch (preset) {
    case 'standard_arabic':
      return {
        preset: 'standard_arabic',
        arabicLetters: true,
        hamzaForms: true,
        diacritics: false,
        numerals: false,
        punctuation: true,
        ligatures: true,
        alternates: false,
      };
    case 'arabic_extended':
      return {
        preset: 'arabic_extended',
        arabicLetters: true,
        hamzaForms: true,
        diacritics: true,
        numerals: true,
        punctuation: true,
        ligatures: true,
        alternates: false,
      };
    case 'full_arabic_editorial':
      return {
        preset: 'full_arabic_editorial',
        arabicLetters: true,
        hamzaForms: true,
        diacritics: true,
        numerals: true,
        punctuation: true,
        ligatures: true,
        alternates: true,
      };
    case 'custom':
    default:
      return {
        preset: 'custom',
        arabicLetters: true,
        hamzaForms: true,
        diacritics: true,
        numerals: false,
        punctuation: true,
        ligatures: true,
        alternates: false,
      };
  }
}

/**
 * Returns the exact positional forms dictated by Unicode Arabic joining rules.
 * - dual: isolated, initial, medial, final (4 slots)
 * - right: isolated, final (2 slots — NEVER initial or medial)
 * - non_joining: isolated (1 slot)
 * - transparent: mark (1 slot)
 * - join_causing: symbol (1 slot)
 */
export function getFormsForJoiningType(joiningType: JoiningType): Array<{
  form: GlyphForm;
  suffix: string;
  openTypeFeature: OpenTypeFeatureTag | null;
  mapsViaCmap: boolean;
}> {
  switch (joiningType) {
    case 'dual':
      return [
        { form: 'isolated', suffix: '', openTypeFeature: null, mapsViaCmap: true },
        { form: 'initial', suffix: '.init', openTypeFeature: 'init', mapsViaCmap: false },
        { form: 'medial', suffix: '.medi', openTypeFeature: 'medi', mapsViaCmap: false },
        { form: 'final', suffix: '.fina', openTypeFeature: 'fina', mapsViaCmap: false },
      ];
    case 'right':
      return [
        { form: 'isolated', suffix: '', openTypeFeature: null, mapsViaCmap: true },
        { form: 'final', suffix: '.fina', openTypeFeature: 'fina', mapsViaCmap: false },
      ];
    case 'non_joining':
      return [{ form: 'isolated', suffix: '', openTypeFeature: null, mapsViaCmap: true }];
    case 'transparent':
      return [{ form: 'mark', suffix: '', openTypeFeature: 'mark', mapsViaCmap: true }];
    case 'join_causing':
      return [{ form: 'symbol', suffix: '', openTypeFeature: null, mapsViaCmap: true }];
    case 'ligature':
      return [{ form: 'ligature', suffix: '', openTypeFeature: 'rlig', mapsViaCmap: false }];
  }
}

function buildReferenceDisplay(baseChar: string, form: GlyphForm): string {
  const zwj = '\u200D';
  switch (form) {
    case 'isolated':
      return baseChar;
    case 'initial':
      return `${baseChar}${zwj}`;
    case 'medial':
      return `${zwj}${baseChar}${zwj}`;
    case 'final':
      return `${zwj}${baseChar}`;
    case 'mark':
      return `◌${baseChar}`;
    case 'ligature':
    case 'symbol':
      return baseChar === ' ' ? '␣' : baseChar;
  }
}

function expandBaseSpec(
  spec: BaseCharacterSpec,
  fontMetrics: FontMetrics,
  timestamp: string,
): GlyphDefinition[] {
  const forms = getFormsForJoiningType(spec.joiningType);
  const isMark = spec.joiningType === 'transparent';

  return forms.map(({ form, suffix, openTypeFeature, mapsViaCmap }) => {
    const productionName = `${spec.key}${suffix}`;
    const resolvedForm: GlyphForm =
      spec.category === 'numerals' || spec.category === 'punctuation'
        ? 'symbol'
        : form;

    return {
      id: `glyph_${productionName}`,
      productionName,
      category: spec.category,
      baseChar: spec.baseChar,
      referenceDisplay: buildReferenceDisplay(spec.baseChar, resolvedForm),
      unicode: mapsViaCmap ? spec.unicode : null,
      baseUnicode: spec.unicode,
      arabicName: spec.arabicName,
      transliteration: spec.transliteration,
      joiningType: spec.joiningType,
      form: resolvedForm,
      openTypeFeature,
      required: spec.required,
      status: 'empty',
      asset: null,
      components: [],
      metrics: createDefaultGlyphMetrics(fontMetrics, isMark),
      anchors: [],
      guides: [],
      validationIssues: [],
      notes: '',
      updatedAt: timestamp,
    };
  });
}

function expandLigatureSpec(
  spec: LigatureSpec,
  fontMetrics: FontMetrics,
  timestamp: string,
): GlyphDefinition[] {
  const results: GlyphDefinition[] = [
    {
      id: `glyph_${spec.key}`,
      productionName: spec.key,
      category: 'ligatures',
      baseChar: spec.baseChar,
      referenceDisplay: spec.baseChar,
      unicode: null,
      baseUnicode: null,
      ligatureComponents: spec.components,
      arabicName: spec.arabicName,
      transliteration: `${spec.transliteration} (Isolated)`,
      joiningType: 'ligature',
      form: 'ligature',
      openTypeFeature: 'rlig',
      required: spec.required,
      status: 'empty',
      asset: null,
      components: [],
      metrics: createDefaultGlyphMetrics(fontMetrics, false),
      anchors: [],
      guides: [],
      validationIssues: [],
      notes: '',
      updatedAt: timestamp,
    },
  ];

  if (spec.supportsFinal) {
    const finaName = `${spec.key}.fina`;
    results.push({
      id: `glyph_${finaName}`,
      productionName: finaName,
      category: 'ligatures',
      baseChar: spec.baseChar,
      referenceDisplay: `\u200D${spec.baseChar}`,
      unicode: null,
      baseUnicode: null,
      ligatureComponents: spec.components,
      arabicName: `${spec.arabicName} متصلة`,
      transliteration: `${spec.transliteration} (Final)`,
      joiningType: 'ligature',
      form: 'final',
      openTypeFeature: 'rlig',
      required: spec.required,
      status: 'empty',
      asset: null,
      components: [],
      metrics: createDefaultGlyphMetrics(fontMetrics, false),
      anchors: [],
      guides: [],
      validationIssues: [],
      notes: '',
      updatedAt: timestamp,
    });
  }

  return results;
}

function expandAlternateSpec(
  spec: AlternateSpec,
  fontMetrics: FontMetrics,
  timestamp: string,
): GlyphDefinition {
  return {
    id: `glyph_${spec.key}`,
    productionName: spec.productionName,
    category: 'alternates',
    baseChar: spec.baseChar,
    referenceDisplay: spec.referenceDisplay,
    unicode: null,
    baseUnicode: spec.baseUnicode,
    arabicName: spec.arabicName,
    transliteration: spec.transliteration,
    joiningType: 'dual',
    form: spec.form,
    openTypeFeature: 'salt',
    required: false,
    status: 'empty',
    asset: null,
    components: [],
    metrics: createDefaultGlyphMetrics(fontMetrics, false),
    anchors: [],
    guides: [],
    validationIssues: [],
    notes: '',
    updatedAt: timestamp,
  };
}

function expandOrnamentTemplateEmptySlot(
  tpl: OrnamentTemplateSpec,
  fontMetrics: FontMetrics,
  timestamp: string,
): GlyphDefinition {
  const scale = fontMetrics.unitsPerEm / 1000;
  const advanceWidth = Math.max(100, Math.round(tpl.advanceWidth1000 * scale));
  return {
    id: `glyph_tpl_${tpl.productionName}`,
    productionName: tpl.productionName,
    category: tpl.category,
    baseChar: tpl.baseChar,
    referenceDisplay: tpl.referenceDisplay,
    unicode: tpl.unicode,
    baseUnicode: tpl.unicode,
    ...(tpl.ligatureRuleComponents
      ? { ligatureComponents: [...tpl.ligatureRuleComponents] }
      : {}),
    arabicName: tpl.arabicName,
    transliteration: tpl.transliteration,
    joiningType: tpl.form === 'ligature' ? 'ligature' : 'non_joining',
    form: tpl.form,
    openTypeFeature: tpl.openTypeFeature,
    required: false,
    status: 'empty',
    asset: null,
    components: [],
    metrics: {
      advanceWidth,
      leftSideBearing: fontMetrics.defaultSideBearing,
      rightSideBearing: fontMetrics.defaultSideBearing,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio: true,
    },
    anchors: [],
    guides: [],
    pinnedRulers: [],
    validationIssues: [],
    notes: '',
    updatedAt: timestamp,
  };
}

/**
 * Generates the complete joining-aware Arabic glyph inventory for a given coverage configuration.
 */
export function generateArabicGlyphInventory(
  coverage: CoverageConfig,
  fontMetrics: FontMetrics,
  timestamp = new Date().toISOString(),
): GlyphDefinition[] {
  const glyphs: GlyphDefinition[] = [];

  for (const spec of CORE_ARABIC_LETTERS) {
    glyphs.push(...expandBaseSpec(spec, fontMetrics, timestamp));
  }

  if (coverage.hamzaForms) {
    for (const spec of HAMZA_AND_VARIANT_LETTERS) {
      glyphs.push(...expandBaseSpec(spec, fontMetrics, timestamp));
    }
  }

  if (coverage.diacritics) {
    for (const spec of DIACRITICS_SPECS) {
      glyphs.push(...expandBaseSpec(spec, fontMetrics, timestamp));
    }
  }

  if (coverage.numerals) {
    for (const spec of NUMERALS_SPECS) {
      glyphs.push(...expandBaseSpec(spec, fontMetrics, timestamp));
    }
  }

  if (coverage.punctuation) {
    for (const spec of PUNCTUATION_SPECS) {
      glyphs.push(...expandBaseSpec(spec, fontMetrics, timestamp));
    }
  }

  if (coverage.ligatures) {
    for (const spec of LIGATURE_SPECS) {
      glyphs.push(...expandLigatureSpec(spec, fontMetrics, timestamp));
    }
  }

  if (coverage.alternates) {
    for (const spec of ALTERNATE_SPECS) {
      glyphs.push(expandAlternateSpec(spec, fontMetrics, timestamp));
    }
  }

  if (coverage.ornaments) {
    for (const tpl of ALL_ORNAMENT_TEMPLATES) {
      if (tpl.category === 'ornaments') {
        glyphs.push(expandOrnamentTemplateEmptySlot(tpl, fontMetrics, timestamp));
      }
    }
  }

  if (coverage.symbols) {
    for (const tpl of ALL_ORNAMENT_TEMPLATES) {
      if (tpl.category === 'symbols') {
        glyphs.push(expandOrnamentTemplateEmptySlot(tpl, fontMetrics, timestamp));
      }
    }
  }

  return glyphs;
}

/**
 * Reconciles an existing glyph inventory with updated coverage settings.
 * Preserves any existing glyph slot (including artwork, metrics, anchors, notes, and status)
 * matched by productionName so changing project coverage never destroys completed designer work.
 */
export function reconcileGlyphInventory(
  existingGlyphs: GlyphDefinition[],
  nextCoverage: CoverageConfig,
  fontMetrics: FontMetrics,
  timestamp = new Date().toISOString(),
): GlyphDefinition[] {
  const existingByName = new Map(existingGlyphs.map((g) => [g.productionName, g]));
  const targetGlyphs = generateArabicGlyphInventory(nextCoverage, fontMetrics, timestamp);
  const generatedNames = new Set(targetGlyphs.map((g) => g.productionName));
  const preservedExtraSlots = existingGlyphs.filter((g) => {
    if (generatedNames.has(g.productionName)) return false;
    if (g.id.startsWith('glyph_custom_')) return true;
    const isOrnamentOrSymbol =
      g.id.startsWith('glyph_tpl_') ||
      g.category === 'ornaments' ||
      g.category === 'symbols';
    if (!isOrnamentOrSymbol) return false;
    // Never discard ornament/symbol slots that already contain artwork or components
    return (
      g.status !== 'empty' ||
      (g.asset !== null && g.asset.normalizedPathData.length > 0) ||
      (g.components && g.components.length > 0)
    );
  });

  return [
    ...targetGlyphs.map((generated) => {
      const existing = existingByName.get(generated.productionName);
      if (existing) {
        return existing;
      }
      return generated;
    }),
    ...preservedExtraSlots,
  ];
}

export const GLYPH_CATEGORY_LABELS: Record<GlyphCategory, string> = {
  arabic_letters: 'Arabic Letters',
  hamza_forms: 'Hamza & Variants',
  diacritics: 'Diacritics & Marks',
  numerals: 'Numerals',
  punctuation: 'Punctuation',
  ligatures: 'Ligatures',
  alternates: 'Optional Alternates',
  ornaments: 'Ornaments & Borders',
  symbols: 'Arabic Symbols',
};

export const GLYPH_FORM_LABELS: Record<GlyphForm, string> = {
  isolated: 'Isolated',
  initial: 'Initial',
  medial: 'Medial',
  final: 'Final',
  mark: 'Mark',
  ligature: 'Ligature',
  symbol: 'Symbol',
};

export const JOINING_TYPE_LABELS: Record<JoiningType, string> = {
  dual: 'Dual-joining (4 forms)',
  right: 'Right-joining (2 forms)',
  non_joining: 'Non-joining (1 form)',
  transparent: 'Transparent mark',
  join_causing: 'Join-causing',
  ligature: 'Mandatory ligature',
};

export const GLYPH_STATUS_LABELS: Record<GlyphDefinition['status'], string> = {
  empty: 'Empty',
  imported: 'Imported',
  needs_review: 'Needs Review',
  invalid: 'Invalid',
  ready: 'Ready',
};
