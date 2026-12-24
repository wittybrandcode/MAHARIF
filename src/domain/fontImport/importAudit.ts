import { generateArabicGlyphInventory, getCoveragePresetConfig } from '../arabicInventory';
import { createDefaultFontMetrics } from '../fontUnits';
import type {
  CoverageConfig,
  GlyphCategory,
  GlyphDefinition,
  GlyphForm,
} from '../types';
import type {
  FontBinaryInspection,
  FontImportAudit,
  FontImportProjectOptions,
  MatchedFontGlyph,
  MissingStudioSlot,
  MissingStudioSlotReason,
  SkippedGlyphCategory,
  SkippedSourceGlyphGroup,
  SkippedSourceGlyphSample,
} from './fontImportTypes';
import { LATIN_COMPANION_SPECS } from './latinCompanionMerger';

export const MAX_SKIPPED_SAMPLES_PER_CATEGORY = 40;

const LATIN_COMPANION_NAME_SET = new Set(LATIN_COMPANION_SPECS.map((s) => s.productionName));

const ARABIC_CORE_STEMS =
  '(?:alef|beh|teh|theh|jeem|hah|khah|dal|thal|reh|zain|seen|sheen|sad|dad|tah|zah|ain|ghain|feh|qaf|kaf|lam|meem|noon|heh|waw|yeh|hamza|tehmarbuta|alefmaksura|fatha|damma|kasra|fathatan|dammatan|kasratan|shadda|sukun|maddah|kashida|tatweel)';

const ARABIC_EXTENDED_NAME_RE =
  /(?:^|[._-])(peh|tcheh|cheh|jeh|zheh|gaf|keheh|farsiyeh|yehbarree|yehfarsi|tteh|ddal|rreh|noonghunna|hehdoachashmee|hehgoal|veharab|veh|kafswash|swashkaf|dul|tsheh|nyeh|dyeh|teheh|beeh|peheh|tehe|thehe|ghaindot|qafdotless|fehdotless|alefwasla|alefwavy|highhamza|persian|urdu|kurdish|sindhi|pashto|jawi)(?:$|[._\d-])/i;

const ARABIC_LIGATURE_NAME_RE = new RegExp(
  `(?:allah|lillah|bismillah|rasul|sallallah|riyal|rial|jalajalal|${ARABIC_CORE_STEMS}(?:-ar)?_${ARABIC_CORE_STEMS}|uni06[0-9a-f]{2}_uni06[0-9a-f]{2})`,
  'i',
);

const ARABIC_ALTERNATE_STEM_RE = new RegExp(
  `(?:-ar\\b|\\barab(?:ic)?\\b|^uni06[0-9a-f]{2}|^unife[789a-f][0-9a-f]|^${ARABIC_CORE_STEMS}(?:[._-]|$))`,
  'i',
);

const ARABIC_VARIANT_MARKER_RE =
  /(?:\.(?:ss\d\d|cv\d\d|alt\d*|calt|salt|swsh|kash\d*|init|medi|fina|isol|post|pre|short|long|wide|narrow|high|low|nodots|dotless|baring|tooth|connect|after|before|\d+)|(?:alt|swsh|kash|ss\d\d)\d*$)/i;

const HELPER_GLYPH_NAME_RE =
  /^(?:\.null|null|cr|nonmarkingreturn|nbspace|uni00a0|uni200[bcdef]|uni202[a-e]|uni206[6-9]|uni061c|unifeff|zwnj|zwj|lrm|rlm|alm|cgj|zerowidth|_|dot(?:above|below|center|\d)|one?dot|two?dots|three?dots|sp\d+|anchor|mark\.|comp\.|part\.)/i;

