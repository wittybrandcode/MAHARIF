import type {
  ArabicLanguageSystemTag,
  CharacterVariantTag,
  DecorativeAlternateTag,
  FontProject,
  GlyphCategory,
  GlyphDefinition,
  OpenTypeFeatureTag,
  StylisticSetTag,
} from './types';

export type InventoryCategoryTab = 'all' | GlyphCategory | 'latin_letters';

export const STYLISTIC_SET_TAGS = [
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
] as const satisfies readonly StylisticSetTag[];

export const DECORATIVE_ALTERNATE_FEATURES = [
  'swsh',
  'jalt',
  'titl',
  'ornm',
  'rand',
] as const satisfies readonly DecorativeAlternateTag[];

export const CHARACTER_VARIANT_TAGS: readonly CharacterVariantTag[] = Array.from(
  { length: 99 },
  (_, index) => `cv${String(index + 1).padStart(2, '0')}` as CharacterVariantTag,
);

export const STYLISTIC_ALTERNATE_FEATURES = [
  'salt',
  ...DECORATIVE_ALTERNATE_FEATURES,
  ...STYLISTIC_SET_TAGS,
  ...CHARACTER_VARIANT_TAGS,
] as const;

export type StylisticAlternateFeatureTag =
  | 'salt'
  | DecorativeAlternateTag
  | StylisticSetTag
  | CharacterVariantTag;

export interface ArabicLanguageSystemInfo {
  tag: ArabicLanguageSystemTag;
  labelEn: string;
  labelAr: string;
  shortEn: string;
  shortAr: string;
}

export const ARABIC_LANGUAGE_SYSTEMS: readonly ArabicLanguageSystemInfo[] = [
  {
    tag: 'dflt',
    labelEn: 'Default Arabic (dflt)',
    labelAr: 'العربية الافتراضية (dflt)',
    shortEn: 'Default',
    shortAr: 'افتراضي',
  },
  {
    tag: 'ARA ',
    labelEn: 'Arabic (ARA)',
    labelAr: 'العربية القياسية (ARA)',
    shortEn: 'ARA',
    shortAr: 'ARA',
  },
  {
    tag: 'FAR ',
    labelEn: 'Persian / Farsi (FAR)',
    labelAr: 'الفارسية (FAR)',
    shortEn: 'FAR',
    shortAr: 'FAR',
  },
  {
    tag: 'URD ',
    labelEn: 'Urdu (URD)',
    labelAr: 'الأردية (URD)',
    shortEn: 'URD',
    shortAr: 'URD',
  },
  {
    tag: 'SND ',
    labelEn: 'Sindhi (SND)',
    labelAr: 'السندية (SND)',
    shortEn: 'SND',
    shortAr: 'SND',
  },
  {
    tag: 'KSH ',
    labelEn: 'Kashmiri (KSH)',
    labelAr: 'الكشميرية (KSH)',
    shortEn: 'KSH',
    shortAr: 'KSH',
  },
];

const STYLISTIC_SET_TAG_SET = new Set<string>(STYLISTIC_SET_TAGS);
const DECORATIVE_ALTERNATE_SET = new Set<string>(DECORATIVE_ALTERNATE_FEATURES);
const CHARACTER_VARIANT_TAG_SET = new Set<string>(CHARACTER_VARIANT_TAGS);

export function isStylisticSetTag(
  feature: OpenTypeFeatureTag | string | null | undefined,
): feature is StylisticSetTag {
  return typeof feature === 'string' && STYLISTIC_SET_TAG_SET.has(feature);
}

export function isDecorativeAlternateTag(
  feature: OpenTypeFeatureTag | string | null | undefined,
): feature is DecorativeAlternateTag {
  return typeof feature === 'string' && DECORATIVE_ALTERNATE_SET.has(feature);
}

export function isCharacterVariantTag(
  feature: OpenTypeFeatureTag | string | null | undefined,
): feature is CharacterVariantTag {
  return typeof feature === 'string' && CHARACTER_VARIANT_TAG_SET.has(feature);
}

export function isStylisticAlternateFeatureTag(
  feature: OpenTypeFeatureTag | string | null | undefined,
): feature is StylisticAlternateFeatureTag {
  return (
    feature === 'salt' ||
    isDecorativeAlternateTag(feature) ||
    isStylisticSetTag(feature) ||
    isCharacterVariantTag(feature)
  );
}

export function isStylisticAlternateSlot(glyph: GlyphDefinition): boolean {
  return glyph.category === 'alternates' && glyph.unicode === null;
}

