import { z } from 'zod';
import { PROJECT_SCHEMA_VERSION } from './types.ts';
import {
  VARIATION_AXIS_TAG_REGEX,
  validateVariableFontConfig,
} from './variable/variableDesignSpace';

export const UnitsPerEmSchema = z.union([z.literal(1000), z.literal(2048)]);

export const CoveragePresetSchema = z.enum([
  'standard_arabic',
  'arabic_extended',
  'full_arabic_editorial',
  'custom',
]);

export const CoverageConfigSchema = z.object({
  preset: CoveragePresetSchema,
  arabicLetters: z.literal(true),
  hamzaForms: z.boolean(),
  diacritics: z.boolean(),
  numerals: z.boolean(),
  punctuation: z.boolean(),
  ligatures: z.boolean(),
  alternates: z.boolean(),
  ornaments: z.boolean().optional(),
  symbols: z.boolean().optional(),
});

const OptionalHttpUrlSchema = z
  .string()
  .trim()
  .max(240, 'URL must be 240 characters or fewer')
  .refine(
    (val) => val === '' || /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(val),
    'Must be a valid http:// or https:// URL',
  );

export const FontWidthClassSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
  z.literal(8),
  z.literal(9),
]);

export const FontEmbeddingPermissionSchema = z.enum([
  'installable',
  'editable',
  'preview_print',
  'restricted',
]);

export const FontMetadataSchema = z.object({
  familyName: z
    .string()
    .trim()
    .min(1, 'Font family name is required')
    .max(64, 'Font family name must be 64 characters or fewer'),
  styleName: z
    .string()
    .trim()
    .min(1, 'Style name is required')
    .max(32, 'Style name must be 32 characters or fewer'),
  designer: z.string().trim().max(80, 'Designer name must be 80 characters or fewer'),
  foundry: z.string().trim().max(80, 'Foundry name must be 80 characters or fewer'),
  version: z
    .string()
    .trim()
    .regex(/^\d+\.\d{1,3}$/, 'Version must follow OpenType format (e.g. 1.000)'),
  copyright: z.string().trim().max(240),
  license: z.string().trim().max(320),
  description: z.string().trim().max(500),
  vendorId: z
    .string()
    .trim()
    .max(4, 'Vendor ID must be 4 ASCII characters or fewer')
    .regex(/^[\x20-\x7E]{0,4}$/, 'Vendor ID must use printable ASCII characters')
    .optional(),
  trademark: z.string().trim().max(200).optional(),
  manufacturerUrl: OptionalHttpUrlSchema.optional(),
  designerUrl: OptionalHttpUrlSchema.optional(),
  licenseUrl: OptionalHttpUrlSchema.optional(),
  preferredFamily: z.string().trim().max(64).optional(),
  preferredSubfamily: z.string().trim().max(32).optional(),
  sampleText: z.string().trim().max(200).optional(),
  weightClassOverride: z.number().int().min(100).max(900).nullable().optional(),
  widthClass: FontWidthClassSchema.optional(),
  embeddingPermission: FontEmbeddingPermissionSchema.optional(),
  italicAngle: z.number().finite().min(-45).max(45).optional(),
  underlinePosition: z.number().int().min(-1000).max(1000).optional(),
  underlineThickness: z.number().int().min(0).max(500).optional(),
});

export const FontMetricsSchema = z
  .object({
    unitsPerEm: UnitsPerEmSchema,
    baseline: z.number().finite(),
    ascender: z.number().finite().positive('Ascender must be positive'),
    descender: z.number().finite().negative('Descender must be negative'),
    arabicBodyHeight: z.number().finite().positive('Arabic body height must be positive'),
    topMarkZoneBottom: z.number().finite(),
    topMarkZoneTop: z.number().finite(),
    bottomMarkZoneTop: z.number().finite(),
    bottomMarkZoneBottom: z.number().finite(),
    capHeight: z.number().finite().positive(),
    xHeight: z.number().finite().positive(),
    defaultAdvanceWidth: z.number().finite().min(0),
    defaultSideBearing: z.number().finite(),
  })
  .refine((m) => m.topMarkZoneTop > m.topMarkZoneBottom, {
    message: 'Top mark zone upper bound must exceed its lower bound',
    path: ['topMarkZoneTop'],
  })
  .refine((m) => m.bottomMarkZoneTop > m.bottomMarkZoneBottom, {
    message: 'Bottom mark zone upper bound must exceed its lower bound',
    path: ['bottomMarkZoneBottom'],
  });