const LATIN_SYMBOL_NAME_RE =
  /^(?:[a-z](?:\.|_|$)|[a-z]{1,2}(?:acute|grave|circumflex|tilde|dieresis|macron|breve|caron|cedilla|ogonek|ring|dotaccent|hungarumlaut|slash|stroke|hook|bar|horn)|ae|oe|oslash|germandbls|thorn|eth|fi|fl|ff|ffi|ffl|zero|one|two|three|four|five|six|seven|eight|nine|euro|dollar|cent|sterling|yen|currency|copyright|registered|trademark|section|paragraph|dagger|bullet|ellipsis|guilsingl|guillemot|quote|grave|acute|circumflex|tilde|macron|breve|dotaccent|dieresis|ring|cedilla|hungarumlaut|ogonek|caron|plus|minus|multiply|divide|equal|less|greater|degree|percent|perthousand|fraction|onehalf|onequarter|threequarters|approx|notequal|infinity|integral|summation|product|radical|partialdiff|arrow|bar|brokenbar|asciicircum|asciitilde|ampersand|asterisk|at|backslash|brace|bracket|colon|comma|exclam|hyphen|endash|emdash|numbersign|paren|period|question|semicolon|slash|underscore|logicalnot|ordfeminine|ordmasculine|mu|pi|omega|delta|sigma|alpha|beta|gamma|lambda|theta|cyrillic|greek|hebrew)/i;

const SKIPPED_CATEGORY_ORDER: SkippedGlyphCategory[] = [
  'arabic_extended',
  'arabic_alternates',
  'arabic_ligatures',
  'latin_and_symbols',
  'helper_or_empty',
  'other_unmapped',
];

export interface UnmappedSourceGlyphDescriptor {
  glyphIndex: number;
  name: string;
  unicodes: number[];
  contourCount: number;
}

