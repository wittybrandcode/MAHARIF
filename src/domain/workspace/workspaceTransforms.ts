import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../componentResolver';
import { calculateAdvanceWidth, calculateRightSideBearing } from '../fontUnits';
import type {
  Anchor,
  BoundingBox,
  ContourLayerMeta,
  FontMetrics,
  FontProject,
  GlyphBackgroundLayer,
  GlyphComponentRef,
  GlyphDefinition,
  GlyphMetrics,
  Guide,
  LiveSpineStroke,
  PinnedRuler,
} from '../types';
import { cloneLiveSpineStroke } from '../vector/liveSpineEngine';
import { getTransformedGlyphBounds } from './workspaceViewport';

/* -------------------------------------------------------------------------- */
/* 8-Handle Interactive Scaling Math                                          */
/* -------------------------------------------------------------------------- */

export type ScaleHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export function computeScaledGlyphMetrics(params: {
  handle: ScaleHandle;
  initialMetrics: GlyphMetrics;
  rawBounds: BoundingBox;
  pointerFontX: number;
  pointerFontY: number;
  aspectLocked: boolean;
}): GlyphMetrics {
  const { handle, initialMetrics, rawBounds, pointerFontX, pointerFontY, aspectLocked } = params;
  const MIN_EXTENT = 4;

  const initMinX = rawBounds.minX * initialMetrics.scaleX + initialMetrics.offsetX;
  const initMaxX = rawBounds.maxX * initialMetrics.scaleX + initialMetrics.offsetX;
  const initMinY = rawBounds.minY * initialMetrics.scaleY + initialMetrics.offsetY;
  const initMaxY = rawBounds.maxY * initialMetrics.scaleY + initialMetrics.offsetY;
  const initWidth = Math.max(MIN_EXTENT, initMaxX - initMinX);
  const initHeight = Math.max(MIN_EXTENT, initMaxY - initMinY);

  const movesLeft = handle.includes('w');
  const movesRight = handle.includes('e');
  const movesTop = handle.includes('n');
  const movesBottom = handle.includes('s');

  let newMinX = initMinX;
  let newMaxX = initMaxX;
  let newMinY = initMinY;
  let newMaxY = initMaxY;

  if (movesLeft) {
    newMinX = Math.min(pointerFontX, initMaxX - MIN_EXTENT);
  } else if (movesRight) {
    newMaxX = Math.max(pointerFontX, initMinX + MIN_EXTENT);
  }

  if (movesBottom) {
    newMinY = Math.min(pointerFontY, initMaxY - MIN_EXTENT);
  } else if (movesTop) {
    newMaxY = Math.max(pointerFontY, initMinY + MIN_EXTENT);
  }

  const ratioX = (newMaxX - newMinX) / initWidth;
  const ratioY = (newMaxY - newMinY) / initHeight;

  if (aspectLocked) {
    const isHorizontalOnly = (movesLeft || movesRight) && !movesTop && !movesBottom;
    const isVerticalOnly = (movesTop || movesBottom) && !movesLeft && !movesRight;
    const uniformRatio = isHorizontalOnly
      ? ratioX
      : isVerticalOnly
        ? ratioY
        : Math.abs(ratioX - 1) >= Math.abs(ratioY - 1)
          ? ratioX
          : ratioY;

    const safeRatio = Math.max(0.05, uniformRatio);
    const targetW = Math.max(MIN_EXTENT, initWidth * safeRatio);
    const targetH = Math.max(MIN_EXTENT, initHeight * safeRatio);

    if (movesLeft) {
      newMinX = initMaxX - targetW;
    } else if (movesRight) {
      newMaxX = initMinX + targetW;
    } else {
      const cx = (initMinX + initMaxX) / 2;
      newMinX = cx - targetW / 2;
      newMaxX = cx + targetW / 2;
    }

    if (movesBottom) {
      newMinY = initMaxY - targetH;
    } else if (movesTop) {
      newMaxY = initMinY + targetH;
    } else {
      const cy = (initMinY + initMaxY) / 2;
      newMinY = cy - targetH / 2;
      newMaxY = cy + targetH / 2;
    }
  }

  const finalWidth = Math.max(MIN_EXTENT, newMaxX - newMinX);
  const finalHeight = Math.max(MIN_EXTENT, newMaxY - newMinY);

  const scaleX = Number(
    Math.max(0.02, finalWidth / Math.max(1e-3, rawBounds.width)).toFixed(4),
  );
  const scaleY = Number(
    Math.max(0.02, finalHeight / Math.max(1e-3, rawBounds.height)).toFixed(4),
  );
  const offsetX = Number((newMinX - rawBounds.minX * scaleX).toFixed(2));
  const offsetY = Number((newMinY - rawBounds.minY * scaleY).toFixed(2));

  const leftSideBearing = Math.round(newMinX);
  const rightSideBearing = calculateRightSideBearing(
    initialMetrics.advanceWidth,
    leftSideBearing,
    finalWidth,
  );

  return {
    ...initialMetrics,
    scaleX,
    scaleY,
    offsetX,
    offsetY,
    leftSideBearing,
    rightSideBearing,
  };
}

