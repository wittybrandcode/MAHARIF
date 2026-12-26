import { getCoveragePresetConfig } from '../arabicInventory';
import { createDefaultFontMetrics } from '../fontUnits';
import type {
  BoundingBox,
  CompositionRule,
  ContextualShapingRule,
  CoverageConfig,
  CustomLigatureRule,
  FontMetadata,
  FontMetrics,
  GlyphCategory,
  GlyphForm,
  KerningClass,
  KerningPair,
  LocalizationRule,
  OpenTypeFeatureTag,
  UnitsPerEm,
} from '../types';
import type { ImportedGlyphAnchor, ImportedGposSummary } from './gposAnchorExtractor';
export type { ImportedGlyphAnchor, ImportedGposSummary };

export const MAX_FONT_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

export interface OpenTypeSubstitutionReadApi {
  getSingle: (
    feature: string,
    script?: string,
    language?: string,
  ) => Array<{ sub: number; by: number }>;
  getLigatures: (
    feature: string,
    script?: string,
    language?: string,
  ) => Array<{ sub: number[]; by: number }>;
  getAlternates: (
    feature: string,
    script?: string,
    language?: string,
  ) => Array<{ sub: number; by: number[] }>;
}

export interface GsubScriptRecord {
  tag: string;
  script?: {
    defaultLangSys?: unknown;
    langSysRecords?: Array<{ tag: string }>;
  };
}

export type FontGlyphMatchMethod =
  | 'cmap'
  | 'gsub_single'
  | 'gsub_ligature'
  | 'gsub_alternate'
  | 'presentation_form'
  | 'glyph_name'
  | 'harfbuzz_probe';

export interface MatchedFontGlyph {
  productionName: string;
  baseChar: string;
  category: GlyphCategory;
  form: GlyphForm;
  unicode: string | null;
  openTypeFeature?: OpenTypeFeatureTag | null;
  arabicName?: string;
  transliteration?: string;
  referenceDisplay?: string;
  baseUnicode?: string | null;
  isDynamicAlternate?: boolean;
  isDynamicLigature?: boolean;
  ligatureComponents?: string[];
  sourceGlyphIndex: number;
  sourceGlyphName: string;
  matchMethod: FontGlyphMatchMethod;
  advanceWidth: number;
  leftSideBearing: number;
  rightSideBearing: number;
  normalizedPathData: string[];
  boundsInFontUnits: BoundingBox;
  contourCount: number;
  isSpace: boolean;
  hasOpenContours: boolean;
  hasWindingIssues: boolean;
  windingFixedFromTrueType: boolean;
  warnings: string[];
  /** Authentic binary GPOS anchors (`mark`, `mkmk`, `curs`) extracted directly from the imported font. */
  importedAnchors?: ImportedGlyphAnchor[];
}

export interface ImportedShapingRules {
  hasCursiveAttachment: boolean;
  localizationRules: LocalizationRule[];
  compositionRules: CompositionRule[];
  customLigatures: CustomLigatureRule[];
  contextualRules: ContextualShapingRule[];
}

export type MissingStudioSlotReason =
  | 'not_in_font'
  | 'no_gsub_positional'
  | 'no_ligature_rule'
  | 'no_salt_alternate'
  | 'empty_outline';

export interface MissingStudioSlot {
  productionName: string;
  arabicName: string;
  transliteration: string;
  baseChar: string;
  referenceDisplay: string;
  category: GlyphCategory;
  form: GlyphForm;
  unicode: string | null;
  required: boolean;
  reason: MissingStudioSlotReason;
  sourceGlyphName: string | null;
}

export type SkippedGlyphCategory =
  | 'arabic_extended'
  | 'arabic_alternates'
  | 'arabic_ligatures'
  | 'latin_and_symbols'
  | 'helper_or_empty'
  | 'other_unmapped';

export interface SkippedSourceGlyphSample {
  glyphIndex: number;
  name: string;
  unicode: string | null;
  contourCount: number;
}

