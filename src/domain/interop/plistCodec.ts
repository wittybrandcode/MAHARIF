/**
 * Pure, dependency-free Apple XML Property List (.plist) v1.0 codec for UFO v3.
 *
 * Security guarantees:
 * - Rejects `<!ENTITY` declarations to block XXE / entity-expansion payloads.
 * - Blocks prototype-pollution keys (`__proto__`, `constructor`, `prototype`).
 * - Escapes all XML metacharacters on serialization.
 */

export type PlistPrimitive = string | number | boolean | Uint8Array;
export type PlistValue = PlistPrimitive | PlistArray | PlistDict;
export type PlistArray = PlistValue[];
export interface PlistDict {
  [key: string]: PlistValue;
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_PLIST_DEPTH = 64;

const PLIST_HEADER = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
  '<plist version="1.0">',
].join('\n');

export function escapeXmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeXmlAttr(raw: string): string {
  return escapeXmlText(raw)
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function decodeXmlEntities(raw: string): string {
  if (!raw.includes('&')) return raw;
  return raw.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (full, entity: string) => {
    switch (entity) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default:
        if (entity.startsWith('#x') || entity.startsWith('#X')) {
          const cp = Number.parseInt(entity.slice(2), 16);
          return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
        }
        if (entity.startsWith('#')) {
          const cp = Number.parseInt(entity.slice(1), 10);
          return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
        }
        return full;
    }
  });
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function encodeBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triplet >> 18) & 0x3f];
    out += BASE64_CHARS[(triplet >> 12) & 0x3f];
    out += i + 1 < bytes.length ? BASE64_CHARS[(triplet >> 6) & 0x3f] : '=';
    out += i + 2 < bytes.length ? BASE64_CHARS[triplet & 0x3f] : '=';
  }
  return out;
}

function decodeBase64(input: string): Uint8Array {
  const cleaned = input.replace(/\s+/g, '');
  if (cleaned.length === 0) return new Uint8Array(0);
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i += 4) {
    const c0 = BASE64_CHARS.indexOf(cleaned[i] ?? '=');
    const c1 = BASE64_CHARS.indexOf(cleaned[i + 1] ?? '=');
    const c2 = cleaned[i + 2] === '=' || cleaned[i + 2] === undefined ? -1 : BASE64_CHARS.indexOf(cleaned[i + 2]);
    const c3 = cleaned[i + 3] === '=' || cleaned[i + 3] === undefined ? -1 : BASE64_CHARS.indexOf(cleaned[i + 3]);
    if (c0 < 0 || c1 < 0) break;
    out.push(((c0 << 2) | (c1 >> 4)) & 0xff);
    if (c2 >= 0) {
      out.push((((c1 & 0x0f) << 4) | (c2 >> 2)) & 0xff);
      if (c3 >= 0) {
        out.push((((c2 & 0x03) << 6) | c3) & 0xff);
      }
    }
  }
  return new Uint8Array(out);
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (Object.is(n, -0)) return '0';
  const rounded = Math.round(n * 1e6) / 1e6;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function serializeValue(value: PlistValue, indent: string, depth: number): string {
  if (depth > MAX_PLIST_DEPTH) {
    throw new Error('Plist nesting depth exceeded.');
  }
  if (typeof value === 'boolean') {
    return `${indent}${value ? '<true/>' : '<false/>'}`;
  }
  if (typeof value === 'number') {
    if (Number.isInteger(value)) {
      return `${indent}<integer>${Object.is(value, -0) ? '0' : value}</integer>`;
    }
    return `${indent}<real>${formatNumber(value)}</real>`;
  }
  if (typeof value === 'string') {
    return `${indent}<string>${escapeXmlText(value)}</string>`;
  }
  if (value instanceof Uint8Array) {
    return `${indent}<data>${encodeBase64(value)}</data>`;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return `${indent}<array/>`;
    }
    const nextIndent = `${indent}  `;
    const items = value.map((item) => serializeValue(item, nextIndent, depth + 1));
    return `${indent}<array>\n${items.join('\n')}\n${indent}</array>`;
  }
  const entries = Object.entries(value)
    .filter(([k, v]) => !FORBIDDEN_KEYS.has(k) && v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  if (entries.length === 0) {
    return `${indent}<dict/>`;
  }
  const nextIndent = `${indent}  `;
  const lines: string[] = [`${indent}<dict>`];
  for (const [k, v] of entries) {
    lines.push(`${nextIndent}<key>${escapeXmlText(k)}</key>`);
    lines.push(serializeValue(v, nextIndent, depth + 1));
  }
  lines.push(`${indent}</dict>`);
  return lines.join('\n');
}