export const ProjectTemplateIdSchema = z.enum([
  'naskh_editorial',
  'kufi_geometric',
  'display_modern',
  'custom',
]);

export const NewProjectInputSchema = z.object({
  familyName: FontMetadataSchema.shape.familyName,
  styleName: FontMetadataSchema.shape.styleName,
  designer: FontMetadataSchema.shape.designer.default(''),
  foundry: FontMetadataSchema.shape.foundry.default(''),
  version: FontMetadataSchema.shape.version.default('1.000'),
  unitsPerEm: UnitsPerEmSchema.default(1000),
  templateId: ProjectTemplateIdSchema.optional(),
  customMetrics: FontMetricsSchema.optional(),
  coverage: CoverageConfigSchema,
  foundryProfileId: z.string().trim().max(64).optional(),
});

export type NewProjectInput = z.infer<typeof NewProjectInputSchema>;

export const MetricSideLinkSchema = z.object({
  sourceGlyphId: z.string().min(1),
  offset: z.number().finite().min(-5000).max(5000),
});

export const GlyphMetricsSchema = z.object({
  advanceWidth: z.number().finite().min(0, 'Advance width cannot be negative').max(10000),
  leftSideBearing: z.number().finite().min(-5000).max(5000),
  rightSideBearing: z.number().finite().min(-5000).max(5000),
  offsetX: z.number().finite(),
  offsetY: z.number().finite(),
  scaleX: z.number().finite().positive(),
  scaleY: z.number().finite().positive(),
  lockAspectRatio: z.boolean(),
  lsbLink: MetricSideLinkSchema.nullable().optional(),
  rsbLink: MetricSideLinkSchema.nullable().optional(),
});

const BoundingBoxSchema = z.object({
  minX: z.number().finite(),
  minY: z.number().finite(),
  maxX: z.number().finite(),
  maxY: z.number().finite(),
  width: z.number().finite().min(0),
  height: z.number().finite().min(0),
});

const Point2DSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

export const LiveSpineNodeSchema = z.object({
  id: z.string().min(1),
  x: z.number().finite(),
  y: z.number().finite(),
  handleIn: Point2DSchema.nullable(),
  handleOut: Point2DSchema.nullable(),
  nodeType: z.enum(['corner', 'smooth', 'symmetric']),
});

export const SpineWidthStopSchema = z.object({
  id: z.string().min(1),
  position: z.number().finite().min(0).max(1),
  widthLeft: z.number().finite().min(0).max(600),
  widthRight: z.number().finite().min(0).max(600),
  angleDeg: z.number().finite().min(-360).max(360).optional(),
  contrast: z.number().finite().min(0.05).max(1).optional(),
});

export const SpineTerminalConfigSchema = z.object({
  angleDeg: z.number().finite().min(-360).max(360).optional(),
  angleMode: z.enum(['relative', 'absolute']).optional(),
  length: z.number().finite().min(0.1).max(6).optional(),
  tipWidth: z.number().finite().min(0).max(1).optional(),
  curve: z.number().finite().min(-1.5).max(1.5).optional(),
  bias: z.number().finite().min(-1.5).max(1.5).optional(),
  cornerSoftness: z.number().finite().min(0).max(1).optional(),
});

