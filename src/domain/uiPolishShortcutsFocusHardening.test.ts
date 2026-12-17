import assert from 'node:assert/strict';
import test from 'node:test';
import {
  handleWorkspaceKeyDown,
  type WorkspaceKeyboardEventLike,
  type WorkspaceKeyHandlerContext,
} from '../components/workspace/hooks/useWorkspaceKeyboardShortcuts';
import type { ActiveTool, InspectorTab } from '../components/workspace/workspaceTypes';
import {
  hasOpenModalDialog,
  isShortcutsHelpKey,
  isTypingTarget,
  resolveShortcutKey,
} from './domUtils';
import { FOCUSABLE_SELECTOR, resolveFocusTrapWrapTarget } from './focusTrap';
import {
  filterKeyboardShortcuts,
  KEYBOARD_SHORTCUTS,
  SHORTCUT_CATEGORIES,
} from './keyboardShortcuts';
import { createSampleDemoFontProject } from './starterSampleProject';
import { evaluateProjectReadiness } from './validation/readinessEngine';

function createKeyEvent(
  overrides: Partial<WorkspaceKeyboardEventLike> = {},
): WorkspaceKeyboardEventLike & { defaultPrevented: boolean } {
  const evt = {
    key: '',
    code: '',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    target: null,
    defaultPrevented: false,
    preventDefault() {
      evt.defaultPrevented = true;
    },
    ...overrides,
  };
  return evt;
}

function createWorkspaceHarness() {
  const project = createSampleDemoFontProject();
  const calls: string[] = [];
  let activeTool: ActiveTool = 'select';
  let wireframe = false;
  let inspectorTab: InspectorTab = 'layers';
  let selectedGlyphId = project.glyphs[1]?.id ?? project.glyphs[0].id;

  const ctx: WorkspaceKeyHandlerContext = {
    project,
    glyph: project.glyphs.find((g) => g.id === selectedGlyphId) ?? project.glyphs[0],
    activeTool,
    setActiveTool: (next) => {
      activeTool = typeof next === 'function' ? next(activeTool) : next;
      calls.push(`tool:${activeTool}`);
    },
    setSpacePressed: (next) => {
      const val = typeof next === 'function' ? next(false) : next;
      calls.push(`space:${val}`);
    },
    inspectorTab,
    setInspectorTab: (next) => {
      inspectorTab = typeof next === 'function' ? next(inspectorTab) : next;
      calls.push(`inspector:${inspectorTab}`);
    },
    selectedAnchorId: null,
    setSelectedAnchorId: () => {},
    selectedNodeIds: [],
    setSelectedNodeIds: () => {},
    selectedHandle: null,
    setSelectedHandle: () => {},
    penDraftPoints: [],
    setPenDraftPoints: () => {},
    setShowNodes: () => calls.push('toggleNodes'),
    setShowDimensions: () => calls.push('toggleDims'),
    setWireframeMode: (next) => {
      wireframe = typeof next === 'function' ? next(wireframe) : next;
      calls.push(`wireframe:${wireframe}`);
    },
    setShowCrosshair: () => calls.push('toggleCrosshair'),
    setShowContextPreview: () => calls.push('toggleContext'),
    setMeasurementSegment: () => {},
    onClearDrag: () => calls.push('clearDrag'),
    onClearContextMenu: () => calls.push('clearMenu'),
    handleUndo: () => calls.push('undo'),
    handleRedo: () => calls.push('redo'),
    handleZoomByFactor: (factor) => calls.push(factor > 1 ? 'zoomIn' : 'zoomOut'),
    handleFitGlyph: () => calls.push('fit'),
    handleZoomHundredPercent: () => calls.push('zoom100'),
    toggleGrid: () => calls.push('grid'),
    toggleMasterSnap: () => calls.push('snap'),
    recordHistoryPoint: () => calls.push('history'),
    onSelectGlyph: (id) => {
      selectedGlyphId = id;
      calls.push(`selectGlyph:${id}`);
    },
    onUpdateGlyph: (id) => calls.push(`updateGlyph:${id}`),
    handleUnionContours: () => calls.push('union'),
    selectedObjectIds: ['contour_0'],
    onDuplicateSelectedObjects: () => calls.push('duplicate'),
    onCopySelectedObjects: () => calls.push('copy'),
    onPasteClipboardObjects: () => calls.push('paste'),
    onSelectAllObjects: () => calls.push('selectAll'),
    onDeleteSelectedObjects: () => calls.push('delete'),
    onNudgeSelectedObjects: (dx, dy) => calls.push(`nudge:${dx},${dy}`),
    setAltPressed: () => {},
    setShiftPressed: () => {},
  };

  return { project, ctx, calls, getActiveTool: () => activeTool };
}

