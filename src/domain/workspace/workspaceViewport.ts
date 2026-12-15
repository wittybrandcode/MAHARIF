import { computeCompositeBounds } from '../componentResolver';
import type {
  BoundingBox,
  FontMetrics,
  GlyphDefinition,
  UnitsPerEm,
} from '../types';

export interface WorkspaceViewport {
  /** Screen X coordinate (px relative to canvas SVG origin) where font X = 0 resides. */
  originScreenX: number;
  /** Screen Y coordinate (px relative to canvas SVG origin) where font Y = 0 (Baseline) resides. */
  originScreenY: number;
  /** Zoom scale expressed in screen pixels per single font unit. */
  pixelsPerUnit: number;
}

export function getReferencePixelsPerUnit(unitsPerEm: UnitsPerEm): number {
  return 450 / unitsPerEm;
}

export function clampPixelsPerUnit(ppu: number, unitsPerEm: UnitsPerEm): number {
  const factor = 1000 / unitsPerEm;
  const min = 0.04 * factor;
  const max = Math.max(16, 24 * factor);
  return Math.min(max, Math.max(min, ppu));
}

export function fontToScreen(
  viewport: WorkspaceViewport,
  fontX: number,
  fontY: number,
): { x: number; y: number } {
  return {
    x: viewport.originScreenX + fontX * viewport.pixelsPerUnit,
    y: viewport.originScreenY - fontY * viewport.pixelsPerUnit,
  };
}

export function screenToFont(
  viewport: WorkspaceViewport,
  screenX: number,
  screenY: number,
): { x: number; y: number } {
  const ppu = Math.max(1e-6, viewport.pixelsPerUnit);
  return {
    x: (screenX - viewport.originScreenX) / ppu,
    y: (viewport.originScreenY - screenY) / ppu,
  };
}

export function zoomViewportAtPoint(
  viewport: WorkspaceViewport,
  nextPpuRaw: number,
  anchorScreenX: number,
  anchorScreenY: number,
  unitsPerEm: UnitsPerEm,
): WorkspaceViewport {
  const nextPpu = clampPixelsPerUnit(nextPpuRaw, unitsPerEm);
  const focalFont = screenToFont(viewport, anchorScreenX, anchorScreenY);
  return {
    pixelsPerUnit: nextPpu,
    originScreenX: anchorScreenX - focalFont.x * nextPpu,
    originScreenY: anchorScreenY + focalFont.y * nextPpu,
  };
}

export function getTransformedGlyphBounds(
  glyph: GlyphDefinition,
  glyphsById?: ReadonlyMap<string, GlyphDefinition>,
): BoundingBox | null {
  return computeCompositeBounds(glyph, glyphsById);
}

export function computeFitGlyphViewport(
  canvasWidth: number,
  canvasHeight: number,
  fontMetrics: FontMetrics,
  glyph: GlyphDefinition,
  glyphsById?: ReadonlyMap<string, GlyphDefinition>,
): WorkspaceViewport {
  const safeW = Math.max(240, canvasWidth);
  const safeH = Math.max(240, canvasHeight);
  const bounds = getTransformedGlyphBounds(glyph, glyphsById);

  const minFontX = Math.min(-fontMetrics.unitsPerEm * 0.08, bounds?.minX ?? 0);
  const maxFontX = Math.max(
    glyph.metrics.advanceWidth + fontMetrics.unitsPerEm * 0.08,
    bounds?.maxX ?? glyph.metrics.advanceWidth,
  );
  const minFontY = Math.min(fontMetrics.descender - fontMetrics.unitsPerEm * 0.06, bounds?.minY ?? 0);
  const maxFontY = Math.max(fontMetrics.ascender + fontMetrics.unitsPerEm * 0.08, bounds?.maxY ?? fontMetrics.ascender);

  const spanX = Math.max(200, maxFontX - minFontX);
  const spanY = Math.max(200, maxFontY - minFontY);

  const padPx = 56;
  const ppu = clampPixelsPerUnit(
    Math.min((safeW - padPx * 2) / spanX, (safeH - padPx * 2) / spanY),
    fontMetrics.unitsPerEm,
  );

  const centerFontX = (minFontX + maxFontX) / 2;
  const centerFontY = (minFontY + maxFontY) / 2;

  return {
    pixelsPerUnit: ppu,
    originScreenX: safeW / 2 - centerFontX * ppu,
    originScreenY: safeH / 2 + centerFontY * ppu,
  };
}