export function isLatinCompanionGlyph(glyph: GlyphDefinition): boolean {
  return glyph.category === 'alternates' && glyph.unicode !== null;
}

export function getInventoryCategoryTab(
  glyph: GlyphDefinition,
): Exclude<InventoryCategoryTab, 'all'> {
  if (isLatinCompanionGlyph(glyph)) {
    return 'latin_letters';
  }
  return glyph.category;
}

export function isDeletableCustomGlyphSlot(glyph: GlyphDefinition): boolean {
  if (glyph.required) return false;
  if (glyph.unicode !== null) return false;
  return glyph.category === 'alternates' || glyph.category === 'ligatures';
}

export function listEligibleAlternateBaseGlyphs(project: FontProject): GlyphDefinition[] {
  return project.glyphs.filter((g) => {
    if (g.category === 'alternates') return false;
    if (g.category === 'diacritics' || g.category === 'ornaments' || g.category === 'symbols') {
      return false;
    }
    if (g.productionName === 'space' || g.productionName === 'kashida') return false;
    return true;
  });
}

export function findAlternatesForBaseGlyph(
  project: FontProject,
  baseGlyph: GlyphDefinition,
): GlyphDefinition[] {
  if (isStylisticAlternateSlot(baseGlyph)) return [];
  return project.glyphs.filter(
    (g) =>
      isStylisticAlternateSlot(g) &&
      g.baseChar === baseGlyph.baseChar &&
      g.form === baseGlyph.form,
  );
}

export function findBaseGlyphForAlternate(
  project: FontProject,
  alternate: GlyphDefinition,
): GlyphDefinition | null {
  if (!isStylisticAlternateSlot(alternate)) return null;
  return (
    project.glyphs.find(
      (g) =>
        g.category !== 'alternates' &&
        g.baseChar === alternate.baseChar &&
        g.form === alternate.form,
    ) ?? null
  );
}

/**
 * Resolves the canonical base glyph and every linked stylistic, decorative, variant,
 * random, or contextual alternate available for a given glyph.
 */
export function resolveAlternateChoicesForGlyph(
  project: FontProject,
  glyph: GlyphDefinition | null,
): { baseGlyph: GlyphDefinition | null; alternates: GlyphDefinition[] } {
  if (!glyph) return { baseGlyph: null, alternates: [] };
  const baseGlyph = isStylisticAlternateSlot(glyph)
    ? findBaseGlyphForAlternate(project, glyph)
    : glyph;
  if (!baseGlyph) return { baseGlyph: null, alternates: [] };

  const byId = new Map<string, GlyphDefinition>();
  const byName = new Map<string, GlyphDefinition>();
  for (const g of project.glyphs) {
    byName.set(g.productionName, g);
  }

  for (const alt of findAlternatesForBaseGlyph(project, baseGlyph)) {
    if (alt.id !== baseGlyph.id && !byId.has(alt.id)) {
      byId.set(alt.id, alt);
    }
  }

  for (const rule of project.shapingConfig.contextualRules ?? []) {
    if (!rule.enabled || rule.targetGlyphName !== baseGlyph.productionName) continue;
    const repl = byName.get(rule.replacementGlyphName);
    if (repl && repl.id !== baseGlyph.id && !byId.has(repl.id)) {
      byId.set(repl.id, repl);
    }
  }

  for (const rule of project.shapingConfig.localizationRules ?? []) {
    if (!rule.enabled || rule.targetGlyphName !== baseGlyph.productionName) continue;
    const repl = byName.get(rule.replacementGlyphName);
    if (repl && repl.id !== baseGlyph.id && !byId.has(repl.id)) {
      byId.set(repl.id, repl);
    }
  }

  return {
    baseGlyph,
    alternates: Array.from(byId.values()),
  };
}

/**
 * Returns only the OpenType Stylistic Set tags (`ss01`..`ss20`) that actually have
 * alternate slots, contextual rules, or custom labels in this project.
 */
export function getActiveStylisticSetTags(
  project: FontProject,
  options?: { includeLabeled?: boolean },
): StylisticSetTag[] {
  const includeLabeled = options?.includeLabeled ?? true;
  const active = new Set<StylisticSetTag>();

  for (const glyph of project.glyphs) {
    if (isStylisticAlternateSlot(glyph) && isStylisticSetTag(glyph.openTypeFeature)) {
      active.add(glyph.openTypeFeature);
    }
  }

  for (const rule of project.shapingConfig.contextualRules ?? []) {
    if (isStylisticSetTag(rule.featureTag)) {
      active.add(rule.featureTag);
    }
  }

  if (includeLabeled) {
    const labels = project.shapingConfig.stylisticSetLabels ?? {};
    for (const tag of STYLISTIC_SET_TAGS) {
      if (labels[tag]?.trim()) {
        active.add(tag);
      }
    }
  }

  return STYLISTIC_SET_TAGS.filter((tag) => active.has(tag));
}

