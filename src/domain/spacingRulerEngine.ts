import {
  computeMarkAttachmentPreview,
  updateGlyphHorizontalMetric,
  type MarkAttachmentPreview,
} from './anchorEngine';
import {
  computeCompositeBounds,
  glyphHasResolvedArtwork,
  resolveCompositeFontUnitPathsNonZero,
} from './componentResolver';
import {
  getSnapStepForModifier,
  type MetricSnapModifier,
} from './metricsRulerEngine';
import type {
  Anchor,
  BoundingBox,
  FontMetrics,
  GlyphDefinition,
  GlyphForm,
  GlyphMetrics,
} from './types';

export type SpacingStringPresetId =
  | 'auto'
  | 'noon_frame'
  | 'alef_frame'
  | 'waw_frame'
  | 'noon_join'
  | 'beh_join'
  | 'custom';

export type SpacingDragHandle = 'lsb' | 'rsb';

export type PreviewMarkPresetId = 'fatha' | 'kasra' | 'damma' | 'shadda';

export interface SpacingStringPresetOption {
  id: Exclude<SpacingStringPresetId, 'auto' | 'custom'>;
  labelEn: string;
  labelAr: string;
  sampleAr: string;
  suitedFor: 'isolated' | 'connected';
}

export const SPACING_STRING_PRESETS: readonly SpacingStringPresetOption[] = [
  {
    id: 'noon_frame',
    labelEn: 'Noon Frame (ن ن ◌ ن ن)',
    labelAr: 'إطار نون (ن ن ◌ ن ن)',
    sampleAr: 'ن ن ◌ ن ن',
    suitedFor: 'isolated',
  },
  {
    id: 'alef_frame',
    labelEn: 'Alef Frame (ا ا ◌ ا ا)',
    labelAr: 'إطار ألف (ا ا ◌ ا ا)',
    sampleAr: 'ا ا ◌ ا ا',
    suitedFor: 'isolated',
  },
  {
    id: 'waw_frame',
    labelEn: 'Waw Frame',
    labelAr: 'إطار واو',
    sampleAr: 'و و ◌ و و',
    suitedFor: 'isolated',
  },
  {
    id: 'noon_join',
    labelEn: 'Noon Join',
    labelAr: 'وصل نون',
    sampleAr: 'نـ◌ـن',
    suitedFor: 'connected',
  },
  {
    id: 'beh_join',
    labelEn: 'Beh Join',
    labelAr: 'وصل باء',
    sampleAr: 'بـ◌ـب',
    suitedFor: 'connected',
  },
];

export interface SpacingContextToken {
  key: string;
  glyph: GlyphDefinition | null;
  fallbackChar: string;
  isActive: boolean;
  /** X origin in font units relative to the active glyph's Origin 0u. */
  originX: number;
  advanceWidth: number;
  paths: string[];
  hasRealArtwork: boolean;
}

export interface HorizontalSpacingBands {
  advanceWidth: number;
  lsb: number;
  rsb: number;
  inkMinX: number;
  inkMaxX: number;
  inkWidth: number;
  bounds: BoundingBox | null;
  hasRealInk: boolean;
  isLsbNegative: boolean;
  isRsbNegative: boolean;
  /** Horizontal shift in font units relative to persisted glyph.metrics.offsetX (used during live drag). */
  liveOutlineShiftX: number;
}

export interface ResolvedPreviewMark {
  id: PreviewMarkPresetId;
  char: string;
  labelEn: string;
  labelAr: string;
  glyph: GlyphDefinition | null;
  paths: string[];
  hasRealArtwork: boolean;
  bounds: BoundingBox | null;
  preferredAnchorClass: 'top' | 'bottom';
  attachment: MarkAttachmentPreview | null;
}