/* -------------------------------------------------------------------------- */
/* Undo / Redo Snapshot Stack                                                 */
/* -------------------------------------------------------------------------- */

export interface WorkspaceSnapshot {
  glyphId: string;
  glyphMetrics: GlyphMetrics;
  glyphGuides: Guide[];
  glyphAnchors: Anchor[];
  projectGuides: Guide[];
  glyphPinnedRulers?: PinnedRuler[];
  glyphComponents?: GlyphComponentRef[];
  normalizedPathData?: string[];
  boundsInFontUnits?: BoundingBox;
  cornerNodeKeys?: string[];
  contourMetadata?: ContourLayerMeta[];
  liveSpines?: LiveSpineStroke[];
  backgroundLayer?: GlyphBackgroundLayer;
}

export interface WorkspaceHistoryState {
  past: WorkspaceSnapshot[];
  future: WorkspaceSnapshot[];
}

const MAX_HISTORY_STEPS = 60;

export function createEmptyHistory(): WorkspaceHistoryState {
  return { past: [], future: [] };
}

export function cloneWorkspaceSnapshot(snapshot: WorkspaceSnapshot): WorkspaceSnapshot {
  return {
    glyphId: snapshot.glyphId,
    glyphMetrics: { ...snapshot.glyphMetrics },
    glyphGuides: snapshot.glyphGuides.map((g) => ({ ...g })),
    glyphAnchors: snapshot.glyphAnchors.map((a) => ({ ...a })),
    projectGuides: snapshot.projectGuides.map((g) => ({ ...g })),
    glyphPinnedRulers: snapshot.glyphPinnedRulers
      ? snapshot.glyphPinnedRulers.map((r) => ({
          ...r,
          p1: { ...r.p1 },
          p2: { ...r.p2 },
        }))
      : undefined,
    glyphComponents: snapshot.glyphComponents
      ? snapshot.glyphComponents.map((c) => ({ ...c }))
      : undefined,
    normalizedPathData: snapshot.normalizedPathData ? [...snapshot.normalizedPathData] : undefined,
    boundsInFontUnits: snapshot.boundsInFontUnits ? { ...snapshot.boundsInFontUnits } : undefined,
    cornerNodeKeys: snapshot.cornerNodeKeys ? [...snapshot.cornerNodeKeys] : undefined,
    contourMetadata: snapshot.contourMetadata
      ? snapshot.contourMetadata.map((m) => ({ ...m }))
      : undefined,
    liveSpines: snapshot.liveSpines
      ? snapshot.liveSpines.map((sp) => cloneLiveSpineStroke(sp))
      : undefined,
    backgroundLayer: snapshot.backgroundLayer
      ? {
          pathData: [...snapshot.backgroundLayer.pathData],
          visible: snapshot.backgroundLayer.visible,
          opacity: snapshot.backgroundLayer.opacity,
          tracingImage: snapshot.backgroundLayer.tracingImage
            ? { ...snapshot.backgroundLayer.tracingImage }
            : undefined,
        }
      : undefined,
  };
}

