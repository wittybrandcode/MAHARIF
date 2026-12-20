import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CHUNK_RELOAD_COOLDOWN_MS,
  importWithRetry,
  isDynamicImportFetchError,
  shouldTriggerChunkReload,
} from './lazyWithRetry';

describe('lazyWithRetry', () => {
  it('recognizes dynamic import and Vite chunk fetch failures accurately', () => {
    assert.equal(
      isDynamicImportFetchError(
        new TypeError('Failed to fetch dynamically imported module: https://app/src/components/MetricsKerningView.tsx'),
      ),
      true,
    );
    assert.equal(
      isDynamicImportFetchError(new Error('Importing a module script failed.')),
      true,
    );
    assert.equal(
      isDynamicImportFetchError(new Error('Loading chunk 14 failed.')),
      true,
    );
    assert.equal(
      isDynamicImportFetchError(new Error('Cannot read properties of undefined')),
      false,
    );
    assert.equal(isDynamicImportFetchError(null), false);
  });

  it('enforces cooldown window on automatic chunk reloads to prevent reload loops', () => {
    const now = 100_000;
    assert.equal(shouldTriggerChunkReload(null, now), true);
    assert.equal(shouldTriggerChunkReload(now - 2_000, now), false);
    assert.equal(shouldTriggerChunkReload(now - (CHUNK_RELOAD_COOLDOWN_MS - 1), now), false);
    assert.equal(shouldTriggerChunkReload(now - CHUNK_RELOAD_COOLDOWN_MS, now), true);
    assert.equal(shouldTriggerChunkReload(now - 60_000, now), true);
  });

  it('retries transient dynamic import failures and resolves when a retry succeeds', async () => {
    let attempts = 0;
    const sleeps: number[] = [];

    const mod = await importWithRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) {
          throw new TypeError('Failed to fetch dynamically imported module: /src/components/MetricsKerningView.tsx');
        }
        return { default: 'MetricsKerningView' };
      },
      {
        retries: 2,
        baseDelayMs: 100,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );

    assert.equal(mod.default, 'MetricsKerningView');
    assert.equal(attempts, 3);
    assert.deepEqual(sleeps, [100, 200]);
  });

  it('does not retry non-fetch runtime errors thrown during module evaluation', async () => {
    let attempts = 0;
    await assert.rejects(
      () =>
        importWithRetry(
          async () => {
            attempts += 1;
            throw new SyntaxError('Unexpected token');
          },
          {
            retries: 2,
            sleep: async () => {},
          },
        ),
      /Unexpected token/,
    );
    assert.equal(attempts, 1);
  });

  it('invokes exhausted chunk error hook once retries are spent', async () => {
    let attempts = 0;
    let reloadAttempted = false;

    await assert.rejects(
      () =>
        importWithRetry(
          async () => {
            attempts += 1;
            throw new TypeError('Failed to fetch dynamically imported module: /MetricsKerningView.tsx');
          },
          {
            retries: 1,
            sleep: async () => {},
            onExhaustedChunkError: () => {
              reloadAttempted = true;
              return false;
            },
          },
        ),
      /Failed to fetch dynamically imported module/,
    );

    assert.equal(attempts, 2);
    assert.equal(reloadAttempted, true);
  });
});
