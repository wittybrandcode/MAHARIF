import { prepareTransientProjectForExportAsync } from '../domain/exportPathCleaner';
import { inspectFontBinaryAsync } from '../domain/fontBinaryImporter';
import {
  buildLocalFontFilename,
  compileLocalFont,
  compileLocalFontAsync,
  type LocalFontCompileResult,
  type LocalFontFormat,
} from '../domain/localFontCompiler';
import { encodeWoff2FromSfnt } from '../domain/sfnt/woff2Codec';
import { packageWoff1 } from '../domain/sfntTableWriters';
import { compileLocalVariableFontAsync } from '../domain/variable/variableFontCompiler';
import { buildWebfontKitAsync } from '../domain/webfontKit';
import {
  collectLocalCompileTransferables,
  collectVariableCompileTransferables,
  collectWebfontKitTransferables,
  type FontCompilerWorkerRequest,
  type FontCompilerWorkerResponse,
} from './fontCompilerProtocol';

interface WorkerScopeMinimal {
  postMessage: (message: FontCompilerWorkerResponse, transfer?: Transferable[]) => void;
  onmessage: ((event: MessageEvent<FontCompilerWorkerRequest>) => void) | null;
}

const workerScope = globalThis as unknown as WorkerScopeMinimal;
const cancelledRequestIds = new Set<string>();
const activeAbortControllers = new Map<string, AbortController>();

function postResponse(
  message: FontCompilerWorkerResponse,
  transfer: Transferable[] = [],
): void {
  if (transfer.length > 0) {
    workerScope.postMessage(message, transfer);
  } else {
    workerScope.postMessage(message);
  }
}

function yieldWorkerTurn(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function toErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return typeof err === 'string' ? err : 'Font compiler worker operation failed.';
}

function isWorkerAbortError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === 'AbortError' || err.message.toLowerCase().includes('aborted'))
  );
}

function consumeCancelled(requestId: string): boolean {
  if (!cancelledRequestIds.has(requestId)) return false;
  cancelledRequestIds.delete(requestId);
  activeAbortControllers.delete(requestId);
  postResponse({ type: 'cancelled', requestId });
  return true;
}

