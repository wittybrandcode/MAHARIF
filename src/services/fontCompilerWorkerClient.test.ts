import assert from 'node:assert/strict';
import test from 'node:test';
import { unzipSync } from 'fflate';
import * as opentypeNamespace from 'opentype.js';
import { prepareTransientProjectForExportAsync } from '../domain/exportPathCleaner';
import {
  compileLocalFont,
  compileLocalFontAsync,
  type LocalFontFormat,
} from '../domain/localFontCompiler';
import { parseSubpaths } from '../domain/pathGeometry';
import { createStarterProject } from '../domain/projectFactory';
import { inspectAndNormalizeSvg } from '../domain/svgImporter';
import type { FontProject } from '../domain/types';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;
import {
  collectLocalCompileTransferables,
  collectUniqueTransferables,
  collectWebfontKitTransferables,
  type FontCompilerWorkerRequest,
  type FontCompilerWorkerResponse,
} from '../workers/fontCompilerProtocol';
import {
  createFontCompilerWorkerClient,
  isAbortError,
  type WorkerLike,
} from './fontCompilerWorkerClient';

function createSampleProject(): FontProject {
  const project = createStarterProject();
  project.metadata.familyName = 'Maharif Worker Test';
  project.metadata.styleName = 'Regular';

  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 180 140 L 380 140 L 380 760 L 180 760 Z"/></svg>';
  for (const name of ['alef', 'alef.fina', 'beh', 'beh.init']) {
    const slot = project.glyphs.find((g) => g.productionName === name);
    if (!slot) continue;
    const analysis = inspectAndNormalizeSvg(svg, slot, project.metrics);
    assert.equal(analysis.ok, true);
    slot.asset = {
      id: `asset_${name}`,
      originalFilename: `${name}.svg`,
      importedAt: new Date().toISOString(),
      rawSvg: svg,
      normalizedPathData: analysis.normalizedPathData,
      fillRule: 'nonzero',
      viewBox: analysis.viewBox,
      boundsInFontUnits: analysis.boundsInFontUnits!,
      warnings: [],
    };
    slot.status = 'ready';
  }
  return project;
}

class MockWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<FontCompilerWorkerResponse>) => void) | null = null;
  onerror: ((event: Event | ErrorEvent) => void) | null = null;
  posted: Array<{ message: FontCompilerWorkerRequest; transfer?: Transferable[] }> = [];
  terminated = false;

  postMessage(message: FontCompilerWorkerRequest, transfer?: Transferable[]): void {
    this.posted.push({ message, transfer });
  }

  emitResponse(data: FontCompilerWorkerResponse): void {
    this.onmessage?.({ data } as MessageEvent<FontCompilerWorkerResponse>);
  }

  emitError(message: string): void {
    this.onerror?.({ message } as ErrorEvent);
  }

  terminate(): void {
    this.terminated = true;
  }
}

test('collectUniqueTransferables deduplicates backing buffers and skips empty buffers', () => {
  const sharedBuffer = new ArrayBuffer(16);
  const viewA = new Uint8Array(sharedBuffer, 0, 8);
  const viewB = new Uint8Array(sharedBuffer, 8, 8);
  const empty = new ArrayBuffer(0);
  const secondBuffer = new ArrayBuffer(8);

  const transferables = collectUniqueTransferables(
    viewA,
    viewB,
    sharedBuffer,
    empty,
    null,
    undefined,
    secondBuffer,
  );

  assert.equal(transferables.length, 2);
  assert.equal(transferables[0], sharedBuffer);
  assert.equal(transferables[1], secondBuffer);
});

