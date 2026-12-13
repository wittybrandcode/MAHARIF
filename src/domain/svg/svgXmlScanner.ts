import {
  IDENTITY_MATRIX,
  multiplyMatrix,
  parseSvgPathToSegments,
  parseTransformAttribute,
  transformSegments,
  type Matrix2D,
  type SvgPathSegment,
} from './svgShapes';
import {
  expandStrokeSegments,
  mergeFillAndExpandedStroke,
  type StrokeExpansionStyle,
  type StrokeLineCap,
  type StrokeLineJoin,
} from './svgStrokeExpander';

export const MAX_SVG_FILE_BYTES = 2 * 1024 * 1024; // 2 MB

export interface SimpleXmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: SimpleXmlNode[];
}

function parseAttributes(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(attrText)) !== null) {
    attrs[match[1].toLowerCase()] = match[2] ?? match[3] ?? '';
  }
  return attrs;
}

export function parseSvgXml(rawText: string): { root: SimpleXmlNode | null; error?: string } {
  if (/<!ENTITY/i.test(rawText)) {
    return { root: null, error: 'Rejected SVG containing XML ENTITY declarations.' };
  }
  const cleaned = rawText
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
    .trim();

  if (!cleaned.startsWith('<')) {
    return { root: null, error: 'File content is not valid XML/SVG markup.' };
  }

  const stack: SimpleXmlNode[] = [];
  let root: SimpleXmlNode | null = null;
  let cursor = 0;
  const len = cleaned.length;

  while (cursor < len) {
    const openIdx = cleaned.indexOf('<', cursor);
    if (openIdx === -1) break;

    let closeIdx = -1;
    let quote: '"' | "'" | null = null;
    for (let i = openIdx + 1; i < len; i += 1) {
      const ch = cleaned[i];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        closeIdx = i;
        break;
      }
    }

    if (closeIdx === -1) {
      return { root: null, error: 'Malformed SVG XML: unclosed tag bracket.' };
    }

    const rawTagBody = cleaned.slice(openIdx + 1, closeIdx).trim();
    cursor = closeIdx + 1;

    if (!rawTagBody || rawTagBody.startsWith('!') || rawTagBody.startsWith('?')) {
      continue;
    }

    const isClosing = rawTagBody.startsWith('/');
    const selfClosing = !isClosing && rawTagBody.endsWith('/');
    const inner = rawTagBody
      .slice(isClosing ? 1 : 0, selfClosing ? rawTagBody.length - 1 : rawTagBody.length)
      .trim();

    const nameMatch = /^([a-zA-Z_:][\w:.-]*)([\s\S]*)$/.exec(inner);
    if (!nameMatch) {
      return { root: null, error: 'Malformed SVG XML tag.' };
    }

    const tag = nameMatch[1].toLowerCase().replace(/^svg:/, '');
    const attrPart = nameMatch[2] ?? '';

    if (isClosing) {
      if (stack.length === 0 || stack[stack.length - 1].tag !== tag) {
        return { root: null, error: `Malformed SVG XML: unexpected closing tag </${tag}>.` };
      }
      stack.pop();
      continue;
    }

    const node: SimpleXmlNode = {
      tag,
      attrs: parseAttributes(attrPart),
      children: [],
    };

    if (stack.length === 0) {
      if (root !== null) {
        return { root: null, error: 'Malformed SVG XML: multiple root elements found.' };
      }
      root = node;
    } else {
      stack[stack.length - 1].children.push(node);
    }

    if (!selfClosing) {
      if (tag === 'style') {
        const endStyleMatch = /<\/\s*(?:svg:)?style\s*>/i.exec(cleaned.slice(cursor));
        if (!endStyleMatch) {
          return { root: null, error: 'Malformed SVG XML: unclosed <style> element.' };
        }
        cursor += endStyleMatch.index + endStyleMatch[0].length;
      } else {
        stack.push(node);
      }
    }
  }

  if (stack.length !== 0) {
    return {
      root: null,
      error: `Malformed SVG XML: unclosed <${stack[stack.length - 1].tag}> element.`,
    };
  }

  if (!root || root.tag !== 'svg') {
    return { root: null, error: 'Root element must be <svg>.' };
  }

  return { root };
}