export const LiveSpineStrokeSchema = z.object({
  id: z.string().min(1),
  name: z.string().max(80),
  closed: z.boolean(),
  mode: z.enum(['perpendicular', 'calligraphic']),
  nodes: z.array(LiveSpineNodeSchema).min(2),
  baseWidth: z.number().finite().min(2).max(600),
  baseAngleDeg: z.number().finite().min(-360).max(360),
  baseContrast: z.number().finite().min(0.05).max(1),
  startCap: z.enum(['flat', 'round', 'chisel', 'taper', 'tarwis', 'teardrop']),
  endCap: z.enum(['flat', 'round', 'chisel', 'taper', 'tarwis', 'teardrop']),
  startCapConfig: SpineTerminalConfigSchema.optional(),
  endCapConfig: SpineTerminalConfigSchema.optional(),
  widthStops: z.array(SpineWidthStopSchema),
  fitTolerance: z.number().finite().min(0.3).max(20),
  visible: z.boolean(),
  locked: z.boolean(),
  exportable: z.boolean(),
});

const ContourLayerMetaSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  visible: z.boolean(),
  locked: z.boolean(),
  exportable: z.boolean(),
  groupId: z.string().min(1).optional(),
  groupName: z.string().max(64).optional(),
  sourceSpineId: z.string().min(1).optional(),
});

export const TracingImageConfigSchema = z.object({
  dataUrl: z.string().min(1),
  filename: z.string(),
  naturalWidth: z.number().finite().positive(),
  naturalHeight: z.number().finite().positive(),
  x: z.number().finite(),
  y: z.number().finite(),
  scale: z.number().finite().min(0.05).max(10),
  baseWidthUnits: z.number().finite().positive(),
  opacity: z.number().finite().min(0.05).max(1),
  visible: z.boolean(),
  locked: z.boolean(),
  invert: z.boolean(),
  contrast: z.number().finite().min(0.5).max(2.5),
});

export const GlyphBackgroundLayerSchema = z.object({
  pathData: z.array(z.string()),
  visible: z.boolean(),
  opacity: z.number().finite().min(0.05).max(1),
  tracingImage: TracingImageConfigSchema.optional(),
});

const GlyphAssetSchema = z.object({
  id: z.string().min(1),
  originalFilename: z.string(),
  importedAt: z.string(),
  rawSvg: z.string(),
  normalizedPathData: z.array(z.string()),
  fillRule: z.enum(['nonzero', 'evenodd']),
  viewBox: z.object({
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
  }),
  boundsInFontUnits: BoundingBoxSchema,
  warnings: z.array(z.string()),
  cornerNodeKeys: z.array(z.string()).optional(),
  contourMetadata: z.array(ContourLayerMetaSchema).optional(),
  liveSpines: z.array(LiveSpineStrokeSchema).optional(),
});

export const GlyphComponentRefSchema = z.object({
  id: z.string().min(1),
  sourceGlyphId: z.string().min(1),
  offsetX: z.number().finite(),
  offsetY: z.number().finite(),
  scaleX: z.number().finite().refine((v) => Math.abs(v) >= 0.01, 'scaleX cannot be zero'),
  scaleY: z.number().finite().refine((v) => Math.abs(v) >= 0.01, 'scaleY cannot be zero'),
  rotationDeg: z.number().finite(),
  order: z.number().int().nonnegative(),
  locked: z.boolean().optional(),
  visible: z.boolean().optional(),
  excludeSmartDots: z.boolean().optional(),
});

const AnchorSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  anchorClass: z.enum([
    'top',
    'bottom',
    'mark_top',
    'mark_bottom',
    'entry',
    'exit',
    'custom',
  ]),
  x: z.number().finite(),
  y: z.number().finite(),
  visible: z.boolean().optional(),
  locked: z.boolean().optional(),
});

const GuideSchema = z.object({
  id: z.string().min(1),
  orientation: z.enum(['horizontal', 'vertical', 'angled']),
  position: z.number().finite(),
  originY: z.number().finite().optional(),
  angleDeg: z.number().finite().min(-360).max(360).optional(),
  label: z.string(),
  locked: z.boolean(),
  visible: z.boolean(),
  scope: z.enum(['project', 'glyph']),
});

const PinnedRulerSchema = z.object({
  id: z.string().min(1),
  p1: z.object({ x: z.number().finite(), y: z.number().finite() }),
  p2: z.object({ x: z.number().finite(), y: z.number().finite() }),
  label: z.string().max(80).optional(),
  visible: z.boolean(),
});

