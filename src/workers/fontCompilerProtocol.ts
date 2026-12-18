import type { FontBinaryInspection } from '../domain/fontBinaryImporter';
import type {
  LocalFontCompileOptions,
  LocalFontCompileResult,
  LocalFontFormat,
} from '../domain/localFontCompiler';
import type { FontProject } from '../domain/types';
import type {
  VariableFontCompileOptions,
  VariableFontCompileResult,
} from '../domain/variable/variableFontCompiler';
import type { WebfontKitBuildResult, WebfontKitOptions } from '../domain/webfontKit';

export type MatrixCompileOptions = Omit<LocalFontCompileOptions, 'format'>;

export type FontCompilerWorkerRequest =
  | {
      type: 'compileFormat';
      requestId: string;
      project: FontProject;
      options: LocalFontCompileOptions;
    }
  | {
      type: 'compileMatrix';
      requestId: string;
      project: FontProject;
      options: MatrixCompileOptions;
    }
  | {
      type: 'compileVariableFont';
      requestId: string;
      project: FontProject;
      options: VariableFontCompileOptions;
    }
  | {
      type: 'buildWebfontKit';
      requestId: string;
      project: FontProject;
      options: WebfontKitOptions;
    }
  | {
      type: 'inspectFontBinary';
      requestId: string;
      arrayBuffer: ArrayBuffer;
      filename: string;
    }
  | {
      type: 'cancel';
      requestId: string;
    };

export type FontCompilerWorkerResponse =
  | {
      type: 'compileFormatResult';
      requestId: string;
      result: LocalFontCompileResult;
    }
  | {
      type: 'matrixProgress';
      requestId: string;
      format: LocalFontFormat;
      result: LocalFontCompileResult;
    }
  | {
      type: 'matrixComplete';
      requestId: string;
    }
  | {
      type: 'compileVariableFontResult';
      requestId: string;
      result: VariableFontCompileResult;
    }
  | {
      type: 'buildWebfontKitResult';
      requestId: string;
      result: WebfontKitBuildResult;
    }
  | {
      type: 'inspectFontBinaryResult';
      requestId: string;
      result: FontBinaryInspection;
    }
  | {
      type: 'cancelled';
      requestId: string;
    }
  | {
      type: 'error';
      requestId: string;
      message: string;
    };

/**
 * Deduplicates non-empty ArrayBuffers so `postMessage(..., transfer)` never throws
 * `DataCloneError` when multiple views reference the same backing buffer.
 */
export function collectUniqueTransferables(
  ...candidates: Array<ArrayBuffer | ArrayBufferLike | Uint8Array | null | undefined>
): Transferable[] {
  const unique = new Set<ArrayBuffer>();
  for (const candidate of candidates) {
    if (!candidate) continue;
    const buffer = candidate instanceof Uint8Array ? candidate.buffer : candidate;
    if (buffer instanceof ArrayBuffer && buffer.byteLength > 0) {
      unique.add(buffer);
    }
  }
  return Array.from(unique);
}

export function collectLocalCompileTransferables(
  result: LocalFontCompileResult,
): Transferable[] {
  return collectUniqueTransferables(result.bytes, result.arrayBuffer);
}

export function collectVariableCompileTransferables(
  result: VariableFontCompileResult,
): Transferable[] {
  return collectUniqueTransferables(result.bytes, result.arrayBuffer);
}

export function collectWebfontKitTransferables(
  result: WebfontKitBuildResult,
): Transferable[] {
  return collectUniqueTransferables(
    result.zipBytes,
    result.arrayBuffer,
    result.woff2Result?.bytes,
    result.woff2Result?.arrayBuffer,
    result.woffResult.bytes,
    result.woffResult.arrayBuffer,
    result.ttfResult.bytes,
    result.ttfResult.arrayBuffer,
    result.otfResult.bytes,
    result.otfResult.arrayBuffer,
  );
}
