import type {
  LocalFontCompileOptions,
  LocalFontCompileResult,
  LocalFontFormat,
} from '../domain/localFontCompiler';
import type { FontProject } from '../domain/types';
import { compileLocalFontInWorker } from './fontCompilerWorkerClient';

export interface LocalFontProofState {
  projectId: string;
  builtForUpdatedAt: string;
  builtAt: string;
  fontFamily: string;
  result: LocalFontCompileResult;
  loaded: boolean;
  error: string | null;
}

let proofSequence = 0;
const activeFacesByFamily = new Map<string, FontFace>();

export function unloadLocalFontProof(proof: LocalFontProofState | null | undefined): void {
  if (!proof || typeof document === 'undefined' || !('fonts' in document)) return;
  const existing = activeFacesByFamily.get(proof.fontFamily);
  if (existing) {
    document.fonts.delete(existing);
    activeFacesByFamily.delete(proof.fontFamily);
  }
}

export async function buildAndLoadLocalFontProof(
  project: FontProject,
  prevProof?: LocalFontProofState | null,
  options: LocalFontCompileOptions = {},
  signal?: AbortSignal,
): Promise<LocalFontProofState> {
  const result = await compileLocalFontInWorker(project, options, signal);
  proofSequence += 1;
  const fontFamily = `maharif-proof-${proofSequence}`;

  unloadLocalFontProof(prevProof);

  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !('fonts' in document)) {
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
    document.fonts.add(loadedFace);
    activeFacesByFamily.set(fontFamily, loadedFace);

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

const MIME_BY_FORMAT: Record<LocalFontFormat, string> = {
  otf: 'font/otf',
  ttf: 'font/ttf',
  woff: 'font/woff',
  woff2: 'font/woff2',
};

function triggerBlobDownload(bytes: Uint8Array, filename: string, mimeType: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

export function downloadCompiledFont(result: LocalFontCompileResult): void {
  triggerBlobDownload(result.bytes, result.filename, MIME_BY_FORMAT[result.format] ?? 'font/otf');
}

export function downloadWebfontKit(bytes: Uint8Array, filename: string): void {
  triggerBlobDownload(bytes, filename, 'application/zip');
}

export const downloadLocalOtf = downloadCompiledFont;