function formatCodePoint(cp: number): string {
  return `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
}

function isInvisibleOrControlCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0000 && cp <= 0x001f) ||
    (cp >= 0x007f && cp <= 0x009f) ||
    cp === 0x00ad ||
    cp === 0x034f ||
    cp === 0x061c ||
    (cp >= 0x200b && cp <= 0x200f) ||
    (cp >= 0x2028 && cp <= 0x202f) ||
    (cp >= 0x2060 && cp <= 0x206f) ||
    cp === 0xfeff
  );
}

function isArabicExtendedCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0600 && cp <= 0x06ff) ||
    (cp >= 0x0750 && cp <= 0x077f) ||
    (cp >= 0x0870 && cp <= 0x08ff) ||
    (cp >= 0xfb50 && cp <= 0xfbff) ||
    (cp >= 0xfe70 && cp <= 0xfefe)
  );
}

function isArabicLigatureCodePoint(cp: number): boolean {
  return (cp >= 0xfc00 && cp <= 0xfd3d) || (cp >= 0xfdf0 && cp <= 0xfdff);
}

function isLatinOrSymbolCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0020 && cp <= 0x007e) ||
    (cp >= 0x00a0 && cp <= 0x05ff) ||
    (cp >= 0x1e00 && cp <= 0x27ff) ||
    (cp >= 0x2b00 && cp <= 0x2bff) ||
    (cp >= 0xfb00 && cp <= 0xfb06)
  );
}

/**
 * Classifies an unmapped glyph from the source font binary into a truthful,
 * designer-readable bucket explaining why it was not mapped into a studio slot.
 */
export function classifyUnmappedSourceGlyph(
  glyph: UnmappedSourceGlyphDescriptor,
): SkippedGlyphCategory {
  const name = (glyph.name || '').trim();
  const primaryCp = glyph.unicodes.find((cp) => cp > 0) ?? null;

  if (
    glyph.contourCount === 0 &&
    (primaryCp === null || isInvisibleOrControlCodePoint(primaryCp) || HELPER_GLYPH_NAME_RE.test(name))
  ) {
    return 'helper_or_empty';
  }

  if (primaryCp !== null && isInvisibleOrControlCodePoint(primaryCp)) {
    return 'helper_or_empty';
  }

  if (primaryCp === null && HELPER_GLYPH_NAME_RE.test(name)) {
    return 'helper_or_empty';
  }

  if (
    (primaryCp !== null && isArabicLigatureCodePoint(primaryCp)) ||
    (name.length > 0 && ARABIC_LIGATURE_NAME_RE.test(name))
  ) {
    return 'arabic_ligatures';
  }

  if (
    (primaryCp !== null && isArabicExtendedCodePoint(primaryCp)) ||
    (name.length > 0 && ARABIC_EXTENDED_NAME_RE.test(name))
  ) {
    return 'arabic_extended';
  }

  if (
    name.length > 0 &&
    ARABIC_ALTERNATE_STEM_RE.test(name) &&
    (primaryCp === null || ARABIC_VARIANT_MARKER_RE.test(name))
  ) {
    return 'arabic_alternates';
  }

  if (
    (primaryCp !== null && isLatinOrSymbolCodePoint(primaryCp)) ||
    (name.length > 0 && LATIN_SYMBOL_NAME_RE.test(name))
  ) {
    return 'latin_and_symbols';
  }

  if (glyph.contourCount === 0) {
    return 'helper_or_empty';
  }

  return 'other_unmapped';
}

function resolveMissingSlotReason(
  slot: GlyphDefinition,
  matched: MatchedFontGlyph | undefined,
): MissingStudioSlotReason {
  if (matched && !matched.isSpace && matched.normalizedPathData.length === 0) {
    return 'empty_outline';
  }
  if (slot.category === 'alternates') {
    return 'no_salt_alternate';
  }
  if (slot.category === 'ligatures') {
    return 'no_ligature_rule';
  }
  if (slot.form === 'initial' || slot.form === 'medial' || slot.form === 'final') {
    return 'no_gsub_positional';
  }
  return 'not_in_font';
}

/**
 * Builds the complete import audit:
 * 1. Every studio template slot (from the full Arabic editorial inventory) that was
 *    not imported or has an empty outline, paired with the exact reason.
 * 2. Every skipped source glyph from the binary file grouped by truthful reason
 *    with bounded sample glyph details.
 */
export function buildFontImportAudit(params: {
  fullMasterInventory: GlyphDefinition[];
  matchedGlyphs: MatchedFontGlyph[];
  unmappedSourceGlyphs: UnmappedSourceGlyphDescriptor[];
}): FontImportAudit {
  const { fullMasterInventory, matchedGlyphs, unmappedSourceGlyphs } = params;

  const matchedByName = new Map(matchedGlyphs.map((g) => [g.productionName, g]));
  const missingStudioSlots: MissingStudioSlot[] = [];

  // Optional stylistic alternates (`salt` / `ss01`..`ss05`) are dynamic per font rather than
  // mandatory template slots — never flag absent optional alternates as missing template gaps.
  const coreTemplateSlots = fullMasterInventory.filter((slot) => slot.category !== 'alternates');

  for (const slot of coreTemplateSlots) {
    const matched = matchedByName.get(slot.productionName);
    const hasValidGeometry = Boolean(
      matched && (matched.isSpace || matched.normalizedPathData.length > 0),
    );
    if (hasValidGeometry) continue;

    missingStudioSlots.push({
      productionName: slot.productionName,
      arabicName: slot.arabicName,
      transliteration: slot.transliteration,
      baseChar: slot.baseChar,
      referenceDisplay: slot.referenceDisplay,
      category: slot.category,
      form: slot.form,
      unicode: slot.unicode,
      required: slot.required,
      reason: resolveMissingSlotReason(slot, matched),
      sourceGlyphName: matched?.sourceGlyphName ?? null,
    });
  }

  const buckets = new Map<
    SkippedGlyphCategory,
    { count: number; sampleGlyphs: SkippedSourceGlyphSample[] }
  >();
  for (const cat of SKIPPED_CATEGORY_ORDER) {
    buckets.set(cat, { count: 0, sampleGlyphs: [] });
  }

  for (const desc of unmappedSourceGlyphs) {
    const category = classifyUnmappedSourceGlyph(desc);
    const bucket = buckets.get(category)!;
    bucket.count += 1;
    if (bucket.sampleGlyphs.length < MAX_SKIPPED_SAMPLES_PER_CATEGORY) {
      const primaryCp = desc.unicodes.find((cp) => cp > 0) ?? null;
      bucket.sampleGlyphs.push({
        glyphIndex: desc.glyphIndex,
        name: desc.name || `#${desc.glyphIndex}`,
        unicode: primaryCp !== null ? formatCodePoint(primaryCp) : null,
        contourCount: desc.contourCount,
      });
    }
  }

  const skippedSourceCategories: SkippedSourceGlyphGroup[] = [];
  for (const category of SKIPPED_CATEGORY_ORDER) {
    const bucket = buckets.get(category)!;
    if (bucket.count > 0) {
      skippedSourceCategories.push({
        category,
        count: bucket.count,
        sampleGlyphs: bucket.sampleGlyphs,
      });
    }
  }

  return {
    masterTemplateSlotCount: coreTemplateSlots.length,
    missingStudioSlots,
    skippedSourceCategories,
  };
}

