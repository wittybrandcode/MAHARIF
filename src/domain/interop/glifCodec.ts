/**
 * Pure UFO v3 GLIF (Glyph Interchange Format v2) serializer & parser.
 *
 * Implements:
 * - Official UFO v3 `userNameToFileName` filename escaping algorithm
 * - Bidirectional conversion between MAHARIF `GlyphDefinition` (outlines,
 *   cubic/quadratic contours, smooth/corner flags, components, anchors, unicode,
 *   advance width) and standard `.glif` XML Format 2 files.
 */

import {
  buildEditableGraphFromGlyph,
  dist,
  fmtNum,
  HANDLE_EPSILON,
  nodeCornerCoordKey,
  roundCoord,
} from '../nodeTool/nodeGraphCodec';
import type {
  Anchor,
  AnchorClass,
  GlyphComponentRef,
  GlyphDefinition,
} from '../types';
import { decodeXmlEntities, escapeXmlAttr, escapeXmlText } from './plistCodec';

const ILLEGAL_FILENAME_CHARS = new Set([
  '"', '*', '+', '/', ':', '<', '>', '?', '[', '\\', ']', '|',
]);

const RESERVED_WINDOWS_NAMES = new Set([
  'con', 'prn', 'aux', 'nul', 'clock$',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9',
]);

/**
 * Official UFO v3 `userNameToFileName` conversion (with `.glif` suffix).
 * Appends `_` after uppercase letters to guarantee uniqueness on case-insensitive
 * filesystems (macOS/Windows) and avoids reserved device filenames.
 */
export function glyphNameToUfoFilename(
  glyphName: string,
  existingLowercase?: Set<string>,
): string {
  const trimmed = glyphName.trim() || 'glyph';
  const chars: string[] = [];

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    const code = ch.charCodeAt(0);
    if (i === 0 && ch === '.') {
      chars.push('_');
      continue;
    }
    if (code <= 0x1f || code === 0x7f || ILLEGAL_FILENAME_CHARS.has(ch)) {
      chars.push('_');
      continue;
    }
    if (code >= 0x41 && code <= 0x5a) {
      chars.push(ch, '_');
      continue;
    }
    chars.push(ch);
  }

  let stem = chars
    .join('')
    .split('.')
    .map((part) => (RESERVED_WINDOWS_NAMES.has(part.toLowerCase()) ? `_${part}` : part))
    .join('.');

  if (stem.length === 0) stem = '_';
  if (stem.length > 240) {
    stem = stem.slice(0, 240);
  }

  let filename = `${stem}.glif`;
  if (existingLowercase) {
    let counter = 1;
    while (existingLowercase.has(filename.toLowerCase())) {
      const suffix = String(counter).padStart(15, '0');
      const maxStem = Math.max(1, 240 - suffix.length);
      filename = `${stem.slice(0, maxStem)}${suffix}.glif`;
      counter += 1;
    }
    existingLowercase.add(filename.toLowerCase());
  }

  return filename;
}

function formatGlifNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = roundCoord(n);
  if (Object.is(rounded, -0)) return '0';
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function formatMatrixNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 1e6) / 1e6;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function anchorToUfoName(anchor: Anchor): string {
  const raw = anchor.name.trim();
  if (anchor.anchorClass === 'mark_top') {
    return raw.startsWith('_') ? raw : '_top';
  }
  if (anchor.anchorClass === 'mark_bottom') {
    return raw.startsWith('_') ? raw : '_bottom';
  }
  if (raw.length > 0) return raw;
  return anchor.anchorClass === 'custom' ? 'anchor' : anchor.anchorClass;
}