const PREVIEW_MARK_SPECS: readonly {
  id: PreviewMarkPresetId;
  char: string;
  labelEn: string;
  labelAr: string;
  productionNames: readonly string[];
  preferredAnchorClass: 'top' | 'bottom';
}[] = [
  {
    id: 'fatha',
    char: 'َ',
    labelEn: 'Fatha',
    labelAr: 'فتحة',
    productionNames: ['fatha'],
    preferredAnchorClass: 'top',
  },
  {
    id: 'kasra',
    char: 'ِ',
    labelEn: 'Kasra',
    labelAr: 'كسرة',
    productionNames: ['kasra'],
    preferredAnchorClass: 'bottom',
  },
  {
    id: 'damma',
    char: 'ُ',
    labelEn: 'Damma',
    labelAr: 'ضمة',
    productionNames: ['damma'],
    preferredAnchorClass: 'top',
  },
  {
    id: 'shadda',
    char: 'ّ',
    labelEn: 'Shadda',
    labelAr: 'شدة',
    productionNames: ['shadda'],
    preferredAnchorClass: 'top',
  },
];

const DUAL_JOIN_CHARS = new Set([
  'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ع', 'غ',
  'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'ه', 'ي', 'ئ', 'پ', 'چ', 'گ', 'ڤ', 'ڭ', 'ى', 'ـ',
]);

const RIGHT_JOIN_CHARS = new Set([
  'ا', 'أ', 'إ', 'آ', 'د', 'ذ', 'ر', 'ز', 'و', 'ؤ', 'ة', 'ى', 'ژ',
]);

/**
 * Picks the most natural default Arabic spacing preset for a glyph's positional form.
 */
export function getRecommendedSpacingPreset(
  glyph: Pick<GlyphDefinition, 'form' | 'category'>,
): Exclude<SpacingStringPresetId, 'auto' | 'custom'> {
  if (glyph.form === 'initial' || glyph.form === 'medial' || glyph.form === 'final') {
    return 'noon_join';
  }
  return 'alef_frame';
}

function buildLookupIndexes(allGlyphs: readonly GlyphDefinition[]) {
  const byProd = new Map<string, GlyphDefinition>();
  const byCharForm = new Map<string, GlyphDefinition>();
  const byChar = new Map<string, GlyphDefinition>();

  for (const g of allGlyphs) {
    byProd.set(g.productionName, g);
    if (g.baseChar && g.category !== 'alternates' && g.category !== 'ligatures') {
      const cfKey = `${g.baseChar}|${g.form}`;
      if (!byCharForm.has(cfKey)) byCharForm.set(cfKey, g);
      if (g.unicode !== null && !byChar.has(g.baseChar)) {
        byChar.set(g.baseChar, g);
      }
    }
  }
  return { byProd, byCharForm, byChar };
}

function findNeighborGlyph(
  indexes: ReturnType<typeof buildLookupIndexes>,
  productionName: string,
  baseChar: string,
  form: GlyphForm,
): GlyphDefinition | null {
  return (
    indexes.byProd.get(productionName) ??
    indexes.byCharForm.get(`${baseChar}|${form}`) ??
    indexes.byChar.get(baseChar) ??
    null
  );
}