export function pushWorkspaceHistory(
  history: WorkspaceHistoryState,
  previousSnapshot: WorkspaceSnapshot,
): WorkspaceHistoryState {
  const past = [...history.past, cloneWorkspaceSnapshot(previousSnapshot)];
  if (past.length > MAX_HISTORY_STEPS) {
    past.shift();
  }
  return {
    past,
    future: [],
  };
}

export function stepUndoHistory(
  history: WorkspaceHistoryState,
  currentSnapshot: WorkspaceSnapshot,
): { nextHistory: WorkspaceHistoryState; restored: WorkspaceSnapshot | null } {
  if (history.past.length === 0) {
    return { nextHistory: history, restored: null };
  }
  const past = [...history.past];
  const restored = past.pop()!;
  return {
    nextHistory: {
      past,
      future: [cloneWorkspaceSnapshot(currentSnapshot), ...history.future].slice(0, MAX_HISTORY_STEPS),
    },
    restored,
  };
}

export function stepRedoHistory(
  history: WorkspaceHistoryState,
  currentSnapshot: WorkspaceSnapshot,
): { nextHistory: WorkspaceHistoryState; restored: WorkspaceSnapshot | null } {
  if (history.future.length === 0) {
    return { nextHistory: history, restored: null };
  }
  const [restored, ...restFuture] = history.future;
  return {
    nextHistory: {
      past: [...history.past, cloneWorkspaceSnapshot(currentSnapshot)].slice(-MAX_HISTORY_STEPS),
      future: restFuture,
    },
    restored,
  };
}

/* -------------------------------------------------------------------------- */
/* Precision Outline Alignment, Side Bearings & Caliper Math                  */
/* -------------------------------------------------------------------------- */

export type OutlineAlignmentCommand =
  | 'align_lsb'
  | 'center_horizontal'
  | 'align_rsb'
  | 'balance_bearings'
  | 'snap_baseline'
  | 'fit_arabic_body'
  | 'fit_ascender';

/**
 * Computes exact deterministic GlyphMetrics for one-click outline alignment
 * or vertical metric normalization while keeping LSB + Width + RSB = AW invariant.
 */
export function computeOutlineAlignmentMetrics(params: {
  command: OutlineAlignmentCommand;
  glyph: GlyphDefinition;
  fontMetrics: FontMetrics;
}): GlyphMetrics | null {
  const { command, glyph, fontMetrics } = params;
  if (!glyph.asset) return null;

  const raw = glyph.asset.boundsInFontUnits;
  const currentBounds = getTransformedGlyphBounds(glyph);
  if (!currentBounds) return null;

  const isMark = glyph.category === 'diacritics' || glyph.form === 'mark';
  const defaultSB = isMark ? 0 : fontMetrics.defaultSideBearing;

  let nextScaleX = glyph.metrics.scaleX;
  let nextScaleY = glyph.metrics.scaleY;
  let nextOffsetX = glyph.metrics.offsetX;
  let nextOffsetY = glyph.metrics.offsetY;
  let nextAdvanceWidth = glyph.metrics.advanceWidth;

  if (command === 'align_lsb') {
    nextOffsetX = Number((defaultSB - raw.minX * nextScaleX).toFixed(2));
  } else if (command === 'center_horizontal') {
    const targetMinX = (nextAdvanceWidth - currentBounds.width) / 2;
    nextOffsetX = Number((targetMinX - raw.minX * nextScaleX).toFixed(2));
  } else if (command === 'align_rsb') {
    const targetMinX = nextAdvanceWidth - defaultSB - currentBounds.width;
    nextOffsetX = Number((targetMinX - raw.minX * nextScaleX).toFixed(2));
  } else if (command === 'balance_bearings') {
    nextOffsetX = Number((defaultSB - raw.minX * nextScaleX).toFixed(2));
    nextAdvanceWidth = isMark
      ? 0
      : calculateAdvanceWidth(defaultSB, currentBounds.width, defaultSB);
  } else if (command === 'snap_baseline') {
    nextOffsetY = Number((fontMetrics.baseline - raw.minY * nextScaleY).toFixed(2));
  } else if (command === 'fit_arabic_body' || command === 'fit_ascender') {
    const targetHeight = Math.max(
      20,
      (command === 'fit_arabic_body' ? fontMetrics.arabicBodyHeight : fontMetrics.ascender) -
        fontMetrics.baseline,
    );
    const rawH = Math.max(1e-3, raw.height);
    const uniformScale = Number(Math.max(0.05, Math.min(20, targetHeight / rawH)).toFixed(4));
    nextScaleX = uniformScale;
    nextScaleY = uniformScale;
    nextOffsetY = Number((fontMetrics.baseline - raw.minY * nextScaleY).toFixed(2));
    const scaledWidth = raw.width * nextScaleX;
    if (!isMark) {
      const targetMinX = defaultSB;
      nextOffsetX = Number((targetMinX - raw.minX * nextScaleX).toFixed(2));
      if (nextAdvanceWidth < scaledWidth + defaultSB) {
        nextAdvanceWidth = calculateAdvanceWidth(defaultSB, scaledWidth, defaultSB);
      }
    } else {
      nextOffsetX = Number(((nextAdvanceWidth - scaledWidth) / 2 - raw.minX * nextScaleX).toFixed(2));
    }
  }

  const finalMinX = Math.min(raw.minX * nextScaleX, raw.maxX * nextScaleX) + nextOffsetX;
  const finalWidth = Math.abs(raw.maxX - raw.minX) * nextScaleX;
  const leftSideBearing = Math.round(finalMinX);
  const rightSideBearing = calculateRightSideBearing(
    nextAdvanceWidth,
    leftSideBearing,
    finalWidth,
  );

  return {
    ...glyph.metrics,
    advanceWidth: nextAdvanceWidth,
    scaleX: nextScaleX,
    scaleY: nextScaleY,
    offsetX: nextOffsetX,
    offsetY: nextOffsetY,
    leftSideBearing,
    rightSideBearing,
  };
}

