import type { FontProject, GlyphDefinition, NavigationSection } from './types';

export interface ContextMenuTargetLike {
  tagName?: string;
  type?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
  parentElement?: ContextMenuTargetLike | null;
}

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

function isEditableTargetElement(el: ContextMenuTargetLike | null | undefined): boolean {
  if (!el) return false;

  if (el.isContentEditable) return true;

  const contentEditableAttr = el.getAttribute?.('contenteditable');
  if (contentEditableAttr === '' || contentEditableAttr === 'true') {
    return true;
  }

  const tag = (el.tagName ?? '').toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const inputType = (el.type ?? el.getAttribute?.('type') ?? 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(inputType);
  }

  if (typeof el.closest === 'function') {
    if (el.closest('textarea, [contenteditable="true"], [contenteditable=""]')) {
      return true;
    }
  }

  return false;
}

/**
 * Determines whether the global app-wide custom context menu should intercept
 * a right-click event.
 *
 * Returns `false` if:
 * - A more specific context menu already handled the event (`defaultPrevented`), or
 * - The user right-clicked inside an active text editing input (`<input>`, `<textarea>`, `contenteditable`),
 *   so native Cut/Copy/Paste/Spellcheck remains intact while typing.
 *
 * Returns `true` for all other application chrome, panels, headers, cards, and blank surfaces.
 */
export function shouldInterceptGlobalContextMenu(params: {
  defaultPrevented: boolean;
  target: ContextMenuTargetLike | null | undefined;
}): boolean {
  if (params.defaultPrevented) return false;

  let node: ContextMenuTargetLike | null | undefined = params.target;
  let depth = 0;
  while (node && depth < 16) {
    if (isEditableTargetElement(node)) {
      return false;
    }
    node = node.parentElement ?? null;
    depth += 1;
  }

  return true;
}

export function normalizeNavigationSection(section: NavigationSection): NavigationSection {
  if (section === 'kerning') return 'metrics';
  if (section === 'shaping') return 'preview';
  if (section === 'validation') return 'build';
  return section;
}

/**
 * Resolves the most relevant "Last Opened Workspace Tab" glyph to jump back to
 * from anywhere in the application.
 */
export function resolveLastWorkspaceTabGlyph(params: {
  project: FontProject | null;
  lastWorkspaceGlyphId: string | null;
  selectedGlyphId: string | null;
  openGlyphIds: string[];
}): GlyphDefinition | null {
  const { project, lastWorkspaceGlyphId, selectedGlyphId, openGlyphIds } = params;
  if (!project || project.glyphs.length === 0) return null;

  const byId = new Map<string, GlyphDefinition>();
  for (const glyph of project.glyphs) {
    byId.set(glyph.id, glyph);
  }

  if (lastWorkspaceGlyphId) {
    const found = byId.get(lastWorkspaceGlyphId);
    if (found) return found;
  }

  if (selectedGlyphId) {
    const found = byId.get(selectedGlyphId);
    if (found) return found;
  }

  for (let i = openGlyphIds.length - 1; i >= 0; i -= 1) {
    const found = byId.get(openGlyphIds[i]);
    if (found) return found;
  }

  return null;
}

/**
 * Resolves the ordered list of open workspace glyph tabs to display inside
 * the global context menu's "Open Workspace Tabs" submenu.
 */
export function resolveOpenWorkspaceTabsForMenu(params: {
  project: FontProject | null;
  openGlyphIds: string[];
  activeGlyphId: string | null;
  maxVisible?: number;
}): GlyphDefinition[] {
  const { project, openGlyphIds, activeGlyphId, maxVisible = 12 } = params;
  if (!project || openGlyphIds.length === 0 || maxVisible <= 0) return [];

  const byId = new Map<string, GlyphDefinition>();
  for (const glyph of project.glyphs) {
    byId.set(glyph.id, glyph);
  }

  const seen = new Set<string>();
  const resolved: GlyphDefinition[] = [];
  for (const id of openGlyphIds) {
    if (seen.has(id)) continue;
    const glyph = byId.get(id);
    if (!glyph) continue;
    seen.add(id);
    resolved.push(glyph);
  }

  if (resolved.length <= maxVisible) {
    return resolved;
  }

  const sliced = resolved.slice(0, maxVisible);
  if (activeGlyphId && !sliced.some((g) => g.id === activeGlyphId)) {
    const activeGlyph = byId.get(activeGlyphId);
    if (activeGlyph) {
      sliced[sliced.length - 1] = activeGlyph;
    }
  }
  return sliced;
}
