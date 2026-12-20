import { buildGlyphLookupMap, resolveCompositeFontUnitPathsNonZero } from '../componentResolver';
import {
  parseSubpaths,
  serializeSubpaths,
  type ParsedSubpath,
  type PathSegment,
} from '../pathGeometry';
import { resolvePreviewDisplayPaths } from '../previewPathResolver';
import type {
  Anchor,
  AnchorClass,
  BoundingBox,
  FontMetrics,
  FontProject,
  GlyphDefinition,
} from '../types';
import {
  BRIDGE_SCHEMA_ID,
  type BridgeArtboardSpec,
  type BridgeLayoutDensity,
  type BridgeManifestGlyphEntry,
  type BridgeManifestV1,
  type BridgeScope,
} from './bridgeTypes';

function roundCoord(n: number): number {
  const rounded = Math.round(n * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Computes the canonical 1pt = 1 font unit artboard geometry from project font metrics.
 */
export function computeBridgeArtboardSpec(metrics: FontMetrics): BridgeArtboardSpec {
  const topPad = Math.max(80, Math.round(metrics.unitsPerEm * 0.12));
  const bottomPad = Math.max(80, Math.round(metrics.unitsPerEm * 0.12));
  const highestY = Math.max(metrics.ascender, metrics.topMarkZoneTop, metrics.capHeight);
  const lowestY = Math.min(metrics.descender, metrics.bottomMarkZoneBottom, -100);
  const baselineFromTop = Math.round(highestY + topPad);
  const height = Math.max(metrics.unitsPerEm, Math.round(highestY - lowestY + topPad + bottomPad));
  const minWidth = Math.max(360, Math.round(metrics.unitsPerEm * 0.45));

  return {
    height,
    baselineFromTop,
    minWidth,
    ascender: metrics.ascender,
    descender: metrics.descender,
    arabicBodyHeight: metrics.arabicBodyHeight,
    capHeight: metrics.capHeight,
    xHeight: metrics.xHeight,
    topMarkZoneBottom: metrics.topMarkZoneBottom,
    topMarkZoneTop: metrics.topMarkZoneTop,
    bottomMarkZoneTop: metrics.bottomMarkZoneTop,
    bottomMarkZoneBottom: metrics.bottomMarkZoneBottom,
    topPad,
    bottomPad,
  };
}

/**
 * Computes artboard width in points for a glyph slot (1pt = 1 font unit).
 * Marks with 0 advance width still get a comfortable working artboard (`minWidth`).
 */
export function computeGlyphArtboardWidth(
  advanceWidth: number,
  spec: BridgeArtboardSpec,
): number {
  if (!Number.isFinite(advanceWidth) || advanceWidth <= 0) {
    return spec.minWidth;
  }
  return Math.max(120, Math.round(advanceWidth));
}

export const ILLUSTRATOR_SAFE_CANVAS_SPAN = 15200;
export const ILLUSTRATOR_MAX_PASTEBOARD_PT = 16383;

export function computeSheetUtilizationPct(
  widthPt: number,
  heightPt: number,
  maxSpan = ILLUSTRATOR_MAX_PASTEBOARD_PT,
): number {
  const maxDim = Math.max(widthPt, heightPt);
  if (!Number.isFinite(maxDim) || maxDim <= 0) return 0;
  return Math.round((maxDim / maxSpan) * 100);
}

export interface BridgeCardPadding {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface BridgePackedCell {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
  row: number;
}

export interface BridgeWorkbookDocChunk {
  cells: BridgePackedCell[];
  gridWidth: number;
  gridHeight: number;
}

export function getBridgeCardPadding(
  unitsPerEm: number,
  includeRulersAndBearings: boolean,
): BridgeCardPadding {
  const s = Math.max(0.5, unitsPerEm / 1000);
  if (!includeRulersAndBearings) {
    return {
      left: Math.round(16 * s),
      right: Math.round(16 * s),
      top: Math.round(40 * s),
      bottom: Math.round(16 * s),
    };
  }
  return {
    left: Math.round(86 * s),
    right: Math.round(88 * s),
    top: Math.round(78 * s),
    bottom: Math.round(62 * s),
  };
}

export const BRIDGE_DENSITY_GAPS: Record<
  BridgeLayoutDensity,
  { gapX: number; gapY: number }
> = {
  compact: { gapX: 24, gapY: 36 },
  balanced: { gapX: 40, gapY: 52 },
  spacious: { gapX: 72, gapY: 84 },
};

export function resolveBridgePackingGaps(
  unitsPerEm: number,
  layoutDensity?: BridgeLayoutDensity,
  artboardGapPt?: number,
): { gapX: number; gapY: number } {
  const s = Math.max(0.5, unitsPerEm / 1000);
  if (layoutDensity && BRIDGE_DENSITY_GAPS[layoutDensity]) {
    const preset = BRIDGE_DENSITY_GAPS[layoutDensity];
    return {
      gapX: Math.max(Math.round(18 * s), Math.round(preset.gapX * s)),
      gapY: Math.max(Math.round(28 * s), Math.round(preset.gapY * s)),
    };
  }
  return {
    gapX: Math.max(
      Math.round(28 * s),
      Math.min(Math.round(120 * s), Math.round((artboardGapPt ?? 200) * 0.2)),
    ),
    gapY: Math.max(Math.round(36 * s), Math.round(52 * s)),
  };
}

/**
 * Computes compact, variable-width RTL row-packed workbook layouts so narrow glyphs
 * (e.g. `alef`, `reh`) sit comfortably beside wide glyphs (`seen`, `sad`) with ZERO
 * wasted horizontal chasms — keeping all 58 roots and 144+ glyphs inside ONE single
 * Adobe Illustrator document within its 16,383pt standard pasteboard limit.
 */
export function computeBridgeWorkbookLayout(
  artboardWidths: number[],
  artboardHeight: number,
  unitsPerEm: number,
  options: {
    gridColumns?: number;
    artboardGapPt?: number;
    layoutDensity?: BridgeLayoutDensity;
    includeRulersAndBearings?: boolean;
    maxPerDocCap?: number;
    maxCanvasSpan?: number;
  } = {},
): {
  docs: BridgeWorkbookDocChunk[];
  docChunks: number;
  maxPerDoc: number;
  cardPad: BridgeCardPadding;
  gapX: number;
  gapY: number;
} {
  const total = artboardWidths.length;
  const includeRulers = options.includeRulersAndBearings !== false;
  const cardPad = getBridgeCardPadding(unitsPerEm, includeRulers);
  const s = Math.max(0.5, unitsPerEm / 1000);
  const { gapX, gapY } = resolveBridgePackingGaps(
    unitsPerEm,
    options.layoutDensity,
    options.artboardGapPt,
  );
  const maxSpan = options.maxCanvasSpan ?? ILLUSTRATOR_SAFE_CANVAS_SPAN;
  const maxPerDocCap = options.maxPerDocCap ?? 1000;
  const abH = Math.max(200, Math.min(6000, Number.isFinite(artboardHeight) ? artboardHeight : 1000));

  if (total === 0) {
    return { docs: [], docChunks: 1, maxPerDoc: maxPerDocCap, cardPad, gapX, gapY };
  }

  const slotWidths = artboardWidths.map((rawW) => {
    const w = Math.max(120, Math.min(6000, Number.isFinite(rawW) ? rawW : 360));
    return { abW: w, outerW: w + cardPad.left + cardPad.right };
  });
  const outerH = abH + cardPad.top + cardPad.bottom;
  const headerReserve = includeRulers ? Math.round(202 * s) : 0;

  // Choose ideal row width so single-document sheets form a balanced landscape spread
  const totalOuterW = slotWidths.reduce((sum, it) => sum + it.outerW + gapX, 0);
  const maxRowsBySpan = Math.max(
    1,
    Math.floor((maxSpan - headerReserve + gapY) / (outerH + gapY)),
  );
  const minRowWidthToFitOneDoc = Math.ceil(totalOuterW / maxRowsBySpan);
  const targetLandscapeW = Math.ceil(Math.sqrt(totalOuterW * (outerH + gapY) * 1.45));
  const rowWidthBudget = Math.min(
    maxSpan,
    Math.max(
      slotWidths.reduce((m, it) => Math.max(m, it.outerW), 360),
      minRowWidthToFitOneDoc,
      Math.min(maxSpan, targetLandscapeW),
    ),
  );

  // Greedy RTL variable-width row packing across 1 or more documents
  const docs: BridgeWorkbookDocChunk[] = [];
  let cursor = 0;

  while (cursor < total) {
    const rows: Array<Array<{ idx: number; abW: number; outerW: number }>> = [];
    let countInDoc = 0;

    while (cursor < total && countInDoc < maxPerDocCap) {
      const currentRow: Array<{ idx: number; abW: number; outerW: number }> = [];
      let rowW = 0;

      while (cursor < total && countInDoc < maxPerDocCap) {
        const item = slotWidths[cursor];
        const needed = currentRow.length === 0 ? item.outerW : gapX + item.outerW;
        if (currentRow.length > 0 && rowW + needed > rowWidthBudget) break;
        currentRow.push({ idx: cursor, abW: item.abW, outerW: item.outerW });
        rowW += needed;
        cursor += 1;
        countInDoc += 1;
      }

      if (currentRow.length > 0) rows.push(currentRow);
      if (rows.length >= maxRowsBySpan) break;
    }

    const rowWidths = rows.map(
      (r) => r.reduce((sum, it) => sum + it.outerW, 0) + Math.max(0, r.length - 1) * gapX,
    );
    const gridWidth = rowWidths.reduce((m, w) => Math.max(m, w), 0);
    const gridHeight = rows.length * outerH + Math.max(0, rows.length - 1) * gapY;

    const cells: BridgePackedCell[] = [];
    rows.forEach((rowItems, rowIdx) => {
      // Arrange Arabic glyphs Right-to-Left starting from the right edge of the workbook
      let rightEdge = gridWidth;
      const cardTop = rowIdx * (outerH + gapY);
      for (const it of rowItems) {
        const cardLeft = rightEdge - it.outerW;
        cells.push({
          index: it.idx,
          x: cardLeft + cardPad.left,
          y: cardTop + cardPad.top,
          width: it.abW,
          height: abH,
          row: rowIdx,
        });
        rightEdge = cardLeft - gapX;
      }
    });

    docs.push({ cells, gridWidth, gridHeight });
  }

  return {
    docs,
    docChunks: Math.max(1, docs.length),
    maxPerDoc: maxPerDocCap,
    cardPad,
    gapX,
    gapY,
  };
}

/**
 * Computes the exact document chunking count used by `01_Create_MAHARIF_Artboards.jsx`
 * using compact variable-width RTL row packing inside Illustrator's 16,383pt canvas.
 */
export function computeIllustratorDocChunks(
  artboardWidths: number[],
  artboardHeight: number,
  gridColumns: number,
  artboardGapPt: number,
  maxPerDocCap = 1000,
  includeRulersAndBearings = true,
  unitsPerEm = 1000,
  layoutDensity?: BridgeLayoutDensity,
): { effCols: number; maxPerDoc: number; docChunks: number } {
  const layout = computeBridgeWorkbookLayout(artboardWidths, artboardHeight, unitsPerEm, {
    gridColumns,
    artboardGapPt,
    layoutDensity,
    includeRulersAndBearings,
    maxPerDocCap,
  });
  const firstDocRows =
    layout.docs[0]?.cells.reduce((m, c) => Math.max(m, c.row + 1), 1) ?? 1;
  const effCols = Math.max(1, Math.ceil((layout.docs[0]?.cells.length ?? 1) / firstDocRows));
  return { effCols, maxPerDoc: maxPerDocCap, docChunks: layout.docChunks };
}

/**
 * Converts a Y-up font-space SVG path string into Y-down Illustrator/SVG artboard coordinates
 * (`svgX = fontX`, `svgY = baselineFromTop - fontY`).
 */
export function fontPathToArtboardSvgPath(
  fontPathD: string,
  baselineFromTop: number,
): string {
  const subpaths = parseSubpaths(fontPathD);
  if (subpaths.length === 0) return '';

  const converted: ParsedSubpath[] = subpaths.map((sp) => ({
    startX: roundCoord(sp.startX),
    startY: roundCoord(baselineFromTop - sp.startY),
    closed: sp.closed,
    segments: sp.segments.map((seg): PathSegment => {
      if (seg.type === 'L') {
        return {
          type: 'L',
          x: roundCoord(seg.x),
          y: roundCoord(baselineFromTop - seg.y),
        };
      }
      if (seg.type === 'Q') {
        return {
          type: 'Q',
          cx: roundCoord(seg.cx),
          cy: roundCoord(baselineFromTop - seg.cy),
          x: roundCoord(seg.x),
          y: roundCoord(baselineFromTop - seg.y),
        };
      }
      return {
        type: 'C',
        x1: roundCoord(seg.x1),
        y1: roundCoord(baselineFromTop - seg.y1),
        x2: roundCoord(seg.x2),
        y2: roundCoord(baselineFromTop - seg.y2),
        x: roundCoord(seg.x),
        y: roundCoord(baselineFromTop - seg.y),
      };
    }),
  }));

  return serializeSubpaths(converted);
}

/**
 * Resolves contour winding & overlaps in font space, converts every contour to Y-down
 * artboard coordinates, and returns a single compound `<path>` payload so inner counters
 * always punch out cleanly in Bridge previews and exported SVG sheets.
 */
export function resolveArtboardSvgDisplayPath(
  fontPaths: readonly string[],
  baselineFromTop: number,
  fillRule: 'nonzero' | 'evenodd' = 'nonzero',
): { d: string; fillRule: 'nonzero' | 'evenodd' } {
  if (fontPaths.length === 0) {
    return { d: '', fillRule };
  }
  const resolved = resolvePreviewDisplayPaths(fontPaths, fillRule);
  const artboardD = resolved.paths
    .map((p) => fontPathToArtboardSvgPath(p, baselineFromTop))
    .filter(Boolean)
    .join(' ');
  return {
    d: artboardD,
    fillRule: resolved.fillRule,
  };
}

/**
 * Converts a Y-down Illustrator/SVG artboard path string back into Y-up MAHARIF font space
 * (`fontX = svgX - originOffsetX`, `fontY = baselineFromTop - (svgY - originOffsetY)`).
 */
export function artboardSvgPathToFontPath(
  artboardSvgPathD: string,
  baselineFromTop: number,
  originOffsetX = 0,
  originOffsetY = 0,
): string {
  const subpaths = parseSubpaths(artboardSvgPathD);
  if (subpaths.length === 0) return '';

  const converted: ParsedSubpath[] = subpaths.map((sp) => ({
    startX: roundCoord(sp.startX - originOffsetX),
    startY: roundCoord(baselineFromTop - (sp.startY - originOffsetY)),
    closed: sp.closed,
    segments: sp.segments.map((seg): PathSegment => {
      if (seg.type === 'L') {
        return {
          type: 'L',
          x: roundCoord(seg.x - originOffsetX),
          y: roundCoord(baselineFromTop - (seg.y - originOffsetY)),
        };
      }
      if (seg.type === 'Q') {
        return {
          type: 'Q',
          cx: roundCoord(seg.cx - originOffsetX),
          cy: roundCoord(baselineFromTop - (seg.cy - originOffsetY)),
          x: roundCoord(seg.x - originOffsetX),
          y: roundCoord(baselineFromTop - (seg.y - originOffsetY)),
        };
      }
      return {
        type: 'C',
        x1: roundCoord(seg.x1 - originOffsetX),
        y1: roundCoord(baselineFromTop - (seg.y1 - originOffsetY)),
        x2: roundCoord(seg.x2 - originOffsetX),
        y2: roundCoord(baselineFromTop - (seg.y2 - originOffsetY)),
        x: roundCoord(seg.x - originOffsetX),
        y: roundCoord(baselineFromTop - (seg.y - originOffsetY)),
      };
    }),
  }));

  return serializeSubpaths(converted);
}

/**
 * Computes bounds of font-space path strings.
 */
export function computeFontPathsBounds(paths: string[]): BoundingBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const pushPt = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  for (const d of paths) {
    const subpaths = parseSubpaths(d);
    for (const sp of subpaths) {
      pushPt(sp.startX, sp.startY);
      for (const seg of sp.segments) {
        if (seg.type === 'L') {
          pushPt(seg.x, seg.y);
        } else if (seg.type === 'Q') {
          pushPt(seg.cx, seg.cy);
          pushPt(seg.x, seg.y);
        } else {
          pushPt(seg.x1, seg.y1);
          pushPt(seg.x2, seg.y2);
          pushPt(seg.x, seg.y);
        }
      }
    }
  }

  if (!Number.isFinite(minX)) return null;
  return {
    minX: roundCoord(minX),
    minY: roundCoord(minY),
    maxX: roundCoord(maxX),
    maxY: roundCoord(maxY),
    width: roundCoord(maxX - minX),
    height: roundCoord(maxY - minY),
  };
}

/**
 * Deterministic 32-bit FNV-1a hex fingerprint of a glyph's rounded outline geometry,
 * advanceWidth, and anchors so Diff Sync accurately skips untouched glyphs.
 */
export function computeGlyphGeometryFingerprint(
  paths: string[],
  advanceWidth: number,
  anchors: Array<{ name: string; x: number; y: number }> = [],
): string {
  const normalizedParts: string[] = [`aw:${Math.round(advanceWidth)}`];

  for (const d of paths) {
    const subpaths = parseSubpaths(d);
    for (const sp of subpaths) {
      const segTokens = sp.segments.map((seg) => {
        if (seg.type === 'L') return `L${Math.round(seg.x)},${Math.round(seg.y)}`;
        if (seg.type === 'Q') {
          return `Q${Math.round(seg.cx)},${Math.round(seg.cy)},${Math.round(seg.x)},${Math.round(seg.y)}`;
        }
        return `C${Math.round(seg.x1)},${Math.round(seg.y1)},${Math.round(seg.x2)},${Math.round(seg.y2)},${Math.round(seg.x)},${Math.round(seg.y)}`;
      });
      normalizedParts.push(
        `M${Math.round(sp.startX)},${Math.round(sp.startY)}:${segTokens.join(';')}:${sp.closed ? 'Z' : 'O'}`,
      );
    }
  }

  const sortedAnchors = [...anchors]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((a) => `A:${a.name}:${Math.round(a.x)},${Math.round(a.y)}`);
  normalizedParts.push(...sortedAnchors);

  const payload = normalizedParts.join('|');
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `fnv1a:${hash.toString(16).padStart(8, '0')}`;
}

export interface ResolvedMasterGlyphSnapshot {
  paths: string[];
  advanceWidth: number;
  leftSideBearing: number;
  rightSideBearing: number;
  anchors: Anchor[];
  metrics: FontMetrics;
  masterLabel: string;
}

/**
 * Resolves a glyph's effective outlines, metrics, and anchors for either the default
 * project master or a specific Variable Font master.
 */
export function resolveMasterGlyphData(
  project: FontProject,
  glyph: GlyphDefinition,
  masterId: string | null,
  glyphsById?: Map<string, GlyphDefinition>,
): ResolvedMasterGlyphSnapshot {
  const lookup = glyphsById ?? buildGlyphLookupMap(project.glyphs);
  const vf = project.variableFont;
  const master =
    vf?.enabled && masterId
      ? vf.masters.find((m) => m.id === masterId) ?? null
      : null;

  if (master && !master.isDefault) {
    const layer = master.glyphLayers[glyph.id];
    const paths =
      layer?.normalizedPathData && layer.normalizedPathData.length > 0
        ? layer.normalizedPathData
        : resolveCompositeFontUnitPathsNonZero(glyph, lookup);
    const aw = layer ? layer.advanceWidth : glyph.metrics.advanceWidth;
    const lsb = layer ? layer.leftSideBearing : glyph.metrics.leftSideBearing;
    const bounds = computeFontPathsBounds(paths);
    const rsb = bounds ? Math.round(aw - bounds.maxX) : glyph.metrics.rightSideBearing;
    const coords = Object.entries(master.location)
      .map(([tag, val]) => `${tag}=${Math.round(val)}`)
      .join(', ');
    return {
      paths,
      advanceWidth: aw,
      leftSideBearing: lsb,
      rightSideBearing: rsb,
      anchors: layer?.anchors ?? glyph.anchors,
      metrics: master.metrics ?? project.metrics,
      masterLabel: coords ? `${master.nameEn} (${coords})` : master.nameEn,
    };
  }

  const paths = resolveCompositeFontUnitPathsNonZero(glyph, lookup);
  return {
    paths,
    advanceWidth: glyph.metrics.advanceWidth,
    leftSideBearing: glyph.metrics.leftSideBearing,
    rightSideBearing: glyph.metrics.rightSideBearing,
    anchors: glyph.anchors,
    metrics: project.metrics,
    masterLabel: `${project.metadata.styleName || 'Regular'} (Default)`,
  };
}

export function inferAnchorClassFromName(name: string): AnchorClass {
  const normalized = name.trim().toLowerCase();
  if (normalized === 'top' || normalized === 'above') return 'top';
  if (normalized === 'bottom' || normalized === 'below') return 'bottom';
  if (normalized === 'mark_top' || normalized === '_top') return 'mark_top';
  if (normalized === 'mark_bottom' || normalized === '_bottom') return 'mark_bottom';
  if (normalized === 'entry') return 'entry';
  if (normalized === 'exit') return 'exit';
  return 'custom';
}

/**
 * Builds the canonical `maharif-bridge.v1.json` manifest for a chosen set of glyphs.
 */
export function buildBridgeManifestForSelection(
  project: FontProject,
  glyphs: GlyphDefinition[],
  scope: BridgeScope,
  masterId: string | null,
): BridgeManifestV1 {
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const vf = project.variableFont;
  const master =
    vf?.enabled && masterId
      ? vf.masters.find((m) => m.id === masterId) ?? null
      : null;
  const effectiveMetrics = master?.metrics ?? project.metrics;
  const artboard = computeBridgeArtboardSpec(effectiveMetrics);

  const coordsLabel = master
    ? Object.entries(master.location)
        .map(([tag, val]) => `${tag}=${Math.round(val)}`)
        .join(', ')
    : '';
  const masterLabel = master
    ? coordsLabel
      ? `${master.nameEn} (${coordsLabel})`
      : master.nameEn
    : `${project.metadata.styleName || 'Regular'} (Default)`;

  const entries: BridgeManifestGlyphEntry[] = glyphs.map((glyph, idx) => {
    const resolved = resolveMasterGlyphData(project, glyph, masterId, glyphsById);
    const safeFilename = glyph.productionName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const anchors = resolved.anchors.map((a) => ({
      name: a.name,
      anchorClass: a.anchorClass,
      x: Math.round(a.x),
      y: Math.round(a.y),
    }));

    return {
      glyphId: glyph.id,
      productionName: glyph.productionName,
      arabicName: glyph.arabicName,
      transliteration: glyph.transliteration,
      referenceDisplay: glyph.referenceDisplay,
      unicode: glyph.unicode,
      form: glyph.form,
      category: glyph.category,
      artboardIndex: idx,
      advanceWidth: Math.round(resolved.advanceWidth),
      leftSideBearing: Math.round(resolved.leftSideBearing),
      rightSideBearing: Math.round(resolved.rightSideBearing),
      svgFile: `glyphs/${safeFilename}.svg`,
      anchors,
      hasSourceArtwork: resolved.paths.length > 0,
      sourceHash: computeGlyphGeometryFingerprint(
        resolved.paths,
        resolved.advanceWidth,
        anchors,
      ),
    };
  });

  return {
    schema: BRIDGE_SCHEMA_ID,
    generatedAt: new Date().toISOString(),
    projectId: project.id,
    projectName: project.metadata.familyName,
    styleName: project.metadata.styleName,
    masterId: master ? master.id : null,
    masterLabel,
    unitsPerEm: effectiveMetrics.unitsPerEm,
    scope,
    artboard,
    glyphs: entries,
  };
}
