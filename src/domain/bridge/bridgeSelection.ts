import { ARABIC_CORE_ROOT_SPECS, isCoreArabicRootGlyph } from '../arabicRootBuilder';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../componentResolver';
import type { FontProject, GlyphCategory, GlyphDefinition } from '../types';
import type { BridgeScope } from './bridgeTypes';

export interface BridgeSelectionParams {
  scope: BridgeScope;
  category?: GlyphCategory;
  customGlyphIds?: string[];
}

const CUSTOM_SELECTION_STORAGE_PREFIX = 'maharif_bridge_custom_selection_v1:';

/**
 * Selects the ordered glyph slots included in an Adobe Illustrator kit or Universal SVG Sheet.
 */
export function selectGlyphsForBridge(
  project: FontProject,
  params: BridgeSelectionParams,
): GlyphDefinition[] {
  const { scope, category, customGlyphIds } = params;

  if (scope === 'roots_18') {
    const roots = project.glyphs.filter((g) => isCoreArabicRootGlyph(g));
    return roots.length > 0 ? roots : project.glyphs.slice(0, 58);
  }

  if (scope === 'drawn_only') {
    const lookup = buildGlyphLookupMap(project.glyphs);
    return project.glyphs.filter((g) => glyphHasResolvedArtwork(g, lookup));
  }

  if (scope === 'category' && category) {
    return project.glyphs.filter((g) => g.category === category);
  }

  if (scope === 'custom') {
    if (!customGlyphIds || customGlyphIds.length === 0) return [];
    const allowed = new Set(customGlyphIds);
    return project.glyphs.filter((g) => allowed.has(g.id));
  }

  return project.glyphs;
}

export function countBridgeScopeGlyphs(
  project: FontProject,
  category?: GlyphCategory,
): Record<Exclude<BridgeScope, 'custom'>, number> {
  const lookup = buildGlyphLookupMap(project.glyphs);
  return {
    roots_18: project.glyphs.filter((g) => isCoreArabicRootGlyph(g)).length,
    full_inventory: project.glyphs.length,
    drawn_only: project.glyphs.filter((g) => glyphHasResolvedArtwork(g, lookup)).length,
    category: category
      ? project.glyphs.filter((g) => g.category === category).length
      : project.glyphs.length,
  };
}

/**
 * Returns all glyph IDs belonging to a core Arabic root family (all root forms + derived siblings).
 */
export function getArabicFamilyGlyphIds(project: FontProject, rootKey: string): string[] {
  const spec = ARABIC_CORE_ROOT_SPECS.find((s) => s.rootKey === rootKey);
  if (!spec) return [];
  const names = new Set<string>();
  for (const suffix of spec.forms) {
    names.add(`${spec.rootKey}${suffix}`);
    const targets = spec.derivedSiblingsBySuffix[suffix] ?? [];
    for (const t of targets) names.add(t);
  }
  return project.glyphs.filter((g) => names.has(g.productionName)).map((g) => g.id);
}

/**
 * Returns the list of Arabic family quick-filter presets that exist in the project.
 */
export function getAvailableArabicFamilyPresets(
  project: FontProject,
): Array<{ rootKey: string; labelEn: string; labelAr: string; sampleChar: string; glyphIds: string[] }> {
  return ARABIC_CORE_ROOT_SPECS.map((spec) => ({
    rootKey: spec.rootKey,
    labelEn: spec.labelEn,
    labelAr: spec.labelAr,
    sampleChar: spec.sampleChar,
    glyphIds: getArabicFamilyGlyphIds(project, spec.rootKey),
  })).filter((p) => p.glyphIds.length > 0);
}

/**
 * Loads the last saved custom bridge glyph selection for a project from localStorage.
 */
export function loadCustomBridgeGlyphIds(projectId: string): string[] {
  if (typeof localStorage === 'undefined' || !projectId) return [];
  try {
    const raw = localStorage.getItem(`${CUSTOM_SELECTION_STORAGE_PREFIX}${projectId}`);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string');
  } catch {
    return [];
  }
}

/**
 * Saves custom bridge glyph selection per project to localStorage.
 */
export function saveCustomBridgeGlyphIds(projectId: string, glyphIds: string[]): void {
  if (typeof localStorage === 'undefined' || !projectId) return;
  try {
    localStorage.setItem(
      `${CUSTOM_SELECTION_STORAGE_PREFIX}${projectId}`,
      JSON.stringify(Array.from(new Set(glyphIds))),
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
