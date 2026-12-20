import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  resolveRovingHorizontalIndex,
  STUDIO_MODAL_SIZE_CLASSES,
} from './studioUiMath';

describe('studioUiMath', () => {
  const options = [
    { value: 'a' },
    { value: 'b' },
    { value: 'c' },
  ];

  const optionsWithDisabled = [
    { value: 'a' },
    { value: 'b', disabled: true },
    { value: 'c' },
    { value: 'd', disabled: true },
  ];

  it('defines responsive width classes for every StudioModal size', () => {
    assert.ok(STUDIO_MODAL_SIZE_CLASSES.sm.includes('max-w-'));
    assert.ok(STUDIO_MODAL_SIZE_CLASSES.md.includes('max-w-'));
    assert.ok(STUDIO_MODAL_SIZE_CLASSES.lg.includes('max-w-'));
    assert.ok(STUDIO_MODAL_SIZE_CLASSES.xl.includes('max-w-'));
    assert.ok(STUDIO_MODAL_SIZE_CLASSES['2xl'].includes('max-w-'));
    assert.ok(STUDIO_MODAL_SIZE_CLASSES.full.includes('max-w-'));
  });

  it('moves forward on ArrowRight and backward on ArrowLeft in LTR', () => {
    assert.equal(resolveRovingHorizontalIndex(options, 0, 'ArrowRight', false), 1);
    assert.equal(resolveRovingHorizontalIndex(options, 1, 'ArrowRight', false), 2);
    assert.equal(resolveRovingHorizontalIndex(options, 2, 'ArrowRight', false), 0);
    assert.equal(resolveRovingHorizontalIndex(options, 0, 'ArrowLeft', false), 2);
    assert.equal(resolveRovingHorizontalIndex(options, 2, 'ArrowLeft', false), 1);
  });

  it('inverts ArrowLeft and ArrowRight in RTL', () => {
    assert.equal(resolveRovingHorizontalIndex(options, 0, 'ArrowLeft', true), 1);
    assert.equal(resolveRovingHorizontalIndex(options, 1, 'ArrowLeft', true), 2);
    assert.equal(resolveRovingHorizontalIndex(options, 2, 'ArrowLeft', true), 0);
    assert.equal(resolveRovingHorizontalIndex(options, 0, 'ArrowRight', true), 2);
    assert.equal(resolveRovingHorizontalIndex(options, 1, 'ArrowRight', true), 0);
  });

  it('skips disabled options when navigating and wraps around cleanly', () => {
    assert.equal(resolveRovingHorizontalIndex(optionsWithDisabled, 0, 'ArrowRight', false), 2);
    assert.equal(resolveRovingHorizontalIndex(optionsWithDisabled, 2, 'ArrowRight', false), 0);
    assert.equal(resolveRovingHorizontalIndex(optionsWithDisabled, 0, 'ArrowLeft', false), 2);
    assert.equal(resolveRovingHorizontalIndex(optionsWithDisabled, 2, 'ArrowLeft', false), 0);
  });

  it('jumps to first and last enabled options on Home and End', () => {
    assert.equal(resolveRovingHorizontalIndex(optionsWithDisabled, 2, 'Home', false), 0);
    assert.equal(resolveRovingHorizontalIndex(optionsWithDisabled, 0, 'End', false), 2);
    assert.equal(resolveRovingHorizontalIndex(optionsWithDisabled, 2, 'Home', true), 0);
    assert.equal(resolveRovingHorizontalIndex(optionsWithDisabled, 0, 'End', true), 2);
  });

  it('returns null for empty lists, all-disabled lists, or unrelated keys', () => {
    assert.equal(resolveRovingHorizontalIndex([], 0, 'ArrowRight', false), null);
    assert.equal(
      resolveRovingHorizontalIndex(
        [{ value: 'x', disabled: true }],
        0,
        'ArrowRight',
        false,
      ),
      null,
    );
    assert.equal(resolveRovingHorizontalIndex(options, 1, 'Enter', false), null);
    assert.equal(resolveRovingHorizontalIndex(options, 1, 'ArrowUp', false), null);
  });
});
