import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canEnterWelcomeContainers,
  computeRtlWordmarkRevealClip,
  computeStrokeFormationProgress,
  getInitialBootStagePhase,
  shouldRenderWelcomeContainers,
} from '../welcomeBootState.ts';

test('getInitialBootStagePhase starts in loading when projects are loading, otherwise ready', () => {
  assert.equal(getInitialBootStagePhase(true), 'loading');
  assert.equal(getInitialBootStagePhase(false), 'ready');
});

test('stage guards only allow clicking to enter in awaiting-click and render containers in exiting/ready', () => {
  assert.equal(canEnterWelcomeContainers('loading'), false);
  assert.equal(canEnterWelcomeContainers('awaiting-click'), true);
  assert.equal(canEnterWelcomeContainers('exiting'), false);
  assert.equal(canEnterWelcomeContainers('ready'), false);

  assert.equal(shouldRenderWelcomeContainers('loading'), false);
  assert.equal(shouldRenderWelcomeContainers('awaiting-click'), false);
  assert.equal(shouldRenderWelcomeContainers('exiting'), true);
  assert.equal(shouldRenderWelcomeContainers('ready'), true);
});

test('computeStrokeFormationProgress stays below 1 while loading and completes smoothly after load', () => {
  const early = computeStrokeFormationProgress({
    elapsedMs: 250,
    isLoadingProjects: true,
    loadCompletedAtMs: null,
  });
  const longLoad = computeStrokeFormationProgress({
    elapsedMs: 10000,
    isLoadingProjects: true,
    loadCompletedAtMs: null,
  });

  assert.ok(early > 0 && early < 0.5, `expected early progress in (0, 0.5), got ${early}`);
  assert.ok(longLoad > early && longLoad <= 0.89, `expected asymptotic cap <= 0.89, got ${longLoad}`);

  const midFinish = computeStrokeFormationProgress({
    elapsedMs: 700,
    isLoadingProjects: false,
    loadCompletedAtMs: 120,
    minFormationMs: 1400,
  });
  assert.ok(midFinish > 0.4 && midFinish < 1, `expected smooth mid progress, got ${midFinish}`);

  const done = computeStrokeFormationProgress({
    elapsedMs: 1450,
    isLoadingProjects: false,
    loadCompletedAtMs: 120,
    minFormationMs: 1400,
  });
  assert.equal(done, 1);

  const reducedDone = computeStrokeFormationProgress({
    elapsedMs: 10,
    isLoadingProjects: false,
    loadCompletedAtMs: 5,
    prefersReducedMotion: true,
  });
  assert.equal(reducedDone, 1);
});

test('computeRtlWordmarkRevealClip reveals right-to-left and unclips fully at 1', () => {
  const start = computeRtlWordmarkRevealClip(0);
  assert.equal(start.width, 0);
  assert.equal(start.x, 384);

  const half = computeRtlWordmarkRevealClip(0.5);
  assert.equal(half.width, 174);
  assert.equal(half.x, 210);

  const full = computeRtlWordmarkRevealClip(1);
  assert.equal(full.x, 0);
  assert.equal(full.width, 420);
});