function resolveShapedCharSequence(
  chars: string[],
  connectStartFromRight: boolean,
  connectEndToLeft: boolean,
  indexes: ReturnType<typeof buildLookupIndexes>,
): Array<{ glyph: GlyphDefinition | null; fallbackChar: string }> {
  const clean = chars.filter((ch) => ch !== '\u200d' && ch !== '\u200c');

  const canConnectLeft = (ch: string | undefined): boolean =>
    Boolean(ch && DUAL_JOIN_CHARS.has(ch));
  const canConnectRight = (ch: string | undefined): boolean =>
    Boolean(ch && (DUAL_JOIN_CHARS.has(ch) || RIGHT_JOIN_CHARS.has(ch)));

  return clean.map((ch, idx) => {
    if (ch === ' ') {
      const spaceGlyph = indexes.byProd.get('space') ?? null;
      return { glyph: spaceGlyph, fallbackChar: ' ' };
    }

    const prevCh = idx > 0 ? clean[idx - 1] : undefined;
    const nextCh = idx + 1 < clean.length ? clean[idx + 1] : undefined;

    const prevJoins = idx === 0 ? connectStartFromRight : canConnectLeft(prevCh);
    const nextJoins = idx === clean.length - 1 ? connectEndToLeft : canConnectRight(nextCh);

    let form: GlyphForm = 'isolated';
    if (DUAL_JOIN_CHARS.has(ch)) {
      if (prevJoins && nextJoins) form = 'medial';
      else if (!prevJoins && nextJoins) form = 'initial';
      else if (prevJoins && !nextJoins) form = 'final';
      else form = 'isolated';
    } else if (RIGHT_JOIN_CHARS.has(ch)) {
      form = prevJoins ? 'final' : 'isolated';
    }

    const glyph =
      indexes.byCharForm.get(`${ch}|${form}`) ??
      indexes.byChar.get(ch) ??
      null;

    // For ghost text fallback when the project glyph isn't drawn, preserve visible joining via tatweel
    let fallbackChar = ch;
    if (DUAL_JOIN_CHARS.has(ch)) {
      if (form === 'initial') fallbackChar = `${ch}ـ`;
      else if (form === 'medial') fallbackChar = `ـ${ch}ـ`;
      else if (form === 'final') fallbackChar = `ـ${ch}`;
    } else if (RIGHT_JOIN_CHARS.has(ch) && form === 'final') {
      fallbackChar = `ـ${ch}`;
    }

    return { glyph, fallbackChar };
  });
}

function getGlyphDisplayAdvance(
  glyph: GlyphDefinition | null,
  fallbackChar: string,
  fontMetrics: FontMetrics,
): number {
  if (fallbackChar === ' ') {
    return glyph ? Math.max(140, glyph.metrics.advanceWidth) : Math.round(fontMetrics.defaultAdvanceWidth * 0.42);
  }
  if (glyph) {
    return Math.max(160, glyph.metrics.advanceWidth || fontMetrics.defaultAdvanceWidth);
  }
  return Math.round(fontMetrics.defaultAdvanceWidth * 0.82);
}

/**
 * Computes exact horizontal spacing bands (`LSB`, `Ink Width`, `RSB`, `AW`) for the active glyph,
 * seamlessly supporting both drawn vector outlines (including live drag offsetX preview) and empty slots.
 */
export function computeHorizontalSpacingBands(
  glyph: GlyphDefinition,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  draftMetrics?: GlyphMetrics | null,
): HorizontalSpacingBands {
  const effectiveMetrics = draftMetrics ?? glyph.metrics;
  const rawBounds = computeCompositeBounds(glyph, glyphsById);
  const advanceWidth = Math.max(0, Math.round(effectiveMetrics.advanceWidth));

  if (rawBounds) {
    const liveOutlineShiftX = draftMetrics
      ? glyph.asset
        ? Number((draftMetrics.offsetX - glyph.metrics.offsetX).toFixed(2))
        : Number((draftMetrics.leftSideBearing - Math.round(rawBounds.minX)).toFixed(2))
      : 0;
    const inkMinX = Math.round(rawBounds.minX + liveOutlineShiftX);
    const inkMaxX = Math.round(rawBounds.maxX + liveOutlineShiftX);
    const inkWidth = Math.max(0, inkMaxX - inkMinX);
    const lsb = inkMinX;
    const rsb = Math.round(advanceWidth - inkMaxX);

    return {
      advanceWidth,
      lsb,
      rsb,
      inkMinX,
      inkMaxX,
      inkWidth,
      bounds: {
        minX: rawBounds.minX + liveOutlineShiftX,
        maxX: rawBounds.maxX + liveOutlineShiftX,
        minY: rawBounds.minY,
        maxY: rawBounds.maxY,
        width: rawBounds.width,
        height: rawBounds.height,
      },
      hasRealInk: true,
      isLsbNegative: lsb < 0,
      isRsbNegative: rsb < 0,
      liveOutlineShiftX,
    };
  }

  // Empty glyph slot: synthesize a stable placeholder ink box from persisted sidebearings
  const lsb = Math.round(effectiveMetrics.leftSideBearing);
  const rsb = Math.round(effectiveMetrics.rightSideBearing);
  const inkMinX = lsb;
  const inkMaxX = advanceWidth - rsb;
  const inkWidth = Math.max(0, inkMaxX - inkMinX);

  return {
    advanceWidth,
    lsb,
    rsb,
    inkMinX,
    inkMaxX: Math.max(inkMinX, inkMaxX),
    inkWidth,
    bounds: null,
    hasRealInk: false,
    isLsbNegative: lsb < 0,
    isRsbNegative: rsb < 0,
    liveOutlineShiftX: 0,
  };
}

