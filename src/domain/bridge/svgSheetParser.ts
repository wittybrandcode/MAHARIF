import {
  IDENTITY_MATRIX,
  multiplyMatrix,
  parseSvgPathToSegments,
  parseTransformAttribute,
  serializeSegments,
  transformSegments,
  type Matrix2D,
} from '../svg/svgShapes';
import { parseSvgXml, type SimpleXmlNode } from '../svg/svgXmlScanner';
import type { Anchor, FontProject } from '../types';
import { canonicalizeImportedSvgPaths } from '../vector/canonicalOutlinePipeline';
import {
  artboardSvgPathToFontPath,
  computeBridgeArtboardSpec,
  computeFontPathsBounds,
  computeGlyphGeometryFingerprint,
  inferAnchorClassFromName,
} from './bridgeMath';
import { BRIDGE_SCHEMA_ID, type BridgeParsedGlyphImport } from './bridgeTypes';

export interface ParsedUniversalSvgSheet {
  ok: boolean;
  isUniversalSheet: boolean;
  projectId: string | null;
  masterId: string | null;
  unitsPerEm: number | null;
  baselineFromTop: number | null;
  glyphs: BridgeParsedGlyphImport[];
  warnings: string[];
  errors: string[];
}

interface GuideCellFrame {
  x: number;
  y: number;
  width: number;
  height: number;
  baselineFromTop: number | null;
}

/**
 * Decodes Adobe Illustrator's SVG XML ID escape sequences (e.g., `_x2E_` -> `.`, `_x5F_` -> `_`)
 * and strips Illustrator duplicate suffixes like `_1_`.
 */
export function decodeIllustratorSvgId(rawId: string): string {
  if (!rawId) return '';
  return rawId
    .replace(/_x([0-9a-fA-F]{2,4})_/g, (_, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : _;
    })
    .replace(/_\d+_$/, '');
}

function shapeNodeToPathD(node: SimpleXmlNode): string | null {
  const num = (k: string, fb = 0) => {
    const v = Number(node.attrs[k]);
    return Number.isFinite(v) ? v : fb;
  };
  if (node.tag === 'path') return node.attrs.d ?? null;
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
    const pts = (node.attrs.points ?? '')
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    if (pts.length < 4) return null;
    const cmds: string[] = [`M ${pts[0]} ${pts[1]}`];
    for (let i = 2; i + 1 < pts.length; i += 2) {
      cmds.push(`L ${pts[i]} ${pts[i + 1]}`);
    }
    if (node.tag === 'polygon') cmds.push('Z');
    return cmds.join(' ');
  }
  return null;
}

function collectCellPathsWithRule(
  node: SimpleXmlNode,
  accumulatedMatrix: Matrix2D,
  inheritedFillRule: 'nonzero' | 'evenodd',
  outPaths: Array<{ d: string; fillRule: 'nonzero' | 'evenodd' }>,
): void {
  const localTransform = node.attrs.transform
    ? parseTransformAttribute(node.attrs.transform).matrix
    : IDENTITY_MATRIX;
  const nextMatrix = multiplyMatrix(accumulatedMatrix, localTransform);

  const rawRule = (node.attrs['fill-rule'] ?? '').toLowerCase();
  const fillRule: 'nonzero' | 'evenodd' =
    rawRule === 'evenodd'
      ? 'evenodd'
      : rawRule === 'nonzero'
        ? 'nonzero'
        : inheritedFillRule;

  const rawD = shapeNodeToPathD(node);
  if (rawD) {
    const { segments } = parseSvgPathToSegments(rawD);
    if (segments.length > 0) {
      const transformed = transformSegments(segments, nextMatrix);
      const serialized = serializeSegments(transformed);
      if (serialized) outPaths.push({ d: serialized, fillRule });
    }
  }

  for (const child of node.children) {
    collectCellPathsWithRule(child, nextMatrix, fillRule, outPaths);
  }
}

function findNodeByDecodedId(node: SimpleXmlNode, targetId: string): SimpleXmlNode | null {
  const id = node.attrs.id ?? '';
  if (id === targetId || decodeIllustratorSvgId(id) === targetId) return node;
  for (const child of node.children) {
    const found = findNodeByDecodedId(child, targetId);
    if (found) return found;
  }
  return null;
}

