import type { BoundingBox, FontMetrics, TracingImageConfig } from './types';

export const ALLOWED_TRACING_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export const MAX_TRACING_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_TRACING_IMAGE_DIMENSION = 1600;

export function isSupportedTracingImageFile(file: {
  type?: string;
  name?: string;
}): boolean {
  const mime = (file.type ?? '').toLowerCase();
  if (
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/jpg' ||
    mime === 'image/webp'
  ) {
    return true;
  }
  const lowerName = (file.name ?? '').toLowerCase();
  return /\.(png|jpe?g|webp)$/.test(lowerName);
}

export function clampTracingImageNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function round1(v: number): number {
  const r = Math.round(v * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
}

/**
 * Computes default placement for a newly uploaded tracing image so it sits
 * centered horizontally inside the glyph advance width and scaled cleanly to the
 * Arabic body/ascender envelope.
 */
export function createDefaultTracingImageConfig(params: {
  dataUrl: string;
  filename: string;
  naturalWidth: number;
  naturalHeight: number;
  fontMetrics: FontMetrics;
  advanceWidth: number;
}): TracingImageConfig {
  const safeW = Math.max(1, Math.round(params.naturalWidth));
  const safeH = Math.max(1, Math.round(params.naturalHeight));
  const aspect = safeW / safeH;

  const targetHeight = Math.max(
    320,
    Math.min(
      params.fontMetrics.ascender - params.fontMetrics.descender,
      Math.round((params.fontMetrics.ascender - params.fontMetrics.descender) * 0.78),
    ),
  );
  const baseWidthUnits = round1(Math.max(120, Math.min(2000, targetHeight * aspect)));
  const fittedHeight = baseWidthUnits / aspect;

  const centerX = Math.max(200, params.advanceWidth || params.fontMetrics.defaultAdvanceWidth) / 2;
  const verticalMid = (params.fontMetrics.ascender + params.fontMetrics.descender) / 2;

  return {
    dataUrl: params.dataUrl,
    filename: params.filename || 'sketch.png',
    naturalWidth: safeW,
    naturalHeight: safeH,
    x: round1(centerX - baseWidthUnits / 2),
    y: round1(verticalMid - fittedHeight / 2),
    scale: 1,
    baseWidthUnits,
    opacity: 0.45,
    visible: true,
    locked: false,
    invert: false,
    contrast: 1,
  };
}

/**
 * Computes the tracing image's Y-up font-unit bounding box.
 */
export function computeTracingImageBounds(img: TracingImageConfig): BoundingBox {
  const aspect = Math.max(0.01, img.naturalWidth) / Math.max(0.01, img.naturalHeight);
  const width = Math.max(1, img.baseWidthUnits * img.scale);
  const height = Math.max(1, width / aspect);
  return {
    minX: img.x,
    minY: img.y,
    maxX: img.x + width,
    maxY: img.y + height,
    width,
    height,
  };
}

/**
 * Applies a validated, clamped partial update to a TracingImageConfig.
 */
export function patchTracingImageConfig(
  current: TracingImageConfig,
  patch: Partial<TracingImageConfig>,
): TracingImageConfig {
  const nextScale =
    patch.scale !== undefined
      ? Number(clampTracingImageNumber(patch.scale, 0.05, 8).toFixed(3))
      : current.scale;

  // When scaling via slider/input, keep the image visually anchored around its center
  let nextX = patch.x !== undefined ? round1(patch.x) : current.x;
  let nextY = patch.y !== undefined ? round1(patch.y) : current.y;
  if (patch.scale !== undefined && patch.x === undefined && patch.y === undefined) {
    const oldBounds = computeTracingImageBounds(current);
    const oldCx = (oldBounds.minX + oldBounds.maxX) / 2;
    const oldCy = (oldBounds.minY + oldBounds.maxY) / 2;
    const newWidth = Math.max(1, current.baseWidthUnits * nextScale);
    const newHeight = Math.max(
      1,
      newWidth / (Math.max(0.01, current.naturalWidth) / Math.max(0.01, current.naturalHeight)),
    );
    nextX = round1(oldCx - newWidth / 2);
    nextY = round1(oldCy - newHeight / 2);
  }

  return {
    ...current,
    ...patch,
    x: nextX,
    y: nextY,
    scale: nextScale,
    opacity:
      patch.opacity !== undefined
        ? Number(clampTracingImageNumber(patch.opacity, 0.05, 1).toFixed(2))
        : current.opacity,
    contrast:
      patch.contrast !== undefined
        ? Number(clampTracingImageNumber(patch.contrast, 0.5, 2.5).toFixed(2))
        : current.contrast,
  };
}

/**
 * Builds the CSS filter string used to enhance tracing visibility on the dark canvas.
 */
export function buildTracingImageCssFilter(img: TracingImageConfig): string | undefined {
  const parts: string[] = [];
  if (img.invert) {
    parts.push('invert(1)');
  }
  if (Math.abs(img.contrast - 1) >= 0.02) {
    parts.push(`contrast(${img.contrast.toFixed(2)})`);
  }
  return parts.length > 0 ? parts.join(' ') : undefined;
}

/**
 * Clones a TracingImageConfig safely for snapshots/history.
 */
export function cloneTracingImageConfig(
  img: TracingImageConfig | undefined,
): TracingImageConfig | undefined {
  return img ? { ...img } : undefined;
}

/**
 * Reads an uploaded browser image File, optionally downscaling oversized images
 * to keep IndexedDB project storage snappy while preserving crisp sketch detail.
 */
export async function loadTracingImageFromFile(
  file: File,
  fontMetrics: FontMetrics,
  advanceWidth: number,
): Promise<TracingImageConfig> {
  if (!isSupportedTracingImageFile(file)) {
    throw new Error('Unsupported image format. Please choose PNG, JPG, or WebP.');
  }
  if (file.size > MAX_TRACING_IMAGE_BYTES) {
    throw new Error('Image exceeds 8 MB limit.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read image file.'));
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const dims = await new Promise<{
    width: number;
    height: number;
    finalDataUrl: string;
  }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;
      if (!natW || !natH) {
        reject(new Error('Invalid image dimensions.'));
        return;
      }
      const maxDim = Math.max(natW, natH);
      if (maxDim <= MAX_TRACING_IMAGE_DIMENSION) {
        resolve({ width: natW, height: natH, finalDataUrl: rawDataUrl });
        return;
      }
      const ratio = MAX_TRACING_IMAGE_DIMENSION / maxDim;
      const outW = Math.max(1, Math.round(natW * ratio));
      const outH = Math.max(1, Math.round(natH * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ width: natW, height: natH, finalDataUrl: rawDataUrl });
        return;
      }
      ctx.drawImage(img, 0, 0, outW, outH);
      const outputMime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
      const compressed = canvas.toDataURL(outputMime, 0.88);
      resolve({ width: outW, height: outH, finalDataUrl: compressed });
    };
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = rawDataUrl;
  });

  return createDefaultTracingImageConfig({
    dataUrl: dims.finalDataUrl,
    filename: file.name,
    naturalWidth: dims.width,
    naturalHeight: dims.height,
    fontMetrics,
    advanceWidth,
  });
}