export function encodePlist(root: PlistValue): string {
  return `${PLIST_HEADER}\n${serializeValue(root, '  ', 0)}\n</plist>\n`;
}

// ---------------------------------------------------------------------------
// Recursive-descent XML Plist Parser
// ---------------------------------------------------------------------------

interface XmlCursor {
  src: string;
  pos: number;
}

function skipWhitespaceAndNoise(c: XmlCursor): void {
  const len = c.src.length;
  while (c.pos < len) {
    while (c.pos < len && /\s/.test(c.src[c.pos])) {
      c.pos += 1;
    }
    if (c.src.startsWith('<!--', c.pos)) {
      const end = c.src.indexOf('-->', c.pos + 4);
      if (end < 0) throw new Error('Unterminated XML comment in plist.');
      c.pos = end + 3;
      continue;
    }
    if (c.src.startsWith('<?', c.pos)) {
      const end = c.src.indexOf('?>', c.pos + 2);
      if (end < 0) throw new Error('Unterminated XML processing instruction in plist.');
      c.pos = end + 2;
      continue;
    }
    if (c.src.startsWith('<!DOCTYPE', c.pos)) {
      const end = c.src.indexOf('>', c.pos + 9);
      if (end < 0) throw new Error('Unterminated DOCTYPE declaration in plist.');
      c.pos = end + 1;
      continue;
    }
    break;
  }
}

interface ParsedTagHeader {
  name: string;
  selfClosing: boolean;
  isClosing: boolean;
}

function readTagHeader(c: XmlCursor): ParsedTagHeader {
  skipWhitespaceAndNoise(c);
  if (c.src[c.pos] !== '<') {
    throw new Error(`Expected '<' at offset ${c.pos} in plist.`);
  }
  const closeIdx = c.src.indexOf('>', c.pos + 1);
  if (closeIdx < 0) {
    throw new Error(`Unterminated tag starting at offset ${c.pos} in plist.`);
  }
  const inner = c.src.slice(c.pos + 1, closeIdx).trim();
  c.pos = closeIdx + 1;

  if (inner.startsWith('/')) {
    return {
      name: inner.slice(1).trim(),
      selfClosing: false,
      isClosing: true,
    };
  }
  const selfClosing = inner.endsWith('/');
  const body = selfClosing ? inner.slice(0, -1).trim() : inner;
  const nameMatch = /^([A-Za-z_][A-Za-z0-9_.:-]*)/.exec(body);
  if (!nameMatch) {
    throw new Error(`Invalid XML tag "<${inner}>" in plist.`);
  }
  return {
    name: nameMatch[1],
    selfClosing,
    isClosing: false,
  };
}

function readTextUntilCloseTag(c: XmlCursor, expectedTag: string): string {
  const start = c.pos;
  const closePattern = `</${expectedTag}>`;
  const closeIdx = c.src.indexOf(closePattern, start);
  if (closeIdx < 0) {
    throw new Error(`Missing closing </${expectedTag}> tag in plist.`);
  }
  const raw = c.src.slice(start, closeIdx);
  c.pos = closeIdx + closePattern.length;
  return decodeXmlEntities(raw);
}

