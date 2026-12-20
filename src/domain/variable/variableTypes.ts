import type { Anchor, FontMetrics, LiveSpineStroke } from '../types';

/**
 * Standard OpenType 4-character variation axis tag.
 * Lowercase tags (`wght`, `wdth`, `opsz`, `slnt`) are registered OpenType axes;
 * uppercase tags (`CNTR`, `KASH`) are custom Arabic foundry axes.
 */
export type StandardVariationAxisTag = 'wght' | 'wdth' | 'CNTR' | 'KASH';
export type VariationAxisTag = StandardVariationAxisTag | (string & {});

export interface AxisMapSegment {
  /** Coordinate in user space (e.g. wght 300..900). */
  userValue: number;
  /** Mapped coordinate in design space (stored in OpenType `avar` table). */
  designValue: number;
}

export interface VariationAxis {
  tag: VariationAxisTag;
  nameEn: string;
  nameAr: string;
  minValue: number;
  defaultValue: number;
  maxValue: number;
  axisMap?: AxisMapSegment[];
  hidden?: boolean;
}

export type FontMasterSourceMode = 'auto_spine' | 'manual_override';

/**
 * Per-glyph master layer override stored sparsely on non-default masters
 * (the default master reads directly from `project.glyphs`).
 */
export interface FontMasterLayer {
  glyphId: string;
  source?: FontMasterSourceMode;
  normalizedPathData?: string[];
  liveSpines?: LiveSpineStroke[];
  advanceWidth: number;
  leftSideBearing: number;
  anchors: Anchor[];
  updatedAt?: string;
}

export interface FontMaster {
  id: string;
  nameEn: string;
  nameAr: string;
  /** DesignSpace coordinates keyed by axis tag (e.g. `{ wght: 700 }`). */
  location: Record<string, number>;
  isDefault: boolean;
  sourceMode: FontMasterSourceMode;
  /** Multiplier applied to live-spine stroke widths when generating auto-spine masters. */
  spineWeightMultiplier?: number;
  /** Optional calligraphic nib contrast override (0.05..1.0) for CNTR axis masters. */
  spineContrastOverride?: number;
  /** Optional horizontal width scale factor (e.g. 0.78 condensed, 1.24 expanded) for wdth axis masters. */
  spineWidthScale?: number;
  /** Optional normalized kashida elongation amount (0..1) for KASH axis masters. */
  spineKashidaAmount?: number;
  /** Vertical & horizontal font metrics at this master (drives MVAR). */
  metrics: FontMetrics;
  /** Sparse glyph overrides keyed by `glyph.id`. */
  glyphLayers: Record<string, FontMasterLayer>;
  /** Kerning value deltas at this master keyed by `${rightGlyph}|${leftGlyph}`. */
  kerningDeltas?: Record<string, number>;
}

export interface NamedVariationInstance {
  id: string;
  nameEn: string;
  nameAr: string;
  postScriptSuffix: string;
  coordinates: Record<string, number>;
  weightClass: number;
  isDefault?: boolean;
}

export interface VariableFontConfig {
  enabled: boolean;
  axes: VariationAxis[];
  masters: FontMaster[];
  instances: NamedVariationInstance[];
  activeMasterId: string | null;
  previewCoordinates: Record<string, number>;
}
