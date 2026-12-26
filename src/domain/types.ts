import type { VariableFontConfig } from './variable/variableTypes';

export type {
  AxisMapSegment,
  FontMaster,
  FontMasterLayer,
  FontMasterSourceMode,
  NamedVariationInstance,
  StandardVariationAxisTag,
  VariableFontConfig,
  VariationAxis,
  VariationAxisTag,
} from './variable/variableTypes';

export const PROJECT_SCHEMA_VERSION = 3;

export type UnitsPerEm = 1000 | 2048;

export type NavigationSection =
  | 'projects'
  | 'inventory'
  | 'workspace'
  | 'bridge'
  | 'metrics'
  | 'kerning'
  | 'shaping'
  | 'preview'
  | 'validation'
  | 'build'
  | 'settings';

export type CoveragePreset =
  | 'standard_arabic'
  | 'arabic_extended'
  | 'full_arabic_editorial'
  | 'custom';

export interface CoverageConfig {
  preset: CoveragePreset;
  arabicLetters: true;
  hamzaForms: boolean;
  diacritics: boolean;
  numerals: boolean;
  punctuation: boolean;
  ligatures: boolean;
  alternates: boolean;
  ornaments?: boolean;
  symbols?: boolean;
}

export type GlyphCategory =
  | 'arabic_letters'
  | 'hamza_forms'
  | 'diacritics'
  | 'numerals'
  | 'punctuation'
  | 'ligatures'
  | 'alternates'
  | 'ornaments'
  | 'symbols';

export type JoiningType =
  | 'dual'
  | 'right'
  | 'non_joining'
  | 'transparent'
  | 'join_causing'
  | 'ligature';

export type GlyphForm =
  | 'isolated'
  | 'initial'
  | 'medial'
  | 'final'
  | 'mark'
  | 'ligature'
  | 'symbol';

export type StylisticSetTag =
  | 'ss01'
  | 'ss02'
  | 'ss03'
  | 'ss04'
  | 'ss05'
  | 'ss06'
  | 'ss07'
  | 'ss08'
  | 'ss09'
  | 'ss10'
  | 'ss11'
  | 'ss12'
  | 'ss13'
  | 'ss14'
  | 'ss15'
  | 'ss16'
  | 'ss17'
  | 'ss18'
  | 'ss19'
  | 'ss20';

type Digit1To9 = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
type Digit0To9 = '0' | Digit1To9;

export type CharacterVariantTag = `cv0${Digit1To9}` | `cv${Digit1To9}${Digit0To9}`;

export type DecorativeAlternateTag = 'swsh' | 'jalt' | 'titl' | 'ornm' | 'rand';

export type ArabicLanguageSystemTag = 'dflt' | 'ARA ' | 'FAR ' | 'URD ' | 'SND ' | 'KSH ';

export type OpenTypeFeatureTag =
  | 'locl'
  | 'ccmp'
  | 'aalt'
  | 'isol'
  | 'init'
  | 'medi'
  | 'fina'
  | 'calt'
  | 'cswh'
  | 'rlig'
  | 'liga'
  | 'dlig'
  | 'clig'
  | 'mark'
  | 'mkmk'
  | 'salt'
  | DecorativeAlternateTag
  | StylisticSetTag
  | CharacterVariantTag;

export type GlyphStatus =
  | 'empty'
  | 'imported'
  | 'needs_review'
  | 'invalid'
  | 'ready';

export type FontWidthClass = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export type FontEmbeddingPermission =
  | 'installable'
  | 'editable'
  | 'preview_print'
  | 'restricted';