test('collectLocalCompileTransferables and collectWebfontKitTransferables gather unique buffers', () => {
  const project = createSampleProject();
  const compiled = compileLocalFont(project, { format: 'otf' });
  const localTransfers = collectLocalCompileTransferables(compiled);
  assert.ok(localTransfers.length >= 1);
  assert.equal(new Set(localTransfers).size, localTransfers.length);

  const client = createFontCompilerWorkerClient({ createWorker: null });
  return client.buildWebfontKit(project).then((kit) => {
    const kitTransfers = collectWebfontKitTransferables(kit);
    assert.ok(kitTransfers.length >= 4);
    assert.equal(new Set(kitTransfers).size, kitTransfers.length);
  });
});

test('fallback mode compiles OTF matrix incrementally, builds Webfont Kit, and inspects font binaries', async () => {
  const project = createSampleProject();
  const client = createFontCompilerWorkerClient({ createWorker: null });
  assert.equal(client.isWorkerEnabled(), false);

  const readyFormats: LocalFontFormat[] = [];
  const matrix = await client.compileFormatMatrix(project, { includeGpos: true }, {
    onFormatReady: (fmt) => readyFormats.push(fmt),
  });

  assert.deepEqual(readyFormats, ['otf', 'ttf', 'woff', 'woff2']);
  assert.equal(matrix.otf.format, 'otf');
  assert.equal(matrix.ttf.format, 'ttf');
  assert.equal(matrix.woff.format, 'woff');
  assert.equal(matrix.woff2.format, 'woff2');

  const inspected = await client.inspectFontBinary(matrix.woff2.arrayBuffer, matrix.woff2.filename);
  assert.equal(inspected.ok, true);
  assert.ok(inspected.counts.totalMatched >= 4);

  const kit = await client.buildWebfontKit(project);
  const unpacked = unzipSync(kit.zipBytes);
  assert.ok(unpacked['stylesheet.css']);
  assert.ok(unpacked['specimen.html']);
  assert.ok(Object.keys(unpacked).some((name) => name.endsWith('.woff2')));
});

test('fallback compileFormatMatrix stops cleanly on pre-aborted and mid-flight AbortSignal', async () => {
  const project = createSampleProject();
  const client = createFontCompilerWorkerClient({ createWorker: null });

  const preAborted = new AbortController();
  preAborted.abort();
  await assert.rejects(
    () => client.compileFormatMatrix(project, {}, { signal: preAborted.signal }),
    (err) => isAbortError(err),
  );

  const midController = new AbortController();
  const seenFormats: LocalFontFormat[] = [];
  await assert.rejects(
    () =>
      client.compileFormatMatrix(project, {}, {
        signal: midController.signal,
        onFormatReady: (fmt) => {
          seenFormats.push(fmt);
          if (fmt === 'otf') {
            midController.abort();
          }
        },
      }),
    (err) => isAbortError(err),
  );
  assert.deepEqual(seenFormats, ['otf']);
});