export function computeFitWidthViewport(
  canvasWidth: number,
  canvasHeight: number,
  fontMetrics: FontMetrics,
  glyph: GlyphDefinition,
  glyphsById?: ReadonlyMap<string, GlyphDefinition>,
): WorkspaceViewport {
  const safeW = Math.max(240, canvasWidth);
  const safeH = Math.max(240, canvasHeight);
  const bounds = getTransformedGlyphBounds(glyph, glyphsById);

  const minFontX = Math.min(-fontMetrics.unitsPerEm * 0.06, bounds?.minX ?? 0);
  const maxFontX = Math.max(
    glyph.metrics.advanceWidth + fontMetrics.unitsPerEm * 0.06,
    bounds?.maxX ?? glyph.metrics.advanceWidth,
  );
  const spanX = Math.max(200, maxFontX - minFontX);
  const padPx = 64;
  const ppu = clampPixelsPerUnit((safeW - padPx * 2) / spanX, fontMetrics.unitsPerEm);

  const centerFontX = (minFontX + maxFontX) / 2;
  const centerFontY = (fontMetrics.ascender + fontMetrics.descender) / 2;

  return {
    pixelsPerUnit: ppu,
    originScreenX: safeW / 2 - centerFontX * ppu,
    originScreenY: safeH / 2 + centerFontY * ppu,
  };
}

export function computeHundredPercentViewport(
  canvasWidth: number,
  canvasHeight: number,
  fontMetrics: FontMetrics,
  glyph: GlyphDefinition,
): WorkspaceViewport {
  const safeW = Math.max(240, canvasWidth);
  const safeH = Math.max(240, canvasHeight);
  const ppu = getReferencePixelsPerUnit(fontMetrics.unitsPerEm);
  const centerFontX = glyph.metrics.advanceWidth / 2;
  const centerFontY = fontMetrics.arabicBodyHeight * 0.5;
  return {
    pixelsPerUnit: ppu,
    originScreenX: safeW / 2 - centerFontX * ppu,
    originScreenY: safeH / 2 + centerFontY * ppu,
  };
}

/* -------------------------------------------------------------------------- */
/* Vector Node Extraction (for Node-level Snap Target & Overlay)              */
/* -------------------------------------------------------------------------- */