/**
 * Builds the contextual RTL Arabic spacing string tokens centered around the active glyph
 * (whose origin is strictly fixed at `x = 0` .. `x = activeAdvanceWidth`).
 *
 * RTL order:
 * - `beforeItems` (preceding the active glyph in Arabic reading order) are placed to the RIGHT (`x >= activeAdvanceWidth`).
 * - `afterItems` (following the active glyph in Arabic reading order) are placed to the LEFT (`x < 0`).
 */
export function buildSpacingContextTokens(params: {
  activeGlyph: GlyphDefinition;
  allGlyphs: readonly GlyphDefinition[];
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  fontMetrics: FontMetrics;
  preset: SpacingStringPresetId;
  customText?: string;
  draftMetrics?: GlyphMetrics | null;
}): SpacingContextToken[] {
  const {
    activeGlyph,
    allGlyphs,
    glyphsById,
    fontMetrics,
    preset,
    customText = '',
    draftMetrics = null,
  } = params;

  const effectivePreset =
    preset === 'auto' ? getRecommendedSpacingPreset(activeGlyph) : preset;
  const indexes = buildLookupIndexes(allGlyphs);

  const activeConnectsRight =
    activeGlyph.form === 'medial' || activeGlyph.form === 'final';
  const activeConnectsLeft =
    activeGlyph.form === 'initial' || activeGlyph.form === 'medial';

  let beforeItems: Array<{ glyph: GlyphDefinition | null; fallbackChar: string }> = [];
  let afterItems: Array<{ glyph: GlyphDefinition | null; fallbackChar: string }> = [];

  const trimmedCustom = customText.trim();
  if (effectivePreset === 'custom' && trimmedCustom.length > 0) {
    const chars = Array.from(trimmedCustom);
    const wildcardIdx = chars.indexOf('*');
    const baseIdx =
      wildcardIdx >= 0
        ? wildcardIdx
        : activeGlyph.baseChar
          ? chars.indexOf(activeGlyph.baseChar)
          : -1;

    if (baseIdx >= 0) {
      const beforeChars = chars.slice(0, baseIdx);
      const afterChars = chars.slice(baseIdx + 1);
      beforeItems = resolveShapedCharSequence(beforeChars, false, activeConnectsRight, indexes);
      afterItems = resolveShapedCharSequence(afterChars, activeConnectsLeft, false, indexes);
    } else {
      // Flank active glyph with the user's custom word on both sides for rhythm inspection
      const wordSlice = chars.slice(0, 4);
      beforeItems = resolveShapedCharSequence(wordSlice, false, activeConnectsRight, indexes);
      afterItems = resolveShapedCharSequence(wordSlice, activeConnectsLeft, false, indexes);
    }
  } else if (effectivePreset === 'noon_frame') {
    // Explicit Noon Frame: ن ن [حرف] ن ن for round-bowl Arabic rhythm balancing
    const noon = findNeighborGlyph(indexes, 'noon', 'ن', 'isolated');
    beforeItems = [
      { glyph: noon, fallbackChar: 'ن' },
      { glyph: noon, fallbackChar: 'ن' },
    ];
    afterItems = [
      { glyph: noon, fallbackChar: 'ن' },
      { glyph: noon, fallbackChar: 'ن' },
    ];
  } else if (effectivePreset === 'waw_frame') {
    const waw = findNeighborGlyph(indexes, 'waw', 'و', 'isolated');
    beforeItems = [
      { glyph: waw, fallbackChar: 'و' },
      { glyph: waw, fallbackChar: 'و' },
    ];
    afterItems = [
      { glyph: waw, fallbackChar: 'و' },
      { glyph: waw, fallbackChar: 'و' },
    ];
  } else if (effectivePreset === 'noon_join' || effectivePreset === 'beh_join') {
    const isNoon = effectivePreset === 'noon_join';
    const baseName = isNoon ? 'noon' : 'beh';
    const baseChar = isNoon ? 'ن' : 'ب';

    const initG = findNeighborGlyph(indexes, `${baseName}.init`, baseChar, 'initial');
    const mediG = findNeighborGlyph(indexes, `${baseName}.medi`, baseChar, 'medial');
    const finaG = findNeighborGlyph(indexes, `${baseName}.fina`, baseChar, 'final');
    const isoG = findNeighborGlyph(indexes, baseName, baseChar, 'isolated');
    const alef = findNeighborGlyph(indexes, 'alef', 'ا', 'isolated');

    if (activeGlyph.form === 'medial') {
      beforeItems = [{ glyph: initG, fallbackChar: `${baseChar}ـ` }];
      afterItems = [{ glyph: finaG, fallbackChar: `ـ${baseChar}` }];
    } else if (activeGlyph.form === 'initial') {
      beforeItems = [
        { glyph: alef, fallbackChar: 'ا' },
        { glyph: indexes.byProd.get('space') ?? null, fallbackChar: ' ' },
      ];
      afterItems = [
        { glyph: mediG, fallbackChar: `ـ${baseChar}ـ` },
        { glyph: finaG, fallbackChar: `ـ${baseChar}` },
      ];
    } else if (activeGlyph.form === 'final') {
      beforeItems = [
        { glyph: initG, fallbackChar: `${baseChar}ـ` },
        { glyph: mediG, fallbackChar: `ـ${baseChar}ـ` },
      ];
      afterItems = [
        { glyph: indexes.byProd.get('space') ?? null, fallbackChar: ' ' },
        { glyph: alef, fallbackChar: 'ا' },
      ];
    } else {
      beforeItems = [
        { glyph: isoG, fallbackChar: baseChar },
        { glyph: isoG, fallbackChar: baseChar },
      ];
      afterItems = [
        { glyph: isoG, fallbackChar: baseChar },
        { glyph: isoG, fallbackChar: baseChar },
      ];
    }
  } else {
    // Default 'alef_frame': ا ا [حرف] ا ا
    const alef = findNeighborGlyph(indexes, 'alef', 'ا', 'isolated');
    beforeItems = [
      { glyph: alef, fallbackChar: 'ا' },
      { glyph: alef, fallbackChar: 'ا' },
    ];
    afterItems = [
      { glyph: alef, fallbackChar: 'ا' },
      { glyph: alef, fallbackChar: 'ا' },
    ];
  }

  const activeAW = Math.max(
    0,
    Math.round((draftMetrics ?? activeGlyph.metrics).advanceWidth),
  );
  const activePaths = resolveCompositeFontUnitPathsNonZero(activeGlyph, glyphsById);
  const activeHasArtwork = glyphHasResolvedArtwork(activeGlyph, glyphsById);

  const tokens: SpacingContextToken[] = [];

  // Place `beforeItems` to the RIGHT of the active glyph (RTL reading starts from rightmost item).
  // `beforeItems[beforeItems.length - 1]` is immediately right of active glyph (originX = activeAW).
  let cursorRight = activeAW;
  const rightTokens: SpacingContextToken[] = [];
  for (let i = beforeItems.length - 1; i >= 0; i -= 1) {
    const item = beforeItems[i];
    const aw = getGlyphDisplayAdvance(item.glyph, item.fallbackChar, fontMetrics);
    const paths = item.glyph
      ? resolveCompositeFontUnitPathsNonZero(item.glyph, glyphsById)
      : [];
    rightTokens.unshift({
      key: `before_${i}_${item.glyph?.id ?? item.fallbackChar}`,
      glyph: item.glyph,
      fallbackChar: item.fallbackChar,
      isActive: false,
      originX: cursorRight,
      advanceWidth: aw,
      paths,
      hasRealArtwork: Boolean(item.glyph && glyphHasResolvedArtwork(item.glyph, glyphsById)),
    });
    cursorRight += aw;
  }

  // Place `afterItems` to the LEFT of the active glyph (`afterItems[0]` ends at originX = 0).
  let cursorLeft = 0;
  const leftTokens: SpacingContextToken[] = [];
  for (let i = 0; i < afterItems.length; i += 1) {
    const item = afterItems[i];
    const aw = getGlyphDisplayAdvance(item.glyph, item.fallbackChar, fontMetrics);
    cursorLeft -= aw;
    const paths = item.glyph
      ? resolveCompositeFontUnitPathsNonZero(item.glyph, glyphsById)
      : [];
    leftTokens.push({
      key: `after_${i}_${item.glyph?.id ?? item.fallbackChar}`,
      glyph: item.glyph,
      fallbackChar: item.fallbackChar,
      isActive: false,
      originX: cursorLeft,
      advanceWidth: aw,
      paths,
      hasRealArtwork: Boolean(item.glyph && glyphHasResolvedArtwork(item.glyph, glyphsById)),
    });
  }

  // Return in visual left-to-right order for deterministic rendering
  tokens.push(...leftTokens.reverse());
  tokens.push({
    key: `active_${activeGlyph.id}`,
    glyph: activeGlyph,
    fallbackChar: activeGlyph.referenceDisplay || activeGlyph.baseChar || 'ب',
    isActive: true,
    originX: 0,
    advanceWidth: activeAW,
    paths: activePaths,
    hasRealArtwork: activeHasArtwork,
  });
  tokens.push(...rightTokens);

  return tokens;
}