/**
 * Returns only the Character Variant tags (`cv01`..`cv99`) that actually have
 * alternate slots, contextual rules, or custom labels in this project.
 */
export function getActiveCharacterVariantTags(
  project: FontProject,
  options?: { includeLabeled?: boolean },
): CharacterVariantTag[] {
  const includeLabeled = options?.includeLabeled ?? true;
  const active = new Set<CharacterVariantTag>();

  for (const glyph of project.glyphs) {
    if (isStylisticAlternateSlot(glyph) && isCharacterVariantTag(glyph.openTypeFeature)) {
      active.add(glyph.openTypeFeature);
    }
  }

  for (const rule of project.shapingConfig.contextualRules ?? []) {
    if (isCharacterVariantTag(rule.featureTag)) {
      active.add(rule.featureTag);
    }
  }

  if (includeLabeled) {
    const labels = project.shapingConfig.characterVariantLabels ?? {};
    for (const tag of CHARACTER_VARIANT_TAGS) {
      if (labels[tag]?.trim()) {
        active.add(tag);
      }
    }
  }

  return CHARACTER_VARIANT_TAGS.filter((tag) => active.has(tag));
}

/**
 * Suggests the first unused Character Variant tag (`cv01`..`cv99`) in this project.
 */
export function getNextUnusedCharacterVariantTag(project: FontProject): CharacterVariantTag {
  const used = new Set<string>(getActiveCharacterVariantTags(project, { includeLabeled: true }));
  for (const tag of CHARACTER_VARIANT_TAGS) {
    if (!used.has(tag)) return tag;
  }
  return 'cv99';
}

export type DynamicOptionalPreviewFeatureTag =
  | 'clig'
  | 'cswh'
  | DecorativeAlternateTag
  | StylisticSetTag
  | CharacterVariantTag;

/**
 * Returns ONLY the optional/advanced OpenType features that have actual alternate slots
 * or enabled rules in this project (auto-hides empty features from the Preview bar).
 */
export function getActiveDynamicPreviewFeatures(
  project: FontProject,
): DynamicOptionalPreviewFeatureTag[] {
  const active = new Set<DynamicOptionalPreviewFeatureTag>();

  for (const glyph of project.glyphs) {
    if (!isStylisticAlternateSlot(glyph)) continue;
    const f = glyph.openTypeFeature;
    if (isDecorativeAlternateTag(f) || isStylisticSetTag(f) || isCharacterVariantTag(f)) {
      active.add(f);
    }
  }

  for (const rule of project.shapingConfig.contextualRules ?? []) {
    if (!rule.enabled) continue;
    if (rule.featureTag === 'cswh' || isStylisticSetTag(rule.featureTag) || isCharacterVariantTag(rule.featureTag)) {
      active.add(rule.featureTag);
    }
  }

  for (const lig of project.shapingConfig.customLigatures ?? []) {
    if (lig.enabled && lig.featureTag === 'clig') {
      active.add('clig');
    }
  }

  const ordered: DynamicOptionalPreviewFeatureTag[] = [
    'clig',
    'cswh',
    ...DECORATIVE_ALTERNATE_FEATURES,
    ...STYLISTIC_SET_TAGS,
    ...CHARACTER_VARIANT_TAGS,
  ];
  return ordered.filter((tag) => active.has(tag));
}

/**
 * Returns the distinct OpenType language tags currently used by enabled `locl` rules.
 */
export function getActiveLocalizationLanguages(project: FontProject): ArabicLanguageSystemTag[] {
  const active = new Set<ArabicLanguageSystemTag>();
  for (const rule of project.shapingConfig.localizationRules ?? []) {
    if (rule.enabled) {
      active.add(rule.languageTag);
    }
  }
  return ARABIC_LANGUAGE_SYSTEMS.map((l) => l.tag).filter((tag) => active.has(tag));
}

