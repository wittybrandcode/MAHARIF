import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  clampProgressPercent,
  enqueueStudioToast,
  MAX_STUDIO_TOASTS,
  normalizeStudioToastTone,
  removeStudioToast,
  shouldRevealDeferredLoader,
} from './studioFeedbackMath';

describe('studioFeedbackMath', () => {
  it('clamps determinate progress values cleanly between 0 and 100', () => {
    assert.equal(clampProgressPercent(0), 0);
    assert.equal(clampProgressPercent(42.6), 43);
    assert.equal(clampProgressPercent(100), 100);
    assert.equal(clampProgressPercent(-15), 0);
    assert.equal(clampProgressPercent(145), 100);
  });

  it('returns null for indeterminate progress values', () => {
    assert.equal(clampProgressPercent(null), null);
    assert.equal(clampProgressPercent(undefined), null);
    assert.equal(clampProgressPercent(Number.NaN), null);
    assert.equal(clampProgressPercent(Number.POSITIVE_INFINITY), null);
  });

  it('gates deferred loaders using delayMs to prevent fast-load flicker', () => {
    assert.equal(shouldRevealDeferredLoader(0, 120), false);
    assert.equal(shouldRevealDeferredLoader(119, 120), false);
    assert.equal(shouldRevealDeferredLoader(120, 120), true);
    assert.equal(shouldRevealDeferredLoader(250, 120), true);
    assert.equal(shouldRevealDeferredLoader(0, 0), true);
    assert.equal(shouldRevealDeferredLoader(Number.NaN, 120), false);
  });

  it('stacks toasts up to MAX_STUDIO_TOASTS and deduplicates by id', () => {
    const t1 = { id: 'a', message: 'One' };
    const t2 = { id: 'b', message: 'Two' };
    const t3 = { id: 'c', message: 'Three' };
    const t4 = { id: 'd', message: 'Four' };

    let list = enqueueStudioToast([], t1);
    list = enqueueStudioToast(list, t2);
    list = enqueueStudioToast(list, t3);
    assert.equal(list.length, MAX_STUDIO_TOASTS);
    assert.deepEqual(
      list.map((t) => t.id),
      ['a', 'b', 'c'],
    );

    // Pushing a 4th drops the oldest
    list = enqueueStudioToast(list, t4);
    assert.equal(list.length, MAX_STUDIO_TOASTS);
    assert.deepEqual(
      list.map((t) => t.id),
      ['b', 'c', 'd'],
    );

    // Re-emitting existing id updates and moves it to the end without duplicating
    const updatedB = { id: 'b', message: 'Two Updated' };
    list = enqueueStudioToast(list, updatedB);
    assert.equal(list.length, MAX_STUDIO_TOASTS);
    assert.deepEqual(
      list.map((t) => t.id),
      ['c', 'd', 'b'],
    );
    assert.equal(list[2].message, 'Two Updated');
  });

  it('removes toasts cleanly without mutating the source array', () => {
    const source = [
      { id: '1', message: 'First' },
      { id: '2', message: 'Second' },
    ];
    const next = removeStudioToast(source, '1');
    assert.equal(source.length, 2);
    assert.deepEqual(
      next.map((t) => t.id),
      ['2'],
    );
  });

  it('normalizes toast tones onto supported semantic values', () => {
    assert.equal(normalizeStudioToastTone('success'), 'success');
    assert.equal(normalizeStudioToastTone('info'), 'info');
    assert.equal(normalizeStudioToastTone('warning'), 'warning');
    assert.equal(normalizeStudioToastTone('error'), 'error');
    assert.equal(normalizeStudioToastTone('neutral'), 'neutral');
    assert.equal(normalizeStudioToastTone('unknown'), 'neutral');
    assert.equal(normalizeStudioToastTone(undefined), 'neutral');
  });
});
