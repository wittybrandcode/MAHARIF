import type { FontBinaryInspection } from '../domain/fontBinaryImporter';
import type {
  LocalFontCompileOptions,
  LocalFontCompileResult,
  LocalFontFormat,
} from '../domain/localFontCompiler';
import type { FontProject } from '../domain/types';
import type { CompiledLocalFormatMatrix } from '../domain/compiledMatrixCache';
import type {
  VariableFontCompileOptions,
  VariableFontCompileResult,
} from '../domain/variable/variableFontCompiler';
import type {
  WebfontKitBuildResult,
  WebfontKitOptions,
} from '../domain/webfontKit';
import {
  collectUniqueTransferables,
  type FontCompilerWorkerRequest,
  type FontCompilerWorkerResponse,
  type MatrixCompileOptions,
} from '../workers/fontCompilerProtocol';

export interface WorkerLike {
  postMessage: (message: FontCompilerWorkerRequest, transfer?: Transferable[]) => void;
  terminate: () => void;
  onmessage: ((event: MessageEvent<FontCompilerWorkerResponse>) => void) | null;
  onerror: ((event: Event | ErrorEvent) => void) | null;
}

export interface FontCompilerWorkerClientOptions {
  /**
   * Custom worker factory for tests; pass `null` to force main-thread fallback.
   */
  createWorker?: (() => WorkerLike) | null;
}

export interface CompileMatrixWorkerOptions {
  signal?: AbortSignal;
  onFormatReady?: (format: LocalFontFormat, result: LocalFontCompileResult) => void;
}

interface PendingJob {
  kind:
    | 'compileFormat'
    | 'compileMatrix'
    | 'compileVariableFont'
    | 'buildWebfontKit'
    | 'inspectFontBinary';
  resolve: (value: never) => void;
  reject: (reason?: unknown) => void;
  cleanup: () => void;
  onFormatReady?: (format: LocalFontFormat, result: LocalFontCompileResult) => void;
  matrixParts?: Partial<CompiledLocalFormatMatrix>;
}

