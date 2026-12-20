import type * as opentypeNamespace from 'opentype.js';

export interface RasterBitmap {
  width: number;
  height: number;
  /** Row-major 0..255 opacity buffer (y=0 at top, matching standard image rasters). */
  pixels: Uint8Array;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  scale: number;
  opacityAtFontPoint: (fontX: number, fontY: number) => number;
  sampleBoxOpacityStats: (box: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  }) => { minOpacity: number; maxOpacity: number; meanOpacity: number; sampleCount: number };
}

interface Edge {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function flattenOpenTypeCommandsToEdges(commands: opentypeNamespace.PathCommand[]): Edge[] {
  const edges: Edge[] = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;

  const pushEdge = (x0: number, y0: number, x1: number, y1: number) => {
    if (Math.abs(y1 - y0) < 1e-7 && Math.abs(x1 - x0) < 1e-7) return;
    edges.push({ x0, y0, x1, y1 });
  };

  for (const cmd of commands) {
    if (cmd.type === 'M') {
      cx = cmd.x;
      cy = cmd.y;
      sx = cmd.x;
      sy = cmd.y;
    } else if (cmd.type === 'L') {
      pushEdge(cx, cy, cmd.x, cmd.y);
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === 'Q') {
      const steps = 16;
      let px = cx;
      let py = cy;
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        const mt = 1 - t;
        const nx = mt * mt * cx + 2 * mt * t * cmd.x1 + t * t * cmd.x;
        const ny = mt * mt * cy + 2 * mt * t * cmd.y1 + t * t * cmd.y;
        pushEdge(px, py, nx, ny);
        px = nx;
        py = ny;
      }
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === 'C') {
      const steps = 20;
      let px = cx;
      let py = cy;
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        const mt = 1 - t;
        const nx =
          mt * mt * mt * cx +
          3 * mt * mt * t * cmd.x1 +
          3 * mt * t * t * cmd.x2 +
          t * t * t * cmd.x;
        const ny =
          mt * mt * mt * cy +
          3 * mt * mt * t * cmd.y1 +
          3 * mt * t * t * cmd.y2 +
          t * t * t * cmd.y;
        pushEdge(px, py, nx, ny);
        px = nx;
        py = ny;
      }
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === 'Z') {
      pushEdge(cx, cy, sx, sy);
      cx = sx;
      cy = sy;
    }
  }
  return edges;
}

/**
 * Evaluates exact OpenType Non-Zero Winding Rule inside/outside state at `(x, y)`.
 */
export function computeNonZeroWindingAtPoint(edges: Edge[], px: number, py: number): number {
  let winding = 0;
  for (const e of edges) {
    if (e.y0 <= py) {
      if (e.y1 > py) {
        // Upward crossing: check if px is to the left of directed edge e0->e1
        const isLeft = (e.x1 - e.x0) * (py - e.y0) - (px - e.x0) * (e.y1 - e.y0);
        if (isLeft > 0) winding += 1;
      }
    } else if (e.y1 <= py) {
      // Downward crossing: check if px is to the right of directed edge e0->e1
      const isLeft = (e.x1 - e.x0) * (py - e.y0) - (px - e.x0) * (e.y1 - e.y0);
      if (isLeft < 0) winding -= 1;
    }
  }
  return winding;
}

/**
 * Rasterizes compiled OpenType `PathCommand[]` (CFF, TrueType quadratic, or WOFF1)
 * using 4x4 supersampled Non-Zero Winding rule into a pixel opacity buffer (`0..255`).
 */
