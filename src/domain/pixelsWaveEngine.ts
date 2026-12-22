export type PixelShape = 'round' | 'square';

export interface PixelsWaveConfig {
  angle: number;
  colors: readonly string[];
  contrast: number;
  gap: number;
  glow: number;
  intensity: number;
  levels: number;
  scale: number;
  seed: number;
  shimmer: number;
  size: number;
  speed: number;
  opacity: number;
  shape: PixelShape;
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export const DEFAULT_MAHARIF_PIXELS_CONFIG: PixelsWaveConfig = {
  angle: -90,
  colors: ['#244010', '#5A9622', '#8CC63F'],
  contrast: 1.3,
  gap: 0,
  glow: 0,
  intensity: 0.42,
  levels: 6,
  scale: 1,
  seed: 0,
  shimmer: 0.35,
  size: 7,
  speed: 0.55,
  opacity: 1,
  shape: 'round',
};

export function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function parseHexColor(hex: string): RgbColor {
  const cleaned = hex.trim().replace(/^#/, '');
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return { r, g, b };
    }
  }
  if (cleaned.length >= 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return { r, g, b };
    }
  }
  return { r: 140, g: 198, b: 63 };
}

export function sampleColorRamp(palette: readonly RgbColor[], t: number): RgbColor {
  if (palette.length === 0) return { r: 140, g: 198, b: 63 };
  if (palette.length === 1) return palette[0];
  const clamped = clamp01(t);
  const scaled = clamped * (palette.length - 1);
  const idx = Math.min(Math.floor(scaled), palette.length - 2);
  const frac = scaled - idx;
  const a = palette[idx];
  const b = palette[idx + 1];
  return {
    r: Math.round(a.r + (b.r - a.r) * frac),
    g: Math.round(a.g + (b.g - a.g) * frac),
    b: Math.round(a.b + (b.b - a.b) * frac),
  };
}

/**
 * Deterministic 2D hash returning a pseudo-random float in [0, 1).
 */
export function hash2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

export function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = fade(x - ix);
  const fy = fade(y - iy);

  const n00 = hash2D(ix, iy, seed);
  const n10 = hash2D(ix + 1, iy, seed);
  const n01 = hash2D(ix, iy + 1, seed);
  const n11 = hash2D(ix + 1, iy + 1, seed);

  const nx0 = n00 + (n10 - n00) * fx;
  const nx1 = n01 + (n11 - n01) * fx;
  return nx0 + (nx1 - nx0) * fy;
}

/**
 * 2-octave smooth fractal noise for organic drifting pixel-wave ribbons.
 */
export function fbmWave2D(x: number, y: number, seed: number): number {
  const n1 = valueNoise2D(x, y, seed);
  const n2 = valueNoise2D(x * 2.03 + 11.7, y * 2.03 - 7.3, seed + 17);
  return n1 * 0.68 + n2 * 0.32;
}

export interface PixelBucketPalette {
  bucketCount: number;
  fillStyles: string[];
}

export function buildPixelBucketPalette(config: PixelsWaveConfig): PixelBucketPalette {
  const levels = Math.max(2, Math.min(16, Math.round(config.levels)));
  const rgbRamp = config.colors.map(parseHexColor);
  const fillStyles: string[] = [];

  for (let i = 0; i < levels; i++) {
    const t = i / (levels - 1);
    const color = sampleColorRamp(rgbRamp, t);
    const alpha = clamp01((0.12 + t * 0.88) * config.intensity * config.opacity);
    fillStyles.push(`rgba(${color.r}, ${color.g}, ${color.b}, ${alpha.toFixed(3)})`);
  }

  return { bucketCount: levels, fillStyles };
}

/**
 * Evaluates a single pixel cell and returns its discrete quantized bucket index
 * in `[-1, levels - 1]`, where `-1` means the cell is below the dark threshold (culled).
 */
export function evaluatePixelCellBucket(params: {
  col: number;
  row: number;
  cols: number;
  rows: number;
  timeSec: number;
  cosAngle: number;
  sinAngle: number;
  config: PixelsWaveConfig;
}): number {
  const { col, row, cols, rows, timeSec, cosAngle, sinAngle, config } = params;
  const scale = Math.max(0.25, config.scale);
  const flow = timeSec * config.speed * 0.42;

  // Normalize to aspect-consistent field coordinates
  const nx = (col / Math.max(1, cols)) * 4.2 * scale;
  const ny = (row / Math.max(1, rows)) * 2.8 * scale;

  // Directional flow drift along `angle`
  const sx = nx + cosAngle * flow;
  const sy = ny + sinAngle * flow;

  // Domain-warped gentle sweeping wave
  const warp = fbmWave2D(sx * 0.72 + 3.1, sy * 0.72 - 1.9, config.seed);
  const primary = fbmWave2D(sx + warp * 0.95, sy + warp * 0.95, config.seed + 53);

  // Subtle top/bottom sweeping wave band to echo the organic contour rhythm
  const waveBand =
    0.5 +
    0.5 *
      Math.sin((nx * cosAngle + ny * sinAngle) * 1.45 - flow * 1.15 + warp * 3.2);

  let value = primary * 0.68 + waveBand * 0.32;

  // Per-cell subtle shimmer sparkle
  if (config.shimmer > 0) {
    const phase = hash2D(col, row, config.seed + 97) * Math.PI * 2;
    const sparkle = 0.5 + 0.5 * Math.sin(timeSec * (1.2 + config.speed * 1.4) + phase);
    value += (sparkle - 0.5) * config.shimmer * 0.28;
  }

  // Apply contrast curve around midpoint
  value = clamp01((value - 0.5) * config.contrast + 0.5);

  // Soft edge vignette so extreme corners sink smoothly into studio canvas
  const ux = cols > 1 ? (col / (cols - 1)) * 2 - 1 : 0;
  const uy = rows > 1 ? (row / (rows - 1)) * 2 - 1 : 0;
  const radial = Math.sqrt(ux * ux * 0.65 + uy * uy * 0.85);
  const vignette = clamp01(1.12 - radial * 0.38);
  value *= vignette;

  // Dark threshold cull keeps deep obsidian troughs rich and avoids noisy wash
  if (value < 0.24) return -1;

  const levels = Math.max(2, Math.min(16, Math.round(config.levels)));
  const normalized = clamp01((value - 0.24) / 0.76);
  return Math.min(levels - 1, Math.floor(normalized * levels));
}