test('worker client correlates concurrent requests, streams matrixProgress, and honors AbortSignal cancellation', async () => {
  const project = createSampleProject();
  const mockWorker = new MockWorker();
  const client = createFontCompilerWorkerClient({ createWorker: () => mockWorker });
  assert.equal(client.isWorkerEnabled(), true);

  const otfResult = compileLocalFont(project, { format: 'otf' });
  const ttfResult = compileLocalFont(project, { format: 'ttf' });
  const woffResult = compileLocalFont(project, { format: 'woff' });
  const woff2Result = await compileLocalFontAsync(project, { format: 'woff2' });

  // Concurrent requests: compileLocalFont + compileFormatMatrix
  const singlePromise = client.compileLocalFont(project, { format: 'ttf' });
  const streamed: LocalFontFormat[] = [];
  const matrixAbort = new AbortController();
  const matrixPromise = client.compileFormatMatrix(project, {}, {
    signal: matrixAbort.signal,
    onFormatReady: (fmt) => streamed.push(fmt),
  });

  assert.equal(mockWorker.posted.length, 2);
  const singleReq = mockWorker.posted[0].message;
  const matrixReq = mockWorker.posted[1].message;
  assert.equal(singleReq.type, 'compileFormat');
  assert.equal(matrixReq.type, 'compileMatrix');

  // Stream first format, then abort matrix before ttf/woff
  mockWorker.emitResponse({
    type: 'matrixProgress',
    requestId: matrixReq.requestId,
    format: 'otf',
    result: otfResult,
  });
  assert.deepEqual(streamed, ['otf']);

  matrixAbort.abort();
  await assert.rejects(matrixPromise, (err) => isAbortError(err));

  // Verify cancel message was posted to worker
  const cancelMsg = mockWorker.posted[2].message;
  assert.equal(cancelMsg.type, 'cancel');
  assert.equal(cancelMsg.requestId, matrixReq.requestId);

  // Late messages for cancelled matrix must be ignored safely
  mockWorker.emitResponse({
    type: 'matrixProgress',
    requestId: matrixReq.requestId,
    format: 'ttf',
    result: ttfResult,
  });
  mockWorker.emitResponse({
    type: 'matrixComplete',
    requestId: matrixReq.requestId,
  });
  assert.deepEqual(streamed, ['otf']);

  // Single request completes independently by requestId
  mockWorker.emitResponse({
    type: 'compileFormatResult',
    requestId: singleReq.requestId,
    result: ttfResult,
  });
  assert.equal((await singlePromise).format, 'ttf');

  // Run a fresh matrix to full completion
  const streamedFull: LocalFontFormat[] = [];
  const fullPromise = client.compileFormatMatrix(project, {}, {
    onFormatReady: (fmt) => streamedFull.push(fmt),
  });
  const fullReq = mockWorker.posted[3].message;
  mockWorker.emitResponse({ type: 'matrixProgress', requestId: fullReq.requestId, format: 'otf', result: otfResult });
  mockWorker.emitResponse({ type: 'matrixProgress', requestId: fullReq.requestId, format: 'ttf', result: ttfResult });
  mockWorker.emitResponse({ type: 'matrixProgress', requestId: fullReq.requestId, format: 'woff', result: woffResult });
  mockWorker.emitResponse({ type: 'matrixProgress', requestId: fullReq.requestId, format: 'woff2', result: woff2Result });
  mockWorker.emitResponse({ type: 'matrixComplete', requestId: fullReq.requestId });

  const resolvedFull = await fullPromise;
  assert.deepEqual(streamedFull, ['otf', 'ttf', 'woff', 'woff2']);
  assert.equal(resolvedFull.woff.format, 'woff');
  assert.equal(resolvedFull.woff2.format, 'woff2');
});

test('worker inspectFontBinary transfers a cloned ArrayBuffer and falls back gracefully if worker crashes', async () => {
  const project = createSampleProject();
  const otf = compileLocalFont(project, { format: 'otf' });
  const callerBuffer = otf.arrayBuffer.slice(0);
  const originalByteLength = callerBuffer.byteLength;

  const mockWorker = new MockWorker();
  const client = createFontCompilerWorkerClient({ createWorker: () => mockWorker });

  const inspectPromise = client.inspectFontBinary(callerBuffer, otf.filename);
  const sent = mockWorker.posted[0];
  assert.equal(sent.message.type, 'inspectFontBinary');
  assert.ok(sent.transfer && sent.transfer.length === 1);
  // Cloned buffer is distinct from caller's ArrayBuffer so caller keeps ownership.
  assert.notEqual(sent.transfer[0], callerBuffer);
  assert.equal(callerBuffer.byteLength, originalByteLength);

  // Simulate sudden worker crash while request is pending
  mockWorker.emitError('Worker crashed unexpectedly');
  await assert.rejects(inspectPromise, /Worker crashed unexpectedly/);
  assert.equal(mockWorker.terminated, true);
  assert.equal(client.isWorkerEnabled(), false);

  // Subsequent request transparently uses direct dynamic fallback
  const fallbackResult = await client.inspectFontBinary(callerBuffer, otf.filename);
  assert.equal(fallbackResult.ok, true);
});