export function rasterizeOpenTypeCommands(
  commands: opentypeNamespace.PathCommand[],
  options: {
    width?: number;
    height?: number;
    padding?: number;
    supersample?: number;
    fixedBounds?: { minX: number; minY: number; maxX: number; maxY: number };
  } = {},
): RasterBitmap {
  const edges = flattenOpenTypeCommandsToEdges(commands);
  const padding = options.padding ?? 20;
  const supersample = Math.max(1, options.supersample ?? 4);

  let paddedBounds: { minX: number; minY: number; maxX: number; maxY: number };
  if (options.fixedBounds) {
    paddedBounds = {
      minX: options.fixedBounds.minX,
      minY: options.fixedBounds.minY,
      maxX: options.fixedBounds.maxX,
      maxY: options.fixedBounds.maxY,
    };
  } else {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const e of edges) {
      if (e.x0 < minX) minX = e.x0;
      if (e.x1 < minX) minX = e.x1;
      if (e.y0 < minY) minY = e.y0;
      if (e.y1 < minY) minY = e.y1;
      if (e.x0 > maxX) maxX = e.x0;
      if (e.x1 > maxX) maxX = e.x1;
      if (e.y0 > maxY) maxY = e.y0;
      if (e.y1 > maxY) maxY = e.y1;
    }

    if (!Number.isFinite(minX)) {
      minX = 0;
      minY = 0;
      maxX = 100;
      maxY = 100;
    }

    paddedBounds = {
      minX: minX - padding,
      minY: minY - padding,
      maxX: maxX + padding,
      maxY: maxY + padding,
    };
  }
  const spanX = Math.max(1, paddedBounds.maxX - paddedBounds.minX);
  const spanY = Math.max(1, paddedBounds.maxY - paddedBounds.minY);
  const width = options.width ?? 128;
  const height = options.height ?? 128;
  const scale = Math.min(width / spanX, height / spanY);
  const pixels = new Uint8Array(width * height);
  const subTotal = supersample * supersample;

  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      let covered = 0;
      for (let sy = 0; sy < supersample; sy += 1) {
        const subPy = py + (sy + 0.5) / supersample;
        // Convert top-down pixel coordinate to Y-up font coordinate
        const fontY = paddedBounds.maxY - subPy / scale;
        for (let sx = 0; sx < supersample; sx += 1) {
          const subPx = px + (sx + 0.5) / supersample;
          const fontX = paddedBounds.minX + subPx / scale;
          if (computeNonZeroWindingAtPoint(edges, fontX, fontY) !== 0) {
            covered += 1;
          }
        }
      }
      pixels[py * width + px] = Math.round((covered / subTotal) * 255);
    }
  }

  const opacityAtFontPoint = (fontX: number, fontY: number): number => {
    const px = Math.floor((fontX - paddedBounds.minX) * scale);
    const py = Math.floor((paddedBounds.maxY - fontY) * scale);
    if (px < 0 || py < 0 || px >= width || py >= height) return 0;
    return pixels[py * width + px];
  };

  const sampleBoxOpacityStats = (box: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  }) => {
    const xStart = Math.max(0, Math.ceil((box.minX - paddedBounds.minX) * scale));
    const xEnd = Math.min(width - 1, Math.floor((box.maxX - paddedBounds.minX) * scale));
    const yStart = Math.max(0, Math.ceil((paddedBounds.maxY - box.maxY) * scale));
    const yEnd = Math.min(height - 1, Math.floor((paddedBounds.maxY - box.minY) * scale));

    let minOpacity = 255;
    let maxOpacity = 0;
    let sum = 0;
    let sampleCount = 0;

    for (let py = yStart; py <= yEnd; py += 1) {
      for (let px = xStart; px <= xEnd; px += 1) {
        const op = pixels[py * width + px];
        if (op < minOpacity) minOpacity = op;
        if (op > maxOpacity) maxOpacity = op;
        sum += op;
        sampleCount += 1;
      }
    }

    if (sampleCount === 0) {
      const midOp = opacityAtFontPoint((box.minX + box.maxX) * 0.5, (box.minY + box.maxY) * 0.5);
      return {
        minOpacity: midOp,
        maxOpacity: midOp,
        meanOpacity: midOp,
        sampleCount: 1,
      };
    }

    return {
      minOpacity,
      maxOpacity,
      meanOpacity: sum / sampleCount,
      sampleCount,
    };
  };

  return {
    width,
    height,
    pixels,
    bounds: paddedBounds,
    scale,
    opacityAtFontPoint,
    sampleBoxOpacityStats,
  };
}
