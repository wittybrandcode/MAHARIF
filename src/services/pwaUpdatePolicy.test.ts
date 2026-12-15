import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldShowPwaUpdatePrompt } from './pwaUpdatePolicy';

test('shouldShowPwaUpdatePrompt suppresses dev-mode noise, first-time installs, and dismissed updates', () => {
  // Dev mode should never show false update prompts on dev-sw restarts
  assert.equal(
    shouldShowPwaUpdatePrompt({
      isDev: true,
      hasActiveController: true,
      waitingWorkerKey: 'http://localhost:3000/dev-sw.js::installed',
      dismissedWorkerKey: null,
    }),
    false,
  );

  // First install (no previous controller) is not an update
  assert.equal(
    shouldShowPwaUpdatePrompt({
      isDev: false,
      hasActiveController: false,
      waitingWorkerKey: 'https://maharif.app/sw.js::installed',
      dismissedWorkerKey: null,
    }),
    false,
  );

  // Already dismissed waiting worker stays hidden for the session
  assert.equal(
    shouldShowPwaUpdatePrompt({
      isDev: false,
      hasActiveController: true,
      waitingWorkerKey: 'https://maharif.app/sw.js?v=2::installed',
      dismissedWorkerKey: 'https://maharif.app/sw.js?v=2::installed',
    }),
    false,
  );

  // Genuine new production update shows the prompt
  assert.equal(
    shouldShowPwaUpdatePrompt({
      isDev: false,
      hasActiveController: true,
      waitingWorkerKey: 'https://maharif.app/sw.js?v=3::installed',
      dismissedWorkerKey: 'https://maharif.app/sw.js?v=2::installed',
    }),
    true,
  );
});