function shapeNodeToPathData(node: SimpleXmlNode): string | null {
  const num = (key: string, fallback = 0) => {
    const v = Number(node.attrs[key]);
    return Number.isFinite(v) ? v : fallback;
  };

  if (node.tag === 'path') {
    return node.attrs.d ?? null;
  }

  if (node.tag === 'rect') {
    const x = num('x');
    const y = num('y');
    const w = num('width');
    const h = num('height');
    if (w <= 0 || h <= 0) return null;
    return `M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z`;
  }

  if (node.tag === 'circle') {
    const cx = num('cx');
    const cy = num('cy');
    const r = num('r');
    if (r <= 0) return null;
    return `M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
  }

  if (node.tag === 'ellipse') {
    const cx = num('cx');
    const cy = num('cy');
    const rx = num('rx');
    const ry = num('ry');
    if (rx <= 0 || ry <= 0) return null;
    return `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
  }

  if (node.tag === 'polygon' || node.tag === 'polyline') {
    const raw = (node.attrs.points ?? '').trim();
    const nums = raw
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (nums.length < 4 || nums.some((n) => !Number.isFinite(n))) return null;
    const parts = [`M ${nums[0]} ${nums[1]}`];
    for (let i = 2; i + 1 < nums.length; i += 2) {
      parts.push(`L ${nums[i]} ${nums[i + 1]}`);
    }
    if (node.tag === 'polygon') parts.push('Z');
    return parts.join(' ');
  }

  if (node.tag === 'line') {
    const x1 = num('x1');
    const y1 = num('y1');
    const x2 = num('x2');
    const y2 = num('y2');
    if (x1 === x2 && y1 === y2) return null;
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }

  return null;
}

function parseInlineStyle(styleStr: string | undefined): Record<string, string> {
  if (!styleStr) return {};
  const result: Record<string, string> = {};
  for (const decl of styleStr.split(';')) {
    const colon = decl.indexOf(':');
    if (colon === -1) continue;
    const key = decl.slice(0, colon).trim().toLowerCase();
    const val = decl.slice(colon + 1).trim().toLowerCase();
    if (key) result[key] = val;
  }
  return result;
}

const BLOCKED_SECURITY_TAGS = new Set([
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'audio',
  'video',
  'animate',
  'animatemotion',
  'animatetransform',
  'set',
]);

const UNSUPPORTED_WARNING_TAGS: Record<string, string> = {
  filter: 'SVG <filter> effects are not supported in font outlines; flatten effects in Illustrator.',
  mask: 'SVG <mask> elements cannot compile to OpenType contours; expand masks with Pathfinder.',
  clippath: 'SVG <clipPath> clipping paths are not expanded automatically; apply Pathfinder Crop/Intersect in Illustrator.',
  text: 'Live <text> elements are ignored; convert text to outlines (Type -> Create Outlines) in Illustrator.',
  tspan: 'Live <tspan> text elements are ignored; convert text to outlines in Illustrator.',
  use: 'SVG <use> symbol references are not resolved automatically; expand symbols in Illustrator.',
  lineargradient: 'Gradients are not supported in monochrome glyph outlines; solid fills are used.',
  radialgradient: 'Gradients are not supported in monochrome glyph outlines; solid fills are used.',
  pattern: 'SVG <pattern> fills are not supported in glyph contours.',
};

interface InheritedPaintStyle {
  fillRule: 'nonzero' | 'evenodd';
  fill: string;
  stroke: string;
  strokeWidth: number;
  lineCap: StrokeLineCap;
  lineJoin: StrokeLineJoin;
  miterLimit: number;
}