export interface FontMetadata {
  familyName: string;
  styleName: string;
  designer: string;
  foundry: string;
  version: string;
  copyright: string;
  license: string;
  description: string;
  /** 4-character ASCII Vendor ID written into OS/2.achVendID (e.g. "MHRF"). */
  vendorId?: string;
  /** OpenType NameID 7 (Trademark notice). */
  trademark?: string;
  /** OpenType NameID 11 (Foundry / Vendor URL). */
  manufacturerUrl?: string;
  /** OpenType NameID 12 (Designer URL). */
  designerUrl?: string;
  /** OpenType NameID 14 (License Info URL). */
  licenseUrl?: string;
  /** OpenType NameID 16 (Typographic / Preferred Family for multi-weight families). */
  preferredFamily?: string;
  /** OpenType NameID 17 (Typographic / Preferred Subfamily). */
  preferredSubfamily?: string;
  /** OpenType NameID 19 (Sample Text shown in OS font managers). */
  sampleText?: string;
  /** Explicit OS/2.usWeightClass override (100–900) or null to infer from styleName. */
  weightClassOverride?: number | null;
  /** OpenType OS/2.usWidthClass (1 = Ultra-condensed .. 5 = Medium/Normal .. 9 = Ultra-expanded). */
  widthClass?: FontWidthClass;
  /** OpenType OS/2.fsType embedding licensing permission. */
  embeddingPermission?: FontEmbeddingPermission;
  /** OpenType post.italicAngle in counter-clockwise degrees (e.g. -12 for oblique/italic). */
  italicAngle?: number;
  /** OpenType post.underlinePosition in font units (typically negative, e.g. -100). */
  underlinePosition?: number;
  /** OpenType post.underlineThickness in font units (typically positive, e.g. 50). */
  underlineThickness?: number;
}

export interface FontMetrics {
  unitsPerEm: UnitsPerEm;
  baseline: number;
  ascender: number;
  descender: number;
  arabicBodyHeight: number;
  topMarkZoneBottom: number;
  topMarkZoneTop: number;
  bottomMarkZoneTop: number;
  bottomMarkZoneBottom: number;
  capHeight: number;
  xHeight: number;
  defaultAdvanceWidth: number;
  defaultSideBearing: number;
}

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export type SpineWidthMode = 'perpendicular' | 'calligraphic';
export type SpineCapStyle = 'flat' | 'round' | 'chisel' | 'taper' | 'tarwis' | 'teardrop';
export type SpineCapAngleMode = 'relative' | 'absolute';

export interface SpineTerminalConfig {
  /** Cut or beak angle in degrees. Absolute = world Y-up [0..180); relative = offset from perpendicular (-75..75). */
  angleDeg?: number;
  /** Whether angleDeg is interpreted in world coordinates (0=horiz, 90=vert, 38=Naskh) or relative to spine tangent. */
  angleMode?: SpineCapAngleMode;
  /** Length multiplier relative to local half-width (e.g. 0.35..3.5). */
  length?: number;
  /** Tip width ratio [0..0.85] for taper/tarwis (0 = needle sharp, 0.15 = refined reed tip). */
  tipWidth?: number;
  /** Shoulder curvature [-1..1]: negative = concave calligraphic flick, positive = full convex belly. */
  curve?: number;
  /** Lateral asymmetry [-1..1]: -1 biases tip toward left rail, +1 toward right rail. */
  bias?: number;
  /** Corner softness / ink rounding ratio [0..0.6] for flat/chisel/tarwis edges. */
  cornerSoftness?: number;
}

export interface LiveSpineNode {
  id: string;
  x: number;
  y: number;
  handleIn: { x: number; y: number } | null;
  handleOut: { x: number; y: number } | null;
  nodeType: 'corner' | 'smooth' | 'symmetric';
}

export interface SpineWidthStop {
  id: string;
  /** Arc-length normalized position along the spine in [0, 1]. */
  position: number;
  /** Half-width to the left of the spine travel direction in font units. */
  widthLeft: number;
  /** Half-width to the right of the spine travel direction in font units. */
  widthRight: number;
  /** Optional calligraphic nib angle override in degrees [0..180) at this stop. */
  angleDeg?: number;
  /** Optional calligraphic nib contrast override [0.05..1.0] at this stop. */
  contrast?: number;
}

export interface LiveSpineStroke {
  id: string;
  name: string;
  closed: boolean;
  mode: SpineWidthMode;
  nodes: LiveSpineNode[];
  /** Default total stroke width in font units when no custom stops exist. */
  baseWidth: number;
  /** Default calligraphic nib angle in degrees [0..180). */
  baseAngleDeg: number;
  /** Default calligraphic contrast ratio [0.05..1.0]. */
  baseContrast: number;
  startCap: SpineCapStyle;
  endCap: SpineCapStyle;
  /** Optional parametric terminal settings for the start cap. */
  startCapConfig?: SpineTerminalConfig;
  /** Optional parametric terminal settings for the end cap. */
  endCapConfig?: SpineTerminalConfig;
  /** Variable width/angle control stops along the spine sorted by position. */
  widthStops: SpineWidthStop[];
  /** Cubic Bezier fitting tolerance in font units (default 1.5u). */
  fitTolerance: number;
  visible: boolean;
  locked: boolean;
  exportable: boolean;
}