const ValidationIssueSchema = z.object({
  id: z.string(),
  severity: z.enum(['error', 'warning', 'info']),
  code: z.string(),
  category: z.enum(['metadata', 'metrics', 'inventory', 'outline', 'shaping', 'anchors', 'binary']),
  message: z.string(),
  remediation: z.string(),
  glyphId: z.string().optional(),
  productionName: z.string().optional(),
  ruleId: z.string().optional(),
  fixAction: z
    .enum([
      'fix_winding',
      'fix_evenodd',
      'close_open_contours',
      'round_coordinates',
      'add_missing_extrema',
      'remove_micro_contours',
      'zero_mark_advance',
      'clamp_negative_advance',
      'auto_place_anchors',
      'align_tatweel_baseline',
      'align_arabic_joining_height',
      'clear_missing_metric_links',
      'remove_orphan_kerning',
      'enable_ligatures_coverage',
      'remove_broken_ot_rules',
    ])
    .optional(),
  fixLabel: z.string().optional(),
  muteKey: z.string().optional(),
});

export const GlyphDefinitionSchema = z.object({
  id: z.string().min(1),
  productionName: z.string().min(1),
  category: z.enum([
    'arabic_letters',
    'hamza_forms',
    'diacritics',
    'numerals',
    'punctuation',
    'ligatures',
    'alternates',
    'ornaments',
    'symbols',
  ]),
  baseChar: z.string(),
  referenceDisplay: z.string(),
  unicode: z.string().nullable(),
  baseUnicode: z.string().nullable(),
  ligatureComponents: z.array(z.string()).optional(),
  arabicName: z.string().min(1),
  transliteration: z.string().min(1),
  joiningType: z.enum([
    'dual',
    'right',
    'non_joining',
    'transparent',
    'join_causing',
    'ligature',
  ]),
  form: z.enum(['isolated', 'initial', 'medial', 'final', 'mark', 'ligature', 'symbol']),
  openTypeFeature: z
    .string()
    .refine(
      (v): v is import('./types').OpenTypeFeatureTag =>
        /^(locl|ccmp|aalt|isol|init|medi|fina|calt|cswh|rlig|liga|dlig|clig|mark|mkmk|salt|swsh|jalt|titl|ornm|rand|ss(0[1-9]|1[0-9]|20)|cv(0[1-9]|[1-9][0-9]))$/.test(
          v,
        ),
      { message: 'Unsupported OpenType feature tag' },
    )
    .nullable(),
  required: z.boolean(),
  status: z.enum(['empty', 'imported', 'needs_review', 'invalid', 'ready']),
  asset: GlyphAssetSchema.nullable(),
  backgroundLayer: GlyphBackgroundLayerSchema.optional(),
  components: z.array(GlyphComponentRefSchema).optional().default([]),
  metrics: GlyphMetricsSchema,
  anchors: z.array(AnchorSchema),
  guides: z.array(GuideSchema),
  pinnedRulers: z.array(PinnedRulerSchema).optional().default([]),
  validationIssues: z.array(ValidationIssueSchema),
  notes: z.string(),
  updatedAt: z.string(),
});

const SnapTargetEnum = z.enum([
  'grid',
  'guides',
  'metrics',
  'advance_width',
  'side_bearings',
  'glyph_bounds',
  'anchors',
  'nodes',
  'smart_alignment',
]);

const SnapPreferencesSchema = z.object({
  enabled: z.boolean(),
  tolerancePx: z.number().min(1).max(40),
  targets: z.object({
    grid: z.boolean(),
    guides: z.boolean(),
    metrics: z.boolean(),
    advance_width: z.boolean(),
    side_bearings: z.boolean(),
    glyph_bounds: z.boolean(),
    anchors: z.boolean(),
    nodes: z.boolean(),
    smart_alignment: z.boolean(),
  }),
  priorityOrder: z.array(SnapTargetEnum),
  gridSpacing: z.number().positive(),
  gridSubdivisions: z.number().int().min(1).max(16),
  showGrid: z.boolean(),
});