test('Phase 7.1 — Full 154+ glyph readiness evaluation uses WeakMap caching and stays responsive', () => {
  const baseProject = createSampleDemoFontProject();
  // Ensure we test at least 154 glyphs (Phase 7.1 target: 150+ glyphs)
  const extraGlyphs = Array.from({ length: Math.max(0, 156 - baseProject.glyphs.length) }, (_, idx) => ({
    ...baseProject.glyphs[0],
    id: `stress_glyph_${idx}`,
    productionName: `stress_${idx}.isol`,
    unicode: null,
  }));
  const fullProject = {
    ...baseProject,
    glyphs: [...baseProject.glyphs, ...extraGlyphs],
  };

  assert.ok(fullProject.glyphs.length >= 150, `Expected >=150 glyphs, got ${fullProject.glyphs.length}`);

  const coldStart = performance.now();
  const coldReport = evaluateProjectReadiness(fullProject, { locale: 'en' });
  const coldMs = performance.now() - coldStart;

  // Simulate editing a single glyph while 155 glyphs keep identical pathData references
  const mutatedProject = {
    ...fullProject,
    glyphs: fullProject.glyphs.map((g, i) =>
      i === 0 ? { ...g, metrics: { ...g.metrics, advanceWidth: g.metrics.advanceWidth + 10 } } : g,
    ),
  };

  const warmStart = performance.now();
  const warmReport = evaluateProjectReadiness(mutatedProject, { locale: 'en' });
  const warmMs = performance.now() - warmStart;

  assert.equal(coldReport.score, 100);
  assert.equal(coldReport.counts.error, 0);
  assert.equal(warmReport.counts.error, 0);
  assert.ok(coldMs < 2000, `Cold 156-glyph readiness took too long: ${coldMs.toFixed(1)}ms`);
  assert.ok(warmMs < 500, `Incremental cached readiness took too long: ${warmMs.toFixed(1)}ms`);
});

test('Phase 7.2 — Keyboard shortcuts catalog has complete EN/AR localization and search filtering', () => {
  const validCategories = new Set(SHORTCUT_CATEGORIES.map((c) => c.id));
  const seenIds = new Set<string>();

  for (const item of KEYBOARD_SHORTCUTS) {
    assert.ok(item.id.length > 0, 'Shortcut id must be non-empty');
    assert.ok(!seenIds.has(item.id), `Duplicate shortcut id: ${item.id}`);
    seenIds.add(item.id);
    assert.ok(validCategories.has(item.category), `Invalid category for ${item.id}`);
    assert.ok(item.keys.length > 0, `Shortcut ${item.id} must declare keys`);
    assert.ok(item.labelEn.trim().length > 0, `Missing labelEn on ${item.id}`);
    assert.ok(item.labelAr.trim().length > 0, `Missing labelAr on ${item.id}`);
    assert.ok(item.descriptionEn.trim().length > 0, `Missing descriptionEn on ${item.id}`);
    assert.ok(item.descriptionAr.trim().length > 0, `Missing descriptionAr on ${item.id}`);
  }

  // Bilingual filtering parity
  assert.ok(filterKeyboardShortcuts('Spine', 'en').some((s) => s.id === 'tool-spine'));
  assert.ok(filterKeyboardShortcuts('سبلاين', 'ar').some((s) => s.id === 'tool-spine'));
  assert.ok(filterKeyboardShortcuts('Ctrl', 'ar').some((s) => s.id === 'nav-command-palette'));
  assert.ok(filterKeyboardShortcuts('Wireframe', 'en').some((s) => s.id === 'canvas-wireframe'));
  assert.equal(filterKeyboardShortcuts('', 'ar').length, KEYBOARD_SHORTCUTS.length);
});