export interface ContourLayerMeta {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  /** When false, treated as a non-exportable construction/helper shape (never compiled into font binaries). */
  exportable: boolean;
  /** Optional flat grouping identifier for organizing contours in Layers without forcing nested folders. */
  groupId?: string;
  /** Optional display name for the contour group. */
  groupName?: string;
  /** Present when this contour is dynamically generated from a non-destructive LiveSpineStroke. */
  sourceSpineId?: string;
}

export interface TracingImageConfig {
  dataUrl: string;
  filename: string;
  naturalWidth: number;
  naturalHeight: number;
  /** Bottom-left X coordinate in Y-up font units. */
  x: number;
  /** Bottom-left Y coordinate in Y-up font units. */
  y: number;
  /** Uniform scale multiplier relative to baseWidthUnits (1.0 = initial fit). */
  scale: number;
  /** Base width in font units when scale === 1. */
  baseWidthUnits: number;
  /** Opacity in [0.05, 1]. */
  opacity: number;
  visible: boolean;
  locked: boolean;
  /** Invert image luminance to trace dark ink on paper cleanly in dark UI. */
  invert: boolean;
  /** Contrast multiplier in [0.5, 2.5]. */
  contrast: number;
}

export interface GlyphBackgroundLayer {
  pathData: string[];
  visible: boolean;
  opacity: number;
  tracingImage?: TracingImageConfig;
}

export interface GlyphAsset {
  id: string;
  originalFilename: string;
  importedAt: string;
  rawSvg: string;
  normalizedPathData: string[];
  fillRule: 'nonzero' | 'evenodd';
  viewBox: { x: number; y: number; width: number; height: number };
  boundsInFontUnits: BoundingBox;
  warnings: string[];
  cornerNodeKeys?: string[];
  contourMetadata?: ContourLayerMeta[];
  /** Optional non-destructive variable-width parametric spines synchronized into normalizedPathData. */
  liveSpines?: LiveSpineStroke[];
}

export interface MetricSideLink {
  sourceGlyphId: string;
  offset: number;
}

export interface GlyphMetrics {
  advanceWidth: number;
  leftSideBearing: number;
  rightSideBearing: number;
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  lockAspectRatio: boolean;
  lsbLink?: MetricSideLink | null;
  rsbLink?: MetricSideLink | null;
}

export interface GlyphComponentRef {
  id: string;
  sourceGlyphId: string;
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
  order: number;
  locked?: boolean;
  visible?: boolean;
  /** When true, skips `comp_smartdot_*` child components inside the referenced source glyph during resolution. */
  excludeSmartDots?: boolean;
}

export type AnchorClass =
  | 'top'
  | 'bottom'
  | 'mark_top'
  | 'mark_bottom'
  | 'entry'
  | 'exit'
  | 'custom';

export interface Anchor {
  id: string;
  name: string;
  anchorClass: AnchorClass;
  x: number;
  y: number;
  visible?: boolean;
  locked?: boolean;
  /** Optional 1-based logical component index for MarkToLigature (e.g. 1 = Lam/right, 2 = Alef/left in Arabic RTL). */
  ligatureComponent?: number;
}

export interface Guide {
  id: string;
  orientation: 'horizontal' | 'vertical' | 'angled';
  /** Y coordinate for horizontal guides; X coordinate for vertical and angled guides. */
  position: number;
  /** Optional Y anchor coordinate for angled guides (defaults to 0 / baseline). */
  originY?: number;
  /** Angle in degrees counter-clockwise from +X axis in Y-up font coordinates (0 = horizontal, 90 = vertical, 78 = classic Arabic slant). */
  angleDeg?: number;
  label: string;
  locked: boolean;
  visible: boolean;
  scope: 'project' | 'glyph';
}

export interface PinnedRuler {
  id: string;
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  label?: string;
  visible: boolean;
}

export type SnapTarget =
  | 'grid'
  | 'guides'
  | 'metrics'
  | 'advance_width'
  | 'side_bearings'
  | 'glyph_bounds'
  | 'anchors'
  | 'nodes'
  | 'smart_alignment';

export interface SnapPreferences {
  enabled: boolean;
  tolerancePx: number;
  targets: Record<SnapTarget, boolean>;
  priorityOrder: SnapTarget[];
  gridSpacing: number;
  gridSubdivisions: number;
  showGrid: boolean;
}