const StylisticSetLabelsSchema = z.object({
  ss01: z.string().max(48).optional(),
  ss02: z.string().max(48).optional(),
  ss03: z.string().max(48).optional(),
  ss04: z.string().max(48).optional(),
  ss05: z.string().max(48).optional(),
  ss06: z.string().max(48).optional(),
  ss07: z.string().max(48).optional(),
  ss08: z.string().max(48).optional(),
  ss09: z.string().max(48).optional(),
  ss10: z.string().max(48).optional(),
  ss11: z.string().max(48).optional(),
  ss12: z.string().max(48).optional(),
  ss13: z.string().max(48).optional(),
  ss14: z.string().max(48).optional(),
  ss15: z.string().max(48).optional(),
  ss16: z.string().max(48).optional(),
  ss17: z.string().max(48).optional(),
  ss18: z.string().max(48).optional(),
  ss19: z.string().max(48).optional(),
  ss20: z.string().max(48).optional(),
});

const CharacterVariantLabelsSchema = z.record(
  z.string().regex(/^cv(0[1-9]|[1-9][0-9])$/),
  z.string().max(48).optional(),
);

export const CustomLigatureRuleSchema = z.object({
  id: z.string().min(1),
  featureTag: z.enum(['rlig', 'liga', 'dlig', 'clig']),
  components: z.array(z.string().trim().min(1)).min(2).max(4),
  replacementGlyphName: z.string().trim().min(1),
  enabled: z.boolean(),
  label: z.string().max(80).optional(),
});

export const ContextualShapingRuleSchema = z.object({
  id: z.string().min(1),
  featureTag: z
    .string()
    .refine(
      (
        v,
      ): v is
        | 'calt'
        | 'cswh'
        | import('./types').StylisticSetTag
        | import('./types').CharacterVariantTag =>
        /^(calt|cswh|ss(0[1-9]|1[0-9]|20)|cv(0[1-9]|[1-9][0-9]))$/.test(v),
      { message: 'Unsupported contextual feature tag' },
    ),
  backtrack: z.array(z.string().trim().min(1)).max(4),
  targetGlyphName: z.string().trim().min(1),
  lookahead: z.array(z.string().trim().min(1)).max(4),
  replacementGlyphName: z.string().trim().min(1),
  enabled: z.boolean(),
  label: z.string().max(80).optional(),
});

export const LocalizationRuleSchema = z.object({
  id: z.string().min(1),
  languageTag: z.enum(['dflt', 'ARA ', 'FAR ', 'URD ', 'SND ', 'KSH ']),
  targetGlyphName: z.string().trim().min(1),
  replacementGlyphName: z.string().trim().min(1),
  enabled: z.boolean(),
  label: z.string().max(80).optional(),
});

export const CompositionRuleSchema = z.object({
  id: z.string().min(1),
  mode: z.enum(['compose', 'decompose']),
  inputGlyphNames: z.array(z.string().trim().min(1)).min(1).max(4),
  outputGlyphNames: z.array(z.string().trim().min(1)).min(1).max(4),
  enabled: z.boolean(),
  label: z.string().max(80).optional(),
});

const ShapingConfigSchema = z.object({
  preset: z.enum(['standard_arabic', 'editorial_arabic', 'minimal_joining']),
  enablePositionalForms: z.boolean(),
  enableMandatoryLamAlef: z.boolean(),
  enableMarkToBase: z.boolean(),
  enableMarkToMark: z.boolean(),
  enableCursiveAttachment: z.boolean(),
  enableStylisticAlternates: z.boolean(),
  enableAccessAllAlternates: z.boolean().optional().default(true),
  enableContextualAlternates: z.boolean().optional().default(true),
  enableDiscretionaryLigatures: z.boolean().optional().default(true),
  enableLocalization: z.boolean().optional().default(true),
  enableGlyphComposition: z.boolean().optional().default(true),
  customLigatures: z.array(CustomLigatureRuleSchema).optional().default([]),
  contextualRules: z.array(ContextualShapingRuleSchema).optional().default([]),
  localizationRules: z.array(LocalizationRuleSchema).optional().default([]),
  compositionRules: z.array(CompositionRuleSchema).optional().default([]),
  stylisticSetLabels: StylisticSetLabelsSchema.optional().default({}),
  characterVariantLabels: CharacterVariantLabelsSchema.optional().default({}),
  customFeaCode: z.string().max(64000).optional().default(''),
  enableCustomFea: z.boolean().optional().default(true),
});

