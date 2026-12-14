import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeNavigationSection,
  resolveLastWorkspaceTabGlyph,
  resolveOpenWorkspaceTabsForMenu,
  shouldInterceptGlobalContextMenu,
} from './appContextMenuModel';
import type { FontProject, GlyphDefinition } from './types';

function makeGlyph(id: string, productionName: string): GlyphDefinition {
  return {
    id,
    productionName,
    arabicName: productionName,
    transliteration: productionName,
    form: 'isolated',
    category: 'letter',
    unicode: null,
    referenceDisplay: 'ب',
    status: 'empty',
    metrics: { advanceWidth: 600, lsb: 40 },
    anchors: [],
    notes: '',
  } as unknown as GlyphDefinition;
}

function makeProject(glyphs: GlyphDefinition[]): FontProject {
  return {
    id: 'proj_1',
    glyphs,
  } as unknown as FontProject;
}

test('shouldInterceptGlobalContextMenu skips already handled events', () => {
  assert.equal(
    shouldInterceptGlobalContextMenu({
      defaultPrevented: true,
      target: { tagName: 'DIV' },
    }),
    false,
  );
});

test('shouldInterceptGlobalContextMenu preserves native menu in editable text inputs', () => {
  assert.equal(
    shouldInterceptGlobalContextMenu({
      defaultPrevented: false,
      target: { tagName: 'INPUT', type: 'text' },
    }),
    false,
  );
  assert.equal(
    shouldInterceptGlobalContextMenu({
      defaultPrevented: false,
      target: { tagName: 'INPUT', type: 'number' },
    }),
    false,
  );
  assert.equal(
    shouldInterceptGlobalContextMenu({
      defaultPrevented: false,
      target: { tagName: 'TEXTAREA' },
    }),
    false,
  );
  assert.equal(
    shouldInterceptGlobalContextMenu({
      defaultPrevented: false,
      target: { tagName: 'DIV', isContentEditable: true },
    }),
    false,
  );
  assert.equal(
    shouldInterceptGlobalContextMenu({
      defaultPrevented: false,
      target: {
        tagName: 'SPAN',
        parentElement: { tagName: 'DIV', getAttribute: (k) => (k === 'contenteditable' ? 'true' : null) },
      },
    }),
    false,
  );
});

test('shouldInterceptGlobalContextMenu intercepts app chrome and non-text inputs', () => {
  assert.equal(
    shouldInterceptGlobalContextMenu({
      defaultPrevented: false,
      target: { tagName: 'HEADER' },
    }),
    true,
  );
  assert.equal(
    shouldInterceptGlobalContextMenu({
      defaultPrevented: false,
      target: { tagName: 'BUTTON' },
    }),
    true,
  );
  assert.equal(
    shouldInterceptGlobalContextMenu({
      defaultPrevented: false,
      target: { tagName: 'INPUT', type: 'checkbox' },
    }),
    true,
  );
  assert.equal(
    shouldInterceptGlobalContextMenu({
      defaultPrevented: false,
      target: { tagName: 'INPUT', type: 'range' },
    }),
    true,
  );
});

test('resolveLastWorkspaceTabGlyph prioritizes lastWorkspaceGlyphId, then selected, then last open tab', () => {
  const g1 = makeGlyph('g1', 'alef');
  const g2 = makeGlyph('g2', 'beh');
  const g3 = makeGlyph('g3', 'teh');
  const project = makeProject([g1, g2, g3]);

  assert.equal(
    resolveLastWorkspaceTabGlyph({
      project,
      lastWorkspaceGlyphId: 'g2',
      selectedGlyphId: 'g1',
      openGlyphIds: ['g1', 'g3'],
    })?.id,
    'g2',
  );

  assert.equal(
    resolveLastWorkspaceTabGlyph({
      project,
      lastWorkspaceGlyphId: 'deleted_id',
      selectedGlyphId: 'g1',
      openGlyphIds: ['g3'],
    })?.id,
    'g1',
  );

  assert.equal(
    resolveLastWorkspaceTabGlyph({
      project,
      lastWorkspaceGlyphId: null,
      selectedGlyphId: null,
      openGlyphIds: ['g1', 'g3'],
    })?.id,
    'g3',
  );

  assert.equal(
    resolveLastWorkspaceTabGlyph({
      project: null,
      lastWorkspaceGlyphId: 'g2',
      selectedGlyphId: 'g1',
      openGlyphIds: ['g1'],
    }),
    null,
  );
});

test('resolveOpenWorkspaceTabsForMenu deduplicates and keeps active glyph visible when capped', () => {
  const glyphs = [
    makeGlyph('g1', 'alef'),
    makeGlyph('g2', 'beh'),
    makeGlyph('g3', 'teh'),
    makeGlyph('g4', 'theh'),
  ];
  const project = makeProject(glyphs);

  const tabs = resolveOpenWorkspaceTabsForMenu({
    project,
    openGlyphIds: ['g1', 'g2', 'g2', 'g3', 'g4'],
    activeGlyphId: 'g4',
    maxVisible: 3,
  });

  assert.deepEqual(
    tabs.map((g) => g.id),
    ['g1', 'g2', 'g4'],
  );
});

test('normalizeNavigationSection normalizes sub-sections to main tabs', () => {
  assert.equal(normalizeNavigationSection('kerning'), 'metrics');
  assert.equal(normalizeNavigationSection('shaping'), 'preview');
  assert.equal(normalizeNavigationSection('validation'), 'build');
  assert.equal(normalizeNavigationSection('workspace'), 'workspace');
});
