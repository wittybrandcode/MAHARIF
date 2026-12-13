import { computeCompositeBounds } from './componentResolver';
import { calculateRightSideBearing } from './fontUnits';
import type {
  Anchor,
  AnchorClass,
  FontMetrics,
  GlyphDefinition,
  Guide,
  SnapPreferences,
} from './types';
import {
  collectSnapCandidates,
  snapPoint2D,
  type AngledGuideSnapResult,
  type SnapResult,
} from './workspaceEngine';

export interface AnchorClassMeta {
  anchorClass: AnchorClass;
  label: string;
  defaultName: string;
  color: string;
  description: string;
}

export const ANCHOR_CLASS_META: Record<AnchorClass, AnchorClassMeta> = {
  top: {
    anchorClass: 'top',
    label: 'Top (Base)',
    defaultName: 'top',
    color: '#F472B6',
    description: 'Upper mark attachment anchor on base glyphs (Fatha, Damma, Shadda, Sukun).',
  },
  bottom: {
    anchorClass: 'bottom',
    label: 'Bottom (Base)',
    defaultName: 'bottom',
    color: '#FB7185',
    description: 'Lower mark attachment anchor on base glyphs (Kasra, Kasratan).',
  },
  mark_top: {
    anchorClass: 'mark_top',
    label: 'Mark Top',
    defaultName: '_top',
    color: '#C084FC',
    description: 'Attachment point on an upper diacritic mark aligning to base top.',
  },
  mark_bottom: {
    anchorClass: 'mark_bottom',
    label: 'Mark Bottom',
    defaultName: '_bottom',
    color: '#A78BFA',
    description: 'Attachment point on a lower diacritic mark aligning to base bottom.',
  },
  entry: {
    anchorClass: 'entry',
    label: 'Cursive Entry',
    defaultName: 'entry',
    color: '#34D399',
    description: 'Incoming cursive join anchor on the right side of connected glyphs.',
  },
  exit: {
    anchorClass: 'exit',
    label: 'Cursive Exit',
    defaultName: 'exit',
    color: '#2DD4BF',
    description: 'Outgoing cursive join anchor on the left side of connected glyphs.',
  },
  custom: {
    anchorClass: 'custom',
    label: 'Custom',
    defaultName: 'custom',
    color: '#FBBF24',
    description: 'Custom attachment or reference anchor.',
  },
};

export const ALL_ANCHOR_CLASSES: AnchorClass[] = [
  'top',
  'bottom',
  'mark_top',
  'mark_bottom',
  'entry',
  'exit',
  'custom',
];

function generateAnchorId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `anc_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `anc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function ensureUniqueAnchorName(
  desiredName: string,
  existingAnchors: Anchor[],
  excludeAnchorId?: string,
): string {
  const base = desiredName.trim() || 'anchor';
  const taken = new Set(
    existingAnchors.filter((a) => a.id !== excludeAnchorId).map((a) => a.name.toLowerCase()),
  );
  if (!taken.has(base.toLowerCase())) return base;
  let suffix = 2;
  while (taken.has(`${base}_${suffix}`.toLowerCase())) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}

/**
 * Computes sensible Arabic font-unit coordinates for a given anchor class on a glyph slot.
 */