async function handleWorkerRequest(request: FontCompilerWorkerRequest): Promise<void> {
  if (request.type === 'cancel') {
    cancelledRequestIds.add(request.requestId);
    const active = activeAbortControllers.get(request.requestId);
    if (active) {
      active.abort();
      activeAbortControllers.delete(request.requestId);
    }
    return;
  }

  const { requestId } = request;
  if (consumeCancelled(requestId)) return;

  try {
    switch (request.type) {
      case 'compileFormat': {
        const removeOverlaps =
          request.options.removeOverlapsOnExport ??
          request.project.exportConfig?.removeOverlapsOnExport ??
          true;
        const prepared = await prepareTransientProjectForExportAsync(
          request.project,
          removeOverlaps,
          {
            chunkSize: 12,
            shouldCancel: () => cancelledRequestIds.has(requestId),
            yieldTurn: yieldWorkerTurn,
          },
        );
        if (prepared.cancelled || consumeCancelled(requestId)) return;
        const result = await compileLocalFontAsync(prepared.project, {
          ...request.options,
          removeOverlapsOnExport: false,
        });
        if (consumeCancelled(requestId)) return;
        postResponse(
          { type: 'compileFormatResult', requestId, result },
          collectLocalCompileTransferables(result),
        );
        return;
      }

      case 'compileMatrix': {
        const removeOverlaps =
          request.options.removeOverlapsOnExport ??
          request.project.exportConfig?.removeOverlapsOnExport ??
          true;
        const prepared = await prepareTransientProjectForExportAsync(
          request.project,
          removeOverlaps,
          {
            chunkSize: 12,
            shouldCancel: () => cancelledRequestIds.has(requestId),
            yieldTurn: yieldWorkerTurn,
          },
        );
        if (prepared.cancelled || consumeCancelled(requestId)) return;

        // Compile only OTF and TTF from scratch; derive WOFF 1.0 and WOFF 2.0 directly
        // from the already-compiled `woffFlavor` SFNT binary to avoid a redundant 3rd pass.
        const sfntFormats: Array<'otf' | 'ttf'> = ['otf', 'ttf'];
        const woffFlavor = request.options.woffFlavor ?? 'ttf';
        let woffSourceBytes: Uint8Array | null = null;
        let woffTemplateMeta: Omit<LocalFontCompileResult, 'format' | 'bytes' | 'arrayBuffer' | 'filename'> | null =
          null;

        for (let i = 0; i < sfntFormats.length; i += 1) {
          if (consumeCancelled(requestId)) return;
          const format = sfntFormats[i];
          const result = compileLocalFont(prepared.project, {
            ...request.options,
            format,
            removeOverlapsOnExport: false,
          });
          if (consumeCancelled(requestId)) return;

          // Clone source SFNT bytes before postMessage detaches `result.bytes.buffer`
          if (format === woffFlavor) {
            woffSourceBytes = result.bytes.slice();
            woffTemplateMeta = {
              postScriptName: result.postScriptName,
              tables: [...result.tables],
              glyphCount: result.glyphCount,
              outlinedCount: result.outlinedCount,
              cmapCount: result.cmapCount,
              gsubRulesCount: result.gsubRulesCount,
              gpos: {
                ...result.gpos,
                features: [...result.gpos.features],
              },
              hasGdef: result.hasGdef,
              hasGpos: result.hasGpos,
              hasLegacyKern: result.hasLegacyKern,
              limitations: [...result.limitations],
            };
          }

          // Transfer buffers incrementally per format; `matrixComplete` signals finish
          // without re-cloning now-detached format buffers.
          postResponse(
            { type: 'matrixProgress', requestId, format, result },
            collectLocalCompileTransferables(result),
          );

          await yieldWorkerTurn();
        }

        if (consumeCancelled(requestId)) return;
        let woffResult: LocalFontCompileResult;
        if (woffSourceBytes && woffTemplateMeta) {
          const woffBytes = packageWoff1(woffSourceBytes);
          const arrayBuffer = woffBytes.buffer.slice(
            woffBytes.byteOffset,
            woffBytes.byteOffset + woffBytes.byteLength,
          ) as ArrayBuffer;
          woffResult = {
            ...woffTemplateMeta,
            format: 'woff',
            bytes: woffBytes,
            arrayBuffer,
            filename: buildLocalFontFilename(prepared.project, 'woff'),
          };
        } else {
          woffResult = compileLocalFont(prepared.project, {
            ...request.options,
            format: 'woff',
            woffFlavor,
            removeOverlapsOnExport: false,
          });
        }
        if (consumeCancelled(requestId)) return;
        postResponse(
          { type: 'matrixProgress', requestId, format: 'woff' satisfies LocalFontFormat, result: woffResult },
          collectLocalCompileTransferables(woffResult),
        );

        await yieldWorkerTurn();

        if (consumeCancelled(requestId)) return;
        let woff2Result: LocalFontCompileResult;
        if (woffSourceBytes && woffTemplateMeta) {
          const woff2Bytes = await encodeWoff2FromSfnt(woffSourceBytes);
          const arrayBuffer = woff2Bytes.buffer.slice(
            woff2Bytes.byteOffset,
            woff2Bytes.byteOffset + woff2Bytes.byteLength,
          ) as ArrayBuffer;
          woff2Result = {
            ...woffTemplateMeta,
            format: 'woff2',
            bytes: woff2Bytes,
            arrayBuffer,
            filename: buildLocalFontFilename(prepared.project, 'woff2'),
          };
        } else {
          woff2Result = await compileLocalFontAsync(prepared.project, {
            ...request.options,
            format: 'woff2',
            woffFlavor,
            removeOverlapsOnExport: false,
          });
        }
        if (consumeCancelled(requestId)) return;
        postResponse(
          { type: 'matrixProgress', requestId, format: 'woff2' satisfies LocalFontFormat, result: woff2Result },
          collectLocalCompileTransferables(woff2Result),
        );

        if (consumeCancelled(requestId)) return;
        postResponse({ type: 'matrixComplete', requestId });
        return;
      }

      case 'compileVariableFont': {
        const controller = new AbortController();
        activeAbortControllers.set(requestId, controller);
        try {
          if (cancelledRequestIds.has(requestId)) {
            controller.abort();
          }
          const result = await compileLocalVariableFontAsync(request.project, {
            ...request.options,
            signal: controller.signal,
          });
          activeAbortControllers.delete(requestId);
          if (consumeCancelled(requestId)) return;
          postResponse(
            { type: 'compileVariableFontResult', requestId, result },
            collectVariableCompileTransferables(result),
          );
          return;
        } catch (err) {
          activeAbortControllers.delete(requestId);
          if (isWorkerAbortError(err) || cancelledRequestIds.has(requestId)) {
            cancelledRequestIds.delete(requestId);
            postResponse({ type: 'cancelled', requestId });
            return;
          }
          throw err;
        }
      }

      case 'buildWebfontKit': {
        const removeOverlaps =
          request.options.removeOverlapsOnExport ??
          request.project.exportConfig?.removeOverlapsOnExport ??
          true;
        const prepared = await prepareTransientProjectForExportAsync(
          request.project,
          removeOverlaps,
          {
            chunkSize: 12,
            shouldCancel: () => cancelledRequestIds.has(requestId),
            yieldTurn: yieldWorkerTurn,
          },
        );
        if (prepared.cancelled || consumeCancelled(requestId)) return;

        const result = await buildWebfontKitAsync(prepared.project, {
          ...request.options,
          removeOverlapsOnExport: false,
        });
        if (consumeCancelled(requestId)) return;
        postResponse(
          { type: 'buildWebfontKitResult', requestId, result },
          collectWebfontKitTransferables(result),
        );
        return;
      }

      case 'inspectFontBinary': {
        const result = await inspectFontBinaryAsync(request.arrayBuffer, request.filename);
        if (consumeCancelled(requestId)) return;
        postResponse({ type: 'inspectFontBinaryResult', requestId, result });
        return;
      }
    }
  } catch (err) {
    cancelledRequestIds.delete(requestId);
    postResponse({
      type: 'error',
      requestId,
      message: toErrorMessage(err),
    });
  }
}

workerScope.onmessage = (event: MessageEvent<FontCompilerWorkerRequest>) => {
  void handleWorkerRequest(event.data);
};