export function createAbortError(message = 'Operation aborted'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

export function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

function yieldFallbackTurn(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function defaultWorkerFactory(): WorkerLike {
  return new Worker(
    new URL('../workers/fontCompilerWorker.ts', import.meta.url),
    { type: 'module' },
  ) as unknown as WorkerLike;
}

export function createFontCompilerWorkerClient(
  clientOptions: FontCompilerWorkerClientOptions = {},
) {
  let worker: WorkerLike | null = null;
  let workerUnavailable = clientOptions.createWorker === null;
  let nextId = 0;
  const pending = new Map<string, PendingJob>();

  const rejectAllPending = (err: Error) => {
    const entries = Array.from(pending.entries());
    pending.clear();
    for (const [, job] of entries) {
      job.cleanup();
      job.reject(err);
    }
  };

  const resetWorkerAsUnavailable = (err: Error) => {
    if (worker) {
      try {
        worker.onmessage = null;
        worker.onerror = null;
        worker.terminate();
      } catch {
        // Ignore teardown errors on crashed workers.
      }
      worker = null;
    }
    workerUnavailable = true;
    rejectAllPending(err);
  };

  const ensureWorker = (): WorkerLike | null => {
    if (workerUnavailable) return null;
    if (worker) return worker;

    const factory = clientOptions.createWorker ?? defaultWorkerFactory;
    if (!clientOptions.createWorker && typeof Worker === 'undefined') {
      workerUnavailable = true;
      return null;
    }

    try {
      const instance = factory();
      instance.onmessage = (event: MessageEvent<FontCompilerWorkerResponse>) => {
        const msg = event.data;
        if (!msg || typeof msg !== 'object') return;
        const job = pending.get(msg.requestId);
        if (!job) return;

        if (msg.type === 'matrixProgress') {
          if (job.kind === 'compileMatrix') {
            job.matrixParts = job.matrixParts ?? {};
            job.matrixParts[msg.format] = msg.result;
            job.onFormatReady?.(msg.format, msg.result);
          }
          return;
        }

        pending.delete(msg.requestId);
        job.cleanup();

        switch (msg.type) {
          case 'compileFormatResult':
            (job.resolve as (val: LocalFontCompileResult) => void)(msg.result);
            return;
          case 'matrixComplete': {
            const parts = job.matrixParts;
            if (parts?.otf && parts.ttf && parts.woff && parts.woff2) {
              (job.resolve as (val: CompiledLocalFormatMatrix) => void)({
                otf: parts.otf,
                ttf: parts.ttf,
                woff: parts.woff,
                woff2: parts.woff2,
              });
            } else {
              job.reject(new Error('Compiler worker finished matrix with incomplete formats.'));
            }
            return;
          }
          case 'compileVariableFontResult':
            (job.resolve as (val: VariableFontCompileResult) => void)(msg.result);
            return;
          case 'buildWebfontKitResult':
            (job.resolve as (val: WebfontKitBuildResult) => void)(msg.result);
            return;
          case 'inspectFontBinaryResult':
            (job.resolve as (val: FontBinaryInspection) => void)(msg.result);
            return;
          case 'cancelled':
            job.reject(createAbortError());
            return;
          case 'error':
            job.reject(new Error(msg.message || 'Font compiler worker error.'));
            return;
        }
      };

      instance.onerror = (event: Event | ErrorEvent) => {
        const message =
          'message' in event && typeof event.message === 'string' && event.message
            ? event.message
            : 'Font compiler worker encountered an unexpected error.';
        resetWorkerAsUnavailable(new Error(message));
      };

      worker = instance;
      return worker;
    } catch {
      workerUnavailable = true;
      return null;
    }
  };

  const dispatchToWorker = <TResult>(
    kind: PendingJob['kind'],
    buildRequest: (requestId: string) => {
      request: FontCompilerWorkerRequest;
      transfer?: Transferable[];
    },
    signal?: AbortSignal,
    onFormatReady?: (format: LocalFontFormat, result: LocalFontCompileResult) => void,
  ): Promise<TResult> | null => {
    const activeWorker = ensureWorker();
    if (!activeWorker) return null;

    if (signal?.aborted) {
      return Promise.reject(createAbortError());
    }

    nextId += 1;
    const requestId = `fcw-${nextId}`;

    return new Promise<TResult>((resolve, reject) => {
      const onAbort = () => {
        const job = pending.get(requestId);
        if (!job) return;
        pending.delete(requestId);
        job.cleanup();
        try {
          activeWorker.postMessage({ type: 'cancel', requestId });
        } catch {
          // Ignore cancel errors if worker is already closed.
        }
        reject(createAbortError());
      };

      const cleanup = () => {
        if (signal) {
          signal.removeEventListener('abort', onAbort);
        }
      };

      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
      }

      pending.set(requestId, {
        kind,
        resolve: resolve as (val: never) => void,
        reject,
        cleanup,
        onFormatReady,
        matrixParts: kind === 'compileMatrix' ? {} : undefined,
      });

      try {
        const { request, transfer } = buildRequest(requestId);
        if (transfer && transfer.length > 0) {
          activeWorker.postMessage(request, transfer);
        } else {
          activeWorker.postMessage(request);
        }
      } catch (err) {
        pending.delete(requestId);
        cleanup();
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  };

  const compileLocalFont = async (
    project: FontProject,
    options: LocalFontCompileOptions = {},
    signal?: AbortSignal,
  ): Promise<LocalFontCompileResult> => {
    throwIfAborted(signal);
    const workerPromise = dispatchToWorker<LocalFontCompileResult>(
      'compileFormat',
      (requestId) => ({
        request: { type: 'compileFormat', requestId, project, options },
      }),
      signal,
    );
    if (workerPromise) return workerPromise;

    const [{ prepareTransientProjectForExportAsync }, { compileLocalFontAsync }] =
      await Promise.all([
        import('../domain/exportPathCleaner'),
        import('../domain/localFontCompiler'),
      ]);
    const removeOverlaps =
      options.removeOverlapsOnExport ?? project.exportConfig?.removeOverlapsOnExport ?? true;
    const prepared = await prepareTransientProjectForExportAsync(project, removeOverlaps, {
      chunkSize: 12,
      shouldCancel: () => Boolean(signal?.aborted),
      yieldTurn: yieldFallbackTurn,
    });
    if (prepared.cancelled || signal?.aborted) throw createAbortError();
    return compileLocalFontAsync(prepared.project, { ...options, removeOverlapsOnExport: false });
  };

  const compileFormatMatrix = async (
    project: FontProject,
    options: MatrixCompileOptions = {},
    { signal, onFormatReady }: CompileMatrixWorkerOptions = {},
  ): Promise<CompiledLocalFormatMatrix> => {
    throwIfAborted(signal);
    const workerPromise = dispatchToWorker<CompiledLocalFormatMatrix>(
      'compileMatrix',
      (requestId) => ({
        request: { type: 'compileMatrix', requestId, project, options },
      }),
      signal,
      onFormatReady,
    );
    if (workerPromise) return workerPromise;

    const [
      { prepareTransientProjectForExportAsync },
      { buildLocalFontFilename, compileLocalFont: compileSync },
      { encodeWoff2FromSfnt },
    ] = await Promise.all([
      import('../domain/exportPathCleaner'),
      import('../domain/localFontCompiler'),
      import('../domain/sfnt/woff2Codec'),
    ]);
    throwIfAborted(signal);
    const removeOverlaps =
      options.removeOverlapsOnExport ?? project.exportConfig?.removeOverlapsOnExport ?? true;
    const prepared = await prepareTransientProjectForExportAsync(project, removeOverlaps, {
      chunkSize: 12,
      shouldCancel: () => Boolean(signal?.aborted),
      yieldTurn: yieldFallbackTurn,
    });
    if (prepared.cancelled || signal?.aborted) throw createAbortError();

    const otf = compileSync(prepared.project, {
      ...options,
      format: 'otf',
      removeOverlapsOnExport: false,
    });
    onFormatReady?.('otf', otf);
    await yieldFallbackTurn();
    throwIfAborted(signal);

    const ttf = compileSync(prepared.project, {
      ...options,
      format: 'ttf',
      removeOverlapsOnExport: false,
    });
    onFormatReady?.('ttf', ttf);
    await yieldFallbackTurn();
    throwIfAborted(signal);

    const woff = compileSync(prepared.project, {
      ...options,
      format: 'woff',
      woffFlavor: options.woffFlavor ?? 'ttf',
      removeOverlapsOnExport: false,
    });
    onFormatReady?.('woff', woff);
    await yieldFallbackTurn();
    throwIfAborted(signal);

    const sourceForWoff2 = (options.woffFlavor ?? 'ttf') === 'otf' ? otf : ttf;
    const woff2Bytes = await encodeWoff2FromSfnt(sourceForWoff2.bytes);
    throwIfAborted(signal);
    const woff2: LocalFontCompileResult = {
      ...sourceForWoff2,
      format: 'woff2',
      bytes: woff2Bytes,
      arrayBuffer: woff2Bytes.buffer.slice(
        woff2Bytes.byteOffset,
        woff2Bytes.byteOffset + woff2Bytes.byteLength,
      ) as ArrayBuffer,
      filename: buildLocalFontFilename(prepared.project, 'woff2'),
    };
    onFormatReady?.('woff2', woff2);

    return { otf, ttf, woff, woff2 };
  };

  const compileVariableFont = async (
    project: FontProject,
    options: VariableFontCompileOptions = {},
    signal?: AbortSignal,
  ): Promise<VariableFontCompileResult> => {
    throwIfAborted(signal);
    const workerPromise = dispatchToWorker<VariableFontCompileResult>(
      'compileVariableFont',
      (requestId) => ({
        request: { type: 'compileVariableFont', requestId, project, options },
      }),
      signal,
    );
    if (workerPromise) return workerPromise;

    const { compileLocalVariableFontAsync } = await import(
      '../domain/variable/variableFontCompiler'
    );
    throwIfAborted(signal);
    return compileLocalVariableFontAsync(project, options);
  };

  const buildWebfontKit = async (
    project: FontProject,
    options: WebfontKitOptions = {},
    signal?: AbortSignal,
  ): Promise<WebfontKitBuildResult> => {
    throwIfAborted(signal);
    const workerPromise = dispatchToWorker<WebfontKitBuildResult>(
      'buildWebfontKit',
      (requestId) => ({
        request: { type: 'buildWebfontKit', requestId, project, options },
      }),
      signal,
    );
    if (workerPromise) return workerPromise;

    const [{ prepareTransientProjectForExportAsync }, { buildWebfontKitAsync }] =
      await Promise.all([
        import('../domain/exportPathCleaner'),
        import('../domain/webfontKit'),
      ]);
    throwIfAborted(signal);
    const removeOverlaps =
      options.removeOverlapsOnExport ?? project.exportConfig?.removeOverlapsOnExport ?? true;
    const prepared = await prepareTransientProjectForExportAsync(project, removeOverlaps, {
      chunkSize: 12,
      shouldCancel: () => Boolean(signal?.aborted),
      yieldTurn: yieldFallbackTurn,
    });
    if (prepared.cancelled || signal?.aborted) throw createAbortError();
    return buildWebfontKitAsync(prepared.project, { ...options, removeOverlapsOnExport: false });
  };

  const inspectFontBinary = async (
    arrayBuffer: ArrayBuffer,
    filename: string,
    signal?: AbortSignal,
  ): Promise<FontBinaryInspection> => {
    throwIfAborted(signal);
    const workerPromise = dispatchToWorker<FontBinaryInspection>(
      'inspectFontBinary',
      (requestId) => {
        // Clone input buffer before transferring so the caller retains ownership if reused.
        const cloned = arrayBuffer.slice(0);
        return {
          request: {
            type: 'inspectFontBinary',
            requestId,
            arrayBuffer: cloned,
            filename,
          },
          transfer: collectUniqueTransferables(cloned),
        };
      },
      signal,
    );
    if (workerPromise) return workerPromise;

    const { inspectFontBinaryAsync } = await import('../domain/fontBinaryImporter');
    throwIfAborted(signal);
    return inspectFontBinaryAsync(arrayBuffer, filename);
  };

  const dispose = () => {
    if (worker) {
      try {
        worker.onmessage = null;
        worker.onerror = null;
        worker.terminate();
      } catch {
        // Ignore terminate errors.
      }
      worker = null;
    }
    rejectAllPending(createAbortError('Worker disposed'));
  };

  return {
    compileLocalFont,
    compileFormatMatrix,
    compileVariableFont,
    buildWebfontKit,
    inspectFontBinary,
    dispose,
    isWorkerEnabled: () => !workerUnavailable,
  };
}

const defaultClient = createFontCompilerWorkerClient();

export const compileLocalFontInWorker = defaultClient.compileLocalFont;
export const compileFormatMatrixInWorker = defaultClient.compileFormatMatrix;
export const compileVariableFontInWorker = defaultClient.compileVariableFont;
export const buildWebfontKitInWorker = defaultClient.buildWebfontKit;
export const inspectFontBinaryInWorker = defaultClient.inspectFontBinary;
export const disposeFontCompilerWorker = defaultClient.dispose;