function parseValueNode(c: XmlCursor, depth: number): PlistValue {
  if (depth > MAX_PLIST_DEPTH) {
    throw new Error('Plist nesting depth exceeded.');
  }
  const tag = readTagHeader(c);
  if (tag.isClosing) {
    throw new Error(`Unexpected closing tag </${tag.name}> in plist.`);
  }

  switch (tag.name) {
    case 'true':
      if (!tag.selfClosing) readTextUntilCloseTag(c, 'true');
      return true;
    case 'false':
      if (!tag.selfClosing) readTextUntilCloseTag(c, 'false');
      return false;
    case 'string':
      return tag.selfClosing ? '' : readTextUntilCloseTag(c, 'string');
    case 'date':
      return tag.selfClosing ? '' : readTextUntilCloseTag(c, 'date').trim();
    case 'integer': {
      const text = tag.selfClosing ? '0' : readTextUntilCloseTag(c, 'integer').trim();
      const num = Number.parseInt(text, 10);
      if (!Number.isFinite(num)) {
        throw new Error(`Invalid plist integer "${text}".`);
      }
      return num;
    }
    case 'real': {
      const text = tag.selfClosing ? '0' : readTextUntilCloseTag(c, 'real').trim();
      const num = Number.parseFloat(text);
      if (!Number.isFinite(num)) {
        throw new Error(`Invalid plist real "${text}".`);
      }
      return num;
    }
    case 'data': {
      const text = tag.selfClosing ? '' : readTextUntilCloseTag(c, 'data');
      return decodeBase64(text);
    }
    case 'array': {
      if (tag.selfClosing) return [];
      const arr: PlistArray = [];
      while (true) {
        skipWhitespaceAndNoise(c);
        if (c.pos >= c.src.length) {
          throw new Error('Unterminated <array> in plist.');
        }
        if (c.src.startsWith('</array', c.pos)) {
          const closing = readTagHeader(c);
          if (!closing.isClosing || closing.name !== 'array') {
            throw new Error('Mismatched </array> closing tag in plist.');
          }
          return arr;
        }
        arr.push(parseValueNode(c, depth + 1));
      }
    }
    case 'dict': {
      if (tag.selfClosing) return {};
      const dict: PlistDict = {};
      while (true) {
        skipWhitespaceAndNoise(c);
        if (c.pos >= c.src.length) {
          throw new Error('Unterminated <dict> in plist.');
        }
        if (c.src.startsWith('</dict', c.pos)) {
          const closing = readTagHeader(c);
          if (!closing.isClosing || closing.name !== 'dict') {
            throw new Error('Mismatched </dict> closing tag in plist.');
          }
          return dict;
        }
        const keyTag = readTagHeader(c);
        if (keyTag.isClosing || keyTag.name !== 'key') {
          throw new Error(`Expected <key> inside <dict>, found <${keyTag.name}>.`);
        }
        const keyName = keyTag.selfClosing ? '' : readTextUntilCloseTag(c, 'key');
        const val = parseValueNode(c, depth + 1);
        if (!FORBIDDEN_KEYS.has(keyName)) {
          Object.defineProperty(dict, keyName, {
            value: val,
            enumerable: true,
            writable: true,
            configurable: true,
          });
        }
      }
    }
    default:
      throw new Error(`Unsupported plist element <${tag.name}>.`);
  }
}

export function parsePlist(xml: string): PlistValue {
  if (/<!ENTITY\b/i.test(xml)) {
    throw new Error('XML entity declarations (<!ENTITY>) are disallowed for security.');
  }
  const c: XmlCursor = { src: xml, pos: 0 };
  const rootTag = readTagHeader(c);
  if (rootTag.isClosing || rootTag.name !== 'plist') {
    throw new Error(`Expected root <plist> element, found <${rootTag.name}>.`);
  }
  if (rootTag.selfClosing) {
    return {};
  }
  const value = parseValueNode(c, 0);
  skipWhitespaceAndNoise(c);
  if (c.pos < c.src.length && c.src.startsWith('</plist', c.pos)) {
    readTagHeader(c);
  }
  return value;
}

export function parsePlistDict(xml: string): PlistDict {
  const val = parsePlist(xml);
  if (val && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Uint8Array)) {
    return val;
  }
  throw new Error('Expected root <dict> in plist.');
}