/**
 * Adjusts Left Side Bearing interactively by shifting the outline horizontally
 * relative to origin x = 0 while preserving advanceWidth and updating RSB.
 */
export function computeLeftSideBearingAdjustment(params: {
  targetLsbFontX: number;
  initialMetrics: GlyphMetrics;
  rawBounds: BoundingBox;
}): GlyphMetrics {
  const { targetLsbFontX, initialMetrics, rawBounds } = params;
  const nextLsb = Math.round(targetLsbFontX);
  const scaledMinX = Math.min(
    rawBounds.minX * initialMetrics.scaleX,
    rawBounds.maxX * initialMetrics.scaleX,
  );
  const scaledWidth = rawBounds.width * initialMetrics.scaleX;
  const nextOffsetX = Number((nextLsb - scaledMinX).toFixed(2));
  const nextRsb = calculateRightSideBearing(
    initialMetrics.advanceWidth,
    nextLsb,
    scaledWidth,
  );

  return {
    ...initialMetrics,
    offsetX: nextOffsetX,
    leftSideBearing: nextLsb,
    rightSideBearing: nextRsb,
  };
}

export interface CaliperMeasurement {
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  dx: number;
  dy: number;
  distance: number;
  angleDeg: number;
  midpoint: { x: number; y: number };
}

/**
 * Computes exact Euclidean distance, axis deltas, angle, and midpoint
 * between two font-unit coordinates for the Canvas Caliper tool.
 */
export function computeCaliperMeasurement(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
): CaliperMeasurement {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const distance = Math.hypot(dx, dy);
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  return {
    p1: { x: Number(p1.x.toFixed(1)), y: Number(p1.y.toFixed(1)) },
    p2: { x: Number(p2.x.toFixed(1)), y: Number(p2.y.toFixed(1)) },
    dx: Number(dx.toFixed(1)),
    dy: Number(dy.toFixed(1)),
    distance: Number(distance.toFixed(1)),
    angleDeg: Number(angleDeg.toFixed(1)),
    midpoint: {
      x: Number(((p1.x + p2.x) / 2).toFixed(1)),
      y: Number(((p1.y + p2.y) / 2).toFixed(1)),
    },
  };
}

