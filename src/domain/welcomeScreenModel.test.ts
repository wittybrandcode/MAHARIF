import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterProject } from './projectFactory';
import {
  APP_RELEASE_INFO,
  APP_RELEASE_NOTES,
  WELCOME_SHORTCUT_ITEMS,
  resolveWelcomeTargetProject,
  shouldShowWelcomeOnStartup,
} from './welcomeScreenModel';

test('APP_RELEASE_INFO provides valid SemVer release metadata, bilingual notes, and GitHub URL', () => {
  assert.match(APP_RELEASE_INFO.version, /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/);
  assert.equal(APP_RELEASE_INFO.releaseTag, `v${APP_RELEASE_INFO.version}`);
  assert.ok(APP_RELEASE_INFO.sloganEn.length > 20);
  assert.ok(APP_RELEASE_INFO.sloganAr.length > 20);
  assert.equal(APP_RELEASE_INFO.githubUrl, 'https://github.com/wittybrandcode/MAHARIF');
  assert.ok(APP_RELEASE_NOTES.length >= 4);
  for (const note of APP_RELEASE_NOTES) {
    assert.ok(note.titleEn.trim().length > 0 && note.titleAr.trim().length > 0);
    assert.ok(note.summaryEn.trim().length > 0 && note.summaryAr.trim().length > 0);
  }
});

test('shouldShowWelcomeOnStartup defaults to true, respects stored preference, and honors URL flags', () => {
  assert.equal(shouldShowWelcomeOnStartup({}), true);
  assert.equal(shouldShowWelcomeOnStartup({ storedPreference: 'true' }), true);
  assert.equal(shouldShowWelcomeOnStartup({ storedPreference: 'false' }), false);
  assert.equal(
    shouldShowWelcomeOnStartup({ search: '?autostart=1', storedPreference: 'true' }),
    false,
  );
  assert.equal(
    shouldShowWelcomeOnStartup({ search: '?skipWelcome=1', storedPreference: 'true' }),
    false,
  );
  assert.equal(
    shouldShowWelcomeOnStartup({ search: '?welcome=1', storedPreference: 'false' }),
    true,
  );
});

test('resolveWelcomeTargetProject prefers active project, then non-archived, then first project', () => {
  assert.equal(resolveWelcomeTargetProject([], null), null);

  const p1 = { ...createStarterProject(), id: 'proj_archived', archived: true };
  const p2 = { ...createStarterProject(), id: 'proj_active', archived: false };
  const p3 = { ...createStarterProject(), id: 'proj_kufi', archived: false };

  assert.equal(resolveWelcomeTargetProject([p1, p2, p3], p3.id)?.id, p3.id);
  assert.equal(resolveWelcomeTargetProject([p1, p2, p3], null)?.id, p2.id);
  assert.equal(resolveWelcomeTargetProject([p1], null)?.id, p1.id);
});

test('WELCOME_SHORTCUT_ITEMS exposes unique navigation targets covering all core tabs', () => {
  const ids = new Set(WELCOME_SHORTCUT_ITEMS.map((item) => item.id));
  assert.equal(ids.size, WELCOME_SHORTCUT_ITEMS.length);
  for (const required of ['workspace', 'inventory', 'metrics', 'preview', 'build', 'projects']) {
    assert.ok(ids.has(required as never), `Missing shortcut ${required}`);
  }
});
