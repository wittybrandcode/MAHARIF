import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateBeforeUnloadGuard,
  hasUnsavedPersistenceWork,
  resolveAutosaveSchedulingAction,
  runSafeDesktopCloseSequence,
} from './pendingSaveGuard';

test('hasUnsavedPersistenceWork detects pending timers, active writes, saving status, and unresolved errors', () => {
  assert.equal(
    hasUnsavedPersistenceWork({
      hasPendingAutosave: false,
      inFlightSaveCount: 0,
      saveStatus: 'idle',
    }),
    false,
  );
  assert.equal(
    hasUnsavedPersistenceWork({
      hasPendingAutosave: false,
      inFlightSaveCount: 0,
      saveStatus: 'saved',
    }),
    false,
  );
  assert.equal(
    hasUnsavedPersistenceWork({
      hasPendingAutosave: true,
      inFlightSaveCount: 0,
      saveStatus: 'saved',
    }),
    true,
  );
  assert.equal(
    hasUnsavedPersistenceWork({
      hasPendingAutosave: false,
      inFlightSaveCount: 1,
      saveStatus: 'saved',
    }),
    true,
  );
  assert.equal(
    hasUnsavedPersistenceWork({
      hasPendingAutosave: false,
      inFlightSaveCount: 0,
      saveStatus: 'saving',
    }),
    true,
  );
  assert.equal(
    hasUnsavedPersistenceWork({
      hasPendingAutosave: false,
      inFlightSaveCount: 0,
      saveStatus: 'error',
    }),
    true,
  );
});

test('evaluateBeforeUnloadGuard blocks unload only when unsaved work exists and triggers flush for pending/error states', () => {
  assert.deepEqual(
    evaluateBeforeUnloadGuard({
      hasPendingAutosave: false,
      inFlightSaveCount: 0,
      saveStatus: 'saved',
    }),
    { shouldFlush: false, shouldBlockUnload: false },
  );

  assert.deepEqual(
    evaluateBeforeUnloadGuard({
      hasPendingAutosave: true,
      inFlightSaveCount: 0,
      saveStatus: 'saving',
    }),
    { shouldFlush: true, shouldBlockUnload: true },
  );

  // Active in-flight write with no separate pending debounce timer should block close
  // without scheduling a redundant duplicate flush.
  assert.deepEqual(
    evaluateBeforeUnloadGuard({
      hasPendingAutosave: false,
      inFlightSaveCount: 1,
      saveStatus: 'saving',
    }),
    { shouldFlush: false, shouldBlockUnload: true },
  );

  // Failed save retries flush and warns before unload.
  assert.deepEqual(
    evaluateBeforeUnloadGuard({
      hasPendingAutosave: false,
      inFlightSaveCount: 0,
      saveStatus: 'error',
    }),
    { shouldFlush: true, shouldBlockUnload: true },
  );
});

test('resolveAutosaveSchedulingAction flushes previous project when scheduling autosave for a different project', () => {
  assert.equal(resolveAutosaveSchedulingAction(null, 'proj_a'), 'schedule_fresh');
  assert.equal(resolveAutosaveSchedulingAction('proj_a', 'proj_a'), 'replace_same_project_timer');
  assert.equal(
    resolveAutosaveSchedulingAction('proj_a', 'proj_b'),
    'flush_previous_then_schedule',
  );
});

test('runSafeDesktopCloseSequence exits immediately without preventing close when already saved', async () => {
  const events: string[] = [];
  const result = await runSafeDesktopCloseSequence({
    hasUnsavedWork: false,
    preventClose: () => events.push('prevent'),
    flushPending: async () => {
      events.push('flush');
    },
    destroyWindow: async () => {
      events.push('destroy');
    },
  });

  assert.deepEqual(result, { prevented: false, flushed: false, timedOut: false });
  assert.deepEqual(events, []);
});

test('runSafeDesktopCloseSequence prevents close, awaits flush completion, and destroys window in strict order', async () => {
  const events: string[] = [];
  const result = await runSafeDesktopCloseSequence({
    hasUnsavedWork: true,
    preventClose: () => events.push('prevent'),
    flushPending: async () => {
      events.push('flush:start');
      await new Promise((resolve) => setTimeout(resolve, 15));
      events.push('flush:done');
    },
    destroyWindow: async () => {
      events.push('destroy');
    },
    timeoutMs: 500,
  });

  assert.deepEqual(result, { prevented: true, flushed: true, timedOut: false });
  assert.deepEqual(events, ['prevent', 'flush:start', 'flush:done', 'destroy']);
});

test('runSafeDesktopCloseSequence enforces bounded timeout and still destroys window if storage hangs or throws', async () => {
  const hungEvents: string[] = [];
  const hungResult = await runSafeDesktopCloseSequence({
    hasUnsavedWork: true,
    preventClose: () => hungEvents.push('prevent'),
    flushPending: () => new Promise<void>(() => {
      // Never resolves
    }),
    destroyWindow: () => {
      hungEvents.push('destroy');
    },
    timeoutMs: 25,
  });
  assert.deepEqual(hungResult, { prevented: true, flushed: false, timedOut: true });
  assert.deepEqual(hungEvents, ['prevent', 'destroy']);

  const failedEvents: string[] = [];
  const failedResult = await runSafeDesktopCloseSequence({
    hasUnsavedWork: true,
    preventClose: () => failedEvents.push('prevent'),
    flushPending: async () => {
      failedEvents.push('flush:throw');
      throw new Error('QuotaExceededError');
    },
    destroyWindow: () => {
      failedEvents.push('destroy');
    },
    timeoutMs: 500,
  });
  assert.deepEqual(failedResult, { prevented: true, flushed: true, timedOut: false });
  assert.deepEqual(failedEvents, ['prevent', 'flush:throw', 'destroy']);
});

test('runSafeDesktopCloseSequence invokes fallbackClose if destroyWindow rejects', async () => {
  const events: string[] = [];
  const result = await runSafeDesktopCloseSequence({
    hasUnsavedWork: true,
    preventClose: () => events.push('prevent'),
    flushPending: async () => {
      events.push('flush');
    },
    destroyWindow: async () => {
      events.push('destroy:throw');
      throw new Error('window.destroy not allowed');
    },
    fallbackClose: async () => {
      events.push('fallback:native-close');
    },
    timeoutMs: 500,
  });

  assert.deepEqual(result, { prevented: true, flushed: true, timedOut: false });
  assert.deepEqual(events, ['prevent', 'flush', 'destroy:throw', 'fallback:native-close']);
});

test('Tauri desktop capabilities grant core:window:allow-destroy and core:window:allow-close so X button closes the app', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const capPath = path.resolve(process.cwd(), 'src-tauri/capabilities/default.json');
  const cap = JSON.parse(fs.readFileSync(capPath, 'utf8')) as { permissions: string[] };
  assert.ok(
    cap.permissions.includes('core:window:allow-destroy'),
    'src-tauri/capabilities/default.json must include core:window:allow-destroy for onCloseRequested',
  );
  assert.ok(
    cap.permissions.includes('core:window:allow-close'),
    'src-tauri/capabilities/default.json must include core:window:allow-close',
  );
});
