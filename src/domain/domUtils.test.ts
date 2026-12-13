import assert from 'node:assert/strict';
import test from 'node:test';
import { isTypingTarget, resolveShortcutKey } from './domUtils';

test('isTypingTarget detects text inputs, textareas, selects, and contentEditable elements', () => {
  assert.equal(isTypingTarget(null), false);
  assert.equal(isTypingTarget({ tagName: 'DIV', isContentEditable: false } as unknown as EventTarget), false);
  assert.equal(isTypingTarget({ tagName: 'INPUT' } as unknown as EventTarget), true);
  assert.equal(isTypingTarget({ tagName: 'TEXTAREA' } as unknown as EventTarget), true);
  assert.equal(isTypingTarget({ tagName: 'SELECT' } as unknown as EventTarget), true);
  assert.equal(isTypingTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget), true);
  assert.equal(
    isTypingTarget({
      tagName: 'SPAN',
      isContentEditable: false,
      closest: (sel: string) => (sel === '[contenteditable="true"]' ? {} : null),
    } as unknown as EventTarget),
    true,
  );
});

test('resolveShortcutKey resolves physical Key/Digit codes under Arabic and macOS Option layouts while preserving ASCII keys', () => {
  assert.equal(resolveShortcutKey({ key: 'V', code: 'KeyV' }), 'v');
  assert.equal(resolveShortcutKey({ key: 'ر', code: 'KeyV' }), 'v');
  assert.equal(resolveShortcutKey({ key: 'ئ', code: 'KeyZ' }), 'z');
  assert.equal(resolveShortcutKey({ key: 'غ', code: 'KeyY' }), 'y');
  assert.equal(resolveShortcutKey({ key: 'ن', code: 'KeyK' }), 'k');
  assert.equal(resolveShortcutKey({ key: 'ة', code: 'KeyM' }), 'm');
  assert.equal(resolveShortcutKey({ key: '’', code: 'KeyM' }), 'm');
  assert.equal(resolveShortcutKey({ key: 'ج', code: 'BracketLeft' }), '[');
  assert.equal(resolveShortcutKey({ key: 'د', code: 'BracketRight' }), ']');
  assert.equal(resolveShortcutKey({ key: '٠', code: 'Digit0' }), '0');
  assert.equal(resolveShortcutKey({ key: '∑', code: 'KeyW' }), 'w');
  // Preserves AZERTY/Dvorak ASCII letter mapping when key is already ASCII
  assert.equal(resolveShortcutKey({ key: 'z', code: 'KeyW' }), 'z');
  assert.equal(resolveShortcutKey({ key: 'v', code: '' }), 'v');
});