export interface CustomLigatureRule {
  id: string;
  featureTag: 'rlig' | 'liga' | 'dlig' | 'clig';
  /** Ordered logical sequence of 2 to 4 component glyph production names (matched longest-first). */
  components: string[];
  /** Target ligature glyph productionName in the project. */
  replacementGlyphName: string;
  enabled: boolean;
  label?: string;
}

export interface ContextualShapingRule {
  id: string;
  featureTag: 'calt' | 'cswh' | StylisticSetTag | CharacterVariantTag;
  /** Preceding glyphs in logical stream order (empty = any). */
  backtrack: string[];
  /** Target glyph productionName to substitute. */
  targetGlyphName: string;
  /** Following glyphs in logical stream order (empty = any). */
  lookahead: string[];
  /** Replacement glyph productionName. */
  replacementGlyphName: string;
  enabled: boolean;
  label?: string;
}

export interface LocalizationRule {
  id: string;
  /** OpenType LangSys tag under `arab` (`dflt` = Default Arabic, `ARA ` = Arabic, `FAR ` = Persian, `URD ` = Urdu, etc.). */
  languageTag: ArabicLanguageSystemTag;
  targetGlyphName: string;
  replacementGlyphName: string;
  enabled: boolean;
  label?: string;
}

export interface CompositionRule {
  id: string;
  /** `compose` emits LookupType 4 (or 1 for 1->1); `decompose` emits LookupType 2 (MultipleSubstFormat1). */
  mode: 'compose' | 'decompose';
  /** Logical input glyph productionNames (2-4 for compose, 1 for decompose). */
  inputGlyphNames: string[];
  /** Logical output glyph productionNames (1 for compose, 2-4 for decompose). */
  outputGlyphNames: string[];
  enabled: boolean;
  label?: string;
}

export interface ShapingConfig {
  preset: 'standard_arabic' | 'editorial_arabic' | 'minimal_joining';
  enablePositionalForms: boolean;
  enableMandatoryLamAlef: boolean;
  enableMarkToBase: boolean;
  enableMarkToMark: boolean;
  enableCursiveAttachment: boolean;
  enableStylisticAlternates: boolean;
  /** Automatically emit OpenType `aalt` (Access All Alternates, GSUB LookupType 3) aggregating all alternates per base glyph (default: true). */
  enableAccessAllAlternates?: boolean;
  enableContextualAlternates?: boolean;
  enableDiscretionaryLigatures?: boolean;
  enableLocalization?: boolean;
  enableGlyphComposition?: boolean;
  customLigatures?: CustomLigatureRule[];
  contextualRules?: ContextualShapingRule[];
  localizationRules?: LocalizationRule[];
  compositionRules?: CompositionRule[];
  stylisticSetLabels?: Partial<Record<StylisticSetTag, string>>;
  characterVariantLabels?: Partial<Record<CharacterVariantTag, string>>;
  /** Optional custom Adobe OpenType FEA source compiled into GSUB. */
  customFeaCode?: string;
  /** Enables or disables compiling customFeaCode without erasing it. */
  enableCustomFea?: boolean;
}

export interface ProjectExportConfig {
  removeOverlapsOnExport: boolean;
  /** Emit OpenType `gasp` v1 ClearType symmetric smoothing & screen hinting metadata (default: true). */
  enableScreenHinting?: boolean;
}

export interface KerningPair {
  id: string;
  /** Logical first glyph productionName (or @className) visually positioned on the RIGHT in RTL. */
  rightGlyph: string;
  /** Logical second glyph productionName (or @className) visually positioned on the LEFT in RTL. */
  leftGlyph: string;
  /** Kerning adjustment in font units (negative tightens space, positive opens space). */
  value: number;
}

export interface KerningClass {
  id: string;
  name: string;
  members: string[];
}

export type ValidationSeverity = 'error' | 'warning' | 'info';

export type ValidationProfileId = 'draft' | 'webfont' | 'strict';

export type ValidationCategory =
  | 'metadata'
  | 'metrics'
  | 'inventory'
  | 'outline'
  | 'shaping'
  | 'anchors'
  | 'binary';

export type ValidationFixActionId =
  | 'fix_winding'
  | 'fix_evenodd'
  | 'close_open_contours'
  | 'round_coordinates'
  | 'add_missing_extrema'
  | 'remove_micro_contours'
  | 'zero_mark_advance'
  | 'clamp_negative_advance'
  | 'auto_place_anchors'
  | 'align_tatweel_baseline'
  | 'align_arabic_joining_height'
  | 'clear_missing_metric_links'
  | 'remove_orphan_kerning'
  | 'enable_ligatures_coverage'
  | 'remove_broken_ot_rules';

