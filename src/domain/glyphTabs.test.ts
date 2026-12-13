import test from 'node:test';
import assert from 'node:assert/strict';
import {
  closeGlyphTab,
  closeOtherGlyphTabs,
  closeTabsToRight,
  cycleGlyphTab,
  getRelatedArabicFormGlyphs,
  moveGlyphTabByOffset,
  openGlyphTab,
  popClosedTabHistory,
  pushClosedTabHistory,
  reconcileGlyphTabs,
  reorderGlyphTab,
  stepGlyphInProject,
} from './glyphTabs';
import { createStarterProject } from './projectFactory';

test('openGlyphTab appends new glyphs without duplicating already-open tabs', () => {
  let tabs = openGlyphTab([], 'alef');
  tabs = openGlyphTab(tabs, 'beh');
  tabs = openGlyphTab(tabs, 'alef');
  assert.deepEqual(tabs, ['alef', 'beh']);
});

test('closeGlyphTab selects adjacent tab when closing active tab and handles last tab cleanly', () => {
  const res1 = closeGlyphTab(['alef', 'beh', 'teh'], 'beh', 'beh');
  assert.deepEqual(res1, { nextTabIds: ['alef', 'teh'], nextActiveId: 'teh' });

  const res2 = closeGlyphTab(['alef', 'beh'], 'beh', 'beh');
  assert.deepEqual(res2, { nextTabIds: ['alef'], nextActiveId: 'alef' });

  const res3 = closeGlyphTab(['alef', 'beh'], 'beh', 'alef');
  assert.deepEqual(res3, { nextTabIds: ['alef'], nextActiveId: 'alef' });

  const res4 = closeGlyphTab(['alef'], 'alef', 'alef');
  assert.deepEqual(res4, { nextTabIds: [], nextActiveId: null });
});

test('closeOtherGlyphTabs, closeTabsToRight, reorderGlyphTab, and moveGlyphTabByOffset behave deterministically', () => {
  assert.deepEqual(closeOtherGlyphTabs(['a', 'b', 'c'], 'b'), {
    nextTabIds: ['b'],
    nextActiveId: 'b',
  });

  assert.deepEqual(closeTabsToRight(['a', 'b', 'c', 'd'], 'b', 'd'), {
    nextTabIds: ['a', 'b'],
    nextActiveId: 'b',
  });

  assert.deepEqual(reorderGlyphTab(['a', 'b', 'c', 'd'], 'd', 'b'), ['a', 'd', 'b', 'c']);
  assert.deepEqual(moveGlyphTabByOffset(['a', 'b', 'c'], 'b', -1), ['b', 'a', 'c']);
  assert.deepEqual(moveGlyphTabByOffset(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c']);
  assert.deepEqual(reconcileGlyphTabs(['a', 'missing', 'b', 'a'], ['a', 'b', 'c']), ['a', 'b']);
});

test('getRelatedArabicFormGlyphs finds isolated/initial/medial/final siblings for Arabic letters', () => {
  const project = createStarterProject();
  const beh = project.glyphs.find((g) => g.productionName === 'beh');
  assert.ok(beh);
  const siblings = getRelatedArabicFormGlyphs(beh, project.glyphs);
  const names = siblings.map((g) => g.productionName);
  assert.deepEqual(names, ['beh.init', 'beh.medi', 'beh.fina']);
});

test('cycleGlyphTab wraps cleanly forward and backward across open tabs', () => {
  assert.equal(cycleGlyphTab(['a', 'b', 'c'], 'a', 1), 'b');
  assert.equal(cycleGlyphTab(['a', 'b', 'c'], 'c', 1), 'a');
  assert.equal(cycleGlyphTab(['a', 'b', 'c'], 'a', -1), 'c');
  assert.equal(cycleGlyphTab(['a'], 'a', 1), 'a');
  assert.equal(cycleGlyphTab([], null, 1), null);
});

test('pushClosedTabHistory and popClosedTabHistory track and restore closed tabs LIFO', () => {
  let stack = pushClosedTabHistory([], 'alef');
  stack = pushClosedTabHistory(stack, ['beh', 'alef']);
  assert.deepEqual(stack, ['beh', 'alef']);

  const firstPop = popClosedTabHistory(stack, ['alef', 'beh', 'teh'], ['teh']);
  assert.equal(firstPop.glyphId, 'alef');
  assert.deepEqual(firstPop.nextClosedIds, ['beh']);

  const secondPop = popClosedTabHistory(firstPop.nextClosedIds, ['alef', 'teh'], ['teh']);
  assert.equal(secondPop.glyphId, null);
  assert.deepEqual(secondPop.nextClosedIds, []);
});

test('stepGlyphInProject wraps forward and backward across project glyphs', () => {
  const project = createStarterProject();
  const firstId = project.glyphs[0].id;
  const secondId = project.glyphs[1].id;
  const lastId = project.glyphs[project.glyphs.length - 1].id;

  assert.equal(stepGlyphInProject(project.glyphs, firstId, 1), secondId);
  assert.equal(stepGlyphInProject(project.glyphs, firstId, -1), lastId);
  assert.equal(stepGlyphInProject(project.glyphs, lastId, 1), firstId);
  assert.equal(stepGlyphInProject(project.glyphs, null, 1), firstId);
  assert.equal(stepGlyphInProject([], firstId, 1), null);
});

