import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVE_BRAND_BOOT_MOTION,
  resolveBootMotionBehavior,
  type BrandBootMotionSpec,
} from './brandMotionConfig';

test('default boot motion runs builtin-outline within the 1.2s–1.8s target window', () => {
  const behavior = resolveBootMotionBehavior({
    prefersReducedMotion: false,
    studioReduceMotion: false,
    autostart: false,
  });

  assert.equal(behavior.mode, 'builtin-outline');
  assert.equal(behavior.skipIntroAnimation, false);
  assert.equal(behavior.disableBackdropPixels, false);
  assert.ok(behavior.effectiveMinDurationMs >= 1200 && behavior.effectiveMinDurationMs <= 1800);
  assert.equal(behavior.effectiveExitDurationMs, ACTIVE_BRAND_BOOT_MOTION.exitDurationMs);
});

test('OS prefers-reduced-motion disables pixel wave backdrop and intro animation immediately', () => {
  const behavior = resolveBootMotionBehavior({
    prefersReducedMotion: true,
    studioReduceMotion: false,
    autostart: false,
  });

  assert.equal(behavior.reducedMotionActive, true);
  assert.equal(behavior.skipIntroAnimation, true);
  assert.equal(behavior.disableBackdropPixels, true);
  assert.equal(behavior.effectiveMinDurationMs, 0);
  assert.equal(behavior.effectiveExitDurationMs, 0);
});

test('Studio reduceMotion preference and ?autostart=1 both bypass intro animation cleanly', () => {
  const fromStudio = resolveBootMotionBehavior({
    prefersReducedMotion: false,
    studioReduceMotion: true,
    autostart: false,
  });
  assert.equal(fromStudio.skipIntroAnimation, true);
  assert.equal(fromStudio.disableBackdropPixels, true);

  const fromAutostart = resolveBootMotionBehavior({
    prefersReducedMotion: false,
    studioReduceMotion: false,
    autostart: true,
  });
  assert.equal(fromAutostart.skipIntroAnimation, true);
  assert.equal(fromAutostart.disableBackdropPixels, true);
  assert.equal(fromAutostart.reducedMotionActive, false);
});

test('custom motion modes preserve assetUrl when configured and fall back safely when empty', () => {
  const customSpec: BrandBootMotionSpec = {
    mode: 'custom-svg',
    assetUrl: '/assets/brand-motion.svg',
    minDurationMs: 1600,
    exitDurationMs: 360,
    respectReducedMotion: true,
  };
  const valid = resolveBootMotionBehavior({
    prefersReducedMotion: false,
    studioReduceMotion: false,
    autostart: false,
    spec: customSpec,
  });
  assert.equal(valid.mode, 'custom-svg');
  assert.equal(valid.assetUrl, '/assets/brand-motion.svg');
  assert.equal(valid.effectiveMinDurationMs, 1600);

  const missingAsset = resolveBootMotionBehavior({
    prefersReducedMotion: false,
    studioReduceMotion: false,
    autostart: false,
    spec: { ...customSpec, mode: 'lottie', assetUrl: '   ' },
  });
  assert.equal(missingAsset.mode, 'builtin-outline');
});

test('clamps extreme custom duration values into safe interactive bounds', () => {
  const clamped = resolveBootMotionBehavior({
    prefersReducedMotion: false,
    studioReduceMotion: false,
    autostart: false,
    spec: {
      mode: 'builtin-outline',
      minDurationMs: 99999,
      exitDurationMs: 5000,
      respectReducedMotion: true,
    },
  });
  assert.equal(clamped.effectiveMinDurationMs, 2400);
  assert.equal(clamped.effectiveExitDurationMs, 800);
});