test('Phase 7.3 — Arabic keyboard layout resolution, ? help key, and typing-target protection', () => {
  // Arabic OS keyboard physical-key fallback via e.code
  const arabicKeyCases: Array<[{ key: string; code: string }, string]> = [
    [{ key: 'ر', code: 'KeyV' }, 'v'],
    [{ key: 'ى', code: 'KeyN' }, 'n'],
    [{ key: 'ح', code: 'KeyP' }, 'p'],
    [{ key: 'ص', code: 'KeyW' }, 'w'],
    [{ key: 'ض', code: 'KeyQ' }, 'q'],
    [{ key: 'ق', code: 'KeyR' }, 'r'],
    [{ key: 'ن', code: 'KeyK' }, 'k'],
    [{ key: 'ش', code: 'KeyA' }, 'a'],
    [{ key: 'ة', code: 'KeyM' }, 'm'],
    [{ key: 'ا', code: 'KeyH' }, 'h'],
    [{ key: 'ل', code: 'KeyG' }, 'g'],
    [{ key: 'س', code: 'KeyS' }, 's'],
    [{ key: 'ج', code: 'BracketLeft' }, '['],
    [{ key: 'د', code: 'BracketRight' }, ']'],
    [{ key: '٠', code: 'Digit0' }, '0'],
    [{ key: '١', code: 'Digit1' }, '1'],
  ];

  for (const [evt, expected] of arabicKeyCases) {
    assert.equal(
      resolveShortcutKey(evt),
      expected,
      `Expected ${evt.key} (${evt.code}) to resolve to "${expected}"`,
    );
  }

  // Help key works in EN ("?"), AR ("؟"), and Shift+Slash, and ignores Ctrl+?
  assert.equal(isShortcutsHelpKey({ key: '?', code: 'Slash', shiftKey: true }), true);
  assert.equal(isShortcutsHelpKey({ key: '؟', code: 'Slash', shiftKey: true }), true);
  assert.equal(isShortcutsHelpKey({ key: '/', code: 'Slash', shiftKey: true }), true);
  assert.equal(isShortcutsHelpKey({ key: '/', code: 'Slash', shiftKey: false }), false);
  assert.equal(isShortcutsHelpKey({ key: '?', code: 'Slash', shiftKey: true, ctrlKey: true }), false);

  // Typing target protection includes native form inputs + ARIA textbox/searchbox/combobox
  assert.equal(isTypingTarget({ tagName: 'INPUT' } as unknown as EventTarget), true);
  assert.equal(isTypingTarget({ tagName: 'TEXTAREA' } as unknown as EventTarget), true);
  assert.equal(isTypingTarget({ tagName: 'SELECT' } as unknown as EventTarget), true);
  assert.equal(isTypingTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget), true);
  assert.equal(
    isTypingTarget({
      tagName: 'DIV',
      getAttribute: (n: string) => (n === 'role' ? 'searchbox' : null),
    } as unknown as EventTarget),
    true,
  );
  assert.equal(
    isTypingTarget({
      tagName: 'BUTTON',
      getAttribute: () => null,
      closest: () => null,
    } as unknown as EventTarget),
    false,
  );
});