export const ExportConfigSchema = z.object({
  removeOverlapsOnExport: z.boolean(),
  enableScreenHinting: z.boolean().optional(),
});

export const ValidationConfigSchema = z.object({
  profile: z.enum(['draft', 'webfont', 'strict']).default('webfont'),
  mutedKeys: z.array(z.string().min(1).max(160)).max(500).default([]),
});

export const KerningPairSchema = z.object({
  id: z.string().min(1),
  rightGlyph: z.string().trim().min(1),
  leftGlyph: z.string().trim().min(1),
  value: z.number().finite().int().min(-2000).max(2000),
});

export const KerningClassSchema = z.object({
  id: z.string().min(1),
  name: z
    .string()
    .trim()
    .min(1)
    .regex(/^@?[a-zA-Z0-9_.-]+$/, 'Invalid kerning class name'),
  members: z.array(z.string().trim().min(1)),
});

const BuildArtifactSchema = z.object({
  id: z.string(),
  format: z.enum(['otf', 'ttf', 'woff2']),
  filename: z.string(),
  sizeBytes: z.number().nonnegative(),
  sha256: z.string(),
  createdAt: z.string(),
  downloadUrl: z.string(),
});

const BuildJobSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  status: z.enum([
    'queued',
    'validating',
    'compiling',
    'shaping_test',
    'completed',
    'failed',
    'unavailable',
  ]),
  requestedFormats: z.array(z.enum(['otf', 'ttf'])),
  createdAt: z.string(),
  updatedAt: z.string(),
  progressPercent: z.number().min(0).max(100),
  message: z.string(),
  errors: z.array(z.string()),
  artifacts: z.array(BuildArtifactSchema),
  isMock: z.boolean().optional(),
  logs: z.array(z.string()).optional(),
  validationSummary: z
    .object({
      errorCount: z.number().int().nonnegative(),
      warningCount: z.number().int().nonnegative(),
    })
    .optional(),
});

export const SafeResourceIdSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_-]{1,80}$/, 'Invalid identifier format');

export const SvgInspectRequestSchema = z.object({
  svgContent: z.string().min(1, 'SVG content is required').max(2_000_000, 'SVG exceeds 2MB limit'),
  unitsPerEm: UnitsPerEmSchema,
});

export const FontBuildRequestSchema = z.object({
  formats: z.array(z.enum(['otf', 'ttf'])).min(1, 'Select at least one output format'),
});

export const ShapeTestRequestSchema = z.object({
  artifactId: SafeResourceIdSchema,
  text: z.string().min(1, 'Test string is required').max(500, 'Test string exceeds 500 chars'),
  script: z.literal('arab'),
  direction: z.literal('rtl'),
  features: z.array(z.string().regex(/^[a-z0-9]{4}$/)).max(20).optional(),
});

export const AxisMapSegmentSchema = z.object({
  userValue: z.number().finite(),
  designValue: z.number().finite(),
});

export const VariationAxisSchema = z.object({
  tag: z
    .string()
    .regex(VARIATION_AXIS_TAG_REGEX, 'Axis tag must be exactly 4 printable ASCII characters'),
  nameEn: z.string().trim().min(1).max(64),
  nameAr: z.string().trim().min(1).max(64),
  minValue: z.number().finite(),
  defaultValue: z.number().finite(),
  maxValue: z.number().finite(),
  axisMap: z.array(AxisMapSegmentSchema).max(64).optional(),
  hidden: z.boolean().optional(),
});

export const FontMasterLayerSchema = z.object({
  glyphId: z.string().min(1),
  normalizedPathData: z.array(z.string()).optional(),
  liveSpines: z.array(LiveSpineStrokeSchema).optional(),
  advanceWidth: z.number().finite().min(0).max(10000),
  leftSideBearing: z.number().finite().min(-5000).max(5000),
  anchors: z.array(AnchorSchema),
  updatedAt: z.string().optional(),
});