export function createRecommendedAnchor(
  glyph: GlyphDefinition,
  anchorClass: AnchorClass,
  fontMetrics: FontMetrics,
  existingAnchors: Anchor[] = glyph.anchors,
  customCoords?: { x: number; y: number },
  glyphsById?: ReadonlyMap<string, GlyphDefinition>,
): Anchor {
  const bounds = computeCompositeBounds(glyph, glyphsById);
  const centerX = bounds
    ? Math.round((bounds.minX + bounds.maxX) / 2)
    : Math.round(glyph.metrics.advanceWidth / 2);
  const minX = bounds ? Math.round(bounds.minX) : glyph.metrics.leftSideBearing;
  const maxX = bounds
    ? Math.round(bounds.maxX)
    : Math.max(0, glyph.metrics.advanceWidth - glyph.metrics.rightSideBearing);
  const minY = bounds ? Math.round(bounds.minY) : fontMetrics.baseline;
  const maxY = bounds ? Math.round(bounds.maxY) : fontMetrics.arabicBodyHeight;

  const markGap = Math.round(fontMetrics.unitsPerEm * 0.045);

  let defaultX = centerX;
  let defaultY = fontMetrics.arabicBodyHeight;

  switch (anchorClass) {
    case 'top':
      defaultX = centerX;
      defaultY = Math.max(fontMetrics.topMarkZoneBottom, maxY + markGap);
      break;
    case 'bottom':
      defaultX = centerX;
      defaultY = Math.min(fontMetrics.bottomMarkZoneTop, minY - markGap);
      break;
    case 'mark_top':
      defaultX = centerX;
      defaultY = bounds ? Math.max(fontMetrics.baseline, minY - Math.round(markGap * 0.6)) : fontMetrics.topMarkZoneBottom;
      break;
    case 'mark_bottom':
      defaultX = centerX;
      defaultY = bounds ? Math.min(fontMetrics.baseline, maxY + Math.round(markGap * 0.6)) : fontMetrics.bottomMarkZoneTop;
      break;
    case 'entry':
      // RTL cursive joining enters on the right side
      defaultX = maxX;
      defaultY = fontMetrics.baseline;
      break;
    case 'exit':
      // RTL cursive joining exits on the left side
      defaultX = minX;
      defaultY = fontMetrics.baseline;
      break;
    case 'custom':
    default:
      defaultX = centerX;
      defaultY = Math.round((minY + maxY) / 2);
      break;
  }

  const meta = ANCHOR_CLASS_META[anchorClass];
  const name = ensureUniqueAnchorName(meta.defaultName, existingAnchors);

  return {
    id: generateAnchorId(),
    name,
    anchorClass,
    x: customCoords ? Math.round(customCoords.x) : defaultX,
    y: customCoords ? Math.round(customCoords.y) : defaultY,
  };
}

/**
 * Suggests the standard anchor set for an Arabic glyph based on its category & form.
 */
export function getRecommendedAnchorClasses(glyph: GlyphDefinition): AnchorClass[] {
  if (glyph.category === 'diacritics' || glyph.form === 'mark') {
    const isLowerMark =
      glyph.productionName.includes('kasra') || glyph.unicode === 'U+0650' || glyph.unicode === 'U+064D';
    return isLowerMark ? ['mark_bottom', 'bottom'] : ['mark_top', 'top'];
  }
  if (glyph.category === 'punctuation' || glyph.productionName === 'space') {
    return [];
  }
  if (glyph.category === 'numerals') {
    return ['top', 'bottom'];
  }
  return ['top', 'bottom'];
}

export function buildMissingRecommendedAnchors(
  glyph: GlyphDefinition,
  fontMetrics: FontMetrics,
  glyphsById?: ReadonlyMap<string, GlyphDefinition>,
): Anchor[] {
  const desired = getRecommendedAnchorClasses(glyph);
  const existingClasses = new Set(glyph.anchors.map((a) => a.anchorClass));
  const next = [...glyph.anchors];

  for (const cls of desired) {
    if (!existingClasses.has(cls)) {
      next.push(createRecommendedAnchor(glyph, cls, fontMetrics, next, undefined, glyphsById));
      existingClasses.add(cls);
    }
  }
  return next;
}

/**
 * Snaps an anchor's coordinates against all enabled targets, including the glyph's own bounds,
 * metric lines, guides, grid, smart alignment, and other anchors (excluding itself).
 */
