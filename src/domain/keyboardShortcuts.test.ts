import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KEYBOARD_SHORTCUTS,
  SHORTCUT_CATEGORIES,
  filterKeyboardShortcuts,
} from './keyboardShortcuts';

test('KEYBOARD_SHORTCUTS catalog has unique IDs, complete bilingual labels, and covers all categories', () => {
  const seenIds = new Set<string>();
  const categoriesUsed = new Set<string>();

  for (const entry of KEYBOARD_SHORTCUTS) {
    assert.ok(!seenIds.has(entry.id), `Duplicate shortcut id "${entry.id}"`);
    seenIds.add(entry.id);
    categoriesUsed.add(entry.category);

    assert.ok(entry.keys.length > 0, `Shortcut "${entry.id}" must declare at least one key`);
    assert.ok(entry.labelEn.trim().length > 0);
    assert.ok(entry.labelAr.trim().length > 0);
    assert.ok(entry.descriptionEn.trim().length > 0);
    assert.ok(entry.descriptionAr.trim().length > 0);
  }

  for (const cat of SHORTCUT_CATEGORIES) {
    assert.ok(categoriesUsed.has(cat.id), `Category "${cat.id}" has no shortcuts`);
  }
});

test('filterKeyboardShortcuts matches English, Arabic, and keycap tokens', () => {
  assert.equal(filterKeyboardShortcuts('', 'en').length, KEYBOARD_SHORTCUTS.length);

  const gridMatches = filterKeyboardShortcuts('grid', 'en');
  assert.ok(gridMatches.some((s) => s.id === 'canvas-grid'));

  const arabicMatches = filterKeyboardShortcuts('الشبكة', 'ar');
  assert.ok(arabicMatches.some((s) => s.id === 'canvas-grid'));

  const keycapMatches = filterKeyboardShortcuts('ctrl k', 'en');
  assert.ok(keycapMatches.some((s) => s.id === 'nav-command-palette'));

  assert.equal(filterKeyboardShortcuts('nonexistent-xyz-shortcut', 'en').length, 0);
});