/**
 * Computes snapped next `GlyphMetrics` when dragging the horizontal `LSB` or `RSB / AW` handle
 * directly on the spacing ruler.
 * - `lsb`: dragging the left ink edge moves `leftSideBearing` (and shifts `offsetX` on drawn glyphs).
 * - `rsb`: dragging the right advance boundary adjusts `advanceWidth` & `rightSideBearing`.
 */
export function applySpacingDragDelta(params: {
  glyph: GlyphDefinition;
  handle: SpacingDragHandle;
  targetFontX: number;
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  modifier?: MetricSnapModifier;
  maxAdvanceWidth?: number;
}): GlyphMetrics {
  const {
    glyph,
    handle,
    targetFontX,
    glyphsById,
    modifier = 'default',
    maxAdvanceWidth = 4000,
  } = params;

  const step = getSnapStepForModifier(modifier);
  const safeTarget = Number.isFinite(targetFontX) ? targetFontX : 0;
  const snappedX = Math.round(safeTarget / step) * step;
  const bounds = computeCompositeBounds(glyph, glyphsById);

  if (handle === 'lsb') {
    const clampedLsb = Math.max(-1200, Math.min(2000, snappedX));
    if (bounds) {
      return updateGlyphHorizontalMetric(glyph, 'leftSideBearing', clampedLsb, glyphsById);
    }
    // Empty slot: preserve ghost ink width by shifting RSB inversely within Advance Width
    const delta = clampedLsb - glyph.metrics.leftSideBearing;
    return {
      ...glyph.metrics,
      leftSideBearing: clampedLsb,
      rightSideBearing: Math.round(glyph.metrics.rightSideBearing - delta),
    };
  }

  // Right handle (`rsb` / `advanceWidth` boundary at x = advanceWidth)
  const isMark = glyph.category === 'diacritics' || glyph.form === 'mark';
  const minAw = isMark ? 0 : 1;
  const clampedAw = Math.max(minAw, Math.min(maxAdvanceWidth, snappedX));
  if (bounds) {
    return updateGlyphHorizontalMetric(glyph, 'advanceWidth', clampedAw, glyphsById);
  }
  // Empty slot: keep ghost ink width constant while adjusting AW & RSB together
  const deltaAw = clampedAw - glyph.metrics.advanceWidth;
  return {
    ...glyph.metrics,
    advanceWidth: clampedAw,
    rightSideBearing: Math.round(glyph.metrics.rightSideBearing + deltaAw),
  };
}