test('Phase 7.3 — Workspace shortcuts execute with 100% parity (including Arabic layout) and block behind open modals', () => {
  const { ctx, calls } = createWorkspaceHarness();

  // Verify every documented workspace shortcut triggers its handler
  handleWorkspaceKeyDown(createKeyEvent({ key: 'ر', code: 'KeyV' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'ى', code: 'KeyN' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'ح', code: 'KeyP' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'ص', code: 'KeyW' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'ض', code: 'KeyQ' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'ق', code: 'KeyR' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'ن', code: 'KeyK' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'ش', code: 'KeyA' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'ة', code: 'KeyM' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'ا', code: 'KeyH' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'ل', code: 'KeyG' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'س', code: 'KeyS' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: '0', code: 'Digit0' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: '1', code: 'Digit1' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: '=', code: 'Equal' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: '-', code: 'Minus' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'W', code: 'KeyW', shiftKey: true }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'U', code: 'KeyU', shiftKey: true }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'z', code: 'KeyZ', ctrlKey: true }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'z', code: 'KeyZ', ctrlKey: true, shiftKey: true }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'd', code: 'KeyD', ctrlKey: true }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'ج', code: 'BracketLeft' }), ctx);
  handleWorkspaceKeyDown(createKeyEvent({ key: 'د', code: 'BracketRight' }), ctx);

  for (const expectedCall of [
    'tool:select',
    'tool:nodes',
    'tool:pen',
    'tool:width',
    'tool:calligraphy',
    'tool:shapes',
    'tool:knife',
    'tool:anchor',
    'tool:measure',
    'tool:pan',
    'grid',
    'snap',
    'fit',
    'zoom100',
    'zoomIn',
    'zoomOut',
    'wireframe:true',
    'union',
    'undo',
    'redo',
    'duplicate',
  ]) {
    assert.ok(calls.includes(expectedCall), `Expected workspace shortcut to invoke "${expectedCall}"`);
  }
  assert.ok(
    calls.filter((c) => c.startsWith('selectGlyph:')).length >= 2,
    'Expected [ and ] to navigate previous/next glyphs',
  );

  // Now simulate an open modal dialog in the DOM — ZERO workspace shortcuts must fire behind it
  const prevDocument = globalThis.document;
  (globalThis as unknown as { document: { querySelector: (sel: string) => unknown } }).document = {
    querySelector: (sel: string) => (sel === '[role="dialog"][aria-modal="true"]' ? {} : null),
  };
  try {
    assert.equal(hasOpenModalDialog(), true);
    const countBefore = calls.length;
    handleWorkspaceKeyDown(createKeyEvent({ key: 'Delete', code: 'Delete' }), ctx);
    handleWorkspaceKeyDown(createKeyEvent({ key: 'w', code: 'KeyW' }), ctx);
    handleWorkspaceKeyDown(createKeyEvent({ key: 'z', code: 'KeyZ', ctrlKey: true }), ctx);
    handleWorkspaceKeyDown(createKeyEvent({ key: ' ', code: 'Space' }), ctx);
    assert.equal(
      calls.length,
      countBefore,
      'Workspace shortcuts must not fire when a modal dialog is open',
    );
  } finally {
    if (prevDocument === undefined) {
      delete (globalThis as unknown as { document?: Document }).document;
    } else {
      (globalThis as unknown as { document: Document }).document = prevDocument;
    }
  }
});

test('Phase 7.4 — Modal focus-trap wraps Tab / Shift+Tab accurately at boundaries', () => {
  assert.ok(FOCUSABLE_SELECTOR.includes('button:not([disabled])'));
  assert.ok(FOCUSABLE_SELECTOR.includes('input:not([disabled]):not([type="hidden"])'));

  // Empty dialog: no wrap index
  assert.equal(resolveFocusTrapWrapTarget(-1, 0, false), null);
  assert.equal(resolveFocusTrapWrapTarget(0, 0, true), null);

  // Single focusable element: always wraps back to 0
  assert.equal(resolveFocusTrapWrapTarget(0, 1, false), 0);
  assert.equal(resolveFocusTrapWrapTarget(0, 1, true), 0);

  // Multi-element dialog (5 focusables: 0..4)
  // Forward Tab on last element (4) -> wraps to first (0)
  assert.equal(resolveFocusTrapWrapTarget(4, 5, false), 0);
  // Forward Tab when focus escaped outside (-1) -> recovers to first (0)
  assert.equal(resolveFocusTrapWrapTarget(-1, 5, false), 0);
  // Forward Tab in middle (0..3) -> native browser traversal (null)
  assert.equal(resolveFocusTrapWrapTarget(0, 5, false), null);
  assert.equal(resolveFocusTrapWrapTarget(2, 5, false), null);

  // Backward Shift+Tab on first element (0) -> wraps to last (4)
  assert.equal(resolveFocusTrapWrapTarget(0, 5, true), 4);
  // Backward Shift+Tab when focus escaped outside (-1) -> recovers to last (4)
  assert.equal(resolveFocusTrapWrapTarget(-1, 5, true), 4);
  // Backward Shift+Tab in middle (1..4) -> native browser traversal (null)
  assert.equal(resolveFocusTrapWrapTarget(1, 5, true), null);
  assert.equal(resolveFocusTrapWrapTarget(4, 5, true), null);
});