export interface ProjectValidationConfig {
  profile: ValidationProfileId;
  mutedKeys: string[];
}

export interface ValidationIssue {
  id: string;
  severity: ValidationSeverity;
  code: string;
  category: ValidationCategory;
  message: string;
  remediation: string;
  glyphId?: string;
  productionName?: string;
  ruleId?: string;
  fixAction?: ValidationFixActionId;
  fixLabel?: string;
  muteKey?: string;
}

export interface GlyphDefinition {
  id: string;
  productionName: string;
  category: GlyphCategory;
  /** Nominal base Unicode character string for display (e.g. "ب" or "لا"). */
  baseChar: string;
  /** Reference visual preview string with ZWJ cues for positional forms (reference only, never proof of shaping). */
  referenceDisplay: string;
  /** Nominal cmap Unicode code point (e.g. "U+0628"). Null for contextual/ligature glyphs generated via OpenType GSUB. */
  unicode: string | null;
  /** Base nominal character Unicode code point for contextual forms (e.g. "U+0628" for beh.medi). */
  baseUnicode: string | null;
  /** Sequence of base code points for ligatures (e.g. ["U+0644", "U+0627"]). */
  ligatureComponents?: string[];
  arabicName: string;
  transliteration: string;
  joiningType: JoiningType;
  form: GlyphForm;
  openTypeFeature: OpenTypeFeatureTag | null;
  required: boolean;
  status: GlyphStatus;
  asset: GlyphAsset | null;
  backgroundLayer?: GlyphBackgroundLayer;
  components?: GlyphComponentRef[];
  metrics: GlyphMetrics;
  anchors: Anchor[];
  guides: Guide[];
  pinnedRulers?: PinnedRuler[];
  validationIssues: ValidationIssue[];
  notes: string;
  updatedAt: string;
}

export type BuildJobStatus =
  | 'queued'
  | 'validating'
  | 'compiling'
  | 'shaping_test'
  | 'completed'
  | 'failed'
  | 'unavailable';

export interface BuildArtifact {
  id: string;
  format: 'otf' | 'ttf' | 'woff2';
  filename: string;
  sizeBytes: number;
  sha256: string;
  createdAt: string;
  downloadUrl: string;
}

export interface BuildJob {
  id: string;
  projectId: string;
  status: BuildJobStatus;
  requestedFormats: Array<'otf' | 'ttf'>;
  createdAt: string;
  updatedAt: string;
  progressPercent: number;
  message: string;
  errors: string[];
  artifacts: BuildArtifact[];
  isMock?: boolean;
  logs?: string[];
  validationSummary?: {
    errorCount: number;
    warningCount: number;
  };
}

export interface FontProject {
  id: string;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
  archived: boolean;
  metadata: FontMetadata;
  metrics: FontMetrics;
  coverage: CoverageConfig;
  glyphs: GlyphDefinition[];
  userGuides: Guide[];
  snapPreferences: SnapPreferences;
  shapingConfig: ShapingConfig;
  exportConfig?: ProjectExportConfig;
  validationConfig?: ProjectValidationConfig;
  kerningPairs: KerningPair[];
  kerningClasses?: KerningClass[];
  pinnedPartIds?: string[];
  variableFont?: VariableFontConfig;
  buildJobs: BuildJob[];
}

export interface ProjectArchive {
  format: 'arabic-font-studio-archive';
  schemaVersion: number;
  exportedAt: string;
  project: FontProject;
}

export type ProjectTemplateId =
  | 'naskh_editorial'
  | 'kufi_geometric'
  | 'display_modern'
  | 'custom';

export type ProjectSnapshotReason =
  | 'manual'
  | 'auto_before_batch'
  | 'auto_before_restore';

export interface ProjectSnapshot {
  id: string;
  projectId: string;
  createdAt: string;
  label: string;
  reason: ProjectSnapshotReason;
  glyphCount: number;
  outlinedCount: number;
  kerningPairCount: number;
  project: FontProject;
}

export type SaveState =
  | { status: 'idle'; lastSavedAt: string | null }
  | { status: 'saving'; lastSavedAt: string | null }
  | { status: 'saved'; lastSavedAt: string }
  | { status: 'error'; message: string; lastSavedAt: string | null };
