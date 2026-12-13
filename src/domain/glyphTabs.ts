import type { GlyphDefinition } from './types';

export function reconcileGlyphTabs(
  tabIds: readonly string[],
  validGlyphIds: ReadonlySet<string> | readonly string[],
): string[] {
  const validSet = validGlyphIds instanceof Set ? validGlyphIds : new Set(validGlyphIds);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of tabIds) {
    if (validSet.has(id) && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

export function openGlyphTab(tabIds: readonly string[], glyphId: string): string[] {
  if (tabIds.includes(glyphId)) return [...tabIds];
  return [...tabIds, glyphId];
}

export function closeGlyphTab(
  tabIds: readonly string[],
  targetId: string,
  activeId: string | null,
): { nextTabIds: string[]; nextActiveId: string | null } {
  const idx = tabIds.indexOf(targetId);
  if (idx === -1) {
    return { nextTabIds: [...tabIds], nextActiveId: activeId };
  }
  const nextTabIds = tabIds.filter((id) => id !== targetId);
  if (activeId !== targetId) {
    return { nextTabIds, nextActiveId: activeId };
  }
  if (nextTabIds.length === 0) {
    return { nextTabIds, nextActiveId: null };
  }
  const fallbackIdx = idx < nextTabIds.length ? idx : nextTabIds.length - 1;
  return {
    nextTabIds,
    nextActiveId: nextTabIds[fallbackIdx],
  };
}

export function closeOtherGlyphTabs(
  tabIds: readonly string[],
  keepId: string,
): { nextTabIds: string[]; nextActiveId: string | null } {
  if (!tabIds.includes(keepId)) {
    return { nextTabIds: [...tabIds], nextActiveId: tabIds[0] ?? null };
  }
  return { nextTabIds: [keepId], nextActiveId: keepId };
}

export function closeTabsToRight(
  tabIds: readonly string[],
  targetId: string,
  activeId: string | null,
): { nextTabIds: string[]; nextActiveId: string | null } {
  const idx = tabIds.indexOf(targetId);
  if (idx === -1) {
    return { nextTabIds: [...tabIds], nextActiveId: activeId };
  }
  const nextTabIds = tabIds.slice(0, idx + 1);
  const nextActiveId = activeId && nextTabIds.includes(activeId) ? activeId : targetId;
  return { nextTabIds, nextActiveId };
}

export function reorderGlyphTab(
  tabIds: readonly string[],
  sourceId: string,
  targetId: string,
): string[] {
  if (sourceId === targetId) return [...tabIds];
  const fromIdx = tabIds.indexOf(sourceId);
  const toIdx = tabIds.indexOf(targetId);
  if (fromIdx === -1 || toIdx === -1) return [...tabIds];
  const next = [...tabIds];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function moveGlyphTabByOffset(
  tabIds: readonly string[],
  glyphId: string,
  offset: -1 | 1,
): string[] {
  const idx = tabIds.indexOf(glyphId);
  if (idx === -1) return [...tabIds];
  const nextIdx = idx + offset;
  if (nextIdx < 0 || nextIdx >= tabIds.length) return [...tabIds];
  const next = [...tabIds];
  [next[idx], next[nextIdx]] = [next[nextIdx], next[idx]];
  return next;
}

export function getRelatedArabicFormGlyphs(
  glyph: GlyphDefinition,
  allGlyphs: readonly GlyphDefinition[],
): GlyphDefinition[] {
  if (!glyph.baseChar) return [];
  const formOrder: Record<string, number> = {
    isolated: 0,
    initial: 1,
    medial: 2,
    final: 3,
    mark: 4,
    ligature: 5,
    alternate: 6,
    other: 7,
  };
  return allGlyphs
    .filter((g) => g.id !== glyph.id && g.baseChar === glyph.baseChar && g.category === glyph.category)
    .sort((a, b) => (formOrder[a.form] ?? 99) - (formOrder[b.form] ?? 99));
}

export function cycleGlyphTab(
  tabIds: readonly string[],
  activeId: string | null,
  delta: -1 | 1,
): string | null {
  if (tabIds.length === 0) return null;
  if (tabIds.length === 1) return tabIds[0];
  const currentIdx = activeId ? tabIds.indexOf(activeId) : -1;
  if (currentIdx === -1) {
    return delta === 1 ? tabIds[0] : tabIds[tabIds.length - 1];
  }
  const nextIdx = (currentIdx + delta + tabIds.length) % tabIds.length;
  return tabIds[nextIdx];
}

export function pushClosedTabHistory(
  closedIds: readonly string[],
  glyphIds: string | readonly string[],
  maxEntries = 20,
): string[] {
  const toPush = Array.isArray(glyphIds) ? glyphIds : [glyphIds];
  let next = [...closedIds];
  for (const id of toPush) {
    if (!id) continue;
    next = next.filter((existing) => existing !== id);
    next.push(id);
  }
  if (next.length > maxEntries) {
    next = next.slice(next.length - maxEntries);
  }
  return next;
}

export function popClosedTabHistory(
  closedIds: readonly string[],
  validGlyphIds: ReadonlySet<string> | readonly string[],
  openTabIds: readonly string[] = [],
): { glyphId: string | null; nextClosedIds: string[] } {
  const validSet = validGlyphIds instanceof Set ? validGlyphIds : new Set(validGlyphIds);
  const openSet = new Set(openTabIds);
  const remaining = [...closedIds];
  while (remaining.length > 0) {
    const candidate = remaining.pop()!;
    if (validSet.has(candidate) && !openSet.has(candidate)) {
      return { glyphId: candidate, nextClosedIds: remaining };
    }
  }
  return { glyphId: null, nextClosedIds: [] };
}

export function stepGlyphInProject(
  glyphs: readonly GlyphDefinition[],
  currentGlyphId: string | null,
  delta: -1 | 1,
): string | null {
  if (glyphs.length === 0) return null;
  if (glyphs.length === 1) return glyphs[0].id;
  const idx = currentGlyphId ? glyphs.findIndex((g) => g.id === currentGlyphId) : -1;
  if (idx < 0) return delta === 1 ? glyphs[0].id : glyphs[glyphs.length - 1].id;
  const nextIdx = (idx + delta + glyphs.length) % glyphs.length;
  return glyphs[nextIdx].id;
}