function extractGuideCellFrames(guidesLayer: SimpleXmlNode | null): Map<string, GuideCellFrame> {
  const frames = new Map<string, GuideCellFrame>();
  if (!guidesLayer) return frames;

  const scan = (node: SimpleXmlNode, currentName: string | null) => {
    const decodedId = decodeIllustratorSvgId(node.attrs.id ?? '');
    let nextName = currentName;
    if (
      decodedId.startsWith('guide-') &&
      !decodedId.startsWith('guide-rect-') &&
      !decodedId.startsWith('guide-base-') &&
      !decodedId.startsWith('guide-zone-')
    ) {
      nextName = decodedId.slice('guide-'.length).toLowerCase();
    } else if (decodedId.startsWith('guide-rect-')) {
      nextName = decodedId.slice('guide-rect-'.length).toLowerCase();
    } else if (decodedId.startsWith('guide-base-')) {
      nextName = decodedId.slice('guide-base-'.length).toLowerCase();
    }

    if (node.tag === 'rect' && nextName && !decodedId.startsWith('guide-zone-')) {
      const isCanonicalRect = decodedId.startsWith('guide-rect-');
      const existing = frames.get(nextName);
      if (isCanonicalRect || !existing) {
        const x = Number(node.attrs.x);
        const y = Number(node.attrs.y);
        const w = Number(node.attrs.width);
        const h = Number(node.attrs.height);
        if (
          Number.isFinite(x) &&
          Number.isFinite(y) &&
          Number.isFinite(w) &&
          Number.isFinite(h) &&
          w > 0 &&
          h > 0
        ) {
          frames.set(nextName, {
            x,
            y,
            width: w,
            height: h,
            baselineFromTop: existing?.baselineFromTop ?? null,
          });
        }
      }
    }

    if (node.tag === 'line' && nextName) {
      const y1 = Number(node.attrs.y1);
      const y2 = Number(node.attrs.y2);
      const isHorizontal = Number.isFinite(y1) && (!Number.isFinite(y2) || Math.abs(y1 - y2) < 1);
      const stroke = (node.attrs.stroke ?? '').toLowerCase();
      const isCanonicalBase = decodedId.startsWith('guide-base-');
      if (isHorizontal && (isCanonicalBase || stroke === '#8cc63f')) {
        const existing = frames.get(nextName);
        if (existing && (isCanonicalBase || existing.baselineFromTop === null)) {
          existing.baselineFromTop = Math.round(y1 - existing.y);
        }
      }
    }

    for (const child of node.children) {
      scan(child, nextName);
    }
  };

  scan(guidesLayer, null);
  return frames;
}

/**
 * Parses a scriptless Universal MAHARIF SVG Sheet (edited in Illustrator, Figma,
 * Inkscape, or Affinity Designer — even after Illustrator strips `data-*` attributes
 * and encodes dots as `_x2E_`) back into 1:1 font-unit glyph outlines & anchors.
 */
