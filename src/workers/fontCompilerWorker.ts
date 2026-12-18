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

function consumeCancelled(requestId: string): boolean {
  if (!cancelledRequestIds.has(requestId)) return false;
  cancelledRequestIds.delete(requestId);
  postResponse({ type: 'cancelled', requestId });
  return true;
}

async function handleWorkerRequest(request: FontCompilerWorkerRequest): Promise<void> {
  if (request.type === 'cancel') {
    cancelledRequestIds.add(request.requestId);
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

        const sfntFormats: Array<'otf' | 'ttf' | 'woff'> = ['otf', 'ttf', 'woff'];
        const woff2Flavor = request.options.woffFlavor ?? 'ttf';
        let woff2SourceBytes: Uint8Array | null = null;
        let woff2TemplateMeta: Omit<LocalFontCompileResult, 'format' | 'bytes' | 'arrayBuffer' | 'filename'> | null =
          null;

        for (let i = 0; i < sfntFormats.length; i += 1) {
          if (consumeCancelled(requestId)) return;
          const format = sfntFormats[i];
          const formatOptions =
            format === 'woff'
              ? {
                  ...request.options,
                  format: 'woff' as const,
                  woffFlavor: request.options.woffFlavor ?? 'ttf',
                  removeOverlapsOnExport: false,
                }
              : {
                  ...request.options,
                  format,
                  removeOverlapsOnExport: false,
                };
          const result = compileLocalFont(prepared.project, formatOptions);
          if (consumeCancelled(requestId)) return;

          // Clone source SFNT bytes before postMessage detaches `result.bytes.buffer`
          if (format === woff2Flavor) {
            woff2SourceBytes = result.bytes.slice();
            woff2TemplateMeta = {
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
        let woff2Result: LocalFontCompileResult;
        if (woff2SourceBytes && woff2TemplateMeta) {
          const woff2Bytes = await encodeWoff2FromSfnt(woff2SourceBytes);
          const arrayBuffer = woff2Bytes.buffer.slice(
            woff2Bytes.byteOffset,
            woff2Bytes.byteOffset + woff2Bytes.byteLength,
          ) as ArrayBuffer;
          woff2Result = {
            ...woff2TemplateMeta,
            format: 'woff2',
            bytes: woff2Bytes,
            arrayBuffer,
            filename: buildLocalFontFilename(prepared.project, 'woff2'),
          };
        } else {
          woff2Result = await compileLocalFontAsync(prepared.project, {
            ...request.options,
            format: 'woff2',
            woffFlavor: woff2Flavor,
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
        const result = await compileLocalVariableFontAsync(request.project, request.options);
        if (consumeCancelled(requestId)) return;
        postResponse(
          { type: 'compileVariableFontResult', requestId, result },
          collectVariableCompileTransferables(result),
        );
        return;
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