test('prepareTransientProjectForExportAsync yields across 105+ outlined glyphs, supports cancellation, and keeps source outlines non-destructive', async () => {
  const project = createStarterProject();
  const overlappingPaths = [
    'M 60 80 L 280 80 L 280 380 L 60 380 Z',
    'M 180 140 L 180 280 L 420 280 L 420 140 Z',
  ];

  // Populate 105 glyphs (reuse starter slots + cloned extra slots if starter has <105)
  while (project.glyphs.length < 105) {
    const idx = project.glyphs.length;
    const hex = (0xe000 + idx).toString(16).toUpperCase();
    project.glyphs.push({
      ...project.glyphs[0],
      id: `extra_${idx}`,
      productionName: `uni${hex}`,
      arabicName: `محرف ${idx}`,
      transliteration: `extra${idx}`,
      unicode: `U+${hex}`,
      baseChar: String.fromCodePoint(0xe000 + idx),
      asset: null,
      anchors: [],
    });
  }

  for (let i = 0; i < 105; i += 1) {
    const slot = project.glyphs[i];
    slot.asset = {
      id: `asset_p3_${i}`,
      originalFilename: `${slot.productionName}.svg`,
      importedAt: new Date().toISOString(),
      rawSvg: '<svg viewBox="0 0 1000 1000"></svg>',
      normalizedPathData: [...overlappingPaths],
      fillRule: 'nonzero',
      viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
      boundsInFontUnits: { minX: 60, minY: 80, maxX: 420, maxY: 380, width: 360, height: 300 },
      warnings: [],
    };
    slot.metrics = { ...slot.metrics, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 };
    slot.status = 'ready';
  }

  let yields = 0;
  const cleaned = await prepareTransientProjectForExportAsync(project, true, {
    chunkSize: 12,
    yieldTurn: async () => {
      yields += 1;
    },
  });

  assert.equal(cleaned.cancelled, false);
  assert.equal(cleaned.cleanedCount, 105);
  assert.ok(yields >= 8, `Expected chunked yields across 105 glyphs (>=8), got ${yields}`);

  // Transient copy has united 1-contour glyph outlines, while original project stays untouched
  for (let i = 0; i < 105; i += 1) {
    assert.equal(cleaned.project.glyphs[i].asset?.normalizedPathData.length, 1);
    assert.deepEqual(project.glyphs[i].asset?.normalizedPathData, overlappingPaths);
  }

  // Cancellation aborts cleanly mid-flight before reaching 105 glyphs
  let cancelYields = 0;
  const aborted = await prepareTransientProjectForExportAsync(project, true, {
    chunkSize: 12,
    shouldCancel: () => cancelYields >= 3,
    yieldTurn: async () => {
      cancelYields += 1;
    },
  });
  assert.equal(aborted.cancelled, true);
  assert.ok(aborted.cleanedCount < 105);

  // Compile full 3-format matrix in client fallback on 105 overlapping glyphs
  const client = createFontCompilerWorkerClient({ createWorker: null });
  const matrix = await client.compileFormatMatrix(project, { removeOverlapsOnExport: true });
  assert.equal(matrix.otf.outlinedCount, 105);
  assert.equal(matrix.ttf.outlinedCount, 105);
  assert.equal(matrix.woff.outlinedCount, 105);

  const otfFont = opentype.parse(matrix.otf.arrayBuffer);
  const firstGlyph = otfFont.glyphs.get(otfFont.charToGlyphIndex(project.glyphs[0].baseChar!));
  assert.equal(
    parseSubpaths(firstGlyph.path.toPathData(2)).length,
    1,
    'Compiled OTF glyph from 105-glyph matrix must be united to 1 contour',
  );
  assert.deepEqual(project.glyphs[0].asset?.normalizedPathData, overlappingPaths);
});
