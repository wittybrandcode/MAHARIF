import type { LocalFontCompileOptions, LocalFontCompileResult } from './localFontCompiler';
import type { FontProject } from './types';

export interface CompiledLocalFormatMatrix {
  otf: LocalFontCompileResult;
  ttf: LocalFontCompileResult;
  woff: LocalFontCompileResult;
  woff2: LocalFontCompileResult;
}

const compiledMatrixCache = new WeakMap<FontProject, Map<string, CompiledLocalFormatMatrix>>();

function buildCompileOptionsCacheKey(
  project: FontProject,
  options: Omit<LocalFontCompileOptions, 'format'>,
): string {
  const removeOverlaps =
    options.removeOverlapsOnExport ?? project.exportConfig?.removeOverlapsOnExport ?? true;
  return [
    options.includeGdef ?? true ? 1 : 0,
    options.includeGpos ?? true ? 1 : 0,
    options.includeLegacyKern ?? true ? 1 : 0,
    options.includeEmptySlots ?? false ? 1 : 0,
    removeOverlaps ? 1 : 0,
    options.woffFlavor ?? 'ttf',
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
  byOpts.set(buildCompileOptionsCacheKey(project, options), matrix);
}

export function invalidateCachedCompiledLocalFormats(project: FontProject | null | undefined): void {
  if (!project) return;
  compiledMatrixCache.delete(project);
}

