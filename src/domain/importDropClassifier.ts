export interface DropFileLike {
  name: string;
  type?: string;
}

export type ClassifiedDropAction<T extends DropFileLike = DropFileLike> =
  | { kind: 'font_binary'; fontFile: T }
  | { kind: 'tracing_image'; imageFile: T }
  | { kind: 'single_svg'; svgFile: T }
  | { kind: 'batch_svg'; svgFiles: T[] }
  | { kind: 'unsupported'; firstFile: T }
  | { kind: 'empty' };

const FONT_BINARY_EXT_RE = /\.(?:otf|ttf|woff|woff2)$/i;
const SVG_EXT_RE = /\.svg$/i;
const TRACING_IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|gif|bmp)$/i;

export function isFontBinaryFileLike(file: DropFileLike): boolean {
  const mime = (file.type ?? '').toLowerCase();
  return (
    FONT_BINARY_EXT_RE.test(file.name) ||
    mime.includes('font/otf') ||
    mime.includes('font/ttf') ||
    mime.includes('font/woff') ||
    mime.includes('application/font-sfnt') ||
    mime.includes('application/x-font-opentype') ||
    mime.includes('application/x-font-truetype')
  );
}

export function isSvgFileLike(file: DropFileLike): boolean {
  const mime = (file.type ?? '').toLowerCase();
  return SVG_EXT_RE.test(file.name) || mime.includes('image/svg');
}

export function isTracingImageFileLike(file: DropFileLike): boolean {
  if (isSvgFileLike(file)) return false;
  const mime = (file.type ?? '').toLowerCase();
  return (
    TRACING_IMAGE_EXT_RE.test(file.name) ||
    (mime.startsWith('image/') && !mime.includes('svg'))
  );
}

/**
 * Classifies one or more files dropped onto the Glyph Workspace or Glyph Inventory
 * so `.otf`/`.ttf`/`.woff2` fonts open the Font Importer directly, multiple `.svg`
 * files open Batch SVG Import, a single `.svg` targets the active slot (or batch in
 * Inventory), and raster images load into the Workspace Background Tracing Layer.
 */
export function classifyDroppedFiles<T extends DropFileLike>(
  files: readonly T[],
  surface: 'workspace' | 'inventory' | 'inventory_slot',
): ClassifiedDropAction<T> {
  if (!files || files.length === 0) {
    return { kind: 'empty' };
  }

  // 1. Font binaries (.otf / .ttf / .woff / .woff2) always take priority across Workspace & Inventory
  const fontFile = files.find((f) => isFontBinaryFileLike(f));
  if (fontFile) {
    return { kind: 'font_binary', fontFile };
  }

  // 2. SVG files
  const svgFiles = files.filter((f) => isSvgFileLike(f));
  if (svgFiles.length > 0) {
    if (surface === 'inventory') {
      return { kind: 'batch_svg', svgFiles };
    }
    if (svgFiles.length === 1) {
      return { kind: 'single_svg', svgFile: svgFiles[0] };
    }
    return { kind: 'batch_svg', svgFiles };
  }

  // 3. Tracing raster images on the Workspace canvas
  if (surface === 'workspace') {
    const imageFile = files.find((f) => isTracingImageFileLike(f));
    if (imageFile) {
      return { kind: 'tracing_image', imageFile };
    }
  }

  return { kind: 'unsupported', firstFile: files[0] };
}
