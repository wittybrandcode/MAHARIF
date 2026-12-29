import { buildGlyphLookupMap, glyphHasResolvedArtwork } from './componentResolver';
import {
  CHARACTER_VARIANT_TAGS,
  DECORATIVE_ALTERNATE_FEATURES,
  getActiveDynamicPreviewFeatures,
  getFeatureDisplayName,
  isCharacterVariantTag,
  isStylisticAlternateSlot,
  isStylisticSetTag,
  STYLISTIC_SET_TAGS,
} from './stylisticAlternates';
import type {
  CharacterVariantTag,
  DecorativeAlternateTag,
  FontProject,
  OpenTypeFeatureTag,
  StylisticSetTag,
} from './types';

export type PreviewTemplateCategory =
  | 'editorial'
  | 'headline'
  | 'vocalized'
  | 'numerals'
  | 'kashida'
  | 'joining';

export interface ArabicPreviewTemplate {
  id: string;
  category: PreviewTemplateCategory;
  labelEn: string;
  labelAr: string;
  descriptionEn: string;
  descriptionAr: string;
  text: string;
  recommendedSizePx: number;
  multiline?: boolean;
}

/**
 * Curated Arabic Text Template Pack covering editorial paragraphs, advertising display
 * headlines, fully vocalized diacritic passages, Arabic & Indic numeral sets, Kashida
 * stretch stress tests, and core Arabic joining checks.
 */
export const ARABIC_PREVIEW_TEMPLATES: readonly ArabicPreviewTemplate[] = [
  {
    id: 'joining',
    category: 'joining',
    labelEn: 'Joining',
    labelAr: 'الربط والوصل',
    descriptionEn: 'Core Arabic contextual joining & Lam-Alef ligatures',
    descriptionAr: 'اختبار الوصل السياقي الأساسي وتراكيب اللام ألف',
    text: 'بسم الله الرحمن الرحيم — لا إله إلا الله، سلام وكلام',
    recommendedSizePx: 48,
  },
  {
    id: 'editorial',
    category: 'editorial',
    labelEn: 'Editorial',
    labelAr: 'فقرة تحريرية',
    descriptionEn: 'Multi-sentence editorial paragraph for rhythm, texture & reading comfort',
    descriptionAr: 'فقرة تحريرية متكاملة لفحص إيقاع السطور ووضوح القراءة المتواصلة',
    text: 'يُعدّ الخط العربي جسراً بصرياً يجمع بين دقّة الهندسة وجمال الإيقاع؛ فكلّ مسافة بين حرفين، وكلّ حركة فوق السنّ، تصنع توازن الصفحة وتمنح القارئ تجربة قراءة هادئة وواضحة في المطبوعات والشاشات على حدّ سواء.',
    recommendedSizePx: 22,
    multiline: true,
  },
  {
    id: 'headline',
    category: 'headline',
    labelEn: 'Headline',
    labelAr: 'عنوان إعلاني',
    descriptionEn: 'High-impact display headline for optical weight & poster balance',
    descriptionAr: 'عنوان إعلاني بارز لاختبار الحضور البصري وتوازن الكتلة في الأحجام الكبيرة',
    text: 'محارف: جيل جديد من تصميم الحروف العربية المعاصرة',
    recommendedSizePx: 64,
  },
  {
    id: 'vocalized',
    category: 'vocalized',
    labelEn: 'Vocalized',
    labelAr: 'نص مشكّل',
    descriptionEn: 'Fully vocalized Arabic with shadda, tanween, hamzas & mkmk stacking',
    descriptionAr: 'نص مشكّل بالكامل لاختبار الشدّة والتنوين والهمزات وتراكب الحركات',
    text: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ — إِنَّ مَعَ الْعُسْرِ يُسْراً، وَالْخَطُّ الْجَمِيلُ يَزِيدُ الْحَقَّ وُضُوحاً.',
    recommendedSizePx: 42,
    multiline: true,
  },
  {
    id: 'numerals',
    category: 'numerals',
    labelEn: 'Numerals',
    labelAr: 'أرقام عربية وهندية',
    descriptionEn: 'Eastern Arabic (Indic) & Western Arabic numerals with punctuation',
    descriptionAr: 'أرقام عربية وهندية معاً مع علامات الترقيم والتواريخ والنسب',
    text: 'الأرقام الهندية: ٠١٢٣٤٥٦٧٨٩ · العربية: 0123456789 · عام ٢٠٢٦ / 2026م — 95٪ «محارف»؛ 14:30',
    recommendedSizePx: 36,
  },
  {
    id: 'kashida',
    category: 'kashida',
    labelEn: 'Kashida',
    labelAr: 'اختبار كشيدة',
    descriptionEn: 'Progressive tatweel stretches testing baseline seam continuity',
    descriptionAr: 'تمديدات كشيدة متدرّجة لاختبار استمرارية خط الأساس ونظافة الوصلات',
    text: 'بـسـم اللــه · ســـلام · كــــتاب · العــربـيــة · محــــارف',
    recommendedSizePx: 46,
  },
];