export function snapAnchorPosition(params: {
  rawX: number;
  rawY: number;
  glyph: GlyphDefinition;
  fontMetrics: FontMetrics;
  projectGuides: Guide[];
  snapPreferences: SnapPreferences;
  pixelsPerUnit: number;
  excludeAnchorId?: string;
  altBypass?: boolean;
}): {
  x: number;
  y: number;
  snapX: SnapResult | null;
  snapY: SnapResult | null;
  angledSnap: AngledGuideSnapResult | null;
} {
  const {
    rawX,
    rawY,
    glyph,
    fontMetrics,
    projectGuides,
    snapPreferences,
    pixelsPerUnit,
    excludeAnchorId,
    altBypass = false,
  } = params;

  const glyphWithoutSelfAnchor: GlyphDefinition = {
    ...glyph,
    anchors: glyph.anchors.filter((a) => a.id !== excludeAnchorId),
  };

  const candidates = collectSnapCandidates({
    fontMetrics,
    glyph: glyphWithoutSelfAnchor,
    projectGuides,
    snapPreferences,
    excludeSelfOutline: false,
  });

  const snapped = snapPoint2D({
    rawX,
    rawY,
    candidates,
    projectGuides,
    glyphGuides: glyph.guides,
    snapPreferences,
    pixelsPerUnit,
    altBypass,
  });

  return {
    x: Math.round(snapped.x),
    y: Math.round(snapped.y),
    snapX: snapped.snapX,
    snapY: snapped.snapY,
    angledSnap: snapped.angledSnap,
  };
}

export interface MarkAttachmentPreview {
  baseAnchor: Anchor;
  markAnchor: Anchor;
  /** Offset in font units to translate the mark outline so markAnchor coincides with baseAnchor. */
  deltaX: number;
  deltaY: number;
}

/**
 * Resolves live mark-to-base anchor alignment between a base glyph and a diacritic mark glyph.
 * Matches base `top` <-> mark `mark_top`, and base `bottom` <-> mark `mark_bottom` (or matching names).
 */
export function computeMarkAttachmentPreview(
  baseGlyph: GlyphDefinition,
  markGlyph: GlyphDefinition,
): MarkAttachmentPreview | null {
  const pairs: Array<[AnchorClass, AnchorClass]> = [
    ['top', 'mark_top'],
    ['bottom', 'mark_bottom'],
  ];

  for (const [baseCls, markCls] of pairs) {
    const baseAnchor = baseGlyph.anchors.find((a) => a.anchorClass === baseCls);
    const markAnchor = markGlyph.anchors.find((a) => a.anchorClass === markCls);
    if (baseAnchor && markAnchor) {
      return {
        baseAnchor,
        markAnchor,
        deltaX: baseAnchor.x - markAnchor.x,
        deltaY: baseAnchor.y - markAnchor.y,
      };
    }
  }

  // Fallback: match stripped underscore names (e.g. "top" and "_top")
  for (const baseAnchor of baseGlyph.anchors) {
    const match = markGlyph.anchors.find(
      (ma) => ma.name.replace(/^_/, '').toLowerCase() === baseAnchor.name.toLowerCase(),
    );
    if (match) {
      return {
        baseAnchor,
        markAnchor: match,
        deltaX: baseAnchor.x - match.x,
        deltaY: baseAnchor.y - match.y,
      };
    }
  }

  return null;
}

/**
 * Recomputes linked side bearings cleanly when Advance Width, LSB, or RSB is edited in the table.
 */
export function updateGlyphHorizontalMetric(
  glyph: GlyphDefinition,
  field: 'advanceWidth' | 'leftSideBearing' | 'rightSideBearing',
  rawValue: number,
  glyphsById?: ReadonlyMap<string, GlyphDefinition>,
) {
  const rounded = field === 'advanceWidth' ? Math.max(0, Math.round(rawValue)) : Math.round(rawValue);
  const bounds = computeCompositeBounds(glyph, glyphsById);
  const next = { ...glyph.metrics };

  if (field === 'advanceWidth') {
    next.advanceWidth = rounded;
    if (bounds) {
      next.rightSideBearing = Math.round(rounded - bounds.maxX);
    }
  } else if (field === 'leftSideBearing') {
    next.leftSideBearing = rounded;
    if (glyph.asset && bounds) {
      const deltaX = rounded - bounds.minX;
      next.offsetX = Number((glyph.metrics.offsetX + deltaX).toFixed(2));
      next.rightSideBearing = calculateRightSideBearing(next.advanceWidth, rounded, bounds.width);
    }
  } else if (field === 'rightSideBearing') {
    next.rightSideBearing = rounded;
    if (bounds) {
      next.advanceWidth = Math.max(
        0,
        Math.round(next.leftSideBearing + bounds.width + rounded),
      );
    }
  }

  return next;
}
