import { glyphHasResolvedArtwork } from './componentResolver';
import { getInventoryCategoryTab, type InventoryCategoryTab } from './stylisticAlternates';
import type { GlyphDefinition } from './types';

export type InventoryQuickFilterId =
  | 'all'
  | 'drawn'
  | 'missing'
  | 'joining_forms'
  | 'diacritics'
  | 'alternates';

export interface InventoryQuickFilterSpec {
  id: InventoryQuickFilterId;
  labelEn: string;
  labelAr: string;
}

export const INVENTORY_QUICK_FILTERS: ReadonlyArray<InventoryQuickFilterSpec> = [
  { id: 'all', labelEn: 'All', labelAr: 'الكل' },
  { id: 'drawn', labelEn: 'Drawn', labelAr: 'مرسوم' },
  { id: 'missing', labelEn: 'Missing', labelAr: 'ناقص' },
  { id: 'joining_forms', labelEn: 'Positional Forms', labelAr: 'أشكال الاتصال' },
  { id: 'diacritics', labelEn: 'Marks', labelAr: 'التشكيل' },
  { id: 'alternates', labelEn: 'Alternates', labelAr: 'البدائل' },
];

export const EXTRA_INVENTORY_CATEGORIES: ReadonlyArray<Exclude<InventoryCategoryTab, 'all'>> = [
  'arabic_letters',
  'hamza_forms',
  'numerals',
  'punctuation',
  'ligatures',
  'latin_letters',
  'ornaments',
  'symbols',
];

export type InventoryCellVisualTier =
  | 'ready'
  | 'composite'
  | 'drawn'
  | 'review'
  | 'invalid'
  | 'empty';

/**
 * Classifies a glyph cell into a single high-contrast visual tier so designers
 * can distinguish Ready, Drawn, Linked Composite, Review, Invalid, and Empty slots
 * in under one second while scanning the Inventory grid.
 */
export function classifyInventoryCellVisualTier(
  glyph: GlyphDefinition,
  hasResolvedArtwork: boolean,
): InventoryCellVisualTier {
  if (glyph.status === 'invalid') return 'invalid';
  if (!hasResolvedArtwork) return 'empty';
  if (glyph.status === 'needs_review') return 'review';
  const hasOwnOutline = Boolean(glyph.asset);
  const hasComponents = (glyph.components?.length ?? 0) > 0;
  if (!hasOwnOutline && hasComponents) return 'composite';
  if (glyph.status === 'ready') return 'ready';
  return 'drawn';
}

export function isPositionalJoiningGlyph(glyph: GlyphDefinition): boolean {
  return (
    glyph.category === 'arabic_letters' &&
    (glyph.form === 'initial' || glyph.form === 'medial' || glyph.form === 'final')
  );
}

export function matchesInventoryQuickFilter(
  glyph: GlyphDefinition,
  quickFilter: InventoryQuickFilterId,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
): boolean {
  switch (quickFilter) {
    case 'all':
      return true;
    case 'drawn':
      return glyphHasResolvedArtwork(glyph, glyphsById);
    case 'missing':
      return !glyphHasResolvedArtwork(glyph, glyphsById);
    case 'joining_forms':
      return isPositionalJoiningGlyph(glyph);
    case 'diacritics':
      return getInventoryCategoryTab(glyph) === 'diacritics';
    case 'alternates':
      return getInventoryCategoryTab(glyph) === 'alternates';
    default:
      return true;
  }
}

export function computeInventoryQuickFilterCounts(
  glyphs: readonly GlyphDefinition[],
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
): Record<InventoryQuickFilterId, number> {
  const counts: Record<InventoryQuickFilterId, number> = {
    all: glyphs.length,
    drawn: 0,
    missing: 0,
    joining_forms: 0,
    diacritics: 0,
    alternates: 0,
  };

  for (const glyph of glyphs) {
    const hasArt = glyphHasResolvedArtwork(glyph, glyphsById);
    if (hasArt) {
      counts.drawn += 1;
    } else {
      counts.missing += 1;
    }
    if (isPositionalJoiningGlyph(glyph)) {
      counts.joining_forms += 1;
    }
    const tab = getInventoryCategoryTab(glyph);
    if (tab === 'diacritics') counts.diacritics += 1;
    if (tab === 'alternates') counts.alternates += 1;
  }

  return counts;
}

/**
 * Formats a concise, human-friendly last-updated timestamp for project cards
 * in both English and Arabic locales.
 */
export function formatProjectUpdatedLabel(
  isoTimestamp: string,
  locale: 'en' | 'ar',
  nowMs: number = Date.now(),
): string {
  const parsed = Date.parse(isoTimestamp);
  if (!Number.isFinite(parsed)) {
    return locale === 'ar' ? 'غير محدد' : 'Unknown';
  }

  const diffMs = Math.max(0, nowMs - parsed);
  const diffMins = Math.floor(diffMs / 60_000);
  const diffHours = Math.floor(diffMs / 3_600_000);
  const diffDays = Math.floor(diffMs / 86_400_000);

  if (diffMins < 1) {
    return locale === 'ar' ? 'الآن' : 'Just now';
  }
  if (diffMins < 60) {
    return locale === 'ar' ? `منذ ${diffMins} د` : `${diffMins}m ago`;
  }
  if (diffHours < 24) {
    return locale === 'ar' ? `منذ ${diffHours} س` : `${diffHours}h ago`;
  }
  if (diffDays === 1) {
    return locale === 'ar' ? 'أمس' : 'Yesterday';
  }
  if (diffDays < 7) {
    return locale === 'ar' ? `منذ ${diffDays} أيام` : `${diffDays}d ago`;
  }

  const date = new Date(parsed);
  return date.toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US', {
    month: 'short',
    day: 'numeric',
  });
}
