import type {
  LocalFontCompileOptions,
  LocalFontCompileResult,
  LocalFontFormat,
} from '../domain/localFontCompiler';
import type { FontProject } from '../domain/types';
import type {
  VariableFontCompileOptions,
  VariableFontCompileResult,
  VariableFontFormat,
} from '../domain/variable/variableFontCompiler';
import {
  compileLocalFontInWorker,
  compileVariableFontInWorker,
} from './fontCompilerWorkerClient';
import { downloadBytesFile } from './fileDownloadService';

export interface LocalFontProofState {
  projectId: string;
  builtForUpdatedAt: string;
  builtAt: string;
  fontFamily: string;
  result: LocalFontCompileResult;
  loaded: boolean;
  error: string | null;
}

export interface VariableFontProofState {
  projectId: string;
  builtForUpdatedAt: string;
  builtAt: string;
  fontFamily: string;
  result: VariableFontCompileResult;
  weightMin: number;
  weightMax: number;
  loaded: boolean;
  error: string | null;
}

const MAX_ACTIVE_PROOF_FACES = 4;
let proofSequence = 0;
const activeFacesByFamily = new Map<string, FontFace>();

function createProofAbortError(): Error {
  const err = new Error('Font proof load was aborted.');
  err.name = 'AbortError';
  return err;
}

function pruneExcessProofFontFaces(): void {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  while (activeFacesByFamily.size > MAX_ACTIVE_PROOF_FACES) {
    const oldestKey = activeFacesByFamily.keys().next().value;
    if (!oldestKey) break;
    const oldestFace = activeFacesByFamily.get(oldestKey);
    if (oldestFace) {
      document.fonts.delete(oldestFace);
    }
    activeFacesByFamily.delete(oldestKey);
  }
}

export function unloadLocalFontProof(
  proof: { fontFamily: string } | null | undefined,
): void {
  if (!proof || typeof document === 'undefined' || !('fonts' in document)) return;
  const existing = activeFacesByFamily.get(proof.fontFamily);
  if (existing) {
    document.fonts.delete(existing);
    activeFacesByFamily.delete(proof.fontFamily);
  }
}

export function unloadAllLocalFontProofs(): number {
  const count = activeFacesByFamily.size;
  if (typeof document !== 'undefined' && 'fonts' in document) {
    for (const face of activeFacesByFamily.values()) {
      document.fonts.delete(face);
    }
  }
  activeFacesByFamily.clear();
  return count;
}

export function getActiveProofFontFaceCount(): number {
  return activeFacesByFamily.size;
}

export const unloadVariableFontProof = unloadLocalFontProof;

export async function buildAndLoadLocalFontProof(
  project: FontProject,
  prevProof?: LocalFontProofState | null,
  options: LocalFontCompileOptions = {},
  signal?: AbortSignal,
): Promise<LocalFontProofState> {
  if (signal?.aborted) {
    throw createProofAbortError();
  }
  const result = await compileLocalFontInWorker(project, options, signal);
  if (signal?.aborted) {
    throw createProofAbortError();
  }
  proofSequence += 1;
  const fontFamily = `maharif-proof-${proofSequence}`;

  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !('fonts' in document)) {
    unloadLocalFontProof(prevProof);
    return {
      projectId: project.id,
      builtForUpdatedAt: project.updatedAt,
      builtAt: new Date().toISOString(),
      fontFamily,
      result,
      loaded: false,
      error: 'Browser FontFace API is unavailable in this environment.',
    };
  }

  try {
    const face = new FontFace(fontFamily, result.arrayBuffer, {
      style: 'normal',
      weight: '400',
    });
    const loadedFace = await face.load();
    if (signal?.aborted) {
      throw createProofAbortError();
    }
    unloadLocalFontProof(prevProof);
    document.fonts.add(loadedFace);
    activeFacesByFamily.set(fontFamily, loadedFace);
    pruneExcessProofFontFaces();

    return {
      projectId: project.id,
      builtForUpdatedAt: project.updatedAt,
      builtAt: new Date().toISOString(),
      fontFamily,
      result,
      loaded: true,
      error: null,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    unloadLocalFontProof(prevProof);
    return {
      projectId: project.id,
      builtForUpdatedAt: project.updatedAt,
      builtAt: new Date().toISOString(),
      fontFamily,
      result,
      loaded: false,
      error:
        err instanceof Error
          ? err.message
          : `Browser rejected local ${result.format.toUpperCase()} via FontFace API.`,
    };
  }
}

