import test from 'node:test';
import assert from 'node:assert/strict';
import { LatestCompileCoordinator } from './compileCoordinator';
import {
  clearAllCompiledLocalFormatCaches,
  getCachedCompiledLocalFormats,
  getCompiledMatrixCacheEntryCount,
  invalidateCachedCompiledLocalFormats,
  MAX_COMPILED_MATRIX_ENTRIES,
  setCachedCompiledLocalFormats,
  type CompiledLocalFormatMatrix,
} from './compiledMatrixCache';
import { createSampleDemoFontProject } from './starterSample/starterProjectBuilder';
import type { LocalFontCompileResult } from './localFontCompiler';
import type { FontProject } from './types';

function makeDummyCompileResult(format: 'otf' | 'ttf' | 'woff' | 'woff2', tag: string): LocalFontCompileResult {
  const bytes = new Uint8Array([0x00, 0x01, 0x00, 0x00]);
  return {
    format,
    bytes,
    arrayBuffer: bytes.buffer.slice(0),
    filename: `${tag}.${format}`,
    postScriptName: `${tag}-Regular`,
    tables: ['head', 'hhea', 'maxp'],
    glyphCount: 10,
    outlinedCount: 10,
    cmapCount: 10,
    gsubRulesCount: 0,
    gpos: {
      features: [],
      lookupCount: 0,
      kernPairCount: 0,
      kernClassPairCount: 0,
      markBaseCount: 0,
      markMarkCount: 0,
      mkmkCount: 0,
      cursCount: 0,
    },
    hasGdef: false,
    hasGpos: false,
    hasLegacyKern: false,
    limitations: [],
  };
}

function makeDummyMatrix(tag: string): CompiledLocalFormatMatrix {
  return {
    otf: makeDummyCompileResult('otf', tag),
    ttf: makeDummyCompileResult('ttf', tag),
    woff: makeDummyCompileResult('woff', tag),
    woff2: makeDummyCompileResult('woff2', tag),
  };
}

test('LatestCompileCoordinator aborts superseded runs and invalidates stale generation tokens', () => {
  const coordinator = new LatestCompileCoordinator();
  assert.equal(coordinator.isRunning(), false);

  const run1 = coordinator.beginRun();
  assert.equal(coordinator.isRunning(), true);
  assert.equal(run1.signal.aborted, false);
  assert.equal(run1.isCurrent(), true);

  const run2 = coordinator.beginRun();
  assert.equal(run1.signal.aborted, true);
  assert.equal(run1.isCurrent(), false);
  assert.equal(run2.signal.aborted, false);
  assert.equal(run2.isCurrent(), true);
  assert.ok(run2.runId > run1.runId);

  // Finishing stale run1 must be a no-op and leave run2 active
  assert.equal(coordinator.finish(run1.runId), false);
  assert.equal(coordinator.isRunning(), true);
  assert.equal(run2.isCurrent(), true);

  // Finishing latest run2 clears active state
  assert.equal(coordinator.finish(run2.runId), true);
  assert.equal(coordinator.isRunning(), false);
});

test('LatestCompileCoordinator survives rapid 10-run burst with only the final run current', () => {
  const coordinator = new LatestCompileCoordinator();
  const runs = Array.from({ length: 10 }, () => coordinator.beginRun());

  for (let i = 0; i < runs.length - 1; i += 1) {
    assert.equal(runs[i].signal.aborted, true, `run ${i} should be aborted`);
    assert.equal(runs[i].isCurrent(), false, `run ${i} should not be current`);
  }

  const latest = runs[runs.length - 1];
  assert.equal(latest.signal.aborted, false);
  assert.equal(latest.isCurrent(), true);
  assert.equal(coordinator.getCurrentGeneration(), latest.runId);

  assert.equal(coordinator.cancel(), true);
  assert.equal(latest.signal.aborted, true);
  assert.equal(latest.isCurrent(), false);
  assert.equal(coordinator.isRunning(), false);
  assert.equal(coordinator.cancel(), false);
});

test('compiledMatrixCache enforces bounded LRU eviction and promotes recently accessed entries', () => {
  clearAllCompiledLocalFormatCaches();
  assert.equal(getCompiledMatrixCacheEntryCount(), 0);

  const base = createSampleDemoFontProject();
  const projects: FontProject[] = Array.from({ length: MAX_COMPILED_MATRIX_ENTRIES + 2 }, (_, idx) => ({
    ...base,
    id: `proj_${idx}`,
    updatedAt: `2026-01-01T00:00:0${idx}Z`,
  }));

  // Fill up to exact capacity
  for (let i = 0; i < MAX_COMPILED_MATRIX_ENTRIES; i += 1) {
    setCachedCompiledLocalFormats(projects[i], {}, makeDummyMatrix(`p${i}`));
  }
  assert.equal(getCompiledMatrixCacheEntryCount(), MAX_COMPILED_MATRIX_ENTRIES);

  // Touch project 0 so project 1 becomes the least recently used
  const hit0 = getCachedCompiledLocalFormats(projects[0], {});
  assert.ok(hit0);
  assert.equal(hit0.ttf.filename, 'p0.ttf');

  // Insert 2 more projects: project 1 and project 2 should be evicted, while project 0 survives
  setCachedCompiledLocalFormats(projects[4], {}, makeDummyMatrix('p4'));
  setCachedCompiledLocalFormats(projects[5], {}, makeDummyMatrix('p5'));

  assert.equal(getCompiledMatrixCacheEntryCount(), MAX_COMPILED_MATRIX_ENTRIES);
  assert.ok(getCachedCompiledLocalFormats(projects[0], {}), 'recently touched project 0 must remain cached');
  assert.equal(getCachedCompiledLocalFormats(projects[1], {}), null, 'LRU project 1 must be evicted');
  assert.equal(getCachedCompiledLocalFormats(projects[2], {}), null, 'LRU project 2 must be evicted');
  assert.ok(getCachedCompiledLocalFormats(projects[4], {}));
  assert.ok(getCachedCompiledLocalFormats(projects[5], {}));

  invalidateCachedCompiledLocalFormats(projects[0]);
  assert.equal(getCachedCompiledLocalFormats(projects[0], {}), null);
  assert.equal(getCompiledMatrixCacheEntryCount(), MAX_COMPILED_MATRIX_ENTRIES - 1);

  const cleared = clearAllCompiledLocalFormatCaches();
  assert.equal(cleared, MAX_COMPILED_MATRIX_ENTRIES - 1);
  assert.equal(getCompiledMatrixCacheEntryCount(), 0);
});
