import { getExportableGlyphPathData } from '../glyphLayers';
import type { BoundingBox, GlyphDefinition } from '../types';

export const MAX_COMPONENT_DEPTH = 8;
export const SMART_DOT_COMP_PREFIX = 'comp_smartdot_';

export interface ResolvedComponentLayer {
  componentId: string;
  sourceGlyphId: string;
  sourceProductionName: string;
  fillRule: 'nonzero' | 'evenodd';
  pathData: string[];
  bounds: BoundingBox | null;
  locked: boolean;
  visible: boolean;
  order: number;
  brokenSource: boolean;
  cycleBlocked: boolean;
}

export interface CompositeResolutionResult {
  /** Own outline paths already transformed into Y-up font units (`glyph.metrics`). */
  ownFontUnitPaths: string[];
  /** Own outline fillRule. */
  ownFillRule: 'nonzero' | 'evenodd';
  /** Individual component layers already transformed recursively into Y-up font units. */
  layers: ResolvedComponentLayer[];
  /** Combined Y-up font-unit paths (own artwork first, then ordered component layers). */
  allFontUnitPaths: string[];
  /** True when any referenced component's source glyph is missing or empty. */
  hasBrokenSource: boolean;
  /** True when resolving encountered a cycle in the component graph. */
  hasCycle: boolean;
  /** True if any layer (own or component) uses SVG fill-rule="evenodd". */
  hasEvenOddLayer: boolean;
}

export function buildGlyphLookupMap(
  glyphs: readonly GlyphDefinition[],
): Map<string, GlyphDefinition> {
  return new Map(glyphs.map((g) => [g.id, g]));
}

export function glyphHasOwnArtwork(glyph: GlyphDefinition | null | undefined): boolean {
  return Boolean(glyph?.asset && glyph.asset.normalizedPathData.length > 0);
}

export function glyphHasComponents(glyph: GlyphDefinition | null | undefined): boolean {
  return Boolean(glyph?.components && glyph.components.length > 0);
}

/**
 * Returns true if the glyph has its own SVG artwork OR resolves at least one
 * non-empty linked component outline. When `glyphsById` is omitted, checks own artwork
 * OR presence of linked component refs.
 */
export function glyphHasResolvedArtwork(
  glyph: GlyphDefinition | null | undefined,
  glyphsById?: ReadonlyMap<string, GlyphDefinition>,
): boolean {
  if (!glyph) return false;
  if (glyphHasOwnArtwork(glyph) && getExportableGlyphPathData(glyph).length > 0) return true;
  const visibleComps = (glyph.components ?? []).filter((c) => c.visible !== false);
  if (visibleComps.length === 0) return false;
  if (!glyphsById) return true;

  const visited = new Set<string>([glyph.id]);
  const stack: Array<{ id: string; excludeSmartDots: boolean }> = visibleComps.map((c) => ({
    id: c.sourceGlyphId,
    excludeSmartDots: Boolean(c.excludeSmartDots),
  }));
  while (stack.length > 0) {
    const item = stack.pop()!;
    const visitKey = `${item.id}:${item.excludeSmartDots ? '1' : '0'}`;
    if (visited.has(visitKey) || item.id === glyph.id) continue;
    visited.add(visitKey);
    const src = glyphsById.get(item.id);
    if (!src) continue;
    if (glyphHasOwnArtwork(src) && getExportableGlyphPathData(src).length > 0) return true;
    for (const child of src.components ?? []) {
      if (child.visible === false) continue;
      if (item.excludeSmartDots && child.id.startsWith(SMART_DOT_COMP_PREFIX)) continue;
      stack.push({
        id: child.sourceGlyphId,
        excludeSmartDots: item.excludeSmartDots || Boolean(child.excludeSmartDots),
      });
    }
  }
  return false;
}

/**
 * Checks whether adding `candidateSourceGlyphId` as a component inside `targetGlyphId`
 * would introduce a direct self-reference or transitive cycle (`A -> B -> ... -> A`).
 */
export function detectComponentCycle(
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  targetGlyphId: string,
  candidateSourceGlyphId: string,
): boolean {
  if (targetGlyphId === candidateSourceGlyphId) return true;

  const visited = new Set<string>();
  const stack: string[] = [candidateSourceGlyphId];

  while (stack.length > 0) {
    const currentId = stack.pop()!;
    if (currentId === targetGlyphId) return true;
    if (visited.has(currentId)) continue;
    visited.add(currentId);

    const current = glyphsById.get(currentId);
    if (!current?.components) continue;
    for (const comp of current.components) {
      if (!visited.has(comp.sourceGlyphId)) {
        stack.push(comp.sourceGlyphId);
      }
    }
  }

  return false;
}

/**
 * Detects whether a glyph participates in any cycle already present in its component graph
 * (for example from a hand-edited JSON archive).
 */
export function glyphHasComponentCycle(
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  glyphId: string,
): boolean {
  const glyph = glyphsById.get(glyphId);
  if (!glyph?.components || glyph.components.length === 0) return false;
  return glyph.components.some((comp) =>
    detectComponentCycle(glyphsById, glyphId, comp.sourceGlyphId),
  );
}

/**
 * Returns direct dependents whose `components` list references `sourceGlyphId`.
 */
export function findComponentDependents(
  glyphs: readonly GlyphDefinition[],
  sourceGlyphId: string,
): GlyphDefinition[] {
  return glyphs.filter((g) =>
    (g.components ?? []).some((comp) => comp.sourceGlyphId === sourceGlyphId),
  );
}

/**
 * Returns all glyph IDs (direct + transitive) that depend on any ID in `sourceGlyphIds`,
 * excluding the source IDs themselves unless a transitive dependency cycles back.
 */
export function findTransitiveDependentGlyphIds(
  glyphs: readonly GlyphDefinition[],
  sourceGlyphIds: readonly string[],
): string[] {
  const reverseMap = new Map<string, string[]>();
  for (const glyph of glyphs) {
    for (const comp of glyph.components ?? []) {
      const list = reverseMap.get(comp.sourceGlyphId);
      if (list) list.push(glyph.id);
      else reverseMap.set(comp.sourceGlyphId, [glyph.id]);
    }
  }

  const visited = new Set<string>(sourceGlyphIds);
  const queue = [...sourceGlyphIds];
  const dependents: string[] = [];

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const children = reverseMap.get(currentId) ?? [];
    for (const childId of children) {
      if (visited.has(childId)) continue;
      visited.add(childId);
      dependents.push(childId);
      queue.push(childId);
    }
  }

  return dependents;
}