export function parseUniversalSvgSheet(
  rawSvgText: string,
  project: FontProject,
  sourceFilename = 'sheet.svg',
): ParsedUniversalSvgSheet {
  const { root, error } = parseSvgXml(rawSvgText);
  if (!root || error) {
    return {
      ok: false,
      isUniversalSheet: false,
      projectId: null,
      masterId: null,
      unitsPerEm: null,
      baselineFromTop: null,
      glyphs: [],
      warnings: [],
      errors: [error ?? 'Unable to parse SVG sheet XML.'],
    };
  }

  const schemaAttr = root.attrs['data-maharif-bridge'] ?? '';
  const glyphsLayer = findNodeByDecodedId(root, '_GLYPHS');
  const isUniversalSheet = schemaAttr === BRIDGE_SCHEMA_ID || Boolean(glyphsLayer);

  if (!isUniversalSheet || !glyphsLayer) {
    return {
      ok: false,
      isUniversalSheet: false,
      projectId: null,
      masterId: null,
      unitsPerEm: null,
      baselineFromTop: null,
      glyphs: [],
      warnings: [],
      errors: ['SVG is not a MAHARIF Universal Sheet (missing _GLYPHS layer).'],
    };
  }

  const fallbackSpec = computeBridgeArtboardSpec(project.metrics);
  const rawRootBaseline = Number(root.attrs['data-baseline-from-top']);
  const rootBaselineFromTop =
    Number.isFinite(rawRootBaseline) && rawRootBaseline > 0
      ? rawRootBaseline
      : fallbackSpec.baselineFromTop;
  const rootUpm = Number(root.attrs['data-upm']);
  const projectId = root.attrs['data-project-id'] || null;
  const masterId = root.attrs['data-master-id'] || null;

  const guidesLayer = findNodeByDecodedId(root, '_MAHARIF_GUIDES');
  const guideFramesByName = extractGuideCellFrames(guidesLayer);

  const glyphById = new Map(project.glyphs.map((g) => [g.id, g]));
  const glyphByName = new Map(project.glyphs.map((g) => [g.productionName.toLowerCase(), g]));

  // Build spatial lookup of cells for anchor recovery when Illustrator strips data-* attributes
  const cellFramesByGlyphId = new Map<string, GuideCellFrame & { glyphId: string; name: string }>();

  const glyphs: BridgeParsedGlyphImport[] = [];
  const warnings: string[] = [];

  // First pass: collect cell frames for spatial anchor matching
  for (const cellNode of glyphsLayer.children) {
    if (cellNode.tag !== 'g') continue;
    const rawGlyphId = cellNode.attrs['data-maharif-glyph-id'] ?? '';
    const decodedId = decodeIllustratorSvgId(cellNode.attrs.id ?? '');
    const rawName =
      cellNode.attrs['data-maharif-name'] ??
      (decodedId.startsWith('maharif-cell-') ? decodedId.slice('maharif-cell-'.length) : '');
    const slot =
      (rawGlyphId ? glyphById.get(rawGlyphId) : undefined) ??
      (rawName ? glyphByName.get(rawName.toLowerCase()) : undefined);
    if (!slot) continue;

    const parseOptNum = (raw: string | undefined): number =>
      raw !== undefined && raw.trim() !== '' ? Number(raw) : NaN;
    const guideFrame = guideFramesByName.get(slot.productionName.toLowerCase());
    const attrX = parseOptNum(cellNode.attrs['data-cell-x']);
    const attrY = parseOptNum(cellNode.attrs['data-cell-y']);
    const attrW = parseOptNum(cellNode.attrs['data-cell-w']);
    const attrH = parseOptNum(cellNode.attrs['data-cell-h']);
    const attrBase = parseOptNum(cellNode.attrs['data-baseline-from-top']);

    const cellX = Number.isFinite(attrX) ? attrX : (guideFrame?.x ?? 0);
    const cellY = Number.isFinite(attrY) ? attrY : (guideFrame?.y ?? 0);
    const cellW = Number.isFinite(attrW) && attrW > 0 ? attrW : (guideFrame?.width ?? slot.metrics.advanceWidth);
    const cellH = Number.isFinite(attrH) && attrH > 0 ? attrH : (guideFrame?.height ?? fallbackSpec.height);
    const cellBaseline =
      Number.isFinite(attrBase) && attrBase > 0
        ? attrBase
        : (guideFrame?.baselineFromTop ?? rootBaselineFromTop);

    cellFramesByGlyphId.set(slot.id, {
      glyphId: slot.id,
      name: slot.productionName,
      x: cellX,
      y: cellY,
      width: cellW,
      height: cellH,
      baselineFromTop: cellBaseline,
    });
  }

  // Collect anchors from optional `_ANCHORS` layer (works with data-* OR Illustrator-stripped IDs/geometry)
  const anchorsLayer = findNodeByDecodedId(root, '_ANCHORS');
  const rawAnchorsByGlyphId = new Map<string, Array<{ name: string; cx: number; cy: number }>>();
  if (anchorsLayer) {
    const scanAnchors = (node: SimpleXmlNode, inheritedGlyphId: string | null) => {
      const decodedId = decodeIllustratorSvgId(node.attrs.id ?? '');
      let gid = node.attrs['data-maharif-glyph-id'] || inheritedGlyphId;
      if (!gid && decodedId.startsWith('anchors-')) {
        const matched = glyphByName.get(decodedId.slice('anchors-'.length).toLowerCase());
        if (matched) gid = matched.id;
      }

      if (node.tag === 'circle' || node.tag === 'ellipse') {
        const cx = Number(node.attrs.cx);
        const cy = Number(node.attrs.cy);
        if (Number.isFinite(cx) && Number.isFinite(cy)) {
          let resolvedGid = gid;
          if (!resolvedGid) {
            for (const frame of cellFramesByGlyphId.values()) {
              if (
                cx >= frame.x - 100 &&
                cx <= frame.x + frame.width + 100 &&
                cy >= frame.y - 100 &&
                cy <= frame.y + frame.height + 100
              ) {
                resolvedGid = frame.glyphId;
                break;
              }
            }
          }
          if (resolvedGid) {
            let anchorName = node.attrs['data-anchor-name'] || '';
            if (!anchorName && decodedId.startsWith('anchor-')) {
              const lastDash = decodedId.lastIndexOf('-');
              anchorName = lastDash > 6 ? decodedId.slice(lastDash + 1) : 'top';
            }
            if (!anchorName) anchorName = 'top';
            const list = rawAnchorsByGlyphId.get(resolvedGid) ?? [];
            list.push({ name: anchorName, cx, cy });
            rawAnchorsByGlyphId.set(resolvedGid, list);
          }
        }
      }

      for (const child of node.children) {
        scanAnchors(child, gid);
      }
    };
    scanAnchors(anchorsLayer, null);
  }

  // Second pass: extract paths in exact 1:1 font coordinates
  for (const cellNode of glyphsLayer.children) {
    if (cellNode.tag !== 'g') continue;
    const rawGlyphId = cellNode.attrs['data-maharif-glyph-id'] ?? '';
    const decodedId = decodeIllustratorSvgId(cellNode.attrs.id ?? '');
    const rawName =
      cellNode.attrs['data-maharif-name'] ??
      (decodedId.startsWith('maharif-cell-') ? decodedId.slice('maharif-cell-'.length) : '');
    const slot =
      (rawGlyphId ? glyphById.get(rawGlyphId) : undefined) ??
      (rawName ? glyphByName.get(rawName.toLowerCase()) : undefined);

    if (!slot) continue;

    const frame = cellFramesByGlyphId.get(slot.id);
    if (!frame) continue;

    const advanceAttr = Number(cellNode.attrs['data-advance']);
    const advanceWidth =
      Number.isFinite(advanceAttr) && advanceAttr >= 0
        ? Math.round(advanceAttr)
        : frame.width > 0
          ? Math.round(frame.width)
          : null;

    // Apply cell's own transform (if Illustrator kept it) so all coordinates land in sheet global space,
    // OR if Illustrator baked translate(cellX, cellY) into children and removed transform, they are ALREADY in global space!
    const cellMatrix = cellNode.attrs.transform
      ? parseTransformAttribute(cellNode.attrs.transform).matrix
      : IDENTITY_MATRIX;

    const globalSheetPaths: Array<{ d: string; fillRule: 'nonzero' | 'evenodd' }> = [];
    for (const child of cellNode.children) {
      collectCellPathsWithRule(child, cellMatrix, 'nonzero', globalSheetPaths);
    }

    if (globalSheetPaths.length === 0) continue;

    // Subtract cell global origin (frame.x, frame.y) to restore exact 1:1 artboard-local coordinates
    const rawFontPaths: string[] = [];
    const rawFillRules: Array<'nonzero' | 'evenodd'> = [];
    for (const entry of globalSheetPaths) {
      const fontD = artboardSvgPathToFontPath(
        entry.d,
        frame.baselineFromTop ?? rootBaselineFromTop,
        frame.x,
        frame.y,
      );
      if (!fontD) continue;
      rawFontPaths.push(fontD);
      rawFillRules.push(entry.fillRule);
    }

    if (rawFontPaths.length === 0) continue;

    const canonical = canonicalizeImportedSvgPaths(rawFontPaths, {
      fillRule: rawFillRules.includes('evenodd') ? 'evenodd' : 'nonzero',
      perPathFillRules: rawFillRules,
      convertEvenOddToNonZero: true,
    });
    const normalizedPathData = canonical.paths;
    if (normalizedPathData.length === 0) continue;

    const boundsInFontUnits = computeFontPathsBounds(normalizedPathData);

    const cellAnchorsRaw = rawAnchorsByGlyphId.get(slot.id) ?? [];
    const cellBaseline = frame.baselineFromTop ?? rootBaselineFromTop;
    const anchors: Anchor[] = cellAnchorsRaw.map((a, idx) => ({
      id: `bridge_anchor_${slot.id}_${idx}_${a.name}`,
      name: a.name,
      anchorClass: inferAnchorClassFromName(a.name),
      x: Math.round(a.cx - frame.x),
      y: Math.round(frame.y + cellBaseline - a.cy),
    }));

    const effectiveAw = advanceWidth ?? slot.metrics.advanceWidth;
    const importedHash = computeGlyphGeometryFingerprint(
      normalizedPathData,
      effectiveAw,
      anchors,
    );

    glyphs.push({
      glyphId: slot.id,
      productionName: slot.productionName,
      normalizedPathData,
      fillRule: 'nonzero',
      boundsInFontUnits,
      advanceWidth,
      anchors,
      warnings: [],
      sourceFilename,
      importedHash,
    });
  }

  if (Number.isFinite(rootUpm) && rootUpm > 0 && rootUpm !== project.metrics.unitsPerEm) {
    warnings.push(
      `Sheet UPM (${rootUpm}) differs from project UPM (${project.metrics.unitsPerEm}).`,
    );
  }

  return {
    ok: glyphs.length > 0,
    isUniversalSheet: true,
    projectId,
    masterId,
    unitsPerEm: Number.isFinite(rootUpm) && rootUpm > 0 ? rootUpm : null,
    baselineFromTop: rootBaselineFromTop,
    glyphs,
    warnings,
    errors: glyphs.length === 0 ? ['No drawn glyphs found inside the SVG sheet _GLYPHS layer.'] : [],
  };
}