export type PreviewInteractiveFeatureTag =
  | 'kern'
  | 'mark'
  | 'mkmk'
  | 'calt'
  | 'clig'
  | 'liga'
  | 'dlig'
  | 'cswh'
  | DecorativeAlternateTag
  | StylisticSetTag
  | CharacterVariantTag
  | 'salt';

export const ALL_PREVIEW_INTERACTIVE_FEATURES: readonly PreviewInteractiveFeatureTag[] = [
  'kern',
  'mark',
  'mkmk',
  'liga',
  'calt',
  'clig',
  'dlig',
  'salt',
  'cswh',
  ...DECORATIVE_ALTERNATE_FEATURES,
  ...STYLISTIC_SET_TAGS,
  ...CHARACTER_VARIANT_TAGS,
];

export interface ActivePreviewOpenTypeFeature {
  tag: PreviewInteractiveFeatureTag;
  labelEn: string;
  labelAr: string;
  group: 'positioning' | 'ligatures' | 'alternates';
  activeItemCount: number;
  defaultOn: boolean;
}

export interface ProjectOpenTypeFeatureSummary {
  activeFeatures: ActivePreviewOpenTypeFeature[];
  hiddenCount: number;
}

/**
 * Inspects the actual font project and returns ONLY the OpenType features that have
 * real glyphs, rules, kerning pairs, or anchors in this font—auto-hiding unused features
 * to keep the Preview Studio calm, uncluttered, and easy to understand in Arabic & English.
 */