function inferAnchorClass(name: string): AnchorClass {
  const lower = name.trim().toLowerCase();
  if (lower === 'top' || lower.startsWith('top_')) return 'top';
  if (lower === 'bottom' || lower.startsWith('bottom_')) return 'bottom';
  if (lower === '_top' || lower.startsWith('_top_')) return 'mark_top';
  if (lower === '_bottom' || lower.startsWith('_bottom_')) return 'mark_bottom';
  if (lower === 'entry' || lower.startsWith('entry_')) return 'entry';
  if (lower === 'exit' || lower.startsWith('exit_')) return 'exit';
  return 'custom';
}

function extractUnicodeHex(unicode: string | null): string | null {
  if (!unicode) return null;
  const cleaned = unicode.trim().replace(/^U\+/i, '').toUpperCase();
  if (!/^[0-9A-F]{4,6}$/.test(cleaned)) return null;
  return cleaned.padStart(4, '0');
}

function componentToUfoMatrixAttrs(
  comp: GlyphComponentRef,
  baseGlyphName: string,
): string {
  const rad = (comp.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  // UFO affine: x' = xScale*x + xyScale*y + xOffset; y' = yxScale*x + yScale*y + yOffset
  const xScale = comp.scaleX * cos;
  const xyScale = -comp.scaleY * sin;
  const yxScale = comp.scaleX * sin;
  const yScale = comp.scaleY * cos;

  const attrs: string[] = [`base="${escapeXmlAttr(baseGlyphName)}"`];
  if (Math.abs(xScale - 1) > 1e-5) attrs.push(`xScale="${formatMatrixNum(xScale)}"`);
  if (Math.abs(xyScale) > 1e-5) attrs.push(`xyScale="${formatMatrixNum(xyScale)}"`);
  if (Math.abs(yxScale) > 1e-5) attrs.push(`yxScale="${formatMatrixNum(yxScale)}"`);
  if (Math.abs(yScale - 1) > 1e-5) attrs.push(`yScale="${formatMatrixNum(yScale)}"`);
  if (Math.abs(comp.offsetX) > 1e-5) attrs.push(`xOffset="${formatGlifNum(comp.offsetX)}"`);
  if (Math.abs(comp.offsetY) > 1e-5) attrs.push(`yOffset="${formatGlifNum(comp.offsetY)}"`);
  return attrs.join(' ');
}

/**
 * Serializes a MAHARIF `GlyphDefinition` into UFO v3 GLIF Format 2 XML.
 */
export function encodeGlif(
  glyph: GlyphDefinition,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<glyph name="${escapeXmlAttr(glyph.productionName)}" format="2">`,
  ];

  const width = Math.round(glyph.metrics.advanceWidth);
  if (width !== 0) {
    lines.push(`  <advance width="${width}"/>`);
  }

  const hex = extractUnicodeHex(glyph.unicode);
  if (hex) {
    lines.push(`  <unicode hex="${hex}"/>`);
  }

  for (const anchor of glyph.anchors) {
    const anchorName = anchorToUfoName(anchor);
    lines.push(
      `  <anchor x="${formatGlifNum(anchor.x)}" y="${formatGlifNum(anchor.y)}" name="${escapeXmlAttr(anchorName)}"/>`,
    );
  }

  // Outline: components + own contours
  const outlineLines: string[] = [];

  const sortedComponents = [...(glyph.components ?? [])]
    .filter((c) => c.visible !== false)
    .sort((a, b) => a.order - b.order);

  for (const comp of sortedComponents) {
    const source = glyphsById.get(comp.sourceGlyphId);
    if (!source) continue;
    outlineLines.push(`    <component ${componentToUfoMatrixAttrs(comp, source.productionName)}/>`);
  }

  if (glyph.asset && glyph.asset.normalizedPathData.length > 0) {
    const graph = buildEditableGraphFromGlyph(glyph);
    for (const contour of graph.contours) {
      if (contour.layerMeta && contour.layerMeta.exportable === false) continue;
      const nodes = contour.nodes;
      if (nodes.length === 0) continue;

      outlineLines.push('    <contour>');
      if (!contour.closed) {
        const first = nodes[0];
        outlineLines.push(
          `      <point x="${formatGlifNum(first.x)}" y="${formatGlifNum(first.y)}" type="move"/>`,
        );
        for (let i = 0; i < nodes.length - 1; i += 1) {
          const a = nodes[i];
          const b = nodes[i + 1];
          const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
          const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);
          if (!hasOut && !hasIn) {
            outlineLines.push(
              `      <point x="${formatGlifNum(b.x)}" y="${formatGlifNum(b.y)}" type="line"/>`,
            );
          } else {
            const cp1 = a.handleOut ?? { x: a.x, y: a.y };
            const cp2 = b.handleIn ?? { x: b.x, y: b.y };
            outlineLines.push(
              `      <point x="${formatGlifNum(cp1.x)}" y="${formatGlifNum(cp1.y)}"/>`,
            );
            outlineLines.push(
              `      <point x="${formatGlifNum(cp2.x)}" y="${formatGlifNum(cp2.y)}"/>`,
            );
            const smoothAttr = b.nodeType === 'smooth' ? ' smooth="yes"' : '';
            outlineLines.push(
              `      <point x="${formatGlifNum(b.x)}" y="${formatGlifNum(b.y)}" type="curve"${smoothAttr}/>`,
            );
          }
        }
      } else {
        // Closed contour per UFO v3 GLIF Format 2:
        // Point[0]'s `type` describes the closing segment (last -> first).
        // Trailing off-curve points at the end of <contour> belong to that closing segment.
        const last = nodes[nodes.length - 1];
        const first = nodes[0];
        const closingHasOut = Boolean(last.handleOut && dist(last, last.handleOut) > HANDLE_EPSILON);
        const closingHasIn = Boolean(first.handleIn && dist(first, first.handleIn) > HANDLE_EPSILON);
        const closingIsCurve = closingHasOut || closingHasIn;

        const firstSmooth = first.nodeType === 'smooth' ? ' smooth="yes"' : '';
        outlineLines.push(
          `      <point x="${formatGlifNum(first.x)}" y="${formatGlifNum(first.y)}" type="${closingIsCurve ? 'curve' : 'line'}"${firstSmooth}/>`,
        );

        for (let i = 0; i < nodes.length - 1; i += 1) {
          const a = nodes[i];
          const b = nodes[i + 1];
          const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
          const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);
          if (!hasOut && !hasIn) {
            const smoothAttr = b.nodeType === 'smooth' ? ' smooth="yes"' : '';
            outlineLines.push(
              `      <point x="${formatGlifNum(b.x)}" y="${formatGlifNum(b.y)}" type="line"${smoothAttr}/>`,
            );
          } else {
            const cp1 = a.handleOut ?? { x: a.x, y: a.y };
            const cp2 = b.handleIn ?? { x: b.x, y: b.y };
            outlineLines.push(
              `      <point x="${formatGlifNum(cp1.x)}" y="${formatGlifNum(cp1.y)}"/>`,
            );
            outlineLines.push(
              `      <point x="${formatGlifNum(cp2.x)}" y="${formatGlifNum(cp2.y)}"/>`,
            );
            const smoothAttr = b.nodeType === 'smooth' ? ' smooth="yes"' : '';
            outlineLines.push(
              `      <point x="${formatGlifNum(b.x)}" y="${formatGlifNum(b.y)}" type="curve"${smoothAttr}/>`,
            );
          }
        }

        if (closingIsCurve) {
          const cp1 = last.handleOut ?? { x: last.x, y: last.y };
          const cp2 = first.handleIn ?? { x: first.x, y: first.y };
          outlineLines.push(
            `      <point x="${formatGlifNum(cp1.x)}" y="${formatGlifNum(cp1.y)}"/>`,
          );
          outlineLines.push(
            `      <point x="${formatGlifNum(cp2.x)}" y="${formatGlifNum(cp2.y)}"/>`,
          );
        }
      }
      outlineLines.push('    </contour>');
    }
  }

  if (outlineLines.length > 0) {
    lines.push('  <outline>');
    lines.push(...outlineLines);
    lines.push('  </outline>');
  }

  if (glyph.notes.trim().length > 0) {
    lines.push(`  <note>${escapeXmlText(glyph.notes.trim())}</note>`);
  }

  lines.push('</glyph>');
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// GLIF Format 1 & 2 Parser
// ---------------------------------------------------------------------------

export interface ParsedGlifPoint {
  x: number;
  y: number;
  type: 'move' | 'line' | 'offcurve' | 'curve' | 'qcurve';
  smooth: boolean;
  name?: string;
}

export interface ParsedGlifComponent {
  base: string;
  xScale: number;
  xyScale: number;
  yxScale: number;
  yScale: number;
  xOffset: number;
  yOffset: number;
}

export interface ParsedGlifAnchor {
  x: number;
  y: number;
  name: string;
  anchorClass: AnchorClass;
}

export interface ParsedGlif {
  name: string;
  format: number;
  advanceWidth: number;
  unicodes: string[];
  anchors: ParsedGlifAnchor[];
  components: ParsedGlifComponent[];
  pathData: string[];
  cornerNodeKeys: string[];
  note: string;
}

function parseXmlAttributes(attrSource: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([A-Za-z_][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null = re.exec(attrSource);
  while (match !== null) {
    const key = match[1];
    const val = decodeXmlEntities(match[2] ?? match[3] ?? '');
    if (key !== '__proto__' && key !== 'constructor' && key !== 'prototype') {
      attrs[key] = val;
    }
    match = re.exec(attrSource);
  }
  return attrs;
}

function numAttr(attrs: Record<string, string>, key: string, fallback: number): number {
  const raw = attrs[key];
  if (raw === undefined) return fallback;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Elevates a quadratic Bezier (p0, q, p2) to exact cubic control points.
 */
function elevateQuadToCubic(
  p0: { x: number; y: number },
  q: { x: number; y: number },
  p2: { x: number; y: number },
): [number, number, number, number] {
  const c1x = p0.x + (2 / 3) * (q.x - p0.x);
  const c1y = p0.y + (2 / 3) * (q.y - p0.y);
  const c2x = p2.x + (2 / 3) * (q.x - p2.x);
  const c2y = p2.y + (2 / 3) * (q.y - p2.y);
  return [c1x, c1y, c2x, c2y];
}

function appendSegment(
  parts: string[],
  start: { x: number; y: number },
  offcurves: ParsedGlifPoint[],
  end: ParsedGlifPoint,
  skipTrivialClosingLine: boolean,
): void {
  if (end.type === 'line' || offcurves.length === 0) {
    if (!skipTrivialClosingLine) {
      parts.push(`L ${fmtNum(end.x)} ${fmtNum(end.y)}`);
    }
    return;
  }

  if (end.type === 'curve') {
    if (offcurves.length === 2) {
      parts.push(
        `C ${fmtNum(offcurves[0].x)} ${fmtNum(offcurves[0].y)} ${fmtNum(offcurves[1].x)} ${fmtNum(offcurves[1].y)} ${fmtNum(end.x)} ${fmtNum(end.y)}`,
      );
      return;
    }
    if (offcurves.length === 1) {
      const [c1x, c1y, c2x, c2y] = elevateQuadToCubic(start, offcurves[0], end);
      parts.push(
        `C ${fmtNum(c1x)} ${fmtNum(c1y)} ${fmtNum(c2x)} ${fmtNum(c2y)} ${fmtNum(end.x)} ${fmtNum(end.y)}`,
      );
      return;
    }
    // Fallback for >2 offcurves: take first & last
    const first = offcurves[0];
    const last = offcurves[offcurves.length - 1];
    parts.push(
      `C ${fmtNum(first.x)} ${fmtNum(first.y)} ${fmtNum(last.x)} ${fmtNum(last.y)} ${fmtNum(end.x)} ${fmtNum(end.y)}`,
    );
    return;
  }

  if (end.type === 'qcurve') {
    // TrueType quadratic B-spline with implied midpoints between consecutive off-curve points
    let cur = { x: start.x, y: start.y };
    for (let i = 0; i < offcurves.length; i += 1) {
      const off = offcurves[i];
      const nextOn =
        i + 1 < offcurves.length
          ? { x: (off.x + offcurves[i + 1].x) / 2, y: (off.y + offcurves[i + 1].y) / 2 }
          : { x: end.x, y: end.y };
      const [c1x, c1y, c2x, c2y] = elevateQuadToCubic(cur, off, nextOn);
      parts.push(
        `C ${fmtNum(c1x)} ${fmtNum(c1y)} ${fmtNum(c2x)} ${fmtNum(c2y)} ${fmtNum(nextOn.x)} ${fmtNum(nextOn.y)}`,
      );
      cur = nextOn;
    }
  }
}

function glifContourToSvgPath(
  points: ParsedGlifPoint[],
  cornerKeysOut: string[],
): string | null {
  if (points.length === 0) return null;

  // Single-point move contour (GLIF Format 1 anchor convention handled separately)
  if (points.length === 1 && points[0].type === 'move') {
    return null;
  }

  // Open contour starts with type="move"
  if (points[0].type === 'move') {
    const parts: string[] = [`M ${fmtNum(points[0].x)} ${fmtNum(points[0].y)}`];
    let cur = { x: points[0].x, y: points[0].y };
    let offcurves: ParsedGlifPoint[] = [];

    for (let i = 1; i < points.length; i += 1) {
      const pt = points[i];
      if (pt.type === 'offcurve') {
        offcurves.push(pt);
        continue;
      }
      appendSegment(parts, cur, offcurves, pt, false);
      if (!pt.smooth && offcurves.length > 0) {
        cornerKeysOut.push(nodeCornerCoordKey(pt.x, pt.y));
      }
      cur = { x: pt.x, y: pt.y };
      offcurves = [];
    }
    return parts.join(' ');
  }

  // Closed contour: find first on-curve point
  const firstOnIdx = points.findIndex((p) => p.type !== 'offcurve');

  // All-offcurve quadratic contour (valid TrueType qcurve closed loop)
  if (firstOnIdx < 0) {
    const n = points.length;
    if (n < 2) return null;
    const startPt = {
      x: (points[n - 1].x + points[0].x) / 2,
      y: (points[n - 1].y + points[0].y) / 2,
    };
    const parts: string[] = [`M ${fmtNum(startPt.x)} ${fmtNum(startPt.y)}`];
    let cur = startPt;
    for (let i = 0; i < n; i += 1) {
      const off = points[i];
      const nextOff = points[(i + 1) % n];
      const mid = { x: (off.x + nextOff.x) / 2, y: (off.y + nextOff.y) / 2 };
      const [c1x, c1y, c2x, c2y] = elevateQuadToCubic(cur, off, mid);
      parts.push(
        `C ${fmtNum(c1x)} ${fmtNum(c1y)} ${fmtNum(c2x)} ${fmtNum(c2y)} ${fmtNum(mid.x)} ${fmtNum(mid.y)}`,
      );
      cur = mid;
    }
    parts.push('Z');
    return parts.join(' ');
  }

  // Rotate so firstOnIdx is at position 0, preserving segment order
  const rotated = [...points.slice(firstOnIdx), ...points.slice(0, firstOnIdx)];
  const firstOn = rotated[0];
  const parts: string[] = [`M ${fmtNum(firstOn.x)} ${fmtNum(firstOn.y)}`];

  let cur = { x: firstOn.x, y: firstOn.y };
  let offcurves: ParsedGlifPoint[] = [];

  for (let i = 1; i < rotated.length; i += 1) {
    const pt = rotated[i];
    if (pt.type === 'offcurve') {
      offcurves.push(pt);
      continue;
    }
    appendSegment(parts, cur, offcurves, pt, false);
    if (!pt.smooth && offcurves.length > 0) {
      cornerKeysOut.push(nodeCornerCoordKey(pt.x, pt.y));
    }
    cur = { x: pt.x, y: pt.y };
    offcurves = [];
  }

  // Closing segment back to firstOn (using any trailing offcurves)
  appendSegment(parts, cur, offcurves, firstOn, offcurves.length === 0);
  if (!firstOn.smooth && offcurves.length > 0) {
    cornerKeysOut.push(nodeCornerCoordKey(firstOn.x, firstOn.y));
  }
  parts.push('Z');
  return parts.join(' ');
}

export function ufoComponentToMaharifRef(
  comp: ParsedGlifComponent,
  sourceGlyphId: string,
  order: number,
  index: number,
): GlyphComponentRef {
  // Decompose 2x2 matrix [xScale, xyScale; yxScale, yScale] into scale + rotation
  const scaleX = Math.hypot(comp.xScale, comp.yxScale) || 1;
  const det = comp.xScale * comp.yScale - comp.xyScale * comp.yxScale;
  const scaleYMag = Math.hypot(comp.xyScale, comp.yScale) || 1;
  const scaleY = det < 0 ? -scaleYMag : scaleYMag;
  const rotationDeg = Math.round(((Math.atan2(comp.yxScale, comp.xScale) * 180) / Math.PI) * 100) / 100;

  return {
    id: `comp_ufo_${index + 1}_${sourceGlyphId}`,
    sourceGlyphId,
    offsetX: roundCoord(comp.xOffset),
    offsetY: roundCoord(comp.yOffset),
    scaleX: Math.round(scaleX * 1000) / 1000,
    scaleY: Math.round(scaleY * 1000) / 1000,
    rotationDeg: Object.is(rotationDeg, -0) ? 0 : rotationDeg,
    order,
    visible: true,
    locked: false,
  };
}

/**
 * Parses a UFO v2/v3 `.glif` XML string into MAHARIF-ready geometry,
 * anchors, components, unicode mappings, and advance width.
 */
export function parseGlif(xml: string): ParsedGlif {
  if (/<!ENTITY\b/i.test(xml)) {
    throw new Error('XML entity declarations (<!ENTITY>) are disallowed in .glif files.');
  }

  const stripped = xml.replace(/<!--[\s\S]*?-->/g, '');
  const glyphHeaderMatch = /<glyph\b([^>]*)>/i.exec(stripped);
  if (!glyphHeaderMatch) {
    throw new Error('Invalid .glif file: missing <glyph> root element.');
  }
  const glyphAttrs = parseXmlAttributes(glyphHeaderMatch[1]);
  const name = glyphAttrs.name ?? '';
  if (!name) {
    throw new Error('Invalid .glif file: <glyph> is missing required "name" attribute.');
  }
  const format = Number.parseInt(glyphAttrs.format ?? '2', 10) || 2;

  let advanceWidth = 0;
  const advanceMatch = /<advance\b([^>]*)\/?>/i.exec(stripped);
  if (advanceMatch) {
    const aAttrs = parseXmlAttributes(advanceMatch[1]);
    advanceWidth = Math.round(numAttr(aAttrs, 'width', 0));
  }

  const unicodes: string[] = [];
  const uniRe = /<unicode\b([^>]*)\/?>/gi;
  let uMatch = uniRe.exec(stripped);
  while (uMatch !== null) {
    const uAttrs = parseXmlAttributes(uMatch[1]);
    const hex = (uAttrs.hex ?? '').trim().toUpperCase();
    if (/^[0-9A-F]{1,6}$/.test(hex)) {
      unicodes.push(`U+${hex.padStart(4, '0')}`);
    }
    uMatch = uniRe.exec(stripped);
  }

  const anchors: ParsedGlifAnchor[] = [];
  const anchorRe = /<anchor\b([^>]*)\/?>/gi;
  let aMatch = anchorRe.exec(stripped);
  while (aMatch !== null) {
    const aAttrs = parseXmlAttributes(aMatch[1]);
    const anchorName = (aAttrs.name ?? 'anchor').trim() || 'anchor';
    anchors.push({
      x: roundCoord(numAttr(aAttrs, 'x', 0)),
      y: roundCoord(numAttr(aAttrs, 'y', 0)),
      name: anchorName,
      anchorClass: inferAnchorClass(anchorName),
    });
    aMatch = anchorRe.exec(stripped);
  }

  const components: ParsedGlifComponent[] = [];
  const pathData: string[] = [];
  const cornerNodeKeys: string[] = [];

  const outlineMatch = /<outline\b[^>]*>([\s\S]*?)<\/outline>/i.exec(stripped);
  if (outlineMatch) {
    const outlineBody = outlineMatch[1];

    const compRe = /<component\b([^>]*)\/?>/gi;
    let cMatch = compRe.exec(outlineBody);
    while (cMatch !== null) {
      const cAttrs = parseXmlAttributes(cMatch[1]);
      if (cAttrs.base) {
        components.push({
          base: cAttrs.base,
          xScale: numAttr(cAttrs, 'xScale', 1),
          xyScale: numAttr(cAttrs, 'xyScale', 0),
          yxScale: numAttr(cAttrs, 'yxScale', 0),
          yScale: numAttr(cAttrs, 'yScale', 1),
          xOffset: numAttr(cAttrs, 'xOffset', 0),
          yOffset: numAttr(cAttrs, 'yOffset', 0),
        });
      }
      cMatch = compRe.exec(outlineBody);
    }

    const contourRe = /<contour\b[^>]*>([\s\S]*?)<\/contour>/gi;
    let kMatch = contourRe.exec(outlineBody);
    while (kMatch !== null) {
      const contourBody = kMatch[1];
      const pts: ParsedGlifPoint[] = [];
      const ptRe = /<point\b([^>]*)\/?>/gi;
      let pMatch = ptRe.exec(contourBody);
      while (pMatch !== null) {
        const pAttrs = parseXmlAttributes(pMatch[1]);
        const rawType = (pAttrs.type ?? 'offcurve').toLowerCase();
        const type: ParsedGlifPoint['type'] =
          rawType === 'move' ||
          rawType === 'line' ||
          rawType === 'curve' ||
          rawType === 'qcurve'
            ? rawType
            : 'offcurve';
        pts.push({
          x: roundCoord(numAttr(pAttrs, 'x', 0)),
          y: roundCoord(numAttr(pAttrs, 'y', 0)),
          type,
          smooth: (pAttrs.smooth ?? '').toLowerCase() === 'yes',
          name: pAttrs.name,
        });
        pMatch = ptRe.exec(contourBody);
      }

      // GLIF Format 1 convention: single-point move contour with a `name` represents an anchor
      if (format === 1 && pts.length === 1 && pts[0].type === 'move' && pts[0].name) {
        anchors.push({
          x: pts[0].x,
          y: pts[0].y,
          name: pts[0].name,
          anchorClass: inferAnchorClass(pts[0].name),
        });
      } else {
        const svgPath = glifContourToSvgPath(pts, cornerNodeKeys);
        if (svgPath) {
          pathData.push(svgPath);
        }
      }

      kMatch = contourRe.exec(outlineBody);
    }
  }

  let note = '';
  const noteMatch = /<note\b[^>]*>([\s\S]*?)<\/note>/i.exec(stripped);
  if (noteMatch) {
    note = decodeXmlEntities(noteMatch[1]).trim();
  }

  return {
    name,
    format,
    advanceWidth,
    unicodes,
    anchors,
    components,
    pathData,
    cornerNodeKeys,
    note,
  };
}