export interface SkippedSourceGlyphGroup {
  category: SkippedGlyphCategory;
  count: number;
  sampleGlyphs: SkippedSourceGlyphSample[];
}

export interface FontImportAudit {
  masterTemplateSlotCount: number;
  missingStudioSlots: MissingStudioSlot[];
  skippedSourceCategories: SkippedSourceGlyphGroup[];
}

export interface FontBinaryInspection {
  ok: boolean;
  errors: string[];
  warnings: string[];
  filename: string;
  fileSizeBytes: number;
  outlineFormat: 'cff' | 'truetype';
  rawUnitsPerEm: number;
  targetUnitsPerEm: UnitsPerEm;
  coordScale: number;
  totalSourceGlyphs: number;
  detectedFeatures: string[];
  metadata: FontMetadata;
  metrics: FontMetrics;
  detectedCoverage: CoverageConfig;
  matchedGlyphs: MatchedFontGlyph[];
  kerningPairs: KerningPair[];
  kerningClasses: KerningClass[];
  importedGposSummary: ImportedGposSummary;
  importedShapingRules: ImportedShapingRules;
  counts: {
    totalMatched: number;
    arabicMatched: number;
    latinMatched: number;
    nominal: number;
    positional: number;
    ligatures: number;
    diacritics: number;
    numerals: number;
    punctuation: number;
    alternates: number;
    withOutlines: number;
    withWarnings: number;
    truetypeWindingNormalized: number;
  };
  unmappedSourceGlyphsCount: number;
  sampleUnmappedNames: string[];
  importAudit: FontImportAudit;
}

export interface FontImportProjectOptions {
  familyName?: string;
  styleName?: string;
  designer?: string;
  foundry?: string;
  version?: string;
  coverageMode?: 'detected' | 'arabic_extended' | 'full_arabic_editorial';
  markCleanAsReady?: boolean;
  autoGenerateAnchors?: boolean;
  importKerningPairs?: boolean;
}

export function createFailedFontInspection(
  filename: string,
  fileSizeBytes: number,
  errors: string[],
  warnings: string[] = [],
): FontBinaryInspection {
  const fallbackMetrics = createDefaultFontMetrics(1000);
  return {
    ok: false,
    errors,
    warnings,
    filename,
    fileSizeBytes,
    outlineFormat: 'cff',
    rawUnitsPerEm: 1000,
    targetUnitsPerEm: 1000,
    coordScale: 1,
    totalSourceGlyphs: 0,
    detectedFeatures: [],
    metadata: {
      familyName: '',
      styleName: 'Regular',
      designer: '',
      foundry: '',
      version: '1.000',
      copyright: '',
      license: '',
      description: '',
    },
    metrics: fallbackMetrics,
    detectedCoverage: getCoveragePresetConfig('standard_arabic'),
    matchedGlyphs: [],
    kerningPairs: [],
    kerningClasses: [],
    importedGposSummary: {
      hasGposTable: false,
      detectedFeatures: [],
      hasCursiveAttachment: false,
      markBaseGlyphsCount: 0,
      markGlyphsCount: 0,
      mkmkCarrierCount: 0,
      cursiveGlyphsCount: 0,
      totalImportedAnchors: 0,
    },
    importedShapingRules: {
      hasCursiveAttachment: false,
      localizationRules: [],
      compositionRules: [],
      customLigatures: [],
      contextualRules: [],
    },
    counts: {
      totalMatched: 0,
      arabicMatched: 0,
      latinMatched: 0,
      nominal: 0,
      positional: 0,
      ligatures: 0,
      diacritics: 0,
      numerals: 0,
      punctuation: 0,
      alternates: 0,
      withOutlines: 0,
      withWarnings: 0,
      truetypeWindingNormalized: 0,
    },
    unmappedSourceGlyphsCount: 0,
    sampleUnmappedNames: [],
    importAudit: {
      masterTemplateSlotCount: 0,
      missingStudioSlots: [],
      skippedSourceCategories: [],
    },
  };
}
