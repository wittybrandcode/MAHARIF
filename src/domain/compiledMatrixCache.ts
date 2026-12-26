import type { LocalFontCompileOptions, LocalFontCompileResult } from './localFontCompiler';
import type { FontProject } from './types';

export interface CompiledLocalFormatMatrix {
  otf: LocalFontCompileResult;
  ttf: LocalFontCompileResult;
  woff: LocalFontCompileResult;
  woff2: LocalFontCompileResult;
}

let compiledMatrixCache = new WeakMap<FontProject, Map<string, CompiledLocalFormatMatrix>>();
let compiledMatrixEntryCount = 0;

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

export function getCachedCompiledLocalFormats(
  project: FontProject,
  options: Omit<LocalFontCompileOptions, 'format'> = {},
): CompiledLocalFormatMatrix | null {
  const byOpts = compiledMatrixCache.get(project);
  if (!byOpts) return null;
  return byOpts.get(buildCompileOptionsCacheKey(project, options)) ?? null;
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
  if (!byOpts.has(key)) {
    compiledMatrixEntryCount += 1;
  }
  byOpts.set(key, matrix);
}

export function invalidateCachedCompiledLocalFormats(project: FontProject | null | undefined): void {
  if (!project) return;
  const existing = compiledMatrixCache.get(project);
  if (existing) {
    compiledMatrixEntryCount = Math.max(0, compiledMatrixEntryCount - existing.size);
    compiledMatrixCache.delete(project);
  }
}

export function getCompiledMatrixCacheEntryCount(): number {
  return compiledMatrixEntryCount;
}

export function clearAllCompiledLocalFormatCaches(): number {
  const cleared = compiledMatrixEntryCount;
  compiledMatrixCache = new WeakMap<FontProject, Map<string, CompiledLocalFormatMatrix>>();
  compiledMatrixEntryCount = 0;
  return cleared;
}