export function detectActiveProjectOpenTypeFeatures(
  project: FontProject,
): ProjectOpenTypeFeatureSummary {
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const dynamicTags = new Set<string>(getActiveDynamicPreviewFeatures(project));
  const sc = project.shapingConfig;
  const ssLabels = sc.stylisticSetLabels ?? {};
  const cvLabels = sc.characterVariantLabels ?? {};

  const active: ActivePreviewOpenTypeFeature[] = [];

  const pushFeature = (
    tag: PreviewInteractiveFeatureTag,
    group: ActivePreviewOpenTypeFeature['group'],
    activeItemCount: number,
    defaultOn: boolean,
  ) => {
    const customLabel = isStylisticSetTag(tag)
      ? ssLabels[tag]?.trim()
      : isCharacterVariantTag(tag)
        ? cvLabels[tag]?.trim()
        : undefined;
    const baseEn = getFeatureDisplayName(tag, 'en');
    const baseAr = getFeatureDisplayName(tag, 'ar');
    active.push({
      tag,
      labelEn: customLabel || baseEn,
      labelAr: customLabel || baseAr,
      group,
      activeItemCount,
      defaultOn,
    });
  };

  // 1. GPOS Positioning features: kern, mark, mkmk
  const nonZeroKernCount = project.kerningPairs.filter((p) => p.value !== 0).length;
  if (nonZeroKernCount > 0) {
    pushFeature('kern', 'positioning', nonZeroKernCount, true);
  }

  let baseMarkAnchorCount = 0;
  let markGlyphAnchorCount = 0;
  let mkmkCarrierCount = 0;
  for (const g of project.glyphs) {
    if (g.anchors.length === 0) continue;
    const isMark = g.category === 'diacritics' || g.form === 'mark';
    const hasTopOrBottom = g.anchors.some(
      (a) => a.anchorClass === 'top' || a.anchorClass === 'bottom',
    );
    const hasMarkAnchor = g.anchors.some(
      (a) => a.anchorClass === 'mark_top' || a.anchorClass === 'mark_bottom',
    );
    if (isMark) {
      if (hasMarkAnchor) markGlyphAnchorCount += 1;
      if (hasMarkAnchor && hasTopOrBottom) mkmkCarrierCount += 1;
    } else if (hasTopOrBottom) {
      baseMarkAnchorCount += 1;
    }
  }
  if (sc.enableMarkToBase && baseMarkAnchorCount > 0 && markGlyphAnchorCount > 0) {
    pushFeature('mark', 'positioning', baseMarkAnchorCount, true);
  }
  if (sc.enableMarkToMark && mkmkCarrierCount > 0) {
    pushFeature('mkmk', 'positioning', mkmkCarrierCount, true);
  }

  // 2. Ligatures: liga, clig, dlig
  const customLigaCount = (sc.customLigatures ?? []).filter(
    (l) => l.enabled && l.featureTag === 'liga',
  ).length;
  const slotLigaCount = project.glyphs.filter(
    (g) =>
      (g.openTypeFeature === 'liga' ||
        (sc.enableMandatoryLamAlef && g.category === 'ligatures')) &&
      glyphHasResolvedArtwork(g, glyphsById),
  ).length;
  const totalLigaCount = customLigaCount + slotLigaCount;
  if (totalLigaCount > 0) {
    pushFeature('liga', 'ligatures', totalLigaCount, true);
  }

  const customCligCount = (sc.customLigatures ?? []).filter(
    (l) => l.enabled && l.featureTag === 'clig',
  ).length;
  if (dynamicTags.has('clig') || customCligCount > 0) {
    pushFeature('clig', 'ligatures', Math.max(1, customCligCount), true);
  }

  const customDligCount = (sc.customLigatures ?? []).filter(
    (l) => l.enabled && l.featureTag === 'dlig',
  ).length;
  const slotDligCount = project.glyphs.filter(
    (g) => g.openTypeFeature === 'dlig' && glyphHasResolvedArtwork(g, glyphsById),
  ).length;
  if (sc.enableDiscretionaryLigatures !== false && customDligCount + slotDligCount > 0) {
    pushFeature('dlig', 'ligatures', customDligCount + slotDligCount, false);
  }

  // 3. Contextual & Stylistic Alternates: calt, salt, decorative, ss01..ss20, cv01..cv99
  const caltRuleCount = (sc.contextualRules ?? []).filter(
    (r) => r.enabled && r.featureTag === 'calt',
  ).length;
  const caltSlotCount = project.glyphs.filter(
    (g) => g.openTypeFeature === 'calt' && glyphHasResolvedArtwork(g, glyphsById),
  ).length;
  if (sc.enableContextualAlternates !== false && caltRuleCount + caltSlotCount > 0) {
    pushFeature('calt', 'alternates', caltRuleCount + caltSlotCount, true);
  }

  const saltSlotCount = project.glyphs.filter(
    (g) => isStylisticAlternateSlot(g) && g.openTypeFeature === 'salt',
  ).length;
  if (sc.enableStylisticAlternates && saltSlotCount > 0) {
    pushFeature('salt', 'alternates', saltSlotCount, false);
  }

  for (const tag of [
    'cswh',
    ...DECORATIVE_ALTERNATE_FEATURES,
    ...STYLISTIC_SET_TAGS,
    ...CHARACTER_VARIANT_TAGS,
  ] as const) {
    if (!dynamicTags.has(tag)) continue;
    const count =
      project.glyphs.filter((g) => isStylisticAlternateSlot(g) && g.openTypeFeature === tag)
        .length +
      (sc.contextualRules ?? []).filter((r) => r.enabled && r.featureTag === tag).length;
    pushFeature(tag, 'alternates', Math.max(1, count), false);
  }

  const coreCatalogSize = 11; // kern, mark, mkmk, liga, clig, dlig, calt, salt, cswh, swsh, jalt
  const hiddenCount = Math.max(0, coreCatalogSize - Math.min(coreCatalogSize, active.length));

  return {
    activeFeatures: active,
    hiddenCount,
  };
}