export function extractTransformedPathNodes(
  glyph: GlyphDefinition,
  maxNodes = 400,
): Array<{ x: number; y: number }> {
  if (!glyph.asset) return [];
  const { scaleX, scaleY, offsetX, offsetY } = glyph.metrics;
  const nodes: Array<{ x: number; y: number }> = [];
  const tokenRegex = /([MLCZ])|([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/g;

  for (const d of glyph.asset.normalizedPathData) {
    const tokens = d.match(tokenRegex);
    if (!tokens) continue;
    let i = 0;
    let cmd = '';
    while (i < tokens.length && nodes.length < maxNodes) {
      const t = tokens[i];
      if (t === 'M' || t === 'L' || t === 'C' || t === 'Z') {
        cmd = t;
        i++;
        if (cmd === 'Z') continue;
      }
      if (cmd === 'M' || cmd === 'L') {
        const x = Number(tokens[i]);
        const y = Number(tokens[i + 1]);
        i += 2;
        if (Number.isFinite(x) && Number.isFinite(y)) {
          nodes.push({ x: x * scaleX + offsetX, y: y * scaleY + offsetY });
        }
      } else if (cmd === 'C') {
        const x = Number(tokens[i + 4]);
        const y = Number(tokens[i + 5]);
        i += 6;
        if (Number.isFinite(x) && Number.isFinite(y)) {
          nodes.push({ x: x * scaleX + offsetX, y: y * scaleY + offsetY });
        }
      } else {
        i++;
      }
    }
  }
  return nodes;
}

export interface OutlineOnCurveNode {
  id: string;
  x: number;
  y: number;
  kind: 'move' | 'line' | 'curve';
}

export interface OutlineControlHandle {
  id: string;
  x: number;
  y: number;
  anchorX: number;
  anchorY: number;
}

export interface TransformedOutlineDetails {
  onCurveNodes: OutlineOnCurveNode[];
  controlHandles: OutlineControlHandle[];
  contourCount: number;
}

/**
 * Extracts exact transformed on-curve nodes and cubic Bezier control handles
 * from normalized SVG path data (M, L, C, Z) in font coordinates.
 */
export function extractTransformedOutlineDetails(
  glyph: GlyphDefinition,
  maxPoints = 600,
): TransformedOutlineDetails {
  if (!glyph.asset) {
    return { onCurveNodes: [], controlHandles: [], contourCount: 0 };
  }
  const { scaleX, scaleY, offsetX, offsetY } = glyph.metrics;
  const onCurveNodes: OutlineOnCurveNode[] = [];
  const controlHandles: OutlineControlHandle[] = [];
  let contourCount = 0;

  const tx = (rawX: number) => rawX * scaleX + offsetX;
  const ty = (rawY: number) => rawY * scaleY + offsetY;
  const tokenRegex = /([MLCZ])|([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/g;

  for (let pIdx = 0; pIdx < glyph.asset.normalizedPathData.length; pIdx++) {
    const d = glyph.asset.normalizedPathData[pIdx];
    const tokens = d.match(tokenRegex);
    if (!tokens) continue;

    let i = 0;
    let cmd = '';
    let curX = 0;
    let curY = 0;

    while (i < tokens.length && onCurveNodes.length < maxPoints) {
      const t = tokens[i];
      if (t === 'M' || t === 'L' || t === 'C' || t === 'Z') {
        cmd = t;
        i++;
        if (cmd === 'Z') continue;
      }

      if (cmd === 'M' || cmd === 'L') {
        const rx = Number(tokens[i]);
        const ry = Number(tokens[i + 1]);
        i += 2;
        if (Number.isFinite(rx) && Number.isFinite(ry)) {
          const x = tx(rx);
          const y = ty(ry);
          if (cmd === 'M') contourCount++;
          onCurveNodes.push({
            id: `node_${pIdx}_${onCurveNodes.length}`,
            x,
            y,
            kind: cmd === 'M' ? 'move' : 'line',
          });
          curX = x;
          curY = y;
        }
      } else if (cmd === 'C') {
        const c1x = Number(tokens[i]);
        const c1y = Number(tokens[i + 1]);
        const c2x = Number(tokens[i + 2]);
        const c2y = Number(tokens[i + 3]);
        const rx = Number(tokens[i + 4]);
        const ry = Number(tokens[i + 5]);
        i += 6;
        if (
          Number.isFinite(c1x) &&
          Number.isFinite(c1y) &&
          Number.isFinite(c2x) &&
          Number.isFinite(c2y) &&
          Number.isFinite(rx) &&
          Number.isFinite(ry)
        ) {
          const endX = tx(rx);
          const endY = ty(ry);
          const h1x = tx(c1x);
          const h1y = ty(c1y);
          const h2x = tx(c2x);
          const h2y = ty(c2y);

          controlHandles.push(
            {
              id: `ctrl_${pIdx}_${controlHandles.length}_1`,
              x: h1x,
              y: h1y,
              anchorX: curX,
              anchorY: curY,
            },
            {
              id: `ctrl_${pIdx}_${controlHandles.length + 1}_2`,
              x: h2x,
              y: h2y,
              anchorX: endX,
              anchorY: endY,
            },
          );
          onCurveNodes.push({
            id: `node_${pIdx}_${onCurveNodes.length}`,
            x: endX,
            y: endY,
            kind: 'curve',
          });
          curX = endX;
          curY = endY;
        }
      } else {
        i++;
      }
    }
  }

  return { onCurveNodes, controlHandles, contourCount };
}