export async function buildAndLoadVariableFontProof(
  project: FontProject,
  prevProof?: VariableFontProofState | null,
  options: VariableFontCompileOptions = {},
  signal?: AbortSignal,
): Promise<VariableFontProofState> {
  if (signal?.aborted) {
    throw createProofAbortError();
  }
  const format: VariableFontFormat = options.format ?? 'vf-ttf';
  const result = await compileVariableFontInWorker(project, { ...options, format }, signal);
  if (signal?.aborted) {
    throw createProofAbortError();
  }
  proofSequence += 1;
  const fontFamily = `maharif-vf-proof-${proofSequence}`;

  const wghtAxis =
    project.variableFont?.axes.find((a) => a.tag === 'wght') ?? project.variableFont?.axes[0];
  const weightMin = Math.round(wghtAxis?.minValue ?? 300);
  const weightMax = Math.round(wghtAxis?.maxValue ?? 900);

  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !('fonts' in document)) {
    unloadVariableFontProof(prevProof);
    return {
      projectId: project.id,
      builtForUpdatedAt: project.updatedAt,
      builtAt: new Date().toISOString(),
      fontFamily,
      result,
      weightMin,
      weightMax,
      loaded: false,
      error: 'Browser FontFace API is unavailable in this environment.',
    };
  }

  try {
    const face = new FontFace(fontFamily, result.arrayBuffer, {
      style: 'normal',
      weight: `${weightMin} ${weightMax}`,
    });
    const loadedFace = await face.load();
    if (signal?.aborted) {
      throw createProofAbortError();
    }
    unloadVariableFontProof(prevProof);
    document.fonts.add(loadedFace);
    activeFacesByFamily.set(fontFamily, loadedFace);
    pruneExcessProofFontFaces();

    return {
      projectId: project.id,
      builtForUpdatedAt: project.updatedAt,
      builtAt: new Date().toISOString(),
      fontFamily,
      result,
      weightMin,
      weightMax,
      loaded: true,
      error: null,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    unloadVariableFontProof(prevProof);
    return {
      projectId: project.id,
      builtForUpdatedAt: project.updatedAt,
      builtAt: new Date().toISOString(),
      fontFamily,
      result,
      weightMin,
      weightMax,
      loaded: false,
      error:
        err instanceof Error
          ? err.message
          : `Browser rejected Variable Font (${result.format.toUpperCase()}) via FontFace API.`,
    };
  }
}

const MIME_BY_FORMAT: Record<LocalFontFormat, string> = {
  otf: 'font/otf',
  ttf: 'font/ttf',
  woff: 'font/woff',
  woff2: 'font/woff2',
};

const MIME_BY_VF_FORMAT: Record<VariableFontFormat, string> = {
  'vf-ttf': 'font/ttf',
  'vf-woff2': 'font/woff2',
};

export function downloadCompiledFont(result: LocalFontCompileResult): void {
  downloadBytesFile(result.bytes, result.filename, MIME_BY_FORMAT[result.format] ?? 'font/otf');
}

export function downloadVariableFont(result: VariableFontCompileResult): void {
  downloadBytesFile(
    result.bytes,
    result.filename,
    MIME_BY_VF_FORMAT[result.format] ?? 'font/ttf',
  );
}

export function downloadWebfontKit(bytes: Uint8Array, filename: string): void {
  downloadBytesFile(bytes, filename, 'application/zip');
}

export const downloadLocalOtf = downloadCompiledFont;