/**
 * Resolves appropriate RTL adjacent Arabic glyph slots (right = preceding letter,
 * left = following letter) to preview cursive joining height and rhythm.
 */
export function resolveContextualNeighbors(
  project: FontProject,
  activeGlyph: GlyphDefinition,
): { rightNeighbor: GlyphDefinition | null; leftNeighbor: GlyphDefinition | null } {
  if (activeGlyph.category === 'diacritics' || activeGlyph.form === 'mark') {
    return { rightNeighbor: null, leftNeighbor: null };
  }

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const importedLetters = project.glyphs.filter(
    (g) =>
      g.category === 'arabic_letters' &&
      glyphHasResolvedArtwork(g, glyphsById) &&
      g.id !== activeGlyph.id,
  );
  const fallbackLetters = project.glyphs.filter(
    (g) => g.category === 'arabic_letters' && g.id !== activeGlyph.id,
  );
  const pool = importedLetters.length > 0 ? importedLetters : fallbackLetters;

  const pickByForm = (forms: Array<GlyphDefinition['form']>, avoidId?: string) =>
    pool.find((g) => forms.includes(g.form) && g.id !== avoidId) ??
    fallbackLetters.find((g) => forms.includes(g.form) && g.id !== avoidId) ??
    null;

  if (activeGlyph.form === 'initial') {
    return {
      rightNeighbor: null,
      leftNeighbor: pickByForm(['medial', 'final']),
    };
  }
  if (activeGlyph.form === 'medial') {
    const right = pickByForm(['initial', 'medial']);
    const left = pickByForm(['final', 'medial'], right?.id);
    return { rightNeighbor: right, leftNeighbor: left };
  }
  if (activeGlyph.form === 'final') {
    return {
      rightNeighbor: pickByForm(['medial', 'initial']),
      leftNeighbor: null,
    };
  }
  return { rightNeighbor: null, leftNeighbor: null };
}

export interface ContextMenuPositionResult {
  left: number;
  top: number;
  openSubmenuLeft: boolean;
}

/**
 * Clamps a right-click context menu inside the viewport bounds and flips
 * nested submenus cleanly in both LTR and RTL layouts.
 */
export function computeContextMenuPosition(params: {
  clientX: number;
  clientY: number;
  menuWidth: number;
  menuHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  submenuWidth?: number;
  padding?: number;
  isRtl?: boolean;
}): ContextMenuPositionResult {
  const {
    clientX,
    clientY,
    menuWidth,
    menuHeight,
    viewportWidth,
    viewportHeight,
    submenuWidth = 216,
    padding = 8,
    isRtl = false,
  } = params;

  const maxLeft = Math.max(padding, viewportWidth - menuWidth - padding);
  const maxTop = Math.max(padding, viewportHeight - menuHeight - padding);

  // In RTL, right-click menus naturally prefer opening leftward from the cursor when room exists
  const preferredLeft =
    isRtl && clientX - menuWidth >= padding ? clientX - menuWidth : clientX;

  const left = Math.max(padding, Math.min(maxLeft, preferredLeft));
  const top = Math.max(padding, Math.min(maxTop, clientY));

  const fitsRight = left + menuWidth + submenuWidth + padding <= viewportWidth;
  const fitsLeft = left - submenuWidth - padding >= padding;

  const openSubmenuLeft = isRtl
    ? fitsLeft || !fitsRight
    : !fitsRight && (fitsLeft || left > viewportWidth - (left + menuWidth));

  return { left, top, openSubmenuLeft };
}

/**
 * Computes the horizontal center X coordinate in font units for an anchor:
 * centered on the transformed outline if present, otherwise centered in AW.
 */
export function computeCenteredAnchorX(
  glyph: GlyphDefinition,
  glyphsById?: ReadonlyMap<string, GlyphDefinition>,
): number {
  const bounds = getTransformedGlyphBounds(glyph, glyphsById);
  if (bounds) {
    return Math.round((bounds.minX + bounds.maxX) / 2);
  }
  return Math.round(glyph.metrics.advanceWidth / 2);
}