export function suggestAlternateProductionName(
  baseGlyph: GlyphDefinition,
  featureTag: StylisticAlternateFeatureTag,
  existingNames: ReadonlySet<string>,
): string {
  const suffix = featureTag === 'salt' ? 'alt' : featureTag;
  const candidate = `${baseGlyph.productionName}.${suffix}`;
  if (!existingNames.has(candidate)) return candidate;

  for (let i = 2; i < 100; i += 1) {
    const numbered =
      featureTag === 'salt'
        ? `${baseGlyph.productionName}.alt${i}`
        : `${baseGlyph.productionName}.${featureTag}.${i}`;
    if (!existingNames.has(numbered)) return numbered;
  }
  return `${baseGlyph.productionName}.${suffix}_${Date.now().toString(36).slice(-3)}`;
}

export function getFeatureDisplayName(
  tag: OpenTypeFeatureTag | string,
  locale: 'en' | 'ar',
): string {
  switch (tag) {
    case 'calt':
      return locale === 'ar' ? 'بدائل سياقية' : 'Contextual Alternates';
    case 'liga':
      return locale === 'ar' ? 'تراكيب قياسية' : 'Standard Ligatures';
    case 'dlig':
      return locale === 'ar' ? 'تراكيب زخرفية' : 'Discretionary Ligatures';
    case 'rlig':
      return locale === 'ar' ? 'تراكيب إلزامية' : 'Required Ligatures';
    case 'kern':
      return locale === 'ar' ? 'تقارب الحروف' : 'Kerning';
    case 'mark':
      return locale === 'ar' ? 'تموضع التشكيل' : 'Diacritic Marks';
    case 'mkmk':
      return locale === 'ar' ? 'تراكب الحركات' : 'Mark Stacking';
    case 'curs':
      return locale === 'ar' ? 'وصل خطّي متصل' : 'Cursive Attachment';
    case 'salt':
      return locale === 'ar' ? 'بدائل أسلوبية' : 'Stylistic Alternates';
    case 'swsh':
      return locale === 'ar' ? 'مدّة زخرفية' : 'Swash';
    case 'cswh':
      return locale === 'ar' ? 'مدّة سياقية' : 'Contextual Swash';
    case 'jalt':
      return locale === 'ar' ? 'بديل ضبط الفقرة' : 'Justification Alternate';
    case 'titl':
      return locale === 'ar' ? 'شكل العناوين' : 'Titling Form';
    case 'ornm':
      return locale === 'ar' ? 'زخرفة وفواصل' : 'Ornament';
    case 'rand':
      return locale === 'ar' ? 'تبديل عشوائي' : 'Randomize';
    case 'clig':
      return locale === 'ar' ? 'تركيب سياقي' : 'Contextual Ligature';
    case 'locl':
      return locale === 'ar' ? 'توطين اللغة' : 'Localized Form';
    case 'ccmp':
      return locale === 'ar' ? 'تركيب مسبق' : 'Glyph Composition';
    case 'aalt':
      return locale === 'ar' ? 'جميع البدائل' : 'Access All Alternates';
    default:
      if (isStylisticSetTag(tag)) {
        const idx = tag.slice(2);
        return locale === 'ar' ? `المجموعة الأسلوبية ${idx}` : `Stylistic Set ${idx}`;
      }
      if (isCharacterVariantTag(tag)) {
        const idx = tag.slice(2);
        return locale === 'ar' ? `متغير الحرف ${idx}` : `Character Variant ${idx}`;
      }
      return tag.toUpperCase();
  }
}

export function buildAlternateMetadata(
  baseGlyph: GlyphDefinition,
  featureTag: StylisticAlternateFeatureTag,
): { arabicName: string; transliteration: string } {
  const arSuffixMap: Partial<Record<StylisticAlternateFeatureTag, string>> = {
    salt: 'بديل',
    swsh: 'مدّة زخرفية',
    jalt: 'بديل ضبط',
    titl: 'عنوان',
    ornm: 'زخرفة',
    rand: 'عشوائي',
  };
  const enSuffixMap: Partial<Record<StylisticAlternateFeatureTag, string>> = {
    salt: 'Alt',
    swsh: 'Swash',
    jalt: 'Justify',
    titl: 'Titling',
    ornm: 'Ornament',
    rand: 'Rand',
  };
  const arSuffix = arSuffixMap[featureTag] ?? `بديل ${featureTag.toUpperCase()}`;
  const enSuffix = enSuffixMap[featureTag] ?? featureTag.toUpperCase();
  return {
    arabicName: `${baseGlyph.arabicName} (${arSuffix})`,
    transliteration: `${baseGlyph.transliteration} ${enSuffix}`,
  };
}