/**
 * Snaps 2D anchor drag coordinates in font units (`5u` default, `10u` coarse/Shift, `1u` fine/Alt).
 */
export function snapAnchorDragCoordinates(
  rawFontX: number,
  rawFontY: number,
  modifier: MetricSnapModifier = 'default',
  limits: { minX?: number; maxX?: number; minY?: number; maxY?: number } = {},
): { x: number; y: number } {
  const step = getSnapStepForModifier(modifier);
  const sx = Math.round((Number.isFinite(rawFontX) ? rawFontX : 0) / step) * step;
  const sy = Math.round((Number.isFinite(rawFontY) ? rawFontY : 0) / step) * step;
  const minX = limits.minX ?? -2000;
  const maxX = limits.maxX ?? 3500;
  const minY = limits.minY ?? -1500;
  const maxY = limits.maxY ?? 2500;
  return {
    x: Math.round(Math.max(minX, Math.min(maxX, sx))),
    y: Math.round(Math.max(minY, Math.min(maxY, sy))),
  };
}

/**
 * Resolves the 4 standard Arabic diacritic marks (`fatha`, `kasra`, `damma`, `shadda`)
 * from the project and computes live mark attachment offsets against the active glyph's anchors
 * (including any unsaved draft anchor coordinates during drag).
 */
