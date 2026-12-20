import type { Anchor, AnchorClass, BoundingBox, GlyphCategory } from '../types';

export const BRIDGE_SCHEMA_ID = 'maharif-bridge/v1' as const;

export type BridgeScope =
  | 'roots_18'
  | 'full_inventory'
  | 'drawn_only'
  | 'category'
  | 'custom';

export type BridgeFormat = 'illustrator_jsx_kit' | 'universal_svg_sheet';

export type BridgeLayoutDensity = 'compact' | 'balanced' | 'spacious';

export interface BridgeArtboardSpec {
  /** Total artboard height in points (1pt = 1 font unit). */
  height: number;
  /** Distance from top edge of artboard (y=0 in SVG) down to font baseline (y=0 in font space). */
  baselineFromTop: number;
  /** Minimum artboard width in points for empty or zero-advance slots (e.g. marks). */
  minWidth: number;
  ascender: number;
  descender: number;
  arabicBodyHeight: number;
  capHeight: number;
  xHeight: number;
  topMarkZoneBottom: number;
  topMarkZoneTop: number;
  bottomMarkZoneTop: number;
  bottomMarkZoneBottom: number;
  topPad: number;
  bottomPad: number;
}

export interface BridgeManifestAnchor {
  name: string;
  anchorClass: AnchorClass;
  x: number;
  y: number;
}

export interface BridgeManifestGlyphEntry {
  glyphId: string;
  productionName: string;
  arabicName: string;
  transliteration: string;
  referenceDisplay: string;
  unicode: string | null;
  form: string;
  category: GlyphCategory;
  artboardIndex: number;
  advanceWidth: number;
  leftSideBearing: number;
  rightSideBearing: number;
  svgFile: string;
  anchors: BridgeManifestAnchor[];
  hasSourceArtwork: boolean;
  /** Deterministic fingerprint of current outline + metrics for non-destructive Diff detection. */
  sourceHash: string;
}

export interface BridgeManifestV1 {
  schema: typeof BRIDGE_SCHEMA_ID;
  generatedAt: string;
  projectId: string;
  projectName: string;
  styleName: string;
  masterId: string | null;
  masterLabel: string;
  unitsPerEm: number;
  scope: BridgeScope;
  artboard: BridgeArtboardSpec;
  glyphs: BridgeManifestGlyphEntry[];
}

export interface BridgeKitOptions {
  scope: BridgeScope;
  category?: GlyphCategory;
  customGlyphIds?: string[];
  /** Target Variable Font master id, or null for the default project master. */
  masterId: string | null;
  /** Embed existing MAHARIF outlines into Illustrator _GLYPHS layer for Round-Trip editing. */
  includeExistingOutlines: boolean;
  /** Create _ANCHORS layer populated with current GPOS anchors. */
  includeAnchorLayer: boolean;
  /** Show ghost reference Arabic glyph & guides in locked _MAHARIF_GUIDES layer. */
  includeGuideLabels: boolean;
  /** Render graduated X/Y rulers, LSB/RSB bearing borders, mark zones, joining indicators & metadata cards. Defaults to true. */
  includeRulersAndBearings?: boolean;
  /** Create a dedicated locked _MAHARIF_SNAP layer with native magnetic Illustrator guides. Defaults to true. */
  includeSnapGuides?: boolean;
  /** Overlay a subtle 100u drafting grid inside each glyph artboard. Defaults to false. */
  includeDraftingGrid?: boolean;
  /** Variable-width RTL packing density controlling inter-card spacing. Defaults to 'balanced'. */
  layoutDensity?: BridgeLayoutDensity;
  /** Legacy grid column count retained for backwards compatibility. */
  gridColumns: number;
  /** Spacing gap between artboards in points. */
  artboardGapPt: number;
}

export type BridgeSyncItemStatus = 'new' | 'modified' | 'unchanged' | 'warning';

export interface BridgeParsedGlyphImport {
  glyphId: string;
  productionName: string;
  normalizedPathData: string[];
  fillRule: 'nonzero' | 'evenodd';
  boundsInFontUnits: BoundingBox | null;
  advanceWidth: number | null;
  anchors: Anchor[];
  warnings: string[];
  sourceFilename: string;
  importedHash: string;
}

export interface BridgeSiblingGroupInfo {
  rootKey: string;
  labelEn: string;
  labelAr: string;
  sampleChar: string;
  sourceProductionName: string;
  targetNames: string[];
  targetIds: string[];
  emptyTargetCount: number;
  existingTargetCount: number;
}

export interface BridgeSyncPreviewItem {
  glyphId: string;
  productionName: string;
  arabicName: string;
  transliteration: string;
  referenceDisplay: string;
  status: BridgeSyncItemStatus;
  selected: boolean;
  previousPaths: string[];
  previousAdvanceWidth: number;
  nextPaths: string[];
  nextAdvanceWidth: number;
  importedAnchors: Anchor[];
  warnings: string[];
  sourceFilename: string;
  /** Linked dotted/hamza Arabic siblings derived from this root slot, if any. */
  siblingInfo?: BridgeSiblingGroupInfo;
}

export interface BridgeSyncAnalysis {
  ok: boolean;
  sourceKind: 'zip_kit' | 'folder_bundle' | 'svg_sheet' | 'raw_svgs';
  sourceLabel: string;
  manifest: BridgeManifestV1 | null;
  targetMasterId: string | null;
  items: BridgeSyncPreviewItem[];
  unmatchedFiles: string[];
  warnings: string[];
  errors: string[];
  counts: {
    total: number;
    newCount: number;
    modifiedCount: number;
    unchangedCount: number;
    warningCount: number;
  };
}

export interface BridgeSyncApplyOptions {
  /** Which glyph IDs from the preview list to apply. */
  selectedGlyphIds: string[];
  /** Override target master ID (defaults to analysis.targetMasterId). */
  targetMasterId: string | null;
  /** Update advanceWidth from Illustrator artboard width when available. */
  updateAdvanceWidth: boolean;
  /** Import _ANCHORS layer points into glyph.anchors. */
  importAnchors: boolean;
  /** Run Pre-Flight winding / bearing / mark-zero auto-fix on synced glyphs. */
  runAutoFix: boolean;
  /** Auto-generate dotted Arabic siblings if core 18-root slots were imported. */
  generateArabicSiblings: boolean;
  /** Optional explicit per-root keys to regenerate siblings for (overrides global flag for those roots). */
  regenerateRootKeys?: string[];
}

export interface BridgeSyncApplySummary {
  appliedCount: number;
  newCount: number;
  updatedCount: number;
  anchorsImportedCount: number;
  siblingsGeneratedCount: number;
  autoFixedCount: number;
  targetMasterLabel: string;
}