export interface CoverageTemplateAuditSummary {
  templateSlotCount: number;
  importedTemplateCount: number;
  remainingTemplateCount: number;
  alternatesImportedCount: number;
  alternateFeatureTags: string[];
  latinImportedCount: number;
  missingSlots: MissingStudioSlot[];
  reasonCounts: Record<MissingStudioSlotReason, number>;
}

const INVENTORY_SLOTS_CACHE = new Map<string, Set<string>>();

function getCoverageProductionNameSet(coverage: CoverageConfig): Set<string> {
  const key = [
    coverage.preset,
    coverage.arabicLetters ? '1' : '0',
    coverage.hamzaForms ? '1' : '0',
    coverage.diacritics ? '1' : '0',
    coverage.numerals ? '1' : '0',
    coverage.punctuation ? '1' : '0',
    coverage.ligatures ? '1' : '0',
    '0', // alternates are dynamic per font, never mandatory template slots
  ].join(':');
  const cached = INVENTORY_SLOTS_CACHE.get(key);
  if (cached) return cached;

  const slots = generateArabicGlyphInventory(
    { ...coverage, alternates: false },
    createDefaultFontMetrics(1000),
  );
  const set = new Set(slots.map((s) => s.productionName));
  INVENTORY_SLOTS_CACHE.set(key, set);
  return set;
}

/**
 * Computes exact imported vs. remaining template slot counts and missing slot items
 * for whichever Target Inventory (`coverageMode`) the user currently selects in the UI.
 */
export function computeCoverageTemplateAudit(
  inspection: FontBinaryInspection,
  coverageMode: NonNullable<FontImportProjectOptions['coverageMode']>,
): CoverageTemplateAuditSummary {
  const coverage: CoverageConfig =
    coverageMode === 'detected'
      ? inspection.detectedCoverage
      : getCoveragePresetConfig(coverageMode);
  const targetNames = getCoverageProductionNameSet(coverage);

  const missingSlots = inspection.importAudit.missingStudioSlots.filter((slot) =>
    targetNames.has(slot.productionName),
  );
  const reasonCounts: Record<MissingStudioSlotReason, number> = {
    not_in_font: 0,
    no_gsub_positional: 0,
    no_ligature_rule: 0,
    no_salt_alternate: 0,
    empty_outline: 0,
  };
  for (const item of missingSlots) {
    reasonCounts[item.reason] += 1;
  }

  const templateSlotCount = targetNames.size;
  const remainingTemplateCount = missingSlots.length;
  const importedTemplateCount = Math.max(0, templateSlotCount - remainingTemplateCount);
  const includedAlternates = coverage.alternates
    ? inspection.matchedGlyphs.filter(
        (g) => g.category === 'alternates' && g.unicode === null && g.normalizedPathData.length > 0,
      )
    : [];
  const alternateFeatureTags = Array.from(
    new Set(includedAlternates.map((g) => g.openTypeFeature ?? 'salt')),
  );
  const latinImportedCount = inspection.matchedGlyphs.filter(
    (g) => LATIN_COMPANION_NAME_SET.has(g.productionName) && g.normalizedPathData.length > 0,
  ).length;

  return {
    templateSlotCount,
    importedTemplateCount,
    remainingTemplateCount,
    alternatesImportedCount: includedAlternates.length,
    alternateFeatureTags,
    latinImportedCount,
    missingSlots,
    reasonCounts,
  };
}

export function isLatinCompanionProductionName(productionName: string): boolean {
  return LATIN_COMPANION_NAME_SET.has(productionName);
}

export type { GlyphCategory, GlyphForm };