export type ComparisonStudioMode = 'light_dark' | 'before_after';

export const COMPARISON_FONT_SIZE_MIN = 12;
export const COMPARISON_FONT_SIZE_MAX = 120;
export const COMPARISON_FONT_SIZE_PRESETS = [12, 16, 24, 36, 48, 72, 120] as const;

export function clampComparisonFontSize(sizePx: number): number {
  if (!Number.isFinite(sizePx)) return 36;
  return Math.min(
    COMPARISON_FONT_SIZE_MAX,
    Math.max(COMPARISON_FONT_SIZE_MIN, Math.round(sizePx)),
  );
}

/**
 * Builds deterministic CSS `font-feature-settings` strings and HarfBuzz toggle arrays
 * for both the main preview and the Before/After comparison studio.
 */
export function buildPreviewFeatureSettings(
  visibleFeatures: readonly PreviewInteractiveFeatureTag[],
  featureToggles: Record<PreviewInteractiveFeatureTag, boolean>,
): {
  cssAfter: string;
  cssBeforeRaw: string;
  hbEnabledAfter: OpenTypeFeatureTag[];
  hbDisabledAfter: string[];
  hbDisabledBeforeRaw: string[];
} {
  const alwaysOnCore = ['locl', 'ccmp', 'rlig'];
  const positioningDefaults: readonly PreviewInteractiveFeatureTag[] = ['kern', 'mark', 'mkmk'];
  const visibleSet = new Set<PreviewInteractiveFeatureTag>(visibleFeatures);

  const cssPartsAfter = alwaysOnCore.map((t) => `"${t}" 1`);
  const hbEnabledAfter: OpenTypeFeatureTag[] = [];
  const hbDisabledAfter: string[] = [];

  for (const tag of positioningDefaults) {
    const enabled = visibleSet.has(tag) ? Boolean(featureToggles[tag]) : true;
    cssPartsAfter.push(`"${tag}" ${enabled ? 1 : 0}`);
    if (!enabled) {
      hbDisabledAfter.push(tag);
    }
  }

  for (const tag of visibleFeatures) {
    if (tag === 'kern' || tag === 'mark' || tag === 'mkmk') continue;
    const enabled = Boolean(featureToggles[tag]);
    cssPartsAfter.push(`"${tag}" ${enabled ? 1 : 0}`);
    if (enabled) {
      hbEnabledAfter.push(tag as OpenTypeFeatureTag);
    } else if (tag === 'calt' || tag === 'liga' || tag === 'clig') {
      hbDisabledAfter.push(tag);
    }
  }

  const rawDisabledTags = [
    'kern',
    'mark',
    'mkmk',
    'liga',
    'clig',
    'dlig',
    'calt',
    'salt',
    ...visibleFeatures.filter(
      (t) => !['kern', 'mark', 'mkmk', 'liga', 'clig', 'dlig', 'calt', 'salt'].includes(t),
    ),
  ];
  const uniqueRawDisabled = Array.from(new Set(rawDisabledTags));
  const cssBeforeRaw = [
    ...alwaysOnCore.map((t) => `"${t}" 1`),
    ...uniqueRawDisabled.map((t) => `"${t}" 0`),
  ].join(', ');

  return {
    cssAfter: cssPartsAfter.join(', '),
    cssBeforeRaw,
    hbEnabledAfter,
    hbDisabledAfter,
    hbDisabledBeforeRaw: uniqueRawDisabled,
  };
}