export function resolvePreviewMarksForGlyph(
  activeGlyph: GlyphDefinition,
  allGlyphs: readonly GlyphDefinition[],
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  draftAnchors?: readonly Anchor[] | null,
): ResolvedPreviewMark[] {
  const effectiveGlyph: GlyphDefinition = draftAnchors
    ? { ...activeGlyph, anchors: [...draftAnchors] }
    : activeGlyph;

  return PREVIEW_MARK_SPECS.map((spec) => {
    const markGlyph =
      allGlyphs.find((g) => spec.productionNames.includes(g.productionName)) ??
      allGlyphs.find((g) => g.baseChar === spec.char) ??
      null;

    const paths = markGlyph
      ? resolveCompositeFontUnitPathsNonZero(markGlyph, glyphsById)
      : [];
    const bounds = markGlyph ? computeCompositeBounds(markGlyph, glyphsById) : null;
    const hasRealArtwork = Boolean(markGlyph && glyphHasResolvedArtwork(markGlyph, glyphsById));
    const attachment = markGlyph
      ? computeMarkAttachmentPreview(effectiveGlyph, markGlyph)
      : null;

    return {
      id: spec.id,
      char: spec.char,
      labelEn: spec.labelEn,
      labelAr: spec.labelAr,
      glyph: markGlyph,
      paths,
      hasRealArtwork,
      bounds,
      preferredAnchorClass: spec.preferredAnchorClass,
      attachment,
    };
  });
}
