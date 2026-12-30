import type { LocalFontCompileOptions, LocalFontCompileResult } from './localFontCompiler';
import type { FontProject } from './types';

export interface CompiledLocalFormatMatrix {
  otf: LocalFontCompileResult;
  ttf: LocalFontCompileResult;
  woff: LocalFontCompileResult;
  woff2: LocalFontCompileResult;
}

/**
 * Hard ceiling on compiled binary format matrices retained simultaneously across
 * active projects and undo snapshots, preventing unbounded WebView2 heap growth.
 */
export const MAX_COMPILED_MATRIX_ENTRIES = 4;

interface MatrixCacheLruEntry {
  project: FontProject;
  key: string;
}

let compiledMatrixCache = new WeakMap<FontProject, Map<string, CompiledLocalFormatMatrix>>();
const lruOrder: MatrixCacheLruEntry[] = [];

function buildCompileOptionsCacheKey(
  project: FontProject,
  options: Omit<LocalFontCompileOptions, 'format'>,
): string {
  const removeOverlaps =
    options.removeOverlapsOnExport ?? project.exportConfig?.removeOverlapsOnExport ?? true;
  const enableScreenHinting =
    options.enableScreenHinting ?? project.exportConfig?.enableScreenHinting ?? true;
  const fp = options.foundryProfile;
  const profileSig = fp
    ? `${fp.id}|${fp.vendorId}|${fp.manufacturer}|${fp.designer}|${fp.copyright}|${fp.licenseDescription}|${fp.embeddingPermission}`
    : 'project';
  return [
    options.includeGdef ?? true ? 1 : 0,
    options.includeGpos ?? true ? 1 : 0,
    options.includeLegacyKern ?? true ? 1 : 0,
    options.includeEmptySlots ?? false ? 1 : 0,
    removeOverlaps ? 1 : 0,
    enableScreenHinting ? 1 : 0,
    options.woffFlavor ?? 'ttf',
    profileSig,
  ].join(':');
}

function touchLru(project: FontProject, key: string): void {
  const idx = lruOrder.findIndex((entry) => entry.project === project && entry.key === key);
  if (idx >= 0) {
    lruOrder.splice(idx, 1);
  }
  lruOrder.push({ project, key });
}

function evictOverflowEntries(): void {
  while (lruOrder.length > MAX_COMPILED_MATRIX_ENTRIES) {
    const oldest = lruOrder.shift();
    if (!oldest) break;
    const byOpts = compiledMatrixCache.get(oldest.project);
    if (byOpts) {
      byOpts.delete(oldest.key);
      if (byOpts.size === 0) {
        compiledMatrixCache.delete(oldest.project);
      }
    }
  }
}

export function getCachedCompiledLocalFormats(
  project: FontProject,
  options: Omit<LocalFontCompileOptions, 'format'> = {},
): CompiledLocalFormatMatrix | null {
  const byOpts = compiledMatrixCache.get(project);
  if (!byOpts) return null;
  const key = buildCompileOptionsCacheKey(project, options);
  const hit = byOpts.get(key) ?? null;
  if (hit) {
    touchLru(project, key);
  }
  return hit;
}

export function setCachedCompiledLocalFormats(
  project: FontProject,
  options: Omit<LocalFontCompileOptions, 'format'>,
  matrix: CompiledLocalFormatMatrix,
): void {
  let byOpts = compiledMatrixCache.get(project);
  if (!byOpts) {
    byOpts = new Map();
    compiledMatrixCache.set(project, byOpts);
  }
  const key = buildCompileOptionsCacheKey(project, options);
  byOpts.set(key, matrix);
  touchLru(project, key);
  evictOverflowEntries();
}

export function invalidateCachedCompiledLocalFormats(project: FontProject | null | undefined): void {
  if (!project) return;
  const existing = compiledMatrixCache.get(project);
  if (existing) {
    compiledMatrixCache.delete(project);
  }
  for (let i = lruOrder.length - 1; i >= 0; i -= 1) {
    if (lruOrder[i].project === project) {
      lruOrder.splice(i, 1);
    }
  }
}

export function getCompiledMatrixCacheEntryCount(): number {
  return lruOrder.length;
}

export function clearAllCompiledLocalFormatCaches(): number {
  const cleared = lruOrder.length;
  compiledMatrixCache = new WeakMap<FontProject, Map<string, CompiledLocalFormatMatrix>>();
  lruOrder.length = 0;
  return cleared;
}

