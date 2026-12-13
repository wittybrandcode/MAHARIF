export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  if (typeof HTMLElement !== 'undefined' && !(target instanceof HTMLElement)) {
    return false;
  }
  const candidate = target as {
    tagName?: unknown;
    isContentEditable?: unknown;
    closest?: (selector: string) => unknown;
  };
  const tag = typeof candidate.tagName === 'string' ? candidate.tagName.toLowerCase() : '';
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || candidate.isContentEditable === true) {
    return true;
  }
  return typeof candidate.closest === 'function'
    ? Boolean(candidate.closest('[contenteditable="true"]'))
    : false;
}

const ASCII_SHORTCUT_KEY_RE = /^[a-z0-9[\]=+-]$/;

/**
 * Resolves a keyboard event into a normalized lowercase ASCII shortcut token so
 * single-letter and modifier shortcuts keep working when the OS keyboard is set
 * to Arabic (or other non-Latin layouts) or when macOS Option produces symbols.
 */
export function resolveShortcutKey(e: { key?: string; code?: string }): string {
  const lowerKey = (e.key ?? '').toLowerCase();
  if (ASCII_SHORTCUT_KEY_RE.test(lowerKey)) {
    return lowerKey;
  }
  const code = e.code ?? '';
  if (code.length === 4 && code.startsWith('Key')) {
    return code.slice(3).toLowerCase();
  }
  if (code.length === 6 && code.startsWith('Digit')) {
    return code.slice(5);
  }
  switch (code) {
    case 'BracketLeft':
      return '[';
    case 'BracketRight':
      return ']';
    case 'Equal':
    case 'NumpadAdd':
      return '=';
    case 'Minus':
    case 'NumpadSubtract':
      return '-';
    case 'Numpad0':
      return '0';
    case 'Numpad1':
      return '1';
    default:
      return lowerKey;
  }
}