const SafeKeySchema = z
  .string()
  .min(1)
  .refine(
    (k) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype',
    'Forbidden object key',
  );

export const FontMasterSchema = z.object({
  id: z.string().min(1).max(80),
  nameEn: z.string().trim().min(1).max(64),
  nameAr: z.string().trim().min(1).max(64),
  location: z.record(SafeKeySchema, z.number().finite()),
  isDefault: z.boolean(),
  sourceMode: z.enum(['auto_spine', 'manual_override']),
  spineWeightMultiplier: z.number().finite().min(0.1).max(5).optional(),
  spineContrastOverride: z.number().finite().min(0.05).max(1).optional(),
  metrics: FontMetricsSchema,
  glyphLayers: z.record(SafeKeySchema, FontMasterLayerSchema).default({}),
  kerningDeltas: z.record(SafeKeySchema, z.number().finite().min(-4000).max(4000)).optional(),
});

export const NamedVariationInstanceSchema = z.object({
  id: z.string().min(1).max(80),
  nameEn: z.string().trim().min(1).max(64),
  nameAr: z.string().trim().min(1).max(64),
  postScriptSuffix: z
    .string()
    .trim()
    .min(1)
    .max(48)
    .regex(/^[A-Za-z0-9_-]+$/, 'PostScript suffix must be ASCII alphanumeric'),
  coordinates: z.record(SafeKeySchema, z.number().finite()),
  weightClass: z.number().int().min(1).max(1000),
  isDefault: z.boolean().optional(),
});

export const VariableFontConfigSchema = z
  .object({
    enabled: z.boolean(),
    axes: z.array(VariationAxisSchema).max(8),
    masters: z.array(FontMasterSchema).max(32),
    instances: z.array(NamedVariationInstanceSchema).max(64),
    activeMasterId: z.string().min(1).nullable(),
    previewCoordinates: z.record(SafeKeySchema, z.number().finite()),
  })
  .superRefine((config, ctx) => {
    const check = validateVariableFontConfig(config);
    if (!check.ok) {
      for (const message of check.errors) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message,
        });
      }
    }
  });

export const FontProjectSchema = z.object({
  id: z.string().min(1),
  schemaVersion: z.number().int().min(1).max(PROJECT_SCHEMA_VERSION),
  createdAt: z.string(),
  updatedAt: z.string(),
  archived: z.boolean(),
  metadata: FontMetadataSchema,
  metrics: FontMetricsSchema,
  coverage: CoverageConfigSchema,
  glyphs: z.array(GlyphDefinitionSchema),
  userGuides: z.array(GuideSchema),
  snapPreferences: SnapPreferencesSchema,
  shapingConfig: ShapingConfigSchema,
  exportConfig: ExportConfigSchema.optional().default({
    removeOverlapsOnExport: true,
    enableScreenHinting: true,
  }),
  validationConfig: ValidationConfigSchema.optional().default({
    profile: 'webfont',
    mutedKeys: [],
  }),
  kerningPairs: z.array(KerningPairSchema).default([]),
  kerningClasses: z.array(KerningClassSchema).optional().default([]),
  pinnedPartIds: z.array(z.string().min(1)).max(50).optional().default([]),
  variableFont: VariableFontConfigSchema.optional(),
  buildJobs: z.array(BuildJobSchema),
});

export const ProjectArchiveSchema = z.object({
  format: z.literal('arabic-font-studio-archive'),
  schemaVersion: z.number().int().min(1).max(PROJECT_SCHEMA_VERSION),
  exportedAt: z.string(),
  project: FontProjectSchema,
});

export const ProjectSnapshotSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  createdAt: z.string(),
  label: z.string().min(1).max(120),
  reason: z.enum(['manual', 'auto_before_batch', 'auto_before_restore']),
  glyphCount: z.number().int().nonnegative(),
  outlinedCount: z.number().int().nonnegative(),
  kerningPairCount: z.number().int().nonnegative(),
  project: FontProjectSchema,
});