function parseSvgNumericAttr(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/(px|pt|em|rem)$/i, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function isPaintNone(paint: string): boolean {
  const p = paint.trim().toLowerCase();
  return p === 'none' || p === 'transparent';
}

export interface ScannedSvgPaths {
  errors: string[];
  warnings: string[];
  extractedPaths: SvgPathSegment[][];
  extractedPathFillRules: Array<'nonzero' | 'evenodd'>;
  extractedPathFromStroke: boolean[];
  openContourCount: number;
  fillRule: 'nonzero' | 'evenodd';
  strokeOnlyCount: number;
  hasStrokes: boolean;
  expandedStrokeCount: number;
}

export function scanAndExtractSvgPaths(
  root: SimpleXmlNode,
  options: { expandStrokes?: boolean } = {},
): ScannedSvgPaths {
  const shouldExpandStrokes = options.expandStrokes ?? true;
  const errors: string[] = [];
  const warnings = new Set<string>();
  const extractedPaths: SvgPathSegment[][] = [];
  const extractedPathFillRules: Array<'nonzero' | 'evenodd'> = [];
  const extractedPathFromStroke: boolean[] = [];
  let openContourCount = 0;
  let detectedFillRule: 'nonzero' | 'evenodd' = 'nonzero';
  let strokeOnlyCount = 0;
  let hasStrokes = false;
  let expandedStrokeCount = 0;

  const inspectNode = (
    node: SimpleXmlNode,
    parentMatrix: Matrix2D,
    inDefs: boolean,
    inheritedStyle: InheritedPaintStyle,
  ) => {
    if (BLOCKED_SECURITY_TAGS.has(node.tag)) {
      errors.push(`Unsafe SVG element <${node.tag}> is blocked for security.`);
      return;
    }

    if (node.tag === 'image') {
      errors.push(
        'Embedded raster <image> elements are not allowed in vector glyph outlines. Trace or redraw as vector paths in Illustrator.',
      );
      return;
    }

    for (const [attrName, attrVal] of Object.entries(node.attrs)) {
      if (attrName.startsWith('on')) {
        errors.push(`Unsafe event handler attribute "${attrName}" is blocked.`);
      }
      if (/javascript\s*:/i.test(attrVal) || /data\s*:\s*text\/html/i.test(attrVal)) {
        errors.push(`Unsafe protocol reference in attribute "${attrName}" is blocked.`);
      }
      if (
        (attrName === 'href' || attrName === 'xlink:href' || attrName === 'src') &&
        /^(https?:|\/\/)/i.test(attrVal.trim())
      ) {
        errors.push(`External resource URL "${attrVal}" is blocked for security.`);
      }
      if (attrName === 'clip-path' || attrName === 'mask' || attrName === 'filter') {
        warnings.add(
          `Element uses "${attrName}" attribute which is not applied to compiled font contours; expand appearance in Illustrator.`,
        );
      }
    }

    if (UNSUPPORTED_WARNING_TAGS[node.tag]) {
      warnings.add(UNSUPPORTED_WARNING_TAGS[node.tag]);
    }

    const { matrix: localMatrix, unsupportedTransforms } = parseTransformAttribute(
      node.attrs.transform,
    );
    if (unsupportedTransforms.length > 0) {
      warnings.add(
        `Unsupported transform syntax detected (${unsupportedTransforms.join(', ')}). Expand transforms in Illustrator.`,
      );
    }

    const combinedMatrix = multiplyMatrix(parentMatrix, localMatrix);
    const nextInDefs =
      inDefs ||
      node.tag === 'defs' ||
      node.tag === 'clippath' ||
      node.tag === 'mask' ||
      node.tag === 'symbol';

    const inlineStyle = parseInlineStyle(node.attrs.style);
    const fillRuleAttr = (
      node.attrs['fill-rule'] ??
      inlineStyle['fill-rule'] ??
      ''
    ).toLowerCase();
    const effectiveFillRule: 'nonzero' | 'evenodd' =
      fillRuleAttr === 'evenodd'
        ? 'evenodd'
        : fillRuleAttr === 'nonzero'
          ? 'nonzero'
          : inheritedStyle.fillRule;

    const fillRaw = (node.attrs.fill ?? inlineStyle.fill ?? inheritedStyle.fill).toLowerCase();
    const strokeRaw = (node.attrs.stroke ?? inlineStyle.stroke ?? inheritedStyle.stroke).toLowerCase();
    const parsedStrokeWidth = parseSvgNumericAttr(
      node.attrs['stroke-width'] ?? inlineStyle['stroke-width'],
    );
    const effectiveStrokeWidth =
      parsedStrokeWidth !== null ? parsedStrokeWidth : inheritedStyle.strokeWidth;
    const rawCap = (
      node.attrs['stroke-linecap'] ??
      inlineStyle['stroke-linecap'] ??
      inheritedStyle.lineCap
    ).toLowerCase();
    const effectiveLineCap: StrokeLineCap =
      rawCap === 'round' || rawCap === 'square' || rawCap === 'butt'
        ? rawCap
        : inheritedStyle.lineCap;
    const rawJoin = (
      node.attrs['stroke-linejoin'] ??
      inlineStyle['stroke-linejoin'] ??
      inheritedStyle.lineJoin
    ).toLowerCase();
    const effectiveLineJoin: StrokeLineJoin =
      rawJoin === 'round' || rawJoin === 'bevel' || rawJoin === 'miter'
        ? rawJoin
        : inheritedStyle.lineJoin;
    const parsedMiter = parseSvgNumericAttr(
      node.attrs['stroke-miterlimit'] ?? inlineStyle['stroke-miterlimit'],
    );
    const effectiveMiterLimit =
      parsedMiter !== null && parsedMiter >= 1 ? parsedMiter : inheritedStyle.miterLimit;

    const effectivePaintStyle: InheritedPaintStyle = {
      fillRule: effectiveFillRule,
      fill: fillRaw,
      stroke: strokeRaw,
      strokeWidth: effectiveStrokeWidth,
      lineCap: effectiveLineCap,
      lineJoin: effectiveLineJoin,
      miterLimit: effectiveMiterLimit,
    };

    if (!nextInDefs) {
      const shapePathD = shapeNodeToPathData(node);
      if (shapePathD) {
        const hasVisibleStroke = !isPaintNone(strokeRaw) && effectiveStrokeWidth > 0;
        const hasVisibleFill = node.tag !== 'line' && !isPaintNone(fillRaw);
        const isStrokeOnly = !hasVisibleFill && hasVisibleStroke;

        if (hasVisibleStroke) {
          hasStrokes = true;
        }
        if (isStrokeOnly) {
          strokeOnlyCount += 1;
        }

        const { segments, openSubpaths } = parseSvgPathToSegments(shapePathD);
        if (segments.length > 0) {
          const strokeConfig: StrokeExpansionStyle = {
            strokeWidth: effectiveStrokeWidth,
            lineCap: effectiveLineCap,
            lineJoin: effectiveLineJoin,
            miterLimit: effectiveMiterLimit,
          };

          if (shouldExpandStrokes && hasVisibleStroke) {
            const expanded = expandStrokeSegments(segments, strokeConfig);
            const finalSegments = hasVisibleFill
              ? mergeFillAndExpandedStroke(segments, expanded, effectiveFillRule)
              : expanded;

            if (finalSegments.length > 0) {
              extractedPathFillRules.push('nonzero');
              extractedPaths.push(transformSegments(finalSegments, combinedMatrix));
              extractedPathFromStroke.push(true);
              expandedStrokeCount += 1;
            }
          } else {
            if (effectiveFillRule === 'evenodd') {
              detectedFillRule = 'evenodd';
            }
            extractedPaths.push(transformSegments(segments, combinedMatrix));
            extractedPathFillRules.push(effectiveFillRule);
            extractedPathFromStroke.push(false);
            openContourCount += openSubpaths;
          }
        }
      }
    }

    for (const child of node.children) {
      inspectNode(child, combinedMatrix, nextInDefs, effectivePaintStyle);
    }
  };

  inspectNode(root, IDENTITY_MATRIX, false, {
    fillRule: 'nonzero',
    fill: '#000',
    stroke: 'none',
    strokeWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    miterLimit: 4,
  });

  return {
    errors: Array.from(new Set(errors)),
    warnings: Array.from(warnings),
    extractedPaths,
    extractedPathFillRules,
    extractedPathFromStroke,
    openContourCount,
    fillRule: detectedFillRule,
    strokeOnlyCount,
    hasStrokes,
    expandedStrokeCount,
  };
}
